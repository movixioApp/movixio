# Languages of Movixio

The interface is written in Russian, and the Russian text is the key: `T('Смотреть')` gives «Watch» to an English viewer.
Our own tables are `en.json`, `uk.json` and `be.json`; Russian needs none. In Lampa's other languages a text is Lampa's
own word where it means the same (`words.json`), else the English one. `lampa.json` replaces the words of Lampa's own
tables that read wrong. The runtime is `i18n.js` (`window.MxT`; its head comment lists the calls): it goes into the start
page before every other script, and into player-ui for somebody else's Lampa. `tools/movixio-ui/build.mjs` writes the
tables to `dist/movixio-ui/lang/`, a page loads only its own language.

Which language a new viewer gets: a TV asks, everything else takes the browser's (`tools/movixio-brand/start/boot.js`).
Later it is «Настройки → Оформление и язык».

A new or changed text:

1. Write it in Russian inside `T()`; two meanings of one word get a note: `T('Обычная##скорость')`. Plurals: `Tn()`.
2. `node tools/i18n/check.mjs --missing en` prints what has no translation, with its places in the code.
3. Add the lines to all three tables, `node tools/i18n/check.mjs --tidy` sorts them and drops the unused ones.
4. `node tools/i18n/check.mjs` and `node tools/i18n/test.mjs` (both run in the public repository's CI), then build
   movixio-ui.

The check needs the parser that comes with player-ui: `npm ci` in `tools/player-ui` once.
