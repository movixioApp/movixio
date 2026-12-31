// The way back. Lampa throws the search away when something is opened from it, and builds a page once:
//   - back from what was opened from the search: the search again, with its word, its results and the place in them;
//   - «Моё» and its lists show what is in them now: a title taken out (on its own page, by the menu of its card, on
//     another device) is gone, a new one is there.
// env (movixio-ui.js): { phone, box, keys(), settled() } — a TV box; are the keys in use; the page's list has been moved
// from here.
(function () {
  'use strict';
  if (window.MxBack) return;

  var env = {};

  function each(list, fn) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] back', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  function searching() {
    return document.body.classList.contains('search--open');
  }

  /** Every list of Lampa's inside an element, as its scrolls. */
  function scrolls(root) {
    var out = [];
    each(root && root.querySelectorAll('.scroll'), function (el) { if (el.Scroll && el.Scroll.shift) out.push(el.Scroll); });
    return out;
  }

  function put(s, at) {
    try { s.shift(s.position() - at); } catch (e) { /* that list is gone */ }
  }

  // ------------------------------------------------------------------ the search again

  var open = null;   // the open search: its sources, their results, the word as Lampa has it
  var found = [];    // what was opened from the search, the last on top
  var coming = null; // «back» is on its way from the top one
  var backAt = 0;    // when it was opened again

  function root() {
    var el = Lampa.Search.render(true);
    return el && el.jquery ? el[0] : el;
  }

  function word() {
    var field = document.querySelector('.main-search .simple-keyboard-input');
    return field ? field.value : (open && open.query.replace(/\s+$/, '')) || '';
  }

  function watch(sources) {
    var mine = open = { sources: sources, results: [], query: '', drawn: 0, drawnAt: 0, after: null };
    sources.listener.follow('create', function (e) { mine.results.push(e.result); });
    sources.listener.follow('finded', safe(function () {
      mine.drawn++;
      mine.drawnAt = Date.now();
      if (mine.after) mine.after();
    }));
    sources.listener.follow('search', function (e) { mine.query = String((e && e.query) || ''); });
    sources.listener.follow('select', safe(function () { leave(); })); // before Lampa's own: the search is still there
  }

  /** Something is about to be opened from the search. */
  function leave() {
    if (!open || !searching()) return;
    var box = root();
    var all = Lampa.Activity.all();
    var tabs = box.querySelectorAll('.search-source');
    var rows = box.querySelectorAll('.search__results .items-line');
    var line = (Lampa.Controller.enabled() || {}).controller;
    line = line && line.link && line.link.items ? line.link : null;
    var k = { text: word(), query: open.query, tab: 0, row: -1, card: 0, at: [], under: Lampa.Activity.active(), from: null, when: Date.now() };
    each(tabs, function (el, i) { if (el.classList.contains('active')) k.tab = i; });
    each(scrolls(box), function (s) { k.at.push(s.position()); });
    if (line) {
      each(rows, function (el, i) { if (el === line.render(true)) k.row = i; });
      each(line.items, function (item, i) { if (item.render(true) === line.last) k.card = i; });
    }
    found = found.filter(function (f) { return f.from && all.indexOf(f.from) >= 0; }).slice(-4);
    each(found, function (f) { f.copy = null; });
    found.push(k);
    if (window.MxMove && window.MxMove.on()) { // a phone: the browser keeps the last screen by itself
      // …and moves the pages after the finger in some: then the search is seen before it is there (again)
      if ('hasUAVisualTransition' in PopStateEvent.prototype) k.copy = copyOf(box);
      return;
    }
    if (window.MxOpen && window.MxOpen.copies()) k.copy = copyOf(box); // (not in the light look, not without motion)
    if (!window.MxOpen || !window.MxOpen.going()) dissolve(k); // (a title on a TV has a way of its own)
  }

  // ---- a copy of the search as it was left: it dissolves over what is opened from it, and stands for the search at «back»
  // while Lampa builds that anew (tvopen.js toSearch)

  var GOES_MS = 220;
  var PLATES_MS = 350; // the page's data is not here yet: its plates are shown
  var LATE_MS = 600;
  var laid = null; // it lies over the page now

  function copyOf(box) {
    var page = box.querySelector('.scroll.search');
    if (!page) return null;
    var out = document.createElement('div');
    out.className = 'mxo-copy';
    out.setAttribute('aria-hidden', 'true');
    // the card under the pointer stays up: a copy has no :hover (desk.css, pc.css). Asked first: once the styles below
    // are read, the browser has none either
    var hot = env.keys() ? -1 : [].indexOf.call(page.querySelectorAll('.card'), page.querySelector('.card:hover'));
    var copy = page.cloneNode(true);
    copy.style.opacity = copy.style.transition = ''; // it is dissolving
    // what a query shows and hides is told by the body's class (mxu-sq), and that goes with the search
    var parts = '.search__sources, .search__results, .search__history, .mxu-sechead, .mxu-genres';
    var has = page.querySelectorAll(parts);
    each(copy.querySelectorAll(parts), function (el, i) {
      el.style.setProperty('display', has[i] ? window.getComputedStyle(has[i]).display : 'none', 'important');
    });
    var fields = page.querySelectorAll('input');
    each(copy.querySelectorAll('input'), function (el, i) {
      if (fields[i]) el.value = fields[i].value;
      el.tabIndex = -1;
      el.removeAttribute('id');
    });
    each(page.querySelectorAll('.scroll, .scroll__content'), function (el, i) { // a phone's lists are the browser's own
      if (el.scrollTop || el.scrollLeft) out.__at = (out.__at || []).concat([[i, el.scrollTop, el.scrollLeft]]);
    });
    if (page.scrollTop) out.__top = page.scrollTop;
    if (hot >= 0) {
      var card = copy.querySelectorAll('.card')[hot];
      card.classList.remove('focus');
      card.classList.add('mxo-on');
    }
    each(copy.querySelectorAll('.selector'), function (el) { el.classList.remove('selector'); });
    each(copy.querySelectorAll('img'), function (img) { img.decoding = 'sync'; });
    out.appendChild(copy);
    return out;
  }

  /** The copy where the search is. low: over the page only, under the bars of a phone and of a computer (the search has
   *  them over itself while it is open). */
  function lay(el, low) {
    var at = document.querySelector('.main-search');
    var copy = el.firstChild;
    el.style.zIndex = low ? '10' : '';
    at.parentNode.insertBefore(el, at.nextSibling);
    if (el.__top) copy.scrollTop = el.__top;
    if (!el.__at) return;
    var lists = copy.querySelectorAll('.scroll, .scroll__content');
    each(el.__at, function (a) {
      if (!lists[a[0]]) return;
      lists[a[0]].scrollTop = a[1];
      lists[a[0]].scrollLeft = a[2];
    });
  }

  /** Lampa finds its keyboard by that class wherever it is, and put the line one types in into the copy's: while it builds a
   *  search the copy has none. */
  function mask(el, on) {
    each(el.querySelectorAll(on ? '.simple-keyboard' : '.mxo-keys'), function (k) {
      k.classList.remove(on ? 'simple-keyboard' : 'mxo-keys');
      k.classList.add(on ? 'mxo-keys' : 'simple-keyboard');
    });
  }

  /** Lampa throws the search away before the page from it is there: what lay under it was seen for a moment. Without a
   *  copy that page is only kept out of sight. */
  function dissolve(k) {
    lift();
    var slide = k.under && k.under.activity && k.under.activity.render(true);
    var me = laid = { el: k.copy, slide: slide, timer: 0, run: null };
    var began = Date.now();
    if (me.el) lay(me.el, !env.box);
    if (slide) slide.classList.add('mxo-off');
    var go = safe(function () {
      if (laid !== me) return;
      if (Lampa.Activity.active() === k.under) {
        if (Date.now() - began < 400) {
          me.timer = setTimeout(go, 30);
          return;
        }
        if (slide) slide.classList.remove('mxo-off'); // nothing came of it
      }
      if (!me.el) {
        me.timer = setTimeout(lift, 200);
        return;
      }
      // The page is being built under it, then the screen draws it for the first time: a fading told before that was over
      // before one frame of it was seen. It goes when the page is there (or its plates are) and the frames come evenly.
      var page = Lampa.Activity.active();
      page = page && page.activity && page.activity.render(true);
      var last = 0;
      var even = 0;
      (function step() {
        requestAnimationFrame(safe(function () {
          if (laid !== me) return;
          var now = Date.now();
          var built = !page || !page.classList.contains('activity--load') || now - began > PLATES_MS;
          even = built && now - last < 45 ? even + 1 : 0;
          last = now;
          if (even < 2 && now - began < LATE_MS) return step();
          me.run = me.el.animate && me.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GOES_MS, easing: 'ease-out', fill: 'both' });
          if (!me.run) return lift();
          me.run.onfinish = function () { if (laid === me) lift(); }; // (by the screen's clock, not by ours)
          me.timer = setTimeout(function () { if (laid === me) lift(); }, GOES_MS + 1500);
        }));
      })();
    });
    me.timer = setTimeout(go, 0);
  }

  function lift() {
    var was = laid;
    laid = null;
    if (!was) return;
    clearTimeout(was.timer);
    if (was.el && was.el.parentNode) was.el.parentNode.removeChild(was.el);
    if (was.run) was.run.cancel();
    if (was.slide) was.slide.classList.remove('mxo-off');
  }

  /** Does «back» from this page lead to the search, is there a copy of it? */
  function copied(object) {
    var top = found[found.length - 1];
    return !!top && !!object && top.from === object && !!top.copy;
  }

  /** That copy: it is taken from here. */
  function copy(object) {
    if (!copied(object)) return null;
    lift();
    var top = found[found.length - 1];
    var c = top.copy;
    top.copy = null;
    each(c.querySelectorAll('.mxo-on'), function (el) { el.classList.remove('mxo-on'); });
    return c;
  }

  /** Is a picture on the screen still on its way in the search one has just come back to? */
  function bare() {
    return Date.now() - backAt < 2000 && [].some.call(root().querySelectorAll('.search__results .card, .mxu-tile'), function (card) {
      var img = card.querySelector('img');
      var r = card.getBoundingClientRect();
      return !!img && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth &&
        (!img.complete || img.classList.contains('mxb-wait') || !img.src || /img_load\.svg/.test(img.src));
    });
  }

  /** The copy the finger has brought goes when the pictures under it have come, or at the next touch. */
  function uncover(el) {
    var gone = safe(function () {
      window.removeEventListener('touchstart', gone, true);
      if (laid && laid.el === el) lift();
    });
    window.addEventListener('touchstart', gone, true);
    (function step() {
      if (!laid || laid.el !== el) return;
      setTimeout(bare() ? step : gone, 60);
    })();
  }

  function again(k) {
    if (searching() || Lampa.Activity.active() !== k.under) return;
    backAt = Date.now();
    if (env.phone) window.MxBones.known();
    var over = window.MxMove && window.MxMove.swiped && k.copy; // the finger has brought it: it stands there till it is whole
    if (over) {
      lift();
      laid = { el: over };
      lay(over);
      over.style.zIndex = '50'; // the bar stays over it
      mask(over, true);
    }
    Lampa.Search.open({ input: k.text });
    if (over) mask(over, false);
    var mine = open;
    if (!mine || !searching()) return lift();
    var field = document.querySelector('.main-search .simple-keyboard-input');
    if (env.phone && field) { // the results are what one comes back for: no keyboard over them
      field.blur();
      setTimeout(function () { field.blur(); }, 100);
    }
    if (k.query && mine.sources.__mxbAgain) mine.sources.__mxbAgain(k.text, k.query, mine.results);
    if (k.tab && mine.results[k.tab]) mine.sources.enable(mine.results[k.tab]);
    if (env.phone && !k.query) { // the genres, from where one of them was opened
      if (env.genres) env.genres();
      place(k);
      if (over) uncover(over);
      if (window.MxOpen) setTimeout(window.MxOpen.landed, 0); // (an old browser: its copy goes, tvopen.js toSearch)
      return;
    }

    var began = Date.now();
    var asked = false;
    // Lampa draws the results twice here: the last ones it had, then those of the word. The remote put on a card of the
    // first was left with nothing.
    var still = function () { return !k.query || mine.drawn > 1 || Date.now() - mine.drawnAt > 150; };
    var blank = function (on) { // «Начните вводить…» for a moment; of a scrolled page nothing is seen till it is in its place
      root().classList[on ? 'add' : 'remove']('mxb-again');
      root().classList[on && k.at[0] ? 'add' : 'remove']('is-away');
      if (over && !on) uncover(over);
    };
    blank(!!k.query);
    var look = safe(function () {
      if (open !== mine || !searching() || word() !== k.text || Date.now() - began > 12000) return blank(false);
      var tab = root().querySelector('.search-source.active');
      if (still() && root().querySelector('.search__results .card') && !(tab && tab.classList.contains('search-source--loading'))) {
        place(k);
        mine.after = safe(function () { // drawn once more after that: the card in focus went with the old ones
          if (Date.now() - began > 5000 || word() !== k.text || root().querySelector('.focus')) return;
          if ((Lampa.Controller.enabled() || {}).name === 'items_line') place(k);
        });
        if (window.MxOpen) window.MxOpen.landed();
        return blank(false);
      }
      if (!asked && k.query && Date.now() - began > 700) { // Lampa keeps the results for a day
        asked = true;
        blank(false);
        if (mine.sources.__mxbAgain) mine.sources.__mxbAgain(k.text);
      }
      setTimeout(look, 30);
    });
    setTimeout(look, 10);
  }

  /** The same row, the same card (when the keys walk it), the lists where they stood. */
  function place(k) {
    if (k.row >= 0 && env.keys()) {
      open.sources.toggle();
      for (var i = 0; i <= k.row; i++) Lampa.Controller.move('down');
      var line = ((Lampa.Controller.enabled() || {}).controller || {}).link;
      if (line && line.items) {
        grow(line, k.card);
        if (line.items[k.card]) {
          line.last = line.items[k.card].render(true);
          line.toggle();
        }
      }
    }
    each(scrolls(root()), function (s, i) { if (k.at[i]) put(s, k.at[i]); });
  }

  /** A row has the first of its cards only, the rest come as it is walked. */
  function grow(line, n) {
    each(((line.data && line.data.results) || []).slice(line.items.length, n + 1), function (el) { line.emit('createAndAppend', el); });
  }

  // ------------------------------------------------------------------ «Моё» as it is now

  var LISTS = ['look', 'scheduled', 'book', 'like', 'wath', 'viewed', 'continued', 'thrown'];
  var PAGE = 20;     // titles in a page of a list (Lampa.Api.favorite)
  var kept = null;   // the page of rows being built anew: where it stood
  var lookTimer = 0;

  function mine(object) {
    return !!object && (object.component === 'bookmarks' || (object.component === 'favorite' && !!object.type));
  }

  function titles(type, filter) {
    var list = Lampa.Favorite.get({ type: type }) || [];
    return filter ? list.filter(function (m) { return filter === 'tv' ? m.name : !m.name; }) : list;
  }

  /** What a page of «Моё» is made of: the ids of each of its lists (their order is not a change). */
  function sign(object) {
    var lists = object.component === 'favorite' ? [object.type] : LISTS;
    return lists.map(function (type) {
      return titles(type, object.component === 'favorite' ? object.filter : '').map(function (m) { return m.id; }).sort().join();
    }).join('|');
  }

  function component(object) {
    return object && object.activity && object.activity.component;
  }

  /** A window lies over the page (the menu of a card): it is looked at when that has gone. */
  function covered() {
    var on = (Lampa.Controller.enabled() || {}).name;
    return on === 'select' || on === 'modal' || /\b(selectbox--open|settings--open|search--open)\b/.test(document.body.className) ||
      !!document.querySelector('body > .modal');
  }

  function look() {
    clearTimeout(lookTimer);
    lookTimer = setTimeout(safe(function () {
      var object = Lampa.Activity.active();
      var c = component(object);
      if (!mine(object) || !c || !c.__mxbHad) return;
      var has = sign(object);
      if (has === c.__mxbHad) return;
      if (covered()) return look();
      c.__mxbHad = has;
      if (object.component === 'favorite' && c.items && c.items.length && c.pages && list(object, c)) return;
      kept = object.component === 'bookmarks' ? stand(c) : null;
      var lift = kept && cover(object);
      Lampa.Activity.replace(object.component === 'favorite' ? { page: 1 } : {});
      kept = null;
      if (lift) lift(Lampa.Activity.active());
    }), covered() ? 150 : 30);
  }

  /** A list: the titles that went are taken off it, those that came stand where they belong; the rest stays as it is.
   *  False: it is easier to build it anew. */
  function list(object, c) {
    var folded = false;
    for (var p in c.pages) folded = folded || !!c.pages[p].removed; // Lampa takes far parts of a long list off the page
    var first = ((c.__mxbFrom || 1) - 1) * PAGE;
    var should = titles(object.type, object.filter).slice(first, Math.max(object.page || 1, 1) * PAGE);
    if (!should.length) return false;
    var stays = {};
    var here = {};
    each(should, function (m) { stays[m.id] = true; });
    c.loaded = (c.loaded || []).map(function (part) {
      return part.filter(function (m) { return stays[m.id] ? (here[m.id] = true) : false; });
    });
    var at = c.scroll.position();
    each(c.items.slice(), function (item) {
      var id = item.data && item.data.id;
      if (stays[id]) {
        here[id] = true;
        return;
      }
      var i = c.items.indexOf(item);
      var el = item.render(true);
      c.items.splice(i, 1);
      for (var p in c.pages) {
        var n = c.pages[p].items.indexOf(item);
        if (n >= 0) c.pages[p].items.splice(n, 1);
      }
      if (c.last === el) c.last = c.items.length ? c.items[Math.min(i, c.items.length - 1)].render(true) : false;
      item.destroy();
    });
    each(should, function (m, i) {
      if (here[m.id]) return;
      c.frament = document.createDocumentFragment(); // (Lampa's own word)
      c.emit('createAndAppend', m);
      var item = c.items.pop();
      if (!item) return;
      var next = c.items[i];
      var el = item.render(true);
      var before = next && next.render(true);
      c.items.splice(next ? i : c.items.length, 0, item);
      if (before && before.parentNode) before.parentNode.insertBefore(el, before);
      else (c.body[0] || c.body).appendChild(el);
    });
    if (!folded) {
      c.pages = {};
      each(c.items, function (item, i) {
        var n = Math.ceil((i + 1) / 60);
        (c.pages[n] = c.pages[n] || { items: [] }).items.push(item);
      });
    }
    c.active = 0;
    each(c.items, function (item, i) { if (c.last && item.render(true) === c.last) c.active = i; });
    c.total_pages = Math.ceil(titles(object.type, object.filter).length / PAGE) || 1;
    if (Lampa.Controller.own && Lampa.Controller.own(c)) Lampa.Controller.toggle('content');
    put(c.scroll, at);
    if (Lampa.Layer && Lampa.Layer.visible) Lampa.Layer.visible(c.scroll.render(true));
    env.settled();
    return true;
  }

  /** The page as it was stays over the new one till that has its pictures: nothing goes dark for a moment. Gives what
   *  takes it away. */
  function cover(object) {
    var slide = object.activity.render(true);
    var was = slide.cloneNode(true);
    was.classList.add('mxb-was');
    was.removeAttribute('id');
    each(slide.querySelectorAll('.scroll'), function (el, i) { // a phone's lists are the browser's own
      if (el.scrollTop || el.scrollLeft) was.__at = (was.__at || []).concat([[i, el.scrollTop, el.scrollLeft]]);
    });
    slide.parentNode.appendChild(was);
    var lists = was.querySelectorAll('.scroll');
    each(was.__at, function (a) {
      lists[a[0]].scrollTop = a[1];
      lists[a[0]].scrollLeft = a[2];
    });
    return function (now) {
      var page = now.activity.render(true);
      var till = Date.now() + 700;
      page.classList.add('mxb-now');
      (function look() {
        var pics = page.querySelectorAll('.layer--visible img');
        var wait = 0;
        each(pics, function (img) {
          var r = img.getBoundingClientRect();
          if (img.src && !img.complete && r.width && r.bottom > 0 && r.top < window.innerHeight && r.left < window.innerWidth) wait++;
        });
        if (wait && Date.now() < till) return setTimeout(look, 30);
        setTimeout(function () {
          if (was.parentNode) was.parentNode.removeChild(was);
          setTimeout(function () { page.classList.remove('mxb-now'); }, 300);
        }, 50);
      })();
    };
  }

  /** A page of rows: which row and which card the keys were on, where its lists stood. */
  function stand(c) {
    var k = { at: c.scroll.position(), active: c.active || 0, rows: [], bare: env.keys() };
    each(c.items, function (row) {
      var i = 0;
      each(row.items, function (item, n) { if (item.render(true) === row.last) i = n; });
      var card = row.items && row.items[i];
      k.rows.push({ name: name(row), at: row.scroll ? row.scroll.position() : 0, card: i, id: card && card.data && card.data.id });
    });
    return k;
  }

  function name(row) {
    return (row.data && (row.data.type || row.data.title)) || '';
  }

  /** The page built anew, before Lampa starts it: its own place of the keys is the one they were on. */
  function ready(c, k) {
    var last = k.rows[k.active];
    c.active = Math.max(0, Math.min(k.active, c.items.length - 1));
    each(c.items, function (row, n) {
      each(k.rows, function (was) {
        if (was.name !== name(row)) return;
        if (was === last) c.active = n;
        if (!was.card || !row.items) return;
        grow(row, was.card);
        var i = Math.min(was.card, row.items.length - 1);
        each(row.items, function (item, n) { if (was.id && item.data && item.data.id === was.id) i = n; });
        if (row.items[i]) {
          row.last = row.items[i].render(true);
          row.active = i;
        }
      });
    });
    still(c, true);
  }

  /** Its lists do not slide to their places, they are there. */
  function still(c, on) {
    var body = c.scroll.render(true).querySelector('.scroll__body');
    if (body) body.classList[on ? 'add' : 'remove']('notransition');
  }

  function stands(c, k) {
    each(c.items, function (row) {
      each(k.rows, function (was) { if (was.name === name(row) && was.at && row.scroll) put(row.scroll, was.at); });
    });
    put(c.scroll, k.at);
    if (Lampa.Layer && Lampa.Layer.visible) Lampa.Layer.visible(c.scroll.render(true));
    env.settled();
    setTimeout(safe(function () { still(c, false); }), 60);
  }

  // ------------------------------------------------------------------

  function start(options) {
    env = options || {};
    if (!env.keys) env.keys = function () { return true; };
    if (!env.settled) env.settled = function () {};
    Lampa.Listener.follow('activity', safe(function (e) {
      var object = e && e.object;
      var top = found[found.length - 1];
      if (!object) return;
      if (e.type === 'init' && top && !top.from && !searching() && Date.now() - top.when < 3000) top.from = object;
      if (e.type === 'create' && mine(object)) {
        var made = component(object);
        made.__mxbHad = sign(object);
        made.__mxbFrom = +object.page || 1;
        if (kept && made.items) ready(made, kept);
      }
      if (e.type !== 'start') return;
      var k = coming;
      coming = null;
      if (k && object === k.under) again(k); // at once: the page under it is not seen
      if (!mine(object)) return;
      if (kept) stands(component(object), kept);
      else look();
    }));
    Lampa.Activity.listener.follow('backward', safe(function (e) {
      var top = found[found.length - 1];
      coming = null;
      if (!top || !(e.count > 1)) return;
      if (!top.from) found.pop(); // nothing came of it
      else if (Lampa.Activity.active() === top.from) coming = found.pop();
    }));
    Lampa.Listener.follow('state:changed', safe(function (e) {
      if (e && e.target === 'favorite' && mine(Lampa.Activity.active())) look();
    }));
    if (Lampa.Search && Lampa.Search.listener) {
      Lampa.Search.listener.follow('sources', safe(function (e) { if (e && e.sources) watch(e.sources); }));
      Lampa.Search.listener.follow('close', function () { open = null; });
    }
  }

  /** Was this page opened from the search, does «back» lead there. */
  function searched(object) {
    return found.some(function (f) { return f.from === object; });
  }

  /** The pages over these go without «Back»: what they were opened from stays closed. */
  function forget(kept) {
    found = found.filter(function (f) { return f.from && kept.indexOf(f.from) >= 0; });
    coming = null;
  }

  window.MxBack = { start: safe(start), forget: forget, bare: bare, leave: safe(leave), searched: searched, copied: copied, copy: safe(copy), lay: lay, mask: mask };
})();
