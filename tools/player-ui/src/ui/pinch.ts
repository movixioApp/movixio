// Two fingers on the picture make it bigger and smaller; one finger moves a picture that is bigger than the screen.
// The picture follows the fingers; let go, it comes to rest at the nearest stop (lampa/bars.ts), or stays as it is.
// It can only follow where the video can have any size (View.free); elsewhere the fingers still choose a stop.

import { goTo, MOST, restOf, setView, view, type Stop, type View } from '../lampa/bars';

/** A finger that went less than this has tapped. */
const SLOP = 9;
/** Smaller than the whole frame: it gives way a little and comes back. */
const GIVE = 0.35;

interface Point { x: number; y: number }

export interface PinchEnd {
  /** Two fingers are down: what the picture would be if they let go now. */
  shows(at: number, stop: Stop | null, v: View): void;
  began(): void;
  ended(): void;
}

export class Pinch {
  /** These fingers have sized or moved the picture: their going up is no tap. */
  busy = false;
  private fingers = new Map<number, Point>();
  private two: { d: number; x: number; y: number; v: View } | null = null;
  private one: { x: number; y: number; v: View } | null = null;
  private at = 1;
  private frame = 0;
  private next: (() => void) | null = null;

  constructor(private to: PinchEnd) {}

  /** One move of the picture for a frame, however often the fingers report. */
  private soon(fn: () => void) {
    this.next = fn;
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.flush(); });
  }

  private flush() {
    const fn = this.next;
    this.next = null;
    if (fn) fn();
  }

  down(id: number, x: number, y: number) {
    if (!this.fingers.size) this.busy = false;
    if (this.fingers.size > 1) return;
    this.fingers.set(id, { x, y });
    const v = view();
    this.one = null;
    if (!v) return;
    if (this.fingers.size === 1) {
      if (v.free && v.at > v.stops[v.stops.length - 1].at * 1.01) this.one = { x, y, v };
      return;
    }
    const [a, b] = Array.from(this.fingers.values());
    this.two = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v };
    this.at = v.at;
    this.busy = true;
    this.to.began();
  }

  move(id: number, x: number, y: number) {
    const p = this.fingers.get(id);
    if (!p) return;
    p.x = x;
    p.y = y;
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (this.two) {
      const { d, x: x0, y: y0, v } = this.two;
      const [a, b] = Array.from(this.fingers.values());
      const raw = (v.at * Math.hypot(a.x - b.x, a.y - b.y)) / d;
      const last = v.stops[v.stops.length - 1].at;
      const most = v.free ? Math.max(MOST, last) : last;
      const at = Math.min(most, raw < 1 ? 1 - (1 - raw) * GIVE : raw);
      this.at = at;
      this.to.shows(at, restOf(at, v.at, v.stops, v.free), v);
      if (!v.free) return;
      // the point of the picture that was between the fingers stays between them
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const nx = (cx - W / 2 - ((x0 - W / 2 - v.x * W) / v.at) * at) / W;
      const ny = (cy - H / 2 - ((y0 - H / 2 - v.y * H) / v.at) * at) / H;
      this.soon(() => setView(at, nx, ny));
      return;
    }
    const o = this.one;
    if (!o || (!this.busy && Math.hypot(x - o.x, y - o.y) < SLOP)) return;
    this.busy = true;
    this.soon(() => setView(o.v.at, o.v.x + (x - o.x) / W, o.v.y + (y - o.y) / H));
  }

  up(id: number) {
    if (!this.fingers.delete(id)) return;
    this.one = null;
    if (!this.two) { this.flush(); return; }
    const { v } = this.two;
    this.two = null;
    this.flush();
    const stop = restOf(this.at, v.at, v.stops, v.free);
    if (stop) goTo(stop);
    this.to.ended();
  }

  /** The fingers belong to something else now. */
  drop() {
    Array.from(this.fingers.keys()).forEach((id) => this.up(id));
  }
}
