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
 *    («Автопоиск в списке серий», on by default): an episode the playing release lacks is found, opened in TorrServer
 *    and checked while the player stays open over the paused picture; then the video changes the way it does between
 *    two episodes of one release (hopEpisode). The next episode after a release's last one goes the same way.
 *  - A video that is lost while it plays (the release died, TorrServer let it go, 404): the same release is added again
 *    and goes on from the same second, then the next checked one does; three times at most (rescue).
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
  var VOICES_POLL = 1500; // the same while the sound menu waits for other voices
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

  function usable(card, away) {
    if (!on() || !searchable(card) || !canTorrent()) return false;
    // «Продолжить» on a row: there is no page of the title to look at
    if (away && (Lampa.Activity.active() || {}).component !== 'full') return true;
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

  /** Whose voice the person listens to in this title: chosen in the player's «Дорожки». */
  function studioOf(card) {
    var t = tiers()[cardKey(card)];
    return t && t.v ? t.v : '';
  }

  /** Without a choice in «Дорожки»: the release they picked by hand, or watched two episodes in — the next season goes on
   *  in its voice. The server reads the voice from the release's title. */
  function likeOf(card) {
    try {
      var r = window.mx_watch && window.mx_watch.get(card);
      if (!r || !r.rt) return '';
      var t = tiers()[cardKey(card)];
      var auto = !!(t && t.hs && t.hs.indexOf(String(r.hash || '').toLowerCase()) >= 0);
      var seen = 0;
      each(auto ? r.files : null, function (f) {
        var v = f.h ? Lampa.Timeline.view(f.h) : null;
        if (v && v.percent >= 80) seen++;
        return seen < 2;
      });
      return !auto || seen > 1 ? String(r.rt).slice(0, 300) : '';
    } catch (e) {
      return '';
    }
  }

  /** What of the other releases suits this person: q's fields for the server. */
  function taste(card, q) {
    q.tier = tierOf(card);
    q.studio = studioOf(card);
    q.like = q.studio ? '' : likeOf(card);
    var s = first([session, side], function (x) {
      return x && x.hash && String(x.card.id) === String(card.id);
    });
    q.have = s ? s.hash : ''; // what plays: its tracks are named too
    return q;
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

  /** movixio-ui's memory of the release this person watches the title in, when it is this one (picked by hand or not). */
  function watched(card, hash) {
    try {
      var r = window.mx_watch && window.mx_watch.get(card);
      return hash && r && String(r.hash || '').toLowerCase() === hash ? r : null;
    } catch (e) {
      return null;
    }
  }

  function ours(card, hash) {
    var it = tiers()[cardKey(card)];
    return !!(hash && it && it.hs && it.hs.indexOf(hash) >= 0) || !!(watched(card, hash) && canTorrent());
  }

  /** What plays, before (or without) a word of the server about it: its quality by the release's own title. */
  function playingNow(card, hash) {
    var r = watched(card, hash);
    var title = String((r && r.rt) || '');
    var m = /(2160|1440|1080|720|480)[pi](?![a-z])/i.exec(title);
    var p = m ? m[1] : /(^|[^a-z0-9])(4k|uhd)(?![a-z0-9])/i.test(title) ? '2160' : '';
    return { hash: hash, label: p ? p + 'p' + (/dolby\s*vision|dovi|hdr/i.test(title) ? ' HDR' : '') : T('Сейчас'), tier: '' };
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

  function prepare(card, ep, ladder, done, voices) {
    var serial = isSerial(card);
    return api('prepare', taste(card, {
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
      poster: posterOf(card),
      ladder: ladder ? 1 : '',
      voices: voices ? 1 : ''
    }), done, function () {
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
      api('state', taste(p.card, { key: p.key, e: p.ep ? p.ep.e : '' }), function (v) {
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

  /** In the page that is open, not in the whole document (a TV box takes 15 ms to look through that). */
  function playButton() {
    var a = Lampa.Activity.active();
    var root = a && a.activity && a.activity.render && a.activity.render(true);
    if (!root || !root.querySelector || !root.classList.contains('activity--active')) root = document.querySelector('.activity--active');
    return root ? root.querySelector('.full-start-new__buttons .button--play') || root.querySelector('.button--play') : null;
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
  function manual(btn, note, card) {
    btn = btn || playButton();
    manualAt = Date.now();
    voiceKind = null;
    if (note) Lampa.Noty.show(note);
    if (btn) return $(btn).trigger('hover:enter');
    // started without the title's page («Продолжить» on a row): its sources are there
    if (card) Lampa.Activity.push({ url: '', component: 'full', id: card.id, method: isSerial(card) ? 'tv' : 'movie', card: card, source: card.source || 'tmdb' });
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
    if ((m = /^Ищем озвучку: (.+)$/.exec(s))) return T('Ищем озвучку: {name}', { name: voiceText(m[1]) });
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
        manual(btn, '', card);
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
        manual(btn, T('Автопоиск не успел найти раздачу — выберите вручную'), card);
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
      manual(btn, v && v.step ? T('{why} — выберите вручную', { why: serverText(v.step) }) : T('Выберите вручную'), card);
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
    session.retries = retries || 0;
    keepRelease(card, stream.hash);
    var release = releaseOf(card, stream);
    document.body.classList.add('mxa-auto');
    tellRelease(card, release);
    Lampa.Torrent.start(release, card);
    // no «loading» window: TorrServer is not set up (Lampa says how) or Android handed it to its own torrent app
    if (decorate(card, stream, token)) cover(card, p.ep, streamLine(stream), token);
    else finish();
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

  // ---- the player's own first screen (player-ui, opening.ts) from here to the first frame. Lampa opens its window of files
  // on the way; it is pressed for the person, and on a slow TV it stood there for seconds

  var covered = false; // it is ours to take away

  function screen() {
    var o = window.lampac_opening;
    return o && typeof o.show === 'function' ? o : null;
  }

  function cover(card, ep, text, token) {
    var o = screen();
    if (!o) return;
    covered = true;
    o.show({ card: card, info: epText(ep), text: text, back: safe(function () {
      covered = false;
      if (!run || run.token !== token) return; // the file is pressed already: onOpeningCancel
      finish();
      var c = Lampa.Controller.enabled();
      if (c && c.name === 'modal') Lampa.Controller.back(); // Lampa's own «Назад» of its window: the release is let go
      else {
        Lampa.Modal.close();
        Lampa.Controller.toggle('content');
      }
    }) });
  }

  function uncover() {
    var o = screen();
    if (covered && o) o.hide();
    covered = false;
  }

  /** The release the way Lampa's own list has it. */
  function releaseOf(card, stream) {
    return {
      title: stream.title || titleOf(card),
      Title: stream.title || '',
      MagnetUri: stream.magnet,
      Link: '',
      poster: posterOf(card),
      Tracker: stream.tracker || '',
      Size: stream.size || 0,
      Seeders: stream.seeders || 0
    };
  }

  /** The same as a press in Lampa's release list: src/watch.js of movixio-ui remembers the release from it. */
  function tellRelease(card, release) {
    try {
      Lampa.Listener.send('torrent', { type: 'onenter', element: release, item: null, card: card, mx_auto: true });
    } catch (e) { /* no listener */ }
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
      uncover();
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
      if (covered && s > 2 && screen()) screen().text(status.textContent);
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
      nextRelease(r, nohash ? T('Раздача не ответила — включаем следующую') : T('Раздача не отдала список файлов — включаем следующую'));
    }), 0);
  }

  /** The card is on screen again and its release did not open: the server is told, the next one plays. */
  function nextRelease(r, note) {
    var last = r.retries >= 2;
    var p = page && page.card.id === r.card.id ? page : null;
    if (!p) {
      stopPage();
      p = page = newPage(r.card);
    }
    if (!p.ep) p.ep = r.ep;
    p.view = null;
    renderChip();
    Lampa.Noty.show(last ? T('Раздача не открылась. Удерживайте «Смотреть», чтобы выбрать другую вручную') : note);
    // the server drops it either way: the next «Смотреть» does not open the same dead release
    api('fail', { key: r.key, hash: r.stream.hash, e: r.ep ? r.ep.e : '' }, function (v) {
      if (page !== p) return;
      take(p, v);
      if (last) return follow(p);
      if (fits(v, isSerial(r.card) ? p.ep : null) && v.pick.hash !== r.stream.hash) return launch(r.card, p, v, v.pick, r.retries + 1);
      if (working(v)) return wait(r.card, p, playButton(), r.retries + 1, T('Автопоиск · следующая раздача'));
      Lampa.Controller.toggle('content');
      manual(playButton(), T('Других подходящих раздач нет — выберите вручную'), r.card);
    }, function () {
      Lampa.Noty.show(T('Сервер автопоиска не ответил'));
    }, 10000);
  }

  /** pressed: the file is on its way to the player, Lampa's window of files stays unseen until that is there. */
  function finish(pressed) {
    run = null;
    clearTimeout(unseen);
    unseen = pressed ? setTimeout(seenAgain, 12000) : 0;
    if (!pressed) return seenAgain();
    // that very window stays unseen for as long as it lies under the player: a slow TV shows the first frame late
    var list = document.querySelector('.modal .torrent-files');
    if (list) list.closest('.modal').classList.add('mxa-unseen');
  }

  var unseen = 0;

  function seenAgain() {
    clearTimeout(unseen);
    unseen = 0;
    document.body.classList.remove('mxa-auto');
    var list = document.querySelector('.modal.mxa-unseen');
    if (list && !Lampa.Player.opened()) list.classList.remove('mxa-unseen');
  }

  // ------------------------------------------------------------------ the file list: press the file

  function onFileList(e) {
    if (!e) return;
    if (e.type === 'list_close') {
      if (session) session.list = false;
      if (run && !run.failed) {
        uncover();
        finish();
      }
      if (!run) seenAgain();
      return;
    }
    if (!run) return;
    if (Date.now() > run.until) {
      uncover();
      return finish();
    }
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
      if (listHash && r.stream.hash && listHash !== r.stream.hash) { // not the release we opened
        uncover();
        return finish();
      }
      var want = fileOf(items, r);
      var item = want ? listItems[want.id] : null;
      var open = !!document.querySelector('.modal .torrent-files');
      finish(!!item && open);
      if (!item || !open) {
        uncover();
        if (open) Lampa.Noty.show(r.ep ? T('Серии {e} в раздаче не нашлось — выберите в списке', { e: r.ep.e }) : T('Выберите файл в списке'));
        return;
      }
      // the list stays behind the player: «Назад» there goes to the card (onPlayerClose)
      if (session && session.card.id === r.card.id) session.list = true;
      voiceKind = { kind: r.stream.voice || '', until: Date.now() + VOICE_FOR };
      covered = false; // the player's from here on: its start takes the screen away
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
    var left = document.querySelector('.modal.mxa-unseen'); // the player has gone and the list is what is left: it is seen
    if (left) left.classList.remove('mxa-unseen');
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
    if (v.now && v.now.hash === hash) return v.now;
    var is = function (s) {
      return s.hash === hash;
    };
    return first(v.ladder, is) || first(v.voices, is);
  }

  function playdata() {
    try {
      return Lampa.Player.playdata() || null;
    } catch (e) {
      return null;
    }
  }

  function newSession(card, key, ep, view, hash) {
    return { card: card, key: key || '', ep: ep, view: view, hash: '', entries: {}, base: null, timer: 0, until: 0, born: Date.now(), first: hash, list: false, wants: false, over: false, bad: {} };
  }

  function onPlayerStart(data) {
    if (!data) return;
    if (unseen) setTimeout(seenAgain, 600);
    guardStart(data);
    // «Продолжить» plays a title without its page: its choice of quality comes all the same
    var own = data.card;
    if (own && own.id && !(page && String(page.card.id) === String(own.id)) && (data.mx_resume || ours(own, streamIds(data)))) {
      stopPage();
      page = newPage(own);
    }
    var s = session;
    var hash = streamIds(data);
    if (!s || (page && String(page.card.id) !== String(s.card.id)) || (hash && !byHash(s.view, hash) && !s.entries[hash])) s = adopt(data) || s;
    if (!s) return;
    var card = data.card || null;
    if (card && card.id && String(card.id) !== String(s.card.id)) return endSession();
    if (!hash || (!byHash(s.view, hash) && !s.entries[hash])) return; // another source: not ours to touch
    var ep = (isSerial(s.card) && episodeOf(s.card, data, hash)) || s.ep;
    var moved = isSerial(s.card) && ep && s.ep && !sameEpisode(ep, s.ep);
    if (moved) {
      // another episode: the other releases' links were for the last one
      for (var k in s.entries) s.entries[k].url = '';
      if (s.season && ep.s !== s.season) s.wants = false; // another season is another search
      s.over = false;
    }
    s.ep = ep;
    s.hash = hash;
    s.base = data.quality && typeof data.quality === 'object' && !Array.isArray(data.quality) ? data.quality : null;
    var now = entry(s, byHash(s.view, hash) || playingNow(s.card, hash));
    now.url = data.url;
    now.gst = !!data.url_orig && data.url !== data.url_orig;
    now.raw = data.url_orig || data.url;
    menu();
    if (moved || !s.view.ladder_done) {
      s.until = 0;
      s.over = false;
      refresh(s.ask || (moved && s.ep && (!s.season || s.season !== s.ep.s)));
      s.ask = false;
    }
    releasesEvent();
    s.season = s.ep ? s.ep.s : 0;
  }

  /** Which episode plays. A link kept by «Продолжить» may not say it (a name the parser can't read): then the title's
   *  memory does, by the file. */
  function episodeOf(card, data, hash) {
    if (Number(data.season) && Number(data.episode)) return { s: Number(data.season), e: Number(data.episode) };
    var r = watched(card, hash);
    var id = String(data.id != null ? data.id : ((String(data.url_orig || '') + ' ' + String(data.url || '')).match(/[?&]index=(\d+)/) || [])[1]);
    var f = r && first(r.files, function (x) {
      return String(x.i) === id;
    });
    return f && f.s && f.e ? { s: Number(f.s), e: Number(f.e) } : null;
  }

  /** A release auto-search played before for the card on screen plays again, not opened by it (TimeCode's resume,
   *  «Продолжить», Lampa's list): the quality menu comes all the same. Other sources stay untouched. */
  function adopt(data) {
    var p = page;
    var hash = streamIds(data);
    if (!p || !on() || !hash || !(ours(p.card, hash) || (data.mx_resume && canTorrent()))) return null;
    var ep = null;
    if (isSerial(p.card)) {
      ep = episodeOf(p.card, data, hash);
      if (!ep) return null;
    }
    var v = p.view && (!ep || sameEpisode(p.ep, ep)) ? p.view : null;
    endSession();
    // nobody has asked yet, or the answer has no list of qualities: the server is asked while this release plays. Its
    // first word may be «searching» (it has forgotten the title since), and the release may not be in the list at all:
    // the menu is there from the start, with what plays, and fills as the others are checked
    session = newSession(p.card, v ? p.key : '', ep, v || { state: 'search' }, hash);
    session.ask = !(v && v.ladder);
    entry(session, byHash(v, hash) || playingNow(p.card, hash));
    return session;
  }

  function endSession() {
    if (session && session.timer) clearTimeout(session.timer);
    session = null;
  }

  function onPlayerDestroy() {
    if (session && session.timer) clearTimeout(session.timer);
    if (session) session.timer = 0;
    if (side && side.timer) clearTimeout(side.timer);
    side = null;
    wantTrack = null;
    dropChange();
    guardStop();
    dropHop(); // closed while an episode was being looked for: nothing opens after that
  }

  /** The server goes on checking the other releases: the menu takes them as they come. */
  function refresh(reprepare, of) {
    var s = of || session;
    if (!s) return;
    var gone = function () {
      return (session !== s && side !== s) || !playdata();
    };
    if (s.timer) clearTimeout(s.timer);
    s.until = s.until || Date.now() + PLAYER_POLL_FOR;
    var next = function (v) {
      if (gone()) return;
      // forgotten by the server (it was restarted, the title was asked about long ago): once more from the start
      if (v && v.state === 'none' && s.key && !s.again) {
        s.again = true;
        s.key = '';
        v = null;
      }
      var none = !!v && /^(none|off|error)$/.test(v.state);
      if (v && v.state && !none && v.state !== 'busy') {
        if (v.key) s.key = v.key;
        s.view = v;
        if (session === s) menu();
      }
      if (Date.now() > s.until || none) s.over = true;
      if (s.timer) clearTimeout(s.timer);
      releasesEvent();
      if (settled(s)) return;
      s.timer = setTimeout(safe(function () {
        s.timer = 0;
        if (gone()) return;
        if (!s.key) return prepare(s.card, s.ep, true, next, s.wants);
        api('state', taste(s.card, { key: s.key, e: s.ep ? s.ep.e : '' }), next, function () {
          next(null);
        }, 8000);
      }), s.wants || Date.now() - s.born < 30000 ? VOICES_POLL : PLAYER_POLL);
    };
    // a new season is its own job; the sound menu asks for other voices
    if (reprepare) prepare(s.card, s.ep, true, next, s.wants);
    else next(null);
  }

  function entry(s, stream) {
    var hash = stream.hash;
    var inst = s.entries[hash];
    if (!inst) {
      inst = s.entries[hash] = { url: '', label: '', mx_hash: hash };
      // Lampa's own change of the link (done) is not used: the video that plays goes on until the other one is ready
      inst.call = safe(function (it) {
        switchTo(hash, it || inst);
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
    if (playing && streamIds(pd) === s.hash) playing.url = cur; // another voice of the same file is another link
    var ladder = (s.view && s.view.ladder) || [];
    var shown = 0;
    var seen = {};
    each(ladder, function (st) {
      if (!st.hash || seen[st.hash] || !has(st, isSerial(s.card) ? s.ep : null)) return;
      seen[st.hash] = true;
      var inst = entry(s, st);
      if (st.hash === s.hash && listed) return; // abr's «Оригинал» already is this one
      inst.name = uniq(map, st.label || T('Видео'), st);
      map[inst.name] = inst;
      if (st.hash !== s.hash) shown++;
    });
    if (playing && !seen[s.hash] && !listed) {
      var st0 = byHash(s.view, s.hash) || playingNow(s.card, s.hash);
      if (!st0.note) st0.note = playing.label;
      playing.name = uniq(map, st0.label || T('Сейчас'), st0);
      map[playing.name] = playing;
    }
    Lampa.PlayerPanel.quality(map, cur);
  }

  // ------------------------------------------------------------------ the player: switching to another release

  function torrents(body, ok, fail) {
    var net = new Lampa.Reguest();
    net.timeout(10000);
    net.silent(Lampa.Torserver.url() + '/torrents', ok, fail, JSON.stringify(body));
  }

  /** The release's files, asked until TorrServer has them; needed() false: nobody waits for them any more. */
  function filesOf(hash, n, ok, fail, needed) {
    if (needed && !needed()) return;
    torrents({ action: 'get', hash: hash }, safe(function (json) {
      if (json && json.file_stats && json.file_stats.length) return ok(json.file_stats);
      if (n >= 30) return fail(T('нет списка файлов'));
      setTimeout(safe(function () {
        filesOf(hash, n + 1, ok, fail, needed);
      }), 700);
    }), safe(function () {
      if (n >= 30) return fail(T('TorrServer не ответил'));
      setTimeout(safe(function () {
        filesOf(hash, n + 1, ok, fail, needed);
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

  function plain(s) {
    return String(s || '').toLowerCase().replace(/[^a-zа-яё0-9]+/g, '');
  }

  /** The track's voice is this one. who: as the server names it («Сыендук»), the same for all the releases. */
  function speaks(t, who) {
    var w = plain(who);
    return !!w && !!t && (plain(t.who) === w || plain(t.title).indexOf(w) >= 0);
  }

  /** The tracks with the names the server knows them by: the player's own list of the same file has only titles. */
  function withWho(tracks, stream) {
    var a = stream && stream.audio;
    if (a && a !== tracks && a.length === (tracks || []).length) each(tracks, function (t, i) {
      if (t && !t.who && a[i].who) t.who = a[i].who;
    });
    return tracks;
  }

  /** Which of a file's audio tracks ({lang, title, who} each) plays, by the setting: Russian — the voice the person chose
   *  for this title, else the release's own (the first it names; DVO for «Двухголосый»), the original — the film's
   *  language, any — the first track. */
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
      return l.indexOf('RU') === 0 || ((!l || l === 'UND') && !!(t && t.who)) || ((!l || l === 'UND') && /рус|rus|дубл|dub|mvo|dvo|avo|много|двух|одно|автор/i.test(T(t)));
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
    each([studioOf(card), kind.split(/, | \+\d/)[0]], function (who) {
      if (who) i = at(function (t) { return russian(t) && speaks(t, who); });
      return i < 0;
    });
    if (i >= 0) return i;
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
        withWho(tracks, session && byHash(session.view, session.hash || session.first));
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

  // Another release takes over in the open player: a quality from the menu, a voice of another release from «Дорожки».
  // What plays goes on while the release is opened in TorrServer, its file read and its stream got ready at the same
  // second; then the picture changes once. The last choice counts: a new one drops the one still on its way, and so does
  // a track of the file that plays (stay).

  var TAKE_MAX = 90000; // a release that has not opened by then is given up; what plays goes on
  var change = null; // { hash, audio, id: the voice's in the menu, label, pd, job, timer }
  var wantTrack = null; // a stream the device decodes itself: the track to switch on once it says what it has

  function changeEvent() {
    tellPlayer('mx-auto-switch');
  }

  function changing() {
    return change ? { id: change.id, hash: change.hash, audio: change.audio, label: change.label } : null;
  }

  function dropChange() {
    var c = change;
    change = null;
    if (!c) return false;
    clearTimeout(c.timer);
    if (c.job) c.job.stop();
    changeEvent();
    return true;
  }

  /** A quality from the menu: in the voice that plays when that release has it. */
  function switchTo(hash, inst) {
    var s = session;
    if (!s) return;
    if (hash === s.hash) return dropChange(); // back to what plays
    var stream = byHash(s.view, hash);
    if (!stream || !stream.magnet) return Lampa.Noty.show(T('Эта раздача больше недоступна'));
    var audio = sameVoice(s, stream);
    swapTo(s, stream, audio < 0 ? voiceIndex(stream.audio, s.card, stream.voice) : audio, {
      label: stream.label || T('другое качество'),
      tier: inst.tier || stream.tier || ''
    });
  }

  /** o: { label, id: the voice's in the menu, tier: a quality the person chose (kept for the title) } */
  function swapTo(s, stream, audio, o) {
    if (hop) return;
    var pd = playdata();
    if (!pd) return;
    dropChange();
    var g = window.lampac_gst;
    if (g && g.stop) g.stop();
    var card = s.card;
    var ep = isSerial(card) ? s.ep : null;
    var hash = stream.hash;
    var c = change = { hash: hash, audio: audio, id: o.id || '', label: o.label || '', pd: pd, job: null, timer: 0 };
    var mine = function () {
      return change === c && playdata() === pd && (session === s || side === s);
    };
    var bad = safe(function (why, dead) {
      if (change !== c) return;
      dropChange();
      if (dead) {
        s.bad[hash] = true;
        if (s.key) api('fail', { key: s.key, hash: hash, e: ep ? ep.e : '' });
      }
      Lampa.Noty.show(T('Раздача не открылась: {why}', { why: why }));
      releasesEvent();
    });
    c.timer = setTimeout(function () {
      bad(T('Раздача не отвечает'), true);
    }, TAKE_MAX);
    if (!ourPlayer()) Lampa.Noty.show(T('Включаем {label}…', { label: c.label }));
    changeEvent();
    Lampa.Torserver.hash({
      title: stream.title || titleOf(card),
      link: stream.magnet,
      poster: posterOf(card),
      data: { lampa: true, movie: card }
    }, safe(function (json) {
      if (!mine()) return;
      var got = String((json && json.hash) || hash).toLowerCase();
      filesOf(got, 0, safe(function (files) {
        if (!mine()) return;
        var f = fileFor(stream, files, ep);
        if (!f) return bad(ep ? T('В этой раздаче нет серии {e}', { e: ep.e }) : T('В этой раздаче нет видео'), true);
        var raw = Lampa.Torserver.stream(f.path, got, f.id).replace('&preload', '&play');
        var out = playable(raw, audio);
        alive({ url: out.url, url_orig: out.gst ? raw : '' }, mine, function () {
          if (!out.gst || typeof g.prepare !== 'function' || typeof g.open !== 'function') return taken(got, files, f, raw, out, null);
          c.job = g.prepare(raw, audio, safe(function (err, reason, url, id) {
            if (!mine()) return;
            if (err) return bad(g.reason ? g.reason(reason) : T('Раздача не отвечает'));
            out.url = url || out.url;
            taken(got, files, f, raw, out, id);
          }));
        }, function (why) {
          bad(why || T('Раздача не отвечает'), true);
        });
      }), safe(function (why) {
        bad(why, true);
      }), mine);
    }), safe(function () {
      bad(T('TorrServer не смог добавить эту раздачу'), true);
    }));

    function taken(got, files, f, raw, out, id) {
      clearTimeout(c.timer);
      change = null;
      if (session !== s) { // a release chosen by hand played: from now on it is auto-search's
        if (session && session.timer) clearTimeout(session.timer);
        session = s;
        side = null;
      }
      var inst = entry(s, stream);
      inst.url = out.url;
      inst.raw = raw;
      inst.gst = out.gst;
      s.hash = got;
      if (got !== hash) s.entries[got] = inst;
      if (o.tier) keepTier(card, o.tier);
      keepRelease(card, got);
      var wasGst = /\/gst\//.test(String(pd.url));
      named(inst, got);
      pd.id = f.id;
      if (out.gst && g && typeof g.open === 'function') g.open(raw, audio, out.url, id);
      else {
        if (wasGst && g && g.leave) g.leave();
        wantTrack = audio > 0 ? { n: audio, of: (stream.audio || []).length, until: Date.now() + 60000 } : null;
        Lampa.PlayerPanel.listener.send('quality', { name: stream.label || '', url: out.url }); // Lampa's own change of the link
      }
      if (ep) follows(stream, got, files, out.gst, audio);
      menu();
      pd.quality_switched = inst.name || stream.label || '';
      changeEvent();
      releasesEvent();
      told(card, stream, got, files);
    }
  }

  /** «Продолжить» and the memory of the title: this release from now on. */
  function told(card, stream, hash, files) {
    lineup(card, stream, hash, files, function (list) {
      var pd = playdata() || {};
      if (streamIds(pd) !== hash) return;
      var items = [];
      var item = null;
      each(list, function (x) {
        var copy = flat(x);
        copy.torrent_hash = hash;
        items.push(copy);
        if (x.id === pd.id) item = copy; // by now it may be the next episode
      });
      if (!item) return;
      tellRelease(card, releaseOf(card, stream));
      try {
        Lampa.Listener.send('torrent_file', { type: 'onenter', element: item, item: null, items: items, params: { movie: card, files: files }, mx_auto: true });
      } catch (e) { /* no listener */ }
    });
  }

  /** A stream the device plays itself starts with its first track: the one asked for is switched on. */
  function onTracks(e) {
    var w = wantTrack;
    var list = e && e.tracks;
    if (!w || !list || !list.length) return;
    wantTrack = null;
    if (Date.now() > w.until || list.length !== w.of || !list[w.n]) return;
    each(list, function (t) {
      t.enabled = false;
      t.selected = false;
    });
    list[w.n].enabled = true;
    list[w.n].selected = true;
  }

  // ------------------------------------------------------------------ the voices of the other releases
  //
  // player-ui's «Дорожки» shows under the file's own tracks those of the other checked releases. The server is asked for
  // releases with other voices only when that menu is opened.

  var VOICES_MAX = 12;
  var side = null; // the session of a release auto-search did not open: only for this menu until a voice is taken

  var LANGS = { rus: 'ru', ukr: 'uk', eng: 'en', bel: 'be', jpn: 'ja', kor: 'ko', chi: 'zh', zho: 'zh', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', spa: 'es', ita: 'it', pol: 'pl', tur: 'tr', por: 'pt', kaz: 'kk', cze: 'cs', ces: 'cs', hin: 'hi' };
  /* i18n-off: words of a track's name, never shown */
  var DUB = 'дубляж';
  var KINDS = [[/дубл[а-яё]*|dub(bed|bing|lyazh)?(?![a-z])/g, DUB], [/много[а-яё]*(\s+(проф[а-яё.]*|люб[а-яё.]*))?|(^|[^a-z])mvo(?![a-z])/g, 'многоголосый'],
    [/двух[а-яё]*|дво[йх][а-яё]*|(^|[^a-z])dvo(?![a-z])/g, 'двухголосый'], [/автор[а-яё]*|одного[а-яё]*|(^|[^a-z])avo(?![a-z])/g, 'авторский']];
  /* i18n-on */
  var NOISE = /(e-?)?ac-?3|dts(-?hd)?|true-?hd|atmos|he-?aac|aac|flac|opus|mp3|lpcm|pcm|vorbis|\d+([.,]\d+)?\s*(kbps|kbit\/s|kb\/s|кбит\/с|кбит|khz|кгц|hz|гц|ch|кан[а-яё.]*)|[1257]\.[012]|stereo|стерео|surround|русск[а-яё]*|russian|украинс[а-яё]*|ukrainian|закадр[а-яё]*|проф[а-яё.]*|озвуч[а-яё]*|перевод|полн[а-яё]*|(^|[^a-z])(rus|ukr|ru|uk|ua|ma)(?![a-z])/g;

  /** «DVO (Кубик в Кубе) AC3 192 kbps» → «DVO (Кубик в Кубе)». */
  function tidy(name) {
    return String(name || '').replace(/(^|[\s,|\/\[(@-])((e-?)?ac-?3|dts(-?hd)?( ma)?|true-?hd|atmos|he-?aac|aac|flac|opus|mp3|lpcm|pcm)(?=$|[\s,|\/\])@-])/gi, '$1')
      .replace(/\d+([.,]\d+)?\s*(kbps|kbit\/s|kb\/s|кбит\/с|кбит|khz|кгц|hz|гц)/gi, '').replace(/(^|[\s,|])[1257]\.[012](?=$|[\s,|])/g, '$1')
      .replace(/[(\[]\s*[)\]]/g, '').replace(/\s+/g, ' ').replace(/^[\s,|\/@·-]+|[\s,|\/@·-]+$/g, '');
  }

  function langOf(t) {
    var l = String((t && t.lang) || '').toLowerCase().split(/[-_]/)[0];
    l = LANGS[l] || (l === 'und' || l === 'unk' ? '' : l);
    if (!l && /рус|rus|дубл|dub|mvo|dvo|avo|много|двух|одно|автор/i.test((t && t.title) || '')) l = 'ru';
    return l;
  }

  /** A track by its voice: { lang, kind: «дубляж», who: the studio, name: what the menu says }. A track with no name of
   *  its own is what the release says of itself, when it is its only one in that language. */
  function voiceOf(t, stream, tracks) {
    var lang = langOf(t);
    var name = String((t && t.title) || '').replace(/\s+/g, ' ').trim();
    if (t && t.who) {
      var dub = /дубл|dub/i.test(t.who + ' ' + name);
      var studio = /^дубл/i.test(t.who) ? '' : t.who;
      return { lang: lang || 'ru', kind: dub ? DUB : '', who: plain(studio), name: studio && dub ? T('Дубляж') + ' · ' + studio : t.who, voice: t.who };
    }
    if (!name && lang === 'ru') {
      var n = 0;
      each(tracks, function (x) {
        if (langOf(x) === 'ru') n++;
      });
      if (n === 1 && stream && !/ориг|укр/i.test(stream.voice || '')) name = stream.voice || '';
    }
    var who = name.toLowerCase();
    var kind = '';
    each(KINDS, function (k) {
      if (who.search(k[0]) < 0) return;
      kind = kind || k[1];
      who = who.replace(k[0], ' ');
    });
    who = who.replace(NOISE, ' ').replace(/[^a-zа-яёіїєґ0-9]+/g, '');
    return { lang: lang, kind: kind, who: who, name: tidy(name), voice: who || kind === DUB ? tidy(name) : '' };
  }

  /** Voices are told apart by the studio; a bare «Дубляж» is any dubbing. The original is one, whoever names it how. */
  function knownVoice(list, v) {
    return !!first(list, function (x) {
      if (x.lang !== v.lang) return false;
      if (v.lang !== 'ru' && v.lang !== 'uk') return true;
      if (v.who || x.who) return v.who === x.who || (!v.who && (!v.kind || v.kind === x.kind));
      return v.kind === x.kind;
    });
  }

  /** The tracks of the file that plays, and which of them is on. */
  function nowTracks(s) {
    var g = window.lampac_gst;
    var own = byHash(s.view, s.hash);
    var list = (g && g.tracks && g.tracks()) || [];
    if (!list.length) list = (own && own.audio) || [];
    else withWho(list, own);
    return { list: list, stream: own, on: g && g.audio ? g.audio() : 0 };
  }

  /** The voice that plays, in another release: its track's number, -1 when it is not there. */
  function sameVoice(s, stream) {
    var now = nowTracks(s);
    var t = now.list[now.on];
    if (!t || !stream.audio || !stream.audio.length) return -1;
    var mine = voiceOf(t, now.stream, now.list);
    for (var i = 0; i < stream.audio.length; i++) if (knownVoice([mine], voiceOf(stream.audio[i], stream, stream.audio))) return i;
    return -1;
  }

  /** What the menu is about: the session of what plays, or one made for a release chosen by hand. */
  function voiceSession() {
    var pd = playdata();
    if (!pd || !on() || !inPlayer() || !canTorrent()) return null;
    var hash = streamIds(pd);
    if (!hash) return null;
    if (session && session.hash === hash) return session;
    if (side && side.pd === pd) {
      side.hash = hash;
      return side;
    }
    var card = pd.card || (page && page.card) || activeCard();
    if (!searchable(card)) return null;
    var ep = null;
    if (isSerial(card)) {
      ep = episodeOf(card, pd, hash);
      if (!ep) return null;
    }
    var known = page && page.view && String(page.card.id) === String(card.id) && (!ep || sameEpisode(page.ep, ep)) ? page : null;
    side = newSession(card, known ? known.key : '', ep, known ? known.view : null, hash);
    side.pd = pd;
    side.hash = hash;
    side.base = pd.quality && typeof pd.quality === 'object' && !Array.isArray(pd.quality) ? pd.quality : null;
    var now = entry(side, byHash(side.view, hash) || { hash: hash, label: T('Сейчас'), tier: '' });
    now.url = pd.url;
    now.gst = !!pd.url_orig && pd.url !== pd.url_orig;
    now.raw = pd.url_orig || pd.url;
    return side;
  }

  /** The server has nothing more to tell about this title's releases. */
  function settled(s) {
    var v = s.view;
    if (!v) return !!s.over;
    if (working(v)) return !!s.over;
    if (v.state !== 'ready') return true;
    return !!(s.over || (v.ladder_done && (!s.wants || v.voices_done !== false)));
  }

  /** For player-ui's «Дорожки»: { list: [{ id, lang, name, release, on }], busy, now: { lang, name } of the track that
   *  plays }, null where there is nothing to offer. open: the menu is on screen — the server is asked for more voices. */
  function voices(open) {
    var s = voiceSession();
    if (!s) return null;
    if (open && !s.wants) {
      s.wants = true;
      s.until = 0;
      s.over = false;
      refresh(true, s);
    }
    var now = nowTracks(s);
    var had = [];
    each(now.list, function (t) {
      had.push(voiceOf(t, now.stream, now.list));
    });
    var tier = (now.stream && now.stream.tier) || (s.view && s.view.pick && s.view.pick.tier) || '';
    var ep = isSerial(s.card) ? s.ep : null;
    var streams = [];
    var seen = {};
    seen[s.hash] = true;
    each([].concat((s.view && s.view.ladder) || [], (s.view && s.view.voices) || []), function (st) {
      if (!st.hash || seen[st.hash] || s.bad[st.hash] || !st.magnet || !(st.audio && st.audio.length) || !has(st, ep)) return;
      seen[st.hash] = true;
      streams.push(st);
    });
    // the quality that plays first: the picture stays as it is
    streams = streams.filter(function (st) { return st.tier === tier; }).concat(streams.filter(function (st) { return st.tier !== tier; }));
    var pref = voice() === 'orig' ? String(s.card.original_language || '') : voice() === 'any' ? '' : 'ru';
    var mine = [];
    var rest = [];
    each(streams, function (st) {
      each(st.audio, function (t, i) {
        var v = voiceOf(t, st, st.audio);
        if (knownVoice(had, v)) return;
        had.push(v);
        (v.lang === pref ? mine : rest).push({
          id: st.hash + ':' + i,
          lang: v.lang,
          name: voiceText(v.name),
          release: [st.label, noteText(sizeOf(st.note))].filter(Boolean).join(' · '),
          on: !!change && change.id === st.hash + ':' + i
        });
      });
    });
    var own = now.list[now.on] && voiceOf(now.list[now.on], now.stream, now.list);
    return { list: mine.concat(rest).slice(0, VOICES_MAX), busy: !settled(s), now: own ? { lang: own.lang, name: voiceText(own.name) } : null };
  }

  function sizeOf(note) {
    return String(note || '').split(' · ').pop();
  }

  function takeVoice(id) {
    var s = voiceSession();
    var m = /^([0-9a-f]{40}):(\d+)$/i.exec(String(id));
    if (!s || !m) return false;
    var stream = byHash(s.view, m[1]);
    var t = stream && stream.audio && stream.audio[Number(m[2])];
    if (!t) return false;
    if (change && change.id === id) return true;
    keepVoice(s.card, voiceOf(t, stream, stream.audio));
    swapTo(s, stream, Number(m[2]), { id: id, label: voiceText(voiceOf(t, stream, stream.audio).name) || stream.label });
    return true;
  }

  /** The next episodes and seasons are looked for in this voice. */
  function keepVoice(card, v) {
    if (v && v.lang === 'ru') remember(card, { v: v.voice });
  }

  /** What plays stays: another release on its way is not wanted any more. n: a track of this file chosen by hand. */
  function stay(n) {
    dropChange();
    var s = typeof n === 'number' ? voiceSession() : null;
    if (!s) return;
    var now = nowTracks(s);
    if (now.list[n]) keepVoice(s.card, voiceOf(now.list[n], now.stream, now.list));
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
        copy.id = f.id;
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

  // ------------------------------------------------------------------ a download (player-ui, src/dl/get.tsx)

  var FIND_MAX = 90000; // the search for what to download
  var FIND_LOST = 4; // asks in a row without an answer

  /** Every voice of a checked release as [{ lang, name, voice, track }]; track -1: its tracks are not known. */
  function voicesIn(st) {
    var out = [];
    each(st.audio, function (t, i) {
      var v = voiceOf(t, st, st.audio);
      if (knownVoice(out, v)) return;
      v.track = i;
      out.push(v);
    });
    if (!out.length) {
      each(st.studios && st.studios.length ? st.studios : [st.voice], function (who) {
        var v = voiceOf({ who: who || '', lang: /ориг/i.test(who || '') ? 'en' : /укр/i.test(who || '') ? 'uk' : 'ru' }, st, []);
        v.track = -1;
        if (!knownVoice(out, v)) out.push(v);
      });
    }
    return out;
  }

  /** The releases a download is made of, nothing is played. on(r) with every answer of the server:
   *  { state: 'work' | 'ready' | 'none' | 'error', step, busy, releases: [{ the server's stream, by: { voice id: track } }],
   *  voices: [{ id, lang, name }], mine: the id of the voice this person listens to in this title }.
   *  Returns { stop(), keep(voice id) }, null where there is no auto-search. */
  function find(card, ep, told) {
    if (!on() || !searchable(card) || !canTorrent()) return null;
    var serial = isSerial(card);
    var f = { key: '', view: null, timer: 0, until: Date.now() + FIND_MAX, off: false, again: false, lost: 0, voices: [] };
    var ids = function (st) {
      var by = {};
      each(voicesIn(st), function (v) {
        var was = first(f.voices, function (x) { return knownVoice([x], v); });
        if (!was) {
          was = v;
          was.id = v.lang + ':' + (v.who || v.kind || '') + ':' + f.voices.length;
          f.voices.push(was);
        }
        if (by[was.id] === undefined) by[was.id] = v.track;
      });
      return by;
    };
    var tell = function (busy, error) {
      var v = f.view;
      var seen = {};
      var list = [];
      each(v ? [].concat(v.pick || [], v.ladder || [], v.voices || []) : [], function (st) {
        if (!st.hash || !st.magnet || seen[st.hash] || !has(st, serial ? ep : null)) return;
        seen[st.hash] = true;
        var r = {};
        for (var k in st) r[k] = st[k];
        r.by = ids(st);
        list.push(r);
      });
      var who = plain(studioOf(card));
      var mine = who && first(f.voices, function (x) { return x.who === who || plain(x.voice) === who; });
      told({
        state: list.length ? 'ready' : busy ? 'work' : error ? 'error' : 'none',
        step: error ? T('Сервер автопоиска не ответил') : stepText(v),
        busy: busy,
        releases: list,
        voices: f.voices.map(function (x) { return { id: x.id, lang: x.lang, name: voiceText(x.name) }; }),
        mine: mine ? mine.id : ''
      });
    };
    var got = safe(function (v) {
      if (f.off) return;
      f.lost = v ? 0 : f.lost + 1;
      if (v && v.state === 'none' && !f.again) { // the server forgot the title
        f.again = true;
        f.key = '';
        return ask();
      }
      if (v && v.key) f.key = v.key;
      if (v && v.state && v.state !== 'busy') f.view = v;
      var more = !v || v.state === 'busy' || working(v) || (ready(v) && !(v.ladder_done && v.voices_done !== false));
      if (Date.now() > f.until || f.lost >= FIND_LOST) more = false;
      tell(more, f.lost >= FIND_LOST && !f.view);
      if (more) f.timer = setTimeout(ask, ready(f.view) ? VOICES_POLL : WAIT_POLL);
    });
    var ask = safe(function () {
      if (f.off) return;
      if (!f.key) return prepare(card, serial ? ep : null, true, got, true);
      api('state', taste(card, { key: f.key, e: serial && ep ? ep.e : '' }), got, function () {
        got(null);
      }, 8000);
    });
    f.timer = setTimeout(ask, 0);
    return {
      stop: function () {
        f.off = true;
        clearTimeout(f.timer);
      },
      keep: function (id) {
        keepVoice(card, first(f.voices, function (x) { return x.id === id; }));
      }
    };
  }

  // ------------------------------------------------------------------ the open player: another release in place
  //
  // An episode the playing release lacks (player-ui's «Серии», the one after its last) and a video that is lost: the
  // player stays, the picture is paused, player-ui says what is going on («Включаем серию», «Восстанавливаем видео»).
  // The release is found (or the same one added again), opened in TorrServer and its file read a little; only then the
  // video changes, the way Lampa itself changes episodes (PlayerPlaylist «select»). What went wrong before that leaves
  // the player as it was. player-ui reads hopState() at every 'mx-auto-hop' event.

  var HOP_SEARCH = 60000; // the search for a release
  var HOP_OPEN = 45000; // one release: its hash, its files, the first bytes of the file
  var HOP_TRIES = 3; // releases tried in a row
  var RESCUE_MAX = 3; // rescues of one video in a row
  var RESCUE_FRESH = 600000; // a video that played this long after a rescue starts the count again
  var VIDEO = /\.(mkv|mp4|avi|m4v|mov|ts|m2ts|webm|wmv|flv|mpg|mpeg|vob|ogm|divx)$/i;
  var SUBS = /\.(srt|vtt|ass|ssa|sub)$/i;

  var hop = null; // { kind: 'episode' | 'rescue', card, ep, at, began, stage: 'search' | 'open' | 'failed', step, … }
  var saves = { key: '', n: 0, at: 0 };

  function video() {
    try {
      return Lampa.PlayerVideo.video() || null;
    } catch (e) {
      return null;
    }
  }

  function ourPlayer() {
    return !!window.lampac_player_ui_active;
  }

  /** The player is open and plays torrents itself (an external player can't be switched from here). */
  function inPlayer() {
    try {
      if (!Lampa.Player.opened() || !playdata()) return false;
      var where = Lampa.Storage.field('player_torrent');
      return !where || where === 'inner' || where === 'lampa' || where === 'ios';
    } catch (e) {
      return false;
    }
  }

  function tellPlayer(name) {
    try {
      var e = document.createEvent('Event');
      e.initEvent(name, false, false);
      window.dispatchEvent(e);
    } catch (x) { /* nobody listens */ }
  }

  function hopEvent() {
    tellPlayer('mx-auto-hop');
  }

  /** The other releases of what plays: more is known (or one is on its way). */
  function releasesEvent() {
    tellPlayer('mx-auto-releases');
  }

  function hopState() {
    var h = hop;
    if (!h) return null;
    return {
      kind: h.kind,
      kicker: h.stage === 'failed' ? T('Видео не отвечает') : h.kind === 'rescue' ? T('Восстанавливаем видео') : T('Включаем серию'),
      title: h.ep ? epText(h.ep) : titleOf(h.card),
      step: h.step,
      began: h.began,
      failed: h.stage === 'failed'
    };
  }

  function say(h, step) {
    if (hop !== h || h.step === step) return;
    h.step = step;
    hopEvent();
  }

  function newHop(kind, card, ep, at) {
    dropHop();
    dropChange();
    var h = hop = { kind: kind, card: card, ep: ep, at: at || 0, began: Date.now(), until: 0, stage: '', step: '', key: '', view: null,
      bad: {}, told: {}, tries: 0, silent: 0, resume: false, timer: 0, giveup: null };
    h.timer = setInterval(safe(function () {
      if (hop !== h || h.stage === 'failed' || !h.until || Date.now() < h.until) return;
      if (h.stage === 'open') hopBad(h, h.hash);
      else hopFail(h, T('Автопоиск не успел найти раздачу'));
    }), 1000);
    return h;
  }

  function dropHop() {
    var h = hop;
    if (!h) return;
    hop = null;
    clearInterval(h.timer);
    hopEvent();
  }

  /** «Отмена», «Назад» over the wait: the episode that played goes on; a lost video has nothing to go on with. */
  function cancelHop() {
    var h = hop;
    if (!h) return false;
    dropHop();
    if (h.kind === 'rescue') Lampa.Player.close();
    else if (h.resume) Lampa.PlayerVideo.play();
    return true;
  }

  function retryHop() {
    var h = hop;
    if (!h || h.stage !== 'failed') return;
    dropHop();
    saves.n = 0;
    rescue({ at: h.at });
  }

  function hopFail(h, why) {
    if (hop !== h) return;
    if (h.kind === 'episode') {
      dropHop();
      if (h.resume) Lampa.PlayerVideo.play();
      Lampa.Noty.show(T('{why}. {ep} не включилась', { why: why, ep: epText(h.ep) }));
      return;
    }
    // an app can hand the file to another player (gst.js asks); elsewhere the person decides: again or close
    if (h.giveup && (!ourPlayer() || window.AndroidJS)) {
      dropHop();
      return h.giveup();
    }
    h.stage = 'failed';
    h.step = '';
    say(h, why);
    if (!ourPlayer()) Lampa.Noty.show(why);
  }

  function hopEpisode(card, ep) {
    var v = video();
    var h = newHop('episode', card, ep, 0);
    h.resume = !!v && !v.paused && !v.ended;
    if (h.resume) Lampa.PlayerVideo.pause();
    hopAsk(h);
    return true;
  }

  function hopAsk(h) {
    if (hop !== h) return;
    if (h.stage !== 'search') {
      h.stage = 'search';
      h.until = Date.now() + HOP_SEARCH;
    }
    say(h, stepText(null));
    prepare(h.card, h.ep, true, function (v) {
      hopView(h, v);
    });
  }

  function hopView(h, v) {
    if (hop !== h || h.stage !== 'search') return;
    if (v && v.key) h.key = v.key;
    var pick = hopPick(h, v);
    if (pick) return hopOpen(h, v, pick);
    // the server still names the release that has just failed here: it is told, and gives the next one
    if (ready(v) && h.bad[v.pick.hash] && !h.told[v.pick.hash]) return hopTell(h, v.pick.hash);
    if (!v && h.silent++ > 3) return hopFail(h, T('Сервер автопоиска не ответил'));
    if (v && !working(v)) return hopFail(h, (!ready(v) && serverText(v.step)) || T('Подходящих раздач нет'));
    if (v) say(h, stepText(v));
    setTimeout(safe(function () {
      if (hop !== h || h.stage !== 'search') return;
      if (!h.key) return hopAsk(h);
      api('state', taste(h.card, { key: h.key, e: h.ep ? h.ep.e : '' }), function (nv) {
        if (nv && nv.state === 'none') return hopAsk(h); // the server forgot it: ask again
        hopView(h, nv);
      }, function () {
        hopView(h, null);
      }, 8000);
    }), WAIT_POLL);
  }

  /** The release to open: the server's pick, else another checked one that has the episode. */
  function hopPick(h, v) {
    if (fits(v, h.ep) && !h.bad[v.pick.hash]) return v.pick;
    if (!v || working(v)) return null;
    return first(v.ladder, function (st) {
      return st.hash && st.magnet && !h.bad[st.hash] && has(st, h.ep);
    });
  }

  function hopTell(h, hash) {
    h.told[hash] = true;
    h.stage = 'search';
    h.until = Date.now() + HOP_SEARCH;
    api('fail', { key: h.key, hash: hash, e: h.ep ? h.ep.e : '' }, function (v) {
      if (v && v.state === 'none') return hopAsk(h);
      hopView(h, v);
    }, function () {
      hopView(h, null);
    }, 10000);
  }

  /** This release did not open here: the next one, a few at most. */
  function hopBad(h, hash) {
    if (hop !== h) return;
    if (hash) h.bad[hash] = true;
    h.pass = 0; // what is still on its way for that release says nothing now
    // a release picked by hand, or auto-search off: there is no other one to take by itself
    if (++h.tries >= HOP_TRIES || !on() || !searchable(h.card) || (isSerial(h.card) && !h.ep)) return hopFail(h, T('Раздача не отвечает'));
    say(h, T('Раздача не ответила — включаем следующую'));
    if (h.key && hash) return hopTell(h, hash);
    h.stage = '';
    hopAsk(h);
  }

  function hopOpen(h, v, stream) {
    h.view = v;
    var pass = opening(h, stream.hash);
    say(h, streamLine(stream));
    added(h, pass, stream, function (hash, files) {
      var f = fileFor(stream, files, h.ep);
      if (!f) return hopBad(h, stream.hash);
      lineup(h.card, stream, hash, files, function (list) {
        if (!pass()) return;
        var item = first(list, function (x) {
          return x.id === f.id;
        });
        if (!item) return hopBad(h, stream.hash);
        alive(item, pass, function () {
          var was = session;
          var s = newSession(h.card, v.key || h.key, h.ep, v, hash);
          // «Назад» goes to the page, not to the file list of the release that played before
          s.list = !!(was && was.list) || !!document.querySelector('.modal .torrent-files');
          if (was && was.timer) clearTimeout(was.timer);
          session = s;
          keepRelease(h.card, hash);
          swap(h, list, item, h.at);
          tellRelease(h.card, releaseOf(h.card, stream));
          try {
            Lampa.Listener.send('torrent_file', { type: 'onenter', element: item, item: null, items: list, params: { movie: h.card, files: files }, mx_auto: true });
          } catch (e) { /* no listener */ }
        }, function () {
          hopBad(h, stream.hash);
        });
      });
    });
  }

  /** The release is being opened; the function given back says whether that is still what the hop waits for. */
  function opening(h, hash) {
    var id = h.pass = Math.random();
    h.stage = 'open';
    h.hash = hash;
    h.until = Date.now() + HOP_OPEN;
    return function () {
      return hop === h && h.pass === id;
    };
  }

  /** TorrServer gets the release (again) and gives its files. */
  function added(h, pass, stream, done) {
    var bad = safe(function () {
      if (pass()) hopBad(h, stream.hash);
    });
    Lampa.Torserver.hash({
      title: stream.title || titleOf(h.card),
      link: stream.magnet,
      poster: posterOf(h.card),
      data: { lampa: true, movie: h.card }
    }, safe(function (json) {
      if (!pass()) return;
      var hash = String((json && json.hash) || stream.hash).toLowerCase();
      filesOf(hash, 0, safe(function (files) {
        if (pass()) done(hash, files);
      }), bad, pass);
    }), bad);
  }

  /** The file gives its first bytes: through /gst/ its probe (gst.js's own cache is warm then), else the stream itself. */
  function alive(item, pass, ok, bad) {
    var tries = 0;
    var why = '';
    var go = safe(function () {
      if (!pass()) return;
      var no = safe(function (left) {
        if (!pass()) return;
        // a release just added has not read the file's head yet: a few tries within the stage's time
        if (left !== false && ++tries < 6) return setTimeout(go, 2000);
        bad(why);
      });
      var yes = safe(function () {
        if (pass()) ok();
      });
      var raw = item.url_orig || item.url;
      if (!item.url_orig) return touch(String(raw).replace('&preload', '&play'), yes, no);
      var net = new Lampa.Reguest();
      net.timeout(HOP_OPEN);
      net.native(account(host() + '/gst/probe?linkencode=' + encodeURIComponent(Lampa.Base64.encode(raw))), function (r) {
        var g = window.lampac_gst;
        var probe = r;
        try {
          if (typeof r === 'string') probe = JSON.parse(r);
        } catch (e) { /* not a probe */ }
        if (!probe || !probe.tracks) return no();
        // a picture this browser can't show: another release, at once
        why = (g && typeof g.blocked === 'function' && g.blocked(probe)) || '';
        if (why) return no(false);
        yes();
      }, no, false, { dataType: 'text' });
    });
    go();
  }

  function sameOrigin(url) {
    var a = document.createElement('a');
    a.href = url;
    return a.protocol + '//' + a.host === location.protocol + '//' + location.host;
  }

  /** The stream's first bytes. A TorrServer elsewhere is not asked: its answers need not be readable from here. */
  function touch(url, ok, bad) {
    if (!sameOrigin(url)) return ok();
    var x = new XMLHttpRequest();
    var over = false;
    var end = function (fn) {
      if (over) return;
      over = true;
      fn();
    };
    x.open('GET', url, true);
    x.timeout = HOP_OPEN;
    x.setRequestHeader('Range', 'bytes=0-65535');
    x.setRequestHeader('Cache-Control', 'no-cache'); // the browser's copy of these bytes says nothing about TorrServer
    x.onprogress = function () {
      if (x.status !== 200 && x.status !== 206) return;
      end(ok); // it flows: a server without ranges must not send the whole film here
      if (x.status === 200) x.abort();
    };
    x.onload = function () {
      end(x.status === 200 || x.status === 206 ? ok : bad);
    };
    x.onerror = x.ontimeout = function () {
      end(bad);
    };
    x.send();
  }

  function flat(item) {
    var copy = {};
    for (var k in item) if (k !== 'playlist') copy[k] = item[k];
    return copy;
  }

  /** The release's videos as Lampa's own file list makes them for the player: episodes with their names, stills, progress. */
  function lineup(card, stream, hash, files, done) {
    var order = function (p) {
      return p.replace(/\d+/g, function (m) {
        return m.length > 3 ? m : ('000' + m).slice(-4);
      });
    };
    var plays = [];
    each(files, function (f) {
      if (VIDEO.test(f.path || '')) plays.push({ id: f.id, path: f.path, length: f.length });
    });
    plays.sort(function (a, b) {
      return order(a.path).localeCompare(order(b.path));
    });
    var ts = Lampa.Torserver;
    if (typeof ts.clearFileName === 'function') ts.clearFileName(plays);
    var serial = isSerial(card);
    // Lampa's parser reads the card's full form; a card from a row of the main page is shorter
    var movie = {};
    for (var k in card) movie[k] = card[k];
    movie.original_title = originalOf(card) || titleOf(card);
    if (serial && !movie.number_of_seasons) movie.number_of_seasons = 1;
    var audio = voiceIndex(stream.audio, card, stream.voice);
    var seasons = [];
    each(plays, function (f) {
      var info = {};
      try {
        info = ts.parse({ movie: movie, files: plays, filename: f.path_human || f.path, path: f.path }) || {};
      } catch (e) { /* no numbers */ }
      // the server read the episodes when it checked the release: its numbers win
      var known = first(stream.episodes, function (x) {
        return x[2] === f.id;
      });
      f.season = serial ? (known ? known[0] : info.season) || 0 : 0;
      f.episode = serial ? (known ? known[1] : info.episode) || 0 : 0;
      f.hashed = info.hash;
      if (f.season && f.episode && seasons.indexOf(f.season) < 0) seasons.push(f.season);
    });
    var made = false;
    var make = safe(function (data) {
      if (made) return;
      made = true;
      var out = [];
      each(plays, function (f) {
        out.push(lineItem(card, hash, files, f, data && data[f.season], audio));
      });
      done(out);
    });
    if (!seasons.length || !Lampa.Api || !Lampa.Api.seasons) return make(null);
    setTimeout(make, 4000); // the names can wait for the next time, the video can't
    try {
      Lampa.Api.seasons(card, seasons, make);
    } catch (e) {
      make(null);
    }
  }

  function lineItem(card, hash, files, f, season, audio) {
    var numbered = f.season > 0 && f.episode > 0;
    var tl = Lampa.Timeline;
    var view = numbered ? tl.watchedEpisode(card, f.season, f.episode, true) :
      tl.view(f.hashed || Lampa.Utils.hash(f.path), !isSerial(card) && tl.link ? tl.link(card) : null);
    var ep = numbered && season ? first(season.episodes, function (x) {
      return x.episode_number === f.episode;
    }) : null;
    var raw = Lampa.Torserver.stream(f.path, hash, f.id).replace('&preload', '&play');
    var out = playable(raw, audio);
    var item = {
      id: f.id, path: f.path, path_human: f.path_human, folder_name: f.folder_name, length: f.length,
      exe: f.path.split('.').pop().toLowerCase(),
      season: f.season, episode: f.episode,
      title: String((ep && ep.name) || (isSerial(card) ? f.path_human : titleOf(card)) || f.path).replace(/<[^>]*>?/gm, ''),
      first_title: titleOf(card), card: card,
      size: Lampa.Utils.bytesToSize(f.length),
      url: out.url,
      timeline: view,
      subtitle: f.episode ? Lampa.Lang.translate('torrent_serial_episode') + ': ' + f.episode : '',
      subtitles: subsFor(f, files, hash),
      viewed: function (time) {
        if (Lampa.Storage.field('torrserver_tracktimecode')) Lampa.Torserver.viewedSet(hash, f.id, time);
      }
    };
    item.fname = item.title;
    var minutes = (ep && ep.runtime) || runtimeOf(card);
    if (view && !view.duration && minutes) view.duration = minutes * 60;
    if (ep && (ep.still_path || ep.img)) item.img = item.thumbnail = ep.still_path ? Lampa.Api.img(ep.still_path) : ep.img;
    if (out.gst) {
      item.url_orig = raw;
      item.hls_type = 'hlsjs';
      item.hls_manifest_timeout = 90000;
    } else {
      item.torrent_hash = hash;
    }
    return item;
  }

  /** The subtitle files that lie beside the video under its name. */
  function subsFor(f, files, hash) {
    var name = f.path.split('/').pop().replace(/\.[^.]+$/, '');
    var out = [];
    each(files, function (x) {
      var path = x.path || '';
      if (!SUBS.test(path) || path.split('/').pop().indexOf(name) !== 0) return;
      out.push({ label: path.split('/').slice(1, -1).join(' - '), url: Lampa.Torserver.stream(path, hash, x.id).replace('&preload', '&play'), index: out.length });
    });
    return out.length ? out : false;
  }

  /** The video changes the way Lampa changes episodes. at: the second to go on from (a rescue). */
  function swap(h, list, item, at) {
    var start = flat(item);
    start.playlist = list; // gst.js keeps the list a play came with, not the last release's
    if (at > 5) startAt(start, at);
    dropHop();
    Lampa.PlayerPlaylist.set(list);
    Lampa.PlayerPlaylist.listener.send('select', { playlist: list, item: start, position: list.indexOf(item) });
  }

  function startAt(item, at) {
    var tl = item.timeline = item.timeline || {};
    var percent = tl.percent;
    tl.time = at;
    // Lampa may ask «Продолжить с …?» or start from the beginning by its setting: a rescued video just goes on
    if (Lampa.Storage.field('player_timecode') === 'ask') {
      tl.percent = 0;
      setTimeout(function () {
        if (!tl.percent) tl.percent = percent;
      }, 1500);
    }
    var n = 0;
    var timer = setInterval(safe(function () {
      var v = video();
      var there = v && v.duration > 0 && v.currentTime > 0;
      if (++n > 120 || (there && v.currentTime >= at - 5)) return clearInterval(timer);
      if (!there || v.currentTime > at) return;
      if (n < 4) return; // Lampa's own way first
      clearInterval(timer);
      v.currentTime = Math.min(at, v.duration - 5);
    }), 500);
  }

  // ------------------------------------------------------------------ a lost video

  /**
   * The video that plays is lost (gst.js: the stream did not start or stalled for good; guardTick: a direct one).
   * o: { at: seconds, cold: it never started, data: its play data, giveup: what to do when nothing helps }.
   * true: taken care of here. The same release is added again first (TorrServer may have let it go), then others.
   */
  function rescue(o) {
    o = o || {};
    if (hop) return true;
    var pd = playdata();
    if (!pd || !Lampa.Player.opened()) return reopen(o);
    var hash = streamIds(pd);
    if (!hash || !inPlayer() || !canTorrent()) return false;
    var card = pd.card || (session && session.card) || activeCard();
    if (!card || !card.id) return false;
    var v = video();
    var ep = isSerial(card) && Number(pd.season) && Number(pd.episode) ? { s: Number(pd.season), e: Number(pd.episode) } : null;
    var key = cardKey(card) + (ep ? ' ' + ep.s + 'x' + ep.e : '');
    if (saves.key !== key || Date.now() - saves.at > RESCUE_FRESH) saves = { key: key, n: 0, at: 0 };
    saves.at = Date.now();
    var h = newHop('rescue', card, ep, o.at || (v && v.currentTime) || 0);
    h.giveup = o.giveup || null;
    var s = session && String(session.card.id) === String(card.id) ? session : null;
    if (s && s.key && (!ep || !s.ep || s.ep.s === ep.s)) h.key = s.key;
    log('rescue', key, 'n=' + (saves.n + 1), 'at=' + Math.round(h.at));
    if (++saves.n > RESCUE_MAX) hopFail(h, T('Раздача не отвечает'));
    // auto-search picked it and it never started, or it was brought back once already: the next release
    else if ((saves.n > 1 || (o.cold && s && byHash(s.view, hash))) && on()) hopBad(h, hash);
    else again(h, pd, hash);
    return true;
  }

  /** The same release and file once more, from the same second. */
  function again(h, pd, hash) {
    var raw = rawOf(pd);
    var known = byHash(session && session.view, hash);
    var stream = { hash: hash, title: (known && known.title) || '', magnet: (known && known.magnet) || linkOf(h.card, hash) || 'magnet:?xt=urn:btih:' + hash };
    var pass = opening(h, hash);
    say(h, T('Раздача пропала — подключаем её снова…'));
    if (!raw) return hopBad(h, hash);
    added(h, pass, stream, function () {
      var item = flat(pd);
      var g = window.lampac_gst;
      if (/\/gst\/(start\.m3u8|\d+\/)/.test(String(pd.url)) && g) {
        item.url_orig = raw;
        item.url = g.startUrl(raw, Number((String(pd.url).match(/[?&]audio=(\d+)/) || [])[1]) || 0);
        item.hls_type = 'hlsjs';
        item.hls_manifest_timeout = 90000;
      } else if (!/\/(gst|abr)\//.test(String(pd.url))) {
        item.url = raw; // not its «&preload» form: that one answers 200 for a file that gives nothing
      }
      alive(item, pass, function () {
        var list = [];
        try {
          each(Lampa.PlayerPlaylist.get(), function (x) {
            list.push(flat(x));
          });
        } catch (e) { /* no list */ }
        swap(h, list.length ? list : [flat(item)], item, h.at);
      }, function () {
        hopBad(h, hash);
      });
    });
  }

  /** TorrServer's own link of what plays ('' when it can't be told). */
  function rawOf(pd) {
    var src = [pd.url_orig, pd.url];
    for (var i = 0; i < src.length; i++) {
      var u = String(src[i] || '');
      var m = u.match(/[?&]linkencode=([^&#\s]+)/);
      try {
        if (m) u = Lampa.Base64.decode(decodeURIComponent(m[1]));
      } catch (e) { /* not ours */ }
      if (/[?&]link=[0-9a-fA-F]{40}/.test(u) || /\/gst\/[0-9a-fA-F]{40}\//.test(u)) return u.replace(/&(preload|stat|m3u)/g, '&play');
    }
    return '';
  }

  /** The magnet movixio-ui keeps for a release the person watches. */
  function linkOf(card, hash) {
    try {
      var r = window.mx_watch.get(card);
      return r && r.hash === hash ? r.link || '' : '';
    } catch (e) {
      return '';
    }
  }

  /** gst.js could not open the file auto-search pressed (its player is closed again, the card is on screen): the next
   *  release, as when TorrServer does not take one. */
  function reopen(o) {
    var s = session;
    if (!s || !on() || !o.data) return false;
    var stream = byHash(s.view, s.first);
    var card = activeCard();
    if (!stream || streamIds(o.data) !== stream.hash || !card || String(card.id) !== String(s.card.id)) return false;
    session = null;
    nextRelease({ card: s.card, key: s.key, stream: stream, ep: s.ep, retries: s.retries || 0 }, T('Раздача не ответила — включаем следующую'));
    return true;
  }

  // Direct streams (an MP4, the app's own player) have nobody to look after them; gst.js looks after its own.
  var GUARD_START = 45000;
  var GUARD_STALL = 25000;
  var guard = null; // { timer, at: the last time something moved, pos, end, moved, asked, checked }

  function guardStop() {
    if (guard) clearInterval(guard.timer);
    guard = null;
  }

  function guardStart(data) {
    guardStop();
    if (data.iptv || data.tv || !streamIds(data) || !inPlayer()) return;
    guard = { at: Date.now(), pos: -1, end: -1, moved: false, asked: 0, checked: false };
    guard.timer = setInterval(safe(guardTick), 1000);
  }

  function bufferEnd(v) {
    try {
      return v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
    } catch (e) {
      return 0;
    }
  }

  function guardTick() {
    var g = guard;
    var pd = playdata();
    var v = video();
    if (!g || !pd) return guardStop();
    var now = Date.now();
    if (hop || !v || document.hidden || /\/(gst|abr)\//.test(String(pd.url))) {
      g.at = now;
      return;
    }
    if (v.error && !g.checked) {
      g.checked = true;
      var lost = safe(function () {
        if (guard === g) rescue({ at: v.currentTime || 0, cold: !g.moved });
      });
      // 2: the network gave the stream up; 4 says both «no such file» and «can't play it»: the stream is asked
      if (v.error.code === 2) return lost();
      if (v.error.code === 4) touch(String(pd.url).replace('&preload', '&play'), function () {}, lost);
      return;
    }
    if (g.checked) return;
    var pos = v.currentTime || 0;
    var end = bufferEnd(v);
    if (pos !== g.pos || end > g.end + 0.2 || (v.paused && (g.moved || v.readyState >= 2))) {
      if (g.pos >= 0 && pos > g.pos) g.moved = true;
      g.pos = pos;
      g.end = end;
      g.at = now;
      g.asked = 0;
      return;
    }
    if (now - g.at < (g.moved ? GUARD_STALL : GUARD_START)) return;
    // a slow release that still loads gets more time, twice
    var hash = streamIds(pd);
    g.at = now - (g.moved ? GUARD_STALL : GUARD_START) + 15000;
    var late = g.asked++ >= 2;
    torrents({ action: 'get', hash: hash }, safe(function (json) {
      if (guard !== g || (!late && json && json.download_speed > 65536)) return;
      rescue({ at: v.currentTime || 0, cold: !g.moved });
    }), safe(function () {
      if (guard === g) rescue({ at: v.currentTime || 0, cold: !g.moved });
    }));
  }

  // ------------------------------------------------------------------ an episode chosen in the player's «Серии»

  /** player-ui lists every season of the series in its «Серии» (not only the release's files) when this is true. */
  function fullList(card) {
    return !!card && on() && episodesOn() && isSerial(card) && searchable(card) && canTorrent();
  }

  /** The next episode, which the playing release lacks, is close: its release is found and checked beforehand. */
  function warm(card, s, e) {
    var ep = { s: parseInt(s, 10), e: parseInt(e, 10) };
    if (!fullList(card) || !(ep.s > 0 && ep.e > 0)) return false;
    prepare(card, ep, true, function () {});
    return true;
  }

  /** An episode of the player's full list that the playing release lacks: it changes in the open player. Where the
   *  player can't be switched from here (an external one) the old way: the player closes (TimeCode keeps the place),
   *  the series' page runs «Смотреть» for that episode. The page is the one under the player, else it is opened; a
   *  release list Lampa left behind the player goes first. */
  function fromPlayer(card, s, e) {
    var ep = { s: parseInt(s, 10), e: parseInt(e, 10) };
    if (!fullList(card) || !(ep.s > 0 && ep.e > 0)) return false;
    if (ourPlayer() && inPlayer()) return hopEpisode(card, ep);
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
      'body.mxa-auto .modal .torrent-files,body.mxa-auto .modal .modal__title,.modal.mxa-unseen{visibility:hidden}' +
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
      // cancelled on the player's first screen (player-ui): the list pressed for the person goes with it
      window.addEventListener('mx-opening-cancel', safe(function () {
        if (!session || !session.list) return;
        if (document.querySelector('.modal .torrent-files')) Lampa.Controller.toggle('modal');
        onPlayerClose({ data: true });
      }));
      Lampa.Player.listener.follow('destroy', safe(onPlayerDestroy));
      Lampa.Player.listener.follow('close', safe(onPlayerClose));
    }
    if (Lampa.PlayerVideo && Lampa.PlayerVideo.listener) Lampa.PlayerVideo.listener.follow('tracks', safe(function (e) {
      setTimeout(safe(function () {
        onTracks(e);
      }), 0); // Lampa's panel has the list by then
    }));
    // a track of the file that plays is chosen: another release is not wanted any more
    window.addEventListener('mx-gst-switch', safe(function () {
      var g = window.lampac_gst;
      if (change && g && g.switching && g.switching()) dropChange();
    }));
    log('ready', VERSION);
  }

  window.mx_auto = {
    version: VERSION,
    on: on,
    play: function (card, ep) {
      if (!card || !usable(card, true)) return false;
      play(card, playButton(), ep || null);
      return true;
    },
    // the person chooses the source: Lampa's own window (movixio-ui's «Другие источники»)
    manual: function () {
      manual(null, '');
    },
    episode: episode,
    find: find,
    // the episode to go on with ({ s, e }): the season a download starts from
    next: nextEpisode,
    fullList: fullList,
    fromPlayer: fromPlayer,
    voiceIndex: voiceIndex,
    hop: hopState,
    cancelHop: cancelHop,
    retryHop: retryHop,
    rescue: rescue,
    warm: warm,
    // player-ui's «Дорожки» and «Качество»: the other releases (their voices, whether more are being checked), the one on
    // its way, what plays after all; 'mx-auto-releases' and 'mx-auto-switch' say when to read them again
    voices: voices,
    takeVoice: takeVoice,
    changing: changing,
    stay: stay,
    checking: function () {
      return !!session && session.hash === streamIds(playdata() || {}) && !settled(session);
    },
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
