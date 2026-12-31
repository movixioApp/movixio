// Black bars that lie in the file. A 4K film is nearly always a 3840×2160 frame with the wide picture inside; a phone's
// screen is wide too, so the frame fits by its height and the picture floats small in the middle, black all round. Here
// the bars are found in the picture itself, once a second, and the video grows until the picture, not the frame, touches
// the screen. Bars that come alive (IMAX scenes, subtitles drawn into them) give the whole frame back, for good.
//
// Only equal bars on both sides count, seen three times, with a clear edge: a dark scene is no bar.

import { nativePart, nativePeek } from './video';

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

/** The share of the frame, across and down, that is picture. */
export interface Part { w: number; h: number }
/** How bright every row and every column is (a few stray points aside), 0–255. */
export interface Light { rows: ArrayLike<number>; cols: ArrayLike<number> }

const WHOLE: Part = { w: 1, h: 1 };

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

/** How much more than Lampa's own size makes the picture touch the screen (`cover`: fill it). */
export function growth(mode: string, W: number, H: number, w: number, h: number, p: Part): number {
  if (!W || !H || !w || !h || (mode !== 'default' && mode !== 'cover')) return 1;
  if (mode !== 'cover') return Math.min(W / (w * p.w), H / (h * p.h)) / Math.min(W / w, H / h);
  // the bars are measured a line short: a filled screen shows no thread of them
  const tight = (s: number) => (s < 1 ? s - 0.016 : 1);
  return Math.max(W / (w * tight(p.w)), H / (h * tight(p.h))) / Math.max(W / w, H / h);
}

/** What the looks at one side add up to. */
class Side {
  share = 1;
  found = false;
  over = false;
  private last = 0;
  private times = 0;
  private idle = 0;

  constructor(known?: number) {
    if (known === 1) this.over = true;
    else if (known) { this.share = known; this.found = true; }
  }

  /** true: the share has changed. */
  look(line: ArrayLike<number>): boolean {
    if (this.over) return false;
    if (this.found) {
      if (!alive(line, this.share)) return false;
      this.share = 1;
      this.found = false;
      this.over = true;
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

let film: { v: any; key: string; across: Side; down: Side; blind: boolean; asked: number; seen: number } | null = null;
/** The picture's own proportions a moment ago: another quality of the same film has them too. */
let shape = { ratio: 0, at: 0 };

function keyOf(url: string): string {
  const m = /[0-9a-f]{40}/i.exec(url);
  return m ? m[0].toLowerCase() : String(Lampa.Utils.hash(url.split('?')[0]));
}

function saved(): Record<string, [number, number]> {
  const v = Lampa.Storage.get(STORE, '{}');
  return v && typeof v === 'object' ? v : {};
}

function keep(key: string, p: Part) {
  const all = saved();
  delete all[key];
  all[key] = [p.w, p.h];
  Object.keys(all).slice(0, -KEEP).forEach((k) => { delete all[k]; });
  Lampa.Storage.set(STORE, all);
}

/** Before a picture of this link is seen: what is known of it, or of the same film a moment ago. */
export function partOf(url: string, w = 0, h = 0): Part {
  const k = saved()[keyOf(url)];
  if (k) return { w: k[0], h: k[1] };
  if (!shape.ratio || !w || !h || Date.now() - shape.at > 5000) return WHOLE;
  const r = w / h / shape.ratio;
  return r < 0.97 && r > 0.5 ? { w: 1, h: r } : r > 1.03 && r < 2 ? { w: 1 / r, h: 1 } : WHOLE;
}

const mode = () => String(Lampa.Storage.get('player_size', 'default') || 'default');

function urlOf(): string {
  try {
    const d = Lampa.Player.playdata() || {};
    return String(d.url_orig || d.url || '');
  } catch (e) { return ''; }
}

function apply(smooth = false) {
  const f = film;
  if (!f) return;
  const { v } = f;
  const p = { w: f.across.share, h: f.down.share };
  if (nativePart(v, p, smooth)) return;
  const k = growth(mode(), window.innerWidth, window.innerHeight, v.videoWidth, v.videoHeight, p);
  // its own property: Lampa's sizes live in `transform`
  v.style.transition = smooth ? 'scale 0.4s cubic-bezier(0.2, 0, 0, 1)' : '';
  v.style.scale = k > 1.005 ? k.toFixed(4) : '';
}

/** What plays now; anew for another video or another link in the same one. */
function current(): typeof film {
  let v: any = null;
  try { v = Lampa.Player.opened() ? Lampa.PlayerVideo.video() : null; } catch (e) { /* no player yet */ }
  if (!v || !v.videoWidth) return null;
  const url = urlOf();
  const key = url ? keyOf(url) : '';
  if (film && film.v === v && film.key === key) return film;
  const known = saved()[key];
  const p = partOf(url, v.videoWidth, v.videoHeight);
  // a guess by the same film's shape is only a found bar still to be proved wrong
  film = { v, key, across: new Side(known ? known[0] : p.w < 1 ? p.w : undefined), down: new Side(known ? known[1] : p.h < 1 ? p.h : undefined), blind: false, asked: 0, seen: 0 };
  apply();
  return film;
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
  if (m === 'cover') return { across: true, down: true };
  const r = window.innerWidth / window.innerHeight / (v.videoWidth / v.videoHeight);
  return { across: m === 'default' && r < 0.98, down: m === 'default' && r > 1.02 };
}

function tick() {
  const f = current();
  if (!f) return;
  const { v } = f;
  shape = { ratio: (v.videoWidth * f.across.share) / (v.videoHeight * f.down.share), at: Date.now() };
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
      apply(true);
      keep(f.key, { w: f.across.share, h: f.down.share });
    });
  } catch (e) { f.blind = true; } // another site's video: the page may not look at it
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
  // the browser of a TV reads its picture slowly or not at all, and its screen is as wide as the frame
  if (/tizen|web0s|webos|netcast/i.test(navigator.userAgent)) return;
  const now = () => { if (current()) apply(); };
  Lampa.PlayerVideo.listener.follow('loadeddata', now);
  Lampa.PlayerPanel.listener.follow('size', () => setTimeout(now, 0));
  window.addEventListener('resize', now);
  Lampa.Player.listener.follow('destroy', () => { film = null; shape = { ratio: 0, at: 0 }; });
  setInterval(tick, EVERY);
}
