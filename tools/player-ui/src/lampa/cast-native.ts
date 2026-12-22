// Chromecast in the Movixio app. Android's WebView has no Cast; the app has Google's (window.MovixioCast). This puts
// the parts of the Cast Web Sender that cast.ts uses (cast.framework's context, remote player and its controller,
// chrome.cast.media's requests and metadata) on top of the app's, so the same code drives the receiver from Chrome
// and from the app. The app's events come as window.__mxc(type, data).

declare const Lampa: any;

const W = window as any;

interface NativeCast {
  available(): boolean;
  state(): string;
  discover(on: boolean): void;
  pick(): void;
  end(stop: boolean): void;
  load(json: string, cb: number): void;
  append(json: string, cb: number): void;
  toggle(): void;
  seek(sec: number): void;
  volume(v: number): void;
  mute(m: boolean): void;
}

function native(): NativeCast | null {
  const n = W.MovixioCast;
  return n && typeof n.load === 'function' ? n : null;
}

type Fn = (e?: any) => void;

class Emitter {
  private map: Record<string, Fn[]> = {};
  addEventListener(type: string, fn: Fn) { (this.map[type] = this.map[type] || []).push(fn); }
  removeEventListener(type: string, fn: Fn) { const l = this.map[type]; if (l) this.map[type] = l.filter((f) => f !== fn); }
  emit(type: string, e: any) {
    (this.map[type] || []).slice().forEach((f) => { try { f(e); } catch (x) { console.warn('[player-ui] cast', x); } });
  }
}

// ------------------------------------------------------------------ the Web Sender's names and values

const SessionState = {
  NO_SESSION: 'NO_SESSION', SESSION_STARTING: 'SESSION_STARTING', SESSION_STARTED: 'SESSION_STARTED',
  SESSION_START_FAILED: 'SESSION_START_FAILED', SESSION_ENDING: 'SESSION_ENDING', SESSION_ENDED: 'SESSION_ENDED',
  SESSION_RESUMED: 'SESSION_RESUMED',
};
const CastState = { NO_DEVICES_AVAILABLE: 'NO_DEVICES_AVAILABLE', NOT_CONNECTED: 'NOT_CONNECTED', CONNECTING: 'CONNECTING', CONNECTED: 'CONNECTED' };
const CastContextEventType = { CAST_STATE_CHANGED: 'caststatechanged', SESSION_STATE_CHANGED: 'sessionstatechanged' };
const RemotePlayerEventType = { ANY_CHANGE: 'anyChanged' };
const PlayerState = { IDLE: 'IDLE', PLAYING: 'PLAYING', PAUSED: 'PAUSED', BUFFERING: 'BUFFERING' };
const IdleReason = { CANCELLED: 'CANCELLED', INTERRUPTED: 'INTERRUPTED', FINISHED: 'FINISHED', ERROR: 'ERROR' };

class MediaInfo {
  contentId: string;
  contentType: string;
  contentUrl?: string;
  streamType = 'BUFFERED';
  hlsSegmentFormat?: string;
  hlsVideoSegmentFormat?: string;
  metadata: any = null;
  customData: any = null;
  constructor(contentId: string, contentType: string) { this.contentId = contentId; this.contentType = contentType; }
}

class GenericMediaMetadata { metadataType = 0; title?: string; images?: any[]; }
class MovieMediaMetadata { metadataType = 1; title?: string; images?: any[]; }
class TvShowMediaMetadata { metadataType = 2; seriesTitle?: string; title?: string; season?: number; episode?: number; images?: any[]; }
class Image { url: string; constructor(url: string) { this.url = url; } }
class QueueItem { media: any; autoplay = true; preloadTime = 0; startTime = 0; constructor(media: any) { this.media = media; } }
class QueueLoadRequest { items: any[]; startIndex = 0; repeatMode = 'REPEAT_OFF'; constructor(items: any[]) { this.items = items; } }
class LoadRequest { media: any; autoplay = true; currentTime = 0; constructor(media: any) { this.media = media; } }

// ------------------------------------------------------------------ the app's state, as the page sees it

let st = { cast: CastState.NO_DEVICES_AVAILABLE, session: SessionState.NO_SESSION, device: '' };
let hasMedia = false;
let idle = '';
let callSeq = 0;
const calls: Record<number, { ok?: Fn; err?: Fn }> = {};
let pending: { resolve: Fn; reject: Fn } | null = null;

/** An item for the app: the address, its kind and HLS segments, the title and picture, where it starts. */
function item(mi: any, start: number, autoplay: boolean, preload: number) {
  const md = (mi && mi.metadata) || {};
  return {
    url: mi.contentUrl || mi.contentId,
    type: mi.contentType || 'video/mp4',
    seg: mi.hlsSegmentFormat || '',
    vseg: mi.hlsVideoSegmentFormat || '',
    meta: {
      kind: md.metadataType === 2 ? 'tv' : md.metadataType === 1 ? 'movie' : 'generic',
      title: md.title || '',
      series: md.seriesTitle || '',
      season: Number(md.season) || 0,
      episode: Number(md.episode) || 0,
      images: (md.images || []).map((i: any) => i && i.url).filter(Boolean),
    },
    custom: mi.customData || null,
    start: Math.max(0, Number(start) || 0),
    autoplay: autoplay !== false,
    preload: Math.max(0, Number(preload) || 0),
  };
}

function call(kind: 'load' | 'append', data: any, ok?: Fn, err?: Fn) {
  const n = native();
  if (!n) { if (err) err('session_error'); return; }
  const id = ++callSeq;
  calls[id] = { ok, err };
  try { n[kind](JSON.stringify(data), id); } catch (e) { delete calls[id]; if (err) err('session_error'); }
}

class RemotePlayer {
  isConnected = false;
  isMediaLoaded = false;
  currentTime = 0;
  duration = 0;
  isPaused = false;
  playerState: string | null = null;
  volumeLevel = 1;
  isMuted = false;
  canPause = true;
  canSeek = true;
  displayName = '';
  mediaInfo: any = null;
}

const controllers: RemotePlayerController[] = [];

class RemotePlayerController extends Emitter {
  player: RemotePlayer;
  constructor(p: RemotePlayer) { super(); this.player = p; controllers.push(this); }
  playOrPause() { const n = native(); if (n) n.toggle(); }
  seek() { const n = native(); if (n) n.seek(Number(this.player.currentTime) || 0); }
  muteOrUnmute() { const n = native(); if (n) n.mute(!this.player.isMuted); }
  setVolumeLevel() { const n = native(); if (n) n.volume(Math.max(0, Math.min(1, Number(this.player.volumeLevel) || 0))); }
  stop() { context.endCurrentSession(true); }
}

function same(a: any, b: any): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
}

function set(c: RemotePlayerController, field: string, value: any) {
  const p = c.player as any;
  if (same(p[field], value)) return;
  p[field] = value;
  c.emit(RemotePlayerEventType.ANY_CHANGE, { type: RemotePlayerEventType.ANY_CHANGE, field, value });
}

function onMedia(d: any) {
  hasMedia = !!(d && d.has);
  idle = (hasMedia && d.idle) || '';
  const state = hasMedia ? String(d.state || PlayerState.IDLE) : null;
  const mi = hasMedia && d.url ? { contentId: d.url, contentUrl: d.url, customData: d.custom || null } : null;
  controllers.forEach((c) => {
    // the item first, whether it is loaded before how it plays: a finished item reads IDLE only once
    set(c, 'mediaInfo', mi);
    set(c, 'isMediaLoaded', hasMedia && state !== PlayerState.IDLE);
    set(c, 'playerState', state);
    set(c, 'isPaused', state === PlayerState.PAUSED);
    set(c, 'duration', hasMedia ? Number(d.duration) || 0 : 0);
    set(c, 'currentTime', hasMedia ? Number(d.time) || 0 : 0);
    if (typeof d.volume === 'number') set(c, 'volumeLevel', d.volume);
    if (typeof d.muted === 'boolean') set(c, 'isMuted', d.muted);
  });
}

const mediaSession = {
  get idleReason() { return idle || null; },
  queueAppendItem(qi: any, ok?: Fn, err?: Fn) {
    call('append', item(qi.media, qi.startTime, qi.autoplay, qi.preloadTime), ok, err);
  },
};

const sessionObj = {
  queueLoad(req: any, ok?: Fn, err?: Fn) {
    const items = (req.items || []).map((qi: any) => item(qi.media, qi.startTime, qi.autoplay, qi.preloadTime));
    call('load', { items, start: req.startIndex || 0, queue: true }, ok, err);
  },
};

const session = {
  getMediaSession: () => (hasMedia ? mediaSession : null),
  getCastDevice: () => ({ friendlyName: st.device }),
  getSessionObj: () => sessionObj,
  getSessionState: () => st.session,
  loadMedia: (req: any) => new Promise((resolve, reject) => {
    call('load', { items: [item(req.media, req.currentTime, req.autoplay, 0)], start: 0, queue: false }, resolve, reject);
  }),
  endSession: (stop: boolean) => { const n = native(); if (n) n.end(!!stop); },
};

class CastContext extends Emitter {
  setOptions() { /* the app's own options: Google's Default Media Receiver */ }
  getCastState() { return st.cast; }
  getSessionState() { return st.session; }
  getCurrentSession() { return st.session === SessionState.SESSION_STARTED || st.session === SessionState.SESSION_RESUMED ? session : null; }
  /** The app's device list; resolves when the chosen device's session starts. */
  requestSession() {
    return new Promise((resolve, reject) => {
      const n = native();
      if (!n) { reject('session_error'); return; }
      if (pending) pending.reject('cancel');
      pending = { resolve, reject };
      try { n.pick(); } catch (e) { pending = null; reject('session_error'); }
    });
  }
  endCurrentSession(stop: boolean) { const n = native(); if (n) n.end(!!stop); }
}

const context = new CastContext();

function onState(d: any) {
  if (!d) return;
  const prev = st;
  st = { cast: d.cast || prev.cast, session: d.session || prev.session, device: d.device || '' };
  if (st.session !== prev.session) {
    const on = st.session === SessionState.SESSION_STARTED || st.session === SessionState.SESSION_RESUMED;
    if (st.session === SessionState.SESSION_ENDED || st.session === SessionState.SESSION_START_FAILED) {
      hasMedia = false;
      idle = '';
    }
    controllers.forEach((c) => { c.player.isConnected = on; c.player.displayName = on ? st.device : ''; });
    context.emit(CastContextEventType.SESSION_STATE_CHANGED, { type: CastContextEventType.SESSION_STATE_CHANGED, sessionState: st.session, session: context.getCurrentSession(), errorCode: null });
    if (pending && on) { pending.resolve(null); pending = null; }
    else if (pending && st.session === SessionState.SESSION_START_FAILED) { pending.reject('session_error'); pending = null; }
  }
  if (st.cast !== prev.cast) context.emit(CastContextEventType.CAST_STATE_CHANGED, { type: CastContextEventType.CAST_STATE_CHANGED, castState: st.cast });
}

function receive(type: string, d: any) {
  switch (type) {
    case 'state': onState(d); break;
    case 'media': onMedia(d); break;
    case 'picked':
      // the list closed without a device
      if (pending && !(d && d.ok)) { pending.reject('cancel'); pending = null; }
      break;
    case 'result': {
      const c = d && calls[d.cb];
      if (!c) break;
      delete calls[d.cb];
      if (d.ok) { if (c.ok) c.ok(null); } else if (c.err) c.err({ code: 'session_error', description: String(d.code) });
      break;
    }
  }
}

let installed = false;

/** In the app with Google Play services: the Web Sender's objects for cast.ts, on the app's Cast. */
export function installNativeCast(): boolean {
  if (installed) return true;
  const n = native();
  if (!n) return false;
  try { if (!n.available()) return false; } catch (e) { return false; }
  installed = true;
  W.__mxc = receive;
  try { onState(JSON.parse(n.state())); } catch (e) { /* the app tells it soon */ }
  W.cast = {
    framework: {
      CastContext: { getInstance: () => context },
      RemotePlayer,
      RemotePlayerController,
      SessionState,
      CastState,
      CastContextEventType,
      RemotePlayerEventType,
    },
  };
  const ch = W.chrome || (W.chrome = {});
  ch.cast = {
    AutoJoinPolicy: { TAB_AND_ORIGIN_SCOPED: 'tab_and_origin_scoped', ORIGIN_SCOPED: 'origin_scoped', PAGE_SCOPED: 'page_scoped' },
    Image,
    media: {
      DEFAULT_MEDIA_RECEIVER_APP_ID: 'CC1AD845',
      MediaInfo,
      GenericMediaMetadata,
      MovieMediaMetadata,
      TvShowMediaMetadata,
      QueueItem,
      QueueLoadRequest,
      LoadRequest,
      StreamType: { BUFFERED: 'BUFFERED', LIVE: 'LIVE', OTHER: 'OTHER' },
      HlsSegmentFormat: { AAC: 'aac', AC3: 'ac3', MP3: 'mp3', TS: 'ts', TS_AAC: 'ts_aac', E_AC3: 'e-ac3', FMP4: 'fmp4' },
      HlsVideoSegmentFormat: { MPEG2_TS: 'mpeg2_ts', FMP4: 'fmp4' },
      RepeatMode: { OFF: 'REPEAT_OFF', ALL: 'REPEAT_ALL', SINGLE: 'REPEAT_SINGLE', ALL_AND_SHUFFLE: 'REPEAT_ALL_AND_SHUFFLE' },
      PlayerState,
      IdleReason,
    },
  };
  // the app looks for devices while the player is open (as Chrome's cast button does while it is on screen); this
  // runs as a player opens (cast.ts's initCast), so the search starts now
  try { n.discover(true); } catch (e) { /* app gone */ }
  try {
    Lampa.Player.listener.follow('start', () => { try { n.discover(true); } catch (e) { /* app gone */ } });
    Lampa.Player.listener.follow('destroy', () => {
      window.setTimeout(() => {
        let open = false;
        try { open = !!Lampa.Player.opened(); } catch (e) { /* older Lampa */ }
        if (!open) { try { n.discover(false); } catch (e) { /* app gone */ } }
      }, 0);
    });
  } catch (e) { /* no player */ }
  return true;
}
