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
- `start/`: the start screen (the same as in the Android and home-screen apps).

The image build runs `apply.mjs --strict`. When a new version of Lampa brings a drawing `map.mjs` does not know, the
build stops and prints it: add a line to `map.mjs` (and an icon, if none fits).

The interface's own icons are the same glyphs: `tools/movixio-desk/src/icons.tsx`, `ICON`, `ROW_ICON` and `RAIL_ICON` in
`tools/movixio-ui/src/movixio-ui.js`.
