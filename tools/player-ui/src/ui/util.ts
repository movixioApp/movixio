import { useRef, useSyncExternalStore } from 'react';
import { store, type Snapshot } from '../lampa/bridge';

/** How often the time alone redraws the controls: with every report of the video, once a second, or (they are out of
 *  sight) now and then. A TV box is busy enough with the video itself. */
export type Pace = 'all' | 'second' | 'rare';
const RARE_S = 5;
/** So close to the end the next episode's countdown needs every report. */
const END_S = 25;

function sameButTime(a: Snapshot, b: Snapshot): boolean {
  for (const k in b) {
    if (k !== 'time' && k !== 'buffered' && a[k as keyof Snapshot] !== b[k as keyof Snapshot]) return false;
  }
  return true;
}

function skips(pace: Pace, a: Snapshot, b: Snapshot): boolean {
  if (pace === 'all' || a === b || (b.duration > 0 && b.duration - b.time < END_S)) return false;
  if (pace === 'second' ? Math.floor(a.time) !== Math.floor(b.time) : Math.abs(a.time - b.time) >= RARE_S) return false;
  return sameButTime(a, b);
}

/** The player's state; `pace` (a ref, read at every change) says how closely the time is followed. */
export function useSnapshot(pace: { current: Pace }): Snapshot {
  const shown = useRef(store.get());
  return useSyncExternalStore(store.subscribe, () => {
    const s = store.get();
    if (!skips(pace.current, shown.current, s)) shown.current = s;
    return shown.current;
  });
}

export function cls(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

function pad(n: number) {
  return n < 10 ? '0' + n : String(n);
}

/** 01:52:30 when the video is an hour or longer, 52:30 otherwise. */
export function clock(sec: number, hours: boolean): string {
  const s = Math.max(0, Math.floor(isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600);
  const body = pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  return hours || h > 0 ? pad(h) + ':' + body : body;
}

export const MINUS = '−';
