// Where this plugin runs. It is a Lampa plugin anyone can add by its URL (Расширения), so the page may be our own
// Movixio server or any other Lampa (lampa.mx, someone else's Lampac). The player, the app's own video engine,
// Chromecast and the statistics work everywhere, and so do the downloads in the Android app, which takes the files itself;
// what needs our server (downloads in a browser, the iPhone's home-screen app, Lampac's /gst/ track probe) runs only at
// home. The app Movixio Плеер brings its own copy of this file to a Lampa that has none (/__mx/ui/, answered by the app).

const OWN = /(^|\.)movixio\.ru$/i;

/** Where this script came from (null when it is not a plain http(s) file: an inline or blob copy). Read once, while it
 *  runs (document.currentScript is gone afterwards). */
const SCRIPT: URL | null = (() => {
  try {
    const s = document.currentScript as HTMLScriptElement | null;
    if (!s || !s.src) return null;
    const u = new URL(s.src, location.href);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch (e) {
    return null;
  }
})();

/** The app's own copy: its address is the page's, but the page's server knows nothing of it. */
const IN_APP: boolean = !!SCRIPT && SCRIPT.pathname.indexOf('/__mx/') === 0;

/** The server this plugin came from. */
export const FROM: string = SCRIPT ? SCRIPT.origin : '';

/** Where its translations are. */
export const LANG: string = FROM && FROM + (IN_APP ? '/__mx/ui/' : '/lampa-main/plugins/movixio-ui/lang/');

/** The page is our server: one of its domains, a local copy, or the very server that served this plugin. */
export const AT_HOME: boolean = (() => {
  const h = location.hostname;
  if (OWN.test(h) || h === 'localhost' || h === '127.0.0.1') return true;
  return !!FROM && !IN_APP && FROM === location.origin;
})();
