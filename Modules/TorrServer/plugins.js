(function () {
  'use strict';

  var unic_id = Lampa.Storage.get('lampac_unic_id', '');
  if (!unic_id) {
    unic_id = Lampa.Utils.uid(8).toLowerCase();
    Lampa.Storage.set('lampac_unic_id', unic_id);
  }

  // The main link is only ours while the user hasn't replaced it with their own server.
  var ts_url = '{tshost}/ts';
  var cur_url = Lampa.Storage.get('torrserver_url', '');
  if (!cur_url || cur_url == ts_url || cur_url == Lampa.Storage.get('lampac_torrserver_url', '')) {
    Lampa.Storage.set('torrserver_url', ts_url);
    Lampa.Storage.set('lampac_torrserver_url', ts_url);
  }

  function ownServer(value, server) {
    try {
      var own = new URL(Lampa.Utils.checkEmptyUrl(server || ts_url));
      var selected = new URL(Lampa.Utils.checkEmptyUrl(value));
      return selected.origin == own.origin && !selected.username && !selected.password && !selected.search && !selected.hash &&
        selected.pathname.replace(/\/+$/, '') == own.pathname.replace(/\/+$/, '');
    }
    catch (e) { return false; }
  }

  function selectedOwn() {
    var one = Lampa.Storage.get('torrserver_url', '');
    var two = Lampa.Storage.get('torrserver_url_two', '');
    return ownServer(Lampa.Storage.field('torrserver_use_link') == 'two' ? two || one : one || two, state.server);
  }

  function readAuth() {
    return { auth: Lampa.Storage.get('torrserver_auth', 'false'), login: Lampa.Storage.get('torrserver_login', ''), password: Lampa.Storage.get('torrserver_password', '') };
  }

  function writeAuth(auth) {
    Lampa.Storage.set('torrserver_auth', auth.auth, true);
    Lampa.Storage.set('torrserver_login', auth.login, true);
    Lampa.Storage.set('torrserver_password', auth.password, true);
  }

  function refreshAuth() {
    if (!Lampa.Settings || !Lampa.Settings.render || !Lampa.Params || !Lampa.Params.update) return;
    var settings = Lampa.Settings.render();
    if (!settings) return;
    settings.find('[data-name="torrserver_auth"], [data-name="torrserver_login"], [data-name="torrserver_password"]').each(function () {
      Lampa.Params.update($(this), null, settings);
    });
  }

  function nativeAuth() {
    return { auth: 'true', login: state.login || '', password: state.password };
  }

  var state = Lampa.Storage.listener.send.lampacMediaAuth;
  if (!state) {
    state = {};
    state.server = ts_url;
    state.own = selectedOwn();
    // With own selected at startup, the common settings may already contain a native secret.
    state.external = state.own ? { auth: 'false', login: '', password: '' } : readAuth();
    var originalSend = Lampa.Storage.listener.send;
    Lampa.Storage.listener.send = function (type, event) {
      if (!state.enabled || type != 'change' || !event ||
          !/^(torrserver_url|torrserver_url_two|torrserver_use_link)$/.test(event.name))
        return originalSend.apply(this, arguments);

      var own = selectedOwn();
      if (own && !state.own) {
        state.external = readAuth();
        writeAuth(nativeAuth());
      }
      else if (!own && state.own) {
        state.login = Lampa.Storage.get('torrserver_login', '') || state.login;
        writeAuth(state.external);
      }
      else if (own) state.login = Lampa.Storage.get('torrserver_login', '') || state.login;
      state.own = own;

      // Storage writes before send(). Pinned ServiceTorserver's earlier listener immediately
      // probes the changed URL (even an unselected link), reading these common Basic fields.
      var selectedAuth = readAuth();
      if (event.name != 'torrserver_use_link')
        writeAuth(ownServer(event.value, state.server) ? nativeAuth() : state.external);
      try { return originalSend.apply(this, arguments); }
      finally {
        writeAuth(selectedAuth);
        refreshAuth();
      }
    };
    Lampa.Storage.listener.send.lampacMediaAuth = state;
  }
  state.enabled = {accsdb};
  state.server = ts_url;
  state.password = '{defaultPasswd}';

  function setAuth(login) {
    // Retain the native identity even while an external server owns the common Basic fields.
    if (!login) return;
    state.login = login;
    if (selectedOwn()) {
      writeAuth(nativeAuth());
      refreshAuth();
    }
  }

  // Cover native and external-player URLs at Lampa's exported URL producer, including TS GST.
  if (Lampa.Torserver && typeof Lampa.Torserver.stream == 'function') {
    if (!Lampa.Torserver.stream.lampacMediaAuth) {
      var originalStream = Lampa.Torserver.stream;
      Lampa.Torserver.stream = function () {
        var result = originalStream.apply(this, arguments);
        if (!state.enabled) return result;
        try {
          var own = new URL(Lampa.Utils.checkEmptyUrl(state.server));
          var one = Lampa.Storage.get('torrserver_url', '');
          var two = Lampa.Storage.get('torrserver_url_two', '');
          var selected = Lampa.Storage.field('torrserver_use_link') == 'two' ? two || one : one || two;
          var media = new URL(result);
          var base = own.pathname.replace(/\/$/, '');
          if (!ownServer(selected, state.server) ||
              media.origin != own.origin || media.username || media.password ||
              !new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/+(stream|gst)(/|$)').test(media.pathname))
            return result;

          var login = Lampa.Storage.get('torrserver_login', '');
          if (!login) return result;
          var identities = [];
          media.searchParams.forEach(function (value, key) {
            if (/^(uid|token|account_email|box_mac|lcrqpasswd)$/i.test(key)) identities.push(key);
          });
          identities.forEach(function (key) { media.searchParams.delete(key); });
          // addUrlComponent keeps the native player's URL shape; fragments must remain last.
          var fragment = media.hash;
          media.hash = '';
          return Lampa.Utils.addUrlComponent(media.href, 'uid=' + encodeURIComponent(login)) + fragment;
        }
        catch (e) { return result; }
      };
      Lampa.Torserver.stream.lampacMediaAuth = state;
    }
  }

  if ('{token}' != '') {
    setAuth('{token}');
  }
  else if (window.reqinfo) {
    setAuth(window.reqinfo.user_uid);
  }
  else {
    var uri = '{localhost}/reqinfo?account_email=' + encodeURIComponent(Lampa.Storage.get('account_email', '')) + "&uid=" + encodeURIComponent(Lampa.Storage.get('lampac_unic_id', ''));
    var network = new Lampa.Reguest();
    network.silent(uri, function (j) {
      if (j.user_uid) {
        window.reqinfo = j;
        setAuth(j.user_uid);
      }
    });
  }

  // «Продолжить» starts from the server's disk (Resume.cs): it is told which file is on the screen and where. Every half
  // a minute, so that a TV switched off by its button is not lost, and once more when the player is closed.
  function reports() {
    if (!Lampa.Player || !Lampa.Player.listener || !Lampa.PlayerVideo || !Lampa.PlayerVideo.listener) return;
    var last = null; // { file, card, next, hash, time, duration }
    var sent = 0;
    var outside = null; // what an external player was started with

    function fileOf(item) {
      var url = item ? String(item.url_orig || item.url || '') : '';
      var link = (url.match(/[?&]link=([0-9a-fA-F]{40})(?:&|$)/) || [])[1];
      var index = (url.match(/[?&]index=(\d+)/) || [])[1];
      var base = url.split('/stream')[0];
      return link && index && ownServer(base) ? { link: link.toLowerCase(), index: parseInt(index, 10) } : null;
    }

    function look(data, time, duration) {
      var file = fileOf(data);
      if (!file || !(time > 0) || !(duration > 0)) return null;
      var movie = data.card && data.card.id ? data.card : (Lampa.Storage.get('activity', {}) || {}).movie || {};
      if (!movie.id) return null;
      var list = [];
      try { list = (Lampa.PlayerPlaylist && Lampa.PlayerPlaylist.get()) || data.playlist || []; } catch (e) { /* no list */ }
      var next = -1;
      for (var i = 0; i < list.length - 1; i++) {
        var one = fileOf(list[i]);
        var two = fileOf(list[i + 1]);
        if (one && two && one.link == file.link && one.index == file.index && two.link == file.link) next = two.index;
      }
      return { file: file, card: movie.id + (movie.name ? '_tv' : '_movie'), next: next, time: time, duration: duration };
    }

    function send(at, stop) {
      if (!at) return;
      sent = Date.now();
      new Lampa.Reguest().silent('{localhost}/ts/resume?link=' + at.file.link + '&index=' + at.file.index + '&next=' + at.next +
        '&time=' + Math.round(at.time) + '&duration=' + Math.round(at.duration) + '&card=' + at.card + (stop ? '&stop=true' : '') +
        '&uid=' + encodeURIComponent((window.reqinfo && window.reqinfo.user_uid) || Lampa.Storage.get('lampac_unic_id', '')), false, false, false, { dataType: 'text' });
    }

    Lampa.PlayerVideo.listener.follow('timeupdate', function (e) {
      if (!e || !(e.current > 0) || !(e.duration > 0)) return;
      if (Date.now() - sent < 30000) {
        if (last) last.time = e.current;
        return;
      }
      try { last = look(Lampa.Player.playdata(), e.current, e.duration); } catch (x) { last = null; }
      if (last) send(last);
      else sent = Date.now(); // not from our TorrServer: not looked at every tick
    });
    Lampa.Player.listener.follow('start', function () { // another file
      last = null;
      sent = 0;
    });
    Lampa.Player.listener.follow('destroy', function () {
      send(last, true);
      last = null;
      sent = 0;
    });
    Lampa.Player.listener.follow('external', function (data) { outside = data; });
    if (Lampa.Timeline && Lampa.Timeline.listener) Lampa.Timeline.listener.follow('update', function (e) {
      var road = e && e.data && e.data.road;
      if (!outside || !road || !outside.timeline || e.data.hash != outside.timeline.hash) return;
      send(look(outside, road.time, road.duration), true); // back from the external player
      outside = null;
    });
  }

  if ({resume} && !window.lampac_ts_resume) {
    window.lampac_ts_resume = true;
    reports();
  }

})();
