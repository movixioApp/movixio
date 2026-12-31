// Skeletons in place of Lampa's spinner, and pictures that come ahead of the viewer and appear softly.
//
// A page that is being loaded shows the shapes of what will be drawn there. The shapes are not made up: once a page has
// been drawn, its first screen is measured (pictures, buttons, lines of text) and kept on the device; the next time
// that page opens, the plates stand exactly where its elements will be. A page this device has not opened yet takes the
// shapes measured on our test screens (src/bones.json, put in by build.mjs), scaled to the window's width.
//
// The plates are one mask over one plate, so a single soft sweep runs through all of them at once. The compositor moves
// it: it stays smooth while the page's code is busy building the page. A TV gets still plates (its GPU has enough to do).
//
// movixio-ui.js starts it (MxBones.start) and draws the title page's first screen itself: a card already knows the
// picture, the name, the year, the rating and the text of its title (env.title).
(function () {
  'use strict';
  if (window.MxBones) return;

  var SEED = '__BONES__';
  var STORE = 'mxu_bones';
  var MAX = 84;    // plates on one screen
  var KEEP = 40;   // pages remembered
  var env = {};
  var book = null; // { v, m: { key: { w, t, s } } }
  var measured = {}; // what this visit has measured already

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] skeleton', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  function make(tag, cls) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    return el;
  }

  function now() {
    return window.performance && performance.now ? performance.now() : Date.now();
  }

  // ------------------------------------------------------------------ the shapes a page had

  function look() {
    var wide = window.innerWidth > window.innerHeight;
    if (document.body.classList.contains('mxu-tablet')) return wide ? 'tl' : 't';
    if (env.phone) return wide ? 'pl' : 'p';
    return env.tvBox ? 'v' : env.desk ? 'd' : 'r';
  }

  /** The names a page's shapes are kept under: a section by itself («Фильмы» and «Аниме» differ), then its kind. */
  function names(object) {
    var c = String((object && object.component) || '');
    var out = [];
    if (c === 'category' && object.url) out.push(c + '/' + String(object.url).slice(0, 24));
    out.push(c);
    return out;
  }

  function load() {
    // a new build may draw the pages in another way, «Размер интерфейса» does
    var v = env.version;
    try { v += '/' + Lampa.Storage.field('interface_size'); } catch (e) { /* old Lampa */ }
    if (book && book.v === v) return book;
    if (book) measured = {};
    else try { book = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { book = null; }
    if (!book || book.v !== v || !book.m) book = { v: v, m: {} };
    return book;
  }

  function save() {
    var keys = Object.keys(book.m);
    if (keys.length > KEEP) {
      keys.sort(function (a, b) { return book.m[a].t - book.m[b].t; });
      each(keys.slice(0, keys.length - KEEP), function (k) { delete book.m[k]; });
    }
    try { localStorage.setItem(STORE, JSON.stringify(book)); } catch (e) { /* full, private */ }
  }

  function parse(s) {
    return String(s || '').split(';').map(function (r) { return r.split(',').map(Number); })
      .filter(function (r) { return r.length > 4 && r[2] > 0 && r[3] > 0; });
  }

  /** { w, list }: this device's own measure of the page, else the test screens'. */
  function find(object) {
    var l = look();
    var mine = load().m;
    var seed = (typeof SEED === 'object' && SEED && SEED[l]) || null;
    var list = names(object);
    var i, rec, near = null;
    for (i = 0; i < list.length; i++) {
      rec = mine[l + ':' + list[i]];
      if (rec && rec.w === window.innerWidth) return { w: rec.w, list: parse(rec.s) };
      if (rec && !near) near = rec;
    }
    if (near) return wide(l, list[0], { w: near.w, list: parse(near.s) });
    if (seed) {
      for (i = 0; i < list.length; i++) {
        if (seed[list[i]]) return wide(l, list[0], { w: seed.w, list: parse(seed[list[i]]) });
      }
    }
    return plain(object);
  }

  /** A phone's rows have cards of one size on every screen: a wider screen shows more of a row, not larger cards. */
  function wide(l, name, rec) {
    if (l !== 'p' || !/^(main|search|actor|category(\/|$))/.test(name)) return rec;
    var W = window.innerWidth;
    each(rec.list, function (r) {
      if (r[0] > 40 && r[0] + r[2] > rec.w - 2) r[2] = W - r[0]; // cut by the screen's edge
      else if (r[0] < 40 && r[2] > rec.w - 60) r[2] += W - rec.w; // from side to side
    });
    return { w: W, list: rec.list.filter(function (r) { return r[2] > 0; }) };
  }

  /** A page nobody has measured (a plugin's own): a name and a list. A search: rows of posters. */
  function plain(object) {
    var W = window.innerWidth;
    var H = window.innerHeight;
    var small = W < 700;
    var pad = small ? 20 : Math.round(W * 0.03);
    if (object && object.component === 'search') {
      var rows = [];
      var pw = small ? 136 : Math.round(Math.max(120, Math.min(W * 0.09, 190)));
      for (var top = 10; top < H; top += pw * 1.5 + 110) {
        rows.push([pad, top, 90, 18, 6, 8]);
        for (var x = pad; x < W; x += pw + 12) {
          rows.push([x, top + 34, pw, Math.round(pw * 1.5), 12, 5], [x, top + 34 + pw * 1.5 + 12, Math.round(pw * 0.7), 14, 5, 8]);
        }
      }
      return { w: W, list: rows };
    }
    var row = small ? 72 : Math.round(Math.max(64, H * 0.09));
    var w = small ? W - 40 : Math.round(Math.min(W * 0.7, 1100));
    var out = [[pad, small ? 86 : Math.round(H * 0.13), Math.round(w * 0.42), 18, 6, 8]];
    for (var y = out[0][1] + 44; y < H - row; y += row + 14) out.push([pad, y, w, row, 14, 5]);
    return { w: W, list: out };
  }

  // ------------------------------------------------------------------ drawing

  /** The plates of a list [x, y, w, h, radius, 1…9 = how light]; a part of a page: with its height. */
  function draw(list, k, part) {
    var W = window.innerWidth;
    var H = part || window.innerHeight;
    var svg = '';
    var soft = '';
    k = k || 1;
    each(list, function (r) {
      var n = function (v) { return Math.round(v * k * 10) / 10; };
      if (r[1] * k > H || r[0] * k > W) return;
      var fill = '" fill-opacity="' + (r[5] || 8) / 10 + '"/>';
      if (!part && r[2] * r[3] * k * k > W * H * 0.3) {
        // a big picture under words has no edges: it melts into the page, downwards and (a wide one) to the left as well
        var kind = W > H ? 'radialGradient' : 'linearGradient';
        soft = '<defs><' + kind + ' id="g" ' + (W > H ? 'cx="1" cy="0" r="1"' : 'x1="0" y1="0" x2="0" y2="1"') + '>' +
          '<stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></' + kind + '></defs>';
        fill = '" fill="url(#g)' + fill;
      }
      svg += '<rect x="' + n(r[0]) + '" y="' + n(r[1]) + '" width="' + n(r[2]) + '" height="' + n(r[3]) + '" rx="' + n(r[4]) + fill;
    });
    var url = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + W +
      '" height="' + H + '">' + soft + svg + '</svg>') + '")';
    var el = make('div', 'mxb');
    el.setAttribute('aria-hidden', 'true');
    el.style.webkitMaskImage = url;
    el.style.maskImage = url;
    if (!env.tvBox) el.appendChild(make('i', 'mxb__sweep'));
    return el;
  }

  function loaderOf(slide) {
    for (var i = 0; i < slide.children.length; i++) {
      if (slide.children[i].classList.contains('activity__loader')) return slide.children[i];
    }
    return null;
  }

  function paint(object, slide) {
    var box = loaderOf(slide);
    if (!box) return;
    clearTimeout(box.__mxbOff);
    if (object.component === 'full' && env.title && first(object, slide)) {
      box.innerHTML = '';
      return;
    }
    if (box.__mxbW === window.innerWidth && box.firstChild) return;
    box.innerHTML = '';
    box.__mxbW = window.innerWidth;
    var rec = find(object);
    box.appendChild(draw(rec.list, window.innerWidth / rec.w));
  }

  // A title's first screen made of its card is drawn by the page's own styles, so its parts carry the page's names, and
  // scripts look for the page's buttons by those («Скачать» took ours for its own). It stands beside the slide, right
  // after it: skeleton.css shows it while that slide is on the screen.
  function layerOf(slide) {
    var n = slide.nextSibling;
    return n && n.__mxbSlide === slide ? n : null;
  }

  function drop(layer) {
    clearTimeout(layer.__mxbOff);
    if (layer.parentNode) layer.parentNode.removeChild(layer);
  }

  function first(object, slide) {
    var old = layerOf(slide);
    if (old && old.__mxbW === window.innerWidth) {
      clearTimeout(old.__mxbOff);
      return true;
    }
    if (old) drop(old);
    if (!slide.parentNode) return false;
    var layer = make('div', 'mxb-layer');
    layer.__mxbSlide = slide;
    layer.__mxbW = window.innerWidth;
    if (!env.title(object, layer)) return false;
    slide.parentNode.insertBefore(layer, slide.nextSibling);
    return true;
  }

  /** A page came to the screen or went: the first screens of the pages that are gone go too. */
  function tidy() {
    each(document.querySelectorAll('.mxb-layer'), function (layer) {
      var slide = layer.__mxbSlide;
      if (!slide || !slide.isConnected || slide.nextSibling !== layer) drop(layer);
      else if (slide.classList.contains('activity--load') && !layer.querySelector('.mxb')) cover(layer);
    });
  }

  // the words of a title's first screen that the page has too
  var WORDS = ['full-start-new__head', 'full-start-new__title', 'full-start-new__rate-line', 'full-start-new__details', 'mxu-ft__descr', 'mxu-ft__hint',
    'mxu-fsub', 'items-line__title', 'full-descr__text'];

  /** The page is there: the words that stand elsewhere on it (a slogan came between), or read otherwise, leave the first
   *  screen at once. While one fades into the other they were seen twice. */
  function settle(layer, slide) {
    // «Игра престолов» on the card, «Игра Престолов» on the page: the same words
    function read(el) { return el.textContent.replace(/\s+/g, ' ').trim().toLowerCase(); }
    each(WORDS, function (cls) {
      var el = layer.querySelector('.' + cls);
      if (!el) return;
      var twin = slide.querySelector('.activity__body .' + cls);
      var a = el.getBoundingClientRect();
      var b = twin && twin.getBoundingClientRect();
      // (the genres of the card are the beginning of the page's line)
      var same = b && Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2 &&
        (cls.indexOf('rate-line') > 0 || read(el) === read(twin) || (cls === 'mxu-fsub' && !!read(el) && !read(twin).indexOf(read(el))));
      if (!same) el.style.visibility = 'hidden';
    });
  }

  /** The page is drawn: the plates have faded under it (skeleton.css), they go. */
  function wipe(slide) {
    var layer = layerOf(slide);
    if (layer) {
      var even = safe(function () { settle(layer, slide); });
      requestAnimationFrame(even); // before both are seen for the first time
      setTimeout(even, 0); // the page has been put together by then
      // scrolled at once, the page leaves its first screen where it was: that one does not move with it
      slide.addEventListener('scroll', function gone(e) {
        if (e.target.classList && e.target.classList.contains('scroll--horizontal')) return;
        slide.removeEventListener('scroll', gone, true);
        if (!slide.classList.contains('activity--load')) drop(layer);
      }, { capture: true, passive: true });
      clearTimeout(layer.__mxbOff);
      layer.__mxbOff = setTimeout(function () {
        if (!slide.classList.contains('activity--load')) drop(layer);
      }, 700);
    }
    var box = loaderOf(slide);
    if (!box || !box.firstChild) return;
    clearTimeout(box.__mxbOff);
    box.__mxbOff = setTimeout(function () {
      if (slide.classList.contains('activity--load')) return;
      box.innerHTML = '';
      box.__mxbW = 0;
    }, 700);
  }

  /** The invisible boxes (.mxb-i) of a first screen drawn from the card: their plates. */
  function cover(box) {
    if (!box.isConnected) return;
    var o = box.getBoundingClientRect();
    var list = [];
    each(box.querySelectorAll('.mxb-i'), function (el) {
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var rad = parseFloat(window.getComputedStyle(el).borderTopLeftRadius) || Math.min(8, r.height * 0.3); // (words have none of their own)
      list.push([r.left - o.left, r.top - o.top, r.width, r.height, Math.min(rad, r.width / 2, r.height / 2),
        +el.getAttribute('data-a') || 8]);
    });
    var old = box.querySelector('.mxb');
    if (old) old.parentNode.removeChild(old);
    if (list.length) box.appendChild(draw(list, 1));
  }

  // ------------------------------------------------------------------ measuring

  function cut(r, c) {
    var o = { l: Math.max(r.left, c.l), t: Math.max(r.top, c.t), r: Math.min(r.right, c.r), b: Math.min(r.bottom, c.b) };
    return o.r - o.l > 1 && o.b - o.t > 1 ? o : null;
  }

  function seen(color) {
    if (!color || color === 'transparent') return false;
    var m = /rgba?\(([^)]+)\)/.exec(color);
    if (!m) return true;
    var p = m[1].split(/[\s,\/]+/);
    return p.length < 4 || parseFloat(p[3]) > 0.03;
  }

  /** What is drawn inside a box, as plates counted from the point o: the part of it within c. «unseen»: also what Lampa
   *  has hidden for being far from the screen. */
  function plates(root, o, c, unseen) {
    var W = window.innerWidth;
    var H = window.innerHeight;
    var list = [];

    function plate(r, rad, a, text) {
      var w = r.r - r.l;
      var h = r.b - r.t;
      if (w < 6 || h < 4 || list.length >= MAX) return;
      var last = list[list.length - 1];
      // words of one line in several elements (a chain of links): one plate
      if (text && last && last[6] && Math.abs(last[1] - (r.t - o.top)) < 3 && r.l - o.left - (last[0] + last[2]) < 14 && r.l - o.left >= last[0]) {
        last[2] = Math.round(r.r - o.left - last[0]);
        return;
      }
      list.push([Math.round(r.l - o.left), Math.round(r.t - o.top), Math.round(w), Math.round(h),
        Math.round(Math.min(rad, w / 2, h / 2)), a, text ? 1 : 0]);
    }

    function lines(node, c) {
      var range = document.createRange();
      range.selectNodeContents(node);
      each(range.getClientRects(), function (r) {
        var box = cut(r, c);
        if (!box) return;
        // letters take about two thirds of a line's height
        var h = box.b - box.t;
        var pad = h * 0.17;
        plate({ l: box.l, r: box.r, t: box.t + pad, b: box.b - pad }, Math.min(8, h * 0.3), 8, true);
      });
    }

    function walk(el, c) {
      if (list.length >= MAX || el.classList && (/\bmxb-(tail|search)\b/.test(el.className) || el.classList.contains('hide'))) return;
      var r = el.getBoundingClientRect();
      var box = cut(r, c);
      if (!box && r.width && r.height) return;
      var cs = window.getComputedStyle(el);
      if (cs.display === 'none' || (cs.visibility === 'hidden' && !unseen)) return;
      var tag = el.tagName.toUpperCase();
      var rad = parseFloat(cs.borderTopLeftRadius) || 0;
      if (/%$/.test(cs.borderTopLeftRadius)) rad = r.width * rad / 100;
      var area = box ? (box.r - box.l) * (box.b - box.t) / (W * H) : 0;
      if (tag === 'IMG' || tag === 'VIDEO' || tag === 'CANVAS' || tag === 'SVG') {
        // a picture that has not come yet has its place already; a big one lies under words: darker
        if (box) plate(box, rad, tag === 'SVG' ? 8 : area > 0.3 ? 4 : 5);
        return;
      }
      if (+cs.opacity < 0.1) return;
      var short = box ? Math.min(box.r - box.l, box.b - box.t) : 0;
      var fill = seen(cs.backgroundColor) || /url\(/.test(cs.backgroundImage) || (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && seen(cs.borderTopColor));
      if (box && fill && short >= 10 && area < 0.45) {
        var card = area > 0.02 && short > 60;
        plate(box, rad, card ? 5 : 7);
        if (area < 0.12) return; // a button, a chip, a card: one plate
      }
      var clip = cs.overflowX === 'visible' && cs.overflowY === 'visible' ? c : cut(r, c);
      if (!clip) return;
      each(el.childNodes, function (n) {
        if (n.nodeType === 1) walk(n, clip);
        else if (n.nodeType === 3 && /\S/.test(n.nodeValue) && parseFloat(cs.fontSize) > 7) lines(n, clip);
      });
    }

    walk(root, { l: Math.max(0, c.left), t: c.top, r: Math.min(W, c.right), b: c.bottom });
    return list;
  }

  /** What is on the first screen of a box, as a string of plates (null: nothing to go by). */
  function measure(root) {
    var body = root.classList.contains('activity') ? root.querySelector('.activity__body') : root;
    if (!body) return null;
    var o = root.getBoundingClientRect();
    var list = plates(body, o, { left: o.left, top: Math.max(0, o.top), right: window.innerWidth, bottom: window.innerHeight });
    if (list.length < 4) return null;
    return list.map(function (r) { return r.slice(0, 6).join(','); }).join(';');
  }

  function atTop(slide) {
    var s = slide.querySelector('.activity__body .scroll:not(.scroll--horizontal)');
    if (!s) return true;
    if (s.scrollTop > 3) return false;
    var b = s.querySelector('.scroll__body');
    var m = b && /translate3d\([^,]+,\s*(-?[\d.]+)px/.exec(b.style.webkitTransform || b.style.transform || '');
    return !m || Math.abs(+m[1]) < 4;
  }

  function learn(object, slide) {
    if (!slide.isConnected || !slide.classList.contains('activity--active') || slide.classList.contains('activity--load')) return;
    if (object.component === 'full' && env.title) return; // drawn from the card, not from here
    if (slide.querySelector('.empty') || !atTop(slide)) return;
    if (/\b(selectbox|settings|menu|modal|search|player)--(open|viewing)\b/.test(document.body.className)) return;
    remember(object, slide);
  }

  function remember(object, box) {
    var key = look() + ':' + names(object)[0];
    if (measured[key] === window.innerWidth) return;
    var s = measure(box);
    if (!s) return;
    measured[key] = window.innerWidth;
    var m = load().m;
    m[key] = { w: window.innerWidth, t: Date.now(), s: s };
    // the kind of page: for a section not opened yet
    var kind = names(object)[1];
    if (kind) m[look() + ':' + kind] = m[key];
    save();
  }

  function learnSoon(object, slide) {
    clearTimeout(slide.__mxbLearn);
    slide.__mxbLearn = setTimeout(function () {
      if (window.requestIdleCallback) requestIdleCallback(safe(function () { learn(object, slide); }), { timeout: 3000 });
      else safe(learn)(object, slide);
    }, 1600);
  }

  // ------------------------------------------------------------------ Lampa's pages

  /** Lampa turns its spinner on and off through the page's own method: the plates come and go with it. */
  function hook(object) {
    var page = object && object.activity;
    if (!page || page.__mxb || typeof page.loader !== 'function' || typeof page.render !== 'function') return;
    var slide = page.render(true);
    if (!slide || !slide.classList) return;
    var orig = page.loader;
    page.__mxb = true;
    page.loader = function (on) {
      if (on) safe(paint)(object, slide);
      var out = orig.call(page, on);
      if (!on) {
        safe(wipe)(slide);
        learnSoon(object, slide);
        burst();
        setTimeout(safe(function () { photo(slide); }), 0);
      }
      return out;
    };
    if (slide.classList.contains('activity--load')) safe(paint)(object, slide);
    else learnSoon(object, slide);
  }

  // ------------------------------------------------------------------ pictures

  // Lampa asks for a card's picture when the card comes within two screens. A new page asks for some sixty at once: the
  // ones on the screen waited in one line with the rest. Those go first, the others right after them.
  var CARDS = /\b(card|card-episode|full-episode|full-person|season-episode|bookmarks-folder|feed-item|online-prestige)\b/;
  var FRAMES = /\b(card__view|full-episode__img|full-person__photo|person-start__poster|mxu-fcard__img|mxu-fep__img|mxu-fperson__img)\b/;
  var later = [];
  var laterTimer = 0;
  var burstTill = 0;
  var waiting = 0; // pictures on the screen still on their way

  // Pictures come in as one wave from the upper left corner. On a new page one that has come waits, not for long, for
  // those before it: each by itself they jumped out all over the page, the last of a row before the first.
  var HOLD_MS = 900;     // a new page: so long for those before it
  var BATCH_MS = 120;    // later, while the page is walked
  var WAVE_MS = 260;     // from the first of a wave to the last
  var COME_MS = 320;     // one picture
  var turn = [];
  var turnTimer = 0;
  var newTill = 0;       // a page is new till then
  var knownTill = 0;
  var lastAt = 0;        // when the last of the wave before starts

  function burst() {
    burstTill = now() + 400;
    newTill = now() + 3500;
  }

  /** What is being drawn has been on the screen before (the search one comes back to): its pictures are simply there. */
  function known() {
    burstTill = newTill = 0;
    knownTill = now() + 1500;
  }

  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.bottom > -40 && r.right > -40 && r.top < window.innerHeight * 1.1 && r.left < window.innerWidth * 1.15;
  }

  function flush() {
    clearTimeout(laterTimer);
    laterTimer = 0;
    var list = later;
    later = [];
    burstTill = 0;
    each(list, function (el) {
      if (el.isConnected) Lampa.Utils.trigger(el, 'visible');
    });
  }

  function stub(img) {
    return /img_load\.svg/.test(img.getAttribute('src') || '');
  }

  function onVisible(e) {
    var el = e.target;
    if (!el || el.nodeType !== 1 || typeof el.className !== 'string' || !CARDS.test(el.className)) return;
    var first = now() < burstTill;
    var here = first ? onScreen(el) : true;
    if (first && !here) {
      e.stopPropagation();
      later.push(el);
      if (!laterTimer) laterTimer = setTimeout(safe(flush), 450);
      return;
    }
    each(el.querySelectorAll('img'), function (img) {
      if (img.complete && img.naturalWidth && !stub(img)) return; // it is there
      if (first) {
        img.fetchPriority = 'high';
        waiting++;
      }
      img.__mxbHere = first;
      expect(img);
    });
  }

  function expect(img) {
    img.__mxbAt = now();
    img.classList.add('mxb-wait');
    var frame = img.parentNode;
    if (frame && FRAMES.test(frame.className)) frame.classList.add('mxb-tile');
  }

  /** A person's page: the photo beside the name is not a card, nobody calls it when it comes into sight. */
  function photo(slide) {
    var img = slide.querySelector('.person-start__img');
    if (img && !img.__mxbAt && !(img.complete && img.naturalWidth)) expect(img);
  }

  /** Pictures our own code has just put on the page (a title's episodes, people, other titles). */
  function soft(root) {
    each(root.querySelectorAll('img'), function (img) {
      if (!img.__mxbAt && img.getAttribute('src') && !img.complete) expect(img);
    });
  }

  /** A page put together out of sight («Моё» has nothing to wait for): its cards were called before they were on the
   *  page, so onVisible has not heard of them. */
  function late(slide) {
    each(slide.querySelectorAll('img'), function (img) {
      if (img.__mxbAt || img.complete || !img.getAttribute('src')) return;
      if (img.classList.contains('card__img') || FRAMES.test(img.parentNode.className)) expect(img);
    });
  }

  function onPicture(e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.__mxbAt || stub(img)) return;
    // the placeholder's own load, told after the picture's address was put in: the picture is still on its way
    if (e.type === 'load' && (!img.complete || !img.naturalWidth || /img_load\.svg/.test(img.currentSrc || ''))) return;
    if (img.__mxbHere && (e.type === 'load' || !img.__mxbFailed)) {
      waiting = Math.max(0, waiting - 1);
      img.__mxbFailed = e.type === 'error';
      if (!waiting && later.length) safe(flush)();
    }
    // Lampa tries a card's picture again, then puts its own there; ours leave their frame empty (noPicture)
    var frame = img.parentNode;
    if (e.type === 'error') {
      if (frame && frame.classList && !CARDS.test(frame.parentNode && frame.parentNode.className || '')) frame.classList.remove('mxb-tile');
      return;
    }
    // out of the browser's cache it is simply there, unless the page is new: then it comes with the rest
    var cached = now() - img.__mxbAt < 70;
    if (now() < knownTill || (cached && now() > newTill)) return there(img);
    var ready = safe(function () {
      if (img.__mxbAt && img.complete && img.naturalWidth && !stub(img) && turn.indexOf(img) < 0) comes(img);
    });
    img.__mxbQuick = cached;
    if (cached || typeof img.decode !== 'function') return ready();
    var late = setTimeout(ready, 700); // (a browser that does not say when)
    img.decode().then(ready, ready).then(function () { clearTimeout(late); });
  }

  function there(img) {
    var frame = img.parentNode;
    if (frame && frame.classList) frame.classList.remove('mxb-tile');
    img.__mxbAt = 0;
    img.classList.remove('mxb-wait');
  }

  function comes(img) {
    img.__mxbCame = now();
    turn.push(img);
    if (!turnTimer) turnTimer = setTimeout(safe(tick), now() < newTill ? 30 : BATCH_MS);
  }

  function tick() {
    turnTimer = 0;
    var list = turn;
    turn = [];
    if (now() < newTill) {
      var next = nextOne(list);
      list = list.filter(function (img) {
        if (now() - img.__mxbCame >= HOLD_MS || place(img) <= next) return true;
        turn.push(img);
        return false;
      });
    }
    if (turn.length) turnTimer = setTimeout(safe(tick), 50);
    if (list.length) wave(list);
  }

  /** The place in the wave of the first picture on the screen that is still on its way (2: none is). */
  function nextOne(come) {
    var least = 2;
    each(document.querySelectorAll('.activity--active .mxb-wait'), function (img) {
      if (come.indexOf(img) < 0 && !stub(img) && !hidden(img) && onScreen(img)) least = Math.min(least, place(img));
    });
    return least;
  }

  /** 0 (the upper left corner) … 1. */
  function place(img) {
    var r = img.getBoundingClientRect();
    return Math.max(0, Math.min(1, (r.left / window.innerWidth) * 0.65 + (r.top / window.innerHeight) * 0.35));
  }

  /** The originals under a TV's stage (tvrows.js): nobody sees them. */
  function hidden(img) {
    return !!(img.closest && img.closest('.mxu-under'));
  }

  function calm() {
    return document.body.classList.contains('no--animation') || document.body.classList.contains('mvx-motion-off') ||
      !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function wave(list) {
    var W = window.innerWidth;
    var H = window.innerHeight;
    var least = 1;
    var seen = [];
    var still = calm() || list.every(function (img) { return img.__mxbQuick; }); // nothing was waited for
    each(list, function (img) {
      if (!img.isConnected || !img.__mxbAt) return;
      var r = hidden(img) ? null : img.getBoundingClientRect();
      if (!r || !r.width || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W || still || typeof img.animate !== 'function') return there(img);
      var at = place(img);
      least = Math.min(least, at);
      seen.push([img, at]);
    });
    if (!seen.length) return;
    var from = Math.max(0, Math.min(WAVE_MS, lastAt - now())); // after the wave before, not into it
    var end = 0;
    each(seen, function (x) {
      var after = Math.round(from + (x[1] - least) * WAVE_MS);
      end = Math.max(end, after);
      x[0].classList.add('mxb-come'); // its marks wait for it (skeleton.css)
      x[0].__mxbAt = 0;
      x[0].classList.remove('mxb-wait');
      var full = /\bmxu-f/.test(x[0].parentNode.className) ? window.getComputedStyle(x[0]).opacity : 1; // an episode that is not out yet is dim
      x[0].__mxbRun = x[0].animate([{ opacity: 0 }, { opacity: full }], { duration: COME_MS, delay: after, easing: 'cubic-bezier(0.33, 0, 0.3, 1)', fill: 'backwards' });
    });
    lastAt = now() + end;
    setTimeout(function () {
      each(seen, function (x) {
        var frame = x[0].parentNode;
        x[0].classList.remove('mxb-come');
        if (frame && frame.classList && !x[0].__mxbAt) frame.classList.remove('mxb-tile');
      });
    }, end + COME_MS * 0.6);
  }

  /** Is a picture on the screen still on its way? (ahead.js: those under the screen wait for it.) */
  function busy() {
    var list = document.querySelectorAll('.activity--active .mxb-wait');
    for (var i = 0; i < list.length; i++) if (!stub(list[i]) && onScreen(list[i])) return true;
    return false;
  }

  /** Is a picture of it that will be on the screen still on its way? (el stands a little lower than its place: tvopen.js) */
  function wanted(el) {
    var list = el.querySelectorAll('.mxb-wait');
    for (var i = 0; i < list.length; i++) if (!stub(list[i]) && turn.indexOf(list[i]) < 0 && onScreen(list[i])) return true;
    return false;
  }

  /** It comes as a whole: the pictures that are there already do not come by themselves after it. */
  function here(el) {
    each(el.querySelectorAll('.mxb-wait'), function (img) {
      if (stub(img) || !img.complete || !img.naturalWidth) return;
      var at = turn.indexOf(img);
      if (at >= 0) turn.splice(at, 1);
      there(img);
    });
    each(el.querySelectorAll('.mxb-come'), function (img) {
      if (img.__mxbRun) img.__mxbRun.finish();
      img.classList.remove('mxb-come');
      there(img);
    });
  }

  // ------------------------------------------------------------------ search

  // Lampa's search says «Идёт поиск…» over a running line. Plates in the shape of its results stand there instead;
  // ahead.js knows when something is being looked for.
  var SEARCH = { component: 'search' };

  function searchPage() {
    var list = document.querySelectorAll('.main-search .search');
    return list[list.length - 1] || null;
  }

  function search(on) {
    var s = searchPage();
    var box = s && s.querySelector('.search__results');
    if (!box || on === s.classList.contains('mxb-seek')) return;
    var el = box.querySelector('.mxb-search');
    clearTimeout(s.__mxbOff);
    if (on) {
      if (!el) {
        // (a phone's window is lower while its keyboard is up: the plates ended in the middle when that went)
        var h = Math.round(Math.max(240, (env.height ? env.height() : window.innerHeight) - Math.max(0, box.getBoundingClientRect().top)));
        var rec = find(SEARCH);
        el = make('div', 'mxb-search');
        el.style.height = h + 'px';
        el.appendChild(draw(rec.list, window.innerWidth / rec.w, h));
        box.style.minHeight = h + 'px'; // empty now, and a TV's cuts what hangs out of it
        box.appendChild(el);
        el.offsetWidth; // it fades in
      }
      s.classList.add('mxb-seek');
      return;
    }
    s.classList.remove('mxb-seek');
    s.__mxbOff = setTimeout(safe(function () {
      if (s.classList.contains('mxb-seek')) return;
      if (el && el.parentNode) el.parentNode.removeChild(el);
      box.style.minHeight = '';
      s.__mxbOff = setTimeout(safe(function () {
        // the results as they stand: the next search shows their shapes
        if (s.isConnected && !s.classList.contains('mxb-seek') && !(s.scrollTop > 3) && box.querySelectorAll('.card').length > 1) remember(SEARCH, box);
      }), 1200);
    }), 260);
  }

  // ------------------------------------------------------------------

  function start(options) {
    env = options || {};
    document.body.classList.add('mxb-on');
    if (env.tvBox) document.body.classList.add('mxb-still');
    document.addEventListener('visible', safe(onVisible), true);
    document.addEventListener('load', safe(onPicture), true);
    document.addEventListener('error', safe(onPicture), true);
    window.addEventListener('resize', safe(function () { // turned while a page is loading
      each(document.querySelectorAll('.activity--load'), function (slide) {
        each(Lampa.Activity.all(), function (object) {
          if (object.activity && object.activity.render(true) === slide) paint(object, slide);
        });
      });
    }));
    try { each(Lampa.Activity.all(), safe(hook)); } catch (e) { /* no page yet */ }
    Lampa.Listener.follow('activity', safe(function (e) {
      if (!e || !e.object) return;
      if (e.type === 'init') hook(e.object);
      else if (e.type === 'start' && e.object.activity && e.object.activity.render) {
        learnSoon(e.object, e.object.activity.render(true));
        late(e.object.activity.render(true));
      }
      if (e.type === 'start' || e.type === 'destroy') setTimeout(safe(tidy), 0);
    }));
  }

  window.MxBones = {
    start: start, cover: safe(cover), soft: safe(soft), draw: draw, plates: plates, measure: measure, look: look, busy: busy, search: safe(search), known: known,
    searchPage: searchPage, wanted: wanted, here: safe(here)
  };
})();
