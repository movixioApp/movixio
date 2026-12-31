// The next episode is got ready while this one ends. Two minutes before its time comes (before the credits when they are
// known, else before the last seconds) its video is opened out of sight at the second it will begin at, and two minutes
// of it are loaded; then the picture changes from one episode to the other between two frames. What plays comes first:
// the next one loads only while the playing one has enough (handover.ts).
//
// The next one is the list's next item, or an episode the playing release lacks: auto-search finds that one's release or
// source beforehand too (Modules/AutoSearch, mx_auto.ahead). Where two videos at once can't be (an iPhone, the browser of
// a TV) the server gets the first parts ready, so the video opens in a second instead of ten.

import { dropLater, laterState, loadLater, offerLater } from './handover';
import { placeOf } from './start';

declare const Lampa: any;

const W = window as any;
const BEFORE = 120; // s before the change
const LAST = 20; // the card of the next episode comes so long before the end (App.tsx)
const SHORT = 60; // s: a video this short needs no preparing
const PARTS = 4; // of the server's stream, where it is only warmed
const HEAD = 6e6; // bytes of a file's beginning, the same for a file played directly
const TAIL = 1e6; // an MKV has its index at the end
const TRIES = 2;
const STALE = 600000; // a link found so long ago may be dead

export interface Around {
  time: number;
  duration: number;
  /** s loaded ahead of the playing second. */
  stored: number;
  paused: boolean;
  credits: number;
  list: any[];
  pos: number;
  beyond: { s: number; e: number } | null;
  card: any;
}

interface Plan {
  key: string;
  born: number;
  /** '' — somebody looks for it; 'beside' — it loads; 'warm' — only the server is ready; 'over' — nothing more to do. */
  state: '' | 'beside' | 'warm' | 'over';
  url: string;
  item: any;
  at: number;
  height?: number;
  se: string;
  /** Auto-search's own start of it. */
  go: (() => void) | null;
  job: { stop(): void } | null;
}

let plan: Plan | null = null;
const failed: Record<string, number> = {};

/** The link as PlayerVideo.url() gets it (Player.play picks the default quality, Torserver turns «preload» into «play»). */
function linkOf(it: any): string {
  if (!it || typeof it.url !== 'string') return '';
  let u = it.url;
  try {
    if (it.quality && typeof it.quality === 'object' && Object.keys(it.quality).length > 1) u = Lampa.Player.getUrlQuality(it.quality, false) || u;
    u = Lampa.Torserver.toPlayUrl(u);
  } catch (e) { /* older Lampa */ }
  return typeof u === 'string' ? u : '';
}

/** The second at which the next one takes over, but for the ten the card counts. */
export function changeAt(o: { duration: number; credits: number }): number {
  return o.credits > o.duration * 0.5 && o.credits < o.duration ? o.credits : Math.max(0, o.duration - LAST);
}

function forget() {
  const p = plan;
  plan = null;
  if (p && p.job) p.job.stop();
  dropLater();
}

/** Every second or so while a video plays. off: nothing is to be got ready now. */
export function lookAhead(o: Around | null) {
  if (!o || !(o.duration > SHORT) || !(o.time > 0)) { if (plan && !o) forget(); return; }
  const left = changeAt(o) - o.time;
  if (left > BEFORE) {
    if (plan && left > BEFORE * 2) forget(); // sought back
    return;
  }
  const it = o.pos >= 0 ? o.list[o.pos + 1] : null;
  const link = linkOf(it);
  const se = o.beyond ? o.beyond.s + 'x' + o.beyond.e : '';
  const key = link || (o.beyond && o.card ? o.card.id + ' ' + se : '');
  if (plan && plan.key !== key) forget(); // another release, another sound: another link
  if (!key || o.paused || (failed[key] || 0) >= TRIES) return;
  if (plan) {
    if (plan.state === '' && plan.url) open(plan); // it was too early
    return;
  }
  if (o.stored < Math.min(15, o.duration - o.time - 1)) return; // what plays loads first
  const p: Plan = plan = { key, born: Date.now(), state: '', url: link, item: it, at: link ? placeOf(it) : 0, se, go: null, job: null };
  if (link) { open(p); return; }
  const a = W.mx_auto;
  if (!a || typeof a.ahead !== 'function') { p.state = 'over'; return; }
  p.job = a.ahead(o.card, o.beyond, (r: { item: any; at: number; height?: number; go(): void } | null) => {
    if (plan !== p) return;
    p.job = null;
    p.url = r ? linkOf(r.item) : '';
    if (!r || !p.url) { p.state = 'over'; failed[key] = (failed[key] || 0) + 1; return; }
    p.go = r.go;
    p.born = Date.now();
    p.item = r.item;
    p.height = r.height;
    p.at = placeOf(r.item);
    if (p.at >= 0 && r.at > 5) p.at = r.at;
    open(p);
  });
}

function open(p: Plan) {
  const { item: it, at } = p;
  // «Продолжить с …?»: the answer decides where it begins
  const r = at < 0 ? 'no' : loadLater(p.url, { type: it.hls_type, timeout: it.hls_manifest_timeout, headers: it.headers, height: p.height }, at, (why) => {
    if (plan !== p) return;
    failed[p.key] = (failed[p.key] || 0) + 1;
    if (why === 'no') { p.state = 'warm'; warm(p, at); return; } // no second decoder
    if (why === 'bad') console.log('[player-ui] the next episode did not open beforehand');
    p.state = 'over'; // it opens the usual way
    if (why === 'gone') plan = null; // the app was away: once more
  });
  if (r === 'busy') return;
  p.state = r === 'ok' ? 'beside' : 'warm';
  if (r === 'no') warm(p, at);
}

/** The first parts are asked for and thrown away: the server (and TorrServer behind it) has them when their time comes. */
function warm(p: Plan, at: number) {
  const on = () => plan === p;
  const get = (url: string, head?: Record<string, string>) => fetch(url, { headers: head, cache: 'no-store' }).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r;
  });
  const quiet = () => undefined;
  try {
    if (new URL(p.url, location.href).origin !== location.origin) return;
    if (/\/gst\/start\.m3u8/.test(p.url)) {
      get(p.url).then((r) => {
        const base = r.url.replace(/master\.m3u8.*$/, '');
        if (base === r.url || !on()) return undefined;
        return get(base + 'video.m3u8').then((l) => l.text()).then((list) => partsAt(list, Math.max(0, at)).reduce(
          (after, part) => after.then(() => (on() ? get(base + part + (part.indexOf('?') < 0 ? '?' : '&') + 'warm=1').then((x) => x.arrayBuffer()).then(quiet) : undefined)),
          Promise.resolve() as Promise<any>,
        ));
      }).catch(quiet);
    } else if (/\/ts\/stream\//.test(p.url)) {
      get(p.url, { Range: 'bytes=0-' + (HEAD - 1) }).then((r) => {
        if (r.status !== 206) { if (r.body) r.body.cancel().catch(quiet); return undefined; } // the whole film
        return r.arrayBuffer().then(() => (on() ? get(p.url, { Range: 'bytes=-' + TAIL }).then((x) => x.arrayBuffer()) : undefined));
      }).catch(quiet);
    }
  } catch (e) { /* an old browser: it opens as ever */ }
}

/** The parts of a playlist from second `at` on. */
export function partsAt(list: string, at: number, n = PARTS): string[] {
  const out: string[] = [];
  let t = 0;
  let len = 0;
  list.split('\n').forEach((s) => {
    const l = s.trim();
    if (l.indexOf('#EXTINF:') === 0) len = parseFloat(l.slice(8)) || 0;
    else if (l && l.charAt(0) !== '#') {
      t += len;
      if (t > at && out.length < n) out.push(l);
    }
  });
  return out;
}

/** The next episode of another release or source: auto-search has it open. false: it is looked for now. */
export function goAhead(season: number, episode: number): boolean {
  const p = plan;
  if (!p || !p.go || p.se !== season + 'x' + episode || Date.now() - p.born > STALE) return false;
  const go = p.go;
  const s = laterState();
  if (p.state === 'beside' && s && !s.ok) dropLater(); // it has not come: the player opens it itself
  go();
  forget();
  return true;
}

export function initAhead() {
  const L = Lampa.PlayerPlaylist && Lampa.PlayerPlaylist.listener;
  if (!L || typeof L.send !== 'function' || L.__lpxAhead) return;
  L.__lpxAhead = true;
  const send = L.send;
  // every way to another episode goes through here: the card, the panel, the list, a video that has ended
  L.send = function (this: any, type: string, e: any) {
    const link = type === 'select' && e ? linkOf(e.item) : '';
    const after = link ? offerLater(link) : null;
    try {
      // eslint-disable-next-line prefer-rest-params
      return send.apply(this, arguments as any);
    } finally {
      if (after) after();
      if (link) forget();
    }
  };
  Lampa.Player.listener.follow('destroy', forget);
}
