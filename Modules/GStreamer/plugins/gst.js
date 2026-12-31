(function () {
    // The viewer's language: tools/i18n/i18n.js, on our page before any plugin. A Lampa without it reads the Russian text.
    function T(s, v) {
      if (window.MxT) return window.MxT.T(s, v);
      s = s.split('##')[0];
      for (var k in v) s = s.split('{' + k + '}').join(v[k]);
      return s;
    }

    var taskId = null;
    var heartbeatTimer = null;
    var precachedNext = {};
    // Плеер закрыт (пользователь нажал «Назад»). Гвард для АСИНХРОННЫХ колбэков /gst/add (до 40с): если за это
    // время плеер закрыли, колбэк НЕ должен переоткрывать плеер и оставлять висеть серверную задачу/таймеры.
    var _playerClosed = false;
    // Последний НЕПУСТОЙ список серий. Захватываем ДО e.abort()/Player.close() в handlePlayerStart, т.к. close
    // может очистить PlayerPlaylist -> при переключении серии фолбэк get() вернул бы пусто и серии пропали.
    var lastKnownPlaylist = [];

    function account(url) {
        url = url + '';
        if (url.indexOf('account_email=') == -1) {
            var email = Lampa.Storage.get('account_email');
            if (email) url = Lampa.Utils.addUrlComponent(url, 'account_email=' + encodeURIComponent(email));
        }
        if (url.indexOf('uid=') == -1) {
            var uid = Lampa.Storage.get('lampac_unic_id', '');
            if (uid) url = Lampa.Utils.addUrlComponent(url, 'uid=' + encodeURIComponent(uid));
        }
        if (url.indexOf('token=') == -1) {
            var token = '{token}';
            if (token != '') url = Lampa.Utils.addUrlComponent(url, 'token={token}');
        }
        return url;
    }

    function resolveMediaUrl(data) {
        if (data && data.url) return data.url;
        return '';
    }

    function isMkvSource(data) {
        var url = resolveMediaUrl(data);
        if (!url) return false;

        if (
            /\/dlna\/stream(?:\?|$)/i.test(url) &&
            /[?&]path=[^&#]*\.(?:mkv|avi)(?:[&#]|$)/i.test(url)
        ) {
            return true;
        }

        url = url.split('#')[0].split('?')[0];

        return (
            /\.mkv$/i.test(url) ||
            /\.avi$/i.test(url) ||
            /\/lite\/pidtor\//i.test(url)
        );
    }

    // AVI отдельно: он не ремуксится (кривой тайминг) и транскод отключён -> веб/gst его не сыграют,
    // поэтому AVI сразу уходит во внешний плеер, без бессмысленной попытки /gst/.
    function isAviSource(data) {
        var url = resolveMediaUrl(data);
        if (!url) return false;
        if (/[?&]path=[^&#]*\.avi(?:[&#]|$)/i.test(url)) return true;   // dlna/stream?path=…​.avi
        return /\.avi$/i.test(url.split('#')[0].split('?')[0]);
    }

    function nameAudioCodec(capsName) {
        var codec = (capsName || '')
            .replace(/^audio\/x-/i, '')
            .replace(/^audio\//i, '')
            .toLowerCase();

        var names = {
            ac3: 'AC-3',
            eac3: 'E-AC-3',
            aac: 'AAC',
            mp3: 'MP3',
            opus: 'Opus',
            vorbis: 'Vorbis',
            flac: 'FLAC',
            dts: 'DTS',
            truehd: 'TrueHD',
            'true-hd': 'TrueHD'
        };

        return names[codec] || codec.toUpperCase();
    }

    function formatAudioItem(track, index) {
        var title = track.title || T('Аудиодорожка {n}', { n: index + 1 });
        var lang = (track.language || '').toUpperCase();
        var codec = nameAudioCodec(track.capsName);

        var rate = track.rate
            ? Math.round(track.rate / 1000) + ' kHz'
            : '';

        var subtitleParts = [];

        if (lang && lang !== 'UND') subtitleParts.push(lang);
        if (codec) subtitleParts.push(codec);
        if (rate) subtitleParts.push(rate);

        return {
            title: title,
            subtitle: subtitleParts.join(' • '),
            padName: track.padName,
            audioIndex: index || 0
        };
    }

    // TorrServer serves the video bytes only for &play; &preload/&stat/&m3u return status/no stream, so
    // GStreamer's probe fails → /gst/start.m3u8 → 502 ("вечная загрузка" when switching episodes). The FIRST
    // episode works because handlePlayerStart already rewrites &preload→&play before /gst/add; the playlist
    // items (next episodes) must do the same, or every episode after the first 502s.
    function toPlaySource(url) {
        return String(url || '').replace(/&(preload|stat|m3u)/g, '&play');
    }

    // «probe» / таймаут / 502 = сервер НЕ СМОГ ПРОЧИТАТЬ файл (холодный торрент ещё не буферизнулся) -> ВРЕМЕННО,
    // можно повторить после паузы. «audio track not found» / «Контейнер …» / «Кодек …» / «не воспроизв/декодир» =
    // ПОСТОЯННАЯ причина (нет аудио/неподдерж. контейнер/кодек) -> ретрай бесполезен, сразу внешний плеер.
    function gstTransientProbe(reason) {
        var r = String(reason || '').toLowerCase();
        if (/audio track|контейнер|кодек|не воспроизв|не декодир/.test(r)) return false;
        return r === '' || r === 'probe' || /probe|timeout|таймаут|502|bad gateway|gateway|не удаётся открыть|network|sourceurl|requesturi/.test(r);
    }
    // Сколько ждать холодный торрент: файл, который «Автопоиск» может заменить следующей раздачей (lostStream), получает
    // одну повторную попытку, выбранный руками ждут дольше.
    function gstPatience(data) {
        var swap = false;
        try { swap = !!(window.mx_auto && window.mx_auto.standIn && window.mx_auto.standIn(data)); } catch (e) {}
        return swap ? { tries: 1, wait: 20000, pause: 2000 } : { tries: 5, wait: 40000, pause: 6000 };
    }
    // Человекочитаемое сообщение вместо сырого «probe» (иначе показывается «probe. В браузере не декодируется…»).
    function gstReadableReason(reason) {
        var r = String(reason || '').toLowerCase();
        if (r === '' || r === 'probe' || /probe|timeout|таймаут|502|gateway|sourceurl|requesturi/.test(r))
            return T('Торрент не успел прогрузиться (слабая раздача — мало сидов). Подождите и повторите или выберите другую раздачу.');
        // GService.cs: «Контейнер AVI не воспроизводится в браузере — …», «Кодек XviD не воспроизводится в браузере (…) — …»
        var m = /^(контейнер|кодек) (.+?) не воспроизводится/i.exec(String(reason));
        if (m && /^неизвестный$/i.test(m[2])) return T('Кодек не поддерживается');
        if (m) return /^контейнер/i.test(m[1]) ? T('Контейнер {name} не воспроизводится в браузере', { name: m[2] }) : T('Кодек {name} не воспроизводится в браузере', { name: m[2] });
        return String(reason);
    }

    // Копия списка серий без вложенных .playlist. Играющий элемент часто сам лежит в своём списке (смена серии
    // в плеере, «Продолжить»): e.data.playlist = список-с-e.data — это цикл, а Lampa делает
    // JSON.stringify(data.playlist) на macOS при КАЖДОМ запуске (externalPlayer) и во внешнем плеере Android ->
    // «Converting circular structure to JSON», плеер не открывается.
    function flatPlaylist(list) {
        return list.map(function (p) {
            if (!p || typeof p !== 'object') return p;
            var c = Object.assign({}, p);
            delete c.playlist;
            return c;
        });
    }

    function createPlaylist(data, audioIndex) {
        var playlist = []
        // Единый аудио-индекс: для 1-дорожечных файлов audioIndex приходит null -> НЕ отдаём '&audio=undefined'
        // (сервер биндит его в 0, но чисто оставляем 0 явно).
        var aidx = (audioIndex != null ? audioIndex : 0)

        if (data.playlist) {
            data.playlist.forEach(function (p) {
                // p может быть УЖЕ обёрнут (url = /gst/start.m3u8…, url_orig = сырой /ts/) — на повторном
                // переключении серии. Берём сырой источник из url_orig, иначе двойная обёртка сломает серию.
                var raw = p.url_orig || p.url;
                // upstream #216: копируем ВСЕ поля элемента (id, season, episode…) — Lampa ищет позицию
                // в плейлисте по url, затем по episode/season; поверх — наши поля.
                var item = Object.assign({}, p);
                delete item.torrent_hash;   // HLS-элементы идут обычным плеером, как и первая серия
                delete item.playlist;       // см. flatPlaylist: иначе копия ссылается на старый список -> цикл
                playlist.push(Object.assign(item, {
                    title: p.title,
                    url_orig: raw,
                    url: gstStartUrl(raw, aidx),
                    // КРИТИЧНО (вечная загрузка на ПК): следующая серия ДОЛЖНА играть через hls.js. Без hls_type
                    // Lampa на десктоп-Chrome уходит в НАТИВНЫЙ HLS, а fMP4-VOD от /gst/ нативно не декодируется ->
                    // бесконечный спиннер + краш нативного рендера субтитров ('at new S'). Первая серия работает
                    // лишь потому, что gstPlay ставит hls_type/hls_manifest_timeout на e.data; переносим ОБА флага
                    // на КАЖДЫЙ элемент, чтобы все серии шли тем же (рабочим) путём, что и первая.
                    hls_type: 'hlsjs',
                    hls_manifest_timeout: 90000,
                    // Carry the resume + episode metadata. Without this, switching/auto-advancing to another
                    // episode loses item.timeline (native first-tick seek needs it, else it starts at 0) and
                    // the episode name/season/thumbnail (playlist would show raw gst wrappers).
                    timeline: p.timeline,
                    season: p.season,
                    episode: p.episode,
                    episode_to: p.episode_to,
                    episode_own: p.episode_own,
                    subtitle: p.subtitle,
                    // кадр серии для красивого плейлиста (torrent-files кладёт его в .img). Сохраняем ВСЕ варианты.
                    img: p.img || p.thumbnail || p.poster,
                    thumbnail: p.thumbnail || p.img,
                    air_date: p.air_date,
                    first_title: p.first_title
                }))
            })
        }

        return playlist
    }

    // ===== fork: «Дорожки» в плеере для /gst/-ремукса («Оригинал») ===========================================
    // Ремукс /gst/ отдаёт ОДНУ аудиодорожку (выбранную при запуске), поэтому меню «Дорожки» Lampa пустое и сменить
    // озвучку можно было только закрыв фильм. Строим меню сами по пробе файла: выбор = тот же файл с &audio=N
    // (новая /gst/-задача), видео перезапускается с той же секунды. Выбор запоминается для файла и для серий.
    function gstStartUrl(raw, audio) {
        return account('{localhost}/gst/start.m3u8?linkencode=' + encodeURIComponent(Lampa.Base64.encode(toPlaySource(raw)))) + '&audio=' + (audio || 0);
    }

    var _gstProbes = {};       // сырой /ts/ -> проба /gst/ (дорожки)
    var _gstRawByTask = {};    // id задачи /gst/ -> сырой /ts/
    var _gstTracksSeq = 0, _gstList = null;
    var _gstSubs = null, _gstKeepSub = -1;   // субтитры текущего потока; номер включённых на время смены дорожки

    function gstAudioOf(url) {
        var m = String(url || '').match(/[?&]audio=(\d+)/);
        return m ? parseInt(m[1], 10) : 0;
    }

    function gstTaskOf(url) {
        var m = String(url || '').match(/\/gst\/(\d+)\/master\.m3u8/);
        return m ? m[1] : null;
    }

    // сырой /ts/-источник того, что сейчас играет через /gst/ ('' - играет не /gst/)
    function gstRawOf(pd) {
        var url = String(pd && pd.url || '');
        if (url.indexOf('/gst/') === -1) return '';
        var m = url.match(/[?&]linkencode=([^&#]+)/);
        if (m) { try { return toPlaySource(Lampa.Base64.decode(decodeURIComponent(m[1]))); } catch (e) {} }
        var id = gstTaskOf(url);
        if (id && _gstRawByTask[id]) return _gstRawByTask[id];
        if (pd.url_orig && String(pd.url_orig).indexOf('/gst/') === -1) return toPlaySource(pd.url_orig);
        return '';
    }

    function gstProbe(raw, cb) {
        if (_gstProbes[raw]) { cb(_gstProbes[raw]); return; }
        var net = new Lampa.Reguest();
        net.timeout(30000);
        net["native"](account('{localhost}/gst/probe?link=' + encodeURIComponent(raw)), function (r) {
            var json = r;
            if (typeof r === 'string') { try { json = JSON.parse(r); } catch (e) { json = null; } }
            if (json && Array.isArray(json.tracks)) { _gstProbes[raw] = json; cb(json); }
        }, function () {}, false, { dataType: 'text' });
    }

    function gstAudioTracks(probe) {
        var list = probe && Array.isArray(probe.tracks) ? probe.tracks : [];
        return list.filter(function (t) { return t && t.type === 'audio'; });
    }

    // запомнить выбор для файла (тот же ключ, что у окна «Выберите аудиодорожку»)
    function rememberGstAudio(raw, idx) {
        try {
            var map = Lampa.Storage.cache('lampac_gst_audio', 5000, {});
            map[raw] = idx;
            Lampa.Storage.set('lampac_gst_audio', map);
        } catch (e) {}
    }

    // The voice this title is watched in (player-ui, lampa/voice.ts), in this file: the number of its track, -1 when nothing
    // was chosen or the file hasn't it. on: the track that plays, or would; data: the video, when it is not in the player yet.
    function gstVoice(probe, on, data) {
        try {
            return window.lampac_voice.at(gstAudioTracks(probe).map(function (t) { return { lang: t.language || '', title: t.title || '' }; }), on, data && data.card);
        } catch (e) { return -1; }
    }

    function showGstTracks() {
        var pd;
        try { pd = Lampa.Player.playdata && Lampa.Player.playdata(); } catch (e) { return; }
        var raw = gstRawOf(pd);
        if (!raw) return;
        var seq = ++_gstTracksSeq, url = pd.url;
        gstProbe(raw, function (probe) {
            var cur;
            try { cur = Lampa.Player.playdata(); } catch (e) { return; }
            if (seq !== _gstTracksSeq || !cur || cur.url !== url) return;
            var audios = gstAudioTracks(probe);
            if (audios.length < 2) return;
            // тот же поток (canplay приходит и после каждой перемотки): тот же список. Новый список под открытым меню
            // оставлял в нём две галочки: Lampa снимает отметку в текущем списке, а ставит в том, что на экране
            if (_gstList && _gstList.url === url) {
                try { Lampa.PlayerPanel.setTracks(_gstList.tracks); } catch (e) {}
                return;
            }
            var tracks = audios.map(function (t, i) {
                var it = formatAudioItem(t, i);
                var lang = (t.language && !/^(und|unk)$/i.test(t.language)) ? String(t.language).toUpperCase() : '';
                var track = {
                    language: lang,
                    name: lang ? '' : it.title,
                    __title: t.title || '',   // player-ui, voice.ts: the file's own name of it, if any
                    label: lang ? t.title || '' : '',   // «Аудиодорожка 2» рядом с языком ничего не говорит
                    extra: { fourCC: t.isAAC ? 'AAC' : (/^audio\/mpeg$/i.test(t.capsName || '') ? 'MP3' : nameAudioCodec(t.capsName)), channels: t.channels || 0 },
                    ignore_translate: true
                };
                // панель включает дорожку через enabled = true (как у дорожек hls.js)
                Object.defineProperty(track, 'enabled', {
                    set: function (v) { if (v && i !== chosenGstAudio()) chooseGstAudio(raw, i, it.title); },
                    get: function () { return i === chosenGstAudio(); }
                });
                // отметка в меню: всегда одна, у выбранной последней (она играет или уже включается)
                Object.defineProperty(track, 'selected', {
                    enumerable: true,
                    set: function () {},
                    get: function () { return i === chosenGstAudio(); }
                });
                return track;
            });
            _gstList = { url: url, tracks: tracks };
            try { Lampa.PlayerPanel.setTracks(tracks); } catch (e) {}
            // the next episode came with the number of the last one's track, and its file has another order of them
            var own = gstVoice(probe, chosenGstAudio());
            if (own >= 0 && own !== chosenGstAudio()) chooseGstAudio(raw, own, tracks[own].label || tracks[own].name);
        });
    }

    // выбранная озвучка: для этого файла, для сжатия на сервере и для следующих серий
    function useGstAudio(raw, idx) {
        rememberGstAudio(raw, idx);
        try { if (window.lampac_abr && window.lampac_abr.setAudio) window.lampac_abr.setAudio(idx); } catch (e) {}
        // следующие серии — с той же озвучкой
        try {
            Lampa.PlayerPlaylist.get().forEach(function (p) {
                if (p && typeof p.url === 'string' && p.url.indexOf('/gst/start.m3u8') !== -1)
                    p.url = p.url.replace(/([?&]audio=)\d+/, '$1' + idx);
            });
        } catch (e) {}
    }

    // ===== Видео меняется в открытом плеере: другая озвучка, ремонт потока, другая раздача =====================
    // Новый поток сперва готовится (задача на сервере, её список, часть с текущей секунды), а прежнее видео всё это
    // время играет. Потом видео меняется один раз и продолжает с той же секунды. Верен последний выбор: новое нажатие
    // отменяет ещё не готовый поток, нажатие на играющую дорожку — всю смену.
    var _sw = null;       // готовится другая озвучка: { raw, audio, label, url: что играет, timer, job }
    var _swAt = 0;        // прошлое нажатие
    var _repair = null;   // готовится замена зависшего потока
    var _open = null;     // новое видео открыто, но ещё не дошло до своего места: { t, until }

    function gstVideo() { try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; } }
    function gstPlaydata() { try { return (Lampa.Player.playdata && Lampa.Player.playdata()) || null; } catch (e) { return null; } }

    // Секунда, на которой зритель. У только что открытого видео currentTime = 0: пока оно не дошло до места, это само
    // место, иначе вторая смена подряд начинала фильм сначала.
    function gstNow() {
        var v = gstVideo(), ct = (v && v.currentTime) || 0;
        if (_open && ((v && v.readyState >= 2 && !v.seeking && ct >= _open.t - 3) || Date.now() > _open.until)) _open = null;
        return _open ? _open.t : ct;
    }
    // зритель перемотал, пока видео открывалось: теперь его место там
    document.addEventListener('seeking', function (e) {
        if (_open && e.target === gstVideo() && e.target.readyState >= 1 && Math.abs(e.target.currentTime - _open.t) > 3 && e.target.currentTime > 0.5)
            _open.t = e.target.currentTime;
    }, true);

    // hls.js начинает сразу с этой секунды (loadSource ниже, abr.js, player-ui): без части 0 и прыжка после неё
    function gstPlace(t, ms) {
        _open = t > 1 ? { t: t, until: Date.now() + ms } : null;
        try { window.lampac_hls_start = t > 1 ? { t: t, at: Date.now() } : null; } catch (e) {}
    }

    // адрес части списка, в которой лежит секунда at
    function gstPartAt(list, at) {
        var lines = String(list || '').split('\n'), t = 0, len = 0, last = '';
        for (var i = 0; i < lines.length; i++) {
            var l = lines[i].trim();
            if (l.indexOf('#EXTINF:') === 0) len = parseFloat(l.slice(8)) || 0;
            else if (l && l.charAt(0) !== '#') { last = l; t += len; if (t > at) return l; }
        }
        return last;
    }

    // Готовит поток файла с этой озвучкой к показу с текущей секунды: done(ошибка, причина, адрес, id задачи).
    // Возвращает работу со stop(): после него done не позовут. С player-ui поток к этому моменту уже открыт в невидимом
    // видео на той же секунде (lampa/handover.ts), прежнее всё это время играет: done меняет его сразу, в том же вызове.
    // ошибка 'gone': начали менять на другое или видео закрыли
    function prepareGst(raw, audio, done) {
        var start = gstStartUrl(raw, audio), again = 0;
        var job = { dead: false, xhr: null, timer: 0, hand: null };
        job.stop = function () {
            job.dead = true;
            if (job.hand) job.hand.stop();
            clearTimeout(job.timer);
            try { if (job.xhr) job.xhr.abort(); } catch (e) {}
        };
        // head: хватает заголовков ответа (часть готова), тело потом возьмёт сам плеер
        function ask(url, ms, head, cb) {
            var x = job.xhr = new XMLHttpRequest(), over = false;
            var end = function () { if (over || job.dead) return; over = true; cb(x); };
            x.open('GET', url, true);
            x.timeout = ms;
            x.onreadystatechange = function () {
                if (!head || over || x.readyState < 2 || !x.status) return;
                end();
                try { x.abort(); } catch (e) {}
            };
            x.onloadend = end;
            x.send();
        }
        function ready(url, id) {
            var h = window.lampac_handover;
            if (!h || typeof h.load !== 'function') { done(null, '', url, id); return; }
            job.hand = h.load(url, { type: 'hlsjs', timeout: 90000 }, function (r) {
                if (job.dead) return;
                if (r === 'gone') done('gone', '', '', null);
                else if (r === 'bad') done('player', T('Браузер не смог декодировать кодек'), '', null);
                else done(null, '', url, id);
            });
        }
        function open() {
            ask(start, 90000, false, function (x) {
                // 409: поток забрал другой запрос того же зрителя (вторая вкладка, быстрые нажатия)
                if (x.status === 409 && again++ < 3) { job.timer = setTimeout(open, 500); return; }
                if (x.status !== 200) { done(x.status || 'network', String(x.responseText || '').slice(0, 200), '', null); return; }
                var url = x.responseURL || '', id = gstTaskOf(url);
                if (!id) { done(null, '', start, null); return; }   // старый браузер не говорит, куда привёл адрес
                var base = url.replace(/master\.m3u8.*$/, '');
                ask(base + 'video.m3u8', 20000, false, function (l) {
                    var part = l.status === 200 ? gstPartAt(l.responseText, gstNow()) : '';
                    if (!part) { ready(url, id); return; }
                    // warm: на экране пока другой поток, сервер не должен счесть его брошенным
                    ask(base + part + (part.indexOf('?') < 0 ? '?' : '&') + 'warm=1', 45000, true, function () { ready(url, id); });
                });
            });
        }
        open();
        return job;
    }

    // видео меняется на готовый поток: одно открытие, с той же секунды, сторожа следят уже за ним
    function openGst(raw, audio, url, id, t) {
        var pd = gstPlaydata();
        if (!pd) return;
        if (id) { _gstRawByTask[id] = raw; taskId = id; startHeartbeat(); }
        pd.url = url;
        pd.url_orig = pd.url_orig || raw;
        _gstKeepSub = activeSub();
        _gstList = null;
        gstPlace(t, 25000);
        Lampa.PlayerVideo.destroy(true);
        Lampa.PlayerVideo.url(url, true);
        armExternalFallback(raw, pd);
        armStallWatch(raw, audio, pd);
        armAutoplayUnblock();
        gstSwitchEvent();
    }

    // «Автопоиск» включает другую раздачу: её поток готов (prepare), дальше сторожа следят за ним
    function openRelease(raw, audio, url, id) {
        dropGstSwitch();
        if (_repair) { _repair.stop(); _repair = null; }
        _recoverN = 0;
        rememberGstAudio(raw, audio);
        try { if (window.lampac_abr && window.lampac_abr.setAudio) window.lampac_abr.setAudio(audio); } catch (e) {}
        openGst(raw, audio, url, id, gstNow());
    }

    // другая раздача идёт мимо /gst/ (MP4): прежний поток больше не наш
    function leaveGst() {
        dropGstSwitch();
        if (_repair) { _repair.stop(); _repair = null; }
        _gstRecover = null; _gstList = null; _gstTracksSeq++;
        clearStallWatch();
        disarmFallback();
        stopHeartbeat();
        taskId = null;
        gstSwitchEvent();
    }

    // дорожки того, что играет через /gst/: [{ lang, title }], пусто - ещё не известны
    function gstTracksNow() {
        var probe = _gstProbes[gstRawOf(gstPlaydata())];
        return gstAudioTracks(probe).map(function (t) {
            return { lang: /^(und|unk)?$/i.test(t.language || '') ? '' : String(t.language), title: t.title || '' };
        });
    }

    // дорожка, которую отмечает меню: выбранная последней
    function chosenGstAudio() {
        var pd = gstPlaydata();
        return _sw ? _sw.audio : gstAudioOf(pd && pd.url);
    }

    function dropGstSwitch() {
        var sw = _sw;
        _sw = null;
        if (!sw) return;
        clearTimeout(sw.timer);
        if (sw.job) sw.job.stop();
    }

    // player-ui показывает, какая озвучка включается (lampac_gst.switching()); у панели Lampa — её сообщение
    function gstSwitchEvent() {
        try {
            var e = document.createEvent('Event');
            e.initEvent('mx-gst-switch', false, false);
            window.dispatchEvent(e);
        } catch (x) {}
    }

    function chooseGstAudio(raw, idx, label) {
        var pd = gstPlaydata();
        if (!pd) return;
        var quick = Date.now() - _swAt < 1500;
        _swAt = Date.now();
        dropGstSwitch();
        useGstAudio(raw, idx);
        if (idx === gstAudioOf(pd.url)) { gstSwitchEvent(); return; }   // вернулись к той, что играет
        var sw = _sw = { raw: raw, audio: idx, label: label || '', url: pd.url, timer: 0, job: null };
        // нажимают одну за другой: сервер готовит только ту, на которой остановились
        sw.timer = setTimeout(function () {
            sw.job = prepareGst(raw, idx, function (err, reason, url, id) {
                if (_sw !== sw) return;
                _sw = null;
                var now = gstPlaydata();
                if (now !== pd || now.url !== sw.url) { gstSwitchEvent(); return; }   // уже другое видео
                if (err) {   // играет прежняя, отметка снова на ней
                    useGstAudio(raw, gstAudioOf(pd.url));
                    try { if (_gstList) Lampa.PlayerPanel.setTracks(_gstList.tracks); } catch (e) {}
                    if (err !== 'gone') try { Lampa.Noty.show(T('Не удалось переключить дорожку') + (reason ? ': ' + gstReadableReason(reason) : '')); } catch (e) {}
                    gstSwitchEvent();
                    return;
                }
                _recoverN = 0;
                openGst(raw, idx, url, id, gstNow());
            });
        }, quick ? 350 : 0);
        if (!window.lampac_player_ui_active) { try { Lampa.Noty.show(T('Смена дорожки…')); } catch (e) {} }
        gstSwitchEvent();
    }

    // номер включённых субтитров потока (-1 - выключены)
    function activeSub() {
        var list = _gstSubs || [];
        for (var i = 0; i < list.length; i++)
            if (list[i] && list[i].mode === 'showing' && list[i].index >= 0) return list[i].index;
        return -1;
    }

    // смена дорожки открывает новый поток, субтитры в нём выключены: возвращаем те, что были на экране
    function keepSubs(subs) {
        _gstSubs = subs;
        var keep = _gstKeepSub;
        _gstKeepSub = -1;
        if (keep < 0 || !subs) return;
        for (var i = 0; i < subs.length; i++) {
            if (!subs[i] || subs[i].index !== keep) continue;
            subs[i].mode = 'showing';
            subs[i].selected = true;
            Lampa.PlayerVideo.subsview(true);
        }
    }

    // запасной путь: видео открылось не с того места (родной HLS iPhone начинает с 0)
    function gstPlaceCheck() {
        gstNow();
        if (!_open) return;
        setTimeout(function () {
            try {
                var v = gstVideo();
                gstNow();
                if (_open && v && !v.seeking && Math.abs((v.currentTime || 0) - _open.t) > 3) v.currentTime = _open.t;
            } catch (e) {}
        }, 300);
    }

    // abr.js (⚡ сжатие) спрашивает: пойдёт ли этот файл через /gst/, и как получить его адрес
    // the MovixioBot app plays the file itself (ExoPlayer: MKV, AC3/DTS, HEVC/HDR, every track): nothing to transcode
    function nativeVideo(data) {
        try {
            var n = window.lampac_native_video;
            return !!(n && n.handles && n.handles(data && data.url, data));
        } catch (e) { return false; }
    }

    // Who needs the server for a file (it copies the picture and turns the sound into AAC, with every track in the menu):
    //  'web'   — a browser's <video> on a computer, a phone or an Android box: it knows neither AC3/DTS nor a second
    //            audio track of an MKV. Lampa names only Windows and Mac computers «browser»; Chrome on Android, Linux
    //            and ChromeOS has no name there ('' / 'noname');
    //  'apple' — an iPhone or an iPad: Safari opens no MKV at all;
    //  'tv'    — the browser of a TV (LG, Samsung) plays an MKV itself, but hardly any has DTS or TrueHD: the server
    //            comes in only for such a sound (tvSound);
    //  ''      — plays everything itself (the app, Apple TV).
    function gstDevice() {
        var P = window.Lampa && Lampa.Platform;
        if (!P) return '';
        if (P.is('browser') || P.desktop() || P.is('android')) return 'web';
        if (P.is('apple')) return 'apple';
        var name = String(P.get ? P.get() || '' : '');
        var nameless = name === '' || name === 'noname';
        if (nameless && (!P.tv() || /android/i.test(navigator.userAgent)) && window.MediaSource) return 'web';
        if (name === 'webos' || name === 'tizen' || (nameless && P.tv())) return 'tv';
        return '';
    }
    function webPlayer() {
        var d = gstDevice();
        return d === 'web' || d === 'apple';
    }

    // the player this file opens in is ours (an external one takes the file as it is)
    function ourPlayer(data) {
        var url = String(data && data.url || '');
        var need = (data && data.torrent_hash) || /\/ts\//.test(url) ? 'player_torrent' : 'player';
        var chosen = Lampa.Storage.field ? Lampa.Storage.field(need) : Lampa.Storage.get(need, 'inner');
        if (chosen === 'inner' || chosen === 'lampa') return true;
        var P = Lampa.Platform;
        return (chosen === 'ios' && P.is('apple')) || (chosen === 'tizen' && P.is('tizen'));
    }

    function gstWants(data) {
        try {
            if (nativeVideo(data) || !webPlayer() || !ourPlayer(data)) return false;
            return (isMkvSource(data) && !isAviSource(data)) || String(data && data.url || '').indexOf('/gst/') !== -1;
        } catch (e) { return false; }
    }

    function canPlayAudio(codec) {
        try {
            var v = document.createElement('video');
            return !!(v.canPlayType && (v.canPlayType('audio/mp4; codecs="' + codec + '"') || v.canPlayType('video/mp4; codecs="avc1.4d401f, ' + codec + '"')));
        } catch (e) { return true; }
    }

    // does this TV play the track's sound? What isn't known to fail is taken for playable
    function tvPlays(track) {
        var c = String((track && track.capsName) || '').toLowerCase();
        if (/dts/.test(c)) return canPlayAudio('dtsc');
        if (/true-?hd|mlp/.test(c)) return canPlayAudio('mlpa');
        if (/eac3/.test(c)) return canPlayAudio('ec-3');
        if (/ac3/.test(c)) return canPlayAudio('ac-3');
        return true;
    }

    // A TV starts the file itself at once; the server looks at its tracks meanwhile. Sound the TV has no decoder for (the
    // picture went on in silence): the same file from the server, from the same second, with every track in the menu.
    function tvSound(data) {
        var raw = toPlaySource(data.url_orig || data.url);
        if (raw.indexOf('/ts/') === -1 || !isMkvSource({ url: raw }) || isAviSource({ url: raw })) return;
        gstProbe(raw, function (probe) {
            var audios = gstAudioTracks(probe), map = Lampa.Storage.cache('lampac_gst_audio', 5000, {});
            var idx = map[raw] != null && audios[map[raw]] ? map[raw] : 0, voice = gstVoice(probe, idx, data);
            if (voice >= 0) idx = voice;
            // left to the TV when it plays both: it starts with the first one, and its own list has no names to find the voice by
            if (!audios.length || (tvPlays(audios[0]) && tvPlays(audios[idx])) || _playerClosed || gstPlaydata() !== data || toPlaySource(data.url) !== raw) return;
            console.log('[lampac gst] TV has no decoder for ' + (tvPlays(audios[idx]) ? audios[0] : audios[idx]).capsName + ': the sound comes from the server');
            var url = data.url;
            _repair = prepareGst(raw, idx, function (err, reason, ready, id) {
                _repair = null;
                if (err || _playerClosed || gstPlaydata() !== data || data.url !== url) return;
                data.url_orig = raw;
                data.hls_type = 'hlsjs';
                data.hls_manifest_timeout = 90000;
                openGst(raw, idx, ready, id, gstNow());
            });
        });
    }

    // The Movixio app could not open the file (player-ui, lampa/video.ts), so the browser has to play it. It knows neither
    // AC3/DTS nor a second track of an MKV: the file comes from the server, as it does in a browser, from the same second.
    // false: not a file for the server; fail(): the server could not either.
    function rescueApp(data, fail) {
        if (!data || !gstWants(data) || String(data.url || '').indexOf('/gst/') !== -1) return false;
        var url = data.url, raw = toPlaySource(url), map = Lampa.Storage.cache('lampac_gst_audio', 5000, {});
        var idx = map[raw] != null ? map[raw] : 0;
        if (_repair) _repair.stop();
        _repair = prepareGst(raw, idx, function (err, reason, ready, id) {
            _repair = null;
            if (_playerClosed || gstPlaydata() !== data || data.url !== url) return;
            if (err) { console.log('[lampac gst] the server could not open it either: ' + err + ' ' + reason); fail(); return; }
            data.url_orig = url;
            data.hls_type = 'hlsjs';
            data.hls_manifest_timeout = 90000;
            openGst(raw, idx, ready, id, gstNow());
        });
        return true;
    }

    // Пока поток готовится, на экране уже плеер: чёрный экран с названием и кольцом (player-ui), а не окно «Загрузка»
    // поверх карточки. Без player-ui — окно Lampa.
    function openingShow(data, text, cancel) {
        try { if (window.lampac_opening) { window.lampac_opening.show({ data: data, text: text, back: cancel }); return; } } catch (e) {}
        Lampa.Loading.start(cancel, text);
    }
    function openingHide() {
        try { if (window.lampac_opening) window.lampac_opening.hide(); } catch (e) {}
        try { Lampa.Loading.stop(); } catch (e) {}
    }

    // браузер не декодирует этот файл (кодек/контейнер): ⚡ сжатие на сервере вместо «откройте на ТВ»
    function abrAvailable() {
        try { return !!(window.lampac_abr && window.lampac_abr.available && window.lampac_abr.available()); } catch (e) { return false; }
    }
    function offerAbrOrExternal(directTs, data, reason) {
        if (!abrAvailable() || !directTs) { offerExternal(directTs, data, reason); return; }
        if (!(window.AndroidJS && typeof AndroidJS.openPlayer === 'function')) {
            if (_fbOffered) return;
            _fbOffered = true;
            if (_fbPoll) { clearInterval(_fbPoll); _fbPoll = null; }
            window.lampac_abr.play(data, toPlaySource(directTs), reason);
            return;
        }
        if (_fbOffered) return;
        _fbOffered = true;
        if (_fbPoll) { clearInterval(_fbPoll); _fbPoll = null; }
        try {
            var last = Lampa.Controller.enabled().name;
            Lampa.Select.show({
                title: T('Файл не воспроизводится'),
                subtitle: (reason || T('Кодек не поддерживается веб-плеером')) + '. ' + T('Как смотреть?'),
                items: [
                    { title: T('⚡ Сжатие на сервере (H.264)'), abr: true },
                    { title: T('Внешний плеер (без сжатия)'), ext: true },
                    { title: T('Отмена') }
                ],
                onSelect: function (item) {
                    try { Lampa.Select.close(); } catch (e) {}
                    if (item.abr) window.lampac_abr.play(data, toPlaySource(directTs), '');
                    else if (item.ext) { try { Lampa.Player.close(); } catch (e) {} launchExternal(directTs, data); }
                    else { try { Lampa.Controller.toggle(last); } catch (e) {} }
                },
                onBack: function () { try { Lampa.Controller.toggle(last); } catch (e) {} }
            });
        } catch (e) {}
    }

    // ===== Клиентская проверка возможности декодировать HEVC (проактивная, fail-open) =====
    // Сервер больше НЕ отклоняет HEVC/HDR: он ремуксит и отдаёт поток в hls.js, а тот играет лишь то, что умеет
    // декодировать сам БРАУЗЕР (MediaSource). Edge/Safari/совр. Android/ТВ умеют HEVC (и HDR на HDR-экране);
    // обычный Chrome/Firefox на Windows без HEVC-расширения — нет. Чтобы на «неумеющем» браузере не крутить
    // спиннер до 30-сек watchdog, спрашиваем возможность ЗАРАНЕЕ и сразу честно предлагаем внешний плеер/сообщение.
    // КОНСЕРВАТИВНО: считаем «не умеет» ТОЛЬКО если И MediaSource.isTypeSupported, И <video>.canPlayType
    // отрицательны для ВСЕХ вариантов — так Edge/Safari (которые умеют) НИКОГДА не блокируются. Любая
    // неопределённость -> играем (watchdog остаётся страховкой). Не-HEVC (H.264/AV1/VP9/VP8) не трогаем вообще.
    function gprop(o, k) {
        if (!o) return undefined;
        if (o[k] !== undefined) return o[k];
        return o[k.charAt(0).toUpperCase() + k.slice(1)];
    }
    function probeVideoTrack(p) {
        var v = gprop(p, 'video');
        if (v) return v;
        var tracks = gprop(p, 'tracks');
        if (Array.isArray(tracks)) for (var i = 0; i < tracks.length; i++)
            if (tracks[i] && gprop(tracks[i], 'type') === 'video') return tracks[i];
        return null;
    }
    function probeIsHevc(p) {
        if (!p) return false;
        if (gprop(p, 'isH265') === true) return true;
        var v = probeVideoTrack(p);
        var caps = (gprop(p, 'videoCapsName') || (v && gprop(v, 'capsName')) || '') + '';
        var codec = ((v && gprop(v, 'codec')) || '') + '';
        return /x-h265|hevc|h\.?265/i.test(caps) || /hevc|h\.?265/i.test(codec);
    }
    function probeIsTenBit(v) {
        if (!v) return false;
        if (gprop(v, 'isHdr') === true) return true;                 // PQ/HLG/Dolby Vision -> всегда >=10 бит
        if ((+(gprop(v, 'bitDepth') || 0)) >= 10) return true;
        var t = gprop(v, 'videoTransfer');
        if (typeof t === 'number') return t === 2 || t === 3;        // enum Pq=2, Hlg=3
        return /pq|hlg/i.test((t || '') + '');
    }
    function hdrScreen() {                                            // только для формулировки сообщения, не блокирует
        try {
            return !!(window.matchMedia && (
                window.matchMedia('(dynamic-range: high)').matches ||
                window.matchMedia('(video-dynamic-range: high)').matches));
        } catch (e) { return false; }
    }
    function _mseOk(codecs) {
        try {
            if (!(window.MediaSource && MediaSource.isTypeSupported)) return true;   // нет API -> fail-open
            return MediaSource.isTypeSupported('video/mp4; codecs="' + codecs + '"');
        } catch (e) { return true; }
    }
    function _canPlay(codecs) {
        try {
            var el = document.createElement('video');
            return !!(el.canPlayType && el.canPlayType('video/mp4; codecs="' + codecs + '"'));  // 'probably'/'maybe' -> true
        } catch (e) { return true; }
    }
    function _hevcUndecodable(variants) {   // true = ни один API/вариант не подтвердил -> точно не потянет
        for (var i = 0; i < variants.length; i++)
            if (_mseOk(variants[i]) || _canPlay(variants[i])) return false;
        return true;
    }
    function hevcDecodeBlockReason(probe) {
        try {
            if (!probeIsHevc(probe)) return null;                                   // не HEVC — не наше дело
            // HDR на НЕ-десктопе (ТВ/приставка/APK): решение «где смотреть» отдаём ОКНУ ВЫБОРА плеера
            // (offerPlayerChoice ниже по потоку), а НЕ MSE-проверке — на ТВ canPlayType/MSE врут про HEVC и
            // ложно прячут играбельный HDR. Возвращаем null (не блокируем здесь) ТОЛЬКО для HDR, чтобы поток
            // дошёл до окна выбора. Не-HDR HEVC и десктоп оставляем честной проверке ниже (быстрый внешний
            // фолбэк без 30-сек ожидания — именно blanket-fail-open раньше вешал не-HDR HEVC на слабых приставках).
            try { if (isHdrProbe(probe) && window.Lampa && Lampa.Platform && Lampa.Platform.desktop && !Lampa.Platform.desktop()) return null; } catch (e) {}
            if (!(window.MediaSource && MediaSource.isTypeSupported)) return null;  // нет MSE -> fail-open
            var v = probeVideoTrack(probe);
            var main8  = ['hvc1.1.6.L93.B0',  'hev1.1.6.L93.B0'];   // Main   (8-bit)
            var main10 = ['hvc1.2.4.L120.90', 'hev1.2.4.L120.90'];  // Main10 (10-bit / HDR)
            if (probeIsTenBit(v)) {
                if (!_hevcUndecodable(main10)) return null;                          // есть Main10-декодер -> играем
                return hdrScreen() ? T('HEVC 10-bit/HDR не декодируется этим браузером') : T('HEVC 10-bit не декодируется этим браузером');
            }
            if (!_hevcUndecodable(main8.concat(main10))) return null;                // 8-бит: любой HEVC-декодер сойдёт
            return T('HEVC (H.265) не декодируется этим браузером');
        } catch (e) { return null; }                                                // любая неожиданность -> играем
    }
    function releaseGstTask(id) {                                                    // освободить неиспользуемую /gst/ задачу
        try {
            if (id == null) return;
            var net = new Lampa.Reguest(); net.timeout(5000);
            net.native('{localhost}/gst/remove?id=' + id, function () {}, function () {});
        } catch (e) {}
    }

    // ===== HDR-бейдж =====
    // «Если HDR поддерживается — выводить значок». Когда играем HDR-файл И экран реально выводит HDR
    // (matchMedia dynamic-range: high), показываем значок HDR10 / HLG / Dolby Vision в углу плеера на
    // несколько секунд (как это делают стрим-сервисы). На SDR-экране значок НЕ показываем — там HDR не выводится.
    var _hdrBadge = null, _hdrWait = null;
    function hdrKindLabel(v) {
        if (!v) return null;
        if (gprop(v, 'isDolbyVision') === true) return 'Dolby Vision';
        var t = gprop(v, 'videoTransfer');
        if (t === 2 || /pq|2084/i.test((t || '') + '')) return 'HDR10';
        if (t === 3 || /hlg/i.test((t || '') + '')) return 'HLG';
        if (gprop(v, 'isHdr') === true) return 'HDR';
        return null;
    }
    function clearHdrWait() { if (_hdrWait) { clearInterval(_hdrWait); _hdrWait = null; } }
    function removeHdrBadge() {
        clearHdrWait();
        try { if (_hdrBadge && _hdrBadge.parentNode) _hdrBadge.parentNode.removeChild(_hdrBadge); } catch (e) {}
        _hdrBadge = null;
    }
    function renderHdrBadge(label) {
        removeHdrBadge();
        var b = document.createElement('div');
        b.className = 'lampac-hdr-badge';
        b.textContent = label;
        // ниже верхней панели (часы/название), справа — чтобы ничего не перекрывать
        b.style.cssText = 'position:fixed;top:5em;right:2.2em;z-index:99999;padding:.28em .7em;border-radius:.35em;' +
            'font-family:sans-serif;font-size:1.35em;font-weight:800;letter-spacing:.06em;color:#141414;' +
            'background:linear-gradient(135deg,#ffe27a,#e0a400);box-shadow:0 3px 14px rgba(0,0,0,.55);' +
            'opacity:0;transition:opacity .45s ease;pointer-events:none;';
        document.body.appendChild(b);
        _hdrBadge = b;
        setTimeout(function () { if (_hdrBadge === b) b.style.opacity = '1'; }, 60);
        setTimeout(function () {
            if (_hdrBadge === b) { b.style.opacity = '0'; setTimeout(function () { if (_hdrBadge === b) removeHdrBadge(); }, 600); }
        }, 6000);
    }
    // Значок показываем ТОЛЬКО когда HDR реально работает на клиенте: файл HDR, экран в HDR-режиме
    // (matchMedia dynamic-range: high), И браузер уже декодировал ТЕКУЩИЙ кадр (readyState>=2 -> HDR-картинка
    // реально на экране; до этого = спиннер/буфер). Диагностика в консоль (F12) показывает, какой гейт не прошёл.
    function showHdrBadge(probe) {
        try {
            var v = probeVideoTrack(probe);
            var isHdr = !!(v && gprop(v, 'isHdr') === true);
            var label = hdrKindLabel(v) || 'HDR';
            try { console.log('[lampac HDR] check: isHdr=' + isHdr + ' kind=' + label + ' hdrScreen=' + hdrScreen()); } catch (e) {}
            if (!isHdr) return;                                 // файл не HDR — значка нет никогда
            clearHdrWait();
            var tries = 0, noScreen = 0;
            _hdrWait = setInterval(function () {
                tries++;
                try {
                    if (!hdrScreen()) {                          // дисплей/ОС не в HDR-режиме -> HDR не выводится
                        if (++noScreen >= 6) {                  // короткая отсрочка на случай позднего включения HDR
                            try { console.log('[lampac HDR] экран НЕ в HDR-режиме -> значок не показан (включите HDR в настройках ОС)'); } catch (e) {}
                            clearHdrWait();
                        }
                        return;
                    }
                    noScreen = 0;
                    var vid = document.querySelector('video');
                    var rs = vid ? vid.readyState : -1;
                    if (vid && !vid.error && rs >= 2) {          // текущий кадр декодирован -> HDR реально на экране
                        clearHdrWait();
                        renderHdrBadge(label);
                        try { console.log('[lampac HDR] ЗНАЧОК ПОКАЗАН: ' + label); } catch (e) {}
                        return;
                    }
                    if (tries % 10 === 0) { try { console.log('[lampac HDR] жду декодер: video=' + (!!vid) + ' readyState=' + rs + ' error=' + !!(vid && vid.error)); } catch (e) {} }
                } catch (e) {}
                if (tries > 300) { try { console.log('[lampac HDR] сдался (~150с без HDR-воспроизведения)'); } catch (e) {} clearHdrWait(); }
            }, 500);
        } catch (e) {}
    }

    function handlePlayerStart(e) {
        _playerClosed = false;   // новый запуск -> сбрасываем гвард «плеер закрыт» для async-колбэков /gst/add
        // ===== Персист списка серий =====
        // При переключении серии стартующий элемент часто идёт БЕЗ полного playlist (Lampa зовёт
        // Player.play(element) отдельно от Player.playlist(list)), а Player.close() уже очистил PlayerPlaylist ->
        // Lampa (play$1: data.playlist ? set(it) : set(get())) видит пусто и ТЕРЯЕТ список. Поэтому:
        //  1) захватываем последний НЕПУСТОЙ список в lastKnownPlaylist (переживает close, это модульная var);
        //  2) ВОССТАНАВЛИВАЕМ его прямо в e.data.playlist, если у стартующего элемента список пуст/короче —
        //     тогда список переживает ЛЮБОЙ путь (gst-переобёртку И ранний выход по /gst/-url ниже).
        try {
            var _live = (typeof Lampa.PlayerPlaylist !== 'undefined' && Lampa.PlayerPlaylist.get) ? Lampa.PlayerPlaylist.get() : null;
            var _pl = (e && e.data && e.data.playlist && e.data.playlist.length) ? e.data.playlist
                    : (_live && _live.length ? _live : null);
            if (_pl && _pl.length) lastKnownPlaylist = _pl.slice();   // capture ДО restore -> новый сериал не берёт старый список

            if (e && e.data && lastKnownPlaylist.length &&
                (!e.data.playlist || e.data.playlist.length < lastKnownPlaylist.length)) {
                e.data.playlist = flatPlaylist(lastKnownPlaylist);   // e.data обычно сам в этом списке -> копии
            }
        } catch (x) {}

        var device = gstDevice();
        if (!device || !e || !e.data || nativeVideo(e.data)) return;

        // This 'create' event fires BEFORE the client picks inner-vs-external: with an EXTERNAL player chosen for this
        // play type (player_torrent for torrents, player for online) we must stay out, otherwise we'd hijack every play
        // into the built-in one and the external mode would never work.
        if (!ourPlayer(e.data)) return;
        _open = null;

        if (device === 'tv') {
            setTimeout(function () { try { if (!_playerClosed && gstPlaydata() === e.data) tvSound(e.data); } catch (x) {} }, 400);
            return;
        }

        // ===== [FIX #1] Watchdog'и для СЛЕДУЮЩИХ серий =====
        // Следующая серия сериала играет через обёртку /gst/start.m3u8 (createPlaylist), МИНУЯ gstPlay -> у неё
        // НЕТ клиентских watchdog'ов (их получает лишь ПЕРВАЯ серия внутри gstPlay). Без них «голое»
        // воспроизведение: недекодируемый кодек = спиннер НАВСЕГДА (нет ухода во внешний плеер), а застой не
        // лечится (нет перескока дыр/пересоздания мёртвой задачи). isMkvSource тут = false (url = start.m3u8,
        // не .mkv), поэтому обрабатываем ДО него. Ставим тот же спаснабор по сырому /ts/ из url_orig.
        // (heartbeat пропускаем: task id спрятан за редиректом start.m3u8; сегменты держат/пересобирают задачу.)
        // Готовый поток («Автопоиск» переходит с онлайн-источника) приходит сразу адресом задачи.
        if (e.data && /\/gst\/(start|\d+\/master)\.m3u8/.test(String(e.data.url)) && e.data.url_orig) {
            try {
                var _ep = toPlaySource(e.data.url_orig);
                var _epAm = String(e.data.url).match(/[?&]audio=(\d+)/);
                var _epA = _epAm ? parseInt(_epAm[1]) : null;
                disarmFallback();
                gstPlace(resumeTimeFor(e.data), 60000);
                armExternalFallback(_ep, e.data);
                armResumeSeek(e.data);
                _recoverN = 0;
                armStallWatch(_ep, _epA, e.data);
                armAutoplayUnblock();
            } catch (_wd) {}
            return;
        }

        if (isMkvSource(e.data)) {
            if (e.data.url.indexOf('/gst/') != -1 || e.data.url.indexOf('.m3u8') != -1)
                return;

            // AVI СРАЗУ во внешний плеер — не ремуксится, транскод отключён, /gst/ его всё равно не сыграет.
            if (isAviSource(e.data)) {
                e.abort();
                setTimeout(function () {
                    try { Lampa.Player.close(); } catch (er) {}
                    disarmFallback();
                    offerAbrOrExternal(toPlaySource(e.data.url), e.data, T('AVI не воспроизводится в веб-плеере'));
                }, 10);
                return;
            }

            e.abort()
            openingShow(e.data, T('Получение потока…'), null);

            setTimeout(function () {
                Lampa.Player.close();

                // [FIX #3] «Назад» во время «Получение списка аудио…» -> помечаем отмену: колбэк /gst/add (до 40с)
                // не должен переоткрывать плеер и обязан освободить уже созданную серверную задачу.
                var _cancelled = false;
                var _addAttempt = 0;   // [FIX] холодный торрент: заголовок ещё не буферизнулся -> проба «probe» -> ретраим
                var _patience = gstPatience(e.data);
                var src = e.data.url.replace(/&(preload|stat|m3u)/g, '&play');
                disarmFallback();   // сброс состояния fallback для нового воспроизведения

                function _gstAdd() {
                openingShow(e.data, _addAttempt === 0 ? T('Получение потока…') : T('Буферизация торрента… {n} из {m}', { n: _addAttempt + 1, m: _patience.tries + 1 }),
                    function () { _cancelled = true; });

                var network = new Lampa.Reguest();
                network.timeout(_patience.wait);

                // сразу с той озвучкой, на которой смотрели: иначе сервер готовил первую, а потом нужную
                var _was = Lampa.Storage.cache('lampac_gst_audio', 5000, {}), _wasA = _was[src] != null ? _was[src] : _was[String(e.data.url || '')];
                network.native(account('{localhost}/gst/add?linkencode=' + encodeURIComponent(Lampa.Base64.encode(src))) + '&audio=' + (_wasA || 0), function (response) {
                    var json = typeof response === 'string' ? JSON.parse(response) : response;
                    // [FIX #3] пользователь отменил загрузку -> не открывать плеер, освободить созданную задачу
                    // (или пока сервер отвечал, включили другое видео)
                    if (_cancelled) { try { if (json && json.id) releaseGstTask(json.id); } catch (e) {} return; }
                    if (!json || !json.id || !json.hls) {
                        var _r0 = (json && (json.error || json.message)) || '';
                        // «probe»/буферизация: торрент ещё грузится -> повторяем; постоянные причины -> внешний плеер
                        if (_addAttempt < _patience.tries && gstTransientProbe(_r0)) { _addAttempt++; setTimeout(function () { if (!_cancelled) _gstAdd(); }, _patience.pause + _addAttempt * 2000); return; }
                        openingHide();
                        if (gstTransientProbe(_r0)) lostStream(src, e.data, gstReadableReason(_r0), 0);
                        else offerExternal(src, e.data, gstReadableReason(_r0));
                        return;
                    }

                    // Проактивная проверка декодера HEVC (fail-open): если браузер ТОЧНО не тянет — сразу
                    // внешний плеер/честное сообщение, без 30-сек ожидания. Edge/Safari/умеющие проходят насквозь.
                    var _capReason = hevcDecodeBlockReason(json.probe);
                    if (_capReason) {
                        openingHide();
                        releaseGstTask(json.id);
                        offerAbrOrExternal(src, e.data, _capReason);
                        return;
                    }

                    // Всё построение аудио-дорожек и запуск ВСТРОЕННОГО плеера — внутри _proceedInner, чтобы для
                    // HDR-файла можно было сперва показать окно выбора плеера и при выборе «внешний» уйти в него,
                    // НЕ запуская встроенный (иначе HDR играет в SDR / может зависнуть на неподдержимом HEVC).
                    var _proceedInner = function () {

                    var tracks = json.probe && Array.isArray(json.probe.tracks)
                        ? json.probe.tracks
                        : [];

                    var items = tracks
                        .filter(function (track) {
                            return track && track.type === 'audio';
                        })
                        .map(function (track, index) {
                            return formatAudioItem(track, index);
                        });

                    

                    delete e.data.torrent_hash;
                    e.data.hls_type = 'hlsjs';
                    e.data.hls_manifest_timeout = 90000;

                    var akey = String(e.data.url || ''); // stable per torrent file
                    var audioMap = Lampa.Storage.cache('lampac_gst_audio', 5000, {});

                    function gstPlay(audioIndex) {
                        e.data.url_orig = e.data.url;
                        e.data.url = json.hls + (audioIndex != null ? ('?audio=' + audioIndex) : '');
                        // для меню «Дорожки» в плеере: источник задачи и уже готовая проба
                        try {
                            var _tid = gstTaskOf(json.hls);
                            if (_tid) _gstRawByTask[_tid] = toPlaySource(e.data.url_orig);
                            if (json.probe) _gstProbes[toPlaySource(e.data.url_orig)] = json.probe;
                        } catch (_r) {}

                        // Build the gst-wrapped chain from the raw /ts/ playlist, then REPLACE e.data.playlist
                        // with it BEFORE play(). play$1 does `if (data.playlist) PlayerPlaylist.set(data.playlist)`
                        // inside its (possibly ad-deferred) preroll callback; if data.playlist is still the raw
                        // /ts/ chain, that deferred set clobbers the wrapped chain set via Player.playlist()
                        // below — so the next episode would re-transcode and re-prompt the audio track. Setting
                        // it up-front makes both writers agree and kills the ad-timing race. (createPlaylist
                        // reads data.playlist, so compute `wrapped` first, then reassign.)
                        // При переключении серии Lampa НЕ передаёт e.data.playlist (это одиночный элемент), а
                        // Player.close() выше мог очистить PlayerPlaylist -> берём захваченный ДО close список
                        // (lastKnownPlaylist), иначе список серий пропадёт после смены серии.
                        if (!e.data.playlist || !e.data.playlist.length) {
                            var live = (typeof Lampa.PlayerPlaylist !== 'undefined' && Lampa.PlayerPlaylist.get) ? Lampa.PlayerPlaylist.get() : null;
                            if (!live || !live.length) live = lastKnownPlaylist;   // фолбэк на захваченную копию
                            if (live && live.length) e.data.playlist = flatPlaylist(live);
                        }
                        var wrapped = createPlaylist(e.data, audioIndex != null ? audioIndex : json.audioIndex);
                        if (wrapped && wrapped.length) e.data.playlist = wrapped;

                        gstPlace(resumeTimeFor(e.data), 60000);   // видео начнётся сразу с места, на котором остановились
                        Lampa.Player.play(e.data);
                        setTimeout(function () { try { if (!Lampa.Player.opened()) openingHide(); } catch (x) {} }, 3000);   // запуск перехватил другой плагин
                        // НЕ затираем список серий пустым массивом (если серий нет — оставляем как есть)
                        if (wrapped && wrapped.length) Lampa.Player.playlist(wrapped);

                        // FIX «Следующая серия — не та (включается S01E02 вместо соседней)»:
                        // проигрываемый url тут = /gst/{id}/master.m3u8, а элементы плейлиста — обёртки
                        // /gst/start.m3u8. PlayerPlaylist ищет текущую серию по (item.url == current) и НЕ находит
                        // её -> _position остаётся 0 -> next() отдаёт playlist[1] (обычно S01E02), а не реальную
                        // соседнюю серию. Указываем current на ОБЁРТКУ текущей серии и пере-set'им список — тогда
                        // позиция находится и next()/prev() идут по-настоящему рядом. Проигрываемый url НЕ трогаем
                        // (master.m3u8 играет напрямую; обратная перемотка через start.m3u8-обёртки остаётся живой,
                        // т.к. master.m3u8 мёртвой задачи не пересобирается при живом другом потоке того же uid).
                        try {
                            if (wrapped && wrapped.length && Lampa.PlayerPlaylist && Lampa.PlayerPlaylist.url && Lampa.PlayerPlaylist.set && e.data.url_orig) {
                                // [FIX #4] сопоставляем по СТАБИЛЬНОЙ сущности серии (link=<хеш торрента> + index=<файл>),
                                // а НЕ по всей строке url_orig: у запущенного элемента и элемента плейлиста порядок/
                                // кодировка query-параметров могут отличаться -> строгое === промахивалось бы и позиция
                                // снова не находилась (возврат бага «не та серия»). Нет link -> запас: норм. строка.
                                var _ident = function (u) {
                                    u = String(u || '');
                                    var lk = (u.match(/[?&]link=([^&]+)/) || [])[1] || '';
                                    var ix = (u.match(/[?&]index=(\d+)/) || [])[1] || '';
                                    return lk ? (lk + '#' + ix) : toPlaySource(u);
                                };
                                var _curId = _ident(e.data.url_orig), _curW = null;
                                for (var _wi = 0; _wi < wrapped.length; _wi++) {
                                    if (wrapped[_wi].url_orig && _ident(wrapped[_wi].url_orig) === _curId) { _curW = wrapped[_wi]; break; }
                                }
                                if (_curW) { Lampa.PlayerPlaylist.url(_curW.url); Lampa.PlayerPlaylist.set(wrapped); }
                            }
                        } catch (_pp) {}

                        taskId = json.id;
                        startHeartbeat();
                        // если /gst/ не запустится за 30с или кодек не декодится — предложить внешний плеер с прямой /ts/
                        armExternalFallback(toPlaySource(e.data.url_orig), e.data);
                        // восстановить сохранённую позицию (Продолжить) когда видео готово — Lampa сеет слишком рано
                        armResumeSeek(e.data);
                        // значок HDR10/HLG/Dolby Vision, если файл HDR и экран реально выводит HDR
                        showHdrBadge(json.probe);
                        // восстановление при застое: перескок дыр resume + пересоздание умершей задачи
                        _recoverN = 0;
                        armStallWatch(toPlaySource(e.data.url_orig), (audioIndex != null ? audioIndex : json.audioIndex), e.data);
                        // разблокировать autoplay, если браузер заблокировал программный play() (авто-resume)
                        armAutoplayUnblock();
                        // холодный торрент: если master.m3u8 не загрузился (задача умерла) — авто-пересоздать, не падать
                        armManifestRetry(toPlaySource(e.data.url_orig), (audioIndex != null ? audioIndex : json.audioIndex), e.data);
                        // отдать WatchTogether-плагину СТАБИЛЬНЫЙ исходный /ts/ URL (для расшаривания комнаты):
                        // сам /gst/-адрес эфемерный (per-uid, пересоздаётся) и для гостя даёт 404.
                        try { window.lampac_gst_source = toPlaySource(e.data.url_orig); } catch (e) {}
                        var before = _onClose;
                        Lampa.Player.callback(function () {
                            backFromPlayer(before);
                            e.data.url = e.data.url_orig;
                            Lampa.PlayerPlaylist.get().forEach(function (p) {
                                if (p.url_orig) p.url = p.url_orig; // only gst-wrapped items carry url_orig; raw
                                                                    // autoResume/native items must not be nulled
                            });
                        });
                    }

                    // Remembered audio track for this file -> play straight away, NO prompt. Fixes the repeated
                    // "Выберите аудиодорожку" and lets auto-resume go straight into the video.
                    // ключ &play пишет и окно выбора, и меню «Дорожки» в плеере (последний выбор), &preload — старые записи
                    var savedAudio = audioMap[toPlaySource(akey)] != null ? audioMap[toPlaySource(akey)] : audioMap[akey];
                    // first the voice chosen last for this title, in whichever of its files
                    var voice = gstVoice(json.probe, savedAudio != null ? Number(savedAudio) : -1, e.data);
                    if (voice >= 0) savedAudio = voice;
                    if (savedAudio != null && items.some(function (i) { return i.audioIndex == savedAudio; })) {
                        gstPlay(savedAudio);
                        return;
                    }

                    if (!items.length || items.length == 1) {
                        gstPlay(null);
                        return;
                    }

                    openingHide();
                    var last_controller = Lampa.Controller.enabled().name

                    Lampa.Select.show({
                        id: 'gst_audio', // AutoSearch answers this window itself; its title is in the viewer's language
                        title: T('Выберите аудиодорожку'),
                        items: items,
                        onSelect: function (item) {
                            Lampa.Select.close();
                            var picked = item.audioIndex, auto = document.body.classList.contains('mxa-voice');
                            if (auto) { var kept = gstVoice(json.probe, picked, e.data); if (kept >= 0) picked = kept; }   // the voice this title is watched in
                            audioMap[akey] = picked;
                            audioMap[toPlaySource(akey)] = picked;   // ключ меню «Дорожки» в плеере
                            Lampa.Storage.set('lampac_gst_audio', audioMap); // remember the choice for next time
                            // ...and in the title's other files, unless it was AutoSearch that answered
                            try {
                                var t = gstAudioTracks(json.probe)[item.audioIndex];
                                if (!auto) window.lampac_voice.keep({ lang: t.language || '', title: t.title || '' }, item.audioIndex, items.length, e.data.card);
                            } catch (x) {}
                            gstPlay(picked);
                        },
                        onBack: function () {
                            try { releaseGstTask(json.id); } catch (e) {}   // [FIX #2] отмена выбора дорожки -> освободить серверную задачу
                            Lampa.Controller.toggle(last_controller)
                        }
                    });

                    }; // ===== конец _proceedInner =====

                    // HDR -> сперва окно выбора: внешний плеер (родной HDR устройства) ИЛИ встроенный (SDR).
                    // Не-HDR -> сразу встроенный, как раньше. В браузере (нет внешнего плеера) offerPlayerChoice
                    // сам вызовет _proceedInner. Выбор «внешний» освобождает уже созданную /gst/-задачу.
                    if (isHdrProbe(json.probe) && window.AndroidJS && typeof AndroidJS.openPlayer === 'function') openingHide();
                    if (isHdrProbe(json.probe))
                        offerPlayerChoice(src, e.data, _proceedInner, function () { releaseGstTask(json.id); });
                    else
                        _proceedInner();
                }, function (error) {
                    // причина отказа приходит телом ответа сервера (502)
                    var reason = '';   // пусто = сервер причины не назвал: по ней решаем, поэтому слова для зрителя только в самом конце
                    try {
                        var t = error && (error.responseText || (typeof error === 'string' ? error : error.message));
                        if (t && String(t).trim() && String(t).length < 300) reason = String(t).trim();
                    } catch (e) {}
                    // «probe»/таймаут = холодный торрент ещё буферизуется -> ретрай (до 5 раз с ростом паузы);
                    // постоянные причины (нет аудио / контейнер / кодек) -> сразу внешний плеер с понятным текстом.
                    if (_cancelled) return;
                    if (_addAttempt < _patience.tries && gstTransientProbe(reason)) { _addAttempt++; setTimeout(function () { if (!_cancelled) _gstAdd(); }, _patience.pause + _addAttempt * 2000); return; }
                    openingHide();
                    if (gstTransientProbe(reason)) lostStream(src, e.data, reason ? gstReadableReason(reason) : T('Файл не удаётся открыть'), 0);
                    else offerExternal(src, e.data, reason ? gstReadableReason(reason) : T('Файл не удаётся открыть'));
                });
                }   // ===== конец _gstAdd =====
                _gstAdd();
            }, 10);
        }
    }

    function handlePlayerDestroy() {
        _playerClosed = true;   // [FIX #3] плеер закрыт -> async-колбэки /gst/add НЕ должны его переоткрывать
        dropGstSwitch();
        if (_repair) { _repair.stop(); _repair = null; }
        _open = null;
        disarmFallback();
        clearManifestRetry();
        clearResume();
        clearStallWatch();
        clearAutoplayUnblock();
        removeHdrBadge();
        try { window.lampac_gst_source = null; } catch (e) {}
        stopHeartbeat();
        if (taskId != null) {
            var network = new Lampa.Reguest();
            network.timeout(5000);
            network.native('{localhost}/gst/remove?id=' + taskId, function (response) { }, function (error) { });
            taskId = null;
        }
    }

    // ===== Fallback во ВНЕШНИЙ Android-плеер, когда встроенный + /gst/ не тянет =====
    // Если приложение — Lampa APK (есть AndroidJS.openPlayer) И видео через /gst/ не запустилось за 30с ИЛИ
    // браузер/ExoPlayer не смог декодировать кодек — предлагаем открыть ПРЯМУЮ ссылку TorrServer (/ts/) во
    // внешнем плеере (MX/VLC…): нативное декодирование любого кодека, НОЛЬ нагрузки на сервер (без транскода).
    var _fbPoll = null, _fbT0 = 0, _fbOffered = false, _resumeIv = null;
    function disarmFallback() {   // чистит ТОЛЬКО fallback внешнего плеера (не resume-seek — иначе гонка)
        if (_fbPoll) { clearInterval(_fbPoll); _fbPoll = null; }
        _fbOffered = false;
    }
    function clearResume() { if (_resumeIv) { clearInterval(_resumeIv); _resumeIv = null; } }

    // ===== Восстановление позиции (Продолжить) для /gst/ VOD =====
    // БАГ: Lampa сеет на сохранённую позицию СЛИШКОМ РАНО — у on-demand /gst/ VOD длительность видео ещё не
    // известна в момент сида, seek теряется -> плеер играет с 0 (грузит seg 1,2,3… с начала = «вечная загрузка»,
    // позиция не возвращается). Сервер при этом отдаёт любой середин­ный сегмент мгновенно. Фикс: сами форсируем
    // seek на сохранённую позицию, но ТОЛЬКО когда <video> готов (duration известна). Позицию берём из
    // data.timeline.time, иначе — из Lampa.Timeline по хэшу фильма (Utils.hash(original_title), как native).
    function resumeTimeFor(data) {
        var t = 0, tl = data && data.timeline;
        try {
            // «Начать с начала» и «Спрашивать» решает сама Lampa; досмотренное (от 90 %) она начинает сначала
            var how = Lampa.Storage.field('player_timecode');
            if (how === 'again' || how === 'ask') return 0;
            if (tl && tl.percent >= 90) return 0;
        } catch (e) {}
        try { t = parseFloat((tl && tl.time) || 0) || 0; } catch (e) {}
        if (t >= 10) return t;
        try {
            var h = (tl && tl.hash) || null;
            if (!h && data && data.original_title && Lampa.Utils && Lampa.Utils.hash) h = Lampa.Utils.hash(data.original_title);
            if (h && Lampa.Timeline && Lampa.Timeline.view) { var tv = Lampa.Timeline.view(h); if (tv && tv.time > 10 && !(tv.percent >= 90)) return tv.time; }
        } catch (e) {}
        return t;
    }
    function armResumeSeek(data) {
        if (_resumeIv) { clearInterval(_resumeIv); _resumeIv = null; }
        var t = resumeTimeFor(data);
        if (!t || t < 10) return;                                   // нечего восстанавливать (смотрим с начала)
        var tries = 0;
        _resumeIv = setInterval(function () {
            tries++;
            try {
                var v = document.querySelector('video');
                if (v && v.duration && isFinite(v.duration) && v.readyState >= 1) {
                    // сеем только если плеер реально в начале (Lampa не сместил) и цель в пределах длительности
                    if ((v.currentTime || 0) < t - 5 && t < v.duration - 2) { try { v.currentTime = t; } catch (e) {} }
                    clearInterval(_resumeIv); _resumeIv = null; return;
                }
            } catch (e) {}
            if (tries > 60) { clearInterval(_resumeIv); _resumeIv = null; }   // ~30с максимум
        }, 500);
    }
    function resolveExtUrl(url) {
        url = String(url || '');
        try { url = url.replace(/\{localhost\}/g, window.location.protocol + '//' + window.location.host); } catch (e) {}
        return url.replace(/\{token\}/g, '');   // внешний плеер идёт мимо сетевого слоя Lampa -> убираем плейсхолдеры
    }
    function launchExternal(url, data) {
        try {
            var u = resolveExtUrl(url);
            var title = (data && (data.title || (data.card && (data.card.title || data.card.name)))) || '';
            var payload = { url: u, title: title, timeline: data && data.timeline, subtitles: data && data.subtitle };
            if (window.AndroidJS && typeof AndroidJS.openPlayer === 'function') AndroidJS.openPlayer(u, JSON.stringify(payload));
            else Lampa.Noty.show(T('Внешний плеер доступен только в приложении Lampa'));
        } catch (e) { try { Lampa.Noty.show(T('Не удалось открыть внешний плеер')); } catch (er) {} }
    }
    // The stream is lost (a dead release, TorrServer let it go, the task can't be made again), not «this device can't
    // decode it»: AutoSearch adds the release again or takes the next one, in the open player and from the same second.
    // Nothing to look after there (no plugin, not its play): the old way, the external player or a message.
    function lostStream(directTs, data, reason, at) {
        if (_fbOffered) return;
        var a = window.mx_auto, v = null;
        try { v = document.querySelector('video'); } catch (e) {}
        var played = Math.max(at || 0, (v && v.currentTime) || 0);
        try {
            if (a && typeof a.rescue === 'function') {
                clearStallWatch(); clearManifestRetry();
                if (_fbPoll) { clearInterval(_fbPoll); _fbPoll = null; }
                if (a.rescue({ at: played, cold: played < 1, data: data, giveup: function () { offerExternal(directTs, data, reason); } })) return;
            }
        } catch (e) {}
        offerExternal(directTs, data, reason);
    }
    function offerExternal(directTs, data, reason) {
        if (_fbOffered) return; _fbOffered = true;
        if (_fbPoll) { clearInterval(_fbPoll); _fbPoll = null; }
        // Внешний плеер можно вызвать ТОЛЬКО из APK. В браузере — честно сообщаем, что кодек не тянется.
        if (!(window.AndroidJS && typeof AndroidJS.openPlayer === 'function')) {
            try { Lampa.Loading.stop(); } catch (e) {}
            try { Lampa.Player.close(); } catch (e) {}
            try { Lampa.Noty.show((reason || T('Кодек не поддерживается')) + '. ' + T('В браузере он не декодируется — откройте на ТВ или в приложении Lampa (там декодирует железо устройства).')); } catch (e) {}
            return;
        }
        try {
            var last = Lampa.Controller.enabled().name;
            Lampa.Select.show({
                title: T('Внешний плеер'),
                subtitle: (reason || T('Кодек не поддерживается веб-плеером')) + '. ' + T('Открыть напрямую в стороннем плеере? Там декодирует само устройство.'),
                items: [{ title: T('Открыть во внешнем плеере'), ext: true }, { title: T('Отмена') }],
                onSelect: function (item) {
                    try { Lampa.Select.close(); } catch (e) {}
                    if (item.ext) { try { Lampa.Player.close(); } catch (e) {} launchExternal(directTs, data); }
                    else { try { Lampa.Controller.toggle(last); } catch (e) {} }
                },
                onBack: function () { try { Lampa.Controller.toggle(last); } catch (e) {} }
            });
        } catch (e) {}
    }
    // Файл HDR? (PQ/HLG/Dolby Vision — как в showHdrBadge). Именно HDR, а не любой 10-bit.
    function isHdrProbe(probe) {
        try { var v = probeVideoTrack(probe); return !!(v && gprop(v, 'isHdr') === true); } catch (e) { return false; }
    }
    // ===== Выбор плеера для HDR =====
    // Пользователь сам решает, ГДЕ смотреть HDR: внешний плеер (MX/VLC/ExoPlayer) декодирует HEVC/HDR
    // железом устройства и СОХРАНЯЕТ HDR при НУЛЕВОЙ нагрузке на сервер; встроенный веб-плеер тянет через
    // /gst/-ремукс, но покажет в SDR и на части приставок HEVC не декодирует (может не запуститься). Поэтому
    // не решаем за пользователя и не зависаем молча — показываем окно с честным выбором. Внешний плеер есть
    // только в APK; в браузере (openPlayer нет) выбора нет — просто играем встроенным (onInner).
    // On an iPhone or iPad the built-in player is Apple's own decoder (WebKit/AVFoundation): HEVC and HDR10/HLG play
    // in HDR there, so the question has nothing to choose between. (The MovixioBot app never gets here: its ExoPlayer
    // plays the file itself, nativeVideo above.)
    function appleScreen() {
        try {
            var ua = navigator.userAgent || '';
            return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
        } catch (e) { return false; }
    }
    function offerPlayerChoice(directTs, data, onInner, onBeforeExternal) {
        if (!(window.AndroidJS && typeof AndroidJS.openPlayer === 'function') || appleScreen()) { onInner(); return; }
        try {
            var last = Lampa.Controller.enabled().name;
            Lampa.Select.show({
                title: T('HDR видео'),
                subtitle: T('HDR поддерживается только во внешнем плеере — там его декодирует железо устройства (ТВ/приставка) и HDR сохраняется. Встроенный веб-плеер покажет в SDR и может не запуститься. Где смотреть?'),
                items: [
                    { title: T('Внешний плеер — HDR (рекомендуется)'), ext: true },
                    { title: T('Встроенный плеер — SDR'), inner: true },
                    { title: T('Отмена') }
                ],
                onSelect: function (item) {
                    try { Lampa.Select.close(); } catch (e) {}
                    if (item.ext) {
                        if (onBeforeExternal) { try { onBeforeExternal(); } catch (e) {} }
                        try { Lampa.Player.close(); } catch (e) {}
                        launchExternal(directTs, data);
                    }
                    else if (item.inner) { onInner(); }
                    // [FIX #2] отмена -> НЕ играем встроенным, значит созданная /gst/-задача не нужна: освобождаем её
                    else { if (onBeforeExternal) { try { onBeforeExternal(); } catch (e) {} } try { Lampa.Player.close(); } catch (e) {} try { Lampa.Controller.toggle(last); } catch (e) {} }
                },
                onBack: function () { if (onBeforeExternal) { try { onBeforeExternal(); } catch (e) {} } try { Lampa.Player.close(); } catch (e) {} try { Lampa.Controller.toggle(last); } catch (e) {} }
            });
        } catch (e) { onInner(); }
    }
    function armExternalFallback(directTs, data) {
        disarmFallback();
        if (!directTs || directTs.indexOf('/ts/') === -1) return;   // только прямой торрент-источник
        // Работает и в APK, и в БРАУЗЕРЕ. В APK offerExternal предложит внешний плеер (нативное декодирование);
        // в браузере — честно скажет «откройте на ТВ/в приложении» и закроет плеер, ВМЕСТО вечного зависания на
        // неподдержимом кодеке (Chrome не декодит HEVC: hls.js исчерпывает recoverMediaError → v.error, но раньше
        // в браузере этот v.error никто не ловил → спиннер навсегда). Progress-aware: «залипло» = НЕТ прогресса
        // 30с подряд (а не «прошло 30с с момента старта») — большой файл может долго буферить первый сегмент.
        _fbT0 = Date.now();
        var lastT = -1, lastProgress = Date.now();
        _fbPoll = setInterval(function () {
            try {
                if (playingAbr()) { disarmFallback(); return; }
                var v = document.querySelector('video');
                if (!v) { if (Date.now() - _fbT0 > 45000) disarmFallback(); return; }          // плеер закрыт — стоп
                var ct = v.currentTime || 0;
                if (ct > lastT + 0.05) { lastT = ct; lastProgress = Date.now(); }              // реальный прогресс воспроизведения
                if (ct > 1 && v.readyState >= 2 && !v.error) { disarmFallback(); return; }     // реально пошло — снять
                if (v.error && v.error.code === 2) { lostStream(directTs, data, T('Воспроизведение зависло'), ct); return; }      // сеть оборвала поток, кодек ни при чём
                if (v.error) { offerAbrOrExternal(directTs, data, T('Браузер не смог декодировать кодек')); return; }             // ошибка декодера
                if (Date.now() - lastProgress > 30000) { lostStream(directTs, data, T('Воспроизведение не началось за 30 секунд'), ct); return; } // 30с без прогресса
            } catch (e) {}
        }, 2000);
    }

    // ===== Восстановление воспроизведения (/gst/) при застое =====
    // Лечит два бага: (1) задача /gst/ умирает на сервере (bus-ошибка на транзиентном чтении с TorrServer) ->
    // сегменты 404 -> вечная загрузка; (2) при «Продолжить» seek попадает в дыру между keyframe'ами -> сервер
    // отдаёт сегмент, начинающийся чуть ВПЕРЕДИ seek-позиции -> MSE на точке playhead пусто -> 1 кадр + спиннер,
    // хотя сегменты грузятся (видно в сети). Стратегия: если буфер лежит впереди — перескочить в него; если
    // впереди пусто и буфер не растёт (мёртвая задача) — пересоздать задачу с resume на текущей позиции.
    var _stallIv = null, _stallT0 = 0, _stallCt0 = -1, _beLast = -1, _beGrowT0 = 0, _nudgeN = 0, _recoverN = 0, _gstRecover = null;
    // fork(abr): the player was switched to the ⚡ adaptive transcode (/abr/, abr container): the /gst/ watchdogs
    // below look at any <video> and must not "recover" that stream (recreate a gst task / offer the external player)
    function playingAbr() {
        try {
            var pd = Lampa.Player.playdata && Lampa.Player.playdata();
            return !!(pd && typeof pd.url === 'string' && pd.url.indexOf('/abr/') !== -1);
        } catch (e) { return false; }
    }
    function clearStallWatch() { if (_stallIv) { clearInterval(_stallIv); _stallIv = null; } _stallCt0 = -1; }
    function bufEnd(v) { try { return v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0; } catch (e) { return 0; } }
    function bufferedAhead(v) {              // начало буфера, лежащего ВПЕРЕДИ позиции (дыра), -1 если мы внутри, иначе null
        try {
            var ct = v.currentTime || 0;
            for (var i = 0; i < v.buffered.length; i++) {
                var s = v.buffered.start(i), e = v.buffered.end(i);
                if (ct >= s - 0.2 && ct < e) return -1;      // playhead ВНУТРИ буфера
                if (s > ct + 0.2) return s;                  // буфер начинается впереди -> дыра
            }
        } catch (e) {}
        return null;
    }
    function armStallWatch(src, audioIndex, data) {
        _gstRecover = { src: src, audioIndex: audioIndex, data: data };
        clearStallWatch();
        _stallT0 = Date.now(); _stallCt0 = -1; _nudgeN = 0; _beLast = -1; _beGrowT0 = Date.now();
        _stallIv = setInterval(function () {
            try {
                if (playingAbr()) { clearStallWatch(); return; }
                var v = document.querySelector('video');
                if (!v || v.paused || v.ended) { _stallT0 = Date.now(); _stallCt0 = v ? (v.currentTime || 0) : -1; return; }
                gstNow();
                if (_open || _repair) { _stallT0 = Date.now(); _stallCt0 = -1; _beGrowT0 = Date.now(); return; }   // видео ещё открывается: толкать нечего
                var ct = v.currentTime || 0, be = bufEnd(v), now = Date.now();
                if (be > _beLast + 0.3) { _beLast = be; _beGrowT0 = now; }              // буфер прирастает (данные идут)
                if (_stallCt0 < 0) { _stallCt0 = ct; _stallT0 = now; return; }
                var wall = (now - _stallT0) / 1000;
                if (wall < 4) return;                                                   // оцениваем окном ~4с
                var rate = (ct - _stallCt0) / wall;                                     // сек видео на сек реального времени
                if (rate >= 0.5) { _stallT0 = now; _stallCt0 = ct; _nudgeN = 0; _recoverN = 0; return; }   // играет нормально -> сбрасываем счётчик пересозданий (проблема ушла)
                // СТАЛЛ: за 4с продвинулись <50% (playhead застрял в дыре/буфере, даже если hls.js микро-дёргает на 0.1с)
                var ahead = bufferedAhead(v);
                if (ahead != null && ahead > 0 && (ahead - ct) < 120) {                 // данные лежат ВПЕРЕДИ (keyframe-дыра) -> прыжок
                    _stallT0 = now; _stallCt0 = -1; _nudgeN = 0;
                    try { v.currentTime = ahead + 0.1; if (v.play) v.play(); } catch (e) {}
                    try { console.log('[lampac gst] сталл: прыжок через дыру в буфер ' + ahead.toFixed(1) + 'с'); } catch (e) {}
                    return;
                }
                if (ahead === -1 && _nudgeN < 4) {                                       // playhead ВНУТРИ буфера, но стоит -> микро-скип бэд-точки
                    _nudgeN++; _stallT0 = now; _stallCt0 = -1;
                    try { v.currentTime = ct + 0.4; if (v.play) v.play(); } catch (e) {}
                    try { console.log('[lampac gst] сталл в буфере: скип +0.4с (' + _nudgeN + ')'); } catch (e) {}
                    return;
                }
                // прыжки не помогли / данных нет: пересоздать задачу, но лишь если буфер давно НЕ рос (не большой сегмент грузится)
                if (now - _beGrowT0 > 15000) recoverDeadTask(ct);
            } catch (e) {}
        }, 1000);
    }
    function recoverDeadTask(resumeAt) {
        if (!_gstRecover) { clearStallWatch(); return; }
        clearStallWatch();
        // новая задача по той же ссылке один раз уже не помогла -> дело в раздаче: её подключит заново (или возьмёт
        // следующую) «Автопоиск»; без него, как раньше, три попытки и внешний плеер
        if (_recoverN >= (window.mx_auto && window.mx_auto.rescue ? 1 : 3)) {                 // не зацикливаться
            try { console.log('[lampac gst] застой: восстановление не помогло (' + _recoverN + 'x)'); } catch (e) {}
            lostStream(_gstRecover.src, _gstRecover.data, T('Воспроизведение зависло'), resumeAt);
            return;
        }
        _recoverN++;
        var rec = _gstRecover, at = resumeAt > 1 ? resumeAt : gstNow();
        try { console.log('[lampac gst] поток завис, готовлю новый, с ' + at.toFixed(1) + 'с (попытка ' + _recoverN + ')'); } catch (e) {}
        dropGstSwitch();
        if (_repair) _repair.stop();
        gstPlace(at, 90000);   // пока готовится: место зрителя
        _repair = prepareGst(rec.src, rec.audioIndex || 0, function (err, reason, url, id) {
            _repair = null;
            if (_playerClosed || _gstRecover !== rec) return;   // закрыли или включили другую серию
            if (err === 'gone') { armStallWatch(rec.src, rec.audioIndex, rec.data); return; }   // включают другое; не включится, присмотрим дальше
            if (err) { lostStream(rec.src, rec.data, T('Не удалось перезапустить поток'), at); return; }
            openGst(rec.src, rec.audioIndex || 0, url, id, at);   // в том же плеере: второго запуска нет
        });
    }

    // ===== Авто-ретрай при «холодном» торренте =====
    // На свежесозданном/медленно раздаваемом торренте куски ещё НЕ скачаны -> gst-задача умирает ДО старта ->
    // master.m3u8 отдаёт 404 -> плеер падает намертво (armStallWatch молчит, т.к. видео ни разу не заиграло, а
    // armExternalFallback ждёт 30с и уводит во внешний). Здесь: через 7с проверяем — если видео не стартовало И
    // задача РЕАЛЬНО мертва (heartbeat 404) -> пересоздаём (recoverDeadTask), давая TorrServer добуферить. До 3
    // попыток (счётчик _recoverN общий с recoverDeadTask) -> внешний плеер. Живую-но-медленную задачу НЕ трогаем.
    var _manifestIv = null;
    function clearManifestRetry() { if (_manifestIv) { clearTimeout(_manifestIv); _manifestIv = null; } }
    function armManifestRetry(directTs, audioIndex, data) {
        clearManifestRetry();
        if (!directTs || directTs.indexOf('/ts/') === -1) return;          // только торрент-источник
        _gstRecover = { src: directTs, audioIndex: audioIndex, data: data };
        _manifestIv = setTimeout(function () {
            _manifestIv = null;
            try {
                if (_playerClosed || playingAbr()) return;
                var v = document.querySelector('video');
                if (v && (v.readyState >= 1 || (v.currentTime || 0) > 0.1 || bufEnd(v) > 0.1)) return;   // уже пошло
                if (taskId == null) { recoverDeadTask(0); return; }
                var net = new Lampa.Reguest(); net.timeout(6000);
                net.native('{localhost}/gst/' + taskId + '/heartbeat',
                    function () { /* задача жива, просто медленно буферится -> ждём (fallback подстрахует) */ },
                    function () { if (!_playerClosed) { try { console.log('[lampac gst] холодный торрент: задача мертва -> пересоздаю (попытка ' + (_recoverN + 1) + ')'); } catch (e) {} recoverDeadTask(0); } });
            } catch (e) {}
        }, 7000);
    }

    // ===== Разблокировка автозапуска (browser autoplay policy) =====
    // При «Продолжить»/авто-resume Lampa вызывает play() программно, но браузер (Edge/Chrome на десктопе)
    // блокирует автозапуск без жеста: "play() failed because the user didn't interact" -> видео ЗАГРУЖЕНО, но
    // стоит на 1 кадре + спиннер (юзер обходил это перемоткой на 5с — это и есть недостающий жест). Решение:
    // если сразу после старта видео на паузе и загружено -> ждём ЛЮБОЙ жест (клик/клавиша/тач/перемотка) и
    // запускаем play(). Одноразово, само снимается. Не мешает ручной паузе (слушатели ставятся только когда
    // мы сами инициировали воспроизведение, а оно не стартовало).
    var _autoplayCleanup = null, _autoplayPoll = null, _muteHint = null;
    function removeMuteHint() { try { if (_muteHint && _muteHint.parentNode) _muteHint.parentNode.removeChild(_muteHint); } catch (e) {} _muteHint = null; }
    function showMuteHint() {
        if (_muteHint) return;
        try {
            var b = document.createElement('div');
            b.textContent = T('🔇 Нажмите для звука');
            b.style.cssText = 'position:fixed;bottom:5em;left:50%;transform:translateX(-50%);z-index:99999;padding:.5em 1.1em;border-radius:2em;' +
                'font-family:sans-serif;font-size:1.15em;font-weight:600;color:#fff;background:rgba(0,0,0,.72);box-shadow:0 2px 12px rgba(0,0,0,.5);pointer-events:none;';
            document.body.appendChild(b); _muteHint = b;
        } catch (e) {}
    }
    function clearAutoplayUnblock() {
        if (_autoplayPoll) { clearInterval(_autoplayPoll); _autoplayPoll = null; }
        if (_autoplayCleanup) { try { _autoplayCleanup(); } catch (e) {} _autoplayCleanup = null; }
        removeMuteHint();
    }
    function armAutoplayUnblock() {
        clearAutoplayUnblock();
        var evs = ['pointerdown', 'mousedown', 'click', 'keydown', 'touchstart', 'wheel'];
        // По жесту: ТОЛЬКО вернуть звук, и ТОЛЬКО когда видео реально играет БЕЗ звука. НЕ вызываем play() (иначе
        // двойной тоггл с кнопкой Lampa -> 1 кадр). Гвард `v.muted && !v.paused` важен: без него ранний клик/скролл
        // во время преролла/загрузки снимал слушатели ДО старта -> к моменту, когда юзер жмёт, снимать звук уже
        // некому = «нет звука». Теперь ранние события игнорируются, слушатели живут до реального unmute.
        function onGesture() {
            try {
                var v = document.querySelector('video');
                if (!v || !v.muted || v.paused) return;              // ждём, пока реально не заиграет без звука
                v.muted = false;                                     // вернуть звук
                removeMuteHint();
                if (_autoplayCleanup) { try { _autoplayCleanup(); } catch (e) {} _autoplayCleanup = null; }   // выполнено -> снять слушатели
            } catch (e) {}
        }
        for (var i = 0; i < evs.length; i++) document.addEventListener(evs[i], onGesture, true);
        _autoplayCleanup = function () { for (var j = 0; j < evs.length; j++) document.removeEventListener(evs[j], onGesture, true); };
        // Браузер запрещает автозапуск СО ЗВУКОМ без жеста, но РАЗРЕШАЕТ без звука -> если play() со звуком отклонён,
        // играем БЕЗ звука (мгновенно, без замороженного кадра) + показываем подсказку; звук вернётся при 1-м жесте.
        var tries = 0, logged = false;
        _autoplayPoll = setInterval(function () {
            tries++;
            try {
                var v = document.querySelector('video');
                if (!v) { if (tries > 60 && _autoplayPoll) { clearInterval(_autoplayPoll); _autoplayPoll = null; } return; }
                if (!v.paused && (v.currentTime || 0) > 0.05) {      // уже играет
                    if (!v.muted) clearAutoplayUnblock();            // со звуком -> снять всё
                    else { if (_autoplayPoll) { clearInterval(_autoplayPoll); _autoplayPoll = null; } showMuteHint(); }  // без звука -> подсказка + оставить onGesture
                    return;
                }
                if (v.paused && v.readyState >= 2) {                 // загружено, но стоит -> autoplay-блок
                    var pr = v.play();
                    if (pr && pr.then) pr.then(null, function () {   // отклонено (нет жеста) -> играем БЕЗ звука
                        try { v.muted = true; var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); } catch (e) {}
                    });
                    if (!logged) { logged = true; try { console.log('[lampac gst] autoplay заблокирован -> играю без звука; звук вернётся при первом клике/нажатии/прокрутке'); } catch (e) {} }
                }
            } catch (e) {}
            if (tries > 60 && _autoplayPoll) { clearInterval(_autoplayPoll); _autoplayPoll = null; }   // ~30с; слушатели жеста остаются
        }, 500);
    }

    function sendHeartbeat() {
        // смотрят ⚡ (abr): задачу /gst/ не держим — сама заморозится, при возврате к «Оригиналу» оживёт/пересоберётся
        if (taskId != null && !playingAbr()) {
            var net = new Lampa.Reguest();
            net.native('{localhost}/gst/' + taskId + '/heartbeat', function () { }, function (error) { }, null, {
                dataType: 'text',
                timeout: 3000
            });
        }
    }

    // Keep the server task alive CONTINUOUSLY (during play AND pause), not only while paused. With the
    // larger client buffer (below) the segment requests during play can be far apart, so the old
    // pause-only heartbeat let the task go inactive between requests → freeze/Defrost hitch. Idempotent,
    // sends one immediate beat then every 20s until the player is destroyed.
    function startHeartbeat() {
        if (taskId == null || heartbeatTimer)
            return;

        sendHeartbeat();
        heartbeatTimer = setInterval(sendHeartbeat, 1000 * 20);
    }

    function stopHeartbeat() {
        if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
    }

    function handleVideoPause() {
        startHeartbeat();
    }

    function handleVideoPlay() {
        startHeartbeat();
    }

    // Pre-warm the NEXT episode ~5 min before the current one ends, so switching isn't a cold "вечная
    // загрузка". We only hit /gst/probe (NOT /gst/add): probe caches the ProbeInfo (1 day) and makes
    // TorrServer buffer the next file's header — WITHOUT creating a task. A full pre-transcode is avoided
    // on purpose: GService.GetOrAdd evicts other tasks of the same uid, so pre-creating the next task would
    // kill the episode currently playing. Runs once per next-source, only inside an active gst session.
    function maybePrecacheNext() {
        try {
            // this one plays from here: started by us, or an item of the list (a later episode has no task of its own)
            if (taskId == null && !gstRawOf(gstPlaydata() || {})) return;

            var v = document.querySelector('video');
            if (!v || !v.duration || !isFinite(v.duration)) return;

            var remain = v.duration - v.currentTime;
            if (remain > 300 || remain < 30) return; // window: 5min .. 30s before the end

            if (!Lampa.PlayerPlaylist || !Lampa.PlayerPlaylist.get) return;
            var pl = Lampa.PlayerPlaylist.get();
            if (!pl || !pl.length) return;

            var pos = Lampa.PlayerPlaylist.position ? Lampa.PlayerPlaylist.position() : -1;
            var nextItem = pos >= 0 ? pl[pos + 1] : null;
            if (!nextItem) return;

            var raw = nextItem.url_orig || nextItem.url || '';
            if (!raw || raw.indexOf('/ts/') === -1) return; // only torrent sources go through gst

            var src = toPlaySource(raw);
            if (precachedNext[src]) return;
            precachedNext[src] = true;

            var net = new Lampa.Reguest();
            net.timeout(60000);
            net.native(
                account('{localhost}/gst/probe?linkencode=' + encodeURIComponent(Lampa.Base64.encode(src))),
                function (answer) {
                    // it starts in the voice this title is watched in, wherever that lies in the next file
                    try {
                        var probe = typeof answer === 'string' ? JSON.parse(answer) : answer;
                        var voice = gstVoice(probe, gstAudioOf(nextItem.url));
                        if (voice >= 0) nextItem.url = String(nextItem.url).replace(/([?&]audio=)\d+/, '$1' + voice);
                    } catch (e) {}
                }, function () { }, null, { dataType: 'text' }
            );
        } catch (e) {}
    }

    // ---- hls.js tuning for the on-demand /gst/ transcode (weak clients + slow post-seek segments) ----
    // The core Lampa player creates `new Hls()` with stock defaults and almost no error recovery. For a
    // VOD playlist whose segments are produced on demand (and can take many seconds right after a seek),
    // the stock small buffer + short fragment timeout + no recovery is exactly what freezes the player.
    // We can't touch the instance the core player builds, so we patch Hls.DefaultConfig (before it is
    // constructed) and hook Hls.prototype.attachMedia to auto-attach fatal-error recovery per instance.
    function tuneHlsConfig(H) {
        try {
            var C = H && H.DefaultConfig;
            if (!C) return;

            // Bigger forward buffer smooths slow on-demand segment production; capped back-buffer keeps
            // memory sane on weak devices.
            C.maxBufferLength = 60;
            C.maxMaxBufferLength = 120;
            C.backBufferLength = 60;   // seek-back до ~1 мин мгновенный на клиенте; дальше — быстрый хит в 2-мин серверный кеш
            C.maxBufferSize = 90 * 1000 * 1000;   // общий потолок памяти буфера (back+forward) остаётся 90MB
            if (typeof C.maxBufferHole === 'number' && C.maxBufferHole < 0.5) C.maxBufferHole = 0.5;

            if (C.fragLoadPolicy && C.fragLoadPolicy.default) {
                // hls.js v1 load-policy shape
                var fd = C.fragLoadPolicy.default;
                fd.maxTimeToFirstByteMs = 60000;
                fd.maxLoadTimeMs = 120000;
                if (fd.timeoutRetry) fd.timeoutRetry.maxNumRetry = 6;
                if (fd.errorRetry) fd.errorRetry.maxNumRetry = 8;
                if (C.manifestLoadPolicy && C.manifestLoadPolicy.default)
                    C.manifestLoadPolicy.default.maxLoadTimeMs = 30000;
            } else {
                // hls.js v0 fallback
                C.fragLoadingTimeOut = 120000;
                C.fragLoadingMaxRetry = 8;
                C.manifestLoadingTimeOut = 30000;
                C.levelLoadingTimeOut = 30000;
            }
        } catch (e) {}
    }

    function attachHlsRecovery(inst, H) {
        try {
            if (!inst || !H || !H.Events || !H.ErrorTypes) return;
            var netRetry = 0, mediaRetry = 0, netTimer = null, netFailed = false;
            // Успешно загруженный фрагмент = поток жив -> сбрасываем счётчики, чтобы разнесённые во времени
            // блипы за 2-часовой фильм НЕ копились до лимита и не выкидывали во внешний плеер без причины.
            if (H.Events.FRAG_BUFFERED)
                inst.on(H.Events.FRAG_BUFFERED, function () { netRetry = 0; mediaRetry = 0; netFailed = false; });
            // start.m3u8 приводит на адрес задачи: её id нужен и тем, кто открыл поток без /gst/add (следующая серия,
            // «Автопоиск»), — чтобы держать задачу на паузе и освободить при закрытии
            if (H.Events.MANIFEST_LOADED)
                inst.on(H.Events.MANIFEST_LOADED, function (evt, data) {
                    var id = gstTaskOf(data && data.url), pd = gstPlaydata();
                    if (!id || _playerClosed || !pd || String(pd.url).indexOf('/gst/') === -1) return;
                    var raw = gstRawOf(pd);
                    if (raw) _gstRawByTask[id] = raw;
                    taskId = id;
                    startHeartbeat();
                });
            // Сон телефона / пропала сеть: повторы сгорают, пока Wi-Fi поднимается после пробуждения, и плеер
            // остаётся в «вечной загрузке». Вернулась вкладка или сеть -> сброс счётчика и загрузка сразу.
            var wake = function () {
                if (!netFailed || document.hidden) return;
                netRetry = 0;
                if (netTimer) { try { clearTimeout(netTimer); } catch (e) {} netTimer = null; }
                try { inst.startLoad(); } catch (e) {}
            };
            document.addEventListener('visibilitychange', wake);
            window.addEventListener('online', wake);
            if (H.Events.DESTROYING)
                inst.on(H.Events.DESTROYING, function () {
                    document.removeEventListener('visibilitychange', wake);
                    window.removeEventListener('online', wake);
                });
            inst.on(H.Events.ERROR, function (evt, data) {
                if (!data || !data.fatal) return;
                if (data.type === H.ErrorTypes.NETWORK_ERROR) netFailed = true;
                if (data.type === H.ErrorTypes.NETWORK_ERROR && netRetry < 8) {
                    netRetry++;
                    // Растущий бэкофф: серверная задача при транзиентной ошибке ЗАМОРАЖИВАЕТСЯ и оживает
                    // (Defrost) на следующем запросе сегмента (пара секунд). Не долбим startLoad мгновенно —
                    // даём Defrost завершиться, тогда повтор попадает в 200, а не жжёт лимит попыток.
                    if (netTimer) { try { clearTimeout(netTimer); } catch (e) {} }
                    netTimer = setTimeout(function () { try { inst.startLoad(); } catch (e) {} }, Math.min(1000 * netRetry, 5000));
                } else if (data.type === H.ErrorTypes.MEDIA_ERROR && mediaRetry < 3) {
                    mediaRetry++;
                    try { inst.recoverMediaError(); } catch (e) {}
                }
            });
        } catch (e) {}
    }

    function patchHls(H) {
        try {
            if (!H || H.__lampac_patched) return H;
            H.__lampac_patched = true;
            tuneHlsConfig(H);
            if (H.prototype && typeof H.prototype.attachMedia === 'function') {
                var _attachMedia = H.prototype.attachMedia;
                H.prototype.attachMedia = function () {
                    if (!this.__lampac_recovery) {
                        this.__lampac_recovery = true;
                        attachHlsRecovery(this, H);
                    }
                    return _attachMedia.apply(this, arguments);
                };
            }
            if (H.prototype && typeof H.prototype.loadSource === 'function') {
                var _loadSource = H.prototype.loadSource;
                H.prototype.loadSource = function (src) {
                    try {
                        var hint = window.lampac_hls_start;
                        if (hint && this.config && String(src).indexOf('/gst/') !== -1) {
                            window.lampac_hls_start = null;
                            if (Date.now() - hint.at < 30000 && !(this.config.startPosition > 0)) this.config.startPosition = hint.t;
                        }
                    } catch (e) {}
                    return _loadSource.apply(this, arguments);
                };
            }
        } catch (e) {}
        return H;
    }

    // Intercept the moment hls.js assigns window.Hls so DefaultConfig is patched BEFORE the first
    // `new Hls()`. If it is already loaded, patch it in place.
    function installHlsHook() {
        try {
            if (window.Hls) { patchHls(window.Hls); return; }
            var _hls;
            Object.defineProperty(window, 'Hls', {
                configurable: true,
                get: function () { return _hls; },
                set: function (v) { _hls = v ? patchHls(v) : v; }
            });
        } catch (e) {}
    }

    // ===== Красивый плейлист серий: кадр серии + полоса просмотренного (как «Файлы»/torrent-files) ==========
    // Панель «Плейлист» = Lampa.Select.show({title:'Плейлист', items: playlist$1}) — рендерит только текст
    // (.selectbox-item с __title/__subtitle). Элементы плейлиста несут .img (кадр серии) и .timeline (прогресс).
    // Ядро НЕ трогаем — декорируем готовый DOM после открытия панели: слева кадр серии, снизу полоса просмотра.
    function playlistItemPercent(it) {
        try {
            var v = it && it.timeline;
            if (v && typeof v.percent === 'number' && v.percent > 0) return Math.max(0, Math.min(100, v.percent));
            if (v && v.time && v.duration) return Math.max(0, Math.min(100, v.time / v.duration * 100));
            return 0;
        } catch (e) { return 0; }
    }
    function decoratePlaylistItem(node, it) {
        if (!node || !it) return;

        // ИДЕМПОТЕНТНО: сносим СВОИ прежние вставки (повторный проход после дотяжки кадров TMDB не должен
        // плодить дубли превью/полос).
        var prev = node.querySelectorAll('.wt-pl-thumb, .wt-pl-bar');
        for (var k = 0; k < prev.length; k++) { try { prev[k].parentNode.removeChild(prev[k]); } catch (e) {} }

        var percent = playlistItemPercent(it);
        var img = it.img || it.thumbnail || it.poster || '';
        var hasImg = img && String(img).indexOf('img_broken') === -1;
        // не дублировать с ЧУЖОЙ картинкой (нативной/другого плагина): свои мы уже сняли, если остался <img> — он чужой
        var foreignImg = !!node.querySelector('img');

        node.style.position = 'relative';
        if (hasImg && !foreignImg) {
            node.style.display = 'flex';
            node.style.alignItems = 'center';
            node.style.overflow = 'hidden';
            var im = document.createElement('img');
            im.className = 'wt-pl-thumb';
            im.src = String(img);
            im.style.cssText = 'flex:0 0 auto;width:8.5em;height:4.8em;object-fit:cover;margin-right:1em;border-radius:.4em;background:#0d0f12;box-shadow:0 2px 8px rgba(0,0,0,.45);';
            im.onerror = function () { try { this.parentNode && this.parentNode.removeChild(this); } catch (e) {} };
            node.insertBefore(im, node.firstChild);
        }
        if (percent > 0) {
            var bar = document.createElement('div');
            bar.className = 'wt-pl-bar';
            bar.style.cssText = 'position:absolute;left:0;right:0;bottom:0;height:.28em;background:rgba(255,255,255,.14);pointer-events:none;';
            var fill = document.createElement('div');
            fill.style.cssText = 'height:100%;width:' + percent + '%;background:#00e676;';
            bar.appendChild(fill);
            node.appendChild(bar);
        }
    }
    // Дотягиваем недостающие КАДРЫ серий из TMDB (season/episode -> still_path). Картинки идут через TMDB.img =
    // наш img-прокси (30-дневный скользящий кеш) -> это и есть «сохранить и отдавать». seasons() кеширует 3 дня.
    function wtCurrentCard() {
        // то, что играет: «Продолжить» открывает плеер без страницы фильма
        var pd = gstPlaydata();
        if (pd && pd.card && pd.card.id) return pd.card;
        try { var a = Lampa.Activity.active(); return (a && (a.card || a.movie)) || null; } catch (e) { return null; }
    }
    function enrichPlaylistStills(items, done) {
        try {
            var card = wtCurrentCard();
            if (!card || !card.id || !(Lampa.TMDB && Lampa.TMDB.seasons && Lampa.TMDB.img)) { done(); return; }
            var need = {}, any = false;
            items.forEach(function (it) {
                if (it && it.season != null && it.episode != null &&
                    (!it.img || String(it.img).indexOf('img_broken') !== -1)) { need[it.season] = 1; any = true; }
            });
            if (!any) { done(); return; }
            Lampa.TMDB.seasons(card, Object.keys(need), function (data) {
                try {
                    items.forEach(function (it) {
                        if (!it || it.season == null || it.episode == null) return;
                        var sd = data && data[it.season];
                        if (!sd || !sd.episodes) return;
                        var ep = null;
                        for (var i = 0; i < sd.episodes.length; i++) { if (sd.episodes[i].episode_number == it.episode) { ep = sd.episodes[i]; break; } }
                        if (!ep) return;
                        if (ep.still_path && (!it.img || String(it.img).indexOf('img_broken') !== -1)) it.img = Lampa.TMDB.img(ep.still_path, 'w300');
                    });
                } catch (e) {}
                done();
            });
        } catch (e) { done(); }
    }
    var _plDecorIv = null;
    function decoratePlaylistPanel(items) {
        if (!Array.isArray(items) || !items.length) return;
        if (_plDecorIv) { clearInterval(_plDecorIv); _plDecorIv = null; }   // отменяем прежний незавершённый проход
        var tries = 0;
        _plDecorIv = setInterval(function () {
            tries++;
            var box = document.querySelector('.selectbox__content');
            var nodes = box ? box.querySelectorAll('.selectbox-item') : [];
            if (!nodes.length) { if (tries > 80) { clearInterval(_plDecorIv); _plDecorIv = null; } return; }
            clearInterval(_plDecorIv); _plDecorIv = null;
            for (var i = 0; i < nodes.length && i < items.length; i++) {
                try { decoratePlaylistItem(nodes[i], items[i]); } catch (e) {}
            }
        }, 25);
    }
    function isPlaylistSelect(active) {
        try {
            if (!active || !Array.isArray(active.items) || !active.items.length) return false;
            if (active.title && Lampa.Lang && active.title === Lampa.Lang.translate('player_playlist')) return true;
            // запасное определение: все элементы — серии (url + признак серии/кадр)
            return active.items.every(function (it) { return it && it.url && (it.season != null || it.episode != null || it.img); });
        } catch (e) { return false; }
    }

    // Кому вернуть пульт после плеера. Кто запускал видео, назвал это через Player.callback; наш повторный запуск ставит
    // свой обработчик и раньше всегда отдавал пульт окну списка файлов: без него (автопоиск, «Продолжить») кнопки молчали.
    var _onClose = null;
    function backFromPlayer(before) {
        var list = !!document.querySelector('.modal');
        if (!before) return Lampa.Controller.toggle(list ? 'modal' : 'content');
        before();
        var now = Lampa.Controller.enabled();
        if (now && now.name === 'modal' && !list) Lampa.Controller.toggle('content');   // список уже закрыт за зрителя
    }
    function installClose() {
        var set = Lampa.Player.callback;
        Lampa.Player.callback = function (fn) { _onClose = fn || null; return set.apply(this, arguments); };
        Lampa.Player.listener.follow('close', function () { _onClose = null; });
    }

    if (!window.lampac_transcoding_plugin) {
        window.lampac_transcoding_plugin = true;
        installHlsHook();
        installClose();
        Lampa.Utils.putScriptAsync(["{localhost}/gst/tracks.js"]);

        Lampa.Player.listener.follow('create', handlePlayerStart);
        Lampa.Player.listener.follow('destroy', handlePlayerDestroy);
        Lampa.PlayerVideo.listener.follow('pause', handleVideoPause);
        Lampa.PlayerVideo.listener.follow('play', handleVideoPlay);
        Lampa.PlayerVideo.listener.follow('timeupdate', maybePrecacheNext);

        // fork: «Дорожки» для /gst/ (после встроенного обработчика, который ставит единственную дорожку hls.js)
        Lampa.PlayerVideo.listener.follow('tracks', function () { setTimeout(showGstTracks, 0); });
        Lampa.PlayerVideo.listener.follow('canplay', function () { showGstTracks(); gstPlaceCheck(); });
        Lampa.PlayerVideo.listener.follow('subs', function (e) { try { keepSubs(e && e.subs); } catch (x) {} });
        Lampa.Player.listener.follow('destroy', function () { _gstTracksSeq++; _gstList = null; _gstSubs = null; _gstKeepSub = -1; });
        // fork: API для abr.js (⚡ сжатие): «Оригинал» MKV-торрента идёт через /gst/ с выбранной дорожкой
        // blocked(probe): the reason this browser surely can't show the picture ('' or null: it can, or it isn't known)
        // prepare(raw, audio, done): поток другой раздачи готовится, пока играет эта; now(): секунда, на которой зритель
        // open(raw, audio, url, id): готовый поток другой раздачи на экран, с той же секунды; leave(): другая раздача идёт
        // мимо /gst/; stop(): озвучка, которая готовилась, больше не нужна
        // switching(): озвучка, которая включается ({ audio, label }) или null; tracks(): дорожки того, что играет
        // rescue(data, fail): приложение не открыло файл, его поток готовит сервер
        window.lampac_gst = {
            wants: gstWants, startUrl: gstStartUrl, blocked: hevcDecodeBlockReason, prepare: prepareGst, now: gstNow, place: gstPlace,
            open: openRelease, leave: leaveGst, rescue: rescueApp, tracks: gstTracksNow, stop: function () { if (_sw) { dropGstSwitch(); gstSwitchEvent(); } },
            audio: function () { var pd = gstPlaydata(); return gstAudioOf(pd && pd.url); }, reason: gstReadableReason,
            switching: function () { return _sw ? { audio: _sw.audio, label: _sw.label } : null; }
        };

        // fork: Lampa на Android перед торрентом спрашивает «Встроенный плеер без транскодирования»: она знает только про
        // TorrServer, а готовит поток этот сервер. Один раз: кто включит предупреждение в настройках сам, тому оно остаётся
        if (Lampa.Platform.is('android') && !Lampa.Storage.get('lampac_gst_no_warning', false)) {
            Lampa.Storage.set('lampac_gst_no_warning', true);
            Lampa.Storage.set('player_torrent_gst_warning', 'false');
        }

        // Красивый плейлист серий (кадр + прогресс) при открытии панели «Плейлист».
        if (typeof Lampa.Select !== 'undefined' && Lampa.Select.listener && Lampa.Select.listener.follow) {
            Lampa.Select.listener.follow('preshow', function (e) {
                try {
                    if (!(e && e.active && isPlaylistSelect(e.active))) return;
                    var items = e.active.items;
                    decoratePlaylistPanel(items);   // сразу: прогресс + уже имеющиеся кадры
                    enrichPlaylistStills(items, function () { decoratePlaylistPanel(items); }); // затем дотянуть кадры из TMDB
                } catch (x) {}
            });
        }
    }
})();
