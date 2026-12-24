// The site as an iPhone / iPad app: Safari's "На экран «Домой»" makes it one (name, icon, its own window). There
// the downloads run in the page itself (web/engine.ts), as in other browsers; in Safari's tab they do not (its
// storage is not the app's, and Safari drops a site's data after a week without visits), so the tab offers the app.

import { T } from '../../i18n';

declare const Lampa: any;
declare const $: any;

const W = window as any;
const FILES = '/lampa-main/movixio/';

export function appleMobile(): boolean {
  try {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  } catch (e) {
    return false;
  }
}

function device(): string {
  try { return /iPhone|iPod/i.test(navigator.userAgent || '') ? 'iPhone' : 'iPad'; } catch (e) { return 'iPhone'; }
}

/** Opened from the home screen (its own window, no Safari around it). */
export function standalone(): boolean {
  try {
    if ((navigator as any).standalone === true) return true;
    return !!window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  } catch (e) {
    return false;
  }
}

function forced(): boolean {
  try { return localStorage.getItem('mx_web_dl') === '1'; } catch (e) { return false; }
}

/** Lampa on a TV (its apps for Tizen, webOS and the like): no downloads there. */
function tvPlatform(): boolean {
  try { return !!Lampa.Platform.tv(); } catch (e) { return false; }
}

/** Downloads in this browser: a computer's or an Android phone's browser, and on an iPhone or iPad the home-screen
 *  app (Safari's tab drops a site's data after a week without visits). Not in the apps: the Android app has its own,
 *  Lampa's apps play in a player that cannot read the page's files. A test switch: localStorage mx_web_dl = 1. */
export function webDownloads(): boolean {
  if (W.MovixioNative || W.AndroidJS) return false;
  if (!('serviceWorker' in navigator) || !('indexedDB' in window)) return false;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return false;
  if (forced()) return true;
  if (appleMobile()) return standalone();
  return !tvPlatform();
}

function link(rel: string, href: string) {
  let el = document.head.querySelector('link[rel="' + rel + '"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }
  if (el.getAttribute('href') !== href) el.setAttribute('href', href);
}

function meta(name: string, content: string) {
  let el = document.head.querySelector('meta[name="' + name + '"]') as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.name = name;
    document.head.appendChild(el);
  }
  if (el.content !== content) el.content = content;
}

/** The name, icon and window Safari gives the app when it is added to the home screen (read when it is added). */
export function pwaHead() {
  if (!appleMobile() || W.MovixioNative) return;
  link('manifest', FILES + 'manifest.webmanifest');
  link('apple-touch-icon', FILES + 'icon-180.png');
  meta('apple-mobile-web-app-capable', 'yes');
  meta('mobile-web-app-capable', 'yes');
  meta('apple-mobile-web-app-title', 'Movixio');
  meta('apple-mobile-web-app-status-bar-style', 'black');
}

const ICON_PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 7.5v7M9.2 11.8 12 14.6l2.8-2.8M10.5 18.5h3"/></svg>';

function installSteps(): string {
  const p = (t: string) => '<div style="margin:0 0 12px;font-size:15px;line-height:1.45">' + t + '</div>';
  return '<div style="padding:2px 0 6px">' +
    p(T('В приложении Movixio на экране «Домой» фильмы и сериалы можно скачивать и смотреть без интернета.')) +
    p(T('1. Нажмите «Поделиться» в Safari (квадрат со стрелкой; в новом Safari — в меню «•••»).')) +
    p(T('2. Выберите «На экран „Домой“» и нажмите «Добавить».')) +
    p(T('3. Откройте Movixio с экрана «Домой» и войдите в аккаунт: кнопка «Скачать» появится на странице фильма.')) +
    '</div>';
}

function showInstall() {
  try {
    const was = Lampa.Controller.enabled().name;
    Lampa.Modal.open({
      title: T('Скачивание на {device}', { device: device() }),
      html: $(installSteps()),
      size: 'medium',
      buttons: [{
        name: T('Понятно'),
        onSelect: () => {
          Lampa.Modal.close();
          Lampa.Controller.toggle(was || 'content');
        },
      }],
      onBack: () => {
        Lampa.Modal.close();
        Lampa.Controller.toggle(was || 'content');
      },
    });
  } catch (e) {
    try { Lampa.Noty.show(T('Добавьте сайт на экран «Домой»: «Поделиться» → «На экран „Домой“»')); } catch (x) { /* no UI */ }
  }
}

/** Safari's tab on an iPhone or iPad: how to get the app that downloads (a menu item, nothing pops up by itself). */
export function offerInstall() {
  if (!appleMobile() || standalone() || W.MovixioNative || W.AndroidJS) return;
  try {
    const item = Lampa.Menu.addButton(ICON_PHONE, T('Скачивание на {device}', { device: device() }), showInstall);
    if (item && item.attr) item.attr('data-mxd-install', ''); // the site's look finds it by this, in any language
  } catch (e) { /* older Lampa */ }
}
