(function() {
  'use strict';

  window.lampac_version = { major: 0, minor: 0 };

  // The viewer's language: tools/i18n/i18n.js, on our page before any script. Without it: the Russian text.
  function T(s, v) {
    if (window.MxT) return window.MxT.T(s, v);
    s = s.split('##')[0];
    for (var k in v) s = s.split('{' + k + '}').join(v[k]);
    return s;
  }

  function N(s) { return s; } // a text kept in a list: only marked here, T() reads it where it is shown

  // The MovixioBot app on a TV box whose WebView passes for a phone (a touchscreen feature, a phone's user agent):
  // Lampa takes it for a phone and lays out the touch version. The app knows it is a TV (MovixioNative.info().tv),
  // so the agent Lampa reads says so too, before Lampa looks: its TV layout and remote navigation from the start.
  // A "touch" navigation left by that mistake goes back to the remote's, once.
  (function () {
    try {
      var n = window.MovixioNative, ua = navigator.userAgent;
      if (localStorage.getItem('mx_device') === 'touch') return; // the viewer's own word, below
      if (!n || typeof n.info !== 'function' || /android tv|googletv|google tv|smarttv|smart tv|mibox|mitv/i.test(ua)) return;
      var info = JSON.parse(n.info() || '{}');
      if (!info || info.tv !== true) return;
      Object.defineProperty(navigator, 'userAgent', { configurable: true, get: function () { return ua + ' Android TV'; } });
      if (!localStorage.getItem('lampac_tvbox')) {
        localStorage.setItem('lampac_tvbox', '1');
        if (localStorage.getItem('navigation_type') === 'touch') localStorage.setItem('navigation_type', 'controll');
        if (localStorage.getItem('is_true_mobile') === 'true') localStorage.setItem('is_true_mobile', 'false');
      }
    } catch (e) {}
  })();

  // ── What this device is ──
  // Decided once, here, before Lampa starts, and told to everything: window.MxDevice.kind is 'tv', 'phone', 'tablet' or
  // 'pc', MxDevice.touch is a finger's device (a phone and a tablet have one look, laid out for the window's size). Lampa
  // goes by it through its own switches, the look (movixio-ui), the player and the downloads (player-ui) read it.
  //   a TV      the app knows (above), the agent says so, an Android has no touch screen, or it claims one and has a
  //             TV's screen: 16:9 and wide from the start (tablets are 16:10, 5:3, 3:2, 4:3);
  //   a phone   an iPhone; an Android that says "Mobile" and is small;
  //   a tablet  an iPad (it asks for a computer's site: a Mac with a touch screen, which no Mac has), any other Android with a
  //             touch screen, and a Linux held by fingers alone: an Android tablet that asks for a computer's site (Chrome
  //             and Samsung Internet do so by themselves on large ones);
  //   'pc'      the rest, a Windows laptop with a touch screen too.
  // A wrong guess is put right by Lampa's own «Тип навигации»: «Пульт» makes an Android a TV, «Сенсорный» a box a tablet,
  // «Мышь» a Linux tablet a computer; and by ours, «Тип устройства» (movixio-ui): "mx_device" is 'pc', 'tv' or 'touch' (a
  // phone or a tablet, by the window), "mx_device_on" what this device was then (a backup of another device's settings
  // brings its own along: it does not count here). A new choice is on trial ("mx_device_try" holds the one before it)
  // until the viewer says it may stay: a page opened again without that word goes back, so a look one cannot use does
  // not stay. MxDevice.auto is what we would have said, MxDevice.can what may be chosen here. "mx_phone" tells our "is_true_mobile" from the viewer's own (and from one that came
  // with a backup of another device).
  (function () {
    try {
      var ua = navigator.userAgent, s = window.screen, nav = localStorage.getItem('navigation_type'), app = null;
      try { app = JSON.parse(window.MovixioNative.info()).tv; } catch (e) { /* not the app */ }
      var is = function (q) { return !!window.matchMedia && window.matchMedia(q).matches; };
      var points = navigator.maxTouchPoints || navigator.msMaxTouchPoints || 0;
      var touch = 'ontouchstart' in window && points > 0 && points !== 256; // as Lampa has it
      var turned = Math.abs(s.orientation ? s.orientation.angle : window.orientation || 0) % 180 === 90;
      var side = Math.min(s.width, s.height);
      var tvScreen = (turned ? s.height > s.width : s.width > s.height) && Math.abs(Math.max(s.width, s.height) / side - 16 / 9) < 0.01;
      var kind = 'pc';

      if (app === true || /android tv|google ?tv|smart-?tv|smart tv|mibox|mitv|tizen|web0s|webos/i.test(ua)) kind = 'tv';
      else if (/iphone|ipod/i.test(ua)) kind = 'phone';
      else if (/ipad/i.test(ua)) kind = window.innerWidth === 1920 && window.innerHeight === 1080 ? 'tv' : 'tablet'; // 'tv': Lampa's app for Apple TV
      else if (/macintosh/i.test(ua)) kind = touch && points > 1 ? 'tablet' : 'pc';
      else if (/android/i.test(ua)) {
        var small = /mobile/i.test(ua) && side < 600;
        if (!touch || (nav === 'controll' && !small) || (tvScreen && app !== false && nav !== 'touch')) kind = 'tv';
        else kind = small ? 'phone' : 'tablet';
        // Lampa's TV layout and remote navigation: it reads the agent
        if (kind === 'tv' && touch) Object.defineProperty(navigator, 'userAgent', { configurable: true, get: function () { return ua + ' Android TV'; } });
      } else if (/x11|cros/i.test(ua) && touch && nav !== 'mouse' && is('(pointer: coarse)') && !is('(any-hover: hover)')) kind = 'tablet';

      var auto = kind, can = (kind === 'pc' ? ['pc'] : []).concat('tv', kind === 'pc' || touch ? 'touch' : []);
      var want = localStorage.getItem('mx_device'), before = localStorage.getItem('mx_device_try');
      if (before && before.charAt(0) === '!') {
        want = before.slice(1);
        if (can.indexOf(want) >= 0) localStorage.setItem('mx_device', want);
        else localStorage.removeItem('mx_device');
        localStorage.removeItem('mx_device_try');
      } else if (before) localStorage.setItem('mx_device_try', '!' + before);
      if (want && (can.indexOf(want) < 0 || localStorage.getItem('mx_device_on') !== auto)) {
        localStorage.removeItem('mx_device');
        want = '';
      }
      if (want) {
        kind = want !== 'touch' ? want : auto === 'phone' || auto === 'tablet' ? auto : Math.min(window.innerWidth, window.innerHeight) < 600 ? 'phone' : 'tablet';
        // a computer as a TV: "SmartTV" and not "Android TV", there is no Android's player behind it
        if (kind === 'tv' && auto !== 'tv') Object.defineProperty(navigator, 'userAgent', { configurable: true, get: function () { return ua + (/android/i.test(ua) ? ' Android TV' : ' SmartTV'); } });
        else if (kind !== 'tv' && navigator.userAgent !== ua) delete navigator.userAgent;
      }

      window.MxDevice = { kind: kind, touch: kind === 'phone' || kind === 'tablet', auto: auto, can: can };

      // A finger's device keeps its layout whichever way it is held. Lampa takes a wide screen for a TV's and asks again on
      // every turn: a site opened (or turned) sideways lost its bottom tabs and got a remote's navigation.
      if (kind === 'tablet' || (kind === 'phone' && (want || (nav !== 'controll' && nav !== 'mouse')))) {
        if (localStorage.getItem('is_true_mobile') !== 'true') {
          localStorage.setItem('is_true_mobile', 'true');
          localStorage.setItem('mx_phone', '1');
        }
      } else if (localStorage.getItem('mx_phone')) {
        localStorage.removeItem('mx_phone');
        if (nav !== 'touch') localStorage.setItem('is_true_mobile', 'false');
      }
    } catch (e) {}
  })();

  // Titles blocked at a rights holder's request, when this server respects the list (LampaWeb.respect_blocked); else null.
  var blockedTitles = '{blocked_titles}';

  // Disable the remote DMCA / LGBT content block. Stock Lampa fetches a block list from ITS OWN servers
  // (tmdb.<cub_domain>/blocked and /lgbt.json via ServiceDMCA.init / lgbt init) and then hides flagged cards
  // behind the "…заблокирован по просьбе правообладателя…" screen (Utils.dcma + the search this.dmca filter,
  // both keyed on window.lampa_settings.dcma). Lampa ships an OFFICIAL off-switch —
  // lampa_settings.disable_features.dmca / .lgbt — which, when true, SKIPS those server fetches entirely. We
  // force it on the instant lampa_settings is created so (a) nothing is ever requested from Lampa's servers
  // and (b) no card is ever blocked. Belt-and-suspenders: keep the lists empty + make the check always pass.
  // With LampaWeb.respect_blocked the rights holders' part stays: the list comes with this script (nothing is asked
  // from the browser), it can't be replaced, and Lampa shows its own «Контент заблокирован».
  (function() {
    function harden(v) {
      if (!v || typeof v !== 'object') return;
      try {
        v.disable_features = v.disable_features || {};
        v.disable_features.dmca = true;
        v.disable_features.lgbt = true;
        if (blockedTitles) {
          Object.defineProperty(v, 'dcma', { configurable: true, enumerable: true, get: function () { return blockedTitles; }, set: function () {} });
        } else if (!Array.isArray(v.dcma)) v.dcma = [];
        // Make .lgbt PERMANENTLY empty: the /lgbt.json fetch runs LATER and repopulates it (which is why the
        // block came back). A getter that always returns {} + a no-op setter makes lampa_settings.lgbt[key]
        // forever undefined, so the "Контент ограничен / ЛГБТ" screen (Lgbt.onVisible) never triggers.
        try {
          Object.defineProperty(v, 'lgbt', { configurable: true, enumerable: true, get: function () { return null; }, set: function () {} });
        } catch (e) { v.lgbt = {}; }
      } catch (e) {}
    }

    // Trap the global assignment so the flags are set BEFORE the block-list fetch can run.
    try {
      var _ls = window.lampa_settings;
      harden(_ls);
      Object.defineProperty(window, 'lampa_settings', {
        configurable: true,
        get: function() { return _ls; },
        set: function(v) { _ls = v; harden(v); }
      });
    } catch (e) { harden(window.lampa_settings); }

    // Keep it neutralised once Lampa is up (covers any later re-read of the flag / list).
    var tries = 0;
    var t = setInterval(function() {
      tries++;
      try {
        if (window.lampa_settings) {
          if (!blockedTitles) window.lampa_settings.dcma = [];
          window.lampa_settings.lgbt = {};
          window.lampa_settings.disable_features = window.lampa_settings.disable_features || {};
          window.lampa_settings.disable_features.dmca = true;
          window.lampa_settings.disable_features.lgbt = true;
        }
        if (blockedTitles && window.Lampa && Lampa.Player && Lampa.Player.listener && Lampa.Activity) {
          clearInterval(t);
          return guardPlayer();
        }
        if (!blockedTitles && window.Lampa && Lampa.Utils && Lampa.Utils.dcma && !Lampa.Utils.__nodmca) {
          Lampa.Utils.dcma = function() { return false; };
          Lampa.Utils.__nodmca = true;
        }
      } catch (e) {}
      if ((window.Lampa && Lampa.Utils && Lampa.Utils.__nodmca) || (!blockedTitles && tries > 80)) clearInterval(t);
    }, 250);

    // «Продолжить» and the main banner play a title without opening its page: the page opens instead, with the notice.
    function guardPlayer() {
      Lampa.Player.listener.follow('create', function (e) {
        try {
          var act = Lampa.Activity.active() || {};
          var card = (e.data && e.data.card) || act.movie || act.card;
          if (!card || !card.id || (card.source && card.source !== 'tmdb' && card.source !== 'cub')) return;
          var cat = card.name || card.number_of_seasons || card.first_air_date ? 'tv' : 'movie';
          var hit = blockedTitles.some(function (b) { return b.cat === cat && b.id == card.id; });
          if (!hit) return;
          e.abort();
          if (act.component !== 'full' || String(act.id) !== String(card.id)) {
            Lampa.Activity.push({ url: '', component: 'full', id: card.id, method: cat, card: card, source: card.source || 'tmdb' });
          }
        } catch (err) {}
      });
    }
  })();

  // ── Nothing goes from the browser to CUB's servers ──
  // Stock Lampa talks to CUB (cub.best and its mirrors) straight from the browser: the socket (wss://cub.best:8443,
  // which carries the account and the viewer's IP), the ad loader (/api/ad/get/* every hour), the history ping
  // (tmdb.<cub>/watch), the mirror check and geo. A socket to CUB gets a dead stub; an XHR, fetch, beacon or <img>
  // for a CUB host goes to our /cub/ proxy instead, which answers the telemetry itself and fetches content without
  // the viewer's identifiers. WatchTogether and every other socket and request keep working untouched.
  (function () {
    var HOSTS = ['cub.best', 'cub.black', 'cub.red', 'cub.rip', 'cub.watch', 'cubnotrip.top', 'durex.monster', 'kurwa-bober.ninja', 'nackhui.com'];

    function cubHost(host) {
      host = String(host || '').toLowerCase().replace(/:\d+$/, '');
      var list = HOSTS;
      try { if (window.Lampa && Lampa.Manifest && Lampa.Manifest.cub_mirrors) list = list.concat(Lampa.Manifest.cub_mirrors); } catch (e) {}
      for (var i = 0; i < list.length; i++) {
        var d = String(list[i] || '').toLowerCase();
        if (d && (host === d || host.slice(-(d.length + 1)) === '.' + d)) return true;
      }
      return false;
    }

    function split(url) {
      var m = /^(?:[a-z]+:)?\/\/([^\/?#]+)(.*)$/i.exec(String(url || ''));
      return m ? { host: m[1], rest: m[2] } : null;
    }

    // https://tmdb.cub.best/watch?id=1 -> {localhost}/cub/tmdb.cub.best/watch?id=1 (null: not CUB's)
    function local(url) {
      var u = split(url);
      if (!u || !cubHost(u.host)) return null;
      return '{localhost}/cub/' + u.host.toLowerCase().replace(/:\d+$/, '') + (u.rest.charAt(0) === '/' ? u.rest : '/' + u.rest);
    }
    window.lampac_cub_local = local;

    try {
      var open = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url) {
        var to = null;
        try { to = local(url); } catch (e) {}
        if (!to) return open.apply(this, arguments);
        var args = Array.prototype.slice.call(arguments);
        args[1] = to;
        return open.apply(this, args);
      };
    } catch (e) {}

    try {
      var fetchOrig = window.fetch;
      if (fetchOrig) {
        window.fetch = function (input, init) {
          try {
            var to = local(typeof input === 'string' ? input : input && input.url);
            if (to) input = typeof input === 'string' ? to : new Request(to, input);
          } catch (e) {}
          return fetchOrig.call(window, input, init);
        };
      }
    } catch (e) {}

    try {
      if (navigator.sendBeacon) {
        var beacon = navigator.sendBeacon.bind(navigator);
        navigator.sendBeacon = function (url, data) {
          try { if (local(url)) return true; } catch (e) {}
          return beacon(url, data);
        };
      }
    } catch (e) {}

    try {
      var Orig = window.WebSocket;
      if (!Orig || Orig.__cubblocked) return;

      function Dead() { this.readyState = 0; this.bufferedAmount = 0; this.url = ''; }
      Dead.prototype.CONNECTING = 0; Dead.prototype.OPEN = 1; Dead.prototype.CLOSING = 2; Dead.prototype.CLOSED = 3;
      Dead.prototype.send = function () {};
      Dead.prototype.close = function () {};
      Dead.prototype.addEventListener = function () {};
      Dead.prototype.removeEventListener = function () {};
      Dead.prototype.dispatchEvent = function () { return false; };

      var Patched = function (url, protocols) {
        try { var u = split(url); if (u && cubHost(u.host)) return new Dead(); } catch (e) {}
        return protocols !== undefined ? new Orig(url, protocols) : new Orig(url);
      };
      Patched.prototype = Orig.prototype;
      Patched.CONNECTING = Orig.CONNECTING; Patched.OPEN = Orig.OPEN; Patched.CLOSING = Orig.CLOSING; Patched.CLOSED = Orig.CLOSED;
      Patched.__cubblocked = true;
      window.WebSocket = Patched;
    } catch (e) {}
  })();

  // Suppress the uncaught-error toast spam. Lampa's global error handler dumps every JS error as a Noty
  // ("Error: …<br><br>stack", once "Message: …<br><br>In: …<br><br>Stack: …") — e.g. the buggy cub `shots` plugin
  // ("Cannot read properties of undefined (reading 'id')"). Pure noise for the viewer. We wrap
  // Lampa.Noty.show and swallow ONLY the error-dump toasts (identified by the "Stack:" trace, or the
  // "Message:"+"In:" pair), leaving every normal notification intact; suppressed ones still hit the console.
  // The site's own plugins join without «Плагин успешно подключен» for each (quietAdds: how many are on the way).
  var quietAdds = 0;
  (function() {
    function isErrorDump(s) {
      if (typeof s !== 'string') return false;
      return /^Error: [\s\S]*<br><br>/.test(s) || /(^|>)\s*Stack:\s/i.test(s) ||
             (/(^|>)\s*Message:/i.test(s) && /(^|>)\s*In:\s*https?:/i.test(s));
    }
    var tries = 0, t = null;
    function wrap() {
      tries++;
      try {
        if (window.Lampa && Lampa.Noty && typeof Lampa.Noty.show === 'function' && !Lampa.Noty.__errFilter) {
          var orig = Lampa.Noty.show;
          Lampa.Noty.show = function(text) {
            try {
              if (isErrorDump(text)) {
                try { console.warn('[lampac] suppressed error noty:', String(text).replace(/<br\s*\/?>/gi, ' ').slice(0, 300)); } catch (e) {}
                return;
              }
              if (quietAdds > 0 && text === Lampa.Lang.translate('plugins_add_success')) {
                quietAdds--;
                return;
              }
              // the start page asks for the look again itself, and says so when it does not come
              if (window.MxBoot && String(text).indexOf(Lampa.Lang.translate('plugins_no_loaded')) === 0 &&
                  /\([^,()]*\/movixio-ui\.js[^,()]*\)$/.test(text)) return;
            } catch (e) {}
            return orig.apply(this, arguments);
          };
          Lampa.Noty.__errFilter = true;
        }
      } catch (e) {}
      if ((window.Lampa && Lampa.Noty && Lampa.Noty.__errFilter) || tries > 120) clearInterval(t);
    }
    t = setInterval(wrap, 250);
    wrap();
  })();

  // ===== Персональные рекомендации "Это вам понравится" (клиентский content-based, НОЛЬ нагрузки на сервер) =====
  // Лёгкая "Netflix-lite" для маленького сервера (RAM в обрез — никакого серверного ML). Профиль вкусов строится
  // из СОБСТВЕННЫХ данных пользователя, которые уже собираются: история просмотров + лайки/дизлайки/просмотрено
  // (Lampa.Favorite, localStorage). Кандидаты берём из TMDB (discover по любимым жанрам + /recommendations по
  // недавним тайтлам) — всё через наш кешируемый /tmdb/api/ (1мс из кеша). Ранжируем по совпадению жанров +
  // рейтингу, исключаем уже просмотренное. Регистрируем ряд на главной. Пересобирается раз в сессию.
  (function() {
    var KEY = '4ef0d7355d9ffb5151e987764708ce96';   // публичный tmdb-ключ клиента Lampa
    var recs = null;                                 // null=ещё не строили, []=пусто, [..]=готово
    var building = false;
    var rows = { similar: [], genre: [], genreTitle: '' };   // доп. ленты внизу главной
    var buildGen = 0;                                // токен поколения сборки (защита от гонки тихого LLM-апдейта)

    function ready() {
      return window.Lampa && Lampa.ContentRows && Lampa.ContentRows.add && Lampa.Favorite && Lampa.Favorite.get
        && Lampa.Storage && Lampa.Reguest && Lampa.Activity
        && localStorage.getItem('language') !== null;   // a TV may still be asking for it, and the rows' names are in it
    }
    function method(c) { return c && c.name ? 'tv' : 'movie'; }
    function keyOf(c) { return c ? (c.id + '_' + method(c)) : ''; }
    function lang() { try { return Lampa.Storage.field('tmdb_lang') || 'ru'; } catch (e) { return 'ru'; } }

    // ===== расширенный сбор данных пользователя ("big data" для алгоритма) =====
    // (1) re-watch counts: сколько раз и в скольких РАЗНЫХ дней открывали тайтл (сильный сигнал "любит/
    //     пересматривает"); (2) история поиска (текущие интересы). Всё в localStorage, читается профилем и AI.
    function watchStats() { try { return Lampa.Storage.get('lampac_watch_stats', {}) || {}; } catch (e) { return {}; } }
    function searchHistory() {
      try {
        var h = Lampa.Storage.get('search_history', []) || [];
        return (Array.isArray(h) ? h : []).map(function (x) { return typeof x === 'string' ? x : (x && (x.title || x.query || x.name)) || ''; }).filter(function (s) { return s && s.trim(); });
      } catch (e) { return []; }
    }
    // Что играет: карточка из данных плеера («Продолжить» открывает его без страницы фильма), иначе открытая страница.
    function playedCard() {
      try { var d = Lampa.Player.opened() && Lampa.Player.playdata(); if (d && d.card && d.card.id) return d.card; } catch (e) {}
      try { var a = Lampa.Storage.get('activity', {}) || {}; return a.movie || a.card || null; } catch (e) { return null; }
    }
    // На КАЖДЫЙ старт плеера: +1 к счётчику показов открытой карточки и +1 к числу РАЗНЫХ дней просмотра.
    function logWatch() {
      try {
        var card = playedCard();
        if (!card || !card.id) return;
        var key = card.id + '_' + (card.name ? 'tv' : 'movie');
        var stats = watchStats();
        var e = stats[key] || { n: 0, d: 0 };
        var day = ''; try { day = new Date().toISOString().slice(0, 10); } catch (er) {}
        e.n = (e.n || 0) + 1;
        if (day && e.lastDay !== day) { e.d = (e.d || 0) + 1; e.lastDay = day; }
        e.title = (card.title || card.name || '') + '';
        e.year = String(card.release_date || card.first_air_date || '').slice(0, 4);
        e.genre_ids = card.genre_ids || (Array.isArray(card.genres) ? card.genres.map(function (g) { return g && g.id; }) : []);
        e.ts = Date.now();
        stats[key] = e;
        var keys = Object.keys(stats);                          // cap 400 most-recent (unbounded-growth guard)
        if (keys.length > 400) keys.sort(function (a, b) { return (stats[b].ts || 0) - (stats[a].ts || 0); }).slice(400).forEach(function (k) { delete stats[k]; });
        Lampa.Storage.set('lampac_watch_stats', stats);
      } catch (e) {}
    }

    // ===== движок вовлечённости: % досмотра, время просмотра, "досмотрел или нет" =====
    // Опрашиваем <video> раз в 5с (надёжно и для hls.js /gst/, и для торрент-прямого): запоминаем МАКС.% ,
    // копим реально просмотренные секунды, ставим fin при >=85%. Всё в lampac_watch_stats (p / secs / fin).
    // Не зависит от точных событий плеера Lampa — работает по факту наличия проигрываемого <video>.
    var _w = null, _wsave = 0;
    function engCard() { return playedCard(); }
    function engStart() {
      engFlush(true);
      var c = engCard(); if (!c || !c.id) { _w = null; return; }
      _w = { key: c.id + '_' + (c.name ? 'tv' : 'movie'), title: (c.title || c.name || '') + '',
             year: String(c.release_date || c.first_air_date || '').slice(0, 4),
             genre_ids: c.genre_ids || (Array.isArray(c.genres) ? c.genres.map(function (g) { return g && g.id; }) : []),
             last: Date.now(), maxp: 0, secs: 0, counted: false };
    }
    function engTick() {
      if (!_w) return;
      var cur = 0, dur = 0, now = Date.now();
      try { var v = document.querySelector('video'); if (v && v.duration && isFinite(v.duration)) { cur = v.currentTime || 0; dur = v.duration; } } catch (e) {}
      if (dur > 0) { var p = Math.min(100, Math.round(cur / dur * 100)); if (p > _w.maxp) _w.maxp = p; }
      var dt = (now - _w.last) / 1000; if (dt > 0 && dt < 30) _w.secs += dt;   // считаем только реальные интервалы (паузы/скипы >30с игнор)
      _w.last = now;
      if (now - _wsave > 12000) { _wsave = now; engFlush(false); }
    }
    function engFlush(reset) {
      if (!_w) { return; }
      try {
        var stats = watchStats(), e = stats[_w.key] || { n: 0, d: 0 };
        e.p = Math.max(e.p || 0, _w.maxp || 0);
        e.secs = Math.round((e.secs || 0) + (_w.secs || 0)); _w.secs = 0;
        if (_w.maxp >= 85 && !_w.counted) { e.fin = (e.fin || 0) + 1; _w.counted = true; }
        e.title = _w.title || e.title; e.year = _w.year || e.year;
        if (Array.isArray(_w.genre_ids) && _w.genre_ids.length) e.genre_ids = _w.genre_ids;
        e.ts = Date.now(); stats[_w.key] = e;
        var keys = Object.keys(stats);
        if (keys.length > 400) keys.sort(function (a, b) { return (stats[b].ts || 0) - (stats[a].ts || 0); }).slice(400).forEach(function (k) { delete stats[k]; });
        Lampa.Storage.set('lampac_watch_stats', stats);
      } catch (e) {}
      if (reset) _w = null;
    }
    // Единый опрос: есть играющее видео -> открыть/вести сессию; видео пропало >15с -> закрыть.
    function engPoll() {
      var v = null; try { v = document.querySelector('video'); } catch (e) {}
      var playing = v && !v.ended && v.duration && isFinite(v.duration) && (v.currentTime || 0) > 0;
      if (playing) { var c = engCard(); if (_w && c && _w.key !== (c.id + '_' + (c.name ? 'tv' : 'movie'))) engStart(); else if (!_w) engStart(); engTick(); }
      else if (_w && (Date.now() - _w.last > 15000)) engFlush(true);
    }

    function tmdb(path, cb, fail) {
      try {
        // page=1 явно: так ключ кеша совпадает с тем, что греет FeedWarmer, и зеркало TMDB не путает списки с карточкой
        var url = '{localhost}/tmdb/api/3/' + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'api_key=' + KEY + '&language=' + lang() + (/[?&]page=/.test(path) ? '' : '&page=1');
        var net = new Lampa.Reguest();
        net.timeout = 10000;
        net.silent(url, function (j) { cb(j && j.results ? j.results : []); }, function () { cb([]); if (fail) fail(); });
      } catch (e) { cb([]); }
    }

    // Taste profile from the user's OWN history/favorites. Genre weights: recent watches > old; likes strong+,
    // dislikes strong-. `watched` set excludes everything already seen from the recommendations.
    function profile() {
      function fav(t) { try { return (Lampa.Favorite.get({ type: t }) || []).filter(Boolean); } catch (e) { return []; } }
      var history = fav('history'), liked = fav('like'), thrown = fav('thrown'), viewed = fav('viewed');
      var genre = {}, watched = {}, seeds = [];
      function g(c, w) {
        var ids = c.genre_ids || (Array.isArray(c.genres) ? c.genres.map(function (x) { return x && x.id; }) : []);
        (ids || []).forEach(function (id) { if (id != null) genre[id] = (genre[id] || 0) + w; });
      }
      history.forEach(function (c, i) { watched[keyOf(c)] = true; g(c, 1 / (1 + i * 0.15)); if (i < 8 && c.id) seeds.push({ id: c.id, m: method(c) }); });
      viewed.forEach(function (c) { watched[keyOf(c)] = true; g(c, 0.5); });
      liked.forEach(function (c) { watched[keyOf(c)] = true; g(c, 2.5); if (c.id) seeds.unshift({ id: c.id, m: method(c) }); });
      thrown.forEach(function (c) { watched[keyOf(c)] = true; g(c, -2); });
      // Поведенческие сигналы (главный источник для рекомендаций): пересмотры + ДОСМОТР до конца/высокий %
      // усиливают жанры; брошенное на старте — слегка минусует. Именно поведение важнее списков избранного.
      var ws = watchStats();
      Object.keys(ws).forEach(function (k) {
        var e = ws[k]; if (!e || !Array.isArray(e.genre_ids)) return;
        var b = 0;
        if (e.d >= 2 || e.n >= 3) b += Math.min(3, e.d || 1);          // пересматривает / возвращается
        if (e.fin) b += 2;                                             // досматривает до конца
        else if ((e.p || 0) >= 70) b += 1;                            // почти досмотрел
        else if ((e.p || 0) > 0 && e.p < 20 && (e.n || 0) <= 1) b -= 1; // бросил на старте — слабый минус
        if (b) e.genre_ids.forEach(function (id) { if (id != null) genre[id] = (genre[id] || 0) + b; });
      });
      var top = Object.keys(genre).filter(function (k) { return genre[k] > 0; }).sort(function (a, b) { return genre[b] - genre[a]; }).slice(0, 4);
      return { genre: genre, watched: watched, seeds: seeds.slice(0, 6), top: top };
    }

    function score(c, p) {
      if (!c || !c.id || !c.poster_path) return -1;
      if (p.watched[keyOf(c)]) return -1;                        // already watched -> never recommend
      var gg = 0; (c.genre_ids || []).forEach(function (id) { gg += (p.genre[id] || 0); });
      return gg * 2 + (c.vote_average || 0) * 0.3 + Math.log10((c.vote_count || 0) + 10); // genre affinity dominates
    }

    // Собрать РЕАЛЬНЫЙ шорт-лист кандидатов из каталога: discover по любимым жанрам + /recommendations по
    // недавним тайтлам (глобальный co-watch сигнал TMDB) — уже отранжированный по вкусу. Это и кандидаты для
    // LLM-переранжировки, и content-based результат сам по себе (если ИИ недоступен — берём этот порядок).
    function getCandidates(p, cb) {
      var pool = {}, pending = 0, fin = false;
      function collect(list) { (list || []).forEach(function (c) { if (c && c.id && c.poster_path && !p.watched[keyOf(c)]) pool[keyOf(c)] = c; }); }
      function check() { if (pending !== 0 || fin) return; fin = true; cb(rankPool(pool, p, 45)); }
      if (p.top.length) {
        var csv = p.top.join(',');
        pending += 2;
        tmdb('discover/movie?with_genres=' + csv + '&sort_by=popularity.desc&vote_count.gte=80', function (r) { collect(r); pending--; check(); });
        tmdb('discover/tv?with_genres=' + csv + '&sort_by=popularity.desc&vote_count.gte=50', function (r) { collect(r); pending--; check(); });
      }
      p.seeds.forEach(function (s) { pending++; tmdb(s.m + '/' + s.id + '/recommendations', function (r) { collect(r); pending--; check(); }); });
      if (pending === 0) cb([]);
    }

    // --- AI path (Netflix-style LLM reasoning): send taste FACTS to the LLM, get title suggestions ---
    // i18n-off: the model reads it, not the viewer
    function facts() {
      function fav(t) { try { return (Lampa.Favorite.get({ type: t }) || []).filter(Boolean); } catch (e) { return []; } }
      function nm(list, n) { return list.slice(0, n).map(function (c) { var y = c.release_date || c.first_air_date; return (c.title || c.name || '') + (y ? ' (' + String(y).slice(0, 4) + ')' : ''); }).filter(function (s) { return s && s.trim(); }); }
      var ws = watchStats();
      var rewatched = Object.keys(ws).map(function (k) { return ws[k]; })
        .filter(function (e) { return e && (e.d >= 2 || e.n >= 3); })
        .sort(function (a, b) { return (b.d || 0) - (a.d || 0) || (b.n || 0) - (a.n || 0); })
        .slice(0, 10)
        .map(function (e) { return (e.title || '') + (e.year ? (' (' + e.year + ')') : '') + (e.d >= 2 ? (' — смотрел в ' + e.d + ' дн.') : ''); })
        .filter(function (s) { return s.trim(); });
      function tn(e) { return (e.title || '') + (e.year ? (' (' + e.year + ')') : ''); }
      var arr = Object.keys(ws).map(function (k) { return ws[k]; });
      var finished = arr.filter(function (e) { return e && e.fin; }).sort(function (a, b) { return (b.p || 0) - (a.p || 0); }).slice(0, 12).map(tn).filter(function (s) { return s.trim(); });
      var abandoned = arr.filter(function (e) { return e && !e.fin && (e.p || 0) > 0 && e.p < 25; }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }).slice(0, 8).map(tn).filter(function (s) { return s.trim(); });
      return { watched: nm(fav('history'), 20), liked: nm(fav('like'), 15), disliked: nm(fav('thrown'), 10), rewatched: rewatched, finished: finished, abandoned: abandoned, searched: searchHistory().slice(0, 15) };
    }
    // i18n-on
    function parseTitles(text) {
      if (!text) return null;
      try {
        var m = String(text).match(/\[[\s\S]*\]/); var arr = JSON.parse(m ? m[0] : text);
        if (!Array.isArray(arr)) return null;
        return arr.map(function (x) { return typeof x === 'string' ? { title: x, year: 0 } : { title: x.title || x.name, year: x.year || 0 }; }).filter(function (x) { return x.title; });
      } catch (e) { return null; }
    }
    // Map LLM titles -> real TMDB cards via search (best poster'd movie/tv match), keep LLM order, exclude watched.
    function titlesToCards(titles, p, done) {
      var cards = [], pending = 0, fin = false;
      function check() {
        if (pending !== 0 || fin) return; fin = true;
        var seen = {}, out = [];
        cards.sort(function (a, b) { return a.__o - b.__o; }).forEach(function (c) { if (c && c.id && c.poster_path && !p.watched[keyOf(c)] && !seen[keyOf(c)]) { seen[keyOf(c)] = true; delete c.__o; out.push(c); } });
        done(out.slice(0, 20));
      }
      titles.slice(0, 25).forEach(function (t, i) {
        pending++;
        var q = 'search/multi?query=' + encodeURIComponent(t.title) + (t.year ? ('&year=' + t.year + '&first_air_date_year=' + t.year) : '');
        tmdb(q, function (r) {
          var best = null;
          (r || []).forEach(function (c) { if (!best && c && c.poster_path && (!c.media_type || c.media_type !== 'person')) best = c; });
          if (best) { best.__o = i; cards.push(best); }
          pending--; check();
        });
      });
      if (pending === 0) done([]);
    }
    // LLM-ПЕРЕРАНЖИРОВЩИК (grounded): ИИ не выдумывает названия (галлюцинации молча терялись при ресолве),
    // а ВЫБИРАЕТ и сортирует лучшее ИЗ реального шорт-листа кандидатов — по НОМЕРАМ. Использует силу модели
    // (вкус/тон), а не слабость (память точных названий); результат всегда из каталога, ноль потерь. Один
    // запрос по префильтрованному списку, кешируется, при 503/таймауте/мусоре -> null (fallback на наш порядок).
    function rerankAi(p, cands, cb) {
      if (!cands || cands.length < 6) { cb(null); return; }
      var f = facts();
      if (!f.watched.length && !f.liked.length && !f.rewatched.length && !f.finished.length && !f.searched.length) { cb(null); return; }
      var listStr = cands.map(function (c, i) { var y = c.release_date || c.first_air_date; return (i + 1) + '. ' + (c.title || c.name || '') + (y ? ' (' + String(y).slice(0, 4) + ')' : ''); }).join('\n');
      // i18n-off: the model reads it, not the viewer
      var prompt = 'Профиль вкуса зрителя. Смотрел: ' + f.watched.join(', ') + '. '
        + (f.rewatched.length ? 'ПЕРЕСМАТРИВАЛ (сильнейший сигнал вкуса): ' + f.rewatched.join(', ') + '. ' : '')
        + (f.finished.length ? 'Досматривает до конца (заходит): ' + f.finished.join(', ') + '. ' : '')
        + (f.liked.length ? 'Понравилось: ' + f.liked.join(', ') + '. ' : '')
        + (f.searched.length ? 'Искал (текущие интересы): ' + f.searched.join(', ') + '. ' : '')
        + (f.abandoned.length ? 'Бросил в начале (избегай похожего): ' + f.abandoned.join(', ') + '. ' : '')
        + (f.disliked.length ? 'Не понравилось (избегай): ' + f.disliked.join(', ') + '. ' : '')
        + '\n\nСПИСОК кандидатов (все реальные, уже подобраны под него):\n' + listStr
        + '\n\nВыбери ИЗ ЭТОГО списка и отсортируй лучшие 18 под его вкус (по убыванию релевантности; ориентируйся на пересмотры/досмотры/поиск; добавь немного разнообразия). '
        + 'Ответь СТРОГО JSON-массивом НОМЕРОВ из списка, без пояснений и любого текста: [3,17,1,22,...].';
      // i18n-on
      var body = JSON.stringify({ model: 'catgpt-browser', messages: [{ role: 'user', content: prompt }], max_tokens: 400 });
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '{localhost}/ai/chat', true);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.timeout = 130000;
        xhr.onreadystatechange = function () {
          if (xhr.readyState !== 4) return;
          try {
            if (xhr.status !== 200) { cb(null); return; }
            var j = JSON.parse(xhr.responseText);
            var text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
            var m = String(text || '').match(/\[[\s\S]*?\]/);
            var nums = m ? JSON.parse(m[0]) : null;
            if (!Array.isArray(nums)) { cb(null); return; }
            var seen = {}, out = [];
            nums.forEach(function (x) { var i = (parseInt(x, 10) || 0) - 1; var c = cands[i]; if (c && !seen[keyOf(c)]) { seen[keyOf(c)] = true; out.push(c); } });
            cb(out.length >= 5 ? out.slice(0, 20) : null);
          } catch (e) { cb(null); }
        };
        xhr.onerror = function () { cb(null); };
        xhr.ontimeout = function () { cb(null); };
        xhr.send(body);
      } catch (e) { cb(null); }
    }

    // ===== доп. тематические ленты вниз главной =====
    var GENRE_RU = { 16: N('Мультфильмы'), 28: N('Боевики'), 12: N('Приключения'), 35: N('Комедии'), 80: N('Криминал'), 99: N('Документальное'), 18: N('Драмы'), 10751: N('Семейное'), 14: N('Фэнтези'), 36: N('Историческое'), 27: N('Ужасы'), 10402: N('Музыкальные'), 9648: N('Детективы'), 10749: N('Мелодрамы'), 878: N('Фантастика'), 10770: N('ТВ-фильмы'), 53: N('Триллеры'), 10752: N('Военные'), 37: N('Вестерны'), 10759: N('Боевики'), 10762: N('Детские'), 10764: N('Реалити'), 10765: N('Фантастика и фэнтези'), 10766: N('Мыльные оперы'), 10767: N('Ток-шоу'), 10768: N('Военные') };
    function rankPool(pool, p, n) {
      return Object.keys(pool).map(function (k) { return pool[k]; })
        .map(function (c) { return { c: c, s: score(c, p) }; })
        .filter(function (x) { return x.s > 0; })
        .sort(function (a, b) { return b.s - a.s; })
        .map(function (x) { return x.c; }).slice(0, n || 20);
    }
    // "Похоже на просмотренное" = item-item collaborative через TMDB /recommendations (глобальный сигнал
    // "кто смотрел A, смотрит и D"); "[жанр] для вас" = дискавери по любимому жанру. Обе ранжируем по вкусу.
    function buildExtra(p) {
      (function () {
        rows.similar = []; rows.similarDone = false;
        if (!p.seeds.length) { rows.similarDone = true; return; }
        var pool = {}, pend = 0, done = false;
        function coll(r) { (r || []).forEach(function (c) { if (c && c.id && c.poster_path && !p.watched[keyOf(c)]) pool[keyOf(c)] = c; }); }
        function fin() { if (pend !== 0 || done) return; done = true; rows.similar = rankPool(pool, p, 20); rows.similarDone = true; }
        p.seeds.slice(0, 5).forEach(function (s) { pend++; tmdb(s.m + '/' + s.id + '/recommendations', function (r) { coll(r); pend--; fin(); }); });
        if (pend === 0) fin();
      })();
      (function () {
        rows.genre = []; rows.genreDone = false;
        if (!p.top.length) { rows.genreDone = true; return; }
        var gid = p.top[0]; rows.genreTitle = GENRE_RU[gid] ? T('{genre} для вас', { genre: T(GENRE_RU[gid]) }) : '';
        var pool = {}, pend = 2, done = false;
        function coll(r) { (r || []).forEach(function (c) { if (c && c.id && c.poster_path && !p.watched[keyOf(c)]) pool[keyOf(c)] = c; }); }
        function fin() { pend--; if (pend > 0 || done) return; done = true; rows.genre = rankPool(pool, p, 20); rows.genreDone = true; }
        tmdb('discover/movie?with_genres=' + gid + '&sort_by=popularity.desc&vote_count.gte=100', function (r) { coll(r); fin(); });
        tmdb('discover/tv?with_genres=' + gid + '&sort_by=popularity.desc&vote_count.gte=60', function (r) { coll(r); fin(); });
      })();
    }

    // AI first; content-based fallback if the LLM is unconfigured / down / returns nothing usable.
    function build(done) {
      if (building) return; building = true;
      var p = profile();
      if (!p.top.length && !p.seeds.length) {
        // новый зритель: подбирать не из чего. Отвечают сразу все три ряда: два из них молчали, и главная целиком
        // ждала их свои 3 секунды
        building = false; recs = [];
        rows.similar = []; rows.similarDone = true;
        rows.genre = []; rows.genreDone = true;
        done([]); return;
      }
      buildExtra(p);                              // доп. ленты (похожее + любимый жанр) параллельно
      getCandidates(p, function (cands) {         // 1) реальный шорт-лист из каталога (content-based) — быстро
        if (!cands.length) { recs = []; building = false; done([]); return; }
        var gen = ++buildGen;
        recs = cands.slice(0, 20);                // показать СРАЗУ (content-порядок) -> одно обновление главной
        building = false; done(recs);
        rerankAi(p, cands, function (ordered) {   // 2) LLM переранжирует ТИХО (без повторного дёрганья страницы;
          if (gen === buildGen && ordered && ordered.length >= 5) recs = ordered;   // подхватится при след. рендере)
        });
      });
    }

    // Асинхронный ряд главной. БАГ, который это чинит: при открытии главная рисовалась БЕЗ наших рядов
    // (данные ещё грузятся), а потом каждый ряд по приходу данных дёргал Lampa.Activity.refresh() — вся
    // главная перерисовывалась (мигание, сброс прокрутки) = "страница перезагружается при запуске".
    // Lampa сама умеет асинхронные ряды: Api.partNext/Progress ждёт callback каждого ряда и пропускает пустые.
    // Поэтому отдаём функцию, которая ждёт готовности данных (poll 100мс) не дольше maxMs и вызывает call РОВНО
    // один раз. Не успели — ряд пропускается в этот показ и появится при следующем рендере главной, без refresh().
    function asyncRow(ready, get, title, maxMs) {
      return function (call) {
        var fired = false, t0 = Date.now(), iv = null;
        function fin() {
          if (fired) return; fired = true; if (iv) clearInterval(iv);
          var list = [];
          try { list = ready() ? (get() || []).slice() : []; } catch (e) {}
          call({ results: list, title: typeof title === 'function' ? title() : title });
        }
        try { if (ready()) return fin(); } catch (e) {}
        iv = setInterval(function () {
          var ok = false; try { ok = ready(); } catch (e) {}
          if (ok || Date.now() - t0 > maxMs) fin();
        }, 100);
      };
    }

    // ЕДИНЫЙ throttle на обновление главной. БАГ, который это чинит: ленты приходят асинхронно в разное время
    // (main после LLM ~7с, «похожее»/«жанр» ~2с) и КАЖДАЯ дёргала полный Lampa.Activity.refresh() → страница
    // «сама дёргалась»/мигала несколько раз подряд. Теперь коалесцируем: не чаще одного refresh в ~1.5с
    // (первый вызов планирует обновление, все последующие в этом окне — глотаются), и только пока мы на 'main'.
    var _refT = null;
    function refresh() {
      try {
        var a = Lampa.Activity.active && Lampa.Activity.active();
        if (!(a && a.component === 'main')) return;
        if (_refT) return;                              // обновление уже запланировано — коалесцируем
        _refT = setTimeout(function () {
          _refT = null;
          try {
            var b = Lampa.Activity.active && Lampa.Activity.active();
            // поверх главной уже открыли окно, меню или настройки: refresh() отобрал бы у них управление и закрыл
            var c = (Lampa.Controller.enabled() || {}).name;
            if (b && b.component === 'main' && (c === 'content' || c === 'items_line' || c === 'menu' || c === 'head')) Lampa.Activity.refresh();
          } catch (e) {}
        }, 1500);
      } catch (e) {}
    }

    // Пересобрать рекомендации из САМЫХ СВЕЖИХ данных (история + счётчики пересмотров + поиск).
    function rebuild(notify) {
      recs = null; building = false;
      // подбор идёт до 10 секунд: сразу видно, что пункт меню сработал
      if (notify) try { Lampa.Noty.show(T('Подбираем рекомендации…')); } catch (e) {}
      build(function (list) {
        if (notify && list && list.length) refresh();       // показывать нечего -> главную не трогаем
        try { if (notify && Lampa.Noty) Lampa.Noty.show((list && list.length) ? T('Рекомендации обновлены, они на главной') : T('Пока мало данных: посмотрите пару фильмов или сериалов')); } catch (e) {}
      });
    }

    // Пункт левого меню "Обновить рекомендации". Пере-добавляется на ре-рендер меню (без дублей).
    function addMenuButton() {
      try {
        var $ = window.$ || window.jQuery;
        if (!$ || !Lampa.Menu || !Lampa.Menu.render) return;
        var body = Lampa.Menu.render();
        var list = body && body.find ? body.find('.menu__list').eq(0) : null;
        if (!list || !list.length || list.find('.lampac-recommend-refresh').length) return;
        var item = $('<li class="menu__item selector lampac-recommend-refresh">' +
          '<div class="menu__ico"><svg width="24" height="24" viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19.6 9A8.3 8.3 0 1 0 20.3 12.4"/><path d="M20 4.6V9h-4.4"/></svg></div>' +
          '<div class="menu__text">' + T('Обновить рекомендации') + '</div></li>');
        item.on('hover:enter', function () { rebuild(true); });
        list.append(item);
      } catch (e) {}
    }

    function install() {
      if (!ready() || window.__lampac_recommend) return false;
      window.__lampac_recommend = true;

      // ongoing data collection: count plays/rewatches per title for the profile + LLM facts.
      try { if (Lampa.Player && Lampa.Player.listener) Lampa.Player.listener.follow('start', logWatch); } catch (e) {}
      // % досмотра / время просмотра / "досмотрел или нет" — опрос <video> раз в 5с (надёжно для hls.js и торрента).
      try { setInterval(engPoll, 5000); } catch (e) {}
      try { window.addEventListener('beforeunload', function () { engFlush(true); }); } catch (e) {}

      Lampa.ContentRows.add({
        name: 'lampac_recommend',
        title: T('Это вам понравится'),
        index: 2,
        screen: ['main'],
        call: function (params, screen) {
          if (recs === null) build(function () {});                       // строим (тихо) и ждём ниже
          if (recs !== null && !recs.length) return;                      // пусто -> ряд пропускаем
          return asyncRow(function () { return recs !== null; }, function () { return recs; }, T('Это вам понравится'), 3000);
        }
      });

      // Доп. лента: item-item collaborative ("кто смотрел это — смотрит и…") через TMDB /recommendations.
      Lampa.ContentRows.add({
        name: 'lampac_recommend_similar',
        title: T('Похоже на просмотренное'),
        index: 3,
        screen: ['main'],
        call: function () {
          if (rows.similarDone && !(rows.similar && rows.similar.length)) return;
          return asyncRow(function () { return !!rows.similarDone; }, function () { return rows.similar; }, T('Похоже на просмотренное'), 3000);
        }
      });
      // Доп. лента по любимому жанру ("Мультфильмы для вас" и т.п.) — заголовок динамический.
      Lampa.ContentRows.add({
        name: 'lampac_recommend_genre',
        title: T('Любимый жанр'),
        index: 4,
        screen: ['main'],
        call: function () {
          if (rows.genreDone && !(rows.genre && rows.genre.length)) return;
          return asyncRow(function () { return !!rows.genreDone; }, function () { return rows.genre; }, function () { return rows.genreTitle || T('Любимый жанр'); }, 3000);
        }
      });

      // ==== Ряды-фиды на главной: тренд дня / в кино / популярное / тематические подборки ====================
      // Каждый ряд — ContentRows (как ряды рекомендаций). Данные тянем ЛЕНИВО через кешируемый /tmdb/api/
      // (1мс из кеша), при первом показе ряда; после загрузки refresh() перерисовывает главную. Пустой фид ->
      // ряд скрыт. Порядок: сразу после рядов рекомендаций (index 5+).
      var feedRows = {};
      function addFeedRow(name, title, key, path, index, own) {
        try {
          Lampa.ContentRows.add({
            name: name, title: title, index: index, screen: ['main'],
            call: function () {
              // `own`: главная самой Lampa из TMDB (все языки, кроме русского) уже показывает этот ряд
              if (own && Lampa.Storage.field('source') === 'tmdb') return;
              if (feedRows[key] === undefined) {             // ещё не грузили -> запускаем один раз
                feedRows[key] = null;                         // помечаем "в процессе"
                tmdb(path, function (r) { feedRows[key] = (r && r.length) ? r : []; },
                  function () { setTimeout(function () { feedRows[key] = undefined; }, 1000); }); // сбой сети: следующая главная спросит снова
              }
              if (feedRows[key] && !feedRows[key].length) return;   // пустой фид -> ряд скрыт
              return asyncRow(function () { return !!feedRows[key]; }, function () { return feedRows[key]; }, title, 5000);
            }
          });
        } catch (e) {}
      }
      addFeedRow('lampac_trend_day',   T('Сегодня в тренде'), 'trend_day',  'trending/movie/day', 5, true);
      addFeedRow('lampac_now_cinema',  T('Сейчас в кино'),    'now_cinema', 'movie/now_playing',  6, true);
      addFeedRow('lampac_now_watch',   T('Сейчас смотрят'),   'now_watch',  'movie/popular',      7, true);
      // Тематические подборки (жанры) — стартовый набор; расширяется добавлением строк addFeedRow(...discover/movie?with_genres=..)
      addFeedRow('lampac_theme_horror',T('Ужасы'),            'th_horror',  'discover/movie?with_genres=27&sort_by=popularity.desc',  8);
      addFeedRow('lampac_theme_scifi', T('Фантастика'),       'th_scifi',   'discover/movie?with_genres=878&sort_by=popularity.desc', 9);
      addFeedRow('lampac_theme_crime', T('Криминал'),         'th_crime',   'discover/movie?with_genres=80&sort_by=popularity.desc',  10);

      // Pre-build ~4s after load (history is populated by then) so the row is ready on the first home paint.
      setTimeout(function () { if (recs === null) build(function () {}); }, 4000);

      // "Обновить рекомендации" в левом меню + пере-добавление, если меню перерисуется.
      setTimeout(addMenuButton, 1500);
      try { if (Lampa.Listener && Lampa.Listener.follow) Lampa.Listener.follow('menu', function () { setTimeout(addMenuButton, 100); }); } catch (e) {}

      // Авто-обновление на свежих данных раз в 8 часов (подхватывает новую "биг дату" просмотров/поиска).
      try { setInterval(function () { rebuild(false); }, 8 * 3600 * 1000); } catch (e) {}
    }

    var n = 0, t = setInterval(function () { n++; if (install() || n > 150) clearInterval(t); }, 400);
  })();

  // ===== Префетч данных карточек в поле зрения → мгновенное открытие =====
  // Открытие карточки сейчас ~1.8с: холодные под-запросы (детали + credits + recommendations + similar +
  // videos) к TMDB через RU-relay. Решение: когда карточка ПОЯВЛЯЕТСЯ и задерживается в поле зрения ~0.5с,
  // заранее грузим её полные данные через Lampa.Api.full — они кешируются (сервер ~1мс + клиент Lampa.Api),
  // и последующее ОТКРЫТИЕ мгновенное. card_data берём прямо с DOM-узла (Lampa кладёт его на .card через
  // Template.js→cloneNode + расширенный Node.prototype). Дедуп (каждую 1 раз) + не больше 2 параллельно (не
  // заваливаем relay) + dwell-таймер (быстрый скролл ничего не грузит). Всё обёрнуто — не может ничего сломать.
  (function() {
    function ready() { return window.Lampa && Lampa.Api && Lampa.Api.full && window.IntersectionObserver && window.MutationObserver; }
    // Телевизор с видом Movixio: данные карточки, на которой стоит пульт, загружает movixio-ui (src/ahead.js), и
    // страница открывается сразу по карточке. Все карточки на экране разом — десятки запросов: для приставки это много.
    function tvAhead() {
      try { return Lampa.Platform.tv() && window.__movixio_ui && !/ off$/.test(window.__movixio_ui); } catch (e) { return false; }
    }
    function install() {
      if (!ready() || window.__lampac_prefetch) return false;
      try { if (Lampa.Platform.tv() && !window.appready) return false; } catch (e) {} // вид подключается до готовности приложения
      if (tvAhead()) return true;
      window.__lampac_prefetch = true;
      var done = {}, timers = {}, queue = [], busy = 0, MAX = 2;
      function methodOf(d) { return (d.media_type === 'tv' || d.name || d.first_air_date || d.number_of_seasons) ? 'tv' : 'movie'; }
      function pump() {
        while (busy < MAX && queue.length) {
          busy++;
          (function (d) {
            var m = methodOf(d), fin = function () { busy--; pump(); };
            try { Lampa.Api.full({ id: d.id, method: m, card: d, page: 1, source: d.source }, fin, fin); }
            catch (e) { fin(); }
          })(queue.shift());
        }
      }
      var io = new IntersectionObserver(function (ents) {
        for (var i = 0; i < ents.length; i++) {
          var en = ents[i], el = en.target, d = el && el.card_data;
          if (!d || !d.id || d.media_type === 'person') { io.unobserve(el); continue; }
          var k = d.id + '_' + methodOf(d);
          if (done[k]) { io.unobserve(el); continue; }
          if (en.isIntersecting) {
            if (!timers[k]) timers[k] = setTimeout((function (el, d, k) { return function () { delete timers[k]; if (done[k]) return; done[k] = true; io.unobserve(el); queue.push(d); pump(); }; })(el, d, k), 500);
          } else if (timers[k]) { clearTimeout(timers[k]); delete timers[k]; }
        }
      }, { rootMargin: '200px', threshold: 0.05 });
      function scan(root) { try { var cs = root.querySelectorAll ? root.querySelectorAll('.card') : []; for (var i = 0; i < cs.length; i++) { var c = cs[i]; if (!c.__pf) { c.__pf = 1; if (c.card_data) io.observe(c); } } } catch (e) {} }
      scan(document);
      try {
        new MutationObserver(function (muts) {
          for (var i = 0; i < muts.length; i++) { var a = muts[i].addedNodes || []; for (var j = 0; j < a.length; j++) { var n = a[j]; if (n && n.nodeType === 1) { if (n.classList && n.classList.contains('card') && !n.__pf) { n.__pf = 1; if (n.card_data) io.observe(n); } scan(n); } } }
        }).observe(document.body, { childList: true, subtree: true });
      } catch (e) {}
      return true;
    }
    var n = 0, t = setInterval(function () { n++; if (install() || n > 150) clearInterval(t); }, 400);
  })();

  // Route EVERY TMDB poster/backdrop (…/t/p/<size>/<file>) through OUR server image proxy — PROACTIVELY
  // (not just on error), because the default hosts (image.tmdb.org / imagetmdb.com / a CUB
  // proxy) are unreliable on the client network. Our /imgproxy downloads each image once from imagetmdb.com
  // (which the server reaches) and serves it from a 2-day disk cache. Works for TMDB.image AND CUB feed URLs.
  (function() {
    var IMG_RE = /\/t\/p\/([A-Za-z0-9_-]+\/[^"'\s?&#)]+)/;
    var PROXY = '{localhost}/imgproxy/t/p/';                 // {localhost} is replaced with our host at serve time

    function toMirror(src) {
      src = String(src || '');
      if (src.indexOf('/imgproxy/') !== -1) return null;      // already going through our proxy
      var m = src.match(IMG_RE);
      if (!m) return window.lampac_cub_local ? window.lampac_cub_local(src) : null; // not TMDB's: CUB's comes through /cub/, others stay
      // collapse the double slash proxy paths produce (…/t/p/w300//abc.jpg)
      return PROXY + m[1].replace(/\/{2,}/g, '/');
    }

    // Intercept EVERY assignment to <img>.src at the property level — this catches OFF-DOM images too
    // (the Background/blur module loads backdrops via `new Image(); img.src = url`, which the DOM
    // MutationObserver below can never see). Runs before any image loads, so the wrong host is never hit.
    try {
      var proto = (window.HTMLImageElement && HTMLImageElement.prototype) || (window.Image && Image.prototype);
      var d = proto && Object.getOwnPropertyDescriptor(proto, 'src');
      if (d && d.set && d.get) {
        Object.defineProperty(proto, 'src', {
          configurable: true,
          enumerable: d.enumerable,
          get: function() { return d.get.call(this); },
          set: function(v) { var nu = toMirror(v); d.set.call(this, nu || v); }
        });
      }
    } catch (e) {}

    function fix(img) {
      try {
        if (!img || img.tagName !== 'IMG' || img.getAttribute('data-tmdbm')) return;
        var nu = toMirror(img.getAttribute('src') || img.src);
        if (nu) { img.setAttribute('data-tmdbm', '1'); img.src = nu; }
      } catch (e) {}
    }

    // Proactive: rewrite <img> src as they appear / change (before the wrong host even loads).
    try {
      var mo = new MutationObserver(function(muts) {
        for (var i = 0; i < muts.length; i++) {
          var mu = muts[i];
          if (mu.type === 'attributes') fix(mu.target);
          else if (mu.addedNodes) {
            for (var j = 0; j < mu.addedNodes.length; j++) {
              var n = mu.addedNodes[j];
              if (!n || n.nodeType !== 1) continue;
              if (n.tagName === 'IMG') fix(n);
              else if (n.querySelectorAll) { var q = n.querySelectorAll('img'); for (var k = 0; k < q.length; k++) fix(q[k]); }
            }
          }
        }
      });
      mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
    } catch (e) {}

    // Safety net: anything that still slips through and fails -> mirror (capture phase; img 'error' won't bubble).
    try {
      document.addEventListener('error', function(e) {
        var el = e && e.target;
        if (!el || el.tagName !== 'IMG' || el.getAttribute('data-tmdbm')) return;
        var nu = toMirror(el.getAttribute('src') || el.src);
        if (nu) { el.setAttribute('data-tmdbm', '1'); el.src = nu; }
      }, true);
    } catch (e) {}
  })();

  //localStorage.setItem('cub_mirrors', '["mirror-kurwa.men"]');
  
  window.lampa_settings = window.lampa_settings || {};
  window.lampa_settings.torrents_use = true;    // Показывать кнопку торрентов
  window.lampa_settings.demo = false;           // demo off
  window.lampa_settings.read_only = false;      // Режим только для чтения, без кнопок онлайн и расширений
  window.lampa_settings.socket_use = false;     // cub - сокет CUB выключен: он передаёт CUB аккаунт и IP зрителя (синхронизация у нас своя)
  window.lampa_settings.socket_url = undefined; // cub - Адрес сокета, по умолчанию лампа берет адреса из манифеста
  window.lampa_settings.socket_methods = true;  // cub - Обрабатывать сообщения сокетов
  window.lampa_settings.account_use = false;  // cub-аккаунты выключены — используется локальный аккаунт (модуль UserAccount)
  window.lampa_settings.account_sync = false; // cub-синхронизация выключена — закладки/таймкоды идут через локальную БД (Sync/TimeCode)
  window.lampa_settings.plugins_store = true; // cub магазин расширений
  window.lampa_settings.feed = true;          // cub лента
  window.lampa_settings.iptv = false;         // Является ли приложение IPTV
  window.lampa_settings.white_use = false;    // Белая и пушистая лампа, для одобрения модерации
  window.lampa_settings.push_state = true;    // адрес в url /?card=1241982&media=movie 
  window.lampa_settings.lang_use = true;      // Подключить другие языки интерфейса, по умолчанию только русский и английский
  window.lampa_settings.plugins_use = true;   // Разрешить установку плагинов и расширений
  window.lampa_settings.dcma = false;         // Добавить список блокировки карточек, пример: [{"id":3566556,"cat":"movie"},...]
  window.lampa_settings.services = true;      // Различные сервисы cub в приложении
  window.lampa_settings.youtube = true;       // Подключить YouTube API
  window.lampa_settings.geo = false;          // Не спрашивать гео у CUB: регион RU, TMDB и так идёт через наш прокси
  window.lampa_settings.mirrors = false;      // Не проверять зеркала CUB из браузера

  window.lampa_settings.disable_features = window.lampa_settings.disable_features || {};
  window.lampa_settings.disable_features.dmca = true;           // шлет нахер правообладателей - on
  window.lampa_settings.disable_features.ads = true;            // Вспомогатиленые сервисы на подписку према
  // Всё, что на каждой карточке сообщает CUB, что открыто, и чего без аккаунта CUB всё равно нет — выключено
  window.lampa_settings.disable_features.reactions = true;      // cub реакции
  window.lampa_settings.disable_features.discuss = true;        // cub комментарии
  window.lampa_settings.disable_features.metadata = true;       // cub AI-метаданные карточки (api/ai/video-view)
  window.lampa_settings.disable_features.remote_configuration = true; // удалённая настройка через CUB
  window.lampa_settings.disable_features.friends = true;        // cub друзья
  window.lampa_settings.disable_features.ai = true;             // cub AI-поиск ВЫКЛ — cub.red отдаёт 404 и висит ~2с на каждой карточке (лагают источники)
  window.lampa_settings.disable_features.install_proxy = false; // cub tmdb proxy
  window.lampa_settings.disable_features.subscribe = true;      // cub подписки
  window.lampa_settings.disable_features.blacklist = false;     // Черный список плагинов
  window.lampa_settings.disable_features.persons = true;        // Подписка на актеров (аккаунт CUB)
  window.lampa_settings.disable_features.trailers = false;      // Трейлеры
  window.lampa_settings.disable_features.lgbt = true;           // Разрешить ЛГБТ контент

  window.lampa_settings.developer = window.lampa_settings.developer || {};
  
  
  {lampainit-invc}

  var timer = setInterval(function() {
    if (typeof Lampa !== 'undefined') {
      clearInterval(timer);
	  
      if (lampainit_invc)
        lampainit_invc.appload();

      if ({btn_priority_forced})
        Lampa.Storage.set('full_btn_priority', '{full_btn_priority_hash}');

      var unic_id = Lampa.Storage.get('lampac_unic_id', '');
      if (!unic_id) {
        unic_id = Lampa.Utils.uid(8).toLowerCase();
        Lampa.Storage.set('lampac_unic_id', unic_id);
      }

      Lampa.Utils.putScriptAsync(["{localhost}/privateinit.js?account_email=" + encodeURIComponent(Lampa.Storage.get('account_email', '')) + "&uid=" + encodeURIComponent(Lampa.Storage.get('lampac_unic_id', ''))], function() {});

      if (window.appready) {
        start();
      }
      else {
        Lampa.Listener.follow('app', function(e) {
          if (e.type == 'ready') {
            start();
          }
        });
      }

	  {pirate_store}
    }
  }, 200);

  function pluginBaseName(url) {
    if (!url) return null;
    var tokenized = url.match(/\/([a-z0-9_-]+)\/js\//i);
    if (tokenized) return tokenized[1].toLowerCase();
    var nested = url.match(/\/([a-z0-9_-]+)\/([a-z0-9_-]+)\.js(\?|$)/i);
    if (nested) return nested[2].toLowerCase();
    var flat = url.match(/\/([a-z0-9_-]+)\.js(\?|$)/i);
    if (flat) return flat[1].toLowerCase();
    return null;
  }

  function hasPluginFamily(installed, baseName) {
    return installed.some(function (p) {
      return pluginBaseName(p.url) === baseName;
    });
  }

  var syncOrchestratorChildren = { bookmark: true, timecode: true };

  function shouldSkipPlugin(plugin, installed) {
    if (installed.some(function (p) { return p.url == plugin.url; }))
      return true;

    var base = pluginBaseName(plugin.url);
    if (!base) return false;

    if (hasPluginFamily(installed, base))
      return true;

    if (syncOrchestratorChildren[base] && hasPluginFamily(installed, 'sync'))
      return true;

    return false;
  }

  function hostOf(url) {
    var m = String(url || '').match(/^https?:\/\/([^\/?#]+)/i);
    return m ? m[1].toLowerCase() : '';
  }

  // the plugins this site gives out
  var offered = {initiale};

  // the settings a new viewer starts with
  var defaults = {
    source: 'cub',
    video_quality_default: '2160',
    full_btn_priority: '{full_btn_priority_hash}',
    proxy_tmdb: '{country}' == 'RU',
    poster_size: 'w300',
    parser_use: 'true',
    jackett_url: '{jachost}',
    jackett_key: '1',
    parser_torrent_type: 'jackett'
  };

  // What has to change in a viewer's list of plugins (nothing is changed here):
  //   drop: a plugin under its plain address when the viewer has the same one with a token; and our own (author
  //         lampac/movixio) that came from another of our servers and that this one does not offer: a site that moved
  //         to a server of its own kept giving out plugins from the old address; and a section this server had and
  //         has switched off (`retired`): Lampa would report it missing at every start;
  //   add:  what the site offers and the list has not got. Every start: a backup restored from the cloud replaces
  //         the whole list.
  var retired = ['sisi', 'startpage']; // the second one is the first one's start page

  function planPlugins(list) {
    var here = hostOf('{localhost}');
    var urls = offered.map(function (p) { return p.url; });
    var tokenized = {};
    list.forEach(function (p) {
      if (/\/js\//.test(p.url)) tokenized[pluginBaseName(p.url)] = true;
    });

    var drop = list.filter(function (p) {
      if (tokenized[pluginBaseName(p.url)] && !/\/js\//.test(p.url) && /\.js(\?|$)/.test(p.url)) return true;
      var host = hostOf(p.url);
      var base = pluginBaseName(p.url);
      if (!!host && host === here && retired.indexOf(base) >= 0 && !hasPluginFamily(offered, base)) return true;
      return !!host && !!here && host !== here && urls.indexOf(p.url) < 0 && (p.author === 'lampac' || p.author === 'movixio');
    });
    var result = list.filter(function (p) { return drop.indexOf(p) < 0; });
    var add = offered.filter(function (p) {
      if (shouldSkipPlugin(p, result)) return false;
      result.push(p);
      return true;
    });
    return { drop: drop, add: add, list: result };
  }

  // ── The viewer's language ──
  // A new viewer on a TV is asked: Lampa's own first screen is the choice of a language, it comes when none is stored.
  // A phone and a computer have said theirs already: the browser's languages in their order, the first one Lampa speaks.
  // Later it is changed in the interface's settings, everywhere (Lampa loads the page again then).
  var LANGS = ['ru', 'en', 'uk', 'be', 'zh', 'pt', 'bg', 'he', 'cs', 'ro', 'fr', 'pl', 'lt', 'es']; // Lampa's own
  // what a browser calls some of them, and languages whose readers are more at home in Russian than in English
  var AKIN = { ua: 'uk', by: 'be', iw: 'he', mo: 'ro', kk: 'ru', ky: 'ru', uz: 'ru', tg: 'ru', tk: 'ru', tt: 'ru', ba: 'ru', cv: 'ru', hy: 'ru', az: 'ru' };

  function browserLang() {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || navigator.userLanguage || 'ru'];
    for (var i = 0; i < list.length; i++) {
      var code = String(list[i]).toLowerCase().split(/[-_]/)[0];
      if (LANGS.indexOf(code) >= 0) return code;
      if (AKIN[code]) return AKIN[code];
    }
    return 'en';
  }

  // The catalogue of films has next to nothing in Belarusian (one popular series in twenty, the rest in their own
  // letters): the names and texts are the Russian ones there.
  function catalogue(lang) { return lang === 'be' ? 'ru' : lang; }

  // After a TV's choice Lampa runs already and keeps what it has read or written in its memory: through its own door.
  function keep(ls, name, value) {
    if (window.Lampa && Lampa.Storage && Lampa.Storage.set) Lampa.Storage.set(name, value, true);
    ls.setItem(name, value);
  }

  // The language is known (at the start, or a TV's viewer has just chosen it). CUB's lists come in Russian whatever is
  // asked: every other language takes them from TMDB, which has titles and texts in it. The list is changed only where
  // it was ours ("mx_lang" is the language it was taken for, "mx_source" says the change was not the viewer's own).
  function speak(ls, first) {
    var lang = ls.getItem('language');
    var before = ls.getItem('mx_lang');
    var source = ls.getItem('source');
    if (first || (before && before !== lang)) {
      var russian = catalogue(lang) === 'ru';
      if (!russian && (first || source === 'cub' || source === null)) {
        keep(ls, 'source', 'tmdb');
        ls.setItem('mx_source', '1');
      } else if (russian && (first || (source === 'tmdb' && ls.getItem('mx_source')))) {
        keep(ls, 'source', 'cub');
        ls.removeItem('mx_source');
      }
      if (ls.getItem('tmdb_lang') === lang) keep(ls, 'tmdb_lang', catalogue(lang));
    }
    if (before !== lang) ls.setItem('mx_lang', lang);
    document.documentElement.lang = lang;
    if (window.MxT) window.MxT.want(lang);
  }

  // Lampa's choice is on the screen: the remote starts on the TV's own language; the answer is Lampa's to store.
  function awaitChoice(ls) {
    var mine = browserLang();
    var put = false;
    var wait = setInterval(function () {
      try {
        if (ls.getItem('language') !== null) {
          clearInterval(wait);
          return speak(ls, true);
        }
        var item = !put && window.Lampa && Lampa.Controller && document.querySelector('.lang [data-code="' + mine + '"]');
        if (item && Lampa.Controller.enabled().name === 'language') {
          put = true;
          Lampa.Controller.collectionFocus(item, $('.lang .scroll'));
        }
      } catch (e) {
        clearInterval(wait);
      }
    }, 50);
  }

  // ── Before Lampa reads them: the site's plugins and a new viewer's settings ──
  // Lampa loads the plugins of its list first and draws itself after them. The site's own used to join the list when
  // Lampa was already on the screen, so a first visit showed Lampa's look and only then Movixio over it. Now a first
  // start is the same as any other one. The start page's cover (window.MxBoot) waits for the look; it is told here
  // when there is none to wait for.
  var fresh = false;

  function seed() {
    var ls = window.localStorage;
    try {
      if (ls.getItem('language') === null && !(window.MxDevice && window.MxDevice.kind === 'tv')) {
        var mine = browserLang();
        ls.setItem('language', mine);
        if (ls.getItem('tmdb_lang') === null) ls.setItem('tmdb_lang', catalogue(mine));
      }

      // «Shots» opens with an introduction (once a month) that a step back leaves as a black layer over the page for good
      ls.setItem('shots_present_watched', String(Date.now()));

      var raw = ls.getItem('plugins');
      var first = raw === null && ls.getItem('lampac_initiale') === null;
      // no list, but not a new viewer: it is in Lampa's reserve (localStorage was full), start() completes it
      if (raw === null && !first) return;

      var list = JSON.parse(raw || '[]');
      if (!Array.isArray(list)) return;
      list = list.filter(Boolean).map(function (p) { return typeof p === 'string' ? { url: p, status: 1 } : p; });
      var plan = planPlugins(list);
      if (plan.drop.length || plan.add.length) ls.setItem('plugins', JSON.stringify(plan.list));

      if (first) {
        for (var name in defaults) ls.setItem(name, String(defaults[name]));
        ls.setItem('lampac_initiale', 'true');
        fresh = true;
      }

      var look = plan.list.filter(function (p) { return pluginBaseName(p.url) === 'movixio-ui'; })[0];
      if (window.MxBoot && !(look && look.status == 1)) window.MxBoot.plain();
    } catch (e) {
      // no storage, a full one, a broken list: Lampa starts as it can, start() completes what is missing
      try { console.warn('lampainit', 'seed', e && e.message); } catch (x) {}
    }
  }

  // On a page where Lampa had started before this script: the same through Lampa itself.
  function completePlugins() {
    var plan = planPlugins(Lampa.Plugins.get());
    var loaded = [], failed = [], coming = [];
    try {
      loaded = Lampa.Plugins.loaded() || [];
      failed = Lampa.Plugins.errors() || [];
      coming = Lampa.Plugins.awaits() || [];
    } catch (e) { }

    // a plugin never runs twice in one page: the replacement of a running one comes with the next start
    var running = {};
    plan.drop.forEach(function (p) {
      if (typeof Lampa.Plugins.remove !== 'function') return;
      Lampa.Plugins.remove(p); // by reference: Lampa's remove drops this very object from its list
      if (loaded.indexOf(p.url) >= 0 && failed.indexOf(p.url) < 0) running[pluginBaseName(p.url)] = true;
    });

    plan.list.forEach(function (p) {
      var url = p.url;
      if (offered.every(function (o) { return o.url !== url; })) return;
      if (running[pluginBaseName(url)]) return;
      var added = plan.add.indexOf(p) >= 0;
      if (!added && (p.status != 1 || !Lampa.Plugins.push || loaded.concat(failed, coming).indexOf(url) >= 0)) return;
      quietAdds++;
      if (added) Lampa.Plugins.add(p); // loads it too
      else Lampa.Plugins.push(p);
    });
  }

  // Android in a browser (a phone, a tablet, a TV box): Lampa answers a press on a torrent's file with «install the
  // Lampa APK». Here the site's own player opens it. Lampa's check is «not the app, and Torserver.gstWork() is false»:
  // it hears «yes» for the length of the press only, whoever else asks (stream addresses, statistics) gets the truth.
  function allowAndroidBrowser() {
    var ts = Lampa.Torserver, pressed = false;
    if (!ts || typeof ts.gstWork !== 'function' || !/android/i.test(navigator.userAgent) || Lampa.Platform.is('android')) return;
    var gstWork = ts.gstWork;
    ts.gstWork = function () { return pressed || gstWork.apply(this, arguments); };
    Lampa.Listener.follow('torrent_file', function (e) {
      try {
        if (!e || e.type !== 'render' || !e.item || !e.item[0]) return;
        e.item.on('hover:enter', function () {
          pressed = true;
          setTimeout(function () { pressed = false; }, 0);
        });
        var list = $._data(e.item[0], 'events')['hover:enter'];
        list.unshift(list.pop()); // before Lampa's own handler
      } catch (x) { }
    });
  }

  seed();
  try {
    if (localStorage.getItem('language') === null) awaitChoice(localStorage);
    else speak(localStorage, fresh);
  } catch (e) { } // a browser that keeps nothing

  function start() {
    {deny}

    if (lampainit_invc) lampainit_invc.appready();
    var first_initiale = fresh || !Lampa.Storage.get('lampac_initiale', 'false');

    if (first_initiale && !fresh) {
      Lampa.Storage.set('lampac_initiale', 'true');
      for (var name in defaults) Lampa.Storage.set(name, defaults[name]);
    }

    completePlugins();
    try { allowAndroidBrowser(); } catch (e) { }

    // Default to the BUILT-IN player ('inner'). Run ONCE per client via our OWN flag (not lampac_initiale),
    // so it also migrates already-set-up TVs where the platform default was an external player (tizen/android/
    // orsay/tvos). After this one time we never touch it again, so the user can freely switch in Settings → Плеер.
    // Player DEFAULT — set ONCE, EVER (this flag is never bumped) so the user can freely switch the player
    // (built-in <-> external Android) in Settings and the choice STICKS across our redeploys.
    if (!Lampa.Storage.get('lampac_player_default', false)) {
      Lampa.Storage.set('lampac_player_default', true);
      Lampa.Storage.set('player', 'inner');
      Lampa.Storage.set('player_torrent', 'inner');
      Lampa.Storage.set('player_iptv', 'inner');
    }
    // Behavior flags — safe to (re)apply; bump this flag's number if any of them change.
    if (!Lampa.Storage.get('lampac_behavior1', false)) {
      Lampa.Storage.set('lampac_behavior1', true);
      // Use TorrServer (internal) for torrents, not an external magnet app ("установите TorrServe").
      Lampa.Storage.set('internal_torrclient', true);
      // Don't use TorrServer's own GStreamer — its HLS didn't load on Android; our gst.js handles transcode.
      Lampa.Storage.set('torrserver_gts', false);
      // Route TMDB images through the imagetmdb.com mirror (the proactive <img> rewriter covers the rest).
      Lampa.Storage.set('proxy_tmdb', true);
    }

    if (lampainit_invc && first_initiale)
      lampainit_invc.first_initiale();

  }
})();

// ===== «Продолжить просмотр» -> карточки в стиле Кинопоиска ==============================