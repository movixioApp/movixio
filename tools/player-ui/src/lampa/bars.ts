// Black bars that lie in the file. A 4K film is nearly always a 3840×2160 frame with the wide picture inside; a phone's
// screen is wide too, so the frame fits by its height and the picture floats small in the middle, black all round. Here
// the bars are found in the picture itself, once a second, and the video grows until the picture, not the frame, touches
// the screen. Bars that come alive (IMAX scenes, subtitles drawn into them) give the whole frame back, for good.
//
// Only equal bars on both sides count, seen three times, with a clear edge: a dark scene is no bar. Wrong all the same,
// or not wanted: the viewer has them back, for this file or for every one.
//
// The size of the viewer's own lives here too (two fingers: ui/pinch.ts; a remote's arrows: App.tsx). It is told
// against the whole frame inside the screen, which is 1.

import { isTv } from '../dl/util';
import { T } from '../i18n';
import { notify } from './bridge';
import { nativePart, nativePeek, nativeView, nativeZooms } from './video';

declare const Lampa: any;

const EVERY = 1000;
const ROWS = 270;
const COLS = 160;
const BLACK = 20; // of 255
const LIT = 48; // something is in the bar
const CLEAR = 56; // the picture begins here
const AGREE = 0.012;
const TIMES = 3;
const ENOUGH = 180; // looks at a full frame, or at nothing but black: there will be no bars
const KEEP = 60; // files remembered
const STORE = 'lampac_player_bars';
const NEVER = 'lampac_player_bars_never';
const TOLD = 'lampac_player_bars_told';
const LATELY = 5000; // what played this long ago still says how the same film in another quality is shown
const SAME = 1.015; // two sizes nobody can tell apart
const FAR = 1.6; // between two stops so far apart a size of its own is possible (a phone held upright)
const NEAR = 1.09;
/** As big as the viewer can make it. */
export const MOST = 4;

/** The share of the frame, across and down, that is picture. */
export interface Part { w: number; h: number }
/** How bright every row and every column is (a few stray points aside), 0–255. */
export interface Light { rows: ArrayLike<number>; cols: ArrayLike<number> }

const WHOLE: Part = { w: 1, h: 1 };
// the browser of a TV reads its picture slowly or not at all, and its screen is as wide as the frame
const BLIND = typeof navigator !== 'undefined' && /tizen|web0s|webos|netcast/i.test(navigator.userAgent);

/** The whole frame with its bars; the picture without them; no black left on the screen. */
export type Stop = 'frame' | 'picture' | 'fill';
export interface Place { name: Stop; at: number }

/** Along one side: the share that is picture; 1 — no bars, 0 — this frame doesn't tell. */
export function shareOf(line: ArrayLike<number>): number {
  const n = line.length;
  let a = 0;
  let z = 0;
  while (a < n && line[a] <= BLACK) a++;
  if (a === n) return 0;
  while (line[n - 1 - z] <= BLACK) z++;
  const bar = Math.min(a, z);
  if (bar < 3) return 1;
  if (Math.abs(a - z) > n * AGREE || bar > n * 0.25) return 0;
  const clear = (from: number, dir: number) => Math.max(line[from], line[from + dir], line[from + 2 * dir]) >= CLEAR;
  return clear(a, 1) && clear(n - 1 - z, -1) ? 1 - (2 * bar) / n : 0;
}

/** Something shows where the bars were. */
export function alive(line: ArrayLike<number>, share: number): boolean {
  const n = line.length;
  const bar = Math.floor(((1 - share) / 2) * n) - 2;
  for (let i = 0; i < bar; i++) if (line[i] > LIT || line[n - 1 - i] > LIT) return true;
  return false;
}

/** The size that makes the picture touch the screen (`cover`: fill it); 0: a size of Lampa's own, left alone. */
export function sizeOf(mode: string, W: number, H: number, w: number, h: number, p: Part): number {
  if (!W || !H || !w || !h || (mode !== 'default' && mode !== 'cover')) return 0;
  const whole = Math.min(W / w, H / h);
  if (mode !== 'cover') return Math.min(W / (w * p.w), H / (h * p.h)) / whole;
  // the bars are measured a line short: a filled screen shows no thread of them
  const tight = (s: number) => (s < 1 ? s - 0.016 : 1);
  return Math.max(W / (w * tight(p.w)), H / (h * tight(p.h))) / whole;
}

/** Where a picture stops by itself, from small to big. `found`: what is picture; `kept`: the viewer has the bars back. */
export function stopsOf(W: number, H: number, w: number, h: number, found: Part, kept: boolean): Place[] {
  const out: Place[] = [{ name: 'frame', at: 1 }];
  const add = (name: Stop, at: number) => { if (at > out[out.length - 1].at * SAME) out.push({ name, at }); };
  add('picture', sizeOf('default', W, H, w, h, found));
  add('fill', sizeOf('cover', W, H, w, h, kept ? WHOLE : found));
  return out;
}

/** Where two fingers that let go at `at` (they began at `from`) leave the picture; null: right there. */
export function restOf(at: number, from: number, stops: Place[], free = true): Stop | null {
  const last = stops[stops.length - 1];
  if (free && at > last.at * NEAR) return null;
  let i = 0;
  while (i < stops.length - 1 && stops[i + 1].at <= at) i++;
  const up = stops[i + 1];
  if (free && up && up.at / stops[i].at > FAR && at > stops[i].at * NEAR && at < up.at / NEAR) return null;
  // the way the fingers went counts too: a short pinch is enough for the next stop
  const to = at * Math.sqrt(at / from);
  const off = (s: Place) => Math.abs(Math.log(to / s.at));
  return stops.reduce((a, b) => (off(b) < off(a) ? b : a)).name;
}

/** The sizes a remote's arrows go through: every 5 %, and the stops in their places. */
export function stepsOf(stops: Place[], most: number): number[] {
  const out = stops.map((s) => s.at);
  for (let i = 21; i <= most * 20 + 0.01; i++) if (!stops.some((s) => Math.abs(s.at - i / 20) < 0.025)) out.push(i / 20);
  return out.sort((a, b) => a - b);
}

/** A share of the screen the picture may be moved by: no further than its own edge. */
export function bound(by: number, share: number): number {
  const most = Math.max(0, (share - 1) / 2);
  return Math.max(-most, Math.min(most, by));
}

/** What the looks at one side add up to. */
class Side {
  share = 1;
  found = false;
  over = false;
  /** There were bars, and they came alive. */
  gone = false;
  private last = 0;
  private times = 0;
  private idle = 0;

  constructor(known?: number) {
    if (known === 1) this.over = this.gone = true;
    else if (known) { this.share = known; this.found = true; }
  }

  /** true: the share has changed. */
  look(line: ArrayLike<number>): boolean {
    if (this.over) return false;
    if (this.found) {
      if (!alive(line, this.share)) return false;
      this.share = 1;
      this.found = false;
      this.over = this.gone = true;
      return true;
    }
    const s = shareOf(line);
    if (s === 0 || s === 1) { if (++this.idle > ENOUGH) this.over = true; }
    if (s === 0) return false;
    if (Math.abs(s - this.last) <= AGREE) { this.last = Math.max(s, this.last); this.times++; } else { this.last = s; this.times = 1; }
    if (s === 1 || this.times < TIMES) return false;
    this.share = this.last;
    this.found = true;
    return true;
  }
}

/** The bars of this file: as always, back, or away although they stay everywhere else. */
type Keep = 0 | 1 | 2;
interface Film {
  v: any; key: string; hash: string; across: Side; down: Side; blind: boolean; asked: number; seen: number;
  keep: Keep;
  /** The viewer's own size (0: by Lampa's setting) and how far the picture is moved, in shares of the screen. */
  zoom: number; x: number; y: number;
}
let film: Film | null = null;
/** What was on the screen a moment ago: another quality of the same film has its proportions, and is shown the same way. */
let last = { ratio: 0, at: 0, hash: '', keep: 0 as Keep, zoom: 0, x: 0, y: 0 };
/** The remote is choosing a size. */
let choosing = false;
let settling = 0;
let told: ((zoom: number) => void) | null = null;

function keyOf(url: string): string {
  const m = /[0-9a-f]{40}/i.exec(url);
  return m ? m[0].toLowerCase() : String(Lampa.Utils.hash(url.split('?')[0]));
}

/** Of a file: its shares of picture across and down (0: not known), Keep, the size chosen with a remote. */
function saved(): Record<string, number[]> {
  const v = Lampa.Storage.get(STORE, '{}');
  return v && typeof v === 'object' ? v : {};
}

function remember(f: Film, zoom = (saved()[f.key] || [])[3] || 0) {
  const all = saved();
  delete all[f.key];
  const share = (s: Side) => (s.found ? s.share : s.gone ? 1 : 0);
  const a = [share(f.across), share(f.down), f.keep, zoom];
  if (a.some(Boolean)) all[f.key] = a;
  Object.keys(all).slice(0, -KEEP).forEach((k) => { delete all[k]; });
  Lampa.Storage.set(STORE, all);
}

const never = () => !!Lampa.Storage.get(NEVER, false);
const kept = (keep: number) => keep === 1 || (keep !== 2 && never());
const foundIn = (f: Film): Part => ({ w: f.across.share, h: f.down.share });
const partNow = (f: Film): Part => (kept(f.keep) ? WHOLE : foundIn(f));

/** Before a picture of this link is seen: what is known of it, or of the same film a moment ago. */
function guess(url: string, w = 0, h = 0): Part {
  const k = saved()[keyOf(url)];
  if (k && (k[0] || k[1])) return { w: k[0] || 1, h: k[1] || 1 };
  if (!last.ratio || !w || !h || Date.now() - last.at > LATELY) return WHOLE;
  const r = w / h / last.ratio;
  return r < 0.97 && r > 0.5 ? { w: 1, h: r } : r > 1.03 && r < 2 ? { w: 1 / r, h: 1 } : WHOLE;
}

/** ...and how the viewer wants it. */
function wish(key: string, hash: string): { keep: Keep; zoom: number; x: number; y: number } {
  const k = saved()[key] || [];
  const same = !!hash && last.hash === hash && Date.now() - last.at < LATELY;
  return {
    keep: (k[2] || (same ? last.keep : 0)) as Keep,
    zoom: k[3] || (same ? last.zoom : 0), x: same ? last.x : 0, y: same ? last.y : 0,
  };
}

/** For the app, which opens a link before the page sees its picture. */
export function openWith(url: string, w = 0, h = 0) {
  const u = wish(keyOf(url), playing().hash);
  return { part: kept(u.keep) ? WHOLE : guess(url, w, h), zoom: { z: u.zoom, x: u.x, y: u.y } };
}

const mode = () => String(Lampa.Storage.get('player_size', 'default') || 'default');

/** The link and the play (the same one in any quality). */
function playing(): { url: string; hash: string } {
  try {
    const d = Lampa.Player.playdata() || {};
    return { url: String(d.url_orig || d.url || ''), hash: String((d.timeline && d.timeline.hash) || '') };
  } catch (e) { return { url: '', hash: '' }; }
}

// an older browser has no `scale` and `translate` of their own: ours go in front of what Lampa writes in `transform`
const OWN = typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('scale', '1') && CSS.supports('translate', '1px');

function put(v: HTMLVideoElement & { __lpxMade?: string; __lpxLampa?: string }, k: number, x: number, y: number, ms: number) {
  const plain = k > 0.995 && k < 1.005 && !x && !y;
  const how = ms + 'ms cubic-bezier(0.2, 0, 0, 1)';
  if (OWN) {
    v.style.transition = ms ? 'scale ' + how + ', translate ' + how : '';
    v.style.scale = plain ? '' : k.toFixed(4);
    v.style.translate = x || y ? x.toFixed(1) + 'px ' + y.toFixed(1) + 'px' : '';
    return;
  }
  if (v.style.transform !== v.__lpxMade) v.__lpxLampa = v.style.transform;
  const lampa = v.__lpxLampa || '';
  v.style.transition = ms ? 'transform ' + how : '';
  v.style.transform = plain ? lampa
    : 'translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px) scale(' + k.toFixed(4) + ')' + (/^scale/.test(lampa) ? ' ' + lampa : '');
  v.__lpxMade = v.style.transform;
}

function apply(ms = 0) {
  const f = film;
  if (!f) return;
  const { v } = f;
  const p = partNow(f);
  if (nativePart(v, p, ms > 0)) nativeView(v, f.zoom, f.x, f.y, ms);
  else if (v instanceof HTMLVideoElement) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const m = mode();
    const at = f.zoom || sizeOf(m, W, H, v.videoWidth, v.videoHeight, p);
    // what Lampa has made of it already, with its two digits
    const by = m === 'cover' ? +sizeOf(m, W, H, v.videoWidth, v.videoHeight, WHOLE).toFixed(2) : 1;
    put(v, at ? at / by : 1, f.x * W, f.y * H, ms);
  }
  if (told) told(f.zoom);
}

/** What plays now; anew for another video, another link in the same one or another episode of the same release. */
function current(): Film | null {
  let v: any = null;
  try { v = Lampa.Player.opened() ? Lampa.PlayerVideo.video() : null; } catch (e) { /* no player yet */ }
  if (!v || !v.videoWidth) return null;
  const { url, hash } = playing();
  const key = url ? keyOf(url) : '';
  if (film && film.v === v && film.key === key && film.hash === hash) return film;
  const known = saved()[key] || [];
  const p = guess(url, v.videoWidth, v.videoHeight);
  clearTimeout(settling);
  // a guess by the same film's shape is only a found bar still to be proved wrong
  film = {
    v, key, hash, across: new Side(known[0] || (p.w < 1 ? p.w : undefined)), down: new Side(known[1] || (p.h < 1 ? p.h : undefined)),
    blind: false, asked: 0, seen: 0, ...wish(key, hash),
  };
  apply();
  return film;
}

// ------------------------------------------------------------------ the viewer's own size

export interface View {
  /** The size now, and the stops. */
  at: number; x: number; y: number; stops: Place[];
  /** It can be any size (not in the app before 1.0.9 and not in the players of some TVs: only the stops there). */
  free: boolean;
  /** The file has bars. */
  bars: boolean;
}

export function view(): View | null {
  const f = current();
  if (!f) return null;
  const { v } = f;
  const g = [window.innerWidth, window.innerHeight, v.videoWidth, v.videoHeight] as const;
  const m = mode();
  return {
    at: f.zoom || sizeOf(m, ...g, partNow(f)) || ({ s115: 1.15, s130: 1.34 } as Record<string, number>)[m] || 1,
    x: f.x, y: f.y, stops: stopsOf(...g, foundIn(f), kept(f.keep)),
    free: nativeZooms(v) || v instanceof HTMLVideoElement, bars: f.across.found || f.down.found,
  };
}

let ours = false;
/** Lampa's own size under ours. */
function lampaSize(m: string) {
  if (mode() === m) return;
  ours = true;
  try { Lampa.PlayerPanel.listener.send('size', { size: m }); } finally { ours = false; }
}

/** The picture at this size, moved by these shares of the screen (0: in the middle). */
export function setView(at: number, x = 0, y = 0, ms = 0) {
  const f = current();
  if (!f) return;
  clearTimeout(settling);
  const m = mode();
  if (m !== 'default' && m !== 'cover') lampaSize('default'); // stretched: its own proportions first
  const W = window.innerWidth;
  const H = window.innerHeight;
  const { videoWidth: w, videoHeight: h } = f.v;
  const whole = Math.min(W / w, H / h) * at;
  const p = foundIn(f);
  f.zoom = at;
  f.x = bound(x, (w * p.w * whole) / W);
  f.y = bound(y, (h * p.h * whole) / H);
  apply(ms);
}

/** The picture goes to `at`, where it is as big as Lampa's setting makes it: the viewer's own size ends there. */
function glide(f: Film, at: number, ms: number, there: () => void) {
  const free = !!at && !!ms && !!view()?.free;
  const end = () => {
    if (film !== f) return;
    f.zoom = f.x = f.y = 0;
    there();
    remember(f, 0);
    apply(free || !ms ? 0 : 300);
  };
  if (!free) { end(); return; }
  setView(at, 0, 0, ms);
  settling = window.setTimeout(end, ms + 20);
}

/** To a stop: there the bars are back or away. */
export function goTo(stop: Stop, ms = 260) {
  const f = current();
  const now = view();
  const to = now && now.stops.find((s) => s.name === stop);
  if (!f || !now || !to) return;
  glide(f, to.at, ms, () => {
    if (stop === 'frame' && now.bars) f.keep = 1;
    if (stop === 'picture') f.keep = never() ? 2 : 0;
    lampaSize(stop === 'fill' ? 'cover' : 'default');
  });
}

/** The viewer's own size goes: as big as the setting says. */
export function unzoom(ms = 260) {
  const f = current();
  if (f) glide(f, sizeOf(mode(), window.innerWidth, window.innerHeight, f.v.videoWidth, f.v.videoHeight, partNow(f)), ms, () => undefined);
}

/** A remote's choice: looked at while it is made, then kept for the file (`at`), or as it was. */
let wasMode = '';
let quick = 0;
function chosen() {
  choosing = false;
  clearInterval(quick);
}
export const choose = {
  begin() {
    chosen();
    choosing = true;
    wasMode = mode();
    if (!BLIND) quick = window.setInterval(tick, 300); // the arrows are quick: the stop where the black ends has to be there
    return view();
  },
  keep() {
    chosen();
    const f = current();
    const now = view();
    if (!f || !now) return;
    const stop = now.stops.find((s) => Math.abs(s.at - now.at) < 0.005);
    if (stop) goTo(stop.name, 0); else remember(f, f.zoom);
  },
  drop(was: View, own: boolean) {
    chosen();
    const f = current();
    if (!f) return;
    if (own) setView(was.at, was.x, was.y, 200);
    else glide(f, was.at, wasMode === mode() ? 200 : 0, () => lampaSize(wasMode));
  },
};

/** Called with the viewer's own size (0: none) whenever it may have changed. */
export function watchView(fn: (zoom: number) => void): () => void {
  told = fn;
  if (film) fn(film.zoom);
  return () => { if (told === fn) told = null; };
}

export type Bars = 'cut' | 'here' | 'never';

/** What is done with the bars; null: this file has none, and there is nothing to choose. */
export function barsNow(): Bars | null {
  const f = current();
  if (!f) return null;
  if (f.keep === 1) return 'here';
  if (never() && f.keep !== 2) return 'never';
  return f.across.found || f.down.found ? 'cut' : null;
}

export function setBars(to: Bars) {
  const f = current();
  Lampa.Storage.set(NEVER, to === 'never');
  if (!f) return;
  f.keep = to === 'here' ? 1 : 0;
  f.zoom = f.x = f.y = 0;
  remember(f, 0);
  apply(400);
}

let board: CanvasRenderingContext2D | null = null;

/** The fourth brightest point of each row and column: three stray ones are noise. */
function lightOf(px: Uint8ClampedArray): Light {
  const top = (n: number, m: number, at: (i: number, j: number) => number) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const best = [0, 0, 0, 0];
      for (let j = 0; j < m; j++) {
        const o = at(i, j) * 4;
        const x = Math.max(px[o], px[o + 1], px[o + 2]);
        if (x > best[3]) { best[3] = x; best.sort((a, b) => b - a); }
      }
      out[i] = best[3];
    }
    return out;
  };
  return { rows: top(ROWS, COLS, (i, j) => i * COLS + j), cols: top(COLS, ROWS, (i, j) => j * COLS + i) };
}

function read(v: any, done: (l: Light) => void) {
  if (nativePeek(v, done)) return;
  if (!(v instanceof HTMLVideoElement)) return;
  if (!board) {
    const c = document.createElement('canvas');
    c.width = COLS;
    c.height = ROWS;
    board = c.getContext('2d');
  }
  if (!board) return;
  board.drawImage(v, 0, 0, COLS, ROWS);
  done(lightOf(board.getImageData(0, 0, COLS, ROWS).data));
}

/** Bars on this side matter here: the screen has room for more across, or down. */
function wanted(v: any): { across: boolean; down: boolean } {
  const m = mode();
  if (m === 'cover' || choosing) return { across: true, down: true };
  const r = window.innerWidth / window.innerHeight / (v.videoWidth / v.videoHeight);
  return { across: m === 'default' && r < 0.98, down: m === 'default' && r > 1.02 };
}

function tick() {
  const f = current();
  if (!f) return;
  const { v } = f;
  last = { ratio: (v.videoWidth * f.across.share) / (v.videoHeight * f.down.share), at: Date.now(), hash: f.hash, keep: f.keep, zoom: f.zoom, x: f.x, y: f.y };
  if (kept(f.keep) && !choosing) return;
  const need = wanted(v);
  if (f.blind || document.hidden || v.paused || v.seeking || v.readyState < 2) return;
  if (!(need.across && !f.across.over) && !(need.down && !f.down.over)) return;
  f.asked++;
  try {
    read(v, (l) => {
      if (film !== f) return;
      f.seen++;
      const a = need.across && f.across.look(l.cols);
      const d = need.down && f.down.look(l.rows);
      if (!a && !d) return;
      apply(400);
      remember(f);
      if ((f.across.found || f.down.found) && !kept(f.keep)) tell();
    });
  } catch (e) { f.blind = true; } // another site's video: the page may not look at it
}

/** The first time the bars go by themselves: how to have them back. */
function tell() {
  if (isTv() || !('ontouchstart' in window) || Lampa.Storage.get(TOLD, false)) return;
  Lampa.Storage.set(TOLD, true);
  notify(T('Чёрные полосы убраны. Сведите пальцы, чтобы вернуть'), true);
}

// i18n-off: figures for a developer, in Russian only
/** For the developer statistics: the picture's own size, or that it can't be looked at here. */
export function barsNote(): string {
  const f = film;
  if (!f) return '';
  if (f.blind || (f.asked > 5 && !f.seen)) return 'полосы проверить не удалось';
  const { share: w } = f.across;
  const { share: h } = f.down;
  return w < 1 || h < 1 ? 'картинка ' + Math.round(f.v.videoWidth * w) + '×' + Math.round(f.v.videoHeight * h) : '';
}
// i18n-on

export function initBars() {
  // Lampa writes its own `transform` right after it has told of these
  const late = () => { if (!OWN) setTimeout(() => { if (film) apply(); }, 0); };
  const now = () => { if (current()) { apply(); late(); } };
  Lampa.PlayerVideo.listener.follow('loadeddata', now);
  Lampa.PlayerPanel.listener.follow('size', () => {
    if (ours) return;
    const f = film;
    if (f) { clearTimeout(settling); f.zoom = f.x = f.y = 0; if ((saved()[f.key] || [])[3]) remember(f, 0); }
    setTimeout(now, 0);
  });
  let wide = window.innerWidth > window.innerHeight;
  window.addEventListener('resize', () => {
    const turned = wide !== window.innerWidth > window.innerHeight;
    wide = window.innerWidth > window.innerHeight;
    if (film && film.zoom && turned) { clearTimeout(settling); film.zoom = film.x = film.y = 0; }
    if (film && film.zoom) { setView(film.zoom, film.x, film.y); late(); } else now();
  });
  Lampa.Player.listener.follow('destroy', () => { film = null; chosen(); last = { ...last, ratio: 0, at: 0 }; });
  if (!BLIND) setInterval(tick, EVERY);
}
