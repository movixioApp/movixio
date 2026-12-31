// What the viewer is about to need comes before it is asked for:
//  - the next rows of a page and the next cards of a list, several screens before the end (Lampa: less than one);
//  - the posters under the screen, once those on it have come;
//  - a title's data, while its card is still under the finger, the pointer or the remote: Lampa keeps such answers for a
//    week, so the page then opens at once;
//  - the results of a search, right after the word is typed (Lampa waits two and a half seconds).
// While something is on its way all the same, plates stand in its place (skeleton.js, window.MxBones). When it did not
// come, the page says that, not that there is nothing.
//
// movixio-ui.js starts it (MxAhead.start) after the skeletons.
(function () {
  'use strict';
  if (window.MxAhead || !window.MxBones) return;

  var env = {};
  var T = window.MxT.T;
  var bones = window.MxBones;
  var saving = false; // the phone is asked to spare its traffic: only what Lampa itself would ask for

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] ahead', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  function make(tag, cls) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    return el;
  }

  function onPage(object) {
    var slide = object && object.activity && object.activity.render && object.activity.render(true);
    return slide && slide.classList.contains('activity--active') && !slide.classList.contains('activity--load') ? slide : null;
  }

  // ------------------------------------------------------------------ nothing came

  var failedAt = 0; // when a request for titles last failed
  var cameAt = 0;   // when one was last answered
  var fails = [];   // the last ones that failed: { at, url, status } (no status: no network)

  function requests() {
    var titles = function (e) { return /\/tmdb|\/cub\/|themoviedb/i.test((e && e.params && e.params.url) || ''); };
    Lampa.Listener.follow('request_before', function (e) { if (calling && e && e.params) e.params.__mxbRow = calling; });
    Lampa.Listener.follow('request_error', function (e) {
      if (titles(e)) {
        failedAt = Date.now();
        fails = fails.slice(-19).concat({ at: failedAt, url: String(e.params.url), status: (e.error && e.error.status) || 0 });
      }
      if (e && e.params && e.params.__mxbRow) e.params.__mxbRow.__mxbLost = true;
    });
    Lampa.Listener.follow('request_secuses', function (e) {
      if (titles(e)) cameAt = Date.now();
      if (e && e.params && e.params.__mxbRow) e.params.__mxbRow.__mxbLost = false; // another address answered
    });
  }

  /** The network was away, or the server: once more after a while, longer each time, or as soon as the device says that
   *  it is back. */
  function pause(n, fn) {
    var over = false;
    var timer = 0;
    var run = function () {
      if (over) return;
      over = true;
      clearTimeout(timer);
      window.removeEventListener('online', run);
      safe(fn)();
    };
    timer = setTimeout(run, Math.min(15000, 1500 * Math.pow(2, n - 1)));
    window.addEventListener('online', run);
    return run;
  }

  /** Since then something was asked for in vain and nothing came. */
  function lost(since) {
    return failedAt >= since && cameAt < since;
  }

  /** Why a page did not come: nobody answered, the server did not manage, there is no such title. */
  function why(object, since) {
    var how = { title: T('Не удалось загрузить'), descr: T('Проверьте интернет и нажмите «Обновить»') };
    each(fails, function (f) {
      if (f.at < since || !f.status) return;
      if (object.component === 'full' && f.url.indexOf('/' + object.id + '?') < 0) return; // a part of its page
      if (f.status === 404 || f.status === 410) how = { title: T('Страница не найдена'), descr: T('Возможно, её убрали из каталога'), none: true };
      else if (!how.none) how.descr = T('Сервер сейчас не отвечает. Нажмите «Обновить» чуть позже');
    });
    return how;
  }

  /** Lampa calls a page empty whether there is nothing to show or its request failed: the second has words of its own
   *  («Обновить» is under both). «Сменить источник на CUB» is not offered: it changed the source of the whole site, for
   *  good, and brought nothing that ours does not. */
  function honest(object) {
    var c = object.activity && object.activity.component;
    if (!c || c.__mxbHonest || typeof c.emit !== 'function') return;
    c.__mxbHonest = true;
    var born = Date.now();
    var emit = c.emit;
    c.emit = function (name) {
      if (name === 'empty') {
        var p = c.params = c.params || {};
        p.empty = p.empty || {};
        p.empty.cub_button = false;
      }
      if (name === 'empty' && (lost(born) || (object.component === 'full' && failedAt >= born))) {
        var how = why(object, born);
        p.empty.title = how.title;
        p.empty.descr = how.descr;
        if (!how.none) window.addEventListener('online', function back() { // it is here again: the page comes by itself
          window.removeEventListener('online', back);
          if (Lampa.Activity.active() === object && !document.body.classList.contains('settings--open')) Lampa.Activity.replace();
        });
      }
      return emit.apply(this, arguments);
    };
  }

  // ------------------------------------------------------------------ the next part of a page

  var starting = null; // the page whose first rows are being asked for
  var asking = null;   // the page that asks for its next ones
  var calling = null;  // the row (Lampa's function that asks for it) whose requests go out now

  /** Lampa crosses out the rows it has asked for whether they came or not, and when none of them came it asks for the
   *  next ones at once: some seconds without a network used up all the rows of a page, for good. A row that failed
   *  stays in the list here, and the next attempt waits (pause). */
  function rows() {
    var api = Lampa.Api;
    if (!api || typeof api.partNext !== 'function' || api.partNext.__mxb) return;
    api.partNext = function (list, limit, done, none) {
      var first = !asking;
      var c = asking || starting;
      var got = [];
      var tries = 0;

      function go() {
        if (c && c.destroyed) return;
        var some = list.filter(function (fn) { return typeof fn === 'function'; }).slice(0, limit);
        if (!some.length) return got.length ? done(got) : none();
        var begun = Date.now();
        var left = some.length;
        var came = [];
        each(some, function (fn, i) {
          var once = false;
          var end = function (r) {
            if (once) return;
            once = true;
            came[i] = r;
            if (!--left) whole(some, came, begun);
          };
          fn.__mxbLost = false;
          calling = fn;
          try {
            fn(end);
          } catch (e) {
            console.warn('[movixio-ui] a row', e && e.message);
            end();
          }
          calling = null;
        });
      }

      function whole(some, came, begun) {
        var lost = 0;
        each(some, function (fn, i) {
          var r = came[i];
          if (fn.__mxbLost && !(r && r.results && r.results.length)) {
            if (cameAt >= begun) fn.__mxbTries = (fn.__mxbTries || 0) + 1; // the others came: this one may never do
            if (!(fn.__mxbTries > 3)) {
              lost++;
              return;
            }
          }
          var at = list.indexOf(fn);
          if (at >= 0) list[at] = false;
          if (r && r.results && r.results.length) got.push(r);
        });
        if (got.length > 2 || (got.length && lost)) return done(got);
        if (!lost) return go();
        tries++;
        if (first && tries > 2) return none();
        if (!first) gone(c, tries > 1);
        whenBack(c, tries, go);
      }

      go();
    };
    api.partNext.__mxb = true;
  }

  /** Once more after a pause, when the page is the open one (it goes on at once when it is opened again). */
  function whenBack(c, n, fn) {
    var run = pause(n, function () {
      if (c && c.destroyed) return;
      if (c && !Lampa.Activity.own(c)) whenBack(c, 5, fn);
      else fn();
    });
    if (c) c.__mxbRun = run;
  }

  /** Words over the plates at the end of a page: the next part does not come. */
  function gone(c, on) {
    var el = c && c.__mxbTail;
    if (!el) return;
    if (el.classList.contains('is-gone') !== on) el.classList[on ? 'add' : 'remove']('is-gone');
    if (!on || el.querySelector('.mxb-tail__say')) return;
    var words = make('div', 'mxb-tail__say');
    words.textContent = T('Связь пропала. Продолжим, как только она вернётся');
    el.appendChild(words);
  }

  /** Does the page answer when it is asked for more? («Моё» and a person's page do not: plates would wait for ever.) */
  function goesOn(c) {
    return (c.components || []).some(function (m) { return m && (typeof m.onNext === 'function' || typeof m.onlyNext === 'function'); });
  }

  /** A page of rows or a list of cards (Lampa's Main and Category): it asks for more with several screens to go, and
   *  while that part is on its way its end is not empty. */
  function farther(object) {
    var c = object.activity && object.activity.component;
    var s = c && c.scroll;
    if (!s || c.__mxbMore || typeof s.isEnd !== 'function' || typeof c.emit !== 'function' || !c.items) return;
    c.__mxbMore = true;
    var isEnd = s.isEnd;
    var screens = saving || env.lite ? 2 : env.tvBox ? 3 : 5;
    s.isEnd = function (r) {
      // a list keeps on the page only the hundred cards around the one touched last (a computer's: all of them): no use
      // to run further
      var far = !env.pc && c.pages && c.added - (c.active || 0) > 84;
      return isEnd.call(this, r || (far ? undefined : screens));
    };

    rests(object, c);
    var place = pages(object, c);
    var emit = c.emit;
    c.emit = function (name, done, fail) {
      var out;
      if (name === 'destroy') place.left();
      if (name === 'right') return place.menu(emit, this, arguments);
      if (name === 'next' && typeof done === 'function' && goesOn(c)) {
        c.__mxbNext = true;
        safe(tail)(c);
        asking = c;
        try {
          return emit.call(this, 'next', function () {
            c.__mxbNext = false;
            c.__mxbTries = 0;
            place.come();
            var res = done.apply(this, arguments);
            safe(tail)(c);
            fill(object, 700);
            rested(object, c, 400);
            return res;
          }, function () {
            if (c.pages && !c.destroyed) return more(object, c);
            c.__mxbNext = false;
            safe(tail)(c);
            if (typeof fail === 'function') return fail.apply(this, arguments);
          });
        } finally {
          asking = null;
        }
      }
      out = emit.apply(this, arguments);
      if (name === 'pushLoaded') safe(tail)(c);
      if (name === 'build') place.count();
      return out;
    };
    place.count();
  }

  /** Lampa puts on the page what has come, and asks for more, when its list has stopped sliding. A stop less than 300 ms
   *  after another one is nothing to it, and a key held down ends with just such a one: the page ended there for good.
   *  (The event by Lampa's own name for it: a listener of the new name would take it away from Lampa's.) */
  function rests(object, c) {
    var body = typeof c.scroll.body === 'function' && c.scroll.body(true);
    if (body) body.addEventListener('webkitTransitionEnd', function (e) { if (e.target === body) rested(object, c, 350); });
  }

  function rested(object, c, ms) {
    clearTimeout(c.__mxbRest);
    c.__mxbRest = setTimeout(safe(function () {
      if (c.destroyed || !c.scroll || !onPage(object)) return;
      if (c.loaded && c.loaded.length) {
        if (typeof c.scroll.onAnimateEnd === 'function') c.scroll.onAnimateEnd();
        if (c.loaded.length && c.scroll.isEnd()) rested(object, c, 350);
      } else if (c.scroll.isEnd() && typeof c.scroll.onEnd === 'function') c.scroll.onEnd();
    }), ms);
  }

  /** A page of a list did not come. Lampa had counted it already and asked for the one after it at the next move of the
   *  finger: some seconds without a network, and hundreds of titles were passed over. */
  function more(object, c) {
    object.page--;
    c.__mxbTries = (c.__mxbTries || 0) + 1;
    safe(gone)(c, c.__mxbTries > 1);
    whenBack(c, c.__mxbTries, function () { // (Lampa waits till then: next_wait)
      c.next_wait = false;
      c.__mxbNext = false;
      if (c.scroll && c.scroll.isEnd() && typeof c.scroll.onEnd === 'function') c.scroll.onEnd();
      if (!c.__mxbNext) tail(c);
    });
  }

  /** The header of a long list says «2 / 43»: Lampa means how many pages of it have come. They come ahead of the viewer
   *  now, so it says which one is on the screen. The same page is marked in the list of pages, and the list begins with
   *  it when Lampa has dropped it from memory and draws it anew. */
  function pages(object, c) {
    var marks = [{ page: +object.page || 1, at: 0 }]; // from which card on a page goes
    var now = marks[0].page;

    function look() {
      var at = c.active || 0;
      if (!env.tvBox && c.body && c.body.children) {
        var top = c.scroll.render(true).getBoundingClientRect().top;
        var cards = c.body.children;
        for (var i = 0; i < cards.length; i++) {
          var r = cards[i].getBoundingClientRect();
          if (r.height && r.top + r.height / 2 > top) break;
        }
        for (at = 0; at < c.items.length - 1; at++) if (c.items[at].render(true) === cards[i]) break;
        if (!cards[i]) at = 0;
      }
      each(marks, function (m) { if (m.at <= at) now = m.page; });
      return now;
    }

    return {
      come: safe(function () { // the next page is here: its cards go after those on the screen and those in the queue
        var at = c.items.length;
        each(c.loaded || [], function (part) { at += part.length; });
        marks.push({ page: object.page, at: at });
      }),
      count: safe(function () {
        var nav = c.navigator;
        if (!nav || nav.__mxb || typeof nav.text !== 'function') return;
        nav.__mxb = true;
        nav.text = function (words) {
          var m = /^\d+( \/ \d+)$/.exec(words);
          try { if (m) words = look() + m[1]; } catch (e) { /* as Lampa says */ }
          return Object.getPrototypeOf(this).text.call(this, words);
        };
      }),
      menu: function (emit, self, args) {
        var last = object.page;
        if (c.navigator) object.page = now;
        try {
          return emit.apply(self, args);
        } finally {
          if (c.navigator) object.page = last;
        }
      },
      left: safe(function () {
        if (c.navigator && Lampa.Activity.active() !== object) object.page = now;
      })
    };
  }

  /** A page that has just been drawn, or got its next part: is there enough below? (Lampa looks only while it scrolls.) */
  function fill(object, ms) {
    if (saving || env.tvBox) return;
    var c = object.activity && object.activity.component;
    if (!c || !c.__mxbMore) return;
    clearTimeout(c.__mxbFill);
    c.__mxbFill = setTimeout(safe(function () {
      if (document.hidden || !onPage(object) || !c.scroll || c.__mxuStage) return;
      if (!c.scroll.isEnd()) return;
      if (c.loaded && c.loaded.length) { // it has come, but Lampa puts it on the page when the scrolling stops
        c.emit(c.pages ? 'scroll' : 'pushLoaded');
        fill(object, 160);
        return soon(300);
      }
      c.__mxbFills = (c.__mxbFills || 0) + 1;
      if (c.__mxbFills < 5 && typeof c.scroll.onEnd === 'function') c.scroll.onEnd();
    }), ms);
  }

  /** The plates after the last row, in its shape, while the next ones are on their way. */
  function tail(c) {
    if (c.__mxuStage) return; // a TV's rows are drawn apart (tvrows.js), and asked for ahead
    var el = c.__mxbTail;
    var more = c.__mxbNext || (c.loaded && c.loaded.length);
    if (!more || c.destroyed) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      c.__mxbTail = null;
      return;
    }
    var root = c.scroll && c.scroll.render(true);
    var body = root && root.querySelector('.scroll__body');
    if (!body) return;
    if (!el) {
      el = c.body && c.body.classList && c.body.classList.contains('mapping--grid') ? gridTail(c.body, body) : rowTail(c.items, body);
      if (!el) return;
      c.__mxbTail = el;
    }
    if (body.lastChild !== el) body.appendChild(el);
  }

  function plank(list, h, up) {
    var el = make('div', 'mxb-tail');
    el.style.height = Math.round(h) + 'px';
    var plates = bones.draw(list, 1, h + up);
    plates.style.top = -Math.round(up) + 'px';
    plates.style.height = Math.round(h + up) + 'px';
    el.appendChild(plates);
    return el;
  }

  function moved(list, dy) {
    return list.map(function (r) { return [r[0], r[1] + dy, r[2], r[3], r[4], r[5]]; });
  }

  function rowTail(items, body) {
    for (var i = items.length - 1; i >= Math.max(0, items.length - 8); i--) {
      var row = items[i] && items[i].render && items[i].render(true);
      if (!row || !row.offsetHeight || row.querySelectorAll('.card').length < 2) continue;
      var r = row.getBoundingClientRect();
      var list = bones.plates(row, { left: body.getBoundingClientRect().left, top: r.top }, r, true);
      if (list.length < 3) continue;
      var h = r.height + (parseFloat(window.getComputedStyle(row).marginBottom) || 0);
      return plank(list.concat(moved(list, h)), h * 2, 0);
    }
    return null;
  }

  function gridTail(grid, body) {
    var cards = grid.children;
    var last = [];
    var full = [];
    for (var i = cards.length - 1; i >= 0 && i > cards.length - 30; i--) {
      var card = cards[i];
      if (!card.offsetHeight) continue;
      if (!last.length || last[0].offsetTop === card.offsetTop) last.unshift(card);
      else if (!full.length || full[0].offsetTop === card.offsetTop) full.unshift(card);
      else break;
    }
    if (!full.length) return null;
    var left = body.getBoundingClientRect().left;
    var top = full[0].getBoundingClientRect().top;
    var h = last[0].offsetTop - full[0].offsetTop;
    var rest = [];
    var whole = [];
    each(full, function (card, n) {
      var r = card.getBoundingClientRect();
      var list = bones.plates(card, { left: left, top: top }, r, true);
      whole = whole.concat(list);
      if (n >= last.length) rest = rest.concat(list); // the places the last line has not filled
    });
    if (!whole.length || h < 40) return null;
    return plank(rest.concat(moved(whole, h), moved(whole, h * 2)), h * 2, h);
  }

  // ------------------------------------------------------------------ the posters under the screen

  var soonAt = 0;
  var coming = []; // the pictures asked for from here

  function soon(ms) {
    if (saving || env.tvBox) return; // a TV goes a row at a time: the two screens Lampa looks ahead are enough for it
    clearTimeout(soonAt);
    soonAt = setTimeout(safe(posters), ms);
  }

  /** Lampa asks for a card's picture within two screens; a finger covers them in half a second. Those further down come
   *  from here, when no picture on the screen is waiting: a few at a time, last in the browser's queue. */
  function posters() {
    if (document.hidden) return;
    coming = coming.filter(function (img) { return !img.complete; });
    if (coming.length > 4 || bones.busy()) return soon(250);
    var slide = document.querySelector('.activity--active');
    if (!slide || slide.classList.contains('activity--load')) return;
    var W = window.innerWidth;
    var H = window.innerHeight;
    var n = 0;
    each(slide.querySelectorAll('.layer--visible'), function (el) {
      // a row is called by Lampa (it then calls its cards three screens to the right)
      if (n > 9 || el.called_visible || el.classList.contains('items-line')) return;
      var r = el.getBoundingClientRect();
      if (!r.width || r.top < 0 || r.top > H * 5 || r.left > W || r.right < 0) return;
      el.called_visible = true; // Lampa's own mark: it does not call a card twice
      var pics = el.querySelectorAll('img');
      each(pics, function (img) { if ('fetchPriority' in img) img.fetchPriority = 'low'; });
      Lampa.Utils.trigger(el, 'visible');
      each(pics, function (img) { coming.push(img); });
      n++;
    });
    if (n) soon(300);
  }

  // ------------------------------------------------------------------ a title before it is opened

  var asked = {};
  var flying = {}; // the titles asked for from here: not answered yet, or answered and not opened yet
  var WARM = 3;    // so many answers wait in memory for their page (Lampa's store has them all)
  var titleTimer = 0;
  var pictureTimer = 0;
  var titleEl = null;

  function forget() {
    clearTimeout(titleTimer);
    clearTimeout(pictureTimer);
    titleTimer = 0;
    titleEl = null;
  }

  function isTitle(card) {
    return !!card && +card.id > 0 && !!(card.title || card.name) && (card.release_date !== undefined || card.first_air_date !== undefined);
  }

  /** Its answers go into Lampa's own store, its picture into the browser's. */
  function title(card) {
    if (saving || !isTitle(card) || navigator.onLine === false || (env.playing && env.playing())) return;
    if (env.logo) env.logo(card);
    var source = card.source || 'tmdb';
    if (source !== 'tmdb' && source !== 'cub') return;
    var method = card.media_type === 'tv' || (!card.media_type && card.name) ? 'tv' : 'movie';
    var key = source + method + card.id;
    if (asked[key]) return;
    asked[key] = true;
    var full = joins(source);
    if (!full || !Lampa.Storage.field('request_caching')) return;
    var f = flying[key] = { at: Date.now(), next: null, data: null };
    var done = function (ok) {
      return function (data) {
        if (ok && !(data && data.movie)) ok = false; // the title itself did not come: Lampa calls that an answer too
        if (!ok) setTimeout(function () { delete asked[key]; }, 10000);
        if (ok && !f.next && flying[key] === f) {
          f.data = data;
          var warm = Object.keys(flying).filter(function (k) { return flying[k].data; });
          if (warm.length > WARM) delete flying[warm[0]];
          return;
        }
        if (flying[key] === f) delete flying[key];
        if (f.next) f.next(ok, data);
      };
    };
    full.call(Lampa.Api.sources[source], { id: card.id, method: method, card: card, source: source }, done(true), done(false));
    var url = env.picture && env.picture(card);
    if (url) new Image().src = url;
  }

  /** The card was pressed before the answer came: the page takes that answer, it does not ask for the same once more. */
  function joins(source) {
    var api = Lampa.Api && Lampa.Api.sources && Lampa.Api.sources[source];
    if (!api || typeof api.full !== 'function') return null;
    if (api.__mxbFull) return api.__mxbFull;
    var full = api.__mxbFull = api.full;
    api.full = function (params, ok, fail) {
      var self = this;
      var args = arguments;
      var key = params && source + params.method + params.id;
      var f = params && flying[key];
      if (!f || f.next || (!f.data && Date.now() - f.at > 5000)) return full.apply(self, args);
      if (f.data) {
        delete flying[key]; // the page changes what it gets: it is for one page only
        return setTimeout(function () { ok(f.data); }, 0);
      }
      var over = false;
      var ask = function () {
        if (over) return;
        over = true;
        full.apply(self, args);
      };
      var late = setTimeout(ask, 4000); // it was cancelled on the way: nobody would tell
      f.next = function (good, data) {
        clearTimeout(late);
        if (over || !good) return ask();
        over = true;
        ok(data);
      };
    };
    return full;
  }

  function wait(el, ms, still) {
    if (el === titleEl) return;
    forget();
    titleEl = el;
    titleTimer = setTimeout(safe(function () {
      if (titleEl !== el || !document.contains(el) || (still && !still(el))) return;
      title(env.cardOf(el));
    }), ms);
  }

  /** A TV's title page opens with its picture (tvopen.js): in a catalogue nothing has asked for it yet, and the data waits
   *  for a longer rest, so OK gave a name on an empty screen for a second. */
  function pictureOf(el) {
    pictureTimer = setTimeout(safe(function () {
      if (saving || navigator.onLine === false || titleEl !== el || !el.classList.contains('focus')) return;
      var card = env.cardOf(el);
      var url = isTitle(card) && env.picture ? env.picture(card) : '';
      if (url) new Image().src = url;
    }), 300);
  }

  /** A hero's title that stays on the screen (TV and computer: under the buttons; a phone: its slide). */
  var heroTimer = 0;

  function resting(card) {
    clearTimeout(heroTimer);
    heroTimer = setTimeout(safe(function () {
      if (!document.hidden && !bones.busy()) title(card);
    }), 2200);
  }

  function watchTitles() {
    if (!env.cardOf) return;
    var CARD = '.card, .mxu-fcard, .mxu-slide';
    if (env.phone) {
      var from = null;
      document.addEventListener('touchstart', safe(function (e) {
        var t = e.touches && e.touches.length === 1 && e.target.closest && e.target.closest(CARD);
        if (!t) return forget();
        from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        wait(t, 60);
      }), { capture: true, passive: true });
      document.addEventListener('touchmove', safe(function (e) {
        var p = e.touches && e.touches[0];
        if (titleEl && from && p && Math.abs(p.clientX - from.x) + Math.abs(p.clientY - from.y) > 10) forget();
      }), { capture: true, passive: true });
      return;
    }
    // the remote and the keys: a card they rest on
    document.addEventListener('hover:focus', safe(function (e) {
      var t = e.target && e.target.closest && e.target.closest(CARD);
      if (!t) return;
      var other = t !== titleEl;
      wait(t, env.tvBox ? 1000 : 350, function (el) { return el.classList.contains('focus'); });
      if (env.tvBox && other) pictureOf(t);
    }), true);
    if (env.desk || env.pc) {
      document.addEventListener('mouseover', safe(function (e) {
        var t = e.target.closest && e.target.closest(CARD);
        if (t) wait(t, 130);
        else if (titleEl && !titleEl.classList.contains('focus')) forget();
      }), { capture: true, passive: true });
    }
  }

  // ------------------------------------------------------------------ search

  var FEW = T('Введите хотя бы две буквы');
  var FAILED = T('Не удалось загрузить. Проверьте интернет и повторите поиск');

  /** The word goes to the sources soon after its last letter, a word of two letters too (Lampa: from three; for a
   *  shorter one it said that nothing was found without having looked). Till the results come, their plates stand
   *  there. */
  function quick(sources) {
    var find = sources.search;
    var timer = 0;
    var faces = 0;
    var sent = null; // the word being looked for, or found
    var sentAt = 0;
    var again = false; // it did not come: the same word may be asked for once more
    var few = false;
    var typing = false;
    var long = false; // two letters and more
    var pause = env.tvBox ? 900 : 450; // a remote takes about a second for a letter
    if (typeof find !== 'function' || sources.__mxbQuick) return;
    sources.__mxbQuick = true;

    function look() {
      var s = bones.searchPage();
      if (!s) return;
      var tab = s.querySelector('.search-source.active');
      var on = !!tab && tab.classList.contains('search-source--loading');
      if (!on && typing) on = !s.querySelector('.search__results .card, .search__results .selector');
      bones.search(on);
      if (few) say(s, FEW);
      clearTimeout(faces);
      if (env.phone && !saving && !on) faces = setTimeout(safe(function () { names(s); }), 700);
    }

    /** The first ones found: is their name a picture? Asked at the press, its room stood empty on the title's page. */
    function names(s) {
      if (!s.isConnected || navigator.onLine === false) return;
      each([].slice.call(s.querySelectorAll('.search__results .card'), 0, 4), function (el) {
        var card = env.cardOf(el);
        if (isTitle(card) && env.logo) env.logo(card);
      });
    }

    function say(root, words) {
      var el = root && root.querySelector('.search-looking__text');
      if (el && el.textContent !== words) el.textContent = words;
    }

    sources.search = function (query, now) {
      var self = this;
      var text = String(query || '');
      var letters = text.replace(/\s/g, '').length;
      clearTimeout(timer);
      typing = false;
      few = letters === 1;
      long = letters > 1;
      if (!long) {
        sent = null;
        find.apply(self, arguments);
        return look();
      }
      if (text === sent && !again) return look(); // it is on its way, or here (Lampa dropped the request and asked no more)
      typing = true;
      look();
      timer = setTimeout(safe(function () {
        // Lampa takes a word of three letters and more, and never the same one twice: spaces after it make it so
        var word = text + (again && text === sent ? ' ' : '');
        while (word.length < 3) word += ' ';
        sent = text;
        sentAt = Date.now();
        again = false;
        find.call(self, word, true);
        setTimeout(safe(function () { // it has begun by then (the tab says so), or there was nothing to look for
          typing = false;
          look();
        }), 40);
      }), now ? 0 : pause);
    };

    /** The search opened again where it was left (back.js): Lampa keeps the results of its words for a day, they are
     *  not asked for anew. Without the word as Lampa has it: a new search. */
    sources.__mxbAgain = function (text, word, results) {
      clearTimeout(timer);
      typing = few = again = false;
      long = true;
      sent = null;
      if (!word) return sources.search(text, true);
      sent = text;
      sentAt = Date.now();
      find.call(sources, word, true);
      each(results, function (r) { r.cancel(); });
      each(results, function (r) { if (!(r.params && r.params.lazy)) r.recall(word); });
      look();
    };

    // the remote on Lampa's keyboard: a word of two letters was no search to it, every key passed dropped the request
    var cancel = sources.cancel;
    sources.cancel = function () {
      if (!long && typeof cancel === 'function') cancel.apply(this, arguments);
    };

    // a tab says itself that it is looking for something, that it has found it, that it is the one shown
    setTimeout(safe(function () {
      if (window.MutationObserver) new MutationObserver(safe(look)).observe(sources.tabs(), { subtree: true, attributes: true, attributeFilter: ['class'] });
    }), 0);
    sources.listener.follow('finded', safe(function (e) {
      if (!e || e.count || !sent || !lost(sentAt)) return;
      again = true;
      say(e.result && e.result.render && e.result.render(true), FAILED);
    }));
    // the internet is back: what did not come is asked for once more
    var back = safe(function () {
      if (again && sent) sources.search(sent, true);
    });
    window.addEventListener('online', back);
    var off = function () {
      clearTimeout(timer);
      clearTimeout(faces);
      window.removeEventListener('online', back);
      if (Lampa.Search.listener.remove) Lampa.Search.listener.remove('close', off);
    };
    Lampa.Search.listener.follow('close', off);
  }

  // ------------------------------------------------------------------

  function start(options) {
    env = options || {};
    var net = navigator.connection || {};
    saving = !!net.saveData || /(^|-)2g$/.test(net.effectiveType || '');
    safe(requests)();
    safe(rows)();
    try { each(Lampa.Activity.all(), safe(farther)); } catch (e) { /* no page yet */ }
    Lampa.Listener.follow('activity', safe(function (e) {
      if (!e || !e.object) return;
      if (e.type === 'init') {
        starting = e.object.activity && e.object.activity.component;
        honest(e.object);
      } else starting = null;
      if (e.type === 'create' || e.type === 'start') farther(e.object);
      if (e.type === 'start') {
        var c = e.object.activity && e.object.activity.component;
        if (c && c.__mxbRun) c.__mxbRun();
        forget();
        fill(e.object, 1500);
        soon(1200);
      }
    }));
    if (!env.tvBox) {
      document.addEventListener('visible', function () { soon(400); }, true);
      document.addEventListener('scroll', function () { soon(200); }, { capture: true, passive: true });
    }
    watchTitles();
    if (Lampa.Search && Lampa.Search.listener) {
      Lampa.Search.listener.follow('sources', safe(function (e) { if (e && e.sources) quick(e.sources); }));
    }
  }

  window.MxAhead = { start: safe(start), title: safe(title), resting: safe(resting) };
})();
