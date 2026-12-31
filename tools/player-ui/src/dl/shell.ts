// The MovixioBot app around Lampa: the tab bar at the bottom of a phone (tabbar.tsx) and a quiet header, "Загрузки"
// in the menu and the header where there is no tab bar, a settings section, the offline shell (service worker), the
// start offline, the player full screen, and the downloaded copy instead of the stream when an episode is on the
// phone.

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { AT_HOME } from '../home';
import { T } from '../i18n';
import { appInfo, getDl, isWebDl, localUrl, openAppMenu, overall, saveSettings, subscribe, useDl, active, type DlItem } from './native';
import { downloadsOnTop, openDownloads } from './page';
import { qualities } from './quality';
import { askServer, canEncode } from './server';
import { initTabBar } from './tabbar';
import { IcoDownload, IcoDownloadHead, Ring } from './ui';
import { isTv, keyOf, noty, presetNote, qualityTitle, voiceName } from './util';
import { standalone } from './web/pwa';
import { hookVoice, localMark } from './voice';

declare const Lampa: any;
declare const $: any;

const W = window as any;

const ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2l4.6 4.6"/></svg>';
const ICON_SETTINGS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"/><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.6-1.5L14.2 2.6h-4.4l-.3 2.5A7.6 7.6 0 0 0 6.9 6.6l-2.3-1-2 3.4 2 1.5a7.7 7.7 0 0 0 0 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.6 1.5l.3 2.5h4.4l.3-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3 1 2-3.4z"/></svg>';
const ICON_DOWNLOADS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5v10.5M7.5 11l4.5 4.5 4.5-4.5M5.5 19.5h13"/></svg>';

function body(cls: string, on: boolean) {
  document.body.classList.toggle(cls, on);
}

/** A computer's browser tab, and somebody else's Lampa in the Android app: Lampa keeps its own look there, with "Загрузки"
 *  in its menu and the header. The apps at our server, the iPhone's home-screen app and a phone's browser get the app's
 *  shell (the tab bar, the phone's header). */
function plain(): boolean {
  if (!AT_HOME) return true;
  if (!isWebDl() || standalone()) return false;
  try { return !Lampa.Platform.screen('mobile'); } catch (e) { return true; }
}

// ------------------------------------------------------------------ header

function HeadDownloads() {
  const s = useDl();
  const work = s.items.filter(active);
  if (!work.length) return createElement('span', { className: 'mxd-head-ico' }, createElement(IcoDownloadHead));
  const p = work.reduce((a: number, x: DlItem) => a + overall(x), 0) / work.length;
  return createElement('span', { className: 'mxd-head-ico is-work' },
    createElement(Ring, { value: p }), createElement(IcoDownload),
    createElement('span', { className: 'mxd-head-ico__count' }, String(work.length)));
}

// A phone's header. With the tab bar (tabbar.tsx): the page's title and a back arrow, everything else is at the
// bottom or in "Ещё" (Lampa's menu). Without it (a screen Lampa lays out as a TV's): the menu, then search,
// downloads, notifications and the account, drawn alike (one size, one line weight). WatchTogether and "send to TV"
// move to the menu either way, settings are there already (dl.css hides the rest).
const glyph = (d: string) => '<svg class="mxd-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const GLYPH_MENU = glyph('<path d="M4 7h16M4 12h16M4 17h16"/>');
const GLYPH_SEARCH = glyph('<circle cx="11" cy="11" r="6.6"/><path d="M16 16l4.2 4.2"/>');
const GLYPH_BELL = glyph('<path d="M6.2 10.6a5.8 5.8 0 0 1 11.6 0v4.6l1.7 2.8h-15l1.7-2.8z"/><path d="M10 20.6a2.3 2.3 0 0 0 4 0"/>');
const GLYPH_USER = glyph('<circle cx="12" cy="12" r="9.2"/><circle cx="12" cy="10" r="3.2"/><path d="M6.6 18.3c1.3-2 3.1-3 5.4-3s4.1 1 5.4 3"/>');
const GLYPH_TOGETHER = glyph('<circle cx="8.5" cy="8.5" r="3"/><circle cx="16" cy="9.5" r="2.4"/><path d="M3.5 19c.8-3 2.7-4.6 5-4.6s4.2 1.6 5 4.6M14.5 14.6c2.5-.4 4.6.9 5.5 3.9"/>');
const GLYPH_BACK = glyph('<path d="M14.5 5.5 8 12l6.5 6.5"/>');
const GLYPH_TV = glyph('<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8.5 20.5h7M12 9v5M9.8 11.6 12 14l2.2-2.4"/>');

function setGlyph(el: Element | null, svg: string) {
  if (el && !el.querySelector('.mxd-glyph')) el.innerHTML = svg;
}

/** A menu item that presses a header icon a phone does not show. */
function mirror(icon: string, title: string, sel: string, ready?: (el: HTMLElement) => boolean, otherwise?: string) {
  try {
    Lampa.Menu.addButton(icon, title, () => {
      const el = document.querySelector('.head__actions ' + sel) as HTMLElement | null;
      if (el && (!ready || ready(el))) $(el).trigger('hover:enter');
      else if (otherwise) noty(otherwise);
    });
  } catch (e) { /* older Lampa */ }
}

let together = false;

function tidyHead(head: Element, actions: Element) {
  setGlyph(head.querySelector('.head__menu-icon'), GLYPH_MENU);
  setGlyph(head.querySelector('.head__backward'), GLYPH_BACK);
  setGlyph(actions.querySelector('.open--search'), GLYPH_SEARCH);
  setGlyph(actions.querySelector('.notice--icon'), GLYPH_BELL);
  setGlyph(actions.querySelector('.open--localaccount'), GLYPH_USER);
  if (!together && actions.querySelector('.head__action[title="WatchTogether"]')) {
    together = true;
    mirror(GLYPH_TOGETHER, T('Смотреть вместе'), '.head__action[title="WatchTogether"]');
  }
}

/** "Главная - CUB" → "Главная": the catalogue's name means nothing on a phone. */
function cleanTitle(head: Element) {
  const t = head.querySelector('.head__title');
  if (!t) return;
  const clean = () => {
    const s = t.textContent || '';
    const c = s.replace(/\s+-\s+(cub|tmdb)$/i, '');
    if (c !== s) t.textContent = c;
  };
  clean();
  try {
    new MutationObserver(clean).observe(t, { childList: true, characterData: true, subtree: true });
  } catch (e) { /* no observer */ }
}

/** Plugins add their icons later (the account, WatchTogether): each is drawn as it comes. */
function phoneHead(head: Element, actions: Element) {
  cleanTitle(head);
  // the bell's unread dot is on the "Ещё" tab
  if (document.body.classList.contains('mx-tabs') && actions.querySelector('.notice--icon')) {
    mirror(GLYPH_BELL, T('Уведомления'), '.notice--icon');
  }
  // Lampa shows "send to TV" only on a film or series page (an inline display); without its server between the devices
  // (socket_use, off with us) no TV ever answers
  const set = (window as any).lampa_settings;
  if (set && set.socket_use && actions.querySelector('.open--broadcast')) {
    mirror(GLYPH_TV, T('Отправить на ТВ'), '.open--broadcast', (el) => el.style.display !== 'none',
      T('Откройте фильм или сериал, чтобы отправить его на ТВ'));
  }
  tidyHead(head, actions);
  try {
    new MutationObserver(() => tidyHead(head, actions)).observe(actions, { childList: true });
  } catch (e) { /* no observer: the icons there now */ }
}

function addHead(desk: boolean) {
  try {
    const head = Lampa.Head.render(true) as HTMLElement;
    const actions = head && head.querySelector('.head__actions');
    if (!actions) return;
    const has = (sel: string) => !!actions.querySelector(sel);
    if (!has('.open--search')) {
      const b = Lampa.Head.addIcon(isTv() ? ICON_SEARCH : GLYPH_SEARCH, () => { try { Lampa.Search.open(); } catch (e) { /* none */ } });
      b.addClass('open--search mxd-head-btn');
    }
    const dl = Lampa.Head.addIcon(ICON_DOWNLOADS, () => openDownloads());
    dl.addClass('mxd-head-btn mxd-head-dl');
    const el = dl[0] || dl;
    // always just before the search, whatever order the plugins added their icons in
    const search = actions.querySelector('.open--search');
    if (search && search !== el && el.parentNode === actions) actions.insertBefore(el, search);
    el.innerHTML = '';
    createRoot(el).render(createElement(HeadDownloads));
    if (!has('.open--settings')) {
      const st = Lampa.Head.addIcon(ICON_SETTINGS, () => { try { Lampa.Controller.toggle('settings'); } catch (e) { /* none */ } });
      st.addClass('open--settings mxd-head-btn');
    }
    if (!isTv() && !desk) phoneHead(head, actions);
  } catch (e) {
    try { console.warn('[movixio] head', e); } catch (x) { /* no console */ }
  }
}

function addMenu() {
  try {
    Lampa.Menu.addButton(ICON_DOWNLOADS, T('Загрузки'), () => openDownloads());
  } catch (e) { /* older Lampa: the header button stays */ }
}

// ------------------------------------------------------------------ settings

function settings(desk: boolean) {
  if (!Lampa.SettingsApi) return;
  const info = appInfo();
  const web = isWebDl();
  try {
    Lampa.SettingsApi.addComponent({ component: 'movixio', name: 'Movixio', icon: ICON_DOWNLOADS });
    const s = getDl().settings;
    Lampa.Storage.set('mx_dl_quality', s.quality || 'ask', true);
    Lampa.Storage.set('mx_dl_wifi', s.wifiOnly ? 'true' : 'false', true);
    const quality = () => Lampa.SettingsApi.addParam({
      component: 'movixio',
      param: {
        name: 'mx_dl_quality', type: 'select', default: 'ask',
        values: qualities().reduce((v: Record<string, string>, q) => {
          v[q] = qualityTitle(q) + ' (' + presetNote(q) + ')';
          return v;
        }, { ask: T('Спрашивать') }),
      },
      field: { name: T('Качество загрузки'), description: T('Сервер готовит файл в этом качестве, приложение скачивает готовый') },
      onChange: (v: string) => saveSettings({ quality: v === 'ask' ? '' : (v as any) }),
    });
    // a server that does not re-encode has no qualities to choose from
    if (canEncode()) quality();
    else void askServer().then((m) => { if (m === 'encode') quality(); });
    // a page cannot tell Wi-Fi from a mobile network, and has no app menu around it
    if (!web) {
      Lampa.SettingsApi.addParam({
        component: 'movixio',
        param: { name: 'mx_dl_wifi', type: 'trigger', default: true },
        field: { name: T('Скачивать только по Wi‑Fi'), description: T('По мобильной сети загрузки ждут Wi‑Fi') },
        onChange: (v: any) => saveSettings({ wifiOnly: v === true || v === 'true' }),
      });
    }
    Lampa.SettingsApi.addParam({
      component: 'movixio',
      param: { name: 'mx_open_downloads', type: 'button' },
      field: {
        name: T('Загрузки'),
        description: !web ? T('Скачанные фильмы и сериалы')
          : desk ? T('Скачанные фильмы и сериалы. Загрузка идёт, пока вкладка открыта')
            : T('Скачанные фильмы и сериалы. Загрузка идёт, пока приложение открыто'),
      },
      onChange: () => openDownloads(),
    });
    if (!web) {
      Lampa.SettingsApi.addParam({
        component: 'movixio',
        param: { name: 'mx_app_menu', type: 'button' },
        field: {
          name: T('Меню приложения'),
          description: T('Плеер по умолчанию, резервная копия настроек, движок браузера') + (info ? ' · ' + T('версия {v}', { v: info.version }) : ''),
        },
        onChange: () => openAppMenu(),
      });
    }
  } catch (e) {
    try { console.warn('[movixio] settings', e); } catch (x) { /* no console */ }
  }
}

// ------------------------------------------------------------------ offline shell

/** Everything same-origin this start loaded: what the worker should keep for an offline start. */
function loadedUrls(): string[] {
  const own = location.origin + '/';
  const urls = [own];
  try {
    (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).forEach((e) => {
      if (e.name.indexOf(own) === 0) urls.push(e.name);
    });
  } catch (e) { /* no resource timing */ }
  document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach((el: any) => {
    const u = el.src || el.href;
    if (u && u.indexOf(own) === 0) urls.push(u);
  });
  return urls;
}

function registerWorker() {
  if (!AT_HOME || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  try {
    navigator.serviceWorker.register('/dl/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // the first start ran before the worker: hand it what was loaded, so the next start opens offline too
        if (reg.active) reg.active.postMessage({ type: 'mx-precache', urls: loadedUrls() });
      })
      .catch(() => { /* no /dl/ on this host */ });
  } catch (e) { /* blocked */ }
}

/** Started without the internet: the downloads instead of a start page that cannot load. Lampa may open its start page
 *  a moment after this runs, so it is checked a few times, until the user touches anything. */
function noNetwork(): boolean {
  return navigator.onLine === false || !getDl().online;
}

let serverDown = false; // the worker found the server out of reach at this start (a network that lets nothing through)

function offline(): boolean {
  return noNetwork() || serverDown;
}

/** The worker's word (dl-sw.js /__mxw/net), or the Android app's where the site has none (plain http, another Lampa): a
 *  network that is there but lets nothing through looks online here. */
function askWorker(): Promise<boolean> {
  const sw = navigator.serviceWorker;
  if (!(sw && sw.controller) && !W.MovixioNative) return Promise.resolve(false);
  return fetch('/__mxw/net', { cache: 'no-store' })
    .then((r) => r.json())
    .then((j) => !!(j && j.down))
    .catch(() => false); // an older worker: no such answer
}

/** The network came back: the worker asks the server again at once instead of at its next request. */
function tellWorker() {
  try {
    const sw = navigator.serviceWorker;
    if (sw && sw.controller) sw.controller.postMessage({ type: 'mx-recheck' });
  } catch (e) { /* no worker */ }
}

function offlineStart() {
  let touched = false;
  const mark = () => { touched = true; };
  ['touchstart', 'mousedown', 'keydown'].forEach((t) => window.addEventListener(t, mark, { once: true, capture: true }));
  let told = false;
  const show = () => {
    if (touched || downloadsOnTop() || !offline()) return;
    openDownloads('', true);
    if (!told) {
      told = true;
      noty(noNetwork() ? T('Нет подключения к интернету — открыты загрузки') : T('Сервер не отвечает — открыты загрузки'));
    }
  };
  const watch = (first: number) => [first, 1200, 3000, 6000].forEach((ms) => setTimeout(show, ms));
  window.addEventListener('online', tellWorker);
  if (noNetwork()) {
    watch(300);
    return;
  }
  askWorker().then((d) => {
    if (!d || touched) return;
    serverDown = true;
    watch(0);
  });
}

// ------------------------------------------------------------------ player

/** An app that can't turn the phone out of sight (lampa/stage.ts). */
function immersive(on: boolean) {
  const b = W.MovixioNative;
  if (b && typeof b.turn !== 'function' && typeof b.immersive === 'function') { try { b.immersive(on); } catch (e) { /* old app */ } }
}

function cardFor(data: any): any {
  if (data && data.card) return data.card;
  try { const a = Lampa.Activity.active(); return (a && (a.card || a.movie)) || null; } catch (e) { return null; }
}

/** A downloaded copy of this play item (same episode, same voice-over when known). */
function localCopy(data: any, card: any): DlItem | undefined {
  if (!data || !card || data.movixio_local) return undefined;
  const key = data.season && data.episode ? keyOf(card, data.season, data.episode) : keyOf(card);
  const it = getDl().items.find((x) => x.key === key && x.state === 'done' && !!x.file);
  if (!it) return undefined;
  // another voice of the same episode plays online; an unnamed one is taken as the same
  const voice = voiceName(data.voice_name || data.translate_voice).toLowerCase();
  if (voice && it.voice && voice !== voiceName(it.voice).toLowerCase()) return undefined;
  return it;
}

function useLocal(data: any, it: DlItem) {
  data.url = localUrl(it.file!);
  delete data.quality;
  delete data.abr; // abr.js may have wrapped the play first: its ⚡ copies are of the stream, not of this file
  delete data.hls_type;
  Object.assign(data, localMark(it));
  if (it.subtitles && it.subtitles.length && !(data.subtitles && data.subtitles.length)) {
    data.subtitles = it.subtitles.map((s) => ({ label: s.label || T('Субтитры'), url: localUrl(s.url) }));
  }
}

function hookPlayer() {
  const P = Lampa.Player;
  const play = P.play;
  P.play = function (data: any) {
    try {
      const card = cardFor(data);
      const it = localCopy(data, card);
      if (it) {
        useLocal(data, it);
        noty(T('Играет скачанная копия'));
      }
    } catch (e) { /* never block playback */ }
    return play.apply(this, arguments as any);
  };
  const playlist = P.playlist;
  P.playlist = function (list: any) {
    try {
      const card = cardFor(null);
      if (Array.isArray(list) && card) {
        list.forEach((x) => {
          const it = x && x !== null && typeof x === 'object' ? localCopy(x, card) : undefined;
          if (it) useLocal(x, it);
        });
      }
    } catch (e) { /* the list stays as it is */ }
    return playlist.apply(this, arguments as any);
  };
  P.listener.follow('start', () => immersive(true));
  P.listener.follow('destroy', () => immersive(false));
  hookVoice();
}

// ------------------------------------------------------------------ boot

export function initShell() {
  const desk = plain();
  body('mx-app', !desk);
  body('mx-phone', !desk && !isTv());
  body('mx-web', isWebDl());
  const tabs = !desk && !isTv() && initTabBar();
  addHead(desk);
  if (!tabs) addMenu(); // the tab bar has "Загрузки"
  settings(desk);
  registerWorker();
  hookPlayer();
  offlineStart();
  // the app's notifications open a screen: MovixioOpen('downloads')
  W.MovixioOpen = (what: string) => {
    if (what === 'downloads' && !downloadsOnTop()) openDownloads();
  };
  // the header icon and the settings follow the app's state
  subscribe(() => {
    const s = getDl().settings;
    try {
      if (Lampa.Storage.get('mx_dl_quality', 'ask') !== (s.quality || 'ask')) Lampa.Storage.set('mx_dl_quality', s.quality || 'ask', true);
      const w = s.wifiOnly ? 'true' : 'false';
      if (String(Lampa.Storage.get('mx_dl_wifi', 'true')) !== w) Lampa.Storage.set('mx_dl_wifi', w, true);
    } catch (e) { /* storage */ }
  });
}
