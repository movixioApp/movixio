// Downloads in the online list (Lampac's online.js): a ⬇ on every episode or film row, a "Скачать сезон" row on top,
// and the same actions in the row's long-press menu (TV remotes). online.js tells about its rows with the
// Lampa.Listener event 'lampac_online' ({type: 'episode', item, html} / {type: 'list'}).
// Only where the server re-encodes (server.ts): one that cannot offers downloads from torrents alone, and here just the
// state of what is already downloaded.

import { createElement, useEffect, useLayoutEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { placeText, T } from '../i18n';
import { groupMeta, seasonData, type EpisodeMeta, type SeasonData } from './meta';
import {
  active, addItems, authToken, command, getDl, hasNative, itemByKey, overall, subscribe, useDl, type DlItem, type NewItem, type Quality,
} from './native';
import { openDownloads, playDownloaded } from './page';
import { ensureQuality } from './quality';
import { canEncode, useDlMode } from './server';
import { bindPress, Btn, IcoDownload, IcoPlay, IcoTrash, openSheet, Ring, StateIcon } from './ui';
import { askLogin, bytes, episodesText, estimate, fromDevice, groupOf, heightOf, keyOf, noty, stateText, timelineHash, titleOf, tmdbImage, voiceName } from './util';

declare const Lampa: any;

const W = window as any;

interface ListEvent {
  type: 'episode' | 'list';
  movie: any;
  balanser: string;
  balanser_name: string;
  voice: string;
  items: any[];
  body: any;
  account(url: string): string;
  headers: Record<string, string>;
  resolve(item: any, call: (json: any, extra: any) => void): void;
  item?: any;
  html?: any;
}

const ctxOf = new WeakMap<object, ListEvent>();
const roots = new Set<{ el: HTMLElement; root: Root }>();

function serial(e: ListEvent): boolean {
  return !!(e.movie && (e.movie.name || e.movie.original_name));
}

function rowKey(e: ListEvent, el: any): string {
  return serial(e) ? keyOf(e.movie, el.season, el.episode) : keyOf(e.movie);
}

function downloadable(e: ListEvent, el: any): boolean {
  if (!el || !(el.method === 'play' || el.method === 'call')) return false;
  if (serial(e)) return el.season > 0 && el.episode > 0;
  return true;
}

function sweep() {
  roots.forEach((r) => {
    if (!r.el.isConnected) {
      roots.delete(r);
      setTimeout(() => r.root.unmount(), 0);
    }
  });
}

// ------------------------------------------------------------------ building the items

function firstUrl(u: any): string {
  return typeof u === 'string' ? u.split(' or ')[0].trim() : '';
}

function qualityMap(el: any): Record<string, string> | undefined {
  const q = el.qualitys || (el.quality && typeof el.quality === 'object' ? el.quality : null);
  if (!q || typeof q !== 'object') return undefined;
  const out: Record<string, string> = {};
  Object.keys(q).forEach((k) => { const u = firstUrl(q[k]); if (u) out[k] = u; });
  return Object.keys(out).length ? out : undefined;
}

function absolute(u: string): string {
  try { return new URL(u, location.href).href; } catch (e) { return u; }
}

function buildItem(e: ListEvent, el: any, quality: Quality, ep?: EpisodeMeta): NewItem {
  const card = e.movie;
  const tv = serial(e);
  const season = tv ? el.season : undefined;
  const episode = tv ? el.episode : undefined;
  const key = rowKey(e, el);
  const voice = voiceName(e.voice || el.voice_name);
  const it: NewItem = {
    key,
    group: groupOf(card),
    kind: tv ? 'episode' : 'movie',
    quality,
    title: titleOf(card),
    name: tv ? ((ep && ep.name) || el.title || T('Серия {n}', { n: episode })) : undefined,
    season,
    episode,
    voice,
    balanser: e.balanser_name || e.balanser,
    hash: (el.timeline && el.timeline.hash) || timelineHash(card, season, episode),
    still: tv ? (tmdbImage(ep && ep.still_path, 'w500') || el.thumbnail || '') : tmdbImage(card.backdrop_path, 'w780'),
    runtime: (ep && ep.runtime) || card.runtime || (Array.isArray(card.episode_run_time) ? card.episode_run_time[0] : undefined),
    overview: tv ? (ep && ep.overview) || '' : card.overview || '',
    airDate: tv ? (ep && ep.air_date) || '' : card.release_date || '',
    serverKey: [key, e.balanser, voice].join('|'),
    headers: el.headers && typeof el.headers === 'object' ? el.headers : undefined,
    subtitles: Array.isArray(el.subtitles)
      ? el.subtitles.filter((s: any) => s && s.url).map((s: any) => ({ label: String(s.label || s.lang || ''), url: absolute(s.url) }))
      : undefined,
  };
  if (el.method === 'call') {
    it.call = absolute(e.account(el.url));
    it.callHeaders = e.headers && Object.keys(e.headers).length ? e.headers : undefined;
  } else {
    it.src = absolute(firstUrl(el.url));
    const q = qualityMap(el);
    if (q) {
      it.qualities = {};
      Object.keys(q).forEach((k) => { it.qualities![k] = absolute(q[k]); });
    }
  }
  return it;
}

function runtimeSec(e: ListEvent, ep?: EpisodeMeta): number {
  const card = e.movie;
  const m = (ep && ep.runtime) || card.runtime || (Array.isArray(card.episode_run_time) && card.episode_run_time[0]) || (serial(e) ? 45 : 110);
  return m * 60;
}

function seasonSec(e: ListEvent, rows: any[], sdata: SeasonData | null): number {
  const epOf = (el: any) => (sdata ? sdata.episodes.find((x) => x.episode_number === el.episode) : undefined);
  return rows.reduce((s, el) => s + runtimeSec(e, epOf(el)), 0);
}

/** The best height the source has: from the rows' quality maps, else from its name ("Collaps ~ 720p"); 0: not known. */
function srcMax(e: ListEvent, rows: any[]): number {
  let best = 0;
  rows.forEach((el) => {
    const q = qualityMap(el);
    if (q) Object.keys(q).forEach((k) => { best = Math.max(best, heightOf(k)); });
  });
  return best || heightOf(e.balanser_name || '');
}

/** Download these rows (one episode, a film, or a whole season). */
async function start(e: ListEvent, rows: any[]) {
  if (!authToken()) {
    askLogin();
    return;
  }
  const card = e.movie;
  const tv = serial(e);
  const season = tv && rows[0] ? rows[0].season : undefined;
  const sdata: SeasonData | null = season ? await seasonData(card, season) : null;
  const epOf = (el: any) => (sdata ? sdata.episodes.find((x) => x.episode_number === el.episode) : undefined);
  const quality = await ensureQuality(seasonSec(e, rows, sdata), srcMax(e, rows));
  if (!quality) return;
  const items = rows.map((el) => buildItem(e, el, quality, epOf(el)));
  const group = await groupMeta(card, season, sdata);
  if (!addItems(items, group)) {
    noty(T('Не удалось начать загрузку'));
    return;
  }
  noty(rows.length > 1 ? T('Загрузка началась: {what}', { what: episodesText(rows.length) }) : T('Загрузка началась'));
}

// ------------------------------------------------------------------ actions on a download that exists

function itemSheet(it: DlItem, e?: ListEvent) {
  openSheet((close) => (
    createElement('div', { className: 'mxd-actions' },
      createElement('div', { className: 'mxd-actions__title' }, it.kind === 'episode' ? placeText(it.season || 0, it.episode || 0) : it.title),
      createElement('div', { className: 'mxd-actions__note' }, stateText(it)),
      it.state === 'done' && createElement(Btn, { className: 'mxd-actions__btn', onPress: () => { close(); playDownloaded(it); } },
        createElement(IcoPlay), T('Смотреть скачанное')),
      active(it) && createElement(Btn, { className: 'mxd-actions__btn', onPress: () => { close(); command('pause', [it.id]); } },
        T('Приостановить')),
      (it.state === 'paused') && createElement(Btn, { className: 'mxd-actions__btn', onPress: () => { close(); command('resume', [it.id]); } },
        createElement(IcoDownload), T('Продолжить')),
      (it.state === 'error' || it.state === 'space') && createElement(Btn, { className: 'mxd-actions__btn', onPress: () => { close(); command('retry', [it.id]); } },
        T('Повторить')),
      createElement(Btn, { className: 'mxd-actions__btn is-danger', onPress: () => { close(); command('delete', [it.id]); } },
        createElement(IcoTrash), it.state === 'done' ? T('Удалить загрузку') : T('Отменить загрузку')),
      e && createElement(Btn, { className: 'mxd-actions__btn is-quiet', onPress: () => { close(); openDownloads(); } }, T('Все загрузки')),
    )
  ));
}

function press(e: ListEvent, el: any) {
  const it = itemByKey(rowKey(e, el));
  if (it) itemSheet(it, e);
  else if (canEncode()) start(e, [el]);
}

// ------------------------------------------------------------------ the row button

function RowIcon({ k, row, btn }: { k: string; row: HTMLElement; btn: HTMLElement }) {
  const s = useDl();
  const it = s.items.find((x) => x.key === k);
  const on = useDlMode() === 'encode' || !!it;
  useLayoutEffect(() => {
    row.classList.toggle('mxd-row', on);
    btn.style.display = on ? '' : 'none';
  }, [on, row, btn]);
  return createElement(StateIcon, { item: it });
}

function decorateRow(e: ListEvent) {
  const el = e.item;
  const html = e.html && (e.html[0] || e.html);
  if (!html || !downloadable(e, el)) return;
  ctxOf.set(el, e);
  const btn = document.createElement('div');
  btn.className = 'mxd-rowbtn';
  btn.setAttribute('role', 'button');
  btn.setAttribute('aria-label', T('Скачать'));
  // the row is a Lampa .selector: a click inside it would start the player, a long touch open its menu
  const stop = (ev: Event) => ev.stopPropagation();
  ['touchstart', 'touchend', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach((t) => btn.addEventListener(t, stop));
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    press(e, el);
  });
  btn.style.display = 'none'; // until RowIcon knows
  html.appendChild(btn);
  const root = createRoot(btn);
  root.render(createElement(RowIcon, { k: rowKey(e, el), row: html, btn }));
  roots.add({ el: btn, root });
}

// ------------------------------------------------------------------ "Скачать сезон"

function SeasonRow({ e, rows }: { e: ListEvent; rows: any[] }) {
  const s = useDl();
  // the length from TMDB's episodes (as the quality sheet counts it); until it comes, no size
  const [sec, setSec] = useState(0);
  useEffect(() => {
    let off = false;
    seasonData(e.movie, rows[0].season).then((sd) => { if (!off) setSec(seasonSec(e, rows, sd)); });
    return () => { off = true; };
  }, [e, rows]);
  const keys = rows.map((el) => rowKey(e, el));
  const mine = keys.map((k) => s.items.find((x) => x.key === k)).filter(Boolean) as DlItem[];
  const done = mine.filter((x) => x.state === 'done');
  const working = mine.filter(active);
  const season = rows[0].season;
  const p = mine.reduce((a, x) => a + overall(x), 0) / rows.length;
  let title = T('Скачать {n} сезон', { n: season });
  let note = episodesText(rows.length) + (sec ? ' · ≈ ' + bytes(estimate(s.settings.quality || 'opt', sec, srcMax(e, rows))) : '');
  if (done.length === rows.length) {
    title = T('{n} сезон скачан', { n: season });
    note = episodesText(rows.length) + ' · ' + bytes(done.reduce((a, x) => a + (x.size || 0), 0));
  } else if (working.length) {
    title = T('Скачивается {n} сезон', { n: season });
    note = T('Скачано {a} из {b}', { a: done.length, b: rows.length }) + ' · ' + Math.round(p * 100) + '%';
  } else if (done.length) {
    title = T(canEncode() ? 'Докачать {n} сезон' : 'В загрузках {n} сезон', { n: season });
    note = T('Скачано {a} из {b}', { a: done.length, b: rows.length });
  }
  const icon = done.length === rows.length ? 'done' : working.length ? 'work' : 'idle';
  const glyph = icon === 'done'
    ? createElement(StateIcon, { item: done[0] })
    : icon === 'work' ? [createElement(Ring, { key: 'r', value: p }), createElement(IcoDownload, { key: 'i' })] : createElement(IcoDownload);
  return createElement('div', { className: 'mxd-season__in' },
    createElement('span', { className: 'mxd-season__ico is-' + icon }, glyph),
    createElement('span', { className: 'mxd-season__text' },
      createElement('span', { className: 'mxd-season__title' }, title),
      createElement('span', { className: 'mxd-season__note' }, note)));
}

function seasonPress(e: ListEvent, rows: any[]) {
  const left = rows.filter((el) => !itemByKey(rowKey(e, el)));
  const all = rows.map((el) => itemByKey(rowKey(e, el))).filter(Boolean) as DlItem[];
  if (left.length && canEncode()) {
    start(e, left);
    return;
  }
  if (!all.length) return;
  const season = rows[0].season;
  openSheet((close) => createElement('div', { className: 'mxd-actions' },
    createElement('div', { className: 'mxd-actions__title' }, placeText(season, 0)),
    createElement('div', { className: 'mxd-actions__note' }, episodesText(rows.length) + ' · ' + T('скачано {n}', { n: all.filter((x) => x.state === 'done').length })),
    createElement(Btn, { className: 'mxd-actions__btn', onPress: () => { close(); openDownloads(groupOf(e.movie)); } }, T('Открыть в загрузках')),
    all.some((x) => x.state === 'paused' || x.state === 'error') && createElement(Btn, {
      className: 'mxd-actions__btn',
      onPress: () => { close(); command('resume', all.filter((x) => x.state === 'paused').map((x) => x.id)); command('retry', all.filter((x) => x.state === 'error').map((x) => x.id)); },
    }, T('Продолжить все')),
    createElement(Btn, { className: 'mxd-actions__btn is-danger', onPress: () => { close(); command('delete', all.map((x) => x.id)); } },
      createElement(IcoTrash), T('Удалить сезон {from}', { from: fromDevice() })),
  ));
}

function addSeasonRow(e: ListEvent) {
  sweep();
  if (!serial(e)) return;
  const rows = (e.items || []).filter((el) => downloadable(e, el));
  if (rows.length < 2 || !(canEncode() || rows.some((el) => itemByKey(rowKey(e, el))))) return;
  const body = e.body && (e.body[0] || e.body);
  const list = body && (body.querySelector('.scroll__body') || body);
  if (!list) return;
  const old = list.querySelector('.mxd-season');
  if (old) old.remove();
  const row = document.createElement('div');
  row.className = 'mxd-season selector';
  bindPress(row, () => seasonPress(e, rows));
  // under the "last watched" row: the top of Lampa's list is faded by its scroll mask
  const watched = list.querySelector(':scope > .online-prestige-watched');
  list.insertBefore(row, watched ? watched.nextSibling : list.firstChild);
  const root = createRoot(row);
  root.render(createElement(SeasonRow, { e, rows }));
  roots.add({ el: row, root });
}

// ------------------------------------------------------------------ long-press menu (remotes)

function contextMenu() {
  const prev = W.lampac_online_context_menu;
  W.lampac_online_context_menu = {
    push(menu: any[], extra: any, params: any) {
      if (prev && typeof prev.push === 'function') { try { prev.push(menu, extra, params); } catch (x) { /* theirs */ } }
      const el = params && params.element;
      const e: ListEvent | undefined = el ? ctxOf.get(el) : undefined;
      if (!e || !hasNative()) return;
      const it = itemByKey(rowKey(e, el));
      if (!it && !canEncode()) return;
      menu.push({ title: T('Загрузка##скачивание'), separator: true });
      if (it) menu.push({ title: it.state === 'done' ? T('Скачано — действия') : T('Загрузка — действия'), mx_item: true });
      else menu.push({ title: serial(e) ? T('Скачать серию') : T('Скачать фильм'), mx_one: true });
      if (serial(e) && canEncode()) menu.push({ title: T('Скачать весь сезон'), mx_season: true });
    },
    onSelect(a: any, params: any) {
      if (prev && typeof prev.onSelect === 'function') { try { prev.onSelect(a, params); } catch (x) { /* theirs */ } }
      const el = params && params.element;
      const e: ListEvent | undefined = el ? ctxOf.get(el) : undefined;
      if (!e) return;
      if (a.mx_one) start(e, [el]);
      if (a.mx_item) { const it = itemByKey(rowKey(e, el)); if (it) setTimeout(() => itemSheet(it, e), 50); }
      if (a.mx_season) {
        const rows = (e.items || []).filter((x) => downloadable(e, x));
        setTimeout(() => seasonPress(e, rows), 50);
      }
    },
  };
}

export function initOnline() {
  Lampa.Listener.follow('lampac_online', (e: ListEvent) => {
    if (!hasNative()) return;
    try {
      if (e.type === 'episode') decorateRow(e);
      else if (e.type === 'list') addSeasonRow(e);
    } catch (x) {
      try { console.error('[movixio] online', x); } catch (y) { /* no console */ }
    }
  });
  subscribe(() => { if (roots.size) sweep(); });
  contextMenu();
  void getDl;
}
