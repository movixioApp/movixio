# Home-screen app (iPhone / iPad)

Served from Lampa's folder on the server as `/lampa-main/movixio/` (the player UI points Safari at them on Apple
devices: `src/dl/web/pwa.ts`):

- `manifest.webmanifest`: the name, start page and window of the app Safari's "На экран «Домой»" makes;
- `icon-180.png` (the home-screen icon), `icon-192.png`, `icon-512.png`: drawn by `make_icons.py` from the Movixio logo
  (`logo.png`);
- `wordmark.png` (the loading screen) and `mark.png` (the red "M": the TV header, the language chooser): also from
  `make_icons.py`. The Android app and the home-screen app get them from the start page `tools/abr/dl-sw.js` serves
  (`BRAND_CSS`); a browser's tab from `tools/movixio-brand`, which changes the copy of Lampa itself.

Deploy: copy these files to `<lampa-main>/movixio/` (Lampa's own updates never delete extra files there).
The downloads themselves: `src/dl/web/` (engine, IndexedDB) and `tools/abr/dl-sw.js` (serves them under `/__mxw/`).
