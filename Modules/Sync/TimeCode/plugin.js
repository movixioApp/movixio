(function() {
  'use strict';

  // The viewer's language: tools/i18n/i18n.js, on our page before any plugin. A Lampa without it reads the Russian text.
  function T(s, v) {
    if (window.MxT) return window.MxT.T(s, v);
    s = s.split('##')[0];
    for (var k in v) s = s.split('{' + k + '}').join(v[k]);
    return s;
  }

  var unic_id = Lampa.Storage.get('lampac_unic_id', '');
  if (!unic_id) {
    unic_id = Lampa.Utils.uid(8).toLowerCase();
    Lampa.Storage.set('lampac_unic_id', unic_id);
  }

  function _classCallCheck(instance, Constructor) {
    if (!(instance instanceof Constructor)) {
      throw new TypeError("Cannot call a class as a function");
    }
  }

  function _defineProperties(target, props) {
    for (var i = 0; i < props.length; i++) {
      var descriptor = props[i];
      descriptor.enumerable = descriptor.enumerable || false;
      descriptor.configurable = true;
      if ("value" in descriptor) descriptor.writable = true;
      Object.defineProperty(target, descriptor.key, descriptor);
    }
  }

  function _createClass(Constructor, protoProps, staticProps) {
    if (protoProps) _defineProperties(Constructor.prototype, protoProps);
    if (staticProps) _defineProperties(Constructor, staticProps);
    Object.defineProperty(Constructor, "prototype", {
      writable: false
    });
    return Constructor;
  }

  var Timecode = /*#__PURE__*/ function() {
    function Timecode(field) {
      _classCallCheck(this, Timecode);
      this.localhost = '{localhost}/';
      this.network = new Lampa.Reguest();
      this._playHash = null;
      this._lastSave = 0;
      this._live = null; // the last position a LIVE timeupdate told: { hash, time, duration, dirty } — dirty: Lampa's
                         // timeline does not have it yet (by 'destroy' the <video> is torn down and tells nothing)
      this._sent = ''; // what the server was told last
      this._lost = false; // the last save did not reach it
      this._lastLaunch = { id: null, t: 0 }; // debounce auto-resume so closing the player doesn't re-launch
      this._currentCard = null; // the card currently open (set on 'full' complite) — for stream capture
      this._playCard = null; // the title resume() plays without its page
    }
    _createClass(Timecode, [{
      key: "init",
      value: function init() {
        var _this = this;

        // NOTE: we deliberately do NOT bind Lampa's Timeline 'update' here. Native fires it under Lampa's
        // own per-source hash which, for gst-transcoded torrents, differs from our deterministic card hash —
        // binding it split saves across two keys. Instead we drive saving ourselves from the <video> element
        // under one card-derived hash (see saveCurrent), the SAME hash native uses for a movie timeline.

        // Opening a card pulls the account's positions into file_view, so a manual Play resumes at the
        // saved second (native seeks on the first tick using the attached timeline object).
        Lampa.Listener.follow('full', function(e) {
          if (e.type == 'complite') {
            _this._currentCard = (e.data && e.data.movie) || _this._currentCard; // remember the open card
            _this._playCard = null; // a page is open: what plays from now on is its title (resume() sets its own)
            // NOTE: no restoreAll here — positions are already loaded at startup; re-fetching ALL positions
            // on every card open added latency to opening cards / listing sources. autoResume reads the
            // already-populated local file_view.
            _this.autoResume(e.data && e.data.movie); // open a watched card -> jump straight to the player
          }
        });

        // CAPTURE the ORIGINAL play stream (before gst.js re-routes MKV torrents to /gst/...), keyed by the
        // currently-open card, so autoResume can re-open the exact source directly. Runs for ANY play path
        // (online source list, torrents button, etc.). Hook BOTH 'create' and 'start' for robustness.
        if (Lampa.Player && Lampa.Player.listener) {
          var capture = function(e) {
            try {
              var pd = (e && e.data && e.data.url) ? e.data : (Lampa.Player.playdata ? Lampa.Player.playdata() : null);
              var url = (pd && pd.url) || '';
              // If gst.js already rerouted to /gst/, recover the ORIGINAL stable /ts/ link (gst stores it as
              // url_orig). This lets us capture on the gst replay too — important because at the very first
              // /ts/ 'create' the episode playlist may not be attached yet, but it is by the gst 'start'.
              if (url.indexOf('/gst/') !== -1) url = (pd && pd.url_orig) || '';
              if (!url || url.indexOf('/gst/') !== -1) return; // still no stable link -> skip
              var mv = (pd.card && pd.card.id && pd.card) || _this._currentCard || ((Lampa.Storage.get('activity', {}) || {}).movie) || {};
              if (!mv.id) return;
              if (_this._playCard && _this._playCard.id !== mv.id) _this._playCard = null; // another title since
              // started without the title's page («Продолжить» on a row): the positions are this title's all the same
              if (pd.card && pd.card.id && _this.cardNow().id !== pd.card.id) _this._playCard = pd.card;

              // Prefer the play data's native hash (correct series episode); fall back to a card+episode hash
              // so a torrent — whose play data carries no timeline at 'create' — still gets a stable, per-
              // episode key (playHash folds the SxxExx/filename from the URL in for series).
              var h = (pd.timeline && pd.timeline.hash) || _this._playHash || _this.playHash(mv, url);

              // Set the active hash for EVERY play (online + torrent) so the 5s save works even without any
              // native Timeline event. This is what keeps BOTH online and torrent timing saved.
              if (h) { _this._playHash = h; _this._lastSave = 0; }

              // Remember the STREAM for auto-resume ONLY for torrents: TorrServer /ts/ URLs are stable and
              // re-playable, while ONLINE balancer links EXPIRE (auto-resuming them later just stalls).
              if (String(url).indexOf('/ts/') !== -1) {
                var map = Lampa.Storage.cache('lampac_resume_play', 5000, {});
                var prev = map[mv.id];
                var link = (String(url).match(/[?&]link=([^&]+)/) || [])[1]; // torrent hash — same for all files
                var entry = { url: url, hash: h, title: pd.title, link: link };

                // Preserve an already-fetched episode chain for THIS torrent so re-captures don't drop it.
                if (prev && prev.link === link && prev.playlist && prev.playlist.length > 1) {
                  entry.playlist = prev.playlist;
                  entry.enriched = prev.enriched;
                }

                // Prefer the ENRICHED playlist Lampa builds from the native torrent file list — it carries real
                // episode names ("4 / A Ricker Runs Through It"), season/episode, thumbnails. Capture the full items.
                // Read it with PlayerPlaylist.get(): Lampa.Player.playlist(list) only SETS it, and called with
                // nothing it wiped the list in the middle of an episode switch, so Lampa failed on .length and the
                // player died. A new film's list is set after play(), so here it can still be the previous one:
                // only this torrent's files count.
                try {
                  var pl = Lampa.PlayerPlaylist && Lampa.PlayerPlaylist.get ? Lampa.PlayerPlaylist.get() : null;
                  if (pl && pl.length > 1) {
                    var chain = [], enriched = false;
                    for (var pi = 0; pi < pl.length; pi++) {
                      var it = pl[pi];
                      var iu = it && (it.url_orig || it.url); // url_orig = pre-gst /ts/ link when gst rerouted
                      var il = iu && (String(iu).match(/[?&]link=([^&]+)/) || [])[1];
                      if (iu && String(iu).indexOf('/ts/') !== -1 && (!link || il === link)) {
                        if (it.episode || it.season) enriched = true;
                        chain.push({ title: it.title, url: iu, season: it.season, episode: it.episode, episode_to: it.episode_to, episode_own: it.episode_own, subtitle: it.subtitle, thumbnail: it.thumbnail });
                      }
                    }
                    // Don't downgrade an already-enriched stored chain with a non-enriched one.
                    if (chain.length > 1 && (enriched || !entry.enriched)) { entry.playlist = chain; entry.enriched = enriched; }
                  }
                } catch (ep) {}

                map[mv.id] = entry;
                Lampa.Storage.set('lampac_resume_play', map);
                console.log('LAMPAC', 'torrent stream CAPTURED card=' + mv.id, 'hash=' + h, 'episodes=' + (entry.playlist ? entry.playlist.length : 1), 'enriched=' + !!entry.enriched, String(url).slice(0, 55));

                // SERIES with no ENRICHED chain yet: fetch the whole torrent file list as a fallback so episode
                // switching still works even if the native enriched playlist wasn't captured.
                var isSerial = !!(mv.number_of_seasons || mv.name || mv.original_name || mv.first_air_date);
                if (isSerial && link && !entry.enriched)
                  _this.fetchChain(mv.id, link, url);
              }
            } catch (er) {}
          };
          Lampa.Player.listener.follow('create', capture);
          Lampa.Player.listener.follow('start', capture);
          // A quality picked in the player can be another release («Автопоиск», Modules/AutoSearch) or another
          // file: Lampa changes the link without 'create'/'start', so re-capture once it has, or reopening the card
          // would continue the release the person left.
          if (Lampa.PlayerPanel && Lampa.PlayerPanel.listener) {
            Lampa.PlayerPanel.listener.follow('quality', function() {
              setTimeout(function() { capture(null); }, 0);
            });
          }
        }

        // Explicit refresh after login (UserAccount sends this); harmless no-op if nothing sends it.
        Lampa.Listener.follow('lampac', function(e) {
          if (e && e.name == 'timecode_pullFromServer') _this.restoreAll();
        });

        // Save the LIVE position every 5s while playing. Lampa's Timeline 'update' listener only fires at
        // playback START, so without this the server keeps the stale start position and a mid-watch close
        // (incl. torrents) would lose progress.
        if (Lampa.PlayerVideo && Lampa.PlayerVideo.listener) {
          Lampa.PlayerVideo.listener.follow('timeupdate', function(e) {
            var now = Date.now();
            _this.note(e && e.current, e && e.duration);
            if (now - _this._lastSave >= 5000) {
              // Advance the throttle ONLY when a save actually persisted, so a skipped save (no video yet /
              // anti-blip) doesn't burn the 5s window. Pass the LIVE event position (e.current/e.duration) so
              // we don't depend on a DOM scan that can pick a stale preload <video>.
              if (_this.saveCurrent(e && e.current, e && e.duration)) _this._lastSave = now;
            }
          });
          // paused: who goes on at another device a moment later, or switches this one off, finds this very second
          Lampa.PlayerVideo.listener.follow('pause', function() { _this.flush(); });
        }
        // The app put away, the tab closed, the phone locked: nothing may come after it, so it is saved at once
        document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') _this.flush(true); });
        window.addEventListener('pagehide', function() { _this.flush(true); });
        // the network is back: what it did not let through (a downloaded film watched on the road)
        window.addEventListener('online', function() { if (Object.keys(_this.unsent()).length) _this.restoreAll(); });

        // Whoever writes this position (Lampa itself does as it closes, and «watched» when the person went on from the
        // credits) knows it better than the last timeupdate.
        Lampa.Timeline.listener.follow('update', function(e) {
          if (_this._live && e && e.data && String(e.data.hash) === String(_this._live.hash)) _this._live.dirty = false;
        });

        // On player close: commit the LAST live position. Lampa's destroy tears down the <video> (src=""/
        // load(), detached) BEFORE firing 'destroy', so a fresh DOM read here saves nothing — that lost the
        // final seconds and any watch shorter than one 5s tick. Commit the stashed live position instead.
        if (Lampa.Player && Lampa.Player.listener) {
          Lampa.Player.listener.follow('destroy', function() {
            _this.settle();
            if (!_this.finishIfWatched()) _this.flush();
            _this._playHash = null;
            _this._live = null;
            // Lampa fires this between two episodes too: the title goes only when the player is really closed
            var was = _this._playCard;
            if (was) setTimeout(function() {
              if (_this._playCard !== was || document.querySelector('body > .player')) return;
              _this._playCard = null;
              if (_this._currentCard === was) _this._currentCard = null;
            }, 1500);
          });
        }

        _this.restoreAll();
      }
    }, {
      key: "ident",
      value: function ident() {
        // ONE deterministic identity for BOTH save and restore so they can never diverge.
        // la_token is OUR storage key (set at login, never cleared by Lampa); logged out => the stable
        // device uid. We deliberately do NOT use Lampa's volatile 'account' object (empty until login /
        // cleared when account_use=false) — that was the root cause of save-under-uid / restore-under-email.
        return Lampa.Storage.get('la_token', '') || Lampa.Storage.get('lampac_unic_id', '');
      }
    }, {
      key: "cardNow",
      value: function cardNow() {
        // The title the positions belong to: the one started without its page (resume), else the open page's.
        if (this._playCard) return this._playCard;
        var activity = Lampa.Storage.get('activity', {}) || {};
        return activity.movie || activity.card || { id: 0 };
      }
    }, {
      key: "filename",
      value: function filename() {
        // Native Lampa uses the bare 'file_view' key while CUB sync is off (account_use=false), and the
        // player's first-tick seek reads exactly that key — so we read/write the same one.
        return 'file_view';
      }
    }, {
      key: "playHash",
      value: function playHash(card, streamUrl) {
        // Deterministic timeline hash IDENTICAL to what native Lampa computes, so our saved position lines up
        // with the player's first-tick seek, the "Продолжить просмотр" row, AND native resume:
        //   MOVIE           -> Lampa.Utils.hash(original_title)
        //   SERIES episode   -> Lampa.Utils.hash([season, season>10?':':'', episode, original_title].join(''))
        // (native torrent uses the very same formula — see EpisodeParser.hash_string). season/episode are
        // parsed from the stream filename (SxxExx, else a leading number).
        try {
          if (!card) return null;
          var ot = card.original_title || card.original_name || card.title || card.name;

          // Native EpisodeParser (app.min.js:14393-14450) keys BOTH the classification and the hash_string on
          // number_of_seasons — NOT on a broad serial guess. Mirror it exactly so our key equals native's.
          // Native always has the page's full card; a row's card (resume plays without the page) may come without
          // the number, and a series then got one key for all its episodes: an air date or a series' name tells it too.
          var isSerial = !!(card.number_of_seasons || card.first_air_date || card.original_name);
          if (!isSerial) return ot ? Lampa.Utils.hash(ot) : null; // movie -> title hash

          var se = this.parseEpisode(streamUrl);
          if (!se) return null;
          var season = se.season, episode = se.episode, fname = se.fname;

          if (season == null) season = 1; // number_of_seasons present -> native defaults season to 1
          if (episode == null) {
            var lead = String(fname).trim().match(/^(\d{1,3})\b/);
            episode = lead ? parseInt(lead[1]) : 0;
          }

          return Lampa.Utils.hash([season, season > 10 ? ':' : '', episode, ot].join(''));
        } catch (e) { return null; }
      }
    }, {
      key: "parseEpisode",
      value: function parseEpisode(streamUrl) {
        // Season and episode from a stream URL or a torrent file path, the way native EpisodeParser reads a
        // file name (null where the name says nothing; null altogether for a malformed URL). playHash builds its
        // key from this; the episode chain uses it so the player knows which season and episode each file is.
        var season = null, episode = null, fname = '';
        try {
          if (streamUrl) {
            // /ts/ URL: strip the query (?link=<infohash>&index=&play), _-normalize, take the last segment.
            var s = decodeURIComponent(String(streamUrl)).split('?')[0].replace(/_/g, ' ');
            var parts = s.split('/').filter(Boolean);
            fname = parts.pop() || '';
            var folder = parts.pop() || '';

            // The FULL native regex list (parse$2, L14400) — S1E1, 1x05, s0101, "season X episode Y",
            // "сезон N серия M", "episode N", "серия N", "- N", "[N]", bare sN / epN, "N of M", etc.
            var regexps = [
              [/\bs(\d+)\.?ep?(\d+)\b/i, 'season', 'episode'],
              [/\b(\d{1,2})[x\-](\d+)\b/i, 'season', 'episode'],
              [/\bs(\d{2})(\d{2,3})\b/i, 'season', 'episode'],
              [/season (\d+) episode (\d+)/i, 'season', 'episode'],
              [/сезон (\d+) серия (\d+)/i, 'season', 'episode'],
              [/(\d+) season (\d+) episode/i, 'season', 'episode'],
              [/(\d+) сезон (\d+) серия/i, 'season', 'episode'],
              [/episode (\d+)/i, 'episode'],
              [/серия (\d+)/i, 'episode'],
              [/(\d+) episode/i, 'episode'],
              [/(\d+) серия/i, 'episode'],
              [/season (\d+)/i, 'season'],
              [/сезон (\d+)/i, 'season'],
              [/(\d+) season/i, 'season'],
              [/(\d+) сезон/i, 'season'],
              [/\bs(\d+)\b/i, 'season'],
              [/\bep?\.?(\d+)\b/i, 'episode'],
              [/\b(\d{1,3}) of (\d+)/i, 'episode'],
              [/\b(\d{1,3}) из (\d+)/i, 'episode'],
              [/ - (\d{1,3})\b/i, 'episode'],
              [/\[(\d{1,3})\]/i, 'episode'],
              [/(\d+) сер/i, 'episode']
            ];
            var apply = function(str, list) {
              list.forEach(function(rx) {
                var mm = str.match(rx[0]);
                if (!mm) return;
                for (var i = 1; i < rx.length; i++) {
                  var v = mm[i];
                  if (!v) continue;
                  if (rx[i] === 'season') { if (season == null) season = parseInt(v); }
                  else { if (episode == null) episode = parseInt(v); }
                }
              });
            };
            apply(fname, regexps);
            if (folder && season == null)
              apply(folder, [[/season (\d+)/i, 'season'], [/сезон (\d+)/i, 'season'], [/(\d+) season/i, 'season'], [/(\d+) сезон/i, 'season'], [/\bs(\d+)\b/i, 'season']]);
          }
        } catch (e) { return null; }
        return { season: season, episode: episode, fname: fname };
      }
    }, {
      key: "chainItem",
      value: function chainItem(p) {
        // A chain item as the player expects it: with its season and episode. Chains built from TorrServer's file
        // list (and ones stored before this) had only "Сезон 1 · Серия 19" as a title, so the player could not ask
        // TMDB for the episodes' pictures and names, or split them into seasons.
        var item = { title: p.title, url: p.url, season: p.season, episode: p.episode, episode_to: p.episode_to, episode_own: p.episode_own, subtitle: p.subtitle, thumbnail: p.thumbnail };
        if (!item.episode) {
          // a raw path is encoded first: the parser decodes, and a bare "%" in a name would throw
          var se = this.parseEpisode(p.path ? '/' + String(p.path).split('/').map(encodeURIComponent).join('/') : p.url);
          var ep = se ? se.episode : null;
          if (se && ep == null) {
            var lead = String(se.fname).trim().match(/^(\d{1,3})\b/); // "01. Pilot.mkv", as playHash reads it
            if (lead) ep = parseInt(lead[1]);
          }
          if (ep) {
            item.episode = ep;
            if (!item.season) item.season = se.season != null ? se.season : 1;
          }
        }
        return item;
      }
    }, {
      key: "prettyName",
      value: function prettyName(filename) {
        // Fallback title for the raw-file chain: turn "Rick.and.Morty.S09E04.A.Ricker.Runs.mkv" into
        // "Сезон 9 · Серия 4" (or a cleaned name) so the playlist doesn't show raw torrent filenames.
        try {
          var name = String(filename || '').replace(/\.(mkv|mp4|avi|ts|m4v|webm)$/i, '');
          var m = name.match(/S(\d{1,2})\s*[._-]?\s*E(\d{1,3})/i);
          if (m) return T('Сезон {s} · Серия {e}', { s: parseInt(m[1], 10), e: parseInt(m[2], 10) });
          var e = name.match(/(?:^|[^\d])(\d{1,3})(?:[^\d]|$)/); // leading "02 ..." style
          var cleaned = name.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
          return cleaned || (e ? T('Серия {e}', { e: parseInt(e[1], 10) }) : String(filename || ''));
        } catch (er) { return String(filename || ''); }
      }
    }, {
      key: "fetchChain",
      value: function fetchChain(cardId, link, sampleUrl, attempt) {
        // Build the SERIES episode chain exactly like the native client does: POST /ts/torrents {action:'get',
        // hash} -> file_stats, then for each video file build /ts/stream/<name>?link=<hash>&index=<id>&play
        // (see client stream(path,hash,id)). Lampa plays a torrent as a single file, so this is the only way
        // to offer episode switching later. Runs in the background while the user watches. Retries a few times
        // because right after play starts the torrent is still loading in TorrServer and returns 404/empty.
        var _this = this;
        attempt = attempt || 0;
        var retry = function() {
          if (attempt < 6) setTimeout(function() { _this.fetchChain(cardId, link, sampleUrl, attempt + 1); }, 2500);
        };
        try {
          var tsBase = String(sampleUrl).split('/stream/')[0]; // http://host/ts
          var net = new Lampa.Reguest();
          net.timeout = 8000;
          net.silent(tsBase + '/torrents', function(json) {
            try {
              if (!json || !json.file_stats || !json.file_stats.length) { retry(); return; }
              var eps = json.file_stats
                .filter(function(f) {
                  var n = String((f && f.path) || '');
                  return /\.(mkv|mp4|avi|ts|m4v|webm)$/i.test(n);
                })
                .sort(function(a, b) { return (a.id || 0) - (b.id || 0); })
                .map(function(f) {
                  var name = String(f.path).split('\\').pop().split('/').pop();
                  var u = tsBase + '/stream/' + encodeURIComponent(name) + '?link=' + link + '&index=' + f.id + '&play';
                  // the full path too: a season folder ("Season 2/01.mkv") names the season when the file doesn't
                  return _this.chainItem({ title: _this.prettyName(name), url: u, path: String(f.path).replace(/\\/g, '/') });
                });
              if (eps.length > 1) {
                var map = Lampa.Storage.cache('lampac_resume_play', 5000, {});
                // Don't overwrite a richer (enriched) chain captured from the native file list meanwhile.
                if (map[cardId] && !map[cardId].enriched) {
                  map[cardId].playlist = eps;
                  map[cardId].link = link; // backfill for entries captured before the chain feature
                  Lampa.Storage.set('lampac_resume_play', map);
                  console.log('LAMPAC', 'episode chain fetched card=' + cardId, 'episodes=' + eps.length);
                }
              }
            } catch (e) {}
          }, function() { retry(); }, JSON.stringify({ action: 'get', hash: link }));
        } catch (e) {}
      }
    }, {
      key: "url",
      value: function url(method, card_id) {
        // card_id: the title's key; false — the whole account's
        var url = this.localhost + 'timecode/' + method;

        // Send the single identity in exactly ONE slot (token — the server keys on it first). Rebuilt
        // fresh on every call (never cached) so a login completing mid-session can't split the key.
        var ident = this.ident();
        if (ident) url = Lampa.Utils.addUrlComponent(url, 'token=' + encodeURIComponent(ident));

        var profile_id = Lampa.Storage.get('lampac_profile_id', '');
        if (profile_id !== '') url = Lampa.Utils.addUrlComponent(url, 'profile_id=' + profile_id);

        if (card_id !== false) url = Lampa.Utils.addUrlComponent(url, 'card_id=' + encodeURIComponent(card_id || this.cardKey()));
        return url;
      }
    }, {
      key: "cardKey",
      value: function cardKey() {
        var card = this.cardNow();
        return (card.id || 0) + '_' + (card.name ? 'tv' : 'movie');
      }
    }, {
      key: "restoreAll",
      value: function restoreAll() {
        var _this = this;
        var url = this.url('all', false); // all positions of the account
        this.network.silent(url, function(result) {
          if (!result || result.accsdb) return;

          var name = _this.filename();
          var viewed = Lampa.Storage.cache(name, 10000, {});
          var changed = false;

          for (var i in result) {
            try {
              var time = JSON.parse(result[i]);
              if (!Lampa.Arrays.isObject(time)) continue;
              // Skip empty/zero rows so a time:0 server row can never wipe a real local position.
              if (!(time.time > 0) && !(time.percent > 0)) continue;
              var cur = viewed[i];
              // The NEWEST wins, so a step back made on another device counts too, and an old row can't move this one's
              // place (also what is being watched right now). Rows without a stamp (an old version's): the further one.
              if (cur && (cur.updated && time.updated ? cur.updated >= time.updated : (cur.time || 0) >= (time.time || 0))) continue;
              viewed[i] = time;
              changed = true;
            } catch (e) {}
          }

          console.log('LAMPAC', 'timecode restoreAll', 'server=' + Object.keys(result || {}).length, 'file_view=' + Object.keys(viewed).length, 'ident=' + _this.ident());

          if (changed) {
            Lampa.Storage.set(name, viewed, true);
            // On a device that had none yet Lampa holds an empty list of its own: it would start the film from the
            // beginning and write that list over this one.
            try { Lampa.Timeline.read(true); } catch (e) {}
            Lampa.Listener.send('lampac', { name: 'timecode_restored', value: Object.keys(viewed).length });
          }
          _this.resend(result);
        });
      }
    }, {
      key: "unsent",
      value: function unsent() {
        // hash -> { c: the title's key, u: when, d: the row } — positions the server has not got
        return Lampa.Storage.cache('lampac_timecode_unsent', 50, {});
      }
    }, {
      key: "resend",
      value: function resend(server) {
        // Another device may have gone on with the title since: then its row stays.
        var _this = this, left = this.unsent(), n = 0;
        Object.keys(left).forEach(function(h) {
          var was = 0;
          try { was = JSON.parse(server[h]).updated || 0; } catch (e) {}
          if (was >= left[h].u) { _this.keepUnsent(h, null); return; }
          setTimeout(function() { _this.post(left[h].c, h, left[h].u, left[h].d); }, 200 * n++); // the server takes 10 a second
        });
      }
    }, {
      key: "keepUnsent",
      value: function keepUnsent(hash, row) {
        var left = this.unsent();
        if (!row && !left[hash]) return;
        if (row) left[hash] = row; else delete left[hash];
        Lampa.Storage.set('lampac_timecode_unsent', left, true);
      }
    }, {
      key: "add",
      value: function add(e) {
        // Remember the actively-playing item so saveCurrent() can re-save its live position every 5s.
        this._playHash = e.data.hash;
        this._commit(e.data.hash, e.data.road);
      }
    }, {
      key: "saveCurrent",
      value: function saveCurrent(timeArg, durationArg) {
        // Save the live position under our hash. Prefer the LIVE timeupdate payload (timeArg/durationArg, from
        // Lampa's {current,duration} event) — it's the element the player actually drives; fall back to a DOM
        // scan only when no payload is provided (e.g. the Tizen avplay path). We write the position INTO Lampa's
        // timeline under our hash (so file_view + the "Продолжить" row update natively), then persist.
        var hash = this._playHash;
        if (!hash) return false;

        var time = timeArg, duration = durationArg;
        if (!(time > 0) || !(duration > 0) || isNaN(duration)) {
          // Pick the actually-playing element (Lampa may keep a hidden preload <video> around).
          var vids = document.querySelectorAll('video');
          var v = null;
          for (var vi = 0; vi < vids.length; vi++) {
            var cand = vids[vi];
            if (cand && cand.duration > 0 && !isNaN(cand.duration) && cand.currentTime > 0) { v = cand; break; }
          }
          if (!v) return false;
          time = v.currentTime; duration = v.duration;
        }
        if (!(time > 0) || !(duration > 0) || isNaN(duration)) return false;

        var road = Lampa.Timeline.view(hash) || {};

        // Guard against the launch/seek blip: while the player is seeking to the resume point the position
        // momentarily reports ~0s. Don't let that near-zero clobber a real saved position for this episode.
        if (time < 8 && road.time > 30) return false;

        road.hash = hash;
        road.time = time;
        road.duration = duration;
        road.percent = Math.round(time / duration * 100);
        try { Lampa.Timeline.update(road); } catch (e) {} // native: updates file_view[hash] + the row

        this._commit(hash, road);
        return true;
      }
    }, {
      key: "note",
      value: function note(time, duration) {
        // Every tick of the video, for the moments after which nothing comes. The same guard as saveCurrent's.
        var hash = this._playHash;
        if (!hash || !(time > 0) || !(duration > 0)) return;
        if (time < 8 && (Lampa.Timeline.view(hash) || {}).time > 30) return;
        this._live = { hash: hash, time: time, duration: duration, dirty: true };
      }
    }, {
      key: "settle",
      value: function settle() {
        // The last live second goes into Lampa's timeline, unless it is there.
        var l = this._live;
        if (!l || !l.dirty) return;
        var road = Lampa.Timeline.view(l.hash) || {};
        road.hash = l.hash;
        road.time = l.time;
        road.duration = l.duration;
        road.percent = Math.round(l.time / l.duration * 100);
        try { Lampa.Timeline.update(road); } catch (e) {}
      }
    }, {
      key: "flush",
      value: function flush(leaving) {
        // The exact second to the server now, not at the next tick of five seconds.
        if (!this._live) return;
        this.settle();
        this._commit(this._live.hash, Lampa.Timeline.view(this._live.hash), leaving);
      }
    }, {
      key: "_commit",
      value: function _commit(hash, road, leaving) {
        if (!hash) return;
        road = road || {};
        // Pure SAVE. Skip empty/zero positions so we never pollute the server with time:0 rows.
        if (!(road.time > 0) && !(road.percent > 0)) return;

        var what = [hash, Math.round(road.time), road.percent].join(' ');
        if (what === this._sent && !this._lost) return; // paused, then closed
        this._sent = what;

        console.log('LAMPAC', 'timecode save', 'hash=' + hash, 'time=' + road.time, 'ident=' + this.ident());
        road.updated = Date.now(); // Lampa counts an episode's in whole minutes: the newest wins, on every device
        this.post(this.cardKey(), hash, road.updated, JSON.stringify(road), leaving);
      }
    }, {
      key: "post",
      value: function post(card, hash, updated, data, leaving) {
        var _this = this;
        var url = this.url('add', card); // fresh each time -> same identity as restore
        if (leaving && navigator.sendBeacon && navigator.onLine !== false) {
          // the page may be gone before an ordinary request leaves
          try {
            var form = new URLSearchParams();
            form.append('id', hash);
            form.append('data', data);
            if (navigator.sendBeacon(url, form)) return;
          } catch (e) {}
        }
        this.network.silent(url, function() {
          _this.keepUnsent(hash, null);
          if (!_this._lost) return;
          _this._lost = false;
          if (Object.keys(_this.unsent()).length) _this.restoreAll(); // the others that waited
        }, function() {
          _this._lost = true;
          _this.keepUnsent(hash, { c: card, u: updated, d: data });
        }, { id: hash, data: data });
      }
    }, {
      key: "autoResume",
      value: function autoResume(movie) {
        // Open a card you're mid-watch on -> jump straight into the player at the saved second, resuming
        // the exact captured source (torrent/online) with NO online-list navigation and NO TMDB. Fires only
        // for genuinely in-progress items (0<percent<90) that have a captured stream, once per card/session
        // (so returning from the player doesn't relaunch in a loop).
        try {
          if (!movie || !movie.id) return;
          // The Movixio TV look (movixio-ui, src/watch.js) puts «Продолжить» on the card page instead: one press
          // there continues, so opening such a card only shows it. A function answers per card.
          var gate = window.lampac_resume_auto;
          if (gate === false || (typeof gate === 'function' && gate(movie) === false)) return;

          var map = Lampa.Storage.cache('lampac_resume_play', 5000, {});
          var saved = map[movie.id];
          // Resolve the timeline hash even when the stored capture had none (torrent movie): fall back to the
          // deterministic card+episode hash, the same key saveCurrent/restoreAll use.
          var hash = (saved && saved.hash) || this.playHash(movie, saved && saved.url);
          var road = hash ? Lampa.Timeline.view(hash) : null;

          // Debounce: after we auto-launch a card, ignore re-opens of the SAME card for 60s. This stops the
          // "close player -> back to card -> 'full' complite -> relaunch" loop, while a later fresh open of
          // the card still resumes.
          var debounced = this._lastLaunch.id === movie.id && (Date.now() - this._lastLaunch.t) < 60000;

          // ALWAYS log the decision so one card-open shows exactly why it did / didn't auto-launch.
          console.log('LAMPAC', 'autoResume card=' + movie.id,
            'stored=' + (saved && saved.url ? 'yes' : 'NO'),
            'hash=' + (saved && saved.hash),
            'percent=' + (road && road.percent),
            'debounced=' + debounced);

          if (debounced) return;
          if (!saved || !saved.url) return;               // need a captured stream to jump to
          if (road && road.percent >= 90) return;          // already finished -> don't relaunch

          // Set the active hash NOW so the 5s save + final save during the resumed playback commit under the
          // same key we restore from (this is what actually keeps torrent progress after the auto-jump).
          this._playHash = hash;
          this._lastSave = 0;

          // Self-heal: series captured before the chain feature (or a failed fetch) has no playlist yet —
          // fetch it now in the background so the NEXT open offers episode switching (async; not this launch).
          var isSerialR = !!(movie.number_of_seasons || movie.name || movie.original_name || movie.first_air_date);
          if (isSerialR && String(saved.url).indexOf('/ts/') !== -1 && !(saved.playlist && saved.playlist.length > 1)) {
            var lnk = saved.link || (String(saved.url).match(/[?&]link=([^&]+)/) || [])[1];
            if (lnk) this.fetchChain(movie.id, lnk, saved.url);
          }

          this._lastLaunch = { id: movie.id, t: Date.now() };
          console.log('LAMPAC', 'continue auto-resume PLAY card=' + movie.id, 'time=' + (road && road.time), 'hash=' + hash, 'url=' + String(saved.url).slice(0, 60));

          var _self = this;
          setTimeout(function() { _self.playSaved(movie, saved, hash); }, 900);
        } catch (e) {}
      }
    }, {
      key: "savedFor",
      value: function savedFor(movie, want) {
        // What continues this title: the captured stream and its timeline hash, or null.
        // want { link, index, files: [{ i, h }] } — the file the title's memory names (movixio-ui, src/watch.js: the
        // next episode when the last one is finished, another device's choice): played from here when it is in the
        // captured torrent.
        try {
          if (!movie || !movie.id) return null;
          var saved = Lampa.Storage.cache('lampac_resume_play', 5000, {})[movie.id];
          if (!saved || !saved.url) return null;
          if (!want) {
            var hash = saved.hash || this.playHash(movie, saved.url);
            var road = hash ? Lampa.Timeline.view(hash) : null;
            return road && road.percent >= 90 ? null : { saved: saved, hash: hash, road: road };
          }
          var link = String(saved.link || (String(saved.url).match(/[?&]link=([^&]+)/) || [])[1] || '').toLowerCase();
          if (!link || link !== String(want.link || '').toLowerCase()) return null;
          var chain = saved.playlist && saved.playlist.length > 1 ? saved.playlist : [{ title: saved.title, url: saved.url }];
          for (var i = 0; i < chain.length; i++) {
            if ((String(chain[i].url).match(/[?&]index=(\d+)/) || [])[1] !== String(want.index)) continue;
            var h = '';
            (want.files || []).forEach(function(f) { if (String(f.i) === String(want.index)) h = f.h; });
            h = h || this.playHash(movie, chain[i].url);
            var copy = {};
            for (var k in saved) copy[k] = saved[k];
            copy.url = chain[i].url;
            copy.title = chain[i].title || saved.title;
            return { saved: copy, hash: h, road: h ? Lampa.Timeline.view(h) : null };
          }
        } catch (e) {}
        return null;
      }
    }, {
      key: "resume",
      value: function resume(movie, want, back) {
        // «Продолжить» outside the title's page: the player opens at once, at the saved second. false: nothing of this
        // title was captured here (the caller opens it its own way). back: the controller the closed player returns to.
        var found = this.savedFor(movie, want);
        if (!found) return false;
        // no page of this title is open: the card the positions and the captured stream belong to
        this._currentCard = movie;
        this._playCard = movie;
        this._playHash = found.hash;
        this._lastSave = 0;
        this._lastLaunch = { id: movie.id, t: Date.now() };
        console.log('LAMPAC', 'continue PLAY card=' + movie.id, 'time=' + (found.road && found.road.time), 'url=' + String(found.saved.url).slice(0, 60));
        try { Lampa.Favorite.add('history', movie, 100); } catch (e) {} // as Lampa's own start of a torrent does
        if (!this.playSaved(movie, found.saved, found.hash, want && want.files)) return false;
        if (back) try { Lampa.Player.callback(function() { Lampa.Controller.toggle(back); }); } catch (e) {}
        return true;
      }
    }, {
      key: "playSaved",
      value: function playSaved(movie, saved, hash, files) {
        var _self = this;
        try {
          // Build the playlist: SERIES -> the whole captured episode chain (switch / auto-advance), each
          // item with its OWN per-episode timeline; MOVIE / single -> just this item.
          var list, startItem = null;
          var known = {}; // file index -> the timeline hash Lampa gave that file
          var slim = {}; // the title without its lists (cast, seasons…): the external players get the playlist as JSON
          for (var mk in movie) if (movie[mk] === null || typeof movie[mk] !== 'object') slim[mk] = movie[mk];
          (files || []).forEach(function(f) { if (f && f.h) known[f.i] = f.h; });
          if (saved.playlist && saved.playlist.length > 1) {
            // Which episode are we resuming? Match by the torrent file index (most reliable), else by url.
            var savedIndex = (String(saved.url).match(/[?&]index=(\d+)/) || [])[1];
            list = saved.playlist.map(function(p) {
              // Carry the enriched fields (episode name, season/episode, subtitle, thumbnail) so the
              // playlist looks like the native one, not raw torrent filenames; a chain stored without
              // season/episode gets them from its file names.
              var item = _self.chainItem(p);
              var pIndex = (String(p.url).match(/[?&]index=(\d+)/) || [])[1];
              var isStart = (savedIndex && pIndex === savedIndex) || p.url === saved.url;
              var ih = known[pIndex] || _self.playHash(movie, p.url);
              // Resumed episode keeps the SAVED position; others get their own per-episode timeline.
              var useHash = isStart ? hash : ih;
              if (useHash) item.timeline = Lampa.Timeline.view(useHash);
              item.card = slim; // the next episode is played from its item: whose it is must be in it
              // Play the item that IS the episode we're resuming, so its url is IN the playlist — otherwise
              // Lampa can't locate the position and the "next episode" advance points at the wrong file.
              if (isStart) startItem = item;
              return item;
            });
            if (!startItem) startItem = list[0];
          } else {
            startItem = movie.name || movie.number_of_seasons ? _self.chainItem({ title: saved.title || movie.name, url: saved.url }) : { title: saved.title || movie.title, url: saved.url };
            // ALWAYS attach a timeline under our hash so Lampa seeks to the saved second and keeps tracking.
            if (hash) startItem.timeline = Lampa.Timeline.view(hash);
            list = [startItem];
          }

          // CRITICAL: attach the playlist to the play data BEFORE play(). Lampa's launch does
          // `data.playlist ? set(data.playlist) : set(PlayerPlaylist.get())`; with no prior playlist,
          // PlayerPlaylist.get() is undefined and .forEach() throws. Attaching the playlist avoids it.
          // Play a COPY: startItem is in list, so startItem.playlist = list is a cycle, and Lampa on macOS
          // (every launch) and the Android external player JSON.stringify data.playlist -> TypeError, nothing
          // plays. Lampa finds the position by url, so the copy resumes the same episode.
          var playItem = {};
          for (var pk in startItem) playItem[pk] = startItem[pk];
          playItem.playlist = list;
          playItem.mx_resume = true; // AutoSearch: the other qualities and voices are looked for while it plays
          playItem.card = movie; // the page of this title may not be open: the player asks the play data first
          Lampa.Player.play(playItem);
          Lampa.Player.playlist(list);
          console.log('LAMPAC', 'auto-resume launched', 'episodes=' + list.length, 'startUrl=' + String(startItem.url).slice(0, 55));
          return true;
        } catch (e) { console.log('LAMPAC', 'auto-resume play error', e && e.message); }
        return false;
      }
    }, {
      key: "finishIfWatched",
      value: function finishIfWatched() {
        // Only on player close: drop a fully-watched single MOVIE from the row. NEVER for serials, NEVER for a
        // card that has a captured multi-episode chain, and NEVER on a single >=90% sample alone (a wrong
        // hls/gst duration can fake that mid-watch). Require a REAL near-the-end finish. When in doubt, keep.
        // -> true: dropped.
        if (!this._playHash) return false;
        var road = Lampa.Timeline.view(this._playHash);
        if (!road) return false;

        var dur = road.duration || 0, tm = road.time || 0;
        var nearEnd = dur > 180 && (dur - tm) < 90 && (road.percent || 0) >= 90;
        if (!nearEnd) return false;

        var card = this.cardNow();

        var isSerial = !!(card.number_of_seasons || card.name || card.original_name || card.seasons ||
                          card.episodes || card.first_air_date || card.number_of_episodes || card.source === 'tv');

        // A captured episode chain => it's a series torrent even when the TMDB card metadata is too thin to
        // carry TV markers. Never remove such a card (this was the "whole series erased on exit" bug).
        var hasChain = false;
        try {
          if (card.id) {
            var e0 = (Lampa.Storage.cache('lampac_resume_play', 5000, {}) || {})[card.id];
            hasChain = !!(e0 && e0.playlist && e0.playlist.length > 1);
          }
        } catch (e) {}

        var isMovie = !isSerial && !hasChain && !!card.id && !!card.original_title && !!(card.release_date || card.title);

        if (isMovie) {
          this.remove(this._playHash);
          // Also drop the captured torrent stream for this movie. remove() deletes only file_view[hash] + the
          // server row; if the movie.id-keyed capture survives, reopening the card would force-relaunch from 0
          // (autoResume's percent>=90 guard can't fire once the position is gone — Timeline.view returns
          // {percent:0}). Clearing both keeps the two stores in sync.
          try {
            if (card.id) {
              var rmap = Lampa.Storage.cache('lampac_resume_play', 5000, {});
              if (rmap[card.id]) { delete rmap[card.id]; Lampa.Storage.set('lampac_resume_play', rmap); }
            }
          } catch (e) {}
        }
        return isMovie;
      }
    }, {
      key: "remove",
      value: function remove(hash) {
        if (!hash) return;
        try {
          var name = this.filename();
          var viewed = Lampa.Storage.cache(name, 10000, {});
          if (viewed && viewed[hash]) {
            delete viewed[hash];
            Lampa.Storage.set(name, viewed, true);
          }
        } catch (e) {}
        this.keepUnsent(hash, null);
        this.network.silent(this.url('remove'), false, false, { id: hash });
      }
    }]);
    return Timecode;
  }();

  function startPlugin() {
    window.lampac_timecode_plugin = true;
    if (Lampa.Timeline.listener) {
      var code = new Timecode();
      code.init();
      // «Продолжить» wherever it is pressed (movixio-ui): the player from the saved second, no title page before it
      window.lampac_resume = {
        // where it stands: { time, duration, season, episode }, or null (nothing captured, or watched to the end)
        find: function(movie, want) {
          var f = code.savedFor(movie, want);
          if (!f) return null;
          var se = movie.name || movie.number_of_seasons ? code.chainItem({ url: f.saved.url, title: f.saved.title }) : {};
          return { time: (f.road && f.road.time) || 0, duration: (f.road && f.road.duration) || 0, season: se.season || 0, episode: se.episode || 0 };
        },
        play: function(movie, want, back) { return code.resume(movie, want, back); }
      };
    }
  }
  if (!window.lampac_timecode_plugin) startPlugin();

})();


// ============================== Skip Intro (TheIntroDB) ==============================
// Shows a "Пропустить интро" button during the intro window. The button is AUTO-FOCUSED (its own controller),
// so on the remote it's one press = skip — no navigating to it. The timings come from our server
// (/introdb/segments): it merges TheIntroDB, SkipDB, IntroDB and AniSkip and keeps them in its database.
// Films too (no season/episode). end_sec null = the segment runs to the end of the video.
// Who pressed it once in a series gets the same part of the next episodes skipped by itself, SKIP_AFTER seconds after
// it began (the button counts them), until they choose to watch it.
(function() {
  'use strict';
  if (window.lampac_introskip_plugin) return;
  window.lampac_introskip_plugin = true;
  if (typeof Lampa === 'undefined' || !Lampa.Player || !Lampa.Player.listener) return;

  var localhost = '{localhost}';

  // the viewer's language, as above: this half is a plugin of its own
  function T(s, v) {
    if (window.MxT) return window.MxT.T(s, v);
    s = s.split('##')[0];
    for (var k in v) s = s.split('{' + k + '}').join(v[k]);
    return s;
  }

  var segments = null;      // normalized { intro, recap, credits, preview } (each {start_sec,end_sec|null}|null) | null
  var fetchGen = 0;         // bumped on every start/destroy; identifies the episode a fetch belongs to
  var markersDrawn = false; // colored timeline markers drawn for the current play
  var autoSkipped = {};     // {type:true} once auto-skipped this play — don't fight the user re-seeking back
  var wrap = null, visible = false, lastCtrl = null;
  var curType = null;       // segment type the button is currently showing for
  var curSeg = null;        // its {start_sec,end_sec}
  var doneSeg = null;       // the segment that was skipped or is being watched: no button until it is left
  var series = '';          // the playing series, for what is remembered of it ('' for a film)
  var count = null;         // the countdown on the button: {from, last} seconds of the video
  var SKIP_AFTER = 5;

  // Segment types (TheIntroDB canonical: intro / recap / credits / preview), display order, button label,
  // marker color, the name on the timeline. An older server answered `outro` for the credits — still read.
  var TYPES = [
    { key: 'intro',   label: T('Пропустить интро'),   set: T('Интро'),   color: '#3ea6ff', name: T('Заставка') },
    { key: 'recap',   label: T('Пропустить нарезку'), set: T('Нарезка'), color: '#f5a623', name: T('Пересказ') },
    { key: 'credits', label: T('Пропустить титры'),   set: T('Титры'),   color: '#3ddc84', name: T('Титры') },
    { key: 'preview', label: T('Пропустить превью'),  set: T('Превью'),  color: '#b06fff', name: T('Превью') }
  ];

  // Per-type mode: 'button' (show the skip button, default) | 'auto' (skip automatically) | 'off'.
  function mode(type) { return Lampa.Storage.get('lampac_seg_' + type, 'button'); }

  // What the viewer skipped: ["<series>:<type>", …], the newest last. Not the credits: the next episode is their way out.
  function skippedList() { var l = Lampa.Storage.get('lampac_seg_skipped', '[]'); return Array.isArray(l) ? l : []; }
  function remembered(type) { return !!series && skippedList().indexOf(series + ':' + type) >= 0; }
  function remember(type, yes) {
    if (!series || type === 'credits' || remembered(type) === yes) return;
    var key = series + ':' + type, l = skippedList().filter(function(x) { return x !== key; });
    if (yes) l.push(key);
    Lampa.Storage.set('lampac_seg_skipped', l.slice(-200));
  }

  // Watching together: nothing goes by itself, it would move everybody.
  function inRoom() {
    try { var w = window.WatchTogether, s = w && w.status && w.status(); return !!(s && s.inRoom); } catch (e) { return false; }
  }

  // Register a "Пропуск сегментов" section in the app Settings (persists automatically via Storage).
  function initSettings() {
    if (!Lampa.SettingsApi) return;
    try {
      Lampa.SettingsApi.addComponent({ component: 'lampac_skip', name: T('Пропуск заставок и титров'),
        icon: '<svg viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.2v11.6l7.6-5.8zM12.6 6.2v11.6l7.6-5.8z"/></svg>' });
      TYPES.forEach(function(t) {
        Lampa.SettingsApi.addParam({
          component: 'lampac_skip',
          param: { name: 'lampac_seg_' + t.key, type: 'select',
            values: { button: T('Показывать кнопку'), auto: T('Пропускать автоматически'), off: T('Не показывать') },
            "default": 'button' },
          field: { name: t.set,
            description: t.key === 'credits' ? T('Что делать с этим сегментом')
              : T('Что делать с этим сегментом. С кнопкой: пропустили один раз, и в следующих сериях он пропускается сам через 5 секунд') }
        });
      });
    } catch (e) {}
  }

  function ensureCss() {
    if (document.getElementById('lampac-introskip-css')) return;
    var s = document.createElement('style');
    s.id = 'lampac-introskip-css';
    s.textContent =
      // Button: above the control panel, compact.
      '.lampac-skip{position:fixed;right:3em;bottom:12em;z-index:9999;pointer-events:auto}' +
      '.lampac-skip__btn{display:inline-block;background:rgba(20,20,20,.8);color:#fff;padding:.5em 1.15em;' +
      'border-radius:.4em;font-size:1.1em;font-weight:500;border:.1em solid rgba(255,255,255,.3);' +
      'box-shadow:0 .15em .7em rgba(0,0,0,.45);transition:.15s;white-space:nowrap}' +
      '.lampac-skip__btn.focus{background:#fff;color:#111;border-color:#fff;transform:scale(1.05)}' +
      '.lampac-skip__btn--count.focus{background:#bbb linear-gradient(#fff,#fff) no-repeat 0 0/0 100%;animation:lampac-skip ' + SKIP_AFTER + 's linear forwards}' +
      '@keyframes lampac-skip{to{background-size:100% 100%}}' +
      // Timeline markers: colored bands overlaid on the progress bar.
      '.lampac-seg{position:absolute;top:0;bottom:0;opacity:.65;pointer-events:none;border-radius:.1em}';
    document.head.appendChild(s);
  }

  // What Lampa plays, not the page's first <video>: the Movixio app's own engine and some TVs' players are no <video> at
  // all (the marks were drawn there and the button never came), and a page may hold one of something else.
  function video() {
    try { return Lampa.PlayerVideo.video() || null; } catch (e) { return null; }
  }

  // Where a segment ends: its own end, else (credits to the end) the video's end; null while that's unknown.
  function segEnd(seg, dur) {
    if (seg.end_sec != null) return seg.end_sec;
    return dur > 0 && isFinite(dur) ? dur : null;
  }

  // Colored segment bands on the player's timeline (what TheIntroDB found). Drawn once per play once the
  // timeline element + video duration are available; kept in OUR own divs so native drawSegments (which
  // .empty()s .player-panel__timeline-segments) can't wipe them.
  function drawMarkers() {
    try {
      if (!segments) return false;
      var tl = document.querySelector('.player-panel__timeline');
      if (!tl) return false;
      var v = video();
      var dur = v && v.duration;
      if (!dur || isNaN(dur)) return false;
      var old = tl.querySelectorAll('.lampac-seg');
      for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
      ensureCss();
      TYPES.forEach(function(t) {
        var seg = segments[t.key];
        if (!seg || mode(t.key) === 'off') return;
        var end = segEnd(seg, dur);
        if (end == null) return;
        var left = Math.max(0, Math.min(100, seg.start_sec / dur * 100));
        var width = Math.max(0.4, Math.min(100 - left, (end - seg.start_sec) / dur * 100));
        var d = document.createElement('div');
        d.className = 'lampac-seg lampac-seg--' + t.key;
        d.style.left = left + '%'; d.style.width = width + '%'; d.style.background = t.color;
        tl.appendChild(d);
      });
      return true;
    } catch (e) { return false; }
  }

  function fetchSegments() {
    try {
      var pd = (Lampa.Player.playdata && Lampa.Player.playdata()) || {};
      var act = (Lampa.Activity.active && Lampa.Activity.active()) || {};
      // what plays first: «Продолжить» starts a title without its page, another one may be open under it
      var page = act.movie || {};
      var card = pd.card && pd.card.id ? pd.card : page;
      var imdb = card.imdb_id || (page.id === card.id && page.imdb_id);
      // TMDB id: Lampa's own cards (tmdb / cub) carry it as `id`; other catalogues have ids of their own
      var tmdb = (!card.source || card.source === 'tmdb' || card.source === 'cub') && /^\d+$/.test(String(card.id || '')) ? card.id : '';
      if (!imdb && !tmdb) { console.log('LAMPAC', 'introdb skip: no imdb_id/tmdb id'); return; }

      // a file with two episodes in it: the bases know it by its own number, as it was on air (movixio-ui, src/pairs.js)
      var season = pd.season || card.season, episode = pd.episode_own || pd.episode || card.episode;
      var serial = !!(card.name || card.original_name || card.number_of_seasons || card.first_air_date || season);

      // Fallback 1: SxxExx in the /ts/ url (url_orig), the raw url, or the title.
      if (!season || !episode) {
        var raw = String(pd.url_orig || pd.url || pd.title || '');
        var src; try { src = decodeURIComponent(raw); } catch (de) { src = raw; } // bare '%' must not abort
        var m = src.match(/S(\d{1,2})\s*[._-]?\s*E(\d{1,3})/i);
        if (m) { season = parseInt(m[1], 10); episode = parseInt(m[2], 10); }
      }
      // Fallback 2: gst transcoding wraps the /ts/ url as base64 in ?linkencode= — decode to recover SxxExx.
      if (!season || !episode) {
        var enc = String(pd.url || '').match(/[?&]linkencode=([^&]+)/);
        if (enc) {
          try {
            var dec = Lampa.Base64 ? Lampa.Base64.decode(decodeURIComponent(enc[1])) : atob(decodeURIComponent(enc[1]));
            var m2 = dec.match(/S(\d{1,2})\s*[._-]?\s*E(\d{1,3})/i);
            if (m2) { season = parseInt(m2[1], 10); episode = parseInt(m2[2], 10); }
          } catch (be) {}
        }
      }
      // Fallback 3: our own title, "Сезон 9 · Серия 2" in any of the languages it is written in.
      if (!season || !episode) {
        var tt = String(pd.title || '');
        var ms = tt.match(/(?:Сезон|Season)\s*(\d{1,2})/i), me = tt.match(/(?:Сери[яю]|Серія|Серыя|Episode)\s*(\d{1,3})/i);
        if (ms && !season) season = parseInt(ms[1], 10);
        if (me && !episode) episode = parseInt(me[1], 10);
      }

      if (serial && (!season || !episode)) { console.log('LAMPAC', 'introdb skip: no season/episode', 'title=' + (pd.title || ''), 'url=' + String(pd.url || '').slice(0, 60)); return; }

      var url = localhost + '/introdb/segments?imdb_id=' + encodeURIComponent(imdb || '') + '&tmdb_id=' + tmdb +
        (serial ? '&season=' + season + '&episode=' + episode : '');
      var myGen = fetchGen;                                // the episode this fetch belongs to
      series = serial ? String(tmdb || imdb) : '';
      var net = new Lampa.Reguest();
      net.timeout = 10000;                                 // the server gives the databases 6.5 s on a first look
      net.silent(url, function(json) {
        if (myGen !== fetchGen) return;                    // a newer episode started -> drop this stale response
        var what = (imdb || 'tmdb' + tmdb) + (serial ? ' S' + season + 'E' + episode : '');
        if (!json) { console.log('LAMPAC', 'introdb', what, 'no response'); return; }

        // The canonical types (intro/recap/credits/preview); an older server called the credits `outro`.
        var one = function(x) {
          if (!x || typeof x.start_sec !== 'number') return null;
          var end = typeof x.end_sec === 'number' ? x.end_sec : null;
          return end != null && end <= x.start_sec ? null : { start_sec: x.start_sec, end_sec: end, source: x.source || '' };
        };
        var norm = {
          intro:   one(json.intro),
          recap:   one(json.recap),
          credits: one(json.credits || json.outro),
          preview: one(json.preview)
        };

        if (norm.intro || norm.recap || norm.credits || norm.preview) {
          segments = norm;
          markersDrawn = false;                            // (re)draw markers once the timeline is ready
          notify();                                        // the new player UI draws them on its own bar
          var show = function(k) { var x = norm[k]; return k + '=' + (x ? x.start_sec + '-' + (x.end_sec == null ? 'end' : x.end_sec) + '(' + x.source + ')' : 'none'); };
          console.log('LAMPAC', 'introdb', what, show('intro'), show('recap'), show('credits'), show('preview'));
        } else {
          console.log('LAMPAC', 'introdb', what, 'no segments');
        }
      }, function() {});
    } catch (e) {}
  }

  // The new player UI (tools/player-ui) draws its own skip pills: then there is no button of ours and no controller
  // switch, only the state through window.lampac_introskip and a 'lampac-introskip' event on every change.
  function externalUi() { return !!window.lampac_player_ui_active; }
  function notify() { try { window.dispatchEvent(new CustomEvent('lampac-introskip')); } catch (e) {} }
  window.lampac_introskip = {
    state: function() {
      if (!visible || !curType) return null;
      var t = TYPES.filter(function(x) { return x.key === curType; })[0];
      // wait: it goes by itself in so many seconds of the video (0: it waits for the viewer)
      return { type: curType, label: t ? t.label : '', start: curSeg ? curSeg.start_sec : 0, end: curSeg ? curSeg.end_sec : 0, wait: count ? SKIP_AFTER : 0 };
    },
    skip: press,
    dismiss: function() { if (visible) dismiss(); },
    // every known segment of this play for the timeline: [{type, name, color, start, end|null}] (end null =
    // to the end of the video, the caller knows its duration); 'off' types are left out
    marks: function() {
      if (!segments) return [];
      var out = [];
      TYPES.forEach(function(t) {
        var seg = segments[t.key];
        if (seg && mode(t.key) !== 'off') out.push({ type: t.key, name: t.name, color: t.color, start: seg.start_sec, end: seg.end_sec });
      });
      return out;
    }
  };

  function showButton(type, seg, t) {
    if (visible) return;
    curType = type.key; curSeg = seg;
    count = mode(type.key) === 'button' && remembered(type.key) && !inRoom() ? { from: t, last: t } : null;
    if (externalUi()) { visible = true; notify(); return; }
    ensureCss();
    wrap = $('<div class="lampac-skip"><div class="lampac-skip__btn selector' + (count ? ' lampac-skip__btn--count' : '') + '">' + type.label + '</div></div>');
    $('body').append(wrap);
    visible = true;

    var cur = Lampa.Controller.enabled();
    lastCtrl = (cur && cur.name && cur.name !== 'lampac_skip') ? cur.name : 'player';

    Lampa.Controller.add('lampac_skip', {
      toggle: function() {
        Lampa.Controller.collectionSet(wrap);
        Lampa.Controller.collectionFocus(false, wrap);
      },
      enter: press,
      back: dismiss,
      // Navigating away must not trap the user — leave and hand control back to the player controls.
      up: leave, down: leave, left: leave, right: leave
    });
    Lampa.Controller.toggle('lampac_skip');

    wrap.find('.lampac-skip__btn').on('hover:enter', press);
  }

  function restoreCtrl() {
    if (externalUi()) return;                         // the new player UI never gave the controller away
    try {
      var target = lastCtrl || 'player';
      if (target === 'player_skip') target = 'player'; // native skip may have ended; its toggle no-ops if inactive
      Lampa.Controller.toggle(target);
    } catch (e) {}
  }

  function hideButton() {
    if (!visible) return;
    visible = false; count = null;
    if (wrap) { wrap.remove(); wrap = null; }
    notify();
  }

  // Not skipped (navigated away): hide + return control, and DON'T re-show this segment's window (else the next
  // timeupdate would re-steal focus and trap the user).
  function leave() {
    doneSeg = curSeg;
    hideButton();
    restoreCtrl();
  }

  // "Watch it": the next episodes' is not skipped by itself any more.
  function dismiss() {
    remember(curType, false);
    leave();
  }

  function press() {
    if (!visible) return;
    remember(curType, true);
    doSkip(curSeg);
  }

  function doSkip(seg) {
    try {
      var v = video();
      var end = v && seg ? segEnd(seg, v.duration) : null;
      // credits to the very end -> the video's end -> Lampa goes on to the next episode
      if (end != null) v.currentTime = seg.end_sec == null ? end : end + 0.3;
    } catch (e) {}
    curSeg = seg;                                        // a player may tell the old second once more
    leave();
  }

  // The active segment at time t, honoring per-type mode (skips 'off' types).
  function activeSeg(t, dur) {
    for (var i = 0; i < TYPES.length; i++) {
      var ty = TYPES[i], seg = segments[ty.key];
      if (!seg || mode(ty.key) === 'off') continue;
      var end = segEnd(seg, dur);
      if (end != null && t >= seg.start_sec && t < (end - 0.5)) return { ty: ty, seg: seg, m: mode(ty.key) };
    }
    return null;
  }

  function onTime() {
    if (!segments) return;
    var v = video();
    if (!v) return;
    if (!markersDrawn) markersDrawn = drawMarkers();
    var t = v.currentTime, a = activeSeg(t, v.duration);
    if (visible && (!a || a.seg !== curSeg)) { hideButton(); restoreCtrl(); }  // over, or another one right after it
    if (doneSeg && (!a || a.seg !== doneSeg)) doneSeg = null;                  // left: it may be offered again
    if (!a || doneSeg) return;
    if (!visible) {
      if (a.m === 'auto' && !autoSkipped[a.ty.key] && !inRoom()) {             // once: who goes back to it gets the button
        autoSkipped[a.ty.key] = true;
        doSkip(a.seg);
        return;
      }
      // Our own button takes the controller: in ANY player state (in the BROWSER the panel is usually visible and has it),
      // only a real MENU (select/modal) blocks it, so we never hijack an open quality/audio menu.
      if (!externalUi()) {
        var cur = Lampa.Controller.enabled(), name = cur && cur.name;
        if (name === 'select' || name === 'modal' || name === 'lampac_skip') return;
      }
      showButton(a.ty, a.seg, t);
    } else if (count) {
      if (Math.abs(t - count.last) > 2) { hideButton(); restoreCtrl(); return; } // moved by hand: it counts anew
      count.last = t;
      if (t - count.from >= SKIP_AFTER) doSkip(a.seg);
    }
  }

  Lampa.Player.listener.follow('start', function() {
    var had = !!segments;
    segments = null; doneSeg = null; series = ''; markersDrawn = false; autoSkipped = {}; fetchGen++;
    if (visible) { hideButton(); restoreCtrl(); }
    else if (had) notify();                            // the old episode's marks leave the bar
    setTimeout(fetchSegments, 600);
  });
  Lampa.Player.listener.follow('destroy', function() {
    var had = !!segments;
    segments = null; doneSeg = null; series = ''; markersDrawn = false; autoSkipped = {}; fetchGen++;
    if (visible) hideButton();
    else if (had) notify();
  });
  if (Lampa.PlayerVideo && Lampa.PlayerVideo.listener)
    Lampa.PlayerVideo.listener.follow('timeupdate', onTime);

  initSettings();
})();
