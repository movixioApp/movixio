// The search of the online sources without their page (window.lampac_online in Online/plugin.js), no browser and no
// network: the plugin's own code over an invented server that answers in the format of Shared/Models/Templates, with a
// clock of its own. Run: node tools/autosearch-tests/online.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const plugin = readFileSync(new URL('../../Online/plugin.js', import.meta.url), 'utf8').replace(/\r/g, '');
const cut = (a, b) => {
  const i = plugin.indexOf(a), j = plugin.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('Online/plugin.js changed, not found: ' + (i < 0 ? a : b));
  return plugin.slice(i, j);
};
const code = `(function () { var Defined = { localhost: 'https://site/' }, hostkey = 'site', Network = Lampa.Reguest, REQUEST_TIMEOUT = 10000, BALANCER_TIMEOUT = 60000;
  function rchRun() {} function account(u) { return u; } function addHeaders() { return {}; }
${cut('  function addHabit(name) {', '  function unknownVoice()')}${cut('  var ASK_TIMEOUT = ', '  function addSourceSearch(')} })()`;

// ---- the server's answers
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
const un = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const row = (cls, at, data, text) => `<div class="${cls} selector" ${at} data-json='${esc(JSON.stringify(data))}'>${esc(text)}</div>`;
const film = (list) => list.map((x) => row('videos__item', '', { method: 'play', translate: x.text, ...x }, x.text)).join('');
const episodes = (s, n, at, more = {}) => Array.from({ length: n }, (_, i) => row('videos__item', `s="${s}" e="${i + 1}"`, { method: 'play', url: `${at}-e${i + 1}.mp4`, ...more }, i + 1 + ' серия')).join('');
const seasons = (list) => list.map((x) => row('videos__item', '', { method: 'link', id: x.id, url: x.url }, x.id + ' сезон')).join('');
const similar = (list) => list.map((x) => row('videos__item', '', { method: 'link', similar: true, ...x }, x.title)).join('');
const voices = (list) => list.map((x) => row('videos__button' + (x.on ? ' active' : ''), '', { method: 'link', url: x.url }, x.text)).join('');

function lab({ sources, answer, limit = 0, ms = 50, store = {}, offline = [0, 0], app = null }) {
  let now = 1e12, seq = 0;
  const t0 = now, queue = [], log = [], second = [];
  const later = (fn, wait = 0) => { const t = { at: now + Math.max(0, wait), n: ++seq, fn }; queue.push(t); return t; };
  const drop = (t) => { const i = queue.indexOf(t); if (i >= 0) queue.splice(i, 1); };
  const run = (till) => {
    for (const end = now + till; ;) {
      queue.sort((a, b) => a.at - b.at || a.n - b.n);
      if (!queue.length || queue[0].at > end) { now = end; return; }
      const t = queue.shift();
      now = Math.max(now, t.at);
      t.fn();
    }
  };
  const list = () => sources.filter((s) => (s.at || 0) <= now - t0);
  const server = (url) => {
    const u = new URL(url);
    log.push({ at: now - t0, url: u.pathname + u.search });
    if (now - t0 >= offline[0] && now - t0 < offline[1]) return { status: offline[2] || 0 };
    if (u.pathname === '/externalids') return { body: '{}' };
    if (/^\/lite\//.test(u.pathname) && limit) {
      while (second.length && second[0] <= now - 1000) second.shift();
      if (second.length >= limit) return { status: 429 };
      second.push(now);
    }
    if (u.pathname === '/lite/events') return { body: { life: true, memkey: 'k' } };
    if (u.pathname === '/lifeevents') {
      const here = list(), all = here.length === sources.length;
      return { body: { ready: all, tasks: sources.length, head: true, pending: sources.filter((s) => !here.includes(s)).map((s) => s.id),
        online: here.map((s, i) => ({ name: (s.name || s.id) + ' - ' + (s.p || 1080) + 'p', url: 'https://site/lite/' + s.id, index: i, show: true, balanser: s.id })) } };
    }
    const own = answer(u.pathname.split('/').pop(), u.searchParams, u);
    if (own == null) return { status: 404 };
    return typeof own === 'string' ? { body: own } : own;
  };
  function Reguest() {
    this.timeout = () => {};
    this.clear = () => {};
    this.silent = this.native = (url, ok, bad, _, o) => {
      const r = server(url);
      later(() => {
        if ((r.status ?? 200) !== 200) return bad({ status: r.status });
        const json = !(o && o.dataType === 'text');
        ok(json && typeof r.body === 'string' ? JSON.parse(r.body) : !json && typeof r.body !== 'string' ? JSON.stringify(r.body) : r.body);
      }, r.ms || ms);
    };
  }
  function XMLHttpRequest() {}
  Object.assign(XMLHttpRequest.prototype, {
    open(_, url) { this.url = url; }, setRequestHeader() {}, getResponseHeader() { return ''; }, abort() { this.dead = true; },
    send() {
      let url = this.url.replace(/#.*/, ''), r = server(url);
      while (r.to) r = server(url = r.to);
      this.responseURL = url;
      later(() => {
        this.status = r.status ?? 200;
        this.responseText = r.body || '';
        if (this.onprogress) this.onprogress({ loaded: this.responseText.length });
        if (!this.status) return this.onerror();
        if (!this.dead) this.onload();
      }, ms);
    },
  });
  const document = {
    implementation: { createHTMLDocument: () => {
      const body = { innerHTML: '' };
      return { body, querySelectorAll: (sel) => [...body.innerHTML.matchAll(/<div class="([^"]*)" ([^>]*?)data-json='([^']*)'>([^<]*)<\/div>/g)].filter((m) => m[1].split(' ').includes(sel.slice(1))).map((m) => ({
        getAttribute: (n) => (n === 'data-json' ? un(m[3]) : (new RegExp('(?:^| )' + n + '="([^"]*)"').exec(m[2]) || [])[1] || null),
        textContent: un(m[4]), classList: { contains: (c) => m[1].split(' ').includes(c) },
      })) };
    } },
    createElement: () => ({ set href(v) { const u = new URL(v); this.protocol = u.protocol; this.host = u.host; } }),
  };
  const Lampa = {
    Reguest, Utils: { hash: (s) => 'h' + s },
    Storage: { get: (k, d) => (k in store ? store[k] : typeof d === 'string' && /^[[{]/.test(d) ? JSON.parse(d) : d), cache: (k, _, d) => store[k] || d, set: (k, v) => { store[k] = v; }, field: (k) => (k === 'player' ? 'inner' : '') },
    Arrays: { getKeys: (o) => Object.keys(o || {}), isArray: Array.isArray, clone: (o) => JSON.parse(JSON.stringify(o)), decodeJson: (s, d) => { try { return JSON.parse(s); } catch { return d; } }, extend: (a, b) => { for (const k in b) if (a[k] === undefined) a[k] = b[k]; } },
  };
  const window = app ? { AndroidJS: {}, lampac_native_video: { handles: () => true } } : {};
  vm.runInNewContext(code, { window, navigator: { get onLine() { return !(!offline[2] && now - t0 >= offline[0] && now - t0 < offline[1]); } }, Lampa, document, XMLHttpRequest, URL, location: { protocol: 'https:', host: 'site', href: 'https://site/' }, console: { log: (...a) => log.push({ error: a.join(' ') }) }, setTimeout: later, clearTimeout: drop, Date: { now: () => now } });
  const api = window.lampac_online;
  return {
    api, log, run,
    /** All that is found: [{ source, voice, url, v }]. */
    find(card, ep, opt = {}) {
      const got = [];
      let over = 0, again = false;
      api.find(card, ep, { enough: 1, max: 12, limit: 1080, asked: {}, good: () => true, voice: () => -1, told: (v) => got.push(v), done: (x) => { over = now - t0; again = x; }, ...opt });
      run(120000);
      const errors = log.filter((x) => x.error);
      if (errors.length) throw new Error(errors[0].error);
      return Object.assign(got.map((v) => ({ source: v.source, voice: v.voice, url: v.stream.url, v })), { over, again });
    },
    open(v, ep, exact) {
      let ok = null;
      api.open(v, ep, 1080, (x) => { ok = x; }, exact);
      run(60000);
      return ok;
    },
  };
}

const MP4 = { body: 'video' };
const media = (name) => (/\.mp4$|\.ts$/.test(name) ? MP4 : null);
const good = (n) => media(n) || film([{ text: 'Дубляж', url: `https://site/v/${n}.mp4` }]);
const FILM = { id: 1, title: 'Флэш', original_title: 'The Flash', original_language: 'en', release_date: '2023-06-13' };
const SHOW = { id: 2, name: 'Дальний берег', original_name: 'Far Shore', original_language: 'en', first_air_date: '2021-05-01', number_of_seasons: 2 };
let pass = 0;
const failed = [];
const check = (name, ok, note) => { if (ok) pass++; else { failed.push(name); console.log('FAIL ' + name, JSON.stringify(note)); } };
const names = (got) => got.map((x) => x.source + (x.voice ? ':' + x.voice : '')).join(', ');

// ---- the right title, the right episode
{
  const a = lab({ sources: [{ id: 'one' }], answer: (n) => media(n) || episodes(9, 13, 'https://site/v/flash') }).find(FILM, null, { enough: 6 });
  check('a film: the episodes of a series with its name are not the film', !a.length, names(a));
  const b = lab({ sources: [{ id: 'one' }], answer: (n, q) => media(n) || (q.get('s') ? episodes(1, 8, 'https://site/v/x') : seasons([{ id: 1, url: 'https://site/lite/one?s=1' }])) }).find(FILM, null, { enough: 6 });
  check('a film: a season is not opened', !b.length, names(b));
}
{
  const hits = [{ title: 'Другой берег', year: '2021', url: 'https://site/lite/aniliberty?go=1' }, { title: 'Дальний берег / Far Shore', year: '2021', url: 'https://site/lite/aniliberty?go=2' }];
  const world = (list) => lab({ sources: [{ id: 'aniliberty' }], answer: (n, q) => media(n) || (q.get('go') ? episodes(1, 3, 'https://site/v/' + q.get('go')) : q.get('similar') === 'true' ? similar(list) : episodes(1, 3, 'https://site/v/any')) });
  const a = world(hits.slice(0, 1)).find(SHOW, { s: 1, e: 2 });
  check('anime: the only thing found has another name — not played', !a.length, names(a));
  const b = world(hits).find(SHOW, { s: 1, e: 2 });
  check('anime: the same name and year — played', b.length === 1 && b[0].url === 'https://site/v/2-e2.mp4', b.map((x) => x.url));
}
{
  const world = (n) => lab({ sources: [{ id: 'one' }], answer: (name) => media(name) || episodes(n, 20, 'https://site/v/s') });
  check('no season in the answer: not the second one', !world(0).find(SHOW, { s: 2, e: 3 }).length);
  check('no season in the answer: the first one', world(0).find(SHOW, { s: 1, e: 3 }).length === 1);
  const b = lab({ sources: [{ id: 'one' }], answer: (n, q) => media(n) || (q.get('s') ? episodes(0, 5, 'https://site/v/s' + q.get('s')) : seasons([1, 2].map((id) => ({ id, url: 'https://site/lite/one?s=' + id })))) }).find(SHOW, { s: 2, e: 3 });
  check('no season in the answer, but it came by the season\'s link', b.length === 1 && /s2-e3/.test(b[0].url), names(b));
}
{
  const card = { id: 5, title: 'Голодные игры', original_title: 'The Hunger Games', release_date: '2012-03-12' };
  const a = lab({ sources: [{ id: 'vkmovie' }], answer: (n) => media(n) || film([{ text: 'Голодные игры: И вспыхнет пламя (2013) дубляж', url: 'https://site/v/second.mp4' }, { text: 'Голодные игры (2012)', url: 'https://site/v/first.mp4' }]) }).find(card, null);
  check('uploads: the film itself, not its sequel', a.length === 1 && /first/.test(a[0].url) && a[0].v.others.length === 1, a.map((x) => x.url));
}

// ---- voices
{
  const list = ['Украинский', 'Дублированный', 'Red Head Sound'].map((text, i) => ({ text, voice_name: 'WEB-DL', url: `https://site/v/${i}.mp4` }));
  const a = lab({ sources: [{ id: 'phantom' }], answer: (n) => media(n) || film(list) }).find(FILM, null, { voice: (n) => n.indexOf('Red Head Sound') });
  check('the quality in the place of the voice: the voices are still told apart', a.length === 1 && a[0].voice === 'Red Head Sound' && a[0].v.others.length === 3, names(a));
}
{
  const self = (t) => 'https://site/lite/one?s=1&t=' + t;
  const world = lab({ sources: [{ id: 'one' }], answer: (n, q) => media(n) || voices(['dub', 'lost'].map((t) => ({ text: t === 'dub' ? 'Дубляж' : 'LostFilm<img src=x>', url: self(t), on: (q.get('t') || 'dub') === t }))) + episodes(1, q.get('t') === 'lost' ? 2 : 3, 'https://site/v/' + (q.get('t') || 'dub')) });
  const [a] = world.find(SHOW, { s: 1, e: 3 });
  const lost = a.v.others.find((x) => x !== a.v);
  check('names from a source carry no tags', lost.voice === 'LostFilmimg src=x', lost.voice);
  check('a voice chosen by hand that has no such episode does not open', world.open(lost, { s: 1, e: 3 }, true) === false && lost.voice !== 'Дубляж', lost.voice);
  const second = world.api.episode(a.v, { s: 1, e: 3 }, { s: 1, e: 2 });
  const there = second.others.find((x) => x !== second);
  check('another episode: the voices go along', second.others.length === 2 && second.others.includes(second) && there.others === second.others && world.open(second, { s: 1, e: 2 }) && /dub-e2/.test(second.stream.url), names([second]));
  check('...and open there', world.open(there, { s: 1, e: 2 }, true) && /lost-e2/.test(there.stream.url), there.stream && there.stream.url);
  const third = world.api.episode(there, { s: 1, e: 2 }, { s: 1, e: 3 });
  check('the next episode is not out in this voice yet: another voice, both stay in the list', world.open(third, { s: 1, e: 3 }) && third.voice === 'Дубляж' && third.others.map((x) => x.voice).sort().join() === 'LostFilmimg src=x,Дубляж', names(third.others));
  const back = world.api.episode(third, { s: 1, e: 3 }, { s: 1, e: 2 });
  const same = back.others.find((x) => /LostFilm/.test(x.voice));
  check('...and is itself when it is chosen again', world.open(same, { s: 1, e: 2 }, true) && /lost-e2/.test(same.stream.url), same.stream && same.stream.url);
}
{
  const at = (t) => 'https://site/lite/rezka?t=' + t;
  const name = { a: 'HDrezka Studio', b: 'Украинский дубляж' };
  const world = lab({ sources: [{ id: 'rezka' }], answer: (n, q) => media(n) || voices(['a', 'b'].map((t) => ({ text: name[t] + (q.get('t') && t === 'b' ? ' (Украинский)' : ''), url: at(t), on: (q.get('t') || 'a') === t }))) + episodes(1, 3, 'https://site/v/' + (q.get('t') || 'a')) });
  const [a] = world.find(SHOW, { s: 1, e: 1 });
  const uk = a.v.others.find((x) => x !== a.v);
  check('a voice the source spells in two ways opens', world.open(uk, { s: 1, e: 1 }, true) && /b-e1/.test(uk.stream.url), uk.voice);
}

// ---- the links
{
  const m3u8 = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1920x800\n1080/index.m3u8\n';
  const a = lab({ sources: [{ id: 'one' }], answer: (n, q, u) => media(n) || (u.host === 'cdn' ? { body: n === 'index.m3u8' ? '#EXTM3U\n#EXTINF:4,\n0.ts\n' : m3u8 } : n === 'parsed.m3u8' ? { to: 'https://cdn/films/7/master.m3u8' } : film([{ text: 'Дубляж', url: 'https://site/lite/one/parsed.m3u8' }])) }).find(FILM, null);
  check('a stream behind a redirect, its list with short addresses', a.length === 1 && a[0].v.stream.height === 1080, names(a));
  const b = lab({ sources: [{ id: 'one' }], answer: (n) => (n === 'dead.mp4' ? null : media(n)) || film([{ text: 'Дубляж', url: 'https://site/v/dead.mp4 or https://site/v/spare.mp4' }]) }).find(FILM, null);
  check('the first link is dead: the spare one', b.length === 1 && b[0].url === 'https://site/v/spare.mp4', b.map((x) => x.url));
  let asked = 0;
  const c = lab({ sources: [{ id: 'one' }], answer: (n) => (n === 'one.mp4' && ++asked < 3 ? { status: 429 } : good(n)) }).find(FILM, null);
  check('«too often» for a link: asked again', c.length === 1 && asked === 3, [names(c), asked]);
}

// ---- which sources, how many requests
{
  const ids = Array.from({ length: 8 }, (_, i) => 'src' + i);
  const w = lab({ sources: ids.map((id) => ({ id })), ms: 10, limit: 10, answer: (n, q) => media(n) || (q.get('s') ? voices([{ text: 'Дубляж', url: `https://site/lite/${n}?s=1&t=1`, on: true }]) + episodes(1, 3, 'https://site/v/' + n) : seasons([{ id: 1, url: `https://site/lite/${n}?s=1` }])) });
  const a = w.find(SHOW, { s: 1, e: 1 }, { enough: 8 });
  check('no more than ten requests a second: every source is found', a.length === 8, [names(a), a.over]);
  const busy = lab({ sources: ids.slice(0, 3).map((id) => ({ id })), ms: 10, limit: 2, answer: good });
  check('«too often» from the server: asked again, not given up', busy.find(FILM, null, { enough: 3 }).length === 3);
}
{
  const a = lab({ sources: [{ id: 'fast' }, { id: 'mine', at: 2500 }], answer: good }).find(FILM, null, { first: 'mine' });
  check('the source of the last time is waited for', names(a) === 'mine:Дубляж', names(a));
  const b = lab({ sources: [{ id: 'fast' }, { id: 'mine', at: 9000 }], answer: good }).find(FILM, null, { first: 'mine' });
  check('...but not for ever', names(b) === 'fast:Дубляж', names(b));
  const c = lab({ sources: [{ id: 'fast' }, { id: 'mine', at: 9000 }], answer: good }).find(FILM, null, { first: 'mine', lost: true });
  check('...and not at all when it is the one that has just failed', names(c) === 'fast:Дубляж' && c.over < 1000, [names(c), c.over]);
  const d = lab({ sources: [{ id: 'fast' }, { id: 'pidtor', at: 9000 }], answer: good }).find(FILM, null, { first: 'pidtor' });
  check('...or a source of torrents', names(d) === 'fast:Дубляж' && d.over < 1000, [names(d), d.over]);
}
{
  const w = lab({ sources: [{ id: 'animedia' }, { id: 'one' }], answer: good });
  check('a source that names no year is left out', names(w.find(FILM, null, { enough: 6 })) === 'one:Дубляж' && !w.log.some((x) => /lite\/animedia/.test(x.url)));
}
{
  const w = { sources: ['one', 'two', 'three'].map((id) => ({ id })), answer: good };
  check('no network for some seconds at the start', lab({ ...w, offline: [0, 4000] }).find(FILM, null, { enough: 6 }).length === 3);
  check('...in the middle', lab({ ...w, offline: [150, 3500] }).find(FILM, null, { enough: 6 }).length === 3);
  const dead = lab({ ...w, offline: [0, 60000] }).find(FILM, null, { enough: 6 });
  check('no network at all: said so', !dead.length && dead.again === true && dead.over < 12000, [dead.again, dead.over]);
  const asked = {}, half = lab({ ...w, offline: [320, 30000] });
  const first = half.find(FILM, null, { enough: 6, asked });
  const rest = half.find(FILM, null, { enough: 6, asked });
  check('...lost on the way: those not reached are asked the next time', first.again === true && first.length < 3 && first.length + rest.length === 3 && !rest.again, [names(first), names(rest), rest.again]);
  const restart = lab({ ...w, offline: [0, 20000, 502] }), before = restart.find(FILM, null, { enough: 6 });
  check('the server restarts: said so, all are found after', before.again === true && restart.find(FILM, null, { enough: 6 }).length === 3, before.again);
  const none = lab({ sources: [{ id: 'one' }], answer: () => ({ status: 503 }) }).find(FILM, null);
  check('a source that has nothing is not asked twice', none.again === false && none.over < 1000, [none.again, none.over]);
}
{
  const w = { sources: [{ id: 'kinoflix' }, { id: 'one', at: 6000 }], answer: good };
  check('a Georgian source does not start by itself', names(lab(w).find(FILM, null)) === 'one:Дубляж' && !lab({ ...w, sources: w.sources.slice(0, 1) }).find(FILM, null).length);
  const menu = lab(w).find(FILM, null, { enough: 6 });
  check('...and is in the menu, marked', menu.length === 2 && menu.filter((x) => x.v.by_hand).map((x) => x.source).join() === 'kinoflix', names(menu));
  const ua = lab({ sources: [{ id: 'ashdi' }, { id: 'one' }], answer: good }).find(FILM, null, { enough: 6 });
  check('the viewer\'s language comes first', ua.length === 2 && ua.find((x) => x.source === 'ashdi').v.rank > ua.find((x) => x.source === 'one').v.rank, names(ua));
}
{
  const w = (ids) => { const l = lab({ sources: ids.map((id) => ({ id })), answer: good }); return names(l.find(FILM, null, { enough: 6 })).replace(/:Дубляж/g, ''); };
  check('enough to choose from: the server opens no browser for more', w(['phantom', 'vidsrc', 'one', 'two', 'three', 'four']) === 'one, two, three, four', w(['phantom', 'vidsrc', 'one', 'two', 'three', 'four']));
  const l = lab({ sources: ['phantom', 'vidsrc', 'one'].map((id) => ({ id })), answer: good });
  check('...those found before count too', names(l.find(FILM, null, { enough: 6, have: 3 })) === 'one:Дубляж');
  check('...nothing else: it does', w(['phantom', 'vidsrc', 'one']) === 'one, phantom, vidsrc', w(['phantom', 'vidsrc', 'one']));
}

// ---- how long the video is
{
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=640x360\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2,RESOLUTION=1920x800\nhigh.m3u8\n';
  const list = (end) => '#EXTM3U\n#EXT-X-TARGETDURATION:6\n' + Array.from({ length: 900 }, (_, i) => '#EXTINF:6.006,\ns' + i + '.ts\n').join('') + (end ? '#EXT-X-ENDLIST\n' : '');
  const be = (n, size) => String.fromCharCode(...Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** (size - 1 - i)) % 256));
  const mvhd = (wide) => ({ body: '\0\0\0\x20ftypisom....moov\0\0\0\x6cmvhd' + (wide ? '\x01\0\0\0' + be(0, 16) + be(90000, 4) + be(5400.5 * 90000, 8) : '\0\0\0\0' + be(0, 8) + be(1000, 4) + be(5400500, 4)) + '...' });
  const at = (url, files, opt = {}) => lab({ sources: [{ id: 'one' }], answer: (n) => files[n] || media(n) || (n === 'one' ? film([{ text: 'Дубляж', url }]) : null), ...opt });
  const sec = (url, files, opt) => { const v = (at(url, files, opt).find(FILM, null)[0] || {}).v; return v ? [v.stream.sec, v.stream.height] : null; };
  const hls = 'https://site/v/a.m3u8';
  const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
  eq('length: a stream with its levels', sec(hls, { 'a.m3u8': master, 'low.m3u8': list(true), 'high.m3u8': list(true) }), [5405, 1080]);
  eq('...a list without its end says nothing', sec(hls, { 'a.m3u8': list(false) }), [0, 1080]);
  eq('...an MP4 by its head', sec('https://site/v/b.mp4', { 'b.mp4': mvhd(false) }), [5401, 1080]);
  eq('...with 64-bit times', sec('https://site/v/b.mp4', { 'b.mp4': mvhd(true) }), [5401, 1080]);
  eq('...DASH', sec('https://site/v/c.mpd', { 'c.mpd': '<MPD mediaPresentationDuration="PT1H30M0.5S"><Representation width="1280" height="720"/></MPD>' }), [5401, 720]);
  // the app plays a stranger's link itself: the page can't read it, the app does
  const far = 'https://far/v/a.m3u8';
  eq('...in the app: a link of another site', sec(far, { 'a.m3u8': master, 'low.m3u8': list(true) }, { app: true }), [5405, 1080]);
  eq('...in the app: one it can\'t read stays, its length is not known', sec(far, {}, { app: true }), [0, 1080]);
  // the app's player starts a stream with a small level: it is given the level itself
  const level = (w, h, rate, codec) => `#EXT-X-STREAM-INF:PROGRAM-ID=1,AVERAGE-BANDWIDTH=9,BANDWIDTH=${rate},RESOLUTION=${w}x${h}${codec ? ',CODECS="' + codec + ',mp4a.40.2"' : ''}\n`;
  const many = '#EXTM3U\n' + level(640, 272, 5) + 'p360.m3u8\n' + level(1920, 818, 50, 'avc1.640028') + 'p1080.m3u8\n' + level(1920, 818, 90, 'hvc1.1.6.L120') + 'hevc.m3u8\n' + level(426, 180, 3) + 'p240.m3u8\n' + level(3840, 1634, 160) + 'p2160.m3u8\n' + level(1280, 544, 20) + '/proxy/p720\n';
  const opened = (text, opt, url = hls) => { const v = (at(url, { 'a.m3u8': text, 'p360.m3u8': list(true), 'low.m3u8': list(true) }, opt).find(FILM, null, opt.limit ? { limit: opt.limit } : {})[0] || {}).v; return v && [v.stream.url.replace(/.*\//, ''), v.stream.height, Object.keys(v.stream.quality || {}).join()]; };
  eq('the app: one level plays from the start, the others are in the menu', opened(many, { app: true }), ['p1080.m3u8', 1080, '360p,1080p,240p,2160p,720p']);
  eq('...a link of another site too', opened(many, { app: true }, far), ['p1080.m3u8', 1080, '360p,1080p,240p,2160p,720p']);
  eq('...an address that says nothing of a stream is marked', opened(many, { app: true, limit: 720 }, hls), ['p720#.m3u8', 720, '360p,1080p,240p,2160p,720p']);
  eq('...the sound is a list of its own: the stream stays whole', opened('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="a1.m3u8"\n' + many.slice(8), { app: true }), ['a.m3u8', 2160, '']);
  eq('...a browser takes the levels itself', opened(many, {}), ['a.m3u8', 2160, '']);
  const sizes = (opt) => ((at(hls, { 'a.m3u8': many, 'p360.m3u8': list(true), 'low.m3u8': list(true) }, opt).find(FILM, null, {})[0] || {}).v.stream.levels || []).slice().sort((x, y) => y - x).join();
  eq('...and the menu knows their heights', sizes({}), '2160,1080,720,360,240');
}
{
  const w = lab({ sources: [{ id: 'small', p: 480 }, { id: 'medium', p: 720 }, { id: 'full' }], answer: good });
  check('the better pictures are asked first', names(w.find(FILM, null, { enough: 3 })) === 'full:Дубляж, medium:Дубляж, small:Дубляж', w.log.map((x) => x.url));
}

console.log(`${pass}/${pass + failed.length} ok`);
process.exit(failed.length ? 1 : 0);
