// The Movixio app's own video engine. In the app (window.MovixioVideo) Lampa's player gives the picture to ExoPlayer:
// Lampa.PlayerVideo.registerTube() lets a backend take a link, and the "video" Lampa then works with is an element
// that answers like a <video> while the app plays the file under the see-through page. Lampa, its panel, our controls
// and the plugins hooked into the player go on as they are; the app decodes what the WebView can't (HEVC and HDR,
// AC3/E-AC3/DTS/TrueHD sound, every track of an MKV) and gives the small window (picture-in-picture).

import { intl, T } from '../i18n';

declare const Lampa: any;

const W = window as any;
const SETTING = 'mx_video_engine';
/** before the app is asked for a link that gave broken data once more */
const RETRY_MS = 500;

interface Api {
  caps(): string;
  open(json: string): void;
  play(id: number): void;
  pause(id: number): void;
  seek(id: number, sec: number): void;
  rate(id: number, r: number): void;
  volume(id: number, v: number): void;
  fit(id: number, mode: string): void;
  audio(id: number, g: number, i: number): void;
  text(id: number, g: number, i: number): void;
  close(id: number): void;
  pip(): boolean;
}

export interface Caps {
  /** HDR kinds the screen shows: dv, hdr10, hlg, hdr10+ */
  display: string[];
  hevc10: boolean;
  dv: boolean;
  av1: boolean;
  pip: boolean;
  /** the app plays its own downloads (/__mx/file/...) too: MKV, every sound (1.0.5 on) */
  local?: boolean;
}

/** Status the app sends: position, length, buffered end (seconds), paused, live, picture size. */
interface Status { t: number; d: number; b: number; p: boolean; live: boolean; w: number; h: number }

interface TrackInfo { g: number; i: number; lang: string; label: string; on: boolean; ok: boolean; ch?: number; codec?: string }

interface TrackList { audio: TrackInfo[]; text: TrackInfo[]; hdr: string }

function api(): Api | null {
  const a = W.MovixioVideo;
  return a && typeof a.open === 'function' ? a : null;
}

let caps: Caps | null = null;

/** What the phone can show and decode; null outside the app. */
export function nativeCaps(): Caps | null {
  const a = api();
  if (!a) return null;
  if (!caps) {
    try { caps = JSON.parse(a.caps()); } catch (e) { caps = null; }
    if (!caps) caps = { display: [], hevc10: false, dv: false, av1: false, pip: false };
  }
  return caps;
}

function engineOn(): boolean {
  try { return String(Lampa.Storage.get(SETTING, 'native')) !== 'web'; } catch (e) { return true; }
}

/**
 * Links the app could not open: they play in the browser instead. 'now': the source gave no usable data this time (the
 * network, a torrent still loading): only until this player closes, the next start asks the app again. 'never': a file
 * the app can't read or decode: until the page is loaded anew.
 */
const failed: Record<string, 'now' | 'never'> = {};

/** ExoPlayer's 2000…2999: the data did not come, or came broken; the file itself may be fine. */
const badData = (code: number) => code >= 2000 && code < 3000;

/** The app plays this link (not the browser). */
export function handles(src: unknown, data?: any): boolean {
  if (!api() || !engineOn()) return false;
  const s = String(src || '');
  if (!/^https?:\/\//i.test(s) || /\/\/([^/]*\.)?(youtube\.com|youtu\.be)\//i.test(s)) return false;
  // downloads on the phone: an older app has the WebView serve them; from 1.0.5 the app plays them itself
  if ((s.indexOf('/__mx/') >= 0 && !(s.indexOf('/__mx/file/') >= 0 && nativeCaps()?.local)) || failed[s]) return false;
  let d = data;
  if (!d) { try { d = Lampa.Player.playdata(); } catch (e) { d = null; } }
  // the server's stream of a file the app could not open (gst.js rescue): the browser plays it
  if (d && d.url_orig && s.indexOf('/gst/') >= 0 && failed[String(d.url_orig)]) return false;
  return !(d && (d.iptv || d.tv));
}

// ------------------------------------------------------------------ languages

const LANG3: Record<string, string> = {
  rus: 'ru', eng: 'en', ukr: 'uk', ger: 'de', deu: 'de', fre: 'fr', fra: 'fr', spa: 'es', ita: 'it', jpn: 'ja',
  kor: 'ko', chi: 'zh', zho: 'zh', por: 'pt', pol: 'pl', tur: 'tr', ara: 'ar', heb: 'he', hin: 'hi', cze: 'cs',
  ces: 'cs', dut: 'nl', nld: 'nl', swe: 'sv', fin: 'fi', nor: 'no', dan: 'da', hun: 'hu', gre: 'el', ell: 'el',
  rum: 'ro', ron: 'ro', bul: 'bg', srp: 'sr', hrv: 'hr', slo: 'sk', slk: 'sk', slv: 'sl', lit: 'lt', lav: 'lv',
  est: 'et', bel: 'be', kaz: 'kk', uzb: 'uz', geo: 'ka', kat: 'ka', arm: 'hy', hye: 'hy', aze: 'az', tha: 'th',
  vie: 'vi', ind: 'id', may: 'ms', msa: 'ms', per: 'fa', fas: 'fa',
};

let names: any = null;

/** "rus" / "ru" / "ru-RU" -> "Русский" (in the viewer's language); an unknown code stays as it is; "und" is no language. */
function langName(code: string): string {
  const raw = String(code || '').trim();
  if (!raw || /^(und|unk|mis|zxx|mul)$/i.test(raw)) return '';
  let c = raw.toLowerCase().replace(/_/g, '-').split('-')[0];
  c = LANG3[c] || (c === 'ua' ? 'uk' : c);
  if (/^[a-z]{2}$/.test(c)) {
    try {
      const key = 'filter_lang_' + c;
      const s = Lampa.Lang.translate(key);
      if (s && s !== key) return s;
    } catch (e) { /* no Lang */ }
    try {
      if (!names && (Intl as any).DisplayNames) names = new (Intl as any).DisplayNames(intl(), { type: 'language' });
      const s = names && names.of(c);
      if (s && s !== c) return s.charAt(0).toUpperCase() + s.slice(1);
    } catch (e) { /* old WebView */ }
  }
  return raw;
}

// ------------------------------------------------------------------ the element

let seq = (Math.random() * 1e8) | 0;
let current: any = null;
let classTimer = 0;

function setNativeClass(on: boolean) {
  clearTimeout(classTimer);
  document.documentElement.classList.toggle('mx-native', on);
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function subtitleLine(): HTMLElement | null {
  try {
    const r = Lampa.PlayerVideo.render();
    const el = r && (r[0] || r);
    return el ? el.querySelector('.player-video__subtitles-text') : null;
  } catch (e) { return null; }
}

/** A cue in Lampa's own subtitle line, the way its renderer (Cue.draw) puts one there: same size, outline, backdrop. */
function showCue(text: string) {
  const line = subtitleLine();
  if (!line) return;
  line.classList.remove('bold', 'italic', 'underline');
  line.innerHTML = text ? escapeHtml(text).replace(/\n/g, '<br>') : '&nbsp;';
  line.style.display = text ? 'inline-block' : 'none';
}

/**
 * A <div> that Lampa can treat as its <video>: the properties, methods and events Lampa's player, its panel, our UI
 * and the player plugins use. Commands go to the app under this element's number; the app's events come back through
 * window.__mxv and are told apart by that number.
 */
function make(): any {
  const a = api()!;
  const el = document.createElement('div') as any;
  el.className = 'player-video__native';

  let id = 0;
  let src = '';
  // what the app said last, and when (the position runs on between its reports)
  let t = 0;
  let at = 0;
  let dur = NaN;
  let buf = 0;
  let live = false;
  let vw = 0;
  let vh = 0;
  let paused = true;
  let ended = false;
  let seeking = false;
  let seekTo = -1;
  let ready = 0;
  let loaded = false;
  let error: { code: number; message: string } | null = null;
  // what the page asked for
  let vol = 1;
  let muted = false;
  let rate = 1;
  let fit = 'default';
  let startAt = -1;
  /** the app has been asked for this link a second time */
  let again = false;
  let commandAt = 0;
  let progressAt = 0;
  let audio: any[] = [];
  let text: any[] = [];
  let keys = '';
  let hdr = '';
  let textPick = 0;
  /** the subtitle track the app was last told to show ("g:i", '' none) */
  let textOn = '';

  const fire = (type: string) => {
    try { el.dispatchEvent(new Event(type)); } catch (e) { /* a listener failed */ }
  };
  const now = () => (window.performance && performance.now ? performance.now() : Date.now());
  const ok = () => id && current === el;

  const position = () => {
    if (seekTo >= 0) return seekTo;
    let p = t;
    // between the app's reports (4 a second) the time runs on, so subtitles and sound sync see a smooth clock
    if (!paused && !ended && ready >= 3 && at) p += Math.min(0.5, (now() - at) / 1000) * rate;
    return isFinite(dur) && dur > 0 ? Math.min(p, dur) : p;
  };

  const prop = (name: string, get: () => any, set?: (v: any) => void) => {
    Object.defineProperty(el, name, { configurable: true, enumerable: true, get, set: set || (() => { /* read-only */ }) });
  };

  prop('src', () => src, (v) => { src = String(v || ''); again = false; });
  prop('currentSrc', () => src);
  prop('currentTime', position, (v) => seek(Number(v)));
  prop('duration', () => (live ? Infinity : dur));
  prop('paused', () => paused || ended);
  prop('ended', () => ended);
  prop('seeking', () => seeking);
  prop('readyState', () => ready);
  prop('networkState', () => (id ? 2 : 0));
  prop('videoWidth', () => vw);
  prop('videoHeight', () => vh);
  prop('error', () => error);
  prop('volume', () => vol, (v) => {
    const n = Math.max(0, Math.min(1, Number(v)));
    if (!isFinite(n) || n === vol) return;
    vol = n;
    if (ok() && !muted) a.volume(id, vol);
    fire('volumechange');
  });
  prop('muted', () => muted, (v) => {
    const m = !!v;
    if (m === muted) return;
    muted = m;
    if (ok()) a.volume(id, muted ? 0 : vol);
    fire('volumechange');
  });
  prop('playbackRate', () => rate, (v) => setRate(Number(v)));
  prop('defaultPlaybackRate', () => 1);
  prop('buffered', () => {
    const end = Math.max(buf, 0);
    return { length: end > 0 ? 1 : 0, start: () => 0, end: () => end };
  });
  // copies: Lampa's panel puts its own "off" item into the list it is given
  prop('audioTracks', () => audio.slice());
  prop('textTracks', () => text.slice());

  function setRate(r: number) {
    if (!isFinite(r) || r <= 0 || r === rate) return;
    t = position();
    at = now();
    rate = r;
    if (ok()) a.rate(id, rate);
    fire('ratechange');
  }

  function seek(target: number) {
    if (!isFinite(target)) return;
    const to = Math.max(0, isFinite(dur) && dur > 0 ? Math.min(target, dur) : target);
    if (!ok()) { startAt = to; t = to; return; }
    if (!loaded) { t = to; a.seek(id, to); return; } // before the first picture: where it starts
    ended = false;
    seeking = true;
    seekTo = to;
    fire('seeking');
    a.seek(id, to);
  }

  el.canPlayType = () => 'maybe';

  el.load = () => {
    if (!src) return;
    if (current && current !== el && current.__mxClose) current.__mxClose();
    current = el;
    id = ++seq;
    t = startAt > 0 ? startAt : 0;
    at = 0;
    dur = NaN;
    buf = 0;
    vw = 0;
    vh = 0;
    ready = 0;
    loaded = false;
    error = null;
    ended = false;
    seeking = false;
    seekTo = -1;
    audio = [];
    text = [];
    keys = '';
    setNativeClass(true);
    let lang = 'ru';
    try { lang = String(Lampa.Storage.get('language', 'ru') || 'ru'); } catch (e) { /* default */ }
    // what the browser would send (the page as Referer), and a source's own headers, as the app gives an outside player
    let headers: any = null;
    try {
      const d = Lampa.Player.playdata();
      if (d && d.headers && typeof d.headers === 'object') headers = d.headers;
    } catch (e) { /* no play data */ }
    a.open(JSON.stringify({
      id, url: src, fit, lang, start: Math.max(0, startAt), volume: muted ? 0 : vol, rate, play: !paused,
      ref: location.origin + '/', headers,
    }));
    startAt = -1;
    fire('loadstart');
  };

  el.play = () => {
    commandAt = now();
    if (ended) { ended = false; seek(0); }
    if (paused) {
      paused = false;
      fire('play');
    }
    if (ok()) a.play(id);
    return Promise.resolve();
  };

  el.pause = () => {
    commandAt = now();
    if (!paused) {
      t = position();
      at = now();
      paused = true;
      fire('pause');
    }
    if (ok()) a.pause(id);
    return Promise.resolve();
  };

  el.size = (type: string) => {
    fit = String(type || 'default');
    if (ok()) a.fit(id, fit);
  };

  el.speed = (r: number) => setRate(Number(r) || 1);
  el.resize = () => { /* the app sizes the picture itself */ };

  /** Let the app's video go (Lampa's destroy, or another video took over). */
  el.__mxClose = () => {
    if (!id) return;
    const was = id;
    id = 0;
    a.close(was);
    if (current === el) {
      current = null;
      // switching quality or episode opens the next video at once: the page stays see-through meanwhile
      clearTimeout(classTimer);
      classTimer = window.setTimeout(() => { if (!current) setNativeClass(false); }, 450);
      showCue('');
    }
  };

  el.destroy = () => {
    el.__mxClose();
    if (el.parentNode) el.parentNode.removeChild(el);
  };

  // ---------------------------------------------------------------- tracks

  function audioTrack(info: TrackInfo, n: number) {
    const tr: any = {
      index: n,
      language: langName(info.lang),
      label: info.label || '',
      extra: { channels: info.ch || undefined, fourCC: info.codec || '' },
      selected: info.on,
      __mx: info,
    };
    if (!tr.language && !tr.label) tr.name = T('Дорожка {n}', { n: n + 1 });
    Object.defineProperty(tr, 'enabled', {
      configurable: true,
      enumerable: true,
      get: () => !!tr.__mx.on,
      set: (v: any) => {
        if (!v || tr.__mx.on || !ok()) return;
        audio.forEach((x) => { x.__mx.on = x === tr; });
        a.audio(id, tr.__mx.g, tr.__mx.i);
      },
    });
    return tr;
  }

  function applyText() {
    textPick = 0;
    if (!ok()) return;
    const on = text.find((x) => x.__mode === 'showing');
    // another track: the old one's line goes at once (the app sends the new one's line with its next cue)
    const k = on ? on.__mx.g + ':' + on.__mx.i : '';
    if (k !== textOn || !on) showCue('');
    textOn = k;
    if (on) a.text(id, on.__mx.g, on.__mx.i);
    else a.text(id, -1, -1);
  }

  function textTrack(info: TrackInfo, n: number) {
    const tr: any = {
      index: n,
      kind: 'subtitles',
      language: langName(info.lang),
      label: info.label || '',
      selected: info.on,
      __mx: info,
      __mode: info.on ? 'showing' : 'disabled',
    };
    Object.defineProperty(tr, 'mode', {
      configurable: true,
      enumerable: true,
      get: () => tr.__mode,
      set: (v: any) => {
        const m = String(v) === 'showing' ? 'showing' : 'disabled';
        if (m === tr.__mode) return;
        tr.__mode = m;
        // Lampa turns every track off, then the picked one on: the app gets the outcome once
        if (!textPick) textPick = window.setTimeout(applyText, 0);
      },
    });
    return tr;
  }

  /** The app's track list; the objects stay the same while the tracks do (only their on/off changes). */
  function setTracks(l: TrackList | undefined) {
    if (!l) return false;
    hdr = l.hdr || '';
    const k = l.audio.map((x) => 'a' + x.g + ':' + x.i).concat(l.text.map((x) => 't' + x.g + ':' + x.i)).join(',');
    if (k === keys) {
      l.audio.forEach((x, n) => { if (audio[n]) audio[n].__mx = x; });
      l.text.forEach((x, n) => { if (text[n]) text[n].__mx = x; });
      return false;
    }
    keys = k;
    audio = l.audio.map(audioTrack);
    text = l.text.map(textTrack);
    return true;
  }

  // ---------------------------------------------------------------- the app's events

  function status(s: Partial<Status> | undefined) {
    if (!s) return;
    if (typeof s.t === 'number' && seekTo < 0) { t = s.t; at = now(); }
    if (typeof s.d === 'number') {
      const d = s.d > 0 ? s.d : NaN;
      if (d !== dur && !(isNaN(d) && isNaN(dur))) { dur = d; if (loaded) fire('durationchange'); }
    }
    if (typeof s.b === 'number') buf = s.b;
    if (typeof s.live === 'boolean') live = s.live;
    if (s.w && s.h && (s.w !== vw || s.h !== vh)) { vw = s.w; vh = s.h; if (loaded) fire('resize'); }
  }

  /** Paused or playing by the app's own hand (the small window's buttons, headphones out): Lampa hears of it too. */
  function follow(p: boolean, data: any) {
    if ((data && data.page) || ended || p === paused || now() - commandAt < 500) return;
    t = position();
    at = now();
    paused = p;
    fire(p ? 'pause' : 'play');
    try { if (p) Lampa.PlayerVideo.pause(); else Lampa.PlayerVideo.play(); } catch (e) { /* no player */ }
  }

  el.__mx = (type: string, data: any) => {
    switch (type) {
      case 'ready': {
        status(data);
        setTracks(data && data.tracks);
        ready = 4;
        loaded = true;
        fire('loadedmetadata');
        fire('durationchange');
        if (vw && vh) fire('resize');
        fire('loadeddata');
        break;
      }
      case 'time': {
        const before = t;
        const bufBefore = buf;
        status(data);
        if (!loaded) break;
        if (Math.abs(t - before) > 0.001 && seekTo < 0) fire('timeupdate');
        if (buf !== bufBefore && now() - progressAt > 1000) { progressAt = now(); fire('progress'); }
        break;
      }
      case 'waiting':
        if (ready > 2) ready = 2;
        if (!paused && loaded) fire('waiting');
        break;
      case 'canplay':
        ready = 4;
        if (seeking) {
          seeking = false;
          seekTo = -1;
          at = now();
          fire('seeked');
          fire('timeupdate');
        }
        if (loaded) { fire('canplay'); fire('canplaythrough'); }
        break;
      case 'playing':
        ready = 4;
        at = now();
        if (!paused) fire('playing');
        break;
      case 'play':
        follow(false, data);
        break;
      case 'pause':
        follow(true, data);
        break;
      case 'seeked':
        // the app moved (ours, or the small window's ±10 s): the move ends when it can play there
        status(data);
        if (!seeking) { seeking = true; fire('seeking'); }
        seekTo = -1;
        if (data && typeof data.t === 'number') { t = data.t; at = now(); }
        break;
      case 'ended':
        ended = true;
        t = isFinite(dur) ? dur : t;
        commandAt = now();
        a.pause(id);
        fire('timeupdate');
        if (!paused) { paused = true; fire('pause'); }
        fire('ended');
        break;
      case 'size':
        status(data);
        break;
      case 'tracks':
        if (setTracks(data) && loaded) {
          // a list that changed after the start (rare: the app learns tracks late): the panel gets it again
          try {
            if (audio.length) Lampa.PlayerVideo.listener.send('tracks', { tracks: audio.slice() });
            if (text.length && !el.customSubs) Lampa.PlayerVideo.listener.send('subs', { subs: text.slice() });
          } catch (e) { /* no listener */ }
        }
        break;
      case 'cues':
        if (!el.customSubs) showCue(String((data && data.text) || ''));
        break;
      case 'error': {
        const code = Number(data && data.code) || 0;
        const before = !(data && data.ready) && !loaded;
        try { console.log('Player', 'native error', code, data && data.name, data && data.message); } catch (e) { /* no console */ }
        if (before && src && badData(code) && !again) {
          // a torrent's server can give a wrong piece once: the same file opens a moment later. The browser is no
          // match for the app here (no AC3 or DTS, one track of an MKV), so the app is asked again first
          again = true;
          const was = id;
          setTimeout(() => {
            if (current !== el || id !== was) return;
            startAt = t > 0 ? t : -1;
            el.load();
          }, RETRY_MS);
          return;
        }
        if (before && src && !failed[src]) {
          failed[src] = badData(code) ? 'now' : 'never';
          const url = src;
          el.__mxClose();
          const browser = () => {
            try {
              Lampa.PlayerVideo.destroy(true);
              Lampa.PlayerVideo.url(url);
            } catch (e) { /* player gone */ }
          };
          setTimeout(() => {
            // an MKV: the server turns its sound into one the browser knows, with every track in the menu (gst.js)
            let taken = false;
            try { taken = !!(W.lampac_gst && W.lampac_gst.rescue && W.lampac_gst.rescue(Lampa.Player.playdata(), browser)); } catch (e) { /* no server stream */ }
            if (!taken) browser();
          }, 0);
          return;
        }
        // as a <video> reports it: 2 network, 3 decoding, 4 format not supported
        const kind = code >= 2000 && code < 3000 ? 2 : code >= 3000 && code < 4000 ? 4 : code >= 4000 && code < 6000 ? 3 : 2;
        error = { code: kind, message: String((data && (data.name || data.message)) || 'native') };
        fire('error');
        break;
      }
    }
  };

  el.__mxId = () => id;
  el.__mxHdr = () => hdr;
  return el;
}

/** The app's events: window.__mxv(id, type, data). */
function receive(id: number, type: string, data: any) {
  if (type === 'pip') {
    document.documentElement.classList.toggle('mx-pip', !!(data && data.on));
    return;
  }
  const v = current;
  if (!v || !id) return;
  // events of a video already let go are dropped
  try { if (Lampa.PlayerVideo.video() !== v) return; } catch (e) { return; }
  if (v.__mxId() !== id) return;
  v.__mx(type, data);
}

/** The small window: the app's own for both engines (the WebView has none). */
export function nativePip(): boolean {
  const a = api();
  const c = nativeCaps();
  if (!a || !c || !c.pip) return false;
  try { return !!a.pip(); } catch (e) { return false; }
}

/** HDR kind of the playing video ("HDR10", "Dolby Vision", "HLG"), '' otherwise. */
export function nativeHdr(): string {
  const v = current;
  try { return v && v.__mxHdr ? v.__mxHdr() : ''; } catch (e) { return ''; }
}

let started = false;

export function initNativeVideo() {
  if (started || !api() || !Lampa.PlayerVideo || !Lampa.PlayerVideo.registerTube) return;
  started = true;
  W.__mxv = receive;
  W.lampac_native_video = { handles, caps: nativeCaps, hdr: nativeHdr };
  Lampa.PlayerVideo.registerTube({
    name: 'MovixioNative',
    verify: (src: string) => handles(src),
    create: (cb: (v: any) => void) => {
      const v = make();
      cb(v);
      return v;
    },
  });
  // the player closed: what did not open for want of data may open the next time
  try {
    Lampa.Player.listener.follow('destroy', () => {
      Object.keys(failed).forEach((k) => { if (failed[k] === 'now') delete failed[k]; });
    });
  } catch (e) { /* older Lampa */ }
  // the player closed: the page is the app again at once. A next episode also closes the player, and opens it again
  // in the same moment: then the page stays see-through.
  try {
    Lampa.Player.listener.follow('destroy', () => {
      setTimeout(() => {
        let open = false;
        try { open = !!Lampa.Player.opened(); } catch (e) { /* older Lampa */ }
        if (open) return;
        if (current && current.__mxClose) current.__mxClose();
        setNativeClass(false);
        document.documentElement.classList.remove('mx-pip');
      }, 0);
    });
  } catch (e) { /* older Lampa */ }
  if (Lampa.SettingsApi) {
    try {
      Lampa.SettingsApi.addParam({
        component: 'player',
        param: { name: SETTING, type: 'select', values: { native: T('Приложение (HDR)'), web: T('Браузер') }, default: 'native' },
        field: {
          name: T('Видео в приложении'),
          description: T('Приложение — картинку рисует Android: HDR, Dolby и DTS звук, все дорожки MKV, картинка в картинке. Браузер — как раньше'),
        },
      });
    } catch (e) { /* settings api missing */ }
  }
}
