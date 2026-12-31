# movixio-ui

The Movixio look (variant 1 of the design canvas) laid over Lampa's own screens: colours, Onest and Unbounded,
the header with the wordmark, rows, cards, the card page, search, settings and the tab bar. The main page gets a
hero of new releases, sections under the header, «Топ-10 за неделю» (a Lampa row) and «Подборки».
The player stays player-ui; this plugin only gives it the red accent.

It runs on phones, tablets, TVs and computers. What a device is, `lampainit.js` decides once, before Lampa starts:
`window.MxDevice = { kind: 'tv' | 'phone' | 'tablet' | 'pc', touch, auto, can }` (an iPad asks for a computer's site, a TV
box may call itself a phone: its comment has the rules). A viewer may choose another one, «Тип устройства» in
«Оформление и язык» (`localStorage.mx_device`; `auto` is what the device is by itself, `can` what it may be). The page
starts anew with a question whether to keep it, and without an answer goes back: a look that shows nothing on this screen
cannot lock anybody out. Without MxDevice (a foreign Lampa, an older file in the browser's cache) the
look goes by the user agent and leaves a tablet to Lampa (`window.__movixio_ui` ends in ` off`).

A TV (Lampa's `Platform.tv()`, body class `mxu-tv`, `src/tv.css`) gets the TV canvas. Sizes are in units of the
1920×1080 canvas, the smaller side deciding (`--u`), so a window of other proportions (16:10, 4:3, a browser's) gets
the whole page; rows born in a window wider than 16:9 draw as many cards as it holds (Lampa's line draws 7).
There is no head bar: its places went into the rail, and the clock (time, and the date over the hero) sits top
right. Lampa's «head» controller is ours on a TV and hands every «go up to the head» over to the page (the hero on
the main page, else the controller that was on). The rail is Lampa's menu, always on (`menu_always`, switched on
once), 192 wide: the mark on top, the canvas's sections («Поиск», Главная, Фильмы, Сериалы, Мультфильмы, Моё,
Настройки; the one on screen marked), and the profile at the bottom (UserAccount's login or Lampa's profile).
Open, it has no slab of its own: the page steps aside 328 and sinks into the dark on the left (one gradient sheet; the
hero stays and stops turning), the mark turns into the wordmark in its place (one logo), the names come out from behind
their pictures one after another and one soft light glides between the lines. It has
«Смотреть вместе» (the WatchTogether head button) and «Все разделы» (Lampa's other sections and the notices, as a
list); → or Назад closes it back to where the remote was. One focus at a time (a white plate for a button, a white ring for a card).
From a card to its page and back is one movement (`src/tvopen.js`, `window.MxOpen`): a sheet of ours lies between the two
pages while Lampa builds its own, the rows sink, the picture and the name go from the panel's places to the page's, and
the page's lines, buttons and rows come up one after another when it is whole; «Back» is the same way in reverse. Only
for the remote's OK on a card and its «Back», not in Lampa's light mode or with reduced motion; anything else is Lampa's
own. The page keeps the picture and the line breaks of the name the panel had (`MxOpen.pictured`, `size`, `panel`).
The panel's picture comes up over the rows dot on dot and grows from there: it is on the screen once, nothing goes dark
between the two pages. The row under the tabs waits up to 0.7 s for its pictures and comes with them on it (`row`).
A plugin may put its button before «Смотреть» and hand itself the remote, at each return to the page too: the button
stands after ours, the remote stays where a person left it (`plugButtons`, `mainFirst`, `ftLast`).
From the search it is one movement too. Lampa throws the search away before it opens anything, and the page under it was
seen for a moment. On a TV the search dissolves into the title's picture first, and only then the card hears of its OK
(`seek`). Everywhere else, and for a person or «Ещё», a copy of the search dissolves over what is opened (`back.js`,
`dissolve`). «Back» shows that copy while Lampa builds the search anew under it (`toSearch`). A copy in the page must not
be found by Lampa: it puts its keyboard and the line one types in into every `.simple-keyboard` (`MxBack.mask`).
A catalogue has no panel: there the list goes as a whole, and the picture is asked for once the remote has rested on a
card for 0.3 s (`ahead.js`), so it is there at OK.
A TV left alone shows pictures of the page's titles with the clock, after twenty minutes the clock alone on black
(`src/tvrest.js`, `window.MxRest`, the kind «Movixio» in Lampa's list of screensavers). Lampa's default there was a film
in full HD: on a 2 GB box it took most of the processor and the last of the memory for hours, and the app did not answer
the next key. Who has chosen another kind keeps it; its film is let go when it ends.
The title page is the canvas's «Карточка»: the backdrop 1422×800 top right under two gradients (in full
HD where the box has the room) and Lampa's own lines in the canvas's look — «2026 · США, Испания», the title
(one line from 72 down to 56, a longer one two lines from 56 down to 44), the slogan, the TMDB / IMDb / КП ratings,
age, status and quality as chips, «1 ч 42 мин · Приключения · Мультфильм» («5 сезонов · 62 серии · … · серии по 56
мин» for a series) — then three lines of the text (two under a two-line title), Lampa's buttons as pills (▶ «Смотреть» or «Продолжить · …», «Трейлер» taken out of
the sources, «В Моё», round «Смотреть вместе» and «…») and a line under them (the next episode, the original title).
Below: the tabs «Серии / Похожие / Актёры и создатели / Подробно» (`mxu_ftabs`; the focus picks a tab), under «Серии» the
seasons in a line of their own (`ft.own`: more than one; the same controller, `ft.inSeasons`; the focus shows a season's
episodes, OK goes down to them) and the rows of the chosen tab (`mxu_frow`, ↑ ↓ between them):
episodes 352×198 (still, length, «Новая», the watched bar from Lampa's timeline); «Похожие» as «Коллекция» (the
film's series by year, «Этот фильм» marked), «Рекомендации» and «Похожие», each poster with its TMDB rating; «Актёры и
создатели» as «Создатели» first (creator, director, writers, composer, cinematographer, producer — the roles of one
person joined) and «Актёры», OK opening the person's page (what else they made); or «Подробно»: the poster, the slogan,
the whole text and who made it (director or creators, writers, composer, cinematographer), the big TMDB rating with
its bar and the vote count, IMDb / КП, up to six facts (premiere or first/next episode, length, budget, box office,
original language, countries) and the studios' or networks' logos in white (a logo with no transparent corners is
shown as its name instead).
Lampa's blocks under its buttons stay off screen and its scroll mask is off: the page stands still, the row glides
(a transform), and a row lower down lifts the page — never half way: past the tabs the page slides up whole, the
backdrop with it, and the tabs stay at the top with the title above them (a streaming app's sticky tab bar). On a TV
the mouse wheel walks the same buttons → tabs → rows (Lampa's own wheel would step into its hidden blocks; a
computer's wheel, below). An 18+ title shows no
other titles or people. OK on an episode plays it from the
remembered release (`mx_watch.episode`) or opens Lampa's sources for its season; back from them, from a title or
an actor the remote is on the row again.
The main page opens on the hero (`mxu_hero` controller): new releases (cached 30 days, refreshed hourly) one at a
time over a full-screen backdrop with kind · year · genres · country, rating and age chips, the description and
«Смотреть» (or «Продолжить · …»), «Трейлер», «Моё», «Смотреть вместе»; → past the last button turns to the next
title, it turns by itself after 9 s without a key, ↓ goes to the rows, ← to the rail.
Pages of rows (main, category) get the focused card's panel on top (title, year · genres · age · rating, the
description, its backdrop on the right), «Топ-10» numerals and wide 16:9 «Продолжить просмотр» cards (episode, time
left, a bar). Pictures are sized for the screen: posters w500 (Lampa's «poster_size» set from w300 once, flag
`mxu_tv_posters`), the panel's backdrop w1280, the hero's in full HD (w1280 on a box with < 2 GB, by
`navigator.deviceMemory`); the server's image proxies pass TMDB's files through unchanged. Settings are two sides right of the rail: the sections stay on the left (the shown one's name and
line, the sections in the canvas's groups and names), the section the remote stays on is shown on the right as cards
with switches; → / OK goes in, ← / Назад comes back, Назад again closes them. Lampa's «settings» controller is ours
on a TV (its folder list stays off screen, a section is Lampa's own component); «Плеер» shows player-ui's
«Интерфейс плеера» as two cards; pickers are titled with their param.
Search puts the query and the keyboard on the left (they stand still while the results are walked), the
source tabs and the result rows on the right; → from a keyboard row's last key goes to the tabs, ← from the first
tab back. The keyboard is Lampa's with rows of ours (`tvKeys`): the alphabet, seven keys in a row, the same last row
for every language; the rows share one height, so nothing under them moves when they change. With nothing typed and no
results kept, the right side has what people watch now (`searchSeed` puts it where Lampa keeps a source's last
results). No blur and no hero, so remote navigation stays Lampa's.

A series opens where one goes on (`ftFirstSeason`: `MxWatchCore.nextEpisode`, the remote on that episode; all of it seen:
the episode watched last), with nothing watched on its first season; after the player closes the page moves on by itself
(`ftPlayed`). «Back» on a TV goes up before it goes out: from the tabs, seasons and rows to the page's buttons, from the
rows of the main page to its big picture (`home` in `src/tvrows.js`). The app sends one press as one `popstate`; whatever
Lampa did with it, `src/tvopen.js` does not take the same one again. A held ← stops at the first card, season or episode
(`HELD_MS`), the menu opens with a press of its own.

Older TVs. A TV's browser is as old as the TV: LG webOS 4 is Chrome 53, Samsung 2018 is 56, webOS 5 is 68, Samsung
2021 is 76. The look runs from Chrome 49 on, the first with CSS variables (LG and Samsung from 2018); a browser without
them keeps Lampa's own look, with `src/old.css` for the settings and the search. So a rule for a TV needs a value those
know: no `inset`, no `gap` in a flex row (margins), `min()`, `max()` and `clamp()` only inside `@supports`, a
`:focus-visible` or `:is()` rule on its own (a selector a browser does not know drops the whole rule). The build stops at
what they cannot read («older TVs do not know: …»). Remotes: «Назад» is 461 on LG and 10009 on Samsung (Lampa
knows both; our code reads key codes on a computer only). A weak TV (LG before webOS 23, Samsung before Tizen 7, a box with under
2 GB or 2 cores) gets the light look, `body.mxu-lite` at the end of `tv.css`: no wide shadows, no whole-screen fades,
smaller pictures, the hero turned by the remote only; «Облегчённый вид» in the interface's settings (`mxu_lite`) says it
by hand.

«Продолжить» (`src/watch-core.js` pure logic + `src/watch.js`): every device the plugin runs on remembers which
torrent and file a card was started from (Lampa's `torrent` / `torrent_file` events, then the player's `start`);
the record (hash, link, release title, the file list with timeline hashes — never a position) is kept in
localStorage `mx_watch` and on the server as row `mxw` of TimeCode's table, so another device continues it. On a TV
the card page then shows one button first — «Продолжить · 1 сезон, 3 серия / осталось 40 мин · LostFilm · 1080p»,
or the next episode once one is watched — plus «Другие источники» (Lampa's own window of sources; it is there on every title at once, «Источники» on a phone). One press
(there, on a card of «Продолжить просмотр», on the first screen) opens the player at once with its own first screen and
plays from the saved second (`mx_watch.go` → `window.lampac_resume`, Modules/Sync/TimeCode/plugin.js), no page on the
way; a title with nothing remembered goes to auto-search. A device with no link of the file yet takes Lampa's own
`Torrent.start` and presses the remembered file in the list, so any TorrServer works. A dead .torrent link is retried once by the info hash; a
release the tracker updated (new hash) is matched by season + episode; an error or «Назад» ends it. Hold OK for
«Забыть выбор раздачи». Opening a title's page never starts the player by itself (`window.lampac_resume_auto`,
Modules/Sync/TimeCode/plugin.js — deploy the two together). A release or a voice changed in the player, or the next
episode, moves the memory too.

A phone (Lampa's `true--mobile`, not a TV) gets the canvas's phone screens (`src/phone.css`, body class
`mxu-phone`): the tab bar (its own, or player-ui's where player-ui runs its app shell), «Ещё» = Lampa's settings
with the canvas's root (profile, Lampa's other sections, the folders in groups), folders as cards with switches,
pickers as bottom sheets, search with «Недавние», chips on the card page, and a hero on textless posters.

A phone's pages change by the browser's own View Transitions (`src/move.js`, `window.MxMove`): the page one goes to
slides over the old one, header and all, «Назад» is the same in reverse, the pages of the tab bar take each other's place
at once. The old screen stays, as a picture, until the new page stands, so nothing is seen half drawn or one through
another. Lampa's `Activity.push`, `backward` and `call` are wrapped (its history listener runs before any of ours), and a
result of the search is pressed inside the change: Lampa answers a click 20 ms late, and the main page showed through.
A tab whose page is open under others brings that page back as it was left (`tabBack`, for player-ui's bar
`window.MxTabs`): Lampa built it anew on top of them. Where the browser itself moves the pages after the finger
(`hasUAVisualTransition`), a copy of the search stands over the new one until that is whole (`back.js`, `uncover`).
A browser without them (Safari before 18, a WebView before 111) keeps `tvopen.js` and `back.js`.

A title's page takes on the colours of its picture (`src/air.js`, `window.MxAir`; «Цвет фильма» in the interface settings:
vivid by default, medium, soft, off). It is one still canvas of 96×54, blurred by hand and stretched over the page. A
computer and a phone have it under the page and the picture melts into it by masks; a TV has it over the page's black
gradients, since its graphics chip has no strength for masks, and only when the picture has come to its place.
The first screen of a title (`ghostTitle`) has the page's own measures and its real buttons: one pressed before the page
is whole is carried out when it is (`ghostPress`). The search opens on its genres without the keyboard (`searchQuiet`): the
field, or the tab once more, brings it. «Серии»: the first season's episodes are asked for together with the page, plates
stand in their place, another season steps in for the old one (`peLoad`).

A tablet gets the phone's screens laid out for a large window (`src/tablet.css`, `mxu-phone mxu-tablet`), upright and
lying: the tab bar is a pill in the middle, the sections stand in the header, the hero and the title page have a wide
picture with the words over it (lying: on the left), five to eight posters in a row, settings as a column, sheets and
Lampa's windows in the middle of the screen. The class goes by the window, not by the device: more than 600 px both ways.
Half of a shared screen is a phone's look, and a page changes with the window.

A computer (a desktop browser: no phone or tablet in the user agent, not Lampa's `true--mobile`; body classes
`mxu-tv mxu-pc`, `src/pc.css` over `tv.css`) gets the TV screens made for a mouse and a keyboard. `--u` is smaller
than a TV's — the window's width over 2560 (its height over 1300), 0.6 to 0.92 px (under 0.6 only where the
1920×1080 canvas would not fit) — so a window holds more of the rows; text keeps a floor. The rail has no TV margin
(144 wide) and opens under the pointer after a moment's rest (`mxu-rail-peek`), over the page, search and settings
(Lampa hides its `.wrap` under search; here it stays, the page in it hidden); a section chosen folds it, search or
settings closing first. What the pointer is on lights up (a card a white ring, and the panel tells about it; a
button a lighter plate); the remote's white plate (`.focus`) and the key hints («Enter», «Esc») show only while the
keys are in use (`mxu-kbd`), so the mouse never sees two. Lampa's «mouse» navigation (a browser's default) makes a
click its OK and a right click the card's menu (added where it is off). The wheel walks the rows one per notch (↑
from the first row: the hero), a sideways swipe or Shift + wheel slides a row, and search scrolls. A row under the
pointer gets ‹ › arrows that page it by the cards that fit, less one (Lampa draws a TV row's cards as the remote
walks right, so the cards a page needs are drawn first; a row that ends on screen gets none). A title page scrolls as
a web page: a notch slides it to its next block (the tabs, a row), as far as the chosen tab's last row whole over the
bottom edge (a page that fits stays still), the words above stay bright, and past the tabs they stay at the top under
the title; the keys still go row by row. «Назад» is a pill top left, over the page and that band (Esc, the browser's
Back and a mouse's back button do the same: Lampa's history). A series' seasons are a strip of their own after the
tabs: the tabs stay put, the seasons that do not fit go past a faded edge with ‹ ›, the chosen one is glided into
view and is the white pill; a series opens on the same season as on a TV. The tabs, seasons and rows take clicks; the
window resized keeps the page where it was.
The hero gets ‹ dots › (a click turns it; the pointer on its buttons holds it). «/» opens search and
its field takes the keys at once (one column: «Недавние» and the genres, then the sources and the results). No
clock. Lampa's page is in quirks mode, where a bare `:hover` matches links only: hover rules name their element.

The scrolling is Lampa's own (`pcNotch`): a notch is one step of what is under the pointer, at most one in 200 ms,
however far the wheel was turned: the page's next row or block, a list's step in a window. It slides there by the
list's own transition (0.3 s, `ease`); a finger moves it directly. On the right half of the screen the wheel goes along
the row under the pointer, card by card (Lampa's rule), unless the whole row is in view. No `backdrop-filter` inside a poster, whatever the look: a page holds hundreds of them, and each
blur is worked out at every frame (the rating's plate alone took over half of an RX 6700 XT at 3440×1300, 180 Hz).

A computer's own look (the canvas «Movixio — концепт для ПК»; on by default, Lampa's interface settings: «Новый вид
для ПК» off brings the rail look above back). Body class `mxu-desk` over `mxu-tv mxu-pc`; `src/desk.css` lays out
Lampa's pages: no rail (it is a drawer for the keys only), the pages under a 72 px top bar, posters with their names,
the Top-10's big numbers, wide cards two posters wide, the settings a glass window over the dimmed page. The top bar,
the main page's hero and a poster's preview are drawn by `dist/movixio-ui/desk.js`, a React 19 + Motion bundle built
from `tools/movixio-desk` (`npm run build` there writes it here); `movixio-ui.js` loads it and talks to it through
`window.mxu_desk` (the page, the hero's titles, the poster under the pointer, play/book/open, the glide of the page).
The wheel takes the page to its next row; no preview pops up until the mouse
itself moves; the keys walk rows ↔ hero ↔ top bar (controllers `mvx_hero`, `mvx_top`); Esc in search's field closes
search (any computer). Options in the interface settings: «Стекло в панелях» (glass or plain plates: body
`mvx-noglass`), «Анимации» (full, soft, none: `mvx-motion-soft`/`-off`; the system's reduced motion is honoured),
«Превью при наведении» (at once, 0.3 s, 0.7 s, off). CSS names: `mvx-` (`mxd-` is player-ui's downloads).
If the bundle fails to load, the rail look comes back by itself.

Loading (`src/skeleton.js` + `skeleton.css`, `src/ahead.js`): nowhere does a wheel turn. While a page is on its way, its
own shapes stand in its place as plates (`.mxb`, one SVG mask over one plate, a light runs over it by a transform; it
stands still on a TV and with reduced motion). The shapes are measured on the finished page 1.6 s after it is drawn
(`measure`) and kept in localStorage `mxu_bones` by the look and the kind of page, so the next page of that kind waits in
exactly the form it will have; a first visit takes them from `src/bones.json`, a page nobody has measured gets rows of
cards. A title page draws its first screen at once from the card that was pressed (picture, name, year, rating) in
`.mxb-layer` beside Lampa's slide; the page fades in under it and the words that stand elsewhere on it leave at once
(`settle`). A picture appears when it has been decoded, by its opacity; its place has the right size from the start.
Posters come in as one wave from the upper left corner: on a new page one that has come waits for those before it, 0.9 s
at the most (`tick`, `wave`), and a card's rating and quality come with its picture. A big picture is shown by the
address it was loaded from (`fadeTo`): `lampainit.js` sends every `<img>` to the server's store of pictures, a CSS
background by any other address is fetched again and drawn strip by strip.
What is needed next is asked for before it is needed: the next rows and cards five screens before the end (three on a
TV), with the row's own shape as the page's tail till they come; the posters under the screen once those on it are there;
a title's data while the finger, the pointer or the remote rests on its card (the page then takes that answer, it does
not ask twice); a search starts 0.45 s after the last letter (0.9 s on a TV). Nothing of this with the phone's traffic
saving on. Stills and backdrops are asked for in the size they are shown in, not as originals.
A title is shown in its own letters when TMDB has its logo in the language of its name (`src/logo.js`, `window.MxLogo`):
the heroes and the title pages. A name never turns into a logo before one's eyes: the choice is made when the page opens,
the logo's room is kept, and what has not come in 0.6 s leaves the name there. A logo with a background of its own or in
dark colours is not taken, black letters are turned white. What is known of a title is kept on the device (storage key
`logos`: which logo or none, how it looks), so a title seen before is not asked about again; the picture comes in the
least size that looks sharp. Logos wanted later (the next slide, the card the remote rests on) are fetched one at a time
with a low priority, never while a film plays, and not at all with the traffic saving on.
A request that failed is asked again when the network is back (`whenBack`): a row that did not come keeps its place in
the page, a list goes on with the page it missed, and the plates at the end say so («Связь пропала…», `.mxb-tail__say`).

The way back (`src/back.js`, `window.MxBack`): «Назад» from a title opened in the search opens the search again with its
word, its results (from Lampa's cache) and the place in them; «Моё» and its lists follow the bookmarks: a list is edited
in place, the page of rows is built anew under a copy of its old picture (`.mxb-was`).
`src/bones.json` is written by `test/bones.mjs` (`node test/bones.mjs https://<host>/ p,pl,d,v`; `p` a phone, `pl` a phone
on its side, `t`/`tl` a tablet, `d` a computer, `r` a computer with the rail, `v` a TV; `PLAYWRIGHT` = a folder with
Playwright). Run it, then the build, after a page's layout has changed.

A film on its way (Lampa's `.media-loading`: the preload of a torrent) says its name, a red line and the numbers in the
size of the screen it is on; its picture comes in the size of the window. A program's error (Lampa's `Noty` with a stack
in it) goes to the console, not over the page (`quietErrors`); on a TV a message is a dark plate in the middle.

Build: `node build.mjs` → `dist/movixio-ui.js` (`watch-core.js` + `logo.js` + `skeleton.js` + `ahead.js` + `back.js` + `tvrows.js` + `tvopen.js` + `move.js` + `air.js` + `tvrest.js` + `movixio-ui.js` with
`movixio-ui.css`, `phone.css`, `tv.css`, `pc.css`, `desk.css`, `old.css`, `skeleton.css` and `bones.json` inlined + `watch.js`) and `dist/movixio-ui/` (fonts, wordmark, mark). No
dependencies. The styles go in as pieces by the look they are for (the body class in their selectors: a phone, a TV, a
computer, or everyone), and a device puts only its own on the page: half of them. The build stops when a piece is cut in
the middle of a rule: the device would lose all of the style after it. The desk bundle: `npm install` once, then `npm run build` in `tools/movixio-desk` →
`dist/movixio-ui/desk.js` (deploy it next to the fonts).

Tests: `node --test test/watch-core.test.mjs` (the memory's logic).

Plugins find Lampa as they know it. A page that is not ours (`OWN_PAGES`) gets the class `mxu-guest`: it stands under our
bar, not beneath it, and ends at the screen's edge. Lampa sizes such a page's lists by its own head, which we hide, and by
what the plugin gave to `Scroll.minus(el)`, so `guestLayer()` adds our bar to the height of that element. Buttons that a
plugin puts in Lampa's head are lines of «Ещё» (`plugHeads()`); a section of the settings opened by `Lampa.Settings.create`
is chosen in our list too; a catalogue written for the old grid (`.category-full` with cards) gets the new one.

What makes this page slow, learnt the hard way: a selector by a part of an attribute (`[style*=…]`) and a neighbour rule
without a name on its left (`.x > div + div`, `.x ~ *`) restyle the whole page at every change of a row, `quickRules()`
rewrites those of Lampa and of the plugins; `backdrop-filter` inside another one costs 100 ms a frame without a graphics
card, and under the marks of every poster it took half of a graphics card while the page scrolled (3440×1440). And Lampa binds the mouse to new items only when nothing was removed in the same change: `bindReplaced()`.

A visit as people make it: `node test/random-title.mjs [https://<host>/] [phone,side,tablet,pc,tv]` opens the site as each
of these devices, takes a random title (a card of the main page, the search, or a line of a file with titles people have
opened), looks over every screen (words cut, off the edge, on top of each other, too small; pictures that have not come;
plates left on a finished page; a page wider than the window), presses «Смотреть», checks that the film plays, seeks and
closes, and goes back to the main page. The auto-search and TorrServer are stand-ins that give `test/media/clip.mp4`; the
rest is the site. `SEED` repeats a visit, `ROUNDS` titles per device, `TITLES` the file, `SHOTS` a folder for pictures.

Install: copy both into `lampa-main/plugins/` of the server and add
`https://<host>/lampa-main/plugins/movixio-ui.js` to `LampaWeb.customPlugins` in init.conf.

Fonts: Onest and Unbounded, SIL Open Font License 1.1 (`fonts/OFL-*.txt`).
