// A TV left alone (window.MxRest). Lampa's own screensaver there is a film in full HD, played over the page for as long as
// nobody comes: on a box with 2 GB it takes what memory is left, and the first key after it waited for seconds, till
// Android offered to close the app (2026-12-27). Ours: pictures of the titles on the page, one at a time, the clock and
// the date; after a while the clock alone on black. Nothing moves between two pictures, nothing is played.
//
// It is one more kind in Lampa's list (Settings → Screensaver), the first one: who has chosen another keeps it.
(function () {
  'use strict';
  if (window.MxRest) return;

  var FADE_MS = 1400;         // tv.css, .mxr__pic
  var times = {
    next: 40000,              // a picture
    dark: 20 * 60000,         // then the clock alone: the room is dark, nobody looks
    move: 60000               // it changes its place so often then: a panel remembers what stands still
  };
  var MANY = 30;
  var env = null;

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] rest', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  function two(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function today() {
    var lang = 'ru';
    try { lang = Lampa.Storage.get('language', 'ru') || 'ru'; } catch (e) { /* no storage */ }
    var d = new Date();
    try {
      return d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
    } catch (e) {
      return two(d.getDate()) + '.' + two(d.getMonth() + 1);
    }
  }

  /** The titles of the open page, in another order every time. */
  function titles() {
    var seen = {};
    var list = [];
    var cards = document.querySelectorAll('.activity .card');
    for (var i = 0; i < cards.length; i++) {
      var d = cards[i].card_data;
      if (!d || !d.backdrop_path || seen[d.backdrop_path] || !(d.title || d.name)) continue;
      seen[d.backdrop_path] = true;
      list.push(d);
    }
    for (var n = list.length - 1; n > 0; n--) {
      var k = Math.floor(Math.random() * (n + 1));
      var x = list[n];
      list[n] = list[k];
      list[k] = x;
    }
    return list.slice(0, MANY);
  }

  function Rest() {
    this.timers = {};
    this.at = -1;
    this.moved = 0;
  }

  Rest.prototype.create = function () {
    var box = document.createElement('div');
    box.className = 'mxr';
    box.innerHTML = '<img class="mxr__pic" alt=""><img class="mxr__pic" alt=""><div class="mxr__shade"></div>' +
      '<div class="mxr__words"><div class="mxr__clock"></div><div class="mxr__date"></div></div><div class="mxr__name"></div>';
    this.box = box;
    this.pics = box.querySelectorAll('.mxr__pic');
    this.words = box.querySelector('.mxr__words');
    this.name = box.querySelector('.mxr__name');
    this.list = titles();
    this.born = Date.now();
    this.clock();
    this.next();
  };

  Rest.prototype.render = function () {
    return this.box;
  };

  Rest.prototype.later = function (what, fn, ms) {
    clearTimeout(this.timers[what]);
    var self = this;
    this.timers[what] = setTimeout(safe(function () { if (self.box) fn.call(self); }), ms);
  };

  Rest.prototype.clock = function () {
    var d = new Date();
    this.box.querySelector('.mxr__clock').textContent = two(d.getHours()) + ':' + two(d.getMinutes());
    this.box.querySelector('.mxr__date').textContent = today();
    this.later('clock', this.clock, 60050 - (d.getSeconds() * 1000 + d.getMilliseconds()));
  };

  /** The words to one of their places. */
  Rest.prototype.place = function () {
    var ways = this.dark ? [[0, 0], [820, -120], [240, -560], [1060, -640], [520, -320]] : [[0, 0], [14, -10], [26, 4], [8, -22]];
    var way = ways[this.moved++ % ways.length];
    var u = env.unit();
    this.words.style.transform = 'translate(' + Math.round(way[0] * u) + 'px,' + Math.round(way[1] * u) + 'px)';
  };

  /** The next picture is fetched and drawn out of sight, then it comes over the one before; that one is let go. */
  Rest.prototype.next = function () {
    if (Date.now() - this.born > times.dark || !this.list.length) return this.night();
    var self = this;
    var card = this.list[++this.at % this.list.length];
    var url = env.picture(card);
    var on = this.pics[this.at % 2];
    var off = this.pics[(this.at + 1) % 2];
    var done = false;
    var show = safe(function () {
      if (done || !self.box) return;
      done = true;
      self.name.classList.remove('is-on');
      on.classList.add('is-on');
      off.classList.remove('is-on');
      self.later('name', function () {
        this.name.textContent = card.title || card.name;
        this.name.classList.add('is-on');
        off.removeAttribute('src');
        this.place();
      }, FADE_MS + 100);
      self.later('next', self.next, times.next);
    });
    this.later('next', function () { // it does not come: another one
      done = true;
      this.next();
    }, 15000);
    on.onload = function () {
      if (typeof on.decode === 'function') on.decode().then(show, show);
      else show();
    };
    on.onerror = safe(function () {
      if (done || !self.box) return;
      done = true;
      self.list.splice(self.at % self.list.length, 1);
      self.at--;
      self.later('next', self.next, 3000);
    });
    on.src = url;
  };

  Rest.prototype.night = function () {
    if (!this.dark) {
      this.dark = true;
      this.moved = 0;
      this.box.classList.add('is-dark');
      this.later('name', function () {
        this.pics[0].removeAttribute('src');
        this.pics[1].removeAttribute('src');
      }, FADE_MS + 100);
    }
    this.words.classList.remove('is-on');
    this.later('move', function () {
      this.place();
      this.words.classList.add('is-on');
      this.later('move', this.night, times.move);
    }, FADE_MS);
  };

  Rest.prototype.destroy = function () {
    for (var k in this.timers) clearTimeout(this.timers[k]);
    for (var i = 0; i < this.pics.length; i++) {
      this.pics[i].onload = this.pics[i].onerror = null;
      this.pics[i].removeAttribute('src');
    }
    if (this.box.parentNode) this.box.parentNode.removeChild(this.box);
    this.box = null;
  };

  /** Lampa takes its film out of the page and leaves it at that: the decoder and what was loaded stay till the browser
   *  gets round to them. */
  function letGo(kind) {
    var own = kind && kind.prototype && kind.prototype.destroy;
    if (!own) return;
    kind.prototype.destroy = function () {
      var html = this.html && (this.html[0] || this.html);
      var films = html && html.querySelectorAll ? html.querySelectorAll('video') : [];
      var r = own.apply(this, arguments);
      for (var i = 0; i < films.length; i++) {
        safe(function (v) {
          v.pause();
          v.removeAttribute('src');
          v.load();
        })(films[i]);
      }
      return r;
    };
  }

  function start(e) {
    var S = Lampa.Screensaver;
    var P = Lampa.Params;
    if (env || !S || !S.class_list || !P || !P.values || !P.defaults) return;
    env = e;
    for (var k in S.class_list) letGo(S.class_list[k]);
    S.class_list.movixio = Rest;
    var kinds = { movixio: 'Movixio' };
    var had = P.values.screensaver_type || {};
    for (var n in had) kinds[n] = had[n];
    P.values.screensaver_type = kinds;
    P.defaults.screensaver_type = 'movixio';
  }

  window.MxRest = {
    start: start,
    times: times,
    /** Is it on (or Lampa's own)? What turns by itself on the page waits: nobody sees it. */
    on: function () {
      var S = window.Lampa && Lampa.Screensaver;
      return !!(S && S.worked);
    }
  };
})();
