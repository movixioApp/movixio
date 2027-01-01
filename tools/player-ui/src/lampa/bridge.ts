// The only module that talks to Lampa. Playback, menus and playlists stay on Lampa's engine (and on our other
// plugins that hook it: gst.js, abr.js, timecode.js, Watch Together). This side reads state from Lampa's events
// and drives it through the same calls Lampa's own panel makes, so those plugins keep working unchanged.

import { isTv } from '../dl/util';
import { placeText, T } from '../i18n';
import { changeAt, goAhead, lookAhead } from './ahead';
import { handing, isHanding } from './handover';
import { isChanging, isOpening, target } from './start';
import { nativeAbout, nativeCaps, nativeHdr, nativePip, onNativeCommand } from './video';
import { keepVoice, trackOf } from './voice';
import { pickedVoice } from '../dl/voice';

declare const Lampa: any;
declare const $: any;

const W = window as any;

export interface SkipState {
  type: string;
  label: string;
  /** Skipped in an earlier episode: it goes by itself in so many seconds; 0: it waits for the viewer. */
  wait: number;
}

/** A known segment of this play for the timeline (intro, recap, credits, preview); end null = to the video's end. */
export interface SkipMark {
  type: string;
  name: string;
  color: string;
  start: number;
  end: number | null;
}

/** Someone in a Watch Together room, as the server lists them (this device first). */
export interface TogetherPerson {
  pid: string;
  name: string;
  me: boolean;
  /** Drives the room. */
  controller: boolean;
  /** Made the room. */
  creator: boolean;
}

/** Watch Together (Modules/WatchTogether): the room this player shares, from window.WatchTogether.status(). */
export interface Together {
  inRoom: boolean;
  /** A room is being made or joined. */
  busy: boolean;
  host: boolean;
  /** The relay connection is up. */
  online: boolean;
  /** People in the room, this one included. */
  viewers: number;
  code: string;
  link: string;
  /** A room made here (the server keeps who drives it). */
  managed: boolean;
  /** 'one': only the one who drives plays, pauses, seeks and switches episodes; 'all': everyone may. */
  mode: 'one' | 'all';
  /** Listed among the open rooms. */
  pub: boolean;
  /** This device made the room: it hands the control over and takes it back, and sets how the room goes. */
  creator: boolean;
  /** This device may play, pause, seek and switch episodes. */
  control: boolean;
  /** Who drives, when it isn't this device. */
  controller: string;
  /** The one who drives lost its connection: the room goes on meanwhile. */
  away: boolean;
  people: TogetherPerson[];
  /** A card's "watch together": the creation panel opens by itself. */
  offer: boolean;
  /** The creation panel's last choices. */
  defPub: boolean;
  defMode: 'one' | 'all';
  /** The room plays (a member whose video the browser held back may start it). */
  playing: boolean;
  /** What plays. */
  title: string;
}

/** Another release is on its way into the open player (Modules/AutoSearch, mx_auto.hop()). */
export interface Hop {
  /** An episode the playing release lacks, or a lost video that is being brought back. */
  kind: 'episode' | 'rescue';
  /** "Включаем серию" */
  kicker: string;
  /** "2 сезон, 3 серия", or the film. */
  title: string;
  /** What is being done now. */
  step: string;
  began: number;
  /** Nothing helped: the person decides (again, or close). */
  failed: boolean;
}

/** Chromecast: 'none' hides the button (no Cast SDK, or no receiver on the network). */
export type CastPhase = 'none' | 'off' | 'connecting' | 'on';

export interface Snapshot {
  open: boolean;
  paused: boolean;
  loading: boolean;
  /** A play just started: the title's picture instead of a black screen until its first frame. */
  opening: boolean;
  /** Another quality, sound or release takes the place of what played: its last frame stays, under a sheen. */
  changing: boolean;
  /** What is being got ready while the old video still plays ("Русский · Дубляж", "1080p"), '' otherwise. */
  wait: string;
  /** Counts the plays: another source of the same video is one more, with the controls as they were. */
  turn: number;
  ended: boolean;
  time: number;
  duration: number;
  /** End of the buffered range around the current time, in seconds. */
  buffered: number;
  volume: number;
  muted: boolean;
  rate: number;
  title: string;
  info: string;
  /** The episode's own name ("Поход"): the playlist's, else TMDB's; '' when neither has one. */
  name: string;
  logo: string;
  hasTracks: boolean;
  hasSubs: boolean;
  /** Goes up when the player gets a new list of audio tracks or subtitles: an open menu reads it again. */
  lists: number;
  /** Goes up when more is known about the title's other releases (auto-search): their voices and qualities. */
  releases: number;
  /** Other releases may have voices this one lacks: «Дорожки» is there even for a file with one track. */
  hasVoices: boolean;
  quality: string;
  hasFlow: boolean;
  hasPlaylist: boolean;
  canNext: boolean;
  canPrev: boolean;
  nextTitle: string;
  nextImg: string;
  pip: boolean;
  fullscreen: boolean;
  skip: SkipState | null;
  marks: SkipMark[];
  cast: CastPhase;
  castDevice: string;
  /** A receiver plays this title and the controls drive it; the video here waits, paused and muted. */
  remote: boolean;
  /** The title's backdrop (the casting screen). */
  poster: string;
  /** HDR kind of the picture the app plays ("HDR10", "Dolby Vision", "HLG"), '' otherwise. */
  hdr: string;
  /** null: the Watch Together plugin isn't loaded. */
  together: Together | null;
  /** A one-off message for a toast. */
  notice: { text: string; n: number; /** More than a few words. */ long?: boolean } | null;
  hop: Hop | null;
}

const initial: Snapshot = {
  open: false, paused: true, loading: false, opening: false, changing: false, wait: '', turn: 0, ended: false, time: 0, duration: 0, buffered: 0, volume: 1,
  muted: false, rate: 1, title: '', info: '', name: '', logo: '', hasTracks: false, hasSubs: false, lists: 0, releases: 0, hasVoices: false,
  quality: '', hasFlow: false, hasPlaylist: false, canNext: false, canPrev: false, nextTitle: '', nextImg: '',
  pip: false, fullscreen: false, skip: null, marks: [], cast: 'none', castDevice: '', remote: false, poster: '', hdr: '', together: null, notice: null,
  hop: null,
};

let state: Snapshot = initial;
const subs = new Set<() => void>();

function set(patch: Partial<Snapshot>) {
  let changed = false;
  for (const k in patch) {
    const key = k as keyof Snapshot;
    if (state[key] !== patch[key]) { changed = true; break; }
  }
  if (!changed) return;
  state = { ...state, ...patch };
  subs.forEach((f) => f());
  nativeAbout(state);
}

export const store = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};

export function plain(s: unknown): string {
  return String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function capitalize(s: string) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// ------------------------------------------------------------------ menus (Lampa.Select capture)
//
// Lampa's player menus (tracks, subtitles, quality, flows, its settings and their submenus, menus of other
// plugins' panel buttons) all go through Lampa.Select.show(params). While our UI opens one, show() is captured:
// params come back to us and are drawn in our style. A pick replays exactly what Lampa's Select does on Enter
// (checkbox -> onCheck, onBeforeClose gate, element.onSelect || params.onSelect), so the handlers can't tell.

export interface MenuItem {
  key: number;
  title: string;
  /** Short inline note: the <sub> part of a title (quality labels). */
  note: string;
  /** Second line. */
  subtitle: string;
  selected: boolean;
  checkbox: boolean;
  checked: boolean;
  separator: boolean;
  disabled: boolean;
  raw: any;
}

export interface Menu {
  title: string;
  items: MenuItem[];
  nomark: boolean;
  params: any;
  /** Set by the UI for menus it draws its own way ('quality'). */
  kind?: string;
}

let capturing = 0;
let captured: any = null;

function hookSelect() {
  const Select = Lampa.Select;
  if (!Select || Select.__lpx) return;
  const show = Select.show;
  Select.show = function (params: any) {
    if (capturing && params && Array.isArray(params.items)) { captured = params; return; }
    return show.apply(this, arguments as any);
  };
  Select.__lpx = true;
}

function toMenu(p: any, selectedKey?: number): Menu {
  const items: MenuItem[] = [];
  p.items.forEach((it: any, i: number) => {
    if (!it || it.hide) return;
    const html = String(it.title == null ? '' : it.title);
    const sub = /<sub>([\s\S]*?)<\/sub>/i.exec(html);
    items.push({
      key: i,
      title: capitalize(plain(html.replace(/<sub>[\s\S]*?<\/sub>/gi, ''))),
      note: sub ? plain(sub[1]) : '',
      subtitle: plain(it.subtitle),
      selected: selectedKey === undefined ? !!it.selected : i === selectedKey,
      checkbox: !!it.checkbox,
      checked: !!it.checked,
      separator: !!it.separator,
      disabled: !!it.noenter,
      raw: it,
    });
  });
  return { title: plain(p.title), items, nomark: !!p.nomark, params: p };
}

/** Runs fn with Select captured; returns the last menu it opened, if any. */
function capture(fn: () => void): Menu | null {
  hookSelect();
  capturing++;
  captured = null;
  try { fn(); } catch (e) { console.warn('[player-ui]', e); } finally { capturing--; }
  const p = captured;
  captured = null;
  restoreController();
  return p ? toMenu(p) : null;
}

// A new audio track is a new stream, and the player then gets new lists of tracks and subtitles. A menu that is open
// at that moment must follow: Lampa takes the old mark off in its current list only.
function hookLists() {
  const P = Lampa.PlayerPanel;
  if (!P || P.__lpx) return;
  const renewed = () => set({ lists: state.lists + 1 });
  for (const name of ['setTracks', 'setSubs']) {
    const orig = P[name];
    if (typeof orig !== 'function') continue;
    P[name] = function () {
      const r = orig.apply(this, arguments as any);
      renewed();
      return r;
    };
  }
  // the stream's own subtitles reach the panel past setSubs
  Lampa.PlayerVideo.listener.follow('subs', renewed);
  P.__lpx = true;
}

/** Re-read a menu after its items changed (a pick updates Lampa's own item objects). */
export function refresh(m: Menu): Menu {
  return toMenu(m.params);
}

export type PickResult = { next: Menu } | { stay: Menu } | { close: true };

export function pick(m: Menu, item: MenuItem): PickResult {
  const p = m.params;
  const el = item.raw;
  if (item.separator || item.disabled) return { stay: m };
  const dummy = $('<div>');
  let stay = false;
  const next = capture(() => {
    if (el.checkbox) {
      el.checked = !el.checked;
      if (el.onCheck) el.onCheck(el, dummy); else if (p.onCheck) p.onCheck(el, dummy);
      stay = true;
      return;
    }
    if (p.onBeforeClose && !p.onBeforeClose()) { stay = true; return; }
    if (el.onSelect) el.onSelect(el, dummy); else if (p.onSelect) p.onSelect(el, dummy);
  });
  if (next) return { next };
  if (stay) return { stay: toMenu(p) };
  // nohide: Lampa keeps the menu open and only moves its 'selected' mark onto the picked row
  if (p.nohide) return { stay: toMenu(p, item.key) };
  return { close: true };
}

/** Lampa's onBack: a submenu reopens its parent (returned), a top menu just closes (null). */
export function back(m: Menu): Menu | null {
  return capture(() => { if (m.params.onBack) m.params.onBack(); });
}

/** A menu built by us, run through the same pick/back path as Lampa's. */
export function ownMenu(params: any): Menu {
  return toMenu(params);
}

// ------------------------------------------------------------------ Lampa's panel (hidden, still alive)

const STANDARD = ['quality', 'flow', 'subs', 'tracks', 'settings', 'pip', 'volume', 'fullscreen', 'playlist', 'next',
  'prev', 'playpause', 'mobile-more'];

function panelRoot(): any {
  try { return $(Lampa.PlayerPanel.render()); } catch (e) { return $(); }
}

function panelButton(name: string): any {
  const el = panelRoot().find('.player-panel__' + name);
  return el.length ? el.first() : null;
}

/** Open one of Lampa's player menus through its hidden panel button. */
export function openPanelMenu(name: 'tracks' | 'subs' | 'quality' | 'flow' | 'settings'): Menu | null {
  const btn = panelButton(name);
  if (!btn) return null;
  return capture(() => btn.trigger('hover:enter'));
}

/** A pick in the audio or subtitle menu, made in the list the player has now; returns that list with its new mark. */
export function pickTrack(name: 'tracks' | 'subs', item: MenuItem): Menu | null {
  const m = openPanelMenu(name);
  if (!m) return null;
  const now = m.items.find((x) => x.title === item.title);
  if (!now) return m;
  if (name === 'tracks') {
    keepVoice(trackOf(now.raw || {}), m.items.indexOf(now), m.items.length);
    pickedVoice(m.items.indexOf(now), m.items.length);
  }
  const r = pick(m, now);
  return 'next' in r ? r.next : 'stay' in r ? r.stay : refresh(m);
}

/** A voice another release of the title has (Modules/AutoSearch). */
export interface Voice {
  id: string;
  /** "ru" */
  lang: string;
  /** "Дубляж", "LostFilm" */
  name: string;
  /** "1080p · 8,1 ГБ" */
  release: string;
  /** It is being switched on. */
  on: boolean;
}

export interface Voices {
  list: Voice[];
  /** More releases are still being checked. */
  busy: boolean;
  /** The track that plays, for a file whose only one it is. */
  now: { lang: string; name: string } | null;
}

/** The voices of the title's other releases; null where there is nothing to offer. open: the menu is on screen, the
 *  server is asked for more of them. */
export function voices(open = false): Voices | null {
  try { return (!remote && W.mx_auto && W.mx_auto.voices && W.mx_auto.voices(open)) || null; } catch (e) { return null; }
}

/** The film goes on in that voice, from the same second, in the other release. */
export function takeVoice(id: string) {
  const v = voices()?.list.find((x) => x.id === id);
  if (v) keepVoice({ lang: v.lang, title: v.name });
  try { W.mx_auto.takeVoice(id); } catch (e) { /* no auto-search */ }
}

/** What plays stays: another release on its way is not wanted any more. track: the number of this file's track chosen by
 *  hand, the title goes on in its voice. */
export function stay(track?: number) {
  try { if (W.mx_auto && W.mx_auto.stay) W.mx_auto.stay(track); } catch (e) { /* no auto-search */ }
}

/** «Качество» is opened: the online sources of the title are looked for too. */
export function askSources() {
  try { if (W.mx_auto && W.mx_auto.look) W.mx_auto.look(); } catch (e) { /* no auto-search */ }
}

/** The server is still checking releases in other qualities. */
export function checkingReleases(): boolean {
  try { return !!(W.mx_auto && W.mx_auto.checking && W.mx_auto.checking()); } catch (e) { return false; }
}

function readReleases() {
  set({ releases: state.releases + 1, hasVoices: state.open && !!voices() });
}

export interface Extra {
  id: string;
  title: string;
  icon: string;
  el: any;
}

/** Buttons other plugins (and Lampa's optional ones) put on the panel: shown as rows of our settings popup. */
export function extras(): Extra[] {
  const out: Extra[] = [];
  panelRoot().find('.player-panel__tv-visible .button').each((_: number, node: HTMLElement) => {
    const el = $(node);
    if (el.hasClass('hide') || STANDARD.some((s) => el.hasClass('player-panel__' + s))) return;
    const title = plain(el.find('.tooltip').text()) || plain(el.attr('title')) || plain(el.text());
    if (!title) return;
    const svg = el.find('svg').first();
    out.push({ id: node.className + '|' + title, title, icon: svg.length ? svg[0].outerHTML : '', el });
  });
  return out;
}

export function runExtra(x: Extra): Menu | null {
  return capture(() => x.el.trigger('hover:enter'));
}

function readPanel() {
  const p = panelRoot();
  if (!p.length) return;
  const vis = (n: string) => { const el = p.find('.player-panel__' + n); return el.length > 0 && !el.hasClass('hide'); };
  set({
    hasTracks: vis('tracks'),
    hasSubs: vis('subs'),
    hasFlow: vis('flow'),
    quality: plain(p.find('.player-panel__quality').first().text()),
  });
}

// Lampa's menus give the controller back to whatever was active when they opened; its settings menu hands it to
// the hidden panel ('player_panel'). Keys we don't handle (Back) must reach the player's own controller.
const PANEL_CONTROLLERS = ['player_panel', 'player_rewind'];

function restoreController() {
  try {
    if (!Lampa.Player.opened()) return;
    const name = Lampa.Controller.enabled().name;
    if (PANEL_CONTROLLERS.indexOf(name) >= 0) Lampa.Controller.toggle('player');
  } catch (e) { /* not in the player */ }
}

/** Our hotkeys apply only while the player itself has the controller (not a Lampa dialog or another plugin). */
export function keysAllowed(): boolean {
  try {
    const name = Lampa.Controller.enabled().name;
    return name === 'player' || PANEL_CONTROLLERS.indexOf(name) >= 0;
  } catch (e) { return false; }
}

// ------------------------------------------------------------------ playback state

function video(): HTMLVideoElement | null {
  try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; }
}

function bufferedEnd(v: HTMLVideoElement): number {
  try {
    const b = v.buffered;
    const t = v.currentTime;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) >= t) return b.end(i);
  } catch (e) { /* no ranges yet */ }
  return 0;
}

function readMedia() {
  const v = video();
  if (!v || remote) return;
  set({
    muted: !!v.muted,
    volume: typeof v.volume === 'number' ? v.volume : 1,
    paused: isChanging() ? state.paused : !!v.paused,
    rate: v.playbackRate || 1,
    buffered: bufferedEnd(v),
    hdr: nativeHdr(),
  });
}

/** Lampa's playlist and where the playing item is in it. active() marks that item the way Lampa's own menu finds it
 * (by url, then by season and episode); a list the item isn't part of is someone else's leftover, not its series. */
function playlist(): { list: any[]; pos: number } {
  try {
    const list: any[] = Lampa.PlayerPlaylist.get() || [];
    Lampa.PlayerPlaylist.active();
    if (!list.some((it) => it && it.selected)) return { list: [], pos: -1 };
    return { list, pos: Lampa.PlayerPlaylist.position() };
  } catch (e) {
    return { list: [], pos: -1 };
  }
}

/** The playlist and the playing item's place in it (empty when the playing item isn't part of one). */
export function playingNow(): { list: any[]; pos: number } {
  return playlist();
}

function itemImage(it: any): string {
  const img = it && (it.img || it.thumbnail || it.poster);
  return img && !/img_broken/.test(String(img)) ? String(img) : '';
}

/** The next episode when the playing release has no more: auto-search finds it (searchEpisode). */
let beyond: { s: number; e: number } | null = null;

/** The episode after the playing one by the series' seasons, out already; null: that was the last one. */
function afterPlaying(): { s: number; e: number } | null {
  const { s, to: e } = playingSE;
  if (!s || !e || !fullEpisodes()) return null;
  const seasons = cardSeasons();
  const here = seasons.find((x) => x.n === s);
  const known = seasonCache[cardKey() + ':' + s];
  const count = Math.max(here ? here.count : 0, ...Object.keys(known || {}).map(Number));
  // a season of unknown length: its next number is a guess auto-search would spend a minute on
  if (!count) return null;
  const next = e < count ? { s, e: e + 1 } : seasons.filter((x) => x.n > s).map((x) => ({ s: x.n, e: 1 }))[0];
  if (!next) return null;
  const meta = (seasonCache[cardKey() + ':' + next.s] || {})[next.e];
  return airedEpisode(next.s, next.e, meta ? meta.date : '') ? next : null;
}

function readPlaylist() {
  const { list, pos } = playlist();
  const next = pos >= 0 ? list[pos + 1] : null;
  // not over a list Lampa couldn't number: whether the release has the next one can't be told
  beyond = !next && !list.some((it) => it && !Number(it.season)) ? afterPlaying() : null;
  set({
    // the full list («Автопоиск в списке серий») has every season even when the release is one file
    hasPlaylist: list.length > 1 || fullEpisodes(),
    canPrev: list.length > 1 && pos > 0,
    canNext: !!next || !!beyond,
    nextTitle: next ? episodeTitle(next) : beyond ? episodeName(beyond.s, beyond.e) || placeText(beyond.s, beyond.e) : '',
    nextImg: next ? itemImage(next) : '',
  });
}

/** Five minutes before the end the next episode's release is looked for, so that the change takes seconds. */
const WARM_BEFORE = 300;
let warmed = '';
function warmBeyond(time: number, duration: number) {
  if (!beyond || !(duration > 0) || duration - time > WARM_BEFORE) return;
  const key = cardKey() + ' ' + beyond.s + 'x' + beyond.e;
  if (warmed === key) return;
  warmed = key;
  try { const a = W.mx_auto; if (a && a.warm) a.warm(playingCard, beyond.s, beyond.e); } catch (e) { /* it is looked for when its time comes */ }
}

/** Where the credits begin; 0: nobody knows. */
const creditsAt = () => (state.marks.find((m) => m.type === 'credits') || { start: 0 }).start;

/** The next episode loads while this one ends (ahead.ts), when Lampa is to go on by itself. */
let lookedAt = 0;
function nextAhead(time: number, duration: number, v: any) {
  if (Date.now() - lookedAt < 1000) return;
  lookedAt = Date.now();
  if (!v || state.hop || lockedNow() || !field('playlist_next')) { lookAhead(null); return; }
  const { list, pos } = playlist();
  lookAhead({ time, duration, stored: bufferedEnd(v) - time, paused: !!v.paused, credits: creditsAt(), list, pos, beyond, card: playingCard });
}

/** The person goes on from the credits: this episode is a watched one, however long they are. */
function watched() {
  try {
    const tl = Lampa.Player.playdata().timeline;
    if (!tl || tl.stop_recording || !(state.duration > 0)) return;
    tl.waiting_for_user = true; // as Lampa's own «to the end»: the last seconds don't write over it
    tl.percent = 100;
    tl.duration = state.duration;
    tl.time = state.duration;
  } catch (e) { /* no timeline */ }
}

export interface Episode {
  key: number;
  season: number;
  episode: number;
  /** The last episode of the file: more than `episode` when it has several (a cartoon's stories). */
  to: number;
  /** The playlist's own name for it; '' when that is only "Серия 2" or a file name. */
  title: string;
  info: string;
  img: string;
  percent: number;
  /** Length from the saved progress, 0 when unknown. */
  minutes: number;
  current: boolean;
  raw: any;
}

/** "Серия", "Серия 2", "2 серия", "Episode 3", "E02", and the same in the catalogue's other languages: say nothing the
 *  numbers don't. */
// i18n-off: a pattern for names, in every language of theirs
const GENERIC = (() => {
  const w = 'сер[иі]я|серыя|[эе]п[иі]зод|[eé]pisod(?:e|io|ul)|epis[oó]dio|epizod(?:a|as|e)?|odcinek|serija|פרק|ep|e';
  const s = '(?:(?:сезон|season)\\s*\\d+|\\d+\\s*(?:сезон|season))\\s*[·,.:/–-]?\\s*'; // «Сезон 3 · Серия 11»
  return new RegExp('^(?:' + s + ')?(?:(?:' + w + ')\\.?\\s*\\d*|\\d+\\.?\\s*(?:' + w + ')?|第\\s*\\d+\\s*集)$', 'i');
})();
// i18n-on

export function genericName(name: string): boolean {
  return !name || GENERIC.test(name.trim());
}

/** The last episode of an item's file. */
function lastOf(it: any): number {
  return Math.max(Number(it && it.episode) || 0, Number(it && it.episode_to) || 0);
}

function episodeTitle(it: any): string {
  const t = plain(it.title || it.fname || '');
  return t.replace(/^\d+\s*\/\s*/, '');
}

export function episodes(): Episode[] {
  const { list, pos } = playlist();
  return list.map((it: any, i: number) => {
    const tl = it.timeline || {};
    let percent = Number(tl.percent) || 0;
    if (!percent && tl.time && tl.duration) percent = tl.time / tl.duration * 100;
    const info = placeText(Number(it.season) || 0, Number(it.episode) || 0, lastOf(it));
    const own = episodeTitle(it);
    return {
      key: i,
      season: Number(it.season) || 0,
      episode: Number(it.episode) || 0,
      to: lastOf(it),
      title: own && !genericName(own) && !FILE.test(own) && !/S\d{1,2}\s*[._-]?\s*E\d{1,3}/i.test(own) ? own : '',
      info,
      img: itemImage(it),
      percent: Math.max(0, Math.min(100, percent)),
      minutes: Number(tl.duration) > 0 ? Math.round(Number(tl.duration) / 60) : 0,
      current: i === pos,
      raw: it,
    };
  });
}

export interface EpisodeMeta {
  name: string;
  overview: string;
  /** "2011-04-17" */
  date: string;
  minutes: number;
  still: string;
}

export type SeasonMeta = Record<number, Record<number, EpisodeMeta>>;

const seasonCache: Record<string, Record<number, EpisodeMeta>> = {};
let playingCard: any = null;

/**
 * Names, descriptions, air dates, lengths and stills of the playing series' episodes, from TMDB through Lampa's own
 * (cached) request. Gives what it has; a season it couldn't get stays empty.
 */
export function seasonMeta(seasons: number[], done: (meta: SeasonMeta) => void) {
  const card = playingCard;
  const id = card && card.id ? (card.source || 'tmdb') + ':' + card.id : '';
  const finish = () => {
    const out: SeasonMeta = {};
    seasons.forEach((n) => { out[n] = (id && seasonCache[id + ':' + n]) || {}; });
    done(out);
  };
  const missing = id ? seasons.filter((n) => n > 0 && !seasonCache[id + ':' + n]) : [];
  if (!missing.length || !Lampa.Api || !Lampa.Api.seasons) { finish(); return; }
  let called = false;
  const end = () => { if (!called) { called = true; clearTimeout(timer); finish(); } };
  const timer = window.setTimeout(end, 10000);
  try {
    Lampa.Api.seasons(card, missing, (data: any) => {
      missing.forEach((n) => {
        const season = data && data[String(n)];
        if (!season || !Array.isArray(season.episodes)) return;
        const map: Record<number, EpisodeMeta> = {};
        season.episodes.forEach((e: any) => {
          map[Number(e.episode_number)] = {
            name: plain(e.name),
            overview: plain(e.overview),
            date: String(e.air_date || ''),
            minutes: Number(e.runtime) || 0,
            still: e.still_path ? Lampa.Api.img(e.still_path, isTv() ? 'w500' : 'w300') : '',
          };
        });
        seasonCache[id + ':' + n] = map;
      });
      end();
    });
  } catch (e) {
    end();
  }
}

/** What of these seasons is here already: the list opens with it instead of its places. */
export function seasonsKnown(seasons: number[]): SeasonMeta {
  const out: SeasonMeta = {};
  const key = cardKey();
  if (key) seasons.forEach((n) => { const m = seasonCache[key + ':' + n]; if (m) out[n] = m; });
  return out;
}

/** The episode's TMDB name, when its season was already fetched for the episodes list. */
export function episodeName(season: number, episode: number, to = episode): string {
  const key = cardKey();
  const map = key ? seasonCache[key + ':' + (season || 1)] : null;
  const names: string[] = [];
  for (let e = episode; map && e <= Math.max(episode, to); e++) {
    if (map[e] && map[e].name && !genericName(map[e].name)) names.push(map[e].name);
  }
  return names.join(' / ');
}

// ------------------------------------------------------------------ several episodes in a file (movixio-ui, src/pairs.js)

/** Which episode of the playing file is on the screen: a file with several has them one after another. */
export function episodeOnScreen(): number {
  const at = W.MxPairs && playingSE.to > playingSE.e
    ? W.MxPairs.at(playingCard, { s: playingSE.s, e: playingSE.e, t: playingSE.to }, state.time, state.duration) : null;
  return at ? at.e : playingSE.e;
}

/** An episode of the file that plays: the video goes to its beginning. */
export function goToEpisode(episode: number) {
  const P = W.MxPairs;
  if (!P || episode === episodeOnScreen()) return;
  actions.seek(P.from(playingCard, { s: playingSE.s, e: playingSE.e, t: playingSE.to }, episode, state.duration));
}

// ------------------------------------------------------------------ the full list («Автопоиск в списке серий»)

/** A season of the series by TMDB: its number, how many episodes it has (0: not known). */
export interface SeasonInfo {
  n: number;
  count: number;
}

/** The season and episode that play now (0, 0: not an episode). */
let playingSE = { s: 0, e: 0, to: 0 };

export function playingEpisode(): { s: number; e: number; to: number } {
  return playingSE;
}

function today(): string {
  const d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

/** Out already: its air date has come, else (no date) it is not past the last episode TMDB says aired. */
export function airedEpisode(season: number, episode: number, date: string): boolean {
  if (date) return date <= today();
  const last = playingCard && playingCard.last_episode_to_air;
  if (last && last.season_number) {
    return season < last.season_number || (season === last.season_number && episode <= last.episode_number);
  }
  return true;
}

/** The series' seasons that are out, from its card (TMDB): specials (0) and seasons yet to come left out. */
export function cardSeasons(): SeasonInfo[] {
  const c = playingCard;
  if (!c) return [];
  const out: SeasonInfo[] = [];
  const now = today();
  const last = c.last_episode_to_air;
  (Array.isArray(c.seasons) ? c.seasons : []).forEach((x: any) => {
    const n = parseInt(x && x.season_number, 10);
    if (!(n > 0)) return;
    const date = String((x && x.air_date) || '');
    const out_ = date ? date <= now : !!(last && last.season_number >= n);
    if (out_) out.push({ n, count: parseInt(x.episode_count, 10) || 0 });
  });
  if (!out.length) {
    const top = Math.min(parseInt(c.number_of_seasons, 10) || 0, 60);
    for (let n = 1; n <= top; n++) out.push({ n, count: 0 });
  }
  return out.sort((a, b) => a.n - b.n);
}

/** «Автопоиск в списке серий» (Modules/AutoSearch): the episodes list has every season of the series, and an episode
 *  the playing release lacks is found by auto-search. */
export function fullEpisodes(): boolean {
  const a = W.mx_auto;
  try {
    return !!(playingCard && a && typeof a.fullList === 'function' && a.fullList(playingCard) && cardSeasons().length);
  } catch (e) {
    return false;
  }
}

/** An episode the playing release lacks: auto-search finds its release and changes the video in this player (hop). */
export function searchEpisode(season: number, episode: number): boolean {
  const a = W.mx_auto;
  try {
    if (goAhead(season, episode)) return true;
    return !!(playingCard && a && typeof a.fromPlayer === 'function' && a.fromPlayer(playingCard, season, episode));
  } catch (e) {
    return false;
  }
}

/** How much of an episode is watched (0–100) by Lampa's timeline, for an episode the playlist doesn't hold. */
export function watchedPercent(season: number, episode: number): number {
  try {
    const v = playingCard && Lampa.Timeline && Lampa.Timeline.watchedEpisode ? Lampa.Timeline.watchedEpisode(playingCard, season, episode, true) : null;
    const p = v ? Number(v.percent) || (v.time && v.duration ? v.time / v.duration * 100 : 0) : 0;
    return Math.max(0, Math.min(100, p || 0));
  } catch (e) {
    return 0;
  }
}

/** Same as picking an item in Lampa's own playlist menu. */
export function playEpisode(ep: Episode, episode = 0) {
  const { list, pos } = playlist();
  if (list.indexOf(ep.raw) < 0) return;
  // one of the episodes in its file was pressed: it starts from there
  if (W.MxPairs && ep.to > ep.episode) {
    W.MxPairs.expect(playingCard, { s: ep.season, e: ep.episode, t: ep.to }, ep.raw.timeline && ep.raw.timeline.hash, episode);
  }
  Lampa.PlayerPlaylist.listener.send('select', { playlist: list, item: ep.raw, position: pos });
}

export function cardOf(data: any): any {
  if (data && data.card) return data.card;
  try { const a = Lampa.Activity.active(); return (a && (a.card || a.movie)) || null; } catch (e) { return null; }
}

const FILE = /\.(mkv|mp4|avi|m4v|mov|ts|m2ts|webm|wmv|flv|mpg|mpeg|m3u8)$/i;

/** "The.Show.S01E02.1080p.WEB-DL.mkv" -> "The Show S01E02 1080p WEB-DL" (a torrent file played without a card). */
function fromFile(s: string) {
  return s.replace(FILE, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** What a play (or a playlist item) is: the title, "1 сезон, 2 серия", the episode's own name, the numbers and the card. */
export function describe(data: any) {
  return titleOf(data);
}

/** Which title is playing: "tmdb:1399", '' without a card. */
export function cardKey(): string {
  const c = playingCard;
  return c && c.id ? (c.source || 'tmdb') + ':' + c.id : '';
}

/** The card's wide picture, else its poster. */
export function posterOf(card: any): string {
  if (!card) return '';
  try {
    if (card.backdrop_path) return Lampa.Api.img(card.backdrop_path, 'w1280');
    if (card.poster_path) return Lampa.Api.img(card.poster_path, 'w500');
  } catch (e) { /* no Api */ }
  return typeof card.img === 'string' && !/img_broken/.test(card.img) ? card.img : '';
}

export function titleOf(data: any) {
  const card = cardOf(data);
  const name = plain((card && (card.title || card.name)) || (data && data.first_title) || '');
  const raw = plain(data && data.title).replace(/^\d+\s*\/\s*/, '');
  let season = Number(data && data.season) || 0;
  let episode = Number(data && data.episode) || 0;
  if (!season || !episode) {
    const m = /S(\d{1,2})\s*[._-]?\s*E(\d{1,3})/i.exec(raw);
    if (m) { season = season || +m[1]; episode = episode || +m[2]; }
  }
  // films show the logo alone; episodes add "1 сезон, 2 серия", and the UI adds the episode's own name when it has one
  const to = lastOf(data);
  const info = episode ? placeText(season, episode, to) : '';
  const own = raw && raw !== name && !FILE.test(raw) && !/S\d{1,2}\s*[._-]?\s*E\d{1,3}/i.test(raw) && !genericName(raw);
  return { title: name || fromFile(raw), info, card, season, episode, to, name: own && episode ? raw : '' };
}

// ------------------------------------------------------------------ actions

let pendingSeek = -1;
let pendingTimer = 0;
/** Presses of a ten-second button still coming (seekBy with a wait): the video goes when they are over. */
let soon = 0;

/** A receiver (Chromecast) the controls drive instead of the video here. */
export interface Remote {
  playPause(): void;
  seek(seconds: number): void;
  setVolume(value: number): void;
  toggleMute(): void;
}

let remote: Remote | null = null;

const notSoon = () => { clearTimeout(soon); soon = 0; };

function holdSeek(t: number, ms: number) {
  pendingSeek = t;
  clearTimeout(pendingTimer);
  pendingTimer = window.setTimeout(() => { pendingSeek = -1; }, ms);
}

/** Hand the controls to a receiver (null gives them back to the video here). */
export function setRemote(r: Remote | null) {
  if (remote === r) return;
  remote = r;
  pendingSeek = -1;
  notSoon();
  if (r) { set({ remote: true, ended: false, buffered: 0, skip: null }); return; }
  set({ remote: false });
  if (!state.open) return;
  readMedia();
  readLoading();
  onSkip();
  const v = video();
  if (v) set({ time: v.currentTime || 0, duration: isFinite(v.duration) ? v.duration : 0, paused: !!v.paused });
}

/** The receiver's state, while it has the controls. */
export function remoteState(p: { time: number; duration: number; paused: boolean; loading: boolean; volume: number; muted: boolean }) {
  if (!remote) return;
  // a seek just asked for: keep showing its target until the receiver reports a time near it
  if (pendingSeek >= 0 && Math.abs(p.time - pendingSeek) < 3) { pendingSeek = -1; clearTimeout(pendingTimer); }
  set({ ...p, time: pendingSeek >= 0 ? pendingSeek : p.time, buffered: 0, ended: false });
}

/** Cast state and messages, from the cast module. */
export function publish(p: Partial<Snapshot>) { set(p); }

export function notify(text: string, long?: boolean) { set({ notice: { text, n: Date.now(), long } }); }

function readTogether(): Together | null {
  const wt = W.WatchTogether;
  let st: any = null;
  try { st = wt && wt.status ? wt.status() : null; } catch (e) { st = null; }
  if (!st) return null;
  const people: TogetherPerson[] = Array.isArray(st.people)
    ? st.people.map((p: any) => ({
      pid: String(p.pid || ''), name: String(p.name || ''), me: !!p.me, controller: !!p.controller, creator: !!p.creator,
    }))
    : [];
  const next: Together = {
    inRoom: !!st.inRoom, busy: !!st.busy, host: !!st.host, online: !!st.online,
    viewers: Number(st.viewers) || 0, code: String(st.code || ''), link: String(st.link || ''),
    managed: !!st.managed, mode: st.mode === 'all' ? 'all' : 'one', pub: !!st.pub, creator: !!st.creator,
    control: st.control !== false, controller: String(st.controller || ''), away: !!st.away, people,
    offer: !!st.offer, defPub: !!st.defPub, defMode: st.defMode === 'all' ? 'all' : 'one', playing: !!st.playing,
    title: String(st.title || ''),
  };
  // the same values keep the same object: no re-render for nothing
  const prev = state.together;
  if (prev && JSON.stringify(prev) === JSON.stringify(next)) return prev;
  return next;
}

function onTogether() { set({ together: readTogether() }); }

/** In a room someone else drives: true, and who does is said (a held key says it once, not on every repeat). The
 *  plugin puts back anything that gets past (a key Lampa owns). `start`: a video the browser held back may still
 *  start when the room plays - that is catching up, not driving. */
let lockSaidAt = 0;
function lockedNow(): boolean {
  const t = state.together;
  return !!t && t.inRoom && !t.control;
}
function locked(start = false): boolean {
  const t = state.together;
  if (!t || !t.inRoom || t.control) return false;
  if (start && t.playing && state.paused) return false;
  if (Date.now() - lockSaidAt > 1500) {
    lockSaidAt = Date.now();
    notify(t.controller ? T('Управляет {name}', { name: t.controller }) : T('Управляет ведущий'));
  }
  return true;
}

/** The plugin's API, when it is loaded. */
function wt(): any {
  return W.WatchTogether || null;
}

export const actions = {
  playPause() {
    if (locked(true)) return;
    if (remote) { remote.playPause(); set({ paused: !state.paused }); return; }
    Lampa.PlayerPanel.listener.send('playpause', {});
  },
  play() {
    if (locked(true)) return;
    if (remote) { if (state.paused) actions.playPause(); return; }
    const v = video();
    if (v && v.paused) actions.playPause();
  },
  seek(seconds: number) {
    if (locked()) return;
    notSoon();
    if (remote) {
      if (!state.duration) return;
      const target = Math.max(0, Math.min(seconds, state.duration - 1));
      remote.seek(target);
      holdSeek(target, 5000);
      set({ time: target });
      return;
    }
    const v = video();
    if (!v || !v.duration || !isFinite(v.duration)) return;
    const t = Math.max(0, Math.min(seconds, v.duration - 0.5));
    // Lampa's PlayerVideo.to() pauses and resumes; moving the position keeps the play state as it is
    try { v.currentTime = t; } catch (e) { return; }
    holdSeek(t, 1200);
    set({ time: t, ended: false });
  },
  /** Relative seek; repeated presses add up even while the previous seek is still loading. With `wait` (ms) the bar goes
   *  at once and the video when the presses are over: one jump for all of them, and none while the buttons move. */
  seekBy(delta: number, wait = 0) {
    if (locked()) return;
    const v = video();
    if (!remote && !v) return;
    const to = (pendingSeek >= 0 ? pendingSeek : remote ? state.time : v!.currentTime || 0) + delta;
    const length = remote ? state.duration : v!.duration;
    if (!wait || !(length > 0 && isFinite(length))) { actions.seek(to); return; }
    const t = Math.max(0, Math.min(to, length - (remote ? 1 : 0.5)));
    const plays = () => state.title + '|' + state.info + '|' + state.turn;
    const was = plays();
    notSoon();
    holdSeek(t, wait + 1200);
    set({ time: t, ended: false });
    soon = window.setTimeout(() => { soon = 0; if (state.open && plays() === was) actions.seek(t); }, wait);
  },
  setVolume(value: number) {
    const v = video();
    const vol = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
    if (remote) { remote.setVolume(vol); set({ volume: vol, muted: false }); return; }
    try { Lampa.PlayerVideo.volume(vol); } catch (e) { if (v) v.volume = vol; }
    if (v && vol > 0 && v.muted) v.muted = false;
    readMedia();
  },
  toggleMute() {
    if (remote) { remote.toggleMute(); set({ muted: !state.muted }); return; }
    const v = video();
    if (!v) return;
    if (v.muted || v.volume === 0) {
      v.muted = false;
      if (v.volume === 0) actions.setVolume(0.5);
    } else v.muted = true;
    readMedia();
  },
  fullscreen() { Lampa.PlayerPanel.listener.send('fullscreen', {}); },
  pip() {
    if (remote) return;
    // in the app the small window is the app's own (the WebView has none)
    if (!nativePip()) Lampa.PlayerPanel.listener.send('pip', {});
  },
  next() {
    if (locked()) return;
    if (state.time >= changeAt({ duration: state.duration, credits: creditsAt() }) - 1) watched();
    if (beyond) searchEpisode(beyond.s, beyond.e);
    else Lampa.PlayerPanel.listener.send('next', {});
  },
  prev() { if (!locked()) Lampa.PlayerPanel.listener.send('prev', {}); },
  close() { Lampa.Player.close(); },
  /** The wait for another release: given up (the episode that played goes on), or started once more. */
  hopCancel() { const a = W.mx_auto; if (a && a.cancelHop) a.cancelHop(); },
  hopRetry() { const a = W.mx_auto; if (a && a.retryHop) a.retryHop(); },
  speed(value: string) {
    if (locked()) return;
    Lampa.PlayerPanel.listener.send('speed', { speed: value });
    readMedia();
  },
  /** Someone else drives the room: says who (for the controls that only show it). */
  lockedNotice() { locked(); },
  size(value: string) { Lampa.PlayerPanel.listener.send('size', { size: value }); },
  subtitleSize(value: string) {
    Lampa.Storage.set('subtitles_size', value);
    Lampa.PlayerPanel.listener.send('subs', { type: 'subtitles_size', value });
  },
  skip() { const s = W.lampac_introskip; if (s && s.skip) s.skip(); },
  dismissSkip() { const s = W.lampac_introskip; if (s && s.dismiss) s.dismiss(); },
  /** Makes a room from this play when there is none and hands its link out: the bot's Telegram message, the phone's
   *  share sheet, or the clipboard. */
  together(mode: 'telegram' | 'copy' | 'share') {
    const wt = W.WatchTogether;
    if (!wt || !wt.share) return;
    if (state.together && !state.together.inRoom) set({ together: { ...state.together, busy: true } });
    wt.share(mode, (ok: boolean, text: string) => {
      onTogether();
      if (text) notify(text);
      else if (!ok) notify(T('Не получилось, попробуйте ещё раз'));
    });
  },
  leaveTogether() {
    const wt = W.WatchTogether;
    if (wt && wt.leave) wt.leave();
    onTogether();
    notify(T('Вы вышли из совместного просмотра'));
  },
  /** A room from this play, as the creation panel set it up. */
  togetherCreate(pub: boolean, mode: 'one' | 'all') {
    const api = wt();
    if (!api || !api.create) return;
    if (state.together) set({ together: { ...state.together, busy: true } });
    api.create({ pub, mode }, (ok: boolean, text: string) => {
      onTogether();
      if (text) notify(text);
      else if (!ok) notify(T('Не получилось, попробуйте ещё раз'));
    });
  },
  /** The room goes to someone else in it (the creator, or whoever drives now, may). */
  togetherGive(pid: string) { const api = wt(); if (api && api.give) api.give(pid); },
  /** The creator drives again. */
  togetherTake() { const api = wt(); if (api && api.take) api.take(); },
  /** How the room goes (its creator): everyone drives or one does, listed or not. */
  togetherMode(mode: 'one' | 'all', pub: boolean) { const api = wt(); if (api && api.mode) api.mode(mode, pub); },
  /** The card's offer was taken up (the panel opened). */
  togetherOffered() { const api = wt(); if (api && api.offered) api.offered(); },
  /** Draws the invitation's QR code into el; done(drawn). */
  togetherQr(el: HTMLElement, text: string, done: (ok: boolean) => void) {
    const api = wt();
    if (!api || !api.qr) { done(false); return; }
    try { api.qr(el, text, done); } catch (e) { done(false); }
  },
  /** The open rooms (Lampa's list: joining one closes this player). */
  togetherRooms() { const api = wt(); if (api && api.rooms) api.rooms(); },
};

export function storage(name: string, def: string): string {
  try { return String(Lampa.Storage.get(name, def)); } catch (e) { return def; }
}

export function field(name: string): any {
  try { return Lampa.Storage.field(name); } catch (e) { return undefined; }
}

export function t(key: string, fallback: string): string {
  try {
    const s = Lampa.Lang.translate(key);
    return s && s !== key ? s : fallback;
  } catch (e) { return fallback; }
}

// ------------------------------------------------------------------ wiring

let observer: MutationObserver | null = null;
let playerEl: HTMLElement | null = null;

function onFullscreen() {
  set({ fullscreen: !!(document.fullscreenElement || (document as any).webkitFullscreenElement) });
}

function readMarks(): SkipMark[] {
  const s = W.lampac_introskip;
  let list: any[] = [];
  try { list = s && s.marks ? s.marks() : []; } catch (e) { list = []; }
  return (Array.isArray(list) ? list : [])
    .filter((m) => m && typeof m.start === 'number')
    .map((m) => ({
      type: String(m.type || ''), name: plain(m.name), color: String(m.color || ''),
      start: m.start, end: typeof m.end === 'number' ? m.end : null,
    }));
}

function onSkip() {
  const marks = readMarks();
  if (remote) { set({ skip: null, marks }); return; }
  const s = W.lampac_introskip;
  let st: any = null;
  try { st = s && s.state ? s.state() : null; } catch (e) { st = null; }
  const v = video();
  const wait = st ? (Number(st.wait) || 0) / ((v && v.playbackRate) || 1) : 0;
  set({ skip: st ? { type: String(st.type || ''), label: plain(st.label), wait } : null, marks });
}

function readLoading() {
  if (!playerEl || remote) return;
  const pv = playerEl.querySelector('.player-video');
  const failed = !!(pv && pv.classList.contains('player-video--error'));
  const changing = isChanging() && !failed;
  const opening = isOpening() && !changing && !failed;
  set({
    loading: !failed && (!!(pv && pv.classList.contains('video--load')) || playerEl.classList.contains('player--loading') || changing || opening),
    opening, changing,
  });
}

/** The video on its way has its second already: the scale shows it, not the zero every video opens with. */
export function onStart() {
  if (!state.open) return;
  const to = target();
  if (to && !remote) set({ time: to.t, duration: to.duration || state.duration });
  if (!isOpening()) readMedia();
  readLoading();
}

/** What gst.js (a sound track) and auto-search (a release) are getting ready while the old video plays. */
function readWait() {
  let text = '';
  try { const g = W.lampac_gst && W.lampac_gst.switching && W.lampac_gst.switching(); if (g) text = plain(g.label) || T('Звук'); } catch (e) { /* older gst.js */ }
  try { const a = W.mx_auto && W.mx_auto.changing && W.mx_auto.changing(); if (a) text = plain(a.label) || T('Другая раздача'); } catch (e) { /* no auto-search */ }
  if (!text && handing()) text = plain(handing()) || T('другое качество');
  set({ wait: state.open ? text : '' });
}

let nameSeq = 0;
/** A play started (also every episode switch) with our UI on. */
export function attach(data: any, player: HTMLElement) {
  hookSelect();
  hookLists();
  W.lampac_player_ui_active = true;
  const tt = titleOf(data);
  playingCard = tt.card;
  playingSE = { s: tt.season || 0, e: tt.episode || 0, to: tt.to || tt.episode || 0 };
  set({
    open: true, ended: false, title: tt.title, info: tt.info, name: tt.name || episodeName(tt.season, tt.episode, tt.to),
    turn: state.turn + 1, skip: null, marks: readMarks(), pip: canPip(),
    ...(isHanding() ? {} : { time: 0, duration: 0, buffered: 0 }), // the same second goes on in another source
    // a room's stream has no card: the room's backdrop comes with it
    poster: posterOf(tt.card) || String((data && data.background) || ''), hdr: '',
  });
  publishArt();
  // no name of its own: TMDB's, once its season is fetched (seasonMeta keeps it for the episodes list too)
  const seq = ++nameSeq;
  if (tt.episode && !state.name) {
    seasonMeta([tt.season || 1], () => {
      if (seq !== nameSeq || !state.open) return;
      set({ name: episodeName(tt.season, tt.episode, tt.to) });
      readPlaylist(); // the season's length and dates are known now: whether there is a next episode
    });
  }
  readMedia();
  readPanel();
  readPlaylist();
  readLoading();
  setTimeout(() => { if (state.open) readReleases(); }, 0); // auto-search hears of this play after us
  onFullscreen();
  onSkip();
  onTogether();
  if (playerEl !== player || !observer) {
    if (observer) observer.disconnect();
    playerEl = player;
    // The hidden panel keeps the quality label and which buttons apply up to date; the player and its video box
    // carry the loading classes.
    observer = new MutationObserver(() => { readPanel(); readLoading(); });
    observer.observe(player, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true, characterData: true });
  }
  return tt.card;
}

export function detach() {
  if (observer) { observer.disconnect(); observer = null; }
  playerEl = null;
  W.lampac_player_ui_active = false;
  playingCard = null;
  playingSE = { s: 0, e: 0, to: 0 };
  remote = null;
  pendingSeek = -1;
  notSoon();
  // the receiver outlives the player: its state stays for the next one
  set({ ...initial, lists: state.lists, cast: state.cast, castDevice: state.castDevice });
}

/** The small window: the app's own, else the browser's (Android's WebView has none). */
function canPip(): boolean {
  const caps = nativeCaps();
  if (caps) return !!caps.pip;
  return !!(document as any).pictureInPictureEnabled && !Lampa.Platform.is('android');
}

let wired = false;

function isOurVideo(e: Event) {
  return e.target === video();
}

function readHop() {
  let hop: Hop | null = null;
  try { const a = W.mx_auto; hop = (a && a.hop && a.hop()) || null; } catch (e) { hop = null; }
  set({ hop: state.open ? hop : null });
}

/** One-time subscriptions to Lampa's player events. */
export function wire() {
  if (wired) return;
  wired = true;
  const V = Lampa.PlayerVideo.listener;
  V.follow('timeupdate', (e: any) => {
    if (!state.open || remote) return;
    const v = video();
    const to = target();
    if (to && (Number(e.current) || 0) < to.t - 3) return; // it opens: not there yet
    set({
      time: pendingSeek >= 0 ? pendingSeek : Number(e.current) || 0,
      duration: Number(e.duration) || 0,
      paused: v && !isChanging() ? !!v.paused : state.paused,
      buffered: v ? bufferedEnd(v) : 0,
    });
    warmBeyond(Number(e.current) || 0, Number(e.duration) || 0);
    nextAhead(Number(e.current) || 0, Number(e.duration) || 0, v);
  });
  V.follow('play', () => { if (!remote) set({ paused: false, ended: false }); });
  // a video that gives its place to another one pauses too: the person didn't, and the controls stay as they were
  V.follow('pause', () => { if (!remote && !isChanging()) set({ paused: true }); });
  V.follow('canplay', () => { readMedia(); readPanel(); });
  V.follow('loadeddata', () => { readMedia(); readPlaylist(); });
  V.follow('ended', () => {
    if (remote) return;
    const v = video();
    if (v && v.ended === false) return; // Lampa has gone on to the next episode already
    set({ ended: true });
    // Lampa plays on by itself within the release only
    if (beyond && !state.hop && field('playlist_next') && !lockedNow()) searchEpisode(beyond.s, beyond.e);
  });
  ['tracks', 'subs', 'levels', 'translate'].forEach((n) => V.follow(n, () => setTimeout(readPanel, 0)));
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('webkitfullscreenchange', onFullscreen);
  window.addEventListener('lampac-introskip', onSkip);
  window.addEventListener('lampac-wt', onTogether);
  window.addEventListener('mx-auto-hop', readHop);
  window.addEventListener('mx-gst-switch', readWait);
  window.addEventListener('mx-handover', readWait);
  window.addEventListener('mx-auto-switch', () => { readWait(); readReleases(); });
  window.addEventListener('mx-auto-releases', readReleases);
  // media events don't bubble, but they do pass the capture phase of their ancestors
  const media = (e: Event) => { if (state.open && isOurVideo(e)) readMedia(); };
  ['volumechange', 'ratechange', 'progress'].forEach((n) => document.addEventListener(n, media, true));
  document.addEventListener('seeked', (e) => {
    if (!isOurVideo(e) || remote || soon) return;
    pendingSeek = -1;
    readMedia();
  }, true);
  onNativeCommand((name) => { if (name === 'next' && state.open && state.canNext) actions.next(); });
  try { Lampa.PlayerPlaylist.listener.follow('set', () => readPlaylist()); } catch (e) { /* older Lampa */ }
}

export function setLogo(url: string) {
  set({ logo: url });
  publishArt();
}

/** The backdrop and logo of what plays, for the Watch Together plugin. */
function publishArt() {
  W.lampac_player_art = { poster: state.poster, logo: state.logo };
}
