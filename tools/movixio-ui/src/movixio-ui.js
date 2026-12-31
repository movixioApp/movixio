/* Movixio interface (variant 1 of the design canvas) over Lampa's own screens.
 *  - the theme: colours, Onest + Unbounded, the header with the wordmark, rows, cards, the card page, search,
 *    settings, the tab bar, our player (player-ui) in the app's red;
 *  - the main page: a hero of new seasons and premieres (TMDB through the server's proxy and cache), sections
 *    under the header, «Топ-10 за неделю» (a Lampa row, so a TV remote reaches it), «Подборки» tiles;
 *  - search: genre tiles under an empty query;
 *  - a phone (mxu-phone, phone.css): the canvas's screens. The tab bar (ours, or player-ui's where it makes one);
 *    «Ещё» = Lampa's settings with the canvas's root (the profile, Lampa's other sections, the folders in groups),
 *    a folder in cards with switches, a picker as a sheet; search with «Недавние»; the card page's chips.
 * It runs on phones, tablets (the phone's look laid out for a large window: mxu-tablet, tablet.css), TVs and computers.
 * A TV gets the TV canvas (src/tv.css): the rail, the focused card's panel over the rows, the card page and
 * «Продолжить» (watch.js).
 * ES5 on purpose: old TV browsers run it too. Every step is guarded: a failure here must never stop Lampa. */
(function () {
  'use strict';

  if (window.__movixio_ui) return;
  window.__movixio_ui = '__VERSION__';

  // The viewer's language (tools/i18n/i18n.js, the first part of this file): the Russian text itself is the key.
  var T = window.MxT.T, Tn = window.MxT.Tn, N = window.MxT.N;
  var SEASONS = N('{n} сезон|{n} сезона|{n} сезонов');
  var EPISODES = N('{n} серия|{n} серии|{n} серий');

  // What this device is: /lampainit.js has decided before Lampa started. Without its word (an older file from the
  // browser's cache) by the agent, and a tablet keeps Lampa's look then: Lampa would take it for a TV when it lies.
  var UA = navigator.userAgent || '';
  var KIND = (window.MxDevice && window.MxDevice.kind) || (isTv() ? 'tv' :
    /iPhone|iPod/.test(UA) || (/Android/.test(UA) && /Mobile/.test(UA)) ? 'phone' :
    /iPad|Android/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? 'off' : 'pc');
  var PC_UA = KIND === 'pc';
  // a browser without CSS variables (LG webOS 3, Samsung 2017: Chrome 38 and 47) would show half of our look: Lampa's
  // own is whole there
  var OLD = !(window.CSS && window.CSS.supports && window.CSS.supports('--a', '0'));
  if (OLD || (KIND === 'off' && !isTv())) {
    window.__movixio_ui += ' off';
    if (window.MxBoot) window.MxBoot.plain(); // the start page's cover waits for nothing here
    return;
  }
  if (window.MxBoot) window.MxBoot.wait(); // coverOff() tells it when the first screen is drawn

  var STYLE = '__CSS__'; // [[whose, rules], …]: build.mjs

  var script = document.currentScript;
  var BASE = (function () {
    var src = (script && script.src) || '';
    var m = src.match(/^(https?:\/\/[^?#]*\/)[^\/?#]*(?:[?#].*)?$/);
    return m ? m[1] : location.protocol + '//' + location.host + '/lampa-main/plugins/';
  })();
  var ASSETS = BASE + 'movixio-ui/';

  var DAY = 864e5;
  var HERO_SIZE = 5;
  var TOP_TITLE = T('Топ-10 за неделю');

  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.5-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg>',
    get: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5v10.5M7.5 11l4.5 4.5 4.5-4.5M5.5 19.5h13"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>',
    trailer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="m10.5 9.3 4.2 2.7-4.2 2.7z" fill="currentColor"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 14.5V4M7.8 8.2 12 4l4.2 4.2M5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6"/></svg>',
    // a thumb up; «Не моё» is the same one upside down (CSS)
    like: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path class="mxu-thumb" d="M7.5 10.6 11 4.4c.5-.9 1.6-1.2 2.4-.7.8.4 1.1 1.3.9 2.1l-.9 3.6h4.9a2 2 0 0 1 2 2.4l-1.4 6.6a2 2 0 0 1-2 1.6H7.5zM3.5 11.5c0-.5.4-.9.9-.9h3.1v9.4H4.4a.9.9 0 0 1-.9-.9z"/></svg>',
    dislike: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true" style="transform:scaleY(-1)"><path class="mxu-thumb" d="M7.5 10.6 11 4.4c.5-.9 1.6-1.2 2.4-.7.8.4 1.1 1.3.9 2.1l-.9 3.6h4.9a2 2 0 0 1 2 2.4l-1.4 6.6a2 2 0 0 1-2 1.6H7.5zM3.5 11.5c0-.5.4-.9.9-.9h3.1v9.4H4.4a.9.9 0 0 1-.9-.9z"/></svg>'
  };

  // the sections under the header: Lampa's own menu items (their own way to the page)
  var CATS = [['main', T('Всё')], ['movie', T('Фильмы')], ['tv', T('Сериалы')], ['cartoon', T('Мультфильмы')], ['anime', T('Аниме')]];

  var COLLECTIONS = [
    { title: T('Всей семьёй'), genre: 10751 },
    { title: T('Фантастика'), genre: 878 },
    { title: T('Детективы'), genre: 9648 },
    { title: T('Комедии'), genre: 35 }
  ];

  var GENRES = [
    { title: T('Драмы'), genre: 18 }, { title: T('Комедии'), genre: 35 },
    { title: T('Фантастика'), genre: 878 }, { title: T('Триллеры'), genre: 53 },
    { title: T('Боевики'), genre: 28 }, { title: T('Документальные'), genre: 99 },
    { title: T('Приключения'), genre: 12 }, { title: T('Ужасы'), genre: 27 }
  ];

  // «Ещё» (a phone): Lampa's settings folders in the canvas's groups; a folder of another plugin goes to «Прочее»
  var MORE_GROUPS = [
    [T('Просмотр'), ['player', 'lampac_skip', 'introskip', 'lparty', 'watchtogether', 'online', 'lampac_player_ui']],
    [T('Загрузки и память'), ['movixio', 'movixio_dl', 'downloads', 'cache', 'data']],
    [T('Главная и интерфейс'), ['interface', 'content_rows', 'more_interface', 'parental_control', 'sisi', 'theme']],
    [T('Источники'), ['parser', 'server', 'torrserver', 'tmdb', 'cub', 'plugins', 'pirate_store', 'iptv']],
    [T('Прочее'), []]
  ];

  // the canvas's names for Lampa's folders; the others keep Lampa's
  var ROW_NAMES = {
    player: T('Плеер'), lampac_skip: T('Пропуск заставок и титров'), introskip: T('Пропуск заставок и титров'),
    lparty: T('Смотреть вместе'), watchtogether: T('Смотреть вместе'), movixio: T('Загрузки'), data: T('Кеш и данные'),
    interface: T('Оформление и язык'), content_rows: T('Ленты на главной'), parental_control: T('Родительский контроль'),
    sisi: T('Раздел для взрослых'), parser: T('Поиск торрентов'), server: T('Торрент-сервер'), tmdb: T('Каталог фильмов'),
    plugins: T('Расширения'), pirate_store: T('Магазин расширений'), more: T('Дополнительно'), localaccount: T('Мой профиль')
  };

  function rowSvg(inner) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }

  // the canvas's icons of the rows
  var ROW_ICON = {
    player: rowSvg('<circle cx="12" cy="12" r="8.5"/><path d="m10 8.8 5 3.2-5 3.2z" fill="currentColor"/>'),
    lampac_skip: rowSvg('<path d="M4 6.5v11l7.5-5.5z"/><path d="M12.5 6.5v11L20 12z"/>'),
    lparty: rowSvg('<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.8-3 3.2-4.8 6-4.8s5.2 1.8 6 4.8"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 6"/><path d="M17.5 14.9c1.8.6 3 2.2 3.5 4.6"/>'),
    movixio: rowSvg('<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>'),
    data: rowSvg('<ellipse cx="12" cy="6" rx="7" ry="2.8"/><path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6"/><path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8"/>'),
    interface: rowSvg('<rect x="3.5" y="4" width="7" height="16" rx="2"/><rect x="13.5" y="4" width="7" height="7" rx="2"/><rect x="13.5" y="14" width="7" height="6" rx="2"/>'),
    content_rows: rowSvg('<rect x="3.5" y="5" width="17" height="5" rx="1.8"/><rect x="3.5" y="14" width="17" height="5" rx="1.8"/>'),
    parental_control: rowSvg('<path d="M12 3.5 5 6.3v5.2c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6.3z"/><path d="m9 12 2.2 2.2L15.5 10"/>'),
    sisi: '18+',
    parser: rowSvg('<path d="M4 6h10M4 11h7M4 16h5"/><circle cx="16.5" cy="15.5" r="3.5"/><path d="m19 18 2 2"/>'),
    server: rowSvg('<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>'),
    tmdb: rowSvg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5"/>'),
    plugins: rowSvg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>'),
    more: rowSvg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
    about: rowSvg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.01"/>')
  };
  ROW_ICON.introskip = ROW_ICON.lampac_skip;
  ROW_ICON.watchtogether = ROW_ICON.lparty;
  ROW_ICON.movixio_dl = ROW_ICON.downloads = ROW_ICON.movixio;
  ROW_ICON.cache = ROW_ICON.data;
  ROW_ICON.torrserver = ROW_ICON.server;
  ROW_ICON.pirate_store = ROW_ICON.plugins;

  // Lampa's menu sections that have a tab, a pill or a row of their own (the rest are «Разделы» in «Ещё»)
  var MENU_SKIP = ['main', 'movie', 'tv', 'cartoon', 'anime', 'favorite', 'settings', 'about', 'console', 'edit'];

  var tv = false;     // the big screen's layout (tv.css): a TV, or a computer
  var tvBox = false;  // a TV: a remote, no mouse
  var lite = false;   // a weak TV: the light look (liteTv)
  var pc = false;     // a computer (mxu-pc, pc.css over tv.css): a mouse and a keyboard
  var desk = false;   // a computer's own look (mxu-desk, desk.css + the React bundle desk.js): a top bar, no rail
  var phone = false; // a finger's layout (Lampa's true--mobile), not a TV: the canvas's phone screens
  var tablet = false; // that layout in a large window (mxu-tablet, tablet.css); half of a tablet's screen is a phone's

  /** Downloads on this device: the app's engine, player-ui's web one (it may load after this plugin), or the browser's
   *  own downloads (a server without the download service). */
  function canDownload() {
    return !tvBox && !!(window.MovixioNative || window.MovixioWeb || window.MovixioFiles);
  }

  // ------------------------------------------------------------------ small tools

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function qa(sel, root) {
    // of the page on the screen: looked for in it, not among everything Lampa keeps (a box: 5 ms a look)
    if (!root && sel.indexOf('.activity--active ') === 0 && sel.indexOf(',') < 0) {
      root = activeBody();
      if (!root) return [];
    }
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function make(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui]', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  function bodyClass(cls, on) {
    if (document.body) document.body.classList.toggle(cls, !!on);
  }

  /** Kept slides and rows have words in them: every language has its own. */
  function keptAs(key) {
    var lang = window.MxT.lang();
    return 'mxu_' + key + (lang === 'ru' ? '' : '_' + lang);
  }

  function store(key, max) {
    try {
      var v = JSON.parse(localStorage.getItem(keptAs(key)) || 'null');
      if (v && v.t && Date.now() - v.t < max) return v;
    } catch (e) { /* private mode, bad json */ }
    return null;
  }

  function keep(key, data) {
    try {
      localStorage.setItem(keptAs(key), JSON.stringify({ t: Date.now(), d: data }));
    } catch (e) { /* full */ }
  }

  function tmdb(method, ok, fail) {
    var done = false;
    var timer = setTimeout(function () {
      if (!done) { done = true; if (fail) fail(); }
    }, 12000);
    var season = /^tv\/(\d+)\/season\/(\d+)$/.exec(method);
    try {
      Lampa.Api.sources.tmdb.get(method, {}, function (json) {
        if (season && json) window.MxPairs.learn(+season[1], +season[2], json.episodes); // also when it came late
        if (done) return;
        done = true;
        clearTimeout(timer);
        ok(json || {});
      }, function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (fail) fail();
      });
    } catch (e) {
      if (!done) { done = true; clearTimeout(timer); if (fail) fail(); }
    }
  }

  function image(path, size) {
    if (!path) return '';
    try {
      return Lampa.Api.img(path, size);
    } catch (e) {
      return '';
    }
  }

  /** The screen's real pixels across (a TV box may draw 960 CSS px on a 1920 screen, a 4K one 1920 on 3840). */
  function screenPx() {
    return Math.round((window.innerWidth || 1920) * (window.devicePixelRatio || 1));
  }

  /** Room for big pictures: Chrome tells a box's memory (a 1 GB box keeps the lighter sizes). */
  function roomy() {
    var m = navigator.deviceMemory;
    return !lite && (!m || m >= 2);
  }

  /** A TV with little to spare: an LG or a Samsung sold before 2023 (they keep the browser they came with: Chrome under
   *  94, Tizen up to 6.5), a box with a gigabyte of memory, two cores or a browser from before 2020. */
  function weakTv() {
    var chrome = +(/Chrome\/(\d+)/.exec(UA) || [])[1] || 0;
    var tizen = parseFloat((/Tizen[ \/](\d+(?:\.\d+)?)/i.exec(UA) || [])[1]) || 0;
    if (/web0s|webos|netcast|tizen/i.test(UA)) return tizen ? tizen < 7 : chrome < 94;
    var m = navigator.deviceMemory;
    var cores = navigator.hardwareConcurrency;
    return (!!m && m < 2) || (!!cores && cores < 3) || (!!chrome && chrome < 80);
  }

  /** The light look of a weak TV (body.mxu-lite, the end of tv.css): no wide shadows, no whole-screen fades, lighter
   *  pictures, the hero turns by the remote only. The device decides, or the viewer in the interface's settings. */
  function liteTv() {
    var said = tvBox && Lampa.Storage.field('mxu_lite');
    lite = tvBox && (said === 'on' || (said !== 'off' && weakTv()));
    bodyClass('mxu-lite', lite);
    if (window.MxAir) window.MxAir.changed();
  }

  function liteParam() {
    var api = Lampa.SettingsApi;
    if (!api || typeof api.addParam !== 'function') return;
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_lite', type: 'select', values: { auto: T('Автоматически'), on: T('Включён'), off: T('Выключен') }, 'default': 'auto' },
      field: { name: T('Облегчённый вид'), description: T('Для телевизоров послабее: без теней и плавной смены картинок, пульт отвечает быстрее. Сам включается там, где это нужно') },
      onRender: function (item) {
        setTimeout(safe(function () {
          var size = item.parent().find('[data-name="interface_size"]');
          if (size.length) item.insertAfter(size.first());
        }), 0);
      },
      onChange: safe(liteTv)
    });
  }

  // ---- «Тип устройства»

  /** What Movixio looks like is chosen by the device (/lampainit.js, before Lampa starts); here the viewer may say
   *  otherwise: to look at another device's Movixio, or when ours was a wrong guess. The page starts anew. */
  function deviceParam() {
    var api = Lampa.SettingsApi;
    var dev = window.MxDevice;
    if (!api || typeof api.addParam !== 'function' || !dev || !dev.can || (dev.can.length === 1 && dev.can[0] === dev.auto)) return;
    var ls = window.localStorage;
    var was = ls.getItem('mx_device') || 'auto';
    var names = { pc: T('Компьютер'), tv: T('Телевизор'), touch: T('Телефон или планшет'), phone: T('Телефон'), tablet: T('Планшет') };
    var values = { auto: T('Автоматически') };
    each(dev.can, function (k) { values[k] = names[k]; });
    api.addParam({
      component: 'interface',
      param: { name: 'mx_device', type: 'select', values: values, 'default': 'auto' },
      field: { name: T('Тип устройства'), description: T('Определилось само: {name}. Другой вид можно выбрать для проверки или если это не так', { name: names[dev.auto] }) },
      onRender: function (item) {
        setTimeout(safe(function () {
          var size = item.parent().find('[data-name="interface_size"]');
          if (size.length) item.insertBefore(size.first());
        }), 0);
      },
      onChange: safe(function (value) {
        if (value === was) return;
        ls.setItem('mx_device_on', dev.auto);
        // on trial (deviceTrial); what the device is by itself needs none
        if (value === 'auto' || value === dev.auto) ls.removeItem('mx_device_try');
        else ls.setItem('mx_device_try', was);
        try { Lampa.Noty.show(T('Вид сменится после перезагрузки страницы')); } catch (e) { /* old Lampa */ }
        setTimeout(function () { location.reload(); }, 900);
      })
    });
  }

  /** The first start in a look the viewer has just chosen: is it to stay? A remote may not move in a phone's look, a
   *  finger in a computer's: without an answer the one before comes back (lampainit.js puts it back on the next start). */
  function deviceTrial() {
    var ls = window.localStorage;
    if (!window.MxDevice || !ls.getItem('mx_device_try')) return;
    var from = Lampa.Controller.enabled().name;
    var back = function () { location.reload(); };
    var timer = setTimeout(back, 20000);
    Lampa.Select.show({
      title: T('Оставить этот вид?'),
      items: [
        { title: T('Оставить'), stay: true, selected: true },
        { title: T('Вернуть как было'), subtitle: T('Без ответа вернётся само через 20 секунд') }
      ],
      onSelect: safe(function (a) {
        if (!a.stay) return back();
        clearTimeout(timer);
        ls.removeItem('mx_device_try');
        Lampa.Controller.toggle(from);
      }),
      onBack: back
    });
  }

  /** Our own pictures that did not come leave their place empty: no broken-image sign of the browser. */
  function noPicture(e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.parentNode) return;
    if (!/\b(mxu|mvx)-/.test(img.className + ' ' + img.parentNode.className)) return;
    img.style.visibility = e.type === 'error' ? 'hidden' : '';
  }

  /** TMDB's backdrop size for a picture covering this share of the screen's width: sharp, not heavier than needed
   *  (TMDB has 780, 1280 and the original; the original only where it shows and the box has the room). */
  function backdropSize(share) {
    var px = screenPx() * share;
    if (px <= 800) return 'w780';
    if (px <= 1300 || !roomy()) return 'w1280';
    // TMDB's full-HD cut: 230-460 kB; the original is a 4K picture of one or two megabytes
    if (px <= 2100) return 'w1920_and_h1080_multi_faces';
    return 'original';
  }

  /** A tablet's wide picture fills a tall frame: its height counts, not the screen's width. The full-HD cut, never the original. */
  function tabletSize() {
    return roomy() ? 'w1920_and_h1080_multi_faces' : 'w1280';
  }

  /** An episode's still in its tile, a fifth of the screen: the original weighed up to two megabytes, this one 30-80 kB. */
  function stillSize() {
    var px = screenPx() * 0.2;
    return px <= 320 || !roomy() ? 'w300' : px <= 520 ? 'w500' : 'w780';
  }

  function component() {
    try {
      var a = Lampa.Activity.active();
      return (a && a.component) || '';
    } catch (e) {
      return '';
    }
  }

  var slidesBox = null;

  /** The page on the screen. Asked for at every turn: Lampa's slides are a handful, the document thousands of elements. */
  function activeBody() {
    if (!slidesBox || !slidesBox.isConnected) slidesBox = document.querySelector('.activitys__slides');
    if (!slidesBox) return document.querySelector('.activity--active');
    for (var el = slidesBox.firstElementChild; el; el = el.nextElementSibling) if (el.classList.contains('activity--active')) return el;
    return null;
  }

  function isTv() {
    var dev = window.MxDevice;
    if (dev && dev.auto && dev.kind !== dev.auto) return dev.kind === 'tv'; // the viewer's own word («Тип устройства»)
    try {
      if (window.MovixioNative && typeof MovixioNative.info === 'function') {
        var info = MovixioNative.info();
        if (typeof info === 'string') info = JSON.parse(info);
        if (info && info.tv) return true;
      }
    } catch (e) { /* not the app */ }
    try {
      return !!(Lampa.Platform.tv && Lampa.Platform.tv());
    } catch (e) {
      return false;
    }
  }

  function reducedMotion() {
    try {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function press(el) {
    if (!el) return false;
    try {
      if (window.$) $(el).trigger('hover:enter');
      else el.click();
      return true;
    } catch (e) {
      return false;
    }
  }

  /** A remote's OK on our own element: Lampa fires a native «hover:enter», other code jQuery's trigger — jQuery's
   *  handler gets both. */
  function onEnter(el, fn) {
    if (window.$) $(el).on('hover:enter', fn);
    else el.addEventListener('hover:enter', fn);
  }

  function menu(action) {
    return press(document.querySelector('.menu .menu__item[data-action="' + action + '"]'));
  }

  function openCard(card) {
    var tvShow = card.media_type === 'tv' || (!card.media_type && !!card.name);
    if (layerOpen('search--open')) { // a computer's preview of a card there: as by the card itself, «back» is the search
      if (window.MxBack) window.MxBack.leave();
      try { Lampa.Search.close(); } catch (e) { /* closed */ }
    }
    Lampa.Activity.push({
      url: '',
      component: 'full',
      id: card.id,
      method: tvShow ? 'tv' : 'movie',
      card: card,
      source: card.source || 'tmdb'
    });
  }

  function openGenre(g) {
    Lampa.Activity.push({
      url: 'movie',
      title: g.title,
      component: 'category_full',
      genres: g.genre,
      source: 'tmdb',
      page: 1
    });
  }

  // ------------------------------------------------------------------ style

  function fontCss() {
    var f = ASSETS + 'fonts/';
    var cyr = 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116';
    var lat = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, ' +
      'U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
    function face(family, file, weight, range) {
      return '@font-face{font-family:"' + family + '";font-style:normal;font-weight:' + weight +
        ';font-display:swap;src:url(' + f + file + ') format("woff2");unicode-range:' + range + '}';
    }
    return face('Onest', 'onest-cyrillic.woff2', '400 700', cyr) + face('Onest', 'onest-latin.woff2', '400 700', lat) +
      face('Unbounded', 'unbounded-cyrillic.woff2', '600 800', cyr) + face('Unbounded', 'unbounded-latin.woff2', '600 800', lat);
  }

  /** A device takes its own part of the look only (a TV's slow browser tries every rule on every element it draws); a
   *  computer all of it: Lampa may take one with a touch screen for a phone. */
  function addStyle() {
    if (document.getElementById('movixio-ui-css')) return;
    var st = document.createElement('style');
    var need = isTv() ? { tv: 1 } : PC_UA ? { phone: 1, tv: 1, pc: 1 } : { phone: 1 };
    st.id = 'movixio-ui-css';
    st.textContent = fontCss() + STYLE.map(function (part) { return !part[0] || need[part[0]] ? part[1] : ''; }).join('');
    (document.head || document.documentElement).appendChild(st);
  }

  // ------------------------------------------------------------------ header

  var logo;

  function headerLogo() {
    var head = document.querySelector('.head__body');
    if (!head || head.querySelector('.mxu-logo')) return;
    logo = make('div', 'mxu-logo', '<img src="' + ASSETS + 'wordmark.png" alt="Movixio" width="120" height="25">');
    logo.addEventListener('click', function () {
      if (component() !== 'main') menu('main');
    });
    var title = head.querySelector('.head__title');
    head.insertBefore(logo, title || head.firstChild);
  }

  // ---- the browser's tab: the app's mark, the name of what is on screen

  /** The tab's icon: the app's mark (the page's own links point at /icons/…, which the site's root does not serve). */
  function tabIcon() {
    var head = document.head;
    if (!head) return;
    each(qa('link[rel~="icon"]', head), function (l) { l.parentNode.removeChild(l); });
    var link = document.createElement('link');
    link.setAttribute('rel', 'icon');
    link.setAttribute('type', 'image/png');
    link.setAttribute('sizes', '64x64');
    link.setAttribute('href', ASSETS + 'icon-64.png');
    head.appendChild(link);
    if (!pc) return;
    // an installed app's title bar on a computer: the app's own dark
    var meta = head.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      head.appendChild(meta);
    }
    meta.setAttribute('content', '#09080d');
  }

  /** A title with its year: «Матрица (1999)». */
  function cardName(card) {
    if (!card) return '';
    var t = String(card.title || card.name || '').replace(/^\s+|\s+$/g, '');
    var y = String(card.release_date || card.first_air_date || '').slice(0, 4);
    return t ? t + (/^\d{4}$/.test(y) ? ' (' + y + ')' : '') : '';
  }

  /** What a page is called (Lampa's «Фильмы - TMDB» without the source). */
  function pageName(a) {
    if (a.component === 'favorite' && a.type === 'history') return T('История просмотров');
    if (a.component === 'bookmarks') return T('Моё');
    return String(a.title || '').replace(/\s+-\s+(TMDB|CUB|[A-Z]{2,6})$/, '').replace(/^\s+|\s+$/g, '');
  }

  /** The tab's name: settings, search, a title, a section; the app's own on the main page. */
  function tabName() {
    var name = '';
    if (settingsOpen()) name = T('Настройки');
    else if (document.body.classList.contains('search--open')) name = T('Поиск');
    else {
      var a = {};
      try {
        a = Lampa.Activity.active() || {};
      } catch (e) { /* old Lampa */ }
      if (a.component === 'full') name = a.mxu_name || cardName(a.card);
      else if (a.component && a.component !== 'main') name = pageName(a);
    }
    var want = name ? name + ' — Movixio' : 'Movixio';
    if (document.title !== want) document.title = want;
  }

  function headHeight() {
    var head = document.querySelector('.head');
    var root = document.documentElement;
    var h = head && head.offsetHeight ? head.offsetHeight + 'px' : ''; // (none while it is hidden)
    if (h && root.style.getPropertyValue('--mxu-head-h') !== h) root.style.setProperty('--mxu-head-h', h);
  }

  // the page scrolled under the header (phones scroll natively)
  function onScroll(e) {
    var t = e.target;
    if (!t || t.nodeType !== 1 || !t.closest || !t.closest('.activity--active')) return;
    if (t.scrollHeight - t.clientHeight < 10 || t.scrollWidth > t.clientWidth + 10) return;
    bodyClass('mxu-scrolled', phone ? underHead(t) : t.scrollTop > 40);
    if (phone) placeSoon(t);
  }

  // ------------------------------------------------------------------ a tablet

  var tall = {}; // by the window's width

  /** How high the window is without a keyboard: that one takes a part of it while a text field has the focus. A lower
   *  window without such a field is a turned or a shared screen. */
  function fullHeight() {
    var w = window.innerWidth, h = window.innerHeight, a = document.activeElement;
    if (!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && tall[w] > h)) tall[w] = h;
    return tall[w];
  }

  /** A phone's layout with room for more is a tablet's: a window more than 600px wide and high (player-ui takes the
   *  same measure). Asked again when the window changes: a tablet's screen can be shared by two sites. */
  function sizeLook() {
    if (!phone) return;
    var was = tablet;
    tablet = Math.min(window.innerWidth, fullHeight()) > 600;
    bodyClass('mxu-tablet', tablet);
    if (tablet) {
      // Lampa calls a window lower than 768px "landscape" and stands its bar on the right there: a tablet that lies is
      // above or below that line as the browser shows its own bars. tablet.css asks for the orientation itself.
      bodyClass('orientation--landscape', false);
      bodyClass('orientation--portrait', true);
    }
    if (tablet !== was && hero && hero.items.length && document.body.contains(hero.el)) renderHero(hero, hero.items);
  }

  // ------------------------------------------------------------------ the phone is turned

  /* A phone is turned to watch and turned back: the page must stay where it was. Lampa answers every change of the
   * window's size with a jump to the row a remote would stand on, and on a phone that is always the first one. Here a
   * page remembers what it shows first and puts it back, in both positions of the phone. */
  var turnW = 0; // the window's width the places were taken at

  /** A page of Lampa's rows or cards: no jump of its own. */
  function noJump(object) {
    var page = object && object.activity && object.activity.component;
    if (page && page.scroll && page.resize && !page.__mxuStill) {
      page.__mxuStill = true;
      page.resize = function () { /* placeBack() */ };
    }
  }

  /** The first block that begins in the upper part of the screen, else the one across its top edge. */
  function placeMark(box, view) {
    var across = null;
    for (var i = 0; i < box.children.length; i++) {
      var el = box.children[i];
      var r = el.getBoundingClientRect();
      if (!r.height || r.bottom <= view.top + 1) continue;
      if (r.top < view.top - 8) {
        across = across || el;
        continue;
      }
      if (across && r.top > view.top + view.height * 0.6) break;
      return el;
    }
    // a wall of cards is one tall block: the card in it
    if (across && across.children.length > 1 && across.offsetHeight > view.height * 1.2 &&
      !/items-line|full-start|mxu-hero/.test(across.className)) return placeMark(across, view) || across;
    return across;
  }

  function placeTake(list) {
    if (list.__place && Math.abs(list.scrollTop - list.__place.at) < 3) return; // put back by us, not moved since
    var view = list.getBoundingClientRect();
    if (!view.height) return;
    var el = list.scrollTop < 4 ? null : placeMark(list.querySelector('.scroll__body') || list, view);
    var r = el && el.getBoundingClientRect();
    list.__place = { el: el, top: r ? r.top - view.top : 0, h: r ? r.height : 0, at: list.scrollTop, w: turnW };
  }

  function placeSoon(list) {
    if (list.__placeT || window.innerWidth !== turnW) return; // being turned: the browser's own scroll
    list.__placeT = setTimeout(safe(function () {
      list.__placeT = 0;
      if (window.innerWidth === turnW) placeTake(list);
    }), 150);
  }

  function placeBack(list) {
    var place = list.__place;
    var view = list.getBoundingClientRect();
    if (!place || !view.height) return; // not on screen: when it is shown again
    if (place.el && !list.contains(place.el)) {
      list.__place = null;
      return;
    }
    if (!place.el) list.scrollTop = 0;
    else {
      var r = place.el.getBoundingClientRect();
      var top = place.top;
      if (turnW !== place.w) top = top < 0 ? top * r.height / place.h : Math.min(top, view.height * 0.4);
      list.scrollTop += r.top - view.top - top;
    }
    place.at = list.scrollTop;
  }

  /** The pages under the open one move as well (the browser keeps a block of its own choice in place there). */
  function placesBack(pages, turned) {
    each(qa(pages + ' .scroll'), function (list) {
      if (list.__place && (turned || Math.abs(list.scrollTop - list.__place.at) < 3)) placeBack(list);
    });
  }

  function placeKeeper() {
    turnW = window.innerWidth;
    try { noJump(Lampa.Activity.active()); } catch (e) { /* no page yet */ }
    Lampa.Listener.follow('activity', safe(function (e) {
      if (!e || !e.object) return;
      noJump(e.object);
      if (e.type !== 'start') return;
      pageClasses(component()); // they move the page's first line
      placesBack('.activity--active', true);
    }));
    Lampa.Listener.follow('resize_end', safe(function () {
      var turned = window.innerWidth !== turnW;
      turnW = window.innerWidth;
      placesBack('.activity', turned);
    }));
  }

  // ------------------------------------------------------------------ the hero

  var hero = null; // { el, items, index, timer, touched }

  function ago(date) {
    var t = Date.parse(date || '');
    return isNaN(t) ? 1e9 : (Date.now() - t) / DAY;
  }

  var US_AGE = { 'TV-Y': '0+', 'TV-Y7': '6+', 'TV-G': '0+', 'TV-PG': '12+', 'TV-14': '16+', 'TV-MA': '18+',
    'G': '0+', 'PG': '6+', 'PG-13': '12+', 'R': '16+', 'NC-17': '18+' };

  function ageOf(type, d) {
    var ru = '';
    var us = '';
    try {
      if (type === 'tv') {
        each((d.content_ratings && d.content_ratings.results) || [], function (r) {
          if (r.iso_3166_1 === 'RU' && r.rating) ru = r.rating;
          if (r.iso_3166_1 === 'US' && r.rating) us = r.rating;
        });
      } else {
        each((d.release_dates && d.release_dates.results) || [], function (r) {
          each(r.release_dates || [], function (x) {
            if (!x.certification) return;
            if (r.iso_3166_1 === 'RU' && !ru) ru = x.certification;
            if (r.iso_3166_1 === 'US' && !us) us = x.certification;
          });
        });
      }
    } catch (e) { /* no ratings */ }
    var age = ru || US_AGE[us] || '';
    if (/^\d+$/.test(age)) age += '+';
    return age;
  }

  function badgeOf(type, d) {
    if (type === 'tv') {
      var le = d.last_episode_to_air;
      var ne = d.next_episode_to_air;
      if (ago(d.first_air_date) <= 45 && ago(d.first_air_date) >= 0) return { text: T('Премьера'), year: d.first_air_date };
      if (le && le.season_number > 1) {
        var season = null;
        each(d.seasons || [], function (s) { if (s.season_number === le.season_number) season = s; });
        if (season && ago(season.air_date) <= 45 && ago(season.air_date) >= 0) return { text: T('Новый сезон'), year: season.air_date };
      }
      if ((le && ago(le.air_date) <= 10) || (ne && ago(ne.air_date) >= -7)) return { text: T('Новые серии'), year: d.first_air_date };
      return { text: T('В тренде'), year: d.first_air_date };
    }
    if (ago(d.release_date) <= 60 && ago(d.release_date) >= 0) return { text: T('Новинка'), year: d.release_date };
    return { text: T('В тренде'), year: d.release_date };
  }

  /** A genre inside a line: «Боевик и Приключения» → «боевик и приключения», «НФ и Фэнтези» stays. */
  function lowGenre(name) {
    name = String(name);
    return /[А-ЯЁІЇЄҐЎA-Z]{2}/.test(name) ? name : name.toLowerCase();
  }

  /** The catalogue has no Belarusian genres (its texts come in Russian there): our own word. */
  function genreName(g) {
    return (window.MxT.lang() === 'be' && GENRE[g.id]) || g.name || '';
  }

  function genresText(d) {
    var names = [];
    each(d.genres || [], function (g) { if (names.length < 2 && g.name) names.push(genreName(g)); });
    if (names[0]) names[0] = names[0].charAt(0).toUpperCase() + names[0].slice(1);
    if (names[0]) names[0] = capital(lowGenre(names[0]));
    if (names[1]) names[1] = lowGenre(names[1]);
    return names.join(', ');
  }

  /** A slide from a TMDB list item and its details. */
  function slideOf(item, d) {
    var type = item.media_type === 'tv' || (!item.media_type && item.name) ? 'tv' : 'movie';
    var badge = badgeOf(type, d);
    var meta = [type === 'tv' ? T('Сериал') : T('Фильм')];
    var year = String(badge.year || '').slice(0, 4);
    if (year) meta.push(year);
    var g = genresText(d);
    if (g) meta.push(g);
    var age = ageOf(type, d);
    if (age) meta.push(age);
    var card = {};
    each(['id', 'title', 'name', 'original_title', 'original_name', 'poster_path', 'backdrop_path', 'vote_average',
      'release_date', 'first_air_date', 'overview', 'genre_ids', 'original_language', 'media_type'], function (k) {
      if (item[k] != null) card[k] = item[k];
    });
    card.media_type = type;
    card.source = 'tmdb';
    return {
      title: item.title || item.name || '',
      badge: badge.text,
      meta: meta.join(' · '),
      backdrop: item.backdrop_path,
      poster: textlessPoster(d),
      logo: window.MxLogo && d.images ? window.MxLogo.pick(d, item) : undefined, // (undefined: nobody knows)
      card: card,
      tv: tvFacts(type, item, d, year)
    };
  }

  /** The TV hero's lines (the canvas's «Главная»): «Сериал · 2026 · Драма, триллер · Норвегия», the chips under it
   *  (★ rating, age, seasons) and the text. */
  function tvFacts(type, item, d, year) {
    var meta = [type === 'tv' ? T('Сериал') : T('Фильм')];
    if (year) meta.push(year);
    var g = genresText(d);
    if (g) meta.push(g);
    var code = (d.production_countries && d.production_countries[0] && d.production_countries[0].iso_3166_1) ||
      (d.origin_country && d.origin_country[0]) || (item.origin_country && item.origin_country[0]) || '';
    var country = code ? countryName(code) : '';
    if (country) meta.push(country);
    var chips = [];
    var vote = parseFloat(item.vote_average);
    if (vote > 0) chips.push('★' + vote.toFixed(1));
    var age = ageOf(type, d);
    if (age) chips.push(age);
    var seasons = +d.number_of_seasons || 0;
    if (seasons) chips.push(Tn(seasons, SEASONS));
    return { meta: meta.join(' · '), chips: chips, descr: item.overview || d.overview || '' };
  }

  /** The best-liked poster without words (a phone's tall hero): the key art, our title over it. */
  function textlessPoster(d) {
    var best = null;
    each((d.images && d.images.posters) || [], function (p) {
      if (p.iso_639_1 || !p.file_path || p.aspect_ratio < 0.6 || p.aspect_ratio > 0.72) return;
      if (!best || (p.vote_average || 0) > (best.vote_average || 0)) best = p;
    });
    return best ? best.file_path : '';
  }

  // the room of a title's logo { width, height, area }: in the canvas's units on a TV and a computer, CSS px on a phone
  var LOGO_TV = { w: 600, h: 128, a: 60000 }; // (a name of two lines with its margins: the buttons stay clear of the rows)
  var LOGO_DESK = { w: 600, h: 180, a: 82000 };
  var LOGO_PHONE = { w: 300, h: 108, a: 25000 };
  var LOGO_TABLET = { w: 440, h: 150, a: 50000 };
  // on a title's page. fix: the room is always as high, so nothing under it moves when the logo is known a moment later
  var LOGO_PAGE = { w: 620, h: 118, a: 56000 };
  var LOGO_PAGE_PHONE = { w: 290, h: 92, a: 23000, fix: true };
  var LOGO_PAGE_TABLET = { w: 420, h: 124, a: 42000, fix: true };

  function pageRoom() {
    return tv ? LOGO_PAGE : tablet ? LOGO_PAGE_TABLET : LOGO_PAGE_PHONE;
  }

  /** Is a film on? Then nothing is fetched for the page under it, and it stands still. */
  function filmOn() {
    try {
      return document.body.classList.contains('player--viewing') || !!(Lampa.Player.opened && Lampa.Player.opened());
    } catch (e) {
      return false;
    }
  }

  function nameInto(el, s, room, unit) {
    if (!window.MxLogo) return void (el.textContent = s.title);
    if (s.logo !== undefined && window.MxLogo.known(s.card) === undefined) window.MxLogo.tell(s.card, s.logo); // its page need not ask
    window.MxLogo.put(el, s.title, s.logo, room, unit);
  }

  function loadHero(done) {
    tmdb('trending/all/day', function (json) {
      var list = [];
      each(json.results || [], function (it) {
        if (list.length >= HERO_SIZE + 3) return;
        if (it.adult || !it.backdrop_path || !it.overview) return;
        if (it.media_type !== 'movie' && it.media_type !== 'tv') return;
        list.push(it);
      });
      list = list.slice(0, HERO_SIZE);
      if (!list.length) return done(null);
      var out = [];
      var left = list.length;
      each(list, function (it, i) {
        var type = it.media_type;
        var extra = type === 'tv' ? 'content_ratings' : 'release_dates';
        // the title's logo in our language; a phone's hero is tall: a poster without words fits it, a wide backdrop
        // would lose two thirds
        extra += ',images&include_image_language=' + (window.MxLogo ? window.MxLogo.langs(it) : 'ru') + (phone ? ',null' : '');
        tmdb(type + '/' + it.id + '?append_to_response=' + extra, function (d) {
          out[i] = slideOf(it, d);
          if (--left === 0) finish();
        }, function () {
          out[i] = slideOf(it, {});
          if (--left === 0) finish();
        });
      });
      function finish() {
        var slides = [];
        each(out, function (s) { if (s && s.title) slides.push(s); });
        done(slides.length ? slides : null);
      }
    }, function () {
      done(null);
    });
  }

  var TITLE_STEPS = ['', ' is-long', ' is-longer'];
  var pen = null;

  /** How wide the longest word of a big title is in letters of 1 px. */
  function wordWidth(t) {
    pen = pen || make('canvas').getContext('2d');
    // the first of the fonts alone: asked about all of them, a browser waits for those nobody uses here
    var face = '800 100px ' + (window.getComputedStyle(document.body).getPropertyValue('--mxu-display').split(',')[0] || 'sans-serif');
    var exact = !!pen && !!document.fonts && !!document.fonts.check && document.fonts.check(face, String.fromCharCode(0x416));
    var w = 0;
    if (exact) pen.font = face;
    each(String(t || '').toUpperCase().split(/\s+/), function (x) {
      var wide = x.match(/[ЖМШЩЮФMW]/g);
      w = Math.max(w, exact ? pen.measureText(x).width / 100 - x.length * 0.02 : x.length * 0.98 + (wide ? wide.length * 0.4 : 0));
    });
    return w;
  }

  /** The size of a big title: by its length, and on a phone, whose line is as long as its screen, the first one at which
   *  its longest word is whole. px: that word needs letters smaller than all of them. page: the title's own page. */
  function titleFit(t, page) {
    var n = (t || '').length;
    var longest = 0;
    each((t || '').split(/\s+/), function (w) { longest = Math.max(longest, w.length); });
    var step = n > 34 || longest > 13 ? 2 : n > 18 || longest > 10 ? 1 : 0;
    if (!phone || tablet) return { cls: TITLE_STEPS[step], px: 0 };
    var side = window.innerWidth > window.innerHeight;
    var sizes = side ? [34, 28, 23] : page ? [40, 30, 23] : [44, 34, 27];
    var room = side ? Math.min(430, window.innerWidth * 0.62) : window.innerWidth - 40;
    var w = wordWidth(t);
    while (step < 2 && w * sizes[step] > room) step++;
    return { cls: TITLE_STEPS[step], px: w * sizes[step] > room ? Math.max(16, Math.floor(room / w)) : 0 };
  }

  function titleClass(t) {
    return titleFit(t).cls;
  }

  function isBooked(card) {
    try {
      var f = Lampa.Favorite.check(card);
      return !!(f && f.book);
    } catch (e) {
      return false;
    }
  }

  function slideHtml(s, i) {
    var booked = isBooked(s.card);
    var poster = phone && !tablet && s.poster; // a tablet's banner is wide, whichever way it is held
    var fit = titleFit(s.title);
    return '<div class="mxu-slide' + (poster ? ' is-poster' : '') + '" data-i="' + i + '">' +
      '<img class="mxu-slide__img" alt="" decoding="async" data-src="' + esc(poster ? image(s.poster, 'w780') : image(s.backdrop, tablet ? tabletSize() : 'w1280')) + '">' +
      '<div class="mxu-slide__shade"></div>' +
      '<div class="mxu-slide__body">' +
      '<span class="mxu-badge">' + esc(s.badge) + '</span>' +
      '<h2 class="mxu-slide__title' + fit.cls + '"' + (fit.px ? ' style="font-size:' + fit.px + 'px"' : '') + '>' + esc(s.title) + '</h2>' +
      '<p class="mxu-slide__meta">' + esc(s.meta) + '</p>' +
      (tablet && s.tv && s.tv.descr ? '<p class="mxu-slide__descr">' + esc(s.tv.descr) + '</p>' : '') +
      '<div class="mxu-slide__actions">' +
      '<button type="button" class="mxu-btn mxu-btn--play" data-act="open">' + ICON.play + '<span>' + T('Смотреть') + '</span></button>' +
      (canDownload() ? '<button type="button" class="mxu-btn mxu-btn--icon" data-act="download" aria-label="' + T('Скачать') + '">' + ICON.download + '</button>' : '') +
      '<button type="button" class="mxu-btn mxu-btn--icon' + (booked ? ' is-on' : '') + '" data-act="book" aria-label="' +
      (booked ? T('Убрать из избранного') : T('В избранное')) + '" aria-pressed="' + booked + '">' + (booked ? ICON.check : ICON.plus) + '</button>' +
      '</div></div></div>';
  }

  function heroShell() {
    var el = make('div', 'mxu-hero is-empty');
    el.setAttribute('aria-roledescription', 'carousel');
    el.setAttribute('aria-label', T('Новое и популярное'));
    var cats = '';
    each(CATS, function (c, i) {
      cats += '<button type="button" class="mxu-btn mxu-cat' + (i === 0 ? ' is-on' : '') + '" data-cat="' + c[0] + '"' +
        (i === 0 ? ' aria-current="page"' : '') + '>' + c[1] + '</button>';
    });
    el.innerHTML = '<nav class="mxu-cats" aria-label="' + T('Разделы') + '">' + cats + '</nav>' +
      '<div class="mxu-hero__track"><div class="mxu-slide"><div class="mxu-skel"></div></div></div>' +
      '<div class="mxu-dots" aria-hidden="true"></div>' +
      '<button type="button" class="mxu-hero__nav mxu-hero__nav--prev" data-act="prev" aria-label="' + T('Назад') + '">' + ICON.prev + '</button>' +
      '<button type="button" class="mxu-hero__nav mxu-hero__nav--next" data-act="next" aria-label="' + T('Дальше') + '">' + ICON.next + '</button>';
    return el;
  }

  /** A slide's logo comes with its picture. */
  function loadSlideName(h, i) {
    var s = h.items[i];
    var el = s && s.logo && h.el.querySelector('.mxu-slide[data-i="' + i + '"] .mxu-slide__title');
    if (!el || el.__mxl) return;
    nameInto(el, s, tablet ? LOGO_TABLET : LOGO_PHONE, 1);
  }

  function loadSlideImage(h, i) {
    loadSlideName(h, i);
    var img = h.el.querySelector('.mxu-slide[data-i="' + i + '"] .mxu-slide__img');
    if (!img || img.getAttribute('src') || !img.getAttribute('data-src')) return;
    img.onload = function () { img.classList.add('is-loaded'); };
    img.onerror = function () { img.style.display = 'none'; };
    if (i === 0 && 'fetchPriority' in img) img.fetchPriority = 'high';
    img.src = img.getAttribute('data-src');
  }

  function showSlide(h, i) {
    h.index = i;
    each(qa('.mxu-dots span', h.el), function (d, k) { d.classList.toggle('is-on', k === i); });
    loadSlideImage(h, i);
    loadSlideImage(h, i + 1);
    if (window.MxAhead && h.items[i]) window.MxAhead.resting(h.items[i].card);
  }

  function goSlide(h, i, smooth) {
    var track = h.el.querySelector('.mxu-hero__track');
    if (!track || !h.items.length) return;
    i = (i + h.items.length) % h.items.length;
    var left = i * track.clientWidth;
    try {
      track.scrollTo({ left: left, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
    } catch (e) {
      track.scrollLeft = left;
    }
    showSlide(h, i);
  }

  function renderHero(h, slides) {
    h.items = slides;
    var track = h.el.querySelector('.mxu-hero__track');
    var html = '';
    each(slides, function (s, i) { html += slideHtml(s, i); });
    track.innerHTML = html;
    var dots = '';
    each(slides, function () { dots += '<span></span>'; });
    h.el.querySelector('.mxu-dots').innerHTML = slides.length > 1 ? dots : '';
    h.el.classList.remove('is-empty');
    track.scrollLeft = 0;
    showSlide(h, 0);
  }

  function autoplay(h) {
    clearInterval(h.timer);
    if (reducedMotion() || h.items.length < 2) return;
    h.timer = setInterval(function () {
      if (!document.body.contains(h.el)) { clearInterval(h.timer); return; }
      if (h.touched || document.hidden || component() !== 'main' || filmOn()) return;
      var r = h.el.getBoundingClientRect();
      if (r.bottom < 120) return; // scrolled away
      goSlide(h, h.index + 1, true);
    }, 8000);
  }

  function toggleBook(btn, card) {
    try {
      var on = isBooked(card);
      if (on) Lampa.Favorite.remove('book', card);
      else Lampa.Favorite.add('book', card);
      on = isBooked(card);
      bookMark(btn, on);
      try { Lampa.Noty.show(on ? T('Добавлено в «Моё»') : T('Убрано из «Моё»')); } catch (e) { /* old Lampa */ }
    } catch (e) { /* favourites off */ }
  }

  function bookMark(btn, on) {
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? T('Убрать из избранного') : T('В избранное'));
    btn.innerHTML = on ? ICON.check : ICON.plus;
  }

  /** The banner's marks as the bookmarks are now: a title is added and taken out on its own page as well. */
  function heroBooks() {
    if (!hero || !hero.items.length || !document.body.contains(hero.el)) return;
    each(qa('.mxu-slide [data-act="book"]', hero.el), function (b) {
      var s = hero.items[+b.closest('.mxu-slide').getAttribute('data-i')];
      var on = !!s && isBooked(s.card);
      if (b.classList.contains('is-on') !== on) bookMark(b, on);
    });
  }

  function downloadCard(card) {
    cardThen(card, '.button--mx-dl');
  }

  /** Opens the title's page and presses one of its buttons once it is there (and shown). */
  function cardThen(card, sel, missing) {
    openCard(card);
    var tries = 0;
    var iv = setInterval(function () {
      var btn = document.querySelector('.activity--active ' + sel);
      var ready = btn && !btn.classList.contains('hide');
      if (ready || ++tries > 40) {
        clearInterval(iv);
        if (ready) press(btn);
        else if (missing) {
          try { Lampa.Noty.show(missing); } catch (e) { /* old Lampa */ }
        }
      }
    }, 150);
  }

  /** A section of the pills: Lampa's own menu item, or the section's page where the menu of this language has no
   *  such item («Аниме»). */
  function catOpen(cat) {
    var item = document.querySelector('.menu .menu__item[data-action="' + cat + '"]');
    if (item) return sectionFor('main', item);
    var name = '';
    each(CATS, function (c) { if (c[0] === cat) name = c[1]; });
    lastTab = 'main';
    Lampa.Activity.push({ url: cat, title: name, component: 'category', source: 'cub', page: 1 });
    syncTabs();
  }

  function heroClick(h, e) {
    var t = e.target.closest ? e.target.closest('[data-act],[data-cat]' + (phone ? ',.mxu-slide' : '')) : null;
    if (!t || !h.el.contains(t)) return;
    var cat = t.getAttribute('data-cat');
    if (cat) {
      if (cat !== 'main') catOpen(cat);
      return;
    }
    var act = t.getAttribute('data-act') || 'open'; // the picture itself, as every other poster
    if (act === 'prev' || act === 'next') {
      h.touched = true;
      goSlide(h, h.index + (act === 'next' ? 1 : -1), true);
      return;
    }
    var slide = t.closest('.mxu-slide');
    var s = slide && h.items[+slide.getAttribute('data-i')];
    if (!s) return;
    if (act === 'open') openCard(s.card);
    else if (act === 'book') toggleBook(t, s.card);
    else if (act === 'download') downloadCard(s.card);
  }

  /** A mouse moves Lampa's list by whole rows (a transform, no native scroll): back on the first row it would leave
   *  the hero above the screen. Any position within the hero's height means "the top": show it all. */
  function keepHeroInView(body, h) {
    if (document.body.classList.contains('true--mobile') || !window.MutationObserver) return;
    var fixing = false;
    new MutationObserver(function () {
      if (fixing) return;
      var m = /translate3d\(\s*[-\d.]+px,\s*(-?[\d.]+)px/.exec(body.style.transform || '');
      if (!m) return;
      var y = -parseFloat(m[1]);
      if (y > 0 && y <= h.el.offsetHeight + 60) {
        fixing = true;
        body.style.transform = 'translate3d(0px, 0px, 0px)';
        fixing = false;
      }
    }).observe(body, { attributes: true, attributeFilter: ['style'] });
  }

  function ensureHero() {
    var act = activeBody();
    if (!act || tv) return;
    var body = act.querySelector('.scroll__body');
    var key = phone ? 'hero_phone' : 'hero'; // a phone's slides carry the posters
    var old = body && body.querySelector('.mxu-hero');
    if (old && old.__mxuHero && old.__mxuHero.due) heroAsk(old.__mxuHero, key);
    if (!body || old) return;
    if (!body.querySelector('.items-line')) return; // wait for the first row: the hero comes with the page

    var h = { el: heroShell(), items: [], index: 0, timer: 0, touched: false, tries: 0, due: false };
    h.el.__mxuHero = h;
    hero = h;
    body.insertBefore(h.el, body.firstChild);

    var track = h.el.querySelector('.mxu-hero__track');
    var settle = 0;
    track.addEventListener('scroll', function () {
      clearTimeout(settle);
      settle = setTimeout(function () {
        if (!track.clientWidth) return;
        var i = Math.round(track.scrollLeft / track.clientWidth);
        if (i !== h.index && i >= 0 && i < h.items.length) showSlide(h, i);
      }, 60);
    }, { passive: true });
    h.el.addEventListener('touchstart', function () { h.touched = true; }, { passive: true });
    h.el.addEventListener('click', safe(function (e) { heroClick(h, e); }));

    keepHeroInView(body, h);

    var cached = store(key, 30 * DAY);
    if (cached && cached.d && cached.d.length) {
      renderHero(h, cached.d);
      autoplay(h);
    }
    if (!cached || Date.now() - cached.t > 3600e3) heroAsk(h, key);
  }

  /** The banner's films from the network. When they do not come and none are kept from before, the banner is its sections
   *  only (a tall empty block stood there), and they are asked for again: later, and when the page is opened anew. */
  function heroAsk(h, key) {
    h.due = false;
    loadHero(safe(function (slides) {
      if (slides) keep(key, slides);
      var there = document.body.contains(h.el);
      if (!slides) {
        if (!h.items.length) h.el.classList.add('is-none');
        h.due = true;
        if (++h.tries < 12) setTimeout(safe(function () { if (h.due && document.body.contains(h.el)) heroAsk(h, key); }), Math.min(60, 4 << h.tries) * 1000);
        return;
      }
      if (h.items.length && (h.touched || h.index || !there)) return;
      var list = h.el.closest('.scroll');
      var was = h.el.offsetHeight;
      h.el.classList.remove('is-none');
      renderHero(h, slides);
      autoplay(h);
      if (there && list && list.scrollTop > 40) list.scrollTop += h.el.offsetHeight - was; // what is being read stays there
    }));
  }

  // ------------------------------------------------------------------ «Топ-10 за неделю»: a row of Lampa's own

  function addTopRow() {
    if (!Lampa.ContentRows || typeof Lampa.ContentRows.add !== 'function') return;
    Lampa.ContentRows.add({
      name: 'mxu_top10',
      title: TOP_TITLE,
      index: 2,
      screen: ['main'],
      call: function () {
        return function (call) {
          var answered = false;
          function answer(results) {
            if (answered) return;
            answered = true;
            call({ results: results, title: TOP_TITLE });
          }
          var cached = store('top10', 6 * 3600e3);
          if (cached && cached.d && cached.d.length) return answer(cached.d);
          var stale = store('top10', 30 * DAY);
          setTimeout(function () { answer(stale && stale.d ? stale.d : []); }, 3500);
          tmdb('trending/all/week', function (json) {
            var list = [];
            each(json.results || [], function (it) {
              if (list.length >= 10 || it.adult || !it.poster_path) return;
              if (it.media_type !== 'movie' && it.media_type !== 'tv') return;
              it.source = 'tmdb';
              list.push(it);
            });
            if (list.length) keep('top10', list);
            answer(list);
          }, function () {
            answer([]);
          });
        };
      }
    });
  }

  // ------------------------------------------------------------------ «Подборки»

  function tilesHtml(list, cls) {
    var html = '';
    each(list, function (g, i) {
      html += '<button type="button" class="mxu-btn mxu-tile ' + (cls || '') + '" data-i="' + i + '"><img alt="" decoding="async" loading="lazy"><span>' +
        esc(g.title) + '</span></button>';
    });
    return html;
  }

  /** A backdrop of one of the most popular films of each genre (one request each, kept a day); a film that already
   *  gave its picture to an earlier tile is skipped, so no two tiles look the same. */
  function genreImages(list, key, apply) {
    var cached = store(key, DAY);
    var whole = function (d) { return list.every(function (g) { return d[g.genre]; }); };
    if (cached && cached.d && whole(cached.d)) return apply(cached.d);
    var found = {};
    var left = list.length;
    function finish() {
      var out = {};
      var used = {};
      each(list, function (g) {
        each(found[g.genre] || [], function (it) {
          if (out[g.genre] || used[it.id]) return;
          used[it.id] = true;
          out[g.genre] = it.backdrop_path;
        });
      });
      if (whole(out)) keep(key, out); // (a tile without its picture is asked for again the next time)
      apply(out);
    }
    each(list, function (g) {
      tmdb('discover/movie?with_genres=' + g.genre + '&sort_by=popularity.desc&vote_count.gte=200', function (json) {
        var top = [];
        each(json.results || [], function (it) { if (top.length < 8 && it.backdrop_path && !it.adult) top.push({ id: it.id, backdrop_path: it.backdrop_path }); });
        found[g.genre] = top;
        if (--left === 0) finish();
      }, function () {
        if (--left === 0) finish();
      });
    });
  }

  function fillTiles(root, list, key) {
    genreImages(list, key, function (paths) {
      each(qa('.mxu-tile', root), function (tile) {
        var g = list[+tile.getAttribute('data-i')];
        var img = tile.querySelector('img');
        var p = g && paths[g.genre];
        if (!img || !p || img.getAttribute('src')) return;
        var url = image(p, phone && !tablet ? 'w500' : 'w780');
        var tries = 0;
        img.onload = function () { img.classList.add('is-loaded'); };
        img.onerror = function () {
          if (++tries < 3) setTimeout(function () { img.src = url; }, 1500 * tries);
        };
        img.src = url;
        if (img.complete && img.naturalWidth) img.classList.add('is-loaded', 'is-now');
      });
    });
  }

  function ensureCollections() {
    var act = activeBody();
    if (!act || tv) return;
    var body = act.querySelector('.scroll__body');
    if (!body || body.querySelector('.mxu-collections')) return;
    var lines = qa('.items-line', body);
    var after = null;
    each(lines, function (l) { if (l.classList.contains('mxu-line--top')) after = l; });
    if (!after) {
      if (lines.length < 3) return; // the top row may still come
      after = lines[1];
    }
    var box = make('section', 'mxu-section mxu-collections');
    box.setAttribute('aria-label', T('Подборки'));
    box.innerHTML = '<div class="mxu-section__head"><h2 class="mxu-section__title">' + T('Подборки') + '</h2></div>' +
      '<div class="mxu-collections__grid">' + tilesHtml(COLLECTIONS) + '</div>';
    after.parentNode.insertBefore(box, after.nextSibling);
    box.addEventListener('click', safe(function (e) {
      var t = e.target.closest ? e.target.closest('.mxu-tile') : null;
      if (t) openGenre(COLLECTIONS[+t.getAttribute('data-i')]);
    }));
    fillTiles(box, COLLECTIONS, 'collections');
  }

  // ------------------------------------------------------------------ the rows of the open page

  function markLine(line) {
    line.classList.add('mxu-seen');
    var t = line.querySelector('.items-line__title');
    var text = t ? (t.textContent || '').replace(/\s+/g, ' ').trim() : '';
    if (text === TOP_TITLE) line.classList.add('mxu-line--top');
    if (text && continueTitles().indexOf(text) >= 0) line.classList.add('mxu-line--continue');
  }

  function markLines() {
    each(qa('.activity--active .items-line:not(.mxu-seen)'), markLine);
    wideCards();
  }

  /** Lampa makes a row or a card of it: it gets its look before it is on the page. A row that Sync adds to an open
   *  page (the first title ever watched) must not change its height after that: the page would jump. */
  function onLine(e) {
    if (!e || (e.type !== 'create' && e.type !== 'append') || !e.line || !e.line.render) return;
    var line = e.line.render(true);
    if (!line || !line.classList) return;
    if (!line.classList.contains('mxu-seen')) markLine(line);
    if (line.classList.contains('mxu-line--continue')) {
      each(e.items || [], function (it) {
        var card = it && it.render ? it.render(true) : null;
        if (card && card.card_data && !card.classList.contains('mxu-wide')) wideCard(card);
      });
    }
  }

  // ------------------------------------------------------------------ the card page

  /** What the catalogue has not filled in. An empty record: the pictures of the card it was opened by (the page took over
   *  from its first screen with none). A season nobody has translated is «Season 7» on a Russian page. */
  function fillGaps(e) {
    var movie = (e.data && e.data.movie) || {};
    var card = e.object && e.object.activity && e.object.activity.__mxuCard;
    if (card && !movie.backdrop_path && !movie.poster_path) {
      movie.backdrop_path = card.backdrop_path;
      movie.poster_path = card.poster_path;
    }
    // the list knows the title by another picture than the catalogue has today: the one that is on the screen stays
    var stays = movie.backdrop_path && window.MxOpen && window.MxOpen.pictured(e.object);
    if (stays) movie.backdrop_path = stays;
    var season = e.data && e.data.episodes;
    var n = season && /^Season (\d+)$/.exec(season.name || '');
    if (n) season.name = Lampa.Lang.translate('torrent_serial_season') + ' ' + n[1];
  }

  function fullPage(e) {
    if (e && e.type === 'start') {
      // the row of people says what TMDB calls the job («Director»); Lampa puts the character's name first
      each((e.data && e.data.persons && e.data.persons.crew) || [], function (p) {
        if (p && p.job === 'Director' && !p.character) p.character = T('Режиссёр');
      });
      safe(fillGaps)(e);
      // a phone has the seasons right under the buttons (peBlock): Lampa's row is the last one only, far down the page
      if (phone && e.data && peSeasons(e.data.movie).length) e.data.episodes = null;
    }
    if (!e || e.type !== 'complite') return;
    var render = e.object && e.object.activity && e.object.activity.render ? e.object.activity.render() : null;
    var root = render && render[0] ? render[0] : activeBody();
    var start = root && root.querySelector('.full-start-new');
    if (!start) return;
    var movie = (e.data && e.data.movie) || {};
    if (e.object && cardName(movie)) {
      e.object.mxu_name = cardName(movie);
      safe(tabName)();
    }
    var title = start.querySelector('.full-start-new__title');
    if (title) {
      var fit = titleFit(title.textContent, true);
      title.classList.toggle('mxu-long', fit.cls === ' is-long');
      title.classList.toggle('mxu-longer', fit.cls === ' is-longer');
      if (fit.px) title.style.fontSize = fit.px + 'px';
      if (window.MxLogo) safe(pageLogo)(title, title.textContent.trim(), (e.object && (e.object.card || e.object.movie)) || movie, e.object, true);
    }
    if (tv) safe(tvTitle)(e, start, movie);
    if (phone) {
      fullChips(start, movie, e.object && e.object.activity && e.object.activity.__mxuCard);
      fullTrailer(start, root);
      setTimeout(safe(function () { fullTrailer(start, root); }), 1500);
      ghostPressed(e.object, start);
      safe(peBlock)(e, start, movie);
      safe(cutText)(qa('.full-descr__text', root));
      safe(fullName)(e.object, movie);
    }
    if (!phone) return;
    // The frame has its size from the start (phone.css) and stays empty until our picture is there: then the picture
    // fades in where it is. Lampa's own one (a square with a small poster that slides up) is never shown.
    var img = start.querySelector('.full-start-new__img');
    var url = titlePicture(movie);
    if (!img || !url) return;
    start.classList.toggle('mxu-by-poster', !movie.backdrop_path);
    var show = function () { start.classList.add('mxu-has-backdrop'); };
    // the same picture in its smallest size comes first (some 10 kB), the sharp one fades in over it
    var light = make('img', 'mxu-ft-light');
    light.alt = '';
    light.onload = function () { light.classList.add('is-loaded'); };
    light.src = movie.backdrop_path ? image(movie.backdrop_path, 'w300') : image(movie.poster_path, 'w342');
    // the first screen drawn from the card (ghostTitle) has shown it already: it is there at once, no second fade
    if (light.complete && light.naturalWidth) light.classList.add('is-loaded', 'mxu-now');
    img.parentNode.insertBefore(light, img);
    var pre = new Image();
    pre.src = url;
    if (pre.complete && pre.naturalWidth) {
      img.classList.add('mxu-now');
      keepPicture(img, url);
      return show();
    }
    pre.onload = safe(function () {
      keepPicture(img, url);
      if (img.decode) img.decode().then(show, show);
      else show();
    });
  }

  /** The picture of a phone's title page: a title without a wide one gets its poster in the same frame. */
  function titlePicture(movie) {
    return movie.backdrop_path ? image(movie.backdrop_path, tablet ? tabletSize() : 'w1280') : image(movie.poster_path, 'w780');
  }

  /** The header's name of a page: «Фильмы - CUB» is «Фильмы» (the source is no business of the viewer's), and
   *  the page under the tab «Моё» is called so. */
  function plainTitle(e) {
    var o = e && e.type === 'init' && e.object;
    if (!o || !o.title) return;
    if (o.component === 'bookmarks') o.title = T('Моё');
    else o.title = String(o.title).replace(/\s+-\s+(TMDB|CUB)$/, '');
  }

  /** The title an element of a page stands for (ahead.js: its data are asked for before it is opened). */
  function cardOf(el) {
    if (el.card_data) return el.card_data;
    var i = +el.getAttribute('data-i');
    if (el.classList.contains('mxu-slide')) return hero && hero.items[i] ? hero.items[i].card : null;
    var ft = activeFt();
    var card = null;
    each((ft && ft.rows) || [], function (row) {
      if (row.key !== 'crew' && row.key !== 'cast' && row.track && row.track.contains(el)) card = (row.list && row.list[i]) || null;
    });
    return card;
  }

  /** The picture its page opens with. */
  function pagePicture(card) {
    if (phone) return titlePicture(card);
    return card.backdrop_path ? image(card.backdrop_path, 'w1280') : '';
  }

  /** A card was pressed: its picture is on the way while Lampa asks for the title's data. */
  function titleAhead(e) {
    var card = e && e.type === 'init' && e.component === 'full' && e.object && (e.object.card || e.object.movie);
    if (card && e.object.activity) e.object.activity.__mxuCard = card; // (Lampa puts the answer in its place)
    if (card && window.MxLogo) window.MxLogo.begin(card, e.object, tvBox);
    if (card && card.backdrop_path) new Image().src = titlePicture(card);
  }

  /** The page's name in its own letters: the same choice for the screen drawn from the card and for the page itself. */
  function pageLogo(el, name, card, object, now) {
    window.MxLogo.title(el, {
      card: card, object: object, text: name, room: pageRoom(), unit: tv ? tvUnit() : 1, now: now,
      words: function () {
        var page = el.closest('.mxu-ft-page');
        if (page) ftFit(page.__mxuFt || { start: page.querySelector('.full-start-new'), page: page });
      }
    });
  }

  /** A title's first screen from what its card knows already (the picture, the name, the year, the rating, the text), in
   *  the page's own classes: it stands where the page will be. What the card does not know are plates (skeleton.js). The
   *  page then comes in over it and nothing moves. */
  function ghostTitle(object, box) {
    var m = object.card || object.movie;
    var name = m && (m.title || m.name);
    if (!name || !m.id) return false;
    if (window.MxOpen && window.MxOpen.covers(object)) return true; // a TV: the page comes out from under its sheet (tvopen.js)
    var serial = object.method === 'tv' || !!(m.name || m.first_air_date);
    var year = String(m.release_date || m.first_air_date || '').slice(0, 4);
    var vote = parseFloat(m.vote_average) || 0;
    var text = String(m.overview || '').trim();
    var fit = titleFit(name, true);
    var cls = fit.cls;
    var bone = function (words, extra) { return '<span class="mxb-i"' + (extra || '') + '>' + words + '</span>'; };
    var button = function (kind, words) {
      return '<div class="full-start__button ' + kind + (tv ? ' mxb-i' : '') + '"><svg' + (tv ? '' : ' class="mxb-i"') + '></svg>' +
        (words ? '<span' + (tv ? '' : ' class="mxb-i"') + '>' + words + '</span>' : '') + '</div>';
    };
    var html = '<div class="full-start-new' + (serial && !tv ? ' mxu-serial' : '') + '"><div class="full-start-new__body">';
    if (!tv) {
      html += '<div class="full-start-new__left"><div class="full-start-new__poster loaded"><img class="mxu-ft-light" alt="">' +
        '<img class="full-start-new__img" alt=""></div></div>';
    }
    html += '<div class="full-start-new__right">' +
      (tv ? '<div class="full-start-new__head">' + (/^\d{4}$/.test(year) ? year + ' · ' : '') + bone('Great Britain') + '</div>' : '') +
      '<div class="full-start-new__title' + (cls ? ' mxu-' + cls.slice(4) : '') + '"' + (fit.px ? ' style="font-size:' + fit.px + 'px"' : '') + '>' + esc(name) + '</div>' +
      '<div class="full-start-new__rate-line">' +
        (vote >= 0.1 ? '<div class="full-start__rate rate--tmdb"><div>' + vote.toFixed(1) + '</div><div class="source--name">TMDB</div></div>' : '') +
        (!tv && /^\d{4}$/.test(year) ? '<div class="mxu-chip mxu-chip--year">' + year + '</div>' : '') +
        (tv ? '<div class="full-start__pg mxb-i">16+</div>' : parseFloat(m.kp_rating) > 0 ? '<div class="full-start__rate rate--kp is-known"><div>' + parseFloat(m.kp_rating).toFixed(1) + '</div><div>KP</div></div>' : '') + '</div>';
    if (tv) {
      html += '<div class="full-start-new__details">' + bone('2 h 10 min · Drama · Thriller') + '</div>' +
        '<p class="mxu-ft__descr">' + (text ? esc(text) : bone(new Array(28).join('words '))) + '</p>';
    } else html += '<div class="mxu-fsub">' + (factsHtml((m.genre_ids || []).map(function (id) { return { id: id }; })) || bone('Drama · Thriller · USA')) + '</div>';
    html += '<div class="full-start-new__buttons">';
    if (tv) {
      html += button('button--play', T('Смотреть')) + button('button--mx-other', T('Другие источники')) + (pc && canDownload() ? button('button--mx-dl') : '') + button('mxu-ft-trailer', T('Трейлер')) +
        button('button--book', T('В Моё')) + (pc ? button('mxu-ft-rate mxu-ft-rate--like') + button('mxu-ft-rate mxu-ft-rate--dislike') : '') +
        (wtButton() ? button('mxu-ft-wt') : '') + (pc ? button('mxu-ft-share') : '') + button('button--options');
    } else {
      html += ghostButtons(m);
    }
    html += '</div>';
    if (tv) html += '<p class="mxu-ft__hint">' + (serial ? bone('The next episode is soon') : esc(ftHint(m, false) || ' ')) + '</p>';
    html += '</div></div></div>';
    if (tv) html += ghostRows(serial);
    else {
      if (serial) html += peGhost(m);
      html += '<div class="items-line mxu-seen"><div class="items-line__head"><div class="items-line__title">' + T('Подробно') + '</div></div>' +
        '<div class="items-line__body"><div class="full-descr"><div class="full-descr__left"><div class="full-descr__text">' +
        (text ? '<span class="mxu-cut__text">' + esc(text) + '</span>' : [7, 6, 7, 4].map(function (w) { return bone(new Array(w).join('words ')); }).join('<br>')) + '</div></div></div></div></div>';
    }
    var page = make('div', 'mxu-ghost' + (tv ? ' mxu-ft-page' : ''), '<div class="scroll scroll--mask scroll--over">' +
      '<div class="scroll__content"><div class="scroll__body">' + html + '</div></div></div>');
    page.setAttribute('aria-hidden', 'true');
    var start = page.querySelector('.full-start-new');
    var show = function (img, url, cls) {
      img.onload = function () { img.classList.add(cls); };
      img.src = url;
      if (img.complete && img.naturalWidth) img.classList.add(cls);
    };
    if (tv) {
      if (m.backdrop_path) {
        var back = make('img', 'full-start__background');
        back.alt = '';
        page.insertBefore(back, page.firstChild);
        show(back, image(m.backdrop_path, 'w1280'), 'loaded');
      }
      page.appendChild(make('div', 'mxu-ft-shade'));
      if (pc) {
        var away = make('div', 'mxu-ft-back', ICON.back + '<span>' + T('Назад') + '</span>');
        away.addEventListener('click', safe(function (e) {
          pcStop(e);
          Lampa.Activity.backward();
        }));
        page.appendChild(away);
      }
    } else if (titlePicture(m)) {
      start.classList.toggle('mxu-by-poster', !m.backdrop_path);
      show(start.querySelector('.mxu-ft-light'), m.backdrop_path ? image(m.backdrop_path, 'w300') : image(m.poster_path, 'w342'), 'is-loaded');
      show(start.querySelector('.full-start-new__img'), titlePicture(m), 'is-loaded');
    }
    if (window.MxLogo) safe(pageLogo)(start.querySelector('.full-start-new__title'), name, m, object, false);
    if (!tv) ghostPress(object, page);
    box.appendChild(page);
    setTimeout(safe(function () { // the page's class is on the body by then
      if (!page.isConnected) return;
      var title = start.querySelector('.full-start-new__title');
      var high = 0;
      var lay = function () {
        if (tv) ftFit({ start: start, page: page });
        window.MxBones.cover(box);
        high = title.offsetHeight;
      };
      lay();
      // the room kept for a logo turns out higher than what comes (MxLogo): what stands under it moves up, its plates too
      if (!window.ResizeObserver) return;
      var eye = new ResizeObserver(safe(function () {
        if (!page.isConnected) eye.disconnect();
        else if (title.offsetHeight !== high) lay();
      }));
      eye.observe(title);
    }), 0);
    return true;
  }

  // The buttons of a phone's title page are there from the first moment, as they will be. One pressed before the page is
  // whole is remembered and pressed there: [what it is here, what it is on the page].
  var GHOST_PRESS = {
    play: '.button--mx-resume, .button--play:not(.mxw-hidden)', other: '.button--mx-other', book: '.button--book', get: '.button--mx-dl', trailer: '.mxu-trailer',
    options: '.button--options'
  };

  function ghostButtons(m) {
    var W = window.mx_watch;
    var is = (W && W.first && W.first(m)) || { resume: '', other: ICON.more };
    var own = document.createElement('div');
    try { own.innerHTML = Lampa.Template.string('full_start_new'); } catch (e) { /* old Lampa: our own drawings */ }
    var ico = function (cls, or) {
      var svg = own.querySelector('.' + cls + ' svg');
      return svg ? svg.outerHTML : or;
    };
    // not .button--book and .button--options: their words are drawn by the stylesheet, scripts look for them by these names
    var b = function (key, cls, svg, words) {
      return '<div class="full-start__button ' + cls + '" data-press="' + key + '">' + svg + '<span>' + words + '</span></div>';
    };
    var book = ico('button--book', ICON.plus);
    return (is.resume ? '<div class="full-start__button button--mx-resume" data-press="play">' + is.resume + '</div>' : '<div class="full-start__button button--play" data-press="play"><span>' + T('Смотреть') + '</span></div>') +
      (is.other ? b('other', 'button--mx-other', is.other, T('Источники')) : '') +
      b('book', 'mxu-ghost-1' + (isBooked(m) ? ' is-booked' : ''), book, T('Моё')) + (canDownload() ? b('get', 'button--mx-dl', ICON.get, T('Скачать')) : '') +
      b('trailer', 'mxu-trailer', ICON.trailer, T('Трейлер')) + b('options', 'mxu-ghost-4', ico('button--options', ICON.more), T('Ещё'));
  }

  function ghostPress(object, page) {
    page.addEventListener('click', safe(function (e) {
      var b = e.target.closest ? e.target.closest('[data-press]') : null;
      if (!b || !object.activity) return;
      each(qa('.is-pressed', page), function (x) { x.classList.remove('is-pressed'); });
      b.classList.add('is-pressed');
      object.activity.__mxuPress = b.getAttribute('data-press');
    }));
  }

  /** The page is whole: what was pressed on its first screen. */
  function ghostPressed(object, start) {
    var key = object && object.activity && object.activity.__mxuPress;
    if (!key) return;
    object.activity.__mxuPress = '';
    setTimeout(safe(function () {
      if (Lampa.Activity.active() !== object || covered()) return; // one has gone on
      var b = start.querySelector(GHOST_PRESS[key]);
      if (!b) return;
      // (as a finger does it: jQuery's own trigger makes no event, and the server's search hears «Смотреть» by one)
      if (key === 'trailer' || !Lampa.Utils.trigger) b.click();
      else Lampa.Utils.trigger(b, 'hover:enter');
    }), 60);
  }

  /** The tabs and the first row under a TV's or a computer's title, as plates. */
  function ghostRows(serial) {
    var html = '<div class="mxu-ft-low' + (serial ? ' is-episodes' : '') + '"><div class="mxu-ft-tabs"><div class="mxu-ft-tabs__clip"><div class="mxu-ft-tabs__track">';
    each((serial ? [T('Серии')] : []).concat([T('Похожие'), T('Актёры и создатели'), T('Подробно')]), function (t) {
      html += '<div class="mxu-ft-tab"><span class="mxb-i">' + t + '</span></div>';
    });
    html += '</div></div></div><div class="mxu-ft-pane"><div class="mxu-ft-prow">' +
      (serial ? '' : '<div class="mxu-ft-prow__head"><b><span class="mxb-i">' + T('Рекомендации') + '</span></b></div>') +
      '<div class="mxu-ft-rowbox"><div class="mxu-ft-track is-in">';
    for (var i = 0; i < 10; i++) {
      html += serial ? '<div class="mxu-fep"><div class="mxu-fep__img mxb-i" data-a="5"></div><div class="mxu-fep__title"><span class="mxb-i">' + (i + 1) + '. An episode\'s name</span></div></div>' :
        '<div class="mxu-fcard"><div class="mxu-fcard__img mxb-i" data-a="5"></div></div>';
    }
    return html + '</div></div></div></div></div>';
  }

  /** Lampa sets its own smaller picture when that one has loaded, often after ours: ours goes back at once. */
  function keepPicture(img, url) {
    img.src = url;
    var ours = img.src;
    if (!window.MutationObserver) return;
    var watch = new MutationObserver(function () {
      if (!img.isConnected) return watch.disconnect();
      if (img.src !== ours) img.src = ours;
    });
    watch.observe(img, { attributes: true, attributeFilter: ['src'] });
  }

  // the short names people say (the full ones are long for the line)
  var COUNTRY = { US: T('США'), KR: T('Южная Корея'), KP: T('КНДР'), AE: T('ОАЭ'), GB: T('Великобритания') };

  function countryName(code) {
    if (COUNTRY[code]) return COUNTRY[code];
    try {
      if (window.Intl && Intl.DisplayNames) return new Intl.DisplayNames(window.MxT.intl(), { type: 'region' }).of(code) || '';
    } catch (e) { /* an old browser */ }
    return '';
  }

  /** The canvas's facts under the title: chips (★ rating, year, age, seasons) and «Драма · Триллер · Норвегия». */
  function fullChips(start, movie, card) {
    var line = start.querySelector('.full-start-new__rate-line');
    if (!line || line.querySelector('.mxu-chip')) return;
    var year = String(movie.release_date || movie.first_air_date || '').slice(0, 4);
    if (/^\d{4}$/.test(year)) {
      var y = make('div', 'mxu-chip mxu-chip--year', year);
      line.insertBefore(y, line.querySelector('.full-start__pg') || null);
    }
    var kp = line.querySelector('.rate--kp');
    if (kp && card && parseFloat(card.kp_rating) > 0) kp.classList.add('is-known');
    var seasons = +movie.number_of_seasons || 0;
    if (seasons) line.appendChild(make('div', 'mxu-chip', Tn(seasons, SEASONS)));

    var code = (movie.production_countries && movie.production_countries[0] && movie.production_countries[0].iso_3166_1) ||
      (movie.origin_country && movie.origin_country[0]) || '';
    var mins = +movie.runtime || 0;
    var facts = factsHtml(movie.genres, code ? countryName(code) : '', mins && !seasons ? runtimeText(mins) : '');
    if (facts && !start.querySelector('.mxu-fsub')) line.parentNode.insertBefore(make('div', 'mxu-fsub', facts), line.nextSibling);
  }

  /** «Драма · Триллер · США · 2 ч 10 мин», one line of it: a second genre that does not fit stays out. */
  function factsHtml(genres, country, time) {
    var parts = [];
    var ours = /^(ru|uk|be|en)$/.test(window.MxT.lang()); // (our words of other languages are few: the catalogue's own there)
    each(genres || [], function (g) {
      var name = g && (ours && GENRE[g.id] || g.name);
      if (name && parts.length < 2) parts.push(capital(name));
    });
    var tail = [country, time].filter(Boolean);
    if (parts.length > 1 && parts.concat(tail).join(' · ').length > (tablet ? 80 : Math.min(window.innerWidth, 480) / 8.2)) parts.pop();
    parts = parts.concat(tail);
    return parts.length ? '<span class="mxu-fact">' + parts.map(esc).join('</span> <span class="mxu-fact">') + '</span>' : '';
  }

  /** «Ещё» of a title page. Lampa fills that menu with its assistant and its friends, both off here: it opened empty.
   *  It is the place for what the page has no button for: the sources by hand (the plugins' buttons, which Lampa keeps
   *  behind «Смотреть»), «вместе» and the link. */
  var OPTION_NAMES = { 'view--torrent': T('Раздачи (торренты)'), 'lampac--button': T('Онлайн-источники') };

  function fullOptions(e) {
    if (!e || e.type !== 'options' || !Array.isArray(e.options)) return;
    var html = e.link && e.link.html;
    var root = html && html[0] ? html[0] : html;
    if (!root || !root.querySelector) return;
    var page = root.closest('.activity') || root;
    function add(title, fn) {
      e.options.push({ title: title, onSelect: function () {
        // Lampa's own items do it themselves: without it the closed list took the next «Назад»
        try { Lampa.Controller.toggle('content'); } catch (x) { /* old Lampa */ }
        setTimeout(safe(fn), 0);
      } });
    }
    each(qa('.buttons--container > .full-start__button', page), function (b) {
      if (b.classList.contains('hide') || b.classList.contains('view--trailer')) return;
      var name = (b.textContent || '').trim();
      each(Object.keys(OPTION_NAMES), function (c) { if (b.classList.contains(c)) name = OPTION_NAMES[c]; });
      if (name) add(name, function () { press(b); });
    });
    if (!phone) return; // a TV and a computer have their own buttons for the rest
    var m = e.link.card;
    var play = page.querySelector('.button--play');
    if (wtButton() && play) add(T('Смотреть вместе'), function () { wtTitle(m, function () { press(play); }); });
    if (m && m.id) add(T('Поделиться'), function () { shareTitle(m, !!(m.name || m.original_name || m.number_of_seasons)); });
  }

  /** Texts cut after some lines (--mxu-cut in their style): where one did not fit, «Ещё» at the end of its last line
   *  opens the rest in place and «Свернуть» after it closes it again. A press on the text does the same. */
  var cutEye = null;

  function cutText(list) {
    if (!window.ResizeObserver) return;
    if (!cutEye) {
      cutEye = new ResizeObserver(safe(function (all) { each(all, function (x) { cutLook(x.target); }); }));
    }
    each(list, function (el) {
      if (el.querySelector('.mxu-cut__text')) return;
      el.classList.add('mxu-cut');
      var text = make('span', 'mxu-cut__text');
      while (el.firstChild) text.appendChild(el.firstChild);
      el.appendChild(text);
      cutEye.observe(el);
    });
  }

  function cutLook(el) {
    if (!el.isConnected) return cutEye.unobserve(el);
    var text = el.firstChild;
    if (el.classList.contains('is-open') || !text || !text.clientHeight) return; // open, or not shown yet
    var long = text.scrollHeight - text.clientHeight > 4;
    if (long === !!el.__mxuBtn) return;
    el.classList.toggle('is-long', long);
    if (!long) {
      el.removeChild(el.__mxuBtn);
      el.__mxuBtn = null;
      return;
    }
    el.style.setProperty('--line', getComputedStyle(text).lineHeight);
    var btn = el.__mxuBtn = make('span', 'mxu-cut__more', T('Ещё'));
    btn.setAttribute('role', 'button');
    btn.setAttribute('aria-expanded', 'false');
    el.appendChild(btn);
    if (el.__mxuCut) return;
    el.__mxuCut = true;
    // an episode's card plays at a press: this one is not for it
    if (pc) el.addEventListener('mousedown', function (e) { if (el.__mxuBtn) e.stopPropagation(); });
    el.addEventListener('click', safe(function (e) {
      if (!el.__mxuBtn) return;
      e.stopPropagation();
      var open = el.classList.toggle('is-open');
      el.__mxuBtn.textContent = open ? T('Свернуть') : T('Ещё');
      el.__mxuBtn.setAttribute('aria-expanded', String(open));
    }));
  }

  /** The name a phone's header shows once the page's own title is under it. */
  function fullName(object, movie) {
    if (object && object.activity) object.activity.__mxuName = movie.title || movie.name || '';
    headName();
  }

  function headName() {
    if (!phone) return;
    var body = document.querySelector('.head .head__body');
    if (!body) return;
    var el = body.querySelector('.mxu-headname');
    var a = null;
    try { a = Lampa.Activity.active(); } catch (e) { /* not ready */ }
    var name = a && a.component === 'full' && a.activity && a.activity.__mxuName || '';
    if (!name && dlTitle(a)) {
      var own = activeBody() && activeBody().querySelector('.mxd-root');
      name = (own && own.getAttribute('data-name')) || '';
    }
    if (!el) {
      if (!name) return;
      el = make('div', 'mxu-headname');
      el.setAttribute('aria-hidden', 'true'); // the page's own title says it
      body.insertBefore(el, body.querySelector('.head__title') || null);
    }
    if (el.textContent !== name) el.textContent = name;
  }

  /** The downloads' page of one title (player-ui): laid out as a title's page here. */
  function dlTitle(a) {
    try { a = a || Lampa.Activity.active(); } catch (e) { return false; }
    return !!a && a.component === 'movixio_downloads' && !!a.group;
  }

  /** A phone's page goes under the header: the strip comes before anything has got there, a title's name in it once the
   *  page's own one is gone. */
  function underHead(sc) {
    var full = component() === 'full';
    var own = full || dlTitle();
    if (!own) {
      bodyClass('mxu-named', false);
      return sc.scrollTop > (component() === 'main' ? 24 : 2);
    }
    if (!full) headName(); // that page is drawn after it was opened
    var title = sc.querySelector('.full-start-new__title, .mxd-hero__logo, .mxd-hero__title');
    var head = document.querySelector('.head');
    var r = title && head && title.getClientRects()[0]; // (none: the page is not shown yet)
    var line = r ? head.offsetHeight : 0;
    bodyClass('mxu-named', r ? r.bottom < line : sc.scrollTop > 300);
    return r ? (r.height > 90 ? r.bottom - 74 : r.top) < line + 14 : sc.scrollTop > 220;
  }

  /** «Трейлер» among the round buttons: Lampa's own trailer button, which this layout hides. */
  function fullTrailer(start, root) {
    var row = start.querySelector('.full-start-new__buttons');
    var lampa = root && root.querySelector('.view--trailer');
    if (!row) return;
    var none = !lampa || lampa.classList.contains('hide');
    var btn = row.querySelector('.mxu-trailer');
    if (!btn) { // it has its place without a trailer too: the row would stand otherwise than on the first screen
      btn = make('div', 'full-start__button mxu-trailer', ICON.trailer + '<span>' + T('Трейлер') + '</span>');
      btn.setAttribute('role', 'button');
      btn.addEventListener('click', safe(function () {
        var t = root.querySelector('.view--trailer');
        if (t && !t.classList.contains('hide')) return press(t);
        Lampa.Noty.show(T('У этого тайтла нет трейлера'));
      }));
      row.insertBefore(btn, row.querySelector('.button--options'));
    }
    btn.classList.toggle('is-none', none);
  }

  // ------------------------------------------------------------------ TV: the title page as the canvas

  // The canvas's «Карточка сериала»: the title, chips, «Драма · Триллер · Норвегия · серии по 50 мин», the text, one
  // row of buttons and a line under it, over the backdrop; below, the tabs «Серии / Похожие / Актёры и создатели /
  // Подробно» (the seasons next to «Серии») and the chosen tab's rows — one for the episodes, Lampa's lists of other
  // titles («Коллекция», «Рекомендации», «Похожие») and its people (who made it — the director first —, then the
  // actors) each a row of its own. Lampa's own blocks under the buttons (↓ went through them one by one, the page
  // jumped by whole blocks) stay off screen. The page slides only as far as the row in focus needs; past the tabs
  // they stay at the top (with the title over them) and the rows go on under them.
  var FT_TABS = { episodes: T('Серии'), similar: T('Похожие'), people: T('Актёры и создатели'), about: T('Подробно') };
  var FT_STICK = 96;  // where the tabs stay once the page has slid past them (canvas px from the top)

  /** tv.css's --u in px: one pixel of the 1920×1080 canvas, the smaller side deciding (a computer: pc.css's). */
  function tvUnit() {
    if (pc) return pcUnit();
    return Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  }

  /** pc.css's --u in px: a screen at arm's length takes the canvas smaller than a TV — the window's width over 2560
   *  (its height over 1300), not under 0.6 px (a small window keeps the text readable) unless the 1920×1080 canvas would
   *  not fit then, not over 0.92 px. */
  function pcUnit() {
    var w = window.innerWidth || 1920;
    var h = window.innerHeight || 1080;
    return Math.min(0.92, w / 1920, h / 1080, Math.max(0.6, Math.min(w / 2560, h / 1300)));
  }

  function activeFt() {
    var el = document.querySelector('.activity--active .mxu-ft-page');
    return el && el.__mxuFt ? el.__mxuFt : null;
  }

  function capital(s) {
    s = String(s || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** «1 ч 42 мин», never broken between two lines. */
  function runtimeText(mins) {
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    return T(!h ? '{m} мин' : m ? '{h} ч {m} мин' : '{h} ч', { h: h, m: m }).replace(/ /g, '\u00a0');
  }

  /** «25 декабря», with the year when it is not this one; { year: 1 }: always with it. */
  function dayText(date, how) {
    var p = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
    if (!p) return '';
    return window.MxT.day(new Date(+p[1], p[2] - 1, +p[3]), { year: !!(how && how.year) || +p[1] !== new Date().getFullYear() });
  }

  function agoText(date) {
    var days = Math.floor(ago(date));
    if (days <= 0) return T('сегодня');
    if (days === 1) return T('вчера');
    return Tn(days, '{n} день назад|{n} дня назад|{n} дней назад');
  }

  function tvTitle(e, start, movie) {
    // the component's own box (its scroll is a «layer--wheight» too): the child of the activity's body
    var page = start;
    while (page && page.parentNode && !(page.parentNode.classList && page.parentNode.classList.contains('activity__body'))) page = page.parentNode;
    if (!page || !page.parentNode || page.__mxuFt) return;
    var serial = !!(movie.number_of_seasons || movie.first_air_date || (e.object && e.object.method === 'tv'));
    var ft = {
      page: page, start: start, movie: movie, serial: serial, link: e.link || null, data: e.data || {},
      tabs: [], tab: '', panes: {}, rows: [], prow: 0, seasons: [], season: 0, eps: {}, last: {}, lift: 0, stuck: 0,
      docked: false, back: false, timer: 0, born: Date.now()
    };
    page.__mxuFt = ft;
    page.classList.add('mxu-ft-page');
    // Lampa keeps the place only of the buttons it made itself: back from «Трейлер» or «Смотреть вместе» the remote stood
    // on another one. And a plugin may name its own button there: the remote went to that one from the episodes
    start.addEventListener('hover:focus', safe(function (e) {
      var b = e.target;
      if (!b || !b.classList || !b.classList.contains('full-start__button')) return;
      if (b !== ft.btn && plugged(b) && mainFirst(b.parentNode)) return;
      ft.btn = b;
    }), true);
    ftLast(ft);
    // the canvas's two gradients over the backdrop: an element of its own (it was the page's ::after, moved by a CSS
    // variable set on the page — inherited by all of the page's elements, so every step restyled all of them)
    ft.shade = make('div', 'mxu-ft-shade');
    ft.shade.setAttribute('aria-hidden', 'true');
    page.appendChild(ft.shade);
    ftTop(ft);
    var ready = window.MxOpen && window.MxOpen.source(e.object);
    var back = ready && page.querySelector('.full-start__background');
    if (back && back.src !== ready) back.src = ready;
    ftBackdrop(ft);
    if (window.MxAir) window.MxAir.page(page, movie);
    ftLow(ft);
    ftWheel(ft);
    if (pc) ftBackButton(ft);
  }

  /** The button the remote was on, «Смотреть» before it was on any. */
  function ftButton(ft) {
    var row = ft.start.querySelector('.full-start-new__buttons');
    var b = ft.btn;
    return b && row && row.contains(b) && b.classList.contains('selector') && !b.classList.contains('hide') ? b : mainButton(row) || false;
  }

  /** Where the remote comes back to on the page. */
  function ftLast(ft) {
    var lampa = ft.link && ft.link.items && ft.link.items[0];
    if (!lampa) return;
    try {
      Object.defineProperty(lampa, 'last', {
        configurable: true,
        get: function () { return ftButton(ft); },
        set: function () { /* by the focus alone */ }
      });
    } catch (e) { /* an old engine: Lampa's own place */ }
  }

  /** A computer: «Назад» at the top left (the keys have Esc and Backspace; the mouse had only the rail). It stays there
   *  while the page slides, the title of the tabs that stay at the top right of it. */
  function ftBackButton(ft) {
    if (ft.backEl) return;
    var b = make('div', 'mxu-ft-back', ICON.back + '<span>' + T('Назад') + '</span>');
    b.setAttribute('role', 'button');
    b.setAttribute('title', T('Назад (Esc)'));
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', safe(function (e) {
      pcStop(e);
      if (activeFt() === ft) Lampa.Activity.backward();
    }));
    ft.page.appendChild(b);
    ft.backEl = b;
    ftBackFit(ft);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(safe(function () { ftBackFit(ft); }));
  }

  function ftBackFit(ft) {
    if (ft.backEl && ft.backEl.offsetWidth) ft.page.style.setProperty('--mxu-ft-back-w', ft.backEl.offsetWidth + 'px');
  }

  /** The wheel (a mouse, a touchpad) moves the remote like ↓ ↑: Lampa's own wheel walked its blocks under the buttons,
   *  which are off screen here (the focus vanished into them). */
  function ftWheel(ft) {
    var scroll = null;
    each(ft.page.children, function (el) {
      if (!scroll && el.classList.contains('scroll')) scroll = el;
    });
    if (!scroll || !scroll.Scroll) return;
    scroll.Scroll.onWheel = safe(function (step) {
      var name = Lampa.Controller.enabled().name;
      if (activeFt() !== ft || ['full_start', 'mxu_ftabs', 'mxu_frow'].indexOf(name) < 0) return;
      Lampa.Controller.move(step > 0 ? 'down' : 'up');
    });
  }

  /** Lampa's lines above the buttons in the canvas's words, the TMDB text under them and the line under the buttons;
   *  Lampa's buttons get the canvas's look and words. */
  function ftTop(ft) {
    var start = ft.start;
    var m = ft.movie;
    var title = start.querySelector('.full-start-new__title');
    var row = start.querySelector('.full-start-new__buttons');
    if (!title || !row) return;
    ftInfo(ft);
    if (m.overview) {
      var after = start.querySelector('.full-start-new__details') || start.querySelector('.full-start-new__rate-line') || title;
      var descr = after.parentNode.insertBefore(make('p', 'mxu-ft__descr', esc(m.overview)), after.nextSibling);
      if (pc) cutText([descr]); // (a TV has it whole in «Подробно»)
    }
    ftFit(ft);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(safe(function () { ftFit(ft); }));
    var hint = ftHint(m, ft.serial);
    if (hint) row.parentNode.insertBefore(make('p', 'mxu-ft__hint', esc(hint)), row.nextSibling);

    if (window.MutationObserver) new MutationObserver(safe(plugButtons)).observe(row, { childList: true }); // a plugin's, before it is seen
    // the canvas's buttons: ▶ «Смотреть», «Трейлер», «В Моё», «Смотреть вместе», «…»
    var play = row.querySelector('.button--play');
    var icon = play && play.querySelector('svg');
    if (icon) icon.outerHTML = ICON.play;
    var book = row.querySelector('.button--book span');
    if (book) book.textContent = T('В Моё');
    ftTrailer(ft);
    setTimeout(safe(function () { ftTrailer(ft); }), 1500);
    if (wtButton() && !row.querySelector('.mxu-ft-wt')) {
      var wt = make('div', 'full-start__button selector mxu-ft-wt', RAIL_ICON.mxu_wt);
      wt.setAttribute('aria-label', T('Смотреть вместе'));
      if (pc) wt.setAttribute('title', T('Смотреть вместе: начать и позвать друзей'));
      onEnter(wt, safe(function () { wtTitle(m, function () { deskPlay(m); }); }));
      row.insertBefore(wt, row.querySelector('.button--options'));
      ftLearn(wt);
    }
    // a computer: the title's address to the clipboard (a TV has no one to paste it to)
    if (pc && !row.querySelector('.mxu-ft-share')) {
      var share = make('div', 'full-start__button selector mxu-ft-share', ICON.share);
      share.setAttribute('aria-label', T('Поделиться'));
      share.setAttribute('title', T('Поделиться: скопировать ссылку'));
      onEnter(share, safe(function () { shareTitle(m, ft.serial); }));
      row.insertBefore(share, row.querySelector('.button--options'));
      ftLearn(share);
    }
    // a computer: «Нравится» / «Не моё» right after «В Моё» (one pill of two halves)
    if (pc && !row.querySelector('.mxu-ft-rate')) {
      var at = row.querySelector('.button--book');
      at = at ? at.nextSibling : row.querySelector('.button--options');
      each(['like', 'dislike'], function (k) {
        var b = make('div', 'full-start__button selector mxu-ft-rate mxu-ft-rate--' + k, ICON[k]);
        b.setAttribute('aria-label', RATE_WORD[k]);
        b.setAttribute('title', RATE_WORD[k]);
        b.setAttribute('role', 'button');
        onEnter(b, safe(function () {
          rateSet(m, rateOf(m) === k ? '' : k);
          rateShow(row, m);
        }));
        row.insertBefore(b, at);
        ftLearn(b);
      });
      rateShow(row, m);
    }
  }

  // ---- a title's mark: «Нравится» (Lampa's list «Нравится»), «Не моё» (its «Брошено»: lampainit's recommendations
  // count both, Sync carries them to the other devices, «Продолжить просмотр» drops a «Брошено»)

  var RATE_WORD = { like: T('Нравится'), dislike: T('Не моё') };
  var RATE_LIST = { like: 'like', dislike: 'thrown' };

  function rateOf(card) {
    if (!card || !card.id) return '';
    try {
      var f = Lampa.Favorite.check(card) || {};
      return f.like ? 'like' : f.thrown ? 'dislike' : '';
    } catch (e) {
      return '';
    }
  }

  /** '' takes the mark off; one mark at a time. */
  function rateSet(card, k) {
    if (!card || !card.id) return;
    var was = rateOf(card);
    if (was === k) return;
    if (was) Lampa.Favorite.remove(RATE_LIST[was], card);
    if (k) Lampa.Favorite.add(RATE_LIST[k], card);
    try {
      Lampa.Noty.show(k === 'like' ? T('Отмечено: нравится') : k === 'dislike' ? T('Не моё: похожее будем советовать реже') : T('Оценка снята'));
    } catch (e) { /* old Lampa */ }
  }

  function rateShow(root, card) {
    var k = rateOf(card);
    each(qa('.mxu-ft-rate, .mxu-rate', root), function (b) {
      var on = b.classList.contains('mxu-ft-rate--' + k) || b.getAttribute('data-rate') === k;
      b.classList.toggle('is-on', !!k && on);
      b.setAttribute('aria-pressed', on && k ? 'true' : 'false');
    });
  }

  /** «Смотреть вместе» on a title: it plays and the room is offered at once (WatchTogether's own flow from its card
   *  menu: the room is made from the stream that starts, our player asks how in its panel). In a room already, or
   *  with a WatchTogether that cannot, its own window (the rooms). */
  function wtTitle(card, play) {
    var wt = window.WatchTogether;
    if (!wt || typeof wt.prepare !== 'function' || !wt.prepare(card || {})) {
      press(wtButton());
      return;
    }
    try { Lampa.Noty.show(T('Запускаем: комнату для друзей предложим в плеере')); } catch (e) { /* old Lampa */ }
    play();
  }

  /** «Поделиться» on a computer: the address Lampa opens this title from, to the clipboard. */
  function shareTitle(m, serial) {
    if (!m || !m.id) return;
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    var src = a.source || m.source || 'tmdb';
    var path = location.pathname.replace(/[^\/]*$/, '') || '/';
    var link = location.protocol + '//' + location.host + path + '?card=' + encodeURIComponent(m.id) + '&media=' + (serial ? 'tv' : 'movie') + '&source=' + encodeURIComponent(src);
    if (phone && navigator.share) {
      navigator.share({ title: m.title || m.name || '', url: link }).catch(function () { /* closed */ });
      return;
    }
    copyText(link, function (ok) {
      try { Lampa.Noty.show(ok ? T('Ссылка скопирована') : T('Ссылка: {link}', { link: link })); } catch (e) { /* old Lampa */ }
    });
  }

  function copyText(text, done) {
    var old = function () {
      var ok = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) {
        ok = false;
      }
      done(ok);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, old);
        return;
      }
    } catch (e) { /* no clipboard */ }
    old();
  }

  function ftHint(m, serial) {
    var out = [];
    if (serial) {
      var ne = m.next_episode_to_air;
      var le = m.last_episode_to_air;
      if (ne && ne.air_date) out.push(T('Следующая серия — {day}', { day: dayText(ne.air_date) }));
      else if (le && le.air_date && ago(le.air_date) <= 14 && ago(le.air_date) >= 0) out.push(T('Новая серия вышла {when}', { when: agoText(le.air_date) }));
      else if (/ended|canceled/i.test(m.status || '')) out.push(T('Сериал завершён'));
    } else if (m.release_date && ago(m.release_date) <= 120) {
      out.push(T(ago(m.release_date) < 0 ? 'Выходит {day}' : 'Премьера — {day}', { day: dayText(m.release_date) }));
    }
    var orig = m.original_title || m.original_name || '';
    if (orig && orig !== (m.title || m.name)) out.push(T('Оригинал: {name}', { name: orig }));
    return out.join(' · ');
  }

  /** «2026, США | Испания» → «2026 · США, Испания»; «01:42 ● Приключения | Мультфильм» → «1 ч 42 мин · Приключения ·
   *  Мультфильм»; «Сезоны: 5 ● Серии: 62» → «5 сезонов · 62 серии · серии по 47 мин»; the quality after the ratings. */
  function ftInfo(ft) {
    var start = ft.start;
    var m = ft.movie;
    var head = start.querySelector('.full-start-new__head');
    if (head && !head.__mxu) {
      head.__mxu = true;
      head.textContent = head.textContent.replace(/\s+/g, ' ').trim().replace(/^(\d{4}(?:\s*[-–]\s*\d{4})?),\s*/, '$1 · ').replace(/\s*\|\s*/g, ', ');
    }
    var tag = start.querySelector('.full-start-new__tagline');
    if (tag && !tag.textContent.replace(/[\s«»"]/g, '')) tag.classList.add('hide');
    var details = start.querySelector('.full-start-new__details');
    if (details && !details.__mxu) {
      details.__mxu = true;
      // Lampa's «Следующая: 27 Декабря / Осталось дней: 3»: the line under the buttons says it (ftHint)
      var next = Lampa.Lang.translate('full_next_episode') + ':';
      each(Array.prototype.slice.call(details.children), function (el) {
        if (el.textContent.replace(/^\s+/, '').indexOf(next) !== 0) return;
        var dot = el.previousElementSibling || el.nextElementSibling;
        if (dot && dot.classList.contains('full-start-new__split')) details.removeChild(dot);
        details.removeChild(el);
      });
      // a title without genres has an empty part there: nothing between two dots
      each(Array.prototype.slice.call(details.children), function (el) {
        if (el.classList.contains('full-start-new__split') || el.textContent.trim()) return;
        var dot = el.previousElementSibling || el.nextElementSibling;
        if (dot && dot.classList.contains('full-start-new__split')) details.removeChild(dot);
        details.removeChild(el);
      });
      each(details.children, function (el) {
        if (el.classList.contains('full-start-new__split')) {
          el.textContent = '·';
          return;
        }
        var t = el.textContent.replace(/\s+/g, ' ').trim();
        var hm = /^(\d+):(\d\d)$/.exec(t);
        var n = /^(.+?)\s*:\s*(\d+)$/.exec(t);
        if (hm) t = runtimeText(+hm[1] * 60 + +hm[2]);
        else if (n && n[1] === Lampa.Lang.translate('title_seasons')) t = Tn(+n[2], SEASONS);
        else if (n && n[1] === Lampa.Lang.translate('title_episodes')) t = Tn(+n[2], EPISODES);
        el.textContent = t.replace(/\s*\|\s*/g, ' · ');
      });
      var mins = ft.serial ? +((m.episode_run_time && m.episode_run_time[0]) || (m.last_episode_to_air && m.last_episode_to_air.runtime) || 0) : 0;
      if (mins && details.children.length) {
        details.appendChild(make('span', 'full-start-new__split', '·'));
        details.appendChild(make('span', '', T('серии по {n} мин', { n: mins }).replace(/ /g, '\u00a0')));
      }
    }
    if (desk) safe(ftLinks)(ft, head, details);
    // TMDB's «Released» (Lampa: «Выпущенный») says nothing a film's year does not; a series' state stays
    var status = start.querySelector('.full-start__status');
    if (status && /^released$/i.test(String(m.status || ''))) status.classList.add('hide');
    var line = start.querySelector('.full-start-new__rate-line');
    var q = String(m.release_quality || '');
    var quality = /2160|4k|uhd/i.test(q) ? '4K' : /1080/.test(q) ? 'Full HD' : '';
    if (quality && /hdr|dolby|dv\b/i.test(q)) quality += ' HDR';
    if (line && quality && !line.querySelector('.mxu-ft__chip--line')) line.appendChild(make('div', 'mxu-ft__chip--line', quality));
  }

  /** A computer's title page: its genres and countries open the catalogue with that filter (Lampa's line keeps its
   *  words; a country the catalogue has no pill for stays words). */
  function ftLinks(ft, head, details) {
    var m = ft.movie || {};
    var kind = ft.serial ? 'tv' : 'movie';
    if (head && !head.__mxuLinks && (m.production_countries || []).length) {
      head.__mxuLinks = true;
      var codes = (m.production_countries || []).slice(0, 5).map(function (c) { return c.iso_3166_1; });
      var text = head.textContent;
      var cut = text.lastIndexOf(' · ');
      var lead = /^\d{4}/.test(text) ? (cut >= 0 ? text.slice(0, cut + 3) : text) : '';
      var names = (lead && cut < 0) ? [] : text.slice(lead.length).split(', ');
      if (names.length === codes.length) {
        head.textContent = lead;
        each(names, function (n, i) {
          if (i) head.appendChild(document.createTextNode(', '));
          head.appendChild(DESK_CAT_COUNTRIES.indexOf(codes[i]) >= 0 ? ftLink(n, { s: kind, c: codes[i] }) : document.createTextNode(n));
        });
      }
    }
    if (details && !details.__mxuLinks && (m.genres || []).length) {
      details.__mxuLinks = true;
      var genres = (m.genres || []).slice(0, 5);
      var want = genres.map(function (g) { return String(g.name || '').charAt(0).toUpperCase() + String(g.name || '').slice(1); }).join(' · ');
      each(details.children, function (el) {
        if (el.classList.contains('full-start-new__split') || el.textContent.trim() !== want) return;
        el.textContent = '';
        each(genres, function (g, i) {
          if (i) el.appendChild(document.createTextNode(' · '));
          var name = String(g.name || '').charAt(0).toUpperCase() + String(g.name || '').slice(1);
          var cat = +g.id === 16 ? (ft.serial ? { s: 'cartoon', t: 'tv' } : { s: 'cartoon' }) : { s: kind, g: [+g.id] };
          el.appendChild(ftLink(name, cat));
        });
      });
    }
  }

  function ftLink(text, cat) {
    var a = make('span', 'mxu-ft-link', '');
    a.textContent = text;
    a.setAttribute('role', 'link');
    a.setAttribute('title', T('Открыть в каталоге'));
    a.addEventListener('mousedown', function (e) { e.preventDefault(); });
    a.addEventListener('click', safe(function (e) {
      pcStop(e);
      deskCatalog(cat, false);
    }));
    return a;
  }

  // the title's sizes: one line from 72 down to 56; a longer title takes two lines from 56 down to 44 (no word cut)
  var FT_FIT = [[72, 1], [64, 1], [56, 1], [56, 2], [50, 2], [44, 2]];

  function ftFit(ft) {
    var t = ft.start.querySelector('.full-start-new__title');
    if (!t) return;
    if (t.classList.contains('mxu-tlogo')) { // as high as a name of two lines: the text under it is a line shorter
      ft.page.classList.toggle('mxu-ft-two', parseFloat(t.style.getPropertyValue('--lh')) > 86);
      return;
    }
    // a TV: by the letters' own widths (tvopen.js); to try the sizes on the page is to have it laid out for each
    var size = tvBox && window.MxOpen && window.MxOpen.size(t.textContent.trim());
    if (size) {
      t.style.fontSize = 'calc(' + size.px + ' * var(--u))';
      t.style.maxWidth = 'calc(' + size.box + ' * var(--u))';
      ft.page.classList.toggle('mxu-ft-two', size.lines > 1);
      return;
    }
    if (!t.offsetWidth) return;
    t.classList.add('mxu-fit');
    var lines = 1;
    for (var i = 0; i < FT_FIT.length; i++) {
      t.style.fontSize = 'calc(' + FT_FIT[i][0] + ' * var(--u))';
      var lh = parseFloat(window.getComputedStyle(t).lineHeight) || 1;
      // the box's own height (the lines): the display face's letters reach out of the line, scrollHeight counts them
      lines = Math.round(t.clientHeight / lh);
      if (lines <= FT_FIT[i][1] && t.scrollWidth <= t.clientWidth + 1) break;
    }
    t.classList.remove('mxu-fit');
    ft.page.classList.toggle('mxu-ft-two', lines > 1);
  }

  /** A button put into the row after Lampa's controller took the row in: the remote learns it. */
  function ftLearn(btn) {
    try {
      if (Lampa.Controller.enabled().name === 'full_start') Lampa.Controller.collectionAppend(btn);
    } catch (e) { /* the next toggle takes it */ }
  }

  /** Lampa keeps «Трейлеры» among the sources (behind «Смотреть»): the canvas has it in the row. */
  function ftTrailer(ft) {
    var row = ft.start.querySelector('.full-start-new__buttons');
    var lampa = ft.page.querySelector('.view--trailer');
    if (!row || !lampa || lampa.classList.contains('hide') || row.querySelector('.mxu-ft-trailer')) return;
    var btn = make('div', 'full-start__button selector mxu-ft-trailer', ICON.trailer + '<span>' + T('Трейлер') + '</span>');
    onEnter(btn, safe(function () { press(lampa); }));
    row.insertBefore(btn, row.querySelector('.button--book') || row.querySelector('.button--options'));
    ftLearn(btn);
  }

  /** Lampa's backdrop is a 1280 one: the canvas shows it 1400 wide, the original where the box has the room. */
  function ftBackdrop(ft) {
    var img = ft.page.querySelector('.full-start__background');
    var path = ft.movie.backdrop_path;
    if (!img || !path) return;
    var size = backdropSize(0.72);
    if (size === 'w1280' || size === 'w780') return;
    if (tvBox && screenPx() <= 1920) return; // 1382 dots of a full-HD screen: nobody sees the difference, a box decodes twice
    var url = image(path, size);
    if (!url) return;
    var pre = new Image();
    pre.onload = function () { img.src = url; };
    pre.src = url;
  }

  /** The tabs and the chosen tab's rows under the buttons. */
  function ftLow(ft) {
    var m = ft.movie;
    var d = ft.data;
    var body = ft.page.querySelector('.scroll__body');
    if (!body) return;
    // Lampa's own age check (its «adult» flag): no episodes, people or other titles until it is confirmed
    var adult = !!m.adult;
    each(m.seasons || [], function (s) {
      if (s && s.season_number > 0 && s.episode_count > 0) ft.seasons.push(s.season_number);
    });
    var similar = [];
    var people = [];
    if (!adult) {
      var seen = {};
      seen[m.id] = true;
      // the collection in the order its parts came out, this one among them (marked); then Lampa's two lists
      var parts = ftCards((d.collection && d.collection.results) || [], {}, 40).sort(function (a, b) {
        return String(a.release_date || a.first_air_date || '9999') < String(b.release_date || b.first_air_date || '9999') ? -1 : 1;
      });
      if (parts.length > 1) {
        var name = String((d.collection && d.collection.name) || (m.belongs_to_collection && m.belongs_to_collection.name) || '')
          .replace(/\s*[(\[]?\s*(?:коллекция|колекція|калекцыя|collection|kolekcja|kolekce|colección|coleção)\s*[)\]]?\s*/i, ' ').trim();
        each(parts, function (c) { seen[c.id] = true; });
        similar.push({ key: 'collection', title: T('Коллекция'), sub: (name ? name + ' · ' : '') + Tn(parts.length, '{n} фильм|{n} фильма|{n} фильмов'), list: parts });
      }
      var rec = ftCards((d.recomend && d.recomend.results) || [], seen, 30);
      each(rec, function (c) { seen[c.id] = true; });
      if (rec.length) similar.push({ key: 'recomend', title: T('Рекомендации'), list: rec });
      var sim = ftCards((d.simular && d.simular.results) || [], seen, 30);
      if (sim.length) similar.push({ key: 'simular', title: T('Похожие'), list: sim });
      var crew = ftCrew(ft);
      if (crew.length) people.push({ key: 'crew', title: T('Создатели'), list: crew });
      var cast = ftCast(ft);
      if (cast.length) people.push({ key: 'cast', title: T('Актёры'), list: cast });
    }
    if (!adult && ft.serial && ft.seasons.length) {
      ft.tabs.push('episodes');
      ft.panes.episodes = [{ key: 'episodes', list: [] }];
    }
    if (similar.length) {
      ft.tabs.push('similar');
      ft.panes.similar = similar;
    }
    if (people.length) {
      ft.tabs.push('people');
      ft.panes.people = people;
    }
    ft.tabs.push('about');
    ft.panes.about = [{ key: 'about', list: [m] }];

    var low = make('div', 'mxu-ft-low');
    var html = '<div class="mxu-ft-tabs" data-title="' + esc(m.title || m.name || '') + '"><div class="mxu-ft-tabs__clip"><div class="mxu-ft-tabs__track">';
    each(ft.tabs, function (t) {
      html += '<div class="mxu-ft-tab selector" data-tab="' + t + '"><span>' + FT_TABS[t] + '</span></div>';
    });
    // the seasons in a strip of their own: the tabs stay where they are, the season on the screen is in sight. On a TV
    // they are a line between the tabs and the episodes: at the end of the tabs' line a remote had to walk through all
    // of those first (and each of them took the episodes away)
    var strip = '';
    if (ft.tabs[0] === 'episodes') {
      each(ft.seasons, function (n) {
        strip += '<div class="mxu-ft-season selector" data-season="' + n + '">' + T('{n} сезон', { n: n }) + '</div>';
      });
      strip = '<div class="mxu-ft-seasons"><div class="mxu-ft-seasons__clip"><div class="mxu-ft-seasons__track">' + strip + '</div></div></div>';
      ft.own = tvBox && ft.seasons.length > 1;
      if (!tvBox) html += '<i class="mxu-ft-tabs__split"></i>' + strip;
    }
    html += '</div></div></div>' + (ft.own ? strip : '') + '<div class="mxu-ft-pane"></div>';
    low.innerHTML = html;
    low.classList.toggle('is-own', !!ft.own);
    body.appendChild(low);
    ft.low = low;
    ft.tabsEl = low.querySelector('.mxu-ft-tabs');
    ft.tabsBar = { box: low.querySelector('.mxu-ft-tabs__clip'), track: low.querySelector('.mxu-ft-tabs__track'), off: 0 };
    strip = low.querySelector('.mxu-ft-seasons');
    if (strip) {
      // it glides a season in focus clear of the faded edges (lead, glide); paged to its end, the last one ends near it
      var sb = ft.seasonsBar = { box: strip, track: strip.querySelector('.mxu-ft-seasons__track'), off: 0, lead: 84, glide: 88, pad: 8 };
      sb.edge = function () { ftSeasonsEdge(sb); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(safe(function () { ftSeasonOn(ft); }));
    }
    ft.pane = low.querySelector('.mxu-ft-pane');
    each(qa('.mxu-ft-tab', low), function (t) {
      t.addEventListener('hover:focus', safe(function () {
        clearTimeout(ft.timer); // a season it only passed
        ft.wait = 0;
        ft.down = false;
        ftGlide(ft.tabsBar, t);
        ftTab(ft, t.getAttribute('data-tab'));
      }));
      // a click (the remote's focus doesn't follow the mouse)
      onEnter(t, safe(function () { ftTab(ft, t.getAttribute('data-tab')); }));
    });
    each(qa('.mxu-ft-season', low), function (s) {
      s.addEventListener('hover:focus', safe(function () {
        ftGlide(ft.seasonsBar || ft.tabsBar, s);
        // the seasons stand after the tabs (the canvas): reaching one means «Серии», of that season
        ftTab(ft, 'episodes');
        clearTimeout(ft.timer);
        ft.down = false;
        ft.wait = +s.getAttribute('data-season');
        // a sweep along the seasons loads only the one the remote stops on
        ft.timer = setTimeout(safe(function () { ftSeasonNow(ft); }), 250);
      }));
      onEnter(s, safe(function () {
        ftTab(ft, 'episodes');
        ft.wait = +s.getAttribute('data-season');
        ftSeasonNow(ft);
        if (ft.own) Lampa.Controller.move('down'); // chosen: to its episodes
      }));
      s.addEventListener('hover:long', safe(function () { ftSeasonMenu(ft, s); }));
    });
    ft.next = ftNext(ft);
    ft.season = ftFirstSeason(ft);
    ftTab(ft, ft.tabs[0]);
  }

  /** Titles with a poster, at most max, none of seen. */
  // a title this server keeps closed (lampainit.js, LampaWeb.respect_blocked): its page is only Lampa's notice
  function isClosed(c) {
    var list = (window.lampa_settings && window.lampa_settings.dcma) || [];
    if (isClosed.of !== list) {
      isClosed.of = list;
      isClosed.by = {};
      each(list, function (b) { if (b) isClosed.by[b.cat + b.id] = true; });
    }
    return !!isClosed.by[(c.name || c.first_air_date || c.number_of_seasons ? 'tv' : 'movie') + c.id];
  }

  function ftCards(list, seen, max) {
    var out = [];
    var own = {};
    each(list, function (c) {
      if (!c || !c.id || seen[c.id] || own[c.id] || !c.poster_path || out.length >= max || isClosed(c)) return;
      own[c.id] = true;
      out.push(c);
    });
    return out;
  }

  // who made it, in this order: a series' creators, the director(s) (of a series: who directed the most episodes),
  // the writers, the author of the book, the composer, the cinematographer, the producers
  var FT_CREW = [
    ['Director', T('Режиссёр'), 3], ['Screenplay', T('Сценарий'), 3], ['Writer', T('Сценарий'), 3], ['Novel', T('Автор книги'), 2], ['Book', T('Автор книги'), 2],
    ['Original Music Composer', T('Композитор'), 2], ['Music', T('Композитор'), 1], ['Director of Photography', T('Оператор'), 2], ['Producer', T('Продюсер'), 2]
  ];

  function ftCrew(ft) {
    var out = [];
    var by = {};
    var count = {};
    var add = function (p, role, max) {
      if (!p || !p.id || !p.name) return;
      var it = by[p.id];
      if (it) {
        if (it.roles.indexOf(role) < 0) it.roles.push(role);
        return;
      }
      if (max && (count[role] || 0) >= max) return;
      count[role] = (count[role] || 0) + 1;
      it = by[p.id] = { id: p.id, name: p.name, photo: p.profile_path, roles: [role] };
      out.push(it);
    };
    each(ft.movie.created_by || [], function (p) { add(p, T('Создатель'), 4); });
    var crew = ((ft.data.persons && ft.data.persons.crew) || []).filter(function (p) { return !!p; });
    var jobs = function (p) {
      return p.jobs && p.jobs.length ? p.jobs.map(function (j) { return j.job; }) : [p.job];
    };
    each(FT_CREW, function (r) {
      var list = crew.filter(function (p) { return jobs(p).indexOf(r[0]) >= 0; });
      if (ft.serial) list.sort(function (a, b) { return (b.total_episode_count || 0) - (a.total_episode_count || 0); });
      each(list, function (p) { add(p, r[1], r[2]); });
    });
    each(out, function (it) { it.role = capital(it.roles.join(', ').toLowerCase()); });
    return out.slice(0, 16);
  }

  function ftCast(ft) {
    var out = [];
    each((ft.data.persons && ft.data.persons.cast) || [], function (p) {
      if (!p || !p.id || out.length >= 30) return;
      var role = p.character || (p.roles && p.roles[0] && p.roles[0].character) || '';
      out.push({ id: p.id, name: p.name, photo: p.profile_path, role: role });
    });
    return out;
  }

  /** The season to show first: where the series goes on (whatever played it), all of it seen: the last one watched; else
   *  the remembered release's episode, else the first season. */
  function ftFirstSeason(ft) {
    if (!ft.seasons.length) return 0;
    var at = ft.next || ft.seen;
    if (at && ft.seasons.indexOf(at.s) >= 0) return at.s;
    try {
      var r = window.mx_watch && mx_watch.get(ft.movie);
      if (r && r.files) {
        for (var k = 0; k < r.files.length; k++) {
          if (r.files[k].i === r.i && ft.seasons.indexOf(r.files[k].s || 1) >= 0) return r.files[k].s || 1;
        }
      }
    } catch (e) { /* no memory */ }
    return ft.seasons[0];
  }

  function ftTab(ft, tab) {
    if (!tab || ft.tab === tab) return;
    ft.tab = tab;
    each(qa('.mxu-ft-tab', ft.low), function (t) { t.classList.toggle('is-on', t.getAttribute('data-tab') === tab); });
    ft.low.classList.toggle('is-episodes', tab === 'episodes');
    ftPane(ft);
    if (tab === 'episodes') ftSeason(ft, ft.season, true);
    // past the tabs: the new tab's rows from the top, right under them
    if (ft.docked) ftScroll(ft, undefined, true);
  }

  /** The chosen tab's rows (a title over each when there are more than one). */
  function ftPane(ft) {
    var rows = ft.panes[ft.tab] || [];
    var titled = rows.length > 1;
    var html = '';
    each(rows, function (r) {
      html += '<div class="mxu-ft-prow mxu-ft-prow--' + r.key + '">' + (titled ? '<div class="mxu-ft-prow__head"><b>' + esc(r.title) + '</b>' +
        (r.sub ? '<span>' + esc(r.sub) + '</span>' : '') + '</div>' : '') + '<div class="mxu-ft-rowbox"><div class="mxu-ft-track"></div></div></div>';
    });
    ft.pane.innerHTML = html;
    ft.rows = [];
    ft.prow = 0;
    each(qa('.mxu-ft-prow', ft.pane), function (el, k) {
      var row = { key: rows[k].key, el: el, box: el.querySelector('.mxu-ft-rowbox'), list: rows[k].list, off: 0, last: null };
      row.track = row.box.firstChild;
      el.__mxuRow = row; // a computer's arrows and sideways swipe page it
      ft.rows.push(row);
      if (row.key !== 'episodes') ftFill(ft, row, ftRowHtml(ft, row), row.list);
    });
  }

  /** The strip of seasons shows the chosen one (a long series opens on its last season, past the edge). */
  function ftSeasonOn(ft) {
    var sb = ft.seasonsBar;
    if (!sb) return;
    clearTimeout(sb.wait);
    if (!sb.box.clientWidth) { // the page is not shown yet: there is nothing to measure
      if (document.body.contains(sb.box)) sb.wait = setTimeout(safe(function () { ftSeasonOn(ft); }), 100);
      return;
    }
    var on = sb.track.querySelector('.mxu-ft-season.is-on');
    if (on) ftGlide(sb, on);
    else sb.edge();
  }

  /** The season the remote stands on, at once. */
  function ftSeasonNow(ft) {
    var n = ft.wait;
    clearTimeout(ft.timer);
    ft.wait = 0;
    if (n) ftSeason(ft, n, ft.lost === n); // one that did not come is asked for again
  }

  /** The row under the remote has got other cards, or ↓ was pressed while they were on their way: it goes to them. */
  function ftLand(ft) {
    var C = Lampa.Controller;
    var name = (C.enabled() || {}).name;
    var cards = ft.rows[0] && ft.rows[0].track.querySelector('.selector');
    var down = ft.down;
    ft.down = false;
    if (activeFt() !== ft || !ft.rows[0]) return;
    if (down && cards && name === 'mxu_ftabs') return C.toggle('mxu_frow');
    if (name !== 'mxu_frow' || ft.rows[ft.prow] !== ft.rows[0] || (pc && !pcKbd())) return;
    if (ft.own) ft.inSeasons = true;
    else ft.last.tabs = ft.low.querySelector('.mxu-ft-season.is-on');
    C.toggle(cards ? 'mxu_frow' : 'mxu_ftabs');
  }

  function ftSeason(ft, n, force) {
    if (!n || (!force && ft.season === n && ft.tab === 'episodes')) return;
    ft.season = n;
    each(qa('.mxu-ft-season', ft.low), function (s) { s.classList.toggle('is-on', +s.getAttribute('data-season') === n); });
    ftSeasonOn(ft);
    if (ft.tab !== 'episodes' || !ft.rows[0]) return;
    var here = function () { return ft.tab === 'episodes' && ft.season === n && !!ft.rows[0]; };
    var put = function () {
      if (!here()) return;
      var list = ft.eps[n] || [];
      var html = '';
      each(list, function (ep, i) { html += ftEpisodeHtml(ep, i); });
      if (!html) html = '<p class="mxu-ft-empty">' + (ft.eps[n] ? T('Серий этого сезона пока нет') : T('Не удалось загрузить серии')) + '</p>';
      if (!ft.eps[n]) html = '<div class="mxu-ft-lost">' + html + '<div class="mxu-ft-again selector">' + T('Повторить') + '</div></div>';
      ftFill(ft, ft.rows[0], html, list.slice());
      ftEpisodes(ft, ft.rows[0]);
      if (!ft.rows[0].last) ftHold(ft, ft.rows[0]); // (it stands where the series goes on otherwise: that may be far)
      var again = ft.rows[0].track.querySelector('.mxu-ft-again');
      if (again) {
        onEnter(again, safe(function () {
          ftSeason(ft, n, true); // (the remote goes to the season's button: ftLand)
          ft.down = true;
        }));
      }
      ftLand(ft);
    };
    ft.lost = 0;
    if (ft.eps[n]) return put();
    var ghost = '';
    for (var i = 0; i < 5; i++) ghost += '<div class="mxu-fep is-ghost"><div class="mxu-fep__img"></div><div class="mxu-fep__title">&nbsp;</div></div>';
    ftFill(ft, ft.rows[0], ghost, []);
    ftLand(ft);
    var ask = function (last) {
      tmdb('tv/' + ft.movie.id + '/season/' + n, function (json) {
        ft.eps[n] = (json && json.episodes) || [];
        ft.next = ftNext(ft); // the season's lengths may tell more than the numbers did
        put();
      }, function () {
        if (!last) return setTimeout(safe(function () { if (here()) ask(true); }), 1500); // once more by itself
        if (here()) ft.lost = n;
        put();
      });
    };
    ask(false);
  }

  /** A row's cards: posters (the TMDB rating on them), people (their role) or «Подробно». */
  function ftRowHtml(ft, row) {
    var html = '';
    if (row.key === 'about') return ftAboutHtml(ft);
    if (row.key === 'crew' || row.key === 'cast') {
      each(row.list, function (p, i) {
        var photo = p.photo ? '<img alt="" loading="lazy" src="' + esc(image(p.photo, 'w185')) + '">' : '<b>' + esc((p.name || '?').charAt(0)) + '</b>';
        html += '<div class="mxu-fperson selector" data-i="' + i + '"><div class="mxu-fperson__img">' + photo + '</div><div class="mxu-fperson__name">' +
          esc(p.name || '') + '</div><div class="mxu-fperson__role">' + esc(p.role || '') + '</div></div>';
      });
      return html;
    }
    var here = ft.movie.id;
    each(row.list, function (c, i) {
      var year = String(c.release_date || c.first_air_date || '').slice(0, 4);
      var vote = parseFloat(c.vote_average);
      var series = c.media_type === 'tv' || (c.name && !c.title);
      var kind = series && !ft.serial ? T('Сериал') : !series && ft.serial ? T('Фильм') : '';
      html += '<div class="mxu-fcard selector' + (c.id === here ? ' is-here' : '') + '" data-i="' + i + '"><div class="mxu-fcard__img"><img alt="" loading="lazy" src="' +
        esc(image(c.poster_path, roomy() ? 'w500' : 'w342')) + '">' +
        (vote > 0 ? '<span class="mxu-fcard__vote' + (vote >= 7 ? ' is-good' : vote < 5 ? ' is-low' : '') + '">' + vote.toFixed(1) + '</span>' : '') +
        (c.id === here ? '<span class="mxu-fcard__here">' + T('Этот фильм') + '</span>' : '') +
        '</div><div class="mxu-fcard__title">' + esc(c.title || c.name || '') + '</div><div class="mxu-fcard__sub">' +
        esc([year, kind].filter(Boolean).join(' · ')) + '</div></div>';
    });
    return html;
  }

  /** A row's cards in (they crossfade in: a fast sweep along the tabs never stacks up). */
  function ftFill(ft, row, html, list) {
    var track = row.track;
    row.list = list;
    row.off = 0;
    track.classList.remove('is-in');
    track.style.transform = '';
    track.innerHTML = html;
    ftLogos(track);
    if (row.key === 'about') ftAboutCut(track);
    if (window.MxBones) window.MxBones.soft(track);
    each(qa('.selector', track), function (el) {
      el.addEventListener('hover:focus', safe(function () {
        row.last = el;
        ftGlide(row, el);
      }));
      onEnter(el, safe(function () { ftOpen(ft, row, +el.getAttribute('data-i')); }));
    });
    row.rest = null;
    if (row.key !== 'episodes') ftHold(ft, row);
    setTimeout(function () { track.classList.add('is-in'); }, 16);
  }

  // A TV: the cards past the edge of the screen wait outside the page while it opens (thirty in each of three rows; a box
  // needs about a millisecond for every element). They come a few at a time once it stands, or at once when the remote
  // comes to their row.
  var FT_NEAR = 7;

  function ftHold(ft, row) {
    if (!tvBox || row.key === 'about' || row.track.children.length <= FT_NEAR + 1) return;
    row.rest = Array.prototype.slice.call(row.track.children, FT_NEAR);
    each(row.rest, function (el) { row.track.removeChild(el); });
    clearTimeout(ft.restTimer);
    var more = safe(function () {
      if (!ft.page.isConnected) return;
      if (activeFt() !== ft || (window.MxOpen && window.MxOpen.state())) {
        ft.restTimer = setTimeout(more, 500);
        return;
      }
      for (var k = 0; k < ft.rows.length; k++) {
        if (!ft.rows[k].rest) continue;
        ftRest(ft.rows[k], 4);
        ft.restTimer = setTimeout(more, 140);
        return;
      }
    });
    ft.restTimer = setTimeout(more, 1500);
  }

  function ftRest(row, n) {
    var rest = row && row.rest;
    if (!rest) return;
    var box = document.createDocumentFragment();
    each(rest.splice(0, n || rest.length), function (el) { box.appendChild(el); });
    if (!rest.length) row.rest = null;
    row.track.appendChild(box);
  }

  /** An episode's card; what was watched and where to go on are painted over it (ftEpPaint), again after a mark. */
  function ftEpisodeHtml(ep, i) {
    var n = ep.episode_number;
    var soon = ep.air_date && ago(ep.air_date) < 0;
    var fresh = !soon && ep.air_date && ago(ep.air_date) <= 7;
    var pic = ep.still_path ? '<img alt="" loading="lazy" src="' + esc(image(ep.still_path, stillSize())) + '">' : '<b>' + n + '</b>';
    var len = soon ? dayText(ep.air_date) : ep.runtime ? T('{m} мин', { m: ep.runtime }) : '';
    return '<div class="mxu-fep selector' + (soon ? ' is-soon' : '') + '" data-i="' + i + '"' + (fresh ? ' data-fresh="1"' : '') + '><div class="mxu-fep__img">' + pic +
      '<span class="mxu-fep__new"></span>' + (len ? '<span class="mxu-fep__len">' + esc(len) + '</span>' : '') +
      '<i class="mxu-fep__bar"><b></b></i><span class="mxu-fep__seen" title="' + T('Просмотрено') + '">' + ICON.check + '</span>' +
      // a computer's mouse: the episode's actions (a right click does the same)
      (pc && !soon ? '<span class="mxu-fep__more" role="button" title="' + T('Действия с серией') + '" aria-label="' + T('Действия с серией') + '">' + ICON.more + '</span>' : '') +
      '</div><div class="mxu-fep__title">' + n + '. ' + esc(ep.name || T('Серия {n}', { n: n })) + '</div>' +
      (desk && ep.overview ? '<div class="mxu-fep__desc">' + esc(ep.overview) + '</div>' : '') + '</div>';
  }

  /** Lampa's position of an episode (its own episode list reads the same: by the title's original name). */
  function epView(m, s, e) {
    try {
      var line = Lampa.Timeline;
      if (line.watchedEpisode) return line.watchedEpisode(m, s, e, true);
      return line.view(Lampa.Utils.hash([s, s > 10 ? ':' : '', e, m.original_name || m.original_title || ''].join('')));
    } catch (er) {
      return null;
    }
  }

  function epDone() {
    var core = window.MxWatchCore;
    return (core && core.FINISHED) || 90;
  }

  /** Where the series goes on (Lampa's positions, whatever played them): { s, e, mode } or null. ft.seen: the episode
   *  touched last ({ s, e }), or null. */
  function ftNext(ft) {
    var core = window.MxWatchCore;
    var stamp = -1;
    ft.seen = null;
    if (!ft.serial || !core || !core.nextEpisode) return null;
    var seasons = [];
    each(ft.movie.seasons || [], function (x) {
      if (x && x.season_number > 0 && x.episode_count > 0) seasons.push({ s: x.season_number, count: x.episode_count });
    });
    try {
      return core.nextEpisode(seasons, function (s, e) {
        var v = epView(ft.movie, s, e);
        if (v && v.percent > 0 && (+v.updated || 0) >= stamp) {
          stamp = +v.updated || 0;
          ft.seen = { s: s, e: e };
        }
        return v;
      });
    } catch (er) {
      return null;
    }
  }

  /** Marks an episode watched (Lampa's own mark: 95 %) or not (0: «с начала» too); the server keeps it as well. */
  function epMark(m, s, e, percent) {
    var v = epView(m, s, e);
    if (!v || !v.hash) return;
    var dur = (v.whole || v).duration || 0; // (a file with two episodes in it is watched or not as one)
    var road = { hash: v.hash, percent: percent, time: percent && dur ? Math.round(dur * percent / 100) : 0, duration: dur, profile: v.profile };
    if (v.card) {
      road.card = v.card;
      road.season = s;
      road.episode = e;
    }
    try {
      Lampa.Timeline.update(road);
    } catch (er) {
      return;
    }
    if (window.mx_watch && mx_watch.mark) mx_watch.mark(m, v.hash, percent ? epView(m, s, e) : null);
  }

  /** A season's episodes: what was watched, where to go on (the remote lands there), each one's menu. */
  function ftEpisodes(ft, row) {
    ftEpPaint(ft, row);
    if (pc) cutText(qa('.mxu-fep__desc', row.track));
    each(qa('.mxu-fep', row.track), function (el) {
      el.addEventListener('hover:long', safe(function () { ftEpMenu(ft, row, el); }));
      var more = el.querySelector('.mxu-fep__more');
      if (!more) return;
      // not a press on the episode (that plays it): Lampa's click and long press start on the card
      more.addEventListener('mousedown', function (e) { e.stopPropagation(); });
      more.addEventListener('click', safe(function (e) {
        pcStop(e);
        ftEpMenu(ft, row, el);
      }));
    });
    ftStand(ft, row);
  }

  /** The remote's place in a season's episodes: where the series goes on (all of it seen: the one watched last). */
  function ftStand(ft, row) {
    var nx = ft.next || ft.seen;
    if (!nx || nx.s !== ft.season) return;
    for (var k = 0; k < row.list.length; k++) {
      if (row.list[k].episode_number !== nx.e) continue;
      var at = row.track.querySelector('.mxu-fep[data-i="' + k + '"]');
      if (at) {
        row.last = at;
        ftGlide(row, at);
      }
      return;
    }
  }

  function ftEpPaint(ft, row) {
    var done = epDone();
    var nx = ft.next;
    each(qa('.mxu-fep', row.track).concat(row.rest || []), function (el) {
      var ep = row.list[+el.getAttribute('data-i')];
      if (!ep) return;
      var s = ep.season_number;
      var e = ep.episode_number;
      var v = epView(ft.movie, s, e);
      var percent = v && v.percent > 0 ? Math.min(100, Math.round(v.percent)) : 0;
      var next = nx && nx.s === s && nx.e === e ? nx.mode : '';
      el.classList.toggle('is-seen', percent >= done);
      el.classList.toggle('is-next', !!next);
      var bar = el.querySelector('.mxu-fep__bar');
      if (bar) {
        bar.classList.toggle('is-off', !percent);
        bar.firstChild.style.width = percent + '%';
      }
      var tag = el.querySelector('.mxu-fep__new');
      if (tag) {
        tag.textContent = next === 'continue' ? T('Продолжить') : next ? T('Следующая') : el.getAttribute('data-fresh') ? T('Новая') : '';
        tag.classList.toggle('is-next', !!next);
      }
    });
  }

  /** After a mark: the ticks, where to go on, the main button. */
  function ftMarked(ft) {
    ft.next = ftNext(ft);
    var row = ft.tab === 'episodes' && ft.rows[0];
    if (row && row.track.querySelector('.mxu-fep')) ftEpPaint(ft, row);
    try {
      if (window.mx_watch && mx_watch.render) mx_watch.render(ft.movie);
    } catch (er) { /* the button stays */ }
  }

  /** The player closed over a series' page: the ticks, and the episode to go on with, in its season. */
  function ftPlayed() {
    var ft = activeFt();
    if (!ft && phone) return pePlayed();
    if (!ft || !ft.low || ft.tabs[0] !== 'episodes') return;
    var was = ft.next || ft.seen || {};
    ftMarked(ft);
    var to = ft.next || ft.seen;
    if (!to || (to.s === was.s && to.e === was.e) || ft.seasons.indexOf(to.s) < 0) return;
    if (ft.tab !== 'episodes') ft.season = to.s;
    else if (ft.season !== to.s) ftSeason(ft, to.s);
    else if (ft.rows[0]) ftStand(ft, ft.rows[0]);
  }

  /** Lampa's own menu (its look is ours) with the keys back where they were when it closes. */
  function ftMenu(title, items, pick) {
    if (!window.Lampa || !Lampa.Select || !items.length) return;
    var was = (Lampa.Controller.enabled() || {}).name;
    var back = function () {
      if (was) Lampa.Controller.toggle(was);
    };
    Lampa.Select.show({
      title: title,
      items: items,
      onBack: back,
      onSelect: safe(function (a) {
        back();
        pick(a);
      })
    });
  }

  /** An episode's menu: hold OK, a right click, its «⋯». */
  function ftEpMenu(ft, row, el) {
    var ep = row.list[+el.getAttribute('data-i')];
    if (!ep || Date.now() - (ft.menuAt || 0) < 250) return;
    ft.menuAt = Date.now();
    var m = ft.movie;
    var s = ep.season_number;
    var e = ep.episode_number;
    var soon = ep.air_date && ago(ep.air_date) < 0;
    var v = epView(m, s, e);
    var percent = (v && v.percent) || 0;
    var seen = percent >= epDone();
    var items = [];
    if (!soon) {
      items.push({ title: percent > 0 && !seen ? T('Продолжить') : T('Смотреть'), act: 'play' });
      if (percent > 0) items.push({ title: T('Смотреть с начала'), act: 'start' });
      items.push({ title: seen ? T('Снять отметку «Просмотрено»') : T('Отметить просмотренной'), act: seen ? 'unmark' : 'mark' });
      if (e > 1) items.push({ title: T('Отметить все серии до этой'), act: 'before' });
      if (ft.get) items.push({ title: ft.get.item(m, s, e) ? T('Загрузка этой серии') : T('Скачать серию'), act: 'get' });
    } else items.push({ title: T('Серия выйдет {day}', { day: dayText(ep.air_date) }), act: '' });
    row.last = el;
    ftMenu(T('{s} сезон, {e} серия', { s: s, e: e }), items, function (a) {
      if (a.act === 'play') return ftEpisode(ft, ep);
      if (a.act === 'get') return ft.get.episode(m, s, e, true);
      if (a.act === 'start') {
        epMark(m, s, e, 0);
        return ftEpisode(ft, ep);
      }
      if (a.act === 'mark') epMark(m, s, e, 95);
      else if (a.act === 'unmark') epMark(m, s, e, 0);
      else if (a.act === 'before') {
        each(row.list, function (x) {
          if (x.episode_number >= e || (x.air_date && ago(x.air_date) < 0)) return;
          var w = epView(m, s, x.episode_number);
          if (!(w && (w.percent >= epDone() || w.b >= e))) epMark(m, s, x.episode_number, 95);
        });
      } else return;
      ftMarked(ft);
    });
  }

  /** A season's menu (hold OK or a right click on its chip): the whole season watched, or not. */
  function ftSeasonMenu(ft, chip) {
    var n = +chip.getAttribute('data-season');
    if (!n || Date.now() - (ft.menuAt || 0) < 250) return;
    ft.menuAt = Date.now();
    ft.last.tabs = chip; // the remote comes back to it
    var m = ft.movie;
    var items = [{ title: T('Отметить сезон просмотренным'), act: 'mark' }, { title: T('Снять отметки сезона'), act: 'unmark' }];
    if (ft.get && ft.get.seasons()) items.unshift({ title: T('Скачать сезон'), act: 'get' });
    ftMenu(T('{n} сезон', { n: n }), items, function (a) {
      if (a.act === 'get') return ft.get.season(m, n);
      var go = function () {
        each(ft.eps[n] || [], function (x) {
          if (x.air_date && ago(x.air_date) < 0) return;
          var w = epView(m, n, x.episode_number);
          var p = (w && w.percent) || 0;
          if (a.act === 'mark' && p < epDone()) epMark(m, n, x.episode_number, 95);
          if (a.act === 'unmark' && p > 0) epMark(m, n, x.episode_number, 0);
        });
        ftMarked(ft);
      };
      if (ft.eps[n]) go();
      else {
        tmdb('tv/' + m.id + '/season/' + n, function (json) {
          ft.eps[n] = (json && json.episodes) || [];
          go();
        });
      }
    });
  }

  // ------------------------------------------------------------------ a phone's and a tablet's «Серии»

  // Right under the buttons: the seasons in a strip, the chosen one's episodes in a list. It opens where the series goes
  // on (or on the first season), a press on an episode plays it, the arrow at its end downloads it, a long press has the
  // rest (watched, from the beginning). A long season shows the episodes around that place and «Показать все». Its state
  // is a TV page's one (ft): the marks and the menus are the same code.
  var PE_WHOLE = 8; // a season of so many episodes is shown whole,
  var PE_PART = 6;  // of a longer one so many

  function peSeasons(movie) {
    var out = [];
    if (!movie || movie.adult) return out; // Lampa's age check: no episodes until it is confirmed
    each(movie.seasons || [], function (s) {
      if (s && s.season_number > 0 && s.episode_count > 0) out.push(s.season_number);
    });
    return out;
  }

  /** Our downloads (player-ui, dl/get.tsx): what is here of an episode and the ways to take it. */
  function peGet() {
    return canDownload() && window.MovixioGet && window.MovixioGet.can() ? window.MovixioGet : null;
  }

  function peBlock(e, start, movie) {
    var seasons = peSeasons(movie);
    if (!seasons.length || start.parentNode.querySelector('.mxu-pe')) return;
    start.classList.add('mxu-serial');
    var html = '';
    each(seasons, function (n) {
      html += '<button type="button" class="mxu-pe__season" data-season="' + n + '">' + T('{n} сезон', { n: n }) + '</button>';
    });
    var box = make('section', 'mxu-pe', '<div class="mxu-pe__head"><h2>' + T('Серии') + '</h2><span class="mxu-pe__count"></span>' +
      '<button type="button" class="mxu-pe__get" hidden></button></div>' +
      '<div class="mxu-pe__seasons">' + html + '</div><div class="mxu-pe__list"></div>');
    start.parentNode.insertBefore(box, start.nextSibling);
    var ft = {
      pe: box, page: start.closest('.activity'), start: start, movie: movie, serial: true, link: e.link || null, data: e.data || {},
      tabs: ['episodes'], tab: 'episodes', rows: [], seasons: seasons, season: 0, eps: {}, last: {}, whole: false,
      strip: box.querySelector('.mxu-pe__seasons'), list: box.querySelector('.mxu-pe__list')
    };
    box.__mxuFt = ft;
    ft.rows.push({ key: 'episodes', el: ft.list, track: ft.list, list: [], last: null });
    ft.next = ftNext(ft);
    box.addEventListener('click', safe(function (ev) { peClick(ft, ev); }));
    peHold(ft);
    peFollow();
    peSeason(ft, ftFirstSeason(ft));
  }

  /** The plates of the block on the page drawn from the card. */
  function peGhost(m) {
    var rows = '';
    var strip = '';
    for (var i = 0; i < 3; i++) rows += peBone();
    var n = Math.min(peSeasons(m).length || +(m && m.number_of_seasons) || 2, 8); // (a card seldom knows)
    for (i = 1; i <= n; i++) strip += '<span class="mxu-pe__season mxb-i">' + T('{n} сезон', { n: i }) + '</span>';
    if (m && m.id) seasonGet(m.id, peGuess(m), function () {}, function () {}); // its episodes are on their way with the page
    return '<section class="mxu-pe"><div class="mxu-pe__head"><h2>' + T('Серии') + '</h2></div><div class="mxu-pe__seasons">' + strip + '</div><div class="mxu-pe__list">' + rows + '</div></section>';
  }

  function peBone() {
    return '<div class="mxu-pep is-bone"><span class="mxu-fep__img mxb-i"></span><span class="mxu-pep__text"><span class="mxu-fep__title"><span class="mxb-i">1. Episode name</span></span>' +
      '<span class="mxu-pep__sub"><span class="mxb-i">45 min · 12 May</span></span></span>' +
      '<p class="mxu-pep__about"><span class="mxb-i">' + new Array(6).join('about it ') + '</span><br><span class="mxb-i">' + new Array(5).join('about it ') + '</span></p></div>';
  }

  /** The season a series will most likely open on: where it was left, else the first one. */
  function peGuess(m) {
    try {
      var r = window.mx_watch && mx_watch.get(m);
      var f = r && r.files && r.files.filter(function (x) { return x.i === r.i; })[0];
      if (f && f.s > 0) return f.s;
    } catch (e) { /* no memory */ }
    return 1;
  }

  // the seasons' episodes that have come ({ eps, at }), or who waits for them ({ wait })
  var seasonsHere = {};
  var SEASON_MS = 30 * 60 * 1000;

  /** The episodes of a season: at once when they are here. */
  function seasonGet(id, n, ok, fail) {
    var k = [id, n, Lampa.Storage.field('tmdb_lang')].join('/');
    var r = seasonsHere[k];
    if (r && r.eps && Date.now() - r.at < SEASON_MS) return ok(r.eps);
    if (r && r.wait) return r.wait.push([ok, fail]);
    r = seasonsHere[k] = { wait: [[ok, fail]] };
    var end = function (i, eps) {
      var all = r.wait;
      r.wait = null;
      if (i) delete seasonsHere[k];
      each(all, function (w) { w[i](eps); });
    };
    tmdb('tv/' + id + '/season/' + n, function (json) {
      r.eps = (json && json.episodes) || [];
      r.at = Date.now();
      end(0, r.eps);
    }, function () { end(1); });
  }

  function peSeason(ft, n) {
    if (!n || n === ft.season) return;
    var first = !ft.season;
    ft.season = n;
    ft.whole = false;
    if (ft.strip) {
      each(qa('.mxu-pe__season', ft.strip), function (b) {
        var on = +b.getAttribute('data-season') === n;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) peCenter(ft, b, first);
      });
    }
    peLoad(ft);
  }

  /** The chosen season in the middle of the strip (a long series opens on its last one, past the edge). */
  function peCenter(ft, b, now) {
    var strip = ft.strip;
    clearTimeout(ft.timer);
    if (!strip.clientWidth) { // the page is not shown yet
      if (strip.isConnected) ft.timer = setTimeout(safe(function () { peCenter(ft, b, now); }), 60);
      return;
    }
    var to = b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2;
    if (now || reducedMotion() || !strip.scrollTo) strip.scrollLeft = to;
    else strip.scrollTo({ left: to, behavior: 'smooth' });
  }

  function peLoad(ft) {
    var n = ft.season;
    clearTimeout(ft.wait);
    if (ft.eps[n]) return peCome(ft);
    var was = ft.list.querySelector('.mxu-pep:not(.is-bone)');
    var bones = function () {
      if (ft.season !== n || ft.eps[n]) return;
      var count = 0;
      each(ft.movie.seasons || [], function (x) { if (x.season_number === n) count = x.episode_count; });
      var html = '';
      for (var i = 0; i < Math.max(1, Math.min(count || 3, count > PE_WHOLE ? PE_PART : PE_WHOLE)); i++) html += peBone();
      ft.list.innerHTML = html;
      ft.list.classList.remove('is-old');
      peHead(ft);
      peBones(ft, 0);
    };
    ft.rows[0].list = [];
    if (was) { // the last season's episodes step back for the moment the new ones need; plates, if it is longer
      ft.list.classList.add('is-old');
      ft.wait = setTimeout(safe(bones), 200);
    }
    var ask = function (last) {
      seasonGet(ft.movie.id, n, function (eps) {
        ft.eps[n] = eps;
        ft.next = ftNext(ft); // the season's lengths may tell more than the numbers did
        if (ft.season === n) peCome(ft);
      }, function () {
        if (ft.season !== n) return;
        if (!last) return setTimeout(safe(function () { if (ft.season === n && ft.list.isConnected) ask(true); }), 1500);
        clearTimeout(ft.wait);
        ft.list.classList.remove('is-old');
        ft.list.innerHTML = '<div class="mxu-pe__lost"><p>' + T('Не удалось загрузить серии') + '</p><button type="button" class="mxu-pe__more" data-act="again">' + T('Повторить') + '</button></div>';
        peHead(ft);
      });
    };
    ask(false);
    if (!was && !ft.eps[n]) bones();
  }

  /** The plates are laid over the page once it is on the screen. */
  function peBones(ft, tries) {
    if (!ft.list.querySelector('.is-bone')) return;
    if (ft.list.isConnected && ft.list.offsetWidth) window.MxBones.cover(ft.list);
    else if (tries < 40) setTimeout(safe(function () { peBones(ft, tries + 1); }), 50);
  }

  /** The episodes take the place of the plates, or of another season's: softly. */
  function peCome(ft) {
    clearTimeout(ft.wait);
    var soft = !!ft.list.firstChild;
    ft.list.classList.remove('is-old');
    peList(ft);
    if (soft && ft.list.animate && !reducedMotion()) ft.list.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }

  /** The part of a long season that is shown: the episode to go on with is the second of it. */
  function pePart(ft, list) {
    if (ft.whole || list.length <= PE_WHOLE) return [0, list.length];
    var to = ft.next || ft.seen;
    var at = 0;
    if (to && to.s === ft.season) each(list, function (ep, i) { if (ep.episode_number === to.e) at = i; });
    var from = Math.max(0, Math.min(at - 1, list.length - PE_PART));
    return [from, from + PE_PART];
  }

  function peList(ft) {
    var list = ft.eps[ft.season] || [];
    var part = pePart(ft, list);
    var html = '';
    for (var i = part[0]; i < part[1]; i++) html += peRow(ft, list[i], i);
    if (!html) html = '<p class="mxu-pe__none">' + T('Серий этого сезона пока нет') + '</p>';
    if (part[1] - part[0] < list.length) html += '<button type="button" class="mxu-pe__more" data-act="whole">' + T('Показать все серии') + ' · ' + list.length + '</button>';
    ft.rows[0].list = list;
    ft.list.innerHTML = html;
    ft.part = part[0];
    if (window.MxBones) window.MxBones.soft(ft.list);
    cutText(qa('.mxu-pep__about', ft.list));
    ftEpPaint(ft, ft.rows[0]);
    peHead(ft);
    peGot(ft);
  }

  function peRow(ft, ep, i) {
    var n = ep.episode_number;
    var soon = ep.air_date && ago(ep.air_date) < 0;
    var fresh = !soon && ep.air_date && ago(ep.air_date) <= 7;
    var name = n + '. ' + (ep.name || T('Серия {n}', { n: n }));
    var sub = [soon ? T('Выйдет {day}', { day: dayText(ep.air_date) }) : dayText(ep.air_date), ep.runtime && !soon ? T('{m} мин', { m: ep.runtime }).replace(/ /g, '\u00a0') : ''].filter(Boolean).join(' · ');
    return '<div class="mxu-pep mxu-fep' + (soon ? ' is-soon' : '') + '" data-i="' + i + '"' + (fresh ? ' data-fresh="1"' : '') + '>' +
      '<button type="button" class="mxu-pep__play" aria-label="' + esc(name) + '"><span class="mxu-fep__img">' +
      (ep.still_path ? '<img alt="" loading="lazy" src="' + esc(image(ep.still_path, tablet ? 'w500' : 'w300')) + '">' : '<b>' + n + '</b>') +
      (soon ? '' : '<i class="mxu-pep__go">' + ICON.play + '</i>') + '<i class="mxu-fep__bar is-off"><b></b></i><span class="mxu-fep__seen">' + ICON.check + '</span></span>' +
      '<span class="mxu-pep__text"><span class="mxu-fep__new"></span><span class="mxu-fep__title">' + esc(name) + '</span><span class="mxu-pep__sub">' + esc(sub) + '</span></span></button>' +
      (soon ? '' : '<button type="button" class="mxu-pep__act" data-act="' + (peGet() ? 'get' : 'menu') + '" aria-label="' + (peGet() ? T('Скачать серию') : T('Действия с серией')) + '">' + (peGet() ? ICON.download : ICON.more) + '</button>') +
      (ep.overview ? '<p class="mxu-pep__about">' + esc(ep.overview) + '</p>' : '') + '</div>';
  }

  /** «10 серий» and, with our downloads, the button of the whole season. */
  function peHead(ft) {
    var list = ft.eps[ft.season];
    ft.pe.querySelector('.mxu-pe__count').textContent = list && list.length ? Tn(list.length, EPISODES) : '';
    var btn = ft.pe.querySelector('.mxu-pe__get');
    ft.get = peGet();
    btn.hidden = !(ft.get && ft.get.seasons() && list && list.length);
    if (!btn.hidden) btn.innerHTML = ICON.download + '<span>' + T('Скачать сезон') + '</span>';
  }

  /** What is downloaded: each episode's arrow is a ring on its way and a tick once it is here. */
  function peGot(ft) {
    if (!ft.get) return;
    each(qa('.mxu-pep__act[data-act="get"]', ft.list), function (b) {
      var ep = ft.rows[0].list[+b.parentNode.getAttribute('data-i')];
      var it = ep && ft.get.item(ft.movie, ft.season, ep.episode_number);
      var state = !it ? '' : it.state === 'done' ? 'done' : it.state === 'error' || it.state === 'space' ? 'bad' : it.state === 'paused' ? 'rest' : 'work';
      if (b.getAttribute('data-state') !== state) {
        b.setAttribute('data-state', state);
        b.innerHTML = state === 'done' ? ICON.check : state === 'work' || state === 'rest'
          ? '<svg class="mxu-pep__ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" pathLength="100"/></svg>' +
            '<i class="' + (state === 'rest' ? 'is-rest' : 'is-work') + '"></i>'
          : ICON.download;
      }
      var ring = b.querySelector('circle + circle');
      if (ring) ring.style.strokeDashoffset = String(100 - Math.max(3, Math.round((it.part || 0) * 100)));
    });
  }

  function activePe() {
    var page = activeBody();
    var el = page && page.querySelector('.mxu-pe');
    return el && el.__mxuFt ? el.__mxuFt : null;
  }

  var peOn = null;

  /** Progress of the downloads: the page on the screen follows it. */
  function peFollow() {
    if (peOn || !window.MovixioGet) return;
    peOn = window.MovixioGet.follow(safe(function () {
      var ft = activePe();
      if (!ft) return;
      if (!ft.get && peGet()) return peList(ft); // the downloads came up after the page
      peGot(ft);
    }));
  }

  function peClick(ft, ev) {
    if (Date.now() - (ft.heldAt || 0) < 700) return; // the finger of a long press went up
    var t = ev.target;
    var chip = t.closest('.mxu-pe__season');
    if (chip) return peSeason(ft, +chip.getAttribute('data-season'));
    if (t.closest('.mxu-pe__get')) return ft.get && ft.get.season(ft.movie, ft.season);
    var act = t.closest('[data-act]');
    act = act ? act.getAttribute('data-act') : '';
    if (act === 'again') return peLoad(ft);
    if (act === 'whole') {
      ft.whole = true;
      return peWhole(ft);
    }
    var row = t.closest('.mxu-pep');
    var ep = row && ft.rows[0].list[+row.getAttribute('data-i')];
    if (!ep) return;
    if (act === 'menu') return ftEpMenu(ft, ft.rows[0], row);
    if (act === 'get') return ft.get && ft.get.episode(ft.movie, ft.season, ep.episode_number);
    if (t.closest('.mxu-pep__about')) return; // (a short one: nothing to open)
    ftEpisode(ft, ep);
  }

  /** The whole season: the rows that are there stay, and stay under the finger. */
  function peWhole(ft) {
    var list = ft.rows[0].list;
    var more = ft.list.querySelector('.mxu-pe__more');
    var first = ft.list.querySelector('.mxu-pep');
    if (!more || !first) return;
    var last = +more.previousElementSibling.getAttribute('data-i');
    var before = '';
    var after = '';
    var sc = ft.pe.closest('.scroll');
    var was = first.getBoundingClientRect().top;
    each(list, function (ep, i) {
      if (i < ft.part) before += peRow(ft, ep, i);
      else if (i > last) after += peRow(ft, ep, i);
    });
    first.insertAdjacentHTML('beforebegin', before);
    more.insertAdjacentHTML('beforebegin', after);
    more.parentNode.removeChild(more);
    if (window.MxBones) window.MxBones.soft(ft.list);
    cutText(qa('.mxu-pep__about', ft.list));
    ftEpPaint(ft, ft.rows[0]);
    peGot(ft);
    if (sc) sc.scrollTop += first.getBoundingClientRect().top - was;
  }

  /** A long press: the episode's or the season's menu (an iPhone has no event of its own for it). */
  function peHold(ft) {
    var timer = 0;
    var x = 0;
    var y = 0;
    var stop = function () { clearTimeout(timer); };
    ft.pe.addEventListener('touchstart', safe(function (e) {
      stop();
      var el = e.touches.length === 1 && e.target.closest('.mxu-pep:not(.is-bone), .mxu-pe__season');
      if (!el) return;
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
      timer = setTimeout(safe(function () {
        ft.heldAt = Date.now();
        ft.held = true;
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (er) { /* not allowed */ }
        if (el.classList.contains('mxu-pep')) ftEpMenu(ft, ft.rows[0], el);
        else ftSeasonMenu(ft, el);
      }), 480);
    }), { passive: true });
    ft.pe.addEventListener('touchmove', function (e) {
      var t = e.touches[0];
      if (Math.abs(t.clientX - x) > 9 || Math.abs(t.clientY - y) > 9) stop();
    }, { passive: true });
    each(['touchend', 'touchcancel'], function (n) {
      ft.pe.addEventListener(n, function (e) {
        stop();
        if (!ft.held) return;
        ft.held = false;
        ft.heldAt = Date.now();
        if (n === 'touchend' && e.cancelable) e.preventDefault(); // or the menu that has just come takes it for a press
      }, { passive: false });
    });
    ft.pe.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /** The player closed over a phone's page of a series: the marks, and the season and the episode to go on with. */
  function pePlayed() {
    var ft = activePe();
    if (!ft) return;
    var was = ft.next || ft.seen || {};
    ftMarked(ft);
    var to = ft.next || ft.seen;
    if (!to || (to.s === was.s && to.e === was.e) || ft.seasons.indexOf(to.s) < 0) return;
    if (to.s !== ft.season) return peSeason(ft, to.s);
    if (!ft.whole && !ft.list.querySelector('.mxu-fep.is-next')) peList(ft);
  }

  /** «15 декабря 2026». */
  function fullDayText(date) {
    return dayText(date, { year: 1 });
  }

  function moneyText(n) {
    if (!(n > 0)) return '';
    if (n >= 1e9) return T('${n} млрд', { n: window.MxT.num(Math.round(n / 1e8) / 10) });
    return T('${n} млн', { n: Math.max(1, Math.round(n / 1e6)) });
  }

  function languageName(code) {
    try {
      if (code && window.Intl && Intl.DisplayNames) return capital(new Intl.DisplayNames(window.MxT.intl(), { type: 'language' }).of(code) || '');
    } catch (e) { /* an old browser */ }
    return '';
  }

  /** «12 345», in English «12,345». */
  function groupDigits(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, /^(en|zh|he)$/.test(window.MxT.lang()) ? ',' : '\u00a0');
  }

  /** A studio's logo with its own background (not a cut-out) turns into a white box or disc under the white filter: its
   *  name instead (the pictures come from the site's own image proxy, so they can be read). */
  function ftLogos(root) {
    each(qa('.mxu-fabout__logo', root), function (img) {
      var name = function () {
        if (img.parentNode) img.parentNode.replaceChild(make('span', 'mxu-fabout__names', esc(img.alt)), img);
      };
      var test = safe(function () {
        try {
          var n = 24;
          var c = document.createElement('canvas');
          c.width = c.height = n;
          var x = c.getContext('2d');
          x.drawImage(img, 0, 0, n, n);
          var d = x.getImageData(0, 0, n, n).data;
          var solid = 0;
          for (var i = 3; i < d.length; i += 4) if (d[i] > 200) solid++;
          if (solid > n * n * 0.77) name(); // letters fill half of their place, a disc 0.78 of it
        } catch (e) { /* another origin: left as it is */ }
      });
      if (img.complete && img.naturalWidth) test();
      else {
        img.addEventListener('load', test);
        img.addEventListener('error', safe(name));
      }
    });
  }

  /** «Подробно»: the poster; the slogan, the whole text and who made it; the rating with its bar, Lampa's other
   *  ratings and the facts two to a line; the studios' (a series: the channel's) logos at the foot. */
  function ftAboutHtml(ft) {
    var m = ft.movie;
    var serial = ft.serial;
    var persons = (ft.data && ft.data.persons) || {};

    var facts = [];
    var fact = function (k, v) { if (v && facts.length < 6) facts.push('<div class="mxu-fabout__fact"><span>' + k + '</span><b>' + esc(v) + '</b></div>'); };
    if (serial) {
      fact(T('Первая серия'), fullDayText(m.first_air_date));
      var ne = m.next_episode_to_air;
      if (ne && ne.air_date) fact(T('Следующая серия'), fullDayText(ne.air_date));
      else fact(T('Последняя серия'), fullDayText(m.last_air_date));
      var sn = +m.number_of_seasons || 0;
      var en = +m.number_of_episodes || 0;
      if (sn) fact(T('Сезоны и серии'), Tn(sn, SEASONS) + (en ? ' · ' + Tn(en, EPISODES) : ''));
      var mins = +((m.episode_run_time && m.episode_run_time[0]) || (m.last_episode_to_air && m.last_episode_to_air.runtime) || 0);
      if (mins) fact(T('Серия идёт'), runtimeText(mins));
    } else {
      fact(T('Премьера'), fullDayText(m.release_date));
      if (+m.runtime) fact(T('Длительность'), runtimeText(+m.runtime));
      fact(T('Бюджет'), moneyText(m.budget));
      fact(T('Сборы в мире'), moneyText(m.revenue));
    }
    fact(T('Язык оригинала'), languageName(m.original_language));
    var countries = [];
    each(m.production_countries || [], function (c) { var n = c && c.iso_3166_1 ? countryName(c.iso_3166_1) : ''; if (n && countries.length < 3) countries.push(n); });
    if (!countries.length) each(m.origin_country || [], function (c) { var n = countryName(c); if (n && countries.length < 3) countries.push(n); });
    fact(countries.length > 1 ? T('Страны') : T('Страна'), countries.join(', '));

    // who made it: Lampa's credits (a series' aggregate credits keep the job in «jobs»)
    var job = function (names, max) {
      var out = [];
      each(persons.crew || [], function (p) {
        var j = p && (p.job || (p.jobs && p.jobs[0] && p.jobs[0].job));
        if (p && p.name && names.indexOf(j) >= 0 && out.indexOf(p.name) < 0 && out.length < max) out.push(p.name);
      });
      return out;
    };
    var crew = [];
    var people = function (label, list) { if (list.length) crew.push('<span class="mxu-fabout__who"><i>' + label + '</i>' + esc(list.join(', ')) + '</span>'); };
    if (serial) {
      var made = [];
      each(m.created_by || [], function (p) { if (p && p.name && made.length < 2) made.push(p.name); });
      people(T('Создатели'), made);
    } else {
      people(T('Режиссёр'), job(['Director'], 2));
    }
    people(T('Сценарий'), job(['Screenplay', 'Writer', 'Novel'], 2));
    people(T('Композитор'), job(['Original Music Composer', 'Music'], 1));
    people(T('Оператор'), job(['Director of Photography'], 1));

    var vote = parseFloat(m.vote_average) || 0;
    var count = +m.vote_count || 0;
    var rate = vote > 0 ? '<div class="mxu-fabout__rate"><b>' + vote.toFixed(1) + '</b><div><span>' + T('Рейтинг TMDB') + '</span><i>' +
      (count ? Tn(count, '{k} оценка|{k} оценки|{k} оценок', { k: groupDigits(count) }) : '') + '</i></div></div>' +
      '<div class="mxu-fabout__bar"><i style="width:' + Math.min(100, Math.round(vote * 10)) + '%"></i></div>' : '';
    // the ratings Lampa filled in on its line (IMDb, КП)
    var more = [];
    each(ft.start.querySelectorAll('.full-start__rate'), function (r) {
      if (r.classList.contains('hide') || r.classList.contains('rate--tmdb')) return;
      var v = ((r.children[0] && r.children[0].textContent) || '').trim();
      var n = ((r.children[1] && r.children[1].textContent) || '').trim();
      if (parseFloat(v) > 0) more.push('<span class="mxu-fabout__chip">' + esc(n === 'KP' ? T('КП') : n === 'IMDB' ? 'IMDb' : n) + '<b>' + esc(v) + '</b></span>');
    });

    var tag = String(m.tagline || '').trim();
    if (tag && !/^[«"“]/.test(tag)) tag = T('«{text}»', { text: tag });
    var poster = m.poster_path ? image(m.poster_path, 'w500') : '';

    var logos = [];
    var names = [];
    each((serial && m.networks && m.networks.length ? m.networks : m.production_companies) || [], function (c) {
      if (!c || !c.name) return;
      if (c.logo_path && logos.length < 4) logos.push('<img class="mxu-fabout__logo" src="' + esc(image(c.logo_path, 'w185')) + '" alt="' + esc(c.name) + '">');
      else if (names.length < 3) names.push(c.name);
    });
    var foot = logos.join('') + (names.length ? '<span class="mxu-fabout__names">' + esc(names.join(' · ')) + '</span>' : '');

    // a «selector»: ↓ goes into it and the page lifts it whole into view; a text that is cut opens whole (ftWhole)
    return '<div class="mxu-fabout selector' + (tag ? ' has-tag' : '') + '"><div class="mxu-fabout__main">' +
      (poster ? '<img class="mxu-fabout__poster" src="' + esc(poster) + '" alt="">' : '') +
      '<div class="mxu-fabout__body">' + (tag ? '<p class="mxu-fabout__tag">' + esc(tag) + '</p>' : '') +
      (m.overview ? '<p class="mxu-fabout__text">' + esc(m.overview) + '</p><p class="mxu-fabout__all">' +
        (pc ? T('Читать полностью') : '<b class="mxu-info__key">OK</b>' + T('читать полностью')) + '</p>' : '') +
      (crew.length ? '<div class="mxu-fabout__crew">' + crew.join('') + '</div>' : '') + '</div>' +
      '<div class="mxu-fabout__side">' + rate + (more.length ? '<div class="mxu-fabout__chips">' + more.join('') + '</div>' : '') +
      (facts.length ? '<div class="mxu-fabout__facts">' + facts.join('') + '</div>' : '') + '</div></div>' +
      (foot ? '<div class="mxu-fabout__foot">' + foot + '</div>' : '') + '</div>';
  }

  /** The plate shows the beginning of a long text: does this one go on? */
  function ftAboutCut(track) {
    var plate = track.querySelector('.mxu-fabout');
    var text = plate && plate.querySelector('.mxu-fabout__text');
    if (!text) return;
    var look = safe(function () { plate.classList.toggle('is-cut', text.scrollHeight > text.clientHeight + 4); });
    look();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(look);
  }

  /** The whole text in a window of its own (the remote scrolls it); closed, the keys are on the plate again and the page
   *  stays where it was (pressed with the mouse, the keys were still up on the buttons). */
  function ftWhole(ft, row) {
    if (!row.track.querySelector('.mxu-fabout.is-cut') || !Lampa.Modal || !window.$) return;
    var html = make('div', 'mxu-whole');
    html.textContent = ft.movie.overview;
    Lampa.Modal.open({
      title: ft.movie.title || ft.movie.name || '',
      html: window.$(html),
      size: 'medium',
      mask: true,
      onBack: function () {
        Lampa.Modal.close();
        Lampa.Controller.toggle('mxu_frow');
      }
    });
  }

  /** A row (or the tabs, or a computer's seasons) glides so the one in focus stays on screen (clear of the edges'
   *  fades: lead on the left, glide on the right). */
  function ftGlide(row, el) {
    var u = tvUnit();
    var view = row.box.clientWidth - (row.glide || 96) * u;
    var lead = (row.lead || 0) * u;
    var left = el.offsetLeft;
    var off = row.off;
    if (left - off < lead) off = left - lead;
    else if (left + el.offsetWidth - off > view) off = left + el.offsetWidth - view;
    var end = row.track.lastElementChild; // no empty place after the last one while others are past the left edge
    if (end) off = Math.min(off, end.offsetLeft + end.offsetWidth - view);
    off = Math.max(0, off);
    row.off = off;
    row.track.style.transform = off ? 'translate3d(' + (-off) + 'px,0,0)' : '';
    if (row.edge) row.edge();
  }

  /** The seasons' strip: the edge with more seasons past it fades out. */
  function ftSeasonsEdge(sb) {
    var s = pcSpan({ box: sb.box, ft: sb });
    sb.box.classList.toggle('is-more-l', s.at > 2);
    sb.box.classList.toggle('is-more-r', s.at < s.max - 2);
  }

  /** Where a box stands on the page with the page in place (offsets: no transform counts). */
  function ftNatTop(ft, el) {
    var y = 0;
    while (el && el !== ft.page) {
      y += el.offsetTop;
      el = el.offsetParent;
    }
    return y;
  }

  /** The page slides only as far as the row in focus needs (row: a row; undefined: the tabs; null: the buttons, the
   *  page back in place): a little (the words above step back), else the tabs go up to the top and stay there, the
   *  title over them, the rows going on under them. The backdrop and its gradients slide with the page. */
  function ftScroll(ft, row, top) {
    if (!ft.tabsEl) return;
    var u = tvUnit();
    var page = ft.page.getBoundingClientRect().top;
    var stick = ftStick(ft);
    var shift = ft.lift || 0;
    if (row === null) shift = 0;
    else if (!row) shift = top ? Math.min(shift, stick) : ft.docked ? shift : 0;
    else {
      var y = page + ftNatTop(ft, row.el);
      // the row whole: its bottom over the bottom edge, its top under the tabs once they stay at the top (before
      // that the tabs are on screen above it); a row taller than the room shows its top
      var lo = y + row.el.offsetHeight - (window.innerHeight - 40 * u);
      var hi = Math.max(stick, y - ftStickTop() - (64 + 32) * u);
      if (shift < lo) shift = lo;
      if (shift > hi) shift = hi;
      // no page half slid away: a row that needs more than a little goes up with the tabs to the top (on a computer
      // not past the page's end: what is under a short tab would be empty)
      if (shift > (ft.own ? 130 : 80) * u && shift < stick) shift = pc ? Math.min(stick, Math.max(shift, ftMaxLift(ft))) : stick;
    }
    ftLift(ft, shift);
  }

  /** Where the tabs stay at the top, px: under the computer's top bar, else the canvas's line. */
  function ftStickTop() {
    var bar = desk && document.querySelector('.mvx-top');
    return bar ? bar.offsetHeight + 6 : FT_STICK * tvUnit();
  }

  /** The slide at which the tabs' line reaches its place at the top. */
  function ftStick(ft) {
    return Math.max(0, ft.page.getBoundingClientRect().top + ftNatTop(ft, ft.tabsBar.track) - ftStickTop());
  }

  /** The page slid up by shift px; past the tabs they stay at the top (the title over them), the rows go on under them. */
  function ftLift(ft, shift) {
    var content = ft.page.querySelector('.scroll__content');
    if (!content || !ft.tabsEl) return;
    var stick = ftStick(ft);
    shift = Math.max(0, Math.round(shift));
    var stuck = Math.max(0, Math.round(shift - stick));
    ft.lift = shift;
    ft.stuck = stuck;
    ft.docked = shift > 0 && shift >= stick - 1;
    var tr = shift ? 'translate3d(0,' + (-shift) + 'px,0)' : '';
    content.style.transform = tr;
    // the backdrop and its gradients slide with the page: their own transforms (only they restyle)
    var kids = ft.page.children;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i] === ft.shade || kids[i].classList.contains('full-start__background')) kids[i].style.transform = tr;
    }
    ft.tabsEl.style.transform = stuck ? 'translate3d(0,' + stuck + 'px,0)' : '';
    ft.page.classList.toggle('mxu-ft-lifted', shift > 0);
    ft.page.classList.toggle('mxu-ft-stuck', ft.docked);
    // the computer's top bar turns to glass over the words that pass under it, as on every other page
    if (desk && activeFt() === ft) deskScrolled(shift);
  }

  /** How far the page can slide: the chosen tab's last row whole over the bottom edge. */
  function ftMaxLift(ft) {
    if (!ft.low) return 0;
    var bottom = ft.page.getBoundingClientRect().top + ftNatTop(ft, ft.low) + ft.low.offsetHeight;
    return Math.max(0, Math.round(bottom - (window.innerHeight - 48 * tvUnit())));
  }

  /** The page slid by px (PageUp, PageDown, a finger), no further than its ends. */
  function ftBy(ft, dy) {
    var at = ft.lift || 0;
    var to = dy > 0 ? Math.max(at, Math.min(ftMaxLift(ft), at + dy)) : Math.max(0, at + dy);
    if (to !== at) ftLift(ft, to);
  }

  /** The computer's wheel: a notch is the page's next block, as on Lampa's own title page: the tabs at the top, then each
   *  row of the chosen tab under them; back up the same way. The slide is the keys' (300 ms). */
  function ftStep(ft, dir) {
    var max = ftMaxLift(ft);
    var stick = ftStick(ft);
    var stops = [0, Math.min(stick, max)];
    var page = ft.page.getBoundingClientRect().top;
    each(ft.rows, function (row) {
      var top = page + ftNatTop(ft, row.el) - ftStickTop() - 96 * tvUnit();
      if (top > stick && top < max) stops.push(top);
    });
    stops.push(max);
    ftBy(ft, stepTo(stops, ft.lift || 0, dir, window.innerHeight) - (ft.lift || 0));
  }

  /** The stop a step takes from `at`: the next one that way (one a few pixels off is where it stands already), not
   *  further than most of the window: what is taller goes by in parts. */
  function stepTo(stops, at, dir, view) {
    var to = null;
    each(stops, function (y) {
      if ((y - at) * dir > 24 && (to === null || (y - to) * dir < 0)) to = y;
    });
    if (to === null) return at;
    return Math.abs(to - at) > view * 0.85 ? at + dir * Math.round(view * 0.7) : to;
  }

  /** A finger on a laptop's screen: the page goes with it (no transition: .mxu-ft-hand), let go it slides on. */
  function ftHand(ft, dy, last) {
    ft.page.classList.toggle('mxu-ft-hand', !last);
    ftBy(ft, dy);
    clearTimeout(ft.handT);
    ft.handT = setTimeout(function () { ft.page.classList.remove('mxu-ft-hand'); }, 150);
  }

  /** A computer's window got another size: the page keeps the tabs at the top if they were there, else its slide. */
  function ftResize() {
    var ft = activeFt();
    if (!ft) return;
    ftBackFit(ft);
    ftWithin(ft.tabsBar);
    ftWithin(ft.seasonsBar);
    each(ft.rows, ftWithin);
    if (ft.seasonsBar) ftSeasonOn(ft);
    if (!ft.lift) return;
    ftLift(ft, ft.docked ? ftStick(ft) : Math.min(ft.lift, ftMaxLift(ft)));
  }

  /** A wider window: a row (the tabs, the seasons) slid aside goes back as far as there is room for it now. */
  function ftWithin(row) {
    if (!row || !row.off || !row.box || !row.track) return;
    var max = pcSpan({ box: row.box, ft: row }).max;
    if (row.off <= max) return;
    row.off = max;
    row.track.style.transform = max ? 'translate3d(' + (-max) + 'px,0,0)' : '';
    if (row.edge) row.edge();
  }

  function ftOpen(ft, row, i) {
    var it = row.list[i];
    if (!it) return;
    // back from what it opens, the remote comes to this card (a click of the mouse leaves the remote where it was)
    var k = ft.rows.indexOf(row);
    if (k >= 0) ft.prow = k;
    row.last = row.track.querySelector('.selector[data-i="' + i + '"]') || row.last;
    if (row.key === 'episodes') return ftEpisode(ft, it);
    if (row.key === 'about') return ftWhole(ft, row);
    if (it.id === ft.movie.id) return;
    ft.back = true;
    if (row.key === 'crew' || row.key === 'cast') {
      return Lampa.Activity.push({ url: '', title: it.name || '', component: 'actor', id: it.id, source: 'tmdb' });
    }
    if (!it.media_type) it.media_type = it.name && !it.title ? 'tv' : 'movie';
    openCard(it);
  }

  /** An episode: the remembered release plays it at once; otherwise Lampa's sources, for its season. */
  function ftEpisode(ft, ep) {
    if (ep.air_date && ago(ep.air_date) < 0) {
      try { Lampa.Noty.show(T('Серия выйдет {day}', { day: dayText(ep.air_date) })); } catch (e) { /* old Lampa */ }
      return;
    }
    ft.back = true;
    if (window.mx_watch && mx_watch.episode && mx_watch.episode(ft.movie, ep.season_number, ep.episode_number)) return;
    // «Автопоиск» (Modules/AutoSearch): the server finds a release with this episode and it plays at once
    if (window.mx_auto && mx_auto.episode && mx_auto.episode(ft.movie, ep.season_number, ep.episode_number)) return;
    var first = ft.link && ft.link.items && ft.link.items[0];
    if (first && typeof first.emit === 'function') return first.emit('watch', { season: ep.season_number });
    press(ft.start.querySelector('.button--play'));
  }

  var HELD_MS = 130; // keys closer than this are one key held down (a remote repeats it every 40-110 ms)

  /** The remote on the tabs (and the seasons after them) and in the chosen tab's rows: ← → along, ↓ ↑ between. On a TV
   *  the seasons are a line of their own between those two (ft.own; ft.inSeasons: the remote is there), and «Back» goes up
   *  to the page's buttons first, from there it leaves. */
  function ftControllers() {
    var C = Lampa.Controller;
    var at = function (list) {
      for (var i = 0; i < list.length; i++) if (list[i].classList.contains('focus')) return i;
      return -1;
    };
    var inSeasons = function (ft) { return !!ft.own && !!ft.inSeasons && ft.tab === 'episodes'; };
    var tabsOf = function (ft) { return qa(!ft.own ? '.mxu-ft-tab, .mxu-ft-season' : inSeasons(ft) ? '.mxu-ft-season' : '.mxu-ft-tab', ft.low); };
    var boxOf = function (ft) { return (inSeasons(ft) ? ft.seasonsBar : ft.tabsBar).box; };
    var leave = function () {
      var ft = tvBox && activeFt();
      if (!ft) return Lampa.Activity.backward();
      ft.down = ft.inSeasons = false;
      C.toggle('full_start'); // (the page slides back: onToggle)
    };
    // a held ← stops at the first one; the menu opens with a press of its own
    var stepAt = 0;
    var edgeLeft = function (stepped) {
      var held = Date.now() - stepAt < HELD_MS;
      if (stepped || held) stepAt = Date.now();
      if (!stepped && !held) C.toggle('menu');
    };
    var cardsOf = function (row) { return row ? qa('.selector', row.track) : []; };
    var firstRow = function (ft) {
      for (var k = 0; k < ft.rows.length; k++) if (cardsOf(ft.rows[k]).length) return k;
      return -1;
    };
    var nextRow = function (ft, k, step) {
      for (var j = k + step; j >= 0 && j < ft.rows.length; j += step) if (cardsOf(ft.rows[j]).length) return j;
      return -1;
    };
    // the cards under the remote have changed (a season was pressed with the mouse): a key only brings the focus back
    var lost = function (list, name) {
      if (at(list) >= 0) return false;
      C.toggle(name);
      return true;
    };
    var intoRow = function (ft, k) {
      var row = ft.rows[k];
      ftRest(row);
      var list = cardsOf(row);
      if (!list.length) return false;
      ft.prow = k;
      C.collectionSet(row.box);
      C.collectionFocus(row.last && row.track.contains(row.last) ? row.last : list[0], row.box);
      ftScroll(ft, row);
      return true;
    };
    C.add('mxu_ftabs', {
      toggle: function () {
        var ft = activeFt();
        if (!ft || !ft.low) {
          setTimeout(safe(function () { if (C.enabled().name === 'mxu_ftabs') C.toggle('full_start'); }), 0);
          return;
        }
        var box = boxOf(ft);
        var list = tabsOf(ft);
        C.collectionSet(box);
        var on = ft.last.tabs && box.contains(ft.last.tabs) ? ft.last.tabs : ft.low.querySelector('.mxu-ft-tab.is-on') || list[0];
        if (inSeasons(ft)) on = ft.low.querySelector('.mxu-ft-season.is-on') || list[0];
        if (on) C.collectionFocus(on, box);
        ftScroll(ft, inSeasons(ft) ? ft.rows[0] : undefined); // a season's episodes are in sight while one chooses it
      },
      left: function () {
        var ft = activeFt();
        if (!ft) return;
        var list = tabsOf(ft);
        if (lost(list, 'mxu_ftabs')) return;
        var i = at(list);
        if (i > 0) C.collectionFocus(list[i - 1], boxOf(ft));
        edgeLeft(i > 0);
      },
      right: function () {
        var ft = activeFt();
        if (!ft) return;
        var list = tabsOf(ft);
        if (lost(list, 'mxu_ftabs')) return;
        var i = at(list);
        if (i >= list.length - 1) return;
        var next = list[i + 1];
        // from the tabs into the seasons: to the one that is on the screen, not to the first of them
        if (next.classList.contains('mxu-ft-season') && !list[i].classList.contains('mxu-ft-season')) next = ft.low.querySelector('.mxu-ft-season.is-on') || next;
        C.collectionFocus(next, boxOf(ft));
      },
      up: function () {
        var ft = activeFt();
        if (ft) {
          ft.down = false;
          if (inSeasons(ft)) {
            ft.inSeasons = false;
            ft.last.tabs = null;
            return C.toggle('mxu_ftabs');
          }
          ft.last.tabs = ft.tabsBar.box.querySelector('.focus');
          ftScroll(ft, null);
        }
        C.toggle('full_start');
      },
      down: function () {
        var ft = activeFt();
        if (!ft || lost(tabsOf(ft), 'mxu_ftabs')) return;
        if (ft.own && ft.tab === 'episodes' && !ft.inSeasons) {
          ft.inSeasons = true;
          return C.toggle('mxu_ftabs');
        }
        ft.last.tabs = ft.tabsBar.box.querySelector('.focus');
        ftSeasonNow(ft); // its episodes, not those of the season before it
        var k = firstRow(ft);
        if (k >= 0) {
          ft.prow = k;
          C.toggle('mxu_frow');
        } else ft.down = true; // they are on their way: it goes down as they come (ftLand)
      },
      back: leave
    });
    C.add('mxu_frow', {
      toggle: function () {
        var ft = activeFt();
        var k = ft ? (cardsOf(ft.rows[ft.prow]).length ? ft.prow : firstRow(ft)) : -1;
        if (k < 0 || !intoRow(ft, k)) {
          setTimeout(safe(function () { if (C.enabled().name === 'mxu_frow') C.toggle(ft ? 'mxu_ftabs' : 'full_start'); }), 0);
        }
      },
      left: function () {
        var ft = activeFt();
        var row = ft && ft.rows[ft.prow];
        var list = cardsOf(row);
        if (lost(list, 'mxu_frow')) return;
        var i = at(list);
        if (i > 0) C.collectionFocus(list[i - 1], row.box);
        edgeLeft(i > 0);
      },
      right: function () {
        var ft = activeFt();
        var row = ft && ft.rows[ft.prow];
        var list = cardsOf(row);
        if (lost(list, 'mxu_frow')) return;
        var i = at(list);
        if (i < list.length - 1) C.collectionFocus(list[i + 1], row.box);
      },
      up: function () {
        var ft = activeFt();
        if (!ft || lost(cardsOf(ft.rows[ft.prow]), 'mxu_frow')) return;
        var k = nextRow(ft, ft.prow, -1);
        if (k >= 0) return intoRow(ft, k);
        ft.inSeasons = true; // (of the episodes only: inSeasons)
        C.toggle('mxu_ftabs');
      },
      down: function () {
        var ft = activeFt();
        if (!ft || lost(cardsOf(ft.rows[ft.prow]), 'mxu_frow')) return;
        var k = nextRow(ft, ft.prow, 1);
        if (k >= 0) intoRow(ft, k);
      },
      back: leave
    });
  }

  /** Back on a title page from what its row opened: the remote goes to the row again. */
  function onFtBack(e) {
    if (!e || e.type !== 'start' || e.component !== 'full') return;
    setTimeout(safe(function () {
      var ft = activeFt();
      if (!ft || !ft.back) return;
      ft.back = false;
      var name = Lampa.Controller.enabled().name;
      if (name === 'full_start' && ft.rows.length) Lampa.Controller.toggle('mxu_frow');
    }), 0);
  }

  // ------------------------------------------------------------------ search: genres under an empty query

  var genresBox = null;

  function searchGenres() {
    if (tv && !pc) return;
    var results = document.querySelector('.main-search .search .search__results');
    if (!results) return;
    var box = results.parentNode.querySelector('.mxu-genres');
    // a phone, a computer: the query decides (phone.css, pc.css show the genres and «Недавние» without one, the
    // results with one)
    var empty = phone || pc || !!results.querySelector('.search-looking, .search-history-empty') || !results.textContent.trim();
    if (!box && genresBox && !genresBox.querySelector('img:not(.is-loaded)')) { // Lampa builds its search anew each time: the pictures came in anew too
      box = genresBox;
      each(qa('.focus', box), function (el) { el.classList.remove('focus'); });
      results.parentNode.insertBefore(box, results.nextSibling);
    }
    if (!box) {
      box = genresBox = make('div', 'mxu-genres');
      box.innerHTML = '<h3 class="mxu-genres__title">' + T('Жанры') + '</h3><div class="mxu-genres__grid">' + tilesHtml(GENRES) + '</div>';
      box.addEventListener('click', safe(function (e) {
        var t = e.target.closest ? e.target.closest('.mxu-tile') : null;
        if (!t) return;
        var g = GENRES[+t.getAttribute('data-i')];
        if (window.MxBack) window.MxBack.leave();
        try { Lampa.Search.close(); } catch (x) { /* closed */ }
        if (window.MxMove && window.MxMove.on()) openGenre(g);
        else setTimeout(function () { openGenre(g); }, 50);
      }));
      results.parentNode.insertBefore(box, results.nextSibling);
      fillTiles(box, GENRES, 'genres');
    }
    box.style.display = empty ? '' : 'none';
  }

  /** A phone's search opens on the last words and the genres: the keyboard, which Lampa brings at once, hid half of
   *  them and shook the page. It comes when the field is touched, or by the tab pressed once more. */
  function searchQuiet() {
    var S = Lampa.Search;
    var open = S && S.open;
    if (!open || open.mxu) return;
    S.open = function () {
      var P = window.HTMLElement.prototype;
      var focus = P.focus;
      P.focus = function () {
        if (!this.classList.contains('simple-keyboard-input')) return focus.apply(this, arguments);
      };
      try {
        return open.apply(this, arguments);
      } finally {
        P.focus = focus;
      }
    };
    S.open.mxu = true;
    // and it goes as soon as the results are scrolled
    document.addEventListener('touchmove', function (e) {
      var el = document.activeElement;
      if (el && el.classList.contains('simple-keyboard-input') && e.target.closest && e.target.closest('.main-search .search__results, .main-search .mxu-genres')) el.blur();
    }, { passive: true });
  }

  /** The genres' pictures are here before the search is opened. */
  function genresAhead() {
    var net = navigator.connection || {};
    if (net.saveData || /(^|-)2g$/.test(net.effectiveType || '') || document.hidden || filmOn()) return;
    genreImages(GENRES, 'genres', function (paths) {
      each(GENRES, function (g) { if (paths[g.genre]) new Image().src = image(paths[g.genre], tablet ? 'w780' : 'w500'); });
    });
  }

  // ------------------------------------------------------------------ search: a query typed on the wrong layout

  // i18n-off: letters on the keys, not words
  var LAYOUT_LAT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
  var LAYOUT_CYR = 'йцукенгшщзхъфывапролджэячсмитьбюё';

  // the keys where a Ukrainian and a Belarusian layout differ from the Russian one
  var LAYOUT_OWN = { uk: { 'ы': 'і', 'э': 'є', 'ъ': 'ї', 'ё': '\'' }, be: { 'и': 'і', 'щ': 'ў', 'ъ': '\'' } };
  // i18n-on

  /** «ghbdtn» → «привет» (Latin letters only, a word or more of Cyrillic comes out), else ''. */
  function layoutFix(q) {
    var lang = window.MxT.lang();
    var own = LAYOUT_OWN[lang] || {};
    if (!/^(ru|uk|be)$/.test(lang)) return '';
    if (!/[a-z]/i.test(q) || /[а-яё]/i.test(q)) return '';
    var out = '';
    for (var i = 0; i < q.length; i++) {
      var ch = q.charAt(i);
      var low = ch.toLowerCase();
      var k = LAYOUT_LAT.indexOf(low);
      if (k < 0) {
        out += ch;
        continue;
      }
      var c = LAYOUT_CYR.charAt(k);
      c = own[c] || c;
      out += ch !== low ? c.toUpperCase() : c;
    }
    return /[а-яёіїєў]{3,}/i.test(out) ? out : '';
  }

  /** Nothing found for a Latin query that reads as Russian on the other layout: one press searches that. */
  function searchFix() {
    var s = document.querySelector('.main-search .search');
    var inp = s && s.querySelector('.simple-keyboard-input');
    var look = s && s.querySelector('.search__results .search-looking');
    var old = s && s.querySelector('.mxu-sfix');
    var fix = look && inp ? layoutFix(String(inp.value || '').trim()) : '';
    if (old && (!fix || old.getAttribute('data-q') !== fix || !look.contains(old))) {
      if (old.parentNode) old.parentNode.removeChild(old);
      old = null;
    }
    if (!fix || old) return;
    var b = make('div', 'mxu-sfix', '<span>' + T('Может быть, {word}?', { word: '<b></b>' }) + '</span>');
    b.querySelector('b').textContent = fix;
    b.setAttribute('data-q', fix);
    b.setAttribute('role', 'button');
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', safe(function (e) {
      pcStop(e);
      inp.value = fix;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      if (b.parentNode) b.parentNode.removeChild(b);
      try {
        inp.focus();
      } catch (er) { /* gone */ }
    }));
    look.appendChild(b);
  }

  // ------------------------------------------------------------------ search: the source that found something

  // The first tab is CUB, which finds no people: «Киану Ривз» there is «ничего не найдено» while TMDB has him. When the
  // first tab ends empty and another has results, that one opens, once a query (a tab picked after that stays).
  var searchAuto = { q: '', done: false, tab: null };

  function searchSwitch() {
    var s = document.querySelector('.main-search .search');
    var inp = s && s.querySelector('.simple-keyboard-input');
    if (!inp) return;
    var q = String(inp.value || '').replace(/\s+/g, ' ').trim();
    if (q !== searchAuto.q) {
      searchAuto.q = q;
      searchAuto.done = false;
    }
    if (!q || searchAuto.done) return;
    var tabs = qa('.search__sources .search-source', s);
    if (tabs.length < 2) return;
    var count = function (t) {
      var c = t.querySelector('.search-source__count');
      return c && !t.classList.contains('search-source--loading') ? parseInt(c.textContent, 10) : NaN;
    };
    // a tab this opened, still open: the next query that the first tab finds goes back there
    if (searchAuto.tab && searchAuto.tab.classList.contains('active') && document.contains(searchAuto.tab)) {
      if (count(tabs[0]) > 0) {
        searchAuto.done = true;
        searchAuto.tab = null;
        fire(tabs[0], 'hover:enter');
      }
      return;
    }
    searchAuto.tab = null;
    if (!tabs[0].classList.contains('active') || count(tabs[0]) !== 0) return;
    for (var i = 1; i < tabs.length; i++) {
      if (count(tabs[i]) > 0) {
        searchAuto.done = true;
        searchAuto.tab = tabs[i];
        fire(tabs[i], 'hover:enter');
        return;
      }
    }
  }

  // ------------------------------------------------------------------ a person's page

  // Lampa's person page: one row per «department» (Фильмы, Сериалы, Режиссёр…), each newest first, so an actor's page
  // opens on announced films without a poster and talk shows. Before Lampa builds the rows (its own data, reordered):
  // «Известен по» first (the most voted of what came out), a row has only what came out and has a poster, what is
  // to come goes to «Скоро», the person as themself (talk shows, news, award nights) to «Шоу и интервью».
  var personData = {};
  var PERSON_SELF = /^(?:self|himself|herself|themselves|сам|сама|сами|самі|себя|себе|сябе)(?![a-zа-яёіїєў])/i;
  var PERSON_SHOW_GENRES = [10763, 10764, 10767]; // news, reality, talk
  var PERSON_ROLE = {
    Acting: [T('Актёр'), T('Актриса')], Directing: [T('Режиссёр'), T('Режиссёр##женщина')], Writing: [T('Сценарист'), T('Сценаристка')],
    Production: [T('Продюсер'), T('Продюсер##женщина')], Sound: [T('Композитор'), T('Композитор##женщина')], Camera: [T('Оператор'), T('Оператор##женщина')],
    Editing: [T('Монтажёр'), T('Монтажёр##женщина')], Creator: [T('Автор'), T('Автор##женщина')], Art: [T('Художник'), T('Художница')]
  };
  // a credit in the person's main department (TMDB's «known_for_department»); crew credits keep TMDB's English «job»
  var PERSON_MAIN = {
    Acting: function (a) { return a.character != null; },
    Directing: function (a) { return a.job === 'Director'; },
    Writing: function (a) { return /writ|screenplay|story|novel|author/i.test(a.job || ''); },
    Production: function (a) { return /producer/i.test(a.job || ''); },
    Sound: function (a) { return /music|composer/i.test(a.job || ''); }
  };

  function personApi() {
    var api = Lampa.Api;
    if (!api || typeof api.person !== 'function' || api.person.mxu) return;
    var orig = api.person;
    var wrap = function (params, oncomplete, onerror) {
      return orig.call(this, params, function (data) {
        if (!(params && params.only_credits)) safe(personShape)(data);
        oncomplete(data);
      }, onerror);
    };
    wrap.mxu = true;
    api.person = wrap;
  }

  function personShape(data) {
    var p = data && data.person;
    var c = data && data.credits;
    if (!p || !p.id) return;
    personData[p.id] = p;
    if (!c || !c.knownFor || !c.knownFor.length) return;
    var today = new Date().toISOString().slice(0, 10);
    var dateOf = function (a) { return String(a.release_date || a.first_air_date || ''); };
    var keyOf = function (a) { return (a.media_type || (a.name ? 'tv' : 'movie')) + ':' + a.id; };
    var self = function (a) {
      if (PERSON_SELF.test(String(a.character || '').trim())) return true;
      var g = a.genre_ids || [];
      for (var i = 0; i < PERSON_SHOW_GENRES.length; i++) if (g.indexOf(PERSON_SHOW_GENRES[i]) >= 0) return true;
      return false;
    };
    var deps = [];
    var best = [];
    var later = [];
    var shows = [];
    var seen = {};
    each(c.knownFor, function (dep) {
      var keep = [];
      each(dep.credits || [], function (a) {
        var d = dateOf(a);
        var k = keyOf(a);
        if (!d || d > today) {
          if (a.poster_path && !seen['soon' + k]) {
            seen['soon' + k] = true;
            later.push(a);
          }
          return;
        }
        if (!a.poster_path) return;
        if (self(a)) {
          if (!seen['show' + k]) {
            seen['show' + k] = true;
            shows.push(a);
          }
          return;
        }
        keep.push(a);
        best.push(a);
      });
      if (keep.length) deps.push({ name: dep.name, credits: keep, vote_count: dep.vote_count });
    });
    // what the person is known for: an actor's roles, a director's films (not the ones they only produced)
    var main = PERSON_MAIN[p.known_for_department];
    var once = function (list) {
      var had = {};
      return list.filter(function (a) {
        var k = keyOf(a);
        if (had[k]) return false;
        had[k] = true;
        return true;
      });
    };
    if (main) {
      var mine = once(best.filter(main));
      best = mine.length >= 6 ? mine : once(best);
      var rest = Lampa.Lang.translate('settings_main_rest');
      var score = function (d) { return d.name === rest ? -1 : d.credits.filter(main).length / d.credits.length > 0.5 ? 1 : 0; };
      deps = deps.map(function (d, i) { return { d: d, i: i, s: score(d) }; }).sort(function (a, b) { return b.s - a.s || a.i - b.i; }).map(function (x) { return x.d; });
    } else best = once(best);
    best.sort(function (a, b) { return (b.vote_count || 0) - (a.vote_count || 0); });
    var out = [];
    best = best.slice(0, 12);
    // a short first row that has them all already (a director's 19 films) says it without a row of its own
    var first = deps[0] ? deps[0].credits.map(keyOf) : [];
    var told = first.length <= 24 && best.every(function (a) { return first.indexOf(keyOf(a)) >= 0; });
    if (best.length >= 6 && !told) out.push({ name: p.gender === 1 ? T('Известна по') : T('Известен по'), credits: best, vote_count: 0 });
    each(deps, function (d, i) {
      out.push(d);
      if (i === 1 && later.length) out.push({ name: T('Скоро'), credits: later, vote_count: 0 });
    });
    if (deps.length < 2 && later.length) out.push({ name: T('Скоро'), credits: later, vote_count: 0 });
    if (shows.length) out.push({ name: T('Шоу и интервью'), credits: shows, vote_count: 0 });
    if (out.length) c.knownFor = out;
  }

  function personRole(p) {
    var r = PERSON_ROLE[p.known_for_department];
    return r ? r[p.gender === 1 ? 1 : 0] : '';
  }

  function yearsOld(from, to) {
    var a = /^(\d{4})-(\d\d)-(\d\d)/.exec(from || '');
    var b = /^(\d{4})-(\d\d)-(\d\d)/.exec(to || new Date().toISOString());
    if (!a || !b) return -1;
    var y = +b[1] - +a[1];
    if (+b[2] < +a[2] || (+b[2] === +a[2] && +b[3] < +a[3])) y--;
    return y;
  }

  /** «62 года · родился 2 сентября 1964 · Beirut, Lebanon»; «2 сентября 1934 — 1 мая 2020 (85 лет)». */
  function personFacts(p) {
    var out = [];
    var born = fullDayText(p.birthday);
    var died = fullDayText(p.deathday);
    var age = yearsOld(p.birthday, p.deathday);
    var years = age >= 0 ? Tn(age, '{n} год|{n} года|{n} лет') : '';
    if (born && died) out.push(born + ' — ' + died + (years ? ' (' + years + ')' : ''));
    else if (born) {
      if (years) out.push(years);
      out.push(T(p.gender === 1 ? 'родилась {day}' : p.gender === 2 ? 'родился {day}' : 'дата рождения: {day}', { day: born }));
    }
    if (p.place_of_birth) out.push(String(p.place_of_birth).trim());
    return out.join(' · ');
  }

  var FILMS_ICON = '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5"/>';

  /** The page in the app's look (a TV, a computer): what the person does, the facts in words, a few lines of the
   *  biography, «Биография» for all of it (Lampa's window); «Известен по» without Lampa's count. */
  function personPage() {
    var body = activeBody();
    if (!body) return;
    each(qa('.items-line__title', body), function (t) {
      var m = /^(.+) \(\d+\)$/.exec(t.textContent.trim());
      if (m && (m[1] === T('Известен по') || m[1] === T('Известна по'))) t.textContent = m[1];
    });
    if (!tv) return;
    var head = body.querySelector('.person-start');
    if (!head || head.getAttribute('data-mxu')) return;
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    var p = personData[a.id];
    var left = head.querySelector('.person-start__left');
    var name = head.querySelector('.person-start__name');
    if (!p || !left || !name) return;
    head.setAttribute('data-mxu', '1');
    head.classList.add('mxu-person');
    var role = personRole(p);
    if (role) left.insertBefore(make('div', 'mxu-person__role', esc(role)), left.firstChild);
    var facts = personFacts(p);
    if (facts) name.parentNode.insertBefore(make('div', 'mxu-person__facts', esc(facts)), name.nextSibling);
    // TMDB's Russian texts may start with an emoji or a dash
    var bio = String(p.biography || '').replace(/\s+/g, ' ').trim().replace(/^[^A-Za-z\u0400-\u04FF0-9«"(]+/, '');
    var bottom = head.querySelector('.person-start__bottom');
    if (bio) left.insertBefore(make('div', 'mxu-person__bio', esc(bio)), bottom);
    var info = head.querySelector('.button--info');
    if (!info) return;
    info.classList.add('mxu-pbtn');
    if (bio) {
      if (!info.querySelector('span')) info.appendChild(make('span', '', T('Биография')));
      return;
    }
    // nobody has written it, and Lampa's page has no other button there: the remote had no place at the top of the page
    var films = make('div', 'full-start__button selector mxu-pbtn', rowSvg(FILMS_ICON) + '<span>' + T('Фильмография') + '</span>');
    info.classList.add('hide');
    info.classList.remove('focus');
    info.parentNode.insertBefore(films, info);
    onEnter(films, safe(function () { Lampa.Controller.move('down'); }));
    var line = (Lampa.Controller.enabled() || {}).controller;
    if (tvBox && line && line.link && line.link.render && line.link.render(true).contains(films)) Lampa.Controller.toggle('items_line');
  }

  // ------------------------------------------------------------------ search on a phone: «Недавние», the query

  var SEARCH_HINT = T('Фильмы, сериалы, актёры');

  /** Something to look for (ahead.js asks from two letters on): with one letter the genres stay. */
  function isQuery(text) {
    return String(text || '').replace(/\s/g, '').length > 1;
  }

  function searchPage() {
    var s = document.querySelector('.main-search .search');
    if (!s) return;
    var inp = s.querySelector('.simple-keyboard-input');
    if (inp) {
      if (inp.getAttribute('placeholder') !== SEARCH_HINT) inp.setAttribute('placeholder', SEARCH_HINT);
      if (!inp.__mxu) {
        inp.__mxu = true;
        inp.setAttribute('enterkeyhint', 'search');
        inp.addEventListener('input', safe(function () { bodyClass('mxu-sq', isQuery(inp.value)); }));
      }
    }
    bodyClass('mxu-sq', !!inp && isQuery(inp.value));
    var hist = s.querySelector('.search__history');
    if (!hist) return;
    var keys = hist.querySelectorAll('.search-history-key').length;
    var log = Lampa.Account && Lampa.Account.SearchHistory; // Lampa 3.5.5: a list for each profile
    hist.classList.toggle('mxu-empty', !keys);
    hist.classList.toggle('mxu-all', !log || log.get().length <= keys); // Lampa's button of the whole list has nothing to add
    var head = s.querySelector('.mxu-sechead');
    if (!head) {
      head = make('div', 'mxu-sechead', '<h3 class="mxu-sechead__title">' + T('Недавние') + '</h3>' +
        '<button type="button" class="mxu-sechead__btn">' + T('Очистить') + '</button>');
      head.querySelector('button').addEventListener('click', safe(function () {
        try {
          if (log) each(log.get().slice(), function (q) { log.remove(q); });
          else Lampa.Storage.set('search_history', []);
        } catch (e) { /* storage */ }
        each(qa('.main-search .search-history-key, .main-search .search-history-list'), function (k) { k.parentNode.removeChild(k); });
        searchPage();
      }));
      hist.parentNode.insertBefore(head, hist);
    }
    if (head.hidden !== !keys) head.hidden = !keys;
  }

  // ------------------------------------------------------------------ «Ещё» on a phone: the canvas's settings

  var settingsAt = '';   // the open settings page: 'main', a folder's component, '' when closed
  var folderStack = [];  // the folders opened from the root, for the back link's words
  var folderNames = {};  // component → Lampa's name of the folder, read at the root
  var picked = { name: '', descr: '', at: 0 }; // the param tapped last: the sheet's title and line

  function settingsBox() {
    return document.querySelector('.settings');
  }

  function appVersion() {
    try {
      if (window.MovixioNative && typeof MovixioNative.info === 'function') {
        var info = MovixioNative.info();
        if (typeof info === 'string') info = JSON.parse(info);
        return (info && info.version) || '';
      }
    } catch (e) { /* not the app */ }
    return '';
  }

  /** The value a root row shows: only what is known for sure without opening the folder. */
  function rowValue(c) {
    try {
      if (c === 'interface') return (Lampa.Lang.codes && Lampa.Lang.codes()[window.MxT.lang()]) || '';
      if (c === 'plugins') {
        var list = Lampa.Storage.get('plugins', '[]');
        return list && list.length ? String(list.length) : '';
      }
      if (c === 'parser') return Lampa.Storage.field('parser_use') ? '' : T('Выкл.');
      // player-ui's «Интерфейс плеера» (new where it is untouched; a TV keeps Lampa's until tried)
      if (c === 'player' && window.lampac_player_ui) return Lampa.Storage.get('lampac_player_ui', 'new') === 'classic' ? T('Классический') : T('Новый');
    } catch (e) { /* storage */ }
    return '';
  }

  /** The sign-in and the app's install have places of their own, not among the sections. */
  function ownPlace(item, text) {
    return item.hasAttribute('data-mxd-install') || text === Lampa.Lang.translate('la_menu') || /^Вход$|^Скачивание на /.test(text);
  }

  function rowHtml(key, ico, name, val) {
    return '<button type="button" class="mxu-row" data-key="' + esc(key) + '">' +
      '<span class="mxu-row__ico">' + ico + '</span>' +
      '<span class="mxu-row__name">' + esc(name) + '</span>' +
      '<span class="mxu-row__val">' + esc(val || '') + '</span>' +
      '<span class="mxu-row__chev" aria-hidden="true"></span></button>';
  }

  function groupHtml(title, rows) {
    return rows ? '<h2 class="mxu-gtitle">' + esc(title) + '</h2><div class="mxu-group">' + rows + '</div>' : '';
  }

  function loggedIn() {
    try {
      return !!(Lampa.Storage.get('account_email', '') || Lampa.Storage.get('la_token', ''));
    } catch (e) {
      return false;
    }
  }

  /** The root of «Ещё»: the title, a search over the rows, the profile, the settings' folders in the canvas's groups,
   *  Lampa's sections that have no tab (before «Прочее»). Lampa's folders stay (hidden): a row presses its folder. */
  function buildMore(scroll) {
    var root = scroll && scroll[0] ? scroll[0] : scroll;
    if (!root || !root.querySelector) return;
    var folders = qa('.settings-folder', root);
    if (!folders.length) return;
    var holder = folders[0].parentNode;
    var old = holder.querySelector('.mxu-more');
    if (old) old.parentNode.removeChild(old);

    var byKey = {};
    each(folders, function (f) {
      var c = f.getAttribute('data-component') || '';
      var n = f.querySelector('.settings-folder__name');
      folderNames[c] = n ? n.textContent.trim() : c;
      byKey[c] = f;
    });

    var html = '<h1 class="mxu-more__title">' + T('Настройки') + '</h1>' +
      '<label class="mxu-field">' + ICON.search +
      '<input type="search" placeholder="' + T('Поиск по настройкам') + '" aria-label="' + T('Поиск по настройкам') + '" autocomplete="off" enterkeyhint="search"></label>';
    if (byKey.localaccount) {
      html += '<button type="button" class="mxu-profile" data-key="localaccount">' +
        '<span class="mxu-profile__ava">' + ICON.user + '</span>' +
        '<span class="mxu-profile__text"><span class="mxu-profile__name">' + esc(ROW_NAMES.localaccount) + '</span>' +
        '<span class="mxu-profile__sub">' + (loggedIn() ? T('Telegram · синхронизация') : T('Войти через Telegram')) + '</span></span>' +
        '<span class="mxu-row__chev" aria-hidden="true"></span></button>';
    }

    // Lampa's sections without a tab or a pill (a feed, the catalogue, history, other plugins' pages)
    var sections = [];
    var rows = '';
    each(qa('.menu .menu__item'), function (m) {
      var a = m.getAttribute('data-action') || '';
      var t = m.querySelector('.menu__text');
      var text = (t || m).textContent.trim();
      if (!text || MENU_SKIP.indexOf(a) >= 0 || ownPlace(m, text)) return;
      var ico = m.querySelector('.menu__ico');
      rows += rowHtml('menu:' + sections.length, ico ? ico.innerHTML : '', text, '');
      sections.push(m);
    });
    each(plugHeads(), function (h) {
      rows += rowHtml('menu:' + sections.length, h.icon, h.title, '');
      sections.push(h.el);
    });
    // after the canvas's groups, before «Прочее»: the first screen stays the canvas's settings
    var sectionsHtml = groupHtml(T('Разделы'), rows);

    var used = { localaccount: true };
    each(MORE_GROUPS, function (g, gi) {
      var last = gi === MORE_GROUPS.length - 1;
      var list = [];
      each(folders, function (f) {
        var c = f.getAttribute('data-component') || '';
        if (used[c] || (!last && g[1].indexOf(c) < 0)) return;
        used[c] = true;
        list.push(c);
      });
      // the canvas's order within the group, then the rest as Lampa has them
      if (!last) list.sort(function (a, b) { return g[1].indexOf(a) - g[1].indexOf(b); });
      rows = '';
      each(list, function (c) {
        var f = byKey[c];
        var ico = ROW_ICON[c];
        if (!ico) {
          var li = f.querySelector('.settings-folder__icon');
          ico = li ? li.innerHTML : '';
        }
        rows += rowHtml(c, ico, ROW_NAMES[c] || folderNames[c], rowValue(c));
      });
      if (last && document.querySelector('.menu .menu__item[data-action="about"]')) {
        rows += rowHtml('about', ROW_ICON.about, T('О приложении'), appVersion());
      }
      if (last) html += sectionsHtml;
      html += groupHtml(g[0], rows);
    });
    if (/^https?:$/.test(location.protocol)) html += '<p class="mxu-more__foot">' + T('Сервер:') + ' ' + esc(location.host) + '</p>';
    html += '<p class="mxu-more__none" hidden>' + T('Ничего не нашлось') + '</p>';

    var more = make('div', 'mxu-more', html);
    holder.insertBefore(more, holder.firstChild);
    filterMore(more, '');

    more.addEventListener('click', safe(function (e) {
      var t = e.target.closest ? e.target.closest('[data-key]') : null;
      if (!t || !more.contains(t)) return;
      var key = t.getAttribute('data-key');
      if (key.indexOf('menu:') === 0) {
        var m = sections[+key.slice(5)];
        if (window.MxMove && window.MxMove.on()) { // (all of it at once: «Ещё» goes, not the page under it)
          return window.MxMove.go('push', safe(function () { closeLayers(); sectionFor('more', m); }));
        }
        closeLayers();
        setTimeout(safe(function () { sectionFor('more', m); }), 0);
      } else if (key === 'about') {
        closeLayers();
        setTimeout(safe(function () { menu('about'); }), 0);
      } else {
        press(byKey[key]);
      }
    }));

    var input = more.querySelector('.mxu-field input');
    input.addEventListener('input', safe(function () { filterMore(more, input.value); }));
    // Lampa reads the keys for a remote (Backspace = back): typing here is not for it
    each(['keydown', 'keyup', 'keypress'], function (type) {
      input.addEventListener(type, function (e) { e.stopPropagation(); });
    });

    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(safe(function (est) {
        var mb = Math.round((est && est.usage ? est.usage : 0) / 1048576);
        var val = more.querySelector('.mxu-row[data-key="data"] .mxu-row__val');
        if (val && mb > 0) val.textContent = T('{n} МБ', { n: mb });
      }), function () { /* no estimate */ });
    }
  }

  /** The rows that match the query; a group with none hides with its title; the profile hides while typing. */
  function filterMore(more, q) {
    q = String(q || '').trim().toLowerCase();
    var any = false;
    each(qa('.mxu-group', more), function (g) {
      var shown = 0;
      each(qa('.mxu-row', g), function (r) {
        var ok = !q || (r.textContent || '').toLowerCase().indexOf(q) >= 0;
        r.hidden = !ok;
        r.classList.toggle('is-first', ok && shown === 0);
        if (ok) shown++;
      });
      g.hidden = !shown;
      var title = g.previousElementSibling;
      if (title && title.classList.contains('mxu-gtitle')) title.hidden = !shown;
      if (shown) any = true;
    });
    each(qa('.mxu-profile, .mxu-more__foot', more), function (x) { x.hidden = !!q; });
    var none = more.querySelector('.mxu-more__none');
    if (none) none.hidden = any;
  }

  function folderTitle(c) {
    return ROW_NAMES[c] || folderNames[c] || '';
  }

  /** A folder: the canvas's header (a back link, the title in the middle) and its params in cards. */
  function decorateFolder(name, scroll) {
    var box = settingsBox();
    if (!box) return;
    var at = folderStack.indexOf(name);
    if (at >= 0) folderStack = folderStack.slice(0, at + 1);
    else folderStack.push(name);
    var head = box.querySelector('.settings__head');
    if (head) {
      each(qa('.mxu-sethead__back, .mxu-sethead__title', head), function (x) { x.parentNode.removeChild(x); });
      var prev = folderStack.length > 1 ? folderTitle(folderStack[folderStack.length - 2]) : '';
      var back = make('button', 'mxu-sethead__back', ICON.back + '<span>' + esc(prev || T('Настройки')) + '</span>');
      back.type = 'button';
      back.addEventListener('click', safe(function () { Lampa.Controller.back(); }));
      head.insertBefore(back, head.firstChild);
      var title = folderTitle(name);
      if (title) head.appendChild(make('h2', 'mxu-sethead__title', esc(title)));
    }
    var root = scroll && scroll[0] ? scroll[0] : scroll;
    if (root && root.querySelector) watchParams(root);
  }

  var paramsObserver = null;

  /** The cards: the params between two group titles are one card; a switch shows a yes/no param's state. Lampa
   *  shows and hides params as others change (subtitles on → their options): the cards follow. */
  function markParams(root) {
    var run = [];
    var titled = false;
    function flush() {
      each(run, function (p, k) {
        p.classList.toggle('mxu-first', k === 0);
        p.classList.toggle('mxu-last', k === run.length - 1);
        p.classList.toggle('mxu-gap', k === 0 && !titled);
      });
      run = [];
      titled = false;
    }
    each(qa('.settings-param, .settings-param-title', root), function (el) {
      if (!el.getClientRects().length) return;
      if (el.classList.contains('settings-param-title')) {
        flush();
        titled = true;
        return;
      }
      run.push(el);
      // a field of a plugin nobody filled in yet
      var val = el.querySelector('.settings-param__value');
      if (val && val.textContent.trim() === 'undefined') val.textContent = T('Не указано');
      if (el.getAttribute('data-type') === 'toggle') {
        var v = el.querySelector('.settings-param__value');
        var said = v ? (v.textContent || '').trim() : '';
        var on = said && (said === Lampa.Lang.translate('settings_param_yes') || /^(да|вкл|yes|on|true)/i.test(said)) ? '1' : '0';
        if (el.getAttribute('data-mxu-on') !== on) el.setAttribute('data-mxu-on', on);
        el.classList.toggle('mxu-one', !el.querySelector('.settings-param__descr'));
      }
    });
    flush();
  }

  function watchParams(root) {
    if (paramsObserver) paramsObserver.disconnect();
    markParams(root);
    if (!window.MutationObserver) return;
    var queued = false;
    paramsObserver = new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(safe(function () {
        queued = false;
        if (document.body.contains(root)) markParams(root);
      }), 30);
    });
    paramsObserver.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }

  var moreAt = 0; // where the root of «Ещё» stood when one of its folders was opened

  /** Lampa's settings are a sheet that a quick swipe down closes. Ours fill the screen: the swipe is a way to the top. */
  function settingsStill(box, list) {
    if (box && !box.__mxuStill) {
      box.__mxuStill = true;
      box.addEventListener('touchmove', function (e) { e.stopPropagation(); }, { capture: true, passive: true });
    }
    if (list && !list.__mxuAt) {
      list.__mxuAt = true;
      list.addEventListener('scroll', function () {
        if (settingsAt === 'main' && list.isConnected) moreAt = list.scrollTop;
      }, { passive: true });
    }
  }

  function onSettings(e) {
    if (!phone || !e) return;
    var box = settingsBox();
    var from = settingsAt;
    settingsAt = e.name || '';
    if (settingsAt === 'main') {
      var root = e.body && e.body[0] ? e.body[0] : e.body;
      var at = from && from !== 'main' ? moreAt : 0;
      settingsStill(box, root);
      if (at) setTimeout(function () { root.scrollTop = at; }, 0);
      folderStack = [];
      if (paramsObserver) paramsObserver.disconnect();
      if (box) {
        box.classList.add('mxu-root');
        box.classList.remove('mxu-folder');
      }
      buildMore(e.body);
    } else {
      if (box) {
        box.classList.add('mxu-folder');
        box.classList.remove('mxu-root');
      }
      if (settingsAt === 'interface') {
        var page = e.body && e.body[0] ? e.body[0] : e.body;
        safe(lampaLook)(page.querySelector('.scroll__body > div') || page, tablet ? PHONE_LAMPA_LOOK : PHONE_LAMPA_LOOK.concat([SIZE_ROW]));
      }
      decorateFolder(settingsAt, e.body);
    }
    syncTabs();
  }

  // ------------------------------------------------------------------ the picker: a sheet with the param's name

  function rememberParam(e) {
    var p = e.target && e.target.closest ? e.target.closest('.settings-param') : null;
    if (!p) return;
    var n = p.querySelector('.settings-param__name');
    var d = p.querySelector('.settings-param__descr');
    picked = { name: n ? n.textContent.trim() : '', descr: d ? d.textContent.trim() : '', at: Date.now() };
  }

  /** Lampa's picker says «Выбрать»: the sheet of the canvas says what is picked, and how to close it. */
  function patchSelect() {
    if (!Lampa.Select || typeof Lampa.Select.show !== 'function' || Lampa.Select.__mxu) return;
    var show = Lampa.Select.show;
    Lampa.Select.__mxu = true;
    if (tv && Lampa.Select.listener) Lampa.Select.listener.follow('toggle', safe(panelHead));
    Lampa.Select.show = function (params) {
      // a remote has no finger: the param is the focused row
      if (tv && document.body.classList.contains('settings--open')) safe(rememberParam)({ target: document.querySelector('.settings .settings-param.focus') });
      var fresh = picked.name && Date.now() - picked.at < 2500;
      try {
        if ((phone || tv) && fresh && params && (!params.title || params.title === Lampa.Lang.translate('title_choice'))) {
          params.title = picked.name;
        }
      } catch (e) { /* a picker of its own */ }
      if (safe(leaving)(params)) return;
      safe(addStatuses)(params);
      if (tv) safe(cardMenu)(params);
      if (tv) safe(panelWaits)();
      var out = show.apply(this, arguments);
      if (phone || tv) safe(sheetHead)(fresh ? picked.descr : '');
      picked.name = '';
      return out;
    };
  }

  // ------------------------------------------------------------------ the bookmarks menu: the statuses

  // Lampa shows «Смотрю», «Просмотрено», «Запланировано»… only with a paid CUB account. Its lists are the same as the
  // bookmarks (kept here, carried between the devices by Sync), so the menu of a card and of a title page has them.
  var STATUSES = ['look', 'viewed', 'scheduled', 'continued', 'thrown'];
  var checkedCard = null; // the card the menu is about: Lampa looks its lists up right before the menu

  function watchCheck() {
    var F = Lampa.Favorite;
    if (!F || typeof F.check !== 'function' || F.check.mxu) return;
    var check = F.check;
    F.check = function (card) {
      checkedCard = card;
      return check.apply(this, arguments);
    };
    F.check.mxu = true;
  }

  function addStatuses(params) {
    var items = params && params.items;
    var card = checkedCard;
    if (!items || !items.length || !card || !card.id) return;
    var at = -1;
    var book = false;
    for (var i = 0; i < items.length; i++) {
      var list = items[i] && (items[i].where || items[i].type);
      if (!list) continue;
      if (STATUSES.indexOf(list) >= 0) return; // Lampa's own are there
      if (list === 'book' && items[i].checkbox) book = true;
      if (list === 'history' && items[i].checkbox) at = i;
    }
    if (!book || at < 0) return;
    var now = Lampa.Favorite.check(card) || {};
    var from = '';
    try { from = Lampa.Controller.enabled().name; } catch (e) { /* old Lampa */ }
    var add = [{ title: T('Статус'), separator: true }];
    each(STATUSES, function (m) {
      add.push({
        title: Lampa.Lang.translate('title_' + m),
        picked: !!now[m],
        mxu_status: m,
        onSelect: safe(function (a) {
          Lampa.Favorite.toggle(m, card);
          Lampa.Noty.show(now[m] ? T('Статус убран') : T('Статус: {name}', { name: a.title }));
          if (from) Lampa.Controller.toggle(from);
        })
      });
    });
    // the online plugin tells its own name in a card's menu; here it is what it does
    each(items, function (it) {
      if (it && it.title === 'Lampac' && it.onSelect) {
        it.title = T('Смотреть онлайн');
        it.subtitle = '';
      }
    });
    params.items = items.slice(0, at + 1).concat(add, items.slice(at + 1));
  }

  // ------------------------------------------------------------------ the right panel of a TV and a computer

  // the pictures of a card's menu, by the list the item keeps the card in
  var MENU_ICON = {
    play: '<path d="M7.5 4.6v14.8L19 12z"/>',
    book: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    like: '<path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 0-7 4.9 4.9 0 0 1 7 0l.4.4.4-.4a4.9 4.9 0 0 1 7 7z"/>',
    wath: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>',
    history: '<path d="M4 12a8 8 0 1 1 2.6 5.9"/><path d="M3.2 8.4 4 12l3.6-.9"/><path d="M12 8v4.3l2.8 1.6"/>',
    look: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    viewed: '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.6 2.6 5-5.4"/>',
    scheduled: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 9.8h16M8.5 3v4M15.5 3v4"/>',
    continued: '<circle cx="12" cy="12" r="8.5"/><path d="M8.2 12h.01M12 12h.01M15.8 12h.01" stroke-width="2.6"/>',
    thrown: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
    other: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'
  };

  /** The menu of a card and of a title's page: it is named after the title, every line has its picture. The pictures go
   *  through Lampa's own way of drawing a line, so they are there again when it comes back from a list over it. */
  function cardMenu(params) {
    var items = params && params.items;
    var card = checkedCard;
    if (!items || !card || !card.id) return;
    var ours = items.some(function (it) { return it && it.checkbox && (it.where || it.type) === 'book'; });
    if (!ours) return;
    if (!params.title || params.title === Lampa.Lang.translate('title_action')) params.title = card.title || card.name || params.title;
    params.mxu_card = card;
    each(items, function (it) {
      if (!it || it.separator || it.html || it.template || it.thumbnail || it.mxu_icon) return;
      it.mxu_icon = MENU_ICON[it.mxu_status || it.where || it.type] || MENU_ICON[it.title === T('Смотреть онлайн') ? 'play' : 'other'];
      var own = it.onDraw || params.onDraw;
      it.onDraw = function (item, el) {
        var ico = make('div', 'mxu-li__ico', railSvg(it.mxu_icon));
        item[0].classList.add('mxu-li');
        item[0].insertBefore(ico, item[0].firstChild);
        if (own) return own.apply(this, arguments);
      };
    });
  }

  /** The panel is painted before it moves. A weak TV needs 50–80 ms for the words and the pictures of a list, and the
   *  movement had begun by then: it started with a jump. For two frames the panel lies where it starts from, all but
   *  unseen (a layer of no opacity at all is not painted ahead), and only then it goes. */
  function panelWaits() {
    var box = document.querySelector('.selectbox');
    if (!box || layerOpen('selectbox--open')) return;
    box.classList.add('mxu-wait');
    var go = function () { box.classList.remove('mxu-wait'); };
    requestAnimationFrame(function () { requestAnimationFrame(go); });
    setTimeout(go, 400); // no frames in a hidden tab
  }

  /** What the remote was on stays lit under the panel. Lampa puts it out and lights it again when the panel goes, and a
   *  card that grows and shrinks is a layer of its own for that while: its whole row was painted twice on the way in and
   *  twice on the way out, right under the movement. The classes change within one breath now, so nothing is painted. */
  function keepLight() {
    var C = Lampa.Controller;
    var toggle = C.toggle;
    var kept = [];
    var drop = function (which) {
      kept = kept.filter(function (el) {
        if (which && !el.closest(which)) return true;
        el.classList.remove('focus');
        return false;
      });
    };
    C.toggle = function (name) {
      var over = name === 'select' || name === 'menu';
      try {
        if (over) {
          if (name === 'menu') drop('.wrap__left'); // back in the menu: it lights its own line
          each(qa(name === 'menu' ? '.card.focus' : '.focus'), function (el) {
            if (kept.indexOf(el) < 0 && !el.closest('.selectbox')) kept.push(el);
          });
        } else drop();
      } catch (e) { /* Lampa's own light */ }
      var out = toggle.apply(this, arguments);
      if (over) each(kept, function (el) { el.classList.add('focus'); });
      return out;
    };
  }

  /** What the panel is about, next to its name: the poster the page has already (nothing is loaded for it) and a line. */
  function panelHead(e) {
    var head = document.querySelector('.selectbox .selectbox__head');
    var card = e && e.active && e.active.mxu_card || null;
    if (!head || head.mxuCard === card) return;
    head.mxuCard = card;
    each(qa('.mxu-panel__pic, .mxu-panel__meta', head), function (x) { x.parentNode.removeChild(x); });
    head.classList.toggle('mxu-panel--card', !!card);
    head.classList.remove('mxu-panel--pic');
    if (!card) return;
    var serial = !!(card.name || card.original_name || card.first_air_date);
    var parts = [serial ? T('Сериал') : T('Фильм')];
    var year = String(card.release_date || card.first_air_date || '').slice(0, 4);
    if (/^\d{4}$/.test(year) && year !== '0000') parts.push(year);
    var vote = +card.vote_average;
    if (vote > 0) parts.push('★ ' + vote.toFixed(1));
    head.appendChild(make('div', 'mxu-panel__meta', esc(parts.join(' · '))));
    var name = String(card.poster_path || card.poster || card.img || '').split('/').pop();
    var there = name && qa('.activity--active img').filter(function (x) { return x.naturalWidth && x.src.indexOf(name) > 0; })[0];
    if (!there) return;
    var pic = make('div', 'mxu-panel__pic');
    var img = make('img');
    img.alt = '';
    img.src = there.currentSrc || there.src;
    pic.appendChild(img);
    head.insertBefore(pic, head.firstChild);
    head.classList.add('mxu-panel--pic');
  }

  // ------------------------------------------------------------------ «Скрывать просмотренное»

  function hideWatched() {
    try {
      return Lampa.Storage.field('mxu_hide_watched') === true;
    } catch (e) {
      return false;
    }
  }

  /** Marked «Просмотрено», or a film seen to its end (a series has no end to tell: its status says it). */
  function seenCard(c) {
    if (!c || !c.id || !(c.title || c.name) || c.results || c.profile_path || c.known_for) return false;
    try {
      if ((Lampa.Favorite.check(c) || {}).viewed) return true;
      return !c.original_name && !!c.original_title && +Lampa.Timeline.watched(c) >= 90;
    } catch (e) {
      return false;
    }
  }

  function unseen(list) {
    var left = (list || []).filter(function (c) { return !seenCard(c); });
    return left.length ? left : list; // all seen: an empty row tells nothing
  }

  function unseenRows(data) {
    if (!hideWatched() || !data || !data.length) return data;
    var own = continueTitles().concat([TOP_TITLE]); // the person's own rows; the numbered ten
    each(data, function (line) {
      if (line && line.results && line.results.length && own.indexOf(line.title) < 0) line.results = unseen(line.results);
    });
    return data;
  }

  /** The rows of the main page and the sections, and the lists they open: Lampa's loaders with the seen ones out. */
  function hideWatchedApi() {
    var api = Lampa.Api;
    if (!api || (api.main && api.main.mxuSeen)) return;
    each(['main', 'category'], function (name) {
      var orig = api[name];
      if (typeof orig !== 'function') return;
      var rows = function (cb) {
        return typeof cb === 'function' ? function (data) {
          arguments[0] = safe(unseenRows)(data) || data;
          return cb.apply(this, arguments);
        } : cb;
      };
      api[name] = function (params, ok, fail) {
        var next = orig.call(api, params, rows(ok), fail);
        return typeof next === 'function' ? function (more, stop) { return next(rows(more), stop); } : next;
      };
      extend(api[name], orig);
      api[name].mxuSeen = true;
    });
    var list = api.list;
    if (typeof list === 'function') {
      api.list = function (params, ok, fail) {
        return list.call(api, params, function (json) {
          if (hideWatched() && json && json.results) json.results = unseen(json.results);
          return ok.apply(this, arguments);
        }, fail);
      };
    }
  }

  /** «Цвет фильма» (air.js); a TV left without its effects («Облегчённый вид») has none. */
  function airParam() {
    var api = Lampa.SettingsApi;
    if (!api || typeof api.addParam !== 'function' || !window.MxAir) return;
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_air', type: 'select', values: { bright: T('Ярко'), mid: T('Средне'), soft: T('Слабо'), off: T('Выключено') }, 'default': 'bright' },
      field: { name: T('Цвет фильма'), description: T('Страница фильма или сериала окрашивается в цвета его кадра') },
      onRender: function (item) {
        if (desk) return; // (deskLookParams)
        setTimeout(safe(function () {
          var size = item.parent().find('[data-name="interface_size"]');
          if (!size.length) size = item.parent().find('.settings-param').first();
          if (size.length && size[0] !== item[0]) item.insertAfter(size.first());
        }), 0);
      },
      onChange: safe(function () { window.MxAir.changed(); })
    });
  }

  function hideWatchedParam() {
    var api = Lampa.SettingsApi;
    if (!api || typeof api.addParam !== 'function') return;
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_hide_watched', type: 'trigger', 'default': false },
      field: { name: T('Скрывать просмотренное'), description: T('На главной и в разделах не показывать то, что вы уже посмотрели. В «Моём» и в поиске всё остаётся') },
      // Lampa puts added settings last: this one belongs with the look of the pages, right after their size (a phone
      // has no size: after the language)
      onRender: function (item) {
        setTimeout(safe(function () {
          var size = item.parent().find('[data-name="interface_size"]');
          if (!size.length) size = item.parent().find('.settings-param').first();
          if (size.length && size[0] !== item[0]) item.insertAfter(size.first());
        }), 0);
      },
      onChange: function () {
        try { Lampa.Activity.refresh(true); } catch (e) { /* old Lampa: with the next page */ }
      }
    });
  }

  /** The sheet follows the finger that pulls it by its head, as the grip there promises: let go low enough, or with a
   *  flick, it closes; else it goes back up. */
  function sheetPull(head, box) {
    var from = null;
    var y = 0;
    var move = function (to, ms) {
      box.style.setProperty('transition', ms ? 'transform ' + ms + 'ms cubic-bezier(0.23, 1, 0.32, 1)' : 'none', 'important');
      box.style.setProperty('transform', 'translate3d(0, ' + to + ', 0)', 'important');
    };
    var done = function () {
      box.style.removeProperty('transition');
      box.style.removeProperty('transform');
    };
    head.addEventListener('touchstart', function (e) {
      from = e.touches.length === 1 ? { y: e.touches[0].clientY, t: Date.now() } : null;
      y = 0;
    }, { passive: true });
    head.addEventListener('touchmove', function (e) {
      if (!from) return;
      y = Math.max(0, e.touches[0].clientY - from.y);
      if (e.cancelable) e.preventDefault();
      move(y + 'px', 0);
    }, { passive: false });
    var end = safe(function () {
      if (!from) return;
      var quick = y > 24 && y / Math.max(1, Date.now() - from.t) > 0.5;
      from = null;
      if (!y) return;
      if (y < 90 && !quick) {
        move('0', 200);
        setTimeout(done, 210);
        return;
      }
      move('100%', 200);
      setTimeout(safe(function () {
        Lampa.Controller.back();
        done();
      }), 200);
    });
    head.addEventListener('touchend', end);
    head.addEventListener('touchcancel', end);
  }

  function sheetHead(descr) {
    var sb = document.querySelector('.selectbox');
    var head = sb && sb.querySelector('.selectbox__head');
    if (!head) return;
    if (phone && !head.querySelector('.mxu-sheet-x')) {
      var x = make('button', 'mxu-sheet-x', ICON.close);
      x.type = 'button';
      x.setAttribute('aria-label', T('Закрыть'));
      x.addEventListener('click', safe(function (e) {
        e.stopPropagation();
        Lampa.Select.close();
      }));
      head.appendChild(x);
      safe(sheetPull)(head, sb.querySelector('.selectbox__content'));
    }
    var old = sb.querySelector('.mxu-sheet-descr');
    if (old) old.parentNode.removeChild(old);
    if (descr) head.parentNode.insertBefore(make('p', 'mxu-sheet-descr', esc(descr)), head.nextSibling);
    var layer = sb.querySelector('.selectbox__layer');
    if (layer && !layer.__mxu) {
      layer.__mxu = true;
      layer.addEventListener('click', safe(function () {
        if (document.body.classList.contains('selectbox--open')) Lampa.Select.close();
      }));
    }
  }

  // ------------------------------------------------------------------ the phone's tab bar

  var TABS = [
    ['main', T('Главная'), '<path d="M4 10.4 12 4l8 6.4V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19z"/>'],
    ['search', T('Поиск'), '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'],
    ['downloads', T('Загрузки'), '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>'],
    ['mine', T('Моё'), '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-3.8-6 3.8v-16a1 1 0 0 1 1-1z"/>'],
    ['more', T('Ещё'), '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/>' +
      '<rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>']
  ];
  var MINE = ['bookmarks', 'favorite', 'watch_history'];
  var lastTab = 'main';
  var tabsBox = null; // our tabs, while the bar is ours

  function layerOpen(cls) {
    return document.body.classList.contains(cls);
  }

  /** The lit tab: «Ещё» over the settings, «Поиск» over the search, else the page's own tab or the one it came from. */
  function tabNow() {
    if (layerOpen('settings--open')) return 'more';
    if (layerOpen('search--open')) return 'search';
    var act = Lampa.Activity.active();
    var c = component();
    if (c === 'main') lastTab = 'main';
    else if (c === 'movixio_downloads') lastTab = 'downloads';
    else if (MINE.indexOf(c) >= 0) lastTab = 'mine';
    else if (act && act.activity) { // a page of no tab stays with the one it was opened from, after «Назад» as well
      if (window.MxBack && window.MxBack.searched(act)) act.activity.__mxuTab = 'search'; // «Назад» goes there
      if (act.activity.__mxuTab) lastTab = act.activity.__mxuTab;
      else act.activity.__mxuTab = lastTab;
    }
    return lastTab;
  }

  /** The tab of the open page pressed once more: the page goes to its top. */
  function pageTop() {
    var list = activeBody() && activeBody().querySelector('.scroll:not(.scroll--horizontal)');
    if (!list || !list.scrollTop) return;
    if (list.scrollTop > window.innerHeight * 4) list.scrollTop = window.innerHeight * 2; // it does not run past for seconds
    if (list.scrollTo && !reducedMotion()) list.scrollTo({ top: 0, behavior: 'smooth' });
    else list.scrollTop = 0;
  }

  function syncTabs() {
    if (!tabsBox) return;
    var now = tabNow();
    each(qa('.mxu-tab', tabsBox), function (b) {
      var on = b.getAttribute('data-tab') === now;
      b.classList.toggle('is-on', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  /** Opens one of Lampa's sections from a tab's page: that tab stays lit, in player-ui's bar as well (it asks
   *  window.MovixioTab while the section opens). */
  function sectionFor(tab, item) {
    lastTab = tab;
    window.MovixioTab = tab;
    press(item);
    window.MovixioTab = '';
    syncTabs();
  }

  /** What lies over the page (a picker, the settings, the search) closes before a tab opens its page. */
  function closeLayers() {
    for (var i = 0; i < 8 && (layerOpen('selectbox--open') || layerOpen('settings--open') || document.querySelector(PC_WINDOWS)); i++) {
      try { Lampa.Controller.back(); } catch (e) { break; }
    }
    if (layerOpen('search--open')) {
      try { Lampa.Search.close(); } catch (e) { /* closed */ }
    }
  }

  // The window «Вход через Telegram» (Modules/UserAccount asks the server every 3 s whether the bot has confirmed the
  // code). Closing it opened Lampa's menu, whatever it was opened from: on a phone the sheet «Меню» lay over the open
  // settings. It gives the screen back to what was under it; after the sign-in, to the page under the settings too.
  var LOGIN_ASK_MS = 3600; // one more question to the server fits in

  function loginWindow() {
    var modal = Lampa.Modal;
    if (!modal || !modal.open || modal.open.mxu) return;
    var orig = modal.open;
    var shut = modal.close;
    var last = null; // the window on the screen
    modal.open = function (params) {
      var status = params && params.html && params.html.find ? params.html.find('.tg-status') : null;
      if (status && status.length && params.onBack) last = loginFrom(params, status);
      return orig.apply(this, arguments);
    };
    modal.open.mxu = true;
    // closed and not by the person: the bot said yes (the page starts again in a second)
    modal.close = function () {
      var from = last;
      last = null;
      var out = shut.apply(this, arguments);
      if (from && !from.left) {
        setTimeout(safe(function () {
          if (!loggedIn()) return;
          if (from.was) Lampa.Controller.toggle(from.was);
          closeLayers();
        }), 0);
      }
      return out;
    };
  }

  function loginFrom(params, status) {
    var from = { was: (Lampa.Controller.enabled() || {}).name, left: false };
    var close = params.onBack;
    var backAt = 0; // from Telegram
    var asked = false;
    var seen = function () {
      if (document.hidden || from.left) return;
      if (!document.body.contains(status[0])) {
        document.removeEventListener('visibilitychange', seen);
        return;
      }
      backAt = Date.now();
      asked = false;
      status.text(T('Проверяем вход…'));
      setTimeout(function () {
        if (status.text() === T('Проверяем вход…')) status.text(T('Ожидание подтверждения…'));
      }, LOGIN_ASK_MS);
    };
    var leave = safe(function () {
      if (from.left || !document.body.contains(status[0])) return;
      from.left = true;
      document.removeEventListener('visibilitychange', seen);
      var C = Lampa.Controller;
      var toggle = C.toggle;
      C.toggle = function (name) {
        if (name !== 'menu') return toggle.apply(this, arguments);
        return from.was && (C.enabled() || {}).name !== from.was ? toggle.call(this, from.was) : undefined;
      };
      try {
        close();
      } finally {
        C.toggle = toggle;
      }
    });
    document.addEventListener('visibilitychange', seen);
    // back in a hurry from Telegram: the answer is on its way, closed now the sign-in would be lost; once more closes
    params.onBack = function () {
      var wait = backAt + LOGIN_ASK_MS - Date.now();
      if (wait <= 0 || asked) return leave();
      asked = true;
      setTimeout(leave, wait);
    };
    return from;
  }

  /** «Ещё»: the settings' root; from a folder, one step back to it. */
  function openMore() {
    if (layerOpen('search--open')) {
      try { Lampa.Search.close(); } catch (e) { /* closed */ }
    }
    if (layerOpen('selectbox--open')) {
      try { Lampa.Select.close(); } catch (e) { /* closed */ }
    }
    if (layerOpen('settings--open')) {
      if (settingsAt && settingsAt !== 'main') Lampa.Controller.back();
      return;
    }
    try {
      Lampa.Controller.toggle('settings');
    } catch (e) {
      menu('settings');
    }
    syncTabs();
  }

  function sheet(title, text) {
    var old = document.querySelector('.mxu-sheet');
    if (old) old.parentNode.removeChild(old);
    var el = make('div', 'mxu-sheet', '<div class="mxu-sheet__box" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="mxu-sheet__handle"></div><div class="mxu-sheet__head"><h2 class="mxu-sheet__title">' + esc(title) + '</h2>' +
      '<button type="button" class="mxu-sheet-x" aria-label="' + T('Закрыть') + '">' + ICON.close + '</button></div>' +
      '<p class="mxu-sheet__text">' + esc(text) + '</p></div>');
    el.addEventListener('click', function (e) {
      if (e.target === el || (e.target.closest && e.target.closest('.mxu-sheet-x'))) el.parentNode.removeChild(el);
    });
    document.body.appendChild(el);
  }

  /** «Загрузки»: player-ui's page where it runs; on an iPhone's Safari its way to add the app (a menu item). */
  function openDownloads() {
    if (typeof window.MovixioOpen === 'function') {
      lastTab = 'downloads';
      window.MovixioOpen('downloads');
      return;
    }
    var install = null;
    each(qa('.menu .menu__item'), function (m) {
      if (m.hasAttribute('data-mxd-install') || /^Скачивание на /.test((m.textContent || '').trim())) install = m;
    });
    if (install) press(install);
    else sheet(T('Загрузки'), tablet ? T('Скачивание фильмов и серий работает в приложении Movixio и в браузере планшета.') : T('Скачивание фильмов и серий работает в приложении Movixio и в браузере телефона.'));
  }

  /** A tab's page that is open under others comes back as it was left, what lay over it goes: Lampa built it anew on top
   *  of them each time. false: there is none (or it is the one on the screen). */
  function tabBack(tab) {
    if (!phone || !(window.MxMove && window.MxMove.on())) return false;
    var is = function (o) {
      if (tab === 'main') return o.component === 'main' && o.source === Lampa.Storage.field('source');
      // (the tab's own page, not a list of it: from a title one came to that, and had no way to the whole)
      return tab === 'mine' ? o.component === 'bookmarks' : tab === 'downloads' && o.component === 'movixio_downloads' && !o.group;
    };
    var all = Lampa.Activity.all();
    var i = all.length - 1;
    if (is(all[i])) return false;
    while (i >= 0 && !is(all[i])) i--;
    if (i < 0) return false;
    var el = all[i].activity && all[i].activity.render(true);
    if (tab === 'main' && el && el.querySelector('.empty') && !el.querySelector('.items-line')) return false; // it did not load: once more
    if (window.MxBack) window.MxBack.forget(all.slice(0, i + 1));
    var gone = all.splice(i + 1, all.length - i - 2); // the last one goes by Lampa's own «Back»
    Lampa.Activity.backward();
    setTimeout(safe(function () {
      each(gone, function (o) {
        if (o.activity) o.activity.destroy();
        Lampa.Listener.send('activity', { component: o.component, type: 'destroy', object: o });
      });
    }), 200);
    lastTab = tab;
    return true;
  }
  window.MxTabs = { back: function (tab) { try { return tabBack(tab); } catch (e) { return false; } } }; // for player-ui's bar

  function tabPress(tab) {
    if (tab === 'more') return openMore();
    if (tab === 'search' && layerOpen('search--open')) {
      var field = document.querySelector('.main-search .search .simple-keyboard-input');
      if (field) field.focus();
      return;
    }
    var under = layerOpen('selectbox--open') || layerOpen('settings--open') || layerOpen('search--open');
    closeLayers();
    if (tabBack(tab)) return syncTabs();
    if (tab === 'search') {
      try { Lampa.Search.open(); } catch (e) { /* older Lampa */ }
    } else if (tab === 'downloads') {
      openDownloads();
    } else if (tab === 'main') {
      lastTab = 'main';
      if (component() === 'main') {
        if (!under) pageTop();
      } else if (!menu('main')) {
        Lampa.Activity.push({ url: '', title: T('Главная'), component: 'main', source: Lampa.Storage.field('source'), page: 1 });
      }
    } else if (tab === 'mine') {
      lastTab = 'mine';
      if (MINE.indexOf(component()) >= 0) {
        if (!under) pageTop();
      } else if (!menu('favorite')) {
        Lampa.Activity.push({ url: '', title: T('Избранное'), component: 'bookmarks', page: 1 });
      }
    }
    syncTabs();
  }

  /** The tab bar in Lampa's bottom bar (Lampa's layout keeps the pages above it). player-ui makes its own where it
   *  runs its app shell, maybe a moment later: then its bar takes the place of ours, phone.css draws both alike. */
  function ensureTabs() {
    var bar = document.querySelector('.navigation-bar');
    if (!bar) return;
    if (bar.classList.contains('mx-tabbar')) {
      if (bar.classList.contains('mxu-tabbar')) bar.classList.remove('mxu-tabbar');
      tabsBox = null;
      return;
    }
    if (tabsBox && bar.contains(tabsBox)) return;
    var html = '';
    each(TABS, function (t) {
      html += '<button type="button" class="mxu-tab" data-tab="' + t[0] + '"><span class="mxu-tab__ico">' + rowSvg(t[2]) +
        '</span><span class="mxu-tab__label">' + t[1] + '</span></button>';
    });
    bar.innerHTML = '';
    tabsBox = make('nav', 'navigation-bar__body mxu-tabs', html);
    tabsBox.setAttribute('aria-label', T('Разделы'));
    tabsBox.addEventListener('click', safe(function (e) {
      var b = e.target.closest ? e.target.closest('.mxu-tab') : null;
      if (b) tabPress(b.getAttribute('data-tab'));
    }));
    bar.appendChild(tabsBox);
    bar.classList.add('mxu-tabbar');
    watchKeyboard(bar);
    syncTabs();
    try { Lampa.Layer.update(); } catch (e) { /* older Lampa */ }
  }

  /** A phone's browser shrinks the page under the keyboard: the bar steps aside instead of riding on top of it. */
  function watchKeyboard(bar) {
    if (bar.__mxuKb) return;
    bar.__mxuKb = true;
    function check() {
      bar.classList.toggle('mxu-kb', window.innerHeight < fullHeight() * 0.75);
    }
    window.addEventListener('resize', safe(check));
    check();
  }

  /** player-ui's bar: «Ещё» opens ours instead of Lampa's menu; its other tabs first close what lies over the page. */
  function onTabCapture(e) {
    var t = e.target && e.target.closest ? e.target.closest('.mxd-tab') : null;
    if (!t || !t.parentNode) return;
    var i = Array.prototype.indexOf.call(t.parentNode.children, t);
    if (i === 4) {
      e.stopPropagation();
      e.preventDefault();
      openMore();
      return;
    }
    if (!(i === 1 && layerOpen('search--open'))) closeLayers();
  }

  // ------------------------------------------------------------------ the page changed

  function pageClasses(c) {
    bodyClass('mxu-main', c === 'main');
    bodyClass('mxu-full', c === 'full');
    bodyClass('mxu-dltitle', phone && dlTitle());
    bodyClass('mxu-rows', rowsPage());
  }

  function updatePage() {
    var c = component();
    pageClasses(c);
    if (c === 'main' && !tv) heroBooks();
    if (activeBody()) activeBody().classList.toggle('mxu-marks-page', c === 'bookmarks');
    if (rowsPage()) {
      infoPanel();
      ensureTvHero();
    }
    var act = activeBody();
    var sc = act && act.querySelector('.scroll, .mxd-root');
    if (phone && !sc) bodyClass('mxu-named', false); // (the downloads draw themselves later: the last page's name stayed)
    bodyClass('mxu-scrolled', !!sc && (phone ? underHead(sc) : sc.scrollTop > 40));
    headName();
    scan();
  }

  var scanQueued = false;
  var searchTimer = 0;

  /** Lampa's own bar: the open section in the app's colour. */
  function navState() {
    if (tvBox) return; // it has none, and to look for it in the whole document costs a box 5–25 ms
    var cls = document.body.className;
    var on = /\bsettings--open\b/.test(cls) ? 'settings' : /\bsearch--open\b/.test(cls) ? 'search' : component() === 'main' ? 'main' : '';
    each(qa('.navigation-bar__item[data-action]'), function (it) {
      it.classList.toggle('mxu-on', it.getAttribute('data-action') === on);
    });
  }

  function scan() {
    scanQueued = false;
    markLines();
    rowsNone();
    if (tvBox && window.MxRows) window.MxRows.look();
    oldGrid();
    listHead();
    guestPage();
    if (component() === 'main') {
      ensureHero();
      ensureCollections();
    }
    var searching = document.body.classList.contains('search--open');
    if (searching && !searchTimer && (!tv || pc)) {
      searchGenres();
      if (phone || pc) searchPage();
      if (pc) searchFix();
      searchTimer = setInterval(safe(function () {
        if (!document.body.classList.contains('search--open')) {
          clearInterval(searchTimer);
          searchTimer = 0;
          bodyClass('mxu-sq', false);
          return;
        }
        searchGenres();
        if (phone || pc) searchPage();
        if (pc) searchFix();
        searchSwitch();
      }), 400);
    }
    if (searching) searchSwitch();
    if (component() === 'actor') personPage();
    if (component() === 'full') plugButtons();
    if (phone) {
      if (!layerOpen('settings--open')) settingsAt = '';
      ensureTabs();
      syncTabs();
    }
    if (desk) deskScan();
    navState();
    tabName();
  }

  function queueScan(list) {
    if (scanQueued) return;
    // a TV's rows moving on their stage (tvrows.js): nothing new on the page
    if (tvBox && list && list.length && !list.some(function (m) { return !m.target.closest || !m.target.closest('.mxu-stage'); })) return;
    scanQueued = true;
    (window.requestAnimationFrame || setTimeout)(safe(scan));
  }

  // ------------------------------------------------------------------ TV: the focused card on top of a rows page

  // The TV canvas's «Ряды»: the rows go under a panel that tells about the card in focus (kicker, title, meta, text,
  // what the remote does) over that title's backdrop. Lampa's own pages with rows: the main page and a section's.
  var TV_ROWS = ['main', 'category'];
  var GENRE = {
    28: T('боевик'), 12: T('приключения'), 16: T('мультфильм'), 35: T('комедия'), 80: T('криминал'), 99: T('документальный'),
    18: T('драма'), 10751: T('семейный'), 14: T('фэнтези'), 36: T('история'), 27: T('ужасы'), 10402: T('музыка'), 9648: T('детектив'),
    10749: T('мелодрама'), 878: T('фантастика'), 10770: T('телефильм'), 53: T('триллер'), 10752: T('военный'), 37: T('вестерн'),
    10759: T('боевик и приключения'), 10762: T('детский'), 10763: T('новости'), 10764: T('реалити-шоу'), 10765: T('НФ и фэнтези'),
    10766: T('мыльная опера'), 10767: T('ток-шоу'), 10768: T('война и политика')
  };
  var INFO_TEXT_MS = 90; // a held arrow key: the text follows without redrawing every card it passes
  var INFO_BG_MS = 280; // the backdrop is fetched for the card the focus stays on

  function rowsPage() {
    // a computer's own look has no panel over its rows: a hero on the main page, a preview on hover (desk.js)
    return tv && !desk && TV_ROWS.indexOf(component()) >= 0;
  }

  /** Nothing has come: Lampa's words and «Обновить» have the page to themselves (they stood below the screen, under
   *  the room of a panel that had nothing to tell about). */
  function rowsNone() {
    var act = activeBody();
    if (!act || !rowsPage()) return false;
    var none = !!act.querySelector('.empty') && !act.querySelector('.items-line');
    act.classList.toggle('mxu-rows-none', none);
    return none;
  }

  /** A TV: a page that is one list of cards (a row's «Ещё», a genre, a list of «Моё») says over them what it is. The name
   *  goes up with the first line of the list: Lampa lifts the card in focus to the top, and with a card of that line it is
   *  the name that is there. */
  function listHead() {
    if (!tv || desk) return;
    var a = Lampa.Activity.active() || {};
    var c = a.activity && a.activity.component;
    var act = activeBody();
    var grid = act && act.querySelector('.scroll__body > .mapping--grid');
    if (!grid || !c || !c.items || !c.scroll || c.__mxuHead) return;
    var name = pageName(a);
    if (!name) return;
    var head = c.__mxuHead = make('div', 'mxu-list-head');
    head.textContent = name;
    grid.parentNode.insertBefore(head, grid);
    act.classList.add('mxu-list-page');
    var update = c.scroll.update;
    c.scroll.update = function (el, center) {
      var node = el && el.jquery ? el[0] : el;
      var top = c.items[0] && c.items[0].render(true);
      if (top && node && node.parentNode === grid && top.parentNode === grid && node.offsetTop <= top.offsetTop + 4) return update.call(this, head, false);
      return update.call(this, el, center);
    };
  }

  // ------------------------------------------------------------------ a plugin's page

  // Lampa's own pages, each with its place in this look. Any other one is a plugin's, written for Lampa's screen: it
  // starts under the head, a list of it (Scroll.minus) ends with the window, its name is in the head. Here the head is
  // another one (a computer's top bar, a phone's, none on a TV), so the page gets the same from us: guestPage.
  var OWN_PAGES = ['main', 'full', 'category', 'category_full', 'actor', 'person', 'favorite', 'torrents', 'mytorrents', 'relise',
    'nocomponent', 'timetable', 'subscribes', 'company', 'feed', 'bookmarks', 'episodes', 'myperson', 'ai_facts',
    'ai_recommendations', 'discuss', 'recomend', 'watch_history', 'friend', 'player'];

  /** A catalogue by Lampa's old class (InteractionCategory, .category-full: a poster 12.75em wide, whatever the page's
   *  width): the columns of Lampa's present grid, so all of this look's rules for a grid are its rules too. */
  function oldGrid() {
    var act = activeBody();
    if (!act) return;
    each(act.querySelectorAll('.category-full:not(.mapping--grid)'), function (g) {
      var first = g.firstElementChild;
      if (!first || !first.classList.contains('card') || g.querySelector('.card--wide, .card--collection, .card--broad')) return;
      g.classList.add('mapping--grid', 'cols--6');
    });
  }

  /** A plugin's button beside «Смотреть». Lampa writes a button's name on it while it is in focus: under a mouse the row
   *  moved, and the next press fell past the button it was meant for. A computer keeps such a button round, its name is
   *  the hint. Some put theirs before «Смотреть»: it stands after ours then, and the remote stays where the page had it. */
  function plugged(b) {
    return b.classList.contains('mxu-plug') || !/(^|\s)(button--(play|book|options|reaction|subscribe|mx-\S*)|mxu-\S*|mxw-\S*)/.test(b.className);
  }

  function plugButtons() {
    var act = activeBody();
    each(act ? act.querySelectorAll('.full-start-new__buttons > .full-start__button:not(.mxu-plug)') : [], function (b) {
      if (!plugged(b)) return;
      b.classList.add('mxu-plug');
      var row = b.parentNode;
      var main = mainButton(row);
      if (main && (b.compareDocumentPosition(main) & 4)) {
        var lit = b.classList.contains('focus');
        row.insertBefore(b, row.querySelector('.mxu-ft-trailer, .button--book, .button--options'));
        if (lit) mainFirst(row);
      }
      if (!pc) return;
      var name = (b.textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
      if (name && !b.getAttribute('title')) b.setAttribute('title', name);
    });
  }

  /** «Смотреть» of a title's page, or «Продолжить» that stands for it. */
  function mainButton(row) {
    return row && row.querySelector('.button--mx-resume, .button--play:not(.mxw-hidden):not(.hide)');
  }

  var handAt = 0; // when a person moved the focus last: an arrow, a pointer
  each(['keydown', 'mousemove', 'mousedown', 'touchstart'], function (name) {
    window.addEventListener(name, function (e) {
      if (name !== 'keydown' || !e.keyCode || (e.keyCode >= 37 && e.keyCode <= 40)) handAt = Date.now();
    }, { capture: true, passive: true });
  });

  /** A plugin gave its own button the remote (some do, when the page opens and at each return to it): back to where it
   *  was, to «Смотреть» at first. false: a person led it there. */
  function mainFirst(row) {
    var act = activeBody();
    var page = act && act.querySelector('.mxu-ft-page');
    var ft = page && page.__mxuFt;
    if (!ft || !page.contains(row) || Date.now() - handAt < 300) return false;
    before(safe(function () {
      var main = ftButton(ft);
      if (!main || (Lampa.Controller.enabled() || {}).name !== 'full_start' || main.classList.contains('focus')) return;
      Lampa.Controller.collectionSet(ft.start);
      Lampa.Controller.collectionFocus(main, ft.start);
    }));
    return true;
  }

  /** When what runs now is through, before the screen is drawn. */
  function before(fn) {
    if (window.Promise) Promise.resolve().then(fn);
    else setTimeout(fn, 0);
  }

  /** One list from the page's top to its end: on a computer and a phone it goes under the glass of the head and has its
   *  room there already (desk.css, phone.css). */
  function oneList(page) {
    var only = page.children.length === 1 && page.firstElementChild;
    return !!only && only.classList.contains('scroll') && !only.classList.contains('scroll--horizontal');
  }

  /** How much lower than Lampa's own head a plugin's page begins (Lampa takes only its head off a list's height). */
  function guestRoom(act) {
    var body = act.querySelector('.activity__body');
    var head = document.querySelector('.head');
    var top = 0;
    for (var el = body; el; el = el.offsetParent) top += el.offsetTop; // not a rectangle: a page that slides in is on its way
    return Math.max(0, top - (head ? head.getBoundingClientRect().height : 0));
  }

  /** Lampa sizes a list by the window less its head less what the page gave as `mheight` (Scroll.minus). Ours is one
   *  more thing to take off, asked at every sizing, so a turned phone and a resized window are right too. */
  function guestLayer(el, act) {
    if (el.__mxuRoom) return false;
    el.__mxuRoom = true;
    var own = el.mheight;
    var box = {
      getBoundingClientRect: function () {
        var r = own && own.getBoundingClientRect ? own.getBoundingClientRect().height : 0;
        return { height: r + (act.classList.contains('mxu-guest') ? guestRoom(act) : 0) };
      }
    };
    try {
      Object.defineProperty(el, 'mheight', { configurable: true, get: function () { return box; }, set: function (v) { own = v; } });
    } catch (e) {
      return false;
    }
    return true;
  }

  function guestPage() {
    var act = activeBody();
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    if (!act || !a.component || OWN_PAGES.indexOf(a.component) >= 0) return;
    var body = act.querySelector('.activity__body');
    var page = body && body.firstElementChild;
    if (!page || !page.firstElementChild) return;
    var guest = !act.classList.contains('mxu-list-page') && !page.classList.contains('mxd-activity') && !body.querySelector('.explorer') &&
      !page.querySelector(':scope > .empty') && (tv && !desk || !oneList(page));
    var was = act.classList.contains('mxu-guest');
    act.classList.toggle('mxu-guest', guest);
    if (guest && tv && !desk) guestName(act, pageName(a));
    var fresh = guest !== was;
    if (guest) each(act.querySelectorAll('.layer--wheight'), function (el) { if (guestLayer(el, act)) fresh = true; });
    if (fresh) {
      // a computer's head of the page is drawn a moment later (the bundle): sized once more with it
      try { Lampa.Layer.update(act); } catch (e) { /* older Lampa */ }
      if (guest && desk) setTimeout(safe(function () { if (document.body.contains(act)) Lampa.Layer.update(act); }), 60);
    }
  }

  /** A TV has no head: the page's name stands over the page (a computer's is deskHeadHost, a phone's is in the head). */
  function guestName(act, name) {
    var el = act.querySelector(':scope > .mxu-guest-name');
    if (!el) {
      el = make('div', 'mxu-guest-name');
      act.insertBefore(el, act.firstChild);
    }
    if (el.textContent !== name) el.textContent = name;
  }

  /** The panel of the active rows page (it lives in the page, so Lampa's back keeps it with the page). */
  function infoPanel() {
    var act = activeBody();
    if (!act || !rowsPage()) return null;
    var body = act.querySelector('.activity__body');
    if (!body) return null;
    var el = body.querySelector('.mxu-info');
    if (!el) {
      el = make('div', 'mxu-info');
      el.setAttribute('aria-live', 'polite');
      // a computer's keyboard: Enter (held: the menu); its mouse needs no hints (pc.css shows them with the keys)
      var ok = pc ? 'Enter' : 'OK';
      el.innerHTML = '<div class="mxu-info__bg"><i></i><i></i></div>' +
        '<div class="mxu-info__text"><div class="mxu-info__kicker"></div><div class="mxu-info__title"></div>' +
        '<div class="mxu-info__meta"></div><div class="mxu-info__descr"></div>' +
        '<div class="mxu-info__hints"><span><b class="mxu-info__key">' + ok + '</b>' + T('открыть') + '</span>' +
        '<span><b class="mxu-info__key">' + ok + '</b>' + T('удерживайте — меню') + '</span></div></div>';
      body.insertBefore(el, body.firstChild);
      act.classList.add('mxu-rows-page');
    }
    return el;
  }

  /** Lampa paints the picture of the card in focus, blurred, over the whole screen and fades it in for 0.7 s. A page of
   *  rows and a title's page do not show it (tv.css): a box was busy with it after every key all the same. A phone and the
   *  computer's own look never do (movixio-ui.css, desk.css), and a title was 0.3 s late for it on a phone. */
  function quietBackground() {
    var B = Lampa.Background;
    each(['change', 'immediately'], function (name) {
      var own = B && B[name];
      if (typeof own !== 'function') return;
      B[name] = function () {
        if (!phone && !desk && !rowsPage() && component() !== 'full') return own.apply(this, arguments);
      };
    });
  }

  /** On Android window.innerWidth is not a plain number: the browser lays the whole page out before it answers (the size
   *  may hang on the page's zoom), and Lampa and we ask for it dozens of times while a page is built. A TV's window has
   *  one size: it is asked once, and again after a «resize». */
  function windowSize() {
    var m = /Chrome\/(\d+)/.exec(navigator.userAgent);
    if (!/Android/i.test(navigator.userAgent) || !m || +m[1] < 89) return; // before 89 our «resize» may come after Lampa's
    var kept = {};
    each(['innerWidth', 'innerHeight'], function (name) {
      var own = Object.getOwnPropertyDescriptor(window, name);
      if (!own || !own.get || !own.configurable) return;
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: true,
        get: function () {
          if (!kept[name]) kept[name] = own.get.call(window);
          return kept[name];
        },
        set: own.set
      });
    });
    window.addEventListener('resize', function () { kept = {}; }, true);
  }

  /** The first key turns the pointer off for the whole page (Lampa's HoverSwitcher puts a «*» rule into it), and all of
   *  the page was restyled in the middle of that key. On a TV with a remote it is off from the start; a pointer that
   *  moves turns it on, as before. */
  function keysFirst() {
    var e;
    try {
      e = new KeyboardEvent('keydown', { bubbles: true });
    } catch (x) {
      return;
    }
    document.dispatchEvent(e); // no key's code: nobody else does anything with it
  }

  /** Every time the remote goes from one part of the screen to another (the menu, a row, the buttons) Lampa sizes all of
   *  its lists again, and has the page laid out for that in the middle of the key: 30-40 ms on a box. Their sizes are
   *  the window's; while each list has one, it waits till the remote rests. */
  function quietLayer() {
    var L = Lampa.Layer;
    var C = Lampa.Controller;
    if (!L || typeof L.update !== 'function' || !C || typeof C.toggle !== 'function') return;
    var update = L.update;
    var toggle = C.toggle;
    var inside = 0;
    var timer = 0;
    var bare = function () {
      return qa('.layer--wheight, .layer--height, .layer--width').some(function (el) {
        var s = el.style;
        return el.classList.contains('layer--width') ? !s.width : !s.height;
      });
    };
    C.toggle = function () {
      inside++;
      try {
        return toggle.apply(this, arguments);
      } finally {
        inside--;
      }
    };
    L.update = function (where) {
      clearTimeout(timer);
      if (where || !inside || bare()) return update.apply(this, arguments);
      timer = setTimeout(safe(function () { update.call(L); }), 350);
    };
  }

  /** 15 s after the start Lampa's app takes every plugin once more, for a copy to start with while the server is away:
   *  a dozen files, two megabytes, through the app's bridge, in the first minute of the evening and in the middle of
   *  the keys (up to 150 ms each). A copy a day old does as well: one at a time, while the remote rests. */
  function quietPlugins() {
    var A = Lampa.Android;
    if (!A || typeof A.httpReq !== 'function') return;
    var ls = window.localStorage;
    var own = A.httpReq;
    var queue = [];
    var timer = 0;
    var key = Date.now();
    var kept = {};
    try { kept = JSON.parse(ls.getItem('mxu_plugins_at') || '{}') || {}; } catch (e) { /* none */ }
    document.addEventListener('keydown', function (e) { if (e.keyCode) key = Date.now(); }, true);
    var next = safe(function () {
      if (Date.now() - key < 20000 || document.hidden || document.body.classList.contains('player--viewing')) {
        timer = setTimeout(next, 10000);
        return;
      }
      var q = queue.shift();
      timer = queue.length ? setTimeout(next, 3000) : 0;
      if (!q) return;
      var call = q.args[1];
      var done = call && call.complite;
      if (done) {
        call.complite = function (text) {
          if (text && String(text).length > 100) {
            kept[q.name] = Date.now();
            ls.setItem('mxu_plugins_at', JSON.stringify(kept));
          }
          return done.apply(this, arguments);
        };
      }
      own.apply(A, q.args);
    });
    A.httpReq = function (params) {
      var url = params && params.url;
      if (typeof url !== 'string' || params.dataType !== 'text' || !/[?&]cache=true\b/.test(url)) return own.apply(this, arguments);
      var name = url.split('?')[0];
      if (Date.now() - (kept[name] || 0) < 24 * 3600 * 1000) return;
      queue.push({ name: name, args: arguments });
      if (!timer) timer = setTimeout(next, 10000);
    };
  }

  /** A catalogue grows by twenty cards at a time and Lampa keeps all of them: every frame of a TV's old browser goes
   *  through each piece of each card, seen or not. While the remote rests, the cards two rows away and further are left
   *  to the browser to skip (tv.css .mxu-far), each with its own height, so nothing moves. The rows around the focus
   *  stay whole: a skipped card is cut at its edge, the white ring would be too.
   *
   *  Lampa itself hides the cards that are far away and shows them again at the end of a move: after a few quick keys
   *  the end of the last one never came, and the page stayed empty with the remote on a hidden card. They are not
   *  hidden here (tv.css); at rest Lampa looks once more which pictures it has to load. */
  function quietGrid() {
    if (!window.CSS || !CSS.supports || !CSS.supports('content-visibility', 'auto')) return;
    var timer = 0;
    var spread = function (card) {
      var grid = card.parentNode;
      if (!grid || !card.offsetParent) return;
      var cols = +(/cols--(\d+)/.exec(grid.className) || [])[1] || 6;
      var cards = grid.children;
      var row = Math.floor(Array.prototype.indexOf.call(cards, card) / cols);
      var fresh = [];
      each(cards, function (el) {
        if (el.__mxuH) return;
        var s = window.getComputedStyle(el); // not the box on the screen: the card in focus is drawn larger; not rounded
        var edge = function (a, b) {
          return s.boxSizing !== 'border-box' ? 0 : (parseFloat(s['padding' + a]) || 0) + (parseFloat(s['padding' + b]) || 0) +
            (parseFloat(s['border' + a + 'Width']) || 0) + (parseFloat(s['border' + b + 'Width']) || 0);
        };
        fresh.push([el, parseFloat(s.width) - edge('Left', 'Right'), parseFloat(s.height) - edge('Top', 'Bottom')]);
      });
      each(fresh, function (f) {
        if (!(f[2] > 0)) return;
        f[0].__mxuH = f[2];
        f[0].style.containIntrinsicSize = f[1] + 'px ' + f[2] + 'px';
      });
      each(cards, function (el, i) {
        var far = !!el.__mxuH && Math.abs(Math.floor(i / cols) - row) > 2;
        if (el.classList.contains('mxu-far') !== far) el.classList.toggle('mxu-far', far);
      });
      if (Array.prototype.some.call(cards, function (el, i) { return !el.called_visible && Math.abs(Math.floor(i / cols) - row) <= 2; })) Lampa.Layer.visible(grid);
    };
    document.addEventListener('hover:focus', function (e) {
      var card = e.target;
      if (!card || !card.parentNode || !card.parentNode.classList || !card.parentNode.classList.contains('mapping--grid')) return;
      clearTimeout(timer);
      timer = setTimeout(safe(function () { spread(card); }), 500);
    }, true);
    window.addEventListener('resize', function () {
      each(qa('.mapping--grid > *'), function (el) {
        el.__mxuH = 0;
        el.style.containIntrinsicSize = '';
        el.classList.remove('mxu-far');
      });
    });
  }

  /** At every way back to a page Lampa fades out its screensaver, on or not: jQuery asks for its look, and the page is
   *  restyled in the middle of a key. */
  function quietScreensaver() {
    var S = Lampa.Screensaver;
    if (!S || typeof S.stopSlideshow !== 'function' || typeof S.isWorked !== 'function') return;
    var own = S.stopSlideshow;
    S.stopSlideshow = function () {
      if (this.screensaver || this.isWorked()) return own.apply(this, arguments);
    };
  }

  function infoMeta(d) {
    var serial = !!(d.name || d.first_air_date || d.number_of_seasons);
    var parts = [serial ? T('Сериал') : T('Фильм')];
    var year = String(d.release_date || d.first_air_date || '').slice(0, 4);
    if (/^\d{4}$/.test(year)) parts.push(year);
    var g = [];
    each(d.genre_ids || [], function (id) { if (g.length < 2 && GENRE[id]) g.push(GENRE[id]); });
    if (!g.length) each(d.genres || [], function (x) { if (g.length < 2 && x && x.name) g.push(lowGenre(x.name)); });
    if (g.length) parts.push(g.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }));
    var age = d.PG || d.age;
    if (age !== undefined && age !== null && age !== '' && /^\d{1,2}\+?$/.test(String(age))) parts.push(String(age).replace(/\+?$/, '+'));
    var vote = parseFloat(d.vote_average);
    if (vote > 0) parts.push('★\u00a0' + vote.toFixed(1));
    return parts.join(' · ');
  }

  function infoKicker(line, card) {
    if (line.classList.contains('mxu-line--top')) {
      var cards = qa('.card', line);
      var n = cards.indexOf ? cards.indexOf(card) : Array.prototype.indexOf.call(cards, card);
      if (n >= 0 && n < 10) return T('Топ-10 · № {n} за неделю', { n: n + 1 });
    }
    var t = line.querySelector('.items-line__title');
    return t ? (t.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  var infoTimer = 0;
  var infoBgTimer = 0;

  function showInfo(el, d, kicker, meta) {
    clearTimeout(infoTimer);
    infoTimer = setTimeout(safe(function () {
      el.__mxuCard = d; // whose name and picture it shows (tvopen.js)
      el.classList.toggle('is-list', !!d.list);
      el.querySelector('.mxu-info__kicker').textContent = kicker;
      var name = d.title || d.name || d.original_title || d.original_name || '';
      var title = el.querySelector('.mxu-info__title');
      var set = tvBox && window.MxOpen && window.MxOpen.panel(name); // by its letters: the page has the same lines (tvopen.js)
      var cls = 'mxu-info__title' + (set ? TITLE_STEPS[set.step] : titleClass(name));
      if (title.className !== cls) title.className = cls;
      title.textContent = name;
      el.querySelector('.mxu-info__meta').textContent = meta || infoMeta(d);
      el.querySelector('.mxu-info__descr').textContent = d.overview || '';
      // a name in two lines: the description gives up a line, the rows stay where they are
      el.classList.toggle('is-two', set ? set.lines > 1 : twoLines(title, name));
      el.classList.add('is-ready');
    }), tvBox && window.MxRows && window.MxRows.stage() ? 0 : INFO_TEXT_MS); // the stage tells of a card when the remote rests
    clearTimeout(infoBgTimer);
    infoBgTimer = setTimeout(safe(function () {
      infoBackdrop(el, d.backdrop_path ? image(d.backdrop_path, backdropSize(0.67)) : '');
    }), INFO_BG_MS);
  }

  var twoPen = null;

  /** Does the panel's name take two lines? By the width of its letters: to ask the page is to have it laid out at once. */
  function twoLines(title, name) {
    if (!tvBox) {
      var fs = parseFloat(window.getComputedStyle(title).fontSize) || 0;
      return fs > 0 && title.offsetHeight > fs * 1.65;
    }
    // the canvas's sizes (tv.css, .mxu-info__title in a box of 1000)
    twoPen = twoPen || document.createElement('canvas').getContext('2d');
    twoPen.font = '800 ' + (/is-longer/.test(title.className) ? 46 : /is-long/.test(title.className) ? 54 : 64) + 'px Unbounded, Onest, system-ui, sans-serif';
    return twoPen.measureText(name).width > 1000;
  }

  var STALE_MS = 600; // so long the last title's picture may stand by the next one's name

  function infoBackdrop(el, src) {
    fadeTo(el, '.mxu-info__bg i', src);
    clearTimeout(el.__mxuStale);
    var on = el.querySelector('.mxu-info__bg i.on');
    if (src && on && on.getAttribute('data-src') !== src) el.__mxuStale = setTimeout(function () {
      if (el.getAttribute('data-want') === src && on.getAttribute('data-src') !== src) on.classList.remove('on');
    }, STALE_MS);
  }

  /** Two layers: the next backdrop fades in over the last once it has loaded. */
  function fadeTo(el, sel, src) {
    var layers = qa(sel, el);
    if (layers.length < 2) return;
    var on = layers[0].classList.contains('on') ? layers[0] : layers[1].classList.contains('on') ? layers[1] : null;
    if (on && on.getAttribute('data-src') === src) return;
    var next = on === layers[0] ? layers[1] : layers[0];
    if (!src) {
      el.setAttribute('data-want', ''); // (nor the one that is on its way)
      if (on) on.classList.remove('on');
      return;
    }
    var img = new Image();
    var show = safe(function () {
      if (el.getAttribute('data-want') !== src) return; // the focus moved on meanwhile
      // by the address it has come from: the start script sends every <img> to the server's own store of pictures, and by
      // ours it was fetched once more and drawn strip by strip before everybody's eyes
      next.style.backgroundImage = 'url("' + String(img.currentSrc || img.src || src).replace(/"/g, '%22') + '")';
      next.setAttribute('data-src', src);
      next.classList.add('on');
      if (on) on.classList.remove('on');
    });
    img.onload = function () {
      if (img.decode) img.decode().then(show, show);
      else show();
    };
    el.setAttribute('data-want', src);
    img.src = src;
  }

  function onCardFocus(e) {
    var card = e.target;
    if (!card || !card.classList || !rowsPage()) return;
    var one = card.classList.contains('card') && card.card_data;
    var more = card.classList.contains('card-more');
    if (!one && !more && !card.classList.contains('card-episode')) return;
    var line = card.closest ? card.closest('.items-line') : null;
    if (!line || !line.closest('.activity--active')) return;
    var el = infoPanel();
    if (!el) return;
    if (one) return showInfo(el, one, infoKicker(line, card));
    // the last card of a row opens all of it: nothing is held there, and the card before it is not what it is about
    if (more) return showInfo(el, { title: infoKicker(line, card), list: true }, T('Весь список'), ' ');
    // an episode's card («Ближайшие эпизоды»), a Shot: about the title it belongs to
    var part = madeFrom(line, card);
    var of = (part && part.card) || {};
    var name = card.querySelector('.card__title');
    var when = [];
    if (part && part.episode_number) {
      when.push(T(part.season_number ? '{s} сезон, {e} серия' : '{e} серия', { s: part.season_number, e: part.episode_number }));
      if (part.name) when.push(part.name);
      if (part.air_date && part.date) when.push(part.date);
    }
    showInfo(el, {
      title: of.title || of.name || (name && name.textContent.trim()) || '',
      release_date: of.release_date, first_air_date: of.first_air_date, genre_ids: of.genre_ids, vote_average: of.vote_average,
      name: of.name && !of.title ? of.name : undefined,
      overview: (part && part.overview) || of.overview || '',
      backdrop_path: of.backdrop_path || (part && part.still_path) || ''
    }, infoKicker(line, card), when.join(' · '));
  }

  /** What Lampa made this element of a row from: only a title's card carries it itself. */
  function madeFrom(line, el) {
    var found = null;
    try {
      each(Lampa.Activity.active().activity.component.items || [], function (row) {
        if (found || !row.render || row.render(true) !== line) return;
        each(row.items || [], function (it) { if (!found && it.render && it.render(true) === el) found = it.data; });
      });
    } catch (e) { /* another kind of page */ }
    return found;
  }

  // «Продолжить просмотр» (Lampa's own row of started series; «Вы смотрели» in a section): wide cards with a still,
  // what comes next and how far it got (src/watch.js remembers the episode; a film: Lampa's own position)

  function continueTitles() {
    var out = [];
    try {
      out.push(T('Продолжить просмотр'), Lampa.Lang.translate('title_continue'), Lampa.Lang.translate('title_watched'));
    } catch (e) { /* old Lampa */ }
    return out;
  }

  function timeline(h) {
    try {
      return Lampa.Timeline.view(h);
    } catch (e) {
      return null;
    }
  }

  /** All of Lampa's positions at once: a row asks for thousands, Timeline.view tells its listeners about each. */
  function lastSeen(d) {
    var name = d.original_name || d.original_title;
    if (!name || !Lampa.Timeline || !Lampa.Timeline.filename) return null;
    var all = Lampa.Storage.get(Lampa.Timeline.filename(), '{}') || {};
    var last = window.MxWatchCore.lastEpisode(d.number_of_seasons, function (s, e) {
      var v = all[Lampa.Utils.hash([s, s > 10 ? ':' : '', e, name].join(''))];
      return typeof v === 'number' ? { percent: v } : v;
    });
    var is = last && window.MxPairs.of(d, last.s);
    var file = is && last.v.duration >= is.p.min && is.p.files[last.e - 1];
    return file ? { s: last.s, e: file[0], t: file[1], v: last.v } : last;
  }

  function wideLine(d) {
    var core = window.MxWatchCore;
    var serial = !!(d.name || d.first_air_date || d.number_of_seasons);
    if (!core) return { text: serial ? T('Сериал') : T('Фильм'), percent: 0 };
    var r = window.mx_watch && window.mx_watch.get ? window.mx_watch.get(d) : null;
    var t = r ? core.target(r, timeline) : null;
    if (t) return core.cardLine(t, timeline, serial);
    if (!serial && Lampa.Utils && Lampa.Utils.hash) return core.viewLine(timeline(Lampa.Utils.hash(d.original_title || d.title || '')), false);
    // a series watched without a remembered torrent (an online source): the episode by its own positions
    var last = serial && lastSeen(d);
    if (last) return core.lastLine(last);
    var n = parseInt(d.number_of_seasons, 10);
    return { text: T('Сериал') + (n > 0 ? ' · ' + Tn(n, SEASONS) : ''), percent: 0 };
  }

  var wideSeen = null;

  /** The still is fetched when the card comes near the screen (a weak box: not 19 backdrops at once). */
  function wideImage(img) {
    if (!window.IntersectionObserver) {
      img.src = img.getAttribute('data-src');
      return;
    }
    if (!wideSeen) {
      wideSeen = new IntersectionObserver(function (list) {
        each(list, function (en) {
          if (!en.isIntersecting) return;
          wideSeen.unobserve(en.target);
          en.target.src = en.target.getAttribute('data-src');
        });
      }, { rootMargin: '0px 800px' });
    }
    wideSeen.observe(img);
  }

  function wideText(d, line) {
    return '<div class="mxu-wide__title">' + esc(d.title || d.name || '') + '</div>' +
      (line.text ? '<div class="mxu-wide__line">' + esc(line.text) + '</div>' : '') +
      (line.percent ? '<div class="mxu-wide__bar"><span style="width:' + line.percent + '%"></span></div>' : '');
  }

  function wideCard(card) {
    var d = card.card_data;
    var view = card.querySelector('.card__view');
    card.classList.add('mxu-wide');
    if (!d || !view) return;
    var line = wideLine(d);
    var still = d.backdrop_path ? image(d.backdrop_path, 'w780') : '';
    var box = make('div', 'mxu-wide__box');
    box.innerHTML = (still ? '<img class="mxu-wide__img" alt="" decoding="async">' : '') +
      '<div class="mxu-wide__text">' + wideText(d, line) + '</div>';
    view.appendChild(box);
    box.__line = line.text + '|' + line.percent;
    var img = box.querySelector('img');
    if (img) {
      img.onload = function () { img.classList.add('is-loaded'); };
      img.setAttribute('data-src', still);
      wideImage(img);
    }
    if (!pc) return;
    // «⋯» in the corner under the mouse (a right click does the same): the card's menu
    var more = make('div', 'mxu-wide__more', ICON.more);
    more.setAttribute('role', 'button');
    more.setAttribute('aria-label', T('Действия'));
    more.setAttribute('title', T('Действия (правая кнопка мыши)'));
    box.appendChild(more);
    // not a press on the card (that opens the title): Lampa's click and long press start on the card
    more.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    more.addEventListener('click', safe(function (e) {
      pcStop(e);
      contMenu(card);
    }));
  }

  /** Back from the player: the cards say what comes next and how far it got, the page itself stays. */
  function wideFresh() {
    each(qa('.activity--active .mxu-line--continue .card.mxu-wide'), function (card) {
      if (!card.card_data) return; // a copy on a TV's stage (tvrows.js)
      var box = card.querySelector('.mxu-wide__box');
      var text = box && box.querySelector('.mxu-wide__text');
      if (!text || !card.card_data) return;
      var line = wideLine(card.card_data);
      if (box.__line === line.text + '|' + line.percent) return;
      box.__line = line.text + '|' + line.percent;
      text.innerHTML = wideText(card.card_data, line);
    });
  }

  function wideCards() {
    each(qa('.activity--active .mxu-line--continue .card:not(.mxu-wide)'), function (card) { if (card.card_data) wideCard(card); });
  }

  /** «Продолжить»: the player at once, from the saved second (src/watch.js, go). → false: nothing is remembered on this
   *  device; with miss() the server is asked too, and miss opens the title the usual way. */
  function goOn(card, miss) {
    var w = window.mx_watch;
    try {
      return !!(w && w.go && w.go(card, null, miss));
    } catch (e) {
      return false;
    }
  }

  /** «Продолжить» where nothing is remembered, on the server either (watched from an online source, a long time ago):
   *  auto-search picks a release and plays it from the kept second; where it may not, the title's page. */
  function goAnew(card) {
    var auto = window.mx_auto;
    try {
      if (auto && typeof auto.play === 'function' && auto.play(card)) return;
    } catch (e) { /* the page then */ }
    openCard(card);
  }

  /** A press on a card of the row: what the row is for, not the title's page (that is in the card's menu). */
  function onContinuePress(e) {
    var card = e.target && e.target.closest ? e.target.closest('.card') : null;
    var d = card && card.card_data;
    if (!d || !card.closest('.mxu-line--continue') || card.getAttribute('data-mxu-gone')) return;
    if (goOn(d, goAnew)) e.stopPropagation();
  }

  function wideStart() {
    document.addEventListener('hover:long', safe(onContinueLong), true);
    document.addEventListener('hover:enter', safe(onContinuePress), true);
    try {
      Lampa.Listener.follow('activity', safe(function (e) { if (e && e.type === 'start') setTimeout(safe(wideFresh), 0); }));
      if (Lampa.Player && Lampa.Player.listener) Lampa.Player.listener.follow('destroy', function () { setTimeout(safe(wideFresh), 0); });
    } catch (e) { /* old Lampa */ }
  }

  /** Lampa opens a long press's menu while the finger is still down: where the menu came up under it, lifting the finger
   *  chose the line that lay there («Отметить просмотренным» on a tablet and on a phone held sideways). */
  function longRelease() {
    var down = false;
    var held = false;
    var upAt = 0;
    document.addEventListener('touchstart', function () { down = true; }, { capture: true, passive: true });
    document.addEventListener('hover:long', function () { held = down; }, true);
    each(['touchend', 'touchcancel'], function (type) {
      document.addEventListener(type, function (e) {
        if (e.touches && e.touches.length) return;
        down = false;
        if (!held) return;
        held = false;
        upAt = Date.now();
        if (e.cancelable) e.preventDefault(); // no click comes of it
      }, { capture: true, passive: false });
    });
    document.addEventListener('click', function (e) {
      if (!e.isTrusted || Date.now() - upAt > 350) return;
      upAt = 0;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  }

  // A «Продолжить» card's own menu (hold OK, a long press, a right click, its «⋯»): go on, its page, mark it watched,
  // take it out of the row. Both are Lampa's own lists («Просмотрено», «Брошено»): Lampa's row and Sync's skip them,
  // Sync carries them to the other devices, «Моё» shows them. Lampa's own menu of the card (bookmarks, lists) stays at
  // the end.

  var contPass = false;

  function onContinueLong(e) {
    if (contPass) return;
    var card = e.target && e.target.closest ? e.target.closest('.card') : null;
    if (!card || !card.card_data || !card.closest('.mxu-line--continue')) return;
    e.stopPropagation();
    contMenu(card);
  }

  function contMenu(card) {
    var d = card.card_data;
    if (!d || Date.now() - (contMenu.at || 0) < 250) return;
    contMenu.at = Date.now();
    var gone = card.getAttribute('data-mxu-gone') || '';
    var serial = !!(d.name || d.first_air_date || d.number_of_seasons);
    var items = gone ? [{ title: T('Вернуть в ряд'), undo: true }] : [
      { title: T('Продолжить'), go: true },
      { title: serial ? T('Страница сериала') : T('Страница фильма'), open: true },
      { title: T('Отметить просмотренным'), subtitle: T('Уйдёт из ряда в «Просмотрено»'), mark: 'viewed' },
      { title: T('Убрать из ряда'), subtitle: T('Уйдёт в «Брошено», вернуть можно там же'), mark: 'thrown' }
    ];
    items.push({ title: T('Закладки и списки'), lampa: true });
    ftMenu(d.title || d.name || T('Продолжить просмотр'), items, function (a) {
      if (a.go) goOn(d, goAnew) || openCard(d);
      else if (a.open) openCard(d);
      else if (a.mark) contMark(card, a.mark, true);
      else if (a.undo) contMark(card, gone, false);
      else if (a.lampa) {
        setTimeout(safe(function () {
          contPass = true;
          try {
            fire(card, 'hover:long');
          } finally {
            contPass = false;
          }
        }), 0);
      }
    });
  }

  /** Into Lampa's list or out of it; the card stays till the row is built again, dimmed, with what happened. */
  function contMark(card, where, on) {
    var d = card.card_data;
    if (!d || !where) return;
    if (on) Lampa.Favorite.add(where, d);
    else Lampa.Favorite.remove(where, d);
    var tag = card.querySelector('.mxu-wide__gone');
    if (on) {
      card.setAttribute('data-mxu-gone', where);
      if (!tag) {
        tag = make('div', 'mxu-wide__gone');
        (card.querySelector('.mxu-wide__box') || card.querySelector('.card__view') || card).appendChild(tag);
      }
      tag.textContent = where === 'viewed' ? T('Просмотрено') : T('Убрано из ряда');
    } else {
      card.removeAttribute('data-mxu-gone');
      if (tag) tag.parentNode.removeChild(tag);
    }
    try {
      Lampa.Noty.show(!on ? T('Снова в «Продолжить просмотр»') : where === 'viewed' ? T('Отмечено просмотренным') : T('Убрано из «Продолжить просмотр»'));
    } catch (e) { /* old Lampa */ }
  }

  // ------------------------------------------------------------------ TV: the main page's hero

  // The canvas's «Главная»: the main page opens on a title of the day over its whole-screen backdrop (a badge, the
  // name, «Сериал · 2026 · Драма · Норвегия», chips, the text, «Смотреть / Трейлер / + / Вместе»), the first row
  // peeks under it. The remote is on its buttons (our «mxu_hero» controller): ↓ goes to the rows (the page becomes
  // the rows' panel above), ↑ from the first row comes back (Lampa sends it to the head, which is ours), ← to the
  // rail, → past the last button to the next title (they also turn by themselves while the remote rests).
  var HERO_TURN_MS = 9000;

  function activeHero() {
    var el = document.querySelector('.activity--active .mxu-thero');
    return (el && !rowsNone() && el.__mxu) || null;
  }

  function heroUsable() {
    var h = activeHero();
    return !!(h && h.items.length);
  }

  function heroButtons(h) {
    return qa('.mxu-tbtn', h.el);
  }

  function theroShell() {
    var el = make('div', 'mxu-thero');
    el.setAttribute('aria-roledescription', 'carousel');
    el.setAttribute('aria-label', T('Новое и популярное'));
    el.innerHTML = '<div class="mxu-thero__bg"><i></i><i></i></div>' +
      '<div class="mxu-thero__body">' +
      '<span class="mxu-thero__badge"><b></b><span></span></span>' +
      '<div class="mxu-thero__title"></div>' +
      '<div class="mxu-thero__meta"></div>' +
      '<div class="mxu-thero__chips"></div>' +
      '<div class="mxu-thero__descr"></div>' +
      '<div class="mxu-thero__btns">' +
      '<div class="mxu-tbtn mxu-tbtn--play selector" data-act="play">' + ICON.play + '<span>' + T('Смотреть') + '</span></div>' +
      '<div class="mxu-tbtn selector" data-act="trailer">' + ICON.trailer + '<span>' + T('Трейлер') + '</span></div>' +
      '<div class="mxu-tbtn mxu-tbtn--round selector" data-act="book" aria-label="' + T('В Моё') + '">' + ICON.plus + '</div>' +
      (wtButton() ? '<div class="mxu-tbtn mxu-tbtn--round selector" data-act="together" aria-label="' + T('Смотреть вместе') + '">' + RAIL_ICON.mxu_wt + '</div>' : '') +
      '</div></div>' +
      '<div class="mxu-thero__dots" aria-hidden="true"></div>';
    each(qa('.mxu-tbtn', el), function (b) {
      onEnter(b, safe(function () { theroAct(el.__mxu, b); }));
      b.addEventListener('hover:focus', safe(function () {
        var h = el.__mxu;
        if (h) {
          h.last = b;
          h.keyAt = Date.now();
        }
      }));
    });
    if (pc) pcHeroNav(el);
    return el;
  }

  function ensureTvHero() {
    if (!tv || component() !== 'main') return;
    var info = infoPanel();
    if (!info) return;
    var el = info.querySelector('.mxu-thero');
    if (el) {
      if (el.__mxu) theroAutoFocus(el.__mxu);
      return;
    }
    el = theroShell();
    var h = { el: el, items: [], index: 0, last: null, keyAt: Date.now(), born: Date.now(), auto: false, back: false, timer: 0 };
    el.__mxu = h;
    info.appendChild(el);
    info.classList.add('has-hero');

    var cached = store('hero_tv', 30 * DAY);
    if (cached && cached.d && cached.d.length && cached.d[0].tv) theroRender(h, cached.d);
    if (!h.items.length || Date.now() - cached.t > 3600e3) {
      loadHero(safe(function (slides) {
        if (!slides) return;
        keep('hero_tv', slides);
        if (!document.body.contains(h.el) || h.items.length) return; // not changed under the person's eyes
        theroRender(h, slides);
      }));
    }
  }

  function theroRender(h, slides) {
    h.items = slides;
    var dots = '';
    each(slides, function () { dots += '<span></span>'; });
    h.el.querySelector('.mxu-thero__dots').innerHTML = slides.length > 1 ? dots : '';
    h.el.classList.add('is-ready');
    theroShow(h, 0, false);
    theroAutoplay(h);
    theroAutoFocus(h);
  }

  function playLabel(card) {
    var core = window.MxWatchCore;
    var r = core && window.mx_watch && window.mx_watch.get ? window.mx_watch.get(card) : null;
    var t = r ? core.target(r, timeline) : null;
    var l = t ? core.label(t, r.rt) : null;
    return l ? l.title + (l.detail ? ' · ' + l.detail : '') : T('Смотреть');
  }

  function theroShow(h, i, swap) {
    if (!h.items.length) return;
    i = (i + h.items.length) % h.items.length;
    h.index = i;
    var s = h.items[i];
    var f = s.tv || { meta: s.meta, chips: [], descr: '' };
    var body = h.el.querySelector('.mxu-thero__body');
    var fill = function () {
      h.el.querySelector('.mxu-thero__badge span').textContent = s.badge || '';
      var title = h.el.querySelector('.mxu-thero__title');
      title.className = 'mxu-thero__title' + titleClass(s.title);
      nameInto(title, s, LOGO_TV, tvUnit());
      h.el.querySelector('.mxu-thero__meta').textContent = f.meta || '';
      var chips = '';
      each(f.chips || [], function (c) {
        chips += c.charAt(0) === '★' ? '<span class="mxu-thero__chip is-rate">' + RATE_STAR + esc(c.slice(1)) + '</span>' :
          '<span class="mxu-thero__chip">' + esc(c) + '</span>';
      });
      h.el.querySelector('.mxu-thero__chips').innerHTML = chips;
      h.el.querySelector('.mxu-thero__descr').textContent = f.descr || '';
      var play = h.el.querySelector('.mxu-tbtn--play span');
      if (play) play.textContent = playLabel(s.card);
      var book = h.el.querySelector('.mxu-tbtn[data-act="book"]');
      if (book) {
        var on = isBooked(s.card);
        book.classList.toggle('is-on', on);
        book.setAttribute('aria-label', on ? T('Убрать из Моё') : T('В Моё'));
        book.innerHTML = on ? ICON.check : ICON.plus;
      }
      each(qa('.mxu-thero__dots span', h.el), function (d, k) { d.classList.toggle('is-on', k === i); });
    };
    if (swap && !reducedMotion()) {
      body.classList.add('is-swap');
      setTimeout(safe(function () {
        fill();
        body.classList.remove('is-swap');
      }), 150);
    } else fill();
    fadeTo(h.el, '.mxu-thero__bg i', s.backdrop ? image(s.backdrop, backdropSize(1)) : '');
    if (window.MxLogo) window.MxLogo.ahead(h.items[(i + 1) % h.items.length].logo, LOGO_TV, tvUnit());
    if (window.MxAhead) window.MxAhead.resting(s.card);
  }

  var RATE_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.3l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z" fill="currentColor"/></svg>';

  /** The next title while the remote rests on the hero (not while it is somewhere else, nor with reduced motion). */
  function theroAutoplay(h) {
    clearInterval(h.timer);
    if (lite || reducedMotion() || h.items.length < 2) return;
    h.timer = setInterval(safe(function () {
      if (!document.body.contains(h.el)) {
        clearInterval(h.timer);
        return;
      }
      if (document.hidden || activeHero() !== h || !document.body.classList.contains('mxu-hero-on') || filmOn()) return;
      if (window.MxRest && window.MxRest.on()) return; // under the screensaver
      // the open menu holds the page still behind it (a computer: so does the pointer on the hero's buttons); the
      // turn starts over when the remote is back
      if (document.body.classList.contains('menu--open') || h.hover) {
        h.keyAt = Date.now();
        return;
      }
      if (Date.now() - Math.max(h.keyAt, keyAt) < HERO_TURN_MS) return;
      h.keyAt = Date.now();
      theroShow(h, h.index + 1, true);
    }), 1000);
  }

  /** A main page opens on the hero: when Lampa has put the remote on its rows and nobody has pressed a key yet. Lampa
   *  toggles its rows again while the page is still building (heroReclaim): the hero keeps the remote then too. */
  var keyAt = 0;

  function theroAutoFocus(h) {
    if (h.auto || !h.items.length || activeHero() !== h) return;
    if (keyAt > h.born || Date.now() - h.born > 20000) {
      h.auto = true; // the person is already using the page
      return;
    }
    var name = Lampa.Controller.enabled().name;
    if (name !== 'items_line' && name !== 'content') return; // not there yet
    h.auto = true;
    h.claimed = true;
    Lampa.Controller.toggle('mxu_hero');
  }

  function heroReclaim(name) {
    if (name !== 'items_line' && name !== 'content') return;
    var h = activeHero();
    if (h && !h.auto) {
      setTimeout(safe(function () { theroAutoFocus(h); }), 0); // the rows got the remote: the hero's first chance
      return;
    }
    if (!h || !h.claimed || keyAt > h.born || Date.now() - h.born > 20000) return;
    setTimeout(safe(function () {
      if (Lampa.Controller.enabled().name === name && keyAt <= h.born && activeHero() === h) Lampa.Controller.toggle('mxu_hero');
    }), 0);
  }

  function theroAct(h, b) {
    if (!h || !h.items.length) return;
    var s = h.items[h.index];
    var act = b.getAttribute('data-act');
    if (act === 'book') {
      toggleBook(b, s.card);
      b.setAttribute('aria-label', isBooked(s.card) ? T('Убрать из Моё') : T('В Моё'));
      return;
    }
    if (act === 'together') {
      press(wtButton());
      return;
    }
    h.back = true; // the remote comes back to the hero with the person
    if (act === 'play') goOn(s.card) || openCard(s.card);
    else if (act === 'trailer') cardThen(s.card, '.view--trailer', T('У этого тайтла нет трейлера'));
  }

  function heroController() {
    var C = Lampa.Controller;
    var focusAt = function (h, n) {
      var list = heroButtons(h);
      if (!list.length) return;
      n = Math.max(0, Math.min(list.length - 1, n));
      C.collectionFocus(list[n], h.el.querySelector('.mxu-thero__btns'));
    };
    var at = function (h) {
      var list = heroButtons(h);
      for (var i = 0; i < list.length; i++) if (list[i].classList.contains('focus')) return i;
      return 0;
    };
    C.add('mxu_hero', {
      toggle: function () {
        var h = activeHero();
        if (!h || !h.items.length) {
          setTimeout(safe(function () { if (C.enabled().name === 'mxu_hero') C.toggle('content'); }), 0);
          return;
        }
        var box = h.el.querySelector('.mxu-thero__btns');
        C.collectionSet(box);
        C.collectionFocus(h.last && box.contains(h.last) ? h.last : heroButtons(h)[0], box);
        h.keyAt = Date.now();
        bodyClass('mxu-hero-on', true);
      },
      left: function () {
        var h = activeHero();
        if (!h) return;
        var i = at(h);
        if (i > 0) focusAt(h, i - 1);
        else C.toggle('menu');
      },
      right: function () {
        var h = activeHero();
        if (!h) return;
        var i = at(h);
        if (i < heroButtons(h).length - 1) return focusAt(h, i + 1);
        h.keyAt = Date.now();
        theroShow(h, h.index + 1, true);
        focusAt(h, 0);
      },
      up: function () {},
      down: function () {
        C.toggle('content');
      },
      gone: function () {
        bodyClass('mxu-hero-on', false);
      },
      back: function () {
        Lampa.Activity.backward();
      }
    });
  }

  /** The remote leaves the hero (or the rail that was opened from it) for another page or the search: it comes back to
   *  the hero, not to the first card of the rows. */
  function heroLeft() {
    var h = component() === 'main' && activeHero();
    if (h && h.items.length && (ctrlLast === 'mxu_hero' || (ctrlLast === 'menu' && menuFrom === 'mxu_hero'))) h.back = true;
  }

  /** Back on the main page from a title the hero opened, from a section, out of the search: the hero has the remote
   *  again. (Lampa's search opened again over the page keeps it till it closes: back.js.) */
  function heroTakes() {
    setTimeout(safe(function () {
      var h = component() === 'main' && activeHero();
      if (!h || !h.back || covered()) return;
      h.back = false;
      var name = Lampa.Controller.enabled().name;
      if (name === 'items_line' || name === 'content') Lampa.Controller.toggle('mxu_hero');
    }), 0);
  }

  function onHeroBack(e) {
    if (!e) return;
    if (e.type === 'init' && e.component !== 'main') heroLeft();
    if (e.type === 'start' && e.component === 'main') heroTakes();
  }

  // ------------------------------------------------------------------ TV: no head; the clock; ↑ from a page's top

  // The canvas has no head: on a TV Lampa's bar is off (the space is the panel's), what it held is in the rail
  // (search, settings, «Смотреть вместе», the profile; the rest under «Все разделы») and the clock is the canvas's,
  // top right. Lampa's pages still send the remote «up» to the head from their first row: our «head» sends it back
  // (on the main page: to the hero).
  var PAGE_CTRL = ['content', 'items_line', 'full_start', 'full_descr', 'full_episodes', 'mxu_hero', 'mxu_ftabs', 'mxu_frow', 'menu'];
  var ctrlLast = '';  // the page's controller the remote was last in (where «head» sends it back)
  var ctrlPrev = '';  // the controller before the one just toggled
  var menuFrom = '';  // where the rail was opened from (→ / Back return there)

  function tvHead() {
    var C = Lampa.Controller;
    C.add('head', {
      toggle: function () {
        var to = headTarget();
        setTimeout(safe(function () {
          if (C.enabled().name === 'head') C.toggle(to);
        }), 0);
      },
      back: function () {
        Lampa.Activity.backward();
      }
    });
  }

  function headTarget() {
    if (desk) return deskHeadTarget();
    if (component() === 'main' && heroUsable() && (ctrlLast === 'items_line' || ctrlLast === 'content' || ctrlLast === 'mxu_hero')) return 'mxu_hero';
    return ctrlLast || 'content';
  }

  function tvClock() {
    if (!document.querySelector('.mxu-menu-keys')) {
      var keys = make('div', 'mxu-menu-keys', '<span><b>' + ICON.next + '</b>' + T('к содержимому') + '</span><span><b>' + (pc ? 'Esc' : T('Назад')) + '</b>' + T('закрыть меню') + '</span>');
      keys.setAttribute('aria-hidden', 'true');
      document.body.appendChild(keys);
    }
    // a computer has its own clock on screen
    if (pc || document.querySelector('.mxu-clock')) return;
    var el = make('div', 'mxu-clock', '<span class="mxu-clock__date"></span><span class="mxu-clock__time"></span>');
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    var tick = function () {
      var d = new Date();
      el.firstChild.textContent = window.MxT.day(d, { week: 1 });
      el.lastChild.textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      setTimeout(safe(tick), (60 - d.getSeconds()) * 1000 + 50);
    };
    tick();
  }

  /** Lampa's controller switched: the rail's marks, where «head» and the rail return to. */
  function onToggle(e) {
    var name = e && e.name;
    if (!name || name === 'head') return;
    if (name === 'menu' || name === 'content') tvsFrom = name;
    if (name === 'menu') onMenuOpen(ctrlPrev);
    var from = ctrlPrev;
    if (PAGE_CTRL.indexOf(name) >= 0) ctrlLast = name;
    ctrlPrev = name;
    railActive();
    heroReclaim(name);
    ftReclaim(name, from);
    if (name === 'full_start') {
      var ft = activeFt();
      if (ft && ft.lift) ftScroll(ft, null);
    }
    // the page behind an open menu, a window («Выход», the trailers) and the settings stays as it was: opened from the hero,
    // it is the hero (its «gone» took that look away a moment ago), whatever is opened from there next; any other place the
    // remote goes to ends it
    if (['menu', 'select', 'modal', 'settings', 'settings_component'].indexOf(name) >= 0) {
      if (from === 'mxu_hero' && heroUsable()) bodyClass('mxu-hero-on', true);
    } else if (name !== 'mxu_hero') bodyClass('mxu-hero-on', false);
  }

  /** What an episode opened (Lampa's source list, auto-search's window, the player) closes back to the page's buttons:
   *  the remote goes to the episode again. */
  function ftReclaim(name, from) {
    if (name !== 'full_start' && name !== 'mxu_frow' && name !== 'mxu_ftabs') return;
    var ft = activeFt();
    if (!ft || !ft.back) return;
    if (name !== 'full_start') {
      ft.back = false; // it is in the row, or was led out of it: the next window is not an episode's
      return;
    }
    if (ft.tab !== 'episodes' || ['select', 'modal', 'content'].indexOf(from) < 0) return;
    ft.back = false;
    setTimeout(safe(function () {
      if (Lampa.Controller.enabled().name === 'full_start' && activeFt() === ft) Lampa.Controller.toggle('mxu_frow');
    }), 0);
  }

  // ------------------------------------------------------------------ TV settings: the sections left, one right

  // The canvas's «Настройки»: right of the rail, the sections stay on the left (a kicker, the shown section's name
  // and what it is for, the sections in groups) and the shown section's params are on the right. The remote walks
  // the sections — the one it stays on is shown on the right —, → or OK goes into it, ← or Back comes back to the
  // sections. On a TV Lampa's «settings» controller is ours (tvSettings): Lampa's list of folders stays off screen
  // (its handlers and other plugins' folders stay Lampa's), a section is still Lampa's component (Settings.create).
  var TV_GROUPS = [
    [T('Просмотр'), ['player', 'lampac_skip', 'introskip', 'lparty', 'watchtogether', 'online']],
    [T('Интерфейс'), ['interface', 'content_rows', 'more_interface', 'parental_control', 'sisi', 'theme']],
    [T('Источники'), ['parser', 'server', 'torrserver', 'tmdb', 'cub', 'plugins', 'pirate_store', 'iptv']],
    [T('Загрузки и память'), ['movixio', 'movixio_dl', 'downloads', 'cache', 'data']],
    [T('Прочее'), []]
  ];

  // the line under a section's name (the others have none)
  var SECTION_DESCR = {
    player: T('Интерфейс плеера, перемотка, качество и субтитры'),
    lampac_skip: T('Заставки и титры: пропускать сразу или по кнопке'),
    introskip: T('Заставки и титры: пропускать сразу или по кнопке'),
    lparty: T('Комнаты, чтобы смотреть вместе с друзьями'),
    watchtogether: T('Комнаты, чтобы смотреть вместе с друзьями'),
    interface: T('Язык, размер интерфейса, фон и карточки'),
    content_rows: T('Какие ленты показывать на главной'),
    parental_control: T('Код на разделы и настройки'),
    sisi: T('Раздел 18+ и его источники'),
    parser: T('Где искать раздачи и как их показывать'),
    server: T('Адрес торрент-сервера и его настройки'),
    tmdb: T('Откуда берутся постеры и описания'),
    plugins: T('Расширения, которые уже стоят'),
    pirate_store: T('Расширения, которые можно поставить'),
    data: T('Кеш и данные на этом устройстве'),
    localaccount: T('Вход, профиль и синхронизация'),
    more: T('Остальные настройки')
  };

  var tvsFrom = 'content'; // where the settings were opened from (the rail, the head, a page): Back goes there
  var SHOW_MS = 220; // a section is shown when the remote stays on it (not every one a held arrow passes)

  var tvs = {
    side: null,     // our left side (.mxu-tvs), in Lampa's .settings__content
    list: null,     // its sections
    keys: null,     // the remote's hints under the right side
    folders: {},    // component → Lampa's folder (off screen: its own handlers)
    focus: '',      // the section the remote is on
    shown: '',      // the section on the right
    back: null,     // the shown section's own back (Lampa's clean-up of its component)
    nested: false,  // the right side is a section opened from another one (its own back goes there)
    timer: 0
  };

  function settingsOpen() {
    return document.body.classList.contains('settings--open');
  }

  function fire(el, name) {
    var ev = document.createEvent('Event');
    ev.initEvent(name, false, true);
    el.dispatchEvent(ev);
  }

  /** Lampa's «settings» controller on a TV: the sections on the left. */
  function tvSettings() {
    var C = Lampa.Controller;
    if (!C || typeof C.add !== 'function' || !Lampa.Settings || typeof Lampa.Settings.main !== 'function') return;
    C.add('settings', {
      toggle: safe(tvsToggle),
      up: safe(function () { tvsMove(-1); }),
      down: safe(function () { tvsMove(1); }),
      right: safe(function () { tvsEnter(tvs.focus); }),
      left: safe(function () { tvsClose('menu'); }),
      gone: safe(function (to) { if (to !== 'settings_component') tvsHide(); }),
      back: safe(function () { tvsClose(tvsFrom); })
    });
  }

  function tvsToggle() {
    var C = Lampa.Controller;
    if (!settingsOpen()) {
      var main = Lampa.Settings.main();
      main.render().detach();
      main.update();
      Lampa.Settings.listener.send('open', { name: 'main', body: main.render() });
      railWidth();
      tvsBuild(main.render()[0]);
      document.body.classList.add('settings--open');
      Lampa.Settings.render().addClass('animate');
      try { Lampa.Activity.mixState('settings=main'); } catch (e) { /* old Lampa */ }
      tvsDrop();
      if (!tvs.folders[tvs.focus]) tvs.focus = tvsFirst();
      tvsShow(tvs.focus); // Lampa's create takes the remote; it comes back here
    }
    C.collectionSet(tvs.list);
    C.collectionFocus(tvsItem(tvs.focus), tvs.list);
  }

  function tvsBuild(root) {
    var content = Lampa.Settings.render()[0].querySelector('.settings__content');
    if (!content) return;
    content.parentNode.classList.add('mxu-tvs-on');
    if (!tvs.side || tvs.side.parentNode !== content) {
      tvs.side = make('div', 'mxu-tvs');
      tvs.side.innerHTML = '<div class="mxu-tvs__kicker">' + T('Настройки') + '</div><h2 class="mxu-tvs__title"></h2>' +
        '<div class="mxu-tvs__descr"></div><div class="mxu-tvs__list" role="list"></div>';
      tvs.keys = make('div', 'mxu-tvs__keys');
      content.appendChild(tvs.side);
      content.appendChild(tvs.keys);
    }
    if (desk) deskCloseBtn(content, T('Закрыть настройки'), closeLayers);
    tvs.list = tvs.side.querySelector('.mxu-tvs__list');
    var folders = qa('.settings-folder[data-component]', root);
    tvs.folders = {};
    each(folders, function (f) {
      var c = f.getAttribute('data-component') || '';
      var n = f.querySelector('.settings-folder__name');
      folderNames[c] = n ? n.textContent.trim() : c;
      tvs.folders[c] = f;
    });
    var used = {};
    var html = '';
    each(TV_GROUPS, function (g, gi) {
      var last = gi === TV_GROUPS.length - 1;
      var list = [];
      each(folders, function (f) {
        var c = f.getAttribute('data-component') || '';
        if (!c || used[c] || (!last && g[1].indexOf(c) < 0)) return;
        used[c] = true;
        list.push(c);
      });
      if (!list.length) return;
      if (!last) list.sort(function (a, b) { return g[1].indexOf(a) - g[1].indexOf(b); });
      html += '<div class="mxu-tvs__group">' + esc(g[0]) + '</div>';
      each(list, function (c) {
        html += '<div class="mxu-tvs__item selector" role="listitem" data-component="' + esc(c) + '">' + esc(folderTitle(c)) + '</div>';
      });
    });
    tvs.list.textContent = ''; // in two steps: bindReplaced
    tvs.list.insertAdjacentHTML('beforeend', html);
    each(qa('.mxu-tvs__item', tvs.list), function (it) {
      var c = it.getAttribute('data-component');
      it.addEventListener('hover:focus', safe(function () { tvsFocus(c); }));
      onEnter(it, safe(function () { tvsEnter(c); }));
    });
  }

  function tvsFirst() {
    var it = tvs.list && tvs.list.querySelector('.mxu-tvs__item');
    return it ? it.getAttribute('data-component') : '';
  }

  function tvsItem(c) {
    var found = null;
    each(qa('.mxu-tvs__item', tvs.list), function (it) { if (!found && it.getAttribute('data-component') === c) found = it; });
    return found;
  }

  function tvsMove(d) {
    var items = qa('.mxu-tvs__item', tvs.list);
    var next = items[items.indexOf(tvsItem(tvs.focus)) + d];
    if (next) Lampa.Controller.collectionFocus(next, tvs.list);
  }

  function tvsFocus(c) {
    tvs.focus = c;
    tvsScroll(tvsItem(c));
    tvsKeys('side');
    clearTimeout(tvs.timer);
    if (c === tvs.shown) return;
    tvs.timer = setTimeout(safe(function () {
      if (settingsOpen() && tvs.focus === c && Lampa.Controller.enabled().name === 'settings') tvsShow(c);
    }), SHOW_MS);
  }

  /** The focused section stays in the list's view, with a neighbour or two around it. Under a mouse the list stands still:
   *  a press that moved it put the neighbour under the pointer. */
  function tvsScroll(it) {
    var list = tvs.list;
    if (!it || !list) return;
    var room = it.matches('.mxu-tvs__item:hover') ? 0 : it.offsetHeight * 2; // a bare :hover is for links only here (quirks mode)
    var top = it.offsetTop;
    var bottom = top + it.offsetHeight;
    if (top - room < list.scrollTop) list.scrollTop = Math.max(0, top - room);
    else if (bottom + room > list.scrollTop + list.clientHeight) list.scrollTop = bottom + room - list.clientHeight;
  }

  function tvsShow(c) {
    var f = tvs.folders[c];
    if (!f) return;
    clearTimeout(tvs.timer);
    tvsDrop();
    tvs.shown = c;
    tvsHead(c);
    if (f.hasAttribute('data-static')) tvsStatic(c);
    else Lampa.Settings.create(c);
    if (Lampa.Controller.enabled().name !== 'settings') Lampa.Controller.toggle('settings');
  }

  function tvsHead(c) {
    var title = tvs.side.querySelector('.mxu-tvs__title');
    title.textContent = folderTitle(c);
    fitTitle(title);
    tvs.side.querySelector('.mxu-tvs__descr').textContent = (desk && c === 'interface' ? T('Язык, размер и вид для ПК') : SECTION_DESCR[c]) || '';
    each(qa('.mxu-tvs__item', tvs.list), function (it) { it.classList.toggle('is-on', it.getAttribute('data-component') === c); });
  }

  /** The name on one line in the canvas's size or smaller; a long one on two lines. */
  function fitTitle(el) {
    var sizes = [56, 50, 44, 40, 36, 32];
    el.classList.remove('is-two');
    for (var i = 0; i < sizes.length; i++) {
      el.style.fontSize = 'calc(' + sizes[i] + ' * var(--u))';
      if (el.scrollWidth <= el.clientWidth + 1) return;
    }
    el.style.fontSize = '';
    el.classList.add('is-two');
  }

  /** A section that is a window of its own (extensions): it opens on OK. */
  function tvsStatic(c) {
    var body = Lampa.Settings.render().find('.settings__body');
    body.empty();
    body.append(make('div', 'mxu-tvs__static', '<p>' + T('«{name}» открывается отдельным окном.', { name: esc(folderTitle(c)) }) + '</p>' +
      '<p class="mxu-tvs__static-hint"><span class="mxu-tvs__key">' + (pc ? 'Enter' : 'OK') + '</span>' + T('открыть') + '</p>'));
  }

  function tvsEnter(c) {
    var f = tvs.folders[c];
    if (!f || !settingsOpen()) return;
    clearTimeout(tvs.timer);
    tvs.focus = c;
    if (f.hasAttribute('data-static')) {
      fire(f, 'hover:enter'); // Lampa's (or the plugin's) own window
      return;
    }
    if (c !== tvs.shown || !tvs.back) tvsShow(c);
    if (tvs.back) Lampa.Controller.toggle('settings_component');
  }

  /** The shown section goes: Lampa's own back cleans its component up (its way back muted: the remote stays). */
  function tvsDrop() {
    var back = tvs.back;
    var nested = tvs.nested;
    tvs.back = null;
    tvs.nested = false;
    tvs.shown = '';
    if (paramsObserver) paramsObserver.disconnect();
    paramsObserver = null;
    if (back && !nested) {
      var C = Lampa.Controller;
      var toggle = C.toggle;
      C.toggle = function () {};
      try { back(); } catch (e) { /* gone already */ }
      C.toggle = toggle;
    }
    Lampa.Settings.render().find('.settings__body').empty();
  }

  function tvsClose(to) {
    clearTimeout(tvs.timer);
    Lampa.Controller.toggle(to);
    tvsHide();
    try { Lampa.Activity.mixState(); } catch (e) { /* old Lampa */ }
    Lampa.Settings.listener.send('close');
  }

  /** The panel slides away (its section stays until the next open: nothing empties while it slides). */
  function tvsHide() {
    clearTimeout(tvs.timer);
    document.body.classList.remove('settings--open');
    Lampa.Settings.render().removeClass('animate').removeClass('animate-down');
  }

  /** A section's component: ← and Back go to the sections (it stays on the right), → and ← walk the cards. */
  function tvsComponent(obj) {
    var own = obj.back;
    tvs.back = own;
    tvs.nested = false;
    obj.back = function () {
      if (tvs.nested || !settingsOpen()) return own.apply(this, arguments);
      Lampa.Controller.toggle('settings');
    };
    obj.left = function () {
      if (!tvsCard(-1) && settingsOpen()) Lampa.Controller.toggle('settings');
    };
    obj.right = function () {
      tvsCard(1);
    };
  }

  function tvsCard(d) {
    var f = document.querySelector('.settings__body .mxu-pcard.focus');
    var next = f && (d < 0 ? f.previousElementSibling : f.nextElementSibling);
    if (!next || !next.classList.contains('mxu-pcard')) return false;
    Lampa.Controller.collectionFocus(next, f.parentNode);
    return true;
  }

  /** A section opened past our list (a plugin's Settings.create('its name')): the list and the name follow it. One that
   *  is not in the list says its own name, and the list's section is drawn anew when it is asked for. */
  function tvsFollow(name) {
    if (tvs.nested || name === tvs.shown || !tvs.list || !settingsOpen()) return;
    tvs.shown = name;
    if (tvs.folders[name]) {
      tvs.focus = name;
      tvsHead(name);
      tvsScroll(tvsItem(name));
      return;
    }
    var own = Lampa.SettingsApi && Lampa.SettingsApi.getComponent && Lampa.SettingsApi.getComponent(name);
    if (!own || !own.name) return;
    folderNames[name] = own.name;
    tvsHead(name);
  }

  /** A section opened on the right: its switches, player-ui's cards in «Плеер». */
  function onTvSettings(e) {
    if (!tv || !e || !e.name || e.name === 'main') return;
    tvs.nested = !!(e.params && e.params.onBack);
    tvsFollow(e.name);
    var root = e.body && e.body[0] ? e.body[0] : e.body;
    if (!root || !root.querySelector) return;
    var comp = root.querySelector('.scroll__body > div');
    if (comp && e.name === 'player') playerCards(comp);
    if (comp && e.name === 'interface') {
      lampaLook(comp, desk ? DESK_LAMPA_LOOK : TV_LAMPA_LOOK);
      if (desk) deskLookParams(comp);
    }
    watchParams(root);
    setTimeout(safe(function () { if (document.body.contains(root)) markParams(root); }), 0);
  }

  /** player-ui's «Интерфейс плеера» as the canvas's two cards (its select row stays, hidden, for Lampa). */
  function playerCards(comp) {
    var row = comp.querySelector('.settings-param[data-name="lampac_player_ui"]');
    if (!row || comp.querySelector('.mxu-pcards')) return;
    var shown = row.querySelector('.settings-param__value');
    var saved = Lampa.Storage.get('lampac_player_ui', '');
    var now = saved === 'new' || saved === 'classic' ? saved : (Lampa.Storage.field('lampac_player_ui') === 'classic' ? 'classic' : 'new');
    row.classList.remove('selector');
    row.classList.add('mxu-pcards__src');
    var card = function (v, name, sub) {
      return '<div class="mxu-pcard selector' + (v === now ? ' is-on' : '') + '" data-v="' + v + '" role="radio" aria-checked="' + (v === now) + '">' +
        '<div class="mxu-pcard__pic mxu-pcard__pic--' + v + '" aria-hidden="true"><i><b></b></i></div>' +
        '<div class="mxu-pcard__foot"><div><div class="mxu-pcard__name">' + name + '</div><div class="mxu-pcard__sub">' + sub + '</div></div>' +
        '<span class="mxu-pcard__mark" aria-hidden="true">' + ICON.check + '</span></div></div>';
    };
    var box = make('div', 'mxu-pcards');
    box.innerHTML = '<div class="settings-param-title"><span>' + T('Интерфейс плеера') + '</span></div><div class="mxu-pcards__row" role="radiogroup">' +
      card('new', T('Новый'), T('Серии, озвучка и качество в одном меню')) + card('classic', T('Классический'), T('Как в обычной Лампе')) + '</div>';
    var first = comp.firstElementChild;
    if (first && !first.classList.contains('settings-param-title')) box.appendChild(make('div', 'settings-param-title', '<span>' + T('Воспроизведение') + '</span>'));
    comp.insertBefore(box, comp.firstChild);
    each(qa('.mxu-pcard', box), function (c) {
      onEnter(c, safe(function () {
        var v = c.getAttribute('data-v');
        Lampa.Storage.set('lampac_player_ui', v);
        if (shown) shown.textContent = v === 'classic' ? T('Классический') : T('Новый');
        each(qa('.mxu-pcard', box), function (x) {
          x.classList.toggle('is-on', x === c);
          x.setAttribute('aria-checked', String(x === c));
        });
      }));
    });
    // Lampa's scroll follows the focus of the rows it knows: the cards too
    try { Lampa.Params.listener.send('update_scroll'); } catch (e) { /* old Lampa */ }
  }

  /** What OK and the back key do, under the right side. */
  function tvsKeys(where, ok) {
    if (!tvs.keys) return;
    var back = '<span class="mxu-tvs__key mxu-tvs__key--icon">' + ICON.back + '</span>';
    var key = pc ? 'Enter' : 'OK';
    tvs.keys.innerHTML = where === 'side'
      ? '<span><span class="mxu-tvs__key">' + key + '</span>' + T('открыть') + '</span><span><span class="mxu-tvs__key">' + (pc ? 'Esc' : T('Назад')) + '</span>' + T('закрыть') + '</span>'
      : '<span><span class="mxu-tvs__key">' + key + '</span>' + esc(ok || T('изменить')) + '</span><span>' + back + T('к разделам') + '</span>';
  }

  function onTvsHint(e) {
    var el = e.target;
    if (!tvs.keys || !el || !el.closest || !el.closest('.settings__body')) return;
    var type = el.getAttribute('data-type');
    var ok = el.classList.contains('mxu-pcard') ? T('выбрать')
      : type === 'toggle' ? T('переключить')
        : type === 'select' ? T('выбрать')
          : type === 'input' ? T('изменить') : T('открыть');
    tvsKeys('section', ok);
  }

  /** The rail's width in the canvas's px: a TV's keeps the screen's overscan margin, a computer's doesn't. */
  function railUnits() {
    return pc ? 144 : 192;
  }

  /** The rail's width (Lampa sizes it in em): settings and search stand right of it. */
  function railWidth() {
    var rail = document.querySelector('body.menu--always .wrap__left');
    // on a TV the rail is tv.css's 192 (a computer's: pc.css's 144; a measure taken while the menu opens or the
    // settings come caught it halfway and left the pages too wide)
    var w = rail ? (tv ? Math.round(railUnits() * tvUnit()) : rail.offsetWidth) : 0;
    document.body.style.setProperty('--mxu-rail', (w || 0) + 'px');
  }

  // ------------------------------------------------------------------ TV rows in a window wider than 16:9

  /** Lampa draws a row's first 7 cards on a TV (more as the remote goes right): 7 fill a 16:9 screen, a wider window
   *  (a browser's, the cards smaller there: tv.css --u takes the height) had an empty end. A row born in such a
   *  window gets as many as it holds. */
  function tvLines() {
    var map = Lampa.Maker && typeof Lampa.Maker.map === 'function' ? Lampa.Maker.map('Line') : null;
    var items = map && map.Items;
    if (!items || typeof items.onInit !== 'function' || items.onInit.__mxu) return;
    var init = items.onInit;
    items.onInit = function () {
      init.apply(this, arguments);
      var wide = (window.innerWidth / window.innerHeight) / (16 / 9);
      if (pc && this.tv && this.view === 7) {
        // a computer's cards are smaller: as many as the window holds (a card and its gap: 247 of the canvas)
        var u = tvUnit();
        this.view = Math.max(7, Math.ceil((window.innerWidth - railUnits() * u) / (247 * u)) + 1);
      } else if (pc && this.tv && this.view === 3) {
        // wide cards (Lampa: 3 of them): two of the others and a gap each
        this.view = Math.max(6, Math.ceil(window.innerWidth / (494 * tvUnit())) + 1);
      } else if (this.tv && this.view === 7 && wide > 1.02) this.view = Math.ceil(7 * wide) + 1;
    };
    items.onInit.__mxu = true;
    var create = items.onCreate;
    if (typeof create === 'function') {
      items.onCreate = function () {
        create.apply(this, arguments);
        // a computer pages a row by the mouse (pcFill): the row's scroll knows its line
        var sc = this.scroll && typeof this.scroll.render === 'function' ? this.scroll.render(true) : null;
        if (sc) sc.__mxuLine = this;
      };
    }
  }

  // ------------------------------------------------------------------ TV search: the keyboard left, results right

  var tvSources = null;  // Lampa's search sources (its tabs and results), sent with the search's «sources» event

  /** Lampa's controllers as they are added: a settings section's (tvsComponent), and search's — the canvas puts the
   *  results right of the keyboard, so the remote goes there too: → from a row's last key opens the source tabs, ←
   *  from the first tab goes back to the keyboard. Lampa's own ↓ / ↑ between them stay. */
  function tvControllers() {
    var C = Lampa.Controller;
    if (!C || typeof C.add !== 'function' || C.add.__mxu) return;
    var add = C.add;
    var wrapped = function (name, obj) {
      try {
        if (obj && name === 'settings_component') tvsComponent(obj);
        if (obj && name === 'items_line' && tvBox && window.MxRows) window.MxRows.control(obj);
        // the title page: ↓ from the buttons goes to the canvas's tabs (Lampa's blocks under them are off screen)
        if (obj && name === 'full_start' && typeof obj.down === 'function') obj.down = edge(obj.down, function () {
          var ft = activeFt();
          if (!ft || !ft.low) return false;
          ft.inSeasons = false;
          C.toggle('mxu_ftabs');
          return true;
        });
        if (obj && document.body.classList.contains('search--open')) {
          if (document.querySelector('.main-search .search__bar')) searchKeys(name, obj);
          if (name === 'keybord' && typeof obj.right === 'function') obj.right = edge(obj.right, function () {
            var f = document.querySelector('.main-search .search__keypad .hg-button.focus');
            var next = f && f.nextElementSibling;
            while (next && !next.classList.contains('hg-button')) next = next.nextElementSibling;
            if (!f || next || !tvSources || typeof tvSources.toggle !== 'function') return false;
            tvSources.toggle();
            return true;
          });
          if (name === 'search_sources' && typeof obj.left === 'function') obj.left = edge(obj.left, function () {
            var f = document.querySelector('.main-search .search__sources .search-source.focus');
            var prev = f && f.previousElementSibling;
            while (prev && !prev.classList.contains('search-source')) prev = prev.previousElementSibling;
            if (!f || prev) return false;
            C.toggle('keybord');
            return true;
          });
        }
      } catch (e) { /* Lampa's own move */ }
      return add.apply(this, arguments);
    };
    wrapped.__mxu = true;
    C.add = wrapped;
  }

  /** Lampa 3.5.5 has the voice, the query and the last searches in one line over the keyboard. The look's search has
   *  them one under another: on a TV the query, the voice and the last searches, the keyboard (tv.css breaks the line in
   *  two, searchKeys has its keys); with a field to type into (a computer, a phone, a set's own keyboard) the field, then
   *  the last searches. The older Lampa has that order already. */
  function searchShape(sources) {
    var body = document.querySelector('.main-search .search__body');
    var bar = body && body.querySelector('.search__bar');
    if (!bar || bar.querySelector('.search__input')) return;
    var after = bar.nextSibling;
    each(['.search__keypad', '.search__history'], function (part) {
      var el = bar.querySelector(part);
      if (el) body.insertBefore(el, after);
    });
    bar.classList.add('mxu-top'); // Lampa scrolls to it: the page's top
    // ↓ from the field: the last searches first, they lie under it (Lampa's are beside it and it goes past them)
    var toggle = sources.toggle;
    sources.toggle = function (fromField) {
      if (fromField === true && (Lampa.Controller.enabled() || {}).name !== 'search_history' && searchSeen('.search__history .selector')) sources.listener.send('up');
      else toggle.apply(this, arguments);
    };
  }

  /** Is any of them on the screen? Without a query the sources are not, with one the last searches. */
  function searchSeen(sel) {
    return qa('.main-search ' + sel).some(function (k) { return k.offsetParent !== null; });
  }

  /** The keys of the search's lines (searchShape). */
  function searchKeys(name, obj) {
    var C = Lampa.Controller;
    var go = function (dir) {
      var N = window.Navigator;
      if (!N || typeof N.canmove !== 'function' || !N.canmove(dir)) return false;
      N.move(dir);
      return true;
    };
    var query = document.querySelector('.main-search .search__bar .search__input');
    if (name === 'search_history' && query) {
      // a TV: the letters, over them the voice and the last searches, over those the query. Lampa has the query and the
      // buttons in one line; on the query ← → move its cursor (3.5.6), past its end → opens the source tabs, as from the
      // last of the buttons
      var at = function () { return document.querySelector('.main-search .focus'); };
      var over = function (key) { // the button nearest to it sideways
        var r = key.getBoundingClientRect();
        var x = r.left + r.width / 2;
        var far = function (k) { var b = k.getBoundingClientRect(); return Math.max(b.left - x, x - b.right, 0); };
        return qa('.main-search .search__bar .selector').filter(function (k) { return k !== query && k.offsetParent !== null; })
          .sort(function (a, b) { return far(a) - far(b); })[0];
      };
      var put = function (key) {
        if (key) C.collectionFocus(key, query.parentNode);
        return !!key;
      };
      var under = null;
      var own = { toggle: obj.toggle, right: obj.right };
      obj.toggle = function () {
        var from = at();
        own.toggle.apply(this, arguments);
        if (from && from !== query && at() === query) put(over(from));
      };
      obj.up = edge(obj.up, function () {
        if (at() === query || !query.classList.contains('selector')) return false;
        under = at();
        return put(query);
      });
      obj.down = edge(obj.down, function () {
        return at() === query && put(under && under.offsetParent ? under : over(query));
      });
      obj.right = function () {
        if (at() === query) {
          var before = query.firstChild.data;
          own.right.apply(this, arguments);
          if (query.firstChild.data !== before) return;
        } else if (go('right')) return;
        if (tvSources) tvSources.toggle();
      };
    } else if (name === 'search_history') {
      obj.up = edge(obj.up, function () {
        if (!go('up')) C.toggle('keybord');
        return true;
      });
      obj.down = edge(obj.down, function () { return go('down') || !searchSeen('.search-source'); });
    } else if (name === 'search_sources' && !query) {
      obj.up = edge(obj.up, function () {
        if (searchSeen('.search__history .selector')) return false;
        C.toggle('keybord');
        tvSources.listener.send('toggle', {}); // the page back at its top
        return true;
      });
    }
  }

  function edge(own, jump) {
    return function () {
      var done = false;
      try { done = jump(); } catch (e) { done = false; }
      if (!done) return own.apply(this, arguments);
    };
  }

  var stickObserver = null;

  /** The keyboard stays while the results are walked: Lampa moves its search scroll by a transform, the left side
   *  gets the same move back (the same 0.3 s, so it stands still). */
  function onTvSearch() {
    railWidth();
    heroLeft();
    if (pc) pcSearch();
    if (tvBox) {
      tvKeys();
      searchSeed();
    }
    if (stickObserver) stickObserver.disconnect();
    stickObserver = null;
    var body = document.querySelector('.main-search > .scroll > .scroll__content > .scroll__body');
    var holder = body && body.querySelector('.search__body');
    if (!holder || !window.MutationObserver) return;
    var sync = function () {
      var m = /translate3d\(\s*-?[\d.]+px,\s*(-?[\d.]+)px/.exec(body.getAttribute('style') || '');
      var y = m ? -parseFloat(m[1]) : 0;
      holder.style.setProperty('--mxu-stick', (y > 0 ? y : 0) + 'px');
    };
    stickObserver = new MutationObserver(safe(sync));
    stickObserver.observe(body, { attributes: true, attributeFilter: ['style'] });
    sync();
  }

  // i18n-off: letters on the keys, not words
  var KEYS_LAST = '{MIC} {LANG} {SIM} {SPACE} {BKSP}';
  var KEYS = {
    'default': ['а б в г д е ё', 'ж з и й к л м', 'н о п р с т у', 'ф х ц ч ш щ ъ', 'ы ь э ю я . -'],
    uk: ['а б в г ґ д е', 'є ж з и і ї й', 'к л м н о п р', 'с т у ф х ц ч', "ш щ ь ю я ' -"],
    be: ['а б в г д е ё', 'ж з і й к л м', 'н о п р с т у', 'ў ф х ц ч ш ы', "ь э ю я ' . -"],
    en: ['a b c d e f g', 'h i j k l m n', 'o p q r s t u', "v w x y z ' -"],
    he: ['ז ו ה ד ג ב א', 'נ מ ל כ י ט ח', 'ש ר ק צ פ ע ס', '. ץ ף ן ם ך ת'], // read from the right
    sim: ['1 2 3 4 5 6 7', '8 9 0 . , - :', "! ? & ' ( ) /"]
  };
  // i18n-on

  /** The keyboard of a TV's search: the alphabet, seven keys in a row and one last row for all of them. Lampa's three
   *  rows of a typewriter have up to 14 keys: small ones, a long way for the remote, and half a screen empty under them.
   *  (Lampa's rows of one search are gone with it; the older Lampa kept one set for every search.) */
  function tvKeys() {
    var pad = document.querySelector('.main-search .search__keypad .simple-keyboard');
    var all = window.SimpleKeyboardInstances;
    var board = null;
    for (var k in all) if (all[k] && all[k].keyboardDOM === pad) board = all[k];
    var rows = pad && board && board.options && board.options.layout;
    if (!rows || !rows['default'] || typeof board.render !== 'function') return; // the set's own keyboard
    pad.parentNode.classList.add('mxu-keys');
    if (rows['default'][0] !== KEYS['default'][0]) {
      // a key that nothing listens to is no key
      var mic = /\{MIC\}/.test(rows['default'].join(' ')) &&
        (Lampa.Platform.is('android') || !!(window.SpeechRecognition || window.webkitSpeechRecognition));
      var last = mic ? KEYS_LAST : KEYS_LAST.replace('{MIC} ', '');
      for (var name in rows) if (!KEYS[name]) delete rows[name];
      for (name in KEYS) rows[name] = KEYS[name].concat(name === 'sim' ? last.replace('{SIM}', '{ABC}') : last);
    }
    if (board.options.display) board.options.display['{SIM}'] = '123';
    var lang = Lampa.Storage.get('keyboard_default_lang', Lampa.Storage.get('language', 'ru'));
    board.options.layoutName = lang === 'ru' ? 'default' : rows[lang] ? lang : 'en';
    board.render(); // by hand: a name that stays the same changes nothing for setOptions
    Lampa.Controller.toggle('keybord'); // its new keys
    Lampa.Controller.collectionFocus(pad.querySelector('.hg-button'), $(pad));
  }

  /** Nothing typed yet: the right half was black. Lampa shows a source's last results there for a day; without them it
   *  is what people watch now, put where Lampa keeps those. */
  function searchSeed() {
    var C = Lampa.Cache;
    var kept = ['search_cub_last', 'search_tmdb_last'];
    if (!C || typeof C.getData !== 'function' || typeof C.rewriteData !== 'function') return;
    C.getData('other', kept[0], 60 * 24).then(safe(function (had) {
      if (had) return;
      var rows = [null, null];
      var left = 2;
      var row = function (i, title, method) {
        var done = safe(function (json) {
          var list = ((json && json.results) || []).filter(function (it) {
            return it.poster_path && !it.adult && it.media_type !== 'person';
          });
          each(list, function (it) { it.source = 'tmdb'; });
          if (list.length) rows[i] = { title: title, results: list, total_pages: 1 };
          if (--left) return;
          var data = JSON.stringify(rows.filter(Boolean));
          if (data === '[]') return;
          Promise.all(kept.map(function (k) { return C.rewriteData('other', k, JSON.parse(data)); })).then(safe(function () {
            var line = document.querySelector('.main-search .search__input');
            if (tvSources && line && !line.classList.contains('filled')) tvSources.search('');
          }))['catch'](function () { /* no storage: as it was */ });
        });
        tmdb(method, done, done);
      };
      row(0, T('Сейчас смотрят'), 'trending/all/day');
      row(1, T('Сейчас в кино'), 'movie/now_playing');
    }))['catch'](function () { /* no storage: as it was */ });
  }

  function offTvSearch() {
    tvSources = null;
    heroTakes();
    if (stickObserver) stickObserver.disconnect();
    stickObserver = null;
  }

  // The canvas's rail is Lampa's menu: the canvas's sections only, in its order and with its icons (Поиск, Главная,
  // Фильмы, Сериалы, Мультфильмы, Моё, Смотреть вместе, Настройки), the section on screen marked; Lampa's other
  // items leave the remote's path (no .selector) and open from «Все разделы» (the open rail only). On top the mark
  // (with the wordmark when open), at the bottom the profile (the local account's head button).
  var RAIL = ['mxu_search', 'main', 'movie', 'tv', 'cartoon', 'favorite', 'mxu_wt', 'settings', 'mxu_more'];
  var RAIL_NAME = { mxu_search: T('Поиск'), favorite: T('Моё'), mxu_wt: T('Смотреть вместе'), mxu_more: T('Все разделы') };

  function railSvg(inner) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }

  var RAIL_ICON = {
    mxu_search: railSvg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>'),
    main: railSvg('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
    movie: railSvg('<path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'),
    tv: railSvg('<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 21h8M12 17v4"/>'),
    cartoon: railSvg('<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'),
    favorite: railSvg('<path d="M6 3h12v18l-6-4-6 4z"/>'),
    mxu_wt: railSvg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'),
    settings: railSvg('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'),
    mxu_more: railSvg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>')
  };

  function railAction(it) {
    return it.getAttribute('data-mxu-rail') || it.getAttribute('data-action') || '';
  }

  function railItem(key, action) {
    var li = make('li', 'menu__item selector mxu-rail-own', '<div class="menu__ico"></div><div class="menu__text">' + esc(RAIL_NAME[key]) + '</div>');
    li.setAttribute('data-mxu-rail', key);
    onEnter(li, safe(action));
    return li;
  }

  /** Lampa's head buttons of other plugins: «Смотреть вместе» (WatchTogether), the local account. */
  function wtButton() {
    var found = null;
    each(qa('.head .head__action'), function (b) {
      if (!found && /watch\s*together|вместе/i.test(b.getAttribute('title') || '')) found = b;
    });
    return found;
  }

  // Lampa's head buttons and ours: each has its place in this look. Any other one is a plugin's (Head.addIcon, or put
  // there with jQuery): the head's icons are not shown here, so those open from «Ещё».
  var HEAD_OWN = /(^|\s)(open--(search|settings|profile|friends|localaccount|broadcast|notice)|notice--icon|full--screen|mxd-head-\S*|mxu-\S*)(\s|$)/;

  /** [{ el, title, icon }]: the plugins' head buttons that are shown now (a page's filter comes and goes with it). */
  function plugHeads() {
    var out = [];
    var wt = wtButton();
    each(qa('.head .head__action'), function (b) {
      if (b === wt || HEAD_OWN.test(b.className) || b.classList.contains('hide') || b.style.display === 'none') return;
      var name = b.getAttribute('title') || b.getAttribute('aria-label') || b.getAttribute('data-title') || b.textContent || '';
      name = name.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 60);
      if (!name) name = b.classList.contains('head__settings') ? T('Фильтр') : T('Кнопка расширения');
      var pic = b.querySelector('svg, img');
      if (!b.__mxuHead) b.__mxuHead = 'h:' + (++headSeen);
      out.push({ el: b, key: b.__mxuHead, title: name, icon: pic ? pic.outerHTML : '' });
    });
    return out;
  }

  var headSeen = 0;

  function profileButton() {
    return document.querySelector('.head .open--localaccount') || document.querySelector('.head .open--profile:not(.hide)');
  }

  var railBusy = false;
  // Lampa gives its menu items their handlers on its own «ready», to those with .selector, and our «ready» may run
  // before that: until then no item leaves the remote's path, or it stays dead («Все разделы», «Ещё»)
  var menuBound = !!window.appready;

  function tvRailItems() {
    if (railBusy) return;
    railBusy = true;
    try {
      railBuild();
      railMe();
    } finally {
      railBusy = false;
    }
    railActive();
  }

  function railBuild() {
    var box = document.querySelector('.menu');
    var lists = box ? qa('.menu__list', box) : [];
    if (!lists.length) return;
    var first = lists[0];
    var settings = box.querySelector('.menu__item[data-action="settings"]');
    var last = (settings && settings.parentNode) || lists[lists.length - 1];
    if (!box.querySelector('[data-mxu-rail="mxu_search"]')) {
      first.insertBefore(railItem('mxu_search', function () { Lampa.Search.open(); }), first.firstChild);
    }
    if (wtButton() && !box.querySelector('[data-mxu-rail="mxu_wt"]')) {
      last.appendChild(railItem('mxu_wt', function () { press(wtButton()); }));
    }
    if (!box.querySelector('[data-mxu-rail="mxu_more"]')) last.appendChild(railItem('mxu_more', railMore));
    each(qa('.menu__item', box), function (it) {
      var key = railAction(it);
      var n = RAIL.indexOf(key);
      if (n < 0) {
        it.classList.add('mxu-rail-off');
        if (menuBound) {
          it.classList.remove('selector');
          it.classList.remove('focus');
        }
        return;
      }
      it.classList.add('mxu-rail-keep');
      if (it.style.order !== String(n)) {
        it.style.order = String(n);
        it.style.setProperty('--i', n); // its turn in the wave of the names (tv.css)
      }
      var ico = it.querySelector('.menu__ico');
      if (ico && !ico.getAttribute('data-mxu')) {
        ico.setAttribute('data-mxu', '1');
        ico.innerHTML = RAIL_ICON[key];
      }
      var text = it.querySelector('.menu__text');
      if (text && RAIL_NAME[key] && text.textContent !== RAIL_NAME[key]) text.textContent = RAIL_NAME[key];
    });
    var left = document.querySelector('.wrap__left');
    if (left && !left.querySelector('.mxu-rail-mark')) {
      left.appendChild(make('div', 'mxu-rail-mark', '<img class="mxu-rail-mark__m" src="' + ASSETS + 'mark.png" alt="" width="48" height="40">' +
        '<img class="mxu-rail-mark__w" src="' + ASSETS + 'wordmark.png" alt="Movixio" width="150" height="31">'));
    }
    if (left && tvBox && !left.querySelector('.mxu-rail-plate')) safe(railPlate)(left);
  }

  /** A TV: the light under the remote is one for the whole menu and glides from line to line. Where a line stands is
   *  counted (the rail's measures, tv.css), not measured: asking the page would lay it out in the middle of a key. */
  function railPlate(left) {
    var box = make('div', 'mxu-rail-plate', '<i></i>');
    var plate = box.firstChild;
    var live = false; // the menu is open and the light stands in it: only then it glides
    left.insertBefore(box, left.firstChild);
    document.addEventListener('hover:focus', safe(function (e) {
      var it = e.target && e.target.classList;
      if (!it || !left.contains(e.target)) return;
      var y = 'calc(100vh - 118 * var(--u))'; // the profile: 64 high, 54 from the bottom
      if (!it.contains('mxu-rail-me')) {
        var n = qa('.menu__item.mxu-rail-keep', left).filter(function (x) {
          return !x.classList.contains('hide') && !x.classList.contains('hidden') && +x.style.order < +e.target.style.order;
        }).length;
        y = 'calc(' + (214 + n * 74) + ' * var(--u))';
      }
      if (!live) {
        live = true;
        plate.style.transition = 'none';
        requestAnimationFrame(function () { requestAnimationFrame(function () { plate.style.transition = ''; }); });
      }
      plate.style.transform = 'translate3d(0, ' + y + ', 0)';
    }), true);
    Lampa.Controller.listener.follow('toggle', function (e) {
      if (e.name !== 'menu' && e.name !== 'select') live = false;
    });
  }

  /** «Все разделы»: Lampa's menu items the rail doesn't show (and the head's notices), in a picker. */
  function railMore() {
    var items = [];
    each(qa('.menu .menu__item.mxu-rail-off'), function (it) {
      if (it.classList.contains('hide') || it.classList.contains('hidden')) return; // («hidden»: Lampa's editor of the menu)
      var name = ((it.querySelector('.menu__text') || it).textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
      if (name) items.push({ title: name, el: it });
    });
    var bell = document.querySelector('.head .notice--icon');
    if (bell && !bell.classList.contains('hide')) items.push({ title: T('Уведомления'), el: bell });
    each(plugHeads(), function (h) { items.push({ title: h.title, el: h.el, icon: h.icon, template: h.icon ? 'selectbox_icon' : '' }); });
    // opened by the mouse (a computer: the rail under the pointer, not the remote's open menu): back to the page
    var back = pc && !document.body.classList.contains('menu--open') ? 'content' : 'menu';
    Lampa.Select.show({
      title: T('Все разделы'),
      items: items,
      onBack: function () {
        Lampa.Controller.toggle(back);
      },
      onSelect: safe(function (a) {
        Lampa.Controller.toggle(back);
        press(a.el);
      })
    });
  }

  /** The profile at the rail's bottom: the account's letter (or a figure), «Мой профиль» and who when open. */
  function railMe() {
    var left = document.querySelector('.wrap__left');
    if (!left) return;
    var me = left.querySelector('.mxu-rail-me');
    var btn = profileButton();
    if (!btn) {
      if (me) me.style.display = 'none';
      return;
    }
    if (!me) {
      me = make('div', 'mxu-rail-me selector', '<span class="mxu-rail-me__ava"></span><span class="mxu-rail-me__text">' +
        '<span class="mxu-rail-me__name"></span><span class="mxu-rail-me__sub"></span></span>');
      onEnter(me, safe(function () { press(profileButton()); }));
      me.style.setProperty('--i', RAIL.length);
      left.appendChild(me);
    }
    me.style.display = '';
    var email = '';
    try {
      email = String(Lampa.Storage.get('account_email', '') || '');
    } catch (e) { /* no account */ }
    var ava = me.querySelector('.mxu-rail-me__ava');
    var letter = email ? email.charAt(0).toUpperCase() : '';
    if (ava.getAttribute('data-l') !== letter) {
      ava.setAttribute('data-l', letter);
      if (letter) ava.textContent = letter;
      else ava.innerHTML = ICON.user;
    }
    me.querySelector('.mxu-rail-me__name').textContent = email ? T('Мой профиль') : T('Войти');
    me.querySelector('.mxu-rail-me__sub').textContent = email || T('через Telegram');
  }

  /** The rail opened: the profile joins the remote's path, → and Back return where it was opened from, and opened
   *  from a page the remote starts on the section on screen. */
  function onMenuOpen(prev) {
    var C = Lampa.Controller;
    railMe();
    var me = document.querySelector('.wrap__left .mxu-rail-me');
    if (me && me.style.display !== 'none') C.collectionAppend(me);
    var ctl = C.enabled().controller;
    if (ctl && !ctl.__mxu) {
      ctl.__mxu = true;
      var ret = function () {
        C.toggle(menuReturn());
      };
      ctl.right = ret;
      ctl.back = ret;
    }
    if (prev && prev !== 'menu' && PAGE_CTRL.indexOf(prev) >= 0) {
      menuFrom = prev;
      railActive();
      var on = document.querySelector('.menu .menu__item.mxu-rail-on');
      if (on) C.collectionFocus(on, document.querySelector('.menu'));
    }
  }

  /** Where → or Назад in the open rail sends the remote: back where it came from (Lampa's own: the page). */
  function menuReturn() {
    if (menuFrom === 'mxu_hero' && heroUsable()) return 'mxu_hero';
    if ((menuFrom === 'mxu_ftabs' || menuFrom === 'mxu_frow') && activeFt()) return menuFrom;
    return 'content';
  }

  /** The rail's item of what is on screen. */
  function railActive() {
    var a = '';
    if (settingsOpen()) a = 'settings';
    else if (document.body.classList.contains('search--open')) a = 'mxu_search';
    else {
      var act = (Lampa.Activity && Lampa.Activity.active && Lampa.Activity.active()) || {};
      if (act.component === 'main') a = 'main';
      else if (act.component === 'category') a = act.url === 'tv' ? 'tv' : act.url === 'movie' ? (String(act.genres) === '16' ? 'cartoon' : 'movie') : '';
      else if (act.component === 'bookmarks' || act.component === 'favorite') a = 'favorite';
    }
    each(qa('.menu .menu__item'), function (it) { it.classList.toggle('mxu-rail-on', !!a && railAction(it) === a); });
  }

  /** Plugins add their menu items and head buttons later: the rail follows. */
  function railWatch() {
    var box = document.querySelector('.menu');
    var head = document.querySelector('.head .head__actions'); // not the whole head: its clock ticks
    if (!window.MutationObserver) return;
    var queued = false;
    var obs = new MutationObserver(function () {
      if (railBusy || queued) return;
      queued = true;
      setTimeout(safe(function () {
        queued = false;
        tvRailItems();
      }), 50);
    });
    if (box) obs.observe(box, { childList: true, subtree: true });
    if (head) obs.observe(head, { childList: true, subtree: true });
  }

  /** The rail is Lampa's own «always show the left menu». The look stands on it (without it our mark lay on «Поиск» and
   *  the rows went under the screen's edge): it is on at every start, the switch is not shown (lampaLook). */
  function tvRail() {
    if (!Lampa.Storage.field('menu_always')) Lampa.Storage.set('menu_always', true);
  }

  /** Posters at Lampa's «высокое» (w500) on a TV, once: the default w300 is soft on a big screen up close. Not on a
   *  1 GB box with a 1080p screen (a 222 poster is sharp from 300 there); the person can set it back in Lampa's
   *  settings («Качество постеров»). */
  function tvPosters() {
    if (Lampa.Storage.get('mxu_tv_posters', '')) return;
    Lampa.Storage.set('mxu_tv_posters', '1');
    var card = screenPx() * 222 / 1920;
    if ((roomy() || card > 300) && Lampa.Storage.field('poster_size') === 'w300') Lampa.Storage.set('poster_size', 'w500');
  }

  // ------------------------------------------------------------------ a computer: the TV's look, a mouse, a keyboard

  // A computer (the owner's call, 2026-12-18) gets the TV's look with the rail, sized for a screen at arm's length
  // (pcUnit: more of the rows in a window), made for a mouse: what the pointer is on lights up (the remote's white
  // plate shows while the arrow keys are in use: body.mxu-kbd), a card under the pointer tells about itself in the
  // panel, the wheel walks the rows (a row a notch), round arrows at a row's ends page it (so does a touchpad's
  // sideways swipe), the rail opens under the pointer, the hero turns by its arrows and dots and holds still under the
  // pointer, search takes the keyboard at once, a right click is a card's menu, «/» opens search. pc.css over tv.css.

  var PC_NAV_KEYS = [9, 13, 27, 33, 34, 37, 38, 39, 40];
  var pcPointer = { x: -1, y: -1 };
  var pcFresh = null;    // the key that brought the keys into use: it only shows where they are (deskLandKey)
  var pcDead = null;     // what a press came down on while Lampa kept the pointer off the page (pcPress)
  var pcPlaces = null;   // where the lists of the page a «back» returns to stand (pcLeave)
  var pcArr = null;      // the pair of row arrows, moved into the row under the pointer
  var pcWheelAt = 0;     // when the wheel last walked a row
  var pcWheelSeen = 0;   // when the wheel last turned (anything)
  var pcOverLate = false; // a pointer-over skipped while the wheel turned
  var pcWheelLast = 0;   // its last event
  var pcWheelSum = 0;    // a touchpad's small steps add up to a notch
  var pcWheelWay = null; // what the turn under way moves: a row (pcRow) or the page ({ box: null })

  function pcKbd() {
    return document.body.classList.contains('mxu-kbd');
  }

  /** The keyboard or the mouse: the arrow keys bring the remote's white plate back, the mouse takes it away. */
  function pcInput() {
    document.addEventListener('keydown', function (e) {
      if (PC_NAV_KEYS.indexOf(e.keyCode) < 0 || pcKbd()) return;
      bodyClass('mxu-kbd', true);
      pcFresh = e;
    }, true);
    document.addEventListener('mousemove', function (e) {
      var dx = e.clientX - pcPointer.x;
      var dy = e.clientY - pcPointer.y;
      pcPointer.x = e.clientX;
      pcPointer.y = e.clientY;
      // the page moving under a resting pointer is no move of the mouse
      if (dx * dx + dy * dy > 16) pcMouse(e);
      if (desk) safe(deskMoved)(e);
      // the wheel slid the page under the pointer: the mouse moving now tells what it is over
      if (pcOverLate && dx * dx + dy * dy > 4 && Date.now() - pcWheelSeen >= 450) safe(pcOver)(e);
    }, true);
    document.addEventListener('mousedown', safe(function (e) {
      keyAt = Date.now(); // a click is the person using the page, like a key (the hero no longer claims the remote)
      pcMouse(e);
    }), true);
    document.addEventListener('mouseover', safe(pcOver), true);
    document.addEventListener('pointerdown', safe(pcPress), true);
    document.addEventListener('click', safe(pcPressed), true);
    document.addEventListener('click', safe(pcClick), true);
    document.addEventListener('wheel', safe(pcWheel), { capture: true, passive: false });
    document.addEventListener('contextmenu', safe(pcContext), true);
    document.addEventListener('keydown', safe(pcSlash), true);
    document.addEventListener('keyup', safe(pcSearchUp), true);
    try {
      Lampa.Activity.listener.follow('backward', safe(pcLeave));
      Lampa.Listener.follow('activity', safe(pcReturn));
    } catch (e) { /* old Lampa */ }
  }

  /** What is under the pointer. Lampa takes the pointer off the whole page with any key until the mouse moves (its
   *  HoverSwitcher: «* { pointer-events: none }»), so a mouse at rest turned its wheel and pressed over nothing. Lampa's
   *  own sign that the mouse is back puts the page under it again. */
  function pcUnder(e) {
    var root = document.documentElement;
    if (e.target !== root) return e.target;
    root.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, view: window, clientX: e.clientX, clientY: e.clientY }));
    return document.elementFromPoint(e.clientX, e.clientY) || root;
  }

  /** A press that came down while the page was away from the pointer (pcUnder): its click would go to the document. */
  function pcPress(e) {
    pcDead = null;
    if (e.button || e.target !== document.documentElement) return;
    var el = pcUnder(e);
    if (el !== document.documentElement) pcDead = el;
  }

  function pcPressed(e) {
    var el = pcDead;
    pcDead = null;
    if (!el || e.target !== document.documentElement) return;
    pcStop(e);
    var to = document.elementFromPoint(e.clientX, e.clientY);
    if (!to || !(to === el || to.contains(el) || el.contains(to))) return;
    if (/^(INPUT|TEXTAREA)$/.test(to.tagName)) to.focus();
    to.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: e.clientX, clientY: e.clientY }));
  }

  // Lampa's windows that are elements of their own over the whole page: the extensions, a line to type into
  var PC_WINDOWS = 'body > .extensions, body > .settings-input';

  /** Lampa's windows as they come. A line to type into (a server's address, a name): «Отмена» leaves the setting as it
   *  was (Lampa's emptied it). On a computer it is a window in the middle, a notice and the extensions have a ✕, and the
   *  extensions put the top bar away: it lay over their heading and opened pages under them. */
  function windowsWatch() {
    var look = safe(function () {
      each(qa('body > .settings-input'), lineWindow);
      if (!desk) return;
      var ext = document.querySelector('body > .extensions'); // its arrow scrolls away with the page
      each(qa('body > .modal:not(.modal--full) .modal__content').concat(ext || []), function (box) {
        deskCloseBtn(box, T('Закрыть'), function () { Lampa.Controller.back(); });
      });
      bodyClass('mvx-over', !!ext);
    });
    new MutationObserver(look).observe(document.body, { childList: true });
    look();
    // which setting the line is for: Lampa's window has no name
    if (pc || phone) document.addEventListener('hover:enter', safe(rememberParam), true);
  }

  function lineWindow(el) {
    var input = el.querySelector('.simple-keyboard-input');
    if (el.mxuLine || !input) return; // without it: Lampa's drawn keyboard, a TV's
    el.mxuLine = true;
    var was = input.value;
    var cancel = safe(function (e) {
      pcStop(e);
      $(input).val(was).trigger('change');
      Lampa.Controller.back();
    });
    var no = el.querySelector('.simple-keyboard-buttons__cancel');
    if (no) no.addEventListener('click', cancel, true);
    el.classList.add('mxu-line');
    if (!pc && !phone) return;
    if (settingsOpen() && picked.name && Date.now() - picked.at < 1000 && !el.querySelector('.settings-input__title')) {
      el.querySelector('.settings-input__content').insertAdjacentHTML('afterbegin', '<div class="settings-input__title">' + esc(picked.name) + '</div>');
    }
    el.addEventListener(pc ? 'mousedown' : 'click', function (e) { if (e.target === el) cancel(e); });
    el.addEventListener('keydown', function (e) { if (e.keyCode === 27) cancel(e); }, true);
    // the addresses kept in Lampa («Избранное»): the arrow down opens them, a mouse had no way there
    var links = el.querySelector('.settings-input__links:not(.hide)');
    if (links) links.addEventListener('click', safe(function () { Lampa.Controller.move('down'); }));
    if (pc) input.focus();
  }

  /** A press of the mouse: a card opened from a list leaves the page's place at it (pcOpened); beside the settings'
   *  window it closes them whole (Lampa goes a step back: from a section it had to be pressed twice). */
  function pcClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (settingsOpen() && t.closest('.settings__layer')) {
      pcStop(e);
      closeLayers();
      return;
    }
    pcOpened(t.closest('.activity--active .card.selector'));
  }

  /** Where an element is in Lampa's page: the component, its item (a row of a page of rows, a card of a list), the
   *  item's number. */
  function pcPlaceOf(el) {
    var act = Lampa.Activity.active();
    var comp = act && act.activity ? act.activity.component : null;
    var items = comp && comp.items && comp.items.length ? comp.items : [];
    var box = el.closest('.items-line') || el;
    for (var i = 0; i < items.length; i++) {
      var html = null;
      try {
        html = items[i] && typeof items[i].render === 'function' ? items[i].render(true) : null;
      } catch (e) { /* not drawn */ }
      if (html && html.jquery) html = html[0];
      if (html === box) return { comp: comp, item: items[i], i: i, row: box !== el };
    }
    return null;
  }

  /** A card opened with the mouse is where the page is left at, as if the keys had been on it: Lampa's own place stayed
   *  where the keys had last been, and «back» slid the page there. */
  function pcOpened(card) {
    var at = card && pcPlaceOf(card);
    if (!at) return;
    at.comp.active = at.i;
    if (at.row) at.item.last = card;
    else at.comp.last = card;
  }

  /** «Back» is on its way: where the lists of the page under this one stand. Lampa starts that page by its place of the
   *  keys (the row goes to the top); pcReturn puts the lists where the person left them. */
  function pcLeave(e) {
    pcPlacesOff();
    if (!e || !(e.count > 1)) return;
    var all = Lampa.Activity.all();
    var to = all[all.length - 2];
    var slide = to && to.activity && to.component !== 'full' && typeof to.activity.render === 'function' ? to.activity.render(true) : null;
    if (!slide) return;
    var list = [];
    each(qa('.scroll', slide), function (el) {
      var s = el.Scroll;
      if (!s || typeof s.position !== 'function' || typeof s.shift !== 'function') return;
      var k = { s: s, at: s.position(), shift: s.shift };
      // a row that comes or goes above what is on the screen («Продолжить просмотр», bookmark.js) moves the list along
      s.shift = function (n) {
        k.at -= n;
        return k.shift.apply(this, arguments);
      };
      list.push(k);
    });
    pcPlaces = { page: to, list: list };
  }

  function pcPlacesOff() {
    if (pcPlaces) each(pcPlaces.list, function (k) { k.s.shift = k.shift; });
    pcPlaces = null;
  }

  function pcReturn(e) {
    var p = pcPlaces;
    if (!p || !e || e.type !== 'start') return;
    pcPlacesOff();
    if (e.object !== p.page) return;
    each(p.list, function (k) {
      try { k.s.shift(k.s.position() - k.at); } catch (x) { /* that list is gone */ }
    });
    if (desk) deskSettled();
  }

  /** The page's list has been put in its place not by the wheel or the keys: the glide goes on from there. */
  function deskSettled() {
    var sc = deskScrollEl();
    if (!sc) return;
    deskPut(sc, deskPos(sc));
    dsc.back = sc;
    deskTell(sc);
  }

  function pcMouse(e) {
    if (!pcKbd()) return;
    bodyClass('mxu-kbd', false);
    if (e && e.target) pcOver(e); // the card under the pointer tells about itself now
  }

  /** The pointer came onto something: a card of a rows page fills the panel (Lampa's focus stays: moving it would
   *  slide the row under the pointer), the row gets its arrows, the hero holds still under it. */
  function pcOver(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    // the page sliding under a resting pointer is not the pointer coming onto a card (the next move of the mouse is)
    if (Date.now() - pcWheelSeen < 450) {
      pcOverLate = true;
      return;
    }
    pcOverLate = false;
    var h = activeHero();
    if (h) h.hover = !!t.closest('.mxu-thero__btns, .mxu-thero__nav');
    if (pcKbd()) return;
    if (desk) deskOver(t);
    var card = t.closest('.card');
    if (card && !document.body.classList.contains('mxu-hero-on')) onCardFocus({ target: card });
    pcArrowsOn(t);
  }

  /** Something over the page that has its own wheel and keys: the player, a picker, settings, a window, the menu. */
  function pcLayer() {
    if (/\b(settings--open|selectbox--open|menu--open)\b/.test(document.body.className)) return true;
    return !!document.querySelector('body > .modal, ' + PC_WINDOWS) || pcPlayer();
  }

  function pcPlayer() {
    try {
      return !!(Lampa.Player.opened && Lampa.Player.opened());
    } catch (e) { // old Lampa
      return false;
    }
  }

  function pcStop(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  /** How far the wheel was turned, in pixels: a mouse of lines and pages too, Shift turns it sideways. */
  function pcTurn(e) {
    var k = e.deltaMode === 1 ? 40 : 1;
    var dx = (e.deltaX || 0) * (e.deltaMode === 2 ? window.innerWidth * 0.8 : k);
    var dy = (e.deltaY || 0) * (e.deltaMode === 2 ? window.innerHeight * 0.8 : k);
    return e.shiftKey && !dx ? { x: dy, y: 0 } : { x: dx, y: dy };
  }

  // The wheel goes as Lampa's own does: a notch is one step of what is under the pointer, however far it was turned, at
  // most one in 200 ms, and the list slides there by Lampa's own transition (.scroll__body, 0.3 s).
  var NOTCH_MS = 200;

  /** The next step of the wheel: 1, -1, or 0 (too soon after the last one; a touchpad's small moves add up to 30 px). */
  function pcNotch(d) {
    var now = Date.now();
    if (now - pcWheelLast > 300) pcWheelSum = 0;
    if (now - pcWheelLast > 400) pcWheelWay = null;
    pcWheelLast = now;
    if (now - pcWheelAt < NOTCH_MS) return 0;
    pcWheelSum += d;
    if (Math.abs(pcWheelSum) < 30) return 0;
    var dir = pcWheelSum > 0 ? 1 : -1;
    pcWheelSum = 0;
    pcWheelAt = now;
    return dir;
  }

  /** A step of a list of Lampa's, the way its own listener has it: what the list's owner does with the wheel, else by the
   *  list's step. A window with items in it (a notice and its button) walked the items, its words never moved: it goes by
   *  Lampa's step for a window of words. */
  function boxStep(box, dir) {
    var S = box.Scroll;
    if (box.closest('.modal')) return S.wheel(dir * Math.round(window.innerHeight * 0.15));
    var p = typeof S.params === 'function' ? S.params() : null;
    var step = dir * ((p && p.step) || 150);
    if (typeof S.onWheel === 'function') S.onWheel(step);
    else S.wheel(step);
  }

  /** A list under a finger (deskTouch): it goes with the finger, let go it slides on by Lampa's transition. */
  function boxHand(box, px, last) {
    var S = box.Scroll;
    if (last) S.wheel(px);
    else S.shift(px);
    if (Date.now() - (box.__mxTold || 0) < 150) return;
    box.__mxTold = Date.now();
    if (typeof S.onScroll === 'function') S.onScroll(-(S.vieport().position || 0));
    else deskVisible(box);
  }

  /** Lampa's rule for a row under the pointer: on the right half of the screen the wheel goes along its cards. Not when
   *  the whole row is in view, there is nowhere to go along it; a turn that began as the page's stays the page's. */
  function pcAlong(e) {
    if (pcWheelWay && (!pcWheelWay.box || document.body.contains(pcWheelWay.box))) return pcWheelWay.box ? pcWheelWay : null;
    var r = e.clientX > window.innerWidth / 2 ? pcRow(e.target) : null;
    if (r && r.ft && !r.box.closest('.mxu-ft-prow')) r = null; // the tabs, the seasons' strip: the page's
    if (r) {
      var span = pcSpan(r);
      if (span.max < 3 && !span.more) r = null;
    }
    pcWheelWay = r || { box: null };
    return r;
  }

  function pcAlongStep(r, dir) {
    pcSlide(r, dir * (pcPitch(r) || 300));
  }

  /** The list of Lampa's under the pointer that goes up and down, else null; 'own': something there scrolls by itself (a
   *  plugin's block with a scrollbar): the browser's work. */
  function pcListAt(t, top) {
    for (var el = t; el && el.nodeType === 1 && el !== top; el = el.parentNode) {
      if (el.Scroll && el.classList.contains('scroll')) {
        if (!el.classList.contains('scroll--horizontal')) return el;
      } else if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return 'own';
    }
    return null;
  }

  /** A page a plugin made may have several lists side by side (channels, their programme) or something of its own that
   *  the wheel turns: the one under the pointer goes. null: the page's one list, as on any page of Lampa's; 'own': nothing
   *  of ours. */
  function pcPageList(t, dy) {
    var act = activeBody();
    var page = deskScrollEl();
    var at = act && pcListAt(t, act);
    if (at === 'own') return at;
    if (at && at !== page) {
      // a list within the page's list: its own way first, at its end the page goes on
      var S = at.Scroll;
      var pos = -(S.vieport().position || 0);
      var stuck = page && page.contains(at) && (dy < 0 ? pos < 1 : typeof S.isEnd === 'function' && S.isEnd());
      return stuck ? null : at;
    }
    // beside the lists of a page that has more than one: nothing of ours, whoever made the page may listen there
    return !at && page && !page.contains(t) && qa('.activity__body .scroll:not(.scroll--horizontal)', act).length > 1 &&
      !act.querySelector('.explorer__files-body') ? 'own' : null;
  }

  /** The wheel in a window (the settings, a picker, a notice, the extensions, the menu): its list, wherever in the window
   *  the pointer is. */
  function pcLayerWheel(e) {
    var t = e.target;
    if (!t || !t.closest || pcPlayer()) return;
    var turn = pcTurn(e);
    var aside = Math.abs(turn.x) > Math.abs(turn.y);
    var box = null;
    for (var el = t; el && el.nodeType === 1 && el !== document.body && !box; el = el.parentNode) {
      if (el.Scroll && el.classList.contains('scroll')) {
        if (el.classList.contains('scroll--horizontal') === aside) box = el;
      } else if (!aside && el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return; // the browser's own
    }
    if (!box && !aside) {
      var win = t.closest('.settings, .selectbox, .modal, .extensions, .menu');
      box = win && win.querySelector('.scroll:not(.scroll--horizontal)');
    }
    if (!box || !box.Scroll) return;
    pcStop(e);
    if (aside) {
      box.Scroll.wheel(turn.x);
      return;
    }
    var dir = pcNotch(turn.y);
    if (!dir) return;
    var row = pcAlong(e);
    if (row) pcAlongStep(row, dir);
    else boxStep(box, dir);
  }

  /** The wheel, as in Lampa: a notch is a row of the page (the main page's hero first, a title page's block); over a row
   *  on the right half of the screen a card of that row. Ours: sideways (a touchpad, Shift with the wheel) slides the row
   *  under the pointer. */
  function pcWheel(e) {
    if (e.ctrlKey) {
      e.stopPropagation(); // the browser's zoom: the page stays
      return;
    }
    if (e.target === document.documentElement) {
      var at = pcUnder(e);
      if (at !== document.documentElement) {
        // the same turn once more, now over what is there
        pcStop(e);
        at.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, view: window, clientX: e.clientX, clientY: e.clientY,
          deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, shiftKey: e.shiftKey }));
        return;
      }
    }
    pcMouse(e);
    keyAt = Date.now();
    pcWheelSeen = keyAt;
    if (pcLayer()) {
      pcLayerWheel(e);
      return;
    }
    pcTurned(e, pcTurn(e), '');
  }

  /** The page (search over it) is turned by the wheel, or moved by a finger (hand: 'move'; 'last': let go in motion): what
   *  is under the pointer goes. */
  function pcTurned(e, turn, hand) {
    var t = e.target;
    if (!t || !t.closest) return;
    var dx = turn.x;
    var dy = turn.y;
    var search = document.body.classList.contains('search--open');
    // the desk look's top bar and hover preview (desk.js) float over the page: the wheel there scrolls the page
    var over = desk && t.closest(search ? '.mvx-preview' : '.mvx-top, .mvx-preview');
    if (!over && !t.closest(search ? '.search' : '.activity--active')) return;
    var ft = search ? null : activeFt();
    if (ft && t.closest('.mxu-ft-page') !== ft.page) ft = null;
    if (Math.abs(dx) > Math.abs(dy)) {
      var r = pcRow(t);
      if (!r && !rowsPage() && !ft) return;
      pcStop(e);
      if (r) pcSlide(r, dx);
      return;
    }
    // «Торренты», «Онлайн»: the words on the left are a list of their own when they are longer than the window; a
    // plugin's page: the list under the pointer
    var list = null;
    if (search) list = document.querySelector('.main-search .search');
    else if (desk && !ft) {
      var col = t.closest('.explorer__left .scroll');
      list = col && col.Scroll && typeof col.Scroll.isFilled === 'function' && col.Scroll.isFilled() ? col : over ? null : pcPageList(t, dy);
      if (list === 'own') return e.stopPropagation();
    }
    if (search && !(list && list.Scroll)) return;
    if (!ft && !desk && !search && !rowsPage()) return;
    pcStop(e);
    if (hand) {
      if (ft) ftHand(ft, dy, hand === 'last');
      else if (list) boxHand(list, dy, hand === 'last');
      else deskBy(dy, hand);
      return;
    }
    var dir = pcNotch(dy);
    if (!dir) return;
    if (desk) deskRest(true); // what was open under the pointer (a preview, a menu) goes
    var row = over || (list && !search) ? null : pcAlong(e);
    if (row) pcAlongStep(row, dir);
    else if (ft) ftStep(ft, dir);
    else if (list) boxStep(list, dir);
    else if (desk) deskStep(dir);
    else if (dir > 0 || Lampa.Controller.enabled().name !== 'mxu_hero') Lampa.Controller.move(dir > 0 ? 'down' : 'up');
  }

  /** The row under the pointer that pages sideways: a title page's (ours: its seasons, its tabs in a narrow window, its
   *  rows) or a Lampa row (its scroll). */
  function pcRow(t) {
    var ft = t.closest('.mxu-ft-tabs') ? activeFt() : null;
    var strip = ft && t.closest('.mxu-ft-seasons');
    if (strip && ft.seasonsBar && ft.seasonsBar.box === strip) return { box: strip, ft: ft.seasonsBar };
    var clip = ft && t.closest('.mxu-ft-tabs__clip');
    if (clip && ft.tabsBar && ft.tabsBar.box === clip) return { box: clip, ft: ft.tabsBar };
    var prow = t.closest('.mxu-ft-prow');
    if (prow && prow.__mxuRow) return { box: prow.__mxuRow.box, ft: prow.__mxuRow };
    var line = t.closest('.items-line');
    var body = line && line.querySelector('.items-line__body');
    var sc = body && body.querySelector('.scroll--horizontal');
    if (sc && sc.Scroll && sc.parentNode === body) return { box: body, sc: sc };
    // any other list of Lampa's that goes sideways: the extensions' rows, a plugin's
    var side = !line && t.closest('.scroll--horizontal');
    if (!side || !side.Scroll || !side.parentNode || !side.closest('.activity--active, .extensions, .modal, .search')) return null;
    // the arrows' place: the row's own box, or the row itself where that box holds more than it (a plugin's row put
    // straight into a long list had them in the middle of the list, far below the screen)
    var alone = Array.prototype.every.call(side.parentNode.children, function (c) { return c === side || c.classList.contains('mxu-pc-arr'); });
    var home = alone ? side.parentNode : side;
    if (!home.classList.contains('mxu-pc-row')) {
      home.classList.add('mxu-pc-row');
      if (getComputedStyle(home).position === 'static') home.style.position = 'relative';
    }
    home.classList.toggle('mxu-pc-row--low', side.offsetHeight < 110);
    return { box: home, sc: side };
  }

  /** Where a row stands: how far it has slid (at), how far it can (max), how wide its window is (page). */
  function pcSpan(r) {
    if (r.ft) {
      var view = r.box.clientWidth - (r.ft.pad || 96) * tvUnit();
      // the cards' own width (the track is as wide as its box: a short row has nothing to page)
      var kids = r.ft.track.children;
      var last = kids.length ? kids[kids.length - 1] : null;
      var end = last ? last.getBoundingClientRect().right : 0;
      if (last && last.classList.contains('mxu-ft-seasons')) {
        // the seasons beside the tabs: up to the last of them (their strip goes on to the window's edge)
        var pills = qa('.mxu-ft-season', last);
        if (pills.length) end = Math.min(end, pills[pills.length - 1].getBoundingClientRect().right);
      }
      var wide = last ? end - r.ft.track.getBoundingClientRect().left : 0;
      return { at: r.ft.off || 0, max: Math.max(0, Math.round(wide - view)), page: view };
    }
    var body = r.sc.querySelector('.scroll__body');
    var content = r.sc.querySelector('.scroll__content');
    if (!body || !content) return { at: 0, max: 0, page: 0 };
    var m = /translate3d\(\s*(-?[\d.]+)px/.exec(body.style.transform || '');
    var pad = parseFloat(getComputedStyle(content).paddingLeft) || 0;
    var w = r.sc.offsetWidth;
    var line = r.sc.__mxuLine;
    var more = !!(line && line.items && line.data && line.data.results && line.items.length < line.data.results.length);
    return { at: m ? -parseFloat(m[1]) : 0, max: Math.max(0, body.scrollWidth + pad * 2 - w), page: w - pad * 2, more: more };
  }

  /** Lampa draws a TV row's cards as the remote walks right (its Items onScroll: up to the focused card's page and
   *  one more); the mouse pages without walking, so the cards up to upto px of the row are drawn first. */
  function pcFill(r, upto) {
    var line = r.sc && r.sc.__mxuLine;
    if (!line || !line.tv || !line.items || !line.data || !line.data.results || typeof line.emit !== 'function') return;
    if (line.items.length >= line.data.results.length) return;
    var pitch = pcPitch(r);
    if (pitch <= 0) return;
    var need = Math.ceil(upto / pitch) + 2;
    if (line.items.length >= need) return;
    var keep = line.active;
    line.active = Math.max(keep || 0, need);
    try {
      line.emit('scroll');
    } finally {
      line.active = keep;
    }
  }

  function pcPitch(r) {
    var cards = r.box.classList.contains('mxu-pc-row') ? r.sc.querySelector('.scroll__body').children :
      qa('.card, .mxu-fep, .mxu-fcard, .mxu-fperson', r.box);
    return cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 0;
  }

  /** A row slides by px (a touchpad's swipe) or pages (an arrow: by the cards that fit, less one). */
  function pcSlide(r, px) {
    if (r.ft) {
      var s = pcSpan(r);
      var off = Math.max(0, Math.min(s.max, s.at + px));
      r.ft.off = off;
      r.ft.track.style.transform = off ? 'translate3d(' + (-off) + 'px,0,0)' : '';
      if (r.ft.edge) r.ft.edge();
    } else {
      if (px > 0) {
        var s0 = pcSpan(r);
        if (s0.more) pcFill(r, s0.at + px + s0.page);
      }
      r.sc.Scroll.wheel(px);
    }
    clearTimeout(r.box.__mxuArrT);
    r.box.__mxuArrT = setTimeout(safe(pcArrowsState), 340);
  }

  function pcPage(dir) {
    var r = pcArr && pcArr.row;
    if (!r || !document.body.contains(r.box)) return;
    var s = pcSpan(r);
    var pitch = pcPitch(r);
    var n = pitch > 0 ? Math.max(1, Math.floor(s.page / pitch) - 1) : 0;
    pcArr.paged = Date.now();
    pcSlide(r, (n ? n * pitch : s.page * 0.8) * dir);
  }

  /** The arrow that has just taken the row to its end is gone from sight, the hand may press once more: for a moment it
   *  still takes the press (the card under it was opened, an episode started). */
  function pcArrowLate(b) {
    b.classList.add('is-late');
    clearTimeout(b.__mxuLate);
    b.__mxuLate = setTimeout(function () { b.classList.remove('is-late'); }, 700);
  }

  function pcArrowsMake() {
    if (pcArr) return pcArr;
    pcArr = { prev: make('div', 'mxu-pc-arr mxu-pc-arr--prev', ICON.prev), next: make('div', 'mxu-pc-arr mxu-pc-arr--next', ICON.next), row: null };
    each([pcArr.prev, pcArr.next], function (b, k) {
      b.setAttribute('aria-hidden', 'true'); // the keys walk the cards themselves
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', safe(function (e) {
        pcStop(e);
        if (b.classList.contains('is-off')) pcArrowLate(b);
        else pcPage(k ? 1 : -1);
      }));
    });
    return pcArr;
  }

  function pcArrowsOn(t) {
    var r = pcRow(t);
    if (!r) return;
    var a = pcArrowsMake();
    if (a.row && a.row.box === r.box && a.prev.parentNode === r.box) return;
    a.row = r;
    a.paged = 0;
    r.box.appendChild(a.prev);
    r.box.appendChild(a.next);
    pcArrowsState();
  }

  function pcArrowsState() {
    var r = pcArr && pcArr.row;
    if (!r || !document.body.contains(r.box)) return;
    var s = pcSpan(r);
    each([[pcArr.prev, s.at <= 2], [pcArr.next, !s.more && s.at >= s.max - 2]], function (k) {
      if (k[1] && !k[0].classList.contains('is-off') && Date.now() - (pcArr.paged || 0) < 1000) pcArrowLate(k[0]);
      k[0].classList.toggle('is-off', k[1]);
    });
  }

  /** A right click on a card: its menu (Lampa's own right click works only in its «mouse» navigation). */
  function pcContext(e) {
    var t = pcUnder(e);
    // a title page's episode or season: its menu (ours, whatever Lampa's navigation is)
    var own = t && t.closest ? t.closest('.mxu-fep.selector, .mxu-ft-season.selector') : null;
    if (own) {
      pcStop(e);
      fire(own, 'hover:long');
      return;
    }
    var card = t && t.closest ? t.closest('.card.selector') : null;
    if (!card) return;
    try {
      if (Lampa.Storage.field('navigation_type') === 'mouse') return;
    } catch (x) { /* old Lampa */ }
    pcStop(e);
    fire(card, 'hover:long');
  }

  /** «/» opens search (not while typing, not over the player or a window). */
  function pcSlash(e) {
    // Esc in search's field: Lampa leaves a field's keys to the field (its keypad is off while one types), so search
    // stayed open; here Esc is Lampa's «back» (in the results Lampa's own keypad has it)
    if (e.keyCode === 27 && document.body.classList.contains('search--open') && !pcLayer()) {
      var on = (Lampa.Controller.enabled() || {}).name;
      if (on !== 'keybord') return;
      pcStop(e);
      try {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      } catch (er) { /* nothing focused */ }
      Lampa.Controller.back();
      return;
    }
    if (e.keyCode === 13 && document.body.classList.contains('search--open') && !pcLayer() &&
        (Lampa.Controller.enabled() || {}).name === 'keybord' && document.activeElement === pcField()) {
      pcStop(e);
      pcSearchGo();
      return;
    }
    // the key «/» whatever the layout (a Russian one types «.» there), Shift+it is «?» (desk: the keys' help)
    if (!(e.key === '/' || (e.code === 'Slash' && !e.shiftKey)) || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
    if (pcLayer() || document.body.classList.contains('search--open')) return;
    pcStop(e);
    Lampa.Search.open();
  }

  /** The rail opens under the pointer (a moment's rest: a pass across it doesn't) over the page, which stays where it
   *  is; a section chosen folds it. Over search or settings, those close first. */
  function pcRail() {
    var left = document.querySelector('.wrap__left');
    if (!left || left.__mxuPc) return;
    left.__mxuPc = true;
    var timer = 0;
    left.addEventListener('mouseenter', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { bodyClass('mxu-rail-peek', true); }, 140);
    });
    left.addEventListener('mouseleave', function () {
      clearTimeout(timer);
      bodyClass('mxu-rail-peek', false);
    });
    left.addEventListener('click', safe(function (e) {
      var it = e.target && e.target.closest ? e.target.closest('.menu__item, .mxu-rail-me') : null;
      if (!it) return;
      clearTimeout(timer);
      var key = it.classList.contains('menu__item') ? railAction(it) : '';
      if (!(key === 'mxu_search' && layerOpen('search--open')) && !(key === 'settings' && layerOpen('settings--open')) && key !== 'mxu_more') closeLayers();
      setTimeout(function () { bodyClass('mxu-rail-peek', false); }, 30);
    }), true);
  }

  function pcField() {
    return document.querySelector('.main-search .search .simple-keyboard-input');
  }

  /** Search on a computer: the field takes the keys at once (Lampa marks it, nothing focuses it). */
  function pcSearch() {
    setTimeout(safe(function () {
      var inp = pcField();
      if (inp && document.body.classList.contains('search--open') && document.activeElement !== inp) inp.focus();
    }), 80);
  }

  /** Enter in the field: the word is looked for at once, and when its titles are here the keys are on the first of
   *  them. (Lampa pressed what its own keyboard had in focus: the microphone.) */
  function pcSearchGo() {
    var inp = pcField();
    var word = inp ? inp.value : '';
    if (!tvSources || word.replace(/\s/g, '').length < 2) return;
    tvSources.search(word, true);
    var until = Date.now() + 15000;
    var look = safe(function () {
      if (!tvSources || document.activeElement !== inp || inp.value !== word || Date.now() > until) return;
      var tab = document.querySelector('.main-search .search .search-source.active');
      if (!tab || tab.classList.contains('search-source--loading') || !document.querySelector('.main-search .search__results .card')) return setTimeout(look, 100);
      inp.blur();
      tvSources.toggle();
      Lampa.Controller.move('down');
    });
    setTimeout(look, 60);
  }

  /** Lampa takes the caret out of the field when Enter comes up: the next Enter was the microphone's. */
  function pcSearchUp(e) {
    if (e.keyCode === 13 && e.target === pcField() && !pcLayer()) pcStop(e);
  }

  /** The hero on a computer: ‹ › around its dots, the dots pick a title. */
  function pcHeroNav(el) {
    var dots = el.querySelector('.mxu-thero__dots');
    if (!dots || el.querySelector('.mxu-thero__nav')) return;
    var nav = make('div', 'mxu-thero__nav');
    var prev = make('div', 'mxu-thero__arrow', ICON.prev);
    var next = make('div', 'mxu-thero__arrow', ICON.next);
    prev.setAttribute('aria-label', T('Предыдущий'));
    next.setAttribute('aria-label', T('Следующий'));
    dots.parentNode.insertBefore(nav, dots);
    nav.appendChild(prev);
    nav.appendChild(dots);
    nav.appendChild(next);
    var turn = function (i) {
      var h = el.__mxu;
      if (!h || !h.items.length) return;
      h.keyAt = Date.now();
      theroShow(h, i, true);
    };
    prev.addEventListener('click', safe(function (e) { pcStop(e); if (el.__mxu) turn(el.__mxu.index - 1); }));
    next.addEventListener('click', safe(function (e) { pcStop(e); if (el.__mxu) turn(el.__mxu.index + 1); }));
    dots.addEventListener('click', safe(function (e) {
      var d = e.target && e.target.closest ? e.target.closest('.mxu-thero__dots span') : null;
      if (!d) return;
      pcStop(e);
      turn(Array.prototype.indexOf.call(dots.children, d));
    }));
  }

  // ------------------------------------------------------------------ a computer: the desk look (React + Motion)

  // The owner's call (2026-12-18, the canvas «Movixio — концепт для ПК»): a computer gets a look of its own over the
  // TV/PC one — a top bar (glass once the page moves) instead of the rail, a full-bleed hero on the main page,
  // posters with their names under them, a preview when the pointer rests on a poster, a page that glides with the
  // wheel. The visual layer is a React + Motion bundle (tools/movixio-desk → movixio-ui/desk.js) loaded here; this
  // side keeps Lampa's pages and keys and answers what the bundle asks (window.mxu_desk). «Новый вид для ПК» in
  // Lampa's interface settings turns it off: the look with the rail comes back.

  var DESK_KEYS = ['mxu_desk', 'mxu_desk_glass', 'mxu_desk_motion', 'mxu_desk_preview'];
  var deskSubs = {};
  var deskHost = null;      // the main page's hero host (the bundle draws the hero into it)
  var deskHeroCache = null; // the hero's titles (TMDB through the server), an hour
  var deskHover = null;     // the poster under the pointer
  // el, mine: the list and where we or the keys put it last; rest: the mouse has not moved since the page did; back: the
  // list «back» has just put in its place; place: what is under the top bar (deskTell); hold: a window over the page went
  var dsc = { el: null, target: 0, glide: null, endT: 0, mine: -1, own: false, seen: 0, y: -1, rest: null, back: null, place: null, hold: 0 };

  function deskWanted() {
    try {
      var v = Lampa.Storage.get('mxu_desk', 'true');
      return !(v === false || v === 'false');
    } catch (e) {
      return true;
    }
  }

  function deskOpt(name, def) {
    try {
      var v = Lampa.Storage.get(name, def);
      return v === undefined || v === null || v === '' ? def : v;
    } catch (e) {
      return def;
    }
  }

  /** No video card behind the page (a remote desktop, a virtual machine, a driver that is not there): the processor draws
   *  it, and a blurred plate costs it a tenth of a second a frame. Glass is off there by itself. */
  function deskSoft() {
    try {
      return /^1/.test(localStorage.getItem('mxu_soft') || '');
    } catch (e) {
      return false;
    }
  }

  /** Asked once in two weeks and in a worker: a WebGL context waits for the video card, 13 ms when it is idle and half a
   *  second when it is busy, and the page would wait too. «0 20811»: the answer and its day. */
  function deskSoftAsk() {
    var day = Math.floor(Date.now() / 864e5);
    var kept = (localStorage.getItem('mxu_soft') || '').split(' ');
    if (kept[1] && day - kept[1] < 14) return;
    if (!window.Worker || !window.OffscreenCanvas) return;
    var ask = function () {
      var name = '';
      try {
        var gl = new OffscreenCanvas(1, 1).getContext('webgl');
        var ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        name = gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'software';
      } catch (e) { /* not in a worker here: glass stays */ }
      self.postMessage(name);
    };
    var url = URL.createObjectURL(new Blob(['(' + ask + ')()'], { type: 'text/javascript' }));
    var worker = new Worker(url);
    worker.onmessage = safe(function (e) {
      worker.terminate();
      URL.revokeObjectURL(url);
      var soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(e.data);
      var was = deskSoft();
      localStorage.setItem('mxu_soft', (soft ? '1 ' : '0 ') + day);
      if (soft === was) return;
      deskClasses();
      deskEmit('settings', deskSettings());
    });
  }

  function deskSettings() {
    var glass = deskOpt('mxu_desk_glass', deskSoft() ? 'false' : 'true');
    return {
      glass: !(glass === false || glass === 'false'),
      motion: String(deskOpt('mxu_desk_motion', 'full')),   // full | soft | off
      preview: String(deskOpt('mxu_desk_preview', '350'))   // a delay in ms, or off
    };
  }

  function deskEmit(type, data) {
    var list = (deskSubs[type] || []).slice();
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](data);
      } catch (e) {
        try { console.warn('[movixio-ui] desk', type, e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    }
  }

  /** What is on screen, for the top bar: the section (main, movie, tv, cartoon, favorite, search, settings; or one of
   *  «Ещё»'s: history, anime, relise, timetable, mytorrents, feed…). */
  function deskPage() {
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    var key = '';
    var c = a.component || '';
    if (settingsOpen()) key = 'settings';
    else if (document.body.classList.contains('search--open')) key = 'search';
    else if (c === 'main') key = 'main';
    else if (deskCatOf(a)) key = a.mvx_cat.s;
    else if (c === 'category' || c === 'category_full') {
      key = a.url === 'tv' ? 'tv' : a.url === 'movie' ? (String(a.genres) === '16' ? 'cartoon' : 'movie') : a.url === 'anime' ? 'anime' : '';
    } else if (c === 'favorite' && a.type === 'history') key = 'history';
    else if (c === 'bookmarks' || c === 'favorite') key = 'favorite';
    else if (/^(relise|timetable|mytorrents|feed|myperson|subscribes)$/.test(c)) key = c;
    return { component: c, section: key, full: c === 'full' };
  }

  /** The bundle's side of the page (window.mxu_desk). */
  function deskBridge() {
    window.mxu_desk = {
      version: 3,
      assets: ASSETS,
      on: function (type, fn) {
        (deskSubs[type] = deskSubs[type] || []).push(fn);
        return function () {
          var list = deskSubs[type] || [];
          var i = list.indexOf(fn);
          if (i >= 0) list.splice(i, 1);
        };
      },
      page: deskPage,
      heroHost: function () {
        return deskHost && document.body.contains(deskHost) ? deskHost : null;
      },
      hover: function () {
        return deskHover && document.body.contains(deskHover.el) ? deskHover : null;
      },
      hero: safe(deskHero),
      logo: function (l, done) {
        var u = Math.max(0.6, Math.min(window.innerWidth / 1920, window.innerHeight / 1000, 1.3));
        var size = window.MxLogo.fit(l.r, LOGO_DESK);
        window.MxLogo.load(l, window.MxLogo.pixels(size.w * u), function (how, src) { done(how === 'no' ? null : { src: src, white: how === 'white' }); });
        return size;
      },
      logoAhead: function (s) {
        var u = Math.max(0.6, Math.min(window.innerWidth / 1920, window.innerHeight / 1000, 1.3));
        if (s.logo !== undefined && window.MxLogo.known(s.card) === undefined) window.MxLogo.tell(s.card, s.logo);
        window.MxLogo.ahead(s.logo, LOGO_DESK, u);
      },
      image: function (path, size) { return image(path, size); },
      backdrop: function (path, share) { return image(path, backdropSize(share || 1)); },
      meta: function (card) { return infoMeta(card || {}); },
      playLabel: function (card) { return playLabel(card); },
      isBooked: function (card) { return isBooked(card); },
      book: safe(deskBook),
      rating: function (card) { return rateOf(card); },
      rate: function (card, k) {
        safe(rateSet)(card, rateOf(card) === k ? '' : k);
        return rateOf(card);
      },
      open: safe(function (card) {
        deskLeft(card);
        openCard(card);
      }),
      play: safe(function (card) {
        deskLeft(card);
        deskPlay(card);
      }),
      trailer: safe(function (card) {
        deskLeft(card);
        cardThen(card, '.view--trailer', T('У этого тайтла нет трейлера'));
      }),
      hasTogether: function () { return !!wtButton(); },
      // a title (the hero's): it plays with the room offered; none (the top bar's): the rooms
      together: safe(function (card) {
        if (card && card.id) wtTitle(card, function () { deskPlay(card); });
        else press(wtButton());
      }),
      go: safe(deskGo),
      profile: deskProfile,
      openProfile: safe(function () { press(profileButton()); }),
      login: safe(function () {
        closeLayers();
        press(profileButton());
      }),
      openAccount: safe(deskAccount),
      sections: deskSections,
      openSection: safe(deskOpenSection),
      notices: deskNotices,
      openNotices: safe(deskOpenNotices),
      keys: deskKeys,
      head: deskHeadInfo,
      headHost: function () {
        return deskHeadEl && document.body.contains(deskHeadEl) ? deskHeadEl : null;
      },
      catalog: safe(function (cat) { deskCatalog(cat, true); }),
      back: safe(function () {
        closeLayers();
        Lampa.Activity.backward();
      }),
      settings: deskSettings,
      scrollY: function () { return Math.max(0, dsc.y); },
      keyboard: function () { return pcKbd(); },
      reducedMotion: reducedMotion,
      focus: safe(deskFocus)
    };
  }

  /** A title opened from its preview: the page is left at the poster under it. */
  function deskLeft(card) {
    if (deskHover && deskHover.card === card) pcOpened(deskHover.el);
  }

  function deskSrc() {
    return ASSETS + 'desk.js?v=' + encodeURIComponent(String(window.__movixio_ui || '').replace(/\s.*$/, ''));
  }

  /** The bundle: React and Motion in one file next to the fonts (its version is this plugin's). */
  function deskLoad() {
    if (document.getElementById('mxu-desk-js')) return;
    var s = document.createElement('script');
    s.id = 'mxu-desk-js';
    s.async = true;
    s.src = deskSrc();
    s.onerror = safe(function () {
      // no bundle (an old deploy, a blocked file): the rail's look, so the page is never left without its menu
      desk = false;
      bodyClass('mxu-desk', false);
      if (deskHost && deskHost.parentNode) deskHost.parentNode.removeChild(deskHost);
      deskHost = null;
      if (Lampa.Layer && typeof Lampa.Layer.update === 'function') Lampa.Layer.update();
      updatePage();
    });
    (document.head || document.documentElement).appendChild(s);
  }

  /** «Новый вид для ПК» and its looks in Lampa's interface settings (a computer only). */
  function deskParams() {
    var api = Lampa.SettingsApi;
    if (!api || typeof api.addParam !== 'function') return;
    var reload = function () {
      try { Lampa.Noty.show(T('Вид сменится после перезагрузки страницы')); } catch (e) { /* old Lampa */ }
      setTimeout(function () { location.reload(); }, 900);
    };
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk', type: 'trigger', 'default': true },
      field: { name: T('Новый вид для ПК'), description: T('Верхняя панель, большая афиша, превью при наведении. Выключите, чтобы вернуть меню слева') },
      onChange: reload
    });
    if (!desk) return;
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk_glass', type: 'trigger', 'default': !deskSoft() },
      field: { name: T('Стекло в панелях'), description: T('Размытый фон у верхней панели и превью. Без видеокарты выключается само') }
    });
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk_motion', type: 'select', values: { full: T('Полные'), soft: T('Мягкие'), off: T('Без анимаций') }, 'default': 'full' },
      field: { name: T('Анимации'), description: T('Живая афиша, появление превью и карточек') }
    });
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk_preview', type: 'select', values: { '0': T('Сразу'), '350': T('Через 0,3 с'), '700': T('Через 0,7 с'), off: T('Выключено') }, 'default': '350' },
      field: { name: T('Превью при наведении'), description: T('Карточка с описанием и кнопками, когда курсор задерживается на постере') }
    });
  }

  // Lampa's own switches of the look that the desk look's replace (its glass, its animation) or that do nothing under
  // it (its blurred backdrop and black style, the left menu, the title page's poster column and reactions): two
  // switches for one thing, or one that does nothing, leave the window. Two of them break the desk look when off its
  // default («Облегчённая версия» drops the title page's picture and the cards' names, «Показать обложку» off hides
  // that picture): they stay while they are so, to be put right. Lampa's look (the desk look off) has them all back.
  // [name, the value the desk look needs: the row stays while the switch is not at it; null: always out]
  var DESK_LAMPA_LOOK = [['light_version', false], ['card_interfice_cover', true], ['background', null], ['background_type', null],
    ['black_style', null], ['glass_style', null], ['glass_opacity', null], ['animation', null], ['advanced_animation', null],
    ['menu_always', null], ['card_interfice_poster', null], ['card_interfice_reactions', null], ['scroll_type', null]];

  // the same on a TV: there «Анимация» is real (Lampa's lists slide by it) and the rail stands on «menu_always» (tvRail);
  // «Облегчённая версия» has ours instead («Облегчённый вид»)
  var TV_LAMPA_LOOK = [['light_version', false], ['card_interfice_cover', true], ['background', null], ['background_type', null],
    ['black_style', null], ['glass_style', null], ['glass_opacity', null], ['menu_always', null], ['card_interfice_poster', null],
    ['card_interfice_reactions', null], ['scroll_type', null]];

  // and on a phone or a tablet, where «Стекло» and the two «Анимация» still change something (every other one was
  // turned there, and no page looked different)
  var PHONE_LAMPA_LOOK = [['light_version', null], ['card_interfice_cover', null], ['background', null], ['background_type', null],
    ['black_style', null], ['glass_opacity', null], ['card_interfice_poster', null], ['card_interfice_reactions', null], ['mask', null],
    ['scroll_type', null]];
  var SIZE_ROW = ['interface_size', null]; // a phone's text and posters stay as they are with any of the three

  /** The switches that change nothing here are not shown. */
  function lampaLook(comp, list) {
    each(list, function (p) {
      if (p[1] !== null && !!Lampa.Storage.field(p[0]) !== p[1]) return;
      var row = comp.querySelector('.settings-param[data-name="' + p[0] + '"]');
      if (row) row.parentNode.removeChild(row);
    });
    if (!desk) bareHeads(comp);
  }

  /** A heading with nothing left under it goes too. */
  function bareHeads(comp) {
    each(qa('.settings-param-title', comp), function (t) {
      if (t.parentNode !== comp) return;
      var next = t.nextElementSibling;
      while (next && !next.classList.contains('settings-param') && !next.classList.contains('settings-param-title')) next = next.nextElementSibling;
      if (!next || next.classList.contains('settings-param-title')) comp.removeChild(t);
    });
  }

  function deskLookParams(comp) {
    // the desk look's own switches first, under their own heading (Lampa puts a plugin's at the end, here under
    // «Быстродействие»)
    var size = comp.querySelector('.settings-param[data-name="interface_size"]');
    var mine = qa('.settings-param[data-name^="mxu_desk"], .settings-param[data-name="mxu_air"]', comp);
    if (size && mine.length && !comp.querySelector('.mxu-desk-look')) {
      var at = size.nextSibling;
      size.parentNode.insertBefore(make('div', 'settings-param-title mxu-desk-look', '<span>' + T('Вид для ПК') + '</span>'), at);
      each(mine, function (row) { size.parentNode.insertBefore(row, at); });
    }
    bareHeads(comp);
  }

  function deskClasses() {
    var s = deskSettings();
    bodyClass('mvx-noglass', !s.glass);
    bodyClass('mvx-motion-soft', s.motion === 'soft');
    bodyClass('mvx-motion-off', s.motion === 'off');
  }

  function deskGo(key) {
    closeLayers();
    if (key === 'search') return Lampa.Search.open();
    if (key === 'settings') return Lampa.Controller.toggle('settings');
    if (key === 'main' && component() === 'main') {
      deskScrollTo(0);
      return;
    }
    if (DESK_CAT_TITLE[key]) return deskCatalog({ s: key }, false);
    if (!menu(key) && key === 'main') Lampa.Activity.push({ url: '', title: T('Главная'), component: 'main', source: 'tmdb', page: 1 });
  }

  function deskProfile() {
    var btn = profileButton();
    var email = '';
    try {
      email = String(Lampa.Storage.get('account_email', '') || '');
    } catch (e) { /* no account */ }
    return { has: !!btn, signed: loggedIn(), letter: email ? email.charAt(0).toUpperCase() : '', name: email ? T('Мой профиль') : T('Войти'), sub: email };
  }

  /** A window's ✕ (the settings, a notice): on a computer it wants a way out for the mouse too (the keys have Esc). */
  function deskCloseBtn(content, name, close) {
    if (!content || content.querySelector('.mvx-close')) return;
    var b = make('div', 'mvx-close', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>');
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', name);
    b.setAttribute('title', T('Закрыть (Esc)'));
    b.addEventListener('click', safe(function (e) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }));
    content.appendChild(b);
  }

  /** «Аккаунт»: the settings window open at the account's section (Lampa's «localaccount»: sign-out, devices). */
  function deskAccount() {
    closeLayers();
    tvs.focus = 'localaccount';
    Lampa.Controller.toggle('settings');
  }

  // ---- «Ещё»: Lampa's menu sections the top bar has no place for

  // the top bar's own (and the drawer's tools): not in «Ещё»
  var DESK_SEC_SKIP = ['main', 'movie', 'tv', 'cartoon', 'favorite', 'settings', 'edit', 'search'];

  function deskSecTitle(it) {
    var t = it.querySelector('.menu__text');
    return ((t || it).textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  function deskSecKey(it) {
    var a = it.getAttribute('data-action') || '';
    return a ? 'a:' + a : 't:' + deskSecTitle(it);
  }

  /** Where a section goes in «Ещё»: watch (the default: a feed, anime, another plugin's page), find, mine, service. */
  function deskSecGroup(a, it, title) {
    if (/^(catalog|filter|timetable|myperson|subscribes|company)$/.test(a)) return 'find';
    if (/^(history|mytorrents|downloads)$/.test(a) || title === T('Загрузки')) return 'mine';
    if (/^(about|console)$/.test(a) || it.classList.contains('lampac-recommend-refresh')) return 'service';
    return 'watch';
  }

  function deskSections() {
    var out = [];
    var seen = {};
    each(qa('.menu .menu__item'), function (it) {
      if (it.classList.contains('hide') || it.classList.contains('hidden') || it.getAttribute('data-mxu-rail')) return;
      var a = it.getAttribute('data-action') || '';
      var title = deskSecTitle(it);
      if (!title || DESK_SEC_SKIP.indexOf(a) >= 0 || ownPlace(it, title)) return;
      var key = deskSecKey(it);
      if (seen[key]) return;
      seen[key] = true;
      var ico = it.querySelector('.menu__ico');
      out.push({ key: key, action: a, title: title, icon: ico ? ico.innerHTML : '', group: deskSecGroup(a, it, title) });
    });
    each(plugHeads(), function (h) { out.push({ key: h.key, action: '', title: h.title, icon: h.icon, group: 'plug' }); });
    return out;
  }

  function deskOpenSection(key) {
    var found = null;
    each(qa('.menu .menu__item'), function (it) {
      if (!found && deskSecKey(it) === key) found = it;
    });
    each(plugHeads(), function (h) { if (h.key === key) found = h.el; });
    if (!found) return;
    closeLayers();
    press(found);
  }

  // ---- notices: Lampa's bell (the head is not shown here)

  function deskBell() {
    var b = document.querySelector('.head .notice--icon');
    return b && !b.classList.contains('hide') ? b : null;
  }

  function deskNotices() {
    var b = deskBell();
    return { has: !!b, unread: !!(b && b.classList.contains('active')) };
  }

  function deskOpenNotices() {
    var b = deskBell();
    if (!b) return;
    closeLayers();
    press(b);
  }

  /** Other plugins' head buttons come and go, the bell lights up: the top bar follows (a short wait: the bell blinks
   *  every 15 s, the head's clock is not watched). */
  function deskHeadWatch() {
    var head = document.querySelector('.head .head__actions');
    if (!head || !window.MutationObserver) return;
    var last = '';
    var timer = 0;
    var tell = safe(function () {
      timer = 0;
      var n = deskNotices();
      var now = JSON.stringify([n, !!wtButton(), !!profileButton(), loggedIn()]);
      if (now === last) return;
      last = now;
      deskEmit('notices', n);
      deskEmit('head', null);
    });
    new MutationObserver(function () {
      if (!timer) timer = setTimeout(tell, 120);
    }).observe(head, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    tell();
  }

  // ---- the keys in the bundle's popovers (the «Ещё» menu, the profile, the catalog's filters)

  var deskPop = null; // { box, back, prev, trigger }

  /** A popover takes the keys: ↑ ↓ ← → walk its items by where they are, Enter presses, Esc / Back closes it (back()).
   *  The returned release() gives the keys back where they were (the trigger focused again). */
  function deskKeys(box, back, trigger) {
    var C = Lampa.Controller;
    var prev = C.enabled().name;
    if (prev === 'mvx_pop') prev = (deskPop && deskPop.prev) || 'content';
    var mine = { box: box, back: back, prev: prev || 'content', trigger: trigger || null };
    deskPop = mine;
    try {
      C.toggle('mvx_pop');
    } catch (e) { /* no keys */ }
    return function release() {
      if (deskPop !== mine) return;
      deskPop = null;
      if (C.enabled().name !== 'mvx_pop') return; // something else took the keys meanwhile
      var t = mine.trigger;
      var to = mine.prev;
      deskRest(); // the panel goes from over the posters: the one now under the mouse waits for it to move
      C.toggle(to);
      if (t && document.body.contains(t) && t.classList.contains('selector')) {
        var box = to === 'mvx_top' ? deskTopKeys() : to === 'mvx_head' ? deskHeadKeys() : null;
        if (box && box.contains(t)) C.collectionFocus(t, box);
      }
    };
  }

  /** The nearest item in a direction (by the items' boxes: the closest along it, then the best lined up). */
  function deskNear(box, dir) {
    if (!box) return false;
    var list = qa('.selector', box).filter(function (el) { return el.offsetParent !== null && !el.classList.contains('hide'); });
    if (!list.length) return false;
    var cur = null;
    for (var i = 0; i < list.length; i++) if (list[i].classList.contains('focus')) cur = list[i];
    if (!cur) {
      Lampa.Controller.collectionFocus(list[0], box);
      return true;
    }
    var r = cur.getBoundingClientRect();
    var cx = r.left + r.width / 2;
    var cy = r.top + r.height / 2;
    var best = null;
    var bestD = Infinity;
    each(list, function (el) {
      if (el === cur) return;
      var q = el.getBoundingClientRect();
      var x = q.left + q.width / 2;
      var y = q.top + q.height / 2;
      var along;
      var side;
      if (dir === 'down') {
        if (q.top < r.bottom - 4) return;
        along = q.top - r.bottom;
        side = Math.abs(x - cx);
      } else if (dir === 'up') {
        if (q.bottom > r.top + 4) return;
        along = r.top - q.bottom;
        side = Math.abs(x - cx);
      } else if (dir === 'right') {
        if (q.left < r.right - 4) return;
        along = q.left - r.right;
        side = Math.abs(y - cy);
      } else {
        if (q.right > r.left + 4) return;
        along = r.left - q.right;
        side = Math.abs(y - cy);
      }
      var d = Math.max(0, along) + side * 2;
      if (d < bestD) {
        bestD = d;
        best = el;
      }
    });
    if (!best) return false;
    Lampa.Controller.collectionFocus(best, box);
    return true;
  }

  // ---- a page's head: its name, and on a catalog page the filters (the bundle draws it into the host)

  var deskHeadEl = null;
  var DESK_HEAD_SKIP = ['main', 'full', 'player'];

  /** The page's head: { title, cat, back } (cat: a catalog page's filters; a person's page has its own name: «Назад»
   *  alone) or null where the page has its own. */
  function deskHeadInfo() {
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    var none = a.component === 'full' && activeBody() && activeBody().querySelector('.activity__body .empty'); // it did not come
    if (!a.component || (DESK_HEAD_SKIP.indexOf(a.component) >= 0 && !none)) return null;
    if (none) return { title: '', cat: null, component: 'full', back: true };
    var title = a.component === 'actor' || a.component === 'person' ? '' : pageName(a);
    return { title: title, cat: deskCatOf(a), component: a.component, back: true }; // from the only page: home (backHome)
  }

  /** A page without Lampa's list: «Загрузки» (it scrolls by itself), an empty one (a schedule with nothing yet). */
  function deskPlainPage(act) {
    var own = act.querySelector('.activity__body > .mxd-activity');
    var empty = own ? null : act.querySelector('.activity__body > div > .empty');
    var page = own || (empty && empty.parentNode);
    if (page) page.classList.add('mvx-head-plain');
    return page;
  }

  /** The host at the top of the page's own list (it moves with the page, the keys reach it from the first row). */
  function deskHeadHost() {
    var info = deskHeadInfo();
    var act = activeBody();
    // a plugin's page (guestPage): over it, not in the first of its lists
    var guest = !!act && act.classList.contains('mxu-guest');
    var body = info && act && (guest ? act : act.querySelector('.activity__body .scroll__body') || deskPlainPage(act));
    if (!body) {
      if (deskHeadEl && !document.body.contains(deskHeadEl)) {
        deskHeadEl = null;
        deskEmit('pagehead', null);
      }
      return;
    }
    var host = body.querySelector(':scope > .mvx-head-host');
    if (!host) {
      host = act.querySelector('.mvx-head-host') || make('div', 'mvx-head-host'); // it was in the page's list till the page grew
      if (host.parentNode) host.parentNode.classList.remove('mvx-head-list', 'mvx-head-plain');
      body.insertBefore(host, body.firstChild);
      if (!guest) body.classList.add('mvx-head-list');
    }
    if (host !== deskHeadEl) {
      deskHeadEl = host;
      deskEmit('pagehead', host);
    }
  }

  function deskHeadKeys() {
    var host = deskHeadEl && document.body.contains(deskHeadEl) && activeBody() && activeBody().contains(deskHeadEl) ? deskHeadEl : null;
    return host && host.querySelector('.selector') ? host : null;
  }

  // ---- «Фильмы», «Сериалы», «Мультфильмы»: the canvas's catalogue (a grid with filters) from TMDB's discover

  var DESK_CAT_TITLE = { movie: T('Фильмы'), tv: T('Сериалы'), cartoon: T('Мультфильмы') };
  var DESK_CAT_COUNTRIES = ['RU', 'SU', 'US', 'GB', 'FR', 'DE', 'IT', 'ES', 'KR', 'JP', 'CN', 'IN', 'TR', 'CA', 'AU'];

  /** The filters as TMDB's discover: genres all of them (AND), a year or a decade, a country, a lowest rating, the
   *  order; cartoons are animation (16), films and series without it (series without the news and the talk shows). */
  function deskCatUrl(cat) {
    var s = cat.s;
    var type = s === 'tv' || (s === 'cartoon' && cat.t === 'tv') ? 'tv' : 'movie';
    var date = type === 'movie' ? 'primary_release_date' : 'first_air_date';
    var today = new Date().toISOString().slice(0, 10);
    var q = ['include_adult=false'];
    var g = [];
    each(cat.g || [], function (id) {
      id = parseInt(id, 10);
      if (id && g.indexOf(id) < 0) g.push(id);
    });
    if (s === 'cartoon') {
      if (g.indexOf(16) < 0) g.unshift(16);
    } else q.push('without_genres=' + (type === 'tv' ? '16|10763|10767' : '16'));
    if (g.length) q.push('with_genres=' + g.join(','));
    var gte = '';
    var lte = '';
    var y = String(cat.y || '');
    var m = /^(\d{4})$/.exec(y);
    var d = /^(\d{3})0s$/.exec(y);
    if (m) {
      gte = m[1] + '-01-01';
      lte = m[1] + '-12-31';
    } else if (d) {
      gte = d[1] + '0-01-01';
      lte = d[1] + '9-12-31';
    } else if (y === 'old') lte = '1969-12-31';
    var o = cat.o || 'pop';
    if (o === 'new' && (!lte || lte > today)) lte = today;
    if (gte) q.push(date + '.gte=' + gte);
    if (lte) q.push(date + '.lte=' + lte);
    if (/^[A-Z]{2}$/.test(cat.c || '')) q.push('with_origin_country=' + cat.c);
    // a rating counts when enough people gave it (a country's own films have fewer votes on TMDB)
    var votes = 0;
    var r = parseInt(cat.r, 10);
    if (r) {
      q.push('vote_average.gte=' + r);
      votes = cat.c ? 30 : r >= 8 ? 200 : 100;
    }
    if (o === 'rate') {
      q.push('sort_by=vote_average.desc');
      votes = Math.max(votes, cat.c ? 50 : type === 'tv' ? 250 : g.length || y ? 400 : 800);
    } else if (o === 'new') {
      q.push('sort_by=' + date + '.desc');
      votes = Math.max(votes, 10);
    } else q.push('sort_by=popularity.desc');
    if (votes) q.push('vote_count.gte=' + votes);
    return 'discover/' + type + '?' + q.join('&');
  }

  /** A catalogue page's filters. The page's address keeps words and numbers only: after a reload they are read from
   *  mvx_c («movie.movie.28-12.2020s.US.7.pop»). */
  function deskCatOf(a) {
    if (!a || a.mvx_cat) return a ? a.mvx_cat : null;
    var p = String(a.mvx_c || '').split('.');
    if (p.length !== 7 || !DESK_CAT_TITLE[p[0]]) return null;
    a.mvx_cat = { s: p[0], t: p[1], g: p[2] ? p[2].split('-').map(Number) : [], y: p[3], c: p[4], r: p[5], o: p[6] };
    return a.mvx_cat;
  }

  /** Open a catalogue: from the top bar a new page (back returns), a filter changed on it: the same page anew. */
  function deskCatalog(cat, replace) {
    if (!cat || !DESK_CAT_TITLE[cat.s]) return;
    var clean = {
      s: cat.s,
      t: cat.s === 'cartoon' && cat.t === 'tv' ? 'tv' : 'movie',
      g: (cat.g || []).slice(0, 6),
      y: String(cat.y || ''),
      c: String(cat.c || ''),
      r: String(cat.r || ''),
      o: cat.o === 'rate' || cat.o === 'new' ? cat.o : 'pop'
    };
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    var url = deskCatUrl(clean);
    var here = deskCatOf(a);
    if (!replace && here && here.s === clean.s && a.url === url) {
      deskScrollTo(0);
      return;
    }
    var page = { url: url, title: DESK_CAT_TITLE[clean.s], component: 'category_full', source: 'tmdb', page: 1, mvx_cat: clean,
      mvx_c: [clean.s, clean.t, clean.g.join('-'), clean.y, clean.c, clean.r, clean.o].join('.') };
    if (replace && here) Lampa.Activity.replace(page, true);
    else Lampa.Activity.push(page);
  }

  function deskBook(card) {
    var on = isBooked(card);
    try {
      if (on) Lampa.Favorite.remove('book', card);
      else Lampa.Favorite.add('book', card);
    } catch (e) { /* favourites off */ }
    on = isBooked(card);
    try { Lampa.Noty.show(on ? T('Добавлено в «Моё»') : T('Убрано из «Моё»')); } catch (e) { /* old Lampa */ }
    return on;
  }

  /** «Смотреть» outside a title's page (the hero). A title being watched goes on in the player at once (goOn). Else its
   *  page opens, then what its own «Смотреть» does: «Автопоиск» (Modules/AutoSearch) picks a release (its window while it
   *  works). Pressing Lampa's button would not do: a jQuery trigger is no DOM event, AutoSearch's capture never sees
   *  it, so Lampa's source list came. Lampa's own «Смотреть» only when AutoSearch is off or can't here. */
  function deskPlay(card) {
    if (!card || card.id == null || goOn(card)) return;
    var act = Lampa.Activity.active();
    var here = act && act.component === 'full' && String(act.id) === String(card.id);
    if (!here) openCard(card);
    else if (deskPlayStep(card, 99)) return; // on its page already: at once
    var tries = 0;
    var iv = setInterval(safe(function () {
      tries++;
      var done = deskPlayStep(card, tries);
      if (done || tries > 60) clearInterval(iv);
    }), 150);
  }

  function deskPlayStep(card, tries) {
    var act = Lampa.Activity.active();
    if (!act || act.component !== 'full' || String(act.id) !== String(card.id)) return tries > 6; // left already
    var root = activeBody();
    if (!root) return false;
    var resume = root.querySelector('.button--mx-resume:not(.hide)');
    if (resume) return press(resume) || true;
    var btn = root.querySelector('.full-start-new__buttons .button--play:not(.hide)') || root.querySelector('.button--play:not(.hide)');
    if (!btn) return false;
    var movie = act.movie || act.card || card;
    var auto = window.mx_auto;
    if (auto && typeof auto.play === 'function' && (typeof auto.on !== 'function' || auto.on())) {
      if (deskRemembered(movie)) {
        window.mx_watch.start(movie);
        return true;
      }
      if (auto.play(movie)) return true;
      if (tries < 24) return false; // the page's torrent button may come a moment later
    }
    press(btn);
    return true;
  }

  /** As AutoSearch decides: a release kept for this title (src/watch.js) with a place on its timeline. */
  function deskRemembered(movie) {
    try {
      var w = window.mx_watch;
      var core = window.MxWatchCore;
      if (!w || !core || typeof w.get !== 'function' || typeof w.start !== 'function') return false;
      var r = w.get(movie);
      return !!(r && core.target(r, function (h) {
        try {
          return Lampa.Timeline.view(h);
        } catch (e) {
          return null;
        }
      }));
    } catch (e) {
      return false;
    }
  }

  /** The hero's titles: the TV hero's (trending today, with their facts). The last ones show at once (they keep for a
   *  month); when they are over an hour old, fresh ones are asked for, for the next time. None at all (TMDB silent on a
   *  first visit): the hero steps aside, the rows go up under the top bar, and it is asked for again. */
  function deskHero(done) {
    if (deskHeroCache && Date.now() - deskHeroCache.t < 36e5) return done(deskHeroCache.d);
    var kept = store('hero_desk', 30 * DAY);
    var old = kept && kept.d && kept.d.length ? kept.d : null;
    if (old) {
      deskHeroCache = { t: kept.t, d: old };
      done(old);
      if (Date.now() - kept.t < 36e5) return;
    }
    var host = deskHost;
    var wait = 8000;
    var ask = safe(function () {
      if (!old && (!host || !document.body.contains(host))) return; // that page is gone: its next one asks itself
      loadHero(safe(function (slides) {
        if (slides && slides.length) {
          deskHeroCache = { t: Date.now(), d: slides };
          keep('hero_desk', slides);
          if (!old) deskHeroCome(host, function () { done(slides); });
        } else if (!old) {
          deskHeroAway(host, true);
          setTimeout(ask, wait);
          wait = Math.min(60000, wait * 2);
        }
      }));
    });
    ask();
  }

  function deskHeroAway(host, on) {
    if (!host) return;
    host.classList.toggle('is-gone', on);
    var act = host.closest('.activity');
    if (act) act.classList.toggle('mvx-has-hero', !on);
  }

  /** The hero that stepped aside is back: where it moves nothing from under the hand — at the page's top, with no poster
   *  under the pointer and the keys out of use. */
  function deskHeroCome(host, show) {
    if (!host || !host.classList.contains('is-gone')) return show();
    if (!document.body.contains(host)) return;
    if (deskHost === host && host.closest('.activity--active') && dsc.y < 2 && !deskHover && !pcKbd() && !pcLayer()) {
      deskHeroAway(host, false);
      show();
      return;
    }
    setTimeout(safe(function () { deskHeroCome(host, show); }), 1500);
  }

  /** The main page's hero host: the first thing in its list, the rows after it (it moves with the page). */
  function deskHeroHost() {
    if (component() !== 'main') return;
    var act = activeBody();
    var body = act && act.querySelector('.activity__body .scroll__body');
    if (!body || !body.querySelector('.items-line')) return; // the hero comes with the first row
    var host = body.querySelector('.mvx-hero-host');
    if (!host) {
      host = make('div', 'mvx-hero-host');
      body.insertBefore(host, body.firstChild);
      body.classList.add('mvx-hero-list');
      act.classList.add('mvx-has-hero');
    }
    if (host !== deskHost) {
      deskHost = host;
      deskEmit('hero', host);
    }
  }

  /** A poster under the pointer (not a wide card, not the keyboard's): the bundle's preview. */
  function deskOver(t) {
    var card = t.closest('.card');
    if (card && (!card.card_data || card.classList.contains('card--wide') || card.classList.contains('card--collection') ||
        card.closest('.mxu-line--continue') || !card.closest('.activity--active, .search'))) card = null;
    if (card && dsc.rest) return; // the page moved under the pointer, the mouse did not
    if (card) {
      if (!deskHover || deskHover.el !== card) {
        deskHover = { el: card, card: card.card_data };
        deskEmit('hover', deskHover);
      }
      return;
    }
    if (deskHover && !t.closest('.mvx-preview')) {
      deskHover = null;
      deskEmit('hover', null);
    }
  }

  // ---- the page goes with the wheel

  function boxBody(box) {
    try { return box.Scroll.body(true); } catch (e) { return null; }
  }

  /** The active page's own vertical list (Lampa's Scroll: a transform, no native scroll). */
  function deskScrollEl() {
    var act = activeBody();
    if (!act) return null;
    // «Торренты», «Онлайн»: the files, not the words on their left
    var files = act.querySelector('.activity__body .explorer__files-body');
    var list = files ? qa('.scroll', files) : qa('.activity__body .scroll', act);
    for (var i = 0; i < list.length; i++) {
      var sc = list[i];
      if (!sc.classList.contains('scroll--horizontal') && sc.Scroll && typeof sc.Scroll.shift === 'function') return sc;
    }
    return null;
  }

  function deskPos(sc) {
    try {
      return -(sc.Scroll.vieport().position || 0);
    } catch (e) {
      return 0;
    }
  }

  /** The wheel: a notch is the page's next row, as in Lampa: a row of the main page (the hero's place first), the next
   *  line of posters, of releases. It is told by where the page stands, not by the keys' focus (Lampa's way): that one
   *  stays where the keys left it, and a notch would have brought the page back there. A page with none of these goes by
   *  what its owner does with the wheel. */
  function deskStep(dir) {
    var sc = deskScrollEl();
    var body = sc && boxBody(sc);
    if (!body) return;
    var list = qa('.items-line', body);
    if (!list.length) list = qa('.card', body);
    if (!list.length && sc.closest('.explorer')) list = qa('.selector', body);
    if (!list.length) return boxStep(sc, dir);
    var top = body.getBoundingClientRect().top;
    var stops = [0];
    each(list, function (el) {
      var r = el.getBoundingClientRect();
      var y = Math.round(r.top - top);
      if (r.height && y > 120 && y !== stops[stops.length - 1]) stops.push(y); // only the page's name over it: the page's top
    });
    stops.push(1e6); // past the last row: the page's end (Lampa keeps it there)
    var at = dsc.glide === sc ? dsc.target : deskPos(sc);
    deskGlideTo(sc, stepTo(stops, at, dir, sc.clientHeight), 'wheel');
  }

  /** The page by px: PageUp, PageDown, a finger. */
  function deskBy(dy, how) {
    var sc = deskScrollEl();
    if (!sc) return;
    deskRest();
    deskGlideTo(sc, (dsc.glide === sc ? dsc.target : deskPos(sc)) + dy, how);
  }

  /** The page moves or changes under a mouse at rest: the poster that comes under it shows no preview until the mouse
   *  itself moves (deskMoved); an open one goes (close: a menu over the page too). */
  function deskRest(close) {
    dsc.rest = { x: pcPointer.x, y: pcPointer.y };
    if (deskHover) {
      deskHover = null;
      deskEmit('hover', null);
    }
    if (close) deskEmit('glide', true);
  }

  /** A laptop's touch screen: the page and its rows go with the finger, let go in motion they slide on.
   *  (Lampa's own finger scrolling: deskWatch took each of its moves for the keys' and put the page back, a title's words
   *  went under the clear bar.) */
  function deskTouch() {
    var at = null;
    var none = function () {};
    var turn = function (px, last) {
      if (!at || !at.way || pcLayer()) return;
      pcMouse({});
      keyAt = pcWheelSeen = Date.now();
      pcTurned({ target: at.target, preventDefault: none, stopPropagation: none }, { x: at.way === 'x' ? px : 0, y: at.way === 'y' ? px : 0 }, last ? 'last' : 'move');
    };
    document.addEventListener('touchstart', function (e) {
      var t = e.touches[0];
      at = e.touches.length === 1 && !pcLayer() ? { target: e.target, x: t.clientX, y: t.clientY, way: '', v: 0, when: Date.now() } : null;
      document.documentElement.style.overscrollBehaviorX = 'none'; // sideways past a row's end was the browser's «back»
    }, { capture: true, passive: true });
    document.addEventListener('touchmove', safe(function (e) {
      if (!at) return;
      e.stopPropagation(); // not Lampa's
      var t = e.touches[0];
      var dx = at.x - t.clientX;
      var dy = at.y - t.clientY;
      if (!at.way && Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      at.way = at.way || (Math.abs(dx) > Math.abs(dy) ? 'x' : 'y');
      at.x = t.clientX;
      at.y = t.clientY;
      var px = at.way === 'x' ? dx : dy;
      var ms = Math.max(1, Date.now() - at.when);
      at.when += ms;
      at.v = at.v * 0.3 + (px / ms) * 0.7;
      turn(px);
    }), { capture: true, passive: true });
    document.addEventListener('touchend', safe(function () {
      if (at && Date.now() - at.when < 60 && Math.abs(at.v) > 0.3) turn(at.v * 240, true);
      at = null;
    }), { capture: true, passive: true });
  }

  /** PageUp, PageDown, End, Home: a page of any site goes by them, Lampa has nothing for them. */
  function deskPages(e) {
    if (e.keyCode < 33 || e.keyCode > 36 || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (pcLayer() || document.body.classList.contains('search--open') || /^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName)) return;
    pcStop(e);
    pcMouse({}); // the next arrow key begins with what is on the screen
    keyAt = pcWheelSeen = Date.now();
    var dy = [-0.8 * window.innerHeight, 0.8 * window.innerHeight, 1e6, -1e6][e.keyCode - 33];
    if (activeFt()) ftBy(activeFt(), dy);
    else deskBy(dy, 'wheel');
  }

  /** The mouse moved: after a glide the poster now under it may show its preview. */
  function deskMoved(e) {
    if (!dsc.rest) return;
    var dx = pcPointer.x - dsc.rest.x;
    var dy = pcPointer.y - dsc.rest.y;
    if (dx * dx + dy * dy <= 16) return;
    dsc.rest = null;
    if (!pcKbd() && e.target && e.target.closest) deskOver(e.target);
  }

  /** Where the page is (px from its top): a title page slides its own way (ftLift), Lampa's list there never moves. */
  function deskAt(sc) {
    var ft = activeFt();
    return ft ? ft.lift || 0 : deskPos(sc);
  }

  function deskScrollTo(y) {
    var sc = deskScrollEl();
    if (sc) deskGlideTo(sc, y);
  }

  /** The list at y at once, no glide: a place given back. */
  function deskPut(sc, y) {
    dsc.own = true;
    try {
      sc.Scroll.shift(Math.max(0, y) - deskPos(sc));
    } finally {
      dsc.own = false;
    }
    dsc.el = sc;
    dsc.mine = dsc.target = deskPos(sc);
    deskScrolled(dsc.mine);
    deskVisible(sc);
  }

  /** Where the page stands: the first card (or button) under the top bar and how far it is from the page's edge, for a
   *  window of another size (deskResized). Lampa's own place comes along when the keys' card is out of sight: its next
   *  cards, its keys and its own answer to a new size go by it. */
  function deskTell(sc) {
    dsc.place = { sc: sc, el: null, dy: 0 };
    var y = deskPos(sc);
    var body = sc.querySelector('.scroll__body');
    if (y < 2 || !body) return;
    var bar = document.querySelector('.mvx-top');
    var line = bar ? bar.getBoundingClientRect().bottom : 0;
    var list = qa('.card', body);
    if (!list.length) list = qa('.selector', body);
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      if (r.height && r.right > 0 && r.left < window.innerWidth && r.top + r.height / 2 > line) {
        dsc.place.el = list[i];
        dsc.place.dy = r.top - body.getBoundingClientRect().top - y;
        break;
      }
    }
    var cur = deskFocused();
    if (cur && sc.contains(cur) && deskInView(cur)) return;
    var at = dsc.place.el && pcPlaceOf(dsc.place.el);
    if (at) at.comp.active = at.i;
  }

  /** The window got another size: Lampa has just slid the page to its keys' row; what was under the top bar is there
   *  again. */
  function deskResized(place) {
    var sc = deskScrollEl();
    if (!sc || !place || place.sc !== sc || activeFt()) return;
    var body = sc.querySelector('.scroll__body');
    var y = 0;
    if (place.el) {
      if (!body || !body.contains(place.el)) return;
      y = place.el.getBoundingClientRect().top - body.getBoundingClientRect().top - place.dy;
    }
    deskPut(sc, y);
    dsc.place = place;
  }

  function deskFocused() {
    var nav = window.Navigator;
    return nav && typeof nav.getFocusedElement === 'function' ? nav.getFocusedElement() : null;
  }

  /** The list goes to y (px from its top; Lampa keeps it within the list) by Lampa's own transition; at once under a
   *  finger (how: 'move'), with reduced motion or the animations off. */
  function deskGlideTo(sc, y, how) {
    var instant = how === 'move' || reducedMotion() || deskSettings().motion === 'off';
    var cur = deskPos(sc);
    // already there (a page's top asked on a page at its top): nothing moves, nothing closes
    if (Math.abs(Math.max(0, y) - cur) < 0.5 && dsc.glide !== sc) {
      dsc.el = sc;
      dsc.target = cur;
      deskScrolled(cur);
      return;
    }
    deskGlideOn(sc, !!how);
    dsc.own = true;
    try {
      sc.Scroll[instant ? 'shift' : 'wheel'](Math.max(0, y) - cur);
    } finally {
      dsc.own = false;
    }
    var at = deskPos(sc);
    dsc.el = sc;
    dsc.target = at;
    dsc.mine = at;
    deskScrolled(at);
    var now = Date.now();
    // what comes into view gets drawn while the page slides; near the end the next rows come now, not only when it stops
    // (Lampa's main page adds a queued row each time its list stops moving: a whole turn of the wheel left the end
    // reached and the rows still waiting)
    // (after a frame: the page answers the wheel first)
    if (now - dsc.seen > 120) {
      dsc.seen = now;
      requestAnimationFrame(function () {
        setTimeout(safe(function () {
          if (dsc.glide !== sc) return;
          deskVisible(sc);
          deskMore(sc);
        }), 0);
      });
    }
    clearTimeout(dsc.endT);
    dsc.endT = setTimeout(safe(deskGlideEnd), instant && how !== 'move' ? 0 : 340);
  }

  /** The page starts to move: its list stops taking the pointer (nothing re-hovers under a resting pointer while the
   *  posters pass under it: .mvx-glide); an open preview or menu closes. */
  function deskGlideOn(sc, wheel) {
    if (dsc.glide === sc) return;
    if (dsc.glide) dsc.glide.classList.remove('mvx-glide');
    dsc.glide = sc;
    sc.classList.add('mvx-glide');
    if (wheel) deskEmit('glide', true); // the wheel: a preview or a menu open over the page closes
  }

  function deskGlideEnd() {
    clearTimeout(dsc.endT);
    var sc = dsc.glide;
    dsc.glide = null;
    if (!sc) return;
    sc.classList.remove('mvx-glide');
    if (document.body.contains(sc)) deskSettle(sc);
  }

  /** The page stopped: posters in view load, Lampa's queued rows come, the next page when near the end. */
  function deskSettle(sc) {
    safe(deskTell)(sc);
    deskVisible(sc);
    var S = sc.Scroll;
    try {
      if (typeof S.onAnimateEnd === 'function') S.onAnimateEnd();
      if (typeof S.onEnd === 'function' && typeof S.isEnd === 'function' && S.isEnd()) S.onEnd();
    } catch (e) { /* the page went */ }
  }

  function deskMore(sc) {
    var S = sc.Scroll;
    try {
      if (typeof S.isEnd !== 'function' || !S.isEnd()) return;
      if (typeof S.onAnimateEnd === 'function') S.onAnimateEnd();
      if (typeof S.onEnd === 'function') S.onEnd();
    } catch (e) { /* the page went */ }
  }

  function deskVisible(sc) {
    try {
      if (Lampa.Layer && typeof Lampa.Layer.visible === 'function') Lampa.Layer.visible(sc);
    } catch (e) { /* old Lampa */ }
  }

  function deskScrolled(y) {
    y = Math.max(0, Math.round(y));
    if (y === dsc.y) return;
    dsc.y = y;
    bodyClass('mvx-scrolled', y > 24);
    deskEmit('scroll', y);
  }

  /** Lampa moves the page itself (the keys: a row to the top): the top bar follows; on the main page a row the keys
   *  reach right under the hero keeps the hero in view (Lampa would put the row at the top). */
  var deskObs = null;
  var deskObsEl = null;

  function deskWatch() {
    var sc = deskScrollEl();
    var body = sc && sc.querySelector('.scroll__body');
    if (!body || body === deskObsEl || !window.MutationObserver) {
      deskScrolled(body ? deskAt(sc) : 0);
      return;
    }
    if (deskObs) deskObs.disconnect();
    deskObsEl = body;
    var top = safe(function (first) {
      var y = deskAt(sc);
      deskScrolled(y);
      // our own moves (the wheel, a page's top, a place given back) are not the keys'
      if (dsc.own || dsc.glide || ((!first || dsc.back === sc) && Math.abs(y - dsc.mine) < 1)) return;
      var ft = activeFt();
      // a picker, the settings or a menu closed under the mouse: Lampa took the page to its keys' row, it stays where it was
      if (!first && !ft && dsc.el === sc && Date.now() - dsc.hold < 150) return deskPut(sc, dsc.mine);
      dsc.place = null;
      // the first row took the focus (a page just opened, the keys came down from the hero): what is over it — the hero,
      // the page's name — stays in view (no glide, the keys want it now)
      var over = deskHost && sc.contains(deskHost) ? deskHost : deskHeadEl && sc.contains(deskHeadEl) ? deskHeadEl : null;
      if (over && y > 0 && y <= over.offsetHeight + 80) {
        // in a low window the page goes up by as much as the row in focus needs to be whole
        var card = pcKbd() && sc.querySelector('.card.focus');
        var need = card ? card.getBoundingClientRect().bottom - body.getBoundingClientRect().top + 24 +
          (parseFloat(getComputedStyle(body.parentNode).paddingTop) || 0) - sc.clientHeight : 0;
        var keep = Math.max(0, Math.min(y, Math.round(need)));
        dsc.own = true;
        try {
          sc.Scroll.shift(keep - y);
        } finally {
          dsc.own = false;
        }
        y = keep;
        deskScrolled(keep);
      }
      if (ft) return;
      dsc.el = sc;
      dsc.mine = y;
    });
    top(true);
    dsc.back = null;
    deskObs = new MutationObserver(function () { top(false); });
    deskObs.observe(body, { attributes: true, attributeFilter: ['style'] });
  }

  // ---- «?»: the keys' help (desk.js draws it)

  function deskHelpKey(e) {
    if (!(e.key === '?' || (e.code === 'Slash' && e.shiftKey)) || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
    var ctrl = (Lampa.Controller.enabled() || {}).name;
    if (ctrl !== 'mvx_pop' && (pcLayer() || document.body.classList.contains('search--open'))) return;
    pcStop(e);
    deskEmit('keyshelp', true);
  }

  // ---- the keys go on from what is in view

  /** The key that brings the keys into use shows where they are, the next one walks on from there: the mouse was in use,
   *  nothing was marked, and the first ↓ of a fresh page jumped over its first row. On a page it marks the poster under
   *  the pointer (when the mouse went there itself), else the keys' own when it is in view, else the first of the top
   *  row in view: after the wheel Lampa's focus is on a poster off screen, the keys would slide the page back to it. */
  function deskLandKey(e) {
    var fresh = pcFresh === e;
    pcFresh = null;
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (!(e.keyCode >= 37 && e.keyCode <= 40) && !(fresh && e.keyCode === 13)) return;
    var a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable)) return;
    if (document.body.classList.contains('search--open') || deskPlaying()) return;
    var ctrl = (Lampa.Controller.enabled() || {}).name;
    var cur = deskFocused();
    var sc = (ctrl === 'items_line' || ctrl === 'content') && component() !== 'full' && !pcLayer() ? deskScrollEl() : null;
    if (sc) {
      var mine = cur && sc.contains(cur) ? cur : null;
      var seen = mine && deskInView(mine) ? mine : null;
      if (seen && !fresh) return;
      var to = (fresh && !dsc.rest && deskUnder(sc)) || seen || deskLandTarget(sc) || mine;
      if (to && (to.closest('.card, .items-line') || !deskCards(sc)) && deskLandOn(to)) return pcStop(e);
    }
    if (!fresh || !cur || !document.body.contains(cur)) return;
    var r = cur.getBoundingClientRect();
    if (r.width && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1) pcStop(e);
  }

  function deskPlaying() {
    try {
      return !!(Lampa.Player.opened && Lampa.Player.opened());
    } catch (e) {
      return false;
    }
  }

  /** Most of it on screen, under the top bar. */
  function deskInView(el) {
    var r = el.getBoundingClientRect();
    if (!r.height || !r.width) return false;
    var bar = document.querySelector('.mvx-top');
    var top = bar ? bar.getBoundingClientRect().bottom : 0;
    var seen = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, top);
    return seen >= r.height * 0.4 && r.right > 0 && r.left < window.innerWidth;
  }

  function deskCards(sc) {
    return !!sc.querySelector('.card.selector');
  }

  function deskUnder(sc) {
    var under = pcPointer.x >= 0 ? document.elementFromPoint(pcPointer.x, pcPointer.y) : null;
    var card = under && under.closest ? under.closest(deskCards(sc) ? '.card.selector' : '.selector') : null;
    return card && sc.contains(card) && deskInView(card) ? card : null;
  }

  function deskLandTarget(sc) {
    var best = deskUnder(sc);
    if (best) return best;
    var bestTop = 0;
    var bestLeft = 0;
    each(qa(deskCards(sc) ? '.card.selector' : '.selector', sc), function (c) {
      if (c.classList.contains('hide') || !deskInView(c)) return;
      var r = c.getBoundingClientRect();
      var top = Math.round(r.top / 8);
      if (!best || top < bestTop || (top === bestTop && r.left < bestLeft)) {
        best = c;
        bestTop = top;
        bestLeft = r.left;
      }
    });
    return best;
  }

  /** Lampa's focus onto a poster: a row of the main page takes the keys with it as its last one (the row's own
   *  toggle, as if the keys had come there), a grid's poster takes the focus in the grid's controller. */
  function deskLandOn(el) {
    if (el.closest('.items-line')) {
      var at = pcPlaceOf(el);
      if (!at || typeof at.item.toggle !== 'function') return false;
      at.item.last = el;
      at.item.toggle();
      return true;
    }
    if ((Lampa.Controller.enabled() || {}).name !== 'content') return false;
    // the posters the glide brought in (the next pages come while it glides) are not yet in Lampa's list of the keys:
    // it would not focus them
    var sc = deskScrollEl();
    if (deskCards(sc) && typeof Lampa.Controller.collectionSet === 'function') Lampa.Controller.collectionSet(sc);
    Lampa.Controller.collectionFocus(el, sc);
    return true;
  }

  // ---- the keys: the top bar and the hero are places of Lampa's controller

  /** Where ↑ from a page's top goes: the hero on the main page (came from its rows), a catalogue's filters, else the
   *  top bar. */
  function deskHeadTarget() {
    var fromPage = ctrlLast === 'items_line' || ctrlLast === 'content';
    if (component() === 'main' && deskHeroKeys() && fromPage) return 'mvx_hero';
    if (fromPage && deskHeadKeys()) return 'mvx_head';
    return 'mvx_top';
  }

  /** The page's own controller (where ↓ from the top bar or the head goes back to). */
  function deskPageCtrl() {
    return ctrlLast && PAGE_CTRL.indexOf(ctrlLast) >= 0 && ctrlLast !== 'menu' ? ctrlLast : 'content';
  }

  function deskHeroKeys() {
    var host = deskHost && document.body.contains(deskHost) ? deskHost : null;
    var box = host && host.querySelector('.mvx-hero__btns');
    return box && box.querySelector('.selector') ? box : null;
  }

  function deskTopKeys() {
    var box = document.querySelector('.mvx-top__nav');
    return box && box.querySelector('.selector') ? document.querySelector('.mvx-top') : null;
  }

  /** The bundle asks for the keyboard's focus on one of its own (a click's twin: the keys continue from there). */
  function deskFocus(el) {
    if (!el || !el.closest) return;
    var C = Lampa.Controller;
    var where = el.closest('.mvx-top') ? 'mvx_top' : el.closest('.mvx-hero__btns') ? 'mvx_hero' : el.closest('.mvx-head-host') ? 'mvx_head' : '';
    if (!where) return;
    if (C.enabled().name !== where) C.toggle(where);
    C.collectionFocus(el, where === 'mvx_top' ? deskTopKeys() : where === 'mvx_hero' ? deskHeroKeys() : deskHeadKeys());
  }

  /** ↓ from the head onto the page: its first card, not the head's own items (Lampa's grid counts them in its list). */
  function deskToPage() {
    var C = Lampa.Controller;
    C.toggle(deskPageCtrl());
    var host = deskHeadEl;
    var on = document.querySelector('.activity--active .selector.focus');
    if (!host || (on && !host.contains(on))) return;
    var sc = deskScrollEl();
    var card = sc && sc.querySelector('.card.selector');
    if (card) C.collectionFocus(card, sc);
  }

  function deskControllers() {
    var C = Lampa.Controller;
    // ← → along a box's selectors (Lampa's Navigator is its own); past an end: edge()
    var walk = function (box, dir, edge) {
      if (!box) return;
      var list = qa('.selector', box).filter(function (el) { return el.offsetParent !== null; });
      var i = -1;
      for (var k = 0; k < list.length; k++) if (list[k].classList.contains('focus')) i = k;
      var n = i + dir;
      if (n >= 0 && n < list.length) C.collectionFocus(list[n], box);
      else if (edge) edge();
    };
    C.add('mvx_top', {
      toggle: function () {
        var box = deskTopKeys();
        if (!box) {
          setTimeout(safe(function () { if (C.enabled().name === 'mvx_top') C.toggle(ctrlLast && ctrlLast !== 'mvx_top' ? ctrlLast : 'content'); }), 0);
          return;
        }
        C.collectionSet(box);
        var on = box.querySelector('.selector.is-active') || box.querySelector('.selector');
        C.collectionFocus(on, box);
        deskScrollTo(0);
      },
      left: function () { walk(deskTopKeys(), -1); },
      right: function () { walk(deskTopKeys(), 1); },
      up: function () {},
      down: function () {
        if (component() === 'main' && deskHeroKeys()) C.toggle('mvx_hero');
        else if (deskHeadKeys()) C.toggle('mvx_head');
        else C.toggle(deskPageCtrl());
      },
      back: function () { Lampa.Activity.backward(); }
    });
    // a catalogue's filters (and any head with buttons) between the top bar and the page
    C.add('mvx_head', {
      toggle: function () {
        var box = deskHeadKeys();
        if (!box) {
          setTimeout(safe(function () { if (C.enabled().name === 'mvx_head') C.toggle(deskPageCtrl()); }), 0);
          return;
        }
        C.collectionSet(box);
        C.collectionFocus(box.querySelector('.selector.focus') || box.querySelector('.selector'), box);
        deskScrollTo(0);
      },
      left: function () { deskNear(deskHeadKeys(), 'left'); },
      right: function () { deskNear(deskHeadKeys(), 'right'); },
      up: function () {
        if (!deskNear(deskHeadKeys(), 'up')) C.toggle('mvx_top');
      },
      down: function () {
        if (!deskNear(deskHeadKeys(), 'down')) deskToPage();
      },
      back: function () { Lampa.Activity.backward(); }
    });
    // a popover of the bundle (deskKeys): its items by where they are, Back closes it
    C.add('mvx_pop', {
      toggle: function () {
        var p = deskPop;
        if (!p || !document.body.contains(p.box)) {
          setTimeout(safe(function () { if (C.enabled().name === 'mvx_pop') C.toggle((p && p.prev) || 'content'); }), 0);
          return;
        }
        C.collectionSet(p.box);
        C.collectionFocus(p.box.querySelector('.selector.focus') || p.box.querySelector('.selector.is-on') || p.box.querySelector('.selector'), p.box);
      },
      up: function () { if (deskPop) deskNear(deskPop.box, 'up'); },
      down: function () { if (deskPop) deskNear(deskPop.box, 'down'); },
      left: function () { if (deskPop) deskNear(deskPop.box, 'left'); },
      right: function () { if (deskPop) deskNear(deskPop.box, 'right'); },
      back: function () {
        var p = deskPop;
        if (p && p.back) p.back();
        else C.toggle('content');
      }
    });
    C.add('mvx_hero', {
      toggle: function () {
        var box = deskHeroKeys();
        if (!box) {
          setTimeout(safe(function () { if (C.enabled().name === 'mvx_hero') C.toggle('content'); }), 0);
          return;
        }
        C.collectionSet(box);
        C.collectionFocus(box.querySelector('.selector.focus') || box.querySelector('.selector'), box);
        deskScrollTo(0);
        deskEmit('herokeys', true);
      },
      left: function () { walk(deskHeroKeys(), -1, function () { deskEmit('herostep', -1); }); },
      right: function () { walk(deskHeroKeys(), 1, function () { deskEmit('herostep', 1); }); },
      up: function () { C.toggle('mvx_top'); },
      down: function () { C.toggle('content'); },
      gone: function () { deskEmit('herokeys', false); },
      back: function () { Lampa.Activity.backward(); }
    });
  }

  // the page's own places of the keys: anything else that gives them back to the page lay over it
  var DESK_PLACES = ['content', 'items_line', 'mvx_top', 'mvx_hero', 'mvx_head'];

  function deskStart() {
    deskBridge();
    deskClasses();
    setTimeout(safe(deskSoftAsk), 2500);
    safe(deskControllers)();
    document.addEventListener('keydown', safe(deskLandKey), true);
    document.addEventListener('keydown', safe(deskHelpKey), true);
    // Lampa sized its pages by the rail (the window less its width): the rail has no width here, the pages take it all
    setTimeout(safe(function () {
      if (Lampa.Layer && typeof Lampa.Layer.update === 'function') Lampa.Layer.update();
    }), 0);
    try {
      Lampa.Storage.listener.follow('change', safe(function (e) {
        if (!e || DESK_KEYS.indexOf(e.name) < 0) return;
        deskClasses();
        deskEmit('settings', deskSettings());
      }));
    } catch (e) { /* old Lampa */ }
    // a window of another size: the page stands at the same posters
    try {
      Lampa.Listener.follow('resize_end', safe(function () {
        var place = dsc.place; // Lampa's own move, on its way now, forgets it
        setTimeout(safe(function () { deskResized(place); }), 0);
      }));
    } catch (e) { /* old Lampa */ }
    document.addEventListener('keydown', safe(deskPages), true);
    // the keyboard took over: the pointer's preview goes
    document.addEventListener('keydown', function (e) {
      if (deskHover && PC_NAV_KEYS.indexOf(e.keyCode) >= 0) {
        deskHover = null;
        deskEmit('hover', null);
      }
    }, true);
    try {
      Lampa.Listener.follow('activity', safe(function (e) {
        if (!e || e.type !== 'start') return;
        dsc.hold = 0;
        deskRest();
        setTimeout(safe(function () {
          deskWatch();
          deskEmit('page', deskPage());
        }), 0);
      }));
    } catch (e) { /* old Lampa */ }
    // a picker opened from the top bar or a page (Lampa's «Каталог», a source list) closes back there, not into the
    // keys' drawer (Lampa sends its back to the left menu: the menu is always on screen elsewhere)
    var selFrom = '';
    var prevName = '';
    try {
      Lampa.Controller.listener.follow('toggle', safe(function (e) {
        var name = e && e.name;
        if (!name) return;
        if (name === 'select' && prevName !== 'select') selFrom = prevName;
        if ((name === 'content' || name === 'items_line') && prevName && !pcKbd() && DESK_PLACES.indexOf(prevName) < 0) dsc.hold = Date.now();
        if (name === 'menu' && prevName === 'select' && selFrom && selFrom !== 'menu') {
          var to = selFrom === 'mvx_top' || selFrom === 'mvx_head' || PAGE_CTRL.indexOf(selFrom) >= 0 ? selFrom : 'content';
          setTimeout(safe(function () {
            if (Lampa.Controller.enabled().name === 'menu') Lampa.Controller.toggle(to);
          }), 0);
        }
        prevName = name;
      }));
    } catch (e) { /* old Lampa */ }
    safe(deskTouch)();
    safe(deskHeadWatch)();
    deskLoad();
  }

  /** Each scan on a computer's desk look: the hero's host, the page's head, the page's scroll watched, the top bar's
   *  section. */
  /** «Спорт» (a plugin's page): the dates on its cards have no class, only a grey ground written into them. */
  function sportDates() {
    each(qa('.activity--active .card--wide.card--small .card__view > div:not([class])'), function (d) {
      if (/#535353|83, 83, 83/.test(d.getAttribute('style') || '')) d.className = 'mvx-date';
    });
  }

  function deskScan() {
    deskHeroHost();
    sportDates();
    deskHeadHost();
    deskWatch();
    var p = deskPage();
    var key = p.component + '|' + p.section;
    if (key !== deskScan.last) {
      deskScan.last = key;
      deskEmit('page', p);
    }
  }

  // ------------------------------------------------------------------ the sections of «Ещё»: ours, never a dead end

  var SEC_WAIT = 9000; // CUB silent for so long: TMDB answers instead

  function secDay(back) {
    return new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
  }

  function secSource(json) {
    each((json && json.results) || [], function (c) { if (!c.source) c.source = 'tmdb'; });
    return json;
  }

  /** «Релизы» come from CUB. Nothing from it (an error, silence, an empty first page): what came out on digital and
   *  disc in the last three months, from TMDB. A list begun from one source goes on from it. */
  function secReleases() {
    var api = Lampa.Api;
    if (!api || typeof api.relise !== 'function' || api.relise.mxu) return;
    var orig = api.relise;
    var own = function (params, ok, fail) {
      params.mxu_tmdb = true;
      tmdb('discover/movie?with_release_type=4|5&release_date.gte=' + secDay(90) + '&release_date.lte=' + secDay(0) +
        '&include_adult=false&sort_by=popularity.desc&page=' + (params.page || 1), function (json) { ok(secSource(json)); }, fail);
    };
    api.relise = function (params, ok, fail) {
      if (params.mxu_tmdb) return own(params, ok, fail);
      if ((params.page || 1) > 1) return orig.call(api, params, ok, fail);
      secFirst(function (got, no) {
        orig.call(api, params, function (data) {
          if (data && data.results && data.results.length) got(data);
          else no();
        }, no);
      }, ok, function () { own(params, ok, fail); });
    };
    api.relise.mxu = true;
  }

  /** ask(got, no): the first answer wins; no() or SEC_WAIT without one: instead(), and a late answer is dropped. */
  function secFirst(ask, ok, instead) {
    var done = false;
    var timer = 0;
    var end = function (fn, arg) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(arg);
    };
    timer = setTimeout(function () { end(instead); }, SEC_WAIT);
    ask(function (data) { end(ok, data); }, function () { end(instead); });
  }

  /** A CUB section («Аниме», «Каталог» with CUB as the source): when CUB is silent the page is TMDB's, not a spinner.
   *  CUB speaks Russian only: in another language «Аниме» is TMDB's at once. */
  function secCategory() {
    var api = Lampa.Api;
    if (!api || typeof api.category !== 'function' || api.category.mxu) return;
    var orig = api.category;
    api.category = function (params, ok, fail) {
      if (!params || params.source !== 'cub') return orig.apply(api, arguments);
      if (params.url === 'anime' && !/^(ru|be)$/.test(window.MxT.lang())) {
        secAnime(ok, fail);
        return function (more, stop) { if (stop) stop(); };
      }
      var next = null;
      secFirst(function (got, no) {
        next = orig.call(api, params, got, no);
      }, ok, function () {
        next = null;
        if (params.url === 'anime') return secAnime(ok, fail);
        next = orig.call(api, extend(extend({}, params), { source: 'tmdb' }), ok, fail);
      });
      return function (more, stop) {
        if (typeof next === 'function') next(more, stop);
        else if (stop) stop();
      };
    };
    api.category.mxu = true;
  }

  function extend(to, from) {
    for (var k in from) if (Object.prototype.hasOwnProperty.call(from, k)) to[k] = from[k];
    return to;
  }

  function secAnime(ok, fail) {
    var ja = 'with_genres=16&with_original_language=ja&include_adult=false';
    var rows = [
      { title: T('Сейчас смотрят'), url: 'discover/tv?' + ja + '&air_date.gte=' + secDay(45) + '&air_date.lte=' + secDay(0) + '&sort_by=popularity.desc' },
      { title: T('Новые сериалы'), url: 'discover/tv?' + ja + '&first_air_date.gte=' + secDay(200) + '&first_air_date.lte=' + secDay(0) + '&sort_by=popularity.desc' },
      { title: T('С высоким рейтингом'), url: 'discover/tv?' + ja + '&vote_count.gte=500&sort_by=vote_average.desc' },
      { title: T('Полнометражные'), url: 'discover/movie?' + ja + '&sort_by=popularity.desc' },
      { title: T('Лучшие фильмы'), url: 'discover/movie?' + ja + '&vote_count.gte=500&sort_by=vote_average.desc' }
    ];
    var left = rows.length;
    var one = function () {
      if (--left) return;
      var list = rows.filter(function (r) { return r.results && r.results.length; });
      if (list.length) ok(list);
      else if (fail) fail();
    };
    each(rows, function (r) {
      tmdb(r.url, function (json) {
        secSource(json);
        r.results = json.results || [];
        r.page = 1;
        r.total_pages = json.total_pages || 1;
        r.source = 'tmdb';
        one();
      }, one);
    });
  }

  /** Lampa's own words and windows there: its feed's advert, «О приложении», the console's «send to the developers»
   *  (it would send this app's log to Lampa's). */
  function secTemplates() {
    var tpl = Lampa.Template;
    if (!tpl || typeof tpl.add !== 'function' || typeof tpl.string !== 'function') return;
    tpl.add('feed_head', '<div class="feed-head hide"><div class="feed-head__title"></div><div class="feed-head__info"></div></div>');
    tpl.add('console', tpl.string('console').replace(/<div class="console__button selector" data-action="send">[^<]*<\/div>/, ''));
    // "1.0.0+5878411.202612221735" -> "22.12.2026 (5878411)"
    var ver = String(window.__movixio_ui || '').replace(/^.*\+(\w+)\.(\d{4})(\d\d)(\d\d).*$/, '$4.$3.$2 ($1)');
    tpl.add('about', '<div class="about mxu-about">' +
      '<img class="mxu-about__logo" src="' + ASSETS + 'wordmark.png" alt="Movixio" width="192" height="40">' +
      '<p>' + T('Фильмы, сериалы и аниме в одном месте: поиск, просмотр, загрузки и продолжение с того же места на любом устройстве.') + '</p>' +
      '<div class="about__contacts">' +
        '<div><small>' + T('Сборка Movixio') + '</small><br><span>' + (ver || '—') + '</span></div>' +
        '<div><small>' + T('Основа: Lampa') + '</small><br><span class="version_app"></span></div>' +
        '<div class="hide platform_android"><small>' + T('Приложение для Android') + '</small><br><span class="version_android"></span></div>' +
      '</div>' +
      '<div class="mxu-about__rules">' +
        '<h3>' + T('Правила') + '</h3>' +
        '<p>' + T('Movixio ищет видео в сторонних источниках и показывает то, что они отдают. Своих фильмов и сериалов у сервиса нет, материалы источников он не выбирает и не проверяет.') + '</p>' +
        '<p>' + T('Что искать и смотреть, решаете вы. Соблюдайте законы своей страны и смотрите только то, на что у вас есть право.') + '</p>' +
        '<p>' + T('Описания, постеры и оценки берутся из TMDB. Movixio использует TMDB API, но не одобрен и не сертифицирован TMDB.') + '</p>' +
      '</div></div>');
    if (!desk) return;
    // a computer's feed: tiles with a wide picture, the same for a trailer, an episode and a film
    var item = '<div class="feed-item layer--visible">' +
      '<div class="feed-item__image-box"><img class="feed-item__image-img" alt=""></div>' +
      '<div class="feed-item__label"></div>' +
      '<div class="feed-item__poster-box hide"><img class="feed-item__poster-img" alt=""></div>' +
      '<div class="feed-item__body"><div class="feed-item__title"></div><div class="feed-item__info"></div>' +
      '<div class="feed-item__descr"></div><div class="feed-item__tags"></div><div class="feed-item__buttons"></div></div></div>';
    tpl.add('feed_item', item);
    tpl.add('feed_episode', item);
    // the whole tile opens what its button does
    document.addEventListener('click', safe(function (e) {
      var tile = e.target && e.target.closest && e.target.closest('.activity--active .feed-item');
      var btn = tile && !e.target.closest('.selector') && tile.querySelector('.feed-item__buttons .selector');
      if (btn) fire(btn, 'hover:enter');
    }));
  }

  // ------------------------------------------------------------------ messages

  /** A program error is Lampa's message too: «Error: …» or «Message: …» and a whole stack, over half of the screen for
   *  eight seconds. It stays in the log (Lampa's own console in the settings has it), the viewer sees the film. */
  function quietErrors() {
    var noty = Lampa.Noty;
    var show = noty && noty.show;
    if (typeof show !== 'function') return;
    noty.show = function (text) {
      if (typeof text === 'string' && /^(?:Error|Message): [\s\S]*<br><br>/.test(text)) {
        try { console.warn('[movixio-ui]', text.split('<br>').join('\n').slice(0, 900)); } catch (e) { /* no console */ }
        return;
      }
      return show.apply(this, arguments);
    };
  }

  // ------------------------------------------------------------------ a film on its way

  /** Lampa's loading screen of a film asks for the original of the backdrop, one or two megabytes, while the film itself
   *  is coming down the same line. The size the title's page has shown is in the browser already. */
  function lightLoading() {
    var L = Lampa.Loading;
    var begin = L && L.start;
    if (typeof begin !== 'function') return;
    L.start = function (cancel, text, options) {
      try {
        var media = options && options.media;
        var card = media && (media.card || media.movie || media);
        if (card && typeof card.backdrop_path === 'string' && card.backdrop_path.charAt(0) === '/') {
          var light = {};
          for (var k in card) light[k] = card[k];
          light.backdrop_path = Lampa.Api.img(card.backdrop_path, backdropSize(1));
          var opts = {};
          for (var o in options) opts[o] = options[o];
          opts.media = { card: light, first_title: media.first_title, title: media.title, logo: media.logo, background: media.background, img: media.img, thumbnail: media.thumbnail };
          options = opts;
        }
      } catch (e) { /* as Lampa has it */ }
      return begin.call(this, cancel, text, options);
    };
  }

  /** «Back» on the only page (a title opened by its link, any page reloaded): Lampa has nowhere to go and does nothing,
   *  in the apps it asks whether to leave. The main page is what lies under it, unless the person starts with this one. */
  function backHome() {
    var L = Lampa.Activity && Lampa.Activity.listener;
    if (!L || typeof L.send !== 'function' || L.send.__mxu || typeof Lampa.Activity.replace !== 'function') return;
    var send = L.send;
    L.send = function (type, data) {
      if (type === 'backward' && data && data.count === 1) {
        try {
          var c = component();
          var first = String(Lampa.Storage.field('start_page') || '').split('@')[0];
          if (c && c !== 'main' && c !== first && !(c === 'bookmarks' && first === 'favorite')) {
            var source = Lampa.Storage.field('source');
            Lampa.Activity.replace({ url: '', title: Lampa.Lang.translate('title_main') + ' - ' + source.toUpperCase(), component: 'main', source: source, page: 1 }, true);
            return;
          }
        } catch (e) { /* as Lampa has it */ }
      }
      return send.apply(this, arguments);
    };
    L.send.__mxu = true;
  }

  // ---- «Назад» on the main page, in a browser

  /** Lampa asks «Выход — Да, выйти» there and has no way to close a browser's page: its «Да» did nothing. A phone says to
   *  go back once more, as apps do, and lets the browser take that one; elsewhere «Да, выйти» leaves. True: no window. */
  function leaving(params) {
    var way = params && params.items && params.items[0];
    if (!way || !way.out || !window.MxBoot || !window.MxBoot.door) return false;
    if (/^(android|apple_tv|tizen|webos|orsay|netcast)$/.test(Lampa.Platform.get())) return false; // an app: Lampa closes it
    if (!phone) {
      var picked = params.onSelect;
      params.onSelect = function (a) {
        if (picked) picked.apply(this, arguments);
        if (a && a.out) window.MxBoot.leave();
      };
      return false;
    }
    if (navigator.standalone) return true; // an iPhone's home screen: nothing is behind it, and no key to go there
    window.MxBoot.door(3000);
    try { Lampa.Noty.show(T('Нажмите «Назад» ещё раз, чтобы выйти')); } catch (e) { /* old Lampa */ }
    return true;
  }

  // ---- presses Lampa loses

  /** Lampa gives an item its mouse and its finger (a click, a hover, a long press) when it sees the item come into the
   *  page, and passes over a change that takes something away in the same breath: a list written anew over the old one
   *  (innerHTML, replaceChild) answered the remote alone. Where that has happened a note goes in and out again: a plain
   *  addition, for which Lampa takes up everything there. */
  function bindReplaced() {
    var lost = function (el) { return el.classList.contains('selector') && !el.bind_events && !el.classList.contains('hg-button'); };
    new MutationObserver(function (list) {
      each(list, function (m) {
        if (!m.addedNodes.length || !m.removedNodes.length) return;
        var some = Array.prototype.some.call(m.addedNodes, function (n) {
          return n.nodeType === 1 && (lost(n) || qa('.selector', n).some(lost));
        });
        if (some) m.target.removeChild(m.target.appendChild(document.createComment('')));
      });
    }).observe(document, { childList: true, subtree: true });
  }

  /** After a key Lampa takes the page from under the mouse (pointer-events: none), and the item that lay there puts its
   *  light out as if the mouse had left it, even when that very key has just brought the focus to it: with a mouse or an
   *  air remote lying still the page stood without any focus. Such a «leave» is not told to it. */
  function keyKeepsFocus() {
    var key = -1e4;
    document.addEventListener('keydown', function () { key = Date.now(); }, true);
    document.addEventListener('mousemove', function () { key = -1e4; }, true);
    document.addEventListener('mouseleave', function (e) {
      if (Date.now() - key < 400 && e.target.classList && e.target.classList.contains('focus')) e.stopImmediatePropagation();
    }, true);
  }

  // ---- rules that slow the whole page down

  /** «.x > div + div» and «.x > * + *» name nothing on their left side a browser could look up. With one such rule anywhere
   *  it restyles every block of the page whenever a row is put in front of another one: 300 ms a row on a slow computer, in
   *  the middle of scrolling. Lampa has a dozen of them, and most plugins bring their own; «not the first child» says the
   *  same and is looked at in its own list only. */
  function quickRules() {
    var slow = />\s*(div|\*)\s*\+\s*\1(?![\w-])/g;
    // where they are in Lampa's sheets: looking through all the rules at every start took a box 0.2 s
    var places = {};
    try { places = JSON.parse(window.localStorage.getItem('mxu_quick') || '{}') || {}; } catch (e) { /* none */ }
    function change(r) {
      var quick = r.selectorText.replace(slow, '> $1:not(:first-child)');
      if (quick === r.selectorText) return false;
      r.selectorText = quick;
      return true;
    }
    function walk(rules, path, found) {
      each(rules, function (r, i) {
        if (r.selectorText) {
          if (r.selectorText.indexOf('+') >= 0 && change(r)) found.push(path.concat(i));
        } else if (r.cssRules) walk(r.cssRules, path.concat(i), found);
      });
    }
    function known(rules, list) {
      return list.every(function (path) {
        var r = { cssRules: rules };
        each(path, function (i) { r = r && r.cssRules && r.cssRules[i]; });
        return !!(r && r.selectorText && change(r));
      });
    }
    function sheet(el) {
      try {
        // a <style>'s text is at hand
        if (!el.sheet || (el.nodeName === 'STYLE' && el.textContent && el.textContent.search(slow) < 0)) return;
        var rules = el.sheet.cssRules;
        var key = tvBox && el.href ? el.href + ' ' + rules.length : '';
        if (key && places[key] && known(rules, places[key])) return;
        var found = [];
        walk(rules, [], found);
        if (!key) return;
        places[key] = found;
        var keys = Object.keys(places);
        if (keys.length > 12) delete places[keys[0]];
        window.localStorage.setItem('mxu_quick', JSON.stringify(places));
      } catch (e) { /* another site's sheet is closed to us */ }
    }
    qa('style, link[rel="stylesheet"]').forEach(sheet);
    new MutationObserver(function (list) {
      each(list, function (m) {
        each(m.addedNodes, function (n) { if (n.nodeName === 'STYLE') sheet(n); });
      });
    }).observe(document, { childList: true, subtree: true });
    document.addEventListener('load', function (e) { if (e.target.nodeName === 'LINK') sheet(e.target); }, true);
  }

  // ---- two quick presses

  /** The second of two quick presses in one place was meant for what stood there at the first one, not for the page or the
   *  window that has opened since: it opened the sheet of a title nobody had looked at yet. A slow phone shows the new page
   *  late and takes the presses made meanwhile after that: the time of a press is its own, not that of its handling. */
  function onePress() {
    var last = { t: -1e4, x: 0, y: 0, at: '' };
    var shown = -1e4;
    function clock(e) {
      return e.timeStamp > 0 && e.timeStamp < 1e12 ? e.timeStamp : performance.now(); // an old browser counts from 1970
    }
    Lampa.Listener.follow('activity', function (e) {
      if (e.type !== 'start') return;
      requestAnimationFrame(function () { requestAnimationFrame(function () { shown = performance.now(); }); });
    });
    function where() {
      var act = Lampa.Activity.active() || {};
      return act.component + ':' + (act.id || act.url || '') + ' ' +
        (document.body.className.match(/\b(?:selectbox|settings|search|menu|player)--(?:open|viewing)\b/g) || []).join() + ' ' +
        qa('body > .modal, .mxd-sheet-host:not(.is-out) .mxd-sheet, .mxu-sheet').length;
    }
    window.addEventListener('click', safe(function (e) {
      if (!e.isTrusted || !e.clientX) return; // a key, a script
      var now = { t: clock(e), x: e.clientX, y: e.clientY, at: where(), el: e.target };
      var quick = now.el !== last.el && // the same button is still there: «‹» twice is two steps back
        (now.t - last.t < 450 || (now.t - last.t < 2000 && now.t - shown < 300));
      if (quick && Math.abs(now.x - last.x) < 24 && Math.abs(now.y - last.y) < 24 && now.at !== last.at) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      last = now;
    }), true);
  }

  // ---- a setting that draws the pages anew

  /** The light version, the size of the interface, «Скрывать просмотренное»: Lampa starts the page at once, its keys go
   *  there and the settings close under the hand. The page waits till they are closed. */
  function refreshAfter(e) {
    var slide = e && e.object && e.object.activity;
    var proto = slide && Object.getPrototypeOf(slide);
    if (!proto || typeof proto.runRefresh !== 'function' || proto.runRefresh.mxu) return;
    var run = proto.runRefresh;
    proto.runRefresh = function () {
      var page = this;
      var open = function () { return layerOpen('settings--open') || layerOpen('selectbox--open'); };
      if (!layerOpen('settings--open')) return run.apply(page, arguments);
      if (page.__mxuLate) return;
      page.__mxuLate = setInterval(safe(function () {
        if (open()) return;
        clearInterval(page.__mxuLate);
        page.__mxuLate = 0;
        if (!page.component.destroyed && Lampa.Activity.own(page.component)) run.call(page); // else at its next start
      }), 150);
    };
    proto.runRefresh.mxu = true;
  }

  // ---- a page whose data come late

  /** Something lies over the page (butSearch: over the search) and has the keys: the rail, the settings, a menu, the
   *  search, a window, the player. */
  function covered(butSearch) {
    return /\b(?:menu|settings|selectbox)--open\b|\bplayer--viewing\b/.test(document.body.className) ||
      (!butSearch && layerOpen('search--open')) || !!document.querySelector('.modal, .player, .youtube-player, .console');
  }

  /** Can one of these be seen? */
  function anySeen(list) {
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      if (r.width > 1 && r.height > 1 && window.getComputedStyle(list[i]).visibility !== 'hidden') return true;
    }
    return false;
  }

  /** A TV: what was in focus is gone from the page and nothing took its place (an answer that came late, a plugin). The
   *  next key brings the focus back instead of going nowhere, and does nothing else. */
  function focusNet() {
    var held = false;
    var place = function () {
      var name = (Lampa.Controller.enabled() || {}).name;
      var search = layerOpen('search--open');
      if (PAGE_CTRL.indexOf(name) < 0 || name === 'menu' || (search && name !== 'items_line') || covered(search)) return '';
      var root = search ? document.querySelector('.main-search .search') : activeBody();
      if (!root || root.classList.contains('activity--load') || anySeen(qa('.focus', root)) || !anySeen(qa('.selector', root))) return '';
      return name;
    };
    window.addEventListener('keydown', safe(function (e) {
      if ([13, 37, 38, 39, 40].indexOf(e.keyCode) < 0 || /^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
      if (held && e.keyCode === 13) return pcStop(e); // OK is still down: it must not open what it has just found
      var name = place();
      if (!name) return;
      Lampa.Controller.toggle(name);
      if (place() === name) {
        var act = Lampa.Activity.active();
        if (act && act.activity && !layerOpen('search--open')) act.activity.start();
      }
      if (place()) return; // no way: as Lampa has it
      held = e.keyCode === 13;
      pcStop(e);
    }), true);
    window.addEventListener('keyup', function (e) {
      if (!held || e.keyCode !== 13) return;
      held = false;
      pcStop(e);
    }, true);
  }

  /** Lampa starts a page when its data come, wherever the person is by then: whatever was open over it was closed (the
   *  settings, the search, a film), and a page left by «Назад» before that took the keys away with it: nothing was in
   *  focus. A page that is not the open one any more is not started; one with something over it waits till that closes. */
  function lateStart(e) {
    var slide = e && e.object && e.object.activity;
    var proto = slide && Object.getPrototypeOf(slide);
    if (!proto || typeof proto.toggle !== 'function' || proto.toggle.mxu) return;
    var toggle = proto.toggle;
    proto.toggle = function () {
      var page = this;
      var open = function () {
        var act = Lampa.Activity.active();
        return !!act && act.activity === page && page.is_started !== false;
      };
      clearInterval(page.__mxuWaits);
      if (!open()) return;
      if (!covered()) return toggle.call(page);
      page.__mxuWaits = setInterval(safe(function () {
        if (open() && covered()) return;
        clearInterval(page.__mxuWaits);
        if (open()) toggle.call(page);
      }), 120);
    };
    proto.toggle.mxu = true;
  }

  // ---- a trailer that YouTube does not send

  /** Lampa waits for the frame for ever: «Загрузка…», then «нажмите "Плей"» on a player that is not there. When the frame
   *  has not said a word in twelve seconds, Lampa's own line about a video that cannot be played stands there. */
  function trailerWatch() {
    if (!Lampa.Player || !Lampa.Player.listener) return;
    // its pictures in the list of trailers: a line without one, not the browser's broken frame
    document.addEventListener('error', function (e) {
      var icon = e.target && e.target.classList && e.target.classList.contains('size-youtube') ? e.target.closest('.selectbox-item__icon') : null;
      if (icon) icon.style.display = 'none';
    }, true);
    var heard = 0;
    window.addEventListener('message', function (e) {
      if (e.data && e.data.bridgeId && /^(ready|stateChange|time|error)$/.test(e.data.type || '')) heard = Date.now();
    });
    Lampa.Player.listener.follow('start', safe(function () {
      var began = Date.now();
      setTimeout(safe(function () {
        var box = document.querySelector('.player-video__youtube');
        if (!box || heard >= began) return;
        var none = box.querySelector('.player-video__youtube-noplayed');
        var wait = box.querySelector('.player-video__youtube-needclick');
        if (none) none.classList.remove('hide');
        if (wait) wait.style.display = 'none';
        each(qa('.player-info .value--size span'), function (el) { el.textContent = Lampa.Lang.translate('title_error'); }); // «Загрузка…» stood there
        var look = setInterval(function () { // it was only slow
          if (heard < began && document.body.contains(box)) return;
          clearInterval(look);
          if (none) none.classList.add('hide');
          if (wait) wait.style.display = '';
        }, 300);
      }), 12000);
    }));
  }

  // ---- an episode nobody has a date for

  /** An announced one has neither a day nor a length yet: Lampa writes «Осталось дней: - -», «00:00» and «----». */
  function episodeDates() {
    var map = Lampa.Maker && Lampa.Maker.map ? Lampa.Maker.map('Episode') : null;
    each(['Line', 'Small', 'SmallNext', 'Card'], function (name) {
      var part = map && map[name];
      if (!part || typeof part.onCreate !== 'function' || part.onCreate.mxu) return;
      var create = part.onCreate;
      part.onCreate = function () {
        var d = this.data || {};
        if (!d.air_date) {
          d.left_text = T('Дата неизвестна');
          d.date = '';
        }
        if (!(d.runtime > 0)) d.time = '';
        create.apply(this, arguments);
        var html = this.html && this.html[0] ? this.html[0] : this.html;
        var date = !d.air_date && html && html.querySelector ? html.querySelector('.full-episode__date') : null;
        if (date) date.textContent = '';
      };
      part.onCreate.mxu = true;
    });
  }

  /** A long list on a computer keeps all its cards: Lampa leaves on the page only the hundred around the one its keys
   *  are on, and under the wheel (the keys stay behind) the rest were taken away in front of the person. */
  function pcWhole(e) {
    var c = e && e.object && e.object.activity && e.object.activity.component;
    if (!c || !c.pages || c.__mxuWhole || typeof c.use !== 'function') return;
    c.__mxuWhole = true;
    c.use({ onlyPageView: function () {} });
  }

  // ------------------------------------------------------------------ start

  /** Lampa's own words: «Еще» beside our «Ещё», «4 Ноября 2014» with a capital month in the middle. */
  // Words of the plugins beside us (Online, the account) that they have in three languages or four: the others would
  // read the Russian one
  var THEIRS = {
    lampac_watch: N('Смотреть онлайн'), lampac_video: N('Видео'), lampac_no_watch_history: N('Нет истории просмотра'),
    lampac_nolink: N('Не удалось получить ссылку'), lampac_balanser: N('Источник'), title_online: N('Онлайн'),
    helper_online_file: N('Удерживайте ОК, чтобы открыть меню'), lampac_voice_subscribe: N('Подписаться на перевод'),
    lampac_voice_success: N('Вы подписались'), lampac_voice_error: N('Возникла ошибка'),
    lampac_clear_all_marks: N('Очистить все метки'), lampac_clear_all_timecodes: N('Очистить все тайм-коды'),
    lampac_change_balanser: N('Сменить источник'),
    lampac_balanser_dont_work: N('Поиск на ({balanser}) не дал результатов'),
    lampac_does_not_answer_text: N('Поиск на ({balanser}) не дал результатов'),
    lampac_balanser_timeout: N('Источник сменится сам через <span class="timeout">10</span> секунд.'),
    la_title: N('Аккаунт (локальный)'), la_password: N('Пароль'), la_login: N('Войти'), la_register: N('Регистрация'),
    la_logout: N('Выйти'), la_status: N('Текущий аккаунт'), la_tg_login: N('Войти через Telegram'), la_menu: N('Вход')
  };

  function theirWords(add, lang) {
    if (/^(ru|en|uk)$/.test(lang)) return;
    for (var name in THEIRS) {
      var now = Lampa.Lang.translate(name);
      if (now !== name && !/[\u0400-\u04FF]/.test(now)) continue; // its own word for this language (Chinese)
      add[name] = {};
      add[name][lang] = T(THEIRS[name]);
    }
  }

  function lampaWords() {
    // i18n-off: Lampa's table for Russian, not a text of ours
    var add = { more: { ru: 'Ещё' }, full_crew: { ru: 'Ещё' } };
    // i18n-on
    var lang = window.MxT.lang();
    if (lang !== 'en') {
      for (var i = 1; i <= 12; i++) {
        var key = 'month_' + i + '_e';
        var name = Lampa.Lang.translate(key);
        if (!name || name === key) continue;
        add[key] = {};
        add[key][lang] = String(name).toLowerCase();
      }
    }
    theirWords(add, lang);
    var better = window.MxT.better(lang);
    var drawn = {};
    for (var word in better) {
      // the menu's own words only: «Series» is a TV show in one word of Lampa's English and an episode in another
      if (/^(menu_|settings_input_links$)/.test(word)) drawn[Lampa.Lang.translate(word)] = better[word];
      add[word] = add[word] || {};
      add[word][lang] = better[word];
    }
    Lampa.Lang.add(add);
    // Lampa's side menu is made before the plugins are loaded: it has the old words
    each(document.querySelectorAll('.menu .menu__text'), function (el) {
      var now = drawn[el.textContent.trim()];
      if (now) el.textContent = now;
    });
  }

  /** The words that phone.css writes itself. */
  function cssWords() {
    if (window.MxT.lang() === 'ru') return;
    var words = { all: T('Все'), mine: T('Моё'), more: T('Ещё') };
    for (var k in words) document.documentElement.style.setProperty('--mxu-w-' + k, JSON.stringify(words[k]));
  }

  function start() {
    safe(lampaWords)();
    tvBox = isTv();
    if (tvBox) safe(windowSize)();
    liteTv();
    pc = !tvBox && PC_UA && !document.body.classList.contains('true--mobile');
    desk = pc && deskWanted();
    tv = tvBox || pc;
    phone = !tv && document.body.classList.contains('true--mobile');
    bodyClass('mxu', true);
    bodyClass('mxu-tv', tv);
    bodyClass('mxu-pc', pc);
    bodyClass('mxu-desk', desk);
    bodyClass('mxu-phone', phone);
    if (phone) {
      safe(cssWords)();
      safe(onePress)(); // before move.js hears the clicks: a double tap pressed what had just opened under it
      sizeLook();
      window.addEventListener('resize', safe(sizeLook));
      try { Lampa.Listener.follow('resize_end', safe(sizeLook)); } catch (e) { /* old Lampa */ } // it has just put its own classes
    }
    if (window.MxBones) {
      var env = { version: window.__movixio_ui, tvBox: tvBox, lite: lite, pc: pc, desk: desk, phone: phone, height: phone ? fullHeight : null, title: ghostTitle, cardOf: cardOf, picture: pagePicture, playing: filmOn };
      env.logo = function (card) {
        if (window.MxLogo) window.MxLogo.rest(card, pageRoom(), tv ? tvUnit() : 1);
      };
      window.MxBones.start(env);
      if (window.MxLogo) window.MxLogo.start({ image: image, tmdb: tmdb, lang: function () { return window.MxT.lang(); }, playing: filmOn, store: store, keep: keep });
      if (window.MxAhead) window.MxAhead.start(env);
      var moves = phone && window.MxMove && window.MxMove.start({
        settle: safe(function () { updatePage(); syncTabs(); window.dispatchEvent(new Event('mx-settle')); }), // (player-ui's bar)
        waits: function () { return !!document.querySelector('.mxb-again') || (layerOpen('search--open') && window.MxBack.bare()); }
      });
      if (window.MxOpen && !moves) {
        window.MxOpen.start({
          tvBox: tvBox, lite: lite, unit: tvUnit, fit: FT_FIT, picture: pagePicture,
          logo: function (card, object) { return !!(window.MxLogo && window.MxLogo.chosen(card, object)); },
          mark: function (el, card, object, words) {
            window.MxLogo.title(el, { card: card, object: object, text: card.title || card.name || '', room: pageRoom(), unit: tvUnit(), now: true, words: words });
          },
          step: function (text) { return Math.max(0, TITLE_STEPS.indexOf(titleFit(text).cls)); },
          page: function (slide) {
            var el = slide.querySelector('.mxu-ft-page');
            return (el && el.__mxuFt) || null;
          }
        });
      }
      if (window.MxBack) window.MxBack.start({ phone: phone, box: tvBox, genres: safe(searchGenres), keys: function () { return tvBox || (pc && pcKbd()); }, settled: function () { if (desk) deskSettled(); } });
    }
    safe(quietBackground)();
    if (window.MxAir) {
      window.MxAir.start({
        tv: tv && !desk, phone: phone, image: image,
        much: function () { return lite ? 'off' : Lampa.Storage.get('mxu_air', 'bright'); },
        open: function () { return component() === 'full'; }
      });
    }
    if (tv) {
      tvRail();
      safe(tvPosters)();
      safe(tvRailItems)();
      safe(railWatch)();
      safe(railWidth)();
      window.addEventListener('resize', safe(railWidth));
      safe(tvClock)();
      safe(tvHead)();
      safe(heroController)();
      safe(ftControllers)();
      if (pc) {
        safe(pcInput)();
        safe(pcRail)();
        try {
          Lampa.Listener.follow('activity', safe(pcWhole));
          each(Lampa.Activity.all(), function (a) { safe(pcWhole)({ object: a }); });
        } catch (e) { /* old Lampa */ }
        // «Удерживайте клавишу "ОК"…»: a remote's hint, a right click is the menu here
        if (Lampa.Helper) Lampa.Helper.show = function () {};
        window.addEventListener('resize', safe(ftResize));
        try { Lampa.Listener.follow('resize_end', safe(ftResize)); } catch (e) { /* old Lampa */ } // the page has its new width by then
        safe(deskParams)();
        if (desk) safe(deskStart)();
      }
      document.addEventListener('keydown', function () { keyAt = Date.now(); }, true);
      try {
        Lampa.Controller.listener.follow('toggle', safe(onToggle));
        Lampa.Listener.follow('activity', safe(function (e) { if (e && e.type === 'start') setTimeout(safe(railActive), 0); }));
        Lampa.Listener.follow('activity', safe(onHeroBack));
        Lampa.Listener.follow('activity', safe(onFtBack));
      } catch (e) { /* old Lampa */ }
      document.addEventListener('hover:focus', safe(onCardFocus), true);
      try {
        Lampa.Settings.listener.follow('open', safe(onTvSettings));
      } catch (e) { /* old Lampa */ }
      document.addEventListener('hover:focus', safe(onTvsHint), true);
      // «Удерживайте кнопку (ОК)…» with a drawn remote lay over the row; the panel above the row says it already
      if (Lampa.RemoteHelper) Lampa.RemoteHelper.show = function () {};
      safe(patchSelect)();
      safe(tvControllers)();
      if (tvBox) safe(focusNet)();
      if (tvBox) safe(keepLight)();
      if (tvBox && window.MxRows) window.MxRows.start({ rows: rowsPage, hero: function () { return component() === 'main' && heroUsable(); } });
      if (tvBox) safe(quietScreensaver)();
      if (tvBox && window.MxRest) safe(window.MxRest.start)({ unit: tvUnit, picture: pagePicture });
      if (tvBox) safe(quietLayer)();
      if (tvBox) safe(quietPlugins)();
      if (tvBox) safe(quietGrid)();
      safe(tvSettings)();
      safe(tvLines)();
      try {
        Lampa.Search.listener.follow('sources', safe(function (e) { tvSources = e && e.sources; }));
        Lampa.Search.listener.follow('open', safe(onTvSearch));
        Lampa.Search.listener.follow('close', safe(offTvSearch));
      } catch (e) { /* old Lampa */ }
    }
    try {
      if (Lampa.Player && Lampa.Player.listener) Lampa.Player.listener.follow('destroy', safe(ftPlayed));
      // started from the page of sources: the title's page comes back later than the player goes
      if (phone) Lampa.Listener.follow('activity', safe(function (e) { if (e && e.type === 'start' && e.component === 'full') setTimeout(safe(pePlayed), 0); }));
    } catch (e) { /* old Lampa */ }
    try {
      Lampa.Search.listener.follow('sources', safe(function (e) { if (e && e.sources) searchShape(e.sources); }));
    } catch (e) { /* old Lampa */ }
    safe(wideStart)();
    safe(loginWindow)();
    safe(bindReplaced)();
    safe(keyKeepsFocus)();
    safe(quickRules)();
    safe(windowsWatch)();
    headerLogo();
    safe(backHome)();
    if (pc) safe(onePress)();
    safe(trailerWatch)();
    safe(episodeDates)();
    try {
      each([refreshAfter, lateStart], function (fn) {
        Lampa.Listener.follow('activity', safe(fn));
        each(Lampa.Activity.all(), function (a) { safe(fn)({ object: a }); });
      });
    } catch (e) { /* old Lampa */ }
    safe(quietErrors)();
    safe(lightLoading)();
    safe(tabIcon)();
    safe(personApi)();
    safe(secReleases)();
    safe(secCategory)();
    safe(secTemplates)();
    safe(watchCheck)();
    safe(hideWatchedApi)();
    safe(deviceParam)();
    if (tvBox) safe(liteParam)(); // before «Скрывать просмотренное», which goes in over it: both under the size
    safe(airParam)();
    safe(hideWatchedParam)();
    if (tvBox) requestAnimationFrame(safe(headHeight)); // the frame lays the page out anyway: not once more for this
    else headHeight();
    window.addEventListener('resize', safe(headHeight));
    // the notch's height comes after the page has been laid out, and again after the player: no resize tells of it
    var head = phone && window.ResizeObserver && document.querySelector('.head');
    if (head) new ResizeObserver(safe(headHeight)).observe(head, { box: 'border-box' });
    document.addEventListener('scroll', safe(onScroll), true);
    document.addEventListener('error', safe(noPicture), true);
    document.addEventListener('load', safe(noPicture), true);

    try { Lampa.Listener.follow('activity', safe(function () { setTimeout(safe(updatePage), 0); })); } catch (e) { /* old Lampa */ }
    try { Lampa.Listener.follow('line', safe(onLine)); } catch (e) { /* old Lampa */ }
    try { Lampa.Listener.follow('full', safe(fullPage)); } catch (e) { /* old Lampa */ }
    try { Lampa.Listener.follow('full', safe(fullOptions)); } catch (e) { /* old Lampa */ }
    if (phone) {
      safe(searchQuiet)();
      setTimeout(safe(genresAhead), 6000);
      // a swipe to the right at the beginning of a row was the browser's «back»; pulled past its end the page stretched
      // like jelly (Android 12+), pulled at its top it was loaded anew
      document.documentElement.style.overscrollBehavior = 'none';
      document.body.style.overscrollBehavior = 'none';
      try {
        Lampa.Listener.follow('state:changed', safe(function (e) { if (e && e.target === 'favorite') heroBooks(); }));
      } catch (e) { /* old Lampa */ }
      // Lampa redraws the title's picture blurred, at one dot per CSS pixel: ours stays sharp
      if (window.lampa_settings) window.lampa_settings.blur_poster = false;
      try { Lampa.Settings.listener.follow('open', safe(onSettings)); } catch (e) { /* old Lampa */ }
      try { Lampa.Listener.follow('activity', safe(titleAhead)); } catch (e) { /* old Lampa */ }
      try { Lampa.Listener.follow('activity', safe(plainTitle)); } catch (e) { /* old Lampa */ }
      safe(placeKeeper)();
      safe(patchSelect)();
      document.addEventListener('click', safe(onTabCapture), true);
      // the param a finger is on: the picker it opens is titled with its name
      each(['pointerdown', 'touchstart'], function (type) {
        document.addEventListener(type, safe(rememberParam), { capture: true, passive: true });
      });
      safe(longRelease)();
    }

    var target = document.querySelector('.activitys') || document.body;
    try {
      new MutationObserver(queueScan).observe(target, { childList: true, subtree: true });
      new MutationObserver(queueScan).observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) {
      setInterval(safe(scan), 1000);
    }
    updatePage();
    coverOff();
  }

  // ------------------------------------------------------------------ the first screen

  /** What is drawn: 0 nothing yet, 1 the page, 2 the page with its big picture. */
  function firstScreen() {
    if (desk && !document.body.classList.contains('mvx-ready')) return 0;
    var page = document.querySelector('.activity--active');
    if (!page || page.classList.contains('activity--load')) return 0;
    if (!page.querySelector('.card, .full-start-new, .full-start, .empty, .scroll__body > *, .mxd-activity > *')) return 0;
    if (component() === 'full') return !phone || page.querySelector('.mxu-has-backdrop') ? 2 : 1;
    if (component() !== 'main') return 2;
    var pics = qa('.mxu-slide__img, .mvx-hero__img img', page);
    for (var i = 0; i < pics.length; i++) {
      if (pics[i].complete && pics[i].naturalWidth) return 2;
    }
    return page.querySelector('.mxu-thero__bg i[style*="url"]') ? 2 : 1;
  }

  /** The start page's cover (tools/movixio-brand/start/boot.js) goes when the first screen is drawn. A picture or an
   *  answer that is late does not hold it: the page under it is ours already. */
  function coverOff() {
    if (!window.MxBoot) {
      if (tvBox) safe(keysFirst)();
      setTimeout(safe(deviceTrial), 3000);
      return;
    }
    var began = Date.now();
    var pageAt = 0;
    var look = safe(function () {
      var now = Date.now();
      var s = firstScreen();
      if (s && !pageAt) pageAt = now;
      if (s === 2 || (pageAt && now - pageAt > 1500) || now - began > 8000) {
        window.MxBoot.ready();
        if (tvBox) setTimeout(safe(keysFirst), 0); // under the cover no key is heard
        setTimeout(safe(deviceTrial), 600);
      } else setTimeout(look, 60);
    });
    look();
  }

  addStyle();
  addTopRow();
  if (PC_UA && !isTv()) {
    // the bundle of a computer's look is on the way while Lampa starts
    var ahead = make('link');
    ahead.rel = 'preload';
    ahead.as = 'script';
    ahead.href = deskSrc();
    document.head.appendChild(ahead);
  }
  if (window.appready) safe(start)();
  else {
    try {
      Lampa.Listener.follow('app', function (e) {
        if (e.type !== 'ready') return;
        safe(start)();
        setTimeout(safe(function () { // the others have had this event too
          menuBound = true;
          if (tv) tvRailItems();
        }), 0);
      });
    } catch (e) {
      setTimeout(safe(function () { menuBound = true; start(); }), 3000);
    }
  }
})();
