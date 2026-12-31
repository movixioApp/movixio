/* abr: adaptive quality for the Lampa player, served by the abr container (/abr/abr.js).
 *
 * Every played video gets extra entries in the player's quality menu:
 *   Оригинал      - the source as is (online stream / torrent). An MKV torrent goes through the GStreamer remux
 *                   (/gst/): the video is copied, the sound becomes AAC (the browser cannot play AC-3/DTS)
 *   ⚡ Авто        - server transcodes on the GPU (1080/720/480, never above the source) and the player switches
 *                   between them by network speed (HLS ABR)
 *   ⚡ 1080p/720p/480p - a fixed transcoded quality
 * The voice-over picked in "Дорожки" (or in the GStreamer prompt) is kept when switching between them.
 * Mode (Settings > Player > "Адаптивное качество"): auto - ⚡ Авто by default on a slow/mobile network or after
 * the original kept stalling (then remembered for 30 min); always; off.
 * API for gst.js: window.lampac_abr.{available, play, setAudio}.
 */
(function () {
    'use strict';

    if (window.lampac_abr_plugin) return;
    window.lampac_abr_plugin = true;

    var BASE = (function () {
        try {
            var s = document.currentScript && document.currentScript.src;
            if (s && /\/abr\/abr\.js/.test(s)) return s.replace(/abr\.js.*$/, '');
        } catch (e) {}
        return '{abr_base}';
    })();

    // The viewer's language: tools/i18n/i18n.js, on our page before any plugin. A Lampa without it reads the Russian text.
    function T(s, v) {
        if (window.MxT) return window.MxT.T(s, v);
        s = s.split('##')[0];
        for (var k in v) s = s.split('{' + k + '}').join(v[k]);
        return s;
    }

    var LADDER = [1080, 720, 480];
    // player-ui tells our entries by these words (src/ui/quality.ts)
    var AUTO = '⚡ ' + T('Авто');
    var ORIG = T('Оригинал');
    var MODE_KEY = 'abr_mode';
    var WEAK_KEY = 'abr_weak_until';
    var WEAK_MS = 30 * 60 * 1000;

    var sticky = null;      // a ⚡ quality the user picked by hand: kept for the next videos until "Оригинал"
    var lastTime = 0;       // last playback position (PlayerVideo timeupdate)
    var pendingSeek = 0;    // position to restore after a quality switch (if hls.js did not start there)
    var stall = null;       // stall watcher state
    var noAuto = false;     // the user picked an original quality by hand: no automatic switch in this video
    var audioOrd = null;    // the voice-over: number of the source's audio stream (= /gst/ &audio=N, abr a<N>)
    var audioFor = '';      // ...picked for this torrent / source

    function log() {
        try { console.log.apply(console, ['ABR'].concat([].slice.call(arguments))); } catch (e) {}
    }

    function mode() {
        var m = Lampa.Storage.get(MODE_KEY, 'auto');
        return m === 'always' || m === 'off' ? m : 'auto';
    }

    function slowNet() {
        var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (!c) return false;
        if (c.saveData) return true;
        if (c.type === 'cellular') return true;
        if (c.effectiveType && /2g|3g/.test(c.effectiveType)) return true;
        if (typeof c.downlink === 'number' && c.downlink > 0 && c.downlink < 5) return true;
        return false;
    }

    function weakRecently() {
        return (parseInt(Lampa.Storage.get(WEAK_KEY, '0'), 10) || 0) > Date.now();
    }

    function markWeak() {
        Lampa.Storage.set(WEAK_KEY, String(Date.now() + WEAK_MS));
    }

    function isAbr(url) {
        return typeof url === 'string' && url.indexOf('/abr/master.m3u8') >= 0;
    }

    function isGst(url) {
        return typeof url === 'string' && url.indexOf('/gst/') >= 0;
    }

    function gstApi() {
        var g = window.lampac_gst;
        return g && typeof g.startUrl === 'function' ? g : null;
    }

    function abrUrl(src, only) {
        return BASE + 'master.m3u8?src=' + encodeURIComponent(src) + (only ? '&only=' + only : '');
    }

    function absolute(u) {
        u = String(u || '');
        if (/^https?:\/\//i.test(u)) return u;
        if (u.indexOf('//') === 0) return location.protocol + u;
        if (u.charAt(0) === '/' && /^https?:$/.test(location.protocol)) return location.protocol + '//' + location.host + u;
        return '';
    }

    function qualityUrl(qa) {
        if (typeof qa === 'string') return qa;
        return qa && typeof qa === 'object' && typeof qa.url === 'string' ? qa.url : '';
    }

    function heightOf(key) {
        key = String(key);
        if (/4k|2160/i.test(key)) return 2160;
        if (/2k|1440/i.test(key)) return 1440;
        return parseInt(key.replace(/^\D+/, ''), 10) || 0;
    }

    function audioOf(url) {
        var m = /[?&]audio=(\d+)/.exec(String(url || ''));
        return m ? parseInt(m[1], 10) : null;
    }

    // one torrent (all its files/episodes) or one source: the voice-over choice is kept within it
    function sourceKey(src) {
        var m = /[?&]link=([^&#]+)/.exec(String(src || ''));
        return m ? m[1] : String(src || '').split('?')[0];
    }

    // what to transcode from: the best original quality, the raw torrent stream behind a GStreamer remux, or url
    function bestSource(data, origQuality) {
        if (origQuality) {
            var best = '', bh = -1;
            for (var k in origQuality) {
                var u = qualityUrl(origQuality[k]);
                var h = heightOf(k);
                if (u && !isAbr(u) && h > bh) { bh = h; best = u; }
            }
            if (best) return best;
        }
        var url = String(data.url || '');
        if (data.url_orig && isGst(url)) return data.url_orig;
        if (/\/gst\/start\.m3u8/.test(url)) {
            var m = /[?&]linkencode=([^&#]+)/.exec(url);
            if (m) { try { return Lampa.Base64.decode(decodeURIComponent(m[1])); } catch (e) {} }
        }
        return url;
    }

    var HDR_NAME = /(^|[^a-z0-9])(hdr(10)?(\+|plus)?|dv|dovi|dolby[ ._-]?vision|hlg)([^a-z0-9]|$)/i;

    // the Movixio app plays this HDR release itself on a screen that shows HDR: a slow-looking network alone does not
    // take the picture down to the SDR transcode (real stalls still do, weakRecently)
    function hdrInApp(data) {
        try {
            var n = window.lampac_native_video;
            if (!n || !n.handles || !n.handles(data && data.url, data)) return false;
            var c = n.caps && n.caps();
            if (!c || !c.display || !c.display.length) return false;
            var name = String(data.url || '');
            try { name = decodeURIComponent(name); } catch (e) {}
            return HDR_NAME.test(name + ' ' + (data.title || ''));
        } catch (e) { return false; }
    }

    function wantAbr(data) {
        var m = mode();
        if (m === 'off') return false;
        if (m === 'always' || (data && data.abr_force)) return true;
        return (slowNet() && !hdrInApp(data)) || weakRecently();
    }

    // "Оригинал" of an MKV torrent: the GStreamer remux with the chosen voice-over, never the raw MKV
    // (the browser plays its video but not AC-3/DTS/E-AC-3: no sound)
    function originalUrl(data) {
        var o = data.abr.orig, g = gstApi();
        if (!g || !(data.abr.gst || isGst(o))) return o;
        if (/\/gst\/\d+\/master\.m3u8/.test(o) && (audioOrd === null || audioOf(o) === audioOrd)) return o;
        return g.startUrl(data.abr.src, audioOrd || 0);
    }

    /** Adds the ⚡ entries to data.quality and picks the starting one. Safe to call again on the same data. */
    function prepare(data) {
        if (!data || typeof data !== 'object' || mode() === 'off') return;
        if (data.iptv || data.tv || data.youtube) return;
        var url = typeof data.url === 'string' ? data.url : '';
        // a file downloaded to the phone (MovixioBot, /__mx/): the server cannot read it, nothing to adapt
        if (data.movixio_local || url.indexOf('/__mx/') >= 0) return;

        if (!data.abr) {
            if (!url || isAbr(url) || /youtube\.com|youtu\.be/i.test(url)) return;
            var orig = data.quality && typeof data.quality === 'object' && !Array.isArray(data.quality) &&
                Object.keys(data.quality).length ? data.quality : null;
            var src = absolute(bestSource(data, orig));
            if (!src || /^blob:|^data:/i.test(src)) return;
            var g = gstApi();
            data.abr = { src: src, orig: url, auto: abrUrl(src), origQuality: orig,
                         gst: !orig && !!(g && g.wants && g.wants(data)) };
            var key = sourceKey(src);
            if (key !== audioFor) { audioFor = key; audioOrd = null; }
        } else if (url && !isAbr(url) && isGst(url)) {
            data.abr.orig = url;  // GStreamer re-played it as a remux: that is the "original" now
        }
        if (isGst(url) && audioOf(url) !== null) audioOrd = audioOf(url);  // the track picked in the gst prompt
        if (data.abr.gst || isGst(url)) data.hls_type = 'hlsjs';  // fMP4 /gst/ needs hls.js (native HLS fails)

        var useAbr = wantAbr(data);
        var q = {};
        var oq = data.abr.origQuality;
        if (oq) {
            // prefixed keys keep Lampa's getUrlQuality (parseInt of the key) from overriding the ⚡ start
            for (var k in oq) q[(useAbr || sticky ? ORIG + ' ' : '') + k] = oq[k];
        } else {
            q[ORIG] = originalUrl(data);
        }
        q[AUTO] = { url: data.abr.auto, label: T('под скорость сети') };
        for (var i = 0; i < LADDER.length; i++) {
            q['⚡ ' + LADDER[i] + 'p'] = { url: abrUrl(data.abr.src, LADDER[i]), label: T('сжатие') };
        }
        data.quality = q;
        // the master is ready only after the server probed the source (a cold torrent can take a while)
        data.hls_manifest_timeout = Math.max(data.hls_manifest_timeout || 0, 60000);

        if (sticky && q[sticky]) data.url = qualityUrl(q[sticky]);
        else if (useAbr) data.url = data.abr.auto;
        else if (isAbr(url)) data.url = data.abr.orig;
        log('prepare', useAbr ? 'abr' : 'original', sticky || '', 'audio', audioOrd, data.abr.src);
    }

    function prepareList(list) {
        if (!list || !list.length) return;
        for (var i = 0; i < list.length; i++) {
            if (list[i] && typeof list[i].url === 'string') prepare(list[i]);
        }
    }

    // ------------------------------------------------------------------ hls.js: start position + voice-over

    // Lampa builds a new hls.js player on every quality switch and it would start at 0 (the server then encodes
    // from the start, and again from the old position after the seek). The position is taken from the old
    // <video> just before the switch and handed to the new hls.js as startPosition.
    function hintStart() {
        try {
            var v = Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
            var t = v && v.currentTime > 1 ? v.currentTime : lastTime;
            if (t > 1) window.lampac_hls_start = { t: t, at: Date.now() };
        } catch (e) {}
    }

    function withAudio(u, ord) {
        if (ord === null) return u;
        if (isAbr(u)) return /[?&]a=\d+/.test(u) ? u.replace(/([?&]a=)\d+/, '$1' + ord) : u + '&a=' + ord;
        if (/\/gst\/start\.m3u8/.test(u)) return /[?&]audio=\d+/.test(u) ? u.replace(/([?&]audio=)\d+/, '$1' + ord) : u + '&audio=' + ord;
        if (/\/gst\/\d+\/master\.m3u8/.test(u) && audioOf(u) !== ord) {
            // a /gst/ task is bound to one track: another track is another task (start.m3u8)
            var g = gstApi(), pd = Lampa.Player.playdata && Lampa.Player.playdata();
            if (g && pd && pd.abr && pd.abr.src) return g.startUrl(pd.abr.src, ord);
        }
        return u;
    }

    function watchAudio(hls, H) {
        if (hls.__abrAudio || !H.Events || !H.Events.AUDIO_TRACK_SWITCHED) return;
        hls.__abrAudio = true;
        hls.on(H.Events.AUDIO_TRACK_SWITCHED, function (ev, d) {
            try {
                var tr = hls.audioTracks && hls.audioTracks[d.id];
                var m = tr && /\/a(\d+)\.m3u8/.exec(String(tr.url || ''));
                if (m) audioOrd = parseInt(m[1], 10);
            } catch (e) {}
        });
    }

    function hookHls() {
        var H = window.Hls;
        if (!H || !H.prototype || typeof H.prototype.loadSource !== 'function' || H.prototype.loadSource.__abr) return;
        var orig = H.prototype.loadSource;
        var fn = function (src) {
            try {
                var u = withAudio(String(src || ''), audioOrd);
                var hint = window.lampac_hls_start;
                if (hint && (isAbr(u) || isGst(u)) && this.config) {
                    window.lampac_hls_start = null;
                    if (Date.now() - hint.at < 20000) {
                        this.config.startPosition = hint.t;
                        pendingSeek = hint.t;  // fallback check on canplay
                    }
                }
                if (isAbr(u)) watchAudio(this, H);
                if (u !== src) {
                    log('load', u);
                    // the player's own record of the url (gst.js reads the track from it for "Дорожки")
                    var pd = Lampa.Player.playdata && Lampa.Player.playdata();
                    if (pd && pd.url === src) pd.url = u;
                }
                src = u;
            } catch (e) { log('hook loadSource', e); }
            return orig.call(this, src);
        };
        fn.__abr = true;
        H.prototype.loadSource = fn;
    }

    // ------------------------------------------------------------------ stall watch (original -> ⚡ Авто)

    function disarm() {
        if (!stall) return;
        clearInterval(stall.timer);
        var v = stall.video;
        if (v && v.removeEventListener) {
            v.removeEventListener('waiting', stall.onWaiting);
            v.removeEventListener('playing', stall.onPlaying);
            v.removeEventListener('seeking', stall.onSeeking);
        }
        stall = null;
    }

    function arm() {
        disarm();
        var data = Lampa.Player.playdata && Lampa.Player.playdata();
        if (!data || !data.abr || isAbr(data.url) || mode() !== 'auto' || sticky || noAuto) return;
        var v = Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
        if (!v || !v.addEventListener) return;
        var st = stall = { video: v, started: false, waitAt: 0, stalls: [] };
        st.onPlaying = function () {
            if (st.waitAt) {
                var d = Date.now() - st.waitAt;
                if (d > 1500) st.stalls.push(Date.now());
            }
            st.waitAt = 0;
            st.started = true;
            var now = Date.now();
            st.stalls = st.stalls.filter(function (t) { return now - t < 90000; });
            if (st.stalls.length >= 2) switchToAbr('stalls often');
        };
        st.onWaiting = function () {
            if (st.started && !v.seeking && !v.paused) st.waitAt = Date.now();
        };
        st.onSeeking = function () { st.waitAt = 0; };
        st.timer = setInterval(function () {
            if (st.waitAt && !v.seeking && Date.now() - st.waitAt > 8000) switchToAbr('a long stall');
        }, 1000);
        v.addEventListener('waiting', st.onWaiting);
        v.addEventListener('playing', st.onPlaying);
        v.addEventListener('seeking', st.onSeeking);
    }

    function switchToAbr(reason) {
        var data = Lampa.Player.playdata && Lampa.Player.playdata();
        disarm();
        if (!data || !data.abr || isAbr(data.url)) return;
        log('switch to ⚡ auto:', reason);
        markWeak();
        try { Lampa.Noty.show(T('Слабая сеть: включено адаптивное качество ⚡')); } catch (e) {}
        // keep the "Оригинал" keys prefixed from now on (getUrlQuality must not pick them for the next episode)
        prepare(data);
        data.url = data.abr.auto;
        try { Lampa.PlayerPanel.quality(data.quality, data.abr.auto); } catch (e) {}
        Lampa.PlayerPanel.listener.send('quality', { name: AUTO, url: data.abr.auto, auto: true }); // nobody pressed it
    }

    /** gst.js: the browser cannot play this file (codec) -> play it transcoded instead of giving up. */
    function playAbr(data, src, reason) {
        if (!data || !src || mode() === 'off') return false;
        log('play ⚡ instead of the original:', reason);
        data.url = src;
        delete data.abr;
        delete data.quality;
        data.abr_force = true;
        try { Lampa.Loading.stop(); } catch (e) {}
        try { Lampa.Noty.show((reason ? reason + '. ' : '') + T('Включено ⚡ сжатие на сервере')); } catch (e) {}
        try { Lampa.Player.close(); } catch (e) {}
        setTimeout(function () { Lampa.Player.play(data); }, 10);
        return true;
    }

    // ------------------------------------------------------------------ hooks

    function wrap(obj, name, before) {
        var orig = obj && obj[name];
        if (typeof orig !== 'function' || orig.__abr) return;
        var fn = function () {
            try { before.apply(this, arguments); } catch (e) { log('hook', name, e); }
            return orig.apply(this, arguments);
        };
        fn.__abr = true;
        obj[name] = fn;
    }

    function init() {
        if (Lampa.SettingsApi && Lampa.SettingsApi.addParam) {
            Lampa.SettingsApi.addParam({
                component: 'player',
                param: {
                    name: MODE_KEY,
                    type: 'select',
                    values: { auto: T('Авто (слабая сеть)'), always: T('Всегда'), off: T('Выключено') },
                    'default': 'auto'
                },
                field: {
                    name: T('Адаптивное качество ⚡'),
                    description: T('Сервер перекодирует видео на видеокарте (1080/720/480) и подстраивает качество под скорость сети')
                }
            });
        }

        window.lampac_abr = {
            available: function () { return mode() !== 'off'; },
            play: playAbr,
            setAudio: function (ord) { audioOrd = typeof ord === 'number' ? ord : null; }
        };

        hookHls();

        // run before every 'create' listener (GStreamer takes MKV torrents over there)
        wrap(Lampa.Player, 'play', function (data) { hookHls(); prepare(data); prepareList(data && data.playlist); });
        wrap(Lampa.Player, 'playlist', function (list) { prepareList(list); });
        // the new hls.js player is created synchronously inside the 'quality' event: take the position before it
        wrap(Lampa.PlayerPanel.listener, 'send', function (type) { if (type === 'quality' || type === 'flow') hintStart(); });
        // episodes picked inside the player are played internally: only 'create' sees them
        Lampa.Player.listener.follow('create', function (e) { prepare(e && e.data); });
        Lampa.Player.listener.follow('destroy', function () {
            disarm(); pendingSeek = 0; lastTime = 0; noAuto = false; window.lampac_hls_start = null;
        });

        Lampa.PlayerPanel.listener.follow('quality', function (e) {
            var name = String(e && e.name || '');
            if (name.indexOf('⚡') === 0) sticky = name === AUTO ? null : name;
            else { sticky = null; noAuto = true; }
            if (lastTime > 5 && !pendingSeek) pendingSeek = lastTime;
            if (name.indexOf('⚡') === 0) disarm();
        });

        Lampa.PlayerVideo.listener.follow('timeupdate', function (e) {
            if (e && e.current > 0) lastTime = e.current;
        });

        Lampa.PlayerVideo.listener.follow('canplay', function () {
            if (pendingSeek > 5) {
                var t = pendingSeek;
                pendingSeek = 0;
                var v = Lampa.PlayerVideo.video && Lampa.PlayerVideo.video();
                setTimeout(function () {
                    if (v && Math.abs((v.currentTime || 0) - t) > 4) {
                        log('restore position', t);
                        Lampa.PlayerVideo.to(t);
                    }
                }, 300);
            }
            arm();
        });

        log('ready, base', BASE, 'mode', mode());
    }

    if (window.appready) init();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') init(); });
})();
