/* «Автопоиск» (Modules/AutoSearch): «Смотреть» включает лучшую раздачу сама.
 *
 *  - A card page opens: after a short look (PREFETCH_DELAY) the server is asked to find and check a release for it
 *    (/autosearch/prepare). The search and the TorrServer check (metadata, files, peers) run there while the person
 *    reads the page; no video is loaded. A chip on «Смотреть» says when it is ready («1080p»).
 *  - «Смотреть»: that release opens through Lampa's own torrent path (TorrServer, its loading window, preload, the
 *    player, the timeline and history stay Lampa's) and the file is pressed for the person. Not ready yet: a wait
 *    window with the server's steps. Nothing usable: Lampa's own source list, as before.
 *  - Holding «Смотреть» (long press, right click, OK held): the old manual way, Lampa's source list.
 *  - In the player the quality menu gets the other checked releases («2160p HDR · Дубляж · 18 ГБ», «720p …»): a pick
 *    adds that release to TorrServer and switches the video at the same second. Series: the same episode, and the
 *    next episodes come from the release picked. The pick is remembered for the title (its quality goes first next
 *    time; TimeCode's resume follows it), and a release auto-search played gets the menu when resumed too.
 *  - A release that does not open: the server is told (/autosearch/fail) and the next one plays, three at most.
 *  - The voice: gst.js's «Выберите аудиодорожку» (a file with several voices) is answered by the setting, unseen; a
 *    quality picked in the player opens with that voice too (the server's ffprobe names the tracks). The player's
 *    «Дорожки» change it. After a choice by hand the person is asked, as before.
 *  - «Назад» in the player: the card (Lampa's file list behind the player was never seen, it is closed too).
 *  - The player's «Серии» (tools/player-ui) list every season and episode of the series, not just the release's files
 *    («Автопоиск в списке серий», on by default): an episode the playing release lacks closes the player and plays
 *    the way «Смотреть» does for it (fromPlayer).
 *  - Settings → «Автопоиск»: off = everything opens the old way; which voice to look for first; the full list.
 *
 * ES5; every step is guarded: a failure here must never stop Lampa. */
(function () {
  'use strict';

  if (window.mx_auto || !window.Lampa) return;

  var HOST = '{localhost}';
  var TOKEN = '{token}';
  var VERSION = '1.0.0';

  var PREFETCH_DELAY = 1200; // the card must stay open this long before the server is asked (flipping cards costs nothing)
  var CARD_POLL = [1000, 1500, 2000, 3000, 4000]; // the asks while the card page waits for «ready»
  var CARD_POLL_FOR = 60000;
  var WAIT_POLL = 700; // the asks while the person waits in the window
  var WAIT_MAX = 50000;
  var FRESH = 150000; // a view older than this is asked again before it is used
  var PICK_TTL = 150000; // the file is pressed only within this window after «Смотреть»
  var PLAYER_POLL = 4000; // the quality menu fills while the server checks the other releases
  var PLAYER_POLL_FOR = 240000;
  var LONG_GUARD = 1200; // the click that ends a long press is not a press
  var MANUAL_HOLD = 300000; // after a choice by hand gst.js's «Выберите аудиодорожку» is the person's again this long
  var VOICE_FOR = 180000; // the file auto-search pressed: gst.js asks for its voice within this window
  var TIER_STORE = 'mx_auto_tier';
  var TIER_MAX = 200;

  var page = null; // the card page: { card, ep, key, view, viewAt, timer, n, at, waiter }
  var run = null; // the start in progress: { token, card, key, stream, ep, until, retries, started, failed }
  var session = null; // what the player plays: { card, key, ep, view, hash, entries, base, timer, until, list }
  var waiting = null; // the wait window: { token, card, btn, began }
  var listItems = {};
  var listHash = '';
  var longAt = 0;
  var manualAt = 0; // when the person last chose by hand
  var voiceKind = null; // the voice of the release pressed for the person: { kind: «Двухголосый», until }

  // ------------------------------------------------------------------ small things

  // The viewer's language: tools/i18n/i18n.js, on our page before any plugin. A Lampa without it reads the Russian text.
  function T(s, v) {
    if (window.MxT) return window.MxT.T(s, v);
    s = s.split('##')[0];
    for (var k in v) s = s.split('{' + k + '}').join(v[k]);
    return s;
  }

  function Tn(n, s) {
    if (window.MxT) return window.MxT.Tn(n, s);
    var a = n % 10, b = n % 100;
    return T(s.split('|')[a === 1 && b !== 11 ? 0 : a > 1 && a < 5 && (b < 12 || b > 14) ? 1 : 2], { n: n });
  }

  function N(s) { return s; } // a text kept in a list: only marked here, T() reads it where it is shown

  function num(n) {
    return window.MxT ? window.MxT.num(n) : String(n).replace('.', ',');
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        log('error', e && e.message);
      }
    };
  }

  function log() {
    try {
      var a = ['AutoSearch'];
      for (var i = 0; i < arguments.length; i++) a.push(arguments[i]);
      console.log.apply(console, a);
    } catch (e) { /* no console */ }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function each(list, fn) {
    for (var i = 0; list && i < list.length; i++) if (fn(list[i], i) === false) return;
  }

  function first(list, fn) {
    for (var i = 0; list && i < list.length; i++) if (fn(list[i], i)) return list[i];
    return null;
  }

  function host() {
    if (HOST && HOST.charAt(0) !== '{') return HOST.replace(/\/+$/, '');
    return location.protocol + '//' + location.host;
  }

  /** The account the server knows the person by (the same parameters the other plugins of this server send). */
  function account(url) {
    url = String(url);
    try {
      var email = Lampa.Storage.get('account_email', '');
      if (email && url.indexOf('account_email=') < 0) url = Lampa.Utils.addUrlComponent(url, 'account_email=' + encodeURIComponent(email));
      var uid = Lampa.Storage.get('lampac_unic_id', '');
      if (uid && url.indexOf('uid=') < 0) url = Lampa.Utils.addUrlComponent(url, 'uid=' + encodeURIComponent(uid));
    } catch (e) { /* no storage */ }
    if (TOKEN && TOKEN.charAt(0) !== '{' && url.indexOf('token=') < 0) url = Lampa.Utils.addUrlComponent(url, 'token=' + encodeURIComponent(TOKEN));
    return url;
  }

  function api(method, params, ok, fail, timeout) {
    var q = [];
    for (var k in params) {
      if (params[k] === undefined || params[k] === null || params[k] === '') continue;
      q.push(k + '=' + encodeURIComponent(params[k]));
    }
    var url = host() + '/autosearch/' + method + (q.length ? '?' + q.join('&') : '');
    var net = new Lampa.Reguest();
    net.timeout(timeout || 15000);
    net.silent(account(url), safe(function (json) {
      if (ok) ok(json && typeof json === 'object' ? json : null);
    }), safe(function () {
      if (fail) fail();
    }));
    return net;
  }

  // ------------------------------------------------------------------ settings

  function on() {
    var v = Lampa.Storage.get('mx_auto_on', 'true');
    return !(v === false || v === 'false');
  }

  function voice() {
    var v = String(Lampa.Storage.get('mx_auto_voice', 'rus') || 'rus');
    return v === 'orig' || v === 'any' ? v : 'rus';
  }

  function settings() {
    var sapi = Lampa.SettingsApi;
    if (!sapi || typeof sapi.addParam !== 'function') return;
    if (typeof sapi.addComponent === 'function') {
      sapi.addComponent({
        component: 'mx_auto',
        name: T('Автопоиск'),
        icon: '<svg viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.3"/><path d="m20.5 20.5-4.2-4.2"/><path d="m9.4 8.2 4.3 2.8-4.3 2.8z" fill="currentColor"/></svg>'
      });
    }
    var component = typeof sapi.addComponent === 'function' ? 'mx_auto' : 'player';
    sapi.addParam({
      component: component,
      param: { name: 'mx_auto_on', type: 'trigger', 'default': true },
      field: {
        name: T('Автопоиск видео'),
        description: T('«Смотреть» сразу включает лучшую раздачу, качество меняется в плеере. Удерживайте «Смотреть», чтобы выбрать раздачу вручную. Выключено — всё как раньше.')
      },
      onChange: safe(function () {
        stopPage();
        renderChip();
      })
    });
    sapi.addParam({
      component: component,
      param: { name: 'mx_auto_voice', type: 'select', values: { rus: T('Русская'), orig: T('Оригинальная'), any: T('Любая') }, 'default': 'rus' },
      field: { name: T('Озвучка'), description: T('Какую озвучку автопоиск ищет в первую очередь') }
    });
    sapi.addParam({
      component: component,
      param: { name: 'mx_auto_episodes', type: 'trigger', 'default': true },
      field: {
        name: T('Автопоиск в списке серий'),
        description: T('В плеере в «Сериях» — все сезоны и серии. Серию, которой нет в текущей раздаче, автопоиск найдёт и включит сам. Выключено — только серии текущей раздачи.')
      }
    });
  }

  function episodesOn() {
    var v = Lampa.Storage.get('mx_auto_episodes', 'true');
    return !(v === false || v === 'false');
  }

  // ------------------------------------------------------------------ the card

  function isSerial(card) {
    return !!(card && (card.name || card.original_name || card.number_of_seasons || card.first_air_date));
  }

  function cardKey(card) {
    return card && card.id ? card.id + '_' + (isSerial(card) ? 'tv' : 'movie') : '';
  }

  function titleOf(card) {
    return (card && (card.title || card.name)) || '';
  }

  function originalOf(card) {
    return (card && (card.original_title || card.original_name)) || '';
  }

  function yearOf(card) {
    var d = String((isSerial(card) ? card.first_air_date : card.release_date) || card.release_date || card.first_air_date || '');
    var y = parseInt(d.slice(0, 4), 10);
    return y > 1880 ? y : 0;
  }

  function runtimeOf(card) {
    var r = card.runtime || (card.episode_run_time && card.episode_run_time[0]) || 0;
    return parseInt(r, 10) || 0;
  }

  function posterOf(card) {
    if (card.img && /^https?:/.test(card.img)) return card.img;
    try {
      if (card.poster_path) return Lampa.Api.img(card.poster_path, 'w300');
    } catch (e) { /* no api */ }
    return '';
  }

  function activeCard() {
    try {
      var a = Lampa.Activity.active();
      return (a && (a.movie || a.card)) || null;
    } catch (e) {
      return null;
    }
  }

  /** The id the server accepts (TMDB / CUB cards); other sources keep Lampa's own way. */
  function searchable(card) {
    return !!(card && /^\d{1,12}$/.test(String(card.id)) && (titleOf(card) || originalOf(card)));
  }

  /** Where auto mode applies: it is on, the card's page offers torrents, TorrServer is set up. */
  /** Torrents are on: Lampa may use them, its tracker search is on, a TorrServer is set. */
  function canTorrent() {
    try {
      if (window.lampa_settings && window.lampa_settings.torrents_use === false) return false;
      if (Lampa.Storage.field && Lampa.Storage.field('parser_use') === false) return false;
      return !!(Lampa.Torserver && Lampa.Torserver.url());
    } catch (e) {
      return false;
    }
  }

  function usable(card) {
    if (!on() || !searchable(card) || !canTorrent()) return false;
    var root = document.querySelector('.activity--active');
    if (!root) return false;
    if (root.querySelector('.button--kinopoisk')) return false;
    var tor = root.querySelector('.view--torrent');
    return !!tor && !tor.classList.contains('hide');
  }

  /** movixio-ui keeps the release a person watches: that one continues (src/watch.js presses the file). */
  function remembered(card) {
    try {
      var w = window.mx_watch;
      var core = window.MxWatchCore;
      if (!w || !core || typeof w.get !== 'function') return false;
      var r = w.get(card);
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

  // ------------------------------------------------------------------ which episode

  function episodeView(card, s, e) {
    try {
      return Lampa.Timeline.watchedEpisode(card, s, e, true) || null;
    } catch (x) {
      return null;
    }
  }

  function seasonsOf(card) {
    var out = [];
    each(card.seasons, function (x) {
      var n = parseInt(x && x.season_number, 10);
      var c = parseInt(x && x.episode_count, 10);
      if (n > 0) out.push({ s: n, count: c > 0 ? c : 0 });
    });
    if (!out.length) for (var i = 1; i <= Math.min(parseInt(card.number_of_seasons, 10) || 1, 60); i++) out.push({ s: i, count: 0 });
    out.sort(function (a, b) {
      return a.s - b.s;
    });
    return out;
  }

  function aired(card, s, e) {
    var last = card.last_episode_to_air;
    if (!last || !last.season_number) return true;
    return s < last.season_number || (s === last.season_number && e <= last.episode_number);
  }

  /** The episode to get ready: the one being watched (under 90%), else the one after the last watched, else 1×1. */
  function nextEpisode(card) {
    var seasons = seasonsOf(card);
    var latest = null;
    var budget = 600;
    each(seasons, function (se) {
      var count = se.count || 30;
      for (var e = 1; e <= count && budget > 0; e++, budget--) {
        var v = episodeView(card, se.s, e);
        if (!v || !(v.percent > 0 || v.time > 0)) continue;
        var at = v.updated || 0;
        if (!latest || at > latest.at || (at === latest.at && (se.s > latest.s || (se.s === latest.s && e > latest.e)))) {
          latest = { s: se.s, e: e, at: at, percent: v.percent || 0, count: se.count };
        }
      }
    });
    if (!latest) return { s: seasons.length ? seasons[0].s : 1, e: 1 };
    if (latest.percent < 90) return { s: latest.s, e: latest.e };
    var next = latest.count && latest.e >= latest.count ? null : { s: latest.s, e: latest.e + 1 };
    if (!next) {
      var after = first(seasons, function (x) {
        return x.s > latest.s;
      });
      next = after ? { s: after.s, e: 1 } : null;
    }
    return next && aired(card, next.s, next.e) ? next : { s: latest.s, e: latest.e };
  }

  // ------------------------------------------------------------------ the remembered quality of a title

  function tiers() {
    try {
      var all = Lampa.Storage.get(TIER_STORE, '{}');
      if (typeof all === 'string') all = JSON.parse(all || '{}');
      return all && typeof all === 'object' ? all : {};
    } catch (e) {
      return {};
    }
  }

  function tierOf(card) {
    var t = tiers()[cardKey(card)];
    return t && t.t ? t.t : '';
  }

  function keepTier(card, tier) {
    if (tier) remember(card, { t: tier });
  }

  /** The releases auto-search played for a title (the last first): resuming one of them gets the quality menu too. */
  function keepRelease(card, hash) {
    if (!hash) return;
    var was = tiers()[cardKey(card)];
    var hs = [hash];
    each(was && was.hs, function (h) {
      if (h !== hash && hs.length < 6) hs.push(h);
    });
    remember(card, { hs: hs });
  }

  function ours(card, hash) {
    var it = tiers()[cardKey(card)];
    return !!(hash && it && it.hs && it.hs.indexOf(hash) >= 0);
  }

  function remember(card, put) {
    var key = cardKey(card);
    if (!key) return;
    var all = tiers();
    var it = all[key] && typeof all[key] === 'object' ? all[key] : {};
    for (var k in put) it[k] = put[k];
    it.u = Date.now();
    all[key] = it;
    var keys = Object.keys(all);
    if (keys.length > TIER_MAX) {
      keys.sort(function (a, b) {
        return ((all[b] && all[b].u) || 0) - ((all[a] && all[a].u) || 0);
      });
      for (var i = TIER_MAX; i < keys.length; i++) delete all[keys[i]];
    }
    Lampa.Storage.set(TIER_STORE, all);
  }

  // ------------------------------------------------------------------ the server

  function prepare(card, ep, ladder, done) {
    var serial = isSerial(card);
    return api('prepare', {
      id: card.id,
      type: serial ? 'tv' : 'movie',
      title: titleOf(card),
      original_title: originalOf(card),
      year: yearOf(card) || '',
      s: serial && ep ? ep.s : '',
      e: serial && ep ? ep.e : '',
      runtime: runtimeOf(card) || '',
      lang: card.original_language || '',
      voice: voice(),
      tier: tierOf(card),
      poster: posterOf(card),
      ladder: ladder ? 1 : ''
    }, done, function () {
      done(null);
    });
  }

  function working(v) {
    return !!v && (v.state === 'search' || v.state === 'probe');
  }

  function ready(v) {
    return !!v && v.state === 'ready' && !!v.pick && !!v.pick.magnet;
  }

  // ------------------------------------------------------------------ the card page

  function newPage(card) {
    return { card: card, ep: null, key: '', view: null, viewAt: 0, timer: 0, n: 0, at: Date.now(), waiter: null, asked: false };
  }

  function stopPage() {
    if (page && page.timer) clearTimeout(page.timer);
    if (page) page.timer = 0;
  }

  function onFull(e) {
    if (!e || e.type !== 'complite') return;
    var card = (e.data && e.data.movie) || null;
    // a press on this card already waits for its release (pressed before Lampa called the page complete): keep it
    if (page && card && page.card.id === card.id && page.waiter) return;
    stopPage();
    page = card && card.id ? newPage(card) : null;
    if (!page) return;
    var p = page;
    p.timer = setTimeout(safe(function () {
      p.timer = 0;
      if (page !== p || !usable(p.card) || remembered(p.card)) return;
      if (isSerial(p.card)) p.ep = nextEpisode(p.card);
      ask(p, false);
    }), PREFETCH_DELAY);
  }

  /** prepare (starts or joins the server's job), then the asks until it is ready (or the page goes). */
  function ask(p, ladder) {
    p.asked = true;
    prepare(p.card, p.ep, ladder, function (v) {
      if (page !== p) return;
      take(p, v);
      if (!v) return;
      follow(p);
    });
  }

  function follow(p) {
    if (p.timer) clearTimeout(p.timer);
    p.timer = 0;
    if (page !== p || !working(p.view)) return;
    var long = Date.now() - p.at > CARD_POLL_FOR;
    if (long && !p.waiter) return;
    var delay = p.waiter ? WAIT_POLL : CARD_POLL[Math.min(p.n, CARD_POLL.length - 1)];
    p.n++;
    p.timer = setTimeout(safe(function () {
      p.timer = 0;
      if (page !== p) return;
      api('state', { key: p.key, e: p.ep ? p.ep.e : '', tier: tierOf(p.card) }, function (v) {
        if (page !== p) return;
        if (v && v.state === 'none') return ask(p, !!p.waiter); // the server forgot it: ask again
        take(p, v);
        follow(p);
      }, function () {
        if (page === p) follow(p);
      }, 8000);
    }), delay);
  }

  function take(p, v) {
    if (!v || !v.state) {
      p.view = { state: 'error', step: T('Сервер автопоиска не ответил') };
    } else {
      if (v.key) p.key = v.key;
      p.view = v;
    }
    p.viewAt = Date.now();
    renderChip();
    if (p.waiter) p.waiter(p.view);
  }

  function playButton() {
    return document.querySelector('.activity--active .full-start-new__buttons .button--play') ||
      document.querySelector('.activity--active .button--play');
  }

  function chipText(s) {
    if (!s) return '';
    if (s.tier === '2160hdr') return /dolby/i.test(s.label) ? '4K DV' : '4K HDR';
    if (s.tier === '2160') return '4K';
    return s.label || '';
  }

  /** «1080p» with a green dot on «Смотреть» when the release is ready; a quiet pulse while the server works. */
  function renderChip() {
    var btn = playButton();
    if (!btn) return;
    var chip = btn.querySelector('.mxa-chip');
    var card = activeCard();
    var v = page && card && page.card.id === card.id && on() ? page.view : null;
    var state = ready(v) ? 'ready' : working(v) ? 'work' : '';
    if (!state) {
      if (chip) chip.parentNode.removeChild(chip);
      return;
    }
    if (!chip) {
      chip = document.createElement('span');
      chip.className = 'mxa-chip';
      btn.appendChild(chip);
    }
    chip.setAttribute('data-state', state);
    chip.textContent = state === 'ready' ? chipText(v.pick) : '';
    chip.setAttribute('aria-label', state === 'ready' ? T('Готово: {label}', { label: v.pick.label }) : T('Автопоиск ищет раздачу'));
  }

  // ------------------------------------------------------------------ «Смотреть»

  function playTarget(e) {
    var t = e && e.target;
    if (!t || !t.classList || !t.classList.contains('button--play')) return null;
    if (t.classList.contains('button--kinopoisk') || t.classList.contains('hide')) return null;
    if (!t.closest || !t.closest('.activity--active')) return null;
    return t;
  }

  function swallow(e) {
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
  }

  function onEnterCapture(e) {
    var btn = playTarget(e);
    if (!btn) return;
    if (Date.now() - longAt < LONG_GUARD) return swallow(e); // the click that ends a long press
    var card = activeCard();
    if (!card || !usable(card)) return; // Lampa's own «Смотреть»
    if (remembered(card)) {
      swallow(e);
      return window.mx_watch.start(card);
    }
    swallow(e);
    play(card, btn, null);
  }

  function onLongCapture(e) {
    var btn = playTarget(e);
    if (!btn) return;
    var card = activeCard();
    if (!card || !usable(card)) return;
    swallow(e);
    longAt = Date.now();
    manual(btn, '');
  }

  /** Lampa's own «Смотреть»: the source list, nothing pressed for the person. jQuery's trigger runs Lampa's handler
   *  without a DOM event, so the capture above does not see it. */
  function manual(btn, note) {
    btn = btn || playButton();
    manualAt = Date.now();
    voiceKind = null;
    if (note) Lampa.Noty.show(note);
    if (btn) $(btn).trigger('hover:enter');
  }

  function sameEpisode(a, b) {
    return !a || !b || (a.s === b.s && a.e === b.e);
  }

  /** The view's release is the one to open: a film's, or a series' with the episode asked. */
  function fits(v, ep) {
    if (!ready(v)) return false;
    if (!ep) return true;
    var f = v.pick.file;
    return !!f && f.s === ep.s && f.e === ep.e;
  }

  /** «Смотреть» (or an episode chosen on the page): the ready release at once, else the wait window. */
  function play(card, btn, ep) {
    if (run && run.card.id === card.id && Date.now() < run.until && !run.failed) return; // a second press while it opens
    var p = page && page.card && page.card.id === card.id ? page : null;
    if (!p) {
      stopPage();
      p = page = newPage(card);
    }
    // the episode asked for wins, also before the page chose its own (sameEpisode takes «none» for any)
    if (ep && (!p.ep || !sameEpisode(p.ep, ep))) {
      p.view = null;
      p.ep = ep;
    }
    if (isSerial(card) && !p.ep) p.ep = nextEpisode(card);
    var v = p.view && Date.now() - p.viewAt < FRESH ? p.view : null;
    if (fits(v, isSerial(card) ? p.ep : null)) return launch(card, p, v, v.pick, 0);
    wait(card, p, btn);
  }

  // ------------------------------------------------------------------ the wait window

  function epText(ep) {
    return ep ? T('{s} сезон, {e} серия', ep) : '';
  }

  function waitHtml(kicker, card, ep, detail) {
    return '<div class="mxa-wait">' +
      '<div class="mxa-wait__kicker">' + esc(kicker) + '</div>' +
      '<div class="mxa-wait__title">' + esc(titleOf(card)) + '</div>' +
      (ep ? '<div class="mxa-wait__ep">' + esc(epText(ep)) + '</div>' : '') +
      '<div class="mxa-wait__detail">' + esc(detail || '') + '</div>' +
      '<div class="mxa-wait__bar"><span></span></div>' +
      '<div class="mxa-wait__status"></div>' +
      '<div class="mxa-wait__hint">' + esc(hint()) + '</div>' +
      '</div>';
  }

  /** How Lampa makes a long press here (Controller.bindEvents): a finger holds, a mouse right-clicks, a remote holds OK. */
  function hint() {
    var how = 'remote';
    try {
      if (Lampa.Utils && typeof Lampa.Utils.isTouchDevice === 'function' && Lampa.Utils.isTouchDevice()) how = 'touch';
      else if (Lampa.Storage.field('navigation_type') === 'mouse') how = 'mouse';
    } catch (e) { /* the remote's words */ }
    if (how === 'touch') return T('Удерживайте «Смотреть» — выбрать раздачу вручную');
    if (how === 'mouse') return T('Правый клик по «Смотреть» — выбрать раздачу вручную');
    return T('Назад — отменить · удерживайте ОК на «Смотреть» — выбрать вручную');
  }

  // The server says what it is doing in Russian: one search serves viewers of every language. Its sentences are put into
  // the viewer's here (Engine/Planner.cs); one we do not know is shown as it came.
  var STEPS = [N('Ищем раздачи'), N('Ищем другую раздачу'), N('Автопоиск не удался'), N('Подходящих раздач нет'), N('Раздач не нашлось'),
    N('Раздачи не отвечают'), N('Готово'), N('Серии нет в найденных раздачах'), N('Слишком часто'), N('Нет карточки'), N('Нет названия')];

  function serverText(s) {
    var m;
    if (!s || STEPS.indexOf(s) >= 0) return T(s || '');
    if ((m = /^Нашли (\d+) \S+ · проверяем лучшую$/.exec(s))) {
      return Tn(+m[1], 'Нашли {n} раздачу · проверяем лучшую|Нашли {n} раздачи · проверяем лучшую|Нашли {n} раздач · проверяем лучшую');
    }
    if ((m = /^Ищем (\d+) серию$/.exec(s))) return T('Ищем {e} серию', { e: m[1] });
    if ((m = /^Проверяем (.+?)(?: · (\d+) сид\S*)?$/.exec(s))) {
      return T('Проверяем {label}', { label: m[1] }) + (m[2] ? ' · ' + seedersText(+m[2]) : '');
    }
    return s;
  }

  function seedersText(n) {
    return Tn(n, '{n} сид|{n} сида|{n} сидов');
  }

  // a release's voice, as the server names it (Engine/Ranker.cs)
  var VOICES = [N('Дубляж'), N('Многоголосый'), N('Двухголосый'), N('Авторский'), N('Оригинал'), N('Украинский')];

  function voiceText(s) {
    return VOICES.indexOf(s) >= 0 ? T(s) : s;
  }

  /** The server's line about a release («Дубляж · 18 ГБ») in the viewer's words. */
  function noteText(s) {
    return String(s || '').split(' · ').map(function (part) {
      var m = /^([\d,]+) (ГБ|МБ)$/.exec(part);
      return m ? T(m[2] === 'ГБ' ? '{n} ГБ' : '{n} МБ', { n: num(m[1].replace(',', '.')) }) : voiceText(part);
    }).join(' · ');
  }

  function stepText(v) {
    if (!v) return T('Связываемся с сервером…');
    if (v.state === 'search') return T('Ищем раздачи на трекерах…');
    if (v.state === 'probe') return serverText(v.step) || T('Проверяем раздачу…');
    return serverText(v.step);
  }

  function wait(card, p, btn, retries, kicker) {
    closeWait();
    var w = { token: Math.random(), card: card, btn: btn, began: Date.now(), timer: 0 };
    waiting = w;
    var box = $(waitHtml(kicker || T('Автопоиск'), card, p.ep, stepText(p.view)));
    Lampa.Modal.open({
      title: '',
      html: box,
      size: 'medium',
      mask: true,
      buttons: [{ name: T('Выбрать вручную'), onSelect: safe(function () {
        // a second OK right after «Смотреть» (an impatient remote) is not a choice
        if (waiting !== w || Date.now() - w.began < 900) return;
        closeWait();
        Lampa.Controller.toggle('content');
        manual(btn, '');
      }) }],
      onBack: safe(function () {
        closeWait();
        Lampa.Controller.toggle('content');
      })
    });
    try {
      var modal = box.closest('.modal');
      modal.addClass('mxa-modal');
    } catch (e) { /* no modal */ }
    var status = box.find('.mxa-wait__status');
    var detail = box.find('.mxa-wait__detail');
    var tick = safe(function () {
      if (waiting !== w) return;
      var s = Math.round((Date.now() - w.began) / 1000);
      status.text(s > 0 ? T('{n} с##секунды', { n: s }) : '');
      if (Date.now() - w.began > WAIT_MAX) {
        closeWait();
        Lampa.Controller.toggle('content');
        manual(btn, T('Автопоиск не успел найти раздачу — выберите вручную'));
      }
    });
    w.timer = setInterval(tick, 1000);
    p.waiter = safe(function (v) {
      if (waiting !== w) return;
      detail.text(stepText(v));
      if (fits(v, isSerial(card) ? p.ep : null)) {
        closeWait();
        return launch(card, p, v, v.pick, retries || 0);
      }
      if (working(v)) return;
      closeWait();
      Lampa.Controller.toggle('content');
      manual(btn, v && v.step ? T('{why} — выберите вручную', { why: serverText(v.step) }) : T('Выберите вручную'));
    });
    // the person waits: the server checks right away (joins the job the page started)
    if (p.timer) clearTimeout(p.timer);
    p.timer = 0;
    ask(p, true);
  }

  function closeWait() {
    var w = waiting;
    waiting = null;
    if (page) page.waiter = null;
    if (!w) return;
    clearInterval(w.timer);
    try {
      if (document.querySelector('.modal.mxa-modal')) Lampa.Modal.close();
    } catch (e) { /* closed */ }
  }

  // ------------------------------------------------------------------ opening the release

  function streamLine(s) {
    var bits = [s.label, voiceText(s.voice), sizeText(s.size)];
    if (s.seeders > 0) bits.push(seedersText(s.seeders));
    return bits.filter(Boolean).join(' · ');
  }

  function sizeText(b) {
    if (!(b > 0)) return '';
    var gb = b / 1073741824;
    if (gb >= 1) return T('{n} ГБ', { n: num(gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10) });
    return T('{n} МБ', { n: Math.max(1, Math.round(b / 1048576)) });
  }

  function launch(card, p, v, stream, retries) {
    var token = Math.random();
    run = { token: token, card: card, key: v.key || p.key, stream: stream, ep: p.ep, until: Date.now() + PICK_TTL, retries: retries || 0, view: v };
    session = newSession(card, v.key || p.key, p.ep, v, stream.hash);
    keepRelease(card, stream.hash);
    var release = {
      title: stream.title || titleOf(card),
      Title: stream.title || '',
      MagnetUri: stream.magnet,
      Link: '',
      poster: posterOf(card),
      Tracker: stream.tracker || '',
      Size: stream.size || 0,
      Seeders: stream.seeders || 0
    };
    document.body.classList.add('mxa-auto');
    // the same as a press in Lampa's release list (src/watch.js of movixio-ui remembers the release from it)
    try {
      Lampa.Listener.send('torrent', { type: 'onenter', element: release, item: null, mx_auto: true });
    } catch (e) { /* no listener */ }
    Lampa.Torrent.start(release, card);
    // no «loading» window: TorrServer is not set up (Lampa says how) or Android handed it to its own torrent app
    if (!decorate(card, stream, token)) finish();
    // the person is watching now: the server checks the other qualities for the player's menu
    if (!v.ladder_done) {
      var s = session;
      prepare(card, p.ep, true, function (nv) {
        if (session !== s || !nv || !nv.ladder) return;
        if (nv.key) s.key = nv.key;
        s.view = nv;
        if (s.hash) menu();
      });
    }
  }

  /** Lampa's empty «loading» window while TorrServer opens the release: what is opening and how long it takes. */
  function decorate(card, stream, token) {
    var box = document.querySelector('.modal .modal-loading');
    if (!box) return false;
    var wrap = document.createElement('div');
    wrap.innerHTML = waitHtml(T('Автопоиск · включаем'), card, run.ep, streamLine(stream));
    var wait = wrap.firstChild;
    box.appendChild(wait);
    box.classList.add('mxa-has-wait');
    var modal = box.closest ? box.closest('.modal') : null;
    if (modal) modal.classList.add('mxa-modal-open');
    var began = Date.now();
    var status = wait.querySelector('.mxa-wait__status');
    var observer = null;
    var timer = 0;
    var stopWatch = function () {
      clearInterval(timer);
      if (observer) observer.disconnect();
      if (modal) modal.classList.remove('mxa-modal-open');
    };
    // Lampa replaced the wait: by the file list (onFileList presses the file) or by an error
    var gone = safe(function () {
      if (document.body.contains(wait)) return false;
      stopWatch();
      if (!run || run.token !== token) return true;
      if (document.querySelector('.modal .torrent-files')) return true;
      var error = document.querySelector('.modal .error');
      if (error) failover(token, error);
      else finish();
      return true;
    });
    if (modal && window.MutationObserver) {
      observer = new MutationObserver(gone);
      observer.observe(modal, { childList: true, subtree: true });
    }
    timer = setInterval(safe(function () {
      if (gone()) return;
      if (!run || run.token !== token) return stopWatch();
      var s = Math.round((Date.now() - began) / 1000);
      status.textContent = T(s < 25 ? 'Получаем список файлов… {n} с' : 'Раздача отвечает медленно… {n} с', { n: s });
    }), 1000);
    return true;
  }

  /** Lampa could not open the release (TorrServer gave no hash, or no file list): Lampa's error window goes, the
   *  server is told and gives the next release (checking it first when it has not yet); at most two in a row. */
  function failover(token, error) {
    var r = run;
    if (!r || r.token !== token) return;
    r.failed = true;
    // TorrServer took no hash («Не удалось получить HASH»), or no file list came («Время ожидания истекло»); Lampa's
    // window keeps only its first block, so it is told by the text
    var said = error ? String((error.querySelector('.error__text') || error).textContent || '') : '';
    var nohash = !!document.querySelector('.modal .torrent-error');
    try {
      nohash = nohash || (!!said && said.indexOf(Lampa.Lang.translate('torrent_parser_no_hash')) >= 0);
    } catch (e) { /* no translations */ }
    finish();
    // Lampa's own «Назад» of the error window: closes it, drops the release, sends list_close
    setTimeout(safe(function () {
      try {
        var c = Lampa.Controller.enabled();
        if (c && c.name === 'modal') Lampa.Controller.back();
        else Lampa.Modal.close();
      } catch (e) { /* closed */ }
      var last = r.retries >= 2;
      var p = page && page.card.id === r.card.id ? page : null;
      if (!p) {
        stopPage();
        p = page = newPage(r.card);
      }
      if (!p.ep) p.ep = r.ep;
      p.view = null;
      renderChip();
      Lampa.Noty.show(last ? T('Раздача не открылась. Удерживайте «Смотреть», чтобы выбрать другую вручную') :
        nohash ? T('Раздача не ответила — включаем следующую') : T('Раздача не отдала список файлов — включаем следующую'));
      // the server drops it either way: the next «Смотреть» does not open the same dead release
      api('fail', { key: r.key, hash: r.stream.hash, e: r.ep ? r.ep.e : '' }, function (v) {
        if (page !== p) return;
        take(p, v);
        if (last) return follow(p);
        if (fits(v, isSerial(r.card) ? p.ep : null) && v.pick.hash !== r.stream.hash) return launch(r.card, p, v, v.pick, r.retries + 1);
        if (working(v)) return wait(r.card, p, playButton(), r.retries + 1, T('Автопоиск · следующая раздача'));
        Lampa.Controller.toggle('content');
        manual(playButton(), T('Других подходящих раздач нет — выберите вручную'));
      }, function () {
        Lampa.Noty.show(T('Сервер автопоиска не ответил'));
      }, 10000);
    }), 0);
  }

  function finish() {
    run = null;
    document.body.classList.remove('mxa-auto');
  }

  // ------------------------------------------------------------------ the file list: press the file

  function onFileList(e) {
    if (!e) return;
    if (e.type === 'list_close') {
      if (session) session.list = false;
      if (run && !run.failed) finish();
      return;
    }
    if (!run) return;
    if (Date.now() > run.until) return finish();
    if (e.type === 'render' && e.element) {
      listItems[e.element.id] = e.item;
      var h = String(e.element.torrent_hash || '').toLowerCase();
      if (h) listHash = h;
      return;
    }
    if (e.type !== 'list_open') return;
    listItems = {};
    listHash = '';
    var token = run.token;
    var items = e.items || [];
    // the list is rendered in this same task (ids, seasons, the hash are set by then): press once it is on screen
    setTimeout(safe(function () {
      if (!run || run.token !== token) return;
      var r = run;
      if (listHash && r.stream.hash && listHash !== r.stream.hash) return finish(); // not the release we opened
      var want = fileOf(items, r);
      var item = want ? listItems[want.id] : null;
      var open = !!document.querySelector('.modal .torrent-files');
      finish();
      if (!item || !open) {
        if (open) Lampa.Noty.show(r.ep ? T('Серии {e} в раздаче не нашлось — выберите в списке', { e: r.ep.e }) : T('Выберите файл в списке'));
        return;
      }
      // the list stays behind the player: «Назад» there goes to the card (onPlayerClose)
      if (session && session.card.id === r.card.id) session.list = true;
      voiceKind = { kind: r.stream.voice || '', until: Date.now() + VOICE_FOR };
      $(item).trigger('hover:enter');
    }), 0);
  }

  /** «Назад» in a player auto-search opened: Lampa returns to the release's file list, which the person never saw
   *  (it was pressed for them). It is closed the way Lampa's own «Назад» there does it: to the card, the release let go.
   *  gst.js (a browser, an MKV) plays in two steps: it stops Lampa's own start at once, a close with nothing played
   *  (no data), then plays its /gst/ stream with its own «back to the list». The list goes at that first close (the
   *  person waits on the card, not on a list) but the release stays in TorrServer: gst opens it right then, and
   *  Lampa's close would drop it (gst would wait for the release from the start). At the real close gst's «back to
   *  the list» finds no list: the card takes the remote. */
  function onPlayerClose(e) {
    var s = session;
    if (!s) return;
    var c = Lampa.Controller.enabled();
    if (s.list) {
      s.list = false;
      if (c && c.name === 'modal' && document.querySelector('.modal .torrent-files')) {
        if (e && e.data) Lampa.Controller.back();
        else keepInTorrServer(function () {
          Lampa.Controller.back();
        });
        return;
      }
    }
    if (c && c.name === 'modal' && !document.querySelector('.modal')) Lampa.Controller.toggle('content');
  }

  /** fn with Lampa's «drop the release from TorrServer» (its file list's close) switched off. */
  function keepInTorrServer(fn) {
    var ts = Lampa.Torserver;
    var drop = ts && ts.drop;
    if (typeof drop !== 'function') return fn();
    ts.drop = function () {};
    try {
      fn();
    } finally {
      ts.drop = drop;
    }
  }

  /** The file the server chose (its id), else the episode by Lampa's own parse, else a film's largest video. */
  function fileOf(items, r) {
    var f = r.stream.file;
    var byId = f ? first(items, function (x) {
      return x.id === f.id;
    }) : null;
    if (byId && (!r.ep || !f.e || (f.s === r.ep.s && f.e === r.ep.e))) return byId;
    if (r.ep) {
      return first(items, function (x) {
        return Number(x.season) === r.ep.s && Number(x.episode) === r.ep.e;
      });
    }
    var big = null;
    each(items, function (x) {
      if (!big || (x.length || 0) > (big.length || 0)) big = x;
    });
    return big;
  }

  // ------------------------------------------------------------------ the player: the quality menu

  function streamIds(data) {
    var hash = String(data.torrent_hash || '').toLowerCase();
    var src = String(data.url_orig || '') + ' ' + String(data.url || '');
    if (!hash) hash = ((src.match(/[?&]link=([0-9a-fA-F]{40})/) || [])[1] || '').toLowerCase();
    // TorrServer's own gstreamer (Lampa's «torrserver_gts»): …/gst/<hash>/master.m3u8
    if (!hash) hash = ((src.match(/\/gst\/([0-9a-fA-F]{40})\//) || [])[1] || '').toLowerCase();
    if (!hash) {
      // a /gst/ start link carries the /ts/ link base64-encoded
      var m = src.match(/[?&]linkencode=([^&#\s]+)/);
      if (m) {
        try {
          hash = ((Lampa.Base64.decode(decodeURIComponent(m[1])).match(/[?&]link=([0-9a-fA-F]{40})/) || [])[1] || '').toLowerCase();
        } catch (e) { /* not ours */ }
      }
    }
    return hash;
  }

  function byHash(v, hash) {
    if (!v || !hash) return null;
    if (v.pick && v.pick.hash === hash) return v.pick;
    return first(v.ladder, function (s) {
      return s.hash === hash;
    });
  }

  function playdata() {
    try {
      return Lampa.Player.playdata() || null;
    } catch (e) {
      return null;
    }
  }

  function newSession(card, key, ep, view, hash) {
    return { card: card, key: key || '', ep: ep, view: view, hash: '', entries: {}, base: null, timer: 0, until: 0, first: hash, list: false };
  }

  function onPlayerStart(data) {
    if (!data) return;
    var s = session;
    if (!s || (page && String(page.card.id) !== String(s.card.id))) s = adopt(data) || s;
    if (!s) return;
    var card = data.card || null;
    if (card && card.id && String(card.id) !== String(s.card.id)) return endSession();
    var hash = streamIds(data);
    if (!hash || (!byHash(s.view, hash) && !s.entries[hash])) return; // another source: not ours to touch
    var ep = data.season && data.episode ? { s: Number(data.season), e: Number(data.episode) } : s.ep;
    var moved = isSerial(s.card) && ep && s.ep && !sameEpisode(ep, s.ep);
    if (moved) {
      // another episode: the other releases' links were for the last one
      for (var k in s.entries) s.entries[k].url = '';
    }
    s.ep = ep;
    s.hash = hash;
    s.base = data.quality && typeof data.quality === 'object' && !Array.isArray(data.quality) ? data.quality : null;
    var now = entry(s, byHash(s.view, hash) || { hash: hash, label: T('Сейчас'), tier: '' });
    now.url = data.url;
    now.gst = !!data.url_orig && data.url !== data.url_orig;
    now.raw = data.url_orig || data.url;
    menu();
    if (moved || !s.view.ladder_done) refresh(moved && s.ep && (!s.season || s.season !== s.ep.s));
    s.season = s.ep ? s.ep.s : 0;
  }

  /** A release auto-search played before for the card on screen plays again, not opened by it (TimeCode's resume,
   *  «Продолжить», Lampa's list): the quality menu comes all the same. Other sources stay untouched. */
  function adopt(data) {
    var p = page;
    var hash = streamIds(data);
    if (!p || !on() || !ours(p.card, hash)) return null;
    var ep = null;
    if (isSerial(p.card)) {
      if (!(data.season && data.episode)) return null;
      ep = { s: Number(data.season), e: Number(data.episode) };
    }
    var v = p.view && (!ep || sameEpisode(p.ep, ep)) ? p.view : null;
    if (v && byHash(v, hash) && v.ladder) {
      endSession();
      return (session = newSession(p.card, p.key, ep, v, hash));
    }
    // the page has not asked yet (TimeCode resumes 0.9 s after the card opens) or has no ladder: ask, then attach
    prepare(p.card, ep, true, function (nv) {
      if (page !== p || !nv || !byHash(nv, hash)) return;
      var pd = playdata();
      if (!pd || streamIds(pd) !== hash || (session && session.card.id === p.card.id)) return;
      endSession();
      session = newSession(p.card, nv.key || p.key, ep, nv, hash);
      onPlayerStart(pd);
    });
    return null;
  }

  function endSession() {
    if (session && session.timer) clearTimeout(session.timer);
    session = null;
  }

  function onPlayerDestroy() {
    if (session && session.timer) clearTimeout(session.timer);
    if (session) session.timer = 0;
  }

  /** The server goes on checking the other releases: the menu takes them as they come. */
  function refresh(reprepare) {
    var s = session;
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    s.until = s.until || Date.now() + PLAYER_POLL_FOR;
    var next = function (v) {
      if (session !== s) return;
      if (v && v.state && v.state !== 'none' && v.state !== 'off' && v.state !== 'error') {
        if (v.key) s.key = v.key;
        s.view = v;
        menu();
      }
      if (session !== s || !playdata() || (s.view && s.view.ladder_done && !working(s.view)) || Date.now() > s.until) return;
      s.timer = setTimeout(safe(function () {
        s.timer = 0;
        if (session !== s || !playdata()) return;
        api('state', { key: s.key, e: s.ep ? s.ep.e : '', tier: tierOf(s.card) }, next, function () {
          next(null);
        }, 8000);
      }), PLAYER_POLL);
    };
    if (reprepare) prepare(s.card, s.ep, true, next); // a new season: its own job
    else next(null);
  }

  function entry(s, stream) {
    var hash = stream.hash;
    var inst = s.entries[hash];
    if (!inst) {
      inst = s.entries[hash] = { url: '', label: '', mx_hash: hash };
      inst.call = safe(function (it, done) {
        switchTo(hash, it || inst, done);
      });
    }
    inst.label = noteText(stream.note);
    inst.tier = stream.tier || '';
    return inst;
  }

  function has(stream, ep) {
    if (!ep) return true;
    if (stream.file && stream.file.s === ep.s && stream.file.e === ep.e) return true;
    return !!first(stream.episodes, function (x) {
      return x[0] === ep.s && x[1] === ep.e;
    });
  }

  function uniq(map, name, stream) {
    if (!map[name]) return name;
    var alt = name + ' · ' + (voiceText(stream.voice) || stream.tracker || '2');
    if (!map[alt]) return alt;
    for (var i = 2; i < 9; i++) if (!map[name + ' (' + i + ')']) return name + ' (' + i + ')';
    return name + ' ' + stream.hash.slice(0, 6);
  }

  function urlOf(q) {
    return q && typeof q === 'object' ? q.url : typeof q === 'string' ? q : '';
  }

  /** Lampa's quality menu: what the player had (abr's entries stay), the release playing, the other checked ones. */
  function menu() {
    var s = session;
    var pd = playdata();
    if (!s || !pd || !Lampa.PlayerPanel || typeof Lampa.PlayerPanel.quality !== 'function') return;
    var cur = pd.url;
    var map = {};
    var listed = false;
    if (s.base) {
      for (var k in s.base) {
        map[k] = s.base[k];
        if (urlOf(s.base[k]) === cur) listed = true;
      }
    }
    var playing = s.entries[s.hash];
    var ladder = (s.view && s.view.ladder) || [];
    var shown = 0;
    var seen = {};
    each(ladder, function (st) {
      if (!st.hash || seen[st.hash] || !has(st, isSerial(s.card) ? s.ep : null)) return;
      seen[st.hash] = true;
      var inst = entry(s, st);
      if (st.hash === s.hash && listed) return; // abr's «Оригинал» already is this one
      map[uniq(map, st.label || T('Видео'), st)] = inst;
      if (st.hash !== s.hash) shown++;
    });
    if (playing && !seen[s.hash] && !listed) {
      var st0 = byHash(s.view, s.hash) || { hash: s.hash, label: T('Сейчас'), note: playing.label };
      map[uniq(map, st0.label || T('Сейчас'), st0)] = playing;
    }
    if (!shown && !s.base) return;
    Lampa.PlayerPanel.quality(map, cur);
  }

  // ------------------------------------------------------------------ the player: switching to another release

  function torrents(body, ok, fail) {
    var net = new Lampa.Reguest();
    net.timeout(10000);
    net.silent(Lampa.Torserver.url() + '/torrents', ok, fail, JSON.stringify(body));
  }

  function filesOf(hash, n, ok, fail) {
    torrents({ action: 'get', hash: hash }, safe(function (json) {
      if (json && json.file_stats && json.file_stats.length) return ok(json.file_stats);
      if (n >= 30) return fail(T('нет списка файлов'));
      setTimeout(safe(function () {
        filesOf(hash, n + 1, ok, fail);
      }), 700);
    }), safe(function () {
      if (n >= 30) return fail(T('TorrServer не ответил'));
      setTimeout(safe(function () {
        filesOf(hash, n + 1, ok, fail);
      }), 900);
    }));
  }

  function fileById(files, id) {
    return first(files, function (f) {
      return f.id === id;
    });
  }

  function fileFor(stream, files, ep) {
    if (ep) {
      var hit = first(stream.episodes, function (x) {
        return x[0] === ep.s && x[1] === ep.e;
      });
      var id = hit ? hit[2] : stream.file && stream.file.s === ep.s && stream.file.e === ep.e ? stream.file.id : -1;
      return id >= 0 ? fileById(files, id) : null;
    }
    var f = stream.file ? fileById(files, stream.file.id) : null;
    if (f) return f;
    var big = null;
    each(files, function (x) {
      if (/\.(mkv|mp4|avi|m4v|mov|ts|m2ts|webm)$/i.test(x.path || '') && (!big || x.length > big.length)) big = x;
    });
    return big;
  }

  // ------------------------------------------------------------------ the voice

  /** Which of a file's audio tracks ({lang, title} each) plays, by the setting: Russian — the release's own kind first
   *  (DVO for «Двухголосый»), the original — the film's language, any — the first track. */
  function voiceIndex(tracks, card, kind) {
    var want = voice();
    if (want === 'any' || !tracks || tracks.length < 2) return 0;
    var L = function (t) {
      return String((t && t.lang) || '').toUpperCase();
    };
    var T = function (t) {
      return String((t && t.title) || '');
    };
    var russian = function (t) {
      var l = L(t);
      return l.indexOf('RU') === 0 || ((!l || l === 'UND') && /рус|rus|дубл|dub|mvo|dvo|avo|много|двух|одно|автор/i.test(T(t)));
    };
    var at = function (fn) {
      for (var n = 0; n < tracks.length; n++) if (fn(tracks[n])) return n;
      return -1;
    };
    var i = -1;
    if (want === 'orig') {
      var ol = String((card && card.original_language) || '').toUpperCase();
      if (ol) i = at(function (t) { return L(t).indexOf(ol) === 0; });
      if (i < 0) i = at(function (t) { return /orig|оригин/i.test(T(t)); });
      if (i < 0) i = at(function (t) { return !russian(t) && L(t).indexOf('UK') !== 0; });
      return i < 0 ? 0 : i;
    }
    kind = String(kind || '');
    var re = /дубл/i.test(kind) ? /дубл|dub/i : /много/i.test(kind) ? /mvo|много/i : /двух/i.test(kind) ? /dvo|двух/i : /автор/i.test(kind) ? /avo|автор/i : null;
    if (re) i = at(function (t) { return russian(t) && re.test(T(t)); });
    if (i < 0) i = at(russian);
    return i < 0 ? 0 : i;
  }

  /** An item of gst.js's window as a track: its subtitle starts with the language («RU • AC-3 • 48 kHz»). */
  function gstTrack(it) {
    var part = String((it && it.subtitle) || '').split(' • ')[0].toUpperCase();
    return { lang: /^[A-Z]{2,3}$/.test(part) ? part : '', title: (it && it.title) || '' };
  }

  /** gst.js (Modules/GStreamer) asks «Выберите аудиодорожку» for a file with several voices and no choice kept. With
   *  «Автопоиск» on, the setting answers it (the player's «Дорожки» change the voice): the window, unseen, gets Lampa's
   *  own press on that track, the way a person's choice goes, and gst.js keeps it for the file. After a choice by hand
   *  the person is asked, as before. */
  function hookVoice() {
    var sel = Lampa.Select;
    if (!sel || typeof sel.show !== 'function' || sel.show.mxa) return;
    var show = sel.show;
    var wrapped = function (params) {
      var auto = false;
      var armed = !!voiceKind && Date.now() < voiceKind.until; // the file auto-search pressed
      try {
        auto = !!(params && params.id === 'gst_audio' && params.items && params.items.length > 1 && on() && (armed || Date.now() - manualAt > MANUAL_HOLD));
      } catch (e) { /* asked as before */ }
      if (!auto) return show.apply(this, arguments);
      var kind = armed ? voiceKind.kind : '';
      voiceKind = null;
      document.body.classList.add('mxa-voice');
      var out = show.apply(this, arguments);
      setTimeout(safe(function () {
        document.body.classList.remove('mxa-voice');
        var tracks = [];
        each(params.items, function (it) {
          tracks.push(gstTrack(it));
        });
        var i = voiceIndex(tracks, (session && session.card) || activeCard(), kind);
        var item = sel.opened() ? sel.render().find('.selectbox-item').eq(i) : null;
        if (item && item.length) item.trigger('hover:enter');
      }), 0);
      return out;
    };
    wrapped.mxa = true;
    sel.show = wrapped;
  }

  /** What the player opens for a TorrServer link: through /gst/ when gst.js plays such files there (MKV in a browser),
   *  with this audio track. */
  function playable(raw, audio) {
    var g = window.lampac_gst;
    var wants = false;
    try {
      wants = !!(g && typeof g.wants === 'function' && typeof g.startUrl === 'function' && g.wants({ url: raw, torrent_hash: 'x' }));
    } catch (e) { /* no gst */ }
    if (!wants) return { url: raw, gst: false };
    return { url: g.startUrl(raw, audio || 0), gst: true, raw: raw };
  }

  /** The play data names the release that plays now: TimeCode resumes it, the stats and this plugin read it. */
  function named(inst, hash) {
    var pd = playdata();
    if (!pd) return;
    if (inst.gst) {
      pd.hls_type = 'hlsjs';
      pd.hls_manifest_timeout = 90000;
      pd.url_orig = inst.raw;
      delete pd.torrent_hash;
    } else {
      delete pd.url_orig;
      pd.torrent_hash = hash;
    }
  }

  function switchTo(hash, inst, done) {
    var s = session;
    if (!s) return;
    var stream = byHash(s.view, hash);
    var tier = inst.tier || (stream && stream.tier) || '';
    if (inst.url) {
      keepTier(s.card, tier);
      keepRelease(s.card, hash);
      s.hash = hash;
      if (inst.raw) named(inst, hash);
      return done(inst.url);
    }
    if (!stream || !stream.magnet) return Lampa.Noty.show(T('Эта раздача больше недоступна'));
    var card = s.card;
    var ep = isSerial(card) ? s.ep : null;
    Lampa.Noty.show(T('Включаем {label}…', { label: stream.label || T('другое качество') }));
    Lampa.Torserver.hash({
      title: stream.title || titleOf(card),
      link: stream.magnet,
      poster: posterOf(card),
      data: { lampa: true, movie: card }
    }, safe(function (json) {
      var got = String((json && json.hash) || hash).toLowerCase();
      filesOf(got, 0, safe(function (files) {
        if (session !== s) return;
        var f = fileFor(stream, files, ep);
        if (!f) return Lampa.Noty.show(ep ? T('В этой раздаче нет серии {e}', { e: ep.e }) : T('В этой раздаче нет видео'));
        var raw = Lampa.Torserver.stream(f.path, got, f.id).replace('&preload', '&play');
        // the server read this release's tracks (ffprobe): the voice of the setting, not just the first track
        var audio = voiceIndex(stream.audio, card, stream.voice);
        var out = playable(raw, audio);
        inst.url = out.url;
        inst.raw = raw;
        inst.gst = out.gst;
        named(inst, got);
        s.hash = got;
        if (got !== hash) s.entries[got] = inst;
        keepTier(card, tier);
        keepRelease(card, got);
        done(out.url);
        // after Lampa took the link (its current item is found by it): the next episodes from this release
        if (ep) follows(stream, got, files, out.gst, audio);
      }), safe(function (why) {
        Lampa.Noty.show(T('Раздача не открылась: {why}', { why: why }));
        api('fail', { key: s.key, hash: hash, e: ep ? ep.e : '' });
      }));
    }), safe(function () {
      Lampa.Noty.show(T('TorrServer не смог добавить эту раздачу'));
      api('fail', { key: s.key, hash: hash, e: ep ? ep.e : '' });
    }));
  }

  /** A series switched to another release: the next episodes in the player's list come from that release too
   *  (episodes it does not have stay as they were). Titles, pictures and the watched marks stay Lampa's. */
  function follows(stream, hash, files, gst, audio) {
    var list = null;
    try {
      list = Lampa.PlayerPlaylist.get();
    } catch (e) {
      return;
    }
    if (!list || !list.length) return;
    var out = [];
    each(list, function (item) {
      var copy = {};
      for (var k in item) if (k !== 'playlist') copy[k] = item[k];
      var se = Number(item.season);
      var e = Number(item.episode);
      var f = se && e ? fileFor(stream, files, { s: se, e: e }) : null;
      if (f) {
        var raw = Lampa.Torserver.stream(f.path, hash, f.id).replace('&preload', '&play');
        if (gst && window.lampac_gst) {
          copy.url_orig = raw;
          copy.url = window.lampac_gst.startUrl(raw, audio || 0);
          copy.hls_type = 'hlsjs';
          copy.hls_manifest_timeout = 90000;
          delete copy.torrent_hash;
        } else {
          copy.url = raw;
          delete copy.url_orig;
          copy.torrent_hash = hash;
        }
      }
      out.push(copy);
    });
    try {
      Lampa.PlayerPlaylist.set(out);
    } catch (e) { /* the list stays */ }
  }

  // ------------------------------------------------------------------ an episode chosen on the page (movixio-ui TV)

  function episode(card, s, e) {
    if (!card || !usable(card)) return false;
    play(card, playButton(), { s: Number(s), e: Number(e) });
    return true;
  }

  // ------------------------------------------------------------------ an episode chosen in the player's «Серии»

  /** player-ui lists every season of the series in its «Серии» (not only the release's files) when this is true. */
  function fullList(card) {
    return !!card && on() && episodesOn() && isSerial(card) && searchable(card) && canTorrent();
  }

  /** An episode of the player's full list that the playing release lacks: the player closes (TimeCode keeps the
   *  place), then the series' page runs «Смотреть» for that episode: the release at once when it is ready, else the
   *  wait window. The page is the one under the player, else it is opened (the player came from an online source,
   *  from a release chosen by hand, from «Продолжить»); a release list Lampa left behind the player goes first. */
  function fromPlayer(card, s, e) {
    var ep = { s: parseInt(s, 10), e: parseInt(e, 10) };
    if (!fullList(card) || !(ep.s > 0 && ep.e > 0)) return false;
    try {
      Lampa.Player.close();
    } catch (x) { /* closed already */ }
    var tries = 0;
    var opened = false;
    var go = safe(function () {
      if (++tries > 40) return Lampa.Noty.show(T('Не удалось включить {ep} — выберите её на странице сериала', { ep: epText(ep) }));
      // the files of a release chosen by hand: closed the way its «Назад» does (Lampa lets the release go)
      var c = Lampa.Controller.enabled();
      if (c && c.name === 'modal' && document.querySelector('.modal .torrent-files')) {
        Lampa.Controller.back();
        return setTimeout(go, 250);
      }
      var a = Lampa.Activity.active();
      var here = activeCard();
      var onPage = !!a && a.component === 'full' && !!here && String(here.id) === String(card.id);
      if (onPage && usable(here)) return play(here, playButton(), ep);
      if (!onPage && !opened) {
        opened = true;
        Lampa.Activity.push({ url: '', component: 'full', id: card.id, method: 'tv', card: card, source: card.source || 'tmdb' });
      }
      setTimeout(go, 250);
    });
    setTimeout(go, 300);
    return true;
  }

  // ------------------------------------------------------------------ styles

  function styles() {
    if (document.getElementById('mxa-style')) return;
    var css = '' +
      '.mxa-chip{display:inline-flex;align-items:center;gap:.35em;margin-left:.6em;padding:.12em .55em;border-radius:1em;' +
      'font-size:.72em;font-weight:700;line-height:1.5;letter-spacing:.02em;background:rgba(255,255,255,.14);color:inherit;white-space:nowrap;vertical-align:middle}' +
      '.mxa-chip::before{content:"";width:.5em;height:.5em;border-radius:50%;background:#3ddc84;flex:none}' +
      '.mxa-chip[data-state=work]{padding:.12em .3em}' +
      '.mxa-chip[data-state=work]::before{background:rgba(255,255,255,.75);animation:mxa-pulse 1.2s ease-in-out infinite}' +
      '.focus .mxa-chip,.button--play.focus .mxa-chip{background:rgba(0,0,0,.18)}' +
      '@keyframes mxa-pulse{0%,100%{opacity:.25}50%{opacity:1}}' +
      '.mxa-wait{padding:1.6em 1.8em 1.4em;text-align:left;color:#f4f2f7;min-width:min(26em,80vw)}' +
      '.mxa-wait__kicker{font-size:.78em;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#ff3b3b}' +
      '.mxa-wait__title{margin-top:.35em;font-size:1.7em;font-weight:800;line-height:1.15}' +
      '.mxa-wait__ep{margin-top:.25em;font-size:1.05em;color:#d9d5e0}' +
      '.mxa-wait__detail{margin-top:.5em;font-size:1em;line-height:1.4;color:#a8a3b4;min-height:1.4em}' +
      '.mxa-wait__bar{position:relative;margin-top:1.2em;height:.25em;border-radius:.2em;overflow:hidden;background:rgba(255,255,255,.14)}' +
      '.mxa-wait__bar>span{position:absolute;top:0;bottom:0;left:0;width:30%;border-radius:inherit;background:#ff3b3b;animation:mxa-run 1.4s linear infinite}' +
      '@keyframes mxa-run{from{transform:translateX(-100%)}to{transform:translateX(340%)}}' +
      '.mxa-wait__status{margin-top:.7em;font-size:.95em;color:#d9d5e0;min-height:1.3em}' +
      '.mxa-wait__hint{margin-top:.5em;font-size:.85em;color:#8b8698}' +
      '.modal-loading.mxa-has-wait{height:auto;background:none!important}' +
      'body.mxa-auto .modal .torrent-files,body.mxa-auto .modal .modal__title{visibility:hidden}' +
      'body.mxu-tv .mxa-wait{font-size:1.35em}' +
      'body.true--mobile .mxa-wait{font-size:14px}' +
      '@media (min-width:481px){.modal.mxa-modal,.modal.mxa-modal-open{display:flex;align-items:center}' +
      '.modal.mxa-modal .modal__content,.modal.mxa-modal-open .modal__content{width:100%}}' +
      'body.mxa-voice .selectbox{opacity:0!important}' +
      '@media (prefers-reduced-motion:reduce){.mxa-wait__bar>span{animation:none;width:100%;opacity:.5}.mxa-chip[data-state=work]::before{animation:none}}';
    var el = document.createElement('style');
    el.id = 'mxa-style';
    el.textContent = css;
    document.head.appendChild(el);
  }

  // ------------------------------------------------------------------ start

  function init() {
    styles();
    settings();
    document.addEventListener('hover:enter', safe(onEnterCapture), true);
    document.addEventListener('hover:long', safe(onLongCapture), true);
    Lampa.Listener.follow('full', safe(onFull));
    Lampa.Listener.follow('torrent_file', safe(onFileList));
    safe(hookVoice)();
    if (Lampa.Player && Lampa.Player.listener) {
      Lampa.Player.listener.follow('start', safe(onPlayerStart));
      Lampa.Player.listener.follow('destroy', safe(onPlayerDestroy));
      Lampa.Player.listener.follow('close', safe(onPlayerClose));
    }
    log('ready', VERSION);
  }

  window.mx_auto = {
    version: VERSION,
    on: on,
    play: function (card, ep) {
      if (!card || !usable(card)) return false;
      play(card, playButton(), ep || null);
      return true;
    },
    episode: episode,
    fullList: fullList,
    fromPlayer: fromPlayer,
    voiceIndex: voiceIndex,
    view: function () {
      return page ? page.view : null;
    },
    session: function () {
      return session;
    }
  };

  if (window.appready) safe(init)();
  else {
    try {
      Lampa.Listener.follow('app', function (e) {
        if (e.type === 'ready') safe(init)();
      });
    } catch (e) {
      setTimeout(safe(init), 3000);
    }
  }
})();
