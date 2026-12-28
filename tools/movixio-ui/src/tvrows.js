// A TV's page of rows (the main page, a section), drawn so that a weak box keeps up with the remote (window.MxRows).
//
// Lampa keeps every row and every card of such a page on the screen's tree, and a key makes it look for the next card
// among all of them, restyle, measure and slide: 100-250 ms on an ordinary box, a dozen frames a second. Here the page
// has two layers. Lampa's own rows go on living, but the browser neither lays them out nor paints them (.mxu-under).
// What is seen is the stage: copies of the rows around the one in focus, the same markup, so the same look. A key moves
// the stage at once: two class names and one transform. When the remote rests, Lampa is told where it is, by its own
// ways (the row's toggle, the card's focus): the panel, the plugins, the menus, the way back work as they did.
//
// Anything unusual (a row that is not Lampa's, an error in here) gives the page back to Lampa as it was.
(function () {
  'use strict';

  var HELD_MS = 130;  // keys closer than this are one key held down
  var REST_MS = 150;  // no key for so long: Lampa is told (a held key comes every 40-110 ms)
  var AHEAD = 2;      // rows drawn under the one in focus
  var BEHIND = 1;     // and over it
  var FEED = 4;       // so many rows are kept ready under it
  var CARDS = 8;      // so many cards to the right have their pictures

  var env = null;

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function now() {
    return Date.now();
  }

  // ---- copies

  // (mxb-…: how far a picture is on its way, skeleton.js; a copy has its own way)
  var LAMPAS = /(^|\s)(selector|layer--visible|layer--render|focus|hover|animate-trigger-enter|mxb-wait|mxb-come|mxb-tile)(?=\s|$)/g;
  var OWN = /(^|\s)(mxb-wait|mxb-come|mxb-tile)(?=\s|$)/g;
  var MARKED = '.selector, .layer--visible, .layer--render, .focus, .hover, .mxb-wait, .mxb-come, .mxb-tile, [style*="visibility"]';

  function plainClass(s) {
    return s.replace(LAMPAS, ' ').replace(/\s+/g, ' ').replace(/^ | $/g, '');
  }

  /** Lampa hides the cards that are far away. */
  function plainStyle(s) {
    return s.replace(/(^|;)\s*visibility\s*:[^;]*(;|$)/i, '$1').replace(/^\s+|\s+$/g, '');
  }

  function plain(el) {
    var c = el.getAttribute('class');
    if (c) el.setAttribute('class', plainClass(c));
    var s = el.getAttribute('style');
    if (s) el.setAttribute('style', plainStyle(s));
  }

  /** A copy that Lampa takes for nothing of its own: no key and no picture loader finds it. */
  function twin(real, deep) {
    var copy = real.cloneNode(deep !== false);
    plain(copy);
    if (deep !== false) {
      each(copy.querySelectorAll(MARKED), plain);
      pictures(copy);
    }
    return copy;
  }

  /** The copy's pictures come in like everybody's, not half drawn (skeleton.js). */
  function pictures(copy) {
    if (window.MxBones && window.MxBones.soft) window.MxBones.soft(copy);
  }

  /** The copy as its original is now; what is the same is not touched (a picture would be decoded again). */
  function same(real, copy) {
    var i;
    var list = real.attributes;
    for (i = 0; i < list.length; i++) {
      var name = list[i].name;
      var value = name === 'class' ? plainClass(list[i].value) : name === 'style' ? plainStyle(list[i].value) : list[i].value;
      var has = copy.getAttribute(name) || '';
      if (name === 'class') {
        if (plainClass(has) !== value) copy.setAttribute(name, (value + ' ' + (has.match(OWN) || []).join(' ')).replace(/\s+/g, ' ').trim());
      } else if (has !== value) {
        copy.setAttribute(name, value);
        if (name === 'src' && copy.nodeName === 'IMG' && copy.parentNode) pictures(copy.parentNode);
      }
    }
    list = copy.attributes;
    for (i = list.length - 1; i >= 0; i--) if (!real.hasAttribute(list[i].name)) copy.removeAttribute(list[i].name);
    var a = real.firstChild;
    var b = copy.firstChild;
    while (a) {
      var next = b && b.nextSibling;
      if (!b) copy.appendChild(a.nodeType === 1 ? twin(a) : a.cloneNode(false));
      else if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) copy.replaceChild(a.nodeType === 1 ? twin(a) : a.cloneNode(false), b);
      else if (a.nodeType === 1) same(a, b);
      else if (a.nodeValue !== b.nodeValue) b.nodeValue = a.nodeValue;
      a = a.nextSibling;
      b = next;
    }
    while (b) {
      var gone = b;
      b = b.nextSibling;
      copy.removeChild(gone);
    }
  }

  // ---- the stage of a page

  function lampas(line) {
    return !!line && !!line.items && !!line.data && typeof line.emit === 'function' && typeof line.toggle === 'function' &&
      !!line.scroll && typeof line.scroll.render === 'function' && !!line.scroll.render(true).querySelector('.scroll__body');
  }

  function make(comp) {
    var under = comp.scroll.render(true);
    var content = under.querySelector('.scroll__content');
    var body = content && content.querySelector('.scroll__body');
    if (!body || !under.parentNode) return null;
    for (var i = 0; i < comp.items.length; i++) if (!lampas(comp.items[i])) return null;

    var st = {
      comp: comp, under: under, realBody: body, page: under.closest('.activity'), box: twin(under, false), content: twin(content, false), body: twin(body, false),
      rows: [], at: 0, on: false, told: null, line: null, telling: false, keyAt: 0, rest: 0, timer: 0, fed: -1, y: 0, tops: false, size: null, dead: false, moves: []
    };
    st.box.className += ' mxu-stage';
    st.box.removeAttribute('style');
    st.body.removeAttribute('style');
    st.content.appendChild(st.body);
    st.box.appendChild(st.content);
    st.at = Math.max(0, Math.min(comp.active || 0, comp.items.length - 1));
    st.resize = guard(st, function () {
      if (document.body.contains(st.page)) return fresh(st);
      st.dead = true; // the page is gone
      window.removeEventListener('resize', st.resize);
    });
    try {
      set(st);
    } catch (e) {
      off(st, e);
      return null;
    }
    return st;
  }

  function set(st) {
    gather(st);
    if (!st.rows.length) throw new Error('no rows');
    each(st.rows, function (r) { r.i = placeOf(r); });
    st.under.parentNode.insertBefore(st.box, st.under); // before it: who looks for the focus finds what is seen first
    st.under.classList.add('mxu-under');
    hush(st, st.comp.scroll);
    st.watch = new MutationObserver(guard(st, function (list) { changed(st, list); }));
    st.watch.observe(st.realBody, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'src', 'data-src', 'data-mxu-gone'] });
    window.addEventListener('resize', st.resize);
    pointer(st);
    show(st, st.rows[st.at]);
    go(st, st.at, true);
    soon(st, 0);
  }

  /** Lampa's list under the stage does not scroll: nobody sees it, and to scroll it has to measure all of it. */
  function hush(st, scroll) {
    if (scroll.__mxuHush) return;
    scroll.__mxuHush = { update: scroll.update, immediate: scroll.immediate };
    scroll.update = function () {};
    scroll.immediate = function () {};
    st.moves.push(scroll);
  }

  /** The page is Lampa's again, as it is on any other device. */
  function off(st, why) {
    if (st.dead) return;
    st.dead = true;
    st.comp.__mxuStage = null;
    st.comp.__mxuNoStage = true;
    if (why) console.warn('movixio-ui: rows', why);
    clearTimeout(st.rest);
    clearTimeout(st.timer);
    if (st.watch) st.watch.disconnect();
    window.removeEventListener('resize', st.resize);
    each(st.moves, function (s) {
      s.update = s.__mxuHush.update;
      s.immediate = s.__mxuHush.immediate;
      s.__mxuHush = null;
    });
    st.under.classList.remove('mxu-under');
    if (st.box.parentNode) st.box.parentNode.removeChild(st.box);
    if (st.on && st.comp.items[st.comp.active]) {
      st.on = false;
      st.comp.items[st.comp.active].toggle();
    }
  }

  function guard(st, fn) {
    return function () {
      if (st.dead) return;
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        off(st, e);
      }
    };
  }

  function active(st) {
    return !st.dead && !!st.page && st.page.classList.contains('activity--active') && !document.hidden;
  }

  // ---- rows

  /** The rows as they stand in Lampa's page (Sync may put one on top of an open page). */
  function gather(st) {
    var rows = [];
    var here = st.rows[st.at];
    each(st.realBody.children, function (el) {
      var r = null;
      each(st.rows, function (x) { if (x.real === el) r = x; });
      if (!r) each(st.comp.items, function (line) {
        if (r || !line || !line.render || line.render(true) !== el) return;
        if (!lampas(line)) throw new Error('a row that is not Lampa\'s');
        r = row(st, line, el);
      });
      if (r) rows.push(r);
    });
    each(st.rows, function (r) { if (rows.indexOf(r) < 0 && r.el.parentNode) r.el.parentNode.removeChild(r.el); });
    var next = st.body.firstChild;
    each(rows, function (r) {
      if (r.el === next) next = next.nextSibling;
      else st.body.insertBefore(r.el, next);
    });
    var at = here ? rows.indexOf(here) : -1;
    st.rows = rows;
    st.at = at >= 0 ? at : Math.max(0, Math.min(st.at, rows.length - 1));
    st.tops = false;
  }

  function row(st, line, real) {
    var el = twin(real, false);
    var known = 0;
    each(st.rows, function (r) { if (r.h) known = r.h; });
    el.classList.add('mxu-seen');
    el.style.boxSizing = 'border-box';
    if (known) el.style.height = known + 'px';
    hush(st, line.scroll);
    return {
      line: line, real: real, realTrack: line.scroll.render(true).querySelector('.scroll__body'), el: el, parts: null, track: null, cards: [], i: 0, x: 0, top: 0, h: 0,
      shown: false, stale: false, head: false, geo: null, full: false
    };
  }

  function hitOf(el) {
    return el.classList.contains('selector') ? el : el.querySelector('.selector');
  }

  /** The card Lampa has in this row. */
  function placeOf(r) {
    var n = 0;
    each(r.realTrack.children, function (el, i) { if (r.line.last && hitOf(el) === r.line.last) n = i; });
    return n;
  }

  /** The row's copy goes on the stage. */
  function show(st, r) {
    if (!r || r.shown) return false;
    if (!r.parts) {
      var copy = twin(r.real);
      r.track = copy.querySelector('.items-line__body .scroll__body');
      if (!r.track) throw new Error('a row without a list');
      r.track.removeAttribute('style');
      r.cards = [];
      var kids = r.realTrack.children;
      each(r.track.children, function (el, i) { r.cards.push({ real: kids[i], hit: hitOf(kids[i]), el: el, stale: false }); });
      r.parts = [];
      while (copy.firstChild) {
        r.parts.push(copy.firstChild);
        r.el.appendChild(copy.firstChild);
      }
      r.stale = r.head = false;
      r.i = Math.max(0, Math.min(r.i, r.cards.length - 1));
    } else {
      each(r.parts, function (p) { r.el.appendChild(p); });
      renew(st, r);
    }
    r.el.style.height = '';
    r.shown = true;
    r.geo = null;
    st.tops = false;
    r.x = 1; // its place is counted when it is asked for
    slide(st, r, true);
    return true;
  }

  function hide(st, r) {
    if (!r.shown) return;
    r.h = r.el.offsetHeight || r.h;
    r.el.style.height = r.h + 'px';
    each(r.parts, function (p) { if (p.parentNode) p.parentNode.removeChild(p); });
    r.shown = false;
  }

  /** What changed in Lampa's row since it was copied: new cards, marks, pictures. */
  function renew(st, r) {
    if (!r.parts) return;
    if (r.stale) {
      r.stale = false;
      var kids = r.realTrack.children;
      var cards = [];
      var spot = r.cards[r.i];
      each(kids, function (el) {
        var c = null;
        each(r.cards, function (x) { if (x.real === el) c = x; });
        cards.push(c || { real: el, hit: hitOf(el), el: twin(el), stale: false });
      });
      each(r.cards, function (c) { if (cards.indexOf(c) < 0 && c.el.parentNode) c.el.parentNode.removeChild(c.el); });
      var next = r.track.firstChild;
      each(cards, function (c) {
        if (c.el === next) next = next.nextSibling;
        else r.track.insertBefore(c.el, next);
      });
      r.cards = cards;
      var i = spot ? cards.indexOf(spot) : -1;
      r.i = i >= 0 ? i : Math.max(0, Math.min(r.i, cards.length - 1));
      r.geo = null;
    }
    if (r.head) {
      r.head = false;
      var a = r.real.querySelector('.items-line__head');
      var b = r.el.querySelector('.items-line__head');
      if (a && b) same(a, b);
      var cls = plainClass(r.real.className + ' mxu-seen');
      if (r.el.className !== cls) r.el.className = cls;
      st.tops = false;
    }
    each(r.cards, function (c) {
      if (!c.stale) return;
      c.stale = false;
      var lit = c.el.classList.contains('focus');
      var was = c.el.className;
      same(c.real, c.el);
      if (lit) c.el.classList.add('focus');
      if (was !== c.el.className) r.geo = null;
    });
  }

  function changed(st, list) {
    each(list, function (m) {
      if (m.target === st.realBody) {
        if (m.type === 'childList') st.anew = true;
        return;
      }
      // the focus going by, Lampa hiding what is far: nothing of that is on the copy
      if (m.type === 'attributes' && m.oldValue !== null) {
        var tidy = m.attributeName === 'class' ? plainClass : m.attributeName === 'style' ? plainStyle : null;
        if (tidy && tidy(m.oldValue) === tidy(m.target.getAttribute(m.attributeName) || '')) return;
      }
      var kid = null;
      var el = m.target;
      while (el && el.parentNode !== st.realBody) {
        kid = el;
        el = el.parentNode;
      }
      if (!el) return;
      each(st.rows, function (r) {
        if (r.real !== el) return;
        if (m.target === r.realTrack) {
          if (m.type === 'childList') r.stale = true;
          return;
        }
        if (!r.realTrack.contains(m.target)) {
          if (m.type !== 'attributes' || m.target === r.real || !/scroll/.test(m.target.className)) r.head = true;
          return;
        }
        kid = m.target;
        while (kid.parentNode !== r.realTrack) kid = kid.parentNode;
        each(r.cards, function (c) { if (c.real === kid) c.stale = true; });
      });
    });
    if (st.anew || st.rows.some(waits)) soon(st, 30);
  }

  function waits(r) {
    return r.shown && (r.stale || r.head || r.cards.some(function (c) { return c.stale; }));
  }

  // ---- places

  function sizes(st, r) {
    if (st.size) return st.size;
    var content = r.track.parentNode;
    var s = window.getComputedStyle(content);
    var v = window.getComputedStyle(st.content);
    st.size = { w: content.offsetWidth, pad: parseFloat(s.paddingLeft) || 0, box: content.parentNode.offsetWidth, h: st.box.offsetHeight, top: parseFloat(v.paddingTop) || 0 };
    return st.size;
  }

  function geometry(r) {
    if (r.geo) return r.geo;
    var first = r.cards[0];
    var base = first && first.el.offsetParent !== r.track ? r.track.offsetLeft : 0;
    r.geo = r.cards.map(function (c) { return [c.el.offsetLeft - base, c.el.offsetWidth]; });
    return r.geo;
  }

  /** Lampa's own rule (Scroll.update): the card in the middle, no further than the row's ends. */
  function slide(st, r, still) {
    if (!r.shown || !r.cards.length || !document.body.contains(r.track)) return;
    var x = 0;
    if (r.i > 0) {
      var s = sizes(st, r);
      var g = geometry(r);
      var it = r.line.params && r.line.params.items;
      x = Math.min(0, it && it.align_left ? -g[r.i][0] : s.w / 2 - g[r.i][1] / 2 - s.pad - g[r.i][0]);
      if (whole(r)) {
        var last = g[g.length - 1];
        x = Math.max(-(Math.max(last[0] + last[1] + s.pad * 2, s.box) - s.box), x);
      }
      x = Math.round(x);
    }
    if (x === r.x) return;
    r.x = x;
    move(r.track, 'translate3d(' + x + 'px, 0px, 0px)', still);
  }

  function move(el, to, still) {
    if (still) el.classList.add('notransition');
    el.style.webkitTransform = to;
    el.style.transform = to;
    if (still) setTimeout(function () { el.classList.remove('notransition'); }, 40);
  }

  function tops(st) {
    if (st.tops) return;
    st.tops = true;
    var base = st.rows.length && st.rows[0].el.offsetParent !== st.body ? st.body.offsetTop : 0;
    each(st.rows, function (r) {
      r.top = r.el.offsetTop - base;
      if (r.shown) r.h = r.el.offsetHeight;
    });
    st.all = st.body.offsetHeight;
  }

  function lift(st, still) {
    var r = st.rows[st.at];
    if (!r || !r.track) return;
    var s = sizes(st, r);
    tops(st);
    var y = Math.min(0, -r.top);
    if (!(st.comp.loaded && st.comp.loaded.length)) y = Math.max(-(Math.max(st.all + s.top * 2, s.h) - s.h), y);
    y = Math.round(y);
    if (y === st.y) return;
    st.y = y;
    move(st.body, 'translate3d(0px, ' + y + 'px, 0px)', still);
  }

  /** The window or the interface got another size. */
  function fresh(st) {
    st.size = null;
    st.tops = false;
    each(st.rows, function (r) {
      r.geo = null;
      if (r.shown) slide(st, r, true);
    });
    lift(st, true);
  }

  // ---- the remote

  function light(r, on) {
    var c = r && r.cards[r.i];
    if (c) c.el.classList[on ? 'add' : 'remove']('focus');
  }

  /** The row in focus: it goes to the top, the next one is there under it. */
  function go(st, n, still) {
    var from = st.rows[st.at];
    if (from) light(from, false);
    st.at = n;
    var r = st.rows[n];
    show(st, r);
    show(st, st.rows[n + 1]);
    if (st.on) light(r, true);
    lift(st, still);
    remember(st);
  }

  /** Lampa's own marks of the place: whoever asks for it before the remote rests finds the right one. */
  function remember(st) {
    var r = st.rows[st.at];
    var c = r && r.cards[r.i];
    if (!c) return;
    r.line.last = c.hit;
    r.line.active = r.i;
    st.comp.active = Math.max(0, st.comp.items.indexOf(r.line));
  }

  function step(st, dir) {
    var r = st.rows[st.at];
    var n = r.i + dir;
    if (n < 0) {
      if (now() - st.keyAt < HELD_MS) { // a held ← stops at the first card; the menu opens with a press of its own
        st.keyAt = now();
        return;
      }
      tell(st);
      return r.line.emit('left');
    }
    if (n >= r.cards.length && grow(r, n)) renew(st, r);
    if (n >= r.cards.length || !r.cards[n].hit) return;
    light(r, false);
    r.i = n;
    light(r, true);
    slide(st, r);
    remember(st);
    resting(st);
  }

  function climb(st, dir) {
    var n = st.at + dir;
    if (st.anew) {
      st.anew = false;
      gather(st);
      n = st.at + dir;
    }
    while (st.rows[n] && show(st, st.rows[n]) && !st.rows[n].cards.length) n += dir; // a row with nothing in it
    if (n < 0) {
      st.comp.active = 0;
      return st.rows[0].line.emit('up');
    }
    if (!st.rows[n] || !st.rows[n].cards.length) return feed(st, true);
    go(st, n);
    resting(st);
  }

  /** «Back» in the rows of the main page: up to its big picture first (from there Lampa asks whether to leave). */
  function home(st) {
    if (!st.rows.length || !env.hero || !env.hero()) return false;
    if (st.at > 0) go(st, 0);
    st.comp.active = 0;
    st.rows[0].line.emit('up');
    return true;
  }

  function resting(st, ms) {
    st.keyAt = now();
    clearTimeout(st.rest);
    st.rest = setTimeout(guard(st, function () { tell(st); }), ms === undefined ? REST_MS : ms);
    soon(st, 0);
  }

  /** Lampa learns where the remote is, the way it always does. */
  function tell(st) {
    clearTimeout(st.rest);
    if (!st.on) return;
    var r = st.rows[st.at];
    var c = r && r.cards[r.i];
    if (!c || !c.hit || st.told === c.hit) return;
    st.told = c.hit;
    remember(st);
    var C = Lampa.Controller;
    var own = C.collectionFocus;
    // Lampa first asks whether the card is seen (offsetParent), and that lays out all of its page under the stage
    var focus = function (el, html) {
      var nav = window.Navigator;
      var it = el && el.jquery ? el[0] : el;
      if (!it || !nav || typeof nav.focus !== 'function') return own.apply(C, arguments);
      if (nav.focus(it)) return;
      // a quick walk is ahead of Lampa: it has not heard of this card yet, and the panel would tell of another one
      if (typeof nav.multiAdd === 'function') nav.multiAdd([it]);
      if (!nav.focus(it)) own.apply(C, arguments);
    };
    if (st.line === r.line) return focus(c.hit, r.line.scroll.render(true));
    st.line = r.line;
    st.telling = true;
    C.collectionFocus = focus;
    try {
      r.line.toggle();
    } finally {
      C.collectionFocus = own;
      st.telling = false;
    }
  }

  function enter(st, line) {
    var n = -1;
    var find = function () { each(st.rows, function (r, i) { if (r.line === line) n = i; }); };
    find();
    if (n < 0) {
      gather(st);
      find();
    }
    if (n < 0) return false;
    var first = !st.on;
    st.lit = false;
    if (first) {
      Lampa.Controller.clear(); // whatever had the focus (the menu, the hero) has it no more
      st.size = null;
      each(st.rows, function (r) { r.geo = null; });
    }
    st.on = true;
    st.told = st.line = null;
    var r = st.rows[n];
    show(st, r);
    light(r, false);
    r.i = Math.min(placeOf(r), Math.max(0, r.cards.length - 1));
    slide(st, r);
    go(st, n);
    resting(st);
    return true;
  }

  function leave(st) {
    clearTimeout(st.rest);
    // left for a title's page: the card stays lit, the remote is on it again after «Back». To put its light out is to
    // paint the row anew in the middle of the way to the page, 80 ms of a box's chip for what nobody sees (tvopen.js)
    var way = window.MxOpen && window.MxOpen.state();
    st.lit = !!way && way.way === 'open';
    if (!st.lit) light(st.rows[st.at], false);
    st.on = false;
    st.told = st.line = null;
  }

  /** A row's controller on its way into Lampa: the keys are the stage's. */
  function control(obj) {
    var line = obj && obj.link;
    var comp = line && line.items && page();
    if (!comp || !comp.items || comp.items.indexOf(line) < 0) return;
    look();
    var st = comp.__mxuStage;
    if (!st) return;
    var own = { toggle: obj.toggle, gone: obj.gone, enter: obj.enter, 'long': obj['long'] };
    var press = function (name, event) {
      return guard(st, function () {
        tell(st);
        if (own[name]) return own[name].apply(obj, arguments);
        var c = st.rows[st.at].cards[st.rows[st.at].i];
        if (c && c.hit) Lampa.Utils.trigger(c.hit, event);
      });
    };
    obj.toggle = function () {
      if (st.dead || st.telling) return own.toggle.apply(obj, arguments);
      try {
        if (enter(st, line)) return;
      } catch (e) {
        st.on = false;
        off(st, e);
      }
      own.toggle.apply(obj, arguments);
    };
    obj.gone = function () {
      if (!st.dead && !st.telling) leave(st);
      if (own.gone) own.gone.apply(obj, arguments);
    };
    var back = obj.back;
    obj.back = function () {
      if (st.on && !st.dead && home(st)) return;
      if (back) back.apply(obj, arguments);
    };
    obj.right = guard(st, function () { step(st, 1); });
    obj.left = guard(st, function () { step(st, -1); });
    obj.down = guard(st, function () { climb(st, 1); });
    obj.up = guard(st, function () { climb(st, -1); });
    obj.enter = press('enter', 'hover:enter');
    obj['long'] = press('long', 'hover:long');
  }

  // ---- what is done between the keys, a little at a time

  function soon(st, ms) {
    if (st.timer) return;
    st.timer = setTimeout(guard(st, function () {
      st.timer = 0;
      work(st);
    }), ms);
  }

  function work(st) {
    if (!active(st)) return;
    var r = st.rows[st.at];
    if (!r) return;
    var i;
    // the rows around: the next key finds them drawn
    var near = [st.at, st.at + 1];
    for (i = 1; i <= Math.max(AHEAD, BEHIND); i++) {
      if (i <= BEHIND) near.push(st.at - i);
      if (i > 1 && i <= AHEAD) near.push(st.at + i);
    }
    for (i = 0; i < near.length; i++) if (st.rows[near[i]] && show(st, st.rows[near[i]])) return soon(st, 20);
    if (st.rows.length - st.at <= AHEAD + 1) { // a key held down: the end is near, the next rows do not wait for the rest
      if (st.anew) {
        st.anew = false;
        gather(st);
        return soon(st, 20);
      }
      feed(st);
    }
    var quiet = now() - st.keyAt - REST_MS - 60;
    if (quiet < 0) return soon(st, -quiet);
    if (st.anew) {
      st.anew = false;
      gather(st);
      lift(st, true);
      return soon(st, 20);
    }
    for (i = 0; i < st.rows.length; i++) {
      var x = st.rows[i];
      if (!x.shown) continue;
      if (i < st.at - BEHIND - 1 || i > st.at + AHEAD + 1) {
        hide(st, x);
        return soon(st, 20);
      }
      if (waits(x)) {
        renew(st, x);
        slide(st, x, true);
        return soon(st, 20);
      }
    }
    for (i = 0; i < near.length; i++) if (st.rows[near[i]] && wake(st.rows[near[i]])) return soon(st, 30);
    if (r.i + CARDS > r.cards.length && grow(r, r.i + CARDS)) return soon(st, 30);
    feed(st);
  }

  /** Lampa asks for a card's picture when it is near the screen; its own rows are not there any more, so it is told. */
  function wake(r) {
    var n = 0;
    if (call(r.real)) n++;
    var sign = r.real.querySelector('.items-line__head .full-person'); // the picture by the row's name: an actor, a studio
    if (sign && call(sign)) n++;
    for (var i = Math.max(0, r.i - 3); i < Math.min(r.cards.length, r.i + CARDS + 1) && n < 4; i++) {
      var el = r.cards[i].real;
      if (call(el)) n++;
      var img = el.querySelector('img[data-src]:not([src])'); // a wide card's still
      if (img) {
        img.src = img.getAttribute('data-src');
        n++;
      }
    }
    return n > 0;
  }

  function call(el) {
    if (el.called_visible || !el.classList.contains('layer--visible')) return false;
    el.visible = true;
    el.called_visible = true;
    Lampa.Utils.trigger(el, 'visible');
    return true;
  }

  /** Lampa makes a row's cards as it is walked; here one at a time, before they are needed. */
  function grow(r, n) {
    if (r.full) return false;
    var had = r.line.items.length;
    var made = r.line.items.filter(function (it) { return it && it.data; }).length;
    var all = r.line.data.results || [];
    if (made < all.length) {
      if (made > n) return false;
      r.line.emit('createAndAppend', all[made]);
    } else {
      r.line.active = r.i;
      r.line.emit('scroll'); // «Ещё» at the end
      r.full = true;
    }
    if (r.line.items.length === had) {
      r.full = true;
      return false;
    }
    r.stale = true;
    return true;
  }

  function whole(r) {
    return r.full || r.line.items.length >= ((r.line.data.results || []).length + (r.line.data.total_pages > 1 ? 1 : 0));
  }

  /** The next rows come before the remote is at the last one. */
  function feed(st, now) {
    if (st.rows.length - st.at > FEED && !now) return;
    var c = st.comp;
    if (c.loaded && c.loaded.length) {
      c.emit('pushLoaded');
      return soon(st, 60);
    }
    if (st.fed === st.at) return; // asked already: at the end of everything there is no answer
    st.fed = st.at;
    c.emit('loadNext');
  }

  // ---- a pointer (LG's remote, a mouse) and a finger

  function pointer(st) {
    var at = null;
    var wheelAt = 0;
    var down = null;
    var find = function (e) {
      var el = e.target;
      while (el && el !== st.box) {
        for (var i = 0; i < st.rows.length; i++) {
          if (st.rows[i].track !== el.parentNode) continue;
          for (var n = 0; n < st.rows[i].cards.length; n++) if (st.rows[i].cards[n].el === el) return { row: i, card: n };
        }
        el = el.parentNode;
      }
      return null;
    };
    var aim = function (spot) {
      var r = st.rows[spot.row];
      if (!r.cards[spot.card].hit) return false;
      light(st.rows[st.at], false);
      st.at = spot.row;
      r.i = spot.card;
      if (st.on) light(r, true);
      remember(st);
      if (st.on) resting(st);
      return true;
    };
    st.box.addEventListener('mousemove', guard(st, function (e) {
      if (at && Math.abs(e.clientX - at[0]) + Math.abs(e.clientY - at[1]) < 4) return; // the page moved, not the pointer
      at = [e.clientX, e.clientY];
      var spot = st.on && find(e);
      if (spot && (spot.row !== st.at || spot.card !== st.rows[st.at].i)) aim(spot);
    }));
    st.box.addEventListener('click', guard(st, function (e) {
      var spot = find(e);
      if (!spot) { // «Ещё» beside a row's name
        var more = e.target.closest && e.target.closest('.items-line__more');
        if (more) each(st.rows, function (r) {
          var own = r.el.contains(more) && r.real.querySelector('.items-line__more');
          if (own) Lampa.Utils.trigger(own, 'hover:enter');
        });
        return;
      }
      if (!aim(spot)) return;
      if (!st.on) Lampa.Controller.toggle('content');
      tell(st);
      Lampa.Utils.trigger(st.rows[st.at].cards[st.rows[st.at].i].hit, 'hover:enter');
    }));
    st.box.addEventListener('contextmenu', guard(st, function (e) {
      var spot = find(e);
      if (!spot || !st.on || !aim(spot)) return;
      e.preventDefault();
      tell(st);
      Lampa.Utils.trigger(st.rows[st.at].cards[st.rows[st.at].i].hit, 'hover:long');
    }));
    // Lampa's own: over the right half the wheel walks the row, over the left one the page
    var turn = function (e, dir, across) {
      if (!st.on) Lampa.Controller.toggle('content');
      if (across) {
        if (dir > 0 || st.rows[st.at].i > 0) step(st, dir);
      } else climb(st, dir);
    };
    st.box.addEventListener('wheel', guard(st, function (e) {
      if (now() - wheelAt < 200 || !(e.deltaY || e.deltaX)) return;
      wheelAt = now();
      turn(e, (e.deltaY || e.deltaX) > 0 ? 1 : -1, !!e.deltaX || e.clientX > window.innerWidth / 2);
    }), { passive: true });
    st.box.addEventListener('touchstart', function (e) {
      down = e.touches[0] && { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    st.box.addEventListener('touchend', guard(st, function (e) {
      var t = e.changedTouches[0];
      if (!down || !t) return;
      var dx = t.clientX - down.x;
      var dy = t.clientY - down.y;
      down = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 40) return;
      if (Math.abs(dy) > Math.abs(dx)) return turn(e, dy < 0 ? 1 : -1, false);
      var r = st.rows[st.at];
      var w = r.cards.length > 1 ? geometry(r)[1][0] - geometry(r)[0][0] : 200;
      for (var i = Math.max(1, Math.min(5, Math.round(Math.abs(dx) / w))); i > 0; i--) turn(e, dx < 0 ? 1 : -1, true);
    }), { passive: true });
  }

  // ----

  function page() {
    try {
      return Lampa.Activity.active().activity.component;
    } catch (e) {
      return null;
    }
  }

  /** The open page has rows and no stage yet. */
  function look() {
    if (!env || !env.rows()) return;
    var c = page();
    if (!c || c.__mxuStage || c.__mxuNoStage || !c.items || !c.items.length || !c.scroll || typeof c.emit !== 'function') return;
    c.__mxuNoStage = true;
    try {
      c.__mxuStage = make(c);
    } catch (e) {
      console.warn('movixio-ui: rows', e);
    }
  }

  function start(options) {
    if (!window.MutationObserver || !Element.prototype.closest) return;
    env = options;
    try {
      // back on the page, but not in its rows (the hero, a menu): one light only
      Lampa.Controller.listener.follow('toggle', function (e) {
        var c = page();
        var st = c && c.__mxuStage;
        if (!st || !st.lit || st.on || st.dead || !e || e.name === 'items_line') return;
        st.lit = false;
        light(st.rows[st.at], false);
      });
    } catch (e) { /* an old Lampa */ }
  }

  window.MxRows = {
    start: start, look: look, control: control,
    /** The open page's stage (for tests and for whoever wants the page as Lampa has it). */
    stage: function () { var c = page(); return (c && c.__mxuStage) || null; },
    off: function () { var c = page(); if (c && c.__mxuStage) off(c.__mxuStage); }
  };
})();
