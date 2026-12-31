// Unit tests for src/watch-core.js (the «what to watch next» memory). Run: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../src/watch-core.js');

const HASH = 'abcdef0123456789abcdef0123456789abcdef01';
const series = { id: 95396, name: 'Разделение', original_name: 'Severance' };
const film = { id: 603, title: 'Матрица', original_title: 'The Matrix' };

// Lampa's file list items for a two-season torrent: ids 1..9 (S01E01..S01E09), 10..19 (S02E01..S02E10)
function seasonItems() {
  const items = [];
  let id = 1;
  for (let e = 1; e <= 9; e++) items.push({ id: id++, season: 1, episode: e, timeline: { hash: 'h1_' + e }, torrent_hash: HASH.toUpperCase() });
  for (let e = 1; e <= 10; e++) items.push({ id: id++, season: 2, episode: e, timeline: { hash: 'h2_' + e }, torrent_hash: HASH.toUpperCase() });
  return items;
}

function record(fileId, extra) {
  const items = seasonItems();
  const el = items.find((x) => x.id === fileId);
  return Object.assign(core.fromStart(series, { card: series.id, title: 'Разделение / Severance [S01-02] WEB-DL 1080p | LostFilm, HDRezka', link: 'magnet:?xt=urn:btih:' + HASH }, el, items, 1000), extra || {});
}

function views(map) {
  return (h) => map[h] || null;
}

test('fromStart keeps the release, the file and every episode with its timeline hash', () => {
  const r = record(12);
  assert.equal(core.valid(r), true);
  assert.equal(r.hash, HASH, 'the infohash is kept in lower case');
  assert.equal(r.i, 12);
  assert.equal(r.files.length, 19);
  assert.deepEqual(r.files[11], { i: 12, s: 2, e: 3, h: 'h2_3' });
  assert.equal(r.link, 'magnet:?xt=urn:btih:' + HASH);
  assert.deepEqual(r.card, { id: 95396, type: 'tv' });
  assert.equal('time' in r || 'percent' in r, false, 'a record must never look like a position row');
});

test('fromStart drops a release picked for another card or another torrent', () => {
  const items = seasonItems();
  const other = core.fromStart(series, { card: 1, title: 'x', link: 'magnet:other' }, items[0], items, 1);
  assert.equal(other.link, '');
  assert.equal(other.rt, '');
  const wrongHash = core.fromStart(series, { card: series.id, hash: 'f'.repeat(40), title: 'x', link: 'magnet:other' }, items[0], items, 1);
  assert.equal(wrongHash.link, '');
});

test('fromStart refuses what cannot be opened again', () => {
  assert.equal(core.fromStart(series, null, { id: 1, torrent_hash: 'nothex' }, [], 1), null);
  assert.equal(core.fromStart(null, null, { id: 1, torrent_hash: HASH }, [], 1), null);
  assert.equal(core.fromStart(series, null, null, [], 1), null);
});

test('target: an episode in progress continues, with the time left', () => {
  const r = record(12);
  const t = core.target(r, views({ h2_3: { time: 600, duration: 3000, percent: 20 } }));
  assert.equal(t.mode, 'continue');
  assert.equal(t.file.i, 12);
  assert.equal(t.left, 2400);
  const l = core.label(t, r.rt);
  assert.equal(l.title, 'Продолжить');
  assert.equal(l.detail, '2 сезон, 3 серия');
  assert.equal(l.sub, 'осталось 40 мин · LostFilm · 1080p');
});

test('target: an untouched episode starts', () => {
  const t = core.target(record(12), views({}));
  assert.equal(t.mode, 'start');
  assert.equal(core.label(t, '').title, 'Смотреть');
  assert.equal(core.label(t, '').sub, '');
});

test('target: a watched episode moves to the next unwatched one, across seasons', () => {
  const r = record(9); // S01E09, the season's last
  const t = core.target(r, views({ h1_9: { percent: 96 } }));
  assert.equal(t.mode, 'next');
  assert.deepEqual([t.file.s, t.file.e], [2, 1]);
  assert.equal(core.label(t, '').sub, 'следующая серия');
  const skip = core.target(r, views({ h1_9: { percent: 96 }, h2_1: { percent: 100 }, h2_2: { percent: 91 } }));
  assert.deepEqual([skip.file.s, skip.file.e], [2, 3], 'episodes already watched are stepped over');
});

test('target: nothing left to watch → no button (null)', () => {
  const r = record(19);
  assert.equal(core.target(r, views({ h2_10: { percent: 99 } })), null);
});

test('target: a film', () => {
  const items = [{ id: 1, timeline: { hash: 'm' }, torrent_hash: HASH }];
  const r = core.fromStart(film, null, items[0], items, 5);
  assert.equal(r.card.type, 'movie');
  const t = core.target(r, views({ m: { time: 3000, duration: 8160, percent: 36 } }));
  assert.equal(core.label(t, '').detail, '');
  assert.equal(core.label(t, '').sub, 'осталось 1 ч 26 мин');
  assert.equal(core.target(r, views({ m: { percent: 92 } })), null);
});

test('target: a remembered file that left the torrent falls back to the first one', () => {
  const r = record(12);
  r.i = 999;
  assert.equal(core.target(r, views({})).file.i, 1);
});

test('moved follows an episode switch inside the same torrent only', () => {
  const r = record(12);
  const m = core.moved(r, HASH.toUpperCase(), '13', 2000);
  assert.equal(m.i, 13);
  assert.equal(m.u, 2000);
  assert.equal(r.i, 12, 'the original is not changed');
  assert.equal(core.moved(r, 'f'.repeat(40), 13, 2000), null, 'another torrent');
  assert.equal(core.moved(r, HASH, 12, 2000), null, 'the same file');
  assert.equal(core.moved(r, HASH, 500, 2000), null, 'a file the torrent does not have');
});

test('merge: the later change wins, a broken copy never does', () => {
  const a = record(3, { u: 100 });
  const b = record(5, { u: 200 });
  assert.equal(core.merge(a, b).i, 5);
  assert.equal(core.merge(b, a).i, 5);
  assert.equal(core.merge(a, { v: 1, u: 9e15 }).i, 3);
  assert.equal(core.merge(null, a).i, 3);
  assert.equal(core.merge({ junk: true }, null), null);
});

test('valid rejects wrong shapes', () => {
  assert.equal(core.valid(null), false);
  assert.equal(core.valid({ v: 2 }), false);
  const r = record(1);
  assert.equal(core.valid(Object.assign({}, r, { hash: 'xyz' })), false);
  assert.equal(core.valid(Object.assign({}, r, { files: [] })), false);
  assert.equal(core.valid(Object.assign({}, r, { i: '1' })), false);
});

test('releaseTags reads the voice and the quality', () => {
  assert.equal(core.releaseTags('Severance [S02] WEB-DL 2160p HDR10 | Дубляж, LostFilm'), 'Дубляж · 4K HDR');
  assert.equal(core.releaseTags('The.Matrix.1999.1080p.BluRay LostFilm'), 'LostFilm · 1080p');
  assert.equal(core.releaseTags('Something 720p'), '720p');
  assert.equal(core.releaseTags(''), '');
  assert.equal(core.releaseTags('X | ' + 'Очень длинное название студии озвучки'), 'Очень длинное название…');
});

test('duration', () => {
  assert.equal(core.duration(30), 'меньше минуты');
  assert.equal(core.duration(600), '10 мин');
  assert.equal(core.duration(3600), '1 ч');
  assert.equal(core.duration(3599), '1 ч');
  assert.equal(core.duration(5400), '1 ч 30 мин');
});

test('cardKey matches TimeCode card_id, recordKey matches cardKey', () => {
  assert.equal(core.cardKey(series), '95396_tv');
  assert.equal(core.recordKey(record(1)), '95396_tv');
  assert.equal(core.recordKey(null), '');
  assert.equal(core.cardKey(film), '603_movie');
  assert.equal(core.cardKey({}), '');
});

test('magnet', () => {
  assert.equal(core.magnet(HASH.toUpperCase()), 'magnet:?xt=urn:btih:' + HASH);
});

test('cardLine: the wide card of «Продолжить просмотр»', () => {
  const view = (h) => ({ e3: { time: 1500, duration: 2760, percent: 54 } }[h] || null);
  const ep = { i: 3, s: 1, e: 3, h: 'e3' };
  assert.deepEqual(core.cardLine({ file: ep, mode: 'continue', left: 1260 }, view, true), { text: '1 сезон, 3 серия · осталось 21 мин', percent: 54 });
  assert.deepEqual(core.cardLine({ file: { i: 4, s: 1, e: 4, h: 'e4' }, mode: 'next', left: 0 }, view, true), { text: '1 сезон, 4 серия · следующая серия', percent: 0 });
  assert.deepEqual(core.cardLine({ file: { i: 1, h: 'e3' }, mode: 'continue', left: 2880 }, view, false), { text: 'Фильм · осталось 48 мин', percent: 54 });
  assert.deepEqual(core.cardLine({ file: { i: 1, s: 2, e: 1 }, mode: 'start', left: 0 }, view, true), { text: '2 сезон, 1 серия', percent: 0 });
  assert.deepEqual(core.cardLine(null, view, true), { text: '', percent: 0 });
});

test('lastEpisode, lastLine: a series watched through an online source', () => {
  const at = { '1:3': { percent: 97, time: 2400, duration: 2460, updated: 10 }, '2:7': { percent: 40, time: 1000, duration: 2500, updated: 30 }, '1:9': { percent: 95, updated: 20 } };
  const seen = (s, e) => at[s + ':' + e] || null;
  const last = core.lastEpisode(2, seen);
  assert.deepEqual([last.s, last.e], [2, 7]);
  assert.deepEqual(core.lastLine(last), { text: '2 сезон, 7 серия · осталось 25 мин', percent: 40 });
  assert.deepEqual(core.lastLine(core.lastEpisode(1, seen)), { text: '1 сезон, 9 серия · просмотрена', percent: 0 });
  assert.equal(core.lastEpisode(3, () => null), null);
  assert.deepEqual(core.lastLine({ s: 1, e: 2, v: { percent: 30 } }), { text: '1 сезон, 2 серия', percent: 30 }); // an old bare mark
});

test('viewLine: a film by Lampa\'s own position', () => {
  assert.deepEqual(core.viewLine({ time: 1200, duration: 4080, percent: 29.4 }, false), { text: 'Фильм · осталось 48 мин', percent: 29 });
  assert.deepEqual(core.viewLine({ time: 4000, duration: 4080, percent: 98 }, false), { text: 'Фильм', percent: 0 });
  assert.deepEqual(core.viewLine(null, true), { text: 'Сериал', percent: 0 });
});

// nextEpisode: Lampa's positions by season/episode → where the «Серии» tab opens
const SEASONS = [{ s: 1, count: 3 }, { s: 2, count: 4 }];
const byEp = (map) => (s, e) => map[s + 'x' + e] || null;

test('nextEpisode: nothing watched → null', () => {
  assert.equal(core.nextEpisode(SEASONS, byEp({})), null);
  assert.equal(core.nextEpisode([], byEp({})), null);
});

test('nextEpisode: the episode touched last continues while unfinished', () => {
  const v = { '1x1': { percent: 100, updated: 10 }, '1x2': { percent: 40, updated: 20 } };
  assert.deepEqual(core.nextEpisode(SEASONS, byEp(v)), { s: 1, e: 2, mode: 'continue' });
});

test('nextEpisode: a finished one moves on, across seasons, past watched ones', () => {
  const v = { '1x3': { percent: 95, updated: 30 }, '2x1': { percent: 92, updated: 5 } };
  assert.deepEqual(core.nextEpisode(SEASONS, byEp(v)), { s: 2, e: 2, mode: 'next' });
});

test('nextEpisode: the stamp decides, not the order (an old later episode, a fresh earlier one)', () => {
  const v = { '2x3': { percent: 100, updated: 100 }, '1x2': { percent: 30, updated: 500 } };
  assert.deepEqual(core.nextEpisode(SEASONS, byEp(v)), { s: 1, e: 2, mode: 'continue' });
});

test('nextEpisode: no stamps (old records) → the furthest one', () => {
  const v = { '1x1': { percent: 100 }, '1x3': { percent: 100 }, '1x2': { percent: 100 } };
  assert.deepEqual(core.nextEpisode(SEASONS, byEp(v)), { s: 2, e: 1, mode: 'next' });
});

test('nextEpisode: equal stamps (marked together) → the furthest of them', () => {
  const v = { '1x1': { percent: 95, updated: 7 }, '1x2': { percent: 95, updated: 7 }, '1x3': { percent: 95, updated: 7 } };
  assert.deepEqual(core.nextEpisode(SEASONS, byEp(v)), { s: 2, e: 1, mode: 'next' });
});

test('nextEpisode: the last episode finished → nothing left (null)', () => {
  const v = { '2x4': { percent: 99, updated: 9 } };
  assert.equal(core.nextEpisode(SEASONS, byEp(v)), null);
});

// several episodes in a file: «Star vs. the Forces of Evil», season 3 by TMDB (38 stories), the release has 21 files
const RUNS = Array.from({ length: 38 }, (_, k) => ([7, 24, 37, 38].includes(k + 1) ? 22 : 11));
const none = (n) => ({ hash: 'h' + n, percent: 0, time: 0, duration: 0, updated: 0 });
const seenFiles = (n) => (n <= 18 ? { hash: 'h' + n, percent: 97, time: 1290, duration: 1330, updated: 100 + n }
  : n === 19 ? { hash: 'h19', percent: 13, time: 173, duration: 1330, updated: 200 } : none(n));
const partsOf = (seen) => {
  const p = core.pairs(RUNS, seen);
  return p && RUNS.map((_, k) => core.partView(RUNS, p, k + 1, seen));
};

test('files with two episodes: the layout of the season', () => {
  const files = core.layout(RUNS, 22.2);
  assert.equal(files.length, 21);
  assert.deepEqual([files[3], files[10], files[17], files[20]], [[7, 7], [20, 21], [33, 34], [38, 38]]);
  assert.equal(core.layout(RUNS, 11), null);
  assert.equal(core.layout(Array(12).fill(24), 48), null); // long episodes: a file is one
});

test('files with two episodes: 18 files watched and the 19th begun are episodes 1–34 and a part of 35', () => {
  const v = partsOf(seenFiles);
  assert.deepEqual(v.map((x) => x.percent), [...Array(34).fill(97), 26, 0, 0, 0]);
  assert.equal(v[19].hash, 'h11'); // a mark set by hand goes to the file
  assert.deepEqual(v[19].whole, { time: 1290, duration: 1330, percent: 97 });
  assert.deepEqual(core.nextEpisode([{ s: 3, count: 38 }], (s, e) => v[e - 1]), { s: 3, e: 35, mode: 'continue' });
});

test('files with two episodes: past the middle the first is watched and the second goes on', () => {
  const v = partsOf((n) => (n === 11 ? { hash: 'h11', percent: 75, time: 1000, duration: 1330, updated: 5 } : none(n)));
  assert.equal(v[19].percent, 100);
  assert.equal(v[20].percent, 50);
  assert.deepEqual(core.nextEpisode([{ s: 3, count: 38 }], (s, e) => v[e - 1]), { s: 3, e: 21, mode: 'continue' });
});

test('files with two episodes: a release of single ones leaves everything as it is', () => {
  const single = (n) => (n <= 5 ? { hash: 'h' + n, percent: 97, time: 640, duration: 660, updated: n } : none(n));
  assert.equal(core.pairs(RUNS, single), null);
  assert.equal(core.pairs(RUNS, (n) => (n === 7 ? { percent: 97, time: 1280, duration: 1320, updated: 1 } : none(n))), null); // a long story by itself says nothing
  // one watched on its own after the files: the later of the two counts
  const v = partsOf((n) => (n === 36 ? { hash: 'h36', percent: 100, time: 0, duration: 0, updated: 300 } : seenFiles(n)));
  assert.equal(v[35].percent, 100);
  assert.equal(v[34].percent, 26);
});

test('files with two episodes: where in the file an episode is', () => {
  assert.deepEqual(core.share(RUNS, [20, 21], 21, 1330), { from: 665, to: 1330 });
  assert.deepEqual(core.share(RUNS, [20, 21], 20, 1330), { from: 0, to: 665 });
});

test('files with two episodes: an old record gets the catalogue numbers, a new one keeps them', () => {
  const files = Array.from({ length: 21 }, (_, k) => ({ i: k + 1, s: 3, e: k + 1, h: 'h' + (k + 1) }));
  const r = { v: 1, u: 1, card: { id: 61923, type: 'tv' }, hash: 'a'.repeat(40), link: '', rt: '', i: 19, files };
  const known = (s) => (s === 3 ? { runs: RUNS, p: core.pairs(RUNS, seenFiles) } : null);
  const view = (h) => seenFiles(+h.slice(1));
  const now = core.renumber(r, known, view);
  assert.deepEqual(now.files[10], { i: 11, s: 3, e: 20, h: 'h11', t: 21 });
  assert.deepEqual(core.renumber(now, known, view), now);
  assert.equal(core.episodeText(now.files[18]), '3 сезон, 35–36 серии');
  assert.equal(core.fileOf(now, 3, 36).i, 19);
  assert.deepEqual(core.renumber({ ...r, i: 20 }, known, () => ({ percent: 10, time: 60, duration: 660 })).files[10], files[10]); // a release of single episodes
});
