/* Movixio interface (variant 1 of the design canvas) over Lampa's own screens.
 *  - the theme: colours, Onest + Unbounded, the header with the wordmark, rows, cards, the card page, search,
 *    settings, the tab bar, our player (player-ui) in the app's red;
 *  - the main page: a hero of new seasons and premieres (TMDB through the server's proxy and cache), sections
 *    under the header, «Топ-10 за неделю» (a Lampa row, so a TV remote reaches it), «Подборки» tiles;
 *  - search: genre tiles under an empty query;
 *  - a phone (mxu-phone, phone.css): the canvas's screens. The tab bar (ours, or player-ui's where it makes one);
 *    «Ещё» = Lampa's settings with the canvas's root (the profile, Lampa's other sections, the folders in groups),
 *    a folder in cards with switches, a picker as a sheet; search with «Недавние»; the card page's chips.
 * It runs on phones (an iPhone, an Android phone) and TVs; computers and tablets keep Lampa's look. A TV gets the
 * TV canvas (src/tv.css): the rail, the focused card's panel over the rows, the card page and «Продолжить» (watch.js).
 * ES5 on purpose: old TV browsers run it too. Every step is guarded: a failure here must never stop Lampa. */
(function () {
  'use strict';

  if (window.__movixio_ui) return;
  window.__movixio_ui = '__VERSION__';

  // Phones (the owner's call, 2026-12-17: an iPhone or an Android phone), TVs (the TV concept, 2026-12-18) and
  // computers (the TV look with the rail, made for a mouse and a keyboard: the owner's call, 2026-12-18).
  // Tablets keep Lampa's own look: nothing below runs there, not the style, not the Топ-10 row.
  var UA = navigator.userAgent || '';
  var PHONE_UA = /iPhone|iPod/.test(UA) || (/Android/.test(UA) && /Mobile/.test(UA));
  // an iPad (iPadOS asks for the desktop site: a Mac with a touch screen) or an Android tablet
  var TABLET_UA = /iPad/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) || (/Android/.test(UA) && !/Mobile/.test(UA));
  var PC_UA = !PHONE_UA && !TABLET_UA;
  if (!(isTv() || PHONE_UA || PC_UA)) {
    window.__movixio_ui += ' off';
    return;
  }

  var CSS = '__CSS__';

  var script = document.currentScript;
  var BASE = (function () {
    var src = (script && script.src) || '';
    var m = src.match(/^(https?:\/\/[^?#]*\/)[^\/?#]*(?:[?#].*)?$/);
    return m ? m[1] : location.protocol + '//' + location.host + '/lampa-main/plugins/';
  })();
  var ASSETS = BASE + 'movixio-ui/';

  var DAY = 864e5;
  var HERO_SIZE = 5;
  var TOP_TITLE = 'Топ-10 за неделю';

  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.5-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg>',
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
  var CATS = [['main', 'Всё'], ['movie', 'Фильмы'], ['tv', 'Сериалы'], ['cartoon', 'Мультфильмы'], ['anime', 'Аниме']];

  var COLLECTIONS = [
    { title: 'Всей семьёй', genre: 10751 },
    { title: 'Фантастика', genre: 878 },
    { title: 'Детективы', genre: 9648 },
    { title: 'Комедии', genre: 35 }
  ];

  var GENRES = [
    { title: 'Драмы', genre: 18 }, { title: 'Комедии', genre: 35 },
    { title: 'Фантастика', genre: 878 }, { title: 'Триллеры', genre: 53 },
    { title: 'Боевики', genre: 28 }, { title: 'Документальные', genre: 99 },
    { title: 'Приключения', genre: 12 }, { title: 'Ужасы', genre: 27 }
  ];

  // «Ещё» (a phone): Lampa's settings folders in the canvas's groups; a folder of another plugin goes to «Прочее»
  var MORE_GROUPS = [
    ['Просмотр', ['player', 'lampac_skip', 'introskip', 'lparty', 'watchtogether', 'online', 'lampac_player_ui']],
    ['Загрузки и память', ['movixio', 'movixio_dl', 'downloads', 'cache', 'data']],
    ['Главная и интерфейс', ['interface', 'content_rows', 'more_interface', 'parental_control', 'sisi', 'theme']],
    ['Источники', ['parser', 'server', 'torrserver', 'tmdb', 'cub', 'plugins', 'pirate_store', 'iptv']],
    ['Прочее', []]
  ];

  // the canvas's names for Lampa's folders; the others keep Lampa's
  var ROW_NAMES = {
    player: 'Плеер', lampac_skip: 'Пропуск заставок и титров', introskip: 'Пропуск заставок и титров',
    lparty: 'Смотреть вместе', watchtogether: 'Смотреть вместе', movixio: 'Загрузки', data: 'Кеш и данные',
    interface: 'Оформление и язык', content_rows: 'Ленты на главной', parental_control: 'Родительский контроль',
    sisi: 'Раздел для взрослых', parser: 'Поиск торрентов', server: 'Торрент-сервер', tmdb: 'Каталог фильмов',
    plugins: 'Расширения', pirate_store: 'Магазин расширений', more: 'Дополнительно', localaccount: 'Мой профиль'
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

  var LANGS = { ru: 'Русский', en: 'English', uk: 'Українська', be: 'Беларуская', bg: 'Български', cs: 'Čeština', pt: 'Português', zh: '中文', he: 'עברית' };

  var tv = false;     // the big screen's layout (tv.css): a TV, or a computer
  var tvBox = false;  // a TV: a remote, no mouse
  var pc = false;     // a computer (mxu-pc, pc.css over tv.css): a mouse and a keyboard
  var desk = false;   // a computer's own look (mxu-desk, desk.css + the React bundle desk.js): a top bar, no rail
  var phone = false; // a phone's layout (Lampa's true--mobile), not a TV: the canvas's phone screens

  /** Downloads on this device: the app's engine or player-ui's web one (it may load after this plugin). */
  function canDownload() {
    return !tvBox && !!(window.MovixioNative || window.MovixioWeb);
  }

  // ------------------------------------------------------------------ small tools

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function qa(sel, root) {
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

  function store(key, max) {
    try {
      var v = JSON.parse(localStorage.getItem('mxu_' + key) || 'null');
      if (v && v.t && Date.now() - v.t < max) return v;
    } catch (e) { /* private mode, bad json */ }
    return null;
  }

  function keep(key, data) {
    try {
      localStorage.setItem('mxu_' + key, JSON.stringify({ t: Date.now(), d: data }));
    } catch (e) { /* full */ }
  }

  function tmdb(method, ok, fail) {
    var done = false;
    var timer = setTimeout(function () {
      if (!done) { done = true; if (fail) fail(); }
    }, 12000);
    try {
      Lampa.Api.sources.tmdb.get(method, {}, function (json) {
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
    return !m || m >= 2;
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
    return 'original';
  }

  function component() {
    try {
      var a = Lampa.Activity.active();
      return (a && a.component) || '';
    } catch (e) {
      return '';
    }
  }

  function activeBody() {
    return document.querySelector('.activity--active');
  }

  function isTv() {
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

  function addStyle() {
    if (document.getElementById('movixio-ui-css')) return;
    var st = document.createElement('style');
    st.id = 'movixio-ui-css';
    st.textContent = fontCss() + CSS;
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

  /** The tab's name: settings, search, a title, a section; the app's own on the main page. */
  function tabName() {
    var name = '';
    if (settingsOpen()) name = 'Настройки';
    else if (document.body.classList.contains('search--open')) name = 'Поиск';
    else {
      var a = {};
      try {
        a = Lampa.Activity.active() || {};
      } catch (e) { /* old Lampa */ }
      if (a.component === 'full') name = a.mxu_name || cardName(a.card);
      else if (a.component === 'favorite' && a.type === 'history') name = 'История просмотров';
      else if (a.component === 'bookmarks') name = 'Моё';
      else if (a.component && a.component !== 'main') name = String(a.title || '').replace(/\s+-\s+(TMDB|CUB|[A-Z]{2,6})$/, '').replace(/^\s+|\s+$/g, '');
    }
    var want = name ? name + ' — Movixio' : 'Movixio';
    if (document.title !== want) document.title = want;
  }

  function headHeight() {
    var head = document.querySelector('.head');
    if (head) document.documentElement.style.setProperty('--mxu-head-h', head.offsetHeight + 'px');
  }

  // the page scrolled under the header (phones scroll natively)
  function onScroll(e) {
    var t = e.target;
    if (!t || t.nodeType !== 1 || !t.closest || !t.closest('.activity--active')) return;
    if (t.scrollHeight - t.clientHeight < 10 || t.scrollWidth > t.clientWidth + 10) return;
    bodyClass('mxu-scrolled', t.scrollTop > 40);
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
      if (ago(d.first_air_date) <= 45 && ago(d.first_air_date) >= 0) return { text: 'Премьера', year: d.first_air_date };
      if (le && le.season_number > 1) {
        var season = null;
        each(d.seasons || [], function (s) { if (s.season_number === le.season_number) season = s; });
        if (season && ago(season.air_date) <= 45 && ago(season.air_date) >= 0) return { text: 'Новый сезон', year: season.air_date };
      }
      if ((le && ago(le.air_date) <= 10) || (ne && ago(ne.air_date) >= -7)) return { text: 'Новые серии', year: d.first_air_date };
      return { text: 'В тренде', year: d.first_air_date };
    }
    if (ago(d.release_date) <= 60 && ago(d.release_date) >= 0) return { text: 'Новинка', year: d.release_date };
    return { text: 'В тренде', year: d.release_date };
  }

  function genresText(d) {
    var names = [];
    each(d.genres || [], function (g) { if (names.length < 2 && g.name) names.push(g.name); });
    if (names[0]) names[0] = names[0].charAt(0).toUpperCase() + names[0].slice(1);
    if (names[1] && !/[А-ЯЁA-Z]{2}/.test(names[1])) names[1] = names[1].charAt(0).toLowerCase() + names[1].slice(1);
    return names.join(', ');
  }

  /** A slide from a TMDB list item and its details. */
  function slideOf(item, d) {
    var type = item.media_type === 'tv' || (!item.media_type && item.name) ? 'tv' : 'movie';
    var badge = badgeOf(type, d);
    var meta = [type === 'tv' ? 'Сериал' : 'Фильм'];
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
      card: card,
      tv: tvFacts(type, item, d, year)
    };
  }

  /** The TV hero's lines (the canvas's «Главная»): «Сериал · 2026 · Драма, триллер · Норвегия», the chips under it
   *  (★ rating, age, seasons) and the text. */
  function tvFacts(type, item, d, year) {
    var meta = [type === 'tv' ? 'Сериал' : 'Фильм'];
    if (year) meta.push(year);
    var g = genresText(d);
    if (g) meta.push(g);
    var code = (d.production_countries && d.production_countries[0] && d.production_countries[0].iso_3166_1) ||
      (d.origin_country && d.origin_country[0]) || (item.origin_country && item.origin_country[0]) || '';
    var country = code ? countryName(code) : '';
    if (country) meta.push(country);
    var chips = [];
    var vote = parseFloat(item.vote_average);
    if (vote > 0) chips.push('★' + vote.toFixed(1).replace('.', ','));
    var age = ageOf(type, d);
    if (age) chips.push(age);
    var seasons = +d.number_of_seasons || 0;
    if (seasons) chips.push(seasons + ' ' + plural(seasons, 'сезон', 'сезона', 'сезонов'));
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
        // a phone's hero is tall: a poster without words fits it, a wide backdrop would lose two thirds
        if (phone) extra += ',images&include_image_language=null';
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

  function titleClass(t) {
    var n = (t || '').length;
    var longest = 0;
    each((t || '').split(/\s+/), function (w) { longest = Math.max(longest, w.length); });
    if (n > 34 || longest > 13) return ' is-longer';
    if (n > 18 || longest > 10) return ' is-long';
    return '';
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
    var poster = phone && s.poster;
    return '<div class="mxu-slide' + (poster ? ' is-poster' : '') + '" data-i="' + i + '">' +
      '<img class="mxu-slide__img" alt="" decoding="async" data-src="' + esc(poster ? image(s.poster, 'w780') : image(s.backdrop, 'w1280')) + '">' +
      '<div class="mxu-slide__shade"></div>' +
      '<div class="mxu-slide__body">' +
      '<span class="mxu-badge">' + esc(s.badge) + '</span>' +
      '<h2 class="mxu-slide__title' + titleClass(s.title) + '">' + esc(s.title) + '</h2>' +
      '<p class="mxu-slide__meta">' + esc(s.meta) + '</p>' +
      '<div class="mxu-slide__actions">' +
      '<button type="button" class="mxu-btn mxu-btn--play" data-act="open">' + ICON.play + '<span>Смотреть</span></button>' +
      (canDownload() ? '<button type="button" class="mxu-btn mxu-btn--icon" data-act="download" aria-label="Скачать">' + ICON.download + '</button>' : '') +
      '<button type="button" class="mxu-btn mxu-btn--icon' + (booked ? ' is-on' : '') + '" data-act="book" aria-label="' +
      (booked ? 'Убрать из избранного' : 'В избранное') + '" aria-pressed="' + booked + '">' + (booked ? ICON.check : ICON.plus) + '</button>' +
      '</div></div></div>';
  }

  function heroShell() {
    var el = make('div', 'mxu-hero is-empty');
    el.setAttribute('aria-roledescription', 'carousel');
    el.setAttribute('aria-label', 'Новое и популярное');
    var cats = '';
    each(CATS, function (c, i) {
      cats += '<button type="button" class="mxu-btn mxu-cat' + (i === 0 ? ' is-on' : '') + '" data-cat="' + c[0] + '"' +
        (i === 0 ? ' aria-current="page"' : '') + '>' + c[1] + '</button>';
    });
    el.innerHTML = '<nav class="mxu-cats" aria-label="Разделы">' + cats + '</nav>' +
      '<div class="mxu-hero__track"><div class="mxu-slide"><div class="mxu-skel"></div></div></div>' +
      '<div class="mxu-dots" aria-hidden="true"></div>' +
      '<button type="button" class="mxu-hero__nav mxu-hero__nav--prev" data-act="prev" aria-label="Назад">' + ICON.prev + '</button>' +
      '<button type="button" class="mxu-hero__nav mxu-hero__nav--next" data-act="next" aria-label="Дальше">' + ICON.next + '</button>';
    return el;
  }

  function loadSlideImage(h, i) {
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
      if (h.touched || document.hidden || component() !== 'main') return;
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
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Убрать из избранного' : 'В избранное');
      btn.innerHTML = on ? ICON.check : ICON.plus;
      try { Lampa.Noty.show(on ? 'Добавлено в «Моё»' : 'Убрано из «Моё»'); } catch (e) { /* old Lampa */ }
    } catch (e) { /* favourites off */ }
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

  function heroClick(h, e) {
    var t = e.target.closest ? e.target.closest('[data-act],[data-cat]') : null;
    if (!t || !h.el.contains(t)) return;
    var cat = t.getAttribute('data-cat');
    if (cat) {
      if (cat !== 'main') menu(cat);
      return;
    }
    var act = t.getAttribute('data-act');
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
    if (!body || body.querySelector('.mxu-hero')) return;
    if (!body.querySelector('.items-line')) return; // wait for the first row: the hero comes with the page

    var h = { el: heroShell(), items: [], index: 0, timer: 0, touched: false };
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

    var key = phone ? 'hero_phone' : 'hero'; // a phone's slides carry the posters
    var cached = store(key, 30 * DAY);
    if (cached && cached.d && cached.d.length) {
      renderHero(h, cached.d);
      autoplay(h);
    }
    if (!cached || Date.now() - cached.t > 3600e3) {
      loadHero(safe(function (slides) {
        if (!slides) return;
        keep(key, slides);
        if (!document.body.contains(h.el)) return;
        if (!h.items.length || (!h.touched && h.index === 0)) {
          renderHero(h, slides);
          autoplay(h);
        }
      }));
    }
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
    if (cached && cached.d) return apply(cached.d);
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
      keep(key, out);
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
        img.onload = function () { img.classList.add('is-loaded'); };
        img.src = image(p, 'w780');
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
    box.setAttribute('aria-label', 'Подборки');
    box.innerHTML = '<div class="mxu-section__head"><h2 class="mxu-section__title">Подборки</h2></div>' +
      '<div class="mxu-collections__grid">' + tilesHtml(COLLECTIONS) + '</div>';
    after.parentNode.insertBefore(box, after.nextSibling);
    box.addEventListener('click', safe(function (e) {
      var t = e.target.closest ? e.target.closest('.mxu-tile') : null;
      if (t) openGenre(COLLECTIONS[+t.getAttribute('data-i')]);
    }));
    fillTiles(box, COLLECTIONS, 'collections');
  }

  // ------------------------------------------------------------------ the rows of the open page

  function markLines() {
    var cont = tv ? continueTitles() : [];
    each(qa('.activity--active .items-line:not(.mxu-seen)'), function (line) {
      line.classList.add('mxu-seen');
      var t = line.querySelector('.items-line__title');
      var text = t ? (t.textContent || '').replace(/\s+/g, ' ').trim() : '';
      if (text === TOP_TITLE) line.classList.add('mxu-line--top');
      if (text && cont.indexOf(text) >= 0) line.classList.add('mxu-line--continue');
    });
    if (tv) wideCards();
  }

  // ------------------------------------------------------------------ the card page

  function fullPage(e) {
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
      var cls = titleClass(title.textContent);
      title.classList.toggle('mxu-long', cls === ' is-long');
      title.classList.toggle('mxu-longer', cls === ' is-longer');
    }
    if (tv) safe(tvTitle)(e, start, movie);
    if (phone) {
      fullChips(start, movie);
      fullTrailer(start, root);
      setTimeout(safe(function () { fullTrailer(start, root); }), 1500);
    }
    if (!document.body.classList.contains('true--mobile')) return;
    var img = start.querySelector('.full-start-new__img');
    if (!img) return;
    // a title without a wide picture gets its poster in the same frame
    var url = movie.backdrop_path ? image(movie.backdrop_path, 'w1280') : image(movie.poster_path, 'w780');
    if (!url) return;
    var pre = new Image();
    pre.onload = function () {
      start.classList.toggle('mxu-by-poster', !movie.backdrop_path);
      start.classList.add('mxu-has-backdrop');
      keepPicture(img, url);
    };
    pre.src = url;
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

  function plural(n, one, few, many) {
    var a = n % 10;
    var b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }

  // the short names people say (the full ones are long for the line)
  var COUNTRY = { US: 'США', KR: 'Южная Корея', KP: 'КНДР', AE: 'ОАЭ', GB: 'Великобритания' };

  function countryName(code) {
    if (COUNTRY[code]) return COUNTRY[code];
    try {
      if (window.Intl && Intl.DisplayNames) return new Intl.DisplayNames(['ru'], { type: 'region' }).of(code) || '';
    } catch (e) { /* an old browser */ }
    return '';
  }

  /** The canvas's facts under the title: chips (★ rating, year, age, seasons) and «Драма · Триллер · Норвегия». */
  function fullChips(start, movie) {
    var line = start.querySelector('.full-start-new__rate-line');
    if (!line || line.querySelector('.mxu-chip')) return;
    var year = String(movie.release_date || movie.first_air_date || '').slice(0, 4);
    if (/^\d{4}$/.test(year)) {
      var y = make('div', 'mxu-chip', year);
      line.insertBefore(y, line.querySelector('.full-start__pg') || null);
    }
    var seasons = +movie.number_of_seasons || 0;
    if (seasons) line.appendChild(make('div', 'mxu-chip', seasons + ' ' + plural(seasons, 'сезон', 'сезона', 'сезонов')));

    var parts = [];
    each(movie.genres || [], function (g) {
      if (parts.length < 2 && g && g.name) parts.push(g.name.charAt(0).toUpperCase() + g.name.slice(1));
    });
    var code = (movie.production_countries && movie.production_countries[0] && movie.production_countries[0].iso_3166_1) ||
      (movie.origin_country && movie.origin_country[0]) || '';
    var country = code ? countryName(code) : '';
    if (country) parts.push(country);
    var mins = +movie.runtime || 0;
    if (mins && !seasons) parts.push(mins >= 60 ? Math.floor(mins / 60) + ' ч ' + (mins % 60 ? (mins % 60) + ' мин' : '') : mins + ' мин');
    if (parts.length && !start.querySelector('.mxu-fsub')) {
      line.parentNode.insertBefore(make('div', 'mxu-fsub', esc(parts.join(' · ').replace(/\s+$/, ''))), line.nextSibling);
    }
  }

  /** «Трейлер» among the round buttons: Lampa's own trailer button, which this layout hides. */
  function fullTrailer(start, root) {
    var row = start.querySelector('.full-start-new__buttons');
    var lampa = root && root.querySelector('.view--trailer');
    if (!row || !lampa || lampa.classList.contains('hide') || row.querySelector('.mxu-trailer')) return;
    var btn = make('div', 'full-start__button mxu-trailer', ICON.trailer + '<span>Трейлер</span>');
    btn.setAttribute('role', 'button');
    btn.addEventListener('click', safe(function () { press(lampa); }));
    row.insertBefore(btn, row.querySelector('.button--options'));
  }

  // ------------------------------------------------------------------ TV: the title page as the canvas

  // The canvas's «Карточка сериала»: the title, chips, «Драма · Триллер · Норвегия · серии по 50 мин», the text, one
  // row of buttons and a line under it, over the backdrop; below, the tabs «Серии / Похожие / Актёры и создатели /
  // Подробно» (the seasons next to «Серии») and the chosen tab's rows — one for the episodes, Lampa's lists of other
  // titles («Коллекция», «Рекомендации», «Похожие») and its people (who made it — the director first —, then the
  // actors) each a row of its own. Lampa's own blocks under the buttons (↓ went through them one by one, the page
  // jumped by whole blocks) stay off screen. The page slides only as far as the row in focus needs; past the tabs
  // they stay at the top (with the title over them) and the rows go on under them.
  var FT_TABS = { episodes: 'Серии', similar: 'Похожие', people: 'Актёры и создатели', about: 'Подробно' };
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

  function runtimeText(mins) {
    if (mins < 60) return mins + ' мин';
    return Math.floor(mins / 60) + ' ч' + (mins % 60 ? ' ' + (mins % 60) + ' мин' : '');
  }

  /** «25 декабря» (with the year when it is not this one). */
  function dayText(date) {
    var p = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
    if (!p) return '';
    var s = (+p[3]) + ' ' + MONTHS[+p[2] - 1];
    return +p[1] === new Date().getFullYear() ? s : s + ' ' + p[1];
  }

  function agoText(date) {
    var days = Math.floor(ago(date));
    if (days <= 0) return 'сегодня';
    if (days === 1) return 'вчера';
    return days + ' ' + plural(days, 'день', 'дня', 'дней') + ' назад';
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
      docked: false, back: false, timer: 0
    };
    page.__mxuFt = ft;
    page.classList.add('mxu-ft-page');
    // the canvas's two gradients over the backdrop: an element of its own (it was the page's ::after, moved by a CSS
    // variable set on the page — inherited by all of the page's elements, so every step restyled all of them)
    ft.shade = make('div', 'mxu-ft-shade');
    ft.shade.setAttribute('aria-hidden', 'true');
    page.appendChild(ft.shade);
    ftTop(ft);
    ftBackdrop(ft);
    ftLow(ft);
    ftWheel(ft);
    if (pc) ftBackButton(ft);
  }

  /** A computer: «Назад» at the top left (the keys have Esc and Backspace; the mouse had only the rail). It stays there
   *  while the page slides, the title of the tabs that stay at the top right of it. */
  function ftBackButton(ft) {
    if (ft.backEl) return;
    var b = make('div', 'mxu-ft-back', ICON.back + '<span>Назад</span>');
    b.setAttribute('role', 'button');
    b.setAttribute('title', 'Назад (Esc)');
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
      after.parentNode.insertBefore(make('p', 'mxu-ft__descr', esc(m.overview)), after.nextSibling);
    }
    ftFit(ft);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(safe(function () { ftFit(ft); }));
    var hint = ftHint(m, ft.serial);
    if (hint) row.parentNode.insertBefore(make('p', 'mxu-ft__hint', esc(hint)), row.nextSibling);

    // the canvas's buttons: ▶ «Смотреть», «Трейлер», «В Моё», «Смотреть вместе», «…»
    var play = row.querySelector('.button--play');
    var icon = play && play.querySelector('svg');
    if (icon) icon.outerHTML = ICON.play;
    var book = row.querySelector('.button--book span');
    if (book) book.textContent = 'В Моё';
    ftTrailer(ft);
    setTimeout(safe(function () { ftTrailer(ft); }), 1500);
    if (wtButton() && !row.querySelector('.mxu-ft-wt')) {
      var wt = make('div', 'full-start__button selector mxu-ft-wt', RAIL_ICON.mxu_wt);
      wt.setAttribute('aria-label', 'Смотреть вместе');
      if (pc) wt.setAttribute('title', 'Смотреть вместе: начать и позвать друзей');
      onEnter(wt, safe(function () { wtTitle(m, function () { deskPlay(m); }); }));
      row.insertBefore(wt, row.querySelector('.button--options'));
      ftLearn(wt);
    }
    // a computer: the title's address to the clipboard (a TV has no one to paste it to)
    if (pc && !row.querySelector('.mxu-ft-share')) {
      var share = make('div', 'full-start__button selector mxu-ft-share', ICON.share);
      share.setAttribute('aria-label', 'Поделиться');
      share.setAttribute('title', 'Поделиться: скопировать ссылку');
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

  var RATE_WORD = { like: 'Нравится', dislike: 'Не моё' };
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
      Lampa.Noty.show(k === 'like' ? 'Отмечено: нравится' : k === 'dislike' ? 'Не моё: похожее будем советовать реже' : 'Оценка снята');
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
    try { Lampa.Noty.show('Запускаем: комнату для друзей предложим в плеере'); } catch (e) { /* old Lampa */ }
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
    copyText(link, function (ok) {
      try { Lampa.Noty.show(ok ? 'Ссылка скопирована' : 'Ссылка: ' + link); } catch (e) { /* old Lampa */ }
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
      if (ne && ne.air_date) out.push('Следующая серия — ' + dayText(ne.air_date));
      else if (le && le.air_date && ago(le.air_date) <= 14 && ago(le.air_date) >= 0) out.push('Новая серия вышла ' + agoText(le.air_date));
      else if (/ended|canceled/i.test(m.status || '')) out.push('Сериал завершён');
    } else if (m.release_date && ago(m.release_date) <= 120) {
      out.push((ago(m.release_date) < 0 ? 'Выходит ' : 'Премьера — ') + dayText(m.release_date));
    }
    var orig = m.original_title || m.original_name || '';
    if (orig && orig !== (m.title || m.name)) out.push('Оригинал: ' + orig);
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
      each(details.children, function (el) {
        if (el.classList.contains('full-start-new__split')) {
          el.textContent = '·';
          return;
        }
        var t = el.textContent.replace(/\s+/g, ' ').trim();
        var hm = /^(\d+):(\d\d)$/.exec(t);
        var n = /^(Сезоны|Серии):\s*(\d+)$/.exec(t);
        if (hm) t = runtimeText(+hm[1] * 60 + +hm[2]);
        else if (n && n[1] === 'Сезоны') t = n[2] + ' ' + plural(+n[2], 'сезон', 'сезона', 'сезонов');
        else if (n) t = n[2] + ' ' + plural(+n[2], 'серия', 'серии', 'серий');
        el.textContent = t.replace(/\s*\|\s*/g, ' · ');
      });
      var mins = ft.serial ? +((m.episode_run_time && m.episode_run_time[0]) || (m.last_episode_to_air && m.last_episode_to_air.runtime) || 0) : 0;
      if (mins && details.children.length) {
        details.appendChild(make('span', 'full-start-new__split', '·'));
        details.appendChild(make('span', '', 'серии по ' + mins + ' мин'));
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
    a.setAttribute('title', 'Открыть в каталоге');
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
    if (!t || !t.offsetWidth) return;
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
    var btn = make('div', 'full-start__button selector mxu-ft-trailer', ICON.trailer + '<span>Трейлер</span>');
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
          .replace(/\s*[(\[]?\s*коллекция\s*[)\]]?\s*/i, ' ').trim();
        each(parts, function (c) { seen[c.id] = true; });
        similar.push({ key: 'collection', title: 'Коллекция', sub: (name ? name + ' · ' : '') + parts.length + ' ' + plural(parts.length, 'фильм', 'фильма', 'фильмов'), list: parts });
      }
      var rec = ftCards((d.recomend && d.recomend.results) || [], seen, 30);
      each(rec, function (c) { seen[c.id] = true; });
      if (rec.length) similar.push({ key: 'recomend', title: 'Рекомендации', list: rec });
      var sim = ftCards((d.simular && d.simular.results) || [], seen, 30);
      if (sim.length) similar.push({ key: 'simular', title: 'Похожие', list: sim });
      var crew = ftCrew(ft);
      if (crew.length) people.push({ key: 'crew', title: 'Создатели', list: crew });
      var cast = ftCast(ft);
      if (cast.length) people.push({ key: 'cast', title: 'Актёры', list: cast });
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
    if (ft.tabs[0] === 'episodes') {
      html += '<i class="mxu-ft-tabs__split"></i>';
      // a computer: the seasons in a strip of their own that pages under the pointer, the tabs staying where they are
      if (pc) html += '<div class="mxu-ft-seasons"><div class="mxu-ft-seasons__clip"><div class="mxu-ft-seasons__track">';
      each(ft.seasons, function (n) {
        html += '<div class="mxu-ft-season selector" data-season="' + n + '">' + n + ' сезон</div>';
      });
      if (pc) html += '</div></div></div>';
    }
    html += '</div></div></div><div class="mxu-ft-pane"></div>';
    low.innerHTML = html;
    body.appendChild(low);
    ft.low = low;
    ft.tabsEl = low.querySelector('.mxu-ft-tabs');
    ft.tabsBar = { box: low.querySelector('.mxu-ft-tabs__clip'), track: low.querySelector('.mxu-ft-tabs__track'), off: 0 };
    var strip = low.querySelector('.mxu-ft-seasons');
    if (strip) {
      // it glides a season in focus clear of the faded edges (lead, glide); paged to its end, the last one ends near it
      var sb = ft.seasonsBar = { box: strip, track: strip.querySelector('.mxu-ft-seasons__track'), off: 0, lead: 84, glide: 88, pad: 8 };
      sb.edge = function () { ftSeasonsEdge(sb); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(safe(function () { ftSeasonOn(ft); }));
    }
    ft.pane = low.querySelector('.mxu-ft-pane');
    each(qa('.mxu-ft-tab', low), function (t) {
      t.addEventListener('hover:focus', safe(function () {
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
        // a sweep along the seasons loads only the one the remote stops on
        ft.timer = setTimeout(safe(function () { ftSeason(ft, +s.getAttribute('data-season')); }), 250);
      }));
      onEnter(s, safe(function () {
        ftTab(ft, 'episodes');
        clearTimeout(ft.timer);
        ftSeason(ft, +s.getAttribute('data-season'));
      }));
      s.addEventListener('hover:long', safe(function () { ftSeasonMenu(ft, s); }));
    });
    ft.next = ftNext(ft);
    ft.season = ftFirstSeason(ft);
    ftTab(ft, ft.tabs[0]);
  }

  /** Titles with a poster, at most max, none of seen. */
  function ftCards(list, seen, max) {
    var out = [];
    var own = {};
    each(list, function (c) {
      if (!c || !c.id || seen[c.id] || own[c.id] || !c.poster_path || out.length >= max) return;
      own[c.id] = true;
      out.push(c);
    });
    return out;
  }

  // who made it, in this order: a series' creators, the director(s) (of a series: who directed the most episodes),
  // the writers, the author of the book, the composer, the cinematographer, the producers
  var FT_CREW = [
    ['Director', 'Режиссёр', 3], ['Screenplay', 'Сценарий', 3], ['Writer', 'Сценарий', 3], ['Novel', 'Автор книги', 2], ['Book', 'Автор книги', 2],
    ['Original Music Composer', 'Композитор', 2], ['Music', 'Композитор', 1], ['Director of Photography', 'Оператор', 2], ['Producer', 'Продюсер', 2]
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
    each(ft.movie.created_by || [], function (p) { add(p, 'Создатель', 4); });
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

  /** The season to show first: where the series goes on (whatever played it), else the remembered release's
   *  episode, else the last one already on air. */
  function ftFirstSeason(ft) {
    if (!ft.seasons.length) return 0;
    if (ft.next && ft.seasons.indexOf(ft.next.s) >= 0) return ft.next.s;
    try {
      var r = window.mx_watch && mx_watch.get(ft.movie);
      if (r && r.files) {
        for (var k = 0; k < r.files.length; k++) {
          if (r.files[k].i === r.i && ft.seasons.indexOf(r.files[k].s || 1) >= 0) return r.files[k].s || 1;
        }
      }
    } catch (e) { /* no memory */ }
    var le = ft.movie.last_episode_to_air;
    if (le && ft.seasons.indexOf(le.season_number) >= 0) return le.season_number;
    return ft.seasons[ft.seasons.length - 1];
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

  /** A computer's strip of seasons shows the chosen one (a long series opens on its last season, past the edge). */
  function ftSeasonOn(ft) {
    var sb = ft.seasonsBar;
    var on = sb && sb.track.querySelector('.mxu-ft-season.is-on');
    if (on) ftGlide(sb, on);
    else if (sb) sb.edge();
  }

  function ftSeason(ft, n, force) {
    if (!n || (!force && ft.season === n && ft.tab === 'episodes')) return;
    ft.season = n;
    each(qa('.mxu-ft-season', ft.low), function (s) { s.classList.toggle('is-on', +s.getAttribute('data-season') === n); });
    ftSeasonOn(ft);
    if (ft.tab !== 'episodes' || !ft.rows[0]) return;
    var put = function () {
      if (ft.tab !== 'episodes' || ft.season !== n || !ft.rows[0]) return;
      var list = ft.eps[n] || [];
      var html = '';
      each(list, function (ep, i) { html += ftEpisodeHtml(ep, i); });
      ftFill(ft, ft.rows[0], html || '<p class="mxu-ft-empty">Серий этого сезона пока нет</p>', list.slice());
      ftEpisodes(ft, ft.rows[0]);
    };
    if (ft.eps[n]) return put();
    var ghost = '';
    for (var i = 0; i < 5; i++) ghost += '<div class="mxu-fep is-ghost"><div class="mxu-fep__img"></div><div class="mxu-fep__title">&nbsp;</div></div>';
    ftFill(ft, ft.rows[0], ghost, []);
    tmdb('tv/' + ft.movie.id + '/season/' + n, function (json) {
      ft.eps[n] = (json && json.episodes) || [];
      put();
    }, put);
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
      var kind = series && !ft.serial ? 'Сериал' : !series && ft.serial ? 'Фильм' : '';
      html += '<div class="mxu-fcard selector' + (c.id === here ? ' is-here' : '') + '" data-i="' + i + '"><div class="mxu-fcard__img"><img alt="" loading="lazy" src="' +
        esc(image(c.poster_path, roomy() ? 'w500' : 'w342')) + '">' +
        (vote > 0 ? '<span class="mxu-fcard__vote' + (vote >= 7 ? ' is-good' : vote < 5 ? ' is-low' : '') + '">' + vote.toFixed(1) + '</span>' : '') +
        (c.id === here ? '<span class="mxu-fcard__here">Этот фильм</span>' : '') +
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
    each(qa('.selector', track), function (el) {
      el.addEventListener('hover:focus', safe(function () {
        row.last = el;
        ftGlide(row, el);
      }));
      onEnter(el, safe(function () { ftOpen(ft, row, +el.getAttribute('data-i')); }));
    });
    setTimeout(function () { track.classList.add('is-in'); }, 16);
  }

  /** An episode's card; what was watched and where to go on are painted over it (ftEpPaint), again after a mark. */
  function ftEpisodeHtml(ep, i) {
    var n = ep.episode_number;
    var soon = ep.air_date && ago(ep.air_date) < 0;
    var fresh = !soon && ep.air_date && ago(ep.air_date) <= 7;
    var pic = ep.still_path ? '<img alt="" loading="lazy" src="' + esc(image(ep.still_path, roomy() ? 'original' : 'w300')) + '">' : '<b>' + n + '</b>';
    var len = soon ? dayText(ep.air_date) : ep.runtime ? ep.runtime + ' мин' : '';
    return '<div class="mxu-fep selector' + (soon ? ' is-soon' : '') + '" data-i="' + i + '"' + (fresh ? ' data-fresh="1"' : '') + '><div class="mxu-fep__img">' + pic +
      '<span class="mxu-fep__new"></span>' + (len ? '<span class="mxu-fep__len">' + esc(len) + '</span>' : '') +
      '<i class="mxu-fep__bar"><b></b></i><span class="mxu-fep__seen" title="Просмотрено">' + ICON.check + '</span>' +
      // a computer's mouse: the episode's actions (a right click does the same)
      (pc && !soon ? '<span class="mxu-fep__more" role="button" title="Действия с серией" aria-label="Действия с серией">' + ICON.more + '</span>' : '') +
      '</div><div class="mxu-fep__title">' + n + '. ' + esc(ep.name || 'Серия ' + n) + '</div>' +
      (desk && ep.overview ? '<div class="mxu-fep__desc">' + esc(ep.overview) + '</div>' : '') + '</div>';
  }

  /** Lampa's position of an episode (its own episode list reads the same: by the title's original name). */
  function epView(m, s, e) {
    try {
      var T = Lampa.Timeline;
      if (T.watchedEpisode) return T.watchedEpisode(m, s, e, true);
      return T.view(Lampa.Utils.hash([s, s > 10 ? ':' : '', e, m.original_name || m.original_title || ''].join('')));
    } catch (er) {
      return null;
    }
  }

  function epDone() {
    var core = window.MxWatchCore;
    return (core && core.FINISHED) || 90;
  }

  /** Where the series goes on (Lampa's positions, whatever played them): { s, e, mode } or null. */
  function ftNext(ft) {
    var core = window.MxWatchCore;
    if (!ft.serial || !core || !core.nextEpisode) return null;
    var seasons = [];
    each(ft.movie.seasons || [], function (x) {
      if (x && x.season_number > 0 && x.episode_count > 0) seasons.push({ s: x.season_number, count: x.episode_count });
    });
    try {
      return core.nextEpisode(seasons, function (s, e) { return epView(ft.movie, s, e); });
    } catch (er) {
      return null;
    }
  }

  /** Marks an episode watched (Lampa's own mark: 95 %) or not (0: «с начала» too); the server keeps it as well. */
  function epMark(m, s, e, percent) {
    var v = epView(m, s, e);
    if (!v || !v.hash) return;
    var dur = v.duration || 0;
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
    var nx = ft.next;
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
    each(qa('.mxu-fep', row.track), function (el) {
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
        tag.textContent = next === 'continue' ? 'Продолжить' : next ? 'Следующая' : el.getAttribute('data-fresh') ? 'Новая' : '';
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
      items.push({ title: percent > 0 && !seen ? 'Продолжить' : 'Смотреть', act: 'play' });
      if (percent > 0) items.push({ title: 'Смотреть с начала', act: 'start' });
      items.push({ title: seen ? 'Снять отметку «Просмотрено»' : 'Отметить просмотренной', act: seen ? 'unmark' : 'mark' });
      if (e > 1) items.push({ title: 'Отметить все серии до этой', act: 'before' });
    } else items.push({ title: 'Серия выйдет ' + dayText(ep.air_date), act: '' });
    row.last = el;
    ftMenu(s + ' сезон, ' + e + ' серия', items, function (a) {
      if (a.act === 'play') return ftEpisode(ft, ep);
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
          if (!(w && w.percent >= epDone())) epMark(m, s, x.episode_number, 95);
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
    var m = ft.movie;
    ftMenu(n + ' сезон', [{ title: 'Отметить сезон просмотренным', act: 'mark' }, { title: 'Снять отметки сезона', act: 'unmark' }], function (a) {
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

  /** «15 декабря 2026». */
  function fullDayText(date) {
    var p = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
    return p ? (+p[3]) + ' ' + MONTHS[+p[2] - 1] + ' ' + p[1] : '';
  }

  function moneyText(n) {
    if (!(n > 0)) return '';
    if (n >= 1e9) return '$' + String(Math.round(n / 1e8) / 10).replace('.', ',') + ' млрд';
    return '$' + Math.max(1, Math.round(n / 1e6)) + ' млн';
  }

  function languageName(code) {
    try {
      if (code && window.Intl && Intl.DisplayNames) return capital(new Intl.DisplayNames(['ru'], { type: 'language' }).of(code) || '');
    } catch (e) { /* an old browser */ }
    return '';
  }

  /** «12 345». */
  function groupDigits(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  }

  /** A studio's logo with its own background (not a cut-out) turns into a white box under the white filter: its
   *  name instead (the pictures come from the site's own image proxy, so their corners can be read). */
  function ftLogos(root) {
    each(qa('.mxu-fabout__logo', root), function (img) {
      var name = function () {
        if (img.parentNode) img.parentNode.replaceChild(make('span', 'mxu-fabout__names', esc(img.alt)), img);
      };
      var test = safe(function () {
        try {
          var c = document.createElement('canvas');
          c.width = 8;
          c.height = 8;
          var x = c.getContext('2d');
          x.drawImage(img, 0, 0, 8, 8);
          var d = x.getImageData(0, 0, 8, 8).data;
          if (d[3] > 230 && d[7 * 4 + 3] > 230 && d[56 * 4 + 3] > 230 && d[63 * 4 + 3] > 230) name();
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
      fact('Первая серия', fullDayText(m.first_air_date));
      var ne = m.next_episode_to_air;
      if (ne && ne.air_date) fact('Следующая серия', fullDayText(ne.air_date));
      else fact('Последняя серия', fullDayText(m.last_air_date));
      var sn = +m.number_of_seasons || 0;
      var en = +m.number_of_episodes || 0;
      if (sn) fact('Сезоны и серии', sn + ' ' + plural(sn, 'сезон', 'сезона', 'сезонов') + (en ? ' · ' + en + ' ' + plural(en, 'серия', 'серии', 'серий') : ''));
      var mins = +((m.episode_run_time && m.episode_run_time[0]) || (m.last_episode_to_air && m.last_episode_to_air.runtime) || 0);
      if (mins) fact('Серия идёт', runtimeText(mins));
    } else {
      fact('Премьера', fullDayText(m.release_date));
      if (+m.runtime) fact('Длительность', runtimeText(+m.runtime));
      fact('Бюджет', moneyText(m.budget));
      fact('Сборы в мире', moneyText(m.revenue));
    }
    fact('Язык оригинала', languageName(m.original_language));
    var countries = [];
    each(m.production_countries || [], function (c) { var n = c && c.iso_3166_1 ? countryName(c.iso_3166_1) : ''; if (n && countries.length < 3) countries.push(n); });
    if (!countries.length) each(m.origin_country || [], function (c) { var n = countryName(c); if (n && countries.length < 3) countries.push(n); });
    fact(countries.length > 1 ? 'Страны' : 'Страна', countries.join(', '));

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
      people('Создатели', made);
    } else {
      people('Режиссёр', job(['Director'], 2));
    }
    people('Сценарий', job(['Screenplay', 'Writer', 'Novel'], 2));
    people('Композитор', job(['Original Music Composer', 'Music'], 1));
    people('Оператор', job(['Director of Photography'], 1));

    var vote = parseFloat(m.vote_average) || 0;
    var count = +m.vote_count || 0;
    var rate = vote > 0 ? '<div class="mxu-fabout__rate"><b>' + vote.toFixed(1) + '</b><div><span>Рейтинг TMDB</span><i>' +
      (count ? groupDigits(count) + ' ' + plural(count, 'оценка', 'оценки', 'оценок') : '') + '</i></div></div>' +
      '<div class="mxu-fabout__bar"><i style="width:' + Math.min(100, Math.round(vote * 10)) + '%"></i></div>' : '';
    // the ratings Lampa filled in on its line (IMDb, КП)
    var more = [];
    each(ft.start.querySelectorAll('.full-start__rate'), function (r) {
      if (r.classList.contains('hide') || r.classList.contains('rate--tmdb')) return;
      var v = ((r.children[0] && r.children[0].textContent) || '').trim();
      var n = ((r.children[1] && r.children[1].textContent) || '').trim();
      if (parseFloat(v) > 0) more.push('<span class="mxu-fabout__chip">' + esc(n === 'KP' ? 'КП' : n === 'IMDB' ? 'IMDb' : n) + '<b>' + esc(v) + '</b></span>');
    });

    var tag = String(m.tagline || '').trim();
    if (tag && !/^[«"]/.test(tag)) tag = '«' + tag + '»';
    var poster = m.poster_path ? image(m.poster_path, 'w500') : '';

    var logos = [];
    var names = [];
    each((serial && m.networks && m.networks.length ? m.networks : m.production_companies) || [], function (c) {
      if (!c || !c.name) return;
      if (c.logo_path && logos.length < 4) logos.push('<img class="mxu-fabout__logo" src="' + esc(image(c.logo_path, 'w185')) + '" alt="' + esc(c.name) + '">');
      else if (names.length < 3) names.push(c.name);
    });
    var foot = logos.join('') + (names.length ? '<span class="mxu-fabout__names">' + esc(names.join(' · ')) + '</span>' : '');

    // a «selector»: ↓ goes into it and the page lifts it whole into view (nothing to press there)
    return '<div class="mxu-fabout selector' + (tag ? ' has-tag' : '') + '"><div class="mxu-fabout__main">' +
      (poster ? '<img class="mxu-fabout__poster" src="' + esc(poster) + '" alt="">' : '') +
      '<div class="mxu-fabout__body">' + (tag ? '<p class="mxu-fabout__tag">' + esc(tag) + '</p>' : '') +
      (m.overview ? '<p class="mxu-fabout__text">' + esc(m.overview) + '</p>' : '') +
      (crew.length ? '<div class="mxu-fabout__crew">' + crew.join('') + '</div>' : '') + '</div>' +
      '<div class="mxu-fabout__side">' + rate + (more.length ? '<div class="mxu-fabout__chips">' + more.join('') + '</div>' : '') +
      (facts.length ? '<div class="mxu-fabout__facts">' + facts.join('') + '</div>' : '') + '</div></div>' +
      (foot ? '<div class="mxu-fabout__foot">' + foot + '</div>' : '') + '</div>';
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
    off = Math.max(0, off);
    row.off = off;
    row.track.style.transform = off ? 'translate3d(' + (-off) + 'px,0,0)' : '';
    if (row.edge) row.edge();
  }

  /** A computer's seasons: the edge with more seasons past it fades out. */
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
      var hi = Math.max(stick, y - (FT_STICK + 64 + 32) * u);
      if (shift < lo) shift = lo;
      if (shift > hi) shift = hi;
      // no page half slid away: a row that needs more than a little goes up with the tabs to the top
      if (shift > 80 * u && shift < stick) shift = stick;
    }
    ftLift(ft, shift);
  }

  /** The slide at which the tabs' line reaches its place at the top. */
  function ftStick(ft) {
    return Math.max(0, ft.page.getBoundingClientRect().top + ftNatTop(ft, ft.tabsBar.track) - FT_STICK * tvUnit());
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
  }

  /** How far the page can slide: the chosen tab's last row whole over the bottom edge. */
  function ftMaxLift(ft) {
    if (!ft.low) return 0;
    var bottom = ft.page.getBoundingClientRect().top + ftNatTop(ft, ft.low) + ft.low.offsetHeight;
    return Math.max(0, Math.round(bottom - (window.innerHeight - 48 * tvUnit())));
  }

  /** A computer's wheel slides the page as a web page scrolls, by the wheel's own steps (the remote's ↓ ↑ go from row
   *  to row); a short tab under the tabs at the top stays as it is down there. */
  function ftWheelBy(ft, dy) {
    var at = ft.lift || 0;
    var to;
    if (dy > 0) {
      var max = ftMaxLift(ft);
      if (at >= max) return;
      to = Math.min(max, at + dy);
    } else {
      if (at <= 0) return;
      to = Math.max(0, at + dy);
    }
    // the wheel's quicker glide while it turns (pc.css), the same for every part that moves
    ft.page.classList.add('mxu-ft-wheel');
    clearTimeout(ft.wheelT);
    ft.wheelT = setTimeout(function () { ft.page.classList.remove('mxu-ft-wheel'); }, 400);
    ftLift(ft, to);
  }

  /** A computer's window got another size: the page keeps the tabs at the top if they were there, else its slide. */
  function ftResize() {
    var ft = activeFt();
    if (!ft) return;
    ftBackFit(ft);
    if (ft.seasonsBar) ftSeasonOn(ft);
    if (!ft.lift) return;
    ftLift(ft, ft.docked ? ftStick(ft) : Math.min(ft.lift, ftMaxLift(ft)));
  }

  function ftOpen(ft, row, i) {
    var it = row.list[i];
    if (!it) return;
    // back from what it opens, the remote comes to this card (a click of the mouse leaves the remote where it was)
    var k = ft.rows.indexOf(row);
    if (k >= 0) ft.prow = k;
    row.last = row.track.querySelector('.selector[data-i="' + i + '"]') || row.last;
    if (row.key === 'episodes') return ftEpisode(ft, it);
    if (row.key === 'about' || it.id === ft.movie.id) return;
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
      try { Lampa.Noty.show('Серия выйдет ' + dayText(ep.air_date)); } catch (e) { /* old Lampa */ }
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

  /** The remote on the tabs (and the seasons after them) and in the chosen tab's rows: ← → along, ↓ ↑ between. */
  function ftControllers() {
    var C = Lampa.Controller;
    var at = function (list) {
      for (var i = 0; i < list.length; i++) if (list[i].classList.contains('focus')) return i;
      return -1;
    };
    var tabsOf = function (ft) { return qa('.mxu-ft-tab, .mxu-ft-season', ft.low); };
    var cardsOf = function (row) { return row ? qa('.selector', row.track) : []; };
    var firstRow = function (ft) {
      for (var k = 0; k < ft.rows.length; k++) if (cardsOf(ft.rows[k]).length) return k;
      return -1;
    };
    var nextRow = function (ft, k, step) {
      for (var j = k + step; j >= 0 && j < ft.rows.length; j += step) if (cardsOf(ft.rows[j]).length) return j;
      return -1;
    };
    var intoRow = function (ft, k) {
      var row = ft.rows[k];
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
        var box = ft.tabsBar.box;
        var list = tabsOf(ft);
        C.collectionSet(box);
        var on = ft.last.tabs && box.contains(ft.last.tabs) ? ft.last.tabs : ft.low.querySelector('.mxu-ft-tab.is-on') || list[0];
        if (on) C.collectionFocus(on, box);
        ftScroll(ft);
      },
      left: function () {
        var ft = activeFt();
        if (!ft) return;
        var list = tabsOf(ft);
        var i = at(list);
        if (i > 0) C.collectionFocus(list[i - 1], ft.tabsBar.box);
        else C.toggle('menu');
      },
      right: function () {
        var ft = activeFt();
        if (!ft) return;
        var list = tabsOf(ft);
        var i = at(list);
        if (i >= 0 && i < list.length - 1) C.collectionFocus(list[i + 1], ft.tabsBar.box);
      },
      up: function () {
        var ft = activeFt();
        if (ft) {
          ft.last.tabs = ft.tabsBar.box.querySelector('.focus');
          ftScroll(ft, null);
        }
        C.toggle('full_start');
      },
      down: function () {
        var ft = activeFt();
        if (!ft) return;
        ft.last.tabs = ft.tabsBar.box.querySelector('.focus');
        var k = firstRow(ft);
        if (k >= 0) {
          ft.prow = k;
          C.toggle('mxu_frow');
        }
      },
      back: function () {
        Lampa.Activity.backward();
      }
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
        var i = at(list);
        if (i > 0) C.collectionFocus(list[i - 1], row.box);
        else C.toggle('menu');
      },
      right: function () {
        var ft = activeFt();
        var row = ft && ft.rows[ft.prow];
        var list = cardsOf(row);
        var i = at(list);
        if (i >= 0 && i < list.length - 1) C.collectionFocus(list[i + 1], row.box);
      },
      up: function () {
        var ft = activeFt();
        if (!ft) return;
        var k = nextRow(ft, ft.prow, -1);
        if (k >= 0) intoRow(ft, k);
        else C.toggle('mxu_ftabs');
      },
      down: function () {
        var ft = activeFt();
        if (!ft) return;
        var k = nextRow(ft, ft.prow, 1);
        if (k >= 0) intoRow(ft, k);
      },
      back: function () {
        Lampa.Activity.backward();
      }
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

  function searchGenres() {
    if (tv && !pc) return;
    var results = document.querySelector('.search .search__results');
    if (!results) return;
    var box = results.parentNode.querySelector('.mxu-genres');
    // a phone, a computer: the query decides (phone.css, pc.css show the genres and «Недавние» without one, the
    // results with one)
    var empty = phone || pc || !!results.querySelector('.search-looking, .search-history-empty') || !results.textContent.trim();
    if (!box) {
      box = make('div', 'mxu-genres');
      box.innerHTML = '<h3 class="mxu-genres__title">Жанры</h3><div class="mxu-genres__grid">' + tilesHtml(GENRES) + '</div>';
      box.addEventListener('click', safe(function (e) {
        var t = e.target.closest ? e.target.closest('.mxu-tile') : null;
        if (!t) return;
        var g = GENRES[+t.getAttribute('data-i')];
        try { Lampa.Search.close(); } catch (x) { /* closed */ }
        setTimeout(function () { openGenre(g); }, 50);
      }));
      results.parentNode.insertBefore(box, results.nextSibling);
      fillTiles(box, GENRES, 'genres');
    }
    box.style.display = empty ? '' : 'none';
  }

  // ------------------------------------------------------------------ search: a query typed on the wrong layout

  var LAYOUT_LAT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
  var LAYOUT_CYR = 'йцукенгшщзхъфывапролджэячсмитьбюё';

  /** «ghbdtn» → «привет» (Latin letters only, a word or more of Cyrillic comes out), else ''. */
  function layoutFix(q) {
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
      out += ch !== low ? c.toUpperCase() : c;
    }
    return /[а-яё]{3,}/i.test(out) ? out : '';
  }

  /** Nothing found for a Latin query that reads as Russian on the other layout: one press searches that. */
  function searchFix() {
    var s = document.querySelector('.search');
    var inp = s && s.querySelector('.simple-keyboard-input');
    var look = s && s.querySelector('.search__results .search-looking');
    var old = s && s.querySelector('.mxu-sfix');
    var fix = look && inp ? layoutFix(String(inp.value || '').trim()) : '';
    if (old && (!fix || old.getAttribute('data-q') !== fix || !look.contains(old))) {
      if (old.parentNode) old.parentNode.removeChild(old);
      old = null;
    }
    if (!fix || old) return;
    var b = make('div', 'mxu-sfix', '<span>Может быть, <b></b>?</span>');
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
    var s = document.querySelector('.search');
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
  var PERSON_SELF = /^(self|himself|herself|themselves|сам|сама|сами|себя)\b/i;
  var PERSON_SHOW_GENRES = [10763, 10764, 10767]; // news, reality, talk
  var PERSON_ROLE = {
    Acting: ['Актёр', 'Актриса'], Directing: ['Режиссёр', 'Режиссёр'], Writing: ['Сценарист', 'Сценаристка'],
    Production: ['Продюсер', 'Продюсер'], Sound: ['Композитор', 'Композитор'], Camera: ['Оператор', 'Оператор'],
    Editing: ['Монтажёр', 'Монтажёр'], Creator: ['Автор', 'Автор'], Art: ['Художник', 'Художница']
  };
  // a credit in the person's main department (TMDB's «known_for_department»); crew credits keep TMDB's English «job»
  var PERSON_MAIN = {
    Acting: function (a) { return a.character != null; },
    Directing: function (a) { return a.job === 'Director'; },
    Writing: function (a) { return /writ|screenplay|story|novel|author/i.test(a.job || ''); },
    Production: function (a) { return /producer/i.test(a.job || ''); },
    Sound: function (a) { return /music|composer/i.test(a.job || ''); }
  };
  var MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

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
    if (best.length >= 6 && !told) out.push({ name: p.gender === 1 ? 'Известна по' : 'Известен по', credits: best, vote_count: 0 });
    each(deps, function (d, i) {
      out.push(d);
      if (i === 1 && later.length) out.push({ name: 'Скоро', credits: later, vote_count: 0 });
    });
    if (deps.length < 2 && later.length) out.push({ name: 'Скоро', credits: later, vote_count: 0 });
    if (shows.length) out.push({ name: 'Шоу и интервью', credits: shows, vote_count: 0 });
    if (out.length) c.knownFor = out;
  }

  function personRole(p) {
    var r = PERSON_ROLE[p.known_for_department];
    return r ? r[p.gender === 1 ? 1 : 0] : '';
  }

  function dayOf(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || '');
    return m ? +m[3] + ' ' + MONTHS_OF[+m[2] - 1] + ' ' + m[1] : '';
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
    var born = dayOf(p.birthday);
    var died = dayOf(p.deathday);
    var age = yearsOld(p.birthday, p.deathday);
    var years = age >= 0 ? age + ' ' + plural(age, 'год', 'года', 'лет') : '';
    if (born && died) out.push(born + ' — ' + died + (years ? ' (' + years + ')' : ''));
    else if (born) {
      if (years) out.push(years);
      out.push((p.gender === 1 ? 'родилась ' : p.gender === 2 ? 'родился ' : 'дата рождения: ') + born);
    }
    if (p.place_of_birth) out.push(String(p.place_of_birth).trim());
    return out.join(' · ');
  }

  /** The page in the app's look (a TV, a computer): what the person does, the facts in words, a few lines of the
   *  biography, «Биография» for all of it (Lampa's window); «Известен по» without Lampa's count. */
  function personPage() {
    var body = activeBody();
    if (!body) return;
    each(qa('.items-line__title', body), function (t) {
      var m = /^(Извест(?:ен|на) по) \(\d+\)$/.exec(t.textContent.trim());
      if (m) t.textContent = m[1];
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
    if (info) {
      info.classList.add('mxu-pbtn');
      if (!bio) info.classList.add('hide');
      else if (!info.querySelector('span')) info.appendChild(make('span', '', 'Биография'));
    }
  }

  // ------------------------------------------------------------------ search on a phone: «Недавние», the query

  var SEARCH_HINT = 'Фильмы, сериалы, актёры';

  function searchPage() {
    var s = document.querySelector('.search');
    if (!s) return;
    var inp = s.querySelector('.simple-keyboard-input');
    if (inp) {
      if (inp.getAttribute('placeholder') !== SEARCH_HINT) inp.setAttribute('placeholder', SEARCH_HINT);
      if (!inp.__mxu) {
        inp.__mxu = true;
        inp.setAttribute('enterkeyhint', 'search');
        inp.addEventListener('input', safe(function () { bodyClass('mxu-sq', !!inp.value.trim()); }));
      }
    }
    bodyClass('mxu-sq', !!(inp && inp.value.trim()));
    var hist = s.querySelector('.search__history');
    if (!hist) return;
    var keys = hist.querySelectorAll('.search-history-key').length;
    hist.classList.toggle('mxu-empty', !keys);
    var head = s.querySelector('.mxu-sechead');
    if (!head) {
      head = make('div', 'mxu-sechead', '<h3 class="mxu-sechead__title">Недавние</h3>' +
        '<button type="button" class="mxu-sechead__btn">Очистить</button>');
      head.querySelector('button').addEventListener('click', safe(function () {
        try { Lampa.Storage.set('search_history', []); } catch (e) { /* storage */ }
        each(qa('.search .search-history-key'), function (k) { k.parentNode.removeChild(k); });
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
      if (c === 'interface') return LANGS[Lampa.Storage.get('language', 'ru')] || '';
      if (c === 'plugins') {
        var list = Lampa.Storage.get('plugins', '[]');
        return list && list.length ? String(list.length) : '';
      }
      if (c === 'parser') return Lampa.Storage.field('parser_use') ? '' : 'Выкл.';
      // player-ui's «Интерфейс плеера» (new where it is untouched; a TV keeps Lampa's until tried)
      if (c === 'player' && window.lampac_player_ui) return Lampa.Storage.get('lampac_player_ui', 'new') === 'classic' ? 'Классический' : 'Новый';
    } catch (e) { /* storage */ }
    return '';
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

    var html = '<h1 class="mxu-more__title">Настройки</h1>' +
      '<label class="mxu-field">' + ICON.search +
      '<input type="search" placeholder="Поиск по настройкам" aria-label="Поиск по настройкам" autocomplete="off" enterkeyhint="search"></label>';
    if (byKey.localaccount) {
      html += '<button type="button" class="mxu-profile" data-key="localaccount">' +
        '<span class="mxu-profile__ava">' + ICON.user + '</span>' +
        '<span class="mxu-profile__text"><span class="mxu-profile__name">' + esc(ROW_NAMES.localaccount) + '</span>' +
        '<span class="mxu-profile__sub">' + (loggedIn() ? 'Telegram · синхронизация' : 'Войти через Telegram') + '</span></span>' +
        '<span class="mxu-row__chev" aria-hidden="true"></span></button>';
    }

    // Lampa's sections without a tab or a pill (a feed, the catalogue, history, other plugins' pages)
    var sections = [];
    var rows = '';
    each(qa('.menu .menu__item'), function (m) {
      var a = m.getAttribute('data-action') || '';
      var t = m.querySelector('.menu__text');
      var text = (t || m).textContent.trim();
      if (!text || MENU_SKIP.indexOf(a) >= 0 || /^Вход$|^Скачивание на /.test(text)) return;
      var ico = m.querySelector('.menu__ico');
      rows += rowHtml('menu:' + sections.length, ico ? ico.innerHTML : '', text, '');
      sections.push(m);
    });
    // after the canvas's groups, before «Прочее»: the first screen stays the canvas's settings
    var sectionsHtml = groupHtml('Разделы', rows);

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
        rows += rowHtml('about', ROW_ICON.about, 'О приложении', appVersion());
      }
      if (last) html += sectionsHtml;
      html += groupHtml(g[0], rows);
    });
    if (/^https?:$/.test(location.protocol)) html += '<p class="mxu-more__foot">Сервер: ' + esc(location.host) + '</p>';
    html += '<p class="mxu-more__none" hidden>Ничего не нашлось</p>';

    var more = make('div', 'mxu-more', html);
    holder.insertBefore(more, holder.firstChild);
    filterMore(more, '');

    more.addEventListener('click', safe(function (e) {
      var t = e.target.closest ? e.target.closest('[data-key]') : null;
      if (!t || !more.contains(t)) return;
      var key = t.getAttribute('data-key');
      if (key.indexOf('menu:') === 0) {
        var m = sections[+key.slice(5)];
        lastTab = 'more';
        closeLayers();
        setTimeout(safe(function () { press(m); syncTabs(); }), 0);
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
        if (val && mb > 0) val.textContent = mb + ' МБ';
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
      var back = make('button', 'mxu-sethead__back', ICON.back + '<span>' + esc(prev || 'Настройки') + '</span>');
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
      if (el.getAttribute('data-type') === 'toggle') {
        var v = el.querySelector('.settings-param__value');
        var on = v && /^(да|вкл|yes|on|true)/i.test((v.textContent || '').trim()) ? '1' : '0';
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

  function onSettings(e) {
    if (!phone || !e) return;
    var box = settingsBox();
    settingsAt = e.name || '';
    if (settingsAt === 'main') {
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
    Lampa.Select.show = function (params) {
      // a remote has no finger: the param is the focused row
      if (tv && document.body.classList.contains('settings--open')) safe(rememberParam)({ target: document.querySelector('.settings .settings-param.focus') });
      var fresh = picked.name && Date.now() - picked.at < 2500;
      try {
        if ((phone || tv) && fresh && params && (!params.title || params.title === 'Выбрать' || params.title === Lampa.Lang.translate('title_choice'))) {
          params.title = picked.name;
        }
      } catch (e) { /* a picker of its own */ }
      safe(addStatuses)(params);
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
    var add = [{ title: 'Статус', separator: true }];
    each(STATUSES, function (m) {
      add.push({
        title: Lampa.Lang.translate('title_' + m),
        picked: !!now[m],
        mxu_status: m,
        onSelect: safe(function (a) {
          Lampa.Favorite.toggle(m, card);
          Lampa.Noty.show(now[m] ? 'Статус убран' : 'Статус: ' + a.title);
          if (from) Lampa.Controller.toggle(from);
        })
      });
    });
    // the online plugin tells its own name in a card's menu; here it is what it does
    each(items, function (it) {
      if (it && it.title === 'Lampac' && it.onSelect) {
        it.title = 'Смотреть онлайн';
        it.subtitle = '';
      }
    });
    params.items = items.slice(0, at + 1).concat(add, items.slice(at + 1));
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

  function hideWatchedParam() {
    var api = Lampa.SettingsApi;
    if (!api || typeof api.addParam !== 'function') return;
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_hide_watched', type: 'trigger', 'default': false },
      field: { name: 'Скрывать просмотренное', description: 'На главной и в разделах не показывать то, что вы уже посмотрели. В «Моём» и в поиске всё остаётся' },
      // Lampa puts added settings last: this one belongs with the look of the pages, right after their size
      onRender: function (item) {
        setTimeout(safe(function () {
          var size = item.parent().find('[data-name="interface_size"]');
          if (size.length) item.insertAfter(size.first());
        }), 0);
      },
      onChange: function () {
        try { Lampa.Activity.refresh(true); } catch (e) { /* old Lampa: with the next page */ }
      }
    });
  }

  function sheetHead(descr) {
    var sb = document.querySelector('.selectbox');
    var head = sb && sb.querySelector('.selectbox__head');
    if (!head) return;
    if (phone && !head.querySelector('.mxu-sheet-x')) {
      var x = make('button', 'mxu-sheet-x', ICON.close);
      x.type = 'button';
      x.setAttribute('aria-label', 'Закрыть');
      x.addEventListener('click', safe(function (e) {
        e.stopPropagation();
        Lampa.Select.close();
      }));
      head.appendChild(x);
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
    ['main', 'Главная', '<path d="M4 10.4 12 4l8 6.4V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19z"/>'],
    ['search', 'Поиск', '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'],
    ['downloads', 'Загрузки', '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>'],
    ['mine', 'Моё', '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-3.8-6 3.8v-16a1 1 0 0 1 1-1z"/>'],
    ['more', 'Ещё', '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/>' +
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
    var c = component();
    if (c === 'main') lastTab = 'main';
    else if (c === 'movixio_downloads') lastTab = 'downloads';
    else if (MINE.indexOf(c) >= 0) lastTab = 'mine';
    return lastTab;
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

  /** What lies over the page (a picker, the settings, the search) closes before a tab opens its page. */
  function closeLayers() {
    for (var i = 0; i < 6 && (layerOpen('selectbox--open') || layerOpen('settings--open')); i++) {
      try { Lampa.Controller.back(); } catch (e) { break; }
    }
    if (layerOpen('search--open')) {
      try { Lampa.Search.close(); } catch (e) { /* closed */ }
    }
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
      '<button type="button" class="mxu-sheet-x" aria-label="Закрыть">' + ICON.close + '</button></div>' +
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
      if (/^Скачивание на /.test((m.textContent || '').trim())) install = m;
    });
    if (install) press(install);
    else sheet('Загрузки', 'Скачивание фильмов и серий работает в приложении Movixio и в браузере телефона.');
  }

  function tabPress(tab) {
    if (tab === 'more') return openMore();
    if (tab === 'search' && layerOpen('search--open')) return;
    closeLayers();
    if (tab === 'search') {
      try { Lampa.Search.open(); } catch (e) { /* older Lampa */ }
    } else if (tab === 'downloads') {
      openDownloads();
    } else if (tab === 'main') {
      lastTab = 'main';
      if (component() !== 'main' && !menu('main')) {
        Lampa.Activity.push({ url: '', title: 'Главная', component: 'main', source: Lampa.Storage.field('source'), page: 1 });
      }
    } else if (tab === 'mine') {
      lastTab = 'mine';
      if (MINE.indexOf(component()) < 0 && !menu('favorite')) {
        Lampa.Activity.push({ url: '', title: 'Избранное', component: 'bookmarks', page: 1 });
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
    tabsBox.setAttribute('aria-label', 'Разделы');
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
    var tallest = {};
    function check() {
      var key = window.innerWidth > window.innerHeight ? 'l' : 'p';
      var h = window.innerHeight;
      if (!tallest[key] || h > tallest[key]) tallest[key] = h;
      bar.classList.toggle('mxu-kb', h < tallest[key] * 0.75);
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

  function updatePage() {
    var c = component();
    bodyClass('mxu-main', c === 'main');
    bodyClass('mxu-full', c === 'full');
    bodyClass('mxu-rows', rowsPage());
    if (activeBody()) activeBody().classList.toggle('mxu-marks-page', c === 'bookmarks');
    if (rowsPage()) {
      infoPanel();
      ensureTvHero();
    }
    var act = activeBody();
    var sc = act && act.querySelector('.scroll');
    bodyClass('mxu-scrolled', !!(sc && sc.scrollTop > 40));
    scan();
  }

  var scanQueued = false;
  var searchTimer = 0;

  /** Lampa's own bar: the open section in the app's colour. */
  function navState() {
    var cls = document.body.className;
    var on = /\bsettings--open\b/.test(cls) ? 'settings' : /\bsearch--open\b/.test(cls) ? 'search' : component() === 'main' ? 'main' : '';
    each(qa('.navigation-bar__item[data-action]'), function (it) {
      it.classList.toggle('mxu-on', it.getAttribute('data-action') === on);
    });
  }

  function scan() {
    scanQueued = false;
    markLines();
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
    if (phone) {
      if (!layerOpen('settings--open')) settingsAt = '';
      ensureTabs();
      syncTabs();
    }
    if (desk) deskScan();
    navState();
    tabName();
  }

  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    (window.requestAnimationFrame || setTimeout)(safe(scan));
  }

  // ------------------------------------------------------------------ TV: the focused card on top of a rows page

  // The TV canvas's «Ряды»: the rows go under a panel that tells about the card in focus (kicker, title, meta, text,
  // what the remote does) over that title's backdrop. Lampa's own pages with rows: the main page and a section's.
  var TV_ROWS = ['main', 'category'];
  var GENRE = {
    28: 'боевик', 12: 'приключения', 16: 'мультфильм', 35: 'комедия', 80: 'криминал', 99: 'документальный',
    18: 'драма', 10751: 'семейный', 14: 'фэнтези', 36: 'история', 27: 'ужасы', 10402: 'музыка', 9648: 'детектив',
    10749: 'мелодрама', 878: 'фантастика', 10770: 'телефильм', 53: 'триллер', 10752: 'военный', 37: 'вестерн',
    10759: 'боевик и приключения', 10762: 'детский', 10763: 'новости', 10764: 'реалити-шоу', 10765: 'НФ и фэнтези',
    10766: 'мыльная опера', 10767: 'ток-шоу', 10768: 'война и политика'
  };
  var INFO_TEXT_MS = 90; // a held arrow key: the text follows without redrawing every card it passes
  var INFO_BG_MS = 280; // the backdrop is fetched for the card the focus stays on

  function rowsPage() {
    // a computer's own look has no panel over its rows: a hero on the main page, a preview on hover (desk.js)
    return tv && !desk && TV_ROWS.indexOf(component()) >= 0;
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
        '<div class="mxu-info__hints"><span><b class="mxu-info__key">' + ok + '</b>открыть</span>' +
        '<span><b class="mxu-info__key">' + ok + '</b>удерживайте — меню</span></div></div>';
      body.insertBefore(el, body.firstChild);
      act.classList.add('mxu-rows-page');
    }
    return el;
  }

  function infoMeta(d) {
    var serial = !!(d.name || d.first_air_date || d.number_of_seasons);
    var parts = [serial ? 'Сериал' : 'Фильм'];
    var year = String(d.release_date || d.first_air_date || '').slice(0, 4);
    if (/^\d{4}$/.test(year)) parts.push(year);
    var g = [];
    each(d.genre_ids || [], function (id) { if (g.length < 2 && GENRE[id]) g.push(GENRE[id]); });
    if (!g.length) each(d.genres || [], function (x) { if (g.length < 2 && x && x.name) g.push(String(x.name).toLowerCase()); });
    if (g.length) parts.push(g.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }));
    var age = d.PG || d.age;
    if (age !== undefined && age !== null && age !== '' && /^\d{1,2}\+?$/.test(String(age))) parts.push(String(age).replace(/\+?$/, '+'));
    var vote = parseFloat(d.vote_average);
    if (vote > 0) parts.push('★ ' + vote.toFixed(1));
    return parts.join(' · ');
  }

  function infoKicker(line, card) {
    if (line.classList.contains('mxu-line--top')) {
      var cards = qa('.card', line);
      var n = cards.indexOf ? cards.indexOf(card) : Array.prototype.indexOf.call(cards, card);
      if (n >= 0 && n < 10) return 'Топ-10 · № ' + (n + 1) + ' за неделю';
    }
    var t = line.querySelector('.items-line__title');
    return t ? (t.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  var infoTimer = 0;
  var infoBgTimer = 0;

  function showInfo(el, d, kicker) {
    clearTimeout(infoTimer);
    infoTimer = setTimeout(safe(function () {
      el.querySelector('.mxu-info__kicker').textContent = kicker;
      var name = d.title || d.name || d.original_title || d.original_name || '';
      var title = el.querySelector('.mxu-info__title');
      title.className = 'mxu-info__title' + titleClass(name);
      title.textContent = name;
      el.querySelector('.mxu-info__meta').textContent = infoMeta(d);
      el.querySelector('.mxu-info__descr').textContent = d.overview || '';
      // a name in two lines: the description gives up a line, the rows stay where they are
      var fs = parseFloat(window.getComputedStyle(title).fontSize) || 0;
      el.classList.toggle('is-two', fs > 0 && title.offsetHeight > fs * 1.65);
      el.classList.add('is-ready');
    }), INFO_TEXT_MS);
    clearTimeout(infoBgTimer);
    infoBgTimer = setTimeout(safe(function () {
      infoBackdrop(el, d.backdrop_path ? image(d.backdrop_path, backdropSize(0.67)) : '');
    }), INFO_BG_MS);
  }

  function infoBackdrop(el, src) {
    fadeTo(el, '.mxu-info__bg i', src);
  }

  /** Two layers: the next backdrop fades in over the last once it has loaded. */
  function fadeTo(el, sel, src) {
    var layers = qa(sel, el);
    if (layers.length < 2) return;
    var on = layers[0].classList.contains('on') ? layers[0] : layers[1].classList.contains('on') ? layers[1] : null;
    if (on && on.getAttribute('data-src') === src) return;
    var next = on === layers[0] ? layers[1] : layers[0];
    if (!src) {
      if (on) on.classList.remove('on');
      return;
    }
    var img = new Image();
    img.onload = safe(function () {
      if (el.getAttribute('data-want') !== src) return; // the focus moved on meanwhile
      next.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
      next.setAttribute('data-src', src);
      next.classList.add('on');
      if (on) on.classList.remove('on');
    });
    el.setAttribute('data-want', src);
    img.src = src;
  }

  function onCardFocus(e) {
    var card = e.target;
    if (!card || !card.classList || !card.classList.contains('card') || !card.card_data || !rowsPage()) return;
    var line = card.closest ? card.closest('.items-line') : null;
    if (!line || !line.closest('.activity--active')) return;
    var el = infoPanel();
    if (el) showInfo(el, card.card_data, infoKicker(line, card));
  }

  // «Продолжить просмотр» (Lampa's own row of started series; «Вы смотрели» in a section): wide cards with a still,
  // what comes next and how far it got (src/watch.js remembers the episode; a film: Lampa's own position)

  function continueTitles() {
    var out = [];
    try {
      out.push(Lampa.Lang.translate('title_continue'), Lampa.Lang.translate('title_watched'));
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

  function wideLine(d) {
    var core = window.MxWatchCore;
    var serial = !!(d.name || d.first_air_date || d.number_of_seasons);
    if (!core) return { text: serial ? 'Сериал' : 'Фильм', percent: 0 };
    var r = window.mx_watch && window.mx_watch.get ? window.mx_watch.get(d) : null;
    var t = r ? core.target(r, timeline) : null;
    if (t) return core.cardLine(t, timeline, serial);
    if (!serial && Lampa.Utils && Lampa.Utils.hash) return core.viewLine(timeline(Lampa.Utils.hash(d.original_title || d.title || '')), false);
    // a series watched without a remembered torrent (an online source): how many seasons it has
    var n = parseInt(d.number_of_seasons, 10);
    return { text: 'Сериал' + (n > 0 ? ' · ' + n + ' ' + plural(n, 'сезон', 'сезона', 'сезонов') : ''), percent: 0 };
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

  function wideCard(card) {
    var d = card.card_data;
    var view = card.querySelector('.card__view');
    card.classList.add('mxu-wide');
    if (!d || !view) return;
    var line = wideLine(d);
    var still = d.backdrop_path ? image(d.backdrop_path, 'w780') : '';
    var box = make('div', 'mxu-wide__box');
    box.innerHTML = (still ? '<img class="mxu-wide__img" alt="" decoding="async">' : '') +
      '<div class="mxu-wide__text"><div class="mxu-wide__title">' + esc(d.title || d.name || '') + '</div>' +
      (line.text ? '<div class="mxu-wide__line">' + esc(line.text) + '</div>' : '') +
      (line.percent ? '<div class="mxu-wide__bar"><span style="width:' + line.percent + '%"></span></div>' : '') + '</div>';
    view.appendChild(box);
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
    more.setAttribute('aria-label', 'Действия');
    more.setAttribute('title', 'Действия (правая кнопка мыши)');
    box.appendChild(more);
    // not a press on the card (that opens the title): Lampa's click and long press start on the card
    more.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    more.addEventListener('click', safe(function (e) {
      pcStop(e);
      contMenu(card);
    }));
  }

  function wideCards() {
    each(qa('.activity--active .mxu-line--continue .card:not(.mxu-wide)'), wideCard);
  }

  // A «Продолжить» card's own menu (hold OK, a right click, its «⋯»): go on, its page, mark it watched, take it out of
  // the row. Both are Lampa's own lists («Просмотрено», «Брошено»): Lampa's row and Sync's skip them, Sync carries them
  // to the other devices, «Моё» shows them. Lampa's own menu of the card (bookmarks, lists) stays at the end.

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
    var items = gone ? [{ title: 'Вернуть в ряд', undo: true }] : [
      { title: 'Продолжить', go: true },
      { title: serial ? 'Страница сериала' : 'Страница фильма', open: true },
      { title: 'Отметить просмотренным', subtitle: 'Уйдёт из ряда в «Просмотрено»', mark: 'viewed' },
      { title: 'Убрать из ряда', subtitle: 'Уйдёт в «Брошено», вернуть можно там же', mark: 'thrown' }
    ];
    items.push({ title: 'Закладки и списки', lampa: true });
    ftMenu(d.title || d.name || 'Продолжить просмотр', items, function (a) {
      if (a.go) deskPlay(d);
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
      tag.textContent = where === 'viewed' ? 'Просмотрено' : 'Убрано из ряда';
    } else {
      card.removeAttribute('data-mxu-gone');
      if (tag) tag.parentNode.removeChild(tag);
    }
    try {
      Lampa.Noty.show(!on ? 'Снова в «Продолжить просмотр»' : where === 'viewed' ? 'Отмечено просмотренным' : 'Убрано из «Продолжить просмотр»');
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
    return (el && el.__mxu) || null;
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
    el.setAttribute('aria-label', 'Новое и популярное');
    el.innerHTML = '<div class="mxu-thero__bg"><i></i><i></i></div>' +
      '<div class="mxu-thero__body">' +
      '<span class="mxu-thero__badge"><b></b><span></span></span>' +
      '<div class="mxu-thero__title"></div>' +
      '<div class="mxu-thero__meta"></div>' +
      '<div class="mxu-thero__chips"></div>' +
      '<div class="mxu-thero__descr"></div>' +
      '<div class="mxu-thero__btns">' +
      '<div class="mxu-tbtn mxu-tbtn--play selector" data-act="play">' + ICON.play + '<span>Смотреть</span></div>' +
      '<div class="mxu-tbtn selector" data-act="trailer">' + ICON.trailer + '<span>Трейлер</span></div>' +
      '<div class="mxu-tbtn mxu-tbtn--round selector" data-act="book" aria-label="В Моё">' + ICON.plus + '</div>' +
      (wtButton() ? '<div class="mxu-tbtn mxu-tbtn--round selector" data-act="together" aria-label="Смотреть вместе">' + RAIL_ICON.mxu_wt + '</div>' : '') +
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
    return l ? l.title + (l.detail ? ' · ' + l.detail : '') : 'Смотреть';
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
      title.textContent = s.title;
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
        book.setAttribute('aria-label', on ? 'Убрать из Моё' : 'В Моё');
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
  }

  var RATE_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.3l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z" fill="currentColor"/></svg>';

  /** The next title while the remote rests on the hero (not while it is somewhere else, nor with reduced motion). */
  function theroAutoplay(h) {
    clearInterval(h.timer);
    if (reducedMotion() || h.items.length < 2) return;
    h.timer = setInterval(safe(function () {
      if (!document.body.contains(h.el)) {
        clearInterval(h.timer);
        return;
      }
      if (document.hidden || activeHero() !== h || !document.body.classList.contains('mxu-hero-on')) return;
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
      b.setAttribute('aria-label', isBooked(s.card) ? 'Убрать из Моё' : 'В Моё');
      return;
    }
    if (act === 'together') {
      press(wtButton());
      return;
    }
    h.back = true; // the remote comes back to the hero with the person
    if (act === 'play') openCard(s.card);
    else if (act === 'trailer') cardThen(s.card, '.view--trailer', 'У этого тайтла нет трейлера');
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

  /** Back on the main page from a title opened by the hero: the remote goes to the hero again. */
  function onHeroBack(e) {
    if (!e || e.type !== 'start' || e.component !== 'main') return;
    setTimeout(safe(function () {
      var h = activeHero();
      if (!h || !h.back) return;
      h.back = false;
      var name = Lampa.Controller.enabled().name;
      if (name === 'items_line' || name === 'content') Lampa.Controller.toggle('mxu_hero');
    }), 0);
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

  var DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  function tvClock() {
    if (!document.querySelector('.mxu-menu-keys')) {
      var keys = make('div', 'mxu-menu-keys', '<span><b>' + ICON.next + '</b>к содержимому</span><span><b>' + (pc ? 'Esc' : 'Назад') + '</b>закрыть меню</span>');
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
      el.firstChild.textContent = DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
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
    // the page behind the open menu stays as it was (the hero's «gone» took its look away a moment ago): no switch
    // to the rows' look under the menu; any other place the remote goes from there ends it
    if (name === 'menu' && from === 'mxu_hero' && heroUsable()) bodyClass('mxu-hero-on', true);
    else if (name !== 'menu' && name !== 'mxu_hero') bodyClass('mxu-hero-on', false);
  }

  /** Lampa's source list for an episode closes back to its buttons: the remote goes to the episode again. */
  function ftReclaim(name, from) {
    if (name !== 'full_start' || from !== 'select') return;
    var ft = activeFt();
    if (!ft || !ft.back || ft.tab !== 'episodes') return;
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
    ['Просмотр', ['player', 'lampac_skip', 'introskip', 'lparty', 'watchtogether', 'online']],
    ['Интерфейс', ['interface', 'content_rows', 'more_interface', 'parental_control', 'sisi', 'theme']],
    ['Источники', ['parser', 'server', 'torrserver', 'tmdb', 'cub', 'plugins', 'pirate_store', 'iptv']],
    ['Загрузки и память', ['movixio', 'movixio_dl', 'downloads', 'cache', 'data']],
    ['Прочее', []]
  ];

  // the line under a section's name (the others have none)
  var SECTION_DESCR = {
    player: 'Интерфейс плеера, перемотка, качество и субтитры',
    lampac_skip: 'Заставки и титры: пропускать сразу или по кнопке',
    introskip: 'Заставки и титры: пропускать сразу или по кнопке',
    lparty: 'Комнаты, чтобы смотреть вместе с друзьями',
    watchtogether: 'Комнаты, чтобы смотреть вместе с друзьями',
    interface: 'Язык, размер интерфейса, фон и карточки',
    content_rows: 'Какие ленты показывать на главной',
    parental_control: 'Код на разделы и настройки',
    sisi: 'Раздел 18+ и его источники',
    parser: 'Где искать раздачи и как их показывать',
    server: 'Адрес торрент-сервера и его настройки',
    tmdb: 'Откуда берутся постеры и описания',
    plugins: 'Расширения, которые уже стоят',
    pirate_store: 'Расширения, которые можно поставить',
    data: 'Кеш и данные на этом устройстве',
    localaccount: 'Вход, профиль и синхронизация',
    more: 'Остальные настройки'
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
      tvs.side.innerHTML = '<div class="mxu-tvs__kicker">Настройки</div><h2 class="mxu-tvs__title"></h2>' +
        '<div class="mxu-tvs__descr"></div><div class="mxu-tvs__list" role="list"></div>';
      tvs.keys = make('div', 'mxu-tvs__keys');
      content.appendChild(tvs.side);
      content.appendChild(tvs.keys);
    }
    if (desk) deskCloseBtn(content);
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
    tvs.list.innerHTML = html;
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

  /** The focused section stays in the list's view, with a neighbour or two around it. */
  function tvsScroll(it) {
    var list = tvs.list;
    if (!it || !list) return;
    var room = it.offsetHeight * 2;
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
    tvs.side.querySelector('.mxu-tvs__descr').textContent = (desk && c === 'interface' ? 'Язык, размер и вид для ПК' : SECTION_DESCR[c]) || '';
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
    body.append(make('div', 'mxu-tvs__static', '<p>«' + esc(folderTitle(c)) + '» открывается отдельным окном.</p>' +
      '<p class="mxu-tvs__static-hint"><span class="mxu-tvs__key">' + (pc ? 'Enter' : 'OK') + '</span>открыть</p>'));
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

  /** A section opened on the right: its switches, player-ui's cards in «Плеер». */
  function onTvSettings(e) {
    if (!tv || !e || !e.name || e.name === 'main') return;
    tvs.nested = !!(e.params && e.params.onBack);
    var root = e.body && e.body[0] ? e.body[0] : e.body;
    if (!root || !root.querySelector) return;
    var comp = root.querySelector('.scroll__body > div');
    if (comp && e.name === 'player') playerCards(comp);
    if (comp && desk && e.name === 'interface') deskLookParams(comp);
    watchParams(root);
    setTimeout(safe(function () { if (document.body.contains(root)) markParams(root); }), 0);
  }

  /** player-ui's «Интерфейс плеера» as the canvas's two cards (its select row stays, hidden, for Lampa). */
  function playerCards(comp) {
    var row = comp.querySelector('.settings-param[data-name="lampac_player_ui"]');
    if (!row || comp.querySelector('.mxu-pcards')) return;
    var shown = row.querySelector('.settings-param__value');
    var saved = Lampa.Storage.get('lampac_player_ui', '');
    var now = saved === 'new' || saved === 'classic' ? saved : (shown && /классич/i.test(shown.textContent) ? 'classic' : 'new');
    row.classList.remove('selector');
    row.classList.add('mxu-pcards__src');
    var card = function (v, name, sub) {
      return '<div class="mxu-pcard selector' + (v === now ? ' is-on' : '') + '" data-v="' + v + '" role="radio" aria-checked="' + (v === now) + '">' +
        '<div class="mxu-pcard__pic mxu-pcard__pic--' + v + '" aria-hidden="true"><i><b></b></i></div>' +
        '<div class="mxu-pcard__foot"><div><div class="mxu-pcard__name">' + name + '</div><div class="mxu-pcard__sub">' + sub + '</div></div>' +
        '<span class="mxu-pcard__mark" aria-hidden="true">' + ICON.check + '</span></div></div>';
    };
    var box = make('div', 'mxu-pcards');
    box.innerHTML = '<div class="settings-param-title"><span>Интерфейс плеера</span></div><div class="mxu-pcards__row" role="radiogroup">' +
      card('new', 'Новый', 'Серии, озвучка и качество в одном меню') + card('classic', 'Классический', 'Как в обычной Лампе') + '</div>';
    var first = comp.firstElementChild;
    if (first && !first.classList.contains('settings-param-title')) box.appendChild(make('div', 'settings-param-title', '<span>Воспроизведение</span>'));
    comp.insertBefore(box, comp.firstChild);
    each(qa('.mxu-pcard', box), function (c) {
      onEnter(c, safe(function () {
        var v = c.getAttribute('data-v');
        Lampa.Storage.set('lampac_player_ui', v);
        if (shown) shown.textContent = v === 'classic' ? 'Классический' : 'Новый';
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
      ? '<span><span class="mxu-tvs__key">' + key + '</span>открыть</span><span><span class="mxu-tvs__key">' + (pc ? 'Esc' : 'Назад') + '</span>закрыть</span>'
      : '<span><span class="mxu-tvs__key">' + key + '</span>' + esc(ok || 'изменить') + '</span><span>' + back + 'к разделам</span>';
  }

  function onTvsHint(e) {
    var el = e.target;
    if (!tvs.keys || !el || !el.closest || !el.closest('.settings__body')) return;
    var type = el.getAttribute('data-type');
    var ok = el.classList.contains('mxu-pcard') ? 'выбрать'
      : type === 'toggle' ? 'переключить'
        : type === 'select' ? 'выбрать'
          : type === 'input' ? 'изменить' : 'открыть';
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
        // the title page: ↓ from the buttons goes to the canvas's tabs (Lampa's blocks under them are off screen)
        if (obj && name === 'full_start' && typeof obj.down === 'function') obj.down = edge(obj.down, function () {
          var ft = activeFt();
          if (!ft || !ft.low) return false;
          C.toggle('mxu_ftabs');
          return true;
        });
        if (obj && document.body.classList.contains('search--open')) {
          if (name === 'keybord' && typeof obj.right === 'function') obj.right = edge(obj.right, function () {
            var f = document.querySelector('.search__keypad .hg-button.focus');
            var next = f && f.nextElementSibling;
            while (next && !next.classList.contains('hg-button')) next = next.nextElementSibling;
            if (!f || next || !tvSources || typeof tvSources.toggle !== 'function') return false;
            tvSources.toggle();
            return true;
          });
          if (name === 'search_sources' && typeof obj.left === 'function') obj.left = edge(obj.left, function () {
            var f = document.querySelector('.search__sources .search-source.focus');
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
    if (pc) pcSearch();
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

  function offTvSearch() {
    tvSources = null;
    if (stickObserver) stickObserver.disconnect();
    stickObserver = null;
  }

  // The canvas's rail is Lampa's menu: the canvas's sections only, in its order and with its icons (Поиск, Главная,
  // Фильмы, Сериалы, Мультфильмы, Моё, Смотреть вместе, Настройки), the section on screen marked; Lampa's other
  // items leave the remote's path (no .selector) and open from «Все разделы» (the open rail only). On top the mark
  // (with the wordmark when open), at the bottom the profile (the local account's head button).
  var RAIL = ['mxu_search', 'main', 'movie', 'tv', 'cartoon', 'favorite', 'mxu_wt', 'settings', 'mxu_more'];
  var RAIL_NAME = { mxu_search: 'Поиск', favorite: 'Моё', mxu_wt: 'Смотреть вместе', mxu_more: 'Все разделы' };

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

  function profileButton() {
    return document.querySelector('.head .open--localaccount') || document.querySelector('.head .open--profile:not(.hide)');
  }

  var railBusy = false;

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
        if (!it.classList.contains('mxu-rail-off')) {
          it.classList.add('mxu-rail-off');
          it.classList.remove('selector');
          it.classList.remove('focus');
        }
        return;
      }
      it.classList.add('mxu-rail-keep');
      if (it.style.order !== String(n)) it.style.order = String(n);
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
  }

  /** «Все разделы»: Lampa's menu items the rail doesn't show (and the head's notices), in a picker. */
  function railMore() {
    var items = [];
    each(qa('.menu .menu__item.mxu-rail-off'), function (it) {
      if (it.classList.contains('hide')) return;
      var name = ((it.querySelector('.menu__text') || it).textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
      if (name) items.push({ title: name, el: it });
    });
    var bell = document.querySelector('.head .notice--icon');
    if (bell && !bell.classList.contains('hide')) items.push({ title: 'Уведомления', el: bell });
    // opened by the mouse (a computer: the rail under the pointer, not the remote's open menu): back to the page
    var back = pc && !document.body.classList.contains('menu--open') ? 'content' : 'menu';
    Lampa.Select.show({
      title: 'Все разделы',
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
    me.querySelector('.mxu-rail-me__name').textContent = email ? 'Мой профиль' : 'Войти';
    me.querySelector('.mxu-rail-me__sub').textContent = email || 'через Telegram';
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

  /** The TV concept's rail is Lampa's own «always show the left menu»: switched on once; the person can switch it
   *  off again in Lampa's interface settings. */
  function tvRail() {
    if (Lampa.Storage.get('mxu_tv_rail', '')) return;
    Lampa.Storage.set('mxu_tv_rail', '1');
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
  var pcArr = null;      // the pair of row arrows, moved into the row under the pointer
  var pcWheelAt = 0;     // when the wheel last walked a row
  var pcWheelSeen = 0;   // when the wheel last turned (anything)
  var pcOverLate = false; // a pointer-over skipped while the wheel turned
  var pcWheelLast = 0;   // its last event
  var pcWheelSum = 0;    // a touchpad's small steps add up to a notch

  function pcKbd() {
    return document.body.classList.contains('mxu-kbd');
  }

  /** The keyboard or the mouse: the arrow keys bring the remote's white plate back, the mouse takes it away. */
  function pcInput() {
    document.addEventListener('keydown', function (e) {
      if (PC_NAV_KEYS.indexOf(e.keyCode) >= 0 && !pcKbd()) bodyClass('mxu-kbd', true);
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
    document.addEventListener('wheel', safe(pcWheel), { capture: true, passive: false });
    document.addEventListener('contextmenu', safe(pcContext), true);
    document.addEventListener('keydown', safe(pcSlash), true);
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
    if (document.querySelector('body > .modal')) return true;
    try {
      if (Lampa.Player.opened && Lampa.Player.opened()) return true;
    } catch (e) { /* old Lampa */ }
    return false;
  }

  function pcStop(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  /** The wheel. Lampa's own: the left half of the screen walks the rows, the right half the row's cards, a sideways
   *  swipe a row down. Here: up and down walk the rows (a row a notch, the hero first on the main page), sideways (a
   *  touchpad, Shift with the wheel) pages the row under the pointer; search scrolls; a title page scrolls as a web
   *  page does (ftWheelBy). */
  function pcWheel(e) {
    pcMouse(e);
    keyAt = Date.now();
    pcWheelSeen = keyAt;
    if (pcLayer()) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var dx = e.deltaX || 0;
    var dy = e.deltaY || 0;
    if (e.deltaMode === 1) {
      dx *= 40;
      dy *= 40;
    } else if (e.deltaMode === 2) {
      dx *= window.innerWidth * 0.8;
      dy *= window.innerHeight * 0.8;
    }
    if (e.shiftKey && !dx) {
      dx = dy;
      dy = 0;
    }
    var search = document.body.classList.contains('search--open');
    // the desk look's top bar and hover preview (desk.js) float over the page: the wheel there scrolls the page
    var over = desk && !search && t.closest('.mvx-top, .mvx-preview');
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
    if (search) {
      var sc = document.querySelector('.search');
      if (!sc || !sc.Scroll) return;
      pcStop(e);
      sc.Scroll.wheel(Math.max(-400, Math.min(400, dy * 1.5)));
      return;
    }
    if (ft) {
      pcStop(e);
      ftWheelBy(ft, Math.max(-400, Math.min(400, dy)));
      return;
    }
    if (desk) {
      // the desk look: the page glides with the wheel (not a row a notch)
      if (deskWheel(Math.max(-600, Math.min(600, dy)))) pcStop(e);
      return;
    }
    if (!rowsPage()) return;
    pcStop(e);
    var now = Date.now();
    if (now - pcWheelLast > 300) pcWheelSum = 0;
    pcWheelLast = now;
    if (now - pcWheelAt < 240) return;
    pcWheelSum += dy;
    if (Math.abs(pcWheelSum) < 30) return;
    var dir = pcWheelSum > 0 ? 'down' : 'up';
    pcWheelSum = 0;
    pcWheelAt = now;
    if (dir === 'up' && Lampa.Controller.enabled().name === 'mxu_hero') return;
    Lampa.Controller.move(dir);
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
    return null;
  }

  /** Where a row stands: how far it has slid (at), how far it can (max), how wide its window is (page). */
  function pcSpan(r) {
    if (r.ft) {
      var view = r.box.clientWidth - (r.ft.pad || 96) * tvUnit();
      // the cards' own width (the track is as wide as its box: a short row has nothing to page)
      var kids = r.ft.track.children;
      var last = kids.length ? kids[kids.length - 1] : null;
      var wide = last ? last.getBoundingClientRect().right - r.ft.track.getBoundingClientRect().left : 0;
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
    var cards = qa('.card, .mxu-fep, .mxu-fcard, .mxu-fperson', r.box);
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
    pcSlide(r, (n ? n * pitch : s.page * 0.8) * dir);
  }

  function pcArrowsMake() {
    if (pcArr) return pcArr;
    pcArr = { prev: make('div', 'mxu-pc-arr mxu-pc-arr--prev', ICON.prev), next: make('div', 'mxu-pc-arr mxu-pc-arr--next', ICON.next), row: null };
    each([pcArr.prev, pcArr.next], function (b, k) {
      b.setAttribute('aria-hidden', 'true'); // the keys walk the cards themselves
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', safe(function (e) {
        pcStop(e);
        pcPage(k ? 1 : -1);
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
    r.box.appendChild(a.prev);
    r.box.appendChild(a.next);
    pcArrowsState();
  }

  function pcArrowsState() {
    var r = pcArr && pcArr.row;
    if (!r || !document.body.contains(r.box)) return;
    var s = pcSpan(r);
    pcArr.prev.classList.toggle('is-off', s.at <= 2);
    pcArr.next.classList.toggle('is-off', !s.more && s.at >= s.max - 2);
  }

  /** A right click on a card: its menu (Lampa's own right click works only in its «mouse» navigation). */
  function pcContext(e) {
    // a title page's episode or season: its menu (ours, whatever Lampa's navigation is)
    var own = e.target && e.target.closest ? e.target.closest('.mxu-fep.selector, .mxu-ft-season.selector') : null;
    if (own) {
      pcStop(e);
      fire(own, 'hover:long');
      return;
    }
    var card = e.target && e.target.closest ? e.target.closest('.card.selector') : null;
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

  /** Search on a computer: the field takes the keys at once (Lampa marks it, nothing focuses it). */
  function pcSearch() {
    setTimeout(safe(function () {
      var inp = document.querySelector('.search .simple-keyboard-input');
      if (inp && document.body.classList.contains('search--open') && document.activeElement !== inp) inp.focus();
    }), 80);
  }

  /** The hero on a computer: ‹ › around its dots, the dots pick a title. */
  function pcHeroNav(el) {
    var dots = el.querySelector('.mxu-thero__dots');
    if (!dots || el.querySelector('.mxu-thero__nav')) return;
    var nav = make('div', 'mxu-thero__nav');
    var prev = make('div', 'mxu-thero__arrow', ICON.prev);
    var next = make('div', 'mxu-thero__arrow', ICON.next);
    prev.setAttribute('aria-label', 'Предыдущий');
    next.setAttribute('aria-label', 'Следующий');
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
  var dsc = { el: null, target: 0, glide: null, endT: 0, mine: -1, own: false, seen: 0, y: -1, rest: null };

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

  function deskSettings() {
    var glass = deskOpt('mxu_desk_glass', 'true');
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
    else if (a.mvx_cat && a.mvx_cat.s) key = a.mvx_cat.s;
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
      open: safe(function (card) { openCard(card); }),
      play: safe(deskPlay),
      trailer: safe(function (card) { cardThen(card, '.view--trailer', 'У этого тайтла нет трейлера'); }),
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

  /** The bundle: React and Motion in one file next to the fonts (its version is this plugin's). */
  function deskLoad() {
    if (document.getElementById('mxu-desk-js')) return;
    var s = document.createElement('script');
    s.id = 'mxu-desk-js';
    s.async = true;
    s.src = ASSETS + 'desk.js?v=' + encodeURIComponent(String(window.__movixio_ui || '').replace(/\s.*$/, ''));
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
      try { Lampa.Noty.show('Вид сменится после перезагрузки страницы'); } catch (e) { /* old Lampa */ }
      setTimeout(function () { location.reload(); }, 900);
    };
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk', type: 'trigger', 'default': true },
      field: { name: 'Новый вид для ПК', description: 'Верхняя панель, большая афиша, превью при наведении. Выключите, чтобы вернуть меню слева' },
      onChange: reload
    });
    if (!desk) return;
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk_glass', type: 'trigger', 'default': true },
      field: { name: 'Стекло в панелях', description: 'Размытый фон у верхней панели, превью и окон' }
    });
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk_motion', type: 'select', values: { full: 'Полные', soft: 'Мягкие', off: 'Без анимаций' }, 'default': 'full' },
      field: { name: 'Анимации', description: 'Живая афиша, появление превью и карточек' }
    });
    api.addParam({
      component: 'interface',
      param: { name: 'mxu_desk_preview', type: 'select', values: { '0': 'Сразу', '350': 'Через 0,3 с', '700': 'Через 0,7 с', off: 'Выключено' }, 'default': '350' },
      field: { name: 'Превью при наведении', description: 'Карточка с описанием и кнопками, когда курсор задерживается на постере' }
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
    ['menu_always', null], ['card_interfice_poster', null], ['card_interfice_reactions', null]];

  function deskLookParams(comp) {
    each(DESK_LAMPA_LOOK, function (p) {
      if (p[1] !== null && !!Lampa.Storage.field(p[0]) !== p[1]) return;
      var row = comp.querySelector('.settings-param[data-name="' + p[0] + '"]');
      if (row) row.parentNode.removeChild(row);
    });
    // the desk look's own switches first, under their own heading (Lampa puts a plugin's at the end, here under
    // «Быстродействие»)
    var size = comp.querySelector('.settings-param[data-name="interface_size"]');
    var mine = qa('.settings-param[data-name^="mxu_desk"]', comp);
    if (size && mine.length && !comp.querySelector('.mxu-desk-look')) {
      var at = size.nextSibling;
      size.parentNode.insertBefore(make('div', 'settings-param-title mxu-desk-look', '<span>Вид для ПК</span>'), at);
      each(mine, function (row) { size.parentNode.insertBefore(row, at); });
    }
    // a heading with nothing left under it goes too
    each(qa(':scope > .settings-param-title', comp), function (t) {
      var next = t.nextElementSibling;
      while (next && !next.classList.contains('settings-param') && !next.classList.contains('settings-param-title')) next = next.nextElementSibling;
      if (!next || next.classList.contains('settings-param-title')) t.parentNode.removeChild(t);
    });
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
    if (!menu(key) && key === 'main') Lampa.Activity.push({ url: '', title: 'Главная', component: 'main', source: 'tmdb', page: 1 });
  }

  function deskProfile() {
    var btn = profileButton();
    var email = '';
    try {
      email = String(Lampa.Storage.get('account_email', '') || '');
    } catch (e) { /* no account */ }
    return { has: !!btn, signed: loggedIn(), letter: email ? email.charAt(0).toUpperCase() : '', name: email ? 'Мой профиль' : 'Войти', sub: email };
  }

  /** The settings window's ✕: a window on a computer wants a way out for the mouse too (the keys have Esc). */
  function deskCloseBtn(content) {
    if (content.querySelector('.mvx-close')) return;
    var b = make('div', 'mvx-close', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>');
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', 'Закрыть настройки');
    b.setAttribute('title', 'Закрыть (Esc)');
    b.addEventListener('click', safe(function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeLayers();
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
  function deskSecGroup(a, title) {
    if (/^(catalog|filter|timetable|myperson|subscribes|company)$/.test(a)) return 'find';
    if (/^(history|mytorrents|downloads)$/.test(a) || /Загрузк|Торрент|Истори/i.test(title)) return 'mine';
    if (/^(about|console)$/.test(a) || /Обновить|Информац|Консол|Справк|Помощ/i.test(title)) return 'service';
    return 'watch';
  }

  function deskSections() {
    var out = [];
    var seen = {};
    each(qa('.menu .menu__item'), function (it) {
      if (it.classList.contains('hide') || it.classList.contains('hidden') || it.getAttribute('data-mxu-rail')) return;
      var a = it.getAttribute('data-action') || '';
      var title = deskSecTitle(it);
      if (!title || DESK_SEC_SKIP.indexOf(a) >= 0 || /^Вход$|^Скачивание на /.test(title)) return;
      var key = deskSecKey(it);
      if (seen[key]) return;
      seen[key] = true;
      var ico = it.querySelector('.menu__ico');
      out.push({ key: key, action: a, title: title, icon: ico ? ico.innerHTML : '', group: deskSecGroup(a, title) });
    });
    return out;
  }

  function deskOpenSection(key) {
    var found = null;
    each(qa('.menu .menu__item'), function (it) {
      if (!found && deskSecKey(it) === key) found = it;
    });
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
  var DESK_HEAD_SKIP = ['main', 'full', 'actor', 'person', 'player', 'iptv'];

  /** The page's head: { title, cat } (cat: a catalog page's filters) or null where the page has its own. */
  function deskHeadInfo() {
    var a = {};
    try {
      a = Lampa.Activity.active() || {};
    } catch (e) { /* old Lampa */ }
    if (!a.component || DESK_HEAD_SKIP.indexOf(a.component) >= 0) return null;
    var title = String(a.title || '').replace(/\s+-\s+(TMDB|CUB|[A-Z]{2,6})$/, '');
    if (a.component === 'favorite' && a.type === 'history') title = 'История просмотров';
    if (a.component === 'bookmarks') title = 'Моё';
    var back = false;
    try {
      back = Lampa.Activity.all().length > 1;
    } catch (e) { /* old Lampa */ }
    return { title: title, cat: a.mvx_cat || null, component: a.component, back: back };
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
    var body = info && act && (act.querySelector('.activity__body .scroll__body') || deskPlainPage(act));
    if (!body) {
      if (deskHeadEl && !document.body.contains(deskHeadEl)) {
        deskHeadEl = null;
        deskEmit('pagehead', null);
      }
      return;
    }
    var host = body.querySelector(':scope > .mvx-head-host');
    if (!host) {
      host = make('div', 'mvx-head-host');
      body.insertBefore(host, body.firstChild);
      body.classList.add('mvx-head-list');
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

  var DESK_CAT_TITLE = { movie: 'Фильмы', tv: 'Сериалы', cartoon: 'Мультфильмы' };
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
    if (!replace && a.mvx_cat && a.mvx_cat.s === clean.s && a.url === url) {
      deskScrollTo(0);
      return;
    }
    var page = { url: url, title: DESK_CAT_TITLE[clean.s], component: 'category_full', source: 'tmdb', page: 1, mvx_cat: clean };
    if (replace && a.mvx_cat) Lampa.Activity.replace(page, true);
    else Lampa.Activity.push(page);
  }

  function deskBook(card) {
    var on = isBooked(card);
    try {
      if (on) Lampa.Favorite.remove('book', card);
      else Lampa.Favorite.add('book', card);
    } catch (e) { /* favourites off */ }
    on = isBooked(card);
    try { Lampa.Noty.show(on ? 'Добавлено в «Моё»' : 'Убрано из «Моё»'); } catch (e) { /* old Lampa */ }
    return on;
  }

  /** «Смотреть» outside a title's page (the hero, «Продолжить»): its page opens, then what its own «Смотреть» does —
   *  the release a person watches continues, else «Автопоиск» (Modules/AutoSearch) picks one (its window while it
   *  works). Pressing Lampa's button would not do: a jQuery trigger is no DOM event, AutoSearch's capture never sees
   *  it, so Lampa's source list came. Lampa's own «Смотреть» only when AutoSearch is off or can't here. */
  function deskPlay(card) {
    if (!card || card.id == null) return;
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

  /** The hero's titles: the TV hero's (trending today, with their facts), kept an hour. */
  function deskHero(done) {
    if (deskHeroCache && Date.now() - deskHeroCache.t < 36e5) return done(deskHeroCache.d);
    var kept = store('hero_desk', 36e5);
    if (kept && kept.d && kept.d.length) {
      deskHeroCache = { t: kept.t, d: kept.d };
      return done(kept.d);
    }
    loadHero(safe(function (slides) {
      if (slides && slides.length) {
        deskHeroCache = { t: Date.now(), d: slides };
        keep('hero_desk', slides);
      }
      done(slides || []);
    }));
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

  // ---- the page glides with the wheel

  /** The active page's own vertical list (Lampa's Scroll: a transform, no native scroll). */
  function deskScrollEl() {
    var act = activeBody();
    if (!act) return null;
    var list = qa('.activity__body .scroll', act);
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

  /** The wheel: the page glides to where the wheel sends it. The glide itself is a CSS transition of the list's
   *  transform (desk.css, .mvx-glide), so it runs on the compositor: no work per frame here (a glide stepped from
   *  script made the top bar and the hero redraw every frame and the posters re-hover under a resting pointer — the
   *  page stuttered on an ordinary computer). Each notch retargets the running transition from where it is. */
  var DESK_GLIDE_MS = 420;

  function deskWheel(dy) {
    var sc = deskScrollEl();
    if (!sc) return false;
    var from = dsc.glide === sc ? dsc.target : deskPos(sc);
    // the posters glide under a resting pointer: no preview pops up until the mouse itself moves (deskMoved)
    dsc.rest = { x: pcPointer.x, y: pcPointer.y };
    if (deskHover) {
      deskHover = null;
      deskEmit('hover', null);
    }
    deskGlideTo(sc, from + dy, true);
    return true;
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

  function deskScrollTo(y) {
    var sc = deskScrollEl();
    if (sc) deskGlideTo(sc, y);
  }

  /** The list goes to y (px from its top; Lampa keeps it within the list): a glide, or at once with reduced motion or
   *  the animations off. */
  function deskGlideTo(sc, y, wheel) {
    var instant = reducedMotion() || deskSettings().motion === 'off';
    var cur = deskPos(sc);
    // already there (a page's top asked on a page at its top): nothing glides, nothing closes
    if (Math.abs(Math.max(0, y) - cur) < 0.5 && dsc.glide !== sc) {
      dsc.el = sc;
      dsc.target = cur;
      deskScrolled(cur);
      return;
    }
    if (!instant) deskGlideOn(sc, wheel);
    dsc.own = true;
    try {
      sc.Scroll.shift(Math.max(0, y) - cur); // Lampa's position, its transform (the transition is .mvx-glide's)
    } finally {
      dsc.own = false;
    }
    var at = deskPos(sc);
    dsc.el = sc;
    dsc.target = at;
    dsc.mine = at;
    deskScrolled(at);
    var now = Date.now();
    if (instant) {
      deskGlideEnd();
      deskSettle(sc);
      return;
    }
    // posters a screen or two ahead get drawn while it glides (Lampa's layer reads where the list is now); near the
    // end the next rows come now, not only when it stops (Lampa's main page adds a queued row each time its list
    // stops moving: one glide for a whole turn of the wheel left the end reached and the rows still waiting)
    if (now - dsc.seen > 120) {
      dsc.seen = now;
      deskVisible(sc);
      deskMore(sc);
    }
    clearTimeout(dsc.endT);
    dsc.endT = setTimeout(safe(deskGlideEnd), DESK_GLIDE_MS + 60);
  }

  /** A glide starts: the list takes the transition and stops taking the pointer (nothing re-hovers under a resting
   *  pointer while the posters pass under it); an open preview or menu closes. */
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

  /** The glide stopped: posters in view load, Lampa's queued rows come, the next page when near the end. */
  function deskSettle(sc) {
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
      if (!body) deskScrolled(0);
      return;
    }
    if (deskObs) deskObs.disconnect();
    deskObsEl = body;
    var top = safe(function (first) {
      var y = deskPos(sc);
      deskScrolled(y);
      // our own moves (the wheel, a page's top) are not the keys'
      if (dsc.own || dsc.glide || (!first && Math.abs(y - dsc.mine) < 1)) return;
      // the first row took the focus (a page just opened, the keys came down from the hero): what is over it — the hero,
      // the page's name — stays in view (no glide, the keys want it now)
      var over = deskHost && sc.contains(deskHost) ? deskHost : deskHeadEl && sc.contains(deskHeadEl) ? deskHeadEl : null;
      if (over && y > 0 && y <= over.offsetHeight + 80) {
        dsc.own = true;
        try {
          sc.Scroll.shift(-y);
        } finally {
          dsc.own = false;
        }
        deskScrolled(0);
      }
    });
    top(true);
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

  /** The first arrow key after the wheel (or the mouse) moved the page: Lampa's focus stayed on a poster now off
   *  screen, the keys would walk from there and slide the page back to it. The key lands the focus in view instead:
   *  on the poster under the pointer, else the first of the top row in view; the next key walks on from there. */
  function deskLandKey(e) {
    if (e.keyCode < 37 || e.keyCode > 40 || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    var ctrl = (Lampa.Controller.enabled() || {}).name;
    if (ctrl !== 'items_line' && ctrl !== 'content') return;
    if (component() === 'full' || pcLayer()) return;
    var sc = deskScrollEl();
    if (!sc) return;
    var nav = window.Navigator;
    var cur = nav && typeof nav.getFocusedElement === 'function' ? nav.getFocusedElement() : null;
    if (cur && sc.contains(cur) && deskInView(cur)) return;
    var to = deskLandTarget(sc);
    if (!to || !deskLandOn(to)) return;
    e.preventDefault();
    e.stopPropagation();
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

  function deskLandTarget(sc) {
    var under = pcPointer.x >= 0 ? document.elementFromPoint(pcPointer.x, pcPointer.y) : null;
    var card = under && under.closest ? under.closest('.card.selector') : null;
    if (card && sc.contains(card) && deskInView(card)) return card;
    var best = null;
    var bestTop = 0;
    var bestLeft = 0;
    each(qa('.card.selector', sc), function (c) {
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
    var line = el.closest('.items-line');
    var act = Lampa.Activity.active();
    var comp = act && act.activity ? act.activity.component : null;
    var items = comp && comp.items && comp.items.length ? comp.items : [];
    if (line) {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var html = null;
        try {
          html = it && typeof it.render === 'function' ? it.render(true) : null;
        } catch (er) {
          html = null;
        }
        if (html && html.jquery) html = html[0];
        if (html === line && typeof it.toggle === 'function') {
          it.last = el;
          it.toggle();
          return true;
        }
      }
      return false;
    }
    if ((Lampa.Controller.enabled() || {}).name !== 'content') return false;
    // the posters the glide brought in (the next pages come while it glides) are not yet in Lampa's list of the keys:
    // it would not focus them
    var sc = deskScrollEl();
    if (typeof Lampa.Controller.collectionSet === 'function') Lampa.Controller.collectionSet(sc);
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

  function deskStart() {
    deskBridge();
    deskClasses();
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
        if (deskHover) {
          deskHover = null;
          deskEmit('hover', null);
        }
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
        if (name === 'menu' && prevName === 'select' && selFrom && selFrom !== 'menu') {
          var to = selFrom === 'mvx_top' || selFrom === 'mvx_head' || PAGE_CTRL.indexOf(selFrom) >= 0 ? selFrom : 'content';
          setTimeout(safe(function () {
            if (Lampa.Controller.enabled().name === 'menu') Lampa.Controller.toggle(to);
          }), 0);
        }
        prevName = name;
      }));
    } catch (e) { /* old Lampa */ }
    safe(deskHeadWatch)();
    deskLoad();
  }

  /** Each scan on a computer's desk look: the hero's host, the page's head, the page's scroll watched, the top bar's
   *  section. */
  function deskScan() {
    deskHeroHost();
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

  /** A CUB section («Аниме», «Каталог» with CUB as the source): when CUB is silent the page is TMDB's, not a spinner. */
  function secCategory() {
    var api = Lampa.Api;
    if (!api || typeof api.category !== 'function' || api.category.mxu) return;
    var orig = api.category;
    api.category = function (params, ok, fail) {
      if (!params || params.source !== 'cub') return orig.apply(api, arguments);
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
      { title: 'Сейчас смотрят', url: 'discover/tv?' + ja + '&air_date.gte=' + secDay(45) + '&air_date.lte=' + secDay(0) + '&sort_by=popularity.desc' },
      { title: 'Новые сериалы', url: 'discover/tv?' + ja + '&first_air_date.gte=' + secDay(200) + '&first_air_date.lte=' + secDay(0) + '&sort_by=popularity.desc' },
      { title: 'С высоким рейтингом', url: 'discover/tv?' + ja + '&vote_count.gte=500&sort_by=vote_average.desc' },
      { title: 'Полнометражные', url: 'discover/movie?' + ja + '&sort_by=popularity.desc' },
      { title: 'Лучшие фильмы', url: 'discover/movie?' + ja + '&vote_count.gte=500&sort_by=vote_average.desc' }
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
    var T = Lampa.Template;
    if (!T || typeof T.add !== 'function' || typeof T.string !== 'function') return;
    T.add('feed_head', '<div class="feed-head hide"><div class="feed-head__title"></div><div class="feed-head__info"></div></div>');
    T.add('console', T.string('console').replace(/<div class="console__button selector" data-action="send">[^<]*<\/div>/, ''));
    // "1.0.0+5878411.202612221735" -> "22.12.2026 (5878411)"
    var ver = String(window.__movixio_ui || '').replace(/^.*\+(\w+)\.(\d{4})(\d\d)(\d\d).*$/, '$4.$3.$2 ($1)');
    T.add('about', '<div class="about mxu-about">' +
      '<img class="mxu-about__logo" src="' + ASSETS + 'wordmark.png" alt="Movixio" width="192" height="40">' +
      '<p>Фильмы, сериалы и аниме в одном месте: поиск, просмотр, загрузки и продолжение с того же места на любом устройстве.</p>' +
      '<div class="about__contacts">' +
        '<div><small>Сборка Movixio</small><br><span>' + (ver || '—') + '</span></div>' +
        '<div><small>Основа: Lampa</small><br><span class="version_app"></span></div>' +
        '<div class="hide platform_android"><small>Приложение для Android</small><br><span class="version_android"></span></div>' +
      '</div>' +
      '<div class="mxu-about__rules">' +
        '<h3>Правила</h3>' +
        '<p>Movixio ищет видео в сторонних источниках и показывает то, что они отдают. Своих фильмов и сериалов у сервиса нет, материалы источников он не выбирает и не проверяет.</p>' +
        '<p>Что искать и смотреть, решаете вы. Соблюдайте законы своей страны и смотрите только то, на что у вас есть право.</p>' +
        '<p>Описания, постеры и оценки берутся из TMDB. Movixio использует TMDB API, но не одобрен и не сертифицирован TMDB.</p>' +
      '</div></div>');
    if (!desk) return;
    // a computer's feed: tiles with a wide picture, the same for a trailer, an episode and a film
    var item = '<div class="feed-item layer--visible">' +
      '<div class="feed-item__image-box"><img class="feed-item__image-img" alt=""></div>' +
      '<div class="feed-item__label"></div>' +
      '<div class="feed-item__poster-box hide"><img class="feed-item__poster-img" alt=""></div>' +
      '<div class="feed-item__body"><div class="feed-item__title"></div><div class="feed-item__info"></div>' +
      '<div class="feed-item__descr"></div><div class="feed-item__tags"></div><div class="feed-item__buttons"></div></div></div>';
    T.add('feed_item', item);
    T.add('feed_episode', item);
    // the whole tile opens what its button does
    document.addEventListener('click', safe(function (e) {
      var tile = e.target && e.target.closest && e.target.closest('.activity--active .feed-item');
      var btn = tile && !e.target.closest('.selector') && tile.querySelector('.feed-item__buttons .selector');
      if (btn) fire(btn, 'hover:enter');
    }));
  }

  // ------------------------------------------------------------------ start

  function start() {
    tvBox = isTv();
    pc = !tvBox && PC_UA && !document.body.classList.contains('true--mobile');
    desk = pc && deskWanted();
    tv = tvBox || pc;
    phone = !tv && document.body.classList.contains('true--mobile');
    bodyClass('mxu', true);
    bodyClass('mxu-tv', tv);
    bodyClass('mxu-pc', pc);
    bodyClass('mxu-desk', desk);
    bodyClass('mxu-phone', phone);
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
        window.addEventListener('resize', safe(ftResize));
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
      document.addEventListener('hover:long', safe(onContinueLong), true);
      try {
        Lampa.Settings.listener.follow('open', safe(onTvSettings));
      } catch (e) { /* old Lampa */ }
      document.addEventListener('hover:focus', safe(onTvsHint), true);
      safe(patchSelect)();
      safe(tvControllers)();
      safe(tvSettings)();
      safe(tvLines)();
      try {
        Lampa.Search.listener.follow('sources', safe(function (e) { tvSources = e && e.sources; }));
        Lampa.Search.listener.follow('open', safe(onTvSearch));
        Lampa.Search.listener.follow('close', safe(offTvSearch));
      } catch (e) { /* old Lampa */ }
    }
    headerLogo();
    safe(tabIcon)();
    safe(personApi)();
    safe(secReleases)();
    safe(secCategory)();
    safe(secTemplates)();
    safe(watchCheck)();
    safe(hideWatchedApi)();
    safe(hideWatchedParam)();
    headHeight();
    window.addEventListener('resize', safe(headHeight));
    document.addEventListener('scroll', safe(onScroll), true);
    document.addEventListener('error', safe(noPicture), true);
    document.addEventListener('load', safe(noPicture), true);

    try { Lampa.Listener.follow('activity', safe(function () { setTimeout(safe(updatePage), 0); })); } catch (e) { /* old Lampa */ }
    try { Lampa.Listener.follow('full', safe(fullPage)); } catch (e) { /* old Lampa */ }
    if (phone) {
      // Lampa redraws the title's picture blurred, at one dot per CSS pixel: ours stays sharp
      if (window.lampa_settings) window.lampa_settings.blur_poster = false;
      try { Lampa.Settings.listener.follow('open', safe(onSettings)); } catch (e) { /* old Lampa */ }
      safe(patchSelect)();
      document.addEventListener('click', safe(onTabCapture), true);
      // the param a finger is on: the picker it opens is titled with its name
      each(['pointerdown', 'touchstart'], function (type) {
        document.addEventListener(type, safe(rememberParam), { capture: true, passive: true });
      });
    }

    var target = document.querySelector('.activitys') || document.body;
    try {
      new MutationObserver(queueScan).observe(target, { childList: true, subtree: true });
      new MutationObserver(queueScan).observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) {
      setInterval(safe(scan), 1000);
    }
    updatePage();
  }

  addStyle();
  addTopRow();
  if (window.appready) safe(start)();
  else {
    try {
      Lampa.Listener.follow('app', function (e) {
        if (e.type === 'ready') safe(start)();
      });
    } catch (e) {
      setTimeout(safe(start), 3000);
    }
  }
})();
