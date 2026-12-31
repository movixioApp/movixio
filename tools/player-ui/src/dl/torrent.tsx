// Downloads from torrents, through the server's TorrServer (Lampac's /ts). "Скачать" on the card finds a release by
// itself where there is auto-search (get.tsx). Here a person picks one. Three ways in:
//  * "Скачать" on the card, or «Выбрать раздачу» in that sheet: one sheet goes release → season → quality, the episodes listed like the reference's
//    seasons tab (still, number, date, size, a ⬇ each) under "Скачать сезон";
//  * a ⬇ on every release in Lampa's torrent list: the same sheet, from that release on;
//  * a ⬇ on every video of an opened release, and "Скачать N сезон" rows on top of its files.
// dl.py reads the file from TorrServer by its stream link and converts it like any other source. The link carries the
// magnet, so a torrent TorrServer has dropped in the meantime comes back by itself. "Исходное" in the app (1.0.5 on)
// skips the server: the app takes the file itself from that link, as it is, with every voice and subtitle.
//
// What the server can do (server.ts) changes the sheet: without re-encoding there is no quality to pick, the release's
// own is said instead; without the download service at all the browser saves the release's file itself (saveFile).

import { useEffect, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { N, placeText, T, Tn } from '../i18n';
import { groupMeta, seasonData, type EpisodeMeta, type SeasonData } from './meta';
import {
  active, addItems, authToken, command, directDownloads, getDl, hasNative, isWebDl, itemByKey, overall, saveSettings,
  subscribe, useDl, type DlItem, type NewItem, type Quality,
} from './native';
import { ensureQuality, qualities, savedQuality } from './quality';
import { canEncode, dlMode, useDlMode } from './server';
import { bindPress, Btn, IcoBack, IcoCheck, IcoDownload, openSheet, Ring, StateIcon } from './ui';
import {
  askLogin, bytes, dateText, episodesText, estimate, groupOf, heightOf, isTv, keyOf, noty, qualityNote, qualityTitle,
  timelineHash, titleOf, tmdbImage,
} from './util';
import { keepTrack } from './voice';
import { appleMobile, standalone } from './web/pwa';

declare const Lampa: any;
declare const $: any;

const W = window as any;

/** The browser can save a release's file itself. Not on a TV, not in an app (nothing there takes a file from a page),
 *  not in the iPhone's home-screen app (it opens the link instead of saving it). */
export function fileDownloads(): boolean {
  return !W.MovixioNative && !W.AndroidJS && !isTv() && !(appleMobile() && standalone());
}

/** This page downloads that way: there is no engine of ours behind the buttons (index.ts). */
export function byFile(): boolean {
  return !hasNative() && !!W.MovixioFiles;
}

/** There is something to download with. */
export function canOffer(): boolean {
  return hasNative() || byFile();
}

// ------------------------------------------------------------------ TorrServer

const VIDEO = ['asf', 'wmv', 'divx', 'avi', 'mp4', 'm4v', 'mov', '3gp', '3g2', 'mkv', 'trp', 'tp', 'mts', 'mpg', 'mpeg',
  'dat', 'vob', 'rm', 'rmvb', 'm2ts', 'ts'];
const SUBS = ['srt', 'ass', 'ssa', 'vtt'];

/** A search result, as Lampa's parser (Jackett / JacRed) gives it. */
export interface Release {
  Title: string;
  Size?: number | string;
  Seeders?: number;
  Peers?: number;
  Tracker?: string;
  MagnetUri?: string;
  Link?: string;
  PublishDate?: string;
  info?: { quality?: number | string; videotype?: string; voices?: string[]; seasons?: number[] } | null;
  ffprobe?: any[] | null;
}

export interface TFile {
  id: number;
  path: string;
  name: string;
  length: number;
  season: number;   // 0: not an episode
  episode: number;
}

interface Track {
  ord: number;      // the number among the file's audio streams: dl.py's `audio`
  name: string;
  lang: string;
  def: boolean;
}

export interface Torrent {
  hash: string;
  link: string;     // what the stream links give TorrServer: the magnet when known, else the hash
  title: string;
  tracker: string;
  height: number;   // the release's video height (0: not known)
  hdr: string;      // HDR / DV, '' for neither
  codec: string;    // hevc / av1 / mpeg4 when the release says so, '' otherwise
  videos: TFile[];
  subs: TFile[];
  audio: Track[];
  voice?: string;   // the voice it is taken for, by its studio's name (get.tsx); else the track's own name is said
}

/** info hash → the magnet (or .torrent link) Lampa or the sheet opened the release with. */
const links = new Map<string, string>();

function ext(p: string): string {
  return (p.split('.').pop() || '').toLowerCase();
}

function baseName(p: string): string {
  return p.split('\\').pop()!.split('/').pop() || p;
}

function natural(a: string, b: string): number {
  const pad = (s: string) => s.replace(/\d+/g, (m) => (m.length > 3 ? m : ('000' + m).slice(-4)));
  return pad(a).localeCompare(pad(b));
}

function tsUrl(): string {
  try { return String(Lampa.Torserver.url() || '').replace(/\/+$/, ''); } catch (e) { return ''; }
}

/** The server fetches the file itself: only the TorrServer of this site (its /ts) is within its reach. The app takes
 *  a file as it is from any TorrServer. */
export function tsHere(): boolean {
  const u = tsUrl();
  if (!u) return false;
  if (directDownloads() && !canEncode()) return true;
  try { return new URL(u, location.href).host === location.host; } catch (e) { return false; }
}

function b32hex(s: string): string {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.toUpperCase()) {
    const v = A.indexOf(c);
    if (v < 0) return '';
    bits += ('00000' + v.toString(2)).slice(-5);
  }
  let out = '';
  for (let i = 0; i + 4 <= bits.length; i += 4) out += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return out;
}

/** The info hash of a magnet link (hex), '' for anything else. */
export function btih(link: string): string {
  const m = /xt=urn:btih:([0-9a-z]+)/i.exec(link || '');
  if (!m) return '';
  if (m[1].length === 40) return m[1].toLowerCase();
  if (m[1].length === 32) return b32hex(m[1]).slice(0, 40);
  return '';
}

const ENT: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

/** Trackers give titles HTML-escaped ("&amp;"): Lampa shows them as HTML, the sheet as text. */
function unhtml(s: string): string {
  return String(s || '').replace(/&(#\d{1,6}|[a-z]{2,4});/gi, (all, e: string) =>
    e[0] === '#' ? String.fromCharCode(+e.slice(1)) : ENT[e.toLowerCase()] || all);
}

function linkOf(rel: Release): string {
  return rel.MagnetUri || rel.Link || '';
}

function remember(hash: string, link: string) {
  if (hash && link && link.toLowerCase() !== hash.toLowerCase()) links.set(hash.toLowerCase(), link);
}

function streamUrl(t: Torrent, f: TFile): string {
  return tsUrl() + '/stream/' + encodeURIComponent(baseName(f.path)) + '?link=' + encodeURIComponent(t.link) +
    '&index=' + f.id + '&play';
}

/** The link for this browser: where accounts are on, TorrServer wants to know whose request it is. The site puts that
 *  into the links Lampa builds for its player (Modules/TorrServer/plugins.js), and it is taken from there. */
function fileUrl(t: Torrent, f: TFile): string {
  let uid: RegExpExecArray | null = null;
  try { uid = /[?&](uid=[^&#]+)/.exec(String(Lampa.Torserver.stream(f.path, t.hash, f.id) || '')); } catch (e) { /* open server */ }
  return streamUrl(t, f) + (uid ? '&' + uid[1] : '');
}

/** A TorrServer with a password: what Lampa itself tells it. */
function tsAuth(): Record<string, string> | undefined {
  try {
    const st = Lampa.Storage;
    const login = st.field('torrserver_auth') ? String(st.get('torrserver_login', '') || '') : '';
    const pass = String((st.value ? st.value('torrserver_password') : st.get('torrserver_password', '')) || '');
    return login ? { Authorization: 'Basic ' + btoa(unescape(encodeURIComponent(login + ':' + pass))) } : undefined;
  } catch (e) {
    return undefined;
  }
}

/** The service behind /dl/ works only for accounts; where there is none, there is nobody to sign in to. */
function mustSignIn(): boolean {
  return !byFile() && dlMode() !== 'none' && !authToken();
}

function posterOf(card: any): string {
  return (card && (card.img || tmdbImage(card.poster_path, 'w300'))) || '';
}

/** Adds the release to TorrServer, as Lampa does when one is opened. Resolves with its info hash. */
function addTorrent(rel: Release, card: any): Promise<string> {
  return new Promise((resolve, reject) => {
    const link = linkOf(rel);
    if (!link) {
      reject(new Error(T('У раздачи нет ссылки')));
      return;
    }
    const fail = (e?: any) => reject(new Error(typeof e === 'string' && e ? e : T('TorrServer не принял раздачу')));
    try {
      Lampa.Torserver.hash({ title: rel.Title, link, poster: posterOf(card), data: { lampa: true, movie: card } },
        (j: any) => (j && j.hash ? resolve(String(j.hash).toLowerCase()) : fail()), fail);
    } catch (e) {
      fail();
    }
  });
}

/** The release's files, once TorrServer has its metadata (it is asked every 2 s for 90 s, as Lampa does). */
function filesOf(hash: string, gone: () => boolean): Promise<any[]> {
  return new Promise((resolve, reject) => {
    let n = 0;
    let done = false;
    const tick = () => {
      if (done || gone()) return;
      n++;
      try {
        Lampa.Torserver.files(hash, (j: any) => {
          if (!done && j && Array.isArray(j.file_stats)) {
            done = true;
            resolve(j.file_stats);
          }
        }, () => { /* asked again on the next tick */ });
      } catch (e) { /* asked again on the next tick */ }
      if (n >= 45) {
        done = true;
        reject(new Error(T('Раздача не отвечает: у неё нет сидов, или TorrServer недоступен')));
      } else {
        setTimeout(tick, 2000);
      }
    };
    tick();
  });
}

export function serialCard(card: any): boolean {
  return !!(card && (card.number_of_seasons || card.name || card.original_name));
}

const LANGS: Record<string, string> = {
  rus: N('Русский'), eng: N('Английский'), ukr: N('Украинский'), jpn: N('Японский'), kor: N('Корейский'), ger: N('Немецкий'),
  fre: N('Французский'), spa: N('Испанский'), ita: N('Итальянский'), chi: N('Китайский'),
};

const LANG_OF: Record<string, string> = {
  ru: 'rus', en: 'eng', uk: 'ukr', ja: 'jpn', ko: 'kor', de: 'ger', deu: 'ger', fr: 'fre', fra: 'fre', es: 'spa', it: 'ita',
  zh: 'chi', zho: 'chi',
};

/** Audio streams of a release from the parser's ffprobe data (one file of it: the others are laid out the same). */
function tracksOf(ff: any[] | null | undefined): Track[] {
  const out: Track[] = [];
  (Array.isArray(ff) ? ff : []).filter((s) => s && s.codec_type === 'audio').forEach((s, ord) => {
    const tags = s.tags || {};
    const lang = String(tags.language || '').toLowerCase();
    const title = String(tags.title || '').trim();
    const ru = LANGS[LANG_OF[lang] || lang] || '';
    const lname = ru && T(ru);
    let name = title || lname || T('Дорожка {n}', { n: ord + 1 });
    const said = (w: string) => title.toLowerCase().indexOf(w.slice(0, 4).toLowerCase()) >= 0;
    if (title && lname && !/^ru/.test(lang) && !said(ru) && !said(lname)) name = lname + ' · ' + title;
    const ch = +s.channels || 0;
    if (ch >= 6) name += ' ' + (ch - 1) + '.1';
    out.push({ ord, name, lang, def: !!(s.disposition && s.disposition.default) });
  });
  return out;
}

/** The track the server takes when it is not told (abr.build_meta): Russian default, Russian, default, the first. */
export function defaultTrack(tracks: Track[]): number {
  const ru = tracks.filter((t) => /^ru/.test(t.lang));
  const t = ru.find((x) => x.def) || ru[0] || tracks.find((x) => x.def) || tracks[0];
  return t ? t.ord : -1;
}

function videoHeight(ff: any[] | null | undefined): number {
  const v = (Array.isArray(ff) ? ff : []).find((s: any) => s && s.codec_type === 'video');
  return v && v.height ? +v.height : 0;
}

/** The video's codec when a browser may not show it: from the parser's ffprobe data, else from the title. */
function codecOf(title: string, ff: any[] | null | undefined): string {
  const v = (Array.isArray(ff) ? ff : []).find((s: any) => s && s.codec_type === 'video');
  const c = String((v && v.codec_name) || '').toLowerCase();
  if (c) return c === 'hevc' || c === 'av1' ? c : /^(mpeg4|msmpeg4|mpeg2video|wmv|vc1)/.test(c) ? 'mpeg4' : '';
  if (/\b(hevc|[hx][ .]?265)\b/i.test(title)) return 'hevc';
  if (/\bav1\b/i.test(title)) return 'av1';
  if (/\b(xvid|divx|dvd5|dvd9)\b/i.test(title)) return 'mpeg4';
  return '';
}

/** This browser has no decoder for it. */
export function unplayable(codec: string): boolean {
  const type: Record<string, string> = {
    hevc: 'video/mp4; codecs="hvc1.2.4.L153.B0"', av1: 'video/mp4; codecs="av01.0.12M.10"', mpeg4: 'video/mp4; codecs="mp4v.20.240"',
  };
  if (!type[codec]) return false;
  try { return !document.createElement('video').canPlayType(type[codec]); } catch (e) { return false; }
}

function makeTorrent(card: any, o: {
  hash: string; link: string; title?: string; tracker?: string; height?: number; hdr?: string; ffprobe?: any[] | null; stats: any[];
  episodes?: number[][] | null; // [season, episode, file id] when they are known better than by the files' names
}): Torrent {
  const files = o.stats.map((f: any) => ({ id: +f.id, path: String(f.path || ''), length: +f.length || 0 }));
  const vids: any[] = files.filter((f) => VIDEO.indexOf(ext(f.path)) >= 0).map((f) => ({ ...f }));
  try { Lampa.Torserver.clearFileName(vids); } catch (e) { /* raw names */ }
  const movie = Object.assign({}, card, { original_title: card.original_title || card.original_name || '' });
  if (serialCard(card) && !movie.number_of_seasons) movie.number_of_seasons = 1;
  const videos: TFile[] = vids.map((f) => {
    let season = 0;
    let episode = 0;
    try {
      const info = Lampa.Torserver.parse({ movie, files: vids, filename: f.path_human || baseName(f.path), path: f.path, is_file: false });
      season = +info.season || 0;
      episode = +info.episode || 0;
    } catch (e) { /* not an episode */ }
    const known = o.episodes && o.episodes.find((x) => x[2] === f.id);
    if (known) [season, episode] = known;
    return { id: f.id, path: f.path, name: f.path_human || baseName(f.path).replace(/\.[^.]+$/, ''), length: f.length, season, episode };
  });
  videos.sort((a, b) => natural(a.path, b.path));
  const subs: TFile[] = files.filter((f) => SUBS.indexOf(ext(f.path)) >= 0)
    .map((f) => ({ ...f, name: baseName(f.path), season: 0, episode: 0 }));
  return {
    hash: o.hash,
    link: o.link || o.hash,
    title: o.title || '',
    tracker: o.tracker || '',
    height: o.height || videoHeight(o.ffprobe),
    hdr: o.hdr || '',
    codec: codecOf(o.title || '', o.ffprobe),
    videos,
    subs,
    audio: tracksOf(o.ffprobe),
  };
}

// ------------------------------------------------------------------ releases

function relHeight(r: Release): number {
  const q = r.info ? Number(r.info.quality) : 0;
  if (q > 0) return q;
  const t = r.Title || '';
  if (/\b(2160p|4k|uhd)\b/i.test(t)) return 2160;
  return heightOf(t) || videoHeight(r.ffprobe);
}

function relHdr(r: Release): string {
  const t = (r.Title || '') + ' ' + String((r.info && r.info.videotype) || '');
  if (/dolby\s*vision|\bdovi\b|\bdv\b/i.test(t)) return 'DV';
  if (/\bhdr/i.test(t)) return 'HDR';
  return '';
}

function relSize(r: Release): number {
  const n = Number(r.Size);
  return isFinite(n) && n > 0 ? n : 0;
}

/**
 * Seasons a release says it has: the parser's info, else its title. Trackers write "(1-2 сезоны: 1-19 серии из 19)",
 * "(2 сезон: 1-10 серии из 10)", "Сезон: 1-3", "S01-S03", "S02E05", "[02x01-06 из 10]"; the range after "сезон:" in
 * the first two is of episodes, not of seasons.
 */
function relSeasons(r: Release): number[] {
  const s = r.info && r.info.seasons;
  if (Array.isArray(s) && s.length) return s.map(Number).filter((x) => x > 0);
  const t = r.Title || '';
  const range = (a: number, b: number) => (b >= a && b - a < 40 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]);
  let m = /(\d{1,2})\s*[-–]\s*(\d{1,2})\s*сезон/i.exec(t);
  if (m) return range(+m[1], +m[2]);
  m = /(?:^|[^\d\-–])(\d{1,2})\s*сезон/i.exec(t);
  if (m) return [+m[1]];
  m = /сезон[ыа]?:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})(?!\d|\s*(?:сери|эпизод))/i.exec(t) || /\bs(\d{1,2})\s*[-–]\s*s?(\d{1,2})\b/i.exec(t);
  if (m) return range(+m[1], +m[2]);
  m = /сезон[ыа]?:?\s*(\d{1,2})\b/i.exec(t) || /\bs(\d{1,2})(?:e\d+)?\b/i.exec(t) || /\b(\d{1,2})x\d{1,3}\b/i.exec(t);
  return m ? [+m[1]] : [];
}

function hLabel(h: number): string {
  return h >= 2160 ? '4K' : h >= 1440 ? '2K' : h ? h + 'p' : '';
}

/** The quality bucket of the filter chips. */
function bucket(h: number): number {
  return h >= 2160 ? 2160 : h >= 1080 ? 1080 : h >= 720 ? 720 : 1;
}

const BUCKET_NAME: Record<number, string> = { 2160: '4K', 1080: '1080p', 720: '720p', 1: N('Другие') };

/** The search Lampa's "Торренты" button does for this card. */
function searchReleases(card: any): Promise<Release[]> {
  return new Promise((resolve, reject) => {
    const year = String(card.first_air_date || card.release_date || '0000').slice(0, 4);
    const ot = card.original_title || card.original_name || '';
    const t = card.title || card.name || '';
    const combos: Record<string, string> = {
      df: ot, df_year: ot + ' ' + year, df_lg: ot + ' ' + t, df_lg_year: ot + ' ' + t + ' ' + year,
      lg: t, lg_year: t + ' ' + year, lg_df: t + ' ' + ot, lg_df_year: t + ' ' + ot + ' ' + year,
    };
    let lang = 'df';
    try { lang = Lampa.Storage.field('parse_lang') || 'df'; } catch (e) { /* default */ }
    const search = String(combos[lang] || ot || t).trim();
    // the parser reads title / original_title / genres of the card
    const movie = Object.assign({}, card, { title: t, original_title: ot, genres: Array.isArray(card.genres) ? card.genres : [] });
    try {
      Lampa.Parser.get({ search, movie, page: 1 },
        (j: any) => resolve(Array.isArray(j && j.Results) ? j.Results : []),
        (e: any) => reject(new Error(typeof e === 'string' && e ? e : T('Поиск раздач не ответил'))));
    } catch (e) {
      reject(new Error(T('Поиск раздач выключен в настройках')));
    }
  });
}

// ------------------------------------------------------------------ the downloads

function isEpisode(card: any, f: TFile): boolean {
  return serialCard(card) && f.season > 0 && f.episode > 0;
}

function fileKey(card: any, f: TFile): string {
  return isEpisode(card, f) ? keyOf(card, f.season, f.episode) : keyOf(card);
}

function epMeta(sdata: SeasonData | null, f: TFile): EpisodeMeta | undefined {
  return sdata ? sdata.episodes.find((x) => x.episode_number === f.episode) : undefined;
}

function runtimeSec(card: any, f: TFile, ep?: EpisodeMeta): number {
  const run = Array.isArray(card.episode_run_time) ? card.episode_run_time[0] : 0;
  const m = (ep && ep.runtime) || (isEpisode(card, f) ? run || 45 : card.runtime || 110);
  return m * 60;
}

function subLabel(s: string): string {
  const k = ' ' + s.toLowerCase().replace(/[ ._\-[\]()]+/g, ' ') + ' ';
  const forced = / forced /.test(k) ? ' ' + T('(надписи)') : '';
  // i18n-off: a language under its own name
  if (/ (ru|rus|russian|рус\S*) /.test(k)) return 'Русские' + forced;
  if (/ (en|eng|english|англ\S*) /.test(k)) return 'English' + forced;
  if (/ (uk|ukr|ukrainian|укр\S*) /.test(k)) return 'Українські' + forced;
  // i18n-on
  return s.slice(0, 40);
}

/** "S02E01" / "2x01" of a file name, as "2x1"; '' when there is none. */
function epTag(name: string): { tag: string; end: number } {
  const m = /s(\d{1,2})[ ._-]?e(\d{1,3})/i.exec(name) || /\b(\d{1,2})x(\d{1,3})\b/i.exec(name);
  return m ? { tag: +m[1] + 'x' + +m[2], end: m.index + m[0].length } : { tag: '', end: 0 };
}

/**
 * Subtitle files of a video: named after it (Lampa's rule for its player), or of its episode ("Show.S02E01.rus.srt"
 * in a Subs folder next to "Show.S02E01.1080p.mkv"); a film, or a release of one video, takes all of them when none
 * is named after it ("Film.2010.rus.srt" next to "Film.2010.1080p.mkv").
 */
function subsFor(t: Torrent, f: TFile, film: boolean): { label: string; url: string }[] | undefined {
  const stem = baseName(f.path).replace(/\.[^.]+$/, '').toLowerCase();
  if (!stem) return undefined;
  const ep = epTag(stem).tag;
  const named = (s: TFile) => baseName(s.path).replace(/\.[^.]+$/, '');
  let found = t.subs.map((s) => {
    const n = named(s);
    if (n.toLowerCase().indexOf(stem) === 0) return { s, rest: n.slice(stem.length) };
    const e = epTag(n);
    return ep && e.tag === ep ? { s, rest: n.slice(e.end) } : null;
  }).filter(Boolean) as { s: TFile; rest: string }[];
  if (!found.length && (film || t.videos.length === 1)) found = t.subs.map((s) => ({ s, rest: named(s) }));
  const out = found.map((x) => {
    const rest = x.rest.replace(/^[ ._-]+/, '');
    const folder = x.s.path.split('/').slice(1, -1).join(' · ');
    return { label: subLabel(rest) || folder || T('Субтитры'), url: streamUrl(t, x.s), plain: /\.(srt|vtt)$/i.test(x.s.path) };
  });
  // .srt / .vtt first: Lampa's own player does not draw .ass
  out.sort((a, b) => +b.plain - +a.plain);
  return out.length ? out.slice(0, 8).map(({ label, url }) => ({ label, url })) : undefined;
}

/** The app takes this file itself: "Исходное" there is the file as it is, every voice kept. */
function direct(q: Quality): boolean {
  return q === 'src' && directDownloads();
}

function buildItem(card: any, t: Torrent, f: TFile, quality: Quality, audio: number, ep?: EpisodeMeta): NewItem {
  const tv = isEpisode(card, f);
  const season = tv ? f.season : undefined;
  const episode = tv ? f.episode : undefined;
  const key = fileKey(card, f);
  const track = t.audio.length > 1 ? t.audio.find((a) => a.ord === audio) : undefined;
  return {
    key,
    group: groupOf(card),
    kind: tv ? 'episode' : 'movie',
    quality,
    title: titleOf(card),
    name: tv ? (ep && ep.name) || T('Серия {n}', { n: episode || 0 }) : undefined,
    season,
    episode,
    voice: t.voice || (track ? track.name : undefined),
    balanser: T('Торрент') + (t.tracker ? ' · ' + t.tracker : ''),
    hash: timelineHash(card, season, episode),
    still: tv ? tmdbImage(ep && ep.still_path, 'w500') : tmdbImage(card.backdrop_path, 'w780'),
    runtime: Math.round(runtimeSec(card, f, ep) / 60),
    overview: tv ? (ep && ep.overview) || '' : card.overview || '',
    airDate: tv ? (ep && ep.air_date) || '' : card.release_date || '',
    serverKey: [key, 'torrent', t.hash, f.id, track ? track.ord : ''].join('|'),
    src: streamUrl(t, f),
    subtitles: subsFor(t, f, !tv),
    audio: track ? track.ord : undefined,
    direct: direct(quality) || undefined,
    headers: direct(quality) ? tsAuth() : undefined,
    size: f.length || undefined,
  };
}

function sizeOf(files: TFile[]): number {
  return files.reduce((a, f) => a + (f.length || 0), 0);
}

/** Handed to the browser: its own downloads show the progress, pause it and take it up again. */
function saveFile(card: any, t: Torrent, f: TFile) {
  const p = (n: number) => (n < 10 ? '0' : '') + n;
  const name = titleOf(card).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const a = document.createElement('a');
  a.href = fileUrl(t, f);
  a.download = (name ? name + (isEpisode(card, f) ? ' S' + p(f.season) + 'E' + p(f.episode) : '') : f.name) + '.' + ext(f.path);
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 0);
  noty(T('Файл сохраняется в загрузки браузера'));
}

/** Download these files of a release (an episode, a film, or a season). quality null: the remembered one, or ask. gone: it
 *  was cancelled while the season and the pictures were asked for. */
export async function startDownload(card: any, t: Torrent, files: TFile[], quality: Quality | null, audio: number, quiet?: boolean, gone?: () => boolean): Promise<boolean> {
  if (byFile()) {
    if (!tsHere()) noty(T('Скачать можно только раздачу с TorrServer этого сервера'));
    else if (files[0]) saveFile(card, t, files[0]);
    return true;
  }
  if (!mayDownload()) return false;
  const first = files[0];
  if (!first) return false;
  const season = isEpisode(card, first) ? first.season : undefined;
  const sdata = season ? await seasonData(card, season) : null;
  let q = quality;
  if (!q) {
    const sec = files.reduce((a, f) => a + runtimeSec(card, f, epMeta(sdata, f)), 0);
    q = await ensureQuality(sec, t.height, sizeOf(files));
    if (!q) return false;
  }
  const items = files.map((f) => buildItem(card, t, f, q!, audio, epMeta(sdata, f)));
  const group = await groupMeta(card, season, sdata);
  if (gone && gone()) return false;
  if (!addItems(items, group)) {
    noty(T('Не удалось начать загрузку'));
    return false;
  }
  keepTrack(items, t.audio.length);
  if (!quiet) noty(files.length > 1 ? T('Загрузка началась: {what}', { what: episodesText(files.length) }) : T('Загрузка началась'));
  return true;
}

/** A press on something that is already in the downloads. */
function pressExisting(it: DlItem) {
  if (it.state === 'done') noty(T('Уже скачано — смотрите в разделе «Загрузки»'));
  else if (it.state === 'paused') command('resume', [it.id]);
  else if (it.state === 'error' || it.state === 'space') command('retry', [it.id]);
  else noty(T('Уже скачивается'));
}

/** Files of a season that are not in the downloads yet (or failed / paused: they are taken up again). */
function left(card: any, files: TFile[]): TFile[] {
  return files.filter((f) => {
    const it = itemByKey(fileKey(card, f));
    return !it || it.state === 'error' || it.state === 'paused' || it.state === 'space';
  });
}

// ------------------------------------------------------------------ the sheet

type Step =
  | { at: 'search' }
  | { at: 'connect'; rel: Release }
  | { at: 'files'; t: Torrent; rel?: Release }
  | { at: 'error'; text: string; retry: Step };

type Found = { list: Release[] } | { error: string } | null;

/** Opens a release in TorrServer and lists its files. */
export async function openRelease(card: any, o: {
  rel: Release; height: number; hdr: string; ffprobe?: any[] | null; episodes?: number[][] | null;
}, gone: () => boolean): Promise<Torrent> {
  const hash = await addTorrent(o.rel, card);
  const link = linkOf(o.rel);
  remember(hash, /^magnet:/i.test(link) || /^https?:/i.test(link) ? link : '');
  const stats = await filesOf(hash, gone);
  return makeTorrent(card, {
    hash, link: links.get(hash) || hash, title: unhtml(o.rel.Title), tracker: o.rel.Tracker, height: o.height, hdr: o.hdr,
    ffprobe: o.ffprobe, stats, episodes: o.episodes,
  });
}

/** Lampa's remote walks the sheet's buttons: they change with every step. */
function refocus() {
  try {
    if (Lampa.Controller.enabled().name !== 'mx_sheet') return;
    const el = document.querySelector('.mxd-sheet');
    if (!el) return;
    Lampa.Controller.collectionSet(el);
    Lampa.Controller.collectionFocus(false, el);
  } catch (e) { /* no controller */ }
}

function Head({ title, sub, onBack }: { title: string; sub?: ReactNode; onBack?: () => void }) {
  return (
    <div className="mxt-head">
      {onBack && <Btn className="mxt-head__back" label={T('Назад')} onPress={onBack}><IcoBack /></Btn>}
      <div className="mxt-head__text">
        <div className="mxt-head__title">{title}</div>
        {sub ? <div className="mxt-head__sub">{sub}</div> : null}
      </div>
    </div>
  );
}

/** A list on its way: what is going on in words, under it the list's lines as plates (a release: its name and its marks;
 *  a file: its name and its size). */
function Loading({ text, note, files }: { text: string; note?: string; files?: boolean }) {
  return (
    <div className="mxt-wait">
      <div className="mxt-wait__text">{text}</div>
      {note && <div className="mxt-wait__note">{note}</div>}
      <div className={'mxt-bones' + (files ? ' is-files' : '')} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <div key={i} className="mxt-bone"><i /><i /><i /></div>)}
      </div>
    </div>
  );
}

function ReleaseRow({ r, onPress }: { r: Release; onPress(): void }) {
  const h = relHeight(r);
  const hdr = relHdr(r);
  const size = relSize(r);
  const voices = r.info && Array.isArray(r.info.voices) ? r.info.voices.filter(Boolean) : [];
  return (
    <Btn className="mxt-rel" onPress={onPress}>
      <div className="mxt-rel__title">{unhtml(r.Title)}</div>
      <div className="mxt-rel__meta">
        {h ? <span className="mxt-badge">{hLabel(h)}</span> : null}
        {hdr ? <span className="mxt-badge is-hdr">{hdr}</span> : null}
        {size ? <span>{bytes(size)}</span> : null}
        <span className={'mxt-seeds' + ((r.Seeders || 0) > 0 ? '' : ' is-none')}>
          <svg className="mxd-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          {r.Seeders || 0}
        </span>
        {r.Tracker ? <span className="mxt-rel__tracker">{r.Tracker}</span> : null}
      </div>
      {voices.length > 0 && (
        <div className="mxt-rel__voices">
          {voices.slice(0, 4).join(', ') + (voices.length > 4 ? ' ' + T('и ещё {n}', { n: voices.length - 4 }) : '')}
        </div>
      )}
    </Btn>
  );
}

/** The search's filter chips: a quality bucket and a season (0: all). Kept by the flow for "Назад". */
interface Filter { q: number; s: number }

function SearchView({ card, found, filter, setFilter, onPick, onRetry, online, onClose }: {
  card: any; found: Found; filter: Filter; setFilter(f: Filter): void; onPick(r: Release): void; onRetry(): void;
  online: boolean; onClose(): void;
}) {
  const qf = filter.q;
  const sf = filter.s;
  const setQf = (q: number) => setFilter({ q, s: sf });
  const setSf = (n: number) => setFilter({ q: qf, s: n });
  const title = T('Скачать «{name}»', { name: titleOf(card) });
  if (!found) {
    return (
      <>
        <Head title={title} sub={T('Раздачи с трекеров')} />
        <Loading text={T('Ищем раздачи…')} />
      </>
    );
  }
  if ('error' in found) {
    return (
      <>
        <Head title={title} />
        <div className="mxt-empty">
          <div className="mxt-empty__text">{found.error}</div>
          <Btn className="mxt-big" onPress={onRetry}>{T('Повторить')}</Btn>
        </div>
      </>
    );
  }
  const list = found.list.slice().sort((a, b) => (b.Seeders || 0) - (a.Seeders || 0));
  const buckets = Array.from(new Set(list.map((r) => bucket(relHeight(r))))).sort((a, b) => b - a);
  const most = +card.number_of_seasons || 99; // a title read wrong must not add seasons the show has not got
  const seasons = serialCard(card)
    ? Array.from(new Set(list.reduce((a: number[], r) => a.concat(relSeasons(r)), [])))
      .filter((n) => n <= most).sort((a, b) => a - b).slice(0, 30)
    : [];
  const shown = list
    .filter((r) => !qf || bucket(relHeight(r)) === qf)
    .filter((r) => !sf || relSeasons(r).indexOf(sf) >= 0)
    .slice(0, 80);
  return (
    <>
      <Head title={title} sub={list.length ? T('Выберите раздачу') + ' · ' + Tn(list.length, '{n} найдена|{n} найдено|{n} найдено') : T('Раздачи с трекеров')} />
      {list.length > 0 && buckets.length > 1 && (
        <div className="mxd-chips mxt-chips">
          <Btn className={'mxd-chip' + (!qf ? ' is-on' : '')} onPress={() => setQf(0)}>{T('Все')}</Btn>
          {buckets.map((b) => (
            <Btn key={b} className={'mxd-chip' + (qf === b ? ' is-on' : '')} onPress={() => setQf(b)}>{T(BUCKET_NAME[b])}</Btn>
          ))}
        </div>
      )}
      {seasons.length > 1 && (
        <div className="mxd-chips mxt-chips">
          <Btn className={'mxd-chip' + (!sf ? ' is-on' : '')} onPress={() => setSf(0)}>{T('Все сезоны')}</Btn>
          {seasons.map((n) => (
            <Btn key={n} className={'mxd-chip' + (sf === n ? ' is-on' : '')} onPress={() => setSf(n)}>{placeText(n, 0)}</Btn>
          ))}
        </div>
      )}
      <div className="mxt-rels">
        {shown.map((r, i) => <ReleaseRow key={i + ':' + r.Title} r={r} onPress={() => onPick(r)} />)}
      </div>
      {!list.length && <div className="mxt-empty"><div className="mxt-empty__text">{T('Раздач не нашлось')}</div></div>}
      {list.length > 0 && !shown.length && <div className="mxt-empty"><div className="mxt-empty__text">{T('Нет раздач с такими условиями')}</div></div>}
      {online && (
        <Btn className="mxt-alt" onPress={() => { onClose(); setTimeout(openOnline, 150); }}>
          <span className="mxt-alt__title">{T('Скачать из онлайн-источника')}</span>
          <span className="mxt-alt__note">{T('Кнопка «Скачать сезон» над списком серий')}</span>
        </Btn>
      )}
    </>
  );
}

export function QualityPick({ quality, onPick, sec, height, size }: {
  quality: Quality; onPick(q: Quality): void; sec: number; height: number; size: number;
}) {
  const list = qualities();
  return (
    <div className={'mxt-q' + (list.length > 3 ? ' is-many' : '')}>
      {list.map((q) => (
        <Btn key={q} className={'mxt-q__opt' + (q === quality ? ' is-on' : '')} onPress={() => onPick(q)}>
          <span className="mxt-q__name">{qualityTitle(q)}</span>
          <span className="mxt-q__note">{qualityNote(q, height)}</span>
          {(sec > 0 || (q === 'src' && size > 0)) && (
            <span className="mxt-q__size">≈ {bytes(estimate(q, sec, height, size))}</span>
          )}
        </Btn>
      ))}
    </div>
  );
}

/** Nothing to pick: what the file is. */
function AsIs({ t, size, files }: { t: Torrent; size: number; files: boolean }) {
  return (
    <>
      <div className="mxt-asis">
        {t.height ? <span className="mxt-badge">{hLabel(t.height)}</span> : null}
        {t.hdr ? <span className="mxt-badge is-hdr">{t.hdr}</span> : null}
        {size ? <span className="mxt-asis__size">{bytes(size)}</span> : null}
        <span>{T('качество как в раздаче')}</span>
      </div>
      {files && (
        <div className="mxt-note">{T('Файл раздачи целиком, со всеми озвучками и субтитрами. Сохранится в загрузках браузера.')}</div>
      )}
      {!files && isWebDl() && unplayable(t.codec) && (
        <div className="mxt-note is-warn">
          {T('Видео в этой раздаче в формате {codec}, этот браузер его не показывает. Выберите раздачу с H.264.',
            { codec: t.codec === 'hevc' ? 'HEVC' : t.codec === 'av1' ? 'AV1' : T('XviD или DVD') })}
        </div>
      )}
    </>
  );
}

function EpisodeRow({ card, f, ep, onPress }: { card: any; f: TFile; ep?: EpisodeMeta; onPress(): void }) {
  const s = useDl();
  const it = s.items.find((x) => x.key === fileKey(card, f));
  const still = tmdbImage(ep && ep.still_path, 'w300');
  const meta = [ep && ep.name ? ep.name : '', ep && ep.air_date ? dateText(ep.air_date) : ''].filter(Boolean).join(' · ');
  const run = ep && ep.runtime ? ep.runtime : 0;
  return (
    <div className="mxd-ep mxt-ep">
      <Btn className="mxd-ep__main" onPress={onPress}>
        <div className="mxd-ep__still">
          {still ? <img className="mxd-ep__img" src={still} alt="" loading="lazy" /> : <div className="mxt-ep__noimg">{f.episode}</div>}
          {run ? <span className="mxd-ep__time">{T('{m} мин', { m: run })}</span> : null}
        </div>
        <div className="mxd-ep__body">
          <div className="mxd-ep__name">{placeText(0, f.episode)}</div>
          {meta && <div className="mxd-ep__meta">{meta}</div>}
          <div className="mxd-ep__meta">{bytes(f.length)}{it && it.state !== 'done' ? ' · ' + stateWord(it) : ''}</div>
        </div>
      </Btn>
      <Btn className="mxd-ep__state" label={T('Скачать')} onPress={onPress}><StateIcon item={it} /></Btn>
    </div>
  );
}

function stateWord(it: DlItem): string {
  if (it.state === 'error') return T('ошибка');
  if (it.state === 'paused') return T('пауза');
  if (it.state === 'queued' || it.state === 'wifi') return T('в очереди');
  if (it.state === 'space') return T('нет места');
  return Math.round(overall(it) * 100) + '%';
}

function SeasonButton({ card, files, sec, quality, height, onPress }: {
  card: any; files: TFile[]; sec: number; quality: Quality; height: number; onPress(): void;
}) {
  const size = sizeOf(left(card, files));
  const s = useDl();
  const mine = files.map((f) => s.items.find((x) => x.key === fileKey(card, f))).filter(Boolean) as DlItem[];
  const done = mine.filter((x) => x.state === 'done');
  const working = mine.filter(active);
  const n = files.length;
  if (n && done.length === n) {
    return (
      <div className="mxt-big is-done">
        <IcoCheck />
        {isEpisode(card, files[0]) ? T('Сезон скачан') : T('Скачано')}
      </div>
    );
  }
  if (working.length && working.length + done.length === n) {
    const p = mine.reduce((a, x) => a + overall(x), 0) / n;
    return (
      <div className="mxt-big is-work">
        <span className="mxt-big__ring"><Ring value={p} /></span>
        {T('Скачивается') + ' · ' + (n > 1 ? T('{a} из {b}', { a: done.length, b: n }) + ' · ' : '') + Math.round(p * 100) + '%'}
      </div>
    );
  }
  const tv = isEpisode(card, files[0]);
  const rest = left(card, files);
  const about = estimate(quality, sec, height, size);
  // the file as it is weighs what the release says; the server's copy keeps one voice of it, so a bit less
  const exact = !canEncode() && size > 0 && !isWebDl();
  const label = tv
    ? (done.length || working.length ? T('Докачать сезон') : T('Скачать сезон')) + ' · ' + episodesText(rest.length)
    : T('Скачать фильм');
  return (
    <Btn className="mxt-big" onPress={onPress}>
      <IcoDownload />
      <span>{label}{about > 0 ? ' · ' + (exact ? '' : '≈ ') + bytes(about) : ''}</span>
    </Btn>
  );
}

function FilesView({ card, t, want, onBack, onClose }: {
  card: any; t: Torrent; want: number; onBack?: () => void; onClose(): void;
}) {
  const tv = serialCard(card);
  const eps = tv ? t.videos.filter((f) => f.season > 0 && f.episode > 0) : [];
  // one file per episode: a release with two versions of one keeps the bigger
  const byEp = new Map<string, TFile>();
  eps.forEach((f) => {
    const k = f.season + ':' + f.episode;
    const o = byEp.get(k);
    if (!o || f.length > o.length) byEp.set(k, f);
  });
  const episodes = Array.from(byEp.values());
  const seasons = Array.from(new Set(episodes.map((f) => f.season))).sort((a, b) => a - b);
  const films = !tv ? t.videos.slice().sort((a, b) => b.length - a.length) : [];
  // the season the search was narrowed to, when the release has it
  const [season, setSeason] = useState<number>(seasons.indexOf(want) >= 0 ? want : seasons[0] || 0);
  const [film, setFilm] = useState<number>(films[0] ? films[0].id : -1);
  const files = byFile();
  const encode = useDlMode() === 'encode' && !files;
  const [picked, setQualityState] = useState<Quality>(savedQuality() || 'opt');
  const quality: Quality = encode ? picked : savedQuality() || 'src';
  const [audio, setAudio] = useState<number>(defaultTrack(t.audio));
  const [sdata, setSdata] = useState<SeasonData | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!season) return undefined;
    let off = false;
    setSdata(null);
    seasonData(card, season).then((d) => { if (!off) setSdata(d); });
    return () => { off = true; };
  }, [card, season]);
  useEffect(refocus, [season, sdata]);

  const setQuality = (q: Quality) => {
    setQualityState(q);
    saveSettings({ quality: q }); // remembered, as the quality question does
  };
  const run = async (what: TFile[]) => {
    if (busy || !what.length) return;
    setBusy(true);
    try { await startDownload(card, t, what, quality, audio); } finally { setBusy(false); }
  };
  const one = (f: TFile) => {
    const it = itemByKey(fileKey(card, f));
    if (it) pressExisting(it);
    else run([f]);
  };

  const sub = [encode ? hLabel(t.height) : '', t.title].filter(Boolean).join(' · '); // else the line under it says it
  const head = <Head title={titleOf(card)} sub={sub || undefined} onBack={onBack} />;
  const audioPick = files ? null : t.audio.length > 1 && direct(quality) ? (
    <div className="mxt-note">{T('Файл раздачи целиком: все озвучки и субтитры, выбрать можно в плеере')}</div>
  ) : t.audio.length > 1 && (
    <>
      <div className="mxt-label">{T('Озвучка')}</div>
      <div className="mxd-chips mxt-chips">
        {t.audio.map((a) => (
          <Btn key={a.ord} className={'mxd-chip' + (a.ord === audio ? ' is-on' : '')} onPress={() => setAudio(a.ord)}>{a.name}</Btn>
        ))}
      </div>
    </>
  );

  if (!tv) {
    const f = films.find((x) => x.id === film) || films[0];
    if (!f) {
      return (
        <>
          {head}
          <div className="mxt-empty"><div className="mxt-empty__text">{T('В раздаче нет видео')}</div></div>
        </>
      );
    }
    const sec = runtimeSec(card, f);
    return (
      <>
        {head}
        {encode ? (
          <>
            <div className="mxt-label">{T('Качество')}</div>
            <QualityPick quality={quality} onPick={setQuality} sec={sec} height={t.height} size={f.length} />
          </>
        ) : <AsIs t={t} size={f.length} files={files} />}
        {audioPick}
        <SeasonButton card={card} files={[f]} sec={sec} quality={quality} height={t.height} onPress={() => one(f)} />
        {films.length > 1 && (
          <>
            <div className="mxt-label">{T('Файл')}</div>
            <div className="mxt-files">
              {films.map((x) => (
                <Btn key={x.id} className={'mxt-file' + (x.id === f.id ? ' is-on' : '')} onPress={() => setFilm(x.id)}>
                  <span className="mxt-file__name">{x.name}</span>
                  <span className="mxt-file__size">{bytes(x.length)}</span>
                </Btn>
              ))}
            </div>
          </>
        )}
      </>
    );
  }

  if (!episodes.length) {
    return (
      <>
        {head}
        <div className="mxt-empty">
          <div className="mxt-empty__text">{T('В раздаче не нашлось серий: названия файлов без номеров серий')}</div>
          {onBack && <Btn className="mxt-big" onPress={onBack}>{T('Другая раздача')}</Btn>}
        </div>
      </>
    );
  }
  const cur = seasons.indexOf(season) >= 0 ? season : seasons[0];
  const list = episodes.filter((f) => f.season === cur).sort((a, b) => a.episode - b.episode);
  const rest = left(card, list);
  const sec = rest.reduce((a, f) => a + runtimeSec(card, f, epMeta(sdata, f)), 0);
  const unknown = t.videos.length - eps.length;
  return (
    <>
      {head}
      {encode ? (
        <>
          <div className="mxt-label">{T('Качество')}</div>
          <QualityPick quality={quality} onPick={setQuality} sec={sec} height={t.height} size={sizeOf(rest)} />
        </>
      ) : <AsIs t={t} size={0} files={files} />}
      {audioPick}
      {seasons.length > 1 && (
        <>
          <div className="mxt-label">{T('Сезон')}</div>
          <div className="mxt-seasons">
            {seasons.map((n) => (
              <Btn key={n} className={'mxt-sn' + (n === cur ? ' is-on' : '')} onPress={() => setSeason(n)}>{n}</Btn>
            ))}
          </div>
        </>
      )}
      <div className="mxt-shead">{placeText(cur, 0) + ', ' + episodesText(list.length)}</div>
      {/* a browser asks about every file of a batch it is given: there they go one by one */}
      {!files && <SeasonButton card={card} files={list} sec={sec} quality={quality} height={t.height} onPress={() => run(rest)} />}
      <div className="mxd-eps mxt-eps">
        {list.map((f) => <EpisodeRow key={f.id} card={card} f={f} ep={epMeta(sdata, f)} onPress={() => one(f)} />)}
      </div>
      {unknown > 0 && <div className="mxt-note">{Tn(unknown, 'Ещё {n} файл без номера серии|Ещё {n} файла без номера серии|Ещё {n} файлов без номера серии')}</div>}
      <Btn className="mxt-ghost" onPress={onClose}>{T('Готово')}</Btn>
    </>
  );
}

function Flow({ card, start, close, online }: { card: any; start?: Release; close(): void; online: boolean }) {
  const first: Step = start ? { at: 'connect', rel: start } : { at: 'search' };
  const [step, setStep] = useState<Step>(first);
  const [found, setFound] = useState<Found>(null);
  const [searchN, setSearchN] = useState(0);
  const [filter, setFilter] = useState<Filter>({ q: 0, s: 0 });
  const back = start ? undefined : () => setStep({ at: 'search' });

  useEffect(() => {
    if (start) return undefined;
    let off = false;
    setFound(null);
    // a title nobody asked for yet makes the server scrape the trackers live, longer than Lampa waits: by the
    // second ask it has the answer
    searchReleases(card)
      .catch(() => (off ? [] : searchReleases(card)))
      .then((list) => { if (!off) setFound({ list }); })
      .catch((e) => { if (!off) setFound({ error: (e && e.message) || T('Поиск раздач не ответил') }); });
    return () => { off = true; };
  }, [card, start, searchN]);

  useEffect(() => {
    if (step.at !== 'connect') return undefined;
    let gone = false;
    const rel = step.rel;
    (async () => {
      try {
        const t = await openRelease(card, { rel, height: relHeight(rel), hdr: relHdr(rel), ffprobe: rel.ffprobe }, () => gone);
        if (!gone) setStep({ at: 'files', t, rel });
      } catch (e: any) {
        if (!gone) setStep({ at: 'error', text: (e && e.message) || T('Не удалось открыть раздачу'), retry: { at: 'connect', rel } });
      }
    })();
    return () => { gone = true; };
  }, [step, card]);

  useEffect(refocus, [step, found]);

  if (step.at === 'search') {
    return (
      <div className="mxt">
        <SearchView card={card} found={found} filter={filter} setFilter={setFilter} online={online} onClose={close}
          onPick={(rel) => setStep({ at: 'connect', rel })} onRetry={() => setSearchN((n) => n + 1)} />
      </div>
    );
  }
  if (step.at === 'connect') {
    return (
      <div className="mxt">
        <Head title={titleOf(card)} sub={unhtml(step.rel.Title)} onBack={back} />
        <Loading files text={T('Подключаемся к раздаче…')} note={T('Получаем список файлов, обычно это 5–20 секунд')} />
        <Btn className="mxt-ghost" onPress={back || close}>{T('Отмена')}</Btn>
      </div>
    );
  }
  if (step.at === 'error') {
    return (
      <div className="mxt">
        <Head title={titleOf(card)} onBack={back} />
        <div className="mxt-empty">
          <div className="mxt-empty__text">{step.text}</div>
          <Btn className="mxt-big" onPress={() => setStep(step.retry)}>{T('Повторить')}</Btn>
          {back && <Btn className="mxt-ghost" onPress={back}>{T('Другая раздача')}</Btn>}
        </div>
      </div>
    );
  }
  return (
    <div className="mxt">
      <FilesView card={card} t={step.t} want={filter.s} onBack={back} onClose={close} />
    </div>
  );
}

/** Downloads are for accounts and from a TorrServer within reach: said when it is not so. */
export function mayDownload(): boolean {
  if (mustSignIn()) {
    askLogin();
    return false;
  }
  if (!tsUrl()) {
    noty(T('Чтобы скачивать, нужен TorrServer: укажите его адрес в настройках'));
    return false;
  }
  if (!tsHere()) {
    noty(T('Скачать можно только раздачу с TorrServer этого сервера: проверьте адрес TorrServer в настройках'));
    return false;
  }
  return true;
}

/** The sheet: from the card (search first) or from one release of Lampa's list. */
export function openTorrentSheet(card: any, rel?: Release) {
  if (!card || !mayDownload()) return;
  const online = !rel && !byFile() && canEncode() && hasOnlineButton(); // online sources: only where there is a quality to pick
  openSheet((close) => <Flow card={card} start={rel} close={close} online={online} />);
}

// ------------------------------------------------------------------ the card

const ICON_DL = '<svg class="mxd-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5v10.5M7.5 11l4.5 4.5 4.5-4.5M5.5 19.5h13"/></svg>';

function activeRender(): any {
  try {
    const a = Lampa.Activity.active();
    return a && a.activity ? a.activity.render() : null;
  } catch (e) {
    return null;
  }
}

const ONLINE = '.view--online.lampac--button'; // other plugins' buttons (Shots) carry Lampa's class too

function hasOnlineButton(): boolean {
  const r = activeRender();
  return !!(r && r.find && r.find(ONLINE).length);
}

/** Lampac's online list, where "Скачать сезон" sits over the episodes. */
function openOnline() {
  const r = activeRender();
  const b = r && r.find ? r.find(ONLINE).first() : null;
  if (b && b.length) b.trigger('hover:enter');
}

/** «Скачать» on a card: get.tsx's sheet, where a release is found for the person; false: nothing to find it with. */
let quick: (card: any) => boolean = () => false;

export function onCardDownload(fn: (card: any) => boolean) {
  quick = fn;
}

function addCardButton(render: any, card: any) {
  if (!render || !render.find || !card || !card.id) return;
  const box = render.find('.full-start-new__buttons');
  if (!box.length || box.find('.button--mx-dl').length) return;
  const btn = $('<div class="full-start__button selector button--mx-dl">' + ICON_DL + '<span>' + T('Скачать') + '</span></div>');
  btn.on('hover:enter', () => { if (!quick(card)) openTorrentSheet(card); });
  const play = box.find('.button--play');
  const other = box.find('.button--mx-other'); // movixio-ui's «Другие источники» stays next to «Смотреть»
  if (other.length) other.after(btn);
  else if (play.length) play.after(btn);
  else box.prepend(btn);
}

// ------------------------------------------------------------------ Lampa's torrent list and file list

function activeMovie(): any {
  try {
    const a = Lampa.Activity.active();
    return (a && (a.movie || a.card)) || null;
  } catch (e) {
    return null;
  }
}

/** A button inside one of Lampa's .selector rows: a click there would open (or play) the row. */
function rowButton(fn: () => void): HTMLElement {
  const btn = document.createElement('div');
  btn.className = 'mxd-rowbtn';
  btn.setAttribute('role', 'button');
  btn.setAttribute('aria-label', T('Скачать'));
  const stop = (ev: Event) => ev.stopPropagation();
  ['touchstart', 'touchend', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach((t) => btn.addEventListener(t, stop));
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    fn();
  });
  return btn;
}

function decorateRelease(e: any) {
  const el = e.item && (e.item[0] || e.item);
  const rel: Release = e.element;
  if (!el || !rel || !linkOf(rel) || el.querySelector('.mxt-relbtn')) return;
  const btn = rowButton(() => {
    const card = activeMovie();
    if (card) openTorrentSheet(card, rel);
  });
  btn.classList.add('mxt-relbtn');
  btn.innerHTML = '<span class="mxd-state">' + ICON_DL + '</span>';
  el.classList.add('mxt-rel-row');
  el.appendChild(btn);
}

/** Lampa plays the only file of a release by itself after 10 s; its timer stops on any key. */
function stopAutostart() {
  try { Lampa.Keypad.listener.send('keydown', { code: 0, enabled: false, event: {} }); } catch (e) { /* none */ }
}

interface FileList {
  card: any;
  files: any[];
  ffprobe?: any[] | null;
  t?: Torrent;
  header?: boolean;
}

let fileList: FileList | null = null;
const roots = new Set<{ el: HTMLElement; root: Root }>();

function sweep() {
  roots.forEach((r) => {
    if (!r.el.isConnected) {
      roots.delete(r);
      setTimeout(() => r.root.unmount(), 0);
    }
  });
}

function listTorrent(l: FileList, hash: string): Torrent {
  if (!l.t || l.t.hash !== hash) {
    l.t = makeTorrent(l.card, { hash, link: links.get(hash) || hash, ffprobe: l.ffprobe, stats: l.files });
  }
  return l.t;
}

function FileIcon({ k }: { k: string }) {
  const s = useDl();
  return <StateIcon item={s.items.find((x) => x.key === k)} />;
}

function ListSeasonRow({ card, season, files }: { card: any; season: number; files: TFile[] }) {
  const s = useDl();
  const mine = files.map((f) => s.items.find((x) => x.key === fileKey(card, f))).filter(Boolean) as DlItem[];
  const done = mine.filter((x) => x.state === 'done');
  const working = mine.filter(active);
  const p = mine.reduce((a, x) => a + overall(x), 0) / files.length;
  let title = T('Скачать {n} сезон', { n: season });
  let note = episodesText(files.length);
  let icon = 'idle';
  if (done.length === files.length) {
    title = T('{n} сезон скачан', { n: season });
    icon = 'done';
  } else if (working.length) {
    title = T('Скачивается {n} сезон', { n: season });
    note = T('Скачано {a} из {b}', { a: done.length, b: files.length }) + ' · ' + Math.round(p * 100) + '%';
    icon = 'work';
  } else if (done.length) {
    title = T('Докачать {n} сезон', { n: season });
    note = T('Скачано {a} из {b}', { a: done.length, b: files.length });
  }
  return (
    <div className="mxd-season__in">
      <span className={'mxd-season__ico is-' + icon}>
        {icon === 'done' ? <IcoCheck /> : icon === 'work' ? <><Ring value={p} /><IcoDownload /></> : <IcoDownload />}
      </span>
      <span className="mxd-season__text">
        <span className="mxd-season__title">{title}</span>
        <span className="mxd-season__note">{note}</span>
      </span>
    </div>
  );
}

function addSeasonRows(l: FileList, t: Torrent, list: HTMLElement) {
  if (l.header || !serialCard(l.card) || byFile()) return;
  l.header = true;
  const bySeason = new Map<number, TFile[]>();
  t.videos.filter((f) => f.season > 0 && f.episode > 0).forEach((f) => {
    const a = bySeason.get(f.season) || [];
    if (!a.some((x) => x.episode === f.episode)) a.push(f);
    bySeason.set(f.season, a);
  });
  const seasons = Array.from(bySeason.keys()).sort((a, b) => a - b).filter((n) => bySeason.get(n)!.length > 1);
  let at: Node | null = list.firstChild;
  seasons.slice(0, 12).forEach((n) => {
    const files = bySeason.get(n)!.sort((a, b) => a.episode - b.episode);
    const row = document.createElement('div');
    row.className = 'mxd-season mxt-list-season selector';
    bindPress(row, () => {
      stopAutostart();
      const rest = left(l.card, files);
      if (!rest.length) {
        noty(T('{n} сезон уже в загрузках', { n }));
        return;
      }
      startDownload(l.card, t, rest, null, defaultTrack(t.audio));
    });
    list.insertBefore(row, at);
    at = row.nextSibling;
    const root = createRoot(row);
    root.render(<ListSeasonRow card={l.card} season={n} files={files} />);
    roots.add({ el: row, root });
  });
}

function decorateFile(e: any) {
  const l = fileList;
  const el = e.item && (e.item[0] || e.item);
  const element = e.element;
  if (!l || !el || !element || !l.card) return;
  const hash = String(element.torrent_hash || '').toLowerCase();
  if (!hash) return;
  const t = listTorrent(l, hash);
  const f = t.videos.find((x) => x.id === +element.id);
  if (!f) return;
  if (el.parentNode) addSeasonRows(l, t, el.parentNode as HTMLElement);
  if (serialCard(l.card) && !isEpisode(l.card, f)) return;
  const key = fileKey(l.card, f);
  const card = l.card;
  const btn = rowButton(() => {
    stopAutostart();
    const it = itemByKey(key);
    if (it) pressExisting(it);
    else startDownload(card, t, [f], null, defaultTrack(t.audio));
  });
  btn.classList.add('mxt-filebtn');
  el.classList.add('mxt-file-row');
  el.appendChild(btn);
  const root = createRoot(btn);
  root.render(<FileIcon k={key} />);
  roots.add({ el: btn, root });
}

export function initTorrents() {
  Lampa.Listener.follow('full', (e: any) => {
    if (e.type !== 'complite' || !canOffer()) return;
    try { addCardButton(e.object.activity.render(), e.data && e.data.movie); } catch (x) { /* no card */ }
  });
  try {
    const a = Lampa.Activity.active();
    if (a && a.component === 'full') addCardButton(a.activity.render(), a.card || a.movie);
  } catch (x) { /* no card open */ }

  Lampa.Listener.follow('torrent', (e: any) => {
    if (!canOffer()) return;
    try {
      if (e.type === 'render') decorateRelease(e);
      else if (e.type === 'onenter' && e.element) {
        const link = linkOf(e.element);
        const h = btih(link);
        if (h) remember(h, link);
      }
    } catch (x) {
      try { console.error('[movixio] torrent', x); } catch (y) { /* no console */ }
    }
  });

  Lampa.Listener.follow('torrent_file', (e: any) => {
    if (!canOffer()) return;
    try {
      if (e.type === 'list_open') {
        sweep();
        const p = e.params || {};
        fileList = { card: p.movie, files: Array.isArray(p.files) ? p.files : [], ffprobe: null };
      } else if (e.type === 'render') {
        if (fileList && fileList.ffprobe === null) fileList.ffprobe = (e.element && e.element.ffprobe) || undefined;
        decorateFile(e);
      } else if (e.type === 'list_close') {
        fileList = null;
        sweep();
      }
    } catch (x) {
      try { console.error('[movixio] torrent files', x); } catch (y) { /* no console */ }
    }
  });
  subscribe(() => { if (roots.size) sweep(); });
}
