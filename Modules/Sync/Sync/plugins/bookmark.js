(function(){
    'use strict';

    // The viewer's language: tools/i18n/i18n.js, on our page before any plugin. A Lampa without it reads the Russian text.
    function T(s, v) {
      if (window.MxT) return window.MxT.T(s, v);
      s = s.split('##')[0];
      for (var k in v) s = s.split('{' + k + '}').join(v[k]);
      return s;
    }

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
						// i18n-off: the event's name has a Russian letter in it
						Lampa.Listener.send('lampac', {name: 'bookmark_importСompleted', value: body, path: path});
						// i18n-on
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


        // «Продолжить просмотр» of an open page follows the history IN PLACE. It used to rebuild the whole page
        // (Lampa.Activity.refresh) after every title watched, after every start (the /list answer) and on every
        // return to the tab after ten minutes: the page blinked, loaded again and lost the place on it.
        var ROW = 'lampac_continue_all';

        /** The section an open page is: 'movie', 'tv' or 'anime' (Lampa's own names); the main page: ''. */
        function sectionOf(params, screen) {
          var url = screen === 'category' && params ? params.url : '';
          return url === 'movie' || url === 'tv' || url === 'anime' ? url : '';
        }

        /** Does a title belong to a section? Lampa's own rule: a series from Japan is anime, not a series. */
        function belongs(card, section) {
          if (!section) return true;
          var serial = !!(card.number_of_seasons || card.first_air_date);
          if (section === 'movie') return !serial;
          var name = String(card.original_name || card.name || '');
          var japan = card.original_language === 'ja' || (Lampa.Utils.containsJapanese ? Lampa.Utils.containsJapanese(name) : /[\u3040-\u30ff]/.test(name));
          return serial && japan === (section === 'anime');
        }

        /** What the row shows: everything in the history that is neither finished nor thrown away; in a section, what
         *  belongs to it. */
        function continueCards(section) {
          var history = Lampa.Favorite.get({ type: 'history' }) || [];
          var out = {};
          ['viewed', 'thrown'].forEach(function (type) {
            (Lampa.Favorite.get({ type: type }) || []).forEach(function (c) { if (c) out[c.id] = true; });
          });
          return history.filter(function (c) { return c && c.id && !out[c.id] && belongs(c, section); }).slice(0, 20);
        }

        function rowLine(page) {
          for (var i = 0; i < page.items.length; i++) {
            if (page.items[i] && page.items[i].data && page.items[i].data.lampac_continue) return page.items[i];
          }
          return null;
        }

        function node(item) {
          return item && item.render ? item.render(true) : null;
        }

        /** Changes the page above what is on the screen without moving it: `change` adds or removes a row at `at`. */
        function keepPlace(page, at, change) {
          var html = page.scroll.render(true);
          var above = at && at.getBoundingClientRect().top < html.getBoundingClientRect().top;
          if (!above || !page.scroll.shift) return change();
          // the row under it, which stays: how far it moved is how far to scroll
          var next = at.nextElementSibling || at;
          var was = next.getBoundingClientRect().top;
          html.style.overflowAnchor = 'none'; // the browser's own correction would add to ours
          change();
          var moved = next.getBoundingClientRect().top - was;
          if (moved) page.scroll.shift(moved);
          setTimeout(function () { html.style.overflowAnchor = ''; }, 300);
        }

        /** The cards of the row: those that stay are moved, not drawn again. */
        function fillRow(page, line, cards) {
          var body = line.scroll.body(true);
          var had = {};
          var tail = []; // Lampa's «ещё», if the row has one
          line.items.forEach(function (item) {
            if (item.data && item.data.id) had[item.data.id] = item;
            else tail.push(item);
          });
          var shown = Math.min(cards.length, Math.max(line.view || 0, line.items.length - tail.length, 1));
          var next = [];
          line.data.results = cards;
          cards.slice(0, shown).forEach(function (card) {
            var item = had[card.id];
            if (item) delete had[card.id];
            else {
              var count = line.items.length;
              line.emit('createAndAppend', card);
              item = line.items.length > count ? line.items.pop() : null;
            }
            if (item) next.push(item);
          });
          Object.keys(had).forEach(function (id) { had[id].destroy(); });
          next = next.concat(tail);
          line.items.length = 0;
          next.forEach(function (item, i) {
            line.items.push(item);
            if (body.children[i] !== node(item)) body.insertBefore(node(item), body.children[i] || null);
          });
          // the row opens at its newest card; a remote that stands on a card of it now stays on that card
          var at = 0;
          if (Lampa.Controller.own(line)) line.items.forEach(function (item, i) { if (node(item) === line.last) at = i; });
          line.active = at;
          line.last = node(line.items[at]);
          if (at) line.scroll.update(line.last, !(line.params.items && line.params.items.align_left));
          else line.scroll.reset();
          Lampa.Layer.visible(line.scroll.render(true));
          // a remote stands on this row: its set of cards is new
          if (Lampa.Controller.own(line)) line.toggle();
        }

        function dropRow(page, line) {
          var i = page.items.indexOf(line);
          var own = Lampa.Controller.own(line);
          keepPlace(page, node(line), function () {
            page.items.splice(i, 1);
            line.destroy();
          });
          if (page.active > i || page.active >= page.items.length) page.active = Math.max(0, page.active - 1);
          if (own && page.items[page.active]) page.items[page.active].toggle();
        }

        /** Where the row stands: first, or where the viewer put it (Lampa's editor of the main page). -1: hidden. */
        function rowPlace(screen) {
          if (!Lampa.Storage.get('content_rows_' + ROW, 'true')) return -1;
          if (screen !== 'main') return 0;
          var place = 0;
          var all = Lampa.Storage.get('content_rows_main_order', '{}') || {};
          Object.keys(all).forEach(function (profile) {
            var one = all[profile] || {};
            if ((one.hidden || []).indexOf(ROW) >= 0) place = -1;
            else if (place >= 0) place = Math.max(place, (one.order || []).indexOf(ROW));
          });
          return place;
        }

        /** The first title ever watched: the page was built without the row. */
        function addRow(page, act, cards) {
          if (act.genres || act.keywords) return; // Lampa puts no rows of ours there
          var place = rowPlace(act.component);
          if (place < 0 || place >= page.items.length) return; // hidden, or its turn has not come yet
          var after = node(page.items[place]);
          var count = page.items.length;
          var keep = page.fragment;
          page.fragment = document.createDocumentFragment();
          page.emit('createAndAppend', { results: cards, title: T('Продолжить просмотр'), lampac_continue: true });
          var box = page.fragment;
          page.fragment = keep;
          if (page.items.length === count) return;
          page.items.splice(place, 0, page.items.pop());
          if (page.active >= place) page.active++;
          keepPlace(page, after, function () { after.parentNode.insertBefore(box, after); });
          Lampa.Layer.visible(page.scroll.render(true));
        }

        var rowWaits = false;

        function playerOpened() {
          try { return !!(Lampa.Player.opened && Lampa.Player.opened()); } catch (e) { return false; }
        }

        /** Brings the row of the open page (the main one or a section) in line with the history. */
        function syncRow() {
          try {
            var act = Lampa.Activity.active && Lampa.Activity.active();
            if (!act || !act.activity || (act.component !== 'main' && act.component !== 'category')) return;
            var page = act.activity.component;
            if (!page || !page.items || !page.scroll || typeof page.emit !== 'function') return; // an old Lampa: with the next page
            rowWaits = !page.items.length; // not built yet: after its first rows
            if (rowWaits) return;
            var line = rowLine(page);
            var cards = continueCards(sectionOf(act, act.component));
            if (!line) {
              if (cards.length) addRow(page, act, cards);
              return;
            }
            var ids = function (list) { return (list || []).map(function (c) { return c.id; }).join(); };
            if (!cards.length) dropRow(page, line);
            else if (ids(cards) !== ids(line.data.results)) fillRow(page, line, cards);
          } catch (e) { console.log('Bookmark', 'row:', e.message); }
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
          if (!playerOpened()) syncRow();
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
                if (event.card.received != true) sendNew(event);
            });

            favorite.listener.follow('added', function(event){
                if (event.card.received != true) sendAdded(event);
            });

            favorite.listener.follow('remove', function(event){
                if (event.card.received != true) sendRemove(event);
            });

            // Back on the page: the row is right before the page is drawn. (A change made on the page itself, such as
            // «Убрать из ряда», waits for this too: the card stays under the hand that pressed it.)
            Lampa.Listener.follow('activity', function(e){
                if (e.type === 'start') syncRow();
            });
            Lampa.Listener.follow('line', function(e){
                if (rowWaits && e.type === 'create') {
                    rowWaits = false;
                    setTimeout(syncRow, 0);
                }
            });
            // Played from the page itself («Смотреть» of its banner): the page never left
            if (Lampa.Player && Lampa.Player.listener) Lampa.Player.listener.follow('destroy', function(){
                setTimeout(syncRow, 0);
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
              name: ROW,
              title: T('Продолжить просмотр'),
              index: 0,
              screen: ['main', 'category'],
              call: function (params, screen) {
                try {
                  var section = sectionOf(params, screen);
                  if (!continueCards(section).length) return;
                  return function (call) { call({ results: continueCards(section), title: T('Продолжить просмотр'), lampac_continue: true }); };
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