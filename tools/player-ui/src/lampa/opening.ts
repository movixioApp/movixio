// The player's own first screen, before Lampa's player is there. A torrent takes seconds to answer (the server makes its
// stream, a cold one is read ahead), and all that time Lampa showed its «loading» window over the title's page. Now the
// press opens the player at once: the title's picture, its name and a ring, the same as the player shows until its first
// frame, so nothing blinks when Lampa's player takes over. «Назад» cancels.
//
// Lampa's own reading ahead of a torrent (Loading with { media }) goes under it too.
//
// window.lampac_opening: show({ data | card, title?, info?, text?, back? }), text(s), hide(), on().

import { T } from '../i18n';
import { isTv } from '../dl/util';
import { cardOf, posterOf, titleOf } from './bridge';
import { findLogo } from './logo';

declare const Lampa: any;

const W = window as any;
const CONTROLLER = 'mx_opening';
const FOREVER = 240000;

interface Opts {
  data?: any;
  card?: any;
  title?: string;
  info?: string;
  text?: string;
  back?: (() => void) | null;
}

let el: HTMLElement | null = null;
let back: (() => void) | null = null;
let from = '';
let timer = 0;
let seq = 0;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));

function controller() {
  const C = Lampa.Controller;
  C.add(CONTROLLER, { invisible: true, toggle() { C.clear(); }, back: cancel });
  try {
    const now = C.enabled().name;
    if (now !== CONTROLLER) { from = from || now; C.toggle(CONTROLLER); }
  } catch (e) { C.toggle(CONTROLLER); }
}

function build(): HTMLElement {
  const n = document.createElement('div');
  const phone = Math.min(window.innerWidth, window.innerHeight) <= 540;
  const tv = isTv();
  n.className = 'lpx lpx--visible lpx-opening' + (phone ? ' lpx--phone lpx--touch' : '') + (tv ? ' lpx--tv' : '');
  n.setAttribute('role', 'status');
  const x_ = '<button type="button" class="lpx-btn lpx-opening__close" tabindex="-1" aria-label="' + esc(T('Закрыть')) + '">' +
    '<svg class="lpx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg></button>';
  // where the player has them: the phone's top row, or the corner and the middle
  n.innerHTML = '<div class="lpx-art is-on"></div><div class="lpx-shade"></div>' +
    (phone
      ? '<div class="lpx-top lpx-top--phone"><div class="lpx-group">' + x_ + '</div><div class="lpx-title"></div><div class="lpx-group lpx-group--end"></div></div>'
      : '<div class="lpx-top"><div class="lpx-title"></div></div>' + x_.replace('lpx-opening__close', 'lpx-opening__close lpx-close')) +
    '<div class="lpx-loader"><svg class="lpx-spinner" viewBox="0 0 48 48" aria-hidden="true"><circle class="lpx-spinner__track" cx="24" cy="24" r="20"/><circle class="lpx-spinner__arc" cx="24" cy="24" r="20"/></svg></div>' +
    '<div class="lpx-opening__text"></div>';
  const x = n.querySelector('.lpx-opening__close') as HTMLElement;
  if (tv) x.style.display = 'none';
  x.addEventListener('click', (e) => { e.stopPropagation(); cancel(); });
  return n;
}

function show(o: Opts) {
  const data = o.data || { card: o.card, title: o.title };
  const card = o.card || cardOf(data);
  const tt = titleOf(card && !data.card ? { ...data, card } : data);
  back = o.back || null;
  if (!el) {
    el = build();
    document.body.appendChild(el);
  }
  const id = ++seq;
  const title = el.querySelector('.lpx-title') as HTMLElement;
  const name = o.title || tt.title;
  const info = o.info || tt.info;
  const key = name + '|' + info;
  if (el.getAttribute('data-key') !== key) {
    el.setAttribute('data-key', key);
    const draw = (logo: string) => {
      title.innerHTML = (logo ? '<img class="lpx-title__logo" alt="' + esc(name) + '" src="' + esc(logo) + '">' : '<div class="lpx-title__text">' + esc(name) + '</div>') +
        (info ? '<div class="lpx-title__info">' + esc(info) + '</div>' : '');
    };
    draw('');
    if (!el.classList.contains('lpx--phone')) findLogo(card, (logo) => { if (logo && el && id === seq) draw(logo); });
    const art = posterOf(card);
    (el.querySelector('.lpx-art') as HTMLElement).style.backgroundImage = art ? 'url("' + art.replace(/"/g, '%22') + '")' : '';
  }
  text(o.text || '');
  controller();
  clearTimeout(timer);
  timer = window.setTimeout(cancel, FOREVER);
}

function text(s: string) {
  if (el) (el.querySelector('.lpx-opening__text') as HTMLElement).textContent = s;
}

/** stay: the controller is somebody else's already (Lampa's player, a window with a question). */
function hide(stay?: boolean) {
  if (!el) return;
  clearTimeout(timer);
  const n = el;
  const gone = () => { if (n.parentNode) n.parentNode.removeChild(n); };
  // the player draws the same screen: this one goes when that one is on the glass, no page in between
  if (stay) requestAnimationFrame(() => requestAnimationFrame(gone));
  else gone();
  el = null;
  back = null;
  const to = from;
  from = '';
  if (stay) return;
  try { if (Lampa.Controller.enabled().name === CONTROLLER) Lampa.Controller.toggle(to && to !== CONTROLLER ? to : 'content'); } catch (e) { /* no controller */ }
}

function cancel() {
  const fn = back;
  hide();
  if (fn) try { fn(); } catch (e) { console.warn('[player-ui]', e); }
  // who pressed a file for the person closes the list of files under this screen (movixio-ui watch.js, AutoSearch)
  window.dispatchEvent(new Event('mx-opening-cancel'));
}

/** Lampa reads the beginning of a torrent before its player opens (Loading with { media }): under the same screen, the
 *  numbers of its window become one line. */
function coverPreload() {
  const L = Lampa.Loading;
  if (!L || !L.start || !L.stop || !L.setProgress) return;
  const { start, stop, setProgress, setText } = L;
  let on = false;
  L.start = function (stopIt: () => void, s: string, o: any) {
    on = !!(o && o.media);
    if (!on) return start.apply(this, arguments);
    show({ data: o.media, text: s || T('Подключаемся к раздаче…'), back: stopIt });
  };
  L.stop = function () {
    if (!on) return stop.apply(this, arguments);
    on = false;
    // the player follows at once and takes this screen away (or gst.js puts its own words on it); nothing: it goes
    const id = seq;
    setTimeout(() => { if (id === seq) hide(); }, 500);
  };
  L.setProgress = function (p: number, d: any) {
    if (!on) return setProgress.apply(this, arguments);
    const speed = d && typeof d === 'object' && parseFloat(d.speed) > 0 ? ' · ' + d.speed : '';
    text(T('Загружаем начало… {n} %', { n: Math.round(p) || 0 }) + speed);
  };
  if (setText) L.setText = function (s: string) { return on ? text(s) : setText.apply(this, arguments); };
}

export function initOpening() {
  W.lampac_opening = { show, text, hide: () => hide(), on: () => !!el };
  Lampa.Player.listener.follow('start', () => hide(true));
  Lampa.Player.listener.follow('external', () => hide());
  coverPreload();
}
