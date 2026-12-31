// Another quality, sound, release or source takes over while the video goes on: the new one is loaded in a <video> of its
// own, out of sight and without sound, at the second the person is at. When it can play and stands at the same second, it
// takes the place of the old one between two frames. A link that does not open changes nothing: what plays plays on.
//
// Lampa keeps its <video> and its hls.js to itself and always makes new ones, so the ready pair is given to it at the
// moment it asks for them (adopt): everything Lampa and the plugins do for a new video happens as usual, only without
// the wait. Where two videos at once are too much (a TV's browser has one decoder) load() says 'no', and the video
// changes the way it did: the last frame, a ring, the new video at the same second. In the app its own engine loads the
// second one and keeps it at the first one's second (video.ts, MxPlayer.kt); here it is only asked for and taken.
//
// The next episode (ahead.ts) waits the same way (loadLater), only at its own first second and with two minutes of it
// loaded: Lampa's start of that link takes it (offerLater).
//
// window.lampac_handover: load(url, o, done) → { stop() }. done('ready') has to change the video at once, in the same
// call; 'no' — not here, the old way; 'bad' — the link did not open; 'gone' — another change came or the video is over.
// o: { type: play data's hls_type, timeout: of the playlist, ms, height: the level to begin with, max: how long, ms,
// headers: the source's own, when it is not the link's of what plays }.

import { appleMobile } from '../dl/web/pwa';
import { hlsOf } from '../stats/hls';
import { handles, nativeAhead, nativeKept, nativeSpare, type Kept, type Spare } from './video';

declare const Lampa: any;

const W = window as any;
const MAX = 40000;
const STEP = 100;
const LATER_STORE = 120; // s of the next episode
const LATER_CALM = 15; // s: what plays has so much ahead, the network is free for the next one
// bytes of it: a phone's browser has less memory for videos than a computer's
const LATER_BYTES = ((navigator as any).deviceMemory || 8) <= 4 || /Android|Mobile/i.test(navigator.userAgent) ? 45e6 : 100e6;

export type Answer = 'ready' | 'no' | 'bad' | 'gone';

export interface Opts {
  type?: string;
  timeout?: number;
  height?: number;
  max?: number;
  headers?: any;
}

/** The one the app loads beside its own. */
interface Far {
  url: string;
  old: any;
  spare: Spare;
  done: (r: Answer) => void;
  /** The next episode: ready to be asked for, and how it is to play. */
  later?: boolean;
  ok?: boolean;
  was?: Kept & { css: string };
}

interface Job {
  url: string;
  el: HTMLVideoElement;
  old: HTMLVideoElement;
  hls: any;
  done: (r: Answer) => void;
  timer: number;
  born: number;
  max: number;
  /** When it could play for the first time. */
  able: number;
  /** How far before the old one it is put, s: it waits there for the old one to come. */
  lead: number;
  put: boolean;
  fatal: number;
  /** The old one's loading is held, the network is the new one's. */
  held: any;
  /** What others asked hls.js to tell them, and what it has said already. */
  ears: Array<[string, any, any]>;
  said: Record<string, any>;
  /** The old one at the moment it is left. */
  was: { muted: boolean; volume: number; rate: number; paused: boolean; css: string };
  dead: boolean;
  /** The next episode: the second it begins at; -1: another link of what plays. */
  at: number;
  bytes: number;
  resting: boolean;
}

let job: Job | null = null;
let hand: Job | null = null;
let far: Far | null = null;
let farHand: Far | null = null;
let later: Job | null = null;
let laterFar: Far | null = null;
let isOpening: () => boolean = () => false;

/** The ready video is being given over: Lampa's «destroy» and «start» of this moment are not a new play for the eye. */
export const isHanding = () => !!((hand && hand.at < 0) || (farHand && !farHand.later));
/** PlayerVideo.url() may find a ready video: the same title's, or the next episode's. */
export const atHand = () => !!(hand || farHand);

function video(): any {
  try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; }
}

function box(): HTMLElement | null {
  try { const r = Lampa.PlayerVideo.render(); return (r && (r[0] || r)) || null; } catch (e) { return null; }
}

function is(name: string): boolean {
  try { return !!Lampa.Platform.is(name); } catch (e) { return false; }
}

/** How Lampa would open the link: with hls.js, as a file; '' — in a way that can't be prepared here. */
function kind(url: string, type?: string): 'hls' | 'file' | '' {
  if (!url || /\.mpd/i.test(url) || /\.(ts|m2ts|mts)([?#]|$)/i.test(url)) return '';
  try { if (Lampa.PlayerVideo.verifyTube && Lampa.PlayerVideo.verifyTube(url)) return ''; } catch (e) { /* older Lampa */ }
  if (!/\.m3u8/.test(url)) return 'file';
  const native = !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
  let js = false;
  try { js = Lampa.Storage.field('player_hls_method') === 'hlsjs' || Lampa.Platform.chromeVersion() > 120; } catch (e) { /* older Lampa */ }
  if (!js && !native) js = true;
  if (type === 'hlsjs') js = true;
  else if (type === 'native' && native) js = false;
  const H = W.Hls;
  if (js && !(H && H.isSupported && H.isSupported())) js = false;
  return js ? 'hls' : 'file';
}

/** The video that plays, when another one may be loaded beside it. */
function kept(): HTMLVideoElement | null {
  const v = video();
  if (!(v instanceof HTMLVideoElement) || !v.isConnected || v.readyState < 2 || v.error || v.ended || isOpening()) return null;
  if (is('webos') || is('tizen') || is('orsay') || is('netcast')) return null;
  // an iPhone stops a video that gets its sound without a touch: until this is seen to work there, the old way
  if (appleMobile()) return null;
  if (document.pictureInPictureElement === v || (v as any).webkitPresentationMode === 'picture-in-picture') return null;
  const root = box();
  const player = root && root.closest('.player');
  if (!player || player.classList.contains('lpx-casting') || root!.classList.contains('player-video--error')) return null;
  return v;
}

const look = (v: HTMLVideoElement) => ({ muted: v.muted, volume: v.volume, rate: v.playbackRate || 1, paused: v.paused, css: v.style.cssText });

function ahead(v: HTMLVideoElement, t = v.currentTime): number {
  try {
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= t + 0.1 && v.buffered.end(i) > t) return v.buffered.end(i) - t;
  } catch (e) { /* no ranges yet */ }
  return 0;
}

/** What is loading is let go: another change came. */
function clear() {
  if (job) drop(job, 'gone');
  const f = far;
  far = null;
  if (f) { f.spare.stop(); f.done('gone'); }
}

/** The app's engine: it answers when the new one stands at the old one's second. */
function loadFar(url: string, o: Opts, done: (r: Answer) => void, old: any): { stop(): void } {
  const f = { url, old, done } as Far;
  far = f;
  f.spare = nativeSpare(url, o.headers, (r) => {
    if (far !== f) return;
    far = null;
    if (nativeKept() !== old) { f.spare.stop(); done('gone'); return; }
    if (r !== 'ready') { done(r); return; }
    farHand = f;
    try { done('ready'); } catch (e) { console.error('[player-ui] handover', e); }
    if (farHand !== f) return;
    farHand = null; // nobody asked for it after all
    f.spare.stop();
  });
  return { stop: () => { if (far === f) { far = null; f.spare.stop(); } } };
}

/** The app's ready video for the element Lampa makes of this link. */
function adoptFar(src: string, open: () => void, steady: () => void): boolean {
  const f = farHand;
  if (!f || src !== f.url) return false;
  farHand = null;
  const { old } = f;
  const was = f.was || look(old);
  open();
  const el = video();
  if (!el || el === old || typeof el.__mxTake !== 'function') { f.spare.stop(); return false; }
  f.spare.take(el, was);
  const root = box();
  if (root) root.classList.remove('video--load');
  steady();
  Promise.resolve().then(() => {
    steady();
    if (video() !== el) return;
    f.spare.told(el);
    if (was.paused) setTimeout(() => { if (video() === el && el.paused) Lampa.PlayerVideo.listener.send('pause', {}); }, 0);
  });
  return true;
}

function make(url: string, old: HTMLVideoElement, o: Opts, at: number, done: (r: Answer) => void): Job {
  const el = document.createElement('video');
  el.className = 'player-video__video';
  el.crossOrigin = 'anonymous';
  el.preload = 'auto';
  el.muted = true;
  el.setAttribute('playsinline', 'true');
  return {
    url, el, old, hls: null, done, timer: 0, born: Date.now(), max: o.max || MAX, able: 0, lead: 0.5, put: false,
    fatal: 0, held: null, ears: [], said: {}, was: look(old), dead: false, at, bytes: 0, resting: false,
  };
}

export function load(url: string, o: Opts, done: (r: Answer) => void): { stop(): void } {
  clear();
  dropLater(); // two at once, not three
  const own = isOpening() ? null : nativeKept();
  if (own && handles(url)) return loadFar(url, o, done, own);
  const old = kept();
  const how = old ? kind(url, o.type) : '';
  if (!old || !how) {
    const t = setTimeout(() => done('no'), 0);
    return { stop: () => clearTimeout(t) };
  }
  const j = job = make(url, old, o, -1, done);
  const { el } = j;
  shelf().appendChild(el);
  el.addEventListener('error', () => { if (job === j && !j.hls) drop(j, 'bad'); });
  try {
    if (how === 'hls') openHls(j, o);
    else {
      el.src = url;
      el.load();
      // an iPhone loads nothing until it is told to play; without sound it may
      if (is('apple')) { const p = el.play(); if (p) p.catch(() => undefined); }
    }
  } catch (e) {
    console.warn('[player-ui] handover', e);
    setTimeout(() => { if (job === j) drop(j, 'no'); }, 0);
  }
  hold(j);
  j.timer = window.setTimeout(() => step(j), STEP);
  return { stop: () => { if (!j.dead && hand !== j) { j.done = () => undefined; drop(j, 'gone'); } } };
}

/** In the page (some browsers load nothing outside it), after Lampa's player: gst.js looks at the page's first <video>. */
function shelf(): HTMLElement {
  let s = document.getElementById('lpx-shelf');
  if (!s) {
    s = document.createElement('div');
    s.id = 'lpx-shelf';
    s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1';
  }
  document.body.appendChild(s);
  return s;
}

const mine = (j: Job) => job === j || later === j;

function openHls(j: Job, o: Opts) {
  const H = W.Hls;
  const wait = o.timeout || (/\/gst\//.test(j.url) ? 90000 : 10000);
  const gst = /\/gst\//.test(j.url);
  W.lampac_hls_start = null; // a second left for the video on its way: this one has its own
  // as Lampa makes it, at our second and with a small store: nobody knows yet whether it will be seen
  const hls = j.hls = new H({
    manifestLoadTimeout: wait,
    manifestLoadMaxRetryTimeout: 30000,
    renderTextTracksNatively: false,
    startPosition: Math.max(0.01, j.at < 0 ? j.old.currentTime : j.at),
    maxBufferLength: j.at < 0 ? 12 : LATER_STORE,
    maxMaxBufferLength: j.at < 0 ? 60 : LATER_STORE,
    xhrSetup(xhr: XMLHttpRequest, u: string) {
      // the server keeps the stream whose parts were asked for last: till this one is on the screen that is the old one
      if (gst && !j.dead && mine(j) && /\/seg\//.test(u)) xhr.open('GET', u + (u.indexOf('?') < 0 ? '?' : '&') + 'warm=1', true);
      xhr.timeout = wait;
    },
  });
  const E = H.Events;
  const on = hls.on;
  const later = [E.MANIFEST_LOADED, E.MANIFEST_PARSED, E.SUBTITLE_TRACKS_UPDATED];
  later.forEach((n: string) => on.call(hls, n, (_e: string, d: any) => { j.said[n] = d; }));
  on.call(hls, E.MANIFEST_PARSED, () => {
    const n = levelOf(hls, o.height);
    if (n >= 0) hls.currentLevel = n;
  });
  on.call(hls, E.ERROR, (_e: string, d: any) => {
    if (!mine(j) || !d || !d.fatal) return;
    if (++j.fatal > 3 || !j.said[E.MANIFEST_PARSED] || /codec/i.test(String(d.details))) setTimeout(() => { if (mine(j)) drop(j, 'bad'); }, 0);
  });
  if (j.at >= 0) on.call(hls, E.FRAG_BUFFERED, (_e: string, d: any) => { j.bytes += Number(d && d.stats && d.stats.total) || 0; });
  // gst.js, the statistics: what is said of a new video is told them when it is one
  hls.on = function (name: string, fn: any, ctx: any) {
    if (later.indexOf(name) >= 0) j.ears.push([name, fn, ctx]);
    else on.call(hls, name, fn, ctx);
  };
  hls.loadSource(j.url);
  hls.attachMedia(j.el);
}

/** Lampa's own choice of the level to begin with (HlsStream.levelDefault): by height or by width·9/16. -1: hls.js's. */
function levelOf(hls: any, height?: number): number {
  let h = height || 0;
  try { h = h || Number(Lampa.Storage.field('video_quality_default')) || 0; } catch (e) { /* hls.js decides */ }
  if (!h) return -1;
  const near = (a: number, b: number) => a > b - 50 && a < b + 50;
  const list: any[] = hls.levels || [];
  for (let i = 0; i < list.length; i++) if (near(list[i].width || 0, Math.round(h * 1.777)) || near(list[i].height || 0, h)) return i;
  return -1;
}

/** The old video lives on what it has: the network is for the new one, as long as there is enough. */
function hold(j: Job) {
  const pair = j.held ? null : hlsOf(j.old);
  const rest = ahead(j.old);
  if (pair && (rest > 12 || j.old.readyState < 3)) {
    try { pair.hls.stopLoad(); j.held = pair.hls; } catch (e) { /* it loads on */ }
  } else if (j.held && rest < 6 && j.old.readyState >= 3) letGo(j);
}

function letGo(j: Job) {
  const h = j.held;
  j.held = null;
  try { if (h && h.media === j.old) h.startLoad(); } catch (e) { /* destroyed meanwhile */ }
}

function step(j: Job) {
  if (job !== j) return;
  const { el, old } = j;
  if (video() !== old || !old.isConnected) return drop(j, 'gone');
  const now = Date.now();
  if (now - j.born > j.max) return drop(j, 'bad');
  if (now - j.born > 1500) hold(j);
  const t = old.currentTime;
  const left = (el.duration || Infinity) - t;
  let next = STEP;
  if (left < 1) return drop(j, 'bad'); // it is shorter than where the person is
  if (el.readyState >= 1 && !el.seeking) {
    const lead = el.currentTime - t;
    // paused, starved or on its way to another second: it is taken over where it stands
    const still = old.paused || old.seeking || old.readyState < 3;
    if (!j.put && el.readyState >= 1) {
      j.put = true;
      if (!el.paused) el.pause();
      if (Math.abs(lead) > 0.2) el.currentTime = t;
    } else if (still) {
      if (Math.abs(lead) > (old.paused ? 0.04 : 0.3)) el.currentTime = t;
      else if (el.readyState >= (old.paused ? 2 : 3)) return take(j);
    } else if (el.readyState >= 3) {
      j.able = j.able || now;
      const rate = old.playbackRate || 1;
      // a page that is not looked at gets its timers once a second
      if (lead < (document.hidden ? -1.2 : -0.15) || lead > j.lead * rate + 1) {
        el.currentTime = Math.min(t + j.lead * rate, (el.duration || Infinity) - 0.5);
        j.lead = Math.min(8, j.lead * 1.7); // it was late: next time with more to spare
      } else {
        const store = ahead(el);
        if (store >= Math.min(4, left - 0.6) || (el.readyState > 3 && !j.hls) || now - j.able > 5000) {
          const wait = (lead / rate) * 1000 - 40; // a video needs a moment to get going
          if (wait <= 15) return take(j);
          next = Math.min(STEP, wait);
        }
      }
    }
  }
  j.timer = window.setTimeout(() => step(j), next);
}

/** done() changes the video now: Lampa's PlayerVideo.url() finds this one ready. */
function take(j: Job) {
  job = null;
  clearTimeout(j.timer);
  hand = j;
  j.was = look(j.old);
  try { j.done('ready'); } catch (e) { console.error('[player-ui] handover', e); }
  if (hand !== j) return;
  hand = null; // nobody asked for it after all
  letGo(j);
  bury(j);
}

function drop(j: Job, why: Answer) {
  if (job === j) job = null;
  if (later === j) later = null;
  clearTimeout(j.timer);
  if (j.dead) return;
  letGo(j);
  bury(j);
  if (why === 'bad') console.log('[player-ui] handover: it did not open', Math.round((Date.now() - j.born) / 1000) + 's');
  j.done(why);
}

// ------------------------------------------------------------------ the next episode

/** 'ok': it loads; 'no': not here (the server can still be warmed); 'busy': another change is on its way, later. */
export function loadLater(url: string, o: Opts, at: number, gone: (r: Answer) => void): 'ok' | 'no' | 'busy' {
  dropLater();
  if (job || far || isOpening()) return 'busy';
  const own = nativeKept();
  if (own) {
    if (!handles(url) || !nativeAhead()) return 'no';
    const f = { url, old: own, done: gone, later: true } as Far;
    laterFar = f;
    f.spare = nativeSpare(url, o.headers, (r) => {
      if (laterFar !== f) return;
      if (r === 'ready') { f.ok = true; return; }
      laterFar = null;
      gone(r);
    }, { at, store: LATER_STORE });
    return 'ok';
  }
  const old = kept();
  const how = old ? kind(url, o.type) : '';
  if (!old || !how) return 'no';
  const j = later = make(url, old, o, Math.max(0, at), gone);
  shelf().appendChild(j.el);
  j.el.addEventListener('error', () => { if (later === j && !j.hls) drop(j, 'bad'); });
  try {
    if (how === 'hls') openHls(j, o);
    else {
      j.el.src = url;
      j.el.load();
    }
  } catch (e) {
    console.warn('[player-ui] next', e);
    bury(j);
    later = null;
    return 'no';
  }
  j.timer = window.setTimeout(() => wait(j), STEP);
  return 'ok';
}

/** It stands at its second and loads while what plays has enough: the network is that one's first. */
function wait(j: Job) {
  if (later !== j) return;
  const { el, old } = j;
  if (video() !== old || !old.isConnected) return drop(j, 'gone');
  if (el.readyState >= 1 && !j.put) {
    j.put = true;
    if (!el.paused) el.pause();
    if (Math.abs(el.currentTime - j.at) > 0.2) el.currentTime = j.at;
  }
  if (!laterOk(j) && Date.now() - j.born > 180000 && !old.paused) return drop(j, 'bad');
  if (j.hls) {
    const calm = old.ended || ahead(old) >= Math.min(LATER_CALM, (old.duration || 0) - old.currentTime - 1);
    const rest = !calm || j.bytes > LATER_BYTES;
    if (rest !== j.resting) {
      j.resting = rest;
      try { if (rest) j.hls.stopLoad(); else j.hls.startLoad(); } catch (e) { /* half made */ }
    }
  }
  j.timer = window.setTimeout(() => wait(j), 500);
}

const laterOk = (j: Job) => j.put && !j.el.seeking && j.el.readyState >= 3;

/** How it goes, for the statistics and the tests. */
export function laterState(): { url: string; ok: boolean; stored: number } | null {
  if (later) return { url: later.url, ok: laterOk(later), stored: Math.round(ahead(later.el)) };
  if (laterFar) return { url: laterFar.url, ok: !!laterFar.ok, stored: 0 };
  return null;
}

export function dropLater() {
  const j = later;
  const f = laterFar;
  later = laterFar = null;
  if (j) { clearTimeout(j.timer); bury(j); }
  if (f) f.spare.stop();
}

/** Lampa is about to start this link. Ready: PlayerVideo.url() finds it at hand; after the start the answer is called
 *  (a start that did not come, or went another way, leaves nothing behind). null: it opens as ever. */
export function offerLater(url: string): (() => void) | null {
  const j = later;
  if (j && j.url === url && laterOk(j)) {
    later = null;
    clearTimeout(j.timer);
    j.was = { ...look(j.old), paused: false, css: '' }; // a video at its end is a paused one
    hand = j;
    return () => { if (hand === j) { hand = null; bury(j); } };
  }
  const f = laterFar;
  if (f && f.url === url && f.ok) {
    laterFar = null;
    f.was = { ...look(f.old), paused: false, css: '' };
    farHand = f;
    return () => { if (farHand === f) { farHand = null; f.spare.stop(); } };
  }
  return null;
}

function bury(j: Job) {
  if (j.dead) return;
  j.dead = true;
  try { if (j.hls) j.hls.destroy(); } catch (e) { /* half made */ }
  try { j.el.removeAttribute('src'); j.el.load(); } catch (e) { /* gone */ }
  if (j.el.parentNode) j.el.parentNode.removeChild(j.el);
}

/** The video, not its own any more: whatever Lampa does to a fresh one is passed over while it takes this one in. */
function deaf(j: Job): () => void {
  const el = j.el as any;
  const own = (o: any, k: string, d: PropertyDescriptor) => { Object.defineProperty(o, k, { configurable: true, enumerable: true, ...d }); };
  const nothing = () => undefined;
  own(el, 'src', { get: () => el.currentSrc, set: nothing });
  own(el, 'load', { value: nothing, writable: true });
  if (j.was.paused) own(el, 'play', { value: () => Promise.resolve(), writable: true });
  const h = j.hls;
  if (h) {
    const level = levelProp(h);
    own(h, 'loadSource', { value: nothing, writable: true });
    own(h, 'attachMedia', { value: nothing, writable: true });
    // the level is chosen: naming it once more would throw away what is loaded
    if (level) own(h, 'currentLevel', { get: () => level.get!.call(h), set: nothing });
  }
  return () => {
    delete el.src; delete el.load; delete el.play;
    if (h) { delete h.loadSource; delete h.attachMedia; delete h.currentLevel; }
  };
}

function levelProp(h: any): PropertyDescriptor | undefined {
  for (let p = Object.getPrototypeOf(h); p; p = Object.getPrototypeOf(p)) {
    const d = Object.getOwnPropertyDescriptor(p, 'currentLevel');
    if (d) return d;
  }
  return undefined;
}

/** window[name] answers with `make` while fn runs. */
function lent(name: string, make: (real: any) => any, fn: () => void) {
  const was = Object.getOwnPropertyDescriptor(W, name);
  const real = W[name];
  const now = make(real);
  Object.setPrototypeOf(now, real); // Hls.Events, $.each: whatever else is asked of it
  const swap = !was || was.configurable;
  if (swap) Object.defineProperty(W, name, { configurable: true, writable: true, enumerable: true, value: now });
  else W[name] = now;
  try { fn(); } finally {
    if (swap && was) Object.defineProperty(W, name, was);
    else W[name] = real;
  }
}

/** PlayerVideo.url(src) while a ready video is at hand: Lampa gets it in place of the ones it makes. open(): Lampa's own
 *  opening of the link; steady(): it is at its second, no jump. false: another link, or Lampa has opened it its own way. */
export function adopt(src: string, open: () => void, steady: () => void): boolean {
  if (farHand) return adoptFar(src, open, steady);
  const j = hand;
  if (!j || src !== j.url) return false;
  hand = null;
  const { el, hls, was } = j;
  const hear = deaf(j);
  let tookVideo = false;
  let tookHls = !hls;
  const V = Lampa.PlayerVideo;
  if (!was.paused) { const p = el.play(); if (p) p.catch(() => undefined); }
  lent('$', ($) => function (this: any, a: any) {
    if (!tookVideo && typeof a === 'string' && a.lastIndexOf('<video', 0) === 0) { tookVideo = true; return $(el); }
    // eslint-disable-next-line prefer-rest-params
    return $.apply(this, arguments as any);
  }, () => {
    if (!hls) { open(); return; }
    lent('Hls', (H) => function (this: any, cfg: any) {
      if (tookHls) return new H(cfg);
      tookHls = true;
      return hls;
    }, open);
  });
  const ok = tookVideo && tookHls && video() === el;
  if (!ok) { // another Lampa than the ones known: it has opened the link itself
    console.warn('[player-ui] handover: not taken');
    hear();
    if (video() !== el) bury(j);
    return false;
  }
  j.dead = true; // not ours any more
  if (was.css) el.style.cssText = was.css;
  el.volume = was.volume;
  el.muted = was.muted;
  if (el.playbackRate !== was.rate) el.playbackRate = was.rate;
  const root = box();
  if (root) root.classList.remove('video--load'); // Lampa waits for «playing»: it plays
  steady();
  // once Lampa and whoever asked for the change have said all they had to: the video tells them what it is
  Promise.resolve().then(() => {
    steady();
    if (video() !== el) { hear(); return; }
    if (hls) {
      const D = W.Hls.DefaultConfig || {};
      hls.config.maxBufferLength = D.maxBufferLength || 60;
      hls.config.maxMaxBufferLength = D.maxMaxBufferLength || 120;
      if (j.resting) try { hls.startLoad(); } catch (e) { /* it loads */ }
      delete hls.on;
      j.ears.forEach(([name, fn, ctx]) => {
        hls.on(name, fn, ctx);
        if (j.said[name]) try { fn.call(ctx || hls, name, j.said[name]); } catch (e) { console.warn('[player-ui] handover', e); }
      });
    }
    ['loadedmetadata', 'loadeddata', 'canplay', 'playing'].forEach((n) => el.dispatchEvent(new Event(n)));
    hear();
    if (was.paused) {
      if (!el.paused) el.pause();
      setTimeout(() => { if (video() === el && el.paused) V.listener.send('pause', {}); }, 0); // after Lampa's «play»
      return;
    }
    // the sound came on without a press: an iPhone stops the video for that
    setTimeout(() => { if (video() === el && el.paused && !el.ended && !el.seeking) try { V.play(); } catch (e) { /* the person presses */ } }, 400);
  });
  return true;
}

// ------------------------------------------------------------------ a link of the same video, from whoever changes it

let label = '';
let passing = false;

function tell(text: string) {
  label = text;
  try { const e = document.createEvent('Event'); e.initEvent('mx-handover', false, false); window.dispatchEvent(e); } catch (e) { /* nobody listens */ }
}

/** Lampa's own change of quality and flow: the menu, abr.js, a source's other link. The same event, once it is ready. */
function hookPanel() {
  const L = Lampa.PlayerPanel && Lampa.PlayerPanel.listener;
  if (!L || typeof L.send !== 'function' || L.__lpxHand) return;
  L.__lpxHand = true;
  const send = L.send;
  let turn = 0;
  L.send = function (this: any, type: string, e: any) {
    // eslint-disable-next-line prefer-rest-params
    const go = () => send.apply(this, arguments as any);
    if ((type !== 'quality' && type !== 'flow') || passing || isHanding() || !e || typeof e.url !== 'string' || !e.url) return go();
    let url = e.url;
    try { url = Lampa.Torserver.toPlayUrl(url); } catch (x) { /* older Lampa */ }
    let d: any = null;
    try { d = Lampa.Player.playdata(); } catch (x) { /* no player */ }
    if (!d || !(nativeKept() ? handles(url) && !isOpening() : kept() && kind(url, d.hls_type))) { clear(); return go(); }
    const id = ++turn;
    tell(String(e.name || '').replace(/<[^>]*>/g, '').trim() || ' ');
    load(url, { type: d.hls_type, timeout: d.hls_manifest_timeout }, (r) => {
      if (id === turn) tell('');
      let now: any = null;
      try { now = Lampa.Player.playdata(); } catch (x) { /* closed */ }
      if (now !== d) return;
      if (r === 'ready' || r === 'no') {
        passing = true;
        try { go(); } finally { passing = false; }
        return;
      }
      if (r === 'bad' && e.auto) { passing = true; try { go(); } finally { passing = false; } return; } // what plays is no good either
      // what plays plays on: the menu names it again
      try { if (d.quality) Lampa.PlayerPanel.quality(d.quality, d.url); } catch (x) { /* no list */ }
      if (r === 'bad') fail(e);
    });
    return undefined;
  };
}

let fail: (e: any) => void = () => undefined;

/** What the person has asked for and is still loading. */
export const handing = () => label;

export function initHandover(opening: () => boolean, failed: (e: any) => void) {
  isOpening = opening;
  fail = failed;
  hookPanel();
  W.lampac_handover = { load, busy: () => !!(job || far), later: laterState };
}
