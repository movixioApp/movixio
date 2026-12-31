// What this site can do for a download. The service behind /dl/ (tools/abr/dl.py) says it in /dl/health:
//   encode  it re-encodes video ("ok gpu", "ok cpu"): the viewer picks a quality;
//   copy    it only repacks ("ok copy", a server without a video card): the file weighs and looks as its source, so
//           there is nothing to pick, and only torrents are offered, where every release says its own quality;
//   none    there is no service: a release's file goes to the browser's own downloads, as it is; the Android app takes it
//           itself, and asks nobody's leave (no account).

import { useSyncExternalStore } from 'react';
import { newAbort } from '../abort';
import { AT_HOME } from '../home';

export type DlMode = 'encode' | 'copy' | 'none';

const KEY = 'mx_dl_mode';
const subs = new Set<() => void>();

function saved(): DlMode {
  try {
    const m = localStorage.getItem(KEY);
    if (m === 'encode' || m === 'none') return m;
  } catch (e) { /* no storage */ }
  return AT_HOME ? 'copy' : 'none'; // not known yet: promise nothing
}

let mode: DlMode = saved();
let asked: Promise<DlMode> | null = null;

export function dlMode(): DlMode {
  return mode;
}

/** A quality can be picked: the server makes it. */
export function canEncode(): boolean {
  return mode === 'encode';
}

function subscribe(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

export function useDlMode(): DlMode {
  return useSyncExternalStore(subscribe, dlMode);
}

function set(m: DlMode) {
  if (m === mode) return;
  mode = m;
  try { localStorage.setItem(KEY, m); } catch (e) { /* no storage */ }
  subs.forEach((fn) => { try { fn(); } catch (e) { /* one listener must not stop the rest */ } });
}

/** Asked once per start. Without an answer (offline, the server restarts) what it said last time stays. */
export function askServer(): Promise<DlMode> {
  if (!asked) {
    asked = (async () => {
      const ctrl = newAbort();
      const t = setTimeout(() => ctrl.abort(), 8000);
      try {
        const r = await fetch('/dl/health', { cache: 'no-store', signal: ctrl.signal });
        if (r.status === 404) set('none');
        else if (r.ok) {
          const said = (await r.text()).trim().slice(0, 40);
          set(/^ok\b/.test(said) ? (/copy/.test(said) ? 'copy' : 'encode') : 'none');
        }
      } catch (e) {
        asked = null; // the next one asks again
      } finally {
        clearTimeout(t);
      }
      return mode;
    })();
  }
  return asked;
}
