// Chromecast for the player (Google Cast Web Sender with the Default Media Receiver). The receiver fetches and
// plays the stream itself; our controls drive it while the video here waits, paused and muted. The episodes after
// the playing one are queued on the receiver, so it goes on to the next one by itself, also with the phone asleep.
//
// The receiver's item is the source of truth: when it moves on, the player here moves to the same episode (Lampa's
// own playlist switch, so its title, timeline and plugins follow), and its progress goes where the phone's own
// playback would put it (Lampa's timeline and the TimeCode sync, through the player's timeupdate events).

import {
  actions, cardKey, describe, episodeName, notify, playingNow, posterOf, publish, remoteState, setRemote, store, type CastPhase,
} from './bridge';
import { installNativeCast } from './cast-native';
import { placeText, T } from '../i18n';

declare const Lampa: any;
declare const cast: any;
declare const chrome: any;

const W = window as any;
const SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
const HLS = 'application/x-mpegurl';
/** Following episodes put on the receiver at once when their links need no request (torrents, our transcodes). */
const AHEAD = 10;
/** Seconds before an item's end the receiver may start loading the next one. */
const PRELOAD = 20;
/** How often the receiver's position is saved as the episode's progress while it plays. */
const SAVE_MS = 30000;

interface Entry {
  /** What is playing: "tmdb:1399|1x2", or the stream for a title without numbers. */
  key: string;
  url: string;
  /** The play data or playlist item it came from: its timeline gets the progress. */
  item: any;
  mi?: any;
}

let requested = false;
let ctx: any = null;
let rp: any = null;
let rpc: any = null;

let gen = 0;                 // bumps with every load and on disconnect: callbacks of an older one stop
let sent: Entry[] = [];      // what the receiver has queued (or, without queues, what we will load), in order
let current: Entry | null = null;
let list: any[] = [];        // the playlist the queue was built from (kept when the player closes)
let listCard = '';
let single = false;          // the receiver took no queue: we load the next item ourselves
let loading = false;
let headKey = '';            // after a load: until the receiver reports this item, what it reports is the old one
let headSince = 0;
let settleUntil = 0;         // right after the item changes, the receiver's clock may still be the old item's
let extending = false;
let last = { time: 0, duration: 0 };
let lastSaved = 0;
let lastTick = 0;
let wasPaused = true;

// the player here, while the receiver plays
let held = false;
let savedMuted: boolean | null = null;
let suspended = false;
let localSeen = { key: '', src: '' };

// ------------------------------------------------------------------ helpers

function absolute(u: string): string {
  try { return new URL(u, location.href).href; } catch (e) { return u; }
}

function video(): HTMLVideoElement | null {
  try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; }
}

function playdata(): any {
  try { return Lampa.Player.playdata() || null; } catch (e) { return null; }
}

function session(): any {
  try { return ctx ? ctx.getCurrentSession() : null; } catch (e) { return null; }
}

function media(): any {
  try { const s = session(); return s ? s.getMediaSession() : null; } catch (e) { return null; }
}

function connected(): boolean {
  if (!ctx) return false;
  try {
    const S = cast.framework.SessionState;
    const st = ctx.getSessionState();
    return st === S.SESSION_STARTED || st === S.SESSION_RESUMED;
  } catch (e) { return false; }
}

function deviceName(): string {
  try { const d = session() && session().getCastDevice(); return (d && d.friendlyName) || ''; } catch (e) { return ''; }
}

/** Per-request bits of a stream address that don't change what it is. */
function stripFlags(u: string): string {
  return String(u || '').replace(/([?&])(play|preload)(?=&|$)/g, '$1').replace(/[?&]+$/, '');
}

/** Same episode = same title and numbers; without numbers in a list, the stream itself. */
function keyOf(it: any, card: string, multi: boolean): string {
  const d = describe(it);
  if (d.episode) return card + '|' + (d.season || 0) + 'x' + d.episode;
  if (card && !multi) return card + '|film';
  return card + '|' + stripFlags(typeof it.url === 'string' ? it.url : '');
}

/** The address the receiver gets for an item. */
function sourceOf(it: any): string {
  let url = typeof it.url === 'string' ? it.url : '';
  if (!url) return '';
  url = absolute(url.replace(/([?&])preload(?=&|$)/, '$1play'));
  // a raw MKV from TorrServer: its sound is usually AC-3/DTS, which receivers don't play; GStreamer's remux it is
  const gst = W.lampac_gst;
  if (gst && typeof gst.startUrl === 'function' && /\/stream\/[^?]*\.mkv\?/i.test(url) && /[?&]link=/.test(url)) {
    try { url = absolute(gst.startUrl(url, 0)); } catch (e) { /* the raw file then */ }
  }
  return url;
}

type Seg = 'fmp4' | 'ts' | '';

function kindOf(url: string): { type: string; seg: Seg } {
  if (/\/gst\/(start\.m3u8|\d+\/)/.test(url)) return { type: HLS, seg: 'fmp4' };   // our remux: fMP4 HLS
  if (/\/abr\/master\.m3u8/.test(url)) return { type: HLS, seg: 'ts' };            // our transcode: MPEG-TS HLS
  if (/\.m3u8/i.test(url)) return { type: HLS, seg: '' };
  if (/\.mpd/i.test(url)) return { type: 'application/dash+xml', seg: '' };
  if (/\.webm(\?|$)/i.test(url)) return { type: 'video/webm', seg: '' };
  return { type: 'video/mp4', seg: '' };
}

const sniffed: Record<string, Seg> = {};

function fetchText(url: string): Promise<{ text: string; url: string }> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = window.setTimeout(() => { if (ctl) ctl.abort(); }, 4000);
  return fetch(url, { signal: ctl ? ctl.signal : undefined, credentials: 'omit' })
    .then((r) => (r.ok ? r.text().then((text) => ({ text, url: r.url || url })) : { text: '', url }))
    .finally(() => clearTimeout(timer));
}

/** An HLS stream of someone else's: fMP4 segments (#EXT-X-MAP) need saying so, MPEG-TS is the receiver's default. */
async function segmentFormat(url: string): Promise<Seg> {
  let host = '';
  try { host = new URL(url).host; } catch (e) { /* relative */ }
  if (host && sniffed[host]) return sniffed[host];
  let seg: Seg = 'ts';
  try {
    const master = await fetchText(url);
    if (/#EXT-X-MAP/i.test(master.text)) seg = 'fmp4';
    else {
      const m = /#EXT-X-STREAM-INF[^\n]*\n\s*([^#\s][^\r\n]*)/i.exec(master.text);
      if (m) {
        const variant = await fetchText(new URL(m[1].trim(), master.url).href);
        if (/#EXT-X-MAP/i.test(variant.text)) seg = 'fmp4';
      }
    }
  } catch (e) { /* can't look: the default */ }
  if (host) sniffed[host] = seg;
  return seg;
}

async function prepare(e: Entry) {
  const m = chrome.cast.media;
  const kind = kindOf(e.url);
  const seg = kind.type === HLS && !kind.seg ? await segmentFormat(e.url) : kind.seg;
  const mi = new m.MediaInfo(e.url, kind.type);
  mi.contentUrl = e.url;
  mi.streamType = m.StreamType.BUFFERED;
  if (seg === 'fmp4') {
    mi.hlsSegmentFormat = m.HlsSegmentFormat.FMP4;
    mi.hlsVideoSegmentFormat = m.HlsVideoSegmentFormat.FMP4;
  }
  const d = describe(e.item);
  let md: any;
  if (d.episode) {
    md = new m.TvShowMediaMetadata();
    md.seriesTitle = d.title;
    md.title = d.name || episodeName(d.season, d.episode, d.to) || placeText(0, Number(d.episode) || 0, d.to);
    if (d.season) md.season = d.season;
    md.episode = d.episode;
  } else {
    md = new m.MovieMediaMetadata();
    md.title = d.title;
  }
  const poster = posterOf(d.card);
  if (poster) md.images = [new chrome.cast.Image(absolute(poster))];
  mi.metadata = md;
  mi.customData = { lpx: e.key };
  e.mi = mi;
}

function queueItem(e: Entry, start: number): any {
  const qi = new chrome.cast.media.QueueItem(e.mi);
  qi.autoplay = true;
  qi.preloadTime = PRELOAD;
  qi.startTime = Math.max(0, start);
  return qi;
}

function queueLoad(entries: Entry[], start: number): Promise<any> {
  return new Promise((resolve, reject) => {
    const obj = session() && session().getSessionObj();
    if (!obj || typeof obj.queueLoad !== 'function') { reject(new Error('no queue')); return; }
    const req = new chrome.cast.media.QueueLoadRequest(entries.map((e, i) => queueItem(e, i === 0 ? start : 0)));
    req.startIndex = 0;
    req.repeatMode = chrome.cast.media.RepeatMode.OFF;
    obj.queueLoad(req, resolve, reject);
  });
}

function loadOne(e: Entry, start: number): Promise<any> {
  const s = session();
  if (!s) return Promise.reject(new Error('no session'));
  const req = new chrome.cast.media.LoadRequest(e.mi);
  req.autoplay = true;
  req.currentTime = Math.max(0, start);
  return s.loadMedia(req);
}

function append(e: Entry): Promise<boolean> {
  return new Promise((resolve) => {
    const m = media();
    if (!m || typeof m.queueAppendItem !== 'function') { resolve(false); return; }
    m.queueAppendItem(queueItem(e, 0), () => resolve(true), () => resolve(false));
  });
}

/** A playlist item's link that the source asks its server for only when it's played (Lampa's url(call)). */
function resolveUrl(it: any): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof it.url === 'string') { resolve(!!it.url); return; }
    if (typeof it.url !== 'function') { resolve(false); return; }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(typeof it.url === 'string' && !!it.url);
    };
    const timer = window.setTimeout(finish, 30000);
    try { it.url(finish); } catch (e) { finish(); }
    // the source opened Lampa's full-screen loader for its request; this one runs in the background, so it goes
    // (only when it is up: stop() hands the keys to whatever had them when the last loader opened)
    try {
      if (!done && Lampa.Controller.enabled().name === 'loading') Lampa.Loading.stop();
    } catch (e) { /* no loader */ }
  });
}

// ------------------------------------------------------------------ progress

function save(e: Entry | null, time: number, duration: number, final: boolean) {
  if (!e || !(duration > 0) || !(time >= 0)) return;
  const tl = e.item && e.item.timeline;
  if (!tl || typeof tl.handler !== 'function') return;
  // played into the credits before the receiver moved on: watched
  if (final && duration - time < Math.min(60, duration * 0.05)) time = duration;
  const percent = Math.min(100, Math.round(time / duration * 100));
  tl.time = time;
  tl.duration = duration;
  tl.percent = percent;
  try { tl.handler(percent, time, duration); } catch (x) { /* storage full */ }
}

// ------------------------------------------------------------------ the player here

const controls = {
  playPause() { if (rpc) rpc.playOrPause(); },
  seek(t: number) {
    if (!rp || !rpc) return;
    rp.currentTime = t;
    rpc.seek();
  },
  setVolume(v: number) {
    if (!rp || !rpc) return;
    if (rp.isMuted && v > 0) rpc.muteOrUnmute();
    rp.volumeLevel = v;
    rpc.setVolumeLevel();
  },
  toggleMute() { if (rpc) rpc.muteOrUnmute(); },
};

/** The receiver plays: the video here waits, paused, muted and (hls.js) without loading. */
function hold() {
  if (!held) {
    held = true;
    setRemote(controls);
  }
  const v = video();
  if (v) {
    if (savedMuted === null) savedMuted = v.muted;
    v.muted = true;
    if (!v.paused) { try { Lampa.PlayerVideo.pause(); } catch (e) { v.pause(); } }
    if (!suspended && v.paused && v.currentTime > 0 && v.readyState > 0) {
      try { suspended = !!Lampa.PlayerVideo.suspend(); } catch (e) { /* older Lampa */ }
    }
  }
  tick();
}

/** Back to the video here; at the receiver's position when it was playing the same episode. */
function release(at: number) {
  if (!held) return;
  held = false;
  setRemote(null);
  const v = video();
  if (!v) { savedMuted = null; suspended = false; return; }
  if (savedMuted !== null) v.muted = savedMuted;
  savedMuted = null;
  const go = () => { if (at > 0) actions.seek(at); };
  // a detached hls.js comes back on its own seek: ours goes after it
  if (suspended && v.readyState === 0) {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      v.removeEventListener('seeked', onSeeked);
      clearTimeout(timer);
      go();
    };
    const onSeeked = () => { window.setTimeout(finish, 50); };
    v.addEventListener('seeked', onSeeked);
    const timer = window.setTimeout(finish, 20000);
    suspended = false;
    try { Lampa.PlayerVideo.resume(); } catch (e) { finish(); }
  } else {
    suspended = false;
    go();
  }
}

// ------------------------------------------------------------------ loading the receiver

function startTimeFor(data: any, key: string): number {
  // the receiver already plays this episode (another quality or voice): on from where it is
  if (current && current.key === key && last.time > 0) return last.time;
  const v = video();
  const here = v && v.currentTime > 3 ? v.currentTime : 0;
  const tl = data && data.timeline;
  let saved = 0;
  try {
    if (tl && Number(tl.time) > 10 && Number(tl.percent) < 90 && Lampa.Storage.field('player_timecode') !== 'again') saved = Number(tl.time);
  } catch (e) { /* no storage */ }
  return Math.max(here, saved);
}

/** Put `first` on the receiver at `startTime`, with the ready episodes after it (list[at + 1...]) queued. */
async function load(first: any, at: number, pl: any[], card: string, startTime: number) {
  const my = ++gen;
  const multi = pl.length > 1;
  const head: Entry = { key: keyOf(first, card, multi), url: sourceOf(first), item: first };
  if (!head.url) return;
  const entries = [head];
  if (at >= 0) {
    for (let i = at + 1; i < pl.length && entries.length <= AHEAD; i++) {
      const it = pl[i];
      if (typeof it.url !== 'string' || !it.url) break;   // asked for when its turn comes near (extend)
      entries.push({ key: keyOf(it, card, multi), url: sourceOf(it), item: it });
    }
  }
  save(current, last.time, last.duration, false);
  list = pl;
  listCard = card;
  sent = entries;
  current = head;
  last = { time: startTime, duration: 0 };
  loading = true;
  single = false;
  tick();
  try {
    await Promise.all(entries.map(prepare));
    if (my !== gen) return;
    try {
      await queueLoad(entries, startTime);
    } catch (e) {
      if (my !== gen) return;
      // a receiver that takes no queues: the one item now, the next one by us when it ends
      await loadOne(head, startTime);
      single = true;
    }
  } catch (e) {
    if (my !== gen) return;
    loading = false;
    notify(T('Устройство не смогло открыть видео'));
    tick();
    return;
  }
  if (my !== gen) return;
  loading = false;
  headKey = head.key;
  headSince = Date.now();
  lastSaved = Date.now();
  tick();
  extend();
}

function indexIn(pl: any[], e: Entry): number {
  const i = pl.indexOf(e.item);
  if (i >= 0) return i;
  const multi = pl.length > 1;
  return pl.findIndex((it) => keyOf(it, listCard, multi) === e.key);
}

/** Keep the next episodes queued: ready links up to AHEAD, links still to ask for one at a time. */
async function extend() {
  if (extending || loading || !current) return;
  extending = true;
  const my = gen;
  try {
    for (;;) {
      if (my !== gen || !current) return;
      const ahead = sent.length - 1 - sent.indexOf(current);
      const i = indexIn(list, sent[sent.length - 1]);
      if (i < 0 || i + 1 >= list.length) return;
      const it = list[i + 1];
      const lazy = typeof it.url !== 'string';
      if (ahead >= (lazy ? 1 : AHEAD)) return;
      if (lazy && !(await resolveUrl(it))) return;
      if (my !== gen) return;
      const e: Entry = { key: keyOf(it, listCard, list.length > 1), url: sourceOf(it), item: it };
      if (!e.url) return;
      await prepare(e);
      if (my !== gen) return;
      if (!single && !(await append(e))) return;
      if (my !== gen) return;
      sent.push(e);
    }
  } catch (e) {
    /* the queue stays as it is */
  } finally {
    extending = false;
  }
}

/** Match the receiver to the player here. Runs on every play, source change and connect. */
function sync() {
  if (!connected() || !store.get().open) return;
  const data = playdata();
  if (!data || typeof data.url !== 'string' || !data.url) return;    // a link still being asked for
  const card = cardKey();
  const { list: pl, pos } = playingNow();
  const key = keyOf(data, card, pl.length > 1);
  const src = sourceOf(data);
  // where the video here is, before hold() lets go of its stream (a detached video reads 0)
  const start = localSeen.key !== key ? startTimeFor(data, key) : 0;
  hold();
  if (localSeen.key !== key) {
    localSeen = { key, src };
    // the receiver plays it already: we followed it here, or it was on before the player opened
    if (current && current.key === key) return;
    load(data, pos, pl, card, start);
    return;
  }
  if (localSeen.src !== src) {
    // the same episode in another quality, voice or flow
    localSeen.src = src;
    if (current && current.key === key && current.url !== src) load(data, pos, pl, card, last.time);
  }
}

/** The receiver moved on (the next episode by itself): the player here follows. */
function follow(e: Entry) {
  if (!store.get().open) return;
  const data = playdata();
  const { list: pl, pos } = playingNow();
  const multi = pl.length > 1;
  const card = cardKey();
  if (data && keyOf(data, card, multi) === e.key) return;
  let target = pl.indexOf(e.item) >= 0 ? e.item : null;
  if (!target) target = pl.find((it) => keyOf(it, card, multi) === e.key) || null;
  if (!target || typeof target.url !== 'string') return;
  try { Lampa.PlayerPlaylist.listener.send('select', { playlist: pl, item: target, position: pos }); } catch (x) { /* no playlist */ }
}

// ------------------------------------------------------------------ receiver events

/** Which of our entries the receiver reports playing; null for something else (or nothing). */
function reported(): Entry | null {
  const mi = rp && rp.mediaInfo;
  if (!mi) return null;
  const key = mi.customData && mi.customData.lpx;
  const url = mi.contentUrl || mi.contentId;
  return (key && sent.find((s) => s.key === key)) || sent.find((s) => s.url === url) || null;
}

/** Still waiting for the receiver to report what we just loaded (until then it reports the item before). */
function unconfirmed(): boolean {
  if (!headKey) return false;
  const e = reported();
  if ((e && e.key === headKey) || Date.now() - headSince > 8000) { headKey = ''; return false; }
  return true;
}

/** Checked on every report of the receiver: did it move on to another of our entries (the next one by itself)? */
function checkItem() {
  if (!rp || loading || unconfirmed()) return;
  const e = reported();
  if (!e || e === current) return;
  save(current, last.time, last.duration, true);
  current = e;
  last = { time: 0, duration: 0 };
  lastSaved = Date.now();
  settleUntil = Date.now() + 1500;
  follow(e);
  extend();
}

function onStateChange() {
  if (!rp || loading || unconfirmed()) return;
  const m = media();
  const PS = chrome.cast.media.PlayerState;
  const IR = chrome.cast.media.IdleReason;
  if (rp.playerState !== PS.IDLE || !m) return;
  if (m.idleReason === IR.ERROR) { notify(T('Устройство не смогло воспроизвести видео')); return; }
  if (m.idleReason !== IR.FINISHED || !current) return;
  // the end of what the receiver had: the next episode, when the playlist has one
  save(current, last.duration, last.duration, true);
  const at = sent.indexOf(current);
  const planned = at >= 0 ? sent[at + 1] : null;
  if (planned && !single) return;            // the receiver goes on by itself
  const i = indexIn(list, current);
  const next = i >= 0 ? list[i + 1] : null;
  if (!next) return;
  const card = listCard;
  const pl = list;
  resolveUrl(next).then((ok) => { if (ok && connected()) load(next, i + 1, pl, card, 0); });
}

let scheduled = false;

function schedule() {
  if (scheduled) return;
  scheduled = true;
  Promise.resolve().then(() => { scheduled = false; tick(); });
}

function tick() {
  if (!rp) return;
  const PS = chrome.cast.media.PlayerState;
  const loaded = !!rp.isMediaLoaded;
  const time = loaded ? Number(rp.currentTime) || 0 : 0;
  const duration = loaded ? Number(rp.duration) || 0 : 0;
  const paused = !loaded || !!rp.isPaused || rp.playerState === PS.IDLE;
  const now = Date.now();
  checkItem();
  const settled = now >= settleUntil;
  if (current && loaded && duration > 0 && !loading && settled) last = { time, duration };
  if (held) {
    remoteState({
      time: loading ? last.time : time,
      duration: loading ? last.duration : duration,
      paused: loading ? false : paused,
      loading: loading || rp.playerState === PS.BUFFERING,
      volume: typeof rp.volumeLevel === 'number' ? rp.volumeLevel : 1,
      muted: !!rp.isMuted,
    });
    // the position goes where the phone's own playback would send it: Lampa's timeline, TimeCode's sync
    if (!paused && !loading && settled && duration > 0 && current && localSeen.key === current.key && now - lastTick >= 1000) {
      lastTick = now;
      try { Lampa.PlayerVideo.listener.send('timeupdate', { duration, current: time }); } catch (e) { /* no player */ }
    }
  }
  if (current && !loading && settled && duration > 0 && ((!paused && now - lastSaved >= SAVE_MS) || (paused && !wasPaused))) {
    lastSaved = now;
    save(current, time, duration, false);
  }
  wasPaused = paused;
}

function onRemote(ev: any) {
  const field = ev && ev.field;
  if (field === 'playerState' || field === 'isMediaLoaded') onStateChange();
  schedule();
}

// ------------------------------------------------------------------ session

function phase() {
  let p: CastPhase = 'none';
  try {
    const CS = cast.framework.CastState;
    const s = ctx ? ctx.getCastState() : '';
    if (s === CS.CONNECTED) p = 'on';
    else if (s === CS.CONNECTING) p = 'connecting';
    else if (s === CS.NOT_CONNECTED) p = 'off';
  } catch (e) { /* no sdk */ }
  publish({ cast: p, castDevice: p === 'on' ? deviceName() : '' });
}

function onConnected() {
  phase();
  sync();
}

function onDisconnected() {
  gen++;
  save(current, last.time, last.duration, false);
  const at = current && localSeen.key === current.key ? last.time : 0;
  sent = [];
  current = null;
  list = [];
  single = false;
  loading = false;
  headKey = '';
  localSeen = { key: '', src: '' };
  last = { time: 0, duration: 0 };
  release(at);
}

function onSession(e: any) {
  const S = cast.framework.SessionState;
  const st = e && e.sessionState;
  if (st === S.SESSION_STARTED || st === S.SESSION_RESUMED) onConnected();
  else if (st === S.SESSION_ENDED) onDisconnected();
  else if (st === S.SESSION_START_FAILED) notify(T('Не удалось подключиться к устройству'));
  phase();
}

function wireLocal() {
  // after Lampa has the video going; a playlist switch (and a source plugin) sets the playlist right after the play,
  // so the look at it waits for that
  Lampa.Player.listener.follow('ready', () => { window.setTimeout(() => { if (connected()) sync(); }, 0); });
  // a playlist that arrives after the play: the episodes after the playing one go on the receiver's queue
  try {
    Lampa.PlayerPlaylist.listener.follow('set', () => {
      window.setTimeout(() => {
        if (!connected() || !current || loading || !store.get().open || localSeen.key !== current.key) return;
        const { list: pl } = playingNow();
        if (pl.length < 2 || pl === list) return;
        list = pl;
        listCard = cardKey();
        extend();
      }, 0);
    });
  } catch (e) { /* older Lampa */ }
  // a switch of episode closes and reopens the player; the receiver goes on either way
  Lampa.Player.listener.follow('destroy', () => {
    held = false;
    savedMuted = null;
    suspended = false;
    localSeen = { key: '', src: '' };
  });
  const V = Lampa.PlayerVideo.listener;
  V.follow('play', () => { if (held) hold(); });
  V.follow('canplay', () => { if (held) hold(); });
  // another quality, voice or flow loads a new source into the same player
  V.follow('loadeddata', () => { if (connected()) sync(); });
  V.follow('destroy', () => { suspended = false; });
}

function setup() {
  if (ctx) return;
  try {
    const fw = cast.framework;
    ctx = fw.CastContext.getInstance();
    ctx.setOptions({
      receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
    });
    rp = new fw.RemotePlayer();
    rpc = new fw.RemotePlayerController(rp);
    ctx.addEventListener(fw.CastContextEventType.CAST_STATE_CHANGED, phase);
    ctx.addEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, onSession);
    rpc.addEventListener(fw.RemotePlayerEventType.ANY_CHANGE, onRemote);
    wireLocal();
    phase();
    if (connected()) onConnected();   // a session kept from before a reload of the page
  } catch (e) {
    ctx = null;
    console.warn('[player-ui] cast', e);
  }
}

/** The SDK can call back "available" a moment before chrome.cast is filled in (seen in desktop Chrome):
 *  wait for it up to 5 s instead of failing; a browser that never gets it just has no Cast button. */
function setupWhenReady(tries: number) {
  if (W.chrome && W.chrome.cast && W.chrome.cast.media && W.cast && W.cast.framework) { setup(); return; }
  if (tries > 0) setTimeout(() => setupWhenReady(tries - 1), 250);
}

// ------------------------------------------------------------------ api

/** Loads Google's Cast SDK (Chrome on desktop and Android only; Lampa's apps and TVs have no Cast in their web view). */
export function initCast() {
  if (requested) return;
  requested = true;
  // the Movixio app: its own Cast (Google Play services) under the same objects
  if (installNativeCast()) { setup(); return; }
  const ua = navigator.userAgent;
  if (!W.chrome || /; wv\)|Electron\//.test(ua)) return;
  try { if (Lampa.Platform.is('android') || Lampa.Platform.tv()) return; } catch (e) { /* unknown platform */ }
  const prev = W.__onGCastApiAvailable;
  W.__onGCastApiAvailable = (ok: boolean) => {
    if (typeof prev === 'function') { try { prev(ok); } catch (e) { /* theirs */ } }
    if (ok) setupWhenReady(20);
  };
  const s = document.createElement('script');
  s.src = SDK;
  s.async = true;
  document.head.appendChild(s);
}

/** Chrome's own device picker; the session that starts takes over the playing title. */
export function startCast() {
  if (!ctx) return;
  try {
    ctx.requestSession().then(() => { /* SESSION_STARTED does the rest */ }, (err: any) => {
      if (err && err !== 'cancel') notify(T('Не удалось подключиться к устройству'));
    });
  } catch (e) { /* not ready */ }
}

/** Stop the receiver and come back here, at its position. */
export function stopCast() {
  if (!ctx) return;
  try { ctx.endCurrentSession(true); } catch (e) { /* gone */ }
}
