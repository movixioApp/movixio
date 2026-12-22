// MovixioBot downloads and app shell. They run inside the app (window.MovixioNative), in the iPhone's home-screen
// app and in a computer's or a phone's browser (web/: the downloads go on in the page itself; a computer's tab keeps
// Lampa's own look, shell.ts). An iPhone's Safari only gets a menu item that tells how to add the app.

import css from './dl.css?inline';
import { AT_HOME } from '../home';
import { hasNative, initNative } from './native';
import { initOnline } from './online';
import { registerPage } from './page';
import { initShell } from './shell';
import { initTorrents } from './torrent';
import { startWebEngine } from './web/engine';
import { offerInstall, pwaHead, webDownloads } from './web/pwa';

function start() {
  if ((window as any).movixio_dl) return;
  (window as any).movixio_dl = true;
  const style = document.createElement('style');
  style.id = 'mxd-css';
  style.textContent = css;
  document.head.appendChild(style);
  initNative();
  registerPage();
  initOnline();
  initTorrents();
  initShell();
}

/** A server without the download service has no /dl/ (404): no download buttons there. A page our service worker
 *  already runs, or one that cannot reach the server (an offline start), counts as having it. */
async function hasService(): Promise<boolean> {
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) return true;
    const r = await fetch('/dl/sw.js', { method: 'HEAD', cache: 'no-store' });
    return r.status !== 404;
  } catch (e) {
    return true;
  }
}

export function initDownloads() {
  // they talk to our server (its /dl/ and the iPhone app's files): on another Lampa the plugin is the player only
  if ((window as any).movixio_dl || !AT_HOME) return;
  pwaHead();
  if (hasNative()) {
    start();
    return;
  }
  hasService().then(async (yes) => {
    if (!yes) return;
    if (!webDownloads()) offerInstall();
    else if (await startWebEngine()) start();
  }).catch((e) => {
    try { console.error('[movixio web]', e); } catch (x) { /* no console */ }
  });
}
