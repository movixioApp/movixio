// A title in its own letters (window.MxLogo): the film's logo in the place of its name, when there is one in the language
// the name is written in. A name is never changed for a logo under one's eyes: its room is kept from the start, and what
// has not come in WAIT_MS leaves the name there. A logo that would not be seen on our dark pages is not taken: one with a
// background of its own, one in dark colours (black letters alone are turned white).
//
// It costs the viewer's line as little as it can:
//  - what was found out about a title is kept on the device (which logo, or none; how it looks): a title seen before is not
//    asked about again, a logo that did not fit is not fetched again; the picture itself lies in the browser's store;
//  - the size is the least that looks sharp;
//  - what is fetched before its turn comes one at a time, after what the page itself needs, and never while a film plays,
//    the page is out of sight or the device is asked to spare its traffic (then there are no logos at all).
//
// The pictures come from the site's own address, so they can be read; from another one a logo is taken as it is.
(function () {
  'use strict';
  if (window.MxLogo) return;

  var WAIT_MS = 600;    // for the picture, its room is empty meanwhile
  var UNSURE_MS = 350;  // for the answer whether there is one (the page of a title nobody has rested on)
  var AHEAD_MS = 1200;  // what is on the screen comes first
  var HELD = 16;        // pictures kept ready to be shown
  var TITLES = 400;     // titles remembered on the device
  var DAY = 86400000;
  var env = null;   // { image(path, size), tmdb(method, ok, fail), lang(), playing(), store(key, ms), keep(key, data) }
  var seen = {};    // a logo's path → { look: 'ok' | 'white' | 'no', src, img, wait: [fn] }
  var held = [];    // those with a picture, the last shown at the end
  var asked = {};   // a title's key → { wait: [fn] }, while it is being asked about
  var memo = null;  // { l: language, t: { a title's key: [day, path or '', width / height] }, p: { path: look } }
  var saving = false;

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] logo', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  // ---- what is known on this device

  function memory() {
    var lang = env ? env.lang() : '';
    if (memo && memo.l === lang) return memo;
    var kept = env && env.store ? env.store('logos', 90 * DAY) : null;
    memo = kept && kept.d && kept.d.l === lang && kept.d.t && kept.d.p ? kept.d : { l: lang, t: {}, p: {} };
    return memo;
  }

  var writing = 0;

  function write() {
    clearTimeout(writing);
    writing = 0;
    if (memo && env && env.keep) env.keep('logos', memo);
  }

  /** The last used stands last: the first go when there are too many. */
  function remember(box, key, value) {
    delete box[key];
    box[key] = value;
    var keys = Object.keys(box);
    for (var i = 0; i < keys.length - TITLES; i++) delete box[keys[i]];
    if (!writing) writing = setTimeout(safe(write), 3000);
  }

  function today() {
    return Math.floor(Date.now() / DAY);
  }

  /** The languages a logo may be in for this title, for TMDB's list: the one its name is written in. A name that was not
   *  translated is in the film's own. (The catalogue has no Belarusian names: they come in Russian.) */
  function langs(card) {
    var code = env ? env.lang() : 'ru';
    var list = [code === 'be' ? 'ru' : code];
    var name = card.title || card.name || '';
    var own = card.original_title || card.original_name || '';
    if (own && name === own && card.original_language && list.indexOf(card.original_language) < 0) list.push(card.original_language);
    return list.join(',');
  }

  /** The logo of a title from its pictures at TMDB (the best liked first): { p: path, r: width / height } or null. */
  function pick(d, card) {
    var list = (d && d.images && d.images.logos) || (d && d.logos) || [];
    var ok = langs(card).split(',');
    var spare = null;
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      var r = +l.aspect_ratio || (l.height ? l.width / l.height : 0);
      if (!l.file_path || ok.indexOf(l.iso_639_1) < 0 || !(r > 0.7 && r < 16)) continue;
      var one = { p: l.file_path.replace(/\.svg$/i, '.png'), r: Math.round(r * 100) / 100 };
      if (r >= 1.3 && r <= 9) return one;
      spare = spare || one; // a square or a long thin one: only when there is no other
    }
    return spare;
  }

  /** Its size in a room { w, h, a }: logos of all shapes take about the same area, so none shouts over the others. */
  function fit(r, room) {
    var w = Math.min(Math.sqrt(room.a * r), room.w, room.h * r);
    return { w: w, h: w / r };
  }

  function look(img) {
    try {
      var c = document.createElement('canvas');
      c.width = 64;
      c.height = 32;
      var x = c.getContext('2d');
      x.drawImage(img, 0, 0, 64, 32);
      var d = x.getImageData(0, 0, 64, 32).data;
      var n = 0;
      var light = 0;
      var colour = 0;
      var dark = 0;
      for (var i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 100) continue;
        var hi = Math.max(d[i], d[i + 1], d[i + 2]);
        n++;
        light += hi;
        colour += hi - Math.min(d[i], d[i + 1], d[i + 2]);
        if (hi < 64) dark++;
      }
      if (n < 20 || n > 64 * 32 * 0.94) return 'no';
      if (light / n < 80) return colour / n < 24 ? 'white' : 'no';
      return dark / n > 0.5 ? 'no' : 'ok';
    } catch (e) {
      return 'ok';
    }
  }

  /** The picture stays ready for the next time; the ones shown long ago leave the memory (the browser's store has them). */
  function hold(path) {
    held = held.filter(function (p) { return p !== path; });
    held.push(path);
    while (held.length > HELD) delete seen[held.shift()];
  }

  /** px: how many real pixels across it will be. done(look, src): at once for one that is here already.
   *  low: nobody waits for it yet. */
  function load(logo, px, done, low) {
    var s = seen[logo.p];
    var how = memory().p[logo.p];
    if (how === 'no') return done('no', '');
    if (s && s.look) {
      hold(logo.p);
      return done(s.look, s.src);
    }
    if (s) {
      if (!low && 'fetchPriority' in s.img) s.img.fetchPriority = 'high';
      return s.wait.push(done);
    }
    s = seen[logo.p] = { look: '', src: env.image(logo.p, px <= 600 ? 'w500' : px <= 940 ? 'w780' : 'w1280'), wait: [done] };
    var img = s.img = new Image(); // held: a picture nobody holds is read anew
    var end = function (how, sure) {
      var list = s.wait;
      s.wait = [];
      if (sure) remember(memory().p, logo.p, how);
      if (how === 'no') delete seen[logo.p]; // (no network: it may be back next time)
      else {
        s.look = how;
        hold(logo.p);
      }
      for (var i = 0; i < list.length; i++) safe(list[i])(how, s.src);
    };
    if ('fetchPriority' in img) img.fetchPriority = low ? 'low' : 'high';
    img.onload = function () { end(how || look(img), true); };
    img.onerror = function () { end('no', false); };
    img.src = s.src;
  }

  function pixels(width) {
    return width * Math.min(window.devicePixelRatio || 1, 2); // (three dots to a pixel are no sharper to the eye)
  }

  // ---- fetched before its turn

  var line = [];
  var going = false;
  var soon = 0;

  function calm() {
    return !document.hidden && !(env.playing && env.playing());
  }

  function later(ms) {
    if (!soon) soon = setTimeout(safe(function () {
      soon = 0;
      next();
    }), ms);
  }

  function next() {
    if (going || !line.length) return;
    if (!calm()) {
      line = []; // by the end of the film it is something else that is needed
      return;
    }
    if (document.readyState !== 'complete') return later(AHEAD_MS);
    var one = line.pop(); // asked for last: the likeliest
    if (seen[one.logo.p]) return next();
    going = true;
    load(one.logo, one.px, function () {
      going = false;
      if (line.length) later(150);
    }, true);
  }

  function ahead(logo, room, unit) {
    if (!logo || !env || saving || seen[logo.p] || memory().p[logo.p] === 'no') return;
    line = line.filter(function (one) { return one.logo.p !== logo.p; });
    line.push({ logo: logo, px: pixels(fit(logo.r, room).w * unit) });
    if (line.length > 3) line.shift();
    later(AHEAD_MS);
  }

  /** The name into its place on the page, or its logo. unit: CSS px in a unit of the room.
   *  o: { till: when it is late, words: called when the name stays after all }. */
  function put(el, text, logo, room, unit, o) {
    var turn = el.__mxl = (el.__mxl || 0) + 1;
    var words = function () {
      el.classList.remove('mxu-tlogo', 'is-wait', 'is-in');
      el.textContent = text;
    };
    words();
    if (!logo || !env || saving) return false;
    var size = fit(logo.r, room);
    var here = false;
    var late = 0;
    var left = function () {
      words();
      if (o && o.words) safe(o.words)();
    };
    keepRoom(el, size.w, room.fix ? room.h : size.h);
    load(logo, pixels(size.w * unit), safe(function (how, src) {
      if (el.__mxl !== turn || late < 0) return;
      clearTimeout(late);
      here = true;
      if (how === 'no') return left();
      el.textContent = '';
      var img = document.createElement('img');
      img.className = 'mxu-tlogo__img' + (how === 'white' ? ' is-white' : '');
      img.alt = '';
      img.decoding = 'sync'; // it is ready: not a frame without it
      img.src = src;
      var name = document.createElement('span');
      name.className = 'mxu-tlogo__name'; // read aloud, and by whoever asks the page for its name
      name.textContent = text;
      el.appendChild(img);
      el.appendChild(name);
      el.classList.remove('is-wait');
      if (late) el.classList.add('is-in'); // it was waited for: it fades in
    }));
    if (!here) late = setTimeout(safe(function () {
      late = -1;
      if (el.__mxl === turn) left();
    }), o && o.till ? Math.max(0, o.till - Date.now()) : WAIT_MS);
    return true;
  }

  /** The room of a logo, empty for now. */
  function keepRoom(el, w, h) {
    el.style.setProperty('--lw', w.toFixed(1));
    el.style.setProperty('--lh', h.toFixed(1));
    el.classList.add('mxu-tlogo', 'is-wait');
  }

  // ---- the logo of any title

  function keyOf(card) {
    return (card.media_type === 'tv' || (!card.media_type && (card.name || card.first_air_date)) || card.number_of_seasons ? 'tv/' : 'movie/') + card.id;
  }

  function ours(card) {
    return !!card && card.id > 0 && (!card.source || /^(tmdb|cub)$/.test(card.source));
  }

  /** What is known of a title's logo: { p, r }, null (it has none, or none that fits) or undefined (nobody has asked). */
  function known(card) {
    if (!ours(card)) return null;
    var m = memory();
    var t = m.t[keyOf(card)];
    if (!t || today() - t[0] > (t[1] ? 30 : 5)) return undefined; // (a new film gets its logo later)
    return t[1] && m.p[t[1]] !== 'no' ? { p: t[1], r: t[2] } : null;
  }

  function tell(card, logo) {
    if (env && ours(card)) remember(memory().t, keyOf(card), [today(), logo ? logo.p : '', logo ? logo.r : 0]);
  }

  /** done(logo or null). It is asked once, whoever wants to know. */
  function ask(card, done) {
    done = done || function () {};
    var is = env ? known(card) : null;
    if (is !== undefined || saving) return done(is || null);
    var key = keyOf(card);
    if (asked[key]) return asked[key].push(done);
    var list = asked[key] = [done];
    var end = function (logo) {
      delete asked[key];
      for (var i = 0; i < list.length; i++) safe(list[i])(logo);
    };
    env.tmdb(key + '/images?include_image_language=' + langs(card), function (d) {
      tell(card, pick(d, card));
      end(known(card) || null);
    }, function () {
      end(null);
    });
  }

  /** Somebody rests on this title: its page may be opened next. */
  function rest(card, room, unit) {
    if (!env || saving || !calm()) return;
    ask(card, function (logo) { ahead(logo, room, unit); });
  }

  // ---- a title's page: a logo or a name is chosen once, when it opens

  var pages = typeof WeakMap === 'function' ? new WeakMap() : null; // Lampa's activity → its choice
  var lately = {}; // a title's key → its choice: the way to the page starts before Lampa has an activity for it

  /** { at, logo: { p, r } | null | undefined (not chosen yet), wait: [fn] }. now: it cannot wait. */
  function choice(card, object, now) {
    var c = object && pages && pages.get(object);
    if (!c) {
      var key = ours(card) ? keyOf(card) : '';
      c = key && lately[key];
      if (!c || Date.now() - c.at > 6000) {
        c = { at: Date.now(), logo: env && !saving ? known(card) : null, wait: [] };
        lately = {};
        if (key) lately[key] = c;
        if (c.logo === undefined && !now) {
          ask(card, function (logo) { settle(c, logo); });
          setTimeout(function () { settle(c, null); }, UNSURE_MS);
        }
      }
      if (object && pages) pages.set(object, c);
    }
    if (now) settle(c, null);
    return c;
  }

  function settle(c, logo) {
    if (c.logo !== undefined) return;
    c.logo = logo;
    var list = c.wait;
    c.wait = [];
    for (var i = 0; i < list.length; i++) safe(list[i])();
  }

  /** Lampa makes a page for this title (again, perhaps: then it is chosen anew). */
  function begin(card, object, now) {
    if (pages) pages.delete(object);
    choice(card, object, now);
  }

  /** The name of a title's page. o: { card, object, text, room, unit, now: true for the page itself, words: fn }. */
  function title(el, o) {
    var c = choice(o.card, o.object, o.now);
    var show = function () {
      put(el, o.text, c.logo, o.room, o.unit, {
        till: c.at + WAIT_MS,
        words: function () {
          c.logo = null; // and so it stays on this page
          if (o.words) o.words();
        }
      });
    };
    if (c.logo === undefined) {
      keepRoom(el, o.room.w, o.room.h);
      c.wait.push(function () { if (document.contains(el)) show(); });
    } else show();
    // opened in haste: known the next time
    if (o.now && !c.logo && known(o.card) === undefined) setTimeout(safe(function () {
      if (calm()) ask(o.card);
    }), 2500);
    return !!c.logo;
  }

  function start(e) {
    env = e;
    var net = navigator.connection || {};
    saving = !!net.saveData || /(^|-)2g$/.test(net.effectiveType || '');
    window.addEventListener('pagehide', safe(function () { if (writing) write(); }));
  }

  window.MxLogo = {
    start: safe(start), langs: langs, pick: pick, fit: fit, load: safe(load), ahead: safe(ahead), put: put, pixels: pixels,
    known: known, tell: safe(tell), rest: safe(rest), begin: safe(begin), title: safe(title),
    chosen: function (card, object) { return choice(card, object, true).logo || null; }
  };
})();
