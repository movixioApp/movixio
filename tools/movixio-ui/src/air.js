// The film's colours over its own page (window.MxAir): the title's picture, as small as a stamp and blurred, stretched
// over the page. It is drawn once and stands still while the page moves; the lighter the picture, the less of it is
// laid on, so the words read the same on every title.
//
// A computer and a phone have it under the whole page, and the picture melts into it (masks: desk.css, phone.css). A TV's
// graphics chip has no strength for masks: there it lies over the page's black gradients, clear where the picture is,
// and comes when the page stands (tvopen.js moves the picture to its place on black).
//
// How much of it is the viewer's choice («Цвет фильма» in the interface settings; env.much() says).
(function () {
  'use strict';
  if (window.MxAir) return;

  var W = 16;  // the stamp
  var H = 9;
  var MUCH = { off: 0, soft: 0.55, mid: 1, bright: 1.6 };

  var env = null;
  var host = null;
  var now = '';     // whose picture is on the page
  var last = null;  // the card it is of
  var ready = {};   // a picture's address: its colours
  var count = 0;

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try { console.warn('[movixio-ui] air', e && e.message ? e.message : e); } catch (x) { /* no console */ }
      }
    };
  }

  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /** The stamp blurred by about one of its dots, its colours twice as strong. By hand: Safari's canvas has no filters. */
  function soften(d) {
    var K = [0.46, 0.24, 0.03];
    var pass = function (from, dx, dy) {
      var out = new Float32Array(from.length);
      for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
          for (var k = -2; k <= 2; k++) {
            var at = (Math.max(0, Math.min(H - 1, y + k * dy)) * W + Math.max(0, Math.min(W - 1, x + k * dx))) * 3;
            for (var c = 0; c < 3; c++) out[(y * W + x) * 3 + c] += from[at + c] * K[Math.abs(k)];
          }
        }
      }
      return out;
    };
    var rgb = new Float32Array(W * H * 3);
    for (var i = 0; i < W * H; i++) for (var c = 0; c < 3; c++) rgb[i * 3 + c] = d[i * 4 + c];
    rgb = pass(pass(rgb, 1, 0), 0, 1);
    for (i = 0; i < W * H; i++) {
      var l = rgb[i * 3] * 0.21 + rgb[i * 3 + 1] * 0.72 + rgb[i * 3 + 2] * 0.07;
      for (c = 0; c < 3; c++) d[i * 4 + c] = Math.max(0, Math.min(255, l + 2 * (rgb[i * 3 + c] - l)));
    }
  }

  /** A dot that would shine through the words (a pure red, a lamp) is brought down to what they stand on; o: how much of
   *  the picture is laid on. */
  function calm(d, o) {
    var of = function (v) { return Math.pow(v / 255 * o * MUCH.bright, 2.2); };
    for (var i = 0; i < d.length; i += 4) {
      var l = of(d[i]) * 0.21 + of(d[i + 1]) * 0.72 + of(d[i + 2]) * 0.07;
      if (l > 0.07) for (var c = 0; c < 3; c++) d[i + c] *= Math.pow(0.07 / l, 1 / 2.2);
    }
  }

  /** A TV's: nothing over the picture (it stands at the top right), all of it to the left and below. */
  function clear(d) {
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var a = Math.max(1 - (x + 0.5) / W / 0.62, (y + 0.5) / H / 0.78 - 0.3);
        a = Math.max(0, Math.min(1, a * 1.5));
        d[(y * W + x) * 4 + 3] = Math.round(255 * (0.1 + 0.9 * a * a * (3 - 2 * a)));
      }
    }
  }

  /** The colours of a picture: { c: a canvas, o: how much of it }. */
  function draw(img) {
    var small = canvas(W, H);
    var s = small.getContext('2d');
    s.imageSmoothingQuality = 'high';
    s.drawImage(img, 0, 0, W, H);
    var data = s.getImageData(0, 0, W, H); // (from another address: not to be read, it throws)
    var sum = 0;
    for (var i = 0; i < data.data.length; i += 4) sum += data.data[i] * 0.21 + data.data[i + 1] * 0.72 + data.data[i + 2] * 0.07;
    var light = sum / (W * H) / 255;
    var o = Math.max(0.2, Math.min(0.55, 0.13 / Math.max(light, 0.01)));
    soften(data.data);
    calm(data.data, o);
    if (env.tv) clear(data.data);
    s.putImageData(data, 0, 0);
    var c = canvas(96, 54);
    var g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, 96, 54);
    return { c: c, o: o };
  }

  /** fn({ c, o }) at once if the picture is known, else when it has come. */
  function colours(url, fn) {
    if (ready[url]) return fn(ready[url], true);
    var img = new Image();
    var here = safe(function () {
      if (!ready[url]) {
        if (++count > 30) { ready = {}; count = 1; }
        ready[url] = draw(img);
      }
      fn(ready[url], false);
    });
    img.onload = here;
    img.src = url;
  }

  function much() {
    var k = MUCH[env.much()];
    return k === undefined ? MUCH.bright : k;
  }

  function layer(got) {
    var el = canvas(96, 54);
    el.className = 'mxu-air__c';
    el.getContext('2d').drawImage(got.c, 0, 0);
    el.style.setProperty('--o', Math.min(1, got.o * much()).toFixed(2));
    return el;
  }

  function on(el) {
    el.offsetWidth; // it fades in
    el.classList.add('is-on');
  }

  function drop(fast) {
    each([].slice.call(host.children), function (el) {
      el.classList.remove('is-on');
      if (fast) return host.removeChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 900);
    });
  }

  /** The page of this card is open (null: another page). */
  function show(card) {
    last = card;
    if (env.tv) return;
    var url = card && much() ? env.image(card.backdrop_path || card.poster_path, 'w300') : '';
    if (url === now) return;
    now = url;
    drop(env.phone); // a phone's pages go as whole sheets: the old one's colours go with it
    if (url) colours(url, function (got) {
      if (now !== url) return;
      var el = layer(got);
      host.appendChild(el);
      on(el);
    });
  }

  /** A TV's title page is there: its colours are a part of it. */
  function page(el, card) {
    if (!env || !env.tv) return;
    el.__mxAir = card;
    tvPage(el);
  }

  function tvPage(el) {
    var card = el.__mxAir;
    var box = el.querySelector('.mxu-air');
    if (box) box.parentNode.removeChild(box);
    var url = card && much() ? env.image(card.backdrop_path || card.poster_path, 'w300') : '';
    if (!url) return;
    box = document.createElement('div');
    box.className = 'mxu-air';
    var shade = el.querySelector('.mxu-ft-shade');
    el.insertBefore(box, shade ? shade.nextSibling : null);
    colours(url, function (got) {
      if (!box.parentNode) return;
      var c = layer(got);
      box.appendChild(c);
      on(c);
    });
  }

  /** The viewer chose another strength. */
  function changed() {
    if (!env) return;
    document.body.classList.toggle('mxu-aired', !!much());
    if (env.tv) return each(document.querySelectorAll('.mxu-ft-page'), function (el) { if (el.__mxAir) tvPage(el); });
    now = null;
    show(last);
  }

  /** env: { tv, phone, image(path, size), much(), open() — a title's page is the one on the screen }. */
  function start(e) {
    if (env) return;
    env = e;
    host = document.createElement('div');
    host.className = 'mxu-air';
    if (!env.tv) document.body.insertBefore(host, document.body.firstChild);
    changed();
    if (env.tv) return;
    Lampa.Listener.follow('activity', safe(function (e) {
      if (e && e.type === 'start') show((e.component === 'full' && e.object && (e.object.card || e.object.movie)) || null);
    }));
    // opened by its address: the picture is known with the title's data
    Lampa.Listener.follow('full', safe(function (e) {
      if (e && e.type === 'complite' && e.data && e.data.movie && env.open()) show(e.data.movie);
    }));
  }

  window.MxAir = { start: safe(start), page: safe(page), changed: safe(changed) };
})();
