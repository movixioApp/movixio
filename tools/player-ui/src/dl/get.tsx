// "Скачать" without looking for a release: the server's auto-search (Modules/AutoSearch, mx_auto.find) finds and checks
// them, the person picks a voice and a quality in one sheet, for a series also the episodes. Nobody waits in the sheet:
// a press is remembered (jobs.ts) and the download begins once its release is there. What was picked is kept for the
// title, so the next episode's arrow downloads it at once.
//
// window.MovixioGet is what the pages of a title talk to (movixio-ui: the arrow of an episode, «Скачать сезон»). Without
// auto-search, or by «Выбрать раздачу», there is the list of releases as before (torrent.tsx).

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { N, placeText, T, Tn } from '../i18n';
import { addJob, dropJob, jobOf, subscribeJobs, touchJob, useJobs, type Job } from './jobs';
import { seasonData, type EpisodeMeta, type SeasonData } from './meta';
import {
  command, directDownloads, isWebDl, itemByKey, overall, saveSettings, subscribe, useDl, type DlItem, type Quality,
} from './native';
import { itemActions } from './page';
import { savedQuality } from './quality';
import { useDlMode } from './server';
import {
  byFile, canOffer, defaultTrack, mayDownload, onCardDownload, openRelease, openTorrentSheet, QualityPick, serialCard, startDownload,
  unplayable, type TFile,
} from './torrent';
import { Btn, IcoCheck, IcoDownload, openSheet } from './ui';
import { bytes, episodesText, estimate, isTv, keyOf, noty, onDevice, titleOf, tmdbImage, yearOf } from './util';

declare const Lampa: any;

const W = window as any;

// ------------------------------------------------------------------ what the server found

/** A checked release (Planner.StreamView). by: the voices it has → the audio track of each (-1: not known). */
interface Rel {
  hash: string;
  magnet: string;
  title: string;
  tracker?: string;
  tier: string;
  label: string;
  voice?: string;
  size: number;
  seeders?: number;
  file?: { id: number; path: string; size: number; s?: number; e?: number } | null;
  episodes?: number[][] | null;
  video?: { codec: string; w: number; h: number; hdr: string } | null;
  audio?: { who: string; lang: string; title: string; codec: string; ch: number }[] | null;
  by: Record<string, number>;
}

interface Voice { id: string; lang: string; name: string }

interface Found {
  state: 'work' | 'ready' | 'none' | 'error';
  step: string;
  busy: boolean;
  releases: Rel[];
  voices: Voice[];
  mine: string;
}

interface Search {
  key: string;
  found: Found;
  began: number;
  ready: number;        // when the first release was there
  handle: { stop(): void; keep(id: string): void } | null;
  held: number;         // the sheet and the jobs that need it
  subs: Set<() => void>;
}

const NOTHING: Found = { state: 'work', step: '', busy: true, releases: [], voices: [], mine: '' };
const searches = new Map<string, Search>();

/** The search for a film, or for a season by one of its episodes: shared by whoever asks for the same. */
function hold(card: any, season: number, episode: number): Search {
  const key = keyOf(card, season, episode);
  let s = searches.get(key);
  if (!s) {
    const made: Search = { key, found: NOTHING, began: Date.now(), ready: 0, handle: null, held: 0, subs: new Set() };
    s = made;
    searches.set(key, made);
    const told = (r: Found) => {
      made.found = r;
      if (r.releases.length && !made.ready) made.ready = Date.now();
      made.subs.forEach((fn) => fn());
    };
    made.handle = W.mx_auto.find(card, season ? { s: season, e: episode } : null, told);
    if (!made.handle) made.found = { ...NOTHING, state: 'error', busy: false };
  }
  s.held++;
  return s;
}

function release(s: Search) {
  if (--s.held > 0) return;
  // the next one who asks (the sheet closes, its job begins; another season and back) takes what is there
  setTimeout(() => {
    if (s.held > 0) return;
    if (s.handle) s.handle.stop();
    if (searches.get(s.key) === s) searches.delete(s.key);
  }, 1500);
}

/** null: the sheet has not begun to look yet. */
function useSearch(card: any, season: number, episode: number, n: number): Search | null {
  const [s, setS] = useState<Search | null>(null);
  useEffect(() => {
    let mine: Search | null = null;
    setS(null);
    // seasons flipped through quickly are not looked for
    const t = setTimeout(() => { mine = hold(card, season, episode); setS(mine); }, n ? 350 : 0);
    return () => {
      clearTimeout(t);
      if (mine) release(mine);
    };
  }, [card, season, episode, n]);
  useSyncExternalStore(
    (fn) => { if (s) s.subs.add(fn); return () => { if (s) s.subs.delete(fn); }; },
    () => (s ? s.found : NOTHING),
  );
  return s;
}

// ------------------------------------------------------------------ which release

/** voice: by its name (a search numbers the voices its own way), '' and tier '': whatever suits. */
interface Want { voice: string; tier: string }

const TIERS = ['2160hdr', '2160', '1080', '720', 'sd'];
const HOME = '1080'; // a phone and a TV show it well, and it is several times smaller than 4K

const plain = (s: string) => String(s || '').toLowerCase().replace(/[^a-zа-яёіїєґ0-9]+/g, '');

function voiceId(f: Found, want: Want, rels = f.releases): string {
  const has = (id: string) => rels.some((r) => r.by[id] !== undefined);
  const named = want.voice ? f.voices.find((v) => plain(said(v)) === plain(want.voice)) : undefined;
  if (named && has(named.id)) return named.id;
  if (f.mine && has(f.mine)) return f.mine;
  const any = f.voices.find((v) => v.lang === 'ru' && has(v.id)) || f.voices.find((v) => has(v.id));
  return any ? any.id : '';
}

function far(tier: string, to: string): number {
  const d = TIERS.indexOf(tier) - TIERS.indexOf(to || HOME);
  return d < 0 ? 0.5 - d : d; // of two as far the lighter one
}

function blind(r: Rel): boolean {
  const c = r.video ? r.video.codec : '';
  return isWebDl() && unplayable(c === 'h265' ? 'hevc' : c);
}

function covers(r: Rel, season: number, eps: number[]): number {
  if (!season) return 1;
  return eps.filter((e) => (r.file && r.file.s === season && r.file.e === e) || (r.episodes || []).some((x) => x[0] === season && x[1] === e)).length;
}

/** The release to take: with the voice, one this browser can show, the most of the episodes, the nearest quality. */
function choose(f: Found, want: Want, season: number, eps: number[], bad?: Set<string>): Rel | null {
  const id = voiceId(f, want);
  const mark = (r: Rel) => [
    r.by[id] === undefined ? 1 : 0,
    blind(r) ? 1 : 0,
    eps.length > 1 && covers(r, season, eps) * 2 < eps.length ? 1 : 0,
    far(r.tier, want.tier),
    -covers(r, season, eps),
  ];
  const list = f.releases.filter((r) => !(bad && bad.has(r.hash)))
    .map((r, i) => ({ r, m: mark(r).concat(i) }));
  list.sort((a, b) => { for (let i = 0; i < a.m.length; i++) if (a.m[i] !== b.m[i]) return a.m[i] - b.m[i]; return 0; });
  return list.length ? list[0].r : null;
}

/** The qualities there are in a voice, the best first, one release for each. */
function offers(f: Found, id: string, season: number, eps: number[]): Rel[] {
  const own = f.releases.filter((r) => r.by[id] !== undefined);
  return TIERS.map((t) => {
    const only = { ...f, releases: own.filter((r) => r.tier === t) };
    return choose(only, { voice: '', tier: t }, season, eps);
  }).filter(Boolean) as Rel[];
}

/** «4K HDR», «1080p». */
function tierName(r: Rel): string {
  return String(r.label || '').replace(/^2160p/, '4K').replace('Dolby Vision', 'DV');
}

const LANG: Record<string, string> = { 
  ru: N('Русский'), en: N('Английский'), uk: N('Украинский'), ja: N('Японский'), ko: N('Корейский'), de: N('Немецкий'), fr: N('Французский'),
  es: N('Испанский'), it: N('Итальянский'), zh: N('Китайский'),
};

/** Russian voices by their studios; another language by its name: whose it is matters little there. */
function voiceTitle(v: Voice): string {
  const lang = LANG[v.lang] ? T(LANG[v.lang]) : v.lang.toUpperCase();
  return v.lang === 'ru' ? v.name || lang : lang || v.name || T('Неизвестно');
}

/** What is remembered of a voice: a Russian or a Ukrainian one by its studio, any other by its language (each release names
 *  the original its own way). */
function said(v: Voice): string {
  return ((v.lang === 'ru' || v.lang === 'uk') && v.name) || voiceTitle(v);
}

/** The voices to offer: Russian ones as the server ranks them, then the original and the rest. */
function voiceList(f: Found, card: any): Voice[] {
  const rank = (v: Voice) => (v.lang === 'ru' ? 0 : v.lang === String(card.original_language || '') ? 1 : 2);
  return f.voices.filter((v) => f.releases.some((r) => r.by[v.id] !== undefined))
    .map((v, i) => ({ v, i })).sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i).map((x) => x.v).slice(0, 12);
}

// ------------------------------------------------------------------ what a person picked for a title

const STORE = 'mx_dl_want';

function wants(): Record<string, { v: string; t: string; u: number }> {
  try {
    const all = Lampa.Storage.get(STORE, '{}');
    const o = typeof all === 'string' ? JSON.parse(all || '{}') : all;
    return o && typeof o === 'object' ? o : {};
  } catch (e) {
    return {};
  }
}

function savedWant(card: any): Want | null {
  const all = wants();
  const w = all[keyOf(card)];
  return w ? { voice: w.v || '', tier: w.t || '' } : null;
}

/** The quality picked last, of any title: the first guess for the next one. */
function lastTier(): string {
  let at = 0;
  let tier = '';
  Object.values(wants()).forEach((w) => { if (w && w.u > at && w.t) { at = w.u; tier = w.t; } });
  return tier;
}

function saveWant(card: any, want: Want) {
  const all = wants();
  all[keyOf(card)] = { v: want.voice, t: want.tier, u: Date.now() };
  Object.keys(all).sort((a, b) => (all[b].u || 0) - (all[a].u || 0)).slice(80).forEach((k) => { delete all[k]; });
  try { Lampa.Storage.set(STORE, all); } catch (e) { /* no storage */ }
}

// ------------------------------------------------------------------ the download begins

const GRACE = 20000;  // another release is waited for this long when the first ones have not the voice or the quality
const TRIES = 3;      // releases tried for one episode

interface Order { card: any; season: number; eps: number[]; want: Want; quality: Quality }

/** The right release, or the best there is once the search is over. */
function decide(s: Search, job: Job, o: Order, bad: Set<string>): Promise<Rel | null> {
  return new Promise((resolve) => {
    let timer: any = 0;
    const end = (r: Rel | null) => {
      clearTimeout(timer);
      s.subs.delete(look);
      resolve(r);
    };
    const look = () => {
      if (job.off) return end(null);
      const f = s.found;
      const r = choose(f, o.want, o.season, job.eps, bad);
      const id = r ? voiceId(f, o.want) : '';
      const named = f.voices.find((v) => v.id === id);
      const right = !!r && (!o.want.voice || (!!named && plain(said(named)) === plain(o.want.voice)))
        && far(r.tier, o.want.tier) === 0 && !blind(r) && covers(r, o.season, job.eps) * 2 >= job.eps.length;
      if (right || !f.busy || (r && Date.now() - s.ready > GRACE)) return end(r);
      if (f.step && f.step !== job.step) touchJob(job, { step: f.step });
      return undefined;
    };
    s.subs.add(look);
    timer = setInterval(look, 1000);
    look();
  });
}

function probeOf(r: Rel): any[] | null {
  if (!r.video && !(r.audio && r.audio.length)) return null;
  const v = r.video ? [{ codec_type: 'video', codec_name: r.video.codec, height: r.video.h }] : [];
  return [...v, ...(r.audio || []).map((a) => ({
    codec_type: 'audio', codec_name: a.codec, channels: a.ch, tags: { language: a.lang, title: a.title },
  }))];
}

async function take(r: Rel, job: Job, o: Order, f: Found): Promise<number[]> {
  touchJob(job, { state: 'open', step: T('Подключаемся к раздаче…') });
  const h = r.video && r.video.h ? r.video.h : ({ '2160hdr': 2160, 2160: 2160, 1080: 1080, 720: 720 } as Record<string, number>)[r.tier] || 480;
  const t = await openRelease(o.card, {
    rel: { Title: r.title, MagnetUri: r.magnet, Size: r.size, Tracker: r.tracker }, height: h,
    hdr: r.video && r.video.hdr ? (r.video.hdr === 'DV' ? 'DV' : 'HDR') : '', ffprobe: probeOf(r), episodes: r.episodes,
  }, () => !!job.off);
  const id = voiceId(f, o.want);
  const v = r.by[id] !== undefined ? f.voices.find((x) => x.id === id) : undefined;
  t.voice = v ? voiceTitle(v) : r.voice || undefined;
  const track = v && r.by[v.id] >= 0 ? r.by[v.id] : defaultTrack(t.audio);
  let files: TFile[];
  if (o.season) {
    const one = new Map<number, TFile>();
    t.videos.filter((x) => x.season === o.season && job.eps.indexOf(x.episode) >= 0)
      .forEach((x) => { const was = one.get(x.episode); if (!was || x.length > was.length) one.set(x.episode, x); });
    files = Array.from(one.values()).sort((a, b) => a.episode - b.episode);
  } else {
    const own = r.file ? t.videos.find((x) => x.id === r.file!.id) : undefined;
    files = own ? [own] : t.videos.slice().sort((a, b) => b.length - a.length).slice(0, 1);
  }
  if (!files.length) throw new Error(T('В раздаче нет видео'));
  if (job.off) return [];
  const started = await startDownload(o.card, t, files, o.quality, track, true, () => !!job.off);
  if (job.off) return [];
  if (!started) throw new Error(T('Не удалось начать загрузку'));
  return o.season ? files.map((x) => x.episode) : [0];
}

/** «5 сезон, 3 серия», «5 сезон · 10 серий», a film's own name. */
function whatText(card: any, season: number, eps: number[]): string {
  if (!season) return titleOf(card);
  return eps.length === 1 ? placeText(season, eps[0]) : placeText(season, 0) + ' · ' + episodesText(eps.length);
}

async function run(job: Job, o: Order) {
  const all = job.eps.length;
  const bad = new Set<string>();
  const lost: number[] = [];
  let taken = 0;
  let tries = 0;
  while (job.eps.length && !job.off) {
    const s = hold(o.card, o.season, job.eps[0]);
    try {
      touchJob(job, { state: 'find', step: s.found.step });
      const r = await decide(s, job, o, bad);
      if (job.off) return;
      let got: number[] = [];
      if (r) {
        try { got = await take(r, job, o, s.found); } catch (e) { bad.add(r.hash); }
      }
      if (job.off) return;
      if (got.length) {
        tries = 0;
        taken += got.length;
        const rest = job.eps.filter((e) => got.indexOf(e) < 0);
        if (!rest.length) break;
        touchJob(job, { eps: rest });
      } else if (!r || ++tries >= TRIES) {
        tries = 0;
        lost.push(job.eps[0]);
        // nothing at all for the first two: the rest of the season is not asked for one by one
        if (job.eps.length < 2 || (!taken && lost.length > 1)) break;
        touchJob(job, { eps: job.eps.slice(1) });
      }
    } finally {
      release(s);
    }
  }
  if (taken) {
    dropJob(job);
    const what = o.season ? titleOf(o.card) + ', ' + (all > 1 ? placeText(o.season, 0) + ' · ' + episodesText(taken) : placeText(o.season, o.eps[0])) : titleOf(o.card);
    if (!byFile()) noty(T('Загрузка началась: {what}', { what }) + (taken < all ? '. ' + Tn(all - taken, 'Не нашлась {n} серия|Не нашлись {n} серии|Не нашлось {n} серий') : ''));
  } else {
    touchJob(job, { state: 'fail', eps: lost.concat(job.eps).filter((e, i, a) => a.indexOf(e) === i), step: T('Подходящей раздачи не нашлось') });
    noty(T('Не получилось скачать: {what}', { what: whatText(o.card, o.season, o.eps) }) + '. ' + T('Подходящей раздачи не нашлось'));
  }
}

function begin(o: Order) {
  const eps = o.season ? o.eps.filter((e) => !jobOf(o.card, o.season, e) || jobOf(o.card, o.season, e)!.state === 'fail') : [0];
  if (!eps.length) return;
  const job = addJob({ card: o.card, season: o.season, eps });
  run(job, { ...o, eps }).catch((e) => {
    try { console.error('[movixio] get', e); } catch (x) { /* no console */ }
    touchJob(job, { state: 'fail', step: T('Не удалось начать загрузку') });
  });
}

// ------------------------------------------------------------------ the sheet

/** An episode that can be taken: it is out and is not here (or on its way) yet. */
function free(card: any, season: number, e: number): boolean {
  const j = jobOf(card, season, e);
  return !itemByKey(keyOf(card, season, e)) && !(j && j.state !== 'fail');
}

function out(ep: EpisodeMeta): boolean {
  return !ep.air_date || Date.parse(ep.air_date) <= Date.now();
}

function seasonsOf(card: any): { n: number; count: number }[] {
  const list = (Array.isArray(card.seasons) ? card.seasons : [])
    .map((x: any) => ({ n: +x.season_number || 0, count: +x.episode_count || 0 })).filter((x: any) => x.n > 0 && x.count > 0);
  if (list.length) return list.sort((a: any, b: any) => a.n - b.n);
  return Array.from({ length: Math.min(+card.number_of_seasons || 1, 60) }, (_, i) => ({ n: i + 1, count: 0 }));
}

/** Lampa's remote: new buttons are known to it, the one it is on stays. */
function keepFocus(el: HTMLElement | null) {
  try {
    if (!el || Lampa.Controller.enabled().name !== 'mx_sheet') return;
    const box = el.closest('.mxd-sheet') as HTMLElement;
    const on = box.querySelector('.selector.focus') as HTMLElement | null;
    const big = box.querySelector('.mxg-go') as HTMLElement | null;
    Lampa.Controller.collectionSet(box);
    Lampa.Controller.collectionFocus(on || (isTv() ? big : null) || false, box);
  } catch (e) { /* no controller */ }
}

function Bones({ n, wide }: { n: number; wide?: boolean }) {
  return <div className="mxg-chips" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={'mxg-bone' + (wide ? ' is-wide' : '')} />)}</div>;
}

function GetSheet({ card, first, one, note, close }: {
  card: any; first: number; one: number; note: string; close(): void;
}) {
  const tv = serialCard(card);
  const box = useRef<HTMLDivElement>(null);
  const dl = useDl();
  const jobs = useJobs();
  const files = byFile();
  const encode = useDlMode() === 'encode' && !files;
  const seasons = useMemo(() => (tv ? seasonsOf(card) : []), [card, tv]);
  const [season, setSeason] = useState(tv ? first || (seasons[0] && seasons[0].n) || 1 : 0);
  const [single, setSingle] = useState(one);           // the sheet is about this episode only
  const [picked, setPicked] = useState<number[]>([]);  // episodes by hand, none: all that are left
  const [sdata, setSdata] = useState<SeasonData | null | undefined>(undefined);
  const [want, setWant] = useState<Want>(() => savedWant(card) || { voice: '', tier: lastTier() });
  const [preset, setPreset] = useState<Quality>(savedQuality() || 'opt');
  const [again, setAgain] = useState(0);
  const flips = useRef(0);

  useEffect(() => {
    if (!season) return undefined;
    let off = false;
    setSdata(undefined);
    seasonData(card, season).then((d) => { if (!off) setSdata(d); });
    return () => { off = true; };
  }, [card, season]);

  const eps = useMemo<EpisodeMeta[]>(() => {
    if (!season) return [];
    if (sdata) return sdata.episodes.filter(out);
    const s = seasons.find((x) => x.n === season);
    return Array.from({ length: s ? s.count : 0 }, (_, i) => ({ episode_number: i + 1 }));
  }, [season, sdata, seasons]);
  void dl; void jobs; // what is here and on its way decides what is left
  const left = eps.map((x) => x.episode_number).filter((e) => free(card, season, e));
  const target = !season ? [0] : single ? [single] : picked.length ? picked : left;
  // one search for a season: by the episode in question, or by the first one left (it must not change by a press)
  const lead = useRef<{ s: number; e: number }>({ s: 0, e: 0 });
  if (season && (lead.current.s !== season || !lead.current.e)) lead.current = { s: season, e: single || left[0] || 1 };
  const s = useSearch(card, season, season ? lead.current.e : 0, flips.current + again);
  const f = s ? s.found : NOTHING;

  const rel = choose(f, want, season, target);
  const vid = voiceId(f, want);
  const voices = voiceList(f, card);
  const list = offers(f, vid, season, target);
  const quality: Quality = encode ? preset : savedQuality() || 'src';
  const metaOf = (e: number) => (sdata ? sdata.episodes.find((x) => x.episode_number === e) : undefined);
  const secOf = (e: number) => 60 * ((metaOf(e) && metaOf(e)!.runtime) || (Array.isArray(card.episode_run_time) && card.episode_run_time[0]) || (season ? 45 : card.runtime || 110));
  const sec = target.reduce((a, e) => a + secOf(e), 0);
  // what a release weighs for these episodes: the file itself, or its share of the pack
  const weigh = (r: Rel | null): number => {
    if (!r) return 0;
    const each = r.file && r.file.size ? r.file.size : r.size / Math.max(1, (r.episodes || []).length);
    const n = (r.episodes || []).length;
    return target.length > 1 && n > 1 && covers(r, season, target) > 1 ? (r.size / n) * target.length : each * target.length;
  };
  const height = rel && rel.video ? rel.video.h : 0;
  const size = rel ? estimate(quality, sec, height, weigh(rel)) : 0;
  const exact = !encode && target.length === 1;
  const none = !f.busy && !f.releases.length;
  const here = season && !single && eps.length > 0 && !left.length;
  const low = size > 0 && dl.storage.free > 0 && dl.storage.total > 0 && size > dl.storage.free;

  useEffect(() => { keepFocus(box.current); });

  // the chosen season in the middle of its strip: a long series opens on its last one, past the edge
  const strip = useRef<HTMLDivElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    const el = strip.current;
    const on = el && el.querySelector('.is-on') as HTMLElement | null;
    if (!el || !on) return;
    const calm = !shown.current || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const left = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    if (calm || !el.scrollTo) el.scrollLeft = left;
    else el.scrollTo({ left, behavior: 'smooth' });
    shown.current = season;
  }, [season, single]);

  // what is found, or not, takes the place of the plates: the sheet does not jump under the finger
  const body = useRef<HTMLDivElement>(null);
  const tall = useRef(0);
  useEffect(() => {
    if (!body.current || none || here) return;
    const { firstElementChild: a, lastElementChild: b } = body.current; // (it has no box of its own: the button is held in sight by the whole sheet)
    tall.current = b!.getBoundingClientRect().bottom - a!.getBoundingClientRect().top;
  });

  const go = () => {
    if (!target.length) return;
    const name = f.voices.find((v) => v.id === vid);
    const w: Want = { voice: want.voice && (!rel || rel.by[vid] !== undefined) && name ? said(name) : want.voice, tier: want.tier };
    saveWant(card, w);
    if (want.voice && s && s.handle && name && plain(said(name)) === plain(want.voice)) s.handle.keep(name.id);
    if (encode) saveSettings({ quality: preset });
    begin({ card, season, eps: target, want: w, quality });
    close();
    if (!byFile()) noty(rel ? T('Готовим загрузку: {what}', { what: whatText(card, season, target) }) : T('Ищем раздачу. Загрузка начнётся сама'));
  };
  const manual = () => { close(); setTimeout(() => openTorrentSheet(card), 180); };
  const toggle = (e: number) => {
    if (files) return setPicked([e]);
    return setPicked((p) => (p.indexOf(e) >= 0 ? p.filter((x) => x !== e) : p.concat(e).sort((a, b) => a - b)));
  };

  const ep = single ? metaOf(single) : undefined;
  const pic = single && ep && ep.still_path ? tmdbImage(ep.still_path, 'w300') : '';
  const sub = single
    ? [placeText(season, single), ep && ep.runtime ? T('{m} мин', { m: ep.runtime }) : ''].filter(Boolean).join(' · ')
    : tv ? Tn(seasons.length, '{n} сезон|{n} сезона|{n} сезонов') : [yearOf(card), card.runtime ? T('{m} мин', { m: card.runtime }) : ''].filter(Boolean).join(' · ');
  const label = !season ? T('Скачать фильм')
    : target.length === 1 ? T('Скачать {e} серию', { e: target[0] })
      : picked.length ? T('Скачать {what}', { what: episodesText(target.length) })
        : (left.length < eps.length ? T('Докачать сезон') : T('Скачать сезон')) + ' · ' + episodesText(target.length);

  // one line of words over the button, the weightiest: it has its place from the start
  const says: [string, boolean] = !rel ? ['', false]
    : blind(rel) ? [T('Этот браузер не показывает видео в формате {codec}. Выберите другое качество.', { codec: rel.video!.codec === 'av1' ? 'AV1' : rel.video!.codec === 'hevc' ? 'HEVC' : T('XviD или DVD') }), true]
      : low ? [T('Свободно {size} {where}, на загрузку не хватит.', { size: bytes(dl.storage.free), where: onDevice() }), true]
        : directDownloads() && rel.audio && rel.audio.length > 1 && quality === 'src' ? [T('В файле останутся все озвучки раздачи, переключить их можно в плеере.'), false] : ['', false];

  return (
    <div ref={box} className="mxt mxg">
      <div className="mxg-head">
        {pic ? <img className="mxg-head__still" src={pic} alt="" /> : card.poster_path || card.img
          ? <img className="mxg-head__poster" src={tmdbImage(card.poster_path, 'w200') || card.img} alt="" /> : null}
        <div className="mxg-head__text">
          <div className="mxg-head__title">{single && ep && ep.name ? ep.name : titleOf(card)}</div>
          <div className="mxg-head__sub">{sub}</div>
          {single && ep && ep.name ? <div className="mxg-head__sub is-quiet">{titleOf(card)}</div> : null}
        </div>
      </div>
      {note && <div className="mxt-note is-warn">{note}</div>}

      {tv && !single && seasons.length > 1 && (
        <div ref={strip} className="mxg-seasons">
          {seasons.map((x) => (
            <Btn key={x.n} className={'mxd-chip' + (x.n === season ? ' is-on' : '')}
              onPress={() => { if (x.n !== season) { flips.current++; setPicked([]); setSeason(x.n); } }}>{placeText(x.n, 0)}</Btn>
          ))}
        </div>
      )}
      {tv && !single && !eps.length && sdata === undefined && (
        <>
          <div className="mxt-label">{T('Серии')}</div>
          <div className="mxg-eps" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} className="mxg-bone is-ep" />)}</div>
        </>
      )}
      {tv && !single && eps.length > 0 && (
        <>
          <div className="mxt-label">{T('Серии')}</div>
          <div className="mxg-eps">
            {!files && <Btn className={'mxg-ep is-all' + (!picked.length ? ' is-on' : '')} onPress={() => setPicked([])}>{T('Весь сезон')}</Btn>}
            {eps.map((x) => {
              const e = x.episode_number;
              const can = left.indexOf(e) >= 0;
              return can
                ? <Btn key={e} className={'mxg-ep' + (picked.indexOf(e) >= 0 ? ' is-on' : '')} label={placeText(0, e)} onPress={() => toggle(e)}>{e}</Btn>
                : <span key={e} className="mxg-ep is-here" aria-label={placeText(0, e)}>{e}<IcoCheck /></span>;
            })}
          </div>
        </>
      )}

      {here ? (
        <div className="mxt-big is-done"><IcoCheck />{T('Сезон уже в загрузках')}</div>
      ) : none ? (
        <div className="mxg-none" style={tall.current ? { minHeight: tall.current } : undefined}>
          <div className="mxg-none__title">{f.state === 'error' ? T('Поиск раздач не ответил') : T('Подходящей раздачи не нашлось')}</div>
          <div className="mxg-none__text">{T('Можно поискать ещё раз или выбрать раздачу самому.')}</div>
          <div className="mxg-dock"><Btn className="mxt-big mxg-go" onPress={manual}>{T('Выбрать раздачу')}</Btn></div>
          <Btn className="mxt-ghost" onPress={() => { if (s) searches.delete(s.key); setAgain((n) => n + 1); }}>{T('Искать ещё раз')}</Btn>
        </div>
      ) : (
        <div ref={body} className="mxg-body">
          <div className="mxt-label">{T('Озвучка')}</div>
          {voices.length ? (
            <div className="mxg-chips">
              {voices.map((v) => (
                <Btn key={v.id} className={'mxd-chip' + (v.id === vid ? ' is-on' : '')} onPress={() => setWant((w) => ({ ...w, voice: said(v) }))}>{voiceTitle(v)}</Btn>
              ))}
              {f.busy && <i className="mxg-bone" />}
            </div>
          ) : <Bones n={3} />}
          <div className="mxt-label">{T('Качество')}</div>
          {encode ? (
            <QualityPick quality={preset} onPick={setPreset} sec={sec} height={height} size={weigh(rel)} />
          ) : list.length ? (
            <div className="mxg-tiers">
              {list.map((r) => (
                <Btn key={r.tier} className={'mxg-tier' + (rel && r.tier === rel.tier ? ' is-on' : '')} onPress={() => setWant((w) => ({ ...w, tier: r.tier }))}>
                  <b>{tierName(r)}</b><span>{(target.length > 1 ? '≈ ' : '') + bytes(weigh(r))}</span>
                </Btn>
              ))}
            </div>
          ) : <Bones n={2} wide />}
          {!says[1] && <div className="mxg-say">{says[0]}</div>}
          <div className="mxg-dock">
            {says[1] && <div className="mxg-say is-warn">{says[0]}</div>}
            <Btn className="mxt-big mxg-go" onPress={go}>
              <IcoDownload />
              <span>{label}{size > 0 ? ' · ' + (exact ? '' : '≈ ') + bytes(size) : ''}</span>
            </Btn>
          </div>
          {single > 0 && !files && left.length > 1 && (
            <Btn className="mxt-ghost" onPress={() => { setSingle(0); setPicked([]); }}>{T('Весь {n} сезон', { n: season })}{' · ' + episodesText(left.length)}</Btn>
          )}
          <div className={'mxg-foot' + (f.busy ? ' is-busy' : '')}>
            <span className="mxg-foot__text">
              {f.busy ? (f.releases.length ? T('Ищем другие озвучки и качества…') : f.step || T('Ищем раздачи…'))
                : rel ? [rel.tracker, Tn(rel.seeders || 0, '{n} сид|{n} сида|{n} сидов')].filter(Boolean).join(' · ') : ''}
            </span>
            <Btn className="mxg-foot__more" onPress={manual}>{T('Выбрать раздачу')}</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the ways in

function ready(): boolean {
  return canOffer() && !!(W.mx_auto && typeof W.mx_auto.find === 'function' && W.mx_auto.on());
}

function sheet(card: any, season = 0, episode = 0, note = '') {
  if (!mayDownload()) return;
  if (!ready()) {
    openTorrentSheet(card);
    return;
  }
  openSheet((close) => <GetSheet card={card} first={season} one={episode} note={note} close={close} />);
}

/** What is here already: its own actions. true: there was something. */
function known(card: any, season: number, episode: number): boolean {
  const it = itemByKey(keyOf(card, season, episode));
  if (it) {
    if (it.state === 'paused') command('resume', [it.id]);
    else if (it.state === 'error' || it.state === 'space') command('retry', [it.id]);
    else itemActions(it);
    return true;
  }
  const j = jobOf(card, season, episode);
  if (!j || j.state === 'fail') return false;
  jobActions(j);
  return true;
}

export function jobActions(j: Job) {
  openSheet((close) => (
    <div className="mxd-actions">
      <div className="mxd-actions__title">{whatText(j.card, j.season, j.eps)}</div>
      <div className="mxd-actions__note">{j.state === 'fail' ? j.step : (j.step || T('Ищем раздачу…'))}</div>
      {j.state === 'fail' && <Btn className="mxd-actions__btn" onPress={() => { close(); dropJob(j); setTimeout(() => sheet(j.card, j.season, j.eps.length === 1 ? j.eps[0] : 0), 180); }}><IcoDownload />{T('Искать ещё раз')}</Btn>}
      <Btn className="mxd-actions__btn is-danger" onPress={() => { close(); dropJob(j); }}>{j.state === 'fail' ? T('Убрать') : T('Отменить загрузку')}</Btn>
    </div>
  ));
}

/** An episode's arrow. The voice and the quality of the title are known: at once; ask: the sheet all the same. */
function episode(card: any, season: number, e: number, ask?: boolean) {
  if (known(card, season, e)) return;
  const failed = jobOf(card, season, e);
  if (failed) dropJob(failed);
  const want = savedWant(card);
  if (!ask && !failed && want && ready() && (byFile() || savedQuality())) {
    if (!mayDownload()) return;
    begin({ card, season, eps: [e], want, quality: savedQuality() || 'src' });
    if (!byFile()) noty(T('Готовим загрузку: {what}', { what: [placeText(season, e), want.voice].filter(Boolean).join(' · ') }));
    return;
  }
  sheet(card, season, e, failed ? failed.step : '');
}

/** «Скачать» of a title: a film's sheet, or a series' from the season the person is in. */
function open(card: any): boolean {
  if (!ready()) return false;
  if (!serialCard(card)) {
    if (!known(card, 0, 0)) sheet(card);
    return true;
  }
  let s = 0;
  try { s = +(W.mx_auto.next(card) || {}).s || 0; } catch (e) { /* the first one */ }
  sheet(card, s);
  return true;
}

interface GetState { state: DlItem['state']; part: number }

export function initGet() {
  if (W.MovixioGet) return;
  onCardDownload(open);
  W.MovixioGet = {
    can: canOffer,
    /** Several files at once: not where the browser itself saves them. */
    seasons: () => !byFile(),
    item(card: any, season: number, e: number): GetState | null {
      const it = itemByKey(keyOf(card, season, e));
      if (it) return { state: it.state, part: overall(it) };
      const j = jobOf(card, season, e);
      return j ? { state: j.state === 'fail' ? 'error' : 'queued', part: 0 } : null;
    },
    follow(fn: () => void) {
      const a = subscribe(fn);
      const b = subscribeJobs(fn);
      return () => { a(); b(); };
    },
    episode,
    season: (card: any, n: number) => sheet(card, n),
    open,
  };
}
