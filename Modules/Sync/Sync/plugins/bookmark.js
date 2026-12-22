(function(){
    'use strict';

    function whenReady(callback) {
      if (typeof window === 'undefined') return;

      if (Lampa && Lampa.Favorite && Lampa.Storage && Lampa.Arrays && Lampa.Utils) {
        callback();
      } else {
        setTimeout(function() {
          whenReady(callback);
        }, 500);
      }
    }

    whenReady(function(){
        if (window.lampacBookmarkSyncInitialized) return;
        window.lampacBookmarkSyncInitialized = true;

        var host = '{localhost}';
        var syncInProgress = false;

        function buildUrl(path) {
          var url = host + '/bookmark' + path;
          // ONE deterministic identity (same rule as timecode.js): our login token la_token (never cleared
          // by Lampa) else the stable device uid. Sent in a single 'token' slot so SAVE (add/set) and PULL
          // (list) always resolve to the SAME server user — otherwise /list returns another user's (empty)
          // bookmarks and applyBookmarks() wipes the local history, emptying "Продолжить просмотр".
          var ident = Lampa.Storage.get('la_token', '') || Lampa.Storage.get('lampac_unic_id', '');
          if (ident) url = Lampa.Utils.addUrlComponent(url, 'token=' + encodeURIComponent(ident));
		  var profile_id = Lampa.Storage.get('lampac_profile_id', '');
		  if (profile_id != '') url = Lampa.Utils.addUrlComponent(url, 'profile_id='+profile_id);
          if (window.lwsEvent && window.lwsEvent.connectionId != '') url = Lampa.Utils.addUrlComponent(url, 'connectionId=' + encodeURIComponent(window.lwsEvent.connectionId));
          return url;
        }

        function ajax(method, path, body, callback){
            try{
                var xhr = new XMLHttpRequest();
                xhr.open(method, buildUrl(path), true);
                if (method !== 'GET'){
                    xhr.setRequestHeader('Content-Type', 'application/json;charset=UTF-8');
                }
                xhr.onreadystatechange = function(){
                    if (xhr.readyState === 4){
                        if (callback) callback(xhr.status, xhr.responseText);
						Lampa.Listener.send('lampac', {name: 'bookmark_importСompleted', value: body, path: path});
                    }
                };
                xhr.onerror = function(){
                    if (callback) callback(0, null);
                };
                xhr.send(body ? JSON.stringify(body) : null);
            }
            catch(e){
                if (callback) callback(0, null);
            }
        }

        function sanitizeCard(card){
            if (!card) return null;
            var prepared = card;

            if (Lampa && Lampa.Arrays && Lampa.Utils && Lampa.Utils.clearCard)
                prepared = Lampa.Utils.clearCard(Lampa.Arrays.clone(card));

            return prepared;
        }

        function extractId(card, fallback){
            if (card && typeof card.id !== 'undefined' && card.id !== null) return card.id;
            return typeof fallback !== 'undefined' ? fallback : null;
        }


        function buildLocalBookmarkSetPayload() {
          var raw = Lampa.Storage.value('favorite', '');
          if (!raw) return [];

          var fav;
          try {
            fav = JSON.parse(raw) || {};
          } catch (e) {
            fav = {};
          }

          var payload = [];

          Object.keys(fav).forEach(function(key) {
            var val = fav[key];
            if (val == null) return;

            var isArray = Array.isArray(val);
            var isObject = !isArray && typeof val === 'object';

            if ((isArray && val.length > 0) || (isObject && Object.keys(val).length > 0)) {
              payload.push({
                where: key,
                data: val
              });
            }
          });

          return payload;
        }

        function pullFromServer() {
          if (syncInProgress || Lampa.Storage.field('account_use')) return;
          syncInProgress = true;

          ajax('GET', '/list', null, function(status, response) {
            if (status == 200 && response) {
              try {
                var data = JSON.parse(response);

                // Проверяем флаг инициализации базы
                if (data && data.dbInNotInitialization === true) {
                  var seed = buildLocalBookmarkSetPayload();

                  if (seed.length > 0) {
                    ajax('POST', '/set', seed, function(pstStatus) {
                      // После отправки — повторный GET /list
                      ajax('GET', '/list', null, function(st2, resp2) {
                        if (st2 == 200 && resp2) {
                          try {
                            var data2 = JSON.parse(resp2);
                            if (data2 && typeof data2 === 'object') {
                              applyBookmarks(data2);
                            }
                          } catch (e) {}
                        }
                        syncInProgress = false;
                      });
                    });
                    return; // ждём повторного GET
                  }

                  // Если нечего отправлять
				  syncInProgress = false;
                  return;
                }

                // Обычная загрузка
                if (data && typeof data === 'object') {
                  applyBookmarks(data);
                }
              } catch (e) {}
            }

            syncInProgress = false;
          });
        }


        var _rowDirty = false;

        // Re-render the on-screen "Продолжить просмотр" line. The main/category screen builds that line
        // once from Favorite.history; new watches (and freshly pulled history) update the data but not the
        // already-rendered line — so rebuild the active screen when it is main/category.
        function refreshContinueRow() {
          try {
            var act = Lampa.Activity.active && Lampa.Activity.active();
            if (act && (act.component === 'main' || act.component === 'category')) {
              _rowDirty = false;
              setTimeout(function () { try { Lampa.Activity.refresh(); } catch (e) {} }, 300);
            }
          } catch (e) {}
        }

        function applyBookmarks(data) {
          // MERGE, don't hard-replace. A /list pull can race a just-watched card whose async /add hasn't
          // landed server-side yet (or run on load/every-10min); the old `Storage.set('favorite', data)`
          // then overwrote local history with a stale snapshot and the fresh card vanished from
          // "Продолжить просмотр". Keep local entries the server doesn't have yet.
          try {
            data = data || {};
            var raw = Lampa.Storage.value('favorite', '');
            var local = raw ? (JSON.parse(raw) || {}) : {};

            // `card` = array of card OBJECTS: keep local cards whose id the server snapshot lacks.
            var serverCards = Array.isArray(data.card) ? data.card : [];
            var have = {};
            serverCards.forEach(function (c) { if (c && c.id != null) have[c.id] = true; });
            if (Array.isArray(local.card))
              local.card.forEach(function (c) { if (c && c.id != null && !have[c.id]) serverCards.unshift(c); });
            data.card = serverCards;

            // "positive" id-lists: union local ids the server lacks (the continue row = history minus
            // viewed/thrown). viewed/thrown stay server-authoritative so a card watched elsewhere stays out.
            // A card has ONE status: when the server has one for it, the local one is older (it was changed elsewhere).
            var marks = ['look', 'viewed', 'scheduled', 'continued', 'thrown'];
            var marked = {};
            marks.forEach(function (cat) {
              if (Array.isArray(data[cat])) data[cat].forEach(function (id) { marked[id] = true; });
            });
            ['history', 'like', 'watch', 'wath', 'book', 'look', 'continued', 'scheduled'].forEach(function (cat) {
              var srv = Array.isArray(data[cat]) ? data[cat] : [];
              var loc = Array.isArray(local[cat]) ? local[cat] : [];
              var seen = {};
              srv.forEach(function (id) { seen[id] = true; });
              loc.forEach(function (id) { if (!seen[id] && !(marked[id] && marks.indexOf(cat) >= 0)) srv.push(id); });
              data[cat] = srv;
            });
          } catch (e) {}

          Lampa.Storage.set('favorite', data);
          if (Lampa.Favorite.read) Lampa.Favorite.read(true);
          else Lampa.Favorite.init();
          refreshContinueRow();
        }

        function sendAdd(action, event){
            if (!event || !event.card) return;

            var id = extractId(event.card, event.id);
            if (id === null || typeof id === 'undefined') return;

            var payload = {
                where: event.where || '',
                card: sanitizeCard(event.card),
                card_id: id,
                id: id
            };

            ajax('POST', action, payload);
        }

        function sendAdded(event){
            sendAdd('/added', event);
        }

        function sendNew(event){
            sendAdd('/add', event);
        }

        function sendRemove(event){
            if (!event) return;

            var card = event.card || null;
            var id = extractId(card, event.id);
            if (id === null || typeof id === 'undefined') return;

            var payload = {
                where: event.where || '',
                method: event.method || 'card',
                card_id: id,
                id: id
            };

            if (card) payload.card = sanitizeCard(card);

            ajax('POST', '/remove', payload);
        }

        function bindEvents(){
            var favorite = Lampa && Lampa.Favorite ? Lampa.Favorite : null;
            if (!favorite || !favorite.listener || !favorite.listener.follow) return;

            favorite.listener.follow('add', function(event){
                _rowDirty = true;
                if (event.card.received != true) sendNew(event);
            });

            favorite.listener.follow('added', function(event){
                _rowDirty = true;
                if (event.card.received != true) sendAdded(event);
            });

            favorite.listener.follow('remove', function(event){
                _rowDirty = true;
                if (event.card.received != true) sendRemove(event);
            });

            // Returning to main/category after watching → rebuild so the new item shows without a reload.
            Lampa.Listener.follow('activity', function(e){
                if (e.type === 'start' && _rowDirty) refreshContinueRow();
            });
        }

        bindEvents();
        pullFromServer();
        addUnifiedContinueRow();

        // Custom "Продолжить просмотр" that shows EVERYTHING you watched (TV + movies + anime) in ONE row.
        // Lampa's native continue row on main filters by type (hides anime and movies), which is why newly
        // watched anime/movies never appeared there. We list all in-progress history and hide the native
        // (type-filtered) row to avoid a duplicate.
        function addUnifiedContinueRow() {
          try {
            if (!Lampa.ContentRows || !Lampa.ContentRows.add) return;

            // NB: store the STRING 'false', not boolean false. Storage.set caches the raw value in `readed`,
            // and Storage.get does `value = value || empty` — a boolean false there falls through to the
            // 'true' default and the native row re-appears (the duplicate "Продолжить просмотр"). The string
            // 'false' is truthy so it survives that coalesce, then get maps 'false' -> false. Hides the native
            // type-filtered row in-session AND after reload.
            try { Lampa.Storage.set('content_rows_continue_watch', 'false'); } catch (e) {}

            Lampa.ContentRows.add({
              name: 'lampac_continue_all',
              title: 'Продолжить просмотр',
              index: 0,
              screen: ['main', 'category'],
              call: function (params, screen) {
                try {
                  var history = Lampa.Favorite.get({ type: 'history' }) || [];
                  var viewed = Lampa.Favorite.get({ type: 'viewed' }) || [];
                  var thrown = Lampa.Favorite.get({ type: 'thrown' }) || [];
                  var results = history.filter(function (e) {
                    return e && e.id &&
                      !viewed.find(function (v) { return v.id == e.id; }) &&
                      !thrown.find(function (t) { return t.id == e.id; });
                  }).slice(0, 20);
                  if (!results.length) return;
                  return function (call) { call({ results: results, title: 'Продолжить просмотр' }); };
                } catch (e) { return; }
              }
            });
          } catch (e) {}
        }

        document.addEventListener('lwsEvent', function(evnt) {
          if (Lampa.Storage.field('account_use')) return;
          if (evnt.detail.name == 'bookmark'){
            var ob = JSON.parse(evnt.detail.data);
			if (ob.profile_id && ob.profile_id != '' && Lampa.Storage.get('lampac_profile_id', '') != ob.profile_id)
				return;
			if (ob.type == 'set') {
				setFavoriteField(ob.data);
				return;
			}
			if (ob.type != 'add' && ob.type != 'remove')
				return;
			var data = ob.data;
			if (Array.isArray(data)) {
			  data.forEach(function(item) {
			    if (item && item.card) {
			      item.card.received = true;
			      Lampa.Favorite[ob.type](item.where, item.card);
			    }
			  });
			} else if (data && data.card) {
			  data.card.received = true;
			  Lampa.Favorite[ob.type](data.where, data.card);
			}
          }
        });
		
        var open_time = Date.now();
        var minutes = 10;
        document.addEventListener('visibilitychange', function() {
          if (Date.now() - open_time > (1000 * 60 * minutes)) {
            pullFromServer();
          }
          open_time = Date.now();
        });
		
        Lampa.Listener.follow('lampac', function(e) {
          if (e.name == 'bookmark_set') {
            setFavoriteField(e.value);
			ajax('POST', '/set', e.value);
          }
          else if (e.name == 'bookmark_pullFromServer'){
            pullFromServer();
          }
        });


        function setFavoriteField(ob) {
          // Прочитать текущее значение
          var raw = Lampa.Storage.value('favorite', '');
          var fav = {};
          if (raw) {
            try {
              fav = JSON.parse(raw) || {};
            } catch (e) {
              fav = {};
            }
          }

          // Нормализуем во входной массив
          var isArray = Object.prototype.toString.call(ob) === '[object Array]';
          var items = isArray ? ob : [ob];

          for (var i = 0; i < items.length; i++) {
            var it = items[i] || {};
            var where = it.where;

            if (typeof where !== 'string' || !where) continue; // пропуск некорректных ключей

            var data = it.data;

            // Если data строка и это JSON — распарсим, чтобы не хранить строковый JSON
            if (typeof data === 'string') {
              var trimmed = data.replace(/^\s+|\s+$/g, '');
              if ((trimmed.charAt(0) === '{' && trimmed.charAt(trimmed.length - 1) === '}') ||
                (trimmed.charAt(0) === '[' && trimmed.charAt(trimmed.length - 1) === ']')) {
                try {
                  data = JSON.parse(trimmed);
                } catch (e) {
                  /* оставим как есть */ }
              }
            }

            fav[where] = data;
          }

          try {
            localStorage.setItem('favorite', JSON.stringify(fav));
          } catch (e) { }
        }

    });
})();