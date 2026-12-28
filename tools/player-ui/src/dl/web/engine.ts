// Downloads in a browser: the iPhone's home-screen app (web/pwa.ts says when), which has no MovixioBot app around it.
// It stands in for the app's engine (MxEngine.kt) behind the same bridge the page talks to (native.ts):
// window.MovixioWeb.dlList / dlAdd / dlCommand / dlSettings / info, events through window.MovixioNative_event.
//
// The same server does the work (/dl/api, tools/abr/dl.py): it turns the source into one phone-sized MP4 and serves
// it while it is made. Here the file is taken in PIECE-sized pieces by ranges, CONNECTIONS at a time, into IndexedDB
// (web/db.ts): while the server makes it, the pieces it has written (all but the first, whose first bytes it patches
// at the end); once it is ready, the rest. A piece is stored whole or not at all, so a download goes on after the app
// was closed, the network lost or the phone locked, from the pieces it has. The service worker (tools/abr/dl-sw.js)
// serves a finished file under /__mxw/file/<id>.mp4 with ranges, so Lampa's player plays it like any link, offline
// too; pictures and subtitles of the downloads are kept for the offline screens the same way (/__mxw/img, /__mxw/sub).
//
// A browser cannot download in the background: the work goes on while the app is open (the screen is kept on while
// there is work, where the browser allows it) and on from where it stopped when it is opened again.

import { newAbort } from '../../abort';
import { num as inWords, placeText, T } from '../../i18n';
import { authToken } from '../native';
import { del, dropFile, get, keys, openDb, put } from './db';

const W = window as any;

const PIECE = 4 << 20;               // bytes of one stored piece (and of one range request)
const WINDOW = 3;                    // server jobs asked for ahead of the downloads
const CONNECTIONS = 4;               // range requests at once
const TARGETS = 2;                   // files taken at once (the second while the first waits for the server)
const RESERVE = 300 << 20;           // storage kept free
const STALL_MS = 30000;              // a range that got nothing for this long is asked again
const READY_POLL_MS = 10 * 60000;    // a ready job is asked about now and then
const FULL_WAIT_MS = 5 * 60000;      // the storage refused a piece: one more try after this, then twice as long, ...
const FULL_TRIES = 6;                // ... and after this many refusals only when the person asks

type St = 'queued' | 'server' | 'downloading' | 'paused' | 'done' | 'error' | 'space';
type Q = 'src' | 'max' | 'opt' | 'min';

interface Sub { label: string; url: string; local?: string }

interface Item {
  id: string;
  key: string;
  group: string;
  kind: 'episode' | 'movie';
  quality: Q;
  title: string;
  name?: string;
  season?: number;
  episode?: number;
  voice?: string;
  balanser?: string;
  hash?: string;
  still?: string;
  runtime?: number;
  overview?: string;
  airDate?: string;
  src?: string;
  qualities?: Record<string, string>;
  call?: string;
  callHeaders?: Record<string, string>;
  headers?: Record<string, string>;
  audio?: number;
  serverKey: string;
  subtitles: Sub[];
  state: St;
  error?: string;
  added: number;
  doneAt?: number;
  size?: number;
  duration?: number;
  // the server's job
  job?: string;
  srvState?: string;
  srvProgress: number;
  srvEta?: number | null;
  srvMode?: string | null;
  srvSize: number;
  srvRun?: string;
  srvStream: boolean;
  srvAvail: number;
  srvExpected: number;
  acked?: boolean;
  failures: number;
  retryAt: number;
  nextPoll: number;
  // the attempt the pieces here come from (another one is another file)
  run?: string;
}

interface Flight {
  id: string;
  n: number;
  gen: number;
  ctrl: AbortController;
  last: number;
  got: number;
  stalled?: boolean;
  refused?: boolean;   // the piece came, the storage did not take it
}

const S = {
  items: [] as Item[],
  groups: {} as Record<string, any>,
  images: {} as Record<string, string>,  // remote link -> assets key (img/<name>)
  settings: { quality: '' as '' | Q },
  client: '',
  token: '',
};

const have = new Map<string, Set<number>>();      // item id -> pieces stored
const gens = new Map<string, number>();           // item id -> start-overs (a piece of an older one is dropped)
const flights = new Map<string, Flight>();        // `${id}:${n}` -> a range in work
const speeds = new Map<string, number>();         // item id -> bytes/s
const counted = new Map<string, number>();        // item id -> bytes since the last tick
const finishing = new Set<string>();
const assetRetry = new Map<string, number>();     // link -> not before
let storage = { free: 0, total: 0 };
let fullUntil = 0;                                // no ranges before this: the storage refused a piece
let fullTimes = 0;                                // refusals in a row
let lastAssets = 0;
let lastStorage = 0;

// ------------------------------------------------------------------ helpers

function log(...a: any[]) {
  try { console.warn('[movixio web]', ...a); } catch (e) { /* no console */ }
}

function pending(it: Item): boolean {
  return it.state === 'queued' || it.state === 'server' || it.state === 'downloading' || it.state === 'space';
}

function fk(id: string, n: number): string {
  return id + ':' + n;
}

function setOf(id: string): Set<number> {
  let s = have.get(id);
  if (!s) { s = new Set(); have.set(id, s); }
  return s;
}

function genOf(id: string): number {
  return gens.get(id) || 0;
}

function abs(u?: string): string {
  if (!u) return '';
  try { return new URL(u, location.href).href; } catch (e) { return u; }
}

function num(v: any): number {
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

/** A short stable name for a link (no crypto needed: names only have to differ). */
function hashName(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}

function extOf(link: string, def: string): string {
  const path = String(link || '').split('#')[0].split('?')[0];
  const m = /\.([A-Za-z0-9]{2,4})$/.exec(path);
  return m ? m[1].toLowerCase() : def;
}

function newId(): string {
  const a = new Uint8Array(8);
  try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
  return Array.from(a, (b) => (b < 16 ? '0' : '') + b.toString(16)).join('');
}

function pieceLen(n: number, total: number): number {
  return total > 0 ? Math.max(0, Math.min(PIECE, total - n * PIECE)) : PIECE;
}

function readyTotal(it: Item): number {
  return it.srvState === 'ready' && it.srvSize > 0 ? it.srvSize : 0;
}

/** Bytes of the file here, the ranges in work included. */
function held(it: Item): number {
  if (it.state === 'done') return it.size || 0;
  const total = readyTotal(it);
  let b = 0;
  const s = have.get(it.id);
  if (s) s.forEach((n) => { b += pieceLen(n, total); });
  flights.forEach((f) => { if (f.id === it.id) b += f.got; });
  return b;
}

/** The finished file's size, as far as it can be told while the server makes it. */
function expected(it: Item): number {
  const t = readyTotal(it);
  if (t) return t;
  if (it.srvProgress > 0.02 && it.srvAvail > 0) return Math.max(it.srvAvail, it.srvAvail / it.srvProgress);
  return Math.max(it.srvExpected || 0, it.srvAvail || 0);
}

function progressOf(it: Item): number {
  if (it.state === 'done') return 1;
  const e = expected(it);
  if (!(e > 0)) return 0;
  return Math.min(readyTotal(it) ? 1 : 0.99, held(it) / e);
}

function used(): number {
  return S.items.reduce((a, it) => a + (it.state === 'done' ? it.size || 0 : held(it)), 0);
}

// ------------------------------------------------------------------ what the page sees

function imageFor(url?: string): string | undefined {
  if (!url) return undefined;
  const k = S.images[url];
  return k ? '/__mxw/' + k : url;
}

function serverJson(it: Item): any {
  if (!it.srvState) return null;
  return { state: it.srvState, progress: it.srvProgress || 0, eta: it.srvEta == null ? null : it.srvEta, mode: it.srvMode || null };
}

function pageItem(it: Item): any {
  const total = it.state === 'done' ? it.size || 0 : readyTotal(it);
  return {
    id: it.id, key: it.key, group: it.group, kind: it.kind, quality: it.quality, title: it.title, name: it.name,
    season: it.season || undefined, episode: it.episode || undefined, voice: it.voice, hash: it.hash,
    state: it.state, progress: progressOf(it), bytes: held(it), total, speed: speeds.get(it.id) || 0,
    stream: true, error: it.error, added: it.added, doneAt: it.doneAt || undefined, size: it.size || undefined,
    file: it.state === 'done' ? '/__mxw/file/' + it.id + '.mp4' : undefined,
    still: imageFor(it.still), runtime: it.runtime || undefined, overview: it.overview, airDate: it.airDate,
    duration: it.duration || undefined, server: serverJson(it),
    subtitles: it.subtitles.map((s) => ({ label: s.label, url: s.local ? '/__mxw/' + s.local : s.url })),
  };
}

function progressJson(it: Item): any {
  return {
    id: it.id, state: it.state, progress: progressOf(it), bytes: held(it), total: readyTotal(it),
    speed: speeds.get(it.id) || 0, server: serverJson(it),
  };
}

function groupPage(g: any): any {
  const o = JSON.parse(JSON.stringify(g));
  ['poster', 'backdrop', 'logo'].forEach((k) => { if (o[k]) o[k] = imageFor(o[k]); });
  if (o.seasons && typeof o.seasons === 'object') {
    Object.keys(o.seasons).forEach((n) => {
      const s = o.seasons[n];
      if (s && s.poster) s.poster = imageFor(s.poster);
    });
  }
  return o;
}

function pageState(): any {
  const groups: Record<string, any> = {};
  Object.keys(S.groups).forEach((k) => { groups[k] = groupPage(S.groups[k]); });
  return {
    items: S.items.map(pageItem),
    groups,
    settings: { quality: S.settings.quality, wifiOnly: false },
    storage: { free: storage.free, total: storage.total, used: used() },
    online: navigator.onLine !== false,
  };
}

function emit(e: any) {
  const f = W.MovixioNative_event;
  if (typeof f === 'function') { try { f(e); } catch (x) { log('event', x); } }
}

function changed() {
  emit({ type: 'changed' });
}

function progress(list: Item[]) {
  if (list.length) emit({ type: 'progress', items: list.map(progressJson) });
}

// ------------------------------------------------------------------ keeping it

let saveTimer: any = 0;

function save(now = false) {
  if (now) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    void writeState();
    return;
  }
  if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = 0; void writeState(); }, 1500);
}

async function writeState() {
  try {
    await put('kv', 'state', { items: S.items, groups: S.groups, images: S.images, settings: S.settings });
  } catch (e) {
    log('save', e);
  }
}

async function load() {
  await openDb();
  const st = await get('kv', 'state');
  if (st && typeof st === 'object') {
    S.items = Array.isArray(st.items) ? st.items : [];
    S.groups = st.groups && typeof st.groups === 'object' ? st.groups : {};
    S.images = st.images && typeof st.images === 'object' ? st.images : {};
    if (st.settings && typeof st.settings === 'object') S.settings = { ...S.settings, ...st.settings };
  }
  let client = await get<string>('kv', 'client');
  if (!client) {
    client = 'web-' + newId();
    await put('kv', 'client', client);
  }
  S.client = client;
  (await keys('pieces')).forEach((k) => {
    if (Array.isArray(k) && typeof k[0] === 'string' && typeof k[1] === 'number') setOf(k[0]).add(k[1]);
  });
  const files = new Set((await keys('files')).map(String));
  const ids = new Set(S.items.map((it) => it.id));
  S.items.forEach((it) => {
    if (!Array.isArray(it.subtitles)) it.subtitles = [];
    if (it.state === 'downloading') it.state = 'queued'; // nothing runs yet
    if (it.state === 'done' && !files.has(it.id)) {
      // the file is not all here (the storage was cleared under it): from the start
      it.state = 'queued';
      it.size = 0;
      it.doneAt = 0;
      it.job = undefined;
      it.srvState = undefined;
      startOver(it);
    }
  });
  // pieces of downloads deleted while a range was still being written
  Array.from(have.keys()).forEach((id) => {
    if (!ids.has(id)) {
      have.delete(id);
      void dropFile(id).catch(() => undefined);
    }
  });
}

// ------------------------------------------------------------------ storage room

async function refreshStorage() {
  lastStorage = Date.now();
  try {
    const nav: any = navigator;
    if (!nav.storage || !nav.storage.estimate) return;
    const e = await nav.storage.estimate();
    const quota = num(e.quota);
    const usage = num(e.usage);
    if (quota > 0) storage = { free: Math.max(0, quota - usage), total: quota };
  } catch (e) { /* not told */ }
}

function spaceShort(it: Item): number {
  if (!(storage.total > 0)) return 0; // not known: try, a full storage fails the write
  const left = Math.max(0, expected(it) - held(it));
  return left + RESERVE - storage.free;
}

/** The browser's estimate may promise room that is not there (a full disk): the refused write is what counts.
 *  Without the wait the same pieces would be fetched and refused again without end. */
function storageFull() {
  const now = Date.now();
  if (now >= fullUntil) { // the ranges beside it are refused in the same moment: that is one refusal
    fullTimes++;
    fullUntil = fullTimes >= FULL_TRIES ? Infinity : now + Math.min(60 * 60000, FULL_WAIT_MS * Math.pow(2, fullTimes - 1));
  }
  S.items.forEach((it) => { if (pending(it)) stopFlights(it.id); });
}

/** Something was deleted, or the person asks for it: one piece is tried right away. */
function tryStorage() {
  fullUntil = 0;
  fullTimes = Math.min(fullTimes, 1);
}

function askPersist() {
  try {
    const nav: any = navigator;
    if (nav.storage && nav.storage.persist) void nav.storage.persist().catch(() => undefined);
  } catch (e) { /* not offered */ }
}

// ------------------------------------------------------------------ the server

function api(path: string): string {
  return location.origin + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'client=' + encodeURIComponent(S.client);
}

async function call(method: string, path: string, body?: any, ms = 30000): Promise<Response> {
  const ctrl = newAbort();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(api(path), {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(t);
  }
}

function jobTitle(it: Item): string {
  const p = (n?: number) => (n && n < 10 ? '0' : '') + (n || 0);
  return it.kind === 'episode' && it.season ? it.title + ' S' + p(it.season) + 'E' + p(it.episode) : it.title;
}

let ac3: boolean | null = null;

/** This browser plays Dolby Digital from an MP4 (Safari does, Chrome and Firefox do not). */
function playsAc3(): boolean {
  if (ac3 === null) {
    try { ac3 = !!document.createElement('video').canPlayType('audio/mp4; codecs="ac-3"'); } catch (e) { ac3 = false; }
  }
  return ac3;
}

async function submit(it: Item) {
  const body: any = { quality: it.quality, key: it.serverKey || it.key, title: jobTitle(it), client: S.client };
  const token = authToken() || S.token;
  if (token) body.token = token;
  if (it.src) body.src = abs(it.src);
  if (it.call) body.call = abs(it.call);
  if (it.qualities) {
    const q: Record<string, string> = {};
    Object.keys(it.qualities).forEach((k) => { const u = abs(it.qualities![k]); if (u) q[k] = u; });
    if (Object.keys(q).length) body.qualities = q;
  }
  if (it.headers) body.headers = it.headers;
  if (it.callHeaders) body.callHeaders = it.callHeaders;
  if (typeof it.audio === 'number' && it.audio >= 0) body.audio = it.audio;
  if (it.quality === 'src' && !playsAc3()) body.aac = true; // "as in the source" would be silent here
  try {
    const r = await call('POST', '/dl/api/jobs', body);
    if (r.status === 200) applyView(it, await r.json());
    else if (r.status === 429) backoff(it, 60000); // the server has enough of ours in work
    else if (r.status === 400) fail(it, T('источник не дал ссылку на видео'));
    else if (r.status === 401) fail(it, T('войдите в аккаунт, чтобы скачивать'));
    else backoff(it);
  } catch (e) {
    backoff(it); // no network, or not our JSON (a proxy's error page)
  }
}

async function poll(it: Item) {
  if (!it.job) return;
  try {
    const r = await call('GET', '/dl/api/jobs/' + it.job);
    if (r.status === 200) applyView(it, await r.json());
    else if (r.status === 404) lost(it); // expired: ask again
    else backoff(it);
  } catch (e) {
    backoff(it);
  }
}

function humanError(e: string): string {
  if (/rch/.test(e)) return T('этот источник нельзя скачать, выберите другой');
  if (/live stream/.test(e)) return T('это прямой эфир, его нельзя скачать');
  if (/no link|has no link|did not return/.test(e)) return T('источник не дал ссылку на серию');
  if (/HTTP 4(03|04|10)/.test(e)) return T('источник больше не отдаёт видео, выберите другой');
  if (/cancelled/.test(e)) return T('отменено на сервере');
  const full = /^на сервере нет места под файл ~([\d.]+) ГБ/.exec(e);
  if (full) return T('на сервере нет места под такой файл (~{size})', { size: T('{n} ГБ', { n: inWords(+full[1], 1) }) });
  if (/нет места/.test(e)) return T('на сервере нет места');
  if (/TorrServer/.test(e)) return T('торрент не отдаёт файл: мало раздающих, попробуйте позже');
  return T('сервер не смог подготовить файл');
}

function applyView(it: Item, v: any) {
  if (!v || typeof v !== 'object') return;
  it.job = v.id || it.job;
  it.srvState = v.state || undefined;
  it.srvProgress = num(v.progress);
  it.srvEta = v.eta == null ? null : num(v.eta);
  it.srvMode = v.mode || null;
  if (num(v.size) > 0) it.srvSize = num(v.size);
  it.srvRun = v.run || undefined;
  it.srvStream = !!v.stream && !!it.srvRun;
  it.srvAvail = num(v.avail);
  it.srvExpected = num(v.expected);
  if (num(v.duration) > 0) it.duration = num(v.duration);
  it.failures = 0;
  it.nextPoll = Date.now() + (it.srvState === 'ready' ? READY_POLL_MS : it.srvState === 'processing' ? 2000 : 3000);
  if (it.srvState === 'error') {
    const err = String(v.error || '');
    it.job = undefined;
    it.srvState = undefined;
    fail(it, humanError(err));
    return;
  }
  // another attempt makes the file now: what is here is not of it
  if (it.srvRun && it.run && it.srvRun !== it.run && (have.get(it.id) || new Set()).size) startOver(it);
}

function lost(it: Item) {
  it.job = undefined;
  it.srvState = undefined;
  it.srvSize = 0;
  it.srvStream = false;
  it.srvRun = undefined;
  it.acked = false;
  startOver(it);
}

/** What is here of `it` is not the server's file any more (or not wanted): from zero. */
function startOver(it: Item) {
  gens.set(it.id, genOf(it.id) + 1);
  stopFlights(it.id);
  have.delete(it.id);
  it.run = undefined;
  void dropFile(it.id).catch((e) => log('drop', e));
}

function backoff(it: Item, ms = 0) {
  it.failures = (it.failures || 0) + 1;
  const wait = ms > 0 ? ms : Math.min(300000, 3000 * Math.pow(2, Math.min(it.failures, 7)));
  it.retryAt = Date.now() + wait;
}

function fail(it: Item, msg: string) {
  stopFlights(it.id);
  it.state = 'error';
  it.error = msg;
  speeds.delete(it.id);
  save(true);
  changed();
}

async function ack(it: Item) {
  if (!it.job) return;
  try {
    const r = await call('POST', '/dl/api/jobs/' + it.job + '/ack', { client: S.client });
    if (r.ok) {
      it.acked = true;
      save();
    }
  } catch (e) { /* the server keeps it a while longer */ }
}

/** The server's copy is not needed by us any more (deleted before the download ended). */
function forget(job: string) {
  void call('DELETE', '/dl/api/jobs/' + job).catch(() => undefined);
}

// ------------------------------------------------------------------ downloads

function stopFlights(id: string) {
  flights.forEach((f) => { if (f.id === id) { try { f.ctrl.abort(); } catch (e) { /* done */ } } });
}

/** The files taken now: the first ones the server has ready or makes (a second while the first waits for it). */
function targets(list: Item[]): Item[] {
  const now = Date.now();
  const out: Item[] = [];
  for (const it of list) {
    if (out.length >= TARGETS) break;
    if (!it.job || now < it.retryAt) continue;
    if (it.srvState === 'ready' ? it.srvSize > 0 : it.srvStream && !!it.srvRun) out.push(it);
  }
  return out;
}

/** The pieces of `it` that can be taken now and are not here or in work. */
function wanted(it: Item): number[] {
  const s = have.get(it.id);
  const out: number[] = [];
  const free = (n: number) => !(s && s.has(n)) && !flights.has(fk(it.id, n));
  const total = readyTotal(it);
  if (total) {
    const count = Math.ceil(total / PIECE);
    for (let n = 0; n < count; n++) if (free(n)) out.push(n);
  } else if (it.srvStream && it.srvRun && it.srvAvail > PIECE) {
    // while it is made: whole pieces written already, past the first (its first bytes come last)
    const last = Math.floor(it.srvAvail / PIECE) - 1;
    for (let n = 1; n <= last; n++) if (free(n)) out.push(n);
  }
  return out;
}

function schedule(list: Item[]) {
  if (Date.now() < fullUntil) return;
  const most = fullTimes ? 1 : CONNECTIONS; // after a refusal one piece shows whether there is room again
  for (const it of targets(list)) {
    if (flights.size >= most) return;
    if (spaceShort(it) > 0) continue;
    // the pieces here are of another attempt: they go
    if (it.srvRun && it.run && it.srvRun !== it.run) startOver(it);
    if (!it.run && it.srvRun) it.run = it.srvRun;
    for (const n of wanted(it)) {
      if (flights.size >= most) return;
      startPiece(it, n);
    }
  }
}

function startPiece(it: Item, n: number) {
  const f: Flight = { id: it.id, n, gen: genOf(it.id), ctrl: newAbort(), last: Date.now(), got: 0 };
  const key = fk(it.id, n);
  flights.set(key, f);
  pieceTask(it, f)
    .catch((e) => {
      if (f.ctrl.signal.aborted && !f.stalled) return; // paused, deleted, started over
      if (f.refused) {
        log('store', it.id, n, e && (e.name || e.message || e));
        if (e && (e.name === 'QuotaExceededError' || /quota|disk is full|no space/i.test(String(e.message || e)))) {
          storageFull();
          void refreshStorage();
          it.state = 'space';
          changed();
        } else {
          backoff(it);
        }
        return;
      }
      it.failures = (it.failures || 0) + 1;
      if (it.failures > 8) backoff(it, navigator.onLine === false ? 5000 : 0);
      if (!f.stalled) log('piece', it.id, n, e && (e.message || e));
    })
    .then(() => {
      flights.delete(key);
      kick();
    });
}

class Gone extends Error {}

async function pieceTask(it: Item, f: Flight) {
  const total = readyTotal(it);
  const a = f.n * PIECE;
  const b = (total ? Math.min(total, a + PIECE) : a + PIECE) - 1;
  const run = it.run;
  const res = await fetch(api('/dl/file/' + it.job + '.mp4'), {
    headers: { Range: 'bytes=' + a + '-' + b },
    cache: 'no-store',
    credentials: 'same-origin',
    signal: f.ctrl.signal,
  });
  if (res.status === 404) {
    try { res.body && res.body.cancel(); } catch (e) { /* none */ }
    if (f.gen === genOf(it.id)) lost(it);
    throw new Gone('gone');
  }
  if (res.status === 409) {
    // not written that far, or not made now: the job is looked at again
    try { res.body && res.body.cancel(); } catch (e) { /* none */ }
    it.nextPoll = 0;
    if (it.srvState === 'ready') it.srvState = 'processing';
    return;
  }
  const whole = res.status === 200 && a === 0 && total > 0 && b === total - 1;
  if (res.status !== 206 && !whole) throw new Error('HTTP ' + res.status);
  if (res.status === 206) {
    const cr = res.headers.get('Content-Range') || '';
    if (cr.indexOf('bytes ' + a + '-') !== 0) throw new Error('bad range: ' + cr);
  }
  const got = res.headers.get('X-Dl-Run');
  if (run && got && got !== run) {
    try { res.body && res.body.cancel(); } catch (e) { /* none */ }
    if (f.gen === genOf(it.id)) { startOver(it); it.nextPoll = 0; }
    return;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body!.getReader();
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    const v = r.value as Uint8Array;
    chunks.push(v);
    size += v.length;
    f.got = size;
    f.last = Date.now();
    counted.set(it.id, (counted.get(it.id) || 0) + v.length);
  }
  if (size !== b - a + 1) throw new Error('short piece: ' + size + ' of ' + (b - a + 1));
  if (f.gen !== genOf(it.id) || S.items.indexOf(it) < 0) return; // started over or deleted meanwhile
  try {
    await put('pieces', [it.id, f.n], new Blob(chunks as BlobPart[]));
  } catch (e) {
    f.refused = true;
    throw e;
  }
  if (fullTimes && Date.now() >= fullUntil) fullTimes = 0;
  if (f.gen !== genOf(it.id) || S.items.indexOf(it) < 0) {
    void del('pieces', [it.id, f.n]).catch(() => undefined);
    return;
  }
  setOf(it.id).add(f.n);
  f.got = 0;
  if (it.failures) it.failures = 0;
  void maybeFinish(it);
}

async function maybeFinish(it: Item) {
  const total = readyTotal(it);
  if (!total || it.state === 'done' || finishing.has(it.id)) return;
  const s = have.get(it.id);
  const count = Math.ceil(total / PIECE);
  if (!s || s.size < count) return;
  for (let n = 0; n < count; n++) if (!s.has(n)) return;
  finishing.add(it.id);
  try {
    const gen = genOf(it.id);
    await put('files', it.id, { size: total, piece: PIECE, type: 'video/mp4', run: it.run || '' });
    if (gen !== genOf(it.id) || S.items.indexOf(it) < 0) return;
    it.state = 'done';
    it.size = total;
    it.doneAt = Date.now();
    it.error = undefined;
    speeds.delete(it.id);
    save(true);
    changed();
    note(it);
    void ack(it);
    lastAssets = 0; // its still and subtitles next
    void refreshStorage();
    kick();
  } catch (e) {
    log('finish', e);
  } finally {
    finishing.delete(it.id);
  }
}

function note(it: Item) {
  try {
    const what = it.kind === 'episode' && it.season ? it.title + ' · ' + placeText(it.season, it.episode || 0) : it.title;
    W.Lampa.Noty.show(T('Скачано: {what}', { what }));
  } catch (e) { /* no Lampa UI */ }
}

// ------------------------------------------------------------------ pictures, subtitles

function usedImages(): string[] {
  const set = new Set<string>();
  S.items.forEach((it) => { if (it.still) set.add(it.still); });
  Object.keys(S.groups).forEach((k) => {
    const g = S.groups[k] || {};
    ['poster', 'backdrop', 'logo'].forEach((x) => { if (g[x]) set.add(g[x]); });
    if (g.seasons && typeof g.seasons === 'object') {
      Object.keys(g.seasons).forEach((n) => { const s = g.seasons[n]; if (s && s.poster) set.add(s.poster); });
    }
  });
  return Array.from(set);
}

async function fetchAsset(link: string, name: string): Promise<boolean> {
  const ctrl = newAbort();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(abs(link), { credentials: 'same-origin', signal: ctrl.signal });
    if (!r.ok) return false;
    const blob = await r.blob();
    if (!blob.size) return false;
    const type = (r.headers.get('Content-Type') || blob.type || '').split(';')[0] ||
      (name.indexOf('sub/') === 0 ? 'text/vtt' : 'image/jpeg');
    await put('assets', name, { type, blob });
    return true;
  } catch (e) {
    return false; // offline, or a host that does not let pages read it: the link stays as it is
  } finally {
    clearTimeout(t);
  }
}

async function assets() {
  lastAssets = Date.now();
  const now = lastAssets;
  let got = 0;
  let tries = 0;
  for (const link of usedImages()) {
    if (tries >= 12) break;
    if (S.images[link] || link.indexOf('/__mxw/') === 0 || (assetRetry.get(link) || 0) > now) continue;
    tries++;
    const name = 'img/' + hashName(link) + '.' + extOf(link, 'jpg');
    if (await fetchAsset(link, name)) {
      S.images[link] = name;
      got++;
    } else {
      assetRetry.set(link, now + 10 * 60000);
    }
  }
  for (const it of S.items) {
    for (let i = 0; i < it.subtitles.length && tries < 24; i++) {
      const s = it.subtitles[i];
      if (s.local || !s.url || (assetRetry.get(s.url) || 0) > now) continue;
      tries++;
      const name = 'sub/' + it.id + '-' + i + '.' + extOf(s.url, 'vtt');
      if (await fetchAsset(s.url, name)) {
        s.local = name;
        got++;
        if (S.items.indexOf(it) < 0) void del('assets', name).catch(() => undefined); // deleted meanwhile
      } else {
        assetRetry.set(s.url, now + 10 * 60000);
      }
    }
  }
  if (got) {
    dropUnusedImages(); // those of a download deleted meanwhile
    save();
    changed();
  }
}

/** Pictures no download shows any more. */
function dropUnusedImages() {
  const keep = new Set(usedImages());
  Object.keys(S.images).forEach((link) => {
    if (keep.has(link)) return;
    const name = S.images[link];
    delete S.images[link];
    void del('assets', name).catch(() => undefined);
  });
}

// ------------------------------------------------------------------ the loop

let timer: any = 0;
let running = false;
let again = false;

function kick() {
  if (running) { again = true; return; }
  clearTimeout(timer);
  timer = setTimeout(loop, 0);
}

async function loop() {
  running = true;
  again = false;
  let busy = false;
  try {
    busy = await step();
  } catch (e) {
    log('step', e);
    busy = true;
  }
  running = false;
  clearTimeout(timer);
  timer = setTimeout(loop, again ? 0 : busy ? 1500 : 5000);
}

let assetsRunning = false;

async function step(): Promise<boolean> {
  const now = Date.now();
  if (now - lastStorage > 15000) await refreshStorage();
  const list = S.items.filter(pending);
  const online = navigator.onLine !== false;
  // pictures and subtitles beside the downloads, never in their way (a slow picture host must not stop them)
  if (online && !assetsRunning && (now - lastAssets > 20000 || (!list.length && now - lastAssets > 5000))) {
    assetsRunning = true;
    void assets().catch((e) => log('assets', e)).then(() => { assetsRunning = false; });
  }
  keepAwake(list.length > 0 && online);
  if (!list.length) return false;
  if (!online) {
    speeds.clear();
    return false;
  }

  // 1. the server side, for the first few
  let n = 0;
  for (const it of list) {
    if (n >= WINDOW) break;
    if (it.state === 'space' && it.srvState === 'ready') continue;
    n++;
    if (Date.now() < it.retryAt) continue;
    if (!it.job) await submit(it);
    else if (Date.now() >= it.nextPoll) await poll(it);
  }

  // 2. the pieces
  const left = S.items.filter(pending);
  schedule(left);

  // 3. what each one shows
  const taking = new Set(targets(left).map((it) => it.id));
  let moved = false;
  left.forEach((it) => {
    let st: St;
    if ((now < fullUntil || spaceShort(it) > 0) && (it.job || it.state === 'space')) st = 'space';
    else if (taking.has(it.id)) st = 'downloading';
    else if (it.job && it.srvState && it.srvState !== 'ready') st = 'server';
    else st = 'queued';
    if (st !== it.state) {
      it.state = st;
      moved = true;
    }
    if (st !== 'downloading') speeds.delete(it.id);
  });
  if (moved) {
    save();
    changed();
  }
  return true;
}

// once a second while there is work: speed, the progress shown, ranges that stopped
setInterval(() => {
  if (!W.MovixioWeb) return;
  const now = Date.now();
  flights.forEach((f) => {
    if (now - f.last > STALL_MS && !f.ctrl.signal.aborted) {
      f.stalled = true;
      try { f.ctrl.abort(); } catch (e) { /* done */ }
    }
  });
  const shown = S.items.filter((it) => it.state === 'downloading' || it.state === 'server');
  shown.forEach((it) => {
    const got = counted.get(it.id) || 0;
    counted.set(it.id, 0);
    const prev = speeds.get(it.id) || 0;
    speeds.set(it.id, prev ? Math.round(prev * 0.6 + got * 0.4) : got);
  });
  progress(shown);
}, 1000);

// ------------------------------------------------------------------ the screen stays on while there is work

let lock: any = null;
let locking = false;
let awake = false;

function keepAwake(on: boolean) {
  awake = on;
  const nav: any = navigator;
  if (!nav.wakeLock || !nav.wakeLock.request) return;
  if (on && !lock && !locking && document.visibilityState === 'visible') {
    locking = true;
    nav.wakeLock.request('screen').then((l: any) => {
      locking = false;
      if (!awake) { try { l.release(); } catch (e) { /* gone */ } return; }
      lock = l;
      l.addEventListener('release', () => { if (lock === l) lock = null; });
    }, () => { locking = false; });
  } else if (!on && lock) {
    const l = lock;
    lock = null;
    try { l.release(); } catch (e) { /* gone */ }
  }
}

// ------------------------------------------------------------------ the page's commands

function fill(it: Item, n: any) {
  it.key = String(n.key || '');
  it.group = String(n.group || '');
  it.kind = n.kind === 'movie' ? 'movie' : 'episode';
  it.quality = n.quality === 'src' || n.quality === 'max' || n.quality === 'min' ? n.quality : 'opt';
  it.title = String(n.title || '');
  it.name = n.name || undefined;
  it.season = num(n.season) || undefined;
  it.episode = num(n.episode) || undefined;
  it.voice = n.voice || undefined;
  it.balanser = n.balanser || undefined;
  it.hash = n.hash || undefined;
  it.still = n.still || undefined;
  it.runtime = num(n.runtime) || undefined;
  it.overview = n.overview || undefined;
  it.airDate = n.airDate || undefined;
  it.src = n.src || undefined;
  it.qualities = n.qualities && typeof n.qualities === 'object' ? n.qualities : undefined;
  it.call = n.call || undefined;
  it.callHeaders = n.callHeaders && typeof n.callHeaders === 'object' ? n.callHeaders : undefined;
  it.headers = n.headers && typeof n.headers === 'object' ? n.headers : undefined;
  it.audio = typeof n.audio === 'number' && n.audio >= 0 ? n.audio : undefined;
  it.serverKey = String(n.serverKey || '');
  it.subtitles = Array.isArray(n.subtitles)
    ? n.subtitles.filter((s: any) => s && s.url).map((s: any) => ({ label: String(s.label || ''), url: String(s.url) }))
    : [];
}

/** A group as the page sent it, over what we had (a new season adds to the old ones). */
function merge(old: any, g: any): any {
  if (!old) return JSON.parse(JSON.stringify(g));
  const out = JSON.parse(JSON.stringify(old));
  Object.keys(g).forEach((k) => {
    if (k === 'seasons') return;
    const v = g[k];
    if (v !== undefined && v !== null && String(v) !== '') out[k] = v;
  });
  if (g.seasons && typeof g.seasons === 'object') out.seasons = { ...(out.seasons || {}), ...g.seasons };
  return out;
}

function add(o: any): number {
  if (o && o.auth) S.token = String(o.auth);
  const g = o && o.group;
  if (g && g.group) S.groups[g.group] = merge(S.groups[g.group], g);
  const list: any[] = (o && Array.isArray(o.items)) ? o.items : [];
  let added = 0;
  list.forEach((n, i) => {
    if (!n || !n.key) return;
    const old = S.items.find((x) => x.key === n.key);
    if (old) {
      if (old.state === 'error' || old.state === 'paused') {
        if (old.state === 'error') old.job = undefined; // fresh links, a new job
        fill(old, n);
        old.state = 'queued';
        old.error = undefined;
        old.retryAt = 0;
        old.failures = 0;
      }
      return;
    }
    const it = {
      id: newId(), added: Date.now() + i, state: 'queued', subtitles: [], srvProgress: 0, srvSize: 0, srvStream: false,
      srvAvail: 0, srvExpected: 0, failures: 0, retryAt: 0, nextPoll: 0, serverKey: '',
    } as unknown as Item;
    fill(it, n);
    S.items.push(it);
    added++;
  });
  save(true);
  changed();
  askPersist();
  kick();
  return added;
}

function command(cmd: string, ids: string[], auth?: string) {
  if (auth) S.token = auth;
  const all = cmd === 'pauseAll' || cmd === 'resumeAll';
  const sel = S.items.filter((it) => all || ids.indexOf(it.id) >= 0);
  const gone: string[] = [];
  sel.forEach((it) => {
    switch (cmd) {
      case 'pause':
      case 'pauseAll':
        if (pending(it)) {
          stopFlights(it.id);
          it.state = 'paused';
          speeds.delete(it.id);
        }
        break;
      case 'resume':
      case 'resumeAll':
        if (it.state === 'paused') {
          it.state = 'queued';
          it.retryAt = 0;
          it.failures = 0;
          tryStorage();
        }
        break;
      case 'retry':
        if (it.state === 'error' || it.state === 'paused' || it.state === 'space') {
          it.state = 'queued';
          it.error = undefined;
          if (it.srvState !== 'ready') it.job = undefined;
          it.retryAt = 0;
          it.failures = 0;
          tryStorage();
        }
        break;
      case 'delete':
        gens.set(it.id, genOf(it.id) + 1);
        stopFlights(it.id);
        S.items.splice(S.items.indexOf(it), 1);
        have.delete(it.id);
        speeds.delete(it.id);
        if (!it.acked && it.job) gone.push(it.job);
        void dropFile(it.id).catch((e) => log('drop', e));
        tryStorage();
        it.subtitles.forEach((s) => { if (s.local) void del('assets', s.local).catch(() => undefined); });
        break;
      default:
        break;
    }
  });
  if (cmd === 'delete') {
    // a series with nothing left goes, with its pictures
    const usedGroups = new Set(S.items.map((it) => it.group));
    Object.keys(S.groups).forEach((k) => { if (!usedGroups.has(k)) delete S.groups[k]; });
    dropUnusedImages();
    void refreshStorage().then(changed);
  }
  gone.forEach(forget);
  save(true);
  changed();
  kick();
}

function settings(o: any) {
  if (o && Object.prototype.hasOwnProperty.call(o, 'quality')) {
    const q = o.quality;
    S.settings.quality = q === 'src' || q === 'max' || q === 'opt' || q === 'min' ? q : '';
  }
  save(true);
  changed();
}

function parse(s: any): any {
  if (typeof s !== 'string') return s || {};
  try { return JSON.parse(s); } catch (e) { return {}; }
}

/** The bridge, with the app's names and its strings in and out. */
const bridge = {
  dlList: () => JSON.stringify(pageState()),
  dlAdd: (s: string) => {
    const n = add(parse(s));
    return JSON.stringify({ ok: true, added: n });
  },
  dlCommand: (s: string) => {
    const o = parse(s);
    command(String(o.cmd || ''), Array.isArray(o.ids) ? o.ids.map(String) : [], o.auth);
    return JSON.stringify({ ok: true });
  },
  dlSettings: (s: string) => {
    settings(parse(s));
    return JSON.stringify({ ok: true });
  },
  info: () => JSON.stringify({ app: 'web', version: '1', code: 0, device: navigator.platform || '', tv: false }),
};

// ------------------------------------------------------------------ start

/** One engine per site: a second tab of the same app gets the downloads once the first one is closed. */
function leader(): Promise<boolean> {
  const locks: any = (navigator as any).locks;
  if (!locks || typeof locks.request !== 'function') return Promise.resolve(true);
  return new Promise((resolve) => {
    try {
      locks.request('movixio-web-dl', () => {
        resolve(true);
        return new Promise(() => undefined); // held while the page lives
      }).catch(() => resolve(true));
    } catch (e) {
      resolve(true);
    }
  });
}

let starting: Promise<boolean> | null = null;

export function startWebEngine(): Promise<boolean> {
  if (starting) return starting;
  starting = (async () => {
    if (W.MovixioWeb) return true;
    if (!('indexedDB' in window)) return false;
    if (!(await leader())) return false;
    try {
      await load();
    } catch (e) {
      log('load', e);
      return false;
    }
    W.MovixioWeb = bridge;
    window.addEventListener('online', () => { emit({ type: 'network', online: true }); kick(); });
    window.addEventListener('offline', () => emit({ type: 'network', online: false }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      // back from the background: ranges that were cut meanwhile are asked again at once
      const now = Date.now();
      flights.forEach((f) => {
        if (now - f.last > 5000 && !f.ctrl.signal.aborted) {
          f.stalled = true;
          try { f.ctrl.abort(); } catch (e) { /* done */ }
        }
      });
      if (awake) { lock = null; keepAwake(true); }
      kick();
    });
    void refreshStorage().then(changed);
    if (S.items.length) askPersist();
    kick();
    return true;
  })();
  return starting;
}
