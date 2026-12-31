/* Several episodes in a file (watch-core.js, «several episodes in a file»): the lengths of short seasons are remembered,
 * and Lampa's own question «how much of this episode was watched» is answered for the episode, not for the file that
 * bears its number. Everything that asks it — the page's list, «Продолжить», the player's list, auto-search, Lampa's own
 * pages — then agrees. The positions themselves stay where they were: under the number of the file. ES5. */
(function () {
  'use strict';

  var core = window.MxWatchCore;
  if (window.MxPairs || !core) return;

  var KEY = 'mx_runs'; // { "<card id>": { u: <ms>, s: { "<season>": [11, 11, 22…] } } }, seasons of short episodes only
  var MAX = 80;
  var asked = {}; // "<id> <season>": its lengths came during this visit
  var cache = {}; // the same → pairs() of the positions as they are now
  var all = null;

  function read() {
    if (all) return all;
    try {
      all = Lampa.Storage.get(KEY, '{}');
      if (typeof all === 'string') all = JSON.parse(all || '{}');
    } catch (e) { /* a broken store */ }
    if (!all || typeof all !== 'object') all = {};
    return all;
  }

  /** The season's episodes came from the catalogue: [{ episode_number, runtime }]. */
  function learn(id, s, episodes) {
    if (!id || !(s > 0) || !episodes || !episodes.length) return;
    asked[id + ' ' + s] = true;
    var runs = [];
    for (var k = 0; k < episodes.length; k++) {
      if (Number(episodes[k].episode_number) !== k + 1) return; // numbered in some other way: a file is left as it is
      runs.push(Math.round(episodes[k].runtime) || 0);
    }
    var had = runsOf(id, s);
    if (!core.brief(runs) || (had && had.join() === runs.join())) return;
    var store = read();
    var it = store[id] = store[id] || { s: {} };
    it.s[s] = runs;
    it.u = Date.now();
    var ids = Object.keys(store);
    if (ids.length > MAX) {
      ids.sort(function (a, b) { return (store[b].u || 0) - (store[a].u || 0); });
      for (k = MAX; k < ids.length; k++) delete store[ids[k]];
    }
    cache = {};
    try {
      Lampa.Storage.set(KEY, store, true);
    } catch (e) { /* until the page is closed */ }
  }

  function runsOf(id, s) {
    var it = read()[id];
    return (it && it.s && it.s[s]) || null;
  }

  var own = null; // Lampa's watchedEpisode

  /** Lampa's position under a number, whatever that number is of. */
  function raw(card, s, n) {
    return (own || Lampa.Timeline.watchedEpisode).call(Lampa.Timeline, card, s, n, true);
  }

  /** { runs, p } of a season this person watches by files of several episodes, or null. */
  function of(card, s) {
    var runs = card && card.id ? runsOf(card.id, s) : null;
    if (!runs) return null;
    var key = card.id + ' ' + s;
    if (!(key in cache)) cache[key] = core.pairs(runs, function (n) { return raw(card, s, n); });
    return cache[key] ? { runs: runs, p: cache[key] } : null;
  }

  function view(card, s, e) {
    var is = null;
    try {
      is = of(card, Number(s));
    } catch (x) { /* as Lampa has it */ }
    if (!is || !(e >= 1) || e > is.runs.length) return raw(card, s, e);
    return core.partView(is.runs, is.p, Number(e), function (n) { return raw(card, s, n); });
  }

  /** done(): the season's lengths are known, or it takes too long to wait for them. */
  function ready(card, s, done, wait) {
    if (!card || !card.id || asked[card.id + ' ' + s] || runsOf(card.id, s) || !Lampa.Api || !Lampa.Api.seasons) return done();
    var over = false;
    var end = function () {
      if (over) return;
      over = true;
      asked[card.id + ' ' + s] = true;
      done();
    };
    setTimeout(end, wait || 1500);
    try {
      Lampa.Api.seasons(card, [s], end);
    } catch (e) {
      end();
    }
  }

  /** The position a file is played with, under its own number n. many: it has several episodes. What a file of the other
   *  kind left under that number (its length tells) is no place to go on from. */
  function live(card, s, n, many) {
    var v = raw(card, s, n);
    var m = core.brief(card && card.id ? runsOf(card.id, s) : null);
    if (m && v.duration > 0 && (v.duration >= 1.6 * m * 60) !== !!many) v.time = v.percent = v.duration = 0;
    return v;
  }

  /** The second of a file { s, e, t: the last episode } from which its episode n is watched; -1: from where the person
   *  stopped, that is inside this very episode (or the file is one episode). v — the file's position. */
  function entry(card, file, n, v) {
    var runs = card && card.id && file && file.t > file.e ? runsOf(card.id, file.s) : null;
    if (!runs || !(n >= file.e && n <= file.t)) return -1;
    var min = 1.6 * core.brief(runs) * 60;
    var is = v && v.duration >= min;
    var at = core.share(runs, [file.e, file.t], n, is ? v.duration : length(card, file));
    var time = is && (v.percent || 0) < core.FINISHED ? v.time || 0 : 0;
    if (time ? time >= at.from && time < at.to - 20 : n === file.e) return -1;
    return Math.round(at.from);
  }

  /** How long the file should be, seconds; 0: not known. */
  function length(card, file) {
    var runs = card && card.id && file ? runsOf(card.id, file.s) : null;
    var sum = 0;
    if (runs) for (var k = file.e; k <= (file.t || file.e); k++) sum += runs[k - 1] || core.brief(runs);
    return sum * 60;
  }

  /** What is on the screen at this second of the file: { s, e, off: seconds into that episode }, null: one episode. */
  function at(card, file, sec, duration) {
    var runs = card && card.id && file && file.t > file.e ? runsOf(card.id, file.s) : null;
    for (var n = file && file.t; runs && n >= file.e; n--) {
      var from = core.share(runs, [file.e, file.t], n, duration || length(card, file)).from;
      if (sec >= from) return { s: file.s, e: n, off: sec - from };
    }
    return null;
  }

  /** The second of the file from which its episode n goes. */
  function from(card, file, n, duration) {
    var runs = card && card.id && file && file.t > file.e ? runsOf(card.id, file.s) : null;
    return runs ? core.share(runs, [file.e, file.t], n, duration || length(card, file)).from : 0;
  }

  var due = null; // the file pressed for one of its episodes: { hash: its position's, card, file, n, until }

  /** A file is about to be started for its episode n: it starts there, whoever opens it. */
  function expect(card, file, hash, n) {
    due = hash && file && file.t > file.e && n ? { hash: hash, card: card, file: file, n: n, until: Date.now() + 120000 } : null;
  }

  function onCreate(e) {
    var data = e && e.data;
    var d = due;
    if (!d || !data || !data.timeline || data.timeline.hash !== d.hash) return;
    due = null;
    if (Date.now() < d.until) begin(data, entry(d.card, d.file, d.n, data.timeline));
  }

  /** The play starts at this second (0: from the beginning; -1: as it would by itself). */
  function begin(data, at) {
    if (at < 0) return;
    var v = data.timeline;
    if (at > 0 && window.mx_auto && window.mx_auto.startAt) return window.mx_auto.startAt(data, at);
    v.time = at;
    v.percent = at && v.duration > at ? Math.max(1, Math.min(80, Math.round(100 * at / v.duration))) : 0;
  }

  function init() {
    var line = Lampa.Timeline;
    if (!line || typeof line.watchedEpisode !== 'function' || own) return;
    own = line.watchedEpisode;
    line.watchedEpisode = function (card, s, e, whole) {
      var v = view(card, s, e);
      return whole ? v : v.percent;
    };
    if (line.listener) line.listener.follow('update', function () { cache = {}; });
    if (Lampa.Player && Lampa.Player.listener) Lampa.Player.listener.follow('create', function (e) {
      try {
        onCreate(e);
      } catch (x) { /* it starts as it would */ }
    });
    var api = Lampa.Api;
    var seasons = api && api.seasons;
    if (typeof seasons === 'function') api.seasons = function (card, list, done) {
      return seasons.call(api, card, list, function (data) {
        try {
          for (var s in data || {}) if (card && data[s]) learn(card.id, Number(s), data[s].episodes);
        } catch (e) { /* the names are what was asked for */ }
        return done.apply(this, arguments);
      });
    };
  }

  window.MxPairs = {
    init: init, learn: learn, runs: runsOf, of: of, raw: raw, live: live, ready: ready, entry: entry, length: length, expect: expect,
    at: at, from: from, begin: begin,
    /** Positions came from another device past Lampa's «update». */
    fresh: function () { cache = {}; }
  };
})();
