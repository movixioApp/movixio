/* The start page's cover (.mx-cover). Lampa starts, loads our plugins and draws itself under it; the viewer sees the
 * site when its first screen is drawn, never Lampa's own look on the way there.
 *   MxBoot.wait()   the look (tools/movixio-ui) runs and will say when it is ready
 *   MxBoot.ready()  it has drawn its first screen: the cover goes
 *   MxBoot.door()   for a few seconds the browser's «back» leaves the site: Lampa holds the viewer in it
 *   MxBoot.leave()  out of the site at once
 *   MxBoot.plain()  nothing of ours will draw here (the look is switched off, a site without it): the cover
 *                   goes as soon as Lampa is ready
 * A file that did not come is asked for again; when that does not help, the cover says so and offers another try.
 * ES5 without anything Lampa brings: this runs before every other script of the page. */
(function () {
  'use strict';

  var cover = document.querySelector('.mx-cover');
  if (!cover) return;

  var OURS = /\/(lampainit|movixio-ui)\.js/;   // without these two there is no look
  var PAUSES = [500, 2000, 5000];              // before each new try, ms
  var SLOW = 12000;       // a word that it is still coming
  var STUCK = 90000;      // nothing at all has come: offer another try
  var LATE = 12000;       // the look promised to answer and does not: it broke on this device, Lampa works without it
  var OLD = 1500;         // a look that promised nothing: an older file from the browser's cache, right after an update
  var NO_LOOK = 20000;    // Lampa is ready and the look never came nor failed (a blocker cut it out)

  var say = cover.querySelector('.mx-say');
  var again = cover.querySelector('.mx-again');
  var plainBtn = cover.querySelector('.mx-plain');
  var began = Date.now();
  var asking = false; // Lampa's choice of a language is on the screen
  var lampaAt = 0;
  var lookAt = 0;
  var expected = true;
  var promised = false;
  var opened = false;
  var stopped = false;
  var looks = 0;   // how many times the look did not come

  // the cover speaks before anything else has come: its few words are here in the languages we write ourselves
  var WORDS = {
    ru: ['Не получилось загрузить Movixio. Проверьте интернет и попробуйте ещё раз.', 'Загрузка идёт дольше обычного. Ещё немного…', 'Попробовать ещё раз', 'Открыть без оформления'],
    uk: ['Не вдалося завантажити Movixio. Перевірте інтернет і спробуйте ще раз.', 'Завантаження триває довше, ніж зазвичай. Ще трохи…', 'Спробувати ще раз', 'Відкрити без оформлення'],
    be: ['Не атрымалася загрузіць Movixio. Праверце інтэрнэт і паспрабуйце яшчэ раз.', 'Загрузка ідзе даўжэй, чым звычайна. Яшчэ трошкі…', 'Паспрабаваць яшчэ раз', 'Адкрыць без афармлення'],
    en: ['Movixio could not be loaded. Check your internet connection and try again.', 'This is taking longer than usual. Just a moment…', 'Try again', 'Open without the design']
  };

  /** The viewer's own choice, else the browser's first language that is here; another choice of theirs reads English. */
  function words() {
    var code = '';
    try { code = localStorage.getItem('language') || ''; } catch (e) { /* keeps nothing */ }
    if (code) return WORDS[code] || WORDS.en;
    var list = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < list.length; i++) {
      code = String(list[i]).slice(0, 2).toLowerCase();
      if (WORDS[code]) return WORDS[code];
    }
    return WORDS.ru;
  }

  // counters that live through a reload; -1: this browser keeps nothing
  function memory(name, value) {
    try {
      if (value !== undefined) sessionStorage.setItem('mx_' + name, value);
      return +sessionStorage.getItem('mx_' + name) || 0;
    } catch (e) {
      return -1;
    }
  }

  function open() {
    if (opened) return;
    opened = true;
    clearInterval(timer);
    memory('again', 0);
    memory('init', 0);
    window.removeEventListener('error', onError, true);
    each(['keydown', 'keyup', 'keypress'], function (type) { window.removeEventListener(type, onKey, true); });
    cover.classList.add('mx-out');
    setTimeout(function () {
      if (cover.parentNode) cover.parentNode.removeChild(cover);
    }, 500);
  }

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i]);
  }

  /** The button the remote is on. */
  function at(button) {
    again.classList.toggle('is-at', button === again);
    plainBtn.classList.toggle('is-at', button === plainBtn);
  }

  function tell(n) {
    var w = words();
    say.querySelector('p').textContent = w[n];
    again.textContent = w[2];
    plainBtn.textContent = w[3];
    say.classList.add('is-on');
  }

  function stop() {
    if (opened || stopped) return;
    stopped = true;
    tell(0);
    cover.classList.add('is-stop');
    say.classList.add('is-stop');
    at(again);
  }

  /** A script of ours that did not come: the same one again, then the word about it. */
  function onError(e) {
    var s = e && e.target;
    var m = s && s.tagName === 'SCRIPT' && OURS.exec(s.src || '');
    if (!m) return;
    if (m[1] === 'lampainit') return startOver();
    if (!expected) return;
    if (++looks > PAUSES.length) return stop();
    setTimeout(function () {
      if (opened || window.__movixio_ui) return;
      var copy = document.createElement('script');
      copy.src = s.src;
      document.body.appendChild(copy);
    }, PAUSES[looks - 1]);
  }

  /** Without /lampainit.js Lampa would start with settings that are not this site's: it does not start at all here,
   *  the page is loaded again. */
  function startOver() {
    if (window.stop) window.stop();
    var n = memory('init');
    if (n < 0 || n >= PAUSES.length || memory('init', n + 1) !== n + 1) {
      memory('init', 0);
      return stop();
    }
    setTimeout(function () { location.reload(); }, PAUSES[n]);
  }

  /** Lampa listens to the keys as soon as it is ready: under the cover it must not hear them. */
  function onKey(e) {
    if (!window.appready && !stopped) return;
    e.stopImmediatePropagation();
    if (!stopped || e.type !== 'keydown') return;
    var k = e.keyCode;
    if (k === 13 || k === 29443 || k === 65385) {
      e.preventDefault();
      (plainBtn.classList.contains('is-at') ? plainBtn : again).click();
    } else if (k >= 37 && k <= 40 && say.classList.contains('is-twice')) {
      e.preventDefault();
      at(plainBtn.classList.contains('is-at') ? again : plainBtn);
    }
  }

  function look() {
    var now = Date.now();
    if (window.appready && !lampaAt) lampaAt = now;
    if (window.__movixio_ui && !lookAt) lookAt = now;

    // the access gate of a closed site writes its own message instead of the page
    if (document.getElementById('loading-element')) return open();
    // Lampa's choice of language (a TV's first start) waits for an answer: the cover steps aside, and after it the way
    // in begins
    var asks = !!document.querySelector('.lang');
    if (asks !== asking) {
      asking = asks;
      cover.style.display = asks ? 'none' : '';
      began = now;
    }
    if (asks) return;
    if (lampaAt) {
      if (!expected) return open();
      if (lookAt && now - Math.max(lampaAt, lookAt) > (promised ? LATE : OLD)) return open();
      if (!lookAt && !looks && now - lampaAt > NO_LOOK) return open();
    }
    if (stopped) {
      // the second time in a row: a way in without the look, once Lampa itself is there
      if (lampaAt && memory('again') > 0) say.classList.add('is-twice');
      return;
    }
    // the page's own loader gave up on Lampa's code
    var dead = document.querySelector('.no-network');
    if ((dead && !dead.classList.contains('hide')) || now - began > STUCK) return stop();
    if (now - began > SLOW) tell(1);
  }

  again.onclick = function () {
    memory('again', 1);
    location.reload();
  };
  plainBtn.onclick = open;

  window.addEventListener('error', onError, true);
  each(['keydown', 'keyup', 'keypress'], function (type) { window.addEventListener(type, onKey, true); });
  var timer = setInterval(look, 200);

  // ---- the way out of the site

  // Lampa puts a step of its own into the browser's history on every «back», for a remote not to leave by accident: a
  // phone's «back» could not leave at all. The steps of this visit are numbered here; from the first one the browser goes
  // back by itself, to the page before the site, or closes the tab. The door is open while it stands on that one.
  var step = 1;
  var top = 1;
  var swallow = false;
  var door = null;
  var TOUCHES = ['touchend', 'mousedown', 'keydown']; // not touchstart: a phone's own «back» gesture begins with it too

  function numbered(state) {
    var s = { mxStep: step };
    if (state && typeof state === 'object') for (var k in state) if (k !== 'mxStep') s[k] = state[k];
    return s;
  }

  try {
    var push = history.pushState;
    var put = history.replaceState;
    step = top = (history.state && history.state.mxStep) || 1;
    history.pushState = function (state) {
      top = ++step;
      arguments[0] = numbered(state);
      return push.apply(history, arguments);
    };
    history.replaceState = function (state) {
      arguments[0] = numbered(state);
      return put.apply(history, arguments);
    };
    history.replaceState(history.state, '');
    // before Lampa's own listener: it stands on the same window later
    window.addEventListener('popstate', function (e) {
      step = (e.state && e.state.mxStep) || Math.max(1, step - 1);
      if (swallow) e.stopImmediatePropagation();
      swallow = false;
    }, true);
  } catch (e) { /* no history of its own: Lampa's way stays */ }

  /** Till the next touch, and no longer than ms, «back» is the browser's own. */
  function openDoor(ms) {
    if (door) return;
    // how many steps of ours lie before this one: the browser forgets the oldest of them on a long visit
    var before = Math.min(step, history.length - (top - step)) - 1;
    door = { at: step - before, href: location.href, timer: setTimeout(shutDoor, ms) };
    each(TOUCHES, function (type) { window.addEventListener(type, shutDoor, true); });
    if (before < 1) return;
    swallow = true;
    history.go(-before);
  }

  function shutDoor() {
    var d = door;
    door = null;
    swallow = false;
    clearTimeout(d.timer);
    each(TOUCHES, function (type) { window.removeEventListener(type, shutDoor, true); });
    if (step === d.at) history.pushState(null, '', d.href);
  }

  function leave() {
    openDoor(2000);
    setTimeout(function () { history.back(); }, 300);
  }

  window.MxBoot = {
    wait: function () { promised = true; },
    ready: open,
    door: openDoor,
    leave: leave,
    plain: function () { expected = false; }
  };
})();
