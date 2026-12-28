import { useCallback, useEffect, useRef, useState } from 'react';

export type Range = 'day' | 'week' | 'month';

export type Point = { t: number; v?: number; w?: number; r?: number; e?: number; l?: number; c?: number; m?: number; n?: number; ms?: number };
export type Series = { step: number; points: Point[] };
export type Machine = {
  cpu: number; cores: number; load: number | null; memory: number; used: number; total: number; own: number;
  diskFree: number; diskTotal: number; sent: number; started: number;
};
export type Overview = {
  now: { online: number; watching: number; devices: Record<string, number> };
  hour: { answers: number; errors: number; limited: number; ms: number };
  machine: Machine;
  accounts: number | null;
  restart: boolean;
  visitors: {
    total: number; fresh: number; watched: number; previous: number | null; since: string | null;
    devices: Record<string, number>; countries: { code: string; n: number }[];
    days: { d: string; v: number; w: number; fresh: number }[];
  };
  series: Series;
};
export type KindRow = { id: string; r: number; e: number; hit: number | null; ms: number; slow: number };
export type Fault = { key: string; kind: string; path: string; status: number; text: string | null; count: number; first: number; last: number };
export type Requests = { series: Series; list: { kinds: KindRow[]; faults: Fault[] } };
export type Hidden = { set: boolean; tail: string | null };
export type Source = {
  id: string; name: string; place: string; enable: boolean; host: string; proxy: boolean;
  account: { login: string; passwd: Hidden; token: Hidden } | null;
  stats: KindRow | null;
};
export type Values = {
  tmdbKey: Hidden; tmdbHost: string; images: string;
  telegram: boolean; telegramToken: Hidden; telegramProxy: string; requireLogin: boolean;
  adult: boolean; respectBlocked: boolean; transcoding: boolean; diagnostics: boolean;
  cacheCatalog: number; cacheLists: number; cacheImages: number; cacheImagesMax: number; warm: string;
  resumeSpace: number; resumeDays: number;
  marks: boolean; marksRefresh: number; marksEmpty: number; keepPositions: number; keepStatistics: number;
};
export type SettingsState = {
  values: Values; bot: string | null; port: number; restart: boolean;
  can: { transcoding: boolean; telegram: boolean; diagnostics: boolean; adult: boolean; images: boolean; marks: boolean; resume: boolean };
};
export type Cache = {
  parts: { id: 'answers' | 'images' | 'sources' | 'resume' | 'other'; bytes: number; files: number }[];
  hits: { answers: number | null; images: number | null };
  disk: { free: number; total: number };
  database: {
    kind: 'postgres' | 'sqlite'; size: number; memory: number | null; tables: { id: string; rows: number; bytes: number }[];
    marks: { all: number; empty: number }; older: Record<string, number>;
  };
  settings: SettingsState;
};
export type Films = {
  enabled: boolean; now: number; viewers: number; films: number; series: number; hours: number; unknown: number;
  list: { card: string; name: string | null; year: string | null; poster: string | null; viewers: number; episodes: number; finished: number; hours: number; now: number; last: number }[];
};
export type Server = {
  machine: Machine;
  update: { current: string; automatic: boolean; waiting: boolean; state: string | null; step: string | null; at: number; command: string };
  canRestart: boolean; restart: boolean; port: number;
  sessions: { agent: string; created: number; seen: number; current: boolean }[];
};
export type Release = { ok: boolean; error?: string; latest: string; same: boolean; built?: string; changes: string[] };
export type Probe = { id: string; state: 'ok' | 'key' | 'bad' | 'none' | 'cut'; ms: number };

export class Closed extends Error {}

// The server writes the key into the page it gives to a signed-in admin (Modules/Admin/Sessions.cs says why). It is
// taken out of the document at once and lives only in this module.
const tag = document.querySelector<HTMLMetaElement>('meta[name=admin-key]');
let key = tag?.content ?? '';
tag?.remove();
export const setKey = (k: string) => { key = k; };
export const hasKey = () => key !== '';

let onClosed = () => {};
/** Called when the server says the sign-in is over. */
export const whenClosed = (f: () => void) => { onClosed = f; };

export async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const answer = await fetch('/admin/api' + path, {
    method,
    headers: { 'X-Admin': key || '1', ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  if (answer.status === 401) { key = ''; onClosed(); throw new Closed(); }
  const data = await answer.json().catch(() => null);
  if (data === null) throw new Error(String(answer.status));
  return data as T;
}
export const get = <T,>(path: string) => call<T>('GET', path);
export const post = <T,>(path: string, body?: unknown) => call<T>('POST', path, body);

export const signOut = async () => { await post('/logout').catch(() => {}); key = ''; onClosed(); };

/** Data of a page. The last answer stays on the screen while a new one is on its way or could not be had. */
export function useData<T>(path: string, every = 0) {
  const [data, setData] = useState<T | null>(null);
  const [lost, setLost] = useState(false);
  const live = useRef(path);
  live.current = path;

  const load = useCallback(async () => {
    try {
      const fresh = await get<T>(path);
      if (live.current === path) { setData(fresh); setLost(false); }
    } catch (e) {
      if (live.current === path && !(e instanceof Closed)) setLost(true);
    }
  }, [path]);

  useEffect(() => {
    load();
    if (!every) return;
    const timer = setInterval(() => { if (!document.hidden) load(); }, every);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
  }, [load, every]);

  return { data, lost, load, setData };
}

/** Until the server answers again after a restart. */
export async function waitForServer(limit = 20 * 60) {
  const until = Date.now() + limit * 1000;
  await new Promise(r => setTimeout(r, 3000));
  while (Date.now() < until) {
    try { if ((await fetch('/admin/api/me', { cache: 'no-store' })).ok) return true; } catch { /* still down */ }
    await new Promise(r => setTimeout(r, 2000));
  }
  return false;
}
