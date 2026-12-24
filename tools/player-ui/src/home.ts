// Where this plugin runs. It is a Lampa plugin anyone can add by its URL (Расширения), so the page may be our own
// Movixio server or any other Lampa (lampa.mx, someone else's Lampac). The player, the app's own video engine,
// Chromecast and the statistics work everywhere; what needs our server (downloads and the iPhone's home-screen app,
// Lampac's /gst/ track probe) runs only at home.

const OWN = /(^|\.)movixio\.ru$/i;

/** The origin this script came from ('' when it is not a plain http(s) file: an inline or blob copy). */
function scriptOrigin(): string {
  try {
    const s = document.currentScript as HTMLScriptElement | null;
    if (!s || !s.src) return '';
    const u = new URL(s.src, location.href);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : '';
  } catch (e) {
    return '';
  }
}

/** The server this plugin came from. Read once, while the script runs (document.currentScript is gone afterwards). */
export const FROM: string = scriptOrigin();

/** The page is our server: one of its domains, a local copy, or the very server that served this plugin. */
export const AT_HOME: boolean = (() => {
  const h = location.hostname;
  if (OWN.test(h) || h === 'localhost' || h === '127.0.0.1') return true;
  return !!FROM && FROM === location.origin;
})();
