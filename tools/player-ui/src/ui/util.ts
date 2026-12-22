import { useSyncExternalStore } from 'react';
import { store, type Snapshot } from '../lampa/bridge';

export function useSnapshot(): Snapshot {
  return useSyncExternalStore(store.subscribe, store.get);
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
