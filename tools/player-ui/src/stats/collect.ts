// Developer statistics of the play, the way a streaming site's "video stats" shows them: what plays and through
// what, how far ahead it is buffered, how the HLS segments come, and how the torrent behind it keeps up (speed,
// peers, preload, TorrServer's cache and how much is ready ahead of its reader). Read once a second while the panel
// is open; TorrServer's status every second, its cache every two, the file's tracks once from Lampac's /gst/probe.

import { bytes } from '../dl/util';
import { appInfo } from '../dl/native';
import { barsNote } from '../lampa/bars';
import { nativeCaps, nativeHdr } from '../lampa/video';
import { AT_HOME } from '../home';
import { probeUrl, sourceOf, type Source } from '../lampa/source';
import { clock } from '../ui/util';
import { hlsOf, hlsVersion, type Frag } from './hls';

// i18n-off: figures for a developer, in Russian only

declare const Lampa: any;

const W = window as any;
const NB = ' ';
/** Points in a sparkline: a minute, one a second. */
export const HISTORY = 60;

export type Tone = 'warn' | 'bad';

export interface Row {
  k: string;
  v: string;
  tone?: Tone;
}

export interface Spark {
  id: string;
  label: string;
  unit: string;
  values: number[];
  /** The scale's top never drops below this (a flat line of small numbers must not fill the box). */
  floor: number;
  digits: number;
}

export interface Section {
  id: string;
  title: string;
  rows: Row[];
  sparks: Spark[];
}

// ------------------------------------------------------------------ formatting

function num(n: number, d = 1): string {
  return (isFinite(n) ? n : 0).toFixed(d).replace('.', ',');
}

function secs(n: number): string {
  return num(n, 1) + NB + 'с';
}

export function mbit(bitsPerSec: number): string {
  const m = bitsPerSec > 0 ? bitsPerSec / 1e6 : 0;
  return (m >= 100 ? String(Math.round(m)) : num(m, m >= 10 ? 1 : 2)) + NB + 'Мбит/с';
}

function pct(a: number, b: number): string {
  return b > 0 ? Math.round((a / b) * 100) + '%' : '—';
}

/** 4 мин 30 с / 45 с */
function span(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return s + NB + 'с';
  const m = Math.floor(s / 60);
  if (m < 60) return m + NB + 'мин ' + (s % 60) + NB + 'с';
  return Math.floor(m / 60) + NB + 'ч ' + (m % 60) + NB + 'мин';
}

function hostPath(url: string): string {
  try {
    const u = new URL(url, location.href);
    return u.host + u.pathname;
  } catch (e) {
    return String(url || '').split('?')[0];
  }
}

const VIDEO: Record<string, string> = {
  'video/x-h264': 'H.264', 'video/x-h265': 'HEVC', 'video/x-av1': 'AV1', 'video/x-vp9': 'VP9', 'video/x-vp8': 'VP8',
  'video/mpeg': 'MPEG', 'video/x-divx': 'MPEG-4', 'video/x-wmv': 'WMV',
};

const AUDIO: Record<string, string> = {
  'audio/x-ac3': 'AC3', 'audio/x-eac3': 'E-AC3', 'audio/x-dts': 'DTS', 'audio/x-true-hd': 'TrueHD', 'audio/x-opus': 'Opus',
  'audio/x-flac': 'FLAC', 'audio/x-vorbis': 'Vorbis', 'audio/x-alac': 'ALAC', 'audio/x-raw': 'PCM',
};

function audioCodec(t: any): string {
  if (t.capsName === 'audio/mpeg') return /aac/i.test(t.codec || '') ? 'AAC' : /mp3|layer 3/i.test(t.codec || '') ? 'MP3' : 'MPEG';
  return AUDIO[t.capsName] || String(t.capsName || t.codec || '').replace(/^audio\/(x-)?/, '').toUpperCase();
}

function hdrOf(t: any): string {
  if (t.isDolbyVision) return 'Dolby Vision' + (t.dolbyVisionProfile ? ' P' + t.dolbyVisionProfile : '');
  if (t.videoTransfer === 2 || /pq|2084/i.test(String(t.colorimetry || '') + String(t.transfer || ''))) return 'HDR10 (PQ)';
  if (t.videoTransfer === 3 || /hlg|b67/i.test(String(t.colorimetry || '') + String(t.transfer || ''))) return 'HLG';
  return 'SDR';
}

function channels(n: number): string {
  const L: Record<number, string> = { 1: '1.0', 2: '2.0', 3: '2.1', 6: '5.1', 7: '6.1', 8: '7.1' };
  return n ? L[n] || n + NB + 'кан.' : '';
}

const TORRENT_STATE: Record<number, string> = {
  0: 'добавлен', 1: 'получает данные о торренте', 2: 'предзагрузка', 3: 'работает', 4: 'закрыт', 5: 'в базе',
};

function browser(): string {
  const ua = navigator.userAgent;
  let b = '';
  let m: RegExpExecArray | null;
  if ((m = /Edg\/(\d+)/.exec(ua))) b = 'Edge ' + m[1];
  else if ((m = /YaBrowser\/(\d+)/.exec(ua))) b = 'Яндекс ' + m[1];
  else if ((m = /OPR\/(\d+)/.exec(ua))) b = 'Opera ' + m[1];
  else if ((m = /(?:Chrome|CriOS)\/(\d+)/.exec(ua))) b = 'Chrome ' + m[1] + (/; wv\)/.test(ua) ? ' WebView' : '');
  else if ((m = /Firefox\/(\d+)/.exec(ua))) b = 'Firefox ' + m[1];
  else if ((m = /Version\/([\d.]+).*Safari/.exec(ua))) b = 'Safari ' + m[1];
  let os = '';
  if ((m = /Android ([\d.]+)/.exec(ua))) os = 'Android ' + m[1];
  else if ((m = /(?:iPhone|CPU) OS ([\d_]+)/.exec(ua))) os = 'iOS ' + m[1].replace(/_/g, '.');
  else if (/Windows NT/.test(ua)) os = 'Windows';
  else if (/Mac OS X/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  return [b, os].filter(Boolean).join(' · ') || ua.slice(0, 60);
}

function mq(q: string): boolean {
  try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; }
}

// ------------------------------------------------------------------ the collector

function playdata(): any {
  try { return Lampa.Player.playdata() || null; } catch (e) { return null; }
}

function videoEl(): any {
  try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; }
}

function bufferAhead(v: any): number {
  try {
    const t = v.currentTime || 0;
    const b = v.buffered;
    for (let i = 0; b && i < b.length; i++) {
      if (b.start(i) <= t + 0.25 && b.end(i) >= t) return Math.max(0, b.end(i) - t);
    }
  } catch (e) { /* no ranges yet */ }
  return 0;
}

/** Throughput of the segments loaded lately (while they downloaded), bits/s. */
function segmentRate(frags: Frag[], now: number): number {
  let b = 0;
  let ms = 0;
  for (let i = frags.length - 1; i >= 0 && i >= frags.length - 4; i--) {
    if (now - frags[i].at > 20000) break;
    b += frags[i].bytes;
    ms += frags[i].ms;
  }
  return ms > 0 ? (b * 8 * 1000) / ms : 0;
}

function push(list: number[], v: number) {
  list.push(isFinite(v) && v > 0 ? v : 0);
  if (list.length > HISTORY) list.shift();
}

export class Collector {
  private timer = 0;
  private tick = 0;
  private video: any = null;
  private unbindVideo: (() => void) | null = null;
  private t0 = performance.now();
  private startup = -1;
  private stalls = 0;
  private stallAt = 0;
  private stallMs = 0;
  private frames = -1;
  private framesAt = 0;
  private fps = 0;
  private buf: number[] = [];
  private seg: number[] = [];
  private tor: number[] = [];
  private src: Source | null = null;
  private torrent: any = null;
  private torrentErr = '';
  private cache: any = null;
  private probe: any = null;
  private probeFor = '';
  private probeErr = '';
  private busy: Record<string, boolean> = {};
  private nets: any[] = [];
  private app = (() => { try { return W.MovixioNative ? appInfo() : null; } catch (e) { return null; } })();

  /** compact: a TV, where the panel can't scroll (fewer audio rows). */
  constructor(private onView: (s: Section[]) => void, private compact = false) {}

  start() {
    this.loop();
    this.timer = window.setInterval(() => this.loop(), 1000);
  }

  stop() {
    window.clearInterval(this.timer);
    if (this.unbindVideo) this.unbindVideo();
    this.nets.forEach((n) => { try { n.clear(); } catch (e) { /* gone */ } });
    this.nets = [];
  }

  // ---------------------------------------------------------------- network

  private request(key: string, url: string, post: string | false, ok: (json: any) => void, fail: (why: string) => void, timeout = 5000) {
    if (this.busy[key]) return;
    let net: any;
    try { net = new Lampa.Reguest(); } catch (e) { return; }
    this.busy[key] = true;
    this.nets.push(net);
    const done = () => {
      this.busy[key] = false;
      const i = this.nets.indexOf(net);
      if (i >= 0) this.nets.splice(i, 1);
    };
    net.timeout(timeout);
    net.silent(url, (json: any) => { done(); ok(json); }, (x: any) => {
      done();
      fail(x && x.status ? 'HTTP ' + x.status : 'нет ответа');
    }, post);
  }

  private poll(src: Source) {
    if (!src.hash || !src.ts) return;
    const body = JSON.stringify({ action: 'get', hash: src.hash });
    this.request('torrent', src.ts + '/torrents', body, (j) => { this.torrent = j && typeof j === 'object' ? j : null; this.torrentErr = ''; push(this.tor, ((this.torrent && this.torrent.download_speed) || 0) * 8); }, (why) => { this.torrentErr = why; });
    if (this.tick % 2 === 0) this.request('cache', src.ts + '/cache', body, (j) => { this.cache = j && typeof j === 'object' ? j : null; }, () => { this.cache = null; });
    // the probe is our Lampac's (/gst/probe): another Lampa has no such endpoint
    if (AT_HOME && src.raw && this.probeFor !== src.raw) {
      this.probeFor = src.raw;
      this.probe = null;
      this.probeErr = '';
      const want = src.raw;
      this.request('probe', probeUrl(src.raw), false, (j) => {
        if (this.probeFor !== want) return;
        if (j && Array.isArray(j.tracks)) this.probe = j;
        else this.probeErr = 'пустой ответ';
      }, (why) => { if (this.probeFor === want) this.probeErr = why; }, 30000);
    }
  }

  // ---------------------------------------------------------------- the video element

  private bind(v: any) {
    if (v === this.video) return;
    if (this.unbindVideo) this.unbindVideo();
    this.unbindVideo = null;
    this.video = v;
    this.frames = -1;
    if (!v || typeof v.addEventListener !== 'function') return;
    const now = () => performance.now();
    const wait = () => { if (!this.stallAt && !v.paused && !v.seeking && this.startup >= 0) { this.stalls++; this.stallAt = now(); } };
    const go = () => {
      if (this.stallAt) { this.stallMs += now() - this.stallAt; this.stallAt = 0; }
    };
    const playing = () => {
      go();
      if (this.startup < 0) this.startup = (now() - this.t0) / 1000;
    };
    v.addEventListener('waiting', wait);
    v.addEventListener('playing', playing);
    v.addEventListener('pause', go);
    v.addEventListener('seeking', go);
    v.addEventListener('emptied', go);
    // turned on during a film: when it started is unknown
    if ((v.currentTime || 0) > 1 || (!v.paused && (v.readyState || 0) >= 3)) this.startup = 0;
    this.unbindVideo = () => {
      v.removeEventListener('waiting', wait);
      v.removeEventListener('playing', playing);
      v.removeEventListener('pause', go);
      v.removeEventListener('seeking', go);
      v.removeEventListener('emptied', go);
    };
  }

  private frameRate(v: any) {
    let q: any = null;
    try { q = typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null; } catch (e) { q = null; }
    const now = performance.now();
    if (!q) return null;
    const total = q.totalVideoFrames || 0;
    if (this.frames >= 0 && now > this.framesAt && total >= this.frames) {
      this.fps = ((total - this.frames) * 1000) / (now - this.framesAt);
    }
    this.frames = total;
    this.framesAt = now;
    return q;
  }

  // ---------------------------------------------------------------- one pass

  private loop() {
    this.tick++;
    const data = playdata();
    const v = videoEl();
    this.bind(v);
    const h = hlsOf(v);
    const current = String((v && v.currentSrc && v.currentSrc.indexOf('blob:') !== 0 && v.currentSrc) || '');
    // a /gst/start.m3u8 redirects to its task: the variant playlists hls.js resolved carry the task's address
    const level = h && Array.isArray(h.hls.levels) ? h.hls.levels[0] : null;
    const variant = level ? String((Array.isArray(level.url) ? level.url[0] : level.url) || '') : '';
    const src = sourceOf(data, variant || (h && h.hls.url) || current || '');
    if (!this.src || this.src.raw !== src.raw || this.src.hash !== src.hash) {
      this.torrent = null;
      this.cache = null;
      this.tor = [];
    }
    this.src = src;
    this.poll(src);
    const now = performance.now();
    push(this.buf, v ? bufferAhead(v) : 0);
    if (h) push(this.seg, segmentRate(h.log.frags, now));
    try {
      this.onView(this.view(data, v, h, src, now));
    } catch (e) {
      try { console.error('[player-ui stats]', e); } catch (x) { /* no console */ }
    }
  }

  private view(data: any, v: any, h: ReturnType<typeof hlsOf>, src: Source, now: number): Section[] {
    const out: Section[] = [];
    out.push(this.playback(data, v, h, src));
    if (h) out.push(this.stream(h, now));
    if (src.hash) out.push(this.torrentSection(src, v));
    if (src.raw && AT_HOME) out.push(this.fileSection(src, v));
    out.push(this.device());
    return out;
  }

  private playback(data: any, v: any, h: ReturnType<typeof hlsOf>, src: Source): Section {
    const rows: Row[] = [];
    const native = !!(v && v.__mxId);
    rows.push({
      k: 'Движок',
      v: native ? 'ExoPlayer (приложение Movixio)' : h ? 'hls.js ' + hlsVersion() : /\.m3u8/.test(String((data && data.url) || '')) ? 'HLS браузера' : 'HTML5 video',
    });
    const path = {
      gst: 'Lampac /gst/ · ремукс GStreamer' + (src.task ? ' · задача ' + src.task : '') + ' · аудио ' + (src.audio + 1),
      abr: 'Lampac /abr/ · перекодирование на GPU',
      ts: 'TorrServer напрямую',
      local: 'загрузка на устройстве',
      online: 'онлайн',
      '': '—',
    }[src.path];
    rows.push({ k: 'Путь', v: path });
    if (data && data.url) rows.push({ k: 'Адрес', v: hostPath(data.url) });
    if (!v) {
      rows.push({ k: 'Видео', v: 'нет элемента' });
      return { id: 'play', title: 'Воспроизведение', rows, sparks: [] };
    }
    const vw = v.videoWidth || 0;
    const vh = v.videoHeight || 0;
    const q = native ? null : this.frameRate(v);
    rows.push({ k: 'Кадр', v: vw && vh ? [vw + '×' + vh, barsNote()].filter(Boolean).join(' · ') : 'ещё нет' });
    const dpr = window.devicePixelRatio || 1;
    const cw = v.clientWidth || (v.getBoundingClientRect ? v.getBoundingClientRect().width : 0) || window.innerWidth;
    const ch = v.clientHeight || (v.getBoundingClientRect ? v.getBoundingClientRect().height : 0) || window.innerHeight;
    rows.push({ k: 'Окно', v: Math.round(cw * dpr) + '×' + Math.round(ch * dpr) + ' пикс.' + (dpr !== 1 ? ' (масштаб ' + num(dpr, dpr % 1 ? 2 : 0) + ')' : '') });
    if (q) {
      const dropped = q.droppedVideoFrames || 0;
      const total = q.totalVideoFrames || 0;
      const share = total ? dropped / total : 0;
      rows.push({
        k: 'Кадры',
        v: (this.fps > 0 && !v.paused ? num(this.fps, 1) + NB + 'к/с · ' : '') + 'пропущено ' + dropped + ' из ' + total + (total ? ' (' + num(share * 100, 2) + '%)' : ''),
        tone: share > 0.05 ? 'bad' : share > 0.01 ? 'warn' : undefined,
      });
    }
    const ahead = bufferAhead(v);
    const waiting = !v.paused && !v.ended && (v.readyState || 0) < 3;
    rows.push({ k: 'Буфер', v: secs(ahead) + ' впереди', tone: !v.paused && ahead < 2 ? (ahead < 0.5 ? 'bad' : 'warn') : undefined });
    const dur = isFinite(v.duration) ? v.duration : 0;
    rows.push({ k: 'Позиция', v: clock(v.currentTime || 0, dur >= 3600) + (dur ? ' из ' + clock(dur, dur >= 3600) : '') });
    const state = v.ended ? 'конец' : v.seeking ? 'перемотка' : v.paused ? 'пауза' : waiting ? 'ждёт данных' : 'играет';
    rows.push({ k: 'Состояние', v: state + ((v.playbackRate || 1) !== 1 ? ' · скорость ' + num(v.playbackRate, 2) + '×' : ''), tone: waiting ? 'warn' : undefined });
    if (this.startup > 0) rows.push({ k: 'Запуск', v: secs(this.startup) + ' до первого кадра', tone: this.startup > 10 ? 'warn' : undefined });
    const stallNow = this.stallAt ? (performance.now() - this.stallAt) / 1000 : 0;
    rows.push({
      k: 'Остановки',
      v: this.stalls ? this.stalls + ' · всего ' + secs(this.stallMs / 1000 + stallNow) + (stallNow ? ' · сейчас ' + secs(stallNow) : '') : 'не было',
      tone: this.stalls > 2 || stallNow > 3 ? 'warn' : undefined,
    });
    const hdr = native ? nativeHdr() : '';
    const screenHdr = native ? ((nativeCaps() || { display: [] }).display || []).join(', ') : mq('(dynamic-range: high)') ? 'есть' : 'нет';
    rows.push({ k: 'HDR', v: (hdr ? 'выводится ' + hdr : native ? 'не выводится' : 'браузер: SDR') + ' · экран: ' + (screenHdr || 'нет') });
    return {
      id: 'play',
      title: 'Воспроизведение',
      rows,
      sparks: [{ id: 'buf', label: 'Буфер впереди', unit: 'с', values: this.buf.slice(), floor: 10, digits: 1 }],
    };
  }

  private stream(h: NonNullable<ReturnType<typeof hlsOf>>, now: number): Section {
    const { hls, log } = h;
    const rows: Row[] = [];
    const levels: any[] = Array.isArray(hls.levels) ? hls.levels : [];
    const li = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel;
    const lv = levels[li];
    if (lv) {
      const codecs = [lv.videoCodec, lv.audioCodec].filter(Boolean).join(', ') || (lv.attrs && lv.attrs.CODECS) || '';
      const fr = lv.attrs && lv.attrs['FRAME-RATE'];
      const range = lv.attrs && lv.attrs['VIDEO-RANGE'];
      rows.push({
        k: 'Вариант',
        v: [(lv.width && lv.height ? lv.width + '×' + lv.height : ''), lv.bitrate ? mbit(lv.bitrate) : '', fr ? num(+fr, +fr % 1 ? 3 : 0) + NB + 'к/с' : '', range && range !== 'SDR' ? range : '']
          .filter(Boolean).join(' · '),
      });
      if (codecs) rows.push({ k: 'Кодеки', v: codecs });
      if (levels.length > 1) rows.push({ k: 'Качество', v: (li + 1) + ' из ' + levels.length + (hls.autoLevelEnabled ? ' · авто' : ' · вручную') + (log.switches > 1 ? ' · переключений ' + (log.switches - 1) : '') });
    }
    const bw = typeof hls.bandwidthEstimate === 'number' ? hls.bandwidthEstimate : 0;
    if (bw > 0) rows.push({ k: 'Оценка канала', v: mbit(bw) });
    const last = log.frags[log.frags.length - 1];
    if (last) {
      rows.push({
        k: 'Сегмент',
        v: '№' + last.sn + ' · ' + secs(last.dur) + ' · ' + bytes(last.bytes) + ' · ответ ' + Math.round(last.ttfb) + NB + 'мс · загрузка ' + Math.round(last.ms) + NB + 'мс · ' + mbit((last.bytes * 8 * 1000) / last.ms),
        tone: last.ttfb > 3000 ? 'warn' : undefined,
      });
      const ago = (now - last.at) / 1000;
      if (ago > 15) rows.push({ k: 'Последний', v: span(ago) + ' назад' });
    }
    rows.push({
      k: 'Всего',
      v: log.count + ' сегм. · ' + bytes(log.bytes) + ' · ошибок ' + log.errors + (log.lastError ? ' (' + log.lastError + ')' : ''),
      tone: log.errors ? 'warn' : undefined,
    });
    const cfg = hls.config || {};
    if (cfg.maxBufferLength) rows.push({ k: 'Цель буфера', v: secs(cfg.maxBufferLength) + (cfg.maxMaxBufferLength ? ' (до ' + secs(cfg.maxMaxBufferLength) + ')' : '') });
    return {
      id: 'hls',
      title: 'Поток HLS',
      rows,
      sparks: [{ id: 'seg', label: 'Загрузка сегментов', unit: 'Мбит/с', values: this.seg.map((b) => b / 1e6), floor: 1, digits: 1 }],
    };
  }

  private fileOffset(files: any[], index: number): number {
    let off = 0;
    const sorted = files.slice().sort((a, b) => (a.id || 0) - (b.id || 0));
    for (const f of sorted) {
      if (f.id === index) return off;
      off += f.length || 0;
    }
    return 0;
  }

  private torrentSection(src: Source, v: any): Section {
    const rows: Row[] = [];
    const t = this.torrent;
    if (!t) {
      rows.push({ k: 'TorrServer', v: this.torrentErr ? 'недоступен: ' + this.torrentErr : 'запрос…', tone: this.torrentErr ? 'bad' : undefined });
      rows.push({ k: 'Хэш', v: src.hash });
      return { id: 'torrent', title: 'Торрент', rows, sparks: [] };
    }
    rows.push({ k: 'Статус', v: TORRENT_STATE[t.stat] || String(t.stat_string || t.stat || '—') });
    rows.push({ k: 'Скорость', v: '↓ ' + mbit((t.download_speed || 0) * 8) + ' · ↑ ' + mbit((t.upload_speed || 0) * 8) });
    rows.push({
      k: 'Пиры',
      v: (t.active_peers || 0) + ' активных из ' + (t.total_peers || 0) + ' · сидов ' + (t.connected_seeders || 0) +
        (t.pending_peers ? ' · ждут ' + t.pending_peers : '') + (t.half_open_peers ? ' · подключаются ' + t.half_open_peers : ''),
      tone: !t.active_peers && t.stat === 3 ? 'bad' : undefined,
    });
    if (t.preload_size || t.preloaded_bytes) {
      rows.push({
        k: 'Предзагрузка',
        v: bytes(t.preloaded_bytes || 0) + (t.preload_size ? ' из ' + bytes(t.preload_size) + ' (' + pct(t.preloaded_bytes || 0, t.preload_size) + ')' : ''),
      });
    }
    const got = t.bytes_read_data || t.bytes_read || 0;
    if (got) {
      const useful = t.bytes_read_useful_data || 0;
      rows.push({
        k: 'Получено',
        v: bytes(got) + ' от пиров' + (useful ? ' · полезных ' + pct(useful, got) : '') + (t.chunks_read_wasted ? ' · лишних блоков ' + t.chunks_read_wasted : '') +
          (t.bytes_written ? ' · отдано ' + bytes(t.bytes_written) : ''),
      });
    }
    const c = this.cache;
    if (c && c.Capacity) {
      const pl = c.PiecesLength || 0;
      rows.push({ k: 'Кэш', v: bytes(c.Filled || 0) + ' из ' + bytes(c.Capacity) + ' (' + pct(c.Filled || 0, c.Capacity) + ') · часть ' + bytes(pl) + ' · частей ' + (c.PiecesCount || 0) });
      const pieces = c.Pieces || {};
      const files: any[] = Array.isArray(t.file_stats) ? t.file_stats : [];
      const file = files.find((f) => f.id === src.index);
      const offset = file ? this.fileOffset(files, src.index) : 0;
      const dur = (this.probe && this.probe.durationSeconds) || (v && isFinite(v.duration) ? v.duration : 0);
      const rate = file && dur > 0 ? file.length / dur : 0;
      const readers: any[] = Array.isArray(c.Readers) ? c.Readers.slice(0, 3) : [];
      readers.forEach((r, i) => {
        let ready = 0;
        for (let p = r.Reader; p <= (r.End || r.Reader) && pieces[p] && pieces[p].Completed; p++) ready++;
        const at = file && pl ? (r.Reader * pl - offset) / file.length : 0;
        const ahead = ready * pl;
        rows.push({
          k: readers.length > 1 ? 'Чтение ' + (i + 1) : 'Чтение',
          v: 'часть ' + r.Reader + (at > 0 && at <= 1 ? ' (' + num(at * 100, 1) + '% файла)' : '') + ' · окно ' + r.Start + '–' + r.End,
        });
        rows.push({
          k: 'Готово впереди',
          v: ready + ' ' + (ready === 1 ? 'часть' : 'частей') + ' · ' + bytes(ahead) + (rate ? ' ≈ ' + span(ahead / rate) : ''),
          tone: rate && ahead / rate < 5 && !(v && v.paused) ? 'warn' : undefined,
        });
      });
      if (!readers.length) rows.push({ k: 'Чтение', v: 'сейчас никто не читает' });
    }
    const files: any[] = Array.isArray(t.file_stats) ? t.file_stats : [];
    const file = files.find((f) => f.id === src.index);
    if (file) rows.push({ k: 'Файл', v: '№' + file.id + ' из ' + files.length + ' · ' + bytes(file.length) + ' · ' + String(file.path || '').split('/').pop() });
    rows.push({ k: 'Раздача', v: bytes(t.torrent_size || 0) + ' · ' + src.hash });
    return {
      id: 'torrent',
      title: 'Торрент (TorrServer)',
      rows,
      sparks: [{ id: 'tor', label: 'Скорость торрента', unit: 'Мбит/с', values: this.tor.map((b) => b / 1e6), floor: 1, digits: 1 }],
    };
  }

  private fileSection(src: Source, v: any): Section {
    const rows: Row[] = [];
    const p = this.probe;
    if (!p) {
      rows.push({ k: 'Проба', v: this.probeErr ? 'не удалась: ' + this.probeErr : 'читаю дорожки…', tone: this.probeErr ? 'warn' : undefined });
      return { id: 'file', title: 'Файл и дорожки', rows, sparks: [] };
    }
    const tracks: any[] = p.tracks || [];
    rows.push({ k: 'Контейнер', v: (p.containerName || '—') + (p.durationSeconds ? ' · ' + clock(p.durationSeconds, p.durationSeconds >= 3600) : '') });
    tracks.filter((t) => t.type === 'video').slice(0, 2).forEach((t) => {
      const fps = t.frameRateDen ? t.frameRateNum / t.frameRateDen : 0;
      rows.push({
        k: 'Видео',
        v: [VIDEO[t.capsName] || t.codec || t.capsName, t.width && t.height ? t.width + '×' + t.height : '', fps ? num(fps, fps % 1 ? 3 : 0) + NB + 'к/с' : '', t.bitDepth ? t.bitDepth + NB + 'бит' : '', hdrOf(t)]
          .filter(Boolean).join(' · '),
      });
    });
    const audio = tracks.filter((t) => t.type === 'audio');
    let on = src.path === 'gst' ? src.audio : -1;
    if (v && v.__mxId && v.audioTracks) {
      for (let i = 0; i < v.audioTracks.length; i++) if (v.audioTracks[i].enabled) on = i;
    }
    const most = this.compact ? 5 : 8;
    audio.slice(0, most).forEach((t, i) => {
      rows.push({
        k: i === 0 ? 'Аудио (' + audio.length + ')' : '',
        v: (i === on ? '▶ ' : '') + (i + 1) + '. ' + [t.language, audioCodec(t), channels(t.channels || 0), t.title].filter(Boolean).join(' · '),
      });
    });
    if (audio.length > most) rows.push({ k: '', v: '… ещё ' + (audio.length - most) });
    const subs = tracks.filter((t) => t.type === 'subtitle');
    if (subs.length) {
      rows.push({
        k: 'Субтитры (' + subs.length + ')',
        v: subs.slice(0, 8).map((t) => [t.language, t.title].filter(Boolean).join(' ') || '?').join(', ') + (subs.length > 8 ? ', …' : ''),
      });
    }
    return { id: 'file', title: 'Файл и дорожки', rows, sparks: [] };
  }

  private device(): Section {
    const rows: Row[] = [];
    let platform = '';
    try { platform = String(Lampa.Platform.get() || ''); } catch (e) { platform = ''; }
    rows.push({ k: 'Платформа', v: [platform, browser()].filter(Boolean).join(' · ') });
    const app = this.app;
    if (app) rows.push({ k: 'Приложение', v: (app.app || 'Movixio') + ' ' + app.version + ' (' + app.code + ')' + (app.device ? ' · ' + app.device : '') });
    const dpr = window.devicePixelRatio || 1;
    rows.push({ k: 'Экран', v: Math.round(screen.width * dpr) + '×' + Math.round(screen.height * dpr) + ' · окно ' + window.innerWidth + '×' + window.innerHeight });
    const c = (navigator as any).connection;
    if (c) {
      rows.push({
        k: 'Сеть',
        v: [c.type && c.type !== 'unknown' ? c.type : '', c.effectiveType || '', c.downlink ? '≈' + num(c.downlink, 1) + NB + 'Мбит/с' : '', c.rtt ? 'RTT ' + c.rtt + NB + 'мс' : '', c.saveData ? 'экономия трафика' : '']
          .filter(Boolean).join(' · ') || '—',
      });
    }
    let lampa = '';
    try { lampa = String((Lampa.Manifest && (Lampa.Manifest.app_version || Lampa.Manifest.version)) || ''); } catch (e) { lampa = ''; }
    if (lampa) rows.push({ k: 'Lampa', v: lampa });
    return { id: 'device', title: 'Устройство', rows, sparks: [] };
  }
}

/** The panel as text, for a bug report (no account data: addresses lose their query). */
export function asText(sections: Section[]): string {
  const lines: string[] = ['Movixio · статистика воспроизведения · ' + new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'];
  sections.forEach((s) => {
    lines.push('', '[' + s.title + ']');
    s.rows.forEach((r) => lines.push((r.k ? r.k + ': ' : '    ') + r.v.replace(/ /g, ' ')));
    s.sparks.forEach((sp) => {
      const vals = sp.values.length ? sp.values : [0];
      const max = Math.max(...vals);
      const min = Math.min(...vals);
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      lines.push(sp.label + ' за ' + vals.length + ' с: мин ' + num(min, sp.digits) + ' · ср ' + num(avg, sp.digits) + ' · макс ' + num(max, sp.digits) + ' ' + sp.unit);
    });
  });
  return lines.join('\n');
}
