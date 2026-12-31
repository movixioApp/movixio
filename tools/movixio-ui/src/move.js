// A phone's pages change in one movement (window.MxMove). The page one goes to comes over the old one from the right as a
// whole sheet, its header with it, and goes back the same way; the pages of the tab bar take each other's place at once.
// Nothing is ever seen through anything: the browser keeps the last screen as a picture (View
// Transitions), our page is put together behind it and shown when it stands.
//
// The change itself (Lampa's push, its «Back», a tab, a result of the search) is only carried out a frame later, inside
// the browser's call: until then the old screen has to stay as it was.
//
// A browser without it (Safari before 18, a WebView before 111) keeps the old way: tvopen.js, back.js.
//
// env (movixio-ui.js): { settle() — the bars as the open page wants them, waits() — is something still being put together }
(function () {
  'use strict';
  if (window.MxMove) return;

  var LAND_MS = 350; // the old screen stays at most so long for what waits()

  var env = null;
  var st = null;     // the change under way: { inside, ran, moves, vt }

  function warn(e) {
    try { console.warn('[movixio-ui] move', e && e.message ? e.message : e); } catch (x) { /* no console */ }
  }

  function has(re) {
    return re.test(document.body.className);
  }

  function able() {
    return !!env && !document.hidden && !has(/\b(player--viewing|no--animation)\b/) && !document.querySelector('.mx-cover');
  }

  var still = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /** What is on the screen: the page and what of Lampa's lies over all of it. */
  function where() {
    var all = Lampa.Activity.all();
    return { page: all[all.length - 1], n: all.length, over: has(/\bsettings--open\b/) ? 'settings' : has(/\bsearch--open\b/) ? 'search' : '' };
  }

  /** A window over a part of the screen: what is pressed there is its own business. */
  function windowed() {
    return has(/\b(selectbox|menu|modal)--open\b/) || !!document.querySelector('body > .modal, .mxd-sheet-host:not(.is-out) .mxd-sheet, body > .mxu-sheet');
  }

  function over(me) {
    if (st !== me) return;
    st = null;
    var html = document.documentElement;
    html.classList.remove('mxm');
    html.removeAttribute('data-mxm');
  }

  /** kind: 'push', 'back' or 'tab'. */
  function go(kind, act) {
    if ((st && st.inside) || !able()) return act();
    var html = document.documentElement;
    var me = st = { inside: false, ran: false, from: where(), vt: null };
    html.classList.add('mxm');
    html.setAttribute('data-mxm', still && still.matches ? 'tab' : kind);
    try {
      me.vt = document.startViewTransition(function () { return change(me, act); });
    } catch (e) {
      over(me);
      return act();
    }
    var none = function () { /* cut short: the page is there all the same */ };
    me.vt.ready.then(function () { me.moves = kind !== 'push'; }, none);
    me.vt.updateCallbackDone.catch(none);
    me.vt.finished.then(function () { over(me); }, function () { over(me); });
  }

  /** While the pages move the browser hands every tap to <html>: a card of the page one had come back to did not open. That
   *  page is there already, so a touch ends the movement and is the page's. (Not in the header: the second tap of a double
   *  one on its arrow; nor on the way to a new page, for the same reason.) */
  function hurry(e) {
    var head = st && st.moves && document.querySelector('.head');
    if (head && e.clientY > head.getBoundingClientRect().bottom) st.vt.skipTransition();
  }

  // what was pressed stays pressed until the page moves: on a slow phone that is half a second
  var pressed = null;

  function press(el) {
    if (pressed) pressed.classList.remove('mxm-press');
    pressed = el;
    if (!el) return;
    el.classList.add('mxm-press');
    setTimeout(function () { if (pressed === el) press(null); }, 900); // it opened nothing
  }

  function change(me, act) {
    press(null);
    me.ran = me.inside = true;
    try {
      act();
    } catch (e) {
      warn(e);
    }
    me.inside = false;
    var to = where();
    if (to.page === me.from.page && to.over === me.from.over) { // a window opened, or nothing did
      me.vt.skipTransition();
      return undefined;
    }
    // only what lay over the page has gone: the same page does not come from aside
    if (to.page === me.from.page) document.documentElement.setAttribute('data-mxm', 'tab');
    return new Promise(function (done) {
      setTimeout(function () { // the header and the bar hear of the page a moment after it
        var t = Date.now();
        try { env.settle(); } catch (e) { warn(e); }
        (function wait() {
          if (!env.waits() || Date.now() - t > LAND_MS) return done();
          setTimeout(wait, 20);
        })();
      }, 0);
    });
  }

  /** The same press once more, inside the change. (Lampa's own answer to a click comes 20 ms after it: too late here, so
   *  it is asked for directly.) */
  function again(e) {
    var own = e.target.closest('.selector');
    if (own && own.trigger_click && !e.target.closest('.mxu-tile')) return own.trigger_click(e);
    e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, clientX: e.clientX, clientY: e.clientY }));
  }

  function onClick(e) {
    if (!e.target.closest || (st && st.inside) || !able()) return;
    press(e.target.closest('.card, .mxu-tile, .mxu-fcard'));
    var tab = e.target.closest('.mxu-tab, .mxd-tab');
    if (!tab && !(e.target.closest('.main-search .search__results .selector, .main-search .mxu-tile') && !windowed())) return;
    // «Поиск» once more brings the keyboard: an iPhone shows it only out of the tap itself
    if (tab && tab.parentNode.children[1] === tab && where().over === 'search') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (st && !st.ran) return; // the second tap of a double one
    go(tab ? 'tab' : 'push', function () { again(e); });
  }

  // «Back»: the history's (a gesture, the button) comes to Lampa before it comes to us, and Lampa hands it to whatever
  // told Activity.call; a page goes by Activity.backward, also from the arrow in the header.
  function back(act) {
    var e = window.event;
    if (st && !st.ran) return undefined;
    if (e && e.type === 'popstate' && e.hasUAVisualTransition) { // the browser has moved the pages by itself, after the finger
      window.MxMove.swiped = true;
      try {
        return act();
      } finally {
        window.MxMove.swiped = false;
      }
    }
    if ((st && st.inside) || !able() || windowed()) return act();
    var w = where();
    if (!w.over && w.n < 2) return act(); // the last page: Lampa asks whether to leave
    return go(w.over ? 'tab' : 'back', act);
  }

  function start(options) {
    if (env || typeof document.startViewTransition !== 'function') return false;
    env = options;
    var A = Lampa.Activity;
    var push = A.push;
    A.push = function () {
      var self = this;
      var args = arguments;
      if (st && !st.ran) return;
      go('push', function () { push.apply(self, args); });
    };
    var backward = A.backward;
    A.backward = function () {
      var self = this;
      var args = arguments;
      return back(function () { return backward.apply(self, args); });
    };
    var call = A.call;
    A.call = function (fn) {
      return call.call(this, typeof fn === 'function' ? function () { back(fn); } : fn);
    };
    window.addEventListener('click', onClick, true);
    window.addEventListener('pointerdown', hurry, true);
    document.documentElement.classList.add('mxm-can');
    return true;
  }

  window.MxMove = {
    start: start,
    go: go,
    /** Are the pages changed this way here? */
    on: function () { return !!env; }
  };
})();
