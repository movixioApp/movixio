// The way back. Lampa throws the search away when something is opened from it, and builds a page once:
//   - back from what was opened from the search: the search again, with its word, its results and the place in them;
//   - «Моё» and its lists show what is in them now: a title taken out (on its own page, by the menu of its card, on
//     another device) is gone, a new one is there.
// env (movixio-ui.js): { phone, keys(), settled() } — are the keys in use; the page's list has been moved from here.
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

  function root() {
    var el = Lampa.Search.render(true);
    return el && el.jquery ? el[0] : el;
  }

  function word() {
    var field = document.querySelector('.search .simple-keyboard-input');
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
    found.push(k);
  }

  function again(k) {
    if (searching() || Lampa.Activity.active() !== k.under) return;
    Lampa.Search.open({ input: k.text });
    var mine = open;
    if (!mine || !searching()) return;
    var field = document.querySelector('.search .simple-keyboard-input');
    if (env.phone && field) { // the results are what one comes back for: no keyboard over them
      field.blur();
      setTimeout(function () { field.blur(); }, 100);
    }
    if (k.query && mine.sources.__mxbAgain) mine.sources.__mxbAgain(k.text, k.query, mine.results);
    if (k.tab && mine.results[k.tab]) mine.sources.enable(mine.results[k.tab]);

    var began = Date.now();
    var asked = false;
    // Lampa draws the results twice here: the last ones it had, then those of the word. The remote put on a card of the
    // first was left with nothing.
    var still = function () { return !k.query || mine.drawn > 1 || Date.now() - mine.drawnAt > 150; };
    var blank = function (on) { // «Начните вводить…» for a moment; of a scrolled page nothing is seen till it is in its place
      root().classList[on ? 'add' : 'remove']('mxb-again');
      root().classList[on && k.at[0] ? 'add' : 'remove']('is-away');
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

  window.MxBack = { start: safe(start), leave: safe(leave), searched: searched };
})();
