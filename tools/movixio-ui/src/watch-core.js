/* Movixio «what to watch next» memory: the pure part, no Lampa, no DOM. Loaded by the plugin (window.MxWatchCore)
 * and by the unit tests (node: module.exports).
 *
 * A record = the torrent a person chose for a title and where they are in it:
 *   { v: 1, u: <ms, last change>, card: { id, type: 'tv'|'movie' },
 *     hash: <infohash>, link: <magnet / .torrent URL as the release list gave it, or ''>, rt: <release title>,
 *     i: <file id in the torrent>, files: [ { i, s, e, h } ]  — every video file in Lampa's order:
 *       i = file id, s/e = season/episode (0 when unknown), h = the timeline hash Lampa keeps the position under }
 * A record never holds `time` or `percent`: the server table it shares with the positions treats such rows as
 * positions (Modules/Sync/TimeCode restoreAll). ES5: TV browsers run it. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MxWatchCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FINISHED = 90; // percent: an episode or a film counts as watched from here on (Lampa's own mark)
  var MAX_FILES = 400; // a long anime torrent; more than this is not a season pack we can step through

  /** The viewer's language (tools/i18n/i18n.js); the unit tests have no page and read the Russian text. */
  function T(text, vars) {
    if (typeof window === 'object' && window.MxT) return window.MxT.T(text, vars);
    return text.replace(/\{(\w+)\}/g, function (m, k) { return vars[k]; });
  }

  function num(x) {
    var n = parseInt(x, 10);
    return isNaN(n) ? 0 : n;
  }

  /** The record is usable: the right shape, a torrent to open again, a file to start. */
  function valid(r) {
    return !!(r && typeof r === 'object' && r.v === 1 && r.card && r.card.id && /^[0-9a-f]{40}$/i.test(r.hash || '') &&
      typeof r.i === 'number' && r.files && r.files.length && r.files.length <= MAX_FILES);
  }

  /** card → the key the server keeps it under: "<id>_tv" / "<id>_movie" (TimeCode's card_id). */
  function cardKey(card) {
    if (!card || !card.id) return '';
    return card.id + '_' + (isSerial(card) ? 'tv' : 'movie');
  }

  /** The key a record is kept under (the same as cardKey of its card). */
  function recordKey(r) {
    return r && r.card && r.card.id ? r.card.id + '_' + (r.card.type === 'tv' ? 'tv' : 'movie') : '';
  }

  function isSerial(card) {
    return !!(card && (card.name || card.original_name || card.number_of_seasons || card.first_air_date));
  }

  /** Lampa's file list items (the torrent's video files, already sorted) → the record's compact list. */
  function compactFiles(items) {
    var out = [];
    for (var k = 0; k < (items || []).length && out.length < MAX_FILES; k++) {
      var it = items[k] || {};
      if (it.id === undefined || it.id === null) continue;
      out.push({ i: num(it.id), s: num(it.season), e: num(it.episode), h: (it.timeline && it.timeline.hash) || it.hash || '' });
    }
    return out;
  }

  /** A record from the file the person started (Lampa's 'torrent_file' onenter: element + items). */
  function fromStart(card, release, element, items, now) {
    if (!card || !card.id || !element) return null;
    var hash = String(element.torrent_hash || '').toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(hash)) return null;
    var files = compactFiles(items && items.length ? items : [element]);
    if (!files.length) return null;
    var rel = release && release.card === card.id && (!release.hash || release.hash === hash) ? release : null;
    return {
      v: 1,
      u: now || Date.now(),
      card: { id: card.id, type: isSerial(card) ? 'tv' : 'movie' },
      hash: hash,
      link: (rel && rel.link) || '',
      rt: String((rel && rel.title) || '').slice(0, 200),
      i: num(element.id),
      files: files
    };
  }

  /** The person moved to another file of the same torrent (next episode, the episode list): the record follows. */
  function moved(r, hash, fileId, now) {
    if (!valid(r) || String(hash || '').toLowerCase() !== r.hash) return null;
    var id = num(fileId);
    if (id === r.i || at(r, id) < 0) return null;
    var copy = clone(r);
    copy.i = id;
    copy.u = now || Date.now();
    return copy;
  }

  function at(r, fileId) {
    for (var k = 0; k < r.files.length; k++) if (r.files[k].i === fileId) return k;
    return -1;
  }

  function clone(r) {
    return JSON.parse(JSON.stringify(r));
  }

  /** Two copies of a record (this device, the server): the later change wins; a broken one never does. */
  function merge(local, server) {
    var a = valid(local) ? local : null;
    var b = valid(server) ? server : null;
    if (!a) return b;
    if (!b) return a;
    return (b.u || 0) > (a.u || 0) ? b : a;
  }

  function watched(view) {
    return !!(view && (view.percent || 0) >= FINISHED);
  }

  /**
   * What the main button starts. view(h) → Lampa's timeline for a file ({ time, duration, percent }) or null.
   * → { file, mode: 'continue' | 'start' | 'next', left: seconds left or 0 }, or null when everything is watched.
   */
  function target(r, view) {
    if (!valid(r)) return null;
    var k = at(r, r.i);
    if (k < 0) k = 0;
    var file = r.files[k];
    var v = file.h ? view(file.h) : null;
    if (!watched(v)) {
      var time = (v && v.time) || 0;
      var dur = (v && v.duration) || 0;
      return { file: file, mode: time > 0 ? 'continue' : 'start', left: dur > 0 && time > 0 && dur > time ? Math.round(dur - time) : 0 };
    }
    for (var n = k + 1; n < r.files.length; n++) {
      var f = r.files[n];
      if (!watched(f.h ? view(f.h) : null)) return { file: f, mode: 'next', left: 0 };
    }
    return null;
  }

  /** 4200 → "1 ч 10 мин", 600 → "10 мин", under a minute → "меньше минуты". */
  function duration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec < 60) return T('меньше минуты');
    var h = Math.floor(sec / 3600);
    var m = Math.round((sec - h * 3600) / 60);
    if (m === 60) {
      h += 1;
      m = 0;
    }
    return T(!h ? '{m} мин' : m ? '{h} ч {m} мин' : '{h} ч', { h: h, m: m });
  }

  function episodeText(file) {
    if (!file || !file.e) return '';
    return T(file.s ? '{s} сезон, {e} серия' : '{e} серия', { s: file.s, e: file.e });
  }

  /** A release title → its short sign for the button: "LostFilm · 1080p", "Дубляж · 4K HDR". */
  function releaseTags(title) {
    title = String(title || '');
    var quality = /\b(2160p|4k|uhd)\b/i.test(title) ? '4K' : /\b1080[pi]\b/i.test(title) ? '1080p' : /\b720p\b/i.test(title) ? '720p' : '';
    if (quality && /\b(hdr10\+?|hdr|dolby\s*vision|dovi)\b/i.test(title)) quality += ' HDR';
    var voice = '';
    var bar = title.lastIndexOf('|');
    if (bar >= 0) {
      voice = title.slice(bar + 1).split(',')[0].replace(/^\s+|\s+$/g, '');
    } else {
      var known = title.match(/\b(LostFilm|HDRezka(?:\s+Studio)?|NewStudio|AlexFilm|Jaskier|TVShows|Кубик в Кубе|Дубляж|Red Head Sound|AniLibria|AniDUB|SDI Media|Пифагор|Кураж-Бамбей)\b/i);
      if (known) voice = known[1];
    }
    if (voice.length > 24) voice = voice.slice(0, 23).replace(/\s+$/, '') + '…';
    return [voice, quality].filter(Boolean).join(' · ');
  }

  /** The main button's words for a target. */
  function label(t, rt) {
    if (!t) return null;
    var ep = episodeText(t.file);
    var title = t.mode === 'continue' ? T('Продолжить') : T('Смотреть');
    var sub = [];
    if (t.mode === 'continue' && t.left >= 60) sub.push(T('осталось {time}', { time: duration(t.left) }));
    if (t.mode === 'next') sub.push(T('следующая серия'));
    var tags = releaseTags(rt);
    if (tags) sub.push(tags);
    return { title: title, detail: ep, sub: sub.join(' · ') };
  }

  /**
   * A wide card of «Продолжить просмотр» (the TV main page): one line and the bar.
   * t = target(); view = Lampa's Timeline.view. A film or an episode without a known file: its own timeline view.
   * → { text: "1 сезон, 5 серия · осталось 21 мин" | "Фильм · осталось 48 мин" | "1 сезон, 4 серия · следующая серия",
   *     percent: 0..100 (0: no bar) }
   */
  function cardLine(t, view, serial) {
    var parts = [];
    var percent = 0;
    if (t) {
      var ep = episodeText(t.file);
      parts.push(ep || (serial ? T('Сериал') : T('Фильм')));
      if (t.mode === 'continue') {
        var v = t.file && t.file.h ? view(t.file.h) : null;
        percent = v && v.percent > 0 ? Math.min(100, Math.round(v.percent)) : 0;
        if (t.left >= 60) parts.push(T('осталось {time}', { time: duration(t.left) }));
      } else if (t.mode === 'next') {
        parts.push(T('следующая серия'));
      }
    }
    return { text: parts.join(' · '), percent: percent };
  }

  /**
   * The episode touched last by Lampa's own positions (an online source: no torrent to remember), as nextEpisode picks
   * it, for a card that knows how many seasons there are and not how long they are.
   * seen(s, e) → { percent, time, duration, updated } or null. → { s, e, v } or null
   */
  function lastEpisode(seasons, seen) {
    var best = null;
    var stamp = -1;
    for (var s = 1; s <= Math.min(num(seasons) || 1, 60); s++) {
      for (var e = 1; e <= 60; e++) {
        var v = seen(s, e);
        if (!v || !(v.percent > 0) || num(v.updated) < stamp) continue;
        stamp = num(v.updated);
        best = { s: s, e: e, v: v };
      }
    }
    return best;
  }

  /** … as a line of the wide card: "2 сезон, 7 серия · осталось 21 мин" and the bar, a finished one "… · просмотрена". */
  function lastLine(last) {
    var parts = [episodeText(last)];
    if (watched(last.v)) return { text: parts.concat(T('просмотрена')).join(' · '), percent: 0 };
    var left = (last.v.duration || 0) - (last.v.time || 0);
    if (last.v.time > 0 && left >= 60) parts.push(T('осталось {time}', { time: duration(left) }));
    return { text: parts.join(' · '), percent: Math.min(100, Math.round(last.v.percent)) };
  }

  /** A position of Lampa's own (a film watched without a remembered torrent): the same line. */
  function viewLine(v, serial) {
    var parts = [serial ? T('Сериал') : T('Фильм')];
    var percent = 0;
    if (v && v.percent > 0 && v.percent < FINISHED) {
      percent = Math.round(v.percent);
      if (v.duration > 0 && v.time > 0 && v.duration - v.time >= 60) parts.push(T('осталось {time}', { time: duration(v.duration - v.time) }));
    }
    return { text: parts.join(' · '), percent: percent };
  }

  /** The torrent again from its infohash when the release list gave no link (e.g. «Мои торренты»). */
  function magnet(hash) {
    return 'magnet:?xt=urn:btih:' + String(hash || '').toLowerCase();
  }

  /**
   * Where a series goes on (its «Серии» tab opens there), from Lampa's own positions, whatever played them:
   * the episode touched last (by its stamp; the furthest one when stamps tie or are missing) while it is
   * unfinished, else the first unwatched one after it, across seasons.
   * seasons = [{ s, count }] in order; view(s, e) → Lampa's timeline ({ percent, updated }) or null.
   * → { s, e, mode: 'continue' | 'next' }, or null when nothing was watched or nothing is left.
   */
  function nextEpisode(seasons, view) {
    var list = [];
    for (var a = 0; a < (seasons || []).length; a++) {
      var count = num(seasons[a] && seasons[a].count);
      for (var e = 1; e <= count && list.length < 5000; e++) list.push({ s: num(seasons[a].s), e: e, v: view(num(seasons[a].s), e) });
    }
    var best = -1;
    var stamp = -1;
    for (var k = 0; k < list.length; k++) {
      var v = list[k].v;
      if (!v || !((v.percent || 0) > 0)) continue;
      var u = num(v.updated);
      if (u >= stamp) {
        stamp = u;
        best = k;
      }
    }
    if (best < 0) return null;
    if (!watched(list[best].v)) return { s: list[best].s, e: list[best].e, mode: 'continue' };
    for (var j = best + 1; j < list.length; j++) {
      if (!watched(list[j].v)) return { s: list[j].s, e: list[j].e, mode: 'next' };
    }
    return null;
  }

  return {
    FINISHED: FINISHED,
    valid: valid,
    cardKey: cardKey,
    recordKey: recordKey,
    isSerial: isSerial,
    compactFiles: compactFiles,
    fromStart: fromStart,
    moved: moved,
    merge: merge,
    target: target,
    duration: duration,
    episodeText: episodeText,
    releaseTags: releaseTags,
    label: label,
    cardLine: cardLine,
    viewLine: viewLine,
    lastEpisode: lastEpisode,
    lastLine: lastLine,
    magnet: magnet,
    nextEpisode: nextEpisode
  };
});
