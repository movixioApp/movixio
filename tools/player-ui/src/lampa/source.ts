// Where what plays comes from, as far as the server side goes: the TorrServer file behind a stream and the way it
// reaches the player (Lampac's /gst/ remux, the /abr/ transcoder, TorrServer itself, a file on the device, a site).
// gst.js hides the torrent behind /gst/ addresses (and takes torrent_hash off the play), so it is read back from them.

declare const Lampa: any;

export type Path = 'gst' | 'abr' | 'ts' | 'local' | 'online' | '';

export interface Source {
  /** The TorrServer stream of the file with &play, '' when no torrent is behind the play. */
  raw: string;
  /** Info hash, lower case hex ('' when unknown). */
  hash: string;
  /** The file's index in the torrent, -1 when unknown. */
  index: number;
  /** TorrServer's base address (…/ts) for its API. */
  ts: string;
  path: Path;
  /** /gst/ task id ('' outside /gst/ or before the redirect). */
  task: string;
  /** /gst/ audio track index. */
  audio: number;
}

/** TorrServer serves the bytes only for &play; &preload/&stat/&m3u answer with status. */
export function toPlay(url: string): string {
  return String(url || '').replace(/&(preload|stat|m3u)\b/g, '&play');
}

/** The same file's status from TorrServer (download speed, peers). */
export function toStat(raw: string): string {
  const s = String(raw || '');
  return /&(play|preload|m3u)\b/.test(s) ? s.replace(/&(play|preload|m3u)\b/, '&stat') : s + (s.indexOf('?') >= 0 ? '&' : '?') + 'stat';
}

function decode64(v: string): string {
  try { return Lampa.Base64.decode(decodeURIComponent(v)); } catch (e) { /* not ours */ }
  try { return decodeURIComponent(escape(atob(decodeURIComponent(v)))); } catch (e) { return ''; }
}

function isTs(url: string): boolean {
  return /\/stream(\/[^?]*)?\?/.test(url) && /[?&]link=/.test(url);
}

/** The raw TorrServer stream behind a /gst/start.m3u8?linkencode=… address ('' for any other). */
export function gstStartSource(url: string): string {
  const m = /\/gst\/start\.m3u8\?(?:[^#]*&)?linkencode=([^&#]+)/.exec(String(url || ''));
  const raw = m ? decode64(m[1]) : '';
  return raw && isTs(raw) ? toPlay(raw) : '';
}

function pathOf(url: string): Path {
  if (!url) return '';
  if (url.indexOf('/gst/') >= 0) return 'gst';
  if (url.indexOf('/abr/') >= 0) return 'abr';
  if (url.indexOf('/__mx/file/') >= 0 || url.indexOf('/__mxw/') >= 0) return 'local';
  if (isTs(url)) return 'ts';
  return 'online';
}

function tsBase(raw: string): string {
  const m = /^(.*?)\/stream(\/[^?]*)?\?/.exec(raw);
  if (m) return m[1];
  try { return String(Lampa.Torserver.url() || '').replace(/\/+$/, ''); } catch (e) { return ''; }
}

/** What the play `data` (Lampa.Player.playdata()) streams from. */
export function sourceOf(data: any, current?: string): Source {
  const url = String((data && data.url) || '');
  const now = String(current || url);
  let raw = gstStartSource(url) || gstStartSource(now);
  if (!raw && data && typeof data.url_orig === 'string' && data.url_orig.indexOf('/gst/') < 0 && isTs(data.url_orig)) raw = toPlay(data.url_orig);
  if (!raw && isTs(url)) raw = toPlay(url);
  const hashIn = /[?&]link=([0-9a-f]{40})\b/i.exec(raw);
  const indexIn = /[?&]index=(\d+)/.exec(raw);
  const hash = (hashIn ? hashIn[1] : String((data && data.torrent_hash) || '')).toLowerCase();
  const task = /\/gst\/(\d+)\//.exec(now);
  const audio = /[?&]audio=(\d+)/.exec(now) || /[?&]audio=(\d+)/.exec(url);
  return {
    raw,
    hash: /^[0-9a-f]{40}$/.test(hash) ? hash : '',
    index: indexIn ? +indexIn[1] : (data && typeof data.id === 'number' ? data.id : -1),
    ts: raw ? tsBase(raw) : '',
    path: pathOf(now) || pathOf(url),
    task: task ? task[1] : '',
    audio: audio ? +audio[1] : 0,
  };
}

/** Lampac's own address (the page's origin: player-ui is served by it). */
export function here(): string {
  return location.protocol + '//' + location.host;
}

/** uid for Lampac's per-user endpoints, the way gst.js sends it. */
export function uidParam(): string {
  try {
    const uid = Lampa.Storage.get('lampac_unic_id', '');
    return uid ? '&uid=' + encodeURIComponent(uid) : '';
  } catch (e) { return ''; }
}

/** Lampac's track probe of a TorrServer file (GStreamer discoverer, cached a day on the server). */
export function probeUrl(raw: string): string {
  return here() + '/gst/probe?link=' + encodeURIComponent(raw) + uidParam();
}
