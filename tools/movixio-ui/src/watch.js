/* Movixio «what to watch next»: remembers the torrent a person chose for a title and the file they are on, keeps it
 * on this device and on the server (any device of the account continues), and on a TV puts «Продолжить · 2 сезон,
 * 1 серия» on the card page. One press opens the same release through Lampa's own torrent path (Torrent.start: the
 * TorrServer check, its errors, the file list, preload, the player and the timeline stay Lampa's) and presses the
 * remembered file for the person; everything else on that path stays native.
 *
 * Runs where movixio-ui runs (phones: remember only; TVs: remember + the button). The pure part is MxWatchCore
 * (src/watch-core.js, unit-tested). ES5; every step is guarded: a failure here must never stop Lampa.
 *
 * Remembered from Lampa's own events:
 *   'torrent'      onenter  — the release picked in the list (its title and magnet / .torrent link);
 *   'torrent_file' onenter  — the file started, with the torrent's whole file list (episode order, timeline hashes);
 *   Player 'start'          — another file of the same torrent (next episode, the episode list).
 * Kept: localStorage `mx_watch` { "<id>_tv": record } and the server's position table (Modules/Sync/TimeCode)
 * as the row id "mxw" of that card; the row has no time/percent, so the positions code skips it. */
(function () {
  'use strict';

  if (window.mx_watch) return;
  if (!window.Lampa || !window.MxWatchCore || / off$/.test(String(window.__movixio_ui || ''))) return;

  var core = window.MxWatchCore;
  var T = window.MxT.T;
  var KEY = 'mx_watch';
  var ROW = 'mxw';
  var MAX_LOCAL = 80;
  var RELEASE_TTL = 30 * 60 * 1000; // a release picked longer ago than this is not the one being started
  var PICK_TTL = 3 * 60 * 1000; // the remembered file is pressed only within this window after the button

  var pendingRelease = null; // { card, title, link, at }
  var pick = null; // { token, card, hash, fileId, s, e, until, started: the hash TorrServer gave for this start }
  var busyUntil = 0;
  var waitNote = ''; // a line the wait window shows before its counter (the link fallback)
  var restoreHash = null; // undoes the one-shot Torserver.hash wrapper
  var openedAt = 0;
  var lastCard = null;

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        try {
          console.log('movixio-ui', 'watch', e && e.message);
        } catch (e2) { /* no console */ }
      }
    };
  }

  function tv() {
    return document.body.classList.contains('mxu-tv');
  }

  // ------------------------------------------------------------------ storage

  function readAll() {
    try {
      var all = Lampa.Storage.get(KEY, '{}');
      if (typeof all === 'string') all = JSON.parse(all || '{}');
      return all && typeof all === 'object' ? all : {};
    } catch (e) {
      return {};
    }
  }

  function writeAll(all) {
    var keys = Object.keys(all);
    if (keys.length > MAX_LOCAL) {
      keys.sort(function (a, b) {
        return ((all[b] && all[b].u) || 0) - ((all[a] && all[a].u) || 0);
      });
      for (var k = MAX_LOCAL; k < keys.length; k++) delete all[keys[k]];
    }
    Lampa.Storage.set(KEY, all);
  }

  function local(card) {
    var key = core.cardKey(card);
    var r = key ? readAll()[key] : null;
    return core.valid(r) ? r : null;
  }

  function keep(r, toServer) {
    if (!core.valid(r)) return;
    var all = readAll();
    all[core.recordKey(r)] = r;
    writeAll(all);
    if (toServer) send(r);
  }

  function forget(card) {
    var key = core.cardKey(card);
    if (!key) return;
    var all = readAll();
    delete all[key];
    writeAll(all);
    request('remove', key, { id: ROW });
  }

  // ------------------------------------------------------------------ the server (TimeCode's table)

  function host() {
    var src = '';
    try {
      var s = document.querySelector('script[src*="movixio-ui.js"]');
      src = (s && s.src) || '';
    } catch (e) { /* no DOM */ }
    var m = src.match(/^(https?:\/\/[^\/]+)\//);
    return m ? m[1] + '/' : location.protocol + '//' + location.host + '/';
  }

  /** TimeCode's identity: la_token (an account) or the device id; the profile when there is one. */
  function url(method, key) {
    var u = host() + 'timecode/' + method;
    var ident = Lampa.Storage.get('la_token', '') || Lampa.Storage.get('lampac_unic_id', '');
    if (!ident) return '';
    u = Lampa.Utils.addUrlComponent(u, 'token=' + encodeURIComponent(ident));
    var profile = Lampa.Storage.get('lampac_profile_id', '');
    if (profile !== '') u = Lampa.Utils.addUrlComponent(u, 'profile_id=' + profile);
    return Lampa.Utils.addUrlComponent(u, 'card_id=' + encodeURIComponent(key));
  }

  function request(method, key, post, ok) {
    var u = url(method, key);
    if (!u || !Lampa.Reguest) return;
    var net = new Lampa.Reguest();
    net.timeout(8000);
    net.silent(u, function (json) {
      if (ok) ok(json);
    }, function () { /* the memory stays on this device */ }, post || false);
  }

  function send(r) {
    request('add', core.recordKey(r), { id: ROW, data: JSON.stringify(r) });
  }

  /** An episode marked watched (or not) on the title page: its position in TimeCode's table too, under its
   *  timeline hash (TimeCode's own plugin saves only what the player plays); road null clears it there. */
  function mark(card, hash, road) {
    var key = core.cardKey(card);
    if (!key || !hash) return;
    if (!road || !(road.time > 0 || road.percent > 0)) return request('remove', key, { id: hash });
    var keep = { hash: hash, percent: road.percent || 0, time: road.time || 0, duration: road.duration || 0, profile: road.profile || 0, updated: road.updated || Date.now() };
    request('add', key, { id: hash, data: JSON.stringify(keep) });
  }

  /** The server's copy for a card → merged with this device's; done(record or null, changed). */
  function pull(card, done) {
    var key = core.cardKey(card);
    if (!key) return done(null, false);
    request('all', key, null, function (json) {
      var server = null;
      try {
        if (json && json[ROW]) server = typeof json[ROW] === 'string' ? JSON.parse(json[ROW]) : json[ROW];
      } catch (e) { /* a broken row */ }
      var mine = local(card);
      var best = core.merge(mine, server);
      var changed = !!best && best !== mine;
      if (changed) keep(best, false);
      done(best, changed);
    });
  }

  // ------------------------------------------------------------------ remembering

  function activeCard() {
    try {
      var a = Lampa.Activity.active();
      return (a && (a.movie || a.card)) || null;
    } catch (e) {
      return null;
    }
  }

  function onTorrent(e) {
    if (!e || e.type !== 'onenter' || !e.element) return;
    var card = e.card || activeCard(); // AutoSearch changes the release in an open player: its card, whatever page is under it
    if (!card || !card.id) return;
    var el = e.element;
    pendingRelease = { card: card.id, title: el.Title || el.title || '', link: el.MagnetUri || el.Link || '', at: Date.now() };
  }

  function onFile(e) {
    if (!e || e.type !== 'onenter' || !e.element) return;
    var card = (e.params && e.params.movie) || activeCard();
    var rel = pendingRelease && Date.now() - pendingRelease.at < RELEASE_TTL ? pendingRelease : null;
    var r = core.fromStart(card, rel, e.element, e.items, Date.now());
    if (!r) return;
    var prev = local(card);
    // the same torrent started again from «Мои торренты» keeps the link the release list gave before
    if (!r.link && prev && prev.hash === r.hash) {
      r.link = prev.link;
      r.rt = prev.rt;
    }
    keep(r, true);
  }

  /** hash + file id of a torrent play, also when gst.js rerouted it (/gst/… keeps the /ts/ link in url_orig). */
  function streamIds(data) {
    var hash = data.torrent_hash || '';
    var id = data.id;
    var src = String(data.url_orig || '') + ' ' + String(data.url || '');
    if (!hash) hash = (src.match(/[?&]link=([0-9a-fA-F]{40})/) || [])[1] || '';
    if (id === undefined || id === null) id = (src.match(/[?&]index=(\d+)/) || [])[1];
    return { hash: hash, id: id };
  }

  function onPlayerStart(e) {
    var data = e && e.data;
    if (!data) return;
    var card = data.card || activeCard();
    var r = local(card);
    if (!r) return;
    var ids = streamIds(data);
    var m = core.moved(r, ids.hash, ids.id, Date.now());
    if (m) keep(m, true);
  }

  // ------------------------------------------------------------------ the TV button

  function view(h) {
    try {
      return Lampa.Timeline.view(h);
    } catch (e) {
      return null;
    }
  }

  function buttons() {
    return document.querySelector('.activity--active .full-start-new__buttons');
  }

  function btnHtml(l) {
    return '<svg class="mxw-btn__ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"></path></svg>' +
      '<span class="mxw-btn__text"><span class="mxw-btn__title">' + esc(l.title) + (l.detail ? '<span class="mxw-btn__detail"> · ' + esc(l.detail) + '</span>' : '') + '</span>' +
      (l.sub ? '<span class="mxw-btn__sub">' + esc(l.sub) + '</span>' : '') + '</span>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function nativePlay(box) {
    return box && box.querySelector('.button--play');
  }

  /** Puts our button first (or takes it away when there is nothing to continue). */
  function render(card) {
    var box = buttons();
    if (!box || !card || !card.id) return;
    var r = local(card);
    var t = r ? core.target(r, view) : null;
    var l = t ? core.label(t, r.rt) : null;
    var mine = box.querySelector('.button--mx-resume');
    var other = box.querySelector('.button--mx-other');
    var play = nativePlay(box);
    if (!l || !play || play.classList.contains('button--kinopoisk')) {
      if (mine) mine.parentNode.removeChild(mine);
      if (other) other.parentNode.removeChild(other);
      if (play && play.classList.contains('mxw-hidden')) {
        play.classList.remove('mxw-hidden');
        play.classList.add('selector');
      }
      return;
    }
    var fresh = !mine;
    if (fresh) {
      mine = document.createElement('div');
      mine.className = 'full-start__button selector button--mx-resume';
      other = document.createElement('div');
      other.className = 'full-start__button selector button--mx-other';
      other.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h11M4 12h16M4 17h9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"></path></svg><span>' + T('Другой источник') + '</span>';
      box.insertBefore(other, box.firstChild);
      box.insertBefore(mine, box.firstChild);
      $(mine).on('hover:enter', safe(function () {
        start(card);
      })).on('hover:long', safe(function () {
        menu(card);
      }));
      $(other).on('hover:enter', safe(otherSource));
    }
    mine.innerHTML = btnHtml(l);
    mine.setAttribute('data-mode', t.mode);
    // Lampa's «Смотреть» leaves the screen and the remote's path (it stays in the DOM: «Другой источник» presses it)
    play.classList.add('mxw-hidden');
    play.classList.remove('selector');
    play.classList.remove('focus');
    if (fresh) refocus(mine);
  }

  /** The page's controller learns the new buttons; the focus goes to ours when it was on Lampa's «Смотреть». */
  function refocus(mine) {
    var c = Lampa.Controller.enabled();
    if (!c || c.name !== 'full_start') return;
    var focused = document.querySelector('.activity--active .selector.focus');
    var onPlay = !focused || focused.classList.contains('button--play') || focused === mine;
    Lampa.Controller.toggle('full_start');
    if (onPlay || Date.now() - openedAt < 2500) {
      var root = mine.closest ? mine.closest('.full-start-new') : null;
      Lampa.Controller.collectionFocus(mine, root || mine.parentNode);
    }
  }

  /** Lampa's own «Смотреть»: the source list, where nothing is pressed for the user. */
  function otherSource() {
    if (pick) done();
    $(nativePlay(buttons())).trigger('hover:enter');
  }

  function menu(card) {
    var enabled = Lampa.Controller.enabled().name;
    Lampa.Select.show({
      title: T('Продолжение'),
      items: [{ title: T('Продолжить'), go: true }, { title: T('Выбрать другой источник'), other: true }, { title: T('Забыть выбор раздачи'), forget: true }],
      onBack: function () {
        Lampa.Controller.toggle(enabled);
      },
      onSelect: safe(function (a) {
        Lampa.Controller.toggle(enabled);
        if (a.go) start(card);
        if (a.other) otherSource();
        if (a.forget) {
          forget(card);
          render(card);
          Lampa.Controller.toggle('full_start');
        }
      })
    });
  }

  // ------------------------------------------------------------------ one press → the remembered file

  function start(card, want) {
    if (Date.now() < busyUntil) return; // a second press while it opens
    var r = local(card);
    var t = want || (r ? core.target(r, view) : null);
    if (!t || !r) return render(card);
    busyUntil = Date.now() + 4000;
    var token = Date.now() + Math.random();
    pick = { token: token, card: card.id, hash: r.hash, fileId: t.file.i, s: t.file.s, e: t.file.e, until: Date.now() + PICK_TTL };
    var link = r.link || core.magnet(r.hash);
    pendingRelease = { card: card.id, title: r.rt, link: link, at: Date.now() };
    var release = { title: r.rt || card.title || card.name || '', Title: r.rt || '', MagnetUri: /^magnet:/i.test(link) ? link : '', Link: /^magnet:/i.test(link) ? '' : link, poster: card.img || '' };
    waitNote = '';
    bodyClass('mxw-auto', true);
    armFallback(token, r.hash);
    Lampa.Torrent.start(release, card);
    // no «loading» window: TorrServer is not set up (Lampa shows how) or Android handed the torrent to its own app
    if (!decorate(card, t, r.rt, token)) done();
  }

  /**
   * Lampa's add-to-TorrServer call for this one start (done() takes the wrapper away):
   *  - notes the hash TorrServer answers with: only the file list of that torrent is ours to press in;
   *  - a .torrent link from the release list can die (the tracker or the parser moved): when TorrServer cannot add
   *    it, the same release is added once more by its info hash.
   */
  function armFallback(token, hash) {
    var ts = Lampa.Torserver;
    if (!ts || typeof ts.hash !== 'function' || !hash) return;
    var orig = ts.hash;
    var fallback = core.magnet(hash);
    var wrapper = function (params, ok, fail) {
      if (ts.hash === wrapper) ts.hash = orig;
      restoreHash = null;
      if (!pick || pick.token !== token || typeof ok !== 'function') return orig.apply(ts, arguments);
      var got = function (json) {
        if (pick && pick.token === token && json && json.hash) pick.started = String(json.hash).toLowerCase();
        return ok.apply(this, arguments);
      };
      var tried = params && params.link;
      if (!tried || tried === fallback || /^magnet:/i.test(tried)) return orig.call(ts, params, got, fail);
      return orig.call(ts, params, got, function () {
        if (!pick || pick.token !== token) return fail.apply(this, arguments);
        var again = {};
        for (var k in params) again[k] = params[k];
        again.link = fallback;
        if (pendingRelease && pendingRelease.card === pick.card) pendingRelease.link = fallback; // remembered next
        waitNote = T('Ссылка на раздачу не ответила — открываем по хешу.');
        orig.call(ts, again, got, fail);
      });
    };
    ts.hash = wrapper;
    restoreHash = function () {
      if (ts.hash === wrapper) ts.hash = orig;
    };
  }

  function bodyClass(cls, on) {
    document.body.classList.toggle(cls, !!on);
  }

  function done() {
    pick = null;
    busyUntil = 0;
    waitNote = '';
    bodyClass('mxw-auto', false);
    if (restoreHash) restoreHash();
    restoreHash = null;
  }

  /** Lampa's empty «loading» window while TorrServer finds the release: what is opening and how long it takes. */
  function decorate(card, t, rt, token) {
    var box = document.querySelector('.modal .modal-loading');
    if (!box) return false;
    var ep = core.episodeText(t.file);
    var tags = core.releaseTags(rt);
    var wait = document.createElement('div');
    wait.className = 'mxw-wait';
    wait.innerHTML = '<div class="mxw-wait__kicker">' + T('Открываем раздачу') + '</div>' +
      '<div class="mxw-wait__title">' + esc(card.title || card.name || '') + '</div>' +
      '<div class="mxw-wait__detail">' + esc([ep, tags].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="mxw-wait__bar"><span></span></div>' +
      '<div class="mxw-wait__status">' + T('Подключаемся к TorrServer…') + '</div>' +
      '<div class="mxw-wait__hint">' + T('Назад — отменить') + '</div>';
    box.appendChild(wait);
    box.classList.add('mxw-has-wait');
    var modal = box.closest ? box.closest('.modal') : null;
    if (modal) modal.classList.add('mxw-modal');
    var began = Date.now();
    var status = wait.querySelector('.mxw-wait__status');
    var observer = null;
    var timer = 0;
    // Lampa replaced the wait: by the file list (onFileList presses the file) or by an error (TorrServer is not
    // reachable, the link gave no hash, a timeout). An error window keeps its own title and its own «Назад».
    var gone = safe(function () {
      if (document.body.contains(wait)) return false;
      clearInterval(timer);
      if (observer) observer.disconnect();
      if (modal) modal.classList.remove('mxw-modal');
      if (pick && pick.token === token && !document.querySelector('.modal .torrent-files')) done();
      return true;
    });
    if (modal && window.MutationObserver) {
      observer = new MutationObserver(gone); // before the error is painted, not up to a second later
      observer.observe(modal, { childList: true, subtree: true });
    }
    timer = setInterval(safe(function () {
      if (gone()) return;
      if (!pick || pick.token !== token) {
        clearInterval(timer);
        if (observer) observer.disconnect();
        return;
      }
      var s = Math.round((Date.now() - began) / 1000);
      var text = T(s < 25 ? 'Получаем список файлов… {n} с' : 'Раздача отвечает медленно… {n} с. Можно подождать или вернуться и выбрать другой источник.', { n: s });
      status.textContent = waitNote ? waitNote + ' ' + text : text;
    }), 1000);
    return true;
  }

  var listItems = {};
  var listForeign = false; // the open list is not the torrent this start added (nothing is pressed there)
  var listHash = ''; // the open list's torrent

  function onFileList(e) {
    if (!e) return;
    if (e.type === 'list_close') {
      if (pick) done();
      return;
    }
    if (!pick || Date.now() > pick.until) {
      if (pick) done();
      return;
    }
    if (e.type === 'render' && e.element) {
      listItems[e.element.id] = e.item;
      var h = String(e.element.torrent_hash || '').toLowerCase();
      if (h) listHash = h;
      if (h && pick.started && h !== pick.started) listForeign = true;
      return;
    }
    if (e.type !== 'list_open') return;
    listItems = {};
    listForeign = false;
    listHash = '';
    var waitModal = document.querySelector('.modal.mxw-modal');
    if (waitModal) waitModal.classList.remove('mxw-modal');
    var token = pick.token;
    var items = e.items || [];
    // list$2 renders the whole list in this same task (season/episode and the hash are set by then): press once
    // it is on screen
    setTimeout(safe(function () {
      if (!pick || pick.token !== token) return;
      if (listForeign) return done();
      var want = wanted(items, listHash && listHash !== pick.hash);
      var item = want ? listItems[want.id] : null;
      var open = !!document.querySelector('.modal .torrent-files');
      if (!item || !open) {
        done();
        if (open) Lampa.Noty.show(T('Нужной серии в раздаче нет — выберите в списке'));
        return;
      }
      done();
      $(item).trigger('hover:enter');
    }), 0);
  }

  /**
   * The remembered file in the open list. The same torrent: by its id (then by season + episode). Another hash —
   * the tracker updated the release (new episodes), the link stayed — ids can move: by season + episode only; a film
   * by its only video file.
   */
  function wanted(items, updated) {
    var k;
    if (!updated) for (k = 0; k < items.length; k++) if (items[k].id === pick.fileId) return items[k];
    if (pick.e) {
      for (k = 0; k < items.length; k++) if (Number(items[k].season) === Number(pick.s) && Number(items[k].episode) === Number(pick.e)) return items[k];
      return null;
    }
    return updated && items.length === 1 ? items[0] : null;
  }

  // ------------------------------------------------------------------ the card page

  function onFull(e) {
    if (!e || e.type !== 'complite') return;
    var card = (e.data && e.data.movie) || null;
    if (!card || !card.id) return;
    lastCard = card;
    openedAt = Date.now();
    if (!tv()) return;
    setTimeout(safe(function () {
      render(card);
    }), 0);
    pull(card, function (r, changed) {
      if (changed && lastCard && lastCard.id === card.id) render(card);
    });
  }

  /** An episode chosen on the title page (the TV look's «Серии»): played from the remembered release when it has the
   *  file. → false when it has not (the caller opens Lampa's sources). */
  function episode(card, s, e) {
    var r = card && card.id ? local(card) : null;
    if (!r || !core.valid(r)) return false;
    var file = null;
    for (var k = 0; k < r.files.length; k++) {
      var f = r.files[k];
      if (f.e === e && (f.s || 1) === s) file = f;
    }
    if (!file) return false;
    start(card, { file: file, mode: 'start', left: 0 });
    return true;
  }

  function onPlayerDestroy() {
    if (!tv() || !lastCard) return;
    var card = lastCard;
    // the position is saved on destroy (TimeCode, Lampa's Timeline): read it after them
    setTimeout(safe(function () {
      render(card);
    }), 400);
  }

  /** TimeCode starts the player by itself on opening a card; on the TV look «Продолжить» does it with one press. */
  function resumeAuto(movie) {
    if (!tv() || !movie || !movie.id) return true;
    var r = local(movie);
    return !(r && core.target(r, view));
  }

  function init() {
    window.lampac_resume_auto = resumeAuto;
    Lampa.Listener.follow('torrent', safe(onTorrent));
    Lampa.Listener.follow('torrent_file', safe(onFile));
    Lampa.Listener.follow('torrent_file', safe(onFileList));
    Lampa.Listener.follow('full', safe(onFull));
    if (Lampa.Player && Lampa.Player.listener) {
      Lampa.Player.listener.follow('start', safe(onPlayerStart));
      Lampa.Player.listener.follow('destroy', safe(onPlayerDestroy));
    }
  }

  window.mx_watch = { get: local, forget: forget, start: start, episode: episode, render: render, pull: pull, keep: keep, mark: mark };

  if (window.appready) safe(init)();
  else {
    try {
      Lampa.Listener.follow('app', function (e) {
        if (e.type === 'ready') safe(init)();
      });
    } catch (e) {
      setTimeout(safe(init), 3000);
    }
  }
})();
