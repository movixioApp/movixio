// "Статистика для разработчиков": a panel over the video with what plays and how (see collect.ts). Lives beside the
// player's controls, so it works with ours and with Lampa's own panel; turned on in the player's settings popup or
// in Lampa's settings (Плеер), and stays on for the next films until it is turned off.

import { createRoot, type Root } from 'react-dom/client';
import { isTv } from '../dl/util';
import { AT_HOME } from '../home';
import { T } from '../i18n';
import { initInfoFix } from '../lampa/infofix';
import { hookHls } from './hls';
import { StatsPanel } from './Stats';

declare const Lampa: any;

const KEY = 'lampac_player_stats';

let root: Root | null = null;
let host: HTMLElement | null = null;
let play = 0;

export function statsOn(): boolean {
  try {
    const v = Lampa.Storage.get(KEY, false);
    return v === true || v === 'true';
  } catch (e) {
    return false;
  }
}

export function setStats(on: boolean) {
  try { Lampa.Storage.set(KEY, on); } catch (e) { /* storage gone */ }
  sync();
}

function playerElement(): HTMLElement | null {
  try {
    const r = Lampa.Player.render();
    return (r && (r[0] || r)) || null;
  } catch (e) {
    return document.querySelector('.player');
  }
}

function playerOpen(): boolean {
  try { return !!Lampa.Player.opened(); } catch (e) { return false; }
}

function unmount() {
  if (root) root.unmount();
  root = null;
  if (host && host.parentNode) host.parentNode.removeChild(host);
  host = null;
}

function sync() {
  const player = playerElement();
  if (!statsOn() || !playerOpen() || !player) {
    unmount();
    return;
  }
  if (!host) {
    host = document.createElement('div');
    host.className = 'lpx-stats-host';
    root = createRoot(host);
  }
  if (host.parentNode !== player) player.appendChild(host);
  // every play starts a fresh panel: its minute of history, stalls and probe belong to that film
  root!.render(<StatsPanel key={play} tv={isTv()} onClose={() => setStats(false)} />);
}

function settings() {
  if (!Lampa.SettingsApi) return;
  try {
    Lampa.SettingsApi.addParam({
      component: 'player',
      param: { name: KEY, type: 'trigger', default: false },
      field: {
        name: T('Статистика для разработчиков'),
        description: T('Поверх видео: поток и буфер, сегменты HLS, торрент (скорость, пиры, предзагрузка, кэш TorrServer), дорожки файла'),
      },
    });
  } catch (e) { /* settings api missing */ }
}

export function initStats() {
  // it points Lampa's info panel at our Lampac's /gst/probe: only on our server
  if (AT_HOME) try { initInfoFix(); } catch (e) { /* Lampa's panel stays as it was */ }
  try { hookHls(); } catch (e) { /* no segment stats */ }
  settings();
  Lampa.Player.listener.follow('start', () => {
    play++;
    // Lampa may load hls.js after the plugins: 'start' still comes before it makes the player's instance
    try { hookHls(); } catch (e) { /* no segment stats */ }
    // 'start' comes before the player opens (Player.play: send('start'), then toggle())
    setTimeout(sync, 0);
  });
  Lampa.Player.listener.follow('destroy', unmount);
  try {
    Lampa.Storage.listener.follow('change', (e: any) => { if (e && e.name === KEY) sync(); });
  } catch (e) { /* no storage events: the next play picks it up */ }
}
