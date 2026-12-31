// MovixioBot downloads and app shell. They run inside the app (window.MovixioNative), in the iPhone's home-screen
// app and in a computer's or a phone's browser (web/: the downloads go on in the page itself; a computer's tab keeps
// Lampa's own look, shell.ts). An iPhone's Safari only gets a menu item that tells how to add the app.

import css from './dl.css?inline';
import { AT_HOME } from '../home';
import { initGet } from './get';
import { hasNative, initNative } from './native';
import { initOnline } from './online';
import { registerPage } from './page';
import { askServer } from './server';
import { initShell } from './shell';
import { fileDownloads, initTorrents } from './torrent';
import { startWebEngine } from './web/engine';
import { appleMobile, offerInstall, pwaHead, webDownloads } from './web/pwa';

function addCss() {
  const style = document.createElement('style');
  style.id = 'mxd-css';
  style.textContent = css;
  document.head.appendChild(style);
}

function start() {
  if ((window as any).movixio_dl) return;
  (window as any).movixio_dl = true;
  addCss();
  initNative();
  registerPage();
  initOnline();
  initTorrents();
  initGet();
  initShell();
}

/** A server without the download service has no /dl/ (404). A page our service worker already runs counts as having
 *  it: its downloads are here, whatever the server says today, and an offline start must not wait for an answer. */
async function hasService(): Promise<boolean> {
  const asked = askServer();
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) return true;
  } catch (e) { /* no workers here */ }
  return (await asked) !== 'none';
}

/** No service, or a page that cannot keep files itself (plain http): a release's own file, saved by the browser. No
 *  library, nothing offline inside the site. */
function startFiles() {
  if (!fileDownloads() || (window as any).movixio_dl) return;
  (window as any).movixio_dl = true;
  (window as any).MovixioFiles = true; // the site's design shows its download button by this
  addCss();
  initTorrents();
  initGet();
}

export function initDownloads() {
  // the Android app takes a torrent's file itself, at any Lampa. In a browser they talk to our server (its /dl/ and the
  // iPhone app's files): on another Lampa the plugin is the player only there
  if ((window as any).movixio_dl || !(AT_HOME || hasNative())) return;
  if (AT_HOME) pwaHead();
  if (hasNative()) {
    void askServer();
    start();
    return;
  }
  hasService().then(async (yes) => {
    if (yes && webDownloads()) {
      if (await startWebEngine()) start();
    } else if (yes && appleMobile()) offerInstall();
    else startFiles();
  }).catch((e) => {
    try { console.error('[movixio web]', e); } catch (x) { /* no console */ }
  });
}
