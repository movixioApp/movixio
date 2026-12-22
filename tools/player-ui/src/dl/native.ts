// The MovixioBot app's downloads engine, as the page sees it: window.MovixioNative (an Android JavascriptInterface,
// strings in and out) and window.MovixioNative_event(e), which the app calls with progress and changes.
//
// The app does the heavy part natively (it goes on with the screen off and the app closed): it asks the server
// (/dl/api, tools/abr/dl.py) to prepare a phone-sized MP4, downloads it with resumable ranges, keeps the posters,
// stills and descriptions next to it, and serves the files back to this page under /__mx/ (same origin, so the
// Lampa player plays them like any link).

import { useSyncExternalStore } from 'react';

export type Quality = 'src' | 'max' | 'opt' | 'min';

export type DlStateName = 'queued' | 'server' | 'downloading' | 'paused' | 'done' | 'error' | 'wifi' | 'space';

export interface DlItem {
  id: string;
  key: string;          // content: tv:1399:s1e2 / movie:550
  group: string;        // tv:1399
  kind: 'episode' | 'movie';
  quality: Quality;
  title: string;        // the film or series
  name?: string;        // the episode
  season?: number;
  episode?: number;
  voice?: string;
  hash?: string;        // Lampa timeline hash: the watched progress is the same as online
  state: DlStateName;
  progress: number;     // 0..1 of the download itself (with `stream`: of the whole file, taken while it is made)
  stream?: boolean;     // the app takes the file while the server makes it (no server share before the download)
  direct?: boolean;     // the app takes a torrent's file itself, as it is (no server copy)
  server?: { state: string; progress: number; eta?: number | null; mode?: string | null } | null;
  bytes: number;
  total: number;
  speed: number;        // bytes/s while downloading
  error?: string;
  added: number;
  doneAt?: number;
  size?: number;
  file?: string;        // /__mx/file/<id>.mp4 once done
  still?: string;       // local /__mx/img/... once cached, else the remote link
  runtime?: number;     // minutes
  overview?: string;
  airDate?: string;
  duration?: number;    // seconds, from the server
  subtitles?: { label: string; url: string }[];
}

export interface DlSeason {
  name?: string;
  overview?: string;
  poster?: string;
  count?: number;
}

export interface DlGroup {
  group: string;
  card: any;            // the Lampa card (trimmed): id, title/name, original_*, overview, dates, genres, vote
  poster?: string;
  backdrop?: string;
  logo?: string;
  seasons?: Record<string, DlSeason>;
}

export interface DlSettings {
  quality: Quality | '';
  wifiOnly: boolean;
}

export interface DlState {
  ready: boolean;
  items: DlItem[];
  groups: Record<string, DlGroup>;
  storage: { free: number; total: number; used: number };
  settings: DlSettings;
  online: boolean;
}

export interface NewItem {
  key: string;
  group: string;
  kind: 'episode' | 'movie';
  quality: Quality;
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
  // for the server job
  src?: string;
  qualities?: Record<string, string>;
  call?: string;
  callHeaders?: Record<string, string>;
  headers?: Record<string, string>;
  serverKey: string;
  subtitles?: { label: string; url: string }[];
  audio?: number;       // the audio stream to keep (its number among the file's audio streams); else the server picks
  direct?: boolean;     // "Исходное" of a torrent in the app: the file itself, straight from TorrServer (no server job)
  size?: number;        // what the source file weighs, when it is known (the app checks its free space by it)
}

const W = window as any;

// the app's bridge, else the browser's engine with the same calls (web/engine.ts: the iPhone's home-screen app)
function bridge(): any {
  return W.MovixioNative || W.MovixioWeb || null;
}

export function hasNative(): boolean {
  const b = bridge();
  return !!(b && typeof b.dlList === 'function');
}

/** The downloads run in this page (no app around it): no Wi-Fi switch, no app menu, only while it is open. */
export function isWebDl(): boolean {
  return !W.MovixioNative && !!W.MovixioWeb;
}

function call<T>(name: string, arg?: unknown): T | null {
  const b = bridge();
  if (!b || typeof b[name] !== 'function') return null;
  try {
    const out = arg === undefined ? b[name]() : b[name](typeof arg === 'string' ? arg : JSON.stringify(arg));
    return out ? (JSON.parse(out) as T) : null;
  } catch (e) {
    try { console.warn('[movixio]', name, e); } catch (x) { /* no console */ }
    return null;
  }
}

export function appInfo(): { app: string; version: string; code: number; device: string; android?: number; tv?: boolean } | null {
  return call('info');
}

let info: ReturnType<typeof appInfo> | undefined;

/** "Исходное" can be downloaded: in the iPhone's web app, and in the app from 1.0.5 (older ones know max/opt/min). */
export function srcQuality(): boolean {
  if (isWebDl()) return true;
  if (info === undefined) info = appInfo();
  return !!(info && info.code >= 105);
}

/** The app takes a torrent's "Исходное" itself: the file as it is, every voice and subtitle, played by its own engine. */
export function directDownloads(): boolean {
  return !!W.MovixioNative && srcQuality();
}

/**
 * The Movixio account's token (Lampac's login, users.js). The server prepares downloads only for accounts; the app
 * keeps the token for the downloads that go on with the app closed.
 */
export function authToken(): string {
  try {
    const st = W.Lampa.Storage;
    const t = st.get('la_token', '') || (st.get('account', {}) || {}).token || '';
    return typeof t === 'string' ? t : '';
  } catch (e) {
    return '';
  }
}

// ------------------------------------------------------------------ store

const EMPTY: DlState = {
  ready: false, items: [], groups: {}, storage: { free: 0, total: 0, used: 0 },
  settings: { quality: '', wifiOnly: true }, online: navigator.onLine !== false,
};

let state: DlState = EMPTY;
const subs = new Set<() => void>();

function emit() {
  subs.forEach((fn) => { try { fn(); } catch (e) { /* a broken listener must not stop the rest */ } });
}

function set(next: DlState) {
  state = next;
  emit();
}

export function getDl(): DlState {
  return state;
}

export function subscribe(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

export function useDl(): DlState {
  return useSyncExternalStore(subscribe, getDl);
}

export function refresh() {
  const s = call<Omit<DlState, 'ready'>>('dlList');
  if (s) set({ ...EMPTY, ...s, ready: true, online: s.online !== false });
}

function onEvent(e: any) {
  if (!e || typeof e !== 'object') return;
  if (e.type === 'progress' && Array.isArray(e.items)) {
    const byId = new Map<string, any>(e.items.map((p: any) => [p.id, p]));
    let changed = false;
    const items = state.items.map((it) => {
      const p = byId.get(it.id);
      if (!p) return it;
      changed = true;
      return { ...it, ...p };
    });
    if (changed) set({ ...state, items });
    if (e.items.some((p: any) => !state.items.find((it) => it.id === p.id))) refresh();
    return;
  }
  if (e.type === 'network') {
    set({ ...state, online: !!e.online });
    return;
  }
  refresh(); // 'changed' and anything else
}

export function initNative() {
  if (!hasNative()) return;
  const prev = W.MovixioNative_event;
  W.MovixioNative_event = (e: any) => {
    if (typeof e === 'string') {
      try { e = JSON.parse(e); } catch (x) { return; }
    }
    onEvent(e);
    if (typeof prev === 'function') { try { prev(e); } catch (x) { /* not ours */ } }
  };
  refresh();
  window.addEventListener('online', () => set({ ...state, online: true }));
  window.addEventListener('offline', () => set({ ...state, online: false }));
}

// ------------------------------------------------------------------ commands

export function addItems(items: NewItem[], group: DlGroup): boolean {
  const r = call<{ ok: boolean }>('dlAdd', { items, group, auth: authToken() });
  refresh();
  return !!(r && r.ok);
}

export type Command = 'pause' | 'resume' | 'delete' | 'retry' | 'pauseAll' | 'resumeAll';

export function command(cmd: Command, ids: string[] = []) {
  call('dlCommand', { cmd, ids, auth: authToken() });
  refresh();
}

export function saveSettings(s: Partial<DlSettings>) {
  call('dlSettings', s);
  refresh();
}

export function openAppMenu() {
  const b = bridge();
  if (b && typeof b.appMenu === 'function') { try { b.appMenu(); } catch (e) { /* old app */ } }
}

// ------------------------------------------------------------------ lookups

export function itemByKey(key: string): DlItem | undefined {
  return state.items.find((it) => it.key === key);
}

export function active(it: DlItem): boolean {
  return it.state === 'queued' || it.state === 'server' || it.state === 'downloading' || it.state === 'wifi';
}

/** 0..1 for a ring. An app that takes the file while the server makes it: what is on the phone. An older one: the
 *  server's share first (preparing counts as the first fifth), then the download. */
export function overall(it: DlItem): number {
  if (it.state === 'done') return 1;
  if (it.stream) return it.state === 'downloading' || it.state === 'paused' ? it.progress || 0 : 0;
  if (it.state === 'downloading' || it.state === 'paused') return 0.2 + 0.8 * (it.progress || 0);
  if (it.server && it.state === 'server') return 0.2 * (it.server.progress || 0);
  return 0;
}

export function localUrl(path: string): string {
  return path && path.charAt(0) === '/' ? location.origin + path : path;
}
