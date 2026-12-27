// From a card to its title's page and back on a TV, as one movement (window.MxOpen).
//
// Lampa takes a second to build such a page on an ordinary box, and all of it was seen: two names one over the other, a
// fade that stopped half-way, plates, another picture, a row that came twice. Now a sheet of our own lies between the
// two pages while Lampa works. OK: the rows sink and the words go, the picture and the name stay; they move to where the
// page has them (the picture comes nearer, the name rises); the page is built under that, out of sight, and when it is
// whole its lines, buttons and rows come up one after another. «Back» is the same way in reverse.
//
// The search lies over everything, and Lampa throws it away before it opens a title: the page under it came up for a moment.
// It dissolves into the sheet first, then Lampa hears of the key (seek). «Back» there is over a copy of it as it was left
// (toSearch): Lampa builds the search anew under that, out of sight. A phone and a computer have that way back too, and
// the way there is back.js's (dissolve).
//
// Only ready pictures are moved here (transform, opacity): the graphics chip does it by itself, however long Lampa's own
// work takes. A page opened by a script, not by the remote, is Lampa's as before.
(function () {
  'use strict';
  if (window.MxOpen) return;

  var OUT_MS = 170;    // what stays behind leaves
  var GLIDE_MS = 640;  // the picture and the name to their places
  var HOME_MS = 320;   // and back
  var WAVE_MS = 300;   // a line of the page comes
  var STEP_MS = 26;    // the next one after it
  var PLATES_MS = 900; // nothing has come for so long: quiet plates
  var WHOLE_MS = 420;  // the page is there, its row or its focus is not: so long it is waited for
  var ROW_MS = 700;    // the row comes with its pictures on it; so long they are waited for
  var LOST_MS = 15000; // whatever happened, the page is shown
  var SEEK_MS = 190;   // the search dissolves
  var ANEW_MS = 1800;  // the search is built anew: so long its copy stands for it

  var GLIDE = 'cubic-bezier(0.3, 0.1, 0.15, 1)';
  var OUT = 'cubic-bezier(0.22, 0.61, 0.36, 1)';

  var env = null;
  var ui = null;      // our sheet
  var st = null;      // the way being gone: { way: 'open' | 'back', ... }
  var pressed = 0;    // when the remote's OK came to a card
  var passing = false; // our own second «back»

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] open', e && e.message ? e.message : e); } catch (x) { /* no console */ }
        stop();
      }
    };
  }

  /** After the next picture has gone to the screen (its movements are the chip's from then on). */
  function drawn(fn) {
    requestAnimationFrame(function () { setTimeout(fn, 0); });
  }

  /** One tick for the styles to be known, then on: what is set after it moves. */
  function frames(n, fn) {
    if (!n) return fn();
    requestAnimationFrame(function () { frames(n - 1, fn); });
  }

  function still(el) {
    for (var k in el.__mxo || {}) {
      try { el.__mxo[k].cancel(); } catch (e) { /* it is over */ }
    }
    el.__mxo = null;
  }

  function put(el, css) {
    still(el);
    el.style.transition = 'none';
    for (var k in css) el.style[k] = css[k];
  }

  var can = !!(window.Element && Element.prototype.animate);

  /** move(el, { opacity: [to, ms, after, curve], transform: … }). By animations that keep their last value: the chip
   *  forgets a transition at its end, and what fell between two of its frames was left half-way (a row not quite gone, a
   *  picture not there) till the page was free again — 0.6 s on a box. */
  function move(el, ways) {
    var how = [];
    for (var k in ways) {
      var w = ways[k];
      if (!can) {
        how.push(k + ' ' + Math.round(w[1]) + 'ms ' + Math.round(w[2] || 0) + 'ms ' + (w[3] || 'linear'));
        continue;
      }
      var was = el.__mxo && el.__mxo[k];
      var a = {};
      var b = {};
      a[k] = (was && was.playState !== 'finished' ? window.getComputedStyle(el)[k] : el.style[k]) || (k === 'opacity' ? '1' : 'none');
      b[k] = w[0];
      if (was) was.cancel();
      el.__mxo = el.__mxo || {};
      el.__mxo[k] = el.animate([a, b], { duration: w[1], delay: w[2] || 0, easing: w[3] || 'linear', fill: 'both' });
    }
    if (!can) el.style.transition = how.join(', ');
    for (k in ways) el.style[k] = ways[k][0];
  }


  function u() {
    return env.unit();
  }

  // ---- the sheet

  function make() {
    if (ui) return ui;
    var box = document.createElement('div');
    box.className = 'mxo';
    box.setAttribute('aria-hidden', 'true');
    var plates = '';
    each([210, 262, 150, 132], function (w) { plates += '<i class="mxo__b" style="width:calc(' + w + ' * var(--u))"></i>'; });
    plates += '<br>';
    for (var i = 0; i < 5; i++) plates += '<i class="mxo__c"></i>';
    box.innerHTML = '<div class="mxo__bg"></div><div class="mxo__pic"><img alt=""><i></i></div><div class="mxo__shade"></div>' +
      '<div class="mxo__veil"></div><div class="mxo__name"></div><div class="mxo__logo"></div><div class="mxo__wait">' + plates + '</div>';
    var q = function (c) { return box.querySelector('.mxo__' + c); };
    ui = { box: box, bg: q('bg'), pic: q('pic'), img: box.querySelector('img'), near: box.querySelector('.mxo__pic > i'), shade: q('shade'), veil: q('veil'), name: q('name'), logo: q('logo'), wait: q('wait') };
    return ui;
  }

  /** Everything of it out of sight, where it starts from. */
  function clear() {
    if (!ui) return;
    ui.box.style.zIndex = '';
    ui.veil.classList.remove('is-over', 'is-low');
    put(ui.bg, { opacity: '0' });
    put(ui.pic, { opacity: '0', transform: '' });
    put(ui.near, { opacity: '1' });
    put(ui.shade, { opacity: '0' });
    put(ui.veil, { opacity: '0' });
    put(ui.name, { opacity: '0', transform: '' });
    put(ui.logo, { opacity: '0', transform: '' });
    ui.logo.__mxl = (ui.logo.__mxl || 0) + 1; // logo.js: what is still on its way is for nobody
    ui.logo.textContent = '';
    ui.logo.className = 'mxo__logo';
    put(ui.wait, { opacity: '0' });
  }

  function drop() {
    if (ui && ui.box.parentNode) ui.box.parentNode.removeChild(ui.box);
  }

  /** What moves on the title's page: its lines around the name (or its logo), and its tabs with the row. Each is told by itself: a class
   *  on the page would have all of it restyled (140 ms on a box). */
  function linesOf(ft) {
    var out = [];
    each(ft.start.querySelector('.full-start-new__right').children, function (el) {
      if (!el.classList.contains('full-start-new__title') && !el.classList.contains('hide')) out.push(el);
    });
    if (ft.low) out.push(ft.low);
    return out;
  }

  function free(lines) {
    each(lines || [], function (el) {
      still(el);
      el.style.transition = el.style.opacity = el.style.transform = el.style.willChange = '';
    });
  }

  /** Lampa asks which cards of a new page are on the screen before we have put them in their places: that is to have the
   *  whole page laid out twice (130 ms on a box). It is asked once, when the page is whole. */
  function seen(me) {
    var where = me.unseen;
    me.seen = true;
    me.unseen = null;
    if (where && where.isConnected) lampaSees(where);
  }

  var lampaSees = function () { /* Lampa's Layer.visible (start) */ };

  /** The way is over, or it went wrong: the pages are as Lampa has them. */
  function stop() {
    var was = st;
    st = null;
    if (was) {
      if (was.unseen) seen(was);
      clearTimeout(was.timer);
      clearTimeout(was.late);
      clearTimeout(was.rowTimer);
      if (was.page) was.page.classList.remove('mxo-in', 'mxo-hold', 'mxo-gone', 'mxo-other', 'mxo-keep', 'mxo-top');
      was.list.classList.remove('mxo-keep');
      free(was.lines);
      if (was.under) under(was, false);
      if (was.search) { // it is still there: the key opened nothing
        still(was.search);
        was.search.style.opacity = was.search.style.transition = '';
      }
      if (was.copy && was.copy.parentNode) was.copy.parentNode.removeChild(was.copy);
    }
    each(document.querySelectorAll('.activity--active.mxo-out'), function (el) { el.classList.remove('mxo-out'); });
    drop();
  }

  // ---- where things are, in the canvas's px (tv.css: .mxu-info, .mxu-ft-page)

  var LEFT = 40;
  var TOP = 130;        // the page's name: 84 and the line over it
  var PAGE_W = 1100;    // its box
  var PANEL_W = 1000;   // the panel's
  var PANEL = [64, 54, 46]; // and its sizes
  var pen = null;
  var known = {};       // a name: its size and lines
  var count = 0;

  function width(text, px) {
    pen = pen || document.createElement('canvas').getContext('2d');
    pen.font = '800 ' + px + 'px Unbounded, Onest, system-ui, sans-serif';
    return pen.measureText(text).width;
  }

  /** The lines a name takes; null: a word longer than its line. */
  function lines(text, px, room) {
    var out = [];
    var line = '';
    var words = text.split(/\s+/);
    for (var i = 0; i < words.length; i++) {
      if (width(words[i], px) > room) return null;
      var next = line ? line + ' ' + words[i] : words[i];
      if (line && width(next, px) > room) {
        out.push(line);
        line = words[i];
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  }

  function widest(list, px) {
    var w = 0;
    each(list, function (l) { w = Math.max(w, width(l, px)); });
    return w;
  }

  /** The panel's name: the size by its length (movixio-ui.js titleFit), a step smaller where that saves a line. */
  function shown(text) {
    var best = null;
    var first = env.step(text);
    for (var i = first; i < PANEL.length && (i < first + 2 || !best); i++) {
      var l = lines(text, PANEL[i], PANEL_W);
      if (l && (!best || l.length < best.lines.length)) best = { step: i, px: PANEL[i], lines: l };
    }
    return best;
  }

  /** The size the page sets its name in, and the box for it (movixio-ui.js ftFit). The words stand in the same lines as in
   *  the panel: one name goes from there to here. Longer than two lines there: by the page's own sizes. */
  function sized(text) {
    var last = known[text];
    if (last) return last;
    var p = shown(text);
    var out = null;
    if (p && p.lines.length < 3) {
      each(p.lines.length > 1 ? [56, 50, 44] : [72, 64, 56, 54, 46], function (px) {
        if (!out && widest(p.lines, px) <= PAGE_W) out = { px: px, lines: p.lines, box: p.lines.length > 1 ? Math.round(PANEL_W * px / p.px) : PAGE_W, panel: p };
      });
    }
    for (var i = 0; !out && i < env.fit.length; i++) {
      var l = lines(text, env.fit[i][0], PAGE_W);
      if (l && l.length <= env.fit[i][1]) out = { px: env.fit[i][0], lines: l, box: PAGE_W, panel: null };
    }
    out = out || { px: env.fit[env.fit.length - 1][0], lines: null, box: PAGE_W, panel: null };
    if (loaded(text)) {
      if (++count > 60) { known = {}; count = 0; }
      known[text] = out;
    }
    return out;
  }

  /** The letters are here: before that they have other widths. */
  function loaded(text) {
    return !(document.fonts && document.fonts.check && !document.fonts.check('800 72px Unbounded', text));
  }

  /** The panel over the rows shows this card: from where its name and its picture go. */
  function panelOf(slide, card) {
    var info = slide.querySelector('.mxu-info.is-ready');
    var d = info && info.__mxuCard;
    if (!d || !card || String(d.id) !== String(card.id) || document.body.classList.contains('mxu-hero-on')) return null;
    var title = info.querySelector('.mxu-info__title');
    var text = (title.textContent || '').trim();
    var on = info.querySelector('.mxu-info__bg i.on');
    var px = PANEL[/is-longer/.test(title.className) ? 2 : /is-long/.test(title.className) ? 1 : 0];
    var fit = sized(text);
    return {
      text: text, px: px, fit: fit, top: 144 + (info.classList.contains('is-two') ? 10 : 14),
      // the same words in the same lines: one name goes from here to there
      same: !!(text && fit.panel && fit.panel.px === px),
      file: file(on && on.getAttribute('data-src')),
      pic: !!(on && card.backdrop_path && file(on.getAttribute('data-src')) === file(card.backdrop_path))
    };
  }

  /** A picture by its own name, whatever its size and address. */
  function file(url) {
    return String(url || '').split('?')[0].split('/').pop();
  }

  /** The name as the panel has it, set from the page's place. */
  function nameAt(p) {
    return 'translate3d(0,' + ((p.top + p.px * 0.01 - TOP) * u()).toFixed(2) + 'px,0) scale(' + (p.px / p.fit.px).toFixed(4) + ')';
  }

  /** The panel's picture is the page's, 720 of its 800 high, at the same corner. */
  var NEAR = 'translate3d(0,0,0) scale(0.9)';
  var FAR = 'translate3d(0,0,0) scale(0.95)'; // a picture that was not there before

  function slidesOf() {
    return document.querySelector('.activitys__slides');
  }

  function render(object) {
    var slide = object && object.activity && object.activity.render && object.activity.render(true);
    return slide && slide.classList ? slide : null;
  }

  function name(text, fit) {
    ui.name.textContent = text;
    ui.name.style.fontSize = (fit.px * u()).toFixed(2) + 'px';
    ui.name.style.width = (fit.box * u()).toFixed(2) + 'px';
  }

  /** The page has the title in its own letters: no name goes there, the logo comes up in its place. */
  function logo(me, card, object) {
    me.logo = env.logo(card, object);
    if (!me.logo) return;
    env.mark(ui.logo, card, object, safe(function () { // it has not come: the name after all, as on the page
      if (st !== me || !me.logo) return;
      me.logo = false;
      put(ui.logo, { opacity: '0' });
      ui.logo.textContent = '';
      move(ui.name, { opacity: ['1', 220], transform: ['translate3d(0,0,0) scale(1)', GLIDE_MS, 0, GLIDE] });
    }));
    if (me.logo) put(ui.logo, { opacity: '0', transform: 'translate3d(0,' + (30 * u()).toFixed(1) + 'px,0)' });
  }

  /** Our keys wait while the page that goes is leaving: they would move it under the sheet. */
  function busy() {
    return !!st && st.hold;
  }

  // ---- OK on a card

  function open(object, push) {
    var active = Lampa.Activity.active();
    var list = render(active);
    var slides = slidesOf();
    var card = object.card || object.movie;
    if (st) stop();
    if (!list || !slides || !slides.contains(list)) return push();
    make();
    clear();
    var p = active.component === 'full' ? null : panelOf(list, card);
    var me = st = { way: 'open', object: object, list: list, panel: p, hold: true, born: Date.now() };
    var title = String(card.title || card.name || '').trim();
    var fit = p ? p.fit : sized(title);
    me.back = card.backdrop_path || '';
    name(p ? p.text : title, fit);
    logo(me, card, object);
    ui.img.style.visibility = card.backdrop_path ? '' : 'hidden';
    var src = card.backdrop_path ? env.picture(card) : '';
    if (src && ui.img.getAttribute('src') !== src) ui.img.src = src;
    slides.appendChild(ui.box);
    if (p && p.same && !me.logo) put(ui.name, { opacity: '1', transform: nameAt(p) });
    else put(ui.name, { opacity: '0', transform: 'translate3d(0,' + (30 * u()).toFixed(1) + 'px,0)' });
    // the panel's own picture: it comes up over the rows in the panel's place, dot on dot, and grows from there. One picture
    // all the way; the veil lies only under its lower edge (over the rows it had the picture's lower part go black and come back)
    me.near = !!(p && p.pic && src && ui.img.complete && ui.img.naturalWidth);
    put(ui.pic, { opacity: src ? '0.01' : '0', transform: p && p.pic ? NEAR : FAR }); // as good as unseen: on its way to the chip
    put(ui.near, { opacity: p && p.pic ? '1' : '0' });
    put(ui.shade, { opacity: '0.01' });
    put(ui.bg, { opacity: '0.01' });
    window.getComputedStyle(ui.veil).opacity; // the sheet has just come into the page: what it is now is where it starts from
    // the whole way is told at once, before Lampa takes the processor for the page: the chip goes it by itself
    if (p) {
      list.classList.add('mxo-out'); // tv.css: the rows sink, the words over them go
      ui.veil.classList.add('is-over'); // tv.css: over the rows while they sink, off the picture when they have
      ui.veil.classList.toggle('is-low', me.near);
    }
    glide(me, OUT_MS);
    drawn(safe(function () {
      if (st !== me) return;
      list.classList.add('mxo-keep'); // Lampa puts it away at once: it is seen till it has left
      build(me, push);
    }));
  }

  /** Lampa makes the page, under the sheet. */
  function build(me, push) {
    push();
    if (st !== me) return;
    me.hold = false;
    me.page = render(me.object);
    // the page's own picture, gradients and name stay out of sight till ours have come to their places
    if (me.page) me.page.classList.add('mxo-in', 'mxo-hold');
    me.timer = setTimeout(safe(function () {
      if (st !== me) return;
      me.list.classList.remove('mxo-keep'); // ours has covered it
      look(me);
    }), Math.max(0, me.starts + 80 - Date.now()));
  }

  // ---- OK on a title in the search

  var ours = false;   // the key is passed on by us
  var heavy = 0;      // how long Lampa was at it the last time

  /** The title of a card of the search (a person, a plugin's own thing: null). */
  function sought(el) {
    var card = el && el.closest ? el.closest('.main-search .card') : null;
    var d = card && card.card_data;
    if (!d || !d.id || !(d.title || d.name) || d.known_for || d.profile_path !== undefined || d.gender !== undefined) return null;
    return d.poster_path || d.backdrop_path ? d : null;
  }

  /** Lampa takes the page off the screen under a search (.wrap: display none). The rail and our sheet are wanted there while
   *  it dissolves; the page itself is not: to lay it out costs a box more than all the rest. */
  function under(me, on) {
    var wrap = slidesOf() && slidesOf().closest('.wrap');
    me.under = on;
    me.list.classList[on ? 'add' : 'remove']('mxo-off');
    if (!wrap) return;
    if (on) wrap.style.setProperty('display', 'flex', 'important');
    else wrap.style.removeProperty('display');
  }

  /** The search dissolves, the picture and the name come up under it; then the card hears of its key. */
  function seek(el, card) {
    var list = render(Lampa.Activity.active());
    var slides = slidesOf();
    var search = el.closest('.scroll.search');
    if (st) stop();
    if (!list || !slides || !slides.contains(list) || !search) return false;
    make();
    clear();
    var me = st = { way: 'open', list: list, panel: null, card: card, search: search, hold: true, born: Date.now() };
    var title = String(card.title || card.name || '').trim();
    me.back = card.backdrop_path || '';
    name(title, sized(title));
    logo(me, card, null);
    ui.img.style.visibility = card.backdrop_path ? '' : 'hidden';
    var src = card.backdrop_path ? env.picture(card) : '';
    if (src && ui.img.getAttribute('src') !== src) ui.img.src = src;
    slides.appendChild(ui.box);
    under(me, true);
    put(ui.bg, { opacity: '1' }); // at once: the search lies over it
    put(ui.shade, { opacity: '1' });
    put(ui.near, { opacity: '0' });
    put(ui.pic, { opacity: src ? '0.01' : '0', transform: FAR });
    put(ui.name, { opacity: '0', transform: 'translate3d(0,' + (30 * u()).toFixed(1) + 'px,0)' });
    put(search, { opacity: '1' });
    window.getComputedStyle(ui.veil).opacity;
    move(search, { opacity: ['0', SEEK_MS] });
    glide(me, SEEK_MS * 0.75); // the name does not come over the letters of the keyboard
    drawn(safe(function () {
      if (st !== me) return;
      // where Lampa's work is longer than the dissolving, the chip finishes that meanwhile; elsewhere it is waited for
      me.timer = setTimeout(safe(function () {
        if (st !== me) return;
        var t = Date.now();
        under(me, false); // Lampa finds everything as it left it
        me.going = ours = true;
        try {
          Lampa.Utils.trigger(el, 'hover:enter');
        } finally {
          ours = false;
        }
        heavy = Date.now() - t;
        if (st === me && me.going) stop(); // it was something else
      }), heavy > SEEK_MS + 60 ? 0 : Math.max(0, SEEK_MS + 30 - (Date.now() - me.born)));
    }));
    return true;
  }

  /** The picture and the name go to where the page has them, after ms. */
  function glide(me, ms) {
    var p = me.panel;
    var at = function () { return Math.max(0, me.starts - Date.now()); };
    me.starts = Date.now() + ms;
    me.there = me.starts + GLIDE_MS;
    if (!me.search) move(ui.bg, { opacity: p ? ['1', 16, ms] : ['1', OUT_MS - 20] });
    var show = safe(function () {
      if (st !== me) return;
      move(ui.pic, { opacity: me.near ? ['1', OUT_MS - 16] : ['1', p && p.pic ? 16 : 320, at()], transform: ['translate3d(0,0,0) scale(1)', GLIDE_MS, at(), GLIDE] });
    });
    if (ui.img.complete && ui.img.naturalWidth) show();
    else ui.img.onload = show;
    if (p && p.pic) {
      // the page's gradients first, then the panel's off: between them the picture is never bare
      move(ui.shade, { opacity: ['1', GLIDE_MS * 0.5, ms] });
      move(ui.near, { opacity: ['0', GLIDE_MS * 0.7, ms + GLIDE_MS * 0.2] });
    } else if (!me.search) move(ui.shade, { opacity: ['1', 16, OUT_MS - 20] }); // when the page's colour lies over the list: it is not as high as that, its edge was seen
    if (me.logo) move(ui.logo, { opacity: ['1', 260, ms], transform: ['translate3d(0,0,0)', GLIDE_MS, ms, GLIDE] });
    else move(ui.name, { opacity: ['1', 220, ms], transform: ['translate3d(0,0,0) scale(1)', GLIDE_MS, ms, GLIDE] });
    me.asked = Date.now();
    me.late = setTimeout(safe(function () {
      if (st === me && !me.came) move(ui.wait, { opacity: ['1', 320] });
    }), ms + PLATES_MS);
  }

  /** Is the page whole? Its first row filled, the remote on its button; neither is waited for longer than WHOLE_MS. */
  function look(me) {
    if (st !== me) return;
    var again = function () { me.timer = setTimeout(safe(function () { look(me); }), 40); };
    var page = me.page;
    if (!page || !page.isConnected || Lampa.Activity.active() !== me.object) return stop();
    var now = Date.now();
    if (now - me.asked > LOST_MS) return reveal(me);
    if (page.classList.contains('activity--load')) return again();
    var ft = env.page(page);
    me.came = me.came || now;
    if (!ft) return now - me.came > 300 ? plain(me) : again(); // nothing came: Lampa's words say it
    var row = ft.rows && ft.rows[0];
    var filled = !row || !row.track || (row.track.children.length > 0 && !row.track.querySelector('.is-ghost'));
    var lit = !!ft.start.querySelector('.focus');
    if (!me.lines) { // as good as unseen: what is there is drawn while the rest is waited for
      seen(me);
      me.lines = linesOf(ft);
      each(me.lines, function (el) {
        put(el, { opacity: '0.01', transform: 'translate3d(0,' + ((el === ft.low ? 60 : 26) * u()).toFixed(1) + 'px,0)', willChange: 'transform, opacity' });
      });
      page.classList.remove('mxo-in');
    }
    if (!(filled && lit) && now - me.came < WHOLE_MS) return again();
    reveal(me, ft); // the chip starts it when all of it is drawn
  }

  /** Has the chip finished with it? (It starts some frames after it was told.) */
  function came(el) {
    for (var k in (el && el.__mxo) || {}) if (el.__mxo[k].playState !== 'finished') return false;
    return true;
  }

  /** fn, when these have come to their places, not before ms and a second later at the latest. */
  function when(me, els, ms, fn) {
    var end = Date.now() + ms + 1000;
    var see = safe(function () {
      if (st !== me) return;
      if (Date.now() < end && !els().every(came)) me.timer = setTimeout(see, 30);
      else fn();
    });
    me.timer = setTimeout(see, Math.max(0, ms));
  }

  /** A page that is not a title's (nothing came, an age to be confirmed): our sheet fades off it. */
  function plain(me) {
    me.page.classList.remove('mxo-in', 'mxo-hold');
    each([ui.bg, ui.pic, ui.shade, ui.name, ui.logo, ui.wait], function (el) { move(el, { opacity: ['0', 180] }); });
    me.timer = setTimeout(function () { if (st === me) stop(); }, 200);
  }

  /** The page's lines, its buttons, its tabs with the row come up one after another. */
  function reveal(me, ft) {
    var lines = me.lines || [];
    var title = ft && ft.start.querySelector('.full-start-new__title');
    var ownLogo = !!title && title.classList.contains('mxu-tlogo');
    var ours = me.logo ? ui.logo : ui.name;
    var a = title && title.getBoundingClientRect();
    var read = function (el) { return el.textContent.replace(/\s+/g, ' ').trim().toLowerCase(); };
    // does the page have the name where ours comes to? (its line over the name may be missing, its name be another)
    me.same = me.logo === ownLogo && !!a && Math.abs(a.top - slidesOf().getBoundingClientRect().top - ours.offsetTop) < 2 && Math.abs(a.height - ours.offsetHeight) < 3 && read(title) === read(ours);
    clearTimeout(me.late);
    move(ui.wait, { opacity: ['0', 120] });
    me.page.classList.remove('mxo-in');
    var low = ft && ft.low && lines.indexOf(ft.low) >= 0 ? ft.low : null;
    each(lines, function (el, i) {
      if (el !== low) move(el, { opacity: ['1', 200, i * STEP_MS], transform: ['translate3d(0,0,0)', WAVE_MS, i * STEP_MS, OUT] });
    });
    if (low) {
      me.low = low;
      row(me, Date.now() + STEP_MS * (lines.length - 1));
    }
    var back = ft && ft.page.querySelector('.full-start__background');
    me.over = Math.max(me.over || 0, Date.now() + WAVE_MS + STEP_MS * lines.length);
    when(me, function () { return [ui.pic, ours]; }, me.there - Date.now(), function () {
      var t = Date.now();
      // the page's own picture takes over when it is there
      (function wait() {
        if (st !== me) return;
        if (back && back.getAttribute('src') && !back.complete && Date.now() - t < 3000) me.timer = setTimeout(safe(wait), 60);
        else settle(me);
      })();
    });
  }

  /** The tabs and the row under them come once, whole: plates came first and the pictures one by one into them. */
  function row(me, from) {
    var end = from + ROW_MS;
    (function wait() {
      if (st !== me || !me.low) return;
      if (Date.now() < end && window.MxBones && window.MxBones.wanted(me.low)) me.rowTimer = setTimeout(safe(wait), 40);
      else lowIn(me, Math.max(0, from - Date.now()));
    })();
  }

  function lowIn(me, after) {
    var el = me.low;
    me.low = null;
    clearTimeout(me.rowTimer);
    if (!el) return;
    if (window.MxBones) window.MxBones.here(el); // those that are here are simply on it
    move(el, { opacity: ['1', 200, after], transform: ['translate3d(0,0,0)', WAVE_MS, after, OUT] });
    me.over = Math.max(me.over || 0, Date.now() + after + WAVE_MS);
  }

  /** Ours are in their places: the page's own take over, the same picture in the same place. */
  function settle(me) {
    me.page.classList.toggle('mxo-other', !me.same); // another name than the card's: ours goes, the page's comes
    me.page.classList.remove('mxo-hold');
    if (!me.same) move(me.logo ? ui.logo : ui.name, { opacity: ['0', 120] });
    me.timer = setTimeout(safe(function () {
      if (st !== me) return;
      drop();
      (function rest() {
        if (st !== me) return;
        if (me.low) me.timer = setTimeout(safe(rest), 40);
        else when(me, function () { return me.lines || []; }, me.over - Date.now(), stop);
      })();
    }), me.same ? 60 : 280);
  }

  // ---- «Back» from a title's page

  /** Is it a title's page over another one that is still there? */
  /** any: not a title's page only (from there to the search). */
  function backable(any) {
    var all = Lampa.Activity.all();
    var cur = all[all.length - 1];
    var prev = all[all.length - 2];
    if (!cur || (!any && cur.component !== 'full') || !prev || !render(prev) || !render(cur)) return null;
    if (/\b(search|selectbox|settings|menu|modal|player)--(open|viewing)\b/.test(document.body.className)) return null;
    var name = (Lampa.Controller.enabled() || {}).name;
    if (env.tvBox && /^mxu_f/.test(name)) return null; // «Back» there goes up to the page's buttons first
    if (['full_start', 'mxu_ftabs', 'mxu_frow', 'content', any ? 'items_line' : ''].indexOf(name) < 0) return null;
    return { cur: cur, prev: prev, page: render(cur), list: render(prev) };
  }

  function back(way, run) {
    var copy = window.MxBack && window.MxBack.copy && window.MxBack.copy(way.cur);
    if (copy) return toSearch(way, run, copy);
    var page = way.page;
    var list = way.list;
    var slides = slidesOf();
    if (st) stop();
    if (!slides || !slides.contains(page)) return run();
    make();
    clear();
    var ft = env.page(page);
    var card = way.cur.card || way.cur.movie || {};
    var p = list.classList.contains('mxo-out') ? panelOf(list, card) : null;
    if (!p) list.classList.remove('mxo-out');
    var me = st = { way: 'back', list: list, page: page, panel: p, prev: way.prev, hold: true, born: Date.now() };
    var lift = (ft && ft.lift) || 0;
    var title = ft && ft.start.querySelector('.full-start-new__title');
    var up = lift ? 'translate3d(0,' + (-lift) + 'px,0)' : 'translate3d(0,0,0)';
    var pic = ft && ft.page.querySelector('.full-start__background');
    pic = pic && pic.complete && pic.naturalWidth ? pic.src : '';
    ui.img.style.visibility = pic ? '' : 'hidden';
    if (pic && ui.img.src !== pic) ui.img.src = pic;
    var both = !!(p && pic && p.file && p.file === file(pic));
    if (title && title.classList.contains('mxu-tlogo')) title = null; // a logo goes with the page's lines
    if (title) name(title.textContent.trim(), p ? p.fit : sized(title.textContent.trim()));
    slides.insertBefore(ui.box, page); // under the page, over the list
    put(ui.bg, { opacity: '1' });
    put(ui.pic, { opacity: pic ? '1' : '0', transform: up + ' scale(1)' });
    put(ui.near, { opacity: '0' });
    put(ui.shade, { opacity: '1', transform: up });
    put(ui.name, { opacity: title ? '1' : '0', transform: up });
    drawn(safe(function () {
      if (st !== me) return;
      page.classList.add('mxo-gone'); // tv.css: the picture and the name are ours now
      var right = ft && ft.start.querySelector('.full-start-new__right');
      me.lines = [];
      if (right) {
        me.lines.push(right);
        move(right, { opacity: ['0', 110] });
      }
      if (ft && ft.low) {
        me.lines.push(ft.low);
        move(ft.low, { opacity: ['0', 120], transform: ['translate3d(0,' + (44 * u()).toFixed(1) + 'px,0)', 160, 0, OUT] });
      }
      if (both) {
        move(ui.pic, { transform: [NEAR, HOME_MS, 0, GLIDE] });
        move(ui.near, { opacity: ['1', HOME_MS * 0.6] });
        move(ui.shade, { opacity: ['0', HOME_MS * 0.5, HOME_MS * 0.4], transform: ['translate3d(0,0,0)', HOME_MS, 0, GLIDE] });
        ui.veil.classList.add('is-low'); // the rows come back through the picture, it has nothing to hide of it
        move(ui.veil, { opacity: ['1', HOME_MS - 60] });
      } // another one: it stays till the list is there under it
      if (both && p.same && title) move(ui.name, { transform: [nameAt(p), HOME_MS, 0, GLIDE] });
      else move(ui.name, { opacity: ['0', 120] });
      me.both = both;
      me.there = Date.now() + (both ? HOME_MS : OUT_MS);
      drawn(safe(function () {
        if (st !== me) return;
        page.classList.add('mxo-keep', 'mxo-top'); // it is seen till its lines have left
        ui.box.style.zIndex = '2'; // the list under it comes back to the screen
        run();
        if (st !== me) return;
        me.hold = false;
        if (Lampa.Activity.active() !== me.prev) return stop();
        frames(2, safe(function () {
          if (st === me) when(me, function () { return [ui.pic, ui.name]; }, me.there - Date.now(), function () { home(me); });
        }));
      }));
    }));
  }

  /** The list is there again: its rows come up, its words come back. */
  function home(me) {
    if (me.both) {
      put(ui.bg, { opacity: '0' });
      put(ui.shade, { opacity: '0' });
      each([ui.pic, ui.veil], function (el) { move(el, { opacity: ['0', 200] }); });
    } else each([ui.bg, ui.pic, ui.shade], function (el) { move(el, { opacity: ['0', 200] }); });
    me.list.classList.remove('mxo-out');
    me.timer = setTimeout(function () { if (st === me) stop(); }, 240);
  }

  // ---- «Back» to the search

  var heavyBack = 0;

  /** The page's words go, a copy of the search as it was left comes over the picture; Lampa's own is put together under
   *  it and takes its place when it is whole (back.js says when: landed). */
  function toSearch(way, run, copy) {
    if (st) stop();
    var page = way.page;
    var me = st = { way: 'search', list: way.list, page: page, copy: copy, prev: way.prev, hold: true, born: Date.now(), lines: [] };
    var ft = env.page(page);
    var right = ft && ft.start.querySelector('.full-start-new__right');
    if (right) {
      me.lines.push(right);
      move(right, { opacity: ['0', 110] });
    }
    if (ft && ft.low) {
      me.lines.push(ft.low);
      move(ft.low, { opacity: ['0', 120], transform: ['translate3d(0,' + (44 * u()).toFixed(1) + 'px,0)', 160, 0, OUT] });
    }
    drawn(safe(function () {
      if (st !== me) return;
      put(copy, { opacity: '0.01' }); // drawn before it comes
      window.MxBack.lay(copy, !env.tvBox);
      frames(2, safe(function () {
        if (st !== me) return;
        move(copy, { opacity: ['1', SEEK_MS, Math.max(0, me.born + 90 - Date.now())] });
        var end = Math.max(Date.now(), me.born + 90) + SEEK_MS + 30;
        drawn(safe(function () {
          if (st !== me) return;
          me.timer = setTimeout(safe(function () {
            if (st !== me) return;
            var t = Date.now();
            if (!env.tvBox) copy.style.zIndex = '50'; // over the search that comes, under the bars that come over it
            window.MxBack.mask(copy, true);
            try {
              run();
            } finally {
              window.MxBack.mask(copy, false);
            }
            heavyBack = Date.now() - t;
            if (st !== me) return;
            if (Lampa.Activity.active() !== me.prev || !document.body.classList.contains('search--open')) return stop();
            me.timer = setTimeout(safe(function () { if (st === me) landed(); }), ANEW_MS);
          }), heavyBack > SEEK_MS + 60 ? 0 : Math.max(0, end - Date.now()));
        }));
      }));
    }));
  }

  /** The search is there, the remote on its card. Its pictures are waited for a little, then the copy goes. */
  function landed() {
    var me = st;
    if (!me || me.way !== 'search') return;
    me.hold = false;
    clearTimeout(me.timer);
    var t = Date.now();
    (function wait() {
      if (st !== me) return;
      if (Date.now() - t < 700 && document.querySelector('.main-search .search__results .mxb-wait')) me.timer = setTimeout(safe(wait), 40);
      else frames(2, safe(function () {
        if (st !== me) return;
        move(me.copy, { opacity: ['0', 140] });
        var gone = function () { if (st === me) stop(); };
        var run = me.copy.__mxo && me.copy.__mxo.opacity;
        if (run) run.onfinish = gone; // (it starts when the screen has it)
        me.timer = setTimeout(gone, run ? 1200 : 170);
      }));
    })();
  }

  // ---- when

  function able(object) {
    return !!object && object.component === 'full' && !!(object.card || object.movie) && !!(object.card || object.movie).id;
  }

  var calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function start(e) {
    if (env || !e || e.lite || (calm && calm.matches) || !window.requestAnimationFrame) return;
    env = e;
    var A = Lampa.Activity;
    var push = A.push;
    var backward = A.backward;
    var enter = function (e) {
      pressed = Date.now();
      if (ours) return;
      var card = sought(e.target);
      if (!card || !(busy() || seek(e.target, card))) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // it is told when the search has gone (seek)
    };
    if (e.tvBox) document.addEventListener('hover:enter', enter, true);
    if (e.tvBox) A.push = function (object) {
      var self = this;
      var args = arguments;
      var go = function () { return push.apply(self, args); };
      if (st && st.going) { // from the search
        var me = st;
        me.going = false;
        if (able(object) && String((object.card || object.movie).id) === String(me.card.id)) {
          me.object = object;
          me.search = null; // Lampa has thrown it away
          try {
            build(me, go);
          } catch (x) {
            stop();
          }
          return;
        }
        stop();
        return go();
      }
      if (busy()) return; // the second OK of a double press
      if (!able(object) || Date.now() - pressed > 250 || /\b(search|selectbox|settings|menu|modal|player)--(open|viewing)\b/.test(document.body.className)) {
        if (st) stop();
        return go();
      }
      try {
        open(object, go);
      } catch (x) {
        stop();
        go();
      }
    };
    // «Back»: a key in a browser, the browser's history in the app (Lampa hears that one before us in some of them)
    var keyed = 0;
    var wayBack = function (touched) {
      var way = e.tvBox && touched ? backable() : null;
      if (way) return way;
      way = backable(true);
      return way && window.MxBack && window.MxBack.copied(way.cur) ? way : null;
    };
    var popped = null; // the step of the history that Lampa has answered
    var pop = function () {
      var e = window.event;
      return e && e.type === 'popstate' ? e : null;
    };
    // whatever it did with it (a window closed, the remote went up to the page's buttons): one press is one step
    if (A.listener) A.listener.follow('popstate', function () { if (pop()) popped = pop(); });
    A.backward = function () {
      var self = this;
      var args = arguments;
      var go = function () { return backward.apply(self, args); };
      if (passing) return go();
      if (pop()) popped = pop();
      if (busy()) return;
      var way = wayBack(pop() || Date.now() - keyed < 80);
      if (!way) {
        if (st) stop();
        return go();
      }
      back(way, go);
    };
    window.addEventListener('keydown', function (e) {
      keyed = Date.now();
      if (st && st.way === 'search' && !st.hold) stop(); // the remote goes on: the search itself is under its copy
      if (st && st.low) lowIn(st, 0); // the remote may go there: it is waited for no longer
      if (!busy()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    window.addEventListener('popstate', function (e) {
      if (passing || popped === e) return;
      var way = busy() ? null : wayBack(true);
      if (!way) return;
      e.stopImmediatePropagation();
      back(way, function () {
        passing = true;
        try {
          window.dispatchEvent(typeof PopStateEvent === 'function' ? new PopStateEvent('popstate', { state: null }) : new Event('popstate'));
        } finally {
          passing = false;
        }
      });
    }, true);
    // a hand on the results: they are under the copy
    ['wheel', 'mousedown', 'touchstart'].forEach(function (name) {
      window.addEventListener(name, function () { if (st && st.way === 'search' && !st.hold) stop(); }, { capture: true, passive: true });
    });
    var L = Lampa.Layer;
    if (e.tvBox && L && typeof L.visible === 'function') {
      var visible = L.visible;
      lampaSees = function (where) { visible.call(L, where); };
      L.visible = function (where) {
        if (st && st.way === 'open' && !st.seen && where && where.nodeType === 1 && render(st.object) && render(st.object).contains(where)) st.unseen = render(st.object);
        else visible.apply(this, arguments);
      };
    }
    // a page that came back some other way («Главная» in the rail, a script) is whole
    Lampa.Listener.follow('activity', function (e) {
      if (pop()) popped = pop();
      if (!e || e.type !== 'start') return;
      var slide = render(e.object);
      if (slide && slide.classList.contains('mxo-out') && !(st && st.way === 'back' && st.list === slide)) slide.classList.remove('mxo-out');
      if (st && st.way === 'open' && !st.hold && e.object !== st.object) stop();
    });
    window.addEventListener('resize', function () { if (st) stop(); });
  }

  window.MxOpen = {
    start: start,
    /** Is this title's page being opened under the sheet? Its first screen is the sheet then (movixio-ui.js ghostTitle). */
    covers: function (object) { return !!st && st.way === 'open' && st.object === object; },
    state: function () { return st; },
    /** Are the ways to the search and back gone here (back.js keeps a copy of it then)? */
    copies: function () { return !!env; },
    /** A title is being opened from the search under the sheet: the search needs no copy over it. */
    going: function () { return !!st && !!st.going; },
    landed: safe(landed),
    /** The picture of it that is on the screen already: the page keeps it (movixio-ui.js fillGaps). */
    pictured: function (object) {
      return st && st.way === 'open' && st.object === object && st.back && ui.img.complete && ui.img.naturalWidth > 0 ? st.back : '';
    },
    /** And its address: from there the page has it at once, Lampa's own address would have it fetched and decoded again. */
    source: function (object) { return this.pictured(object) ? ui.img.src : ''; },
    /** The size of a title's name on its page and the lines it takes; null: not by its letters (their font is not here yet,
     *  a word is longer than the line). */
    size: function (text) {
      if (!env || !text || !loaded(text)) return null;
      var s = sized(text);
      return s.lines ? { px: s.px, lines: s.lines.length, box: s.box } : null;
    },
    /** The panel's name over the rows: { step (0…2), lines }; null as above. */
    panel: function (text) {
      if (!env || !text || !loaded(text)) return null;
      var p = sized(text).panel || shown(text);
      return p ? { step: p.step, lines: p.lines.length } : null;
    }
  };
})();
