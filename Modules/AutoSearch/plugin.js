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
 *  - Online sources (Online/plugin.js, window.lampac_online; «Онлайн-источники», on by default): their videos, each
 *    checked, stand in the same quality menu with their voices and subtitles, and one of them plays when the trackers
 *    have nothing that opens. While one plays, the next episode and «Продолжить» ask it first.
 *  - The length: what does not last as long as the film (the episode) — a trailer, a stub, another film of that name —
 *    does not start by itself, and gives its place when that is seen only once it plays (asLong).
 *  - The picture: 1080p starts. What was found first is smaller and nobody chose a quality for the title («Авто»): the
 *    search goes on while it plays, and 1080p…1440p of the same length in the same voice takes over (improve).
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
  var waiting = null; // the person waits: { began, timer, say } and the window's box, or screen: under the player's own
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
    sapi.addParam({
      component: component,
      param: { name: 'mx_auto_online', type: 'trigger', 'default': true },
      field: {
        name: T('Онлайн-источники'),
        description: T('Видео онлайн-источников — в «Качестве» плеера вместе с раздачами. Если на торрентах ничего не нашлось, автопоиск включит онлайн.')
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

  var lengths = {}; // webKey → minutes; 0: asked, not known

  /** How long the film (the episode) is: asked once. */
  function learn(card, ep) {
    var key = webKey(card, ep);
    if (key in lengths) return;
    lengths[key] = ep ? 0 : runtimeOf(card);
    if (lengths[key]) return;
    var put = safe(function (x) {
      lengths[key] = parseInt(x && x.runtime, 10) || 0;
      if (lengths[key]) webTell();
    });
    try {
      if (!ep) return void Lampa.Api.sources.tmdb.get('movie/' + card.id, {}, put, function () {});
      Lampa.Api.seasons(card, [ep.s], safe(function (d) {
        put(first(d && d[ep.s] && d[ep.s].episodes, function (x) {
          return x.episode_number === ep.e;
        }));
      }));
    } catch (e) { /* not known */ }
  }

  /** The video lasts as long as the title does: a trailer, a stub, another film of that name do not. A longer or a
   *  shorter cut passes, an episode's length by TMDB is a rough one, one that is not known is no reason to refuse. The
   *  server measures the releases the same way (Planner.AsLong). */
  function asLong(sec, card, ep) {
    var m = lengths[webKey(card, ep)];
    if (!(sec > 0) || !m) return true;
    var is = sec / 60;
    return Math.abs(is - m) <= Math.min(5, m / 3) || (is > m * (ep ? 0.5 : 0.75) && is < m * (ep ? 2.2 : 1.45));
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

  // Several episodes in a file (movixio-ui, src/pairs.js): a release of a cartoon has two stories of eleven minutes in each.
  // The server gives such files TMDB's numbers: [season, first, file, last, the release's own number]. An episode asked for
  // is { s, e }, one that plays may be { s, e, to }.
  function pairs() {
    return window.MxPairs || null;
  }

  /** The season's lengths for the server; '' when its episodes are not short. */
  function runsOf(card, s) {
    var p = pairs();
    var runs = p && p.runs(card.id, s);
    return runs ? runs.join() : '';
  }

  /** The stream's [season, episode, file…] with this episode. */
  function episodeIn(stream, ep) {
    return first(stream && stream.episodes, function (x) {
      return x[0] === ep.s && x[1] <= ep.e && ep.e <= (x[3] || x[1]);
    });
  }

  function fileFrom(item) {
    return { s: Number(item.season) || 0, e: Number(item.episode) || 0, t: Number(item.episode_to) || 0 };
  }

  function several(item) {
    return !!item && Number(item.episode_to) > Number(item.episode);
  }

  /** The episode on the screen: of a file with several the very one, and how far into it it is (off). */
  function onScreen(card, pd, ep) {
    var v = video() || {};
    var p = pairs();
    return (p && several(pd) && p.at(card, fileFrom(pd), v.currentTime || 0, v.duration)) || ep;
  }

  /** The second of another file where the picture on the screen is: it may have the episodes the other way. */
  function sameSecond(card, item, ep) {
    var now = (video() || {}).currentTime || 0;
    if (!ep || !pairs() || !(several(item) || ep.off >= 0)) return now;
    return (ep.off >= 0 ? ep.off : now) + (several(item) ? pairs().from(card, fileFrom(item), ep.e) : 0);
  }

  /** The second an episode chosen in the player starts from. */
  function entryOf(card, item, ep, at) {
    if (at > 0 || !ep || !several(item) || !pairs()) return at;
    var to = pairs().entry(card, fileFrom(item), ep.e, item.timeline);
    if (to === 0 && item.timeline) item.timeline.time = item.timeline.percent = 0;
    return to > 0 ? to : at;
  }

  function hasFile(f, ep) {
    return !!f && f.s === ep.s && f.e <= ep.e && ep.e <= (f.to || f.e);
  }

  /** The series' next episode, done(ep): at once, or when the lengths of its season have come (a second and a half at
   *  most): they tell whether the numbers under which the positions are kept are the episodes' or the files'. */
  function due(card, done) {
    var ep = nextEpisode(card);
    var p = pairs();
    if (!p) return done(ep);
    p.ready(card, ep.s, safe(function () {
      if (runsOf(card, ep.s)) ep = nextEpisode(card);
      p.ready(card, ep.s, safe(function () { done(ep); }));
    }));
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
    remember(card, { hs: hs, o: null }); // no longer watched online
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
      eps: serial && ep ? runsOf(card, ep.s) : '',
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
    if (page && card && page.card.id === card.id && (page.waiter || waiting)) return;
    stopPage();
    page = card && card.id ? newPage(card) : null;
    if (!page) return;
    var p = page;
    p.timer = setTimeout(safe(function () {
      p.timer = 0;
      if (page !== p || !usable(p.card) || remembered(p.card) || lately(p.card)) return;
      if (!isSerial(p.card)) return ask(p, false);
      due(p.card, function (ep) {
        if (page !== p || p.ep) return; // «Смотреть» was pressed meanwhile
        p.ep = ep;
        ask(p, false);
      });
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
    swallow(e);
    // the page may be open since yesterday: mx_watch asks first where another device has come to
    if ((remembered(card) || lately(card)) && window.mx_watch && window.mx_watch.start(card, null, function () {
      play(card, btn, null);
    })) return;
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
    return !a || !b || (a.s === b.s && a.e <= (b.to || b.e) && b.e <= (a.to || a.e));
  }

  /** The view's release is the one to open: a film's, or a series' with the episode asked. */
  function fits(v, ep) {
    if (!ready(v)) return false;
    if (!ep) return true;
    return hasFile(v.pick.file, ep);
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
    var chosen = !!ep;
    // watched online: the episodes went on in the player, the page does not know
    if (isSerial(card) && !ep && (!p.ep || lately(card))) {
      var w = null;
      var came = false;
      due(card, function (now) {
        came = true;
        if (page !== p || (w && waiting !== w)) return; // given up meanwhile
        if (p.ep && !sameEpisode(p.ep, now)) p.view = null;
        p.ep = now;
        start(card, btn, p, chosen);
      });
      if (!came) w = openWait(card, null, btn, T('Автопоиск'), stepText(null), WAIT_MAX, function () {});
      return;
    }
    start(card, btn, p, chosen);
  }

  /** Which episode is known. chosen: the person named it. */
  function start(card, btn, p, chosen) {
    var ep = isSerial(card) ? p.ep : null;
    p.web = false;
    var release = function () {
      var v = p.view && Date.now() - p.viewAt < FRESH ? p.view : null;
      if (!fits(v, ep)) return wait(card, p, btn);
      closeWait(true);
      launch(card, p, v, v.pick, 0);
    };
    if (lately(card)) return webWait(card, ep, btn, T('Включаем онлайн-источник…'), null, function () {
      p.web = true; // no source opens: not asked once more when the trackers have nothing either
      var t = !chosen && remembered(card) ? window.mx_watch.target(card) : null;
      if (t && (!ep || (t.file && hasFile({ s: t.file.s || 1, e: t.file.e, to: t.file.t }, ep)))) {
        remember(card, { o: null }); // the release they watched before that goes on
        return window.mx_watch.start(card);
      }
      release();
    });
    release();
  }

  // ------------------------------------------------------------------ the wait window

  function epText(ep) {
    return !ep ? '' : ep.to > ep.e ? T('{s} сезон, {a}–{b} серии', { s: ep.s, a: ep.e, b: ep.to }) : T('{s} сезон, {e} серия', ep);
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

  /** The wait itself: say(text) changes its line, late() is called after max. One that is open already goes on. It is the
   *  player's first screen from the press on: what is found opens under it, the page is not seen again in between. */
  function openWait(card, ep, btn, kicker, text, max, late) {
    var was = waiting;
    if (softly()) {
      if (was) clearInterval(was.timer);
      if (page) page.waiter = null;
      var said = text;
      var me = waiting = { began: Date.now(), timer: 0, screen: true, say: function (s) {
        said = s;
        tell();
      } };
      var tell = function () {
        var n = Math.round((Date.now() - me.began) / 1000);
        screen().text(said + (n > 2 ? ' · ' + T('{n} с##секунды', { n: n }) : ''));
      };
      covered = true;
      screen().show({ card: card, info: epText(ep), text: text, wait: true, button: { name: T('Выбрать вручную'), call: safe(function () {
        closeWait();
        Lampa.Controller.toggle('content');
        manual(btn, '', card);
      }) }, back: safe(function () {
        covered = false;
        closeWait();
      }) });
      me.timer = setInterval(safe(function () {
        if (waiting !== me) return;
        tell();
        if (Date.now() - me.began > max) late();
      }), 1000);
      return me;
    }
    var box = was && was.box && document.body.contains(was.box[0]) ? was.box : null;
    if (box) clearInterval(was.timer);
    else closeWait();
    if (page) page.waiter = null;
    var w = waiting = { began: Date.now(), shown: box ? was.shown : Date.now(), timer: 0, box: box || $(waitHtml(kicker, card, ep, text)) };
    if (box) {
      if (ep && !box.find('.mxa-wait__ep').length) box.find('.mxa-wait__title').after($('<div class="mxa-wait__ep"></div>').text(epText(ep)));
      box.find('.mxa-wait__kicker').text(kicker);
      box.find('.mxa-wait__detail').text(text);
      box.find('.mxa-wait__status').text('');
    } else box = w.box;
    if (!was || was.box !== box) Lampa.Modal.open({
      title: '',
      html: box,
      size: 'medium',
      mask: true,
      buttons: [{ name: T('Выбрать вручную'), onSelect: safe(function () {
        // a second OK right after «Смотреть» (an impatient remote) is not a choice
        if (!waiting || Date.now() - waiting.shown < 900) return;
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
    w.say = function (s) {
      detail.text(s);
    };
    w.timer = setInterval(safe(function () {
      if (waiting !== w) return;
      var s = Math.round((Date.now() - w.began) / 1000);
      status.text(s > 0 ? T('{n} с##секунды', { n: s }) : '');
      if (Date.now() - w.began > max) late();
    }), 1000);
    return w;
  }

  function wait(card, p, btn, retries, kicker) {
    var ep = isSerial(card) ? p.ep : null;
    var none = function (v, note) {
      giveUp(card, ep, btn, v, function () {
        manual(btn, note, card);
      });
    };
    var w = openWait(card, p.ep, btn, kicker || T('Автопоиск'), stepText(p.view), WAIT_MAX, function () {
      none(p.view, T('Автопоиск не успел найти раздачу — выберите вручную'));
    });
    p.waiter = safe(function (v) {
      if (waiting !== w) return;
      w.say(stepText(v));
      if (fits(v, ep)) {
        closeWait(true);
        return launch(card, p, v, v.pick, retries || 0);
      }
      if (working(v)) return;
      none(v, v && v.step ? T('{why} — выберите вручную', { why: serverText(v.step) }) : T('Выберите вручную'));
    });
    // the person waits: the server checks right away (joins the job the page started)
    if (p.timer) clearTimeout(p.timer);
    p.timer = 0;
    ask(p, true);
  }

  /** stay: the player opens now, its first screen goes on. */
  function closeWait(stay) {
    var w = waiting;
    waiting = null;
    if (page) page.waiter = null;
    if (!w) return;
    clearInterval(w.timer);
    webTell(); // the search nobody waits for stops
    if (w.screen) return stay ? undefined : uncover();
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
    clearInterval(filling);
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
    else {
      uncover();
      finish();
    }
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

  /** Our player's screen can stand for the whole wait (an older one of the app's own shows only the start). */
  function softly() {
    var o = screen();
    return !!o && !!o.wait;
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
    leave(r, nohash ? T('Раздача не ответила — включаем следующую') : T('Раздача не отдала список файлов — включаем следующую'));
  }

  /** Lampa's own «Назад» of its torrent window (an error, the files): closes it, drops the release, sends list_close. */
  function leave(r, note) {
    setTimeout(safe(function () {
      try {
        var c = Lampa.Controller.enabled();
        if (c && c.name === 'modal') Lampa.Controller.back();
        else Lampa.Modal.close();
      } catch (e) { /* closed */ }
      nextRelease(r, note);
    }), 0);
  }

  var FILL_STILL = 12000; // no bytes for so long: nobody gives this release
  var FILL_MAX = 40000; // a buffer that takes longer than this belongs to a release that would stop all the time
  var FILL_STEP = 8 * 1048576; // ...unless so much more of it has come meanwhile

  var filling = 0; // the watch over a pressed file, until the player opens

  /** The file is pressed. Before the player opens Lampa fills TorrServer's buffer, and where no bytes come it stops after
   *  half a minute without a word (the player's first screen goes, nothing plays); gst.js opens the file at the server
   *  under the same screen. A release that gives nothing meanwhile is changed for the next one here. */
  function watchFill(r) {
    clearInterval(filling);
    var still = function () {
      var o = screen();
      return !!(o && o.on && o.on()) || !!document.querySelector('.media-loading--standalone');
    };
    if (!still()) return;
    var began = Date.now();
    var fed = began;
    var asked = false;
    var had = 0;
    var seen = began;
    var timer = filling = setInterval(safe(function () {
      if (filling !== timer || !still() || Lampa.Player.opened()) return clearInterval(timer); // it plays, or the person went back
      var now = Date.now();
      if (away(seen, now)) began = fed = now;
      seen = now;
      if (now - fed > FILL_STILL || now - began > FILL_MAX) {
        clearInterval(timer);
        log('no data', r.stream.hash, Math.round((now - began) / 1000) + 's');
        Lampa.Controller.back(); // the screen's own cancel: Lampa and gst.js stop waiting only this way
        return leave(r, T('Раздача не ответила — включаем следующую'));
      }
      if (asked) return;
      asked = true;
      torrents({ action: 'get', hash: r.stream.hash }, function (json) {
        asked = false;
        if (json && json.download_speed > SPEED_MIN) fed = Date.now();
        // where Lampa's read-ahead stays (atOnce) it takes as long as TorrServer's settings say: it goes on, so it is no wait
        if (json && json.preloaded_bytes - had > FILL_STEP) {
          had = json.preloaded_bytes;
          began = Date.now();
        }
      }, function () {
        asked = false;
      });
    }), 1000);
  }

  /** The page was hidden or stood still (a phone shows another app): that time says nothing about the release. */
  function away(seen, now) {
    return document.hidden || now - seen > 3000;
  }

  /** «Продолжить» (movixio-ui, watch.js) opens the release the title was watched in through Lampa's own torrent path.
   *  pressed: its file is, the watch above begins; else that release did not open at all. false: not ours to change. */
  function instead(card, ep, hash, pressed) {
    if (isSerial(card) && !ep) return false; // which episode it is can't be told: another release would open the first one
    if (!standIn({ card: card, torrent_hash: hash, mx_resume: true })) return false;
    var r = { card: card, key: '', stream: { hash: String(hash).toLowerCase() }, ep: isSerial(card) ? ep : null, retries: 0 };
    if (pressed) watchFill(r);
    else leave(r, T('Раздача не ответила — включаем следующую'));
    return true;
  }

  /** The card is on screen again and its release did not open: the server is told, the next one plays. */
  function nextRelease(r, note) {
    // the player's first screen stays: other words on it
    var w = softly() ? openWait(r.card, r.ep, playButton(), '', note, WAIT_MAX, function () {
      closeWait();
      mute();
    }) : null;
    var left = function () {
      return !!w && waiting !== w;
    };
    // «Продолжить»: the server has not been asked about this title yet
    if (!r.key) {
      return prepare(r.card, r.ep, true, safe(function (v) {
        if (left()) return;
        r.key = v && v.key;
        if (r.key) nextRelease(r, note);
        else giveUp(r.card, r.ep, playButton(), v, mute);
      }));
    }
    var last = r.retries >= 2;
    var p = page && page.card.id === r.card.id ? page : null;
    if (!p) {
      stopPage();
      p = page = newPage(r.card);
    }
    if (r.ep) p.ep = r.ep; // the page may still stand on the episode it was opened for
    p.view = null;
    renderChip();
    var lastly = function () {
      Lampa.Noty.show(T('Раздача не открылась. Удерживайте «Смотреть», чтобы выбрать другую вручную'));
    };
    if (!last && !w) Lampa.Noty.show(note);
    // the server drops it either way: the next «Смотреть» does not open the same dead release
    api('fail', { key: r.key, hash: r.stream.hash, e: r.ep ? r.ep.e : '' }, function (v) {
      if (page !== p || left()) return;
      take(p, v);
      if (last) {
        follow(p);
        return giveUp(r.card, r.ep, playButton(), v, lastly);
      }
      if (fits(v, isSerial(r.card) ? p.ep : null) && v.pick.hash !== r.stream.hash) {
        closeWait(true);
        return launch(r.card, p, v, v.pick, r.retries + 1);
      }
      if (working(v)) return wait(r.card, p, playButton(), r.retries + 1, T('Автопоиск · следующая раздача'));
      Lampa.Controller.toggle('content');
      giveUp(r.card, r.ep, playButton(), v, function () {
        manual(playButton(), T('Других подходящих раздач нет — выберите вручную'), r.card);
      });
    }, function () {
      if (left()) return;
      if (last) return giveUp(r.card, r.ep, playButton(), null, lastly);
      closeWait();
      mute();
    }, 10000);
  }

  function mute() {
    Lampa.Noty.show(T('Сервер автопоиска не ответил'));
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
      renumber(items, r.stream, r.card, e.params && e.params.seasons);
      if (r.ep && pairs()) pairs().expect(r.card, { s: Number(want.season), e: Number(want.episode), t: Number(want.episode_to) || 0 }, want.timeline && want.timeline.hash, r.ep.e);
      atOnce(want);
      $(item).trigger('hover:enter');
      watchFill(r);
    }), 0);
  }

  /** A pressed file opens in the player at once. Lampa first has TorrServer read some twenty megabytes ahead, a quarter of
   *  a minute as a rule, and of the file's very beginning, also when the video goes on from its middle; our players wait
   *  for just what they need (a TV's own and an Apple TV do not), and a release that gives nothing is changed for another (guardTick, gst.js). */
  function atOnce(file) {
    if (!file || !file.url || !innerPlayer() || Lampa.Platform.is('webos') || Lampa.Platform.is('tizen') || Lampa.Platform.is('apple_tv')) return;
    var was = file.url;
    each([file].concat(file.playlist || []), function (f) {
      if (f && f.url === was) f.url = was.replace('&preload', '&play'); // the playlist knows the episode by its link
    });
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
    if (byId && (!r.ep || !f.e || hasFile(f, r.ep))) return byId;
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
    clearInterval(filling);
    if (unseen) setTimeout(seenAgain, 600);
    guardStart(data);
    if (data.mx_online) {
      if (data.mx_page) webPageStarted(data);
      return webStarted(data);
    }
    if (session && session.online) endSession(); // something else plays now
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
    improve();
  }

  /** Which episode plays. A link kept by «Продолжить» may not say it (a name the parser can't read): then the title's
   *  memory does, by the file. */
  function episodeOf(card, data, hash) {
    if (Number(data.season) && Number(data.episode)) return { s: Number(data.season), e: Number(data.episode), to: Number(data.episode_to) || 0 };
    var r = watched(card, hash);
    var id = String(data.id != null ? data.id : ((String(data.url_orig || '') + ' ' + String(data.url || '')).match(/[?&]index=(\d+)/) || [])[1]);
    var f = r && first(r.files, function (x) {
      return String(x.i) === id;
    });
    return f && f.s && f.e ? { s: Number(f.s), e: Number(f.e), to: Number(f.t) || 0 } : null;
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
    session.adopted = true; // auto-search did not choose it now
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
    clearInterval(up.timer);
    up.gone = Date.now();
    dropHop(); // closed while an episode was being looked for: nothing opens after that
    webTell(); // nobody looks at the menu any more: no more sources are asked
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
    return hasFile(stream.file, ep) || !!episodeIn(stream, ep);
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

  /** Lampa's quality menu: what the player had (abr's entries stay), what plays, the other checked releases, the online
   *  sources. */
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
    if (s.online) webOwn(map, s, pd, listed);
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
    // whatever was found and whatever was not, the full list is one press away
    if (canTorrent()) map[T('Все раздачи')] = { url: '', label: T('выбрать вручную'), mx_all: true, call: safe(function () {
      allReleases(s.card);
    }) };
    webRows(map, s);
    Lampa.PlayerPanel.quality(map, cur);
  }

  /** The player closes, Lampa's own list of releases opens. */
  function allReleases(card) {
    var one = card.title || card.name || '';
    var two = card.original_title || card.original_name || one;
    manualAt = Date.now();
    Lampa.Player.close();
    setTimeout(safe(function () {
      Lampa.Activity.push({ url: '', title: Lampa.Lang.translate('title_torrents'), component: 'torrents', search: two, search_one: one, search_two: two, movie: card, page: 1 });
    }), 100);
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
      var hit = episodeIn(stream, ep);
      var id = hit ? hit[2] : hasFile(stream.file, ep) ? stream.file.id : -1;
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
        var tracks = [];
        each(params.items, function (it) {
          tracks.push(gstTrack(it));
        });
        withWho(tracks, session && byHash(session.view, session.hash || session.first));
        var i = voiceIndex(tracks, (session && session.card) || activeCard(), kind);
        var item = sel.opened() ? sel.render().find('.selectbox-item').eq(i) : null;
        try {
          if (item && item.length) item.trigger('hover:enter');
        } finally {
          document.body.classList.remove('mxa-voice'); // gst.js: until then the choice is not the person's
        }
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
  var change = null; // { hash, audio, id: the voice's in the menu, label, pd, job, timer, auto: nobody asked for it }
  var wantTrack = null; // a stream the device decodes itself: the track to switch on once it says what it has

  function changeEvent() {
    tellPlayer('mx-auto-switch');
  }

  function changing() {
    return change && !change.auto ? { id: change.id, hash: change.hash, audio: change.audio, label: change.label } : null;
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

  /** The other video loads beside the one that plays, which goes on until it is there (player-ui, lampa/handover.ts).
   *  ok() has to make the change, in the same call; where two at once can't be done it is called right away and the video
   *  opens as it always did. bad(): it does not open. */
  function beside(c, item, height, ok, bad) {
    var h = window.lampac_handover;
    if (!h || typeof h.load !== 'function') return ok();
    clearTimeout(c.timer); // from here on it has a time of its own
    c.job = h.load(item.url, { type: item.hls_type, timeout: item.hls_manifest_timeout, height: height }, safe(function (r) {
      if (change !== c) return;
      if (r === 'gone') return dropChange();
      if (r === 'bad') return bad();
      ok();
    }));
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

  /** o: { label, id: the voice's in the menu, tier: a quality the person chose (kept for the title), auto: by itself
   *  (improve) } */
  function swapTo(s, stream, audio, o) {
    if (hop) return;
    var pd = playdata();
    if (!pd) return;
    dropChange();
    var g = window.lampac_gst;
    if (g && g.stop) g.stop();
    var card = s.card;
    var ep = isSerial(card) ? onScreen(card, pd, s.ep) : null;
    var there = ep && episodeIn(stream, ep);
    var other = !!there && (there[3] > there[1]) !== several(pd); // one has two episodes in the file, the other has not
    var hash = stream.hash;
    var c = change = { hash: hash, audio: audio, id: o.id || '', label: o.label || '', pd: pd, job: null, timer: 0, auto: !!o.auto };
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
      if (!o.auto) Lampa.Noty.show(T('Раздача не открылась: {why}', { why: why }));
      releasesEvent();
    });
    c.timer = setTimeout(function () {
      bad(T('Раздача не отвечает'), true);
    }, TAKE_MAX);
    if (!ourPlayer() && !o.auto) Lampa.Noty.show(T('Включаем {label}…', { label: c.label }));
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
          if (pd.mx_online || other) return across(got, files, f, raw, out);
          ready(raw, out, out, function (id) {
            taken(got, files, f, raw, out, id);
          });
        }, function (why) {
          bad(why || T('Раздача не отвечает'), true);
        });
      }), safe(function (why) {
        bad(why, true);
      }), mine);
    }), safe(function () {
      bad(T('TorrServer не смог добавить эту раздачу'), true);
    }));

    /** go(id) when the video can take over (out.url: its address by then). */
    function ready(raw, out, item, go) {
      if (other) return go(null); // (another second of another file)
      if (!out.gst || typeof g.prepare !== 'function' || typeof g.open !== 'function') return beside(c, item, 0, function () {
        if (mine()) go(null);
      }, function () {
        s.bad[hash] = true; // it gives its bytes, but not to this player: not a word to the server
        bad(T('Раздача не отвечает'));
      });
      c.job = g.prepare(raw, audio, safe(function (err, reason, url, id) {
        if (!mine()) return;
        if (err === 'gone') return dropChange();
        if (err) return bad(g.reason ? g.reason(reason) : T('Раздача не отвечает'));
        out.url = url || out.url;
        go(id);
      }));
    }

    /** From an online source (or another number of episodes in the file): another start of the player, at the same second. */
    function across(got, files, f, raw, out) {
      lineup(card, stream, got, files, function (list) {
        if (!mine()) return;
        var item = first(list, function (x) {
          return x.id === f.id;
        });
        if (!item) return bad(T('В этой раздаче нет видео'), true);
        ready(raw, out, item, function () {
          if (o.auto && !upNow(o.auto, c.label, { v: s.online })) return;
          dropChange();
          if (o.tier) keepTier(card, o.tier);
          seat(null, card, s.key, ep, s.view, stream, got, files, list, item, sameSecond(card, item, ep), out.url);
        });
      }, audio);
    }

    function taken(got, files, f, raw, out, id) {
      if (o.auto && !upNow(o.auto, c.label, { hash: s.hash, audio: nowTracks(s).on })) return;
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
        pd.subtitles = subsFor(f, files, got); // the last release's do not belong to this one
        Lampa.PlayerPanel.setSubs([]);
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
    var at = g && g.audio ? g.audio() : 0;
    var v = list.length ? null : video();
    if (v && v.audioTracks && !/\/(gst|abr)\//.test(String((playdata() || {}).url))) {
      // the device plays the file itself (the app, a TV)
      each(v.audioTracks, function (t, i) {
        list.push({ lang: (t.__mx && t.__mx.lang) || t.language || '', title: t.label || t.name || '' });
        if (t.enabled) at = i;
      });
    }
    if (!list.length) list = (own && own.audio) || [];
    else withWho(list, own);
    return { list: list, stream: own, on: at };
  }

  /** The voice that plays; null: not known. */
  function hearing(s) {
    if (s.online) return webSaid(s.online.voice, s.card);
    var now = nowTracks(s);
    return now.list[now.on] ? voiceOf(now.list[now.on], now.stream, now.list) : null;
  }

  /** The voice that plays, in another release: its track's number, -1 when it is not there. */
  function sameVoice(s, stream) {
    var mine = hearing(s);
    if (!mine || !stream.audio || !stream.audio.length) return -1;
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
    if (webPlaying()) return webVoices(session);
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
    if (webPlaying()) return webTakeVoice(session, String(id));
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
  var HOP_OPEN = 30000; // one release: its hash, its files, the first bytes of the file
  var HOP_TRIES = 3; // releases tried in a row
  var AHEAD_POLL = 3000; // the asks while the next episode is looked for behind the playing one
  var RESCUE_MAX = 3; // rescues of one video in a row
  var RESCUE_FRESH = 600000; // a video that played this long after a rescue starts the count again
  var VIDEO = /\.(mkv|mp4|avi|m4v|mov|ts|m2ts|webm|wmv|flv|mpg|mpeg|vob|ogm|divx)$/i;
  var SUBS = /\.(srt|vtt|ass|ssa|sub)$/i;

  var hop = null; // { kind: 'episode' | 'rescue', card, ep, at, began, stage: 'search' | 'open' | 'online' | 'failed', step, … }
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
      var pd = playdata();
      return Lampa.Player.opened() && !!pd && (!!pd.mx_online || innerPlayer());
    } catch (e) {
      return false;
    }
  }

  /** A torrent opens in the player on the page, not in another app. */
  function innerPlayer() {
    var where = Lampa.Storage.field('player_torrent');
    return !where || where === 'inner' || where === 'lampa' || where === 'ios';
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
    up.back = null; // what plays is lost: there is nothing to go back from
    var h = hop = { kind: kind, card: card, ep: ep, at: at || 0, began: Date.now(), until: 0, stage: '', step: '', key: '', view: null,
      bad: {}, mine: {}, told: {}, tries: 0, silent: 0, resume: false, timer: 0, giveup: null, web: true, lost: null };
    h.timer = setInterval(safe(function () {
      if (hop !== h || h.stage === 'failed' || !h.until || Date.now() < h.until) return;
      if (h.stage === 'open') hopBad(h, h.hash);
      else if (h.stage === 'online') h.lost();
      else hopFail(h, T('Автопоиск не успел найти раздачу'));
    }), 1000);
    return h;
  }

  function dropHop() {
    var h = hop;
    if (!h) return;
    hop = null;
    clearInterval(h.timer);
    webTell();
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
    if (h.web && canOnline(h.card) && (!isSerial(h.card) || h.ep)) return hopOnline(h, why, false);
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
    // watched online: the same source goes on, the trackers after it
    if (webPlaying() && canOnline(card)) hopOnline(h, T('Онлайн-источник не отвечает'), true);
    else hopAsk(h);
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
    if (v && v.blocked) h.web = false;
    var pick = hopPick(h, v);
    if (pick) return hopOpen(h, v, pick);
    // the server still names the release that has just failed here: it is told, and gives the next one
    // (one that only this device can't play stays for the others: the rest of the menu is waited for first)
    var rest = ready(v) && h.mine[v.pick.hash] && !v.ladder_done;
    if (!rest && ready(v) && h.bad[v.pick.hash] && !h.told[v.pick.hash]) return hopTell(h, v.pick.hash);
    if (!v && h.silent++ > 3) return hopFail(h, T('Сервер автопоиска не ответил'));
    if (v && !rest && !working(v)) return hopFail(h, (!ready(v) && serverText(v.step)) || T('Подходящих раздач нет'));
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
    // a lower quality comes before a higher one
    var all = v.ladder || [];
    var from = 0;
    each(all, function (st, i) {
      if (v.pick && st.hash === v.pick.hash) from = i + 1;
    });
    return first(all.slice(from).concat(all), function (st) {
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
    if (h.key && hash && !h.mine[hash]) return hopTell(h, hash);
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
          seat(h, h.card, v.key || h.key, h.ep, v, stream, hash, files, list, item, entryOf(h.card, item, h.ep, h.at));
        }, function () {
          hopBad(h, stream.hash);
        });
      });
    });
  }

  /** A release takes the open player over: a new start, at the second given. url: its stream, when it is ready. */
  function seat(h, card, key, ep, view, stream, hash, files, list, item, at, url) {
    takeOver(newSession(card, key, ep, view, hash));
    keepRelease(card, hash);
    swap(h, list, item, at, url);
    tellRelease(card, releaseOf(card, stream));
    try {
      Lampa.Listener.send('torrent_file', { type: 'onenter', element: item, item: null, items: list, params: { movie: card, files: files }, mx_auto: true });
    } catch (e) { /* no listener */ }
  }

  function takeOver(s) {
    var was = session;
    // «Назад» goes to the page, not to the file list of the release that played before
    s.list = !!(was && was.list) || !!document.querySelector('.modal .torrent-files');
    if (was && was.timer) clearTimeout(was.timer);
    session = s;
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
      if (pass()) (h.missed || hopBad)(h, stream.hash);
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
  function lineup(card, stream, hash, files, done, track) {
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
    var audio = track >= 0 ? track : voiceIndex(stream.audio, card, stream.voice);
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
      f.to = known && known[3] > known[1] ? known[3] : 0;
      f.own = (known && known[4]) || 0;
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
    var view = numbered ? (pairs() ? pairs().live(card, f.season, f.own || f.episode, f.to) : tl.watchedEpisode(card, f.season, f.episode, true)) :
      tl.view(f.hashed || Lampa.Utils.hash(f.path), !isSerial(card) && tl.link ? tl.link(card) : null);
    var ep = numbered && season ? aboutOf(season, f.episode, f.to) : null;
    var raw = Lampa.Torserver.stream(f.path, hash, f.id).replace('&preload', '&play');
    var out = playable(raw, audio);
    var item = {
      id: f.id, path: f.path, path_human: f.path_human, folder_name: f.folder_name, length: f.length,
      exe: f.path.split('.').pop().toLowerCase(),
      season: f.season, episode: f.episode, episode_to: f.to || undefined, episode_own: f.own || undefined,
      title: String((ep && ep.name) || (isSerial(card) ? f.path_human : titleOf(card)) || f.path).replace(/<[^>]*>?/gm, ''),
      first_title: titleOf(card), card: card,
      size: Lampa.Utils.bytesToSize(f.length),
      url: out.url,
      timeline: view,
      subtitle: f.episode ? Lampa.Lang.translate('torrent_serial_episode') + ': ' + f.episode + (f.to ? '–' + f.to : '') : '',
      subtitles: subsFor(f, files, hash),
      viewed: function (time) {
        if (Lampa.Storage.field('torrserver_tracktimecode')) Lampa.Torserver.viewedSet(hash, f.id, time);
      }
    };
    dress(item, card, ep);
    if (out.gst) {
      item.url_orig = raw;
      item.hls_type = 'hlsjs';
      item.hls_manifest_timeout = 90000;
    } else {
      item.torrent_hash = hash;
    }
    return item;
  }

  /** What TMDB says of an episode; of a file with several: «Name / Name», the picture of the first, the lengths together. */
  function aboutOf(season, e, to) {
    var out = null;
    each(season.episodes, function (x) {
      if (x.episode_number < e || x.episode_number > (to || e)) return;
      if (!out) {
        out = {};
        for (var k in x) out[k] = x[k];
        return;
      }
      if (out.name && x.name) out.name += ' / ' + x.name;
      out.runtime = (out.runtime || 0) + (x.runtime || 0);
      if (!out.still_path && !out.img) {
        out.still_path = x.still_path;
        out.img = x.img;
      }
    });
    return out;
  }

  /** Lampa's own list of a release's files before one of them is pressed: files with several episodes get what the server
   *  found out about them (Lampa numbered them as they are named). */
  function renumber(items, stream, card, seasons) {
    if (!pairs() || !stream || !stream.episodes) return;
    var views = {}; // the player's list is made of copies: a file's position is one all the same
    var put = function (x) {
      var k = first(stream.episodes, function (y) {
        return y[2] === x.id && y.length > 3;
      });
      if (!k) return;
      var ep = seasons && seasons[k[0]] ? aboutOf(seasons[k[0]], k[1], k[3]) : null;
      x.season = k[0];
      x.episode = k[1];
      x.episode_to = k[3] > k[1] ? k[3] : undefined;
      x.episode_own = k[4];
      x.timeline = views[x.id] = views[x.id] || pairs().live(card, k[0], k[4], k[3] > k[1]);
      if (ep && ep.name) x.title = String(ep.name).replace(/<[^>]*>?/gm, '');
      x.subtitle = Lampa.Lang.translate('torrent_serial_episode') + ': ' + k[1] + (k[3] > k[1] ? '–' + k[3] : '');
      dress(x, card, ep);
    };
    each(items, put);
    each(items && items[0] && items[0].playlist, put);
  }

  /** The episode's picture and length (the film's length): shown before the video itself says it. */
  function dress(item, card, ep) {
    item.fname = item.title;
    var view = item.timeline;
    var minutes = (ep && ep.runtime) || runtimeOf(card);
    if (view && !view.duration && minutes) view.duration = minutes * 60;
    if (ep && (ep.still_path || ep.img)) item.img = item.thumbnail = ep.still_path ? Lampa.Api.img(ep.still_path) : ep.img;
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
  function swap(h, list, item, at, url) {
    var start = flat(item);
    if (url) start.url = url;
    start.playlist = list; // gst.js keeps the list a play came with, not the last release's
    if (at > 5) startAt(start, at);
    var was = playdata();
    var sub = first((video() || {}).customSubs, function (x) {
      return x.selected;
    });
    dropHop();
    Lampa.PlayerPlaylist.set(list);
    Lampa.PlayerPlaylist.listener.send('select', { playlist: list, item: start, position: list.indexOf(item) });
    // Lampa carries the numbers of the track, the subtitles and the stream's level over: another source has its own.
    // The subtitles that were on are found there by their name
    if (!start.mx_online && !(was && was.mx_online)) return;
    var on = -1;
    if (sub) each(start.subtitles || [], function (x, i) {
      if (on < 0 && x.label === sub.label) on = i;
    });
    Lampa.PlayerVideo.setParams(on >= 0 ? { sub: on } : {});
  }

  function startAt(item, at) {
    var tl = item.timeline = item.timeline || {};
    if (tl.percent >= 90) tl.percent = 50; // Lampa starts a watched one from the beginning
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
      var now = (playdata() || {}).timeline;
      if (now && tl.hash && now.hash !== tl.hash) return; // another episode was started meanwhile
      v.currentTime = Math.min(at, v.duration - 5);
    }), 500);
  }

  // ------------------------------------------------------------------ a lost video

  /**
   * The video that plays is lost (gst.js: the stream did not start or stalled for good; guardTick: a direct one).
   * o: { at: seconds, cold: it never started, data: its play data, giveup: what to do when nothing helps,
   *      dry: TorrServer has the release and nobody gives a byte, broken: what came is not a video,
   *      unplayable: this device can't play the file }.
   * true: taken care of here. The same release is added again first (TorrServer may have let it go), then others.
   */
  function rescue(o) {
    o = o || {};
    if (hop) return true;
    var pd = playdata();
    if (webPlaying()) return webRescue(session, o);
    if (!pd || !Lampa.Player.opened()) return reopen(o);
    var hash = streamIds(pd);
    if (!hash || !inPlayer() || !canTorrent()) return false;
    // a session stays after its player is closed: it speaks for its own releases only
    var known = !!session && (session.first === hash || !!session.entries[hash] || !!byHash(session.view, hash));
    var card = pd.card || (known && session.card) || activeCard();
    if (!card || !card.id) return false;
    var v = video();
    var ep = isSerial(card) && Number(pd.season) && Number(pd.episode) ? { s: Number(pd.season), e: Number(pd.episode), to: Number(pd.episode_to) || 0 } : null;
    var key = saving(card, ep);
    // a stream without a card (a guest's in «Смотреть вместе») may be another title than the page under it
    var sure = !!pd.card || known || ours(card, hash);
    var others = sure && on() && searchable(card) && (!isSerial(card) || !!ep);
    var held = !standIn(pd); // picked by hand: it is brought back before another one takes its place
    if ((!others || held) && (o.unplayable || (o.broken && saves.n))) return false; // only another release would help
    saves.at = Date.now();
    var h = newHop('rescue', card, ep, o.at || (v && v.currentTime) || 0);
    h.giveup = o.giveup || null;
    h.web = others;
    if (o.unplayable) h.mine[hash] = true;
    var s = session && String(session.card.id) === String(card.id) ? session : null;
    if (s && s.key && (!ep || !s.ep || s.ep.s === ep.s)) h.key = s.key;
    log('rescue', key, 'n=' + (saves.n + 1), 'at=' + Math.round(h.at));
    if (++saves.n > RESCUE_MAX) hopFail(h, T('Раздача не отвечает'));
    // the phone has slept: TorrServer and the network are coming back, nothing is said about the release; no search
    else if (Date.now() - woke < WOKE && saves.n < 3 && !o.unplayable) again(h, pd, hash);
    // the same one again is no use, auto-search picked it and it never started, or it was brought back once already:
    // the next release
    else if (others && (saves.n > 1 || (!held && (o.unplayable || o.dry || (o.cold && !o.broken && s && byHash(s.view, hash)))))) hopBad(h, hash);
    else again(h, pd, hash);
    return true;
  }

  /** The count of rescues is for one video. */
  function saving(card, ep) {
    var key = webKey(card, ep);
    if (saves.key !== key || Date.now() - saves.at > RESCUE_FRESH) saves = { key: key, n: 0, at: 0 };
    return key;
  }

  /** The same release and file once more, from the same second. */
  function again(h, pd, hash) {
    var raw = rawOf(pd);
    var known = byHash(session && session.view, hash);
    var stream = { hash: hash, title: (known && known.title) || '', magnet: magnetOf(h.card, hash) };
    var pass = opening(h, hash);
    say(h, T('Раздача пропала — подключаем её снова…'));
    if (!raw) return hopBad(h, hash);
    var back = function () {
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
    };
    reach(h, pass, hash, function () {
      added(h, pass, stream, back);
    });
  }

  /** The server answers: without a network (a phone just woken) or while the server starts anew no release would open,
   *  and that is not its fault. It is waited for. */
  function reach(h, pass, hash, then) {
    var end = Date.now() + REACH_MAX;
    var ask = safe(function () {
      if (!pass()) return;
      h.until = Date.now() + HOP_OPEN;
      torrents({ action: 'get', hash: hash }, safe(function () {
        if (pass()) then();
      }), safe(function (e) {
        if (!pass()) return;
        if (e && e.status && e.status < 500) return then(); // it has let the release go
        if (Date.now() > end) return hopFail(h, T('Нет связи с сервером'));
        say(h, T('Нет связи с сервером — ждём…'));
        setTimeout(ask, 1500);
      }));
    });
    ask();
  }

  function magnetOf(card, hash) {
    var known = byHash(session && session.view, hash);
    return (known && known.magnet) || linkOf(card, hash) || 'magnet:?xt=urn:btih:' + hash;
  }

  /** Nothing was watched for long (the phone slept, a pause): TorrServer has let the release go by now. It gets it back
   *  before the player asks for more. */
  function wake(pd) {
    var hash = streamIds(pd);
    var card = pd.card || activeCard();
    woke = Date.now();
    saves.n = 0;
    if (!hash || !card || !canTorrent()) return;
    log('awake', hash.slice(0, 6));
    var g = guard;
    var left = 40;
    var ask = safe(function () {
      if (guard !== g || hop) return; // closed, another video, or the rescue does it
      Lampa.Torserver.hash({
        title: titleOf(card), link: magnetOf(card, hash), poster: posterOf(card), data: { lampa: true, movie: card }
      }, function () { /* it is there */ }, function () {
        if (left--) setTimeout(ask, 1500); // no network yet
      });
    });
    ask();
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

  /** Another release may take the place of this one: auto-search picked it, or it plays from the title's memory
   *  («Продолжить»). One the person has just picked by hand is theirs. */
  function standIn(data) {
    var card = data && (data.card || activeCard());
    var hash = data ? streamIds(data) : '';
    if (!hash || !on() || !canTorrent() || !searchable(card)) return false;
    if (session && session.first === hash && !session.adopted) return true;
    return Date.now() - manualAt > MANUAL_HOLD && !!(data.mx_resume || ours(card, hash));
  }

  /** gst.js could not open the file (its player is closed again, the page is on screen): the next release, as when
   *  TorrServer does not take one. */
  function reopen(o) {
    var data = o.data;
    if (!standIn(data)) return false;
    var hash = streamIds(data);
    var card = data.card || activeCard();
    var s = session && session.first === hash && String(session.card.id) === String(card.id) ? session : null;
    var ep = isSerial(card) ? episodeOf(card, data, hash) || (s && s.ep) : null;
    if (isSerial(card) && !ep) return false;
    // the search is one for a season, the count of releases tried is for this very file
    var season = s && (!ep || (s.ep && s.ep.s === ep.s));
    var same = season && (!ep || sameEpisode(s.ep, ep));
    endSession();
    nextRelease({
      card: s ? s.card : card, key: season ? s.key : '', stream: { hash: hash }, ep: ep, retries: (same && s.retries) || 0
    }, T('Раздача не ответила — включаем следующую'));
    return true;
  }

  // Direct streams (an MP4, the app's own player) have nobody to look after them; gst.js looks after its own.
  var GUARD_STALL = 15000;
  var GUARD_MORE = 10000; // twice, while the release still loads
  var GUARD_ASK = 5000; // a stop shorter than this is no reason to ask TorrServer; bytes it got since then are fresh
  var SPEED_MIN = 65536; // bytes a second: under it nobody gives the release
  var REACH_MAX = 90000; // the wait for a server that doesn't answer
  var SLEPT = 20000; // TorrServer lets a release go that nobody has read for 30 s; a phone asleep loses its connections sooner
  var WOKE = 60000; // so long after that a stop says nothing about the release
  var woke = 0;
  var guard = null; // { timer, slept: since when the page sleeps, rest: since when it is paused, began, at: the last time something moved, fed: TorrServer got bytes, here: it has the release's files, mute: it does not answer, pos, end, moved, asked, checked }

  function guardStop() {
    if (guard) clearInterval(guard.timer);
    guard = null;
  }

  function guardStart(data) {
    guardStop();
    if (data.iptv || data.tv || !(data.mx_online || streamIds(data)) || !inPlayer()) return;
    guard = { web: !!data.mx_online, reserve: !!data.url_reserve, fatal: false, began: Date.now(), seen: Date.now(), at: Date.now(), fed: 0, pos: -1, end: -1, moved: false, asked: 0, checked: false };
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
    var gone = away(g.seen, now);
    if (gone) g.slept = g.slept || g.seen;
    g.seen = now;
    if (!hop && v && !gone) {
      var since = g.slept || (v.paused ? 0 : g.rest);
      g.slept = 0;
      g.rest = v.paused ? g.rest || now : 0;
      if (since && now - since > SLEPT && now - woke > 5000) wake(pd);
    }
    if (hop || !v || gone || /\/(gst|abr)\//.test(String(pd.url))) {
      g.at = g.began = now;
      return;
    }
    if (v.error && !g.checked) {
      g.checked = true;
      if (g.web) return rescue({ at: v.currentTime || 0, cold: !g.moved });
      var lost = function (there) {
        // the stream is there: a file this device can't play; a piece that came broken looks the same, so what has
        // played gets one more try
        if (guard === g) rescue({ at: v.currentTime || 0, cold: !g.moved, unplayable: there && !g.moved, broken: there && g.moved });
      };
      // 2: the network gave the stream up; 4 says both «no such file» and «can't play it»: the stream is asked
      if (v.error.code === 2) return lost(false);
      return touch(String(pd.url).replace('&preload', '&play'), safe(function () {
        lost(true);
      }), safe(function () {
        lost(false);
      }));
    }
    if (g.checked) return;
    var pos = v.currentTime || 0;
    var end = bufferEnd(v);
    if (pos !== g.pos || end > g.end + 0.2 || (v.paused && (g.moved || v.readyState >= 2))) {
      if (g.pos >= 0 && pos > g.pos) g.moved = true;
      if (v.paused) g.began = now; // it waits for the person
      g.pos = pos;
      g.end = end;
      g.at = now;
      g.asked = 0;
      g.fatal = false;
      return;
    }
    if (g.web) {
      if (v.ended || now - g.at < (g.fatal ? 3000 : WEB_STALL)) return;
      g.checked = true;
      return rescue({ at: pos, cold: !g.moved });
    }
    var hash = streamIds(pd);
    if (!g.moved) return guardOpening(g, pd, v, hash, now);
    if (now - g.at > GUARD_ASK) guardAsk(g, hash);
    if (now - g.at < GUARD_STALL) return;
    // a slow release that still loads gets more time, twice; so does one TorrServer says nothing about
    g.at = now - GUARD_STALL + GUARD_MORE;
    var fed = now - g.fed < GUARD_ASK;
    if (g.asked++ < 2 && (fed || g.mute)) return;
    var lost = function (dry) {
      if (guard === g && g.asked && (v.currentTime || 0) === g.pos) rescue({ at: g.pos, cold: false, dry: dry }); // else it has moved meanwhile
    };
    if (fed || g.mute || !g.here) return lost(false);
    waits(hash, lost);
  }

  /** What TorrServer says about the release, asked every second while nothing moves. */
  function guardAsk(g, hash) {
    if (g.asking) return;
    g.asking = true;
    torrents({ action: 'get', hash: hash }, function (json) {
      g.asking = g.mute = false;
      g.here = filesIn(json);
      g.gone = !json || !json.hash;
      if (json && json.download_speed > SPEED_MIN) g.fed = Date.now();
    }, function () {
      g.asking = false;
      g.mute = g.gone = true;
    });
  }

  /** Nothing is loaded: is it because nobody gives the release, or because TorrServer has read enough ahead (then the
   *  stop is not the release's fault)? The piece the player's request stands at tells; null: it can't be told. */
  function waits(hash, done) {
    Lampa.Torserver.cache(hash, function (c) {
      var r = c && c.Readers && c.Readers[0];
      var piece = r && c.Pieces && c.Pieces[r.Reader];
      done(r ? !(piece && piece.Completed) : null);
    }, function () {
      done(null);
    });
  }

  /** The player is open and nothing is on the screen yet: TorrServer is asked whether anybody gives the release, as
   *  watchFill does before the player. */
  function guardOpening(g, pd, v, hash, now) {
    var still = now - Math.max(g.at, g.fed) > FILL_STILL;
    // its files are known and nobody gives a byte: the next release, unless this one was just picked by hand
    var dry = still && g.here && standIn(pd);
    var lost = function () {
      g.checked = true;
      rescue({ at: v.currentTime || 0, cold: true, dry: dry });
    };
    if ((still && g.gone) || now - g.began > FILL_MAX) return lost();
    if (dry && !g.waits) {
      g.waits = true;
      return waits(hash, safe(function (yes) {
        g.waits = false;
        if (guard !== g || g.moved || g.checked) return;
        // it has the piece the player reads: a slow device, not the release
        if (yes === false) g.fed = Date.now();
        else lost();
      }));
    }
    guardAsk(g, hash);
  }

  function filesIn(json) {
    return !!json && !!json.file_stats && !!json.file_stats.length;
  }

  // ------------------------------------------------------------------ online sources
  //
  // The videos of the server's online sources («Lampac» in the source list; Online/plugin.js finds and checks them) next
  // to the releases. A source comes with its own voices and subtitles and as a link that soon grows old, so a change
  // between it and a release is a new start at the same second (swap), the way Lampa changes episodes; only the
  // qualities of one source change in place.

  var WEB_FRESH = 300000; // what was found for a title is asked again after this
  var WEB_LINK = 120000; // a link older than this is asked again before it plays
  var WEB_MAX = 45000; // the wait for a source that plays
  var WEB_BETTER = 4000; // something was found, not the picture (the voice) wanted: a better one has this long to come; twice, when it is a small one
  var WEB_STALL = 25000; // nothing moves for so long: the source is lost
  var WEB_LATELY = 3 * 86400000; // «Продолжить» goes on online this long

  var web = null; // what was found for a title (an episode): { key, card, ep, at, list, bad: { id }, asked, rows, ears, busy, all: everybody was asked for one that starts by itself, full: for the menu too, opt, job }
  var webItems = {}; // what a play item's mx_online.id stands for: { v, ep }
  var subsNow = null; // the player's list of subtitles: says which one is on

  function webKey(card, ep) {
    return cardKey(card) + (ep ? ' ' + ep.s + 'x' + ep.e : '');
  }

  function canOnline(card) {
    var is = Lampa.Storage.get('mx_auto_online', 'true');
    if (is === false || is === 'false' || !on() || !searchable(card) || !window.lampac_online) return false;
    try {
      if (Lampa.Account.Permit.child) return false;
    } catch (e) { /* no such mode */ }
    try {
      return !Lampa.Utils.dcma(isSerial(card) ? 'tv' : 'movie', card.id);
    } catch (e) {
      return true;
    }
  }

  /** Watched online the last time, and lately: { b: the source, v: the voice, u: when }. */
  function lately(card) {
    var t = tiers()[cardKey(card)];
    var o = t && t.o;
    if (!o || Date.now() - o.u > WEB_LATELY || !canOnline(card)) return null;
    var r = null;
    try {
      r = window.mx_watch.get(card);
    } catch (e) { /* no memory of releases */ }
    return r && r.u > o.u ? null : o; // a release since then, on another device
  }

  function resumes(card) {
    return !!card && !!lately(card) && usable(card, true);
  }

  /** The window is there at once and «Назад» cancels; under it ask(next) learns where another device has come to. A release
   *  watched there since then goes on the usual way: other(). */
  function resume(card, ask, other) {
    if (!resumes(card)) return false;
    if (waiting) return true; // a second press
    var away = safe(function () {
      closeWait();
      Lampa.Controller.toggle('content');
    });
    var w = openWait(card, null, playButton(), T('Онлайн-источники'), T('Включаем онлайн-источник…'), WEB_MAX, away);
    var full = card;
    var left = ask ? 2 : 1;
    var ready = safe(function () {
      if (--left || waiting !== w) return;
      if (other && !lately(card)) {
        away();
        if (other()) return;
      }
      play(full, playButton(), null);
    });
    withSeasons(card, function (c) {
      full = c;
      ready();
    });
    if (ask) ask(function () {
      if (w.asked) return;
      w.asked = true;
      ready();
    });
    return true;
  }

  /** A card of a row does not know its seasons: the next episode after a season's last one depends on them. */
  function withSeasons(card, done) {
    if (!isSerial(card) || (card.seasons && card.seasons.length)) return done(card);
    var full = {};
    for (var k in card) full[k] = card[k];
    var over = false;
    var go = safe(function () {
      if (over) return;
      over = true;
      done(full);
    });
    setTimeout(go, 2500);
    try {
      Lampa.Api.sources.tmdb.get('tv/' + card.id, {}, safe(function (d) {
        if (!over) each(['seasons', 'number_of_seasons', 'last_episode_to_air', 'next_episode_to_air'], function (key) {
          if (d && d[key]) full[key] = d[key];
        });
        go();
      }), go);
    } catch (e) {
      go();
    }
  }

  /** An online video plays, opened from here. */
  function webPlaying() {
    var pd = playdata();
    return !!(session && session.online && pd && pd.mx_online && Lampa.Player.opened());
  }

  /** The best picture a video starts with: the quality chosen for the title, else 1080p as with the releases — 4K is
   *  heavy to start (this site's «Качество по умолчанию» is 4K for everybody, so it says nothing of the person). */
  function webLimit(card) {
    return heightOf(tierOf(card)) || Math.min(upHeavy(card) ? 720 : 1080, parseInt(Lampa.Storage.get('video_quality_default', ''), 10) || 1080);
  }

  /** «2160hdr», «1080», «sd» → the height. */
  function heightOf(tier) {
    return parseInt(tier, 10) || (tier === 'sd' ? 480 : 0);
  }

  /** The best picture a source has: what its row promises, and what a pick of the row plays. */
  function webTop(v) {
    var top = (v.stream && v.stream.height) || 0;
    each(Object.keys((v.stream && v.stream.quality) || {}), function (q) {
      top = Math.max(top, parseInt(q, 10) || 0);
    });
    return top;
  }

  /** The pictures a source lets choose from, the best first: its own links, else the levels of its stream. */
  function webSizes(v) {
    var st = v.stream || {};
    var links = Object.keys(st.quality || {});
    var out = [];
    each(links.length > 1 ? links : st.levels, function (q) {
      var p = parseInt(q, 10);
      if (p > 0 && out.indexOf(p) < 0) out.push(p);
    });
    return out.sort(function (a, b) {
      return b - a;
    });
  }

  /** Which voice of a source plays: the one that plays now (played last), the studio chosen for the title, the one chosen
   *  on the source's own page, else by the setting. -1: the source's own choice. */
  function webVoice(card, now) {
    return function (names, active, saved) {
      var at = function (fn) {
        for (var i = 0; i < names.length; i++) if (fn(names[i])) return i;
        return -1;
      };
      var i = -1;
      each([now, studioOf(card), saved], function (who) {
        var w = plain(who);
        if (w) i = at(function (n) { return plain(n) === w; });
        if (w && i < 0) i = at(function (n) { return plain(n).indexOf(w) >= 0 && webLang(n) === webLang(who); });
        return i < 0;
      });
      if (i >= 0) return i;
      if (voice() === 'orig') return at(function (n) { return webLang(n) === 'en'; });
      if (voice() === 'any' || (active >= 0 && webLang(names[active]) === 'ru')) return -1;
      i = at(function (n) { return webLang(n) === 'ru' && /дубл|dub/i.test(n); });
      return i < 0 ? at(function (n) { return webLang(n) === 'ru'; }) : i;
    };
  }

  function webLang(name) {
    return /ориг|субтитр|original|(^|[^a-z])(eng|sub)/i.test(name || '') ? 'en' : /укр|ukr/i.test(name || '') ? 'uk' : 'ru';
  }

  /** The language that is heard: «Оригинал» and «Субтитры» are in the title's own. */
  function webSpeech(name, card) {
    var l = webLang(name);
    return l === 'en' && !/(^|[^a-z])eng/i.test(name || '') ? card.original_language || 'en' : l;
  }

  /** A source's voice the way the tracks of the releases are told apart; null: it has no name. */
  function webSaid(name, card) {
    return name ? voiceOf({ who: name, lang: webSpeech(name, card) }, null, []) : null;
  }

  /** The source has this voice. */
  function webSpeaks(card, v, who) {
    var mine = webSaid(who, card);
    var its = webSaid(webIn(card, v).voice, card);
    return !!mine && !!its && knownVoice([mine], its);
  }

  /** What a source lacks to start at once: 5 — it is 720p (or does not say), 10 — a small picture; another voice than
   *  the last time — more than 720p does, than the one chosen — more than any picture. */
  function webLacks(w, v) {
    var h = webTop(v);
    var n = h >= webLimit(w.card) ? 0 : !h || h >= 720 ? 5 : 10;
    var own = studioOf(w.card) || heard(w.card);
    var who = own || webWanted(w.card);
    return n + (!who || webSpeaks(w.card, v, who) ? 0 : own ? 14 : 7);
  }

  /** Its length is the title's, or another source has the same one: then TMDB is wrong. */
  function webRight(w, v) {
    return asLong(v.stream.sec, w.card, w.ep) || webAgree(w, v.source, v.stream.sec);
  }

  function webAgree(w, source, sec) {
    return sec > lengths[w.key] * 30 && !!first(w.list, function (x) {
      return x.source !== source && x.stream && Math.abs(x.stream.sec - sec) < sec * 0.02;
    });
  }

  function webAny(w) {
    return first(w.list, function (v) {
      return !w.bad[v.id];
    });
  }

  /** The one that starts by itself: the source chosen by hand, the viewer's language, the voice, a good picture. */
  function webBest(w) {
    var last = webLast(w.card);
    var mine = w.mine || (last.h ? last.b : '');
    var best = null;
    var was = 0;
    each(w.list, function (v) {
      if (w.bad[v.id] || (v.by_hand && v.source !== last.b) || (v.source !== mine && !webRight(w, v))) return;
      var rank = v.source === mine ? -1 : (v.rank > 1 ? 20 : 0) + webLacks(w, v) + (v.rank || 0);
      if (best && rank >= was) return;
      best = v;
      was = rank;
    });
    return best;
  }

  /** What the title was last watched in online: { b: the source, v: the voice, u: when, h: the source was chosen by hand } */
  function webLast(card) {
    return (tiers()[cardKey(card)] || {}).o || {};
  }

  /** The voice of the release that plays (or the one chosen by hand): an online source goes on in it. */
  function heard(card) {
    var s = session;
    var pd = playdata();
    if (!s || !pd || s.online || String(s.card.id) !== String(card.id) || s.hash !== streamIds(pd)) return '';
    if (studioOf(card)) return studioOf(card);
    var now = nowTracks(s);
    var v = now.list[now.on] && voiceOf(now.list[now.on], now.stream, now.list);
    return v && v.lang === 'ru' ? v.voice : '';
  }

  /** A source may have been found before the voice was chosen: it plays in the voice wanted now, when it has it. */
  function webIn(card, v) {
    var w = plain(heard(card) || webWanted(card));
    return (w && plain(v.voice) !== w && first(v.others || [], function (x) {
      return plain(x.voice) === w;
    })) || v;
  }

  /** The voice the title goes on in online; an episode that is not out in it yet plays in another one. */
  function webWanted(card) {
    return webLast(card).v || '';
  }

  /** What is known about the online sources of a title. again: a new search, the sources that failed stay out of it. */
  function webFor(card, ep, again) {
    var key = webKey(card, ep);
    var same = web && web.key === key;
    if (same && !again && (web.busy || Date.now() - web.at < WEB_FRESH)) return web;
    if (web && web.busy) web.job.stop();
    web = { key: key, card: card, ep: ep, mine: '', at: Date.now(), list: [], bad: same && again ? web.bad : {}, asked: {}, rows: {}, ears: [], busy: false, all: false, full: false, opt: null, job: null };
    learn(card, ep);
    return web;
  }

  /** Everyone who waits hears the news: ear(what is known, whether more is coming) → false: enough. */
  function webTell() {
    var w = web;
    if (!w || !w.ears.length) return;
    var ears = w.ears;
    w.ears = [];
    ears = ears.filter(function (ear) {
      return ear(w, w.busy) !== false;
    });
    w.ears = ears.concat(w.ears);
    if (w.busy && !w.ears.length) {
      w.job.stop();
      w.busy = false;
    }
  }

  /** The online sources of a title are asked. many: all of them, for the menu; else until one has all that is wanted.
   *  fit(v): and this. */
  function webSeek(card, ep, many, ear, fit) {
    var w = webFor(card, ep);
    if (!many && !w.busy && w.all && !webBest(w) && Date.now() - w.at > 15000) w = webFor(card, ep, true);
    w.ears.push(safe(ear));
    var good = function (v) {
      if (w.bad[v.id] || !webRight(w, v)) return false; // one that has just failed answers the check again
      return many ? !webTop(v) || webTop(v) >= 720 : webLacks(w, v) < 5 && (!fit || fit(v));
    };
    if (w.busy) {
      if (many) w.opt.enough = 6;
      if (many || (fit && w.opt.enough === 1)) w.opt.good = good;
    } else if (many ? !w.full : !w.all && !first(w.list, good)) {
      var s = session;
      var last = s && s.online && String(s.card.id) === String(card.id) ? { b: s.online.source, v: webWanted(card) || s.online.voice } : webLast(card);
      var o = w.opt = {
        enough: many ? 6 : 1, max: 12, limit: webLimit(card), first: last.b, lost: !!hop, asked: w.asked, have: 0, good: good, voice: webVoice(card, heard(card) || last.v),
        told: function (v) {
          w.list.push(v);
          if (o.good(v)) o.hit = true;
          if (web === w) webTell();
        },
        done: function (again) {
          w.busy = false;
          w.all = !again && (o.enough > 1 || !o.hit);
          w.full = w.all && (o.enough > 1 || !w.list.length);
          if (web === w) webTell();
        }
      };
      o.have = w.list.filter(o.good).length;
      w.busy = true;
      w.job = window.lampac_online.find(card, ep, o);
      return;
    }
    setTimeout(webTell, 0);
  }

  /** The link is still good, or a new one is asked for. top: the quality wanted, not just the one to start with.
   *  exact: this voice or none. */
  function webReady(card, v, ep, done, top, exact) {
    if (v.stream && Date.now() - v.opened < WEB_LINK && (!top || !v.stream.quality || v.stream.height === top)) {
      var t = setTimeout(safe(function () {
        done(true);
      }), 0);
      return { stop: function () {
        clearTimeout(t);
      } };
    }
    return window.lampac_online.open(v, ep, top || webLimit(card), safe(done), exact);
  }

  /** The first source that plays: done(v), null — none. waits(): somebody still waits for it. */
  function webFirst(card, ep, waits, done) {
    var found = 0; // when the first one was
    var over = false;
    var opening = false;
    var ear = function (w, busy) {
      if (over || !waits()) return false;
      if (opening) return true;
      var v = webBest(w);
      if (v && !found) {
        found = Date.now();
        setTimeout(webTell, WEB_BETTER);
        setTimeout(webTell, WEB_BETTER * 2);
      }
      var lacks = v ? webLacks(w, v) : 0;
      // the source of the last time is not kept waiting for a better one: that one comes while it plays
      if (v && (!busy || lacks < 5 || (lacks === 5 && v.source === webLast(card).b) || v.source === w.mine || Date.now() - found >= (lacks < 10 ? WEB_BETTER : WEB_BETTER * 2))) {
        opening = true;
        var id = v.id;
        v = webIn(card, v);
        webReady(card, v, ep, function (ok) {
          opening = false;
          if (over || !waits()) return;
          if (ok) {
            over = true;
            var till = Date.now() + 20000;
            if (lacks >= 5 && w.busy && !webTired(card)) w.ears.push(function (w, busy) { // until improve() takes the search over
              return busy && Date.now() < till;
            });
            return done(v);
          }
          w.bad[id] = w.bad[v.id] = true;
          if (web === w && w.busy) webTell();
          else webSeek(card, ep, false, ear);
        });
        return true;
      }
      if (busy) return true;
      over = true;
      done(null);
      return false;
    };
    webSeek(card, ep, false, ear);
  }

  // ---- what the player gets

  function webFill(item, v, ep) {
    var st = v.stream || {};
    var id = v.id + (ep ? ' ' + ep.s + 'x' + ep.e : '');
    webItems[id] = { v: v, ep: ep };
    item.mx_online = { id: id, name: v.name, voice: v.voice, height: st.height || 0 };
    item.voice_name = v.voice;
    item.url = st.url || '';
    item.subtitles = st.subtitles && st.subtitles.length ? st.subtitles : false;
    item.hls_manifest_timeout = Math.max(st.hls_manifest_timeout || 0, 30000);
    if (st.reserve) item.url_reserve = st.reserve;
    if (st.headers) item.headers = st.headers;
    if (st.segments) item.segments = st.segments;
  }

  /** A source's row has this episode (Online/plugin.js, pairUp). */
  function webHas(x, ep) {
    return x.episode <= ep.e && ep.e <= (x.episode_to || x.episode);
  }

  function webItem(card, v, ep, season) {
    var tl = Lampa.Timeline;
    var row = ep && first(v.items, function (x) { return webHas(x, ep); });
    var e = ep ? (row && row.episode_own ? row.episode : ep.e) : 0;
    var to = (row && row.episode_to) || 0;
    var about = ep && season ? aboutOf(season, e, to) : null;
    var item = {
      title: (about && about.name) || (ep ? epText({ s: ep.s, e: e, to: to }) : titleOf(card)),
      first_title: titleOf(card), card: card, isonline: true,
      season: ep ? ep.s : 0, episode: e, episode_to: to || undefined, episode_own: (row && row.episode_own) || undefined,
      subtitle: ep ? Lampa.Lang.translate('torrent_serial_episode') + ': ' + e + (to ? '–' + to : '') : '',
      timeline: ep ? (pairs() ? pairs().live(card, ep.s, (row && row.episode_own) || e, to) : tl.watchedEpisode(card, ep.s, e, true)) :
        tl.view(Lampa.Utils.hash(originalOf(card) || titleOf(card)), tl.link ? tl.link(card) : null)
    };
    dress(item, card, about);
    webFill(item, v, ep);
    return item;
  }

  /** done(the item to play, the player's list). player-ui lists the whole series and the other episodes are found when
   *  their time comes (fullList); another player gets the season the way the source has it. */
  function webLineup(card, v, ep, done) {
    var made = false;
    var make = safe(function (data) {
      if (made) return;
      made = true;
      var season = data && ep ? data[ep.s] : null;
      var item = webItem(card, v, ep, season);
      var list = [];
      if (ep && !(fullList(card) && window.lampac_player_ui_on && window.lampac_player_ui_on())) each(v.items, function (x) {
        var there = first(list, function (y) {
          return y.episode === x.episode;
        });
        if (!there) list.push(webHas(x, ep) ? item : webLater(card, v, ep, { s: ep.s, e: x.episode }, season));
      });
      done(item, list.indexOf(item) >= 0 ? list : [item]);
    });
    if (!ep || !Lampa.Api || !Lampa.Api.seasons) return make(null);
    setTimeout(make, 4000); // the names can wait for the next time, the video can't
    try {
      Lampa.Api.seasons(card, [ep.s], make);
    } catch (e) {
      make(null);
    }
  }

  /** Another episode of the source: its link is asked for when it is chosen. */
  function webLater(card, v, was, ep, season) {
    var next = window.lampac_online.episode(v, was, ep);
    var item = webItem(card, next, ep, season);
    item.url = function (call) {
      var it = this;
      var pd = playdata();
      webReady(card, next, ep, function (ok) {
        if (!Lampa.Player.opened() || playdata() !== pd) return; // closed meanwhile, another film plays
        if (!ok) {
          Lampa.Noty.show(T('{why}. {ep} не включилась', { why: T('Онлайн-источник не отвечает'), ep: epText(ep) }));
          return Lampa.Player.close();
        }
        webFill(it, next, ep);
        call();
      });
    };
    return item;
  }

  function webSession(card, v, ep, was, picked) {
    if (was && was.ep && !sameEpisode(was.ep, ep)) was = null; // the releases of another episode
    var s = newSession(card, (was && was.key) || '', ep, (was && was.view) || null, '');
    s.online = v;
    s.picked = picked || 0; // by hand: 1 — the source, 2 — the voice
    s.over = true; // nobody asks the trackers while it plays, until «Качество» is opened (look)
    return s;
  }

  /** The person waits on the title's page: a source is found and plays, else lost(). was: what the server said ({ key, view }). */
  function webWait(card, ep, btn, text, was, lost) {
    var none = safe(function () {
      closeWait();
      Lampa.Controller.toggle('content');
      lost();
    });
    var w = openWait(card, ep, btn, T('Онлайн-источники'), text, WEB_MAX, none);
    var waits = function () {
      return waiting === w;
    };
    webFirst(card, ep, waits, function (v) {
      if (!v) return none();
      w.say(T('Включаем {label}…', { label: v.name }));
      webLineup(card, v, ep, function (item, list) {
        if (!waits()) return;
        var ad = v.stream.vast; // the source's own condition, as on its page
        closeWait(!ad);
        Lampa.Controller.toggle('content');
        covered = false; // the player's from here on: its start takes the screen away
        endSession();
        session = webSession(card, v, ep, was);
        if (ep && pairs()) pairs().expect(card, fileFrom(item), item.timeline && item.timeline.hash, ep.e);
        if (ad) each(['url', 'msg', 'region', 'platform', 'screen'], function (k) {
          item['vast_' + k] = ad[k];
        });
        Lampa.Favorite.add('history', card, 100);
        Lampa.Player.play(item);
        Lampa.Player.playlist(list);
      });
    });
  }

  /** The trackers have nothing that opens: an online source plays instead, else end(). view: the server's last word. */
  function giveUp(card, ep, btn, view, end) {
    var w = web && web.key === webKey(card, isSerial(card) ? ep : null) ? web : null;
    var tried = page && page.card.id === card.id && page.web && w && w.all && !w.busy && !webBest(w);
    if ((view && view.blocked) || !canOnline(card) || (isSerial(card) && !ep) || tried) {
      if (waiting) {
        closeWait();
        Lampa.Controller.toggle('content');
      }
      return end();
    }
    webWait(card, ep, btn, T('На торрентах не нашлось — ищем в онлайн-источниках…'), { key: view && view.key, view: view }, end);
  }

  /** The open player goes over to a source, at the second given. */
  function webSeat(h, card, v, ep, at, picked, waits) {
    webLineup(card, v, ep, function (item, list) {
      if (waits()) webSit(h, card, v, ep, item, list, entryOf(card, item, ep, at), picked);
    });
  }

  function webSit(h, card, v, ep, item, list, at, picked) {
    dropChange();
    takeOver(webSession(card, v, ep, session, picked));
    item.launch_player = 'inner'; // the player that is open, whatever the settings say about online videos
    swap(h, list, item, at);
  }

  var pageHeight = 0; // the quality chosen for the title: a video of a source's page starts in it, not in the setting's (Lampa asks right after 'create')

  /** A video is started on a source's own page (Online/plugin.js, pageVideo): from here on it is like one found here. */
  function webPage(e) {
    var data = e && e.data;
    if (!data || typeof data.mx_page !== 'function') return;
    var at = data.mx_page(data);
    if (!at || !at.card.id || !canOnline(at.card)) return;
    var v = at.v;
    var id = v.id + (at.ep ? ' ' + at.ep.s + 'x' + at.ep.e : '');
    webItems[id] = { v: v, ep: at.ep, page: true };
    data.mx_online = { id: id, name: v.name, voice: v.voice, height: 0 };
    data.card = data.card || at.card;
    var want = heightOf(tierOf(at.card));
    each(webSizes(v), function (p) {
      if (p <= want) pageHeight = p;
      return p > want;
    });
    setTimeout(function () {
      pageHeight = 0;
    }, 0);
  }

  function webPageStarted(data) {
    var k = webItems[data.mx_online.id];
    if (!k || !k.page) return;
    var card = data.card;
    var st = k.v.stream;
    st.url = webCopy(data) ? data.abr.orig : data.url;
    each(Object.keys(st.quality || {}), function (q) {
      if (st.quality[q] === st.url) st.height = parseInt(q, 10);
    });
    data.mx_online.height = st.height;
    var s = webSession(card, k.v, k.ep, session && String(session.card.id) === String(card.id) ? session : null, 1);
    takeOver(s);
    s.list = false;
    var w = webFor(card, k.ep);
    if (!first(w.list, function (x) { return x.source === k.v.source; })) w.list.push(k.v); // the way back to it from another source
    w.asked[k.v.source] = true;
    window.lampac_online.levels(k.v, safe(function () {
      if (session === s) menu();
    }));
  }

  /** Lampa starts an online video of ours. */
  function webStarted(data) {
    var k = webItems[data.mx_online.id];
    var s = session;
    if (!k || !s || !s.online) return;
    s.online = k.v;
    if (web && web.key === webKey(s.card, k.ep)) {
      if (s.picked) web.mine = k.v.source;
      each(web.list, function (x, i) {
        if (x.source === k.v.source) web.list[i] = k.v; // back from another source: in the voice chosen here
      });
    }
    s.ep = k.ep;
    s.levels = null;
    s.base = data.quality && typeof data.quality === 'object' && !Array.isArray(data.quality) ? data.quality : null;
    if (k.page) { // the source's own links are drawn by webOwn; its page has written down by itself what is watched
      var more = {};
      for (var q in s.base) if (!webLinked(k.v, urlOf(s.base[q]))) more[q] = s.base[q];
      s.base = Object.keys(more).length ? more : null;
    } else window.lampac_online.watched(s.card, k.v, k.ep, s.picked);
    // the voice chosen by hand stays the wanted one, also when this episode is not out in it yet
    var was = webLast(s.card);
    remember(s.card, { o: { b: k.v.source, v: (s.picked !== 2 && !k.page && webWanted(s.card)) || k.v.voice, u: Date.now(), h: s.picked === 1 || (!!was.h && was.b === k.v.source) } });
    menu();
    releasesEvent();
    improve();
  }

  // ---- the player's «Качество» and «Дорожки»

  function webRow(url, v, call) {
    return { url: url, label: webLabel(v, v.voice), mx_online: v.id, mx_source: v.name, call: safe(call) };
  }

  function webLabel(v, voice) {
    var subs = v.stream && v.stream.subtitles && v.stream.subtitles.length;
    // «Дублированный [4К]» of a 480p video: the height of the row is the true one
    var who = String(voice || '').replace(/\s*\[\s*(?:\d[KК]|\d{3,4}[pр]?)\s*\]/gi, '');
    return [who, subs ? T('субтитры') : ''].filter(Boolean).join(' · ');
  }

  /** The qualities of the source that plays: its own links, else the levels of its stream. listed: what plays is in the
   *  map already — abr's «Оригинал» (the source as it came) or one of its ⚡ copies. */
  function webOwn(map, s, pd, listed) {
    var v = s.online;
    var copy = webCopy(pd);
    var cur = pd.url;
    listed = listed || copy;
    var taken = {};
    each(Object.keys(map), function (k) {
      taken[urlOf(map[k])] = true;
    });
    var links = v.stream && v.stream.quality;
    var names = links ? Object.keys(links).sort(function (a, b) {
      return parseInt(b, 10) - parseInt(a, 10);
    }) : [];
    var levels = s.levels || [];
    if (names.length > 1) {
      var auto = v.stream.auto; // the stream with all its levels: the app's player goes between them by itself
      if (auto && !listed) map[T('Авто')] = webRow(auto, v, function () {
        dropChange();
        if (pd.url !== auto) webLink(T('Авто'), auto);
      });
      each(names, function (q) {
        var p = parseInt(q, 10);
        var plays = webLinked(v, cur) ? links[q] === cur : cur === v.stream.url ? p === v.stream.height : !copy && p === pd.mx_online.height;
        var name = /^\d+$/.test(q) ? q + 'p' : q;
        if (map[name] || taken[links[q]]) return;
        map[name] = webRow(plays ? cur : links[q], v, function () {
          dropChange();
          if (plays && pd.url === cur) return; // «Оригинал» of tools/abr changes the link by itself
          pd.mx_online.height = p;
          keepTier(s.card, String(p));
          webLink(q, links[q]);
        });
      });
    } else if (levels.length > 1 && !copy) {
      var now = first(levels, function (l) { return l.url === pd.url; }) || first(levels, function (l) { return l.selected; });
      if (!now && !listed) map[T('Авто')] = webRow(pd.url, v, dropChange);
      each(levels.slice().sort(function (a, b) {
        return (parseInt(b.title, 10) || 0) - (parseInt(a.title, 10) || 0) ||
          (b === now ? 1 : 0) - (a === now ? 1 : 0) || (b.bitrate || 0) - (a.bitrate || 0);
      }), function (l) {
        if (!l.title || map[l.title] || (listed && l === now)) return;
        map[l.title] = webRow(l === now ? pd.url : l.change_quality ? l.url : '', v, function () {
          dropChange();
          if (l === now) return;
          keepTier(s.card, String(parseInt(l.title, 10) || ''));
          if (l.change_quality) return webLink(l.title, l.url);
          l.enabled = true; // hls.js goes over by itself
          menu();
        });
      });
    } else if (!listed) map[pd.mx_online.height ? pd.mx_online.height + 'p' : v.name] = webRow(pd.url, v, dropChange);
  }

  /** Transcoded on our server (tools/abr): all its addresses begin with that of «⚡ Авто». */
  function webCopy(pd) {
    return !!(pd && pd.abr && pd.abr.auto && String(pd.url).indexOf(pd.abr.auto) === 0);
  }

  /** One of the source's own links. */
  function webLinked(v, url) {
    var links = (v.stream && v.stream.quality) || {};
    return !!first(Object.keys(links), function (q) {
      return links[q] === url;
    });
  }

  function webLink(name, url) {
    dropChange();
    Lampa.PlayerPanel.listener.send('quality', { name: name, url: url }); // Lampa's own change of the link
    menu();
  }

  /** The other sources, the best picture of each. */
  function webRows(map, s) {
    if (!canOnline(s.card)) return;
    var ep = isSerial(s.card) ? s.ep : null;
    var w = web && web.key === webKey(s.card, ep) ? web : null;
    var list = w ? w.list.slice().sort(function (a, b) {
      return webTop(b) - webTop(a);
    }) : [];
    each(list, function (v) {
      if (w.bad[v.id] || (s.online && s.online.source === v.source)) return;
      var row = w.rows[v.id] = w.rows[v.id] || webRow('', v, function () {
        webMore(v);
      });
      row.mx_other = true; // player-ui: under «Онлайн-источники»
      row.mx_sizes = webSizes(v); // several: a list of its own opens
      row.label = webLabel(v, webIn(s.card, v).voice);
      if (!webRight(w, v)) row.label += (row.label ? ' · ' : '') + T('{m} мин', { m: Math.max(1, Math.round(v.stream.sec / 60)) }); // not the title's length
      var top = webTop(v);
      map[(top ? top + 'p · ' : '') + v.name] = row;
    });
    // Lampa's own menu does not say when it is opened: there the search is a row
    var old = w && w.full && !w.busy && (Date.now() - w.at > WEB_FRESH || !webAny(w)); // worth asking once more
    if (!ourPlayer() && (!w || old || !(w.busy || w.full))) map[T('Онлайн-источники')] = { url: '', label: T('найти'), call: safe(function () {
      Lampa.Noty.show(T('Ищем в онлайн-источниках…'));
      if (old && web === w) web = null;
      look();
    }) };
  }

  /** A source is chosen in «Качество»: which of its pictures, when it has several. */
  function webMore(v) {
    var sizes = webSizes(v);
    if (sizes.length < 2) return webTake(v, '', false);
    var back = Lampa.Controller.enabled().name;
    Lampa.Select.show({
      title: v.name,
      items: sizes.map(function (p) {
        return { title: p + 'p', mx_height: p };
      }),
      onSelect: function (a) {
        Lampa.Controller.toggle(back);
        webTake(v, '', false, null, a.mx_height);
      },
      onBack: function () {
        Lampa.Controller.toggle(back);
        Lampa.PlayerPanel.render().find('.player-panel__quality').trigger('hover:enter');
      }
    });
  }

  function webBusy(s) {
    return !!(web && web.busy && web.opt.enough > 1 && web.key === webKey(s.card, isSerial(s.card) ? s.ep : null));
  }

  /** «Качество» is opened: whatever else can play is looked for, once. */
  function look() {
    var s = session;
    if (!s || !(webPlaying() || (s.hash && s.hash === streamIds(playdata() || {})))) return;
    if (s.online && !s.asked && canTorrent() && (!s.view || working(s.view))) {
      s.asked = true;
      s.over = false;
      s.until = 0;
      refresh(true);
    }
    if (canOnline(s.card)) webSeek(s.card, isSerial(s.card) ? s.ep : null, true, function (w, busy) {
      if (session !== s || !playdata()) return false;
      if (!busy && !ourPlayer() && !webAny(w)) Lampa.Noty.show(T('В онлайн-источниках не нашлось'));
      menu();
      releasesEvent();
      return busy;
    });
    menu();
  }

  /** A source from the menu (its voice from «Дорожки»): what plays goes on until the other one is ready. auto: by itself
   *  (improve) — { id: in the list, top: the height, same: is this the length, … }. height: the picture chosen (webMore). */
  function webTake(v, id, voiced, auto, height) {
    var s = session;
    var pd = playdata();
    if (!s || !pd || hop) return;
    dropChange();
    var g = window.lampac_gst;
    if (g && g.stop) g.stop();
    var ep = isSerial(s.card) ? onScreen(s.card, pd, s.ep) : null;
    var c = change = { hash: '', audio: 0, id: id, label: (voiced && v.voice) || v.name, pd: pd, job: null, timer: 0, auto: !!auto };
    var waits = function () {
      return change === c && playdata() === pd && session === s;
    };
    var bad = safe(function () {
      if (change !== c) return;
      dropChange();
      if (!voiced && web) web.bad[found] = web.bad[v.id] = true;
      if (!auto) Lampa.Noty.show(T('{name}: видео не открылось', { name: c.label }));
      menu();
      releasesEvent();
    });
    c.timer = setTimeout(bad, WEB_MAX);
    if (!ourPlayer() && !auto) Lampa.Noty.show(T('Включаем {label}…', { label: c.label }));
    changeEvent();
    var top = auto ? auto.top : voiced ? 0 : height || webTop(v);
    var found = auto ? auto.id : v.id;
    if (!voiced && !auto) v = webIn(s.card, v);
    c.job = webReady(s.card, v, ep, function (ok) {
      if (!waits()) return;
      if (!ok || (auto && !auto.same(v.stream.sec))) return bad();
      webLineup(s.card, v, ep, function (item, list) {
        if (!waits()) return;
        var go = function () {
          if (auto && !upNow(auto, (top ? top + 'p · ' : '') + v.name, s.online ? { v: s.online } : { hash: s.hash, audio: nowTracks(s).on })) return;
          if (!auto && (height || top > webLimit(s.card))) keepTier(s.card, String(top)); // chosen for the picture
          webSit(null, s.card, v, ep, item, list, auto && auto.odd ? 0 : sameSecond(s.card, item, ep), auto ? 0 : voiced ? 2 : 1);
        };
        if ((auto && auto.odd) || several(item) !== several(pd)) return go(); // not the title: from the beginning; not the same second
        beside(c, item, height || Math.max(webLimit(s.card), top), go, bad);
      });
    }, top, voiced || (!!auto && !auto.odd));
  }

  function webVoices(s) {
    var row = function (v) {
      var id = 'online:' + v.id;
      return { id: id, lang: webSpeech(v.voice, s.card), name: v.voice, release: v.name, on: !!change && change.id === id };
    };
    var list = (s.online.others || []).filter(function (v) {
      return v.voice && v !== s.online && v.id !== s.online.id;
    }).slice(0, VOICES_MAX).map(row);
    return list.length ? { list: list, busy: false, now: s.online.voice ? { lang: webSpeech(s.online.voice, s.card), name: s.online.voice } : null } : null;
  }

  function webTakeVoice(s, id) {
    var now = s.online;
    var v = first(now.others, function (x) {
      return x !== now && 'online:' + x.id === id;
    });
    if (!v) return false;
    if (change && change.id === id) return true;
    keepVoice(s.card, { lang: webLang(v.voice), voice: v.voice });
    webTake(v, id, true);
    return true;
  }

  // ---- a better one takes over by itself
  //
  // Only while the quality is «Авто»: one chosen for the title is the limit, a source chosen by hand stays. The other
  // video is as long to the second (the same cut) and in the same voice; what turns out too heavy for this network goes
  // back to what played before.

  var UP_FOR = 150000; // what plays is looked after this long
  var UP_SAME = 20; // two copies of one cut differ by a few seconds
  var UP_SLOW = 9; // seconds the new one may stand still in its first two minutes
  var UP_REST = 86400000; // nobody has a better picture: the sources are not asked about it again this long
  var up = { key: '', n: 0, at: 0, back: null, slow: 0, timer: 0, gone: 0 }; // n: changes made for this video; back: what played before the last one; gone: the player was closed

  function webTired(card) {
    return Date.now() - ((tiers()[cardKey(card)] || {}).x || 0) < UP_REST;
  }

  /** The picture did not keep up here: the title is left alone as long, its sources start in 720p. */
  function upHeavy(card) {
    return Date.now() - ((tiers()[cardKey(card)] || {}).y || 0) < UP_REST;
  }

  function inRoom() {
    try {
      return !!window.WatchTogether.status().inRoom;
    } catch (e) {
      return false;
    }
  }

  /** The height of what plays: by the picture itself where it can't change on the way, else what the release or the
   *  source says of itself. */
  function upHeight(s, v) {
    var st = byHash(s.view, s.hash);
    var frame = Math.max(v.videoHeight || 0, Math.round((v.videoWidth || 0) * 9 / 16));
    frame = frame >= 2000 ? 2160 : frame >= 1300 ? 1440 : frame >= 1000 ? 1080 : frame >= 650 ? 720 : frame && 480;
    if (!s.online) return heightOf(st && st.tier) || frame;
    var pd = playdata();
    // a playlist whose levels the browser keeps to itself (Safari, a TV) begins with a small one
    var one = Object.keys((s.online.stream && s.online.stream.quality) || {}).length < 2 && (s.levels ? s.levels.length < 2 : !/\.(m3u8|mpd)/i.test(String(pd && pd.url)));
    return (one && !webCopy(pd) && frame) || webTop(s.online) || frame;
  }

  /** Whether auto-search chose what plays (else it stays, whatever it is). */
  function upMay(s) {
    if (s.online) return s.picked !== 1 && !(webLast(s.card).h && webLast(s.card).b === s.online.source);
    return (s.first === s.hash && !s.adopted) || ((tiers()[cardKey(s.card)] || {}).hs || []).indexOf(s.hash) >= 0;
  }

  function improve() {
    clearInterval(up.timer);
    var s = session;
    var card = s && s.card;
    var ep = s && isSerial(card) ? s.ep : null;
    if (!s || (isSerial(card) && !ep) || !inPlayer() || !on()) return;
    var key = webKey(card, ep);
    if (up.key !== key || (up.gone && Date.now() - up.gone > 10000)) { // a release may start in two steps, with the player closed between them
      up.key = key;
      up.n = up.slow = 0;
      up.back = null;
    }
    up.gone = 0;
    learn(card, ep);
    var began = Date.now();
    var asked = false;
    var pos = -1;
    var calm = 0; // a jump loads anew: it says nothing of the network
    var stop = function () {
      clearInterval(up.timer);
    };
    up.timer = setInterval(safe(function () {
      var pd = playdata();
      var v = video();
      var now = Date.now();
      if (session !== s || !pd || now - Math.max(began, up.back ? up.at : 0) > UP_FOR) return stop();
      var g = window.lampac_gst;
      if (hop || change || !v || v.paused || v.seeking || !(v.currentTime > 0) || (g && g.switching && g.switching())) return;
      if (window.lampac_handover && window.lampac_handover.busy && window.lampac_handover.busy()) return; // the person has chosen a link of this one
      var t = v.currentTime;
      var step = pos < 0 ? 1 : t - pos;
      pos = t;
      if (step > 5 || step < -1) calm = now + 10000;
      // no picture yet: it opens (the app's player stands at the place it goes on from all the while)
      if (step > -0.01 && step < 0.1 && now > calm && v.videoWidth > 0) up.slow++;
      if (up.back) {
        if (up.slow >= UP_SLOW) return upBack(s);
        if (now - up.at > 120000) up.back = null;
        return;
      }
      if (!upMay(s) || inRoom()) return stop();
      var less = s.online && !tierOf(card) && smaller(s); // is there one to go down to
      if (less && up.slow >= UP_SLOW) return less();
      var rest = function () { // nothing better to look for
        return less ? null : stop();
      };
      var len = v.duration;
      if (!(len > 0) || !isFinite(len)) return;
      var w = web && web.key === key ? web : null;
      each(w && s.online ? w.list : null, function (x) {
        if (x.source === s.online.source && x.stream) x.stream.sec = len; // now it is known for sure
      });
      var odd = !asLong(len, card, ep) && !s.adopted && !(w && webAgree(w, s.online && s.online.source, len));
      if (odd ? up.n > 4 : up.n > 1 || upHeavy(card)) return rest();
      var has = upHeight(s, v);
      if (!odd && lengths[key] !== 0 && (has >= webLimit(card) || (navigator.connection || {}).saveData)) return rest();
      if (!odd && has >= webLimit(card)) return; // its length is not known yet
      var end = bufferEnd(v);
      if (!odd && end && end - t < 5 && len - t > 10) return; // the network is busy with this one
      var go = better(s, w, len, has, odd);
      if (go) {
        up.n++;
        log('improve', key, odd ? 'length ' + Math.round(len) : has + 'p', 'at=' + Math.round(t));
        return go();
      }
      if (!settled(s)) return; // the server is still checking the releases
      if (!asked && canOnline(card) && (odd || !webTired(card))) {
        asked = true;
        return webSeek(card, ep, false, function (w, busy) {
          return busy && session === s && !!playdata();
        }, odd ? null : function (v) {
          return Math.abs(v.stream.sec - len) <= UP_SAME;
        });
      }
      if (w && w.busy) return;
      if (asked && !odd && !webTired(card)) remember(card, { x: now });
      rest();
    }), 1000);
  }

  /** What takes the place of the video that plays; null: nothing yet. odd: it is not the title at all. */
  function better(s, w, len, height, odd) {
    var card = s.card;
    var ep = isSerial(card) ? s.ep : null;
    var want = Math.min(webLimit(card), 1080);
    var most = Math.max(webLimit(card), 1440);
    var same = function (sec) {
      return odd ? sec > 0 && asLong(sec, card, ep) : Math.abs(sec - len) <= UP_SAME;
    };
    var st = s.online ? null : first(s.view && s.view.ladder, function (x) {
      var h = heightOf(x.tier);
      if (x.hash === s.hash || x.state !== 'ok' || !x.magnet || s.bad[x.hash] || !has(x, ep) || h > most) return false;
      var sec = (x.video && x.video.sec) || 0;
      return odd ? !sec || same(sec) : h > height && h >= want && same(sec) && sameVoice(s, x) >= 0;
    });
    if (st) return function () {
      swapTo(s, st, Math.max(sameVoice(s, st), 0), { label: st.label, auto: { odd: odd } });
    };
    var best = null;
    var mine = hearing(s);
    var takes = function (v, to, top) {
      if (!best || top > best.top) best = { v: to, top: top, id: v.id, same: same, odd: odd };
    };
    if (odd) {
      var any = w && webBest(w);
      if (any && same(any.stream.sec) && !(s.online && s.online.source === any.source)) takes(any, webIn(card, any), any.stream.height);
    } else each(mine && w ? w.list : null, function (v) {
      if (w.bad[v.id] || v.by_hand || (s.online && s.online.source === v.source) || !same(v.stream.sec)) return;
      var top = 0;
      var links = Object.keys(v.stream.quality || {});
      each(links, function (q) {
        if (parseInt(q, 10) <= most) top = Math.max(top, parseInt(q, 10));
      });
      if (!links.length) top = v.stream.height; // one stream with all its levels
      var to = top > height && top >= want && first([v].concat(v.others || []), function (x) {
        var its = webSaid(x.voice, card);
        return !!its && knownVoice([mine], its);
      });
      if (to) takes(v, to, top);
    });
    return best && function () {
      webTake(best.v, '', false, best);
    };
  }

  /** The change is about to be made: may it, and what to go back to. false: the person has paused, later. */
  function upNow(auto, label, was) {
    if ((video() || {}).paused) {
      up.n--;
      dropChange();
      return false;
    }
    up.at = Date.now();
    up.slow = 0;
    up.back = auto.back || auto.odd ? null : was;
    Lampa.Noty.show(auto.back ? T('Сеть не успевает — включаем {label}', { label: label }) :
      auto.odd ? T('Длительность не та — включаем {label}', { label: label }) : T('Качество улучшено: {label}', { label: label }));
    return true;
  }

  /** What plays is too heavy for this network from the start: the next smaller picture of the same source. */
  function smaller(s) {
    var v = s.online;
    var st = v.stream || {};
    var top = 0;
    each(Object.keys(st.quality || {}), function (q) {
      if (parseInt(q, 10) < st.height) top = Math.max(top, parseInt(q, 10));
    });
    return top ? function () {
      up.slow = 0;
      remember(s.card, { y: Date.now() });
      log('improve: less', top, 'at=' + Math.round((video() || {}).currentTime || 0));
      webTake(v, '', false, { id: v.id, top: top, back: true, same: function () {
        return true;
      } });
    } : null;
  }

  /** The better picture is too heavy for this network. */
  function upBack(s) {
    var was = up.back;
    up.back = null;
    remember(s.card, { y: Date.now() });
    log('improve: back', Math.round((video() || {}).currentTime || 0));
    if (was.v) return webTake(was.v, '', false, { id: was.v.id, top: (was.v.stream || {}).height, back: true, same: function () {
      return true;
    } });
    var st = byHash(s.view, was.hash);
    if (st) swapTo(s, st, was.audio || 0, { label: st.label, auto: { back: true } });
  }

  // ---- the next episode, a source that is lost

  /** The hop goes online: the source that plays first, then the others. torrents: the trackers come after them. */
  function hopOnline(h, why, torrents) {
    h.web = false; // once
    h.pass = 0;
    h.stage = 'online';
    h.until = Date.now() + WEB_MAX;
    var waits = function () {
      return hop === h && h.stage === 'online';
    };
    h.lost = safe(function () {
      if (!waits()) return;
      h.stage = '';
      if (torrents && canTorrent()) hopAsk(h);
      else hopFail(h, why);
    });
    say(h, T('Ищем в онлайн-источниках…'));
    var take = function (v) {
      if (!v) return h.lost();
      h.until = Date.now() + WEB_MAX;
      say(h, [v.name, v.voice].filter(Boolean).join(' · '));
      webSeat(h, h.card, v, h.ep, h.at, false, waits);
    };
    var rest = function () {
      webFirst(h.card, h.ep, waits, take);
    };
    var s = session;
    if (!webPlaying() || h.dead) return rest();
    var v = !h.ep || sameEpisode(s.ep, h.ep) ? s.online : window.lampac_online.episode(webKept(s.online, h.card), s.ep, h.ep);
    webReady(h.card, v, h.ep, function (ok) {
      if (!waits()) return;
      if (ok) return take(v);
      webFor(h.card, h.ep).bad[v.id] = true;
      rest();
    });
  }

  /** The source that plays in the voice the title goes on in: this episode may have been in another one. */
  function webKept(v, card) {
    var kept = plain(webWanted(card));
    return first(v.others || [], function (x) {
      return !!kept && plain(x.voice) === kept;
    }) || v;
  }

  /** The same source once more, then another one, then a release. */
  function webRescue(s, o) {
    var v = s.online;
    var ep = isSerial(s.card) ? s.ep : null;
    log('rescue online', v.id, saving(s.card, ep), 'n=' + (saves.n + 1), 'at=' + Math.round(o.at || 0));
    saves.at = Date.now();
    var h = newHop('rescue', s.card, ep, o.at || 0);
    var why = T('Онлайн-источник не отвечает');
    if (++saves.n > RESCUE_MAX) {
      h.web = false;
      hopFail(h, why);
      return true;
    }
    v.opened = 0; // its link is no good any more
    if (saves.n > 1 || (o.cold && Date.now() - woke > WOKE)) { // after a sleep the same source with a new link first
      h.dead = true;
      webFor(s.card, ep).bad[v.id] = true;
    }
    hopOnline(h, why, true);
    return true;
  }

  function webInit() {
    var P = Lampa.PlayerPanel;
    var V = Lampa.PlayerVideo;
    if (!P || !P.listener || !V || !V.listener) return;
    // Lampa opens a stream at the level its setting names: ours start with webLimit
    var field = Lampa.Storage.field;
    Lampa.Storage.field = function (name) {
      if (name === 'video_quality_default' && (pageHeight || webPlaying())) return String(pageHeight || webLimit(session.card));
      return field.apply(this, arguments);
    };
    V.listener.follow('levels', safe(function (e) {
      if (!webPlaying() || !e || !e.levels) return;
      if (!webCopy(playdata())) { // a ⚡ copy has its own
        session.levels = e.levels;
        // a wide frame, 1920×818, is 1080p here as in the list it was chosen from; Lampa goes by the height alone
        var frame = window.lampac_online.frame; // none in an online.js still in a cache
        if (frame) each(e.levels, function (l) {
          if (l.width > 0) l.title = frame(l.width, l.height || 0) + 'p';
        });
      }
      menu();
    }));
    V.listener.follow('error', safe(function (e) {
      if (!guard || !guard.web || !e || !e.fatal) return;
      if (guard.reserve) guard.at = Date.now(); // Lampa goes over to the spare link by itself
      else guard.fatal = true;
      guard.reserve = false;
    }));
    V.listener.follow('subs', function (e) {
      subsNow = e && e.subs;
    });
    // another link of the same video is a new <video>: the subtitles that came with it are given to that one too
    P.listener.follow('quality', safe(function (e) {
      if (!e || !e.auto) dropChange(); // a row that Lampa changes by itself was pressed: another source is not wanted any more
      if (webPlaying()) setTimeout(menu, 0); // the menu names what plays by its link
      var pd = playdata();
      var v = video();
      if (!pd || !v || v.customSubs || !pd.subtitles || !pd.subtitles.length || /\/gst\//.test(String(pd.url))) return;
      var was = first(subsNow, function (x) {
        return x.selected;
      });
      Lampa.Player.subtitles(pd.subtitles);
      var now = was && first(v.customSubs, function (x) {
        return x.url && x.url === was.url;
      });
      if (!now) return;
      now.mode = 'showing';
      now.selected = true;
      V.subsview(true);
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
    if (!webPlaying()) prepare(card, ep, true, function () {}); // an online link would be stale by then
    return true;
  }

  /** The same episode opened before its time, out of sight (player-ui, lampa/ahead.ts): done({ item, at, height, go }) —
   *  go() puts it on the screen at once; done(null) — not found, it is looked for as ever when its time comes. What plays,
   *  the menus and the list of sources are left alone: online only the source that plays is asked. */
  function ahead(card, to, done) {
    var ep = { s: parseInt(to.s, 10), e: parseInt(to.e, 10) };
    var s = session;
    var over = false;
    var timer = 0;
    var link = null;
    var tries = 0;
    var h = { card: card, ep: ep, key: '', bad: {}, missed: null };
    var waits = function () {
      return !over && !hop;
    };
    var end = safe(function (r) {
      if (over) return;
      over = true;
      clearTimeout(timer);
      done(r || null);
    });

    function ask() {
      prepare(card, ep, true, next);
    }

    function next(v) {
      if (!waits()) return;
      if (v && v.key) h.key = v.key;
      var pick = hopPick(h, v);
      if (pick) return open(v, pick);
      if (v && (v.blocked || !working(v))) return end();
      timer = setTimeout(safe(function () {
        if (!waits()) return;
        if (!h.key || (v && v.state === 'none')) return ask();
        api('state', taste(card, { key: h.key, e: ep.e }), next, function () {
          next(null);
        }, 8000);
      }), AHEAD_POLL);
    }

    function open(v, stream) {
      var bad = h.missed = function () {
        if (!waits()) return;
        h.bad[stream.hash] = true; // it opens at its time or it doesn't: the server is not told now
        if (++tries < HOP_TRIES) next(v);
        else end();
      };
      added(h, waits, stream, function (hash, files) {
        var f = fileFor(stream, files, ep);
        if (!f) return bad();
        lineup(card, stream, hash, files, function (list) {
          if (!waits()) return;
          var item = first(list, function (x) {
            return x.id === f.id;
          });
          if (!item) return bad();
          alive(item, waits, function () {
            var at = entryOf(card, item, ep, 0);
            end({ item: item, at: at, height: 0, go: function () {
              seat(null, card, v.key || h.key, ep, v, stream, hash, files, list, item, at);
            } });
          }, bad);
        });
      });
    }

    if (!webPlaying()) ask();
    else if (!canOnline(card)) setTimeout(end, 0);
    else {
      var v = window.lampac_online.episode(webKept(s.online, card), s.ep, ep);
      link = webReady(card, v, ep, function (ok) {
        if (!waits()) return;
        if (!ok) return end();
        webLineup(card, v, ep, function (item, list) {
          var at = entryOf(card, item, ep, 0);
          end({ item: item, at: at, height: webLimit(card), go: function () {
            webSit(null, card, v, ep, item, list, at);
          } });
        });
      });
    }
    return { stop: function () {
      over = true;
      clearTimeout(timer);
      if (link && link.stop) link.stop();
    } };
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
    // a release pressed in Lampa's list is the person's own choice from now on, however long they looked for it
    Lampa.Listener.follow('torrent', function (e) {
      if (!e || e.type !== 'onenter' || e.mx_auto) return;
      manualAt = Date.now();
      var card = e.card || activeCard();
      if (card && lately(card)) remember(card, { o: null });
    });
    safe(hookVoice)();
    if (Lampa.Player && Lampa.Player.listener) {
      Lampa.Player.listener.follow('create', safe(webPage));
      Lampa.Player.listener.follow('start', safe(onPlayerStart));
      // cancelled on the player's first screen (player-ui): the list pressed for the person goes with it
      window.addEventListener('mx-opening-cancel', safe(function () {
        clearInterval(filling);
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
    safe(webInit)();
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
    startAt: startAt,
    voiceIndex: voiceIndex,
    hop: hopState,
    cancelHop: cancelHop,
    retryHop: retryHop,
    rescue: rescue,
    standIn: standIn,
    instead: instead,
    atOnce: atOnce,
    warm: warm,
    ahead: ahead,
    // player-ui's «Дорожки» and «Качество»: the other releases (their voices, whether more are being checked), the one on
    // its way, what plays after all; 'mx-auto-releases' and 'mx-auto-switch' say when to read them again
    voices: voices,
    takeVoice: takeVoice,
    changing: changing,
    stay: stay,
    checking: function () {
      if (!session || !(webPlaying() || session.hash === streamIds(playdata() || {}))) return false;
      return !settled(session) || webBusy(session);
    },
    // «Качество» is opened: the online sources are asked
    look: look,
    // «Продолжить» for a title last watched online: resumes — would it go on from here; resume: goes on (false: the
    // caller's turn)
    resumes: resumes,
    resume: resume,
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
