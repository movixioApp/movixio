// The voice a person watches a title in. A track chosen in the player's «Аудио» is kept for the title and switched on
// again in the next episode, the next start and another release: every file has its own order of tracks, and its own
// default one, so the voice is found by its language and name. Used by the app's player (video.ts), by gst.js in a browser
// (window.lampac_voice) and, for a file the browser or the TV plays itself, by the listener below.

declare const Lampa: any;

const STORE = 'mx_voices';
const MAX = 300;

/** A track of a file: lang as the file has it ("rus", "ru", "RU"), title: «DVO - Кубик в Кубе». */
export interface Track { lang: string; title: string }

/** n of of: its place in that file, for tracks without names. */
interface Kept { l: string; t: string; n: number; of: number; u: number }

const LANGS: Record<string, string> = {
  rus: 'ru', eng: 'en', ukr: 'uk', ua: 'uk', bel: 'be', jpn: 'ja', kor: 'ko', chi: 'zh', zho: 'zh', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de',
  spa: 'es', ita: 'it', pol: 'pl', tur: 'tr', por: 'pt', kaz: 'kk', cze: 'cs', ces: 'cs', hin: 'hi',
};

/* i18n-off: words of a track's name, never shown */
const KINDS: [RegExp, string][] = [
  [/дубл[а-яё]*|dub(bed|bing|lyazh)?(?![a-z])/g, 'dub'],
  [/много[а-яё]*|(^|[^a-z])mvo(?![a-z])/g, 'mvo'],
  [/двух[а-яё]*|дво[йх][а-яё]*|(^|[^a-z])dvo(?![a-z])/g, 'dvo'],
  [/автор[а-яё]*|одного[а-яё]*|(^|[^a-z])avo(?![a-z])/g, 'avo'],
  [/ориг[а-яё]*|без перевода|orig(inal)?(?![a-z])/g, 'orig'],
];
const NOISE = /(e-?)?ac-?3|dts(-?hd)?|true-?hd|atmos|he-?aac|aac|flac|opus|mp3|lpcm|pcm|vorbis|\d+([.,]\d+)?\s*(kbps|kbit\/s|kb\/s|кбит\/с|кбит|khz|кгц|hz|гц|ch|кан[а-яё.]*)|[1257]\.[012]|stereo|стерео|surround|русск[а-яё]*|russian|украинс[а-яё]*|ukrainian|английск[а-яё]*|english|голос[а-яё]*|закадр[а-яё]*|проф[а-яё.]*|люб[а-яё.]*|озвуч[а-яё]*|перевод|полн[а-яё]*|дорожка|(^|[^a-z])(rus|ukr|eng|ru|uk|ua|en|ma)(?![a-z])/g;
/* i18n-on */

function langOf(s: string): string {
  const l = String(s || '').toLowerCase().split(/[-_]/)[0];
  return LANGS[l] || (/^(und|unk|mis|zxx|mul)$/.test(l) ? '' : l);
}

/** «DVO - Кубик в Кубе, AC3 192 kbps» → { kind: 'dvo', who: 'кубиквкубе' } */
function read(title: string): { kind: string; who: string } {
  let s = String(title || '').toLowerCase();
  let kind = '';
  for (const [re, name] of KINDS) {
    if (s.search(re) < 0) continue;
    kind = kind || name;
    s = s.replace(re, ' ');
  }
  return { kind, who: s.replace(NOISE, ' ').replace(/[^a-zа-яёіїєґ0-9]+/g, '') };
}

/** How well a track is the voice kept: 0 not at all, 1 only its language, 2 the kind of translation, 3 the studio. */
function near(k: Kept, t: Track, n: number, of: number): number {
  const l = langOf(t.lang);
  if (k.l && l && k.l !== l) return 0;
  const a = read(k.t);
  const b = read(t.title);
  if (a.who && b.who) {
    if (a.who === b.who) return a.kind === b.kind ? 3.5 : 3;
    const [s, w] = a.who.length < b.who.length ? [a.who, b.who] : [b.who, a.who];
    if (s.length > 3 && w.indexOf(s) >= 0) return 2.8;
  }
  if (a.kind && a.kind === b.kind) return a.who || b.who ? 2 : 3;
  // no names to go by: the same place in a file made the same way
  if (!a.who && !a.kind && !b.who && !b.kind && n === k.n && of === k.of) return k.l === l ? 2 : 1.5;
  return k.l && k.l === l ? 1 : 0;
}

function keyOf(card: any): string {
  if (!card || !card.id) return '';
  return card.id + '_' + (card.name || card.original_name || card.number_of_seasons || card.first_air_date ? 'tv' : 'movie');
}

/** card: gst.js opens a file while no player is there to ask. */
function title(card?: any): string {
  if (!card || !card.id) try { card = Lampa.Player.playdata().card; } catch (e) { /* nothing plays */ }
  if (!card || !card.id) { try { const a = Lampa.Activity.active(); card = a && (a.movie || a.card); } catch (e) { /* no page */ } }
  return keyOf(card);
}

function all(): Record<string, Kept> {
  try {
    const v = Lampa.Storage.get(STORE, '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
}

/** The person chose this track: number n of the file's of. */
export function keepVoice(t: Track, n = -1, of = 0, card?: any) {
  const key = title(card);
  if (!key) return;
  const map = all();
  map[key] = { l: langOf(t.lang), t: String(t.title || '').slice(0, 120), n, of, u: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > MAX) keys.sort((a, b) => map[b].u - map[a].u).slice(MAX).forEach((k) => { delete map[k]; });
  try { Lampa.Storage.set(STORE, map); } catch (e) { /* no room */ }
}

/** Which of the tracks is the voice this title is watched in; -1: nothing was chosen, or the file hasn't it. on: the
 *  track the file starts with, it stays when it is in the right language and nothing says more. */
export function voiceAt(tracks: Track[], on = -1, card?: any): number {
  const kept = all()[title(card)];
  if (!kept || !tracks || tracks.length < 2) return -1;
  let best = -1;
  let most = 0;
  let top = 0;
  tracks.forEach((t, i) => {
    const v = near(kept, t, i, tracks.length);
    // «Дубляж» twice, in DTS and in AC3: the one named to the letter, the one at the same place, the one that is on
    const like = v > 2.5 ? (t.title === kept.t ? 4 : 0) + (i === kept.n && tracks.length === kept.of ? 2 : 0) : 0;
    const rank = v * 100 + like + (i === on ? 1 : 0);
    if (v && rank > top) { top = rank; most = v; best = i; }
  });
  return most > 1 || (best >= 0 && on >= 0) ? best : -1;
}

export function initVoice() {
  (window as any).lampac_voice = { keep: keepVoice, at: voiceAt };
  // Lampa has just put on the track with the number the last episode's had, in the app too
  const take = (e: any, again = false) => {
    const list: any[] = (e && e.tracks) || [];
    const on = list.findIndex((t) => t.enabled || t.selected);
    const n = voiceAt(list.map(trackOf), on);
    if (n < 0 || (n === on && !again) || (list[n].__mx && !list[n].__mx.ok)) return; // ok: this device can play it
    // as Lampa's own menu does it
    list.forEach((t) => { t.enabled = false; t.selected = false; });
    list[n].enabled = true;
    list[n].selected = true;
  };
  try {
    Lampa.PlayerVideo.listener.follow('tracks', (e: any) => take(e));
    // An LG names its tracks apart, the same list for its first <video> and for the one that plays, and Lampa puts its own
    // number on after that: the mark in the list says nothing, the track is switched on each time.
    Lampa.PlayerVideo.listener.follow('webos_tracks', (e: any) => take(e, true));
    Lampa.PlayerVideo.listener.follow('loadeddata', () => setTimeout(() => {
      const v = Lampa.PlayerVideo.video();
      if (v && v.webos_tracks) take({ tracks: v.webos_tracks }, true);
    }, 0));
    // Lampa's own controls (a TV): their menu of tracks opens by itself, ours goes through bridge.ts
    const show = Lampa.Select.show;
    Lampa.Select.show = function (params: any) {
      const list = params && params.items;
      const done = params && params.onSelect;
      if (done && list && list.length && params.title === Lampa.Lang.translate('player_tracks')) {
        params.onSelect = function (t: any) {
          keepVoice(trackOf(t), list.indexOf(t), list.length);
          return done.apply(this, arguments);
        };
      }
      return show.apply(this, arguments);
    };
  } catch (e) { /* older Lampa */ }
}

/** One of the player's tracks (the app's, gst.js's, hls.js's, a <video>'s own) by its language and name; «Дорожка 2» we call
 *  a nameless one is no name. */
export function trackOf(t: any): Track {
  if (t.__mx) return { lang: t.__mx.lang || '', title: t.__mx.label || '' };
  return { lang: t.language || t.lang || '', title: '__title' in t ? t.__title : t.label || t.name || '' };
}
