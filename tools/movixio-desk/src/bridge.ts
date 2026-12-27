// What movixio-ui (src/movixio-ui.js «the desk look») offers the bundle on a computer: window.mxu_desk.
// Lampa's pages, its keys and its data stay movixio-ui's; the bundle draws over them and asks through this.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

export interface Card {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string;
  backdrop_path?: string;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  media_type?: string;
  [key: string]: unknown;
}

export interface Slide {
  title: string;
  badge: string;
  meta: string;
  backdrop: string;
  poster: string;
  /** The title in its own letters (TMDB's logo in our language): its path, its width over its height. */
  logo?: { p: string; r: number } | null;
  card: Card;
  tv?: { meta: string; chips: string[]; descr: string };
}

export interface LogoArt {
  src: string;
  /** black letters: shown white */
  white: boolean;
}

export interface Page {
  component: string;
  section: string;
  full: boolean;
}

export interface Hover {
  el: HTMLElement;
  card: Card;
}

export interface Settings {
  glass: boolean;
  motion: 'full' | 'soft' | 'off' | string;
  preview: string;
}

export interface Profile {
  has: boolean;
  signed?: boolean;
  letter: string;
  name: string;
  sub: string;
}

/** A section of Lampa's menu the top bar has no place for (the «Ещё» menu). */
export interface Section {
  key: string;
  action: string;
  title: string;
  icon: string;
  group: 'watch' | 'find' | 'mine' | 'service' | string;
}

export interface Notices {
  has: boolean;
  unread: boolean;
}

/** A catalogue's filters (movixio-ui turns them into TMDB's discover). */
export interface Cat {
  s: 'movie' | 'tv' | 'cartoon';
  t?: 'movie' | 'tv';
  g?: number[];
  y?: string;
  c?: string;
  r?: string;
  o?: 'pop' | 'rate' | 'new';
}

/** A page's head: its name, a catalogue's filters. */
export interface Head {
  title: string;
  cat: Cat | null;
  component: string;
  /** a page to go back to (Lampa's history) */
  back?: boolean;
}

export type Rating = '' | 'like' | 'dislike';

export interface Bridge {
  version: number;
  assets: string;
  on(type: string, fn: (data: any) => void): () => void;
  page(): Page;
  heroHost(): HTMLElement | null;
  hover(): Hover | null;
  hero(done: (slides: Slide[]) => void): void;
  image(path: string, size: string): string;
  backdrop(path: string, share?: number): string;
  /** A title's logo: its size in the hero's units; the picture (null: the name instead), at once when it is here already. */
  logo?(logo: { p: string; r: number }, done: (art: LogoArt | null) => void): { w: number; h: number };
  /** The logo of the title that comes next: fetched when the line is free. */
  logoAhead?(slide: Slide): void;
  meta(card: Card): string;
  playLabel(card: Card): string;
  isBooked(card: Card): boolean;
  book(card: Card): boolean;
  /** The person's mark on a title: «Нравится», «Не моё» or none. */
  rating(card: Card): Rating;
  /** Sets the mark (the same one again takes it off); the mark now. */
  rate(card: Card, k: Rating): Rating;
  open(card: Card): void;
  play(card: Card): void;
  trailer(card: Card): void;
  hasTogether(): boolean;
  /** With a title: it plays and the room is offered at once; without: the rooms. */
  together(card?: Card): void;
  go(key: string): void;
  profile(): Profile;
  openProfile(): void;
  login?(): void;
  openAccount?(): void;
  sections?(): Section[];
  openSection?(key: string): void;
  notices?(): Notices;
  openNotices?(): void;
  /** A popover takes the keys; the function returned gives them back. */
  keys?(box: HTMLElement, back: () => void, trigger?: HTMLElement | null): () => void;
  head?(): Head | null;
  headHost?(): HTMLElement | null;
  catalog?(cat: Cat): void;
  back?(): void;
  settings(): Settings;
  scrollY(): number;
  keyboard(): boolean;
  reducedMotion(): boolean;
  focus(el: HTMLElement): void;
}

export const bridge = (): Bridge => (window as any).mxu_desk as Bridge;

/** A value movixio-ui pushes (an event) with its getter: the same object back while its content is the same (React
 *  wants a stable snapshot), an element by identity. */
export function useBridgeValue<T>(type: string, get: () => T): T {
  const cache = useRef<{ v: T; k: string } | null>(null);
  const snap = () => {
    const v = get();
    const k = v && typeof v === 'object' && !(v instanceof Node) ? JSON.stringify(v) : '';
    const c = cache.current;
    if (c && (k ? c.k === k : c.v === v)) return c.v;
    cache.current = { v, k };
    return v;
  };
  return useSyncExternalStore((notify) => bridge().on(type, notify), snap, snap);
}

export function useEvent<T>(type: string, fn: (data: T) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => bridge().on(type, (d: T) => ref.current(d)), [type]);
}

/** The motion the person chose (settings) and the system's reduced motion: full, soft (fades, no travel) or off. */
export function useMotionLevel(): 'full' | 'soft' | 'off' {
  const [level, setLevel] = useState(() => levelNow());
  useEvent('settings', () => setLevel(levelNow()));
  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (!mq) return;
    const on = () => setLevel(levelNow());
    mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on);
    return () => (mq.removeEventListener ? mq.removeEventListener('change', on) : mq.removeListener(on));
  }, []);
  return level;
}

function levelNow(): 'full' | 'soft' | 'off' {
  const m = bridge().settings().motion;
  if (m === 'off') return 'off';
  if (m === 'soft' || bridge().reducedMotion()) return 'soft';
  return 'full';
}

/** Lampa's keys press our element with a native «hover:enter»; the mouse clicks it (and Lampa may turn the click into
 *  a «hover:enter» too, a moment later): one action either way. The hold ends some time after the action, not after the
 *  press: on a slow computer the settings took longer to open than the hold, and Lampa's echo of the same click closed
 *  them and opened them again, or shut the menu it had just opened. */
export function useActivate<T extends HTMLElement>(fn: (el: T) => void) {
  const ref = useRef<T | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let held = false;
    const run = (e: Event) => {
      if (e.type === 'click') {
        e.preventDefault();
        e.stopPropagation();
      }
      if (held) return;
      held = true;
      try {
        fnRef.current(el);
      } finally {
        setTimeout(() => { held = false; }, 400);
      }
    };
    el.addEventListener('hover:enter', run);
    el.addEventListener('click', run);
    return () => {
      el.removeEventListener('hover:enter', run);
      el.removeEventListener('click', run);
    };
  }, []);
  return ref;
}

/** State classes put on the element itself, not through React's className: Lampa marks the item the keys are on with
 *  its own «focus» class, and a className React rewrites would take it away (the keys would lose their place). */
export function useClasses<T extends HTMLElement>(ref: RefObject<T | null>, map: Record<string, boolean | undefined>) {
  const names = Object.keys(map);
  const key = names.map((k) => (map[k] ? k : '-')).join(' ');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    for (const k of names) el.classList.toggle(k, !!map[k]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export const titleOf = (c: Card) => String(c.title || c.name || c.original_title || c.original_name || '');
