// hls.js as Lampa runs it: Lampa keeps its instance to itself, so attachMedia() is watched to learn which instance
// feeds which <video>, and each one's loaded segments and errors are kept for the developer statistics.

const W = window as any;

export interface Frag {
  sn: number;
  /** Seconds of media in the segment. */
  dur: number;
  bytes: number;
  /** Request to the first byte, ms. */
  ttfb: number;
  /** Request to the last byte, ms. */
  ms: number;
  /** When it finished (performance.now()). */
  at: number;
  type: string;
}

export interface HlsLog {
  frags: Frag[];
  bytes: number;
  count: number;
  errors: number;
  lastError: string;
  switches: number;
}

const byMedia = new WeakMap<object, any>();
const logs = new WeakMap<object, HlsLog>();
const KEEP = 40;

function watch(hls: any, media: object) {
  byMedia.set(media, hls);
  if (logs.has(hls)) return;
  const log: HlsLog = { frags: [], bytes: 0, count: 0, errors: 0, lastError: '', switches: 0 };
  logs.set(hls, log);
  const E = W.Hls && W.Hls.Events;
  if (!E || typeof hls.on !== 'function') return;
  hls.on(E.FRAG_LOADED, (_e: unknown, d: any) => {
    const f = d && d.frag;
    const st = f && f.stats;
    if (!st || !st.loading) return;
    const L = st.loading;
    const bytes = st.total || st.loaded || 0;
    log.bytes += bytes;
    log.count++;
    log.frags.push({
      sn: typeof f.sn === 'number' ? f.sn : -1,
      dur: f.duration || 0,
      bytes,
      ttfb: Math.max(0, (L.first || L.end || 0) - (L.start || 0)),
      ms: Math.max(1, (L.end || 0) - (L.start || 0)),
      at: performance.now(),
      type: String(f.type || 'main'),
    });
    if (log.frags.length > KEEP) log.frags.shift();
  });
  hls.on(E.ERROR, (_e: unknown, d: any) => {
    log.errors++;
    log.lastError = String((d && d.details) || 'error') + (d && d.fatal ? ' (fatal)' : '');
  });
  hls.on(E.LEVEL_SWITCHED, () => { log.switches++; });
}

/** Start watching hls.js instances (once; Lampa's own player and any plugin's). */
export function hookHls() {
  const H = W.Hls;
  if (!H || !H.prototype || H.prototype.__lpxStats) return;
  const attach = H.prototype.attachMedia;
  if (typeof attach !== 'function') return;
  H.prototype.__lpxStats = true;
  H.prototype.attachMedia = function (this: any, media: any) {
    try { if (media) watch(this, media); } catch (e) { /* stats only */ }
    // eslint-disable-next-line prefer-rest-params
    return attach.apply(this, arguments as any);
  };
}

/** The hls.js instance playing into `media`, with what it loaded. */
export function hlsOf(media: object | null): { hls: any; log: HlsLog } | null {
  const hls = media ? byMedia.get(media) : null;
  if (!hls || !hls.media || hls.media !== media) return null;
  const log = logs.get(hls);
  return log ? { hls, log } : null;
}

export function hlsVersion(): string {
  return String((W.Hls && W.Hls.version) || '');
}
