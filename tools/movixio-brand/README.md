# Movixio's look in a copy of Lampa

The client the server gives out is [Lampa](https://github.com/yumata/lampa). This folder changes a copy of it: the
name, the start screen, every icon, the colours under the pictures and the pictures themselves. The code around them
stays as it is.

```sh
node apply.mjs <lampa-main> [--strict]   # a clean copy of Lampa; a second run changes nothing
node widgets.mjs                         # the TV apps (LG, Samsung) and the sisi page of this repository
python make_png.py                       # files/ and tv/: favicons, launcher icons, the start picture
node sheet.mjs out.html                  # a page with the whole set, to look at
```

- `icons.mjs`: the icons. The rules: a 24×24 grid with the drawing between 3 and 21, one line of 1.9 with round ends,
  no fills; solid are only what plays (play, pause, next) and the star; the colour of the text around; red `#ff3b3b`
  only for «now / new / playing».
- `map.mjs`: which of Lampa's drawings gets which icon. Sprite symbols by their id, inline ones by a checksum of the
  drawing. `null` = left as it is.
- `start/`: the cover a viewer sees until the site is ready (`welcome.html`, `brand.css`) and its handler, `boot.js`:
  the cover opens when Movixio's look has drawn its first screen, not by a timer; a part that did not come is asked for
  again, then the viewer gets «Попробовать ещё раз». `window.MxBoot.wait()` says the look runs, `.ready()` opens the
  cover, `.plain()` says the look is not coming (a site without it, an old browser), so Lampa shows as it is.

`apply.mjs` also takes `dash.js` out of what Lampa loads at every start: only an MPEG-DASH film (`.mpd`) needs it, and it
is asked for with the first one.

`test/boot.mjs` walks the way in (a first visit, a slow or a broken network, a site without the look, phone, PC, TV) with
the local files over a running site:

```sh
PLAYWRIGHT=<…/node_modules/playwright> node test/boot.mjs <lampa-main after apply.mjs> [name] [--shots=<dir>]
```

The image build runs `apply.mjs --strict`. When a new version of Lampa brings a drawing `map.mjs` does not know, the
build stops and prints it: add a line to `map.mjs` (and an icon, if none fits).

The interface's own icons are the same glyphs: `tools/movixio-desk/src/icons.tsx`, `ICON`, `ROW_ICON` and `RAIL_ICON` in
`tools/movixio-ui/src/movixio-ui.js`.
