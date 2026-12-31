// Lampac player UI: a React layer over Lampa's own player. Lampa keeps the engine (video, hls, tracks, quality,
// playlists, timecodes and every plugin hooked into them); this draws the controls. Loaded as a Lampa plugin.

import { Component, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import css from './styles.css?inline';
import { T } from './i18n';
import { attach, detach, notify, onStart, setLogo, wire } from './lampa/bridge';
import { initCast } from './lampa/cast';
import { initOpening } from './lampa/opening';
import { initAhead } from './lampa/ahead';
import { initBars } from './lampa/bars';
import { initHandover, isHanding } from './lampa/handover';
import { initStart, isOpening } from './lampa/start';
import { initNativeVideo } from './lampa/video';
import { initVoice } from './lampa/voice';
import { initDownloads } from './dl';
import { isTv } from './dl/util';
import { findLogo } from './lampa/logo';
import { initStats } from './stats';
import { App } from './ui/App';

declare const Lampa: any;

const W = window as any;
const SETTING = 'lampac_player_ui';

/** Mouse, touch and TV remotes (a remote moves a focus through Lampa's controller: ui/tv.ts). */
function eligible(): boolean {
  if (isTv()) return true;
  const mq = (q: string) => !!(window.matchMedia && window.matchMedia(q).matches);
  if (mq('(pointer: fine)')) return true;
  if (/(large screen)|googletv|google tv|android tv|mibox|mitv|smarttv|aft[a-z]/i.test(navigator.userAgent)) return false;
  return mq('(pointer: coarse)');
}

/** TV browsers this UI was never tried on (some are years old): Lampa's own panel there unless chosen in settings.
 *  Lampa knows an LG or a Samsung by its app only; in the TV's own browser the browser's name tells. */
function untriedTv(): boolean {
  if (/tizen|web0s|webos|netcast/i.test(navigator.userAgent)) return true;
  try { return !!Lampa.Platform.is(['tizen', 'webos', 'orsay', 'netcast', 'philips', 'apple_tv']); } catch (e) { return false; }
}

function enabled(): boolean {
  return eligible() && Lampa.Storage.get(SETTING, untriedTv() ? 'classic' : 'new') !== 'classic';
}

function playerElement(): HTMLElement | null {
  try {
    const r = Lampa.Player.render();
    return (r && (r[0] || r)) || null;
  } catch (e) {
    return document.querySelector('.player');
  }
}

let root: Root | null = null;
let host: HTMLElement | null = null;
let logoSeq = 0;
let session = 0;

/** A broken render must not leave a player without controls: Lampa's own panel comes back for this film. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    try { console.error('[player-ui]', error); } catch (e) { /* no console */ }
    const player = playerElement();
    if (player) player.classList.remove('lpx-on', 'lpx-controls', 'lpx-phone', 'lpx-casting');
    document.body.classList.remove('lpx-open');
    detach();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function mount(player: HTMLElement) {
  if (!host) {
    host = document.createElement('div');
    host.className = 'lpx-host';
    root = createRoot(host);
  }
  // every play starts from a fresh tree, so one that failed gets another chance
  // at once: the player's own first screen (lampa/opening.ts) goes away the moment this one is there
  flushSync(() => root!.render(<Guard key={++session}><App /></Guard>));
  if (host.parentNode !== player) player.appendChild(host);
}

function start(data: any) {
  const player = playerElement();
  if (!player) return;
  const url = String((data && data.url) || '');
  if (!enabled() || !data || data.iptv || data.tv || url.indexOf('youtube.com') >= 0) {
    player.classList.remove('lpx-on', 'lpx-controls', 'lpx-phone', 'lpx-casting');
    document.body.classList.remove('lpx-open');
    detach();
    return;
  }
  // the video goes on, only its source is another one: the controls stay as they are
  if (!(isHanding() && host && host.parentNode === player)) mount(player);
  player.classList.add('lpx-on');
  // Lampa's own hints ("hold OK for the menu") belong to its screens, not over this player
  document.body.classList.add('lpx-open');
  const card = attach(data, player);
  initCast();
  const seq = ++logoSeq;
  // a room's stream has no card: the logo the room has comes with it
  const given = String((data && data.logo) || '');
  setLogo(given);
  findLogo(card, (logo) => { if (seq === logoSeq) setLogo(logo || given); });
}

function stop() {
  if (isHanding()) return; // the same moment brings the next one
  const player = playerElement();
  if (player) player.classList.remove('lpx-on', 'lpx-controls', 'lpx-phone', 'lpx-casting');
  document.body.classList.remove('lpx-open');
  detach();
}

function settings() {
  if (!eligible() || !Lampa.SettingsApi) return;
  try {
    Lampa.SettingsApi.addParam({
      component: 'player',
      param: { name: SETTING, type: 'select', values: { new: T('Новый'), classic: T('Классический') }, default: untriedTv() ? 'classic' : 'new' },
      field: { name: T('Интерфейс плеера'), description: T('Новый — крупная шкала, меню звука и субтитров, пропуск заставки. Классический — панель Lampa') },
    });
  } catch (e) { /* settings api missing */ }
}

function boot() {
  if (W.lampac_player_ui) return;
  W.lampac_player_ui_on = enabled; // whether the next video gets this player: asked before it opens (Modules/AutoSearch)
  W.lampac_player_ui = true;
  const style = document.createElement('style');
  style.id = 'lpx-css';
  style.textContent = css;
  document.head.appendChild(style);
  // the app's own video engine works for Lampa's player whichever controls are on
  initVoice();
  try { initNativeVideo(); } catch (e) { try { console.error('[movixio]', e); } catch (x) { /* no console */ } }
  // developer statistics and Lampa's own playback info panel: with either controls
  try { initStats(); } catch (e) { try { console.error('[player-ui]', e); } catch (x) { /* no console */ } }
  wire();
  // a video opens at the person's second, and the player shows at the press: with either controls
  try { initStart(onStart); } catch (e) { try { console.error('[player-ui]', e); } catch (x) { /* no console */ } }
  try { initHandover(isOpening, () => notify(T('Не удалось переключить, играет прежнее видео'))); } catch (e) { try { console.error('[player-ui]', e); } catch (x) { /* no console */ } }
  try { initAhead(); } catch (e) { try { console.error('[player-ui]', e); } catch (x) { /* no console */ } }
  try { initBars(); } catch (e) { try { console.error('[player-ui]', e); } catch (x) { /* no console */ } }
  try { initOpening(); } catch (e) { try { console.error('[player-ui]', e); } catch (x) { /* no console */ } }
  settings();
  Lampa.Player.listener.follow('start', start);
  Lampa.Player.listener.follow('destroy', stop);
  try { initDownloads(); } catch (e) { try { console.error('[movixio]', e); } catch (x) { /* no console */ } }
}

if (typeof Lampa !== 'undefined') {
  if (W.appready) boot();
  else Lampa.Listener.follow('app', (e: any) => { if (e.type === 'ready') boot(); });
}
