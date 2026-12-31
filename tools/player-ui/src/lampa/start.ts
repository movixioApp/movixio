// A video opens where the person is, not at its beginning. Lampa opens every video at 0 and jumps at its first
// 'timeupdate': on «Продолжить» the film's opening was seen for a second or two, and the same after a change of
// quality, sound or release. Here the second is known before the video opens: hls.js gets it as its start position, a
// plain <video> as its default one, the app's engine as its start. The picture stays covered until the video is there.
//
// Works for any source and whichever controls are on. gst.js and abr.js hand over a second of their own (they know what
// they change) in window.lampac_hls_start.

import { adopt, atHand, isHanding } from './handover';

declare const Lampa: any;

const W = window as any;

interface Place {
  /** The second the video has to begin at. */
  t: number;
  /** What the timeline said before the video opened: Lampa writes the zeros of an opening video into it. */
  kept: { percent: number; time: number; duration: number } | null;
  timeline: any;
  until: number;
  /** How long it has been playing somewhere else (a source that can't be sought), ms. */
  astray: number;
}

let place: Place | null = null;
/** Where the playing video is, for the one that replaces it. */
let last = 0;
let changing = false;
let timer = 0;
let frozen: HTMLCanvasElement | null = null;
let onChange: () => void = () => { /* set by the bridge */ };

/** A video opens: its first frame at its second isn't there yet. */
export const isOpening = () => timer > 0;
/** The second the opening video goes to, and the length the title is known to have. */
export const target = () => (place ? { t: place.t, duration: place.kept ? place.kept.duration : 0 } : null);
/** Another quality, sound or release is taking the place of what played. */
export const isChanging = () => changing;

function playdata(): any {
  try { return Lampa.Player.playdata() || null; } catch (e) { return null; }
}

function video(): any {
  try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; }
}

function box(): HTMLElement | null {
  try { const r = Lampa.PlayerVideo.render(); return (r && (r[0] || r)) || null; } catch (e) { return null; }
}

function saved(tl: any): number {
  if (!tl || tl.stop_recording || Number(tl.percent) >= 90) return 0;
  const t = parseFloat(tl.time) || (Number(tl.duration) || 0) * (Number(tl.percent) || 0) / 100;
  return t > 10 ? t : 0;
}

/** The second the video about to open begins at; 0: at its beginning, or Lampa asks the person first. */
function second(src: string, change: boolean): number {
  const d = playdata();
  if (!d || d.iptv || d.tv || /youtu\.?be/i.test(src)) return 0;
  const hint = W.lampac_hls_start;
  if (hint && hint.t > 1 && Date.now() - hint.at < 60000 && /\/(gst|abr)\//.test(src)) return hint.t;
  if (change && last > 1) return last;
  if (!change && /^(again|ask)$/.test(timecode())) return 0;
  return saved(d.timeline);
}

function timecode(): string {
  try { return String(Lampa.Storage.field('player_timecode')); } catch (e) { return ''; /* older Lampa */ }
}

/** The second a video that is not in the player yet will begin at; -1: Lampa asks the person first. */
export function placeOf(d: any): number {
  const how = timecode();
  if (how === 'ask' && d.timeline && Number(d.timeline.percent) > 0) return -1;
  return how === 'again' || how === 'ask' ? 0 : saved(d.timeline);
}

function hookHls() {
  const H = W.Hls;
  if (!H || !H.prototype || H.prototype.__lpxStart || typeof H.prototype.loadSource !== 'function') return;
  const load = H.prototype.loadSource;
  H.prototype.__lpxStart = true;
  H.prototype.loadSource = function (this: any) {
    if (place && this.config && !(this.config.startPosition > 0)) this.config.startPosition = place.t;
    // eslint-disable-next-line prefer-rest-params
    return load.apply(this, arguments as any);
  };
}

function put(v: any) {
  if (!place || !v) return;
  const own = v instanceof HTMLMediaElement || (v.classList && v.classList.contains('player-video__native'));
  // a TV's own player object can't be told before it opened: Lampa's own jump, and the picture covered till then
  if (!own) return;
  try { if (Math.abs((v.currentTime || 0) - place.t) > 1) v.currentTime = place.t; } catch (e) { /* later: loadedmetadata */ }
}

/** Lampa jumps to the saved second at the first 'timeupdate': the video is there already, a second jump only stutters. */
function noJump(tl: any) {
  if (tl) tl.continued = true;
}

function begin(t: number, change: boolean) {
  const d = playdata();
  const tl = d && d.timeline;
  place = t > 0 ? {
    t, timeline: tl || null, until: Date.now() + 120000, astray: 0,
    kept: tl ? { percent: Number(tl.percent) || 0, time: change ? t : Number(tl.time) || t, duration: Number(tl.duration) || 0 } : null,
  } : null;
  changing = change;
  mark();
  clearInterval(timer);
  timer = window.setInterval(check, 200);
}

function mark() {
  try {
    const r = Lampa.Player.render();
    const el: HTMLElement | null = (r && (r[0] || r)) || null;
    if (el) el.classList.toggle('lpx-placing', !!place);
  } catch (e) { /* no player */ }
  onChange();
}

function finish() {
  if (place) last = place.t;
  place = null;
  changing = false;
  clearInterval(timer);
  timer = 0;
  thaw();
  mark();
}

/** The video that takes over plays at its second already (handover.ts): nothing to wait for, nothing to cover. */
function arrived() {
  const v = video();
  place = null;
  changing = false;
  clearInterval(timer);
  timer = 0;
  last = (v && Number(v.currentTime)) || 0;
  W.lampac_hls_start = null;
  thaw(true);
  mark();
}

function check() {
  const v = video();
  const root = box();
  // Lampa says it couldn't be played: its words, not our cover over them
  if (root && root.classList.contains('player-video--error')) { finish(); return; }
  if (!v) return;
  const ct = Number(v.currentTime) || 0;
  const ready = v.readyState === undefined ? (ct > 0 ? 4 : 0) : v.readyState;
  if (!place) {
    if (ready >= 2 && !v.seeking) finish();
    return;
  }
  if (ready >= 2 && !v.seeking && ct >= place.t - 3) { finish(); return; }
  if (Date.now() > place.until) { finish(); return; }
  if (ready >= 3 && !v.paused && !v.seeking && ct > 0.3) {
    place.astray += 200;
    if (place.astray === 600) put(v);
    if (place.astray > 5000) finish(); // the source has no such second: better its beginning than a ring forever
  }
}

// ------------------------------------------------------------------ the last frame, while another video takes over

function freeze() {
  const v = video();
  const root = box();
  if (!root || !(v instanceof HTMLVideoElement) || v.readyState < 2 || !v.videoWidth || (place && frozen)) return;
  try {
    const k = Math.min(1, 1280 / v.videoWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k);
    c.height = Math.round(v.videoHeight * k);
    const g = c.getContext('2d');
    if (!g) return;
    g.drawImage(v, 0, 0, c.width, c.height);
    c.style.cssText = v.style.cssText;
    c.style.objectFit = getComputedStyle(v).objectFit;
    c.className = 'player-video__video lpx-freeze';
    thaw(true);
    root.insertBefore(c, root.firstChild ? root.firstChild.nextSibling : null);
    frozen = c;
  } catch (e) { /* a picture the page may not read: the ring over black */ }
}

function thaw(now?: boolean) {
  const c = frozen;
  if (!c) return;
  frozen = null;
  const gone = () => { if (c.parentNode) c.parentNode.removeChild(c); };
  if (now) { gone(); return; }
  c.classList.add('is-leaving');
  setTimeout(gone, 260);
}

// ------------------------------------------------------------------ wiring

export function initStart(changed: () => void) {
  const V = Lampa.PlayerVideo;
  if (!V || V.__lpxStart || typeof V.url !== 'function') return;
  V.__lpxStart = true;
  onChange = changed;

  const url = V.url;
  V.url = function (this: any, src: any, change: any) {
    let r: any;
    let opened = false;
    if (atHand()) {
      const now = playdata();
      // «true»: a link Lampa would read for its levels first (an iPhone's playlist) is open already
      const taken = adopt(String(src || ''), () => { opened = true; r = url.call(this, src, true); }, () => noJump(now && now.timeline));
      if (taken) { arrived(); return r; }
    }
    const t = second(String(src || ''), !!change);
    hookHls();
    begin(t, !!change);
    // eslint-disable-next-line prefer-rest-params
    if (!opened) r = url.apply(this, arguments as any);
    W.lampac_hls_start = null; // taken: not for the next video
    if (place) {
      put(video());
      const tl = place.timeline;
      noJump(tl);
      setTimeout(() => { if (place && place.timeline === tl) noJump(tl); }, 0); // Lampa resets it after a change of quality
    }
    return r;
  };

  const destroy = V.destroy;
  V.destroy = function (this: any, savemeta: any) {
    if (savemeta === true && !isHanding()) freeze();
    // eslint-disable-next-line prefer-rest-params
    return destroy.apply(this, arguments as any);
  };

  // before the first frame is drawn
  document.addEventListener('loadedmetadata', (e) => { if (place && e.target === video()) put(e.target); }, true);
  // the person seeks while the video opens: their second counts
  document.addEventListener('seeking', (e) => {
    const v: any = e.target;
    if (!place || v !== video() || !(v.readyState >= 1) || !(v.currentTime > 0.5) || Math.abs(v.currentTime - place.t) <= 3) return;
    place.t = v.currentTime;
    if (place.kept) place.kept.time = v.currentTime;
  }, true);
  ['playing', 'seeked', 'canplay'].forEach((n) => document.addEventListener(n, (e) => { if (timer && e.target === video()) check(); }, true));

  V.listener.follow('timeupdate', (e: any) => {
    const at = Number(e && e.current) || 0;
    if (!place) { last = at; return; }
    if (at >= place.t - 3) { check(); return; }
    // the zeros of a video that opens are not where the person is
    if (place.timeline && place.kept) {
      place.timeline.time = place.kept.time;
      place.timeline.percent = place.kept.percent;
      if (place.kept.duration) place.timeline.duration = place.kept.duration;
    }
  });
  Lampa.Player.listener.follow('start', () => { last = 0; thaw(true); });
  Lampa.Player.listener.follow('destroy', () => {
    place = null;
    changing = false;
    last = 0;
    clearInterval(timer);
    timer = 0;
    thaw(true);
    mark();
  });
}
