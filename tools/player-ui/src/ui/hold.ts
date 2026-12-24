// A held arrow on a TV's remote: a mark runs along the bar from where the video is, the video itself goes there once
// the key is let go (App.tsx starts and ends it, Timeline.tsx draws it frame by frame without a React render).

export interface Hold {
  dir: 1 | -1;
  /** performance.now() at the start. */
  began: number;
  from: number;
  /** Where the mark is now: what is drawn is what letting go picks. */
  at: number;
}

/** Slow enough at first to land on a scene, twice as fast every DOUBLE_MS, up to the whole length in 2.5 s. */
const START = 60;
const DOUBLE_MS = 350;
const TOP = 0.4;
/** A held key never runs into the end: that would finish the episode and open the next one. */
const END_GAP = 10;

/** The seconds a mark has run after `ms`. */
export function run(ms: number, duration: number): number {
  const top = Math.max(START, duration * TOP);
  const k = Math.LN2 / DOUBLE_MS;
  const ramp = Math.log(top / START) / k;
  const t = Math.max(0, ms);
  const sum = (x: number) => (START / 1000 / k) * (Math.exp(k * x) - 1);
  return t <= ramp ? sum(t) : sum(ramp) + (top * (t - ramp)) / 1000;
}

export function holdAt(h: Hold, duration: number, now: number): number {
  const to = h.from + h.dir * run(now - h.began, duration);
  return h.dir < 0 ? Math.max(0, to) : Math.min(Math.max(h.from, duration - END_GAP), to);
}
