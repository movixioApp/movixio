(function () {
  'use strict';

  var LAMPAC_VERSION = '1.9.2';
  var REQUEST_TIMEOUT = 10000;
  var BALANCER_TIMEOUT = 60000;

  var Defined = {
    api: 'lampac',
    localhost: '{localhost}/',
    apn: ''
  };

  var balansers_with_search;

  var unic_id = Lampa.Storage.get('lampac_unic_id', '');
  if (!unic_id) {
    unic_id = Lampa.Utils.uid(8).toLowerCase();
    Lampa.Storage.set('lampac_unic_id', unic_id);
  }

  {rch_websoket}

  function escapeHtml(text) {
    return $('<div></div>').text(text == null ? '' : text).html();
  }

  function account(url) {
    url = url + '';
    if (url.indexOf('account_email=') == -1) {
      var email = Lampa.Storage.get('account_email');
      if (email) url = Lampa.Utils.addUrlComponent(url, 'account_email=' + encodeURIComponent(email));
    }
    if (url.indexOf('uid=') == -1) {
      var uid = Lampa.Storage.get('lampac_unic_id', '');
      if (uid) url = Lampa.Utils.addUrlComponent(url, 'uid=' + encodeURIComponent(uid));
    }
    if (url.indexOf('token=') == -1) {
      var token = '{token}';
      if (token != '') url = Lampa.Utils.addUrlComponent(url, 'token={token}');
    }
    if (url.indexOf('nws_id=') == -1) {
      var nws_id = Lampa.Storage.get('lampac_nws_id', '');
      if (nws_id) url = Lampa.Utils.addUrlComponent(url, 'nws_id=' + encodeURIComponent(nws_id));
    }
    return url;
  }

  function addHeaders() {
    var aesgcmkey = Lampa.Storage.get('aesgcmkey', '');
    if (aesgcmkey) return { 'X-Kit-AesGcm': Lampa.Storage.get('aesgcmkey', '') };
    return {};
  }

  function formatEpisodeNumber(episodeNumber) {
    return (episodeNumber < 10 ? '0' : '') + episodeNumber;
  }

  var Network = Lampa.Reguest;

  function addHabit(name) {
    var habits = Lampa.Storage.get('online_balanser_habits', '{}');
    for (var k in habits) {
      habits[k] *= 0.85;
      if (habits[k] < 0.05) delete habits[k];
    }
    habits[name] = (habits[name] || 0) + 1;
    Lampa.Storage.set('online_balanser_habits', habits);
  }

  /** Недостающие imdb_id/kinopoisk_id — в карточку. done вызывается всегда. */
  function externalids(network, movie, done) {
    if (movie.imdb_id && movie.kinopoisk_id) return done();
    var query = [];
    query.push('id=' + encodeURIComponent(movie.id));
    query.push('serial=' + (movie.name ? 1 : 0));
    if (movie.imdb_id) query.push('imdb_id=' + (movie.imdb_id || ''));
    if (movie.kinopoisk_id) query.push('kinopoisk_id=' + (movie.kinopoisk_id || ''));
    network.timeout(REQUEST_TIMEOUT);
    network.silent(
      account(Defined.localhost + 'externalids?' + query.join('&')),
      function (json) {
        for (var name in json) {
          movie[name] = json[name];
        }
        done();
      },
      function () {
        done();
      },
      false,
      {
        headers: addHeaders()
      }
    );
  }

  /** Что источники получают о тайтле. object: {movie, search, clarification, similar} — активность страницы или её подобие. */
  function requestParams(url, object) {
    var query = [];
    var card_source = object.movie.source || 'tmdb'; //Lampa.Storage.field('source')
    query.push('id=' + encodeURIComponent(object.movie.id));

    if (object.movie.imdb_id) query.push('imdb_id=' + (object.movie.imdb_id || ''));
    if (object.movie.kinopoisk_id) query.push('kinopoisk_id=' + (object.movie.kinopoisk_id || ''));
    if (object.movie.tmdb_id) query.push('tmdb_id=' + (object.movie.tmdb_id || ''));

    if (object.movie.keywords && object.movie.keywords.results) {
      for (var i = 0, a = object.movie.keywords.results; i < a.length; i++) {
        if (a[i].name == 'anime') {
          query.push('anime=1');
          break;
        }
      }
    }

    query.push(
      'title=' + encodeURIComponent(object.clarification ? object.search : object.movie.title || object.movie.name)
    );
    query.push('original_title=' + encodeURIComponent(object.movie.original_title || object.movie.original_name));
    query.push('serial=' + (object.movie.name ? 1 : 0));
    query.push('original_language=' + (object.movie.original_language || ''));
    query.push('year=' + ((object.movie.release_date || object.movie.first_air_date || '0000') + '').slice(0, 4));
    query.push('source=' + card_source);
    query.push('clarification=' + (object.clarification ? 1 : 0));
    query.push('similar=' + (object.similar ? true : false));
    query.push(
      'rchtype=' +
      ((window.rch_nws && window.rch_nws[hostkey]
        ? window.rch_nws[hostkey].type
        : window.rch && window.rch[hostkey]
          ? window.rch[hostkey].type
          : '') || '')
    );
    if (Lampa.Storage.get('account_email', ''))
      query.push('cub_id=' + Lampa.Utils.hash(Lampa.Storage.get('account_email', '')));
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + query.join('&');
  }

  function unknownVoice() {
    return window.MxT ? window.MxT.T('Неизвестно') : 'Неизвестно';
  }

  function component(object) {
    // ── state & UI scaffold ──
    var comp = this;
    var network = new Network();
    network.timeout(BALANCER_TIMEOUT);
    // отдельный для long-poll lifeevents: reset()/network.clear() не обрывают опрос,
    // а его таймаут 3с не достаётся запросам к балансеру
    var life_network = new Network();
    var scroll = new Lampa.Scroll({
      mask: true,
      over: true
    });
    var files = new Lampa.Explorer(object);
    var filter = new Lampa.Filter(object);
    var sources = {};
    var last;
    var source;
    var balanser;
    var initialized;
    var balanser_timer_tick = null;
    var images = [];
    var number_of_requests = 0;
    var number_of_requests_timer;
    var life_wait_timer;
    var life_start = 0;
    var life_pending = null; // ещё проверяются (с сервера); null — неизвестно (старый сервер / без life)
    var auto_pick = null;
    var filter_sources = {};
    var filter_translate = {
      season: Lampa.Lang.translate('torrent_serial_season'),
      voice: Lampa.Lang.translate('torrent_parser_voice'),
      source: Lampa.Lang.translate('settings_rest_source')
    };
    var filter_find = {
      season: [],
      voice: []
    };

    function stopBalanserTimer() {
      if (balanser_timer_tick) {
        Lampa.Timer.remove(balanser_timer_tick);
        balanser_timer_tick = null;
      }
    }

    // ── helpers ──
    if (balansers_with_search == undefined) {
      network.timeout(REQUEST_TIMEOUT);
      network.silent(
        account('{localhost}/lite/withsearch'),
        function (json) {
          balansers_with_search = json;
        },
        function () {
          balansers_with_search = [];
        }
      );
    }

    function balanserName(j) {
      var bals = j.balanser;
      var name = j.name.split(' ')[0];
      return (bals || name).toLowerCase();
    }

    // ── автовыбор балансера ──
    // Предпочтения пишутся только при запуске видео (updateBalanser): выбор тайтла + привычка.
    // Привычка — счёт с затуханием, +1 только когда тайтл впервые смотрят на этом балансере,
    // поэтому сериал на 500 серий не накручивает её; хранилище — пара на балансер.
    // балансер точно не придёт: не проверен и сервер не числит его среди проверяемых
    function absent(name) {
      return !sources[name] && life_pending !== null && life_pending.indexOf(name) < 0;
    }

    function filmChoice() {
      return Lampa.Storage.cache('online_last_balanser', 3000, {})[object.movie.id];
    }

    function hasProgress(name) {
      var choice = comp.getChoice(name);
      return Lampa.Arrays.getKeys(choice.episodes_view || {}).length > 0;
    }

    function getHabits() {
      var habits = Lampa.Storage.get('online_balanser_habits', '{}');
      // перенос старого глобального выбора, чтобы любимый балансер не потерялся после обновления
      var legacy = Lampa.Storage.get('online_balanser', '');
      if (legacy && !Lampa.Arrays.getKeys(habits).length) {
        habits[legacy] = 1;
        Lampa.Storage.set('online_balanser_habits', habits);
      }
      return habits;
    }

    // самый привычный из уже проверенных рабочих; при равенстве — порядок сервера (приоритет).
    // Пока не прошла ~1с, ждём (false), если есть более привычный, ещё не проверенный балансер —
    // иначе побеждал бы просто самый быстрый из привычных. null — привычных среди рабочих нет
    function habitPick(final) {
      var habits = getHabits();
      var pick = null,
        score = 0;
      for (var i = 0; i < filter_sources.length; i++) {
        var k = filter_sources[i];
        if (sources[k].show && (habits[k] || 0) > score) {
          score = habits[k];
          pick = k;
        }
      }
      // ждём и когда рабочих привычных ещё нет вовсе (pick == null, score == 0)
      if (final || Date.now() - life_start >= 1000) return pick;
      for (var h in habits) {
        if (habits[h] > score && !sources[h] && !absent(h)) return false;
      }
      return pick;
    }

    // какой балансер запускать; null — ещё ждём. final — проверка закончена (ready/таймаут)
    function autoPick(json, final) {
      // лучший по приоритету известен, когда сервер прислал head (все приоритетнее проверены)
      var best = null;
      if (json.head || final) {
        for (var i = 0; i < filter_sources.length; i++) {
          if (sources[filter_sources[i]].show) {
            best = filter_sources[i];
            break;
          }
        }
      }

      // ручной выбор в фильтре — держим даже нерабочий (покажет свою ошибку)
      var custom = object.lampac_custom_select;
      if (custom) return sources[custom] ? custom : final || absent(custom) ? best : null;

      // автопереключение после «не отвечает» — выбор тайтла не учитываем, иначе вернёмся к нему же
      var auto = object.lampac_auto_select;
      if (auto) {
        if (sources[auto]) return sources[auto].show ? auto : best;
        return final || absent(auto) ? best : null;
      }

      // уже смотрели этот тайтл — продолжаем на том же балансере
      var film = filmChoice();
      if (film) {
        if (sources[film]) return sources[film].show ? film : best;
        // сериал с прогрессом ждём до таймаута проверки (своя озвучка и серии), остальное ~4.5с;
        // если его нет в списке этого тайтла — не ждём вовсе
        var limit = hasProgress(film) ? 10500 : 4500;
        if (!final && !absent(film) && Date.now() - life_start < limit) return null;
        return best;
      }

      var habit = habitPick(final);
      if (habit === false) return null; // ждём более привычного, лучшим по приоритету его не перебиваем
      return habit || best;
    }

    function clarificationSearchAdd(value) {
      var id = Lampa.Utils.hash(
        object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title
      );
      var all = Lampa.Storage.get('clarification_search', '{}');

      all[id] = value;

      Lampa.Storage.set('clarification_search', all);
    }

    function clarificationSearchDelete() {
      var id = Lampa.Utils.hash(
        object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title
      );
      var all = Lampa.Storage.get('clarification_search', '{}');

      delete all[id];

      Lampa.Storage.set('clarification_search', all);
    }

    function clarificationSearchGet() {
      var id = Lampa.Utils.hash(
        object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title
      );
      var all = Lampa.Storage.get('clarification_search', '{}');

      return all[id];
    }

    // ── init & filter ──
    this.initialize = function () {
      var _this = this;
      this.loading(true);
      filter.onSearch = function (value) {
        clarificationSearchAdd(value);

        Lampa.Activity.replace({
          search: value,
          clarification: true,
          similar: true
        });
      };
      filter.onBack = function () {
        _this.start();
      };
      filter
        .render()
        .find('.selector')
        .on('hover:enter', function () {
          stopBalanserTimer();
        });
      filter.render().find('.filter--search').appendTo(filter.render().find('.torrent-filter'));
      filter.onSelect = function (type, a, b) {
        if (type == 'filter') {
          if (a.reset) {
            clarificationSearchDelete();

            _this.replaceChoice({
              season: 0,
              voice: 0,
              voice_url: '',
              voice_name: ''
            });
            setTimeout(function () {
              Lampa.Select.close();
              Lampa.Activity.replace({
                clarification: 0,
                similar: 0
              });
            }, 10);
          } else {
            var url = filter_find[a.stype][b.index].url;
            var choice = _this.getChoice();
            if (a.stype == 'voice') {
              choice.voice_name = filter_find.voice[b.index].title;
              choice.voice_url = url;
            }
            choice[a.stype] = b.index;
            _this.saveChoice(choice);
            _this.reset();
            _this.request(url);
            setTimeout(Lampa.Select.close, 10);
          }
        } else if (type == 'sort') {
          Lampa.Select.close();
          object.lampac_custom_select = a.source;
          _this.changeBalanser(a.source);
        }
      };
      if (filter.addButtonBack) filter.addButtonBack();
      filter.render().find('.filter--sort span').text(Lampa.Lang.translate('lampac_balanser'));
      scroll.body().addClass('torrent-list');
      files.appendFiles(scroll.render());
      files.appendHead(filter.render());
      scroll.minus(files.render().find('.explorer__files-head'));
      scroll.body().append(Lampa.Template.get('lampac_content_loading'));
      Lampa.Controller.enable('content');
      this.loading(false);
      if (object.balanser) {
        files.render().find('.filter--search').remove();
        sources = {};
        sources[object.balanser] = { name: object.balanser };
        balanser = object.balanser;
        filter_sources = [];

        network.timeout(BALANCER_TIMEOUT);
        return network['native'](
          account(object.url.replace('rjson=', 'nojson=')),
          this.parse.bind(this),
          function () {
            files.render().find('.torrent-filter').remove();
            _this.empty();
          },
          false,
          {
            dataType: 'text',
            headers: addHeaders()
          }
        );
      }
      this.externalids()
        .then(function () {
          return _this.createSource();
        })
        .then(function (json) {
          if (
            !balansers_with_search.find(function (b) {
              return balanser.slice(0, b.length) == b;
            })
          ) {
            filter.render().find('.filter--search').addClass('hide');
          }
          _this.search();
        })
      ['catch'](function (e) {
        _this.noConnectToServer(e);
      });
    };
    // ── RCH & external IDs ──
    this.rch = function (json, noreset) {
      var _this2 = this;
      rchRun(json, function () {
        if (!noreset) _this2.find();
        else noreset();
      });
    };
    this.externalids = function () {
      return new Promise(function (resolve) {
        externalids(network, object.movie, resolve);
      });
    };
    // ── balanser ──
    // вызывается только при запуске видео
    this.updateBalanser = function (balanser_name) {
      var last_select_balanser = Lampa.Storage.cache('online_last_balanser', 3000, {});
      if (last_select_balanser[object.movie.id] !== balanser_name) addHabit(balanser_name);
      last_select_balanser[object.movie.id] = balanser_name;
      Lampa.Storage.set('online_last_balanser', last_select_balanser);
    };
    // смена в рамках этой карточки: в предпочтения не пишем, выбор переживает Activity.replace через object
    this.changeBalanser = function (balanser_name, auto) {
      if (auto) {
        object.lampac_auto_select = balanser_name;
        delete object.lampac_custom_select;
      } else delete object.lampac_auto_select;
      var to = this.getChoice(balanser_name);
      var from = this.getChoice();
      if (from.voice_name) to.voice_name = from.voice_name;
      this.saveChoice(to, balanser_name);
      Lampa.Activity.replace();
    };
    this.requestParams = function (url) {
      return requestParams(url, object);
    };
    // ── source & life events ──
    this.startSource = function (json) {
      return new Promise(function (resolve, reject) {
        json.forEach(function (j) {
          var name = balanserName(j);
          sources[name] = {
            url: j.url,
            name: j.name,
            show: typeof j.show == 'undefined' ? true : j.show
          };
        });
        filter_sources = Lampa.Arrays.getKeys(sources);
        if (filter_sources.length) {
          // lifeSource уже выбрал (auto_pick); без life — список полный, решаем сразу
          balanser = auto_pick || autoPick({ head: true }, true);
          if (!sources[balanser]) balanser = filter_sources[0];
          source = sources[balanser].url;
          Lampa.Storage.set('active_balanser', balanser);
          resolve(json);
        } else {
          reject();
        }
      });
    };
    this.lifeSource = function () {
      var _this3 = this;
      return new Promise(function (resolve, reject) {
        var url = _this3.requestParams(Defined.localhost + 'lifeevents?memkey=' + (_this3.memkey || ''));
        var red = false;
        var seen = 0;
        // сервер держит lifeevents до 1.5с (long-poll), поэтому лимит по времени, а не по числу запросов
        life_start = Date.now();
        var life_expired = function life_expired() {
          return Date.now() - life_start > 15000;
        };
        var fin = function fin(call) {
          var started = Date.now();
          life_network.timeout(3000);
          life_network.silent(
            account(url + '&seen=' + seen),
            function (json) {
              if (json.accsdb) return reject(json);
              life_pending = json.pending || null;
              var news = json.online.length > seen;
              seen = json.online.length;
              filter_sources = [];
              sources = {};
              json.online.forEach(function (j) {
                var name = balanserName(j);
                sources[name] = {
                  url: j.url,
                  name: j.name,
                  show: typeof j.show == 'undefined' ? true : j.show
                };
              });
              filter_sources = Lampa.Arrays.getKeys(sources);
              filter.set(
                'sort',
                filter_sources.map(function (e) {
                  return {
                    title: sources[e].name,
                    source: e,
                    selected: e == balanser,
                    ghost: !sources[e].show
                  };
                })
              );
              // до старта показываем, кого ждём, вместо undefined
              var waiting = object.lampac_custom_select || object.lampac_auto_select || filmChoice();
              if (waiting && absent(waiting)) waiting = null;
              filter.chosen('sort', [
                sources[balanser] ? sources[balanser].name : waiting ? waiting + ' …' : ''
              ]);
              var final = life_expired() || json.ready;
              if (final) filter.render().find('.lampac-balanser-loader').remove();
              if (!red) {
                var pick = autoPick(json, final);
                if (pick) {
                  red = true;
                  auto_pick = pick;
                  resolve(
                    json.online.filter(function (c) {
                      return c.show;
                    })
                  );
                } else if (final) {
                  return reject();
                }
              }
              if (!final) {
                // сервер держит запрос (long-poll); если ответил сразу без новостей — не долбим его чаще раза в секунду.
                // 500мс, а не меньше: WAF 10 rps на IP общий для lifeevents/externalids и для всех устройств за NAT
                life_wait_timer = setTimeout(fin, news || Date.now() - started >= 1000 ? 500 : 1000);
              }
            },
            function () {
              if (life_expired()) {
                reject();
              } else {
                life_wait_timer = setTimeout(fin, 1000);
              }
            },
            false,
            {
              headers: addHeaders()
            }
          );
        };
        fin();
      });
    };
    this.createSource = function () {
      var _this4 = this;
      return new Promise(function (resolve, reject) {
        var url = _this4.requestParams(Defined.localhost + 'lite/events?life=true');
        network.silent(
          account(url),
          function (json) {
            if (json.accsdb) return reject(json);
            if (json.life) {
              _this4.memkey = json.memkey;
              if (json.title) {
                if (object.movie.name) object.movie.name = json.title;
                if (object.movie.title) object.movie.title = json.title;
              }
              filter
                .render()
                .find('.filter--sort')
                .append(
                  '<span class="lampac-balanser-loader" style="width: 1.2em; height: 1.2em; margin-top: 0; background: url(./img/loader.svg) no-repeat 50% 50%; background-size: contain; margin-left: 0.5em"></span>'
                );
              _this4.lifeSource().then(_this4.startSource).then(resolve)['catch'](reject);
            } else {
              _this4.startSource(json).then(resolve)['catch'](reject);
            }
          },
          reject,
          false,
          {
            headers: addHeaders()
          }
        );
      });
    };
    /**
     * Подготовка
     */
    this.create = function () {
      return this.render();
    };
    // ── search & request ──
    /**
     * Начать поиск
     */
    this.search = function () {
      //this.loading(true)
      this.filter(
        {
          source: filter_sources
        },
        this.getChoice()
      );
      this.find();
    };
    this.find = function () {
      this.request(this.requestParams(source));
    };
    this.request = function (url) {
      number_of_requests++;
      if (number_of_requests < 10) {
        // общий network: externalids/withsearch/субтитры ставят ему REQUEST_TIMEOUT (10с) — балансеру нужен свой
        network.timeout(BALANCER_TIMEOUT);
        network['native'](account(url), this.parse.bind(this), this.doesNotAnswer.bind(this), false, {
          dataType: 'text',
          headers: addHeaders()
        });
        clearTimeout(number_of_requests_timer);
        number_of_requests_timer = setTimeout(function () {
          number_of_requests = 0;
        }, 4000);
      } else this.empty();
    };
    this.parseJsonDate = function (str, name) {
      try {
        var html = $('<div>' + str + '</div>');
        var elems = [];
        html.find(name).each(function () {
          var item = $(this);
          var data = JSON.parse(item.attr('data-json'));
          var season = item.attr('s');
          var episode = item.attr('e');
          var text = item.text();
          if (!object.movie.name) {
            if (text.match(/\d+p/i)) {
              if (!data.quality) {
                data.quality = {};
                data.quality[text] = data.url;
              }
              text = object.movie.title;
            }
            if (text == 'По умолчанию') {
              text = object.movie.title;
            }
          }
          if (episode) data.episode = parseInt(episode);
          if (season) data.season = parseInt(season);
          if (text) data.text = text;
          data.active = item.hasClass('active');
          elems.push(data);
        });
        return elems;
      } catch (e) {
        return [];
      }
    };
    // ── play / quality ──
    this.getFileUrl = function (file, call, waiting_rch, silent) {
      var _this = this;
      // silent: no full-screen loader (downloads resolve links of a whole season in the background)
      var loading = {
        start: function (back) {
          if (!silent) Lampa.Loading.start(back);
        },
        stop: function () {
          if (!silent) Lampa.Loading.stop();
        }
      };

      if (Lampa.Storage.field('player') !== 'inner' && file.stream && Lampa.Platform.is('apple')) {
        var newfile = Lampa.Arrays.clone(file);
        newfile.method = 'play';
        newfile.url = file.stream;
        call(newfile, {});
      } else if (file.method == 'play') call(file, {});
      else {
        loading.start(function () {
          loading.stop();
          Lampa.Controller.toggle('content');
          network.clear();
        });
        network.timeout(BALANCER_TIMEOUT);
        network['native'](
          account(file.url),
          function (json) {
            if (json.rch) {
              if (waiting_rch) {
                waiting_rch = false;
                loading.stop();
                call(false, {});
              } else {
                _this.rch(json, function () {
                  loading.stop();

                  _this.getFileUrl(file, call, true, silent);
                });
              }
            } else {
              loading.stop();
              call(json, json);
            }
          },
          function () {
            loading.stop();
            call(false, {});
          },
          false,
          {
            headers: addHeaders()
          }
        );
      }
    };
    this.toPlayElement = function (file) {
      var play = {
        title: file.title,
        url: file.url,
        quality: file.qualitys,
        timeline: file.timeline,
        subtitles: file.subtitles,
        segments: file.segments,
        callback: file.mark,
        season: file.season,
        episode: file.episode,
        voice_name: file.voice_name,
        thumbnail: file.thumbnail
      };
      return play;
    };
    this.orUrlReserve = function (data) {
      if (data.url && typeof data.url == 'string' && data.url.indexOf(' or ') !== -1) {
        var urls = data.url.split(' or ');
        data.url = urls[0];
        data.url_reserve = urls[1];
      }
    };
    this.setDefaultQuality = function (data) {
      if (Lampa.Arrays.getKeys(data.quality).length) {
        for (var q in data.quality) {
          if (parseInt(q) == Lampa.Storage.field('video_quality_default')) {
            data.url = data.quality[q];
            this.orUrlReserve(data);
          }
          if (data.quality[q].indexOf(' or ') !== -1) data.quality[q] = data.quality[q].split(' or ')[0];
        }
      }
    };
    this.display = function (videos) {
      var _this5 = this;
      // Lampa.Listener 'lampac_online': {type: 'episode', item, html} for every row, {type: 'list'} once the list
      // is drawn. resolve(item, call) gets an item's stream ({url, quality, ...}) without the full-screen loader.
      var listEvent = function (type, extra) {
        var choice = _this5.getChoice();
        var data = {
          type: type,
          movie: object.movie,
          balanser: balanser,
          balanser_name: sources[balanser] ? sources[balanser].name : balanser,
          voice: choice.voice_name || '',
          items: videos,
          body: scroll.render(),
          account: account,
          headers: addHeaders(),
          resolve: function (item, call) {
            _this5.getFileUrl(
              item,
              function (json, json_call) {
                call(json && json.url ? json : false, json_call || {});
              },
              true,
              true
            );
          }
        };
        for (var k in extra) data[k] = extra[k];
        Lampa.Listener.send('lampac_online', data);
      };
      if (videos.length > 1 && videos.every(function (video) {
        return video.season > 0 && video.episode > 0;
      })) {
        videos = videos.slice().sort(function (a, b) {
          return a.season - b.season || a.episode - b.episode;
        });
      }
      // строки такими, какими их прислал источник: draw дополняет их под страницу
      var rows = videos.map(function (v) {
        return Lampa.Arrays.clone(v);
      });
      var pageOf = function (item) {
        var i = videos.indexOf(item);
        return function (data) {
          var choice = _this5.getChoice();
          var voices = choice.voice_name ? filter_find.voice : [];
          return pageVideo({ source: balanser, name: sources[balanser] ? sources[balanser].name : balanser, url: source }, object, rows, i, voices, choice.voice_name, data);
        };
      };
      this.draw(videos, {
        onEnter: function onEnter(item, html) {
          _this5.getFileUrl(
            item,
            function (json, json_call) {
              if (json && json.url) {
                var playlist = [];
                var first = _this5.toPlayElement(item);
                first.url = json.url;
                first.headers = json_call.headers || json.headers;
                first.quality = json_call.quality || item.qualitys;
                first.segments = json_call.segments || item.segments;
                first.hls_manifest_timeout = json_call.hls_manifest_timeout || json.hls_manifest_timeout;
                first.subtitles = json.subtitles;
                first.subtitles_call = json_call.subtitles_call || json.subtitles_call;
                first.mx_page = pageOf(item);
                if (json.vast && json.vast.url) {
                  first.vast_url = json.vast.url;
                  first.vast_msg = json.vast.msg;
                  first.vast_region = json.vast.region;
                  first.vast_platform = json.vast.platform;
                  first.vast_screen = json.vast.screen;
                }
                _this5.orUrlReserve(first);
                _this5.setDefaultQuality(first);
                if (item.season) {
                  videos.forEach(function (elem) {
                    var cell = _this5.toPlayElement(elem);
                    cell.mx_page = pageOf(elem);
                    if (elem == item) cell.url = json.url;
                    else {
                      if (elem.method == 'call') {
                        if (Lampa.Storage.field('player') !== 'inner') {
                          cell.url = elem.stream;
                          delete cell.quality;
                        } else {
                          cell.url = function (call) {
                            _this5.getFileUrl(elem, function (stream, stream_json) {
                              if (!stream.url) {
                                // с пустым адресом плеер грузится вечно; ссылка остаётся функцией — серию можно включить снова
                                Lampa.Noty.show(Lampa.Lang.translate('lampac_nolink'));
                                return Lampa.Player.close();
                              }
                              var subs = stream_json.subtitles_call || stream.subtitles_call;
                              cell.url = stream.url;
                              cell.headers = stream_json.headers || stream.headers;
                              cell.quality = stream_json.quality || elem.qualitys;
                              cell.segments = stream_json.segments || elem.segments;
                              cell.hls_manifest_timeout = stream_json.hls_manifest_timeout || stream.hls_manifest_timeout;
                              cell.subtitles = stream.subtitles;
                              _this5.orUrlReserve(cell);
                              _this5.setDefaultQuality(cell);
                              elem.mark();
                              call();
                              if (subs) _this5.loadSubtitles(subs);
                            });
                          };
                        }
                      } else {
                        cell.url = elem.url;
                      }
                    }
                    _this5.orUrlReserve(cell);
                    _this5.setDefaultQuality(cell);
                    playlist.push(cell);
                  }); //Lampa.Player.playlist(playlist)
                } else {
                  playlist.push(first);
                }
                if (playlist.length > 1) first.playlist = playlist;
                if (first.url) {
                  var element = first;
                  element.isonline = true;
                  {player-inner}
                  Lampa.Player.play(element);
                  Lampa.Player.playlist(playlist);
                  if (element.subtitles_call) _this5.loadSubtitles(element.subtitles_call);
                  item.mark();
                  _this5.updateBalanser(balanser);
                } else {
                  Lampa.Noty.show(Lampa.Lang.translate('lampac_nolink'));
                }
              } else Lampa.Noty.show(Lampa.Lang.translate('lampac_nolink'));
            },
            true
          );
        },
        onContextMenu: function onContextMenu(item, html, data, call) {
          _this5.getFileUrl(
            item,
            function (stream) {
              call({
                file: stream.url,
                quality: item.qualitys
              });
            },
            true
          );
        },
        onRender: function onRender(item, html) {
          listEvent('episode', { item: item, html: html });
        },
        onDrawn: function onDrawn() {
          listEvent('list', {});
        }
      });
      this.filter(
        {
          season: filter_find.season.map(function (s) {
            return s.title;
          }),
          voice: filter_find.voice.map(function (b) {
            return b.title;
          })
        },
        this.getChoice()
      );
    };
    this.loadSubtitles = function (link) {
      network.timeout(REQUEST_TIMEOUT);
      network.silent(
        account(link),
        function (subs) {
          Lampa.Player.subtitles(subs);
        },
        function () { },
        false,
        {
          headers: addHeaders()
        }
      );
    };
    // ── parse response ──
    this.parse = function (str) {
      var json = Lampa.Arrays.decodeJson(str, {});
      if (Lampa.Arrays.isObject(str) && str.rch) json = str;
      if (json.rch) return this.rch(json);
      try {
        var items = this.parseJsonDate(str, '.videos__item');
        var buttons = this.parseJsonDate(str, '.videos__button');
        if (items.length == 1 && items[0].method == 'link' && !items[0].similar) {
          filter_find.season = items.map(function (s) {
            return {
              title: s.text,
              url: s.url
            };
          });
          this.replaceChoice({
            season: 0
          });
          this.request(items[0].url);
        } else {
          this.activity.loader(false);
          var videos = items.filter(function (v) {
            return v.method == 'play' || v.method == 'call';
          });
          var similar = items.filter(function (v) {
            return v.similar;
          });
          if (videos.length) {
            if (buttons.length) {
              filter_find.voice = buttons.map(function (b) {
                return {
                  title: b.text,
                  url: b.url
                };
              });
              var select_voice_url = this.getChoice(balanser).voice_url;
              var select_voice_name = this.getChoice(balanser).voice_name;
              var find_voice_url = buttons.find(function (v) {
                return v.url == select_voice_url;
              });
              var find_voice_name = buttons.find(function (v) {
                return v.text == select_voice_name;
              });
              var find_voice_active = buttons.find(function (v) {
                return v.active;
              }); ////console.log('b',buttons)
              ////console.log('u',find_voice_url)
              ////console.log('n',find_voice_name)
              ////console.log('a',find_voice_active)
              if (find_voice_url && !find_voice_url.active) {
                //console.log('Lampac', 'go to voice', find_voice_url);
                this.replaceChoice({
                  voice: buttons.indexOf(find_voice_url),
                  voice_name: find_voice_url.text
                });
                this.request(find_voice_url.url);
              } else if (find_voice_name && !find_voice_name.active) {
                //console.log('Lampac', 'go to voice', find_voice_name);
                this.replaceChoice({
                  voice: buttons.indexOf(find_voice_name),
                  voice_name: find_voice_name.text
                });
                this.request(find_voice_name.url);
              } else {
                if (find_voice_active) {
                  this.replaceChoice({
                    voice: buttons.indexOf(find_voice_active),
                    voice_name: find_voice_active.text
                  });
                }
                this.display(videos);
              }
            } else {
              this.replaceChoice({
                voice: 0,
                voice_url: '',
                voice_name: ''
              });
              this.display(videos);
            }
          } else if (items.length) {
            if (similar.length) {
              this.similars(similar);
              this.activity.loader(false);
            } else {
              //this.activity.loader(true)
              filter_find.season = items.map(function (s) {
                return {
                  title: s.text,
                  url: s.url
                };
              });
              var select_season = this.getChoice(balanser).season;
              var season = filter_find.season[select_season];
              if (!season) season = filter_find.season[0];
              //console.log('Lampac', 'go to season', season);
              this.request(season.url);
            }
          } else {
            this.doesNotAnswer(json);
          }
        }
      } catch (e) {
        //console.log('Lampac', 'error', e.stack);
        this.doesNotAnswer(e);
      }
    };
    this.similars = function (json) {
      var _this6 = this;
      scroll.clear();
      json.forEach(function (elem) {
        elem.title = elem.text;
        elem.info = '';
        var info = [];
        var year = (
          (elem.start_date || elem.year || object.movie.release_date || object.movie.first_air_date || '') + ''
        ).slice(0, 4);
        if (year) info.push(escapeHtml(year));
        if (elem.details) info.push(escapeHtml(elem.details));
        var name = elem.title || elem.text;
        elem.title = name;
        elem.time = elem.time || '';
        elem.info = info.join('<span class="online-prestige-split">●</span>');
        var item = Lampa.Template.get('lampac_prestige_folder', {
          title: escapeHtml(name),
          time: elem.time,
          info: elem.info
        });
        if (elem.img) {
          var image = $('<img style="height: 7em; width: 7em; border-radius: 0.3em;"/>');
          item.find('.online-prestige__folder').empty().append(image);

          if (elem.img !== undefined) {
            if (elem.img.charAt(0) === '/') elem.img = Defined.localhost + elem.img.substring(1);
            if (elem.img.indexOf('/proxyimg') !== -1) elem.img = account(elem.img);
          }

          Lampa.Utils.imgLoad(image, elem.img);
        }
        item
          .on('hover:enter', function () {
            _this6.reset();
            _this6.request(elem.url);
          })
          .on('hover:focus', function (e) {
            last = e.target;
            scroll.update($(e.target), true);
          });
        scroll.append(item);
      });
      this.filter(
        {
          season: filter_find.season.map(function (s) {
            return s.title;
          }),
          voice: filter_find.voice.map(function (b) {
            return b.title;
          })
        },
        this.getChoice()
      );
      Lampa.Controller.enable('content');
    };
    // ── choice & storage ──
    this.getChoice = function (for_balanser) {
      var data = Lampa.Storage.cache('online_choice_' + (for_balanser || balanser), 3000, {});
      var save = data[object.movie.id] || {};
      Lampa.Arrays.extend(save, {
        season: 0,
        voice: 0,
        voice_name: '',
        voice_id: 0,
        episodes_view: {},
        movie_view: ''
      });
      return save;
    };
    this.saveChoice = function (choice, for_balanser) {
      var data = Lampa.Storage.cache('online_choice_' + (for_balanser || balanser), 3000, {});
      data[object.movie.id] = choice;
      Lampa.Storage.set('online_choice_' + (for_balanser || balanser), data);
    };
    this.replaceChoice = function (choice, for_balanser) {
      var to = this.getChoice(for_balanser);
      Lampa.Arrays.extend(to, choice, true);
      this.saveChoice(to, for_balanser);
    };
    this.clearImages = function () {
      images.forEach(function (img) {
        img.onerror = function () { };
        img.onload = function () { };
        img.src = '';
      });
      images = [];
    };
    /**
     * Очистить список файлов
     */
    this.reset = function () {
      last = false;
      stopBalanserTimer();
      network.clear();
      this.clearImages();
      scroll.render().find('.empty').remove();
      scroll.clear();
      scroll.reset();
      scroll.body().append(Lampa.Template.get('lampac_content_loading'));
    };
    /**
     * Загрузка
     */
    this.loading = function (status) {
      if (status) this.activity.loader(true);
      else {
        this.activity.loader(false);
        this.activity.toggle();
      }
    };
    // ── UI: filter, draw, errors ──
    /**
     * Построить фильтр
     */
    this.filter = function (filter_items, choice) {
      var _this7 = this;
      var select = [];
      var add = function add(type, title) {
        var need = _this7.getChoice();
        var items = filter_items[type];
        var subitems = [];
        var value = need[type];
        items.forEach(function (name, i) {
          subitems.push({
            title: name,
            selected: value == i,
            index: i
          });
        });
        select.push({
          title: title,
          subtitle: items[value],
          items: subitems,
          stype: type
        });
      };
      filter_items.source = filter_sources;
      select.push({
        title: Lampa.Lang.translate('torrent_parser_reset'),
        reset: true
      });
      this.saveChoice(choice);
      if (filter_items.voice && filter_items.voice.length) add('voice', Lampa.Lang.translate('torrent_parser_voice'));
      if (filter_items.season && filter_items.season.length)
        add('season', Lampa.Lang.translate('torrent_serial_season'));
      filter.set('filter', select);
      filter.set(
        'sort',
        filter_sources.map(function (e) {
          return {
            title: sources[e].name,
            source: e,
            selected: e == balanser,
            ghost: !sources[e].show
          };
        })
      );
      this.selected(filter_items);
    };
    /**
     * Показать что выбрано в фильтре
     */
    this.selected = function (filter_items) {
      var need = this.getChoice(),
        select = [];
      for (var i in need) {
        if (filter_items[i] && filter_items[i].length) {
          if (i == 'voice') {
            select.push(filter_translate[i] + ': ' + filter_items[i][need[i]]);
          } else if (i !== 'source') {
            if (filter_items.season.length >= 1) {
              select.push(filter_translate.season + ': ' + filter_items[i][need[i]]);
            }
          }
        }
      }
      filter.chosen('filter', select);
      filter.chosen('sort', [sources[balanser].name]);
    };
    this.getEpisodes = function (season, call) {
      var episodes = [];
      var tmdb_id = object.movie.id;
      if (['cub', 'tmdb'].indexOf(object.movie.source || 'tmdb') == -1) tmdb_id = object.movie.tmdb_id;
      if (typeof tmdb_id == 'number' && object.movie.name) {
        Lampa.Api.sources.tmdb.get(
          'tv/' + tmdb_id + '/season/' + season,
          {},
          function (data) {
            episodes = data.episodes || [];

            call(episodes);
          },
          function () {
            call(episodes);
          }
        );
      } else call(episodes);
    };
    this.watched = function (set) {
      var file_id = Lampa.Utils.hash(
        object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title
      );
      var watched = Lampa.Storage.cache('online_watched_last', 5000, {});
      if (set) {
        if (!watched[file_id]) watched[file_id] = {};
        Lampa.Arrays.extend(watched[file_id], set, true);
        Lampa.Storage.set('online_watched_last', watched);
        this.updateWatched();
      } else {
        return watched[file_id];
      }
    };
    this.updateWatched = function () {
      var watched = this.watched();
      var body = scroll.body().find('.online-prestige-watched .online-prestige-watched__body').empty();
      if (watched) {
        var line = [];
        if (watched.balanser_name) line.push(watched.balanser_name);
        if (watched.voice_name) line.push(watched.voice_name);
        if (watched.season) line.push(Lampa.Lang.translate('torrent_serial_season') + ' ' + watched.season);
        if (watched.episode) line.push(Lampa.Lang.translate('torrent_serial_episode') + ' ' + watched.episode);
        line.forEach(function (n) {
          body.append('<span>' + escapeHtml(n) + '</span>');
        });
      } else body.append('<span>' + Lampa.Lang.translate('lampac_no_watch_history') + '</span>');
    };
    /**
     * Отрисовка файлов
     */
    this.draw = function (items) {
      var _this8 = this;
      var params = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : {};
      if (!items.length) return this.empty();
      scroll.clear();
      if (!object.balanser) scroll.append(Lampa.Template.get('lampac_prestige_watched', {}));
      this.updateWatched();
      this.getEpisodes(items[0].season, function (episodes) {
        var viewed = Lampa.Storage.cache('online_view', 5000, []);
        var serial = object.movie.name ? true : false;
        var choice = _this8.getChoice();
        var fully = window.innerWidth > 480;
        var scroll_to_element = false;
        var scroll_to_mark = false;
        items.forEach(function (element, index) {
          var episode =
            serial && episodes.length && !params.similars
              ? episodes.find(function (e) {
                return e.episode_number == element.episode;
              })
              : false;
          var episode_num = element.episode || index + 1;
          var episode_last = choice.episodes_view[element.season];
          var voice_name =
            choice.voice_name ||
            (filter_find.voice[0] ? filter_find.voice[0].title : false) ||
            element.voice_name ||
            (serial ? unknownVoice() : element.text) ||
            unknownVoice();
          if (element.quality) {
            element.qualitys = element.quality;
            element.quality = Lampa.Arrays.getKeys(element.quality)[0];
          }
          Lampa.Arrays.extend(element, {
            voice_name: voice_name,
            info: voice_name.length > 60 ? voice_name.substr(0, 60) + '...' : voice_name,
            quality: '',
            time: Lampa.Utils.secondsToTime((episode ? episode.runtime : object.movie.runtime) * 60, true)
          });
          var hash_timeline = Lampa.Utils.hash(
            element.season
              ? [element.season, element.season > 10 ? ':' : '', element.episode, object.movie.original_title].join('')
              : object.movie.original_title
          );
          var hash_behold = Lampa.Utils.hash(
            element.season
              ? [
                element.season,
                element.season > 10 ? ':' : '',
                element.episode,
                object.movie.original_title,
                element.voice_name
              ].join('')
              : object.movie.original_title + (element.translate || element.voice_name)
          );
          var data = {
            hash_timeline: hash_timeline,
            hash_behold: hash_behold
          };
          var info = [];
          if (element.season) {
            element.translate_episode_end = _this8.getLastEpisode(items);
            element.translate_voice = element.voice_name;
          }
          if (element.text && !episode) element.title = element.text;
          element.timeline = Lampa.Timeline.view(hash_timeline, Lampa.Timeline.link ? Lampa.Timeline.link(object.movie, element.season, element.episode) : null);
          if (episode) {
            element.title = episode.name;
            if (element.info.length < 30 && episode.vote_average)
              info.push(
                Lampa.Template.get(
                  'lampac_prestige_rate',
                  {
                    rate: parseFloat(episode.vote_average + '').toFixed(1)
                  },
                  true
                )
              );
            if (episode.air_date && fully) info.push(escapeHtml(Lampa.Utils.parseTime(episode.air_date).full));
          } else if (object.movie.release_date && fully) {
            info.push(escapeHtml(Lampa.Utils.parseTime(object.movie.release_date).full));
          }
          var tagline = !serial && element.info.length < 30 ? object.movie.tagline : '';
          var dot = '<span class="online-prestige-split">●</span>';
          if (element.info) info.push(escapeHtml(element.info));
          if (info.length)
            element.info = info
              .map(function (i) {
                return '<span>' + i + '</span>';
              })
              .join(dot);
          // the last one and the first to give way: where there is little room the date and the voice stay whole
          if (tagline)
            element.info += '<span class="online-prestige__tagline">' + (info.length ? dot : '') + escapeHtml(tagline) + '</span>';
          var html = Lampa.Template.get('lampac_prestige_full', {
            title: escapeHtml(element.title),
            time: element.time,
            info: element.info,
            quality: escapeHtml(element.quality)
          });
          var loader = html.find('.online-prestige__loader');
          var image = html.find('.online-prestige__img');
          if (object.balanser) image.hide();
          if (!serial) {
            if (choice.movie_view == hash_behold) scroll_to_element = html;
          } else if (typeof episode_last !== 'undefined' && episode_last == episode_num) {
            scroll_to_element = html;
          }
          if (serial && !episode) {
            image.append(
              '<div class="online-prestige__episode-number">' +
              formatEpisodeNumber(element.episode || index + 1) +
              '</div>'
            );
            loader.remove();
          } else if (!serial && object.movie.backdrop_path == 'undefined') loader.remove();
          else {
            var img = html.find('img')[0];
            img.onerror = function () {
              img.src = './img/img_broken.svg';
            };
            img.onload = function () {
              image.addClass('online-prestige__img--loaded');
              loader.remove();
              if (serial)
                image.append(
                  '<div class="online-prestige__episode-number">' +
                  formatEpisodeNumber(element.episode || index + 1) +
                  '</div>'
                );
            };
            img.src = Lampa.TMDB.image('t/p/w300' + (episode ? episode.still_path : object.movie.backdrop_path));
            images.push(img);
            element.thumbnail = img.src;
          }
          html.find('.online-prestige__timeline').append(Lampa.Timeline.render(element.timeline));
          if (viewed.indexOf(hash_behold) !== -1) {
            scroll_to_mark = html;
            html
              .find('.online-prestige__img')
              .append('<div class="online-prestige__viewed">' + Lampa.Template.get('icon_viewed', {}, true) + '</div>');
          }
          element.mark = function () {
            viewed = Lampa.Storage.cache('online_view', 5000, []);
            if (viewed.indexOf(hash_behold) == -1) {
              viewed.push(hash_behold);
              Lampa.Storage.set('online_view', viewed);
              if (html.find('.online-prestige__viewed').length == 0) {
                html
                  .find('.online-prestige__img')
                  .append(
                    '<div class="online-prestige__viewed">' + Lampa.Template.get('icon_viewed', {}, true) + '</div>'
                  );
              }
            }
            choice = _this8.getChoice();
            if (!serial) {
              choice.movie_view = hash_behold;
            } else {
              choice.episodes_view[element.season] = episode_num;
            }
            _this8.saveChoice(choice);
            var voice_name_text = choice.voice_name || element.voice_name || element.title;
            if (voice_name_text.length > 30) voice_name_text = voice_name_text.slice(0, 30) + '...';
            _this8.watched({
              balanser: balanser,
              balanser_name: Lampa.Utils.capitalizeFirstLetter(
                sources[balanser] ? sources[balanser].name.split(' ')[0] : balanser
              ),
              voice_id: choice.voice_id,
              voice_name: voice_name_text,
              episode: element.episode,
              season: element.season
            });
          };
          element.unmark = function () {
            viewed = Lampa.Storage.cache('online_view', 5000, []);
            if (viewed.indexOf(hash_behold) !== -1) {
              Lampa.Arrays.remove(viewed, hash_behold);
              Lampa.Storage.set('online_view', viewed);
              Lampa.Storage.remove('online_view', hash_behold);
              html.find('.online-prestige__viewed').remove();
            }
          };
          element.timeclear = function () {
            element.timeline.percent = 0;
            element.timeline.time = 0;
            element.timeline.duration = 0;
            Lampa.Timeline.update(element.timeline);
          };
          html
            .on('hover:enter', function () {
              if (object.movie.id) Lampa.Favorite.add('history', object.movie, 100);
              if (params.onEnter) params.onEnter(element, html, data);
            })
            .on('hover:focus', function (e) {
              last = e.target;
              if (params.onFocus) params.onFocus(element, html, data);
              scroll.update($(e.target), true);
            });
          if (params.onRender) params.onRender(element, html, data);
          _this8.contextMenu({
            html: html,
            element: element,
            onFile: function onFile(call) {
              if (params.onContextMenu) params.onContextMenu(element, html, data, call);
            },
            onClearAllMark: function onClearAllMark() {
              items.forEach(function (elem) {
                elem.unmark();
              });
            },
            onClearAllTime: function onClearAllTime() {
              items.forEach(function (elem) {
                elem.timeclear();
              });
            }
          });
          scroll.append(html);
        });
        if (serial && episodes.length > items.length && !params.similars) {
          var left = episodes.slice(items.length);
          left.forEach(function (episode) {
            var info = [];
            if (episode.vote_average)
              info.push(
                Lampa.Template.get(
                  'lampac_prestige_rate',
                  {
                    rate: parseFloat(episode.vote_average + '').toFixed(1)
                  },
                  true
                )
              );
            if (episode.air_date) info.push(escapeHtml(Lampa.Utils.parseTime(episode.air_date).full));
            var air = new Date((episode.air_date + '').replace(/-/g, '/'));
            var now = Date.now();
            var day = Math.round((air.getTime() - now) / (24 * 60 * 60 * 1000));
            var txt = Lampa.Lang.translate('full_episode_days_left') + ': ' + day;
            var html = Lampa.Template.get('lampac_prestige_full', {
              time: Lampa.Utils.secondsToTime((episode ? episode.runtime : object.movie.runtime) * 60, true),
              info: info.length
                ? info
                  .map(function (i) {
                    return '<span>' + i + '</span>';
                  })
                  .join('<span class="online-prestige-split">●</span>')
                : '',
              title: escapeHtml(episode.name),
              quality: escapeHtml(day > 0 ? txt : '')
            });
            var loader = html.find('.online-prestige__loader');
            var image = html.find('.online-prestige__img');
            var season = items[0] ? items[0].season : 1;
            html
              .find('.online-prestige__timeline')
              .append(
                Lampa.Timeline.render(
                  Lampa.Timeline.view(
                    Lampa.Utils.hash([season, season > 10 ? ':' : '', episode.episode_number, object.movie.original_title].join('')),
                    Lampa.Timeline.link ? Lampa.Timeline.link(object.movie, season, episode.episode_number) : null
                  )
                )
              );
            var img = html.find('img')[0];
            if (episode.still_path) {
              img.onerror = function () {
                img.src = './img/img_broken.svg';
              };
              img.onload = function () {
                image.addClass('online-prestige__img--loaded');
                loader.remove();
                image.append(
                  '<div class="online-prestige__episode-number">' +
                  formatEpisodeNumber(episode.episode_number) +
                  '</div>'
                );
              };
              img.src = Lampa.TMDB.image('t/p/w300' + episode.still_path);
              images.push(img);
            } else {
              loader.remove();
              image.append(
                '<div class="online-prestige__episode-number">' +
                formatEpisodeNumber(episode.episode_number) +
                '</div>'
              );
            }
            html.on('hover:focus', function (e) {
              last = e.target;
              scroll.update($(e.target), true);
            });
            html.css('opacity', '0.5');
            scroll.append(html);
          });
        }
        if (scroll_to_element) {
          last = scroll_to_element[0];
        } else if (scroll_to_mark) {
          last = scroll_to_mark[0];
        }
        if (params.onDrawn) params.onDrawn(items);
        Lampa.Controller.enable('content');
      });
    };
    /**
     * Меню
     */
    this.contextMenu = function (params) {
      params.html
        .on('hover:long', function () {
          function show(extra) {
            var enabled = Lampa.Controller.enabled().name;
            var menu = [];
            if (Lampa.Platform.is('webos')) {
              menu.push({
                title: Lampa.Lang.translate('player_lauch') + ' - Webos',
                player: 'webos'
              });
            }
            if (Lampa.Platform.is('android')) {
              menu.push({
                title: Lampa.Lang.translate('player_lauch') + ' - Android',
                player: 'android'
              });
            }
            menu.push({
              title: Lampa.Lang.translate('player_lauch') + ' - Lampa',
              player: 'lampa'
            });
            menu.push({
              title: Lampa.Lang.translate('lampac_video'),
              separator: true
            });
            menu.push({
              title: Lampa.Lang.translate('torrent_parser_label_title'),
              mark: true
            });
            menu.push({
              title: Lampa.Lang.translate('torrent_parser_label_cancel_title'),
              unmark: true
            });
            menu.push({
              title: Lampa.Lang.translate('time_reset'),
              timeclear: true
            });
            if (extra) {
              menu.push({
                title: Lampa.Lang.translate('copy_link'),
                copylink: true
              });
            }
            if (window.lampac_online_context_menu) window.lampac_online_context_menu.push(menu, extra, params);
            menu.push({
              title: Lampa.Lang.translate('more'),
              separator: true
            });
            if (
              Lampa.Account.Permit.access &&
              params.element &&
              typeof params.element.season !== 'undefined' &&
              params.element.translate_voice
            ) {
              menu.push({
                title: Lampa.Lang.translate('lampac_voice_subscribe'),
                subscribe: true
              });
            }
            menu.push({
              title: Lampa.Lang.translate('lampac_clear_all_marks'),
              clearallmark: true
            });
            menu.push({
              title: Lampa.Lang.translate('lampac_clear_all_timecodes'),
              timeclearall: true
            });
            Lampa.Select.show({
              title: Lampa.Lang.translate('title_action'),
              items: menu,
              onBack: function onBack() {
                Lampa.Controller.toggle(enabled);
              },
              onSelect: function onSelect(a) {
                if (a.mark) params.element.mark();
                if (a.unmark) params.element.unmark();
                if (a.timeclear) params.element.timeclear();
                if (a.clearallmark) params.onClearAllMark();
                if (a.timeclearall) params.onClearAllTime();
                if (window.lampac_online_context_menu) window.lampac_online_context_menu.onSelect(a, params);
                Lampa.Controller.toggle(enabled);
                if (a.player) {
                  Lampa.Player.runas(a.player);
                  params.html.trigger('hover:enter');
                }
                if (a.copylink) {
                  if (extra.quality) {
                    var qual = [];
                    for (var i in extra.quality) {
                      qual.push({
                        title: i,
                        file: extra.quality[i]
                      });
                    }
                    Lampa.Select.show({
                      title: Lampa.Lang.translate('settings_server_links'),
                      items: qual,
                      onBack: function onBack() {
                        Lampa.Controller.toggle(enabled);
                      },
                      onSelect: function onSelect(b) {
                        Lampa.Utils.copyTextToClipboard(
                          b.file,
                          function () {
                            Lampa.Noty.show(Lampa.Lang.translate('copy_secuses'));
                          },
                          function () {
                            Lampa.Noty.show(Lampa.Lang.translate('copy_error'));
                          }
                        );
                      }
                    });
                  } else {
                    Lampa.Utils.copyTextToClipboard(
                      extra.file,
                      function () {
                        Lampa.Noty.show(Lampa.Lang.translate('copy_secuses'));
                      },
                      function () {
                        Lampa.Noty.show(Lampa.Lang.translate('copy_error'));
                      }
                    );
                  }
                }
                if (a.subscribe) {
                  Lampa.Account.subscribeToTranslation(
                    {
                      card: object.movie,
                      season: params.element.season,
                      episode: params.element.translate_episode_end,
                      voice: params.element.translate_voice
                    },
                    function () {
                      Lampa.Noty.show(Lampa.Lang.translate('lampac_voice_success'));
                    },
                    function () {
                      Lampa.Noty.show(Lampa.Lang.translate('lampac_voice_error'));
                    }
                  );
                }
              }
            });
          }
          params.onFile(show);
        })
        .on('hover:focus', function () {
          if (Lampa.Helper) Lampa.Helper.show('online_file', Lampa.Lang.translate('helper_online_file'), params.html);
        });
    };
    /**
     * Показать пустой результат
     */
    this.empty = function () {
      var html = Lampa.Template.get('lampac_does_not_answer', {});
      html.find('.online-empty__buttons').remove();
      html.find('.online-empty__title').text(Lampa.Lang.translate('empty_title_two'));
      html.find('.online-empty__time').text(Lampa.Lang.translate('empty_text'));
      scroll.clear();
      scroll.append(html);
      this.loading(false);
    };
    this.noConnectToServer = function (er) {
      var html = Lampa.Template.get('lampac_does_not_answer', {});
      html.find('.online-empty__buttons').remove();
      html.find('.online-empty__title').text(Lampa.Lang.translate('title_error'));
      html
        .find('.online-empty__time')
        .text(
          er && er.accsdb
            ? er.msg
            : Lampa.Lang.translate('lampac_does_not_answer_text').replace(
                '{balanser}',
                sources[balanser] ? sources[balanser].name : balanser
              )
        );
      scroll.clear();
      scroll.append(html);
      this.loading(false);
    };
    this.doesNotAnswer = function (er) {
      var _this9 = this;
      this.reset();
      var html = Lampa.Template.get('lampac_does_not_answer', {
        balanser: balanser
      });
      if (er && er.accsdb) html.find('.online-empty__title').html(er.msg);

      var tic = er && er.accsdb ? 10 : 5;
      html.find('.cancel').on('hover:enter', function () {
        stopBalanserTimer();
      });
      html.find('.change').on('hover:enter', function () {
        stopBalanserTimer();
        filter.render().find('.filter--sort').trigger('hover:enter');
      });
      scroll.clear();
      scroll.append(html);
      this.loading(false);
      balanser_timer_tick = function balanserTimerTick() {
        tic--;
        html.find('.timeout').text(tic);
        if (tic == 0) {
          stopBalanserTimer();
          // следующий рабочий (нерабочие пропускаем); если рабочий только текущий — как раньше, по всем
          var keys = Lampa.Arrays.getKeys(sources).filter(function (k) {
            return sources[k].show || k == balanser;
          });
          if (keys.length < 2) keys = Lampa.Arrays.getKeys(sources);
          var indx = keys.indexOf(balanser);
          var next = keys[indx + 1];
          if (!next) next = keys[0];
          balanser = next;
          if (Lampa.Activity.active().activity == _this9.activity) _this9.changeBalanser(balanser, true);
        }
      };
      Lampa.Timer.add(1000, balanser_timer_tick);
    };
    this.getLastEpisode = function (items) {
      var last_episode = 0;
      items.forEach(function (e) {
        if (typeof e.episode !== 'undefined') last_episode = Math.max(last_episode, parseInt(e.episode));
      });
      return last_episode;
    };
    // ── activity lifecycle ──
    this.background = function () {
      Lampa.Background.immediately(Lampa.Utils.cardImgBackgroundBlur(object.movie));
    };
    /**
     * Начать навигацию по файлам
     */
    this.start = function () {
      if (Lampa.Activity.active().activity !== this.activity) return;
      if (!initialized) {
        initialized = true;
        this.initialize();
      }
      this.background();
      Lampa.Controller.add('content', {
        toggle: function toggle() {
          Lampa.Controller.collectionSet(scroll.render(), files.render());
          Lampa.Controller.collectionFocus(last || false, scroll.render());
        },
        gone: function gone() {
          stopBalanserTimer();
        },
        up: function up() {
          if (Navigator.canmove('up')) {
            Navigator.move('up');
          } else Lampa.Controller.toggle('head');
        },
        down: function down() {
          Navigator.move('down');
        },
        right: function right() {
          if (Navigator.canmove('right')) Navigator.move('right');
          else filter.show(Lampa.Lang.translate('title_filter'), 'filter');
        },
        left: function left() {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        back: this.back.bind(this)
      });
      Lampa.Controller.toggle('content');
    };
    this.render = function () {
      return files.render();
    };
    this.back = function () {
      Lampa.Activity.backward();
    };
    function suspendActivity() {
      stopBalanserTimer();
      clearTimeout(life_wait_timer);
      clearTimeout(number_of_requests_timer);
      network.clear();
      life_network.clear();
    }

    this.pause = function () {
      suspendActivity();
    };
    this.stop = function () {
      suspendActivity();
    };
    this.destroy = function () {
      suspendActivity();
      this.clearImages();
      files.destroy();
      scroll.destroy();
      if (filter && typeof filter.destroy === 'function') filter.destroy();
    };
  }

  // ── источники без страницы: window.lampac_online ──
  // Для автопоиска (Modules/AutoSearch): онлайн-видео в «Качестве» плеера и запасной путь, когда раздач не нашлось.
  // Всё идёт на копии карточки; хранилища страницы (источник, озвучка, просмотренное) меняет только watched().

  var ASK_TIMEOUT = 15000; // один запрос
  var SOURCE_TIMEOUT = 40000; // источник целиком: список, озвучка, ссылка, проверка
  var LIFE_TIMEOUT = 15000; // сколько сервер проверяет источники — как на странице
  var LIST_OLD = 600000; // ссылки из списка живут недолго: старше — список спрашивается заново
  var ASK_PACE = 110; // между запросами: чаще 10 раз в секунду сервер отвечает 429 (WAF)
  var FIRST_WAIT = 4500; // прошлый источник тайтла ещё проверяется: сколько его ждать
  var PLENTY = 3; // столько источников нашлось — тяжёлых и иноязычных уже не спрашивать
  var SOURCES_SKIP = /^(pidtor|spider|animedia)/; // те же торренты; у AniMedia в списке нет года — не сверить, тот ли это тайтл
  // после остальных: украинские и англоязычные
  var SOURCES_UA = /^(ashdi|bamboo|eneyida|hdvb.?ua|kinoukr|tortuga|uafilm|uakino|animeon|moonanime|mikai)/;
  var SOURCES_EN = /^(autoembed|hydraflix|movpi|playembed|rgshows|smashystream|twoembed|vidlink|vidsrc|videasy|kinoflix|geosaitebi|asiage)/;
  var SOURCES_KA = /^(kinoflix|geosaitebi|asiage)/; // грузинские: сами не включаются, только по выбору в меню
  // ссылку сервер достаёт страницей в браузере: долго и тяжело для него
  var SOURCES_HEAVY = /^(phantom|pizdatoehd|redheadsound|kinobase|kinogo|zona|mirage|spectre|videoseed|fancdn|flixcdn)/;
  // один найденный тайтл открывают сразу, не сверив название: у них просим список и сверяем сами (sameMovie)
  var SOURCES_ANIME = /^(aniliberty|ailiberty|animedia|animebesst|animevost|dreamerscast|animego|moonanime)$/;
  var SOURCES_UPLOADS = /^(vkmovie|rutubemovie)$/; // загрузки пользователей: строка — название ролика, а не озвучка
  var VOICE_IN_TEXT = /^(phantom|aladin|redheadsound|alloha|mirage|spectre|kinopub)$/; // у фильмов в voice_name качество

  function quiet(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        console.log('Lampac', 'online', e && e.message);
      }
    };
  }

  var ask_at = 0;
  var lost_at = 0; // когда запрос так и не дошёл до сервера

  /** Ответ источника: текст или объект. null — ничего не дал: 503, 401, нет доступа, заблокировано. */
  function askSource(job, url, done, again) {
    var since = Date.now();
    var sent = 0;
    var tries = 0;
    var ask = quiet(function () {
      if (job.off) return;
      sent = Date.now();
      sendSource(job, url, done, again, function (status) {
        // 429 — слишком часто, 502 и 504 — сервер перезапускается, 0 — телефон проснулся или сменил сеть
        var down = status == 502 || status == 504;
        if (status && status != 429 && !down) return false;
        if (Date.now() - since > 8000 || (down && ++tries > 2)) {
          if (Date.now() - sent < (down ? 8000 : ASK_TIMEOUT - 1000) && status != 429) lost_at = Date.now();
          return false;
        }
        setTimeout(ask, 1100);
        return true;
      });
    });
    var wait = ask_at - since;
    ask_at = Math.max(ask_at, since) + ASK_PACE;
    if (wait > 0) setTimeout(ask, wait);
    else ask();
  }

  /** later(код ошибки): true — спросит ещё раз чуть позже, источник пока не считается пустым. */
  function sendSource(job, url, done, again, later) {
    var net = new Network();
    net.timeout(ASK_TIMEOUT);
    net['native'](
      account(url),
      quiet(function (res) {
        if (job.off) return;
        var json = res;
        if (typeof res == 'string' && /^\s*\{/.test(res)) json = Lampa.Arrays.decodeJson(res, null);
        if (json && json.rch) {
          // у rchRun нет ни ошибки, ни срока: не ответит — источник закроет его собственный таймер (find)
          if (again) return done(null);
          return rchRun(json, quiet(function () {
            askSource(job, url, done, true);
          }));
        }
        done(json && (json.accsdb || json.blocked || json.auth === false) ? null : json);
      }),
      quiet(function (x) {
        if (job.off || later((x && x.status) || 0)) return;
        done(null);
      }),
      false,
      { dataType: 'text', headers: addHeaders() }
    );
  }

  /** Имена от источника попадают в меню Lampa, а оно собирает строки как HTML. */
  function noTags(text) {
    return String(text || '').replace(/[<>]/g, '').trim();
  }

  /** Строки ответа, как их читает страница (parseJsonDate). Документ отдельный: картинки из него не грузятся. */
  function sourceRows(html) {
    var doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = html;
    var read = function (selector) {
      return Array.prototype.map.call(doc.querySelectorAll(selector), function (el) {
        var data = Lampa.Arrays.decodeJson(el.getAttribute('data-json'), {});
        data.text = noTags(el.textContent);
        if (data.voice_name) data.voice_name = noTags(data.voice_name);
        if (data.translate) data.translate = noTags(data.translate);
        data.season = parseInt(el.getAttribute('s')) || data.s || 0;
        data.episode = parseInt(el.getAttribute('e')) || data.e || 0;
        data.active = el.classList.contains('active');
        return data;
      });
    };
    return { items: read('.videos__item'), voices: read('.videos__button') };
  }

  function sameName(a, b) {
    var plain = function (s) {
      return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-яіїєґ0-9]+/g, '');
    };
    return !!plain(a) && plain(a) == plain(b);
  }

  /** Озвучка та же. Rezka подписывает одну и ту же двояко: «Украинский дубляж» и «Украинский дубляж (Украинский)». */
  function sameVoice(a, b) {
    var plain = function (name) {
      name = String(name || '').toLowerCase();
      var m = /^(.+) \((.+)\)$/.exec(name);
      return m && m[1].indexOf(m[2].trim()) >= 0 ? m[1] : name;
    };
    return plain(a) == plain(b);
  }

  /** Список похожих названий: выбрать некому, поэтому только точное совпадение названия и года. */
  function sameMovie(item, movie) {
    var year = parseInt(((movie.release_date || movie.first_air_date || '') + '').slice(0, 4)) || 0;
    var theirs = parseInt(((item.year || item.start_date || '') + '').slice(0, 4)) || 0;
    if (!year || theirs != year) return false;
    var ours = [movie.title, movie.name, movie.original_title, movie.original_name];
    return (item.title || item.text || '').split(/ [\/|] /).some(function (name) {
      return ours.some(function (our) {
        return sameName(name, our);
      });
    });
  }

  /** В строке источника есть эта серия (в одном видео их бывает две: pairUp). */
  function hasEpisode(v, ep) {
    return v.episode <= ep.e && ep.e <= (v.episode_to || v.episode);
  }

  /** Мультсериалы: в TMDB серия — одна история на 11 минут, у источника видео — две таких, под своим номером. Сколько у
   *  источника видео в сезоне, столько их и выходит, если сложить истории по две (movixio-ui, src/pairs.js): номера
   *  строк становятся номерами TMDB, свой остаётся в episode_own. */
  function pairUp(videos, movie, ep) {
    var core = window.MxWatchCore;
    var runs = ep && core && window.MxPairs && window.MxPairs.runs(movie.id, ep.s);
    if (!runs) return;
    var last = 0;
    videos.forEach(function (v) { last = Math.max(last, v.episode); });
    var by = [2, 3].map(function (n) { return core.layout(runs, n * core.brief(runs)); }).filter(function (x) {
      return x && x.length == last;
    })[0];
    if (by) videos.forEach(function (v) {
      var at = by[v.episode - 1];
      v.episode_own = v.episode;
      v.episode = at[0];
      if (at[1] > at[0]) v.episode_to = at[1];
    });
  }

  /**
   * От первого ответа источника до видео: сезон, озвучка. done({ items, voices, on, at }) или done(null).
   * ep: { s, e } у сериала. voice(names, active): номер нужной озвучки.
   */
  function walkSource(job, object, url, ep, voice, done, state) {
    var st = state || { depth: 0, chosen: false, on: -1, kept: null };
    askSource(job, url, function (res) {
      var page = typeof res == 'string' ? sourceRows(res) : { items: [], voices: [] };
      var videos = page.items.filter(function (v) {
        return (v.method == 'play' || v.method == 'call') && v.url &&
          // сезон не назван: это первый, если только не пришли по ссылке нужного
          (!ep || (v.episode > 0 && (v.season ? v.season == ep.s : ep.s == 1 || st.season)));
      });
      // спрашивали фильм, а это серии одноимённого сериала
      if (!ep && videos.some(function (v) { return v.episode > 1; })) return done(null);
      pairUp(videos, object.movie, ep);
      var go = function (link) {
        st.depth++;
        walkSource(job, object, link, ep, voice, done, st);
      };
      if (videos.length) {
        var has = !ep || videos.some(function (v) {
          return hasEpisode(v, ep);
        });
        var on = -1;
        page.voices.forEach(function (v, i) {
          if (v.active) on = i;
        });
        if (on < 0) on = st.on;
        if (has) st.kept = { items: videos, voices: page.voices, on: Math.max(on, 0), at: Date.now() };
        if (!st.chosen && page.voices.length > 1) {
          st.chosen = true;
          var want = voice(page.voices.map(function (v) {
            return v.text;
          }), on);
          // в этой озвучке серии ещё нет: одна попытка с другой
          if (!has && (want < 0 || want == on)) want = on == 0 ? 1 : 0;
          if (want >= 0 && want != on && page.voices[want] && page.voices[want].url) {
            st.on = want;
            return go(page.voices[want].url);
          }
        }
        return done(st.kept);
      }
      var links = page.items.filter(function (v) {
        return v.method == 'link' && v.url;
      });
      var similar = links.filter(function (v) {
        return v.similar;
      });
      var next = null;
      if (similar.length) {
        next = similar.filter(function (v) {
          return sameMovie(v, object.movie);
        })[0];
      } else if (!ep) next = links.length == 1 && !(links[0].id > 0) ? links[0] : null; // с номером — сезон сериала
      else {
        next = links.filter(function (v) {
          return v.id == ep.s;
        })[0] || links.filter(function (v) {
          return parseInt((v.text.match(/\d+/) || [])[0]) == ep.s;
        })[0] || (links.length == 1 && ep.s == 1 && !/\d/.test(links[0].text) ? links[0] : null);
      }
      if (!next || st.depth > 4) return done(st.kept);
      if (ep && !similar.length) st.season = true;
      go(next.url);
    });
  }

  var ONLY_QUALITY = /^(\d{3,4}\s*p?|auto|авто|по умолчанию)?$/i; // в этих строках озвучка не названа

  /** Из загрузок — только сам фильм: до года в названии ролика стоит его название и ничего больше. */
  function ownUploads(items, movie) {
    var year = String(movie.release_date || movie.first_air_date || '').slice(0, 4);
    return items.filter(function (v) {
      var text = v.translate || v.text || '';
      var at = year ? text.lastIndexOf(year) : -1;
      return at > 0 && sameMovie({ title: text.slice(0, at), year: year }, movie);
    });
  }

  /** Озвучки источника: [{ id, source, name, voice, item, items, url, at, src }], первая — выбранная. */
  function sourceVoices(src, found, ep, voice) {
    var make = function (name, item, url) {
      return {
        id: src.source + ':' + name.toLowerCase(), source: src.source, name: src.name, voice: name, src: src,
        item: item, items: ep && item ? found.items : null, url: url || '', at: found.at, stream: null, opened: 0
      };
    };
    if (ep) {
      var item = found.items.filter(function (v) {
        return hasEpisode(v, ep);
      })[0];
      if (!found.voices.length) return [make('', item)];
      var on = found.voices[found.on] ? found.on : 0;
      var all = found.voices.map(function (v, i) {
        return make(v.text, i == on ? item : null, v.url);
      });
      return all.splice(on, 1).concat(all);
    }
    var items = SOURCES_UPLOADS.test(src.source) && !found.chosen ? ownUploads(found.items, src.object.movie) : found.items;
    if (!items.length) return [];
    var nameOf = function (v) {
      var text = v.translate || v.text;
      if (ONLY_QUALITY.test(text)) text = '';
      return VOICE_IN_TEXT.test(src.source) ? text || v.voice_name || '' : v.voice_name || text;
    };
    var nameless = items.every(function (v) {
      return !nameOf(v);
    });
    if (nameless && items.length > 1) {
      // «1080p», «720p» отдельными строками — это одно видео
      var one = Lampa.Arrays.clone(items[0]);
      if (items.every(function (v) { return v.method == 'play' && !v.quality; })) {
        one.quality = {};
        items.forEach(function (v) {
          one.quality[v.text] = v.url;
        });
      }
      items = [one];
    }
    var active = found.voices[found.on] ? found.voices[found.on].text : '';
    var names = items.map(function (v) {
      return nameOf(v) || active;
    });
    var pick = names.length > 1 ? Math.max(voice(names, -1), 0) : 0;
    var made = [];
    items.forEach(function (v, i) {
      if (i == pick || !names.slice(0, i).concat(names[pick]).some(function (n) { return n == names[i]; })) made.push({ first: i == pick, v: make(names[i], v) });
    });
    made.sort(function (a, b) {
      return b.first - a.first;
    });
    return made.map(function (m) {
      return m.v;
    });
  }

  /**
   * Видео включили на странице источника — то же, что находит findOnline, чтобы плеер вёл себя так же: качества
   * источника, другие источники и раздачи в «Качестве», следующая серия, замена пропавшего (Modules/AutoSearch).
   * rows: строки страницы, i: включённая, data: что играет. Возвращает { card, ep, v } или null.
   */
  function pageVideo(from, object, rows, i, voices, voice, data) {
    var movie = object.movie;
    var row = rows[i];
    var serial = !!(movie.name || movie.number_of_seasons);
    if (!row || serial != row.episode > 0) return null;
    var ep = serial ? { s: row.season || 1, e: row.episode, to: 0 } : null;
    var items = rows.map(function (r) {
      var copy = Lampa.Arrays.clone(r);
      ['text', 'translate', 'voice_name'].forEach(function (k) {
        if (copy[k]) copy[k] = noTags(copy[k]);
      });
      return copy;
    });
    pairUp(items, movie, ep);
    if (ep) {
      ep.e = items[i].episode;
      ep.to = items[i].episode_to || 0;
    }
    var on = -1;
    var names = voices.map(function (v, n) {
      if (v.title == voice) on = n;
      return { text: noTags(v.title), url: v.url };
    });
    var src = {
      source: from.source, name: String(from.name || from.source).split(/ [-~] /)[0].trim(), url: from.url, height: 0, order: 0, show: true,
      object: { movie: movie, search: object.search, clarification: object.clarification, similar: SOURCES_ANIME.test(from.source) || object.similar }
    };
    var upload = !ep && SOURCES_UPLOADS.test(from.source); // другие ролики — не озвучки этого
    var list = sourceVoices(src, { items: upload ? [items[i]] : items, voices: on < 0 ? [] : names, on: Math.max(on, 0), at: Date.now(), chosen: true }, ep, function () {
      return i;
    });
    var v = list[0];
    if (!v || !v.item) return null;
    list.forEach(function (x) {
      x.others = list;
      x.rank = 1;
      x.by_hand = SOURCES_KA.test(from.source);
    });
    var stream = v.stream = {
      url: typeof data.url == 'string' ? data.url : '', reserve: data.url_reserve || '', height: 0, sec: 0, quality: null, headers: data.headers || null,
      subtitles: Lampa.Arrays.isArray(data.subtitles) ? data.subtitles : [], segments: data.segments,
      hls_manifest_timeout: data.hls_manifest_timeout || 0, vast: null
    };
    // «1080p», «720p» отдельными строками sourceVoices сложил в одно видео
    // (tools/abr называет ссылки источника по-своему, свои у него остаются)
    var maps = [data.abr && data.abr.origQuality, data.quality, v.item.quality];
    maps.forEach(function (map) {
      if (stream.quality || !map || typeof map != 'object') return;
      for (var name in map) if (parseInt(name) > 0 && typeof map[name] == 'string') {
        stream.quality = stream.quality || {};
        stream.quality[noTags(name)] = map[name].split(' or ')[0].trim();
      }
    });
    v.opened = Date.now();
    return { card: movie, ep: ep, v: v };
  }

  /** Уровни потока, который играет приложение: само оно их не называет. done() — они в v.stream.quality, сам поток
   *  («Авто») — в v.stream.auto. */
  function streamLevels(v, done) {
    var st = v.stream;
    var app = window.lampac_native_video;
    if (!/\.m3u8/i.test(st.url) || Lampa.Arrays.getKeys(st.quality || {}).length > 1 || !(app && app.handles && app.handles(st.url, {}))) return;
    var job = { off: false };
    var take = function (levels) {
      if (Lampa.Arrays.getKeys(levels || {}).length < 2) return;
      st.quality = levels;
      st.auto = st.url;
      done();
    };
    if (ownLink(st.url)) return readLink(job, st.url, false, function (text, at) {
      if (text) take(readStream(text, at || st.url).levels);
    });
    peekLink(job, st.url, st.headers, function (height, sec, levels) {
      take(levels);
    });
  }

  function ownLink(url) {
    var a = document.createElement('a');
    a.href = url;
    return a.protocol + '//' + a.host == location.protocol + '//' + location.host;
  }

  /** Адрес играет не браузер (приложение, внешний плеер): чужой сервер не обязан отвечать странице. */
  function playsOutside(url) {
    var player = Lampa.Storage.field('player');
    if (player && player != 'inner' && player != 'lampa' && player != 'ios') return true;
    var app = window.lampac_native_video;
    return !!(app && app.handles && app.handles(url, {}));
  }

  /** Начало ответа: done(текст, адрес после переходов), null — не отдаёт. bytes: хватит первых байтов (по одному на
   *  знак), остальное не качать. */
  function readLink(job, url, bytes, done, again) {
    var x = new XMLHttpRequest();
    var over = false;
    var end = quiet(function (text) {
      if (over) return;
      over = true;
      if (!job.off) done(text, x.responseURL || url);
    });
    x.open('GET', url, true);
    x.timeout = ASK_TIMEOUT;
    if (bytes) {
      if (x.overrideMimeType) x.overrideMimeType('text/plain; charset=x-user-defined');
      // чужому серверу Range не шлём: лишний заголовок — лишний вопрос о правах доступа
      if (ownLink(url)) x.setRequestHeader('Range', 'bytes=0-65535');
      x.onprogress = function (e) {
        if ((x.status != 200 && x.status != 206) || !(e.loaded > 0)) return;
        var text = String(x.responseText || '').slice(0, 200);
        end(/text\/html|application\/json/i.test(x.getResponseHeader('content-type') || '') || /^\s*(<|\{)/.test(text) ? null : text);
        x.abort();
      };
    }
    x.onload = function () {
      if (x.status == 429 && !(again > 2)) return void setTimeout(quiet(function () { // слишком часто — ещё не «не играет»
        if (!job.off) readLink(job, url, bytes, done, (again || 0) + 1);
      }), 1100);
      end(x.status == 200 || x.status == 206 ? x.responseText || (bytes ? null : '') : null);
    };
    x.onerror = x.ontimeout = function () {
      if (navigator.onLine === false) lost_at = Date.now(); // пропала сеть, а не видео
      end(null);
    };
    x.send();
  }

  /** 1920×800 — это 1080p в широком кадре. */
  function frameHeight(w, h) {
    var size = Math.max(h, Math.round((w * 9) / 16));
    return size >= 2000 ? 2160 : size >= 1300 ? 1440 : size >= 1000 ? 1080 : size >= 650 ? 720 : size >= 540 ? 576 : size >= 420 ? 480 : size >= 300 ? 360 : size >= 200 ? 240 : size > 0 ? 144 : 0;
  }

  /** Что говорит список потока: { top: высота кадра, sec: длина, next: адрес вложенного списка или первого куска,
   *  levels: { '1080p': адрес } — уровни, которые можно играть по одному, heights: высоты всех }. */
  function readStream(text, from) {
    var out = { master: /#EXT-X-STREAM-INF/.test(text), top: 0, sec: 0, next: '', levels: {}, heights: [] };
    var full = function (line) {
      try {
        return new URL(line.trim(), new URL(from, location.href).href).href;
      } catch (e) {
        return '?'; // старый телевизор: адрес не собрать
      }
    };
    text.replace(/RESOLUTION=(\d+)x(\d+)/gi, function (all, w, h) {
      var height = frameHeight(+w, +h);
      out.top = Math.max(out.top, height);
      if (height && out.heights.indexOf(height) < 0) out.heights.push(height);
    });
    // без конца списка (эфир) длины ещё нет
    if (/#EXT-X-ENDLIST|PLAYLIST-TYPE:\s*VOD/.test(text)) text.replace(/#EXTINF:\s*([\d.]+)/g, function (all, s) {
      out.sec += +s || 0;
    });
    var line = text.split(/\r?\n/).filter(function (l) {
      return l.trim() && l.charAt(0) != '#';
    })[0];
    if (line) out.next = full(line);
    // звук или субтитры отдельными списками: уровень без них неполный
    if (!out.master || /#EXT-X-MEDIA:.*URI=/.test(text)) return out;
    var best = {};
    var rows = text.split(/\r?\n/);
    rows.forEach(function (row, i) {
      var size = /^#EXT-X-STREAM-INF.*RESOLUTION=(\d+)x(\d+)/i.exec(row);
      var name = size && frameHeight(+size[1], +size[2]) + 'p';
      var link = size && rows[i + 1] ? full(rows[i + 1]) : '';
      // из двух уровней одной высоты — тот, что играет везде, потом тот, что лучше
      var rate = (+(/[:,]BANDWIDTH=(\d+)/.exec(row) || [])[1] || 1) + (/hvc1|hev1|dvh|av01/i.test(row) ? 0 : 1e10);
      if (!/^http/.test(link) || rate <= (best[name] || 0)) return;
      best[name] = rate;
      out.levels[name] = /\.m3u8/i.test(link) ? link : link + '#.m3u8'; // по концу адреса плеер узнаёт поток
    });
    return out;
  }

  /** Длина MP4 по его началу (mvhd); 0 — её там нет: оглавление в конце файла. */
  function mp4Length(text) {
    var at = text.indexOf('mvhd') + 4;
    if (at < 4) return 0;
    var number = function (from) {
      var n = 0;
      for (var i = 0; i < 4; i++) n = n * 256 + (text.charCodeAt(at + from + i) & 255);
      return n;
    };
    var wide = (text.charCodeAt(at) & 255) == 1;
    var scale = number(wide ? 20 : 12);
    var sec = scale ? (wide ? number(24) * 4294967296 + number(28) : number(16)) / scale : 0;
    return sec < 86400 ? sec : 0;
  }

  /** Поток, который играет приложение: его список читает оно же — страница чужой сервер не прочтёт. Видео не
   *  проверяется, но известны его длина и картинка. done(высота, длина, уровни). */
  function peekLink(job, url, headers, done, depth) {
    if (!window.AndroidJS || !/\.m3u8/i.test(url)) return done(0, 0);
    var net = new Network();
    var none = quiet(function () {
      if (!job.off) done(0, 0);
    });
    net.timeout(8000);
    net['native'](url.replace(/#.*$/, ''), quiet(function (text) {
      if (job.off) return;
      if (!/^\uFEFF?\s*#EXTM3U/.test(text || '')) return none();
      var list = readStream(text, url);
      if (!list.master || !/^http/.test(list.next) || depth) return done(list.top, list.sec);
      peekLink(job, /\.m3u8/i.test(list.next) ? list.next : list.next + '#.m3u8', headers, function (top, sec) {
        done(list.top || top, sec, list.levels);
      }, 1);
    }), none, false, { dataType: 'text', headers: headers || {} });
  }

  /** Уровень потока включает страница (hls.js), а не сам браузер. */
  function levelsHere() {
    var hls = window.Hls;
    if (!(hls && hls.isSupported && hls.isSupported())) return false;
    return Lampa.Storage.field('player_hls_method') == 'hlsjs' || Lampa.Platform.chromeVersion() > 120 || !document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
  }

  /** Видео по ссылке действительно отдаётся: список потока, вложенный список, первый кусок.
   *  done(да/нет, высота кадра, длина в секундах, уровни, высоты уровней), 0 — не известно. */
  function checkLink(job, url, done, depth) {
    if (/\.mpd/i.test(url)) {
      return readLink(job, url, false, function (text) {
        var top = 0;
        text = String(text || '');
        text.replace(/\swidth="(\d+)"[^>]*?\sheight="(\d+)"/g, function (all, w, h) {
          top = Math.max(top, frameHeight(+w, +h));
        });
        var t = /mediaPresentationDuration="P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?"/.exec(text) || [];
        done(/<MPD/.test(text), top, (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0));
      });
    }
    if (!/\.m3u8/i.test(url)) {
      return readLink(job, url, true, function (text) {
        done(!!text, 0, mp4Length(text || ''));
      });
    }
    readLink(job, url, false, function (text, from) {
      if (!text || !/^\s*#EXTM3U/.test(text.replace(/^\uFEFF/, ''))) return done(false, 0, 0);
      var list = readStream(text, from || url);
      if (!list.next || (depth || 0) > 2) return done(false, 0, 0);
      if (list.next == '?') return done(true, list.top, list.sec); // список есть — этого хватит
      if (list.master) {
        return checkLink(job, /\.m3u8/i.test(list.next) ? list.next : list.next + '#.m3u8', function (ok, height, sec) {
          done(ok, list.top || height, sec, list.levels, list.heights);
        }, (depth || 0) + 1);
      }
      readLink(job, list.next, true, function (piece) {
        done(!!piece, list.top, list.sec);
      });
    });
  }

  /** Качество для старта: лучшее, но не выше limit (0 — любое). */
  function bestQuality(map, limit) {
    var keys = Lampa.Arrays.getKeys(map).filter(function (q) {
      return parseInt(q) > 0;
    }).sort(function (a, b) {
      return parseInt(b) - parseInt(a);
    });
    return keys.filter(function (q) {
      return !limit || parseInt(q) <= limit;
    })[0] || keys[keys.length - 1] || '';
  }

  /** Ссылка озвучки v, проверенная: v.stream = { url, reserve, height, sec (длина, 0 — не известна), quality, headers,
   *  subtitles, levels (высоты, между которыми в самом потоке можно выбирать), … }. done(да/нет).
   *  exact: озвучку выбрали рукой — нет в ней этой серии, значит нет; иначе подойдёт и другая. */
  function openVoice(job, v, ep, limit, done, exact) {
    var build = function (json, item) {
      var stream = {
        url: '', reserve: '', height: 0, sec: 0, quality: null,
        headers: json.headers || item.headers || null,
        subtitles: Lampa.Arrays.isArray(json.subtitles) ? json.subtitles : [],
        segments: json.segments || item.segments,
        hls_manifest_timeout: json.hls_manifest_timeout || item.hls_manifest_timeout || 0,
        vast: json.vast && json.vast.url ? json.vast : null
      };
      var map = json.quality && typeof json.quality == 'object' ? json.quality : item.quality && typeof item.quality == 'object' ? item.quality : {};
      var q = bestQuality(map, limit);
      var link = String((q && map[q]) || json.url).split(' or ');
      stream.url = link[0].trim();
      stream.reserve = (link[1] || '').trim();
      stream.height = parseInt(q) || 0;
      if (q) {
        stream.quality = {};
        for (var name in map) if (parseInt(name) > 0 && typeof map[name] == 'string') stream.quality[noTags(name)] = map[name].split(' or ')[0].trim();
      }
      stream.subtitles.forEach(function (s) {
        if (s && s.label) s.label = noTags(s.label);
      });
      var ready = function (height, sec, levels, heights) {
        var app = window.lampac_native_video;
        var names = Lampa.Arrays.getKeys;
        var one = names(stream.quality || {}).length < 2;
        var native = !!(app && app.handles && app.handles(stream.url, {}));
        if (one && !native && heights && heights.length > 1 && (names(levels || {}).length > 1 || levelsHere())) stream.levels = heights;
        if (names(levels || {}).length > 1 && one && native) {
          // плеер приложения начинает поток с мелкого уровня (первые 20–25 с мутные): играет сразу нужный, остальные —
          // в «Качестве»
          var level = bestQuality(levels, limit);
          stream.quality = levels;
          stream.url = levels[level];
          stream.height = parseInt(level);
        }
        stream.height = stream.height || height || v.src.height;
        stream.sec = Math.round(sec || 0);
        var subs = json.subtitles_call || item.subtitles_call;
        var end = function () {
          v.stream = stream;
          v.opened = Date.now();
          done(true);
        };
        if (!subs) return end();
        askSource(job, subs, function (list) {
          if (typeof list == 'string') list = Lampa.Arrays.decodeJson(list, []);
          if (Lampa.Arrays.isArray(list)) stream.subtitles = list.map(function (s) {
            if (s && s.label) s.label = noTags(s.label);
            return s;
          });
          end();
        });
      };
      if (!/^https?:/.test(stream.url)) return done(false);
      if (!ownLink(stream.url)) {
        if (playsOutside(stream.url)) return peekLink(job, stream.url, stream.headers, ready);
        // заголовки браузер не пошлёт, без них чужой сервер видео не отдаст
        if (stream.headers) return done(false);
      }
      checkLink(job, stream.url, function (ok, height, sec, levels, heights) {
        if (ok) return ready(height, sec, levels, heights);
        // первая ссылка молчит — играет запасная, как на странице
        if (!stream.reserve || (stream.headers && !ownLink(stream.reserve))) return done(false);
        stream.url = stream.reserve;
        stream.reserve = '';
        checkLink(job, stream.url, function (ok, height, sec, levels, heights) {
          if (!ok) return done(false);
          ready(height, sec, levels, heights);
        });
      });
    };
    var go = function (item) {
      if (item.method == 'play') return build(item, item);
      askSource(job, item.url, function (json) {
        if (!json || typeof json != 'object' || !json.url) return done(false);
        build(json, item);
      });
    };
    if (v.item && Date.now() - v.at < LIST_OLD) return go(v.item);
    // эту озвучку (серию) ещё не спрашивали, или ссылки успели устареть
    var same = function (names, on) {
      for (var i = 0; i < names.length; i++) if (sameVoice(names[i], v.voice)) return i;
      return on;
    };
    walkSource(job, v.src.object, v.url || requestParams(v.src.url, v.src.object), ep, same, function (found) {
      var now = found && sourceVoices(v.src, found, ep, same)[0];
      if (!now || !now.item || (exact && !sameVoice(now.voice, v.voice))) return done(false);
      // заиграла другая: в списке озвучек они меняются местами
      (v.others || []).forEach(function (x) {
        if (x === v || x.id != now.id) return;
        x.id = v.id;
        x.voice = v.voice;
        x.url = v.url;
        x.item = x.items = x.stream = null;
        v.url = now.url || v.url;
      });
      v.id = now.id;
      v.voice = now.voice;
      v.item = now.item;
      v.items = now.items;
      v.at = now.at;
      go(v.item);
    });
  }

  /**
   * Рабочие онлайн-источники тайтла: у каждого подобрана озвучка, ссылка проверена.
   * opt: { enough: сколько найти (good(v): какие считать), max: сколько источников спросить, limit: не выше этого качества,
   *        first: с какого начать, lost: он как раз и пропал — не ждать его,
   *        have: столько хороших уже нашлось раньше, asked: уже спрошенные (пополняется), voice(names, active, saved): номер озвучки,
   *        told(v): нашёлся ещё один, done(again): больше не будет, again — не до всех
   *        дошли, стоит спросить ещё раз }. enough и max можно менять на ходу.
   * v — озвучка (sourceVoices) со stream, others: все озвучки того же источника, один список на всех.
   */
  function findOnline(card, ep, opt) {
    var job = { off: false };
    var movie = {};
    for (var k in card) movie[k] = card[k];
    var words = Lampa.Storage.get('clarification_search', '{}')[Lampa.Utils.hash(movie.number_of_seasons ? movie.original_name : movie.original_title)];
    var object = { movie: movie, search: words, clarification: !!words, similar: false };
    var strict = { movie: movie, search: words, clarification: !!words, similar: true };
    var pending = [];
    var first = opt.first || Lampa.Storage.cache('online_last_balanser', 3000, {})[card.id] || '';
    if (SOURCES_SKIP.test(first)) first = '';
    var habits = Lampa.Storage.get('online_balanser_habits', '{}');
    var ukrainian = Lampa.Storage.get('language', 'ru') == 'uk';
    var since = Date.now();
    var began = 0;
    var sources = [];
    var asked = opt.asked || {};
    var open = {};
    var missed = [];
    var good = 0;
    var running = 0;
    var tried = 0;
    var head = false;
    var all = false;
    var timer = 0;

    var end = function (lost) {
      if (job.off) return;
      job.off = true;
      clearTimeout(timer);
      for (var s in open) missed.push(s);
      missed.forEach(function (s) { // не дождались: в следующий раз спросить заново
        delete asked[s];
      });
      opt.done(!!lost || lost_at >= since);
    };
    var full = function () {
      return good >= opt.enough || tried >= opt.max;
    };
    var rank = function (s) {
      return s.source == first ? 0 : SOURCES_EN.test(s.source) ? 3 : SOURCES_UA.test(s.source) && !ukrainian ? 2 : 1;
    };
    var small = function (s) { // по пометке источника: сначала те, где картинка нужная
      return !s.height || s.height >= (opt.limit || 1080) ? 0 : s.height >= 720 ? 1 : 2;
    };
    var heavy = function (s) {
      return SOURCES_HEAVY.test(s.source) ? 1 : 0;
    };
    var spare = function (s) { // без него уже есть из чего выбрать
      return s.source != first && good + (opt.have || 0) >= PLENTY && (heavy(s) || SOURCES_EN.test(s.source));
    };
    var next = quiet(function () {
      while (!job.off && running < 2 && !full()) {
        // откуда смотрели в прошлый раз — оттуда и продолжить: сервер его ещё проверяет
        if (!all && opt.enough == 1 && !opt.lost && !asked[first] && pending.indexOf(first) >= 0 && Date.now() - began < FIRST_WAIT) break;
        var free = sources.filter(function (s) {
          return !asked[s.source] && !spare(s) && !(opt.enough == 1 && s.source != first && SOURCES_KA.test(s.source));
        }).sort(function (a, b) {
          return rank(a) - rank(b) || small(a) - small(b) || heavy(a) - heavy(b) || (habits[b.source] || 0) - (habits[a.source] || 0) || a.order - b.order;
        });
        // пока сервер проверяет: недолго ждём тех, кто важнее, а последних не берём вовсе
        if (!free.length || (!all && (rank(free[0]) > 1 || (rank(free[0]) == 1 && !head && Date.now() - began < 1500)))) break;
        askOne(free[0]);
      }
      if (!running && (all || full())) end();
    });
    var askOne = function (src) {
      var over = false;
      var stop = 0;
      var from = Date.now();
      var close = quiet(function (v) {
        if (over || job.off) return;
        over = true;
        clearTimeout(stop);
        delete open[src.source];
        running--;
        if (!v && lost_at >= from) missed.push(src.source);
        if (v) {
          if (!opt.good || opt.good(v)) good++;
          opt.told(v);
          if (good >= opt.enough) return end();
        }
        next();
      });
      asked[src.source] = open[src.source] = true;
      running++;
      tried++;
      stop = setTimeout(close, SOURCE_TIMEOUT);
      var saved = (Lampa.Storage.cache('online_choice_' + src.source, 3000, {})[card.id] || {}).voice_name || '';
      var voice = function (names, active) {
        return opt.voice(names, active, saved);
      };
      walkSource(job, src.object, requestParams(src.url, src.object), ep, voice, function (found) {
        var voices = found ? sourceVoices(src, found, ep, voice) : [];
        var v = voices[0];
        if (!v) return close(null);
        voices.forEach(function (x) {
          x.others = voices;
          x.rank = rank(src);
          x.by_hand = SOURCES_KA.test(src.source); // сам не включается
        });
        openVoice(job, v, ep, opt.limit, function (ok) {
          close(ok ? v : null);
        });
      });
    };
    var take = function (online) {
      sources = online.map(function (j, i) {
        var source = (j.balanser || j.name.split(' ')[0]).toLowerCase();
        return {
          source: source,
          name: j.name.split(/ [-~] /)[0].trim(),
          height: parseInt((j.name.match(/ [-~] (\d{3,4})p/) || [])[1]) || 0,
          url: j.url, order: typeof j.index == 'number' ? j.index : i, show: j.show !== false,
          object: SOURCES_ANIME.test(source) ? strict : object
        };
      }).filter(function (s) {
        return s.show && !SOURCES_SKIP.test(s.source);
      });
      next();
    };
    var life = quiet(function (memkey, seen) {
      if (job.off) return;
      var net = new Network();
      net.timeout(5000);
      var again = function (n) {
        if (Date.now() - began > LIFE_TIMEOUT) {
          all = true;
          return next();
        }
        timer = setTimeout(function () {
          life(memkey, n);
        }, 700);
      };
      net.silent(
        account(requestParams(Defined.localhost + 'lifeevents?memkey=' + memkey, object) + '&seen=' + seen),
        quiet(function (json) {
          if (job.off) return;
          if (!json || json.accsdb || !json.online) {
            all = true;
            return next();
          }
          head = !!json.head;
          pending = (json.pending || []).map(function (s) {
            return String(s).toLowerCase();
          });
          if (json.ready && json.tasks) all = true;
          take(json.online);
          if (!all && !job.off) again(json.online.length);
        }),
        quiet(function () {
          if (job.off) return;
          lost_at = Date.now();
          again(seen);
        }),
        false,
        { headers: addHeaders() }
      );
    });
    externalids(new Network(), movie, quiet(function () {
      if (job.off) return;
      askSource(job, requestParams(Defined.localhost + 'lite/events?life=true', object), function (json) {
        if (typeof json == 'string') json = Lampa.Arrays.decodeJson(json, null);
        if (!json) return end();
        began = Date.now();
        if (json.life) {
          if (json.title) {
            if (movie.name) movie.name = json.title;
            if (movie.title) movie.title = json.title;
          }
          return life(json.memkey, 0);
        }
        all = true;
        take(Lampa.Arrays.isArray(json) ? json : []);
      });
    }));
    return {
      stop: function () {
        for (var s in open) missed.push(s);
        missed.forEach(function (s) {
          delete asked[s];
        });
        job.off = true;
        clearTimeout(timer);
      }
    };
  }

  /** Видео включили: страница онлайна помнит источник, озвучку и серию так, будто его выбрали на ней. */
  function watchedOnline(card, v, ep, chosen) {
    var title = card.original_title || card.original_name || '';
    var id = Lampa.Utils.hash(ep ? [ep.s, ep.s > 10 ? ':' : '', ep.e, title, v.voice].join('') : title + v.voice);
    var viewed = Lampa.Storage.cache('online_view', 5000, []);
    if (viewed.indexOf(id) == -1) {
      viewed.push(id);
      Lampa.Storage.set('online_view', viewed);
    }
    var name = 'online_choice_' + v.source;
    var choices = Lampa.Storage.cache(name, 3000, {});
    var choice = choices[card.id] || {};
    Lampa.Arrays.extend(choice, { season: 0, voice: 0, voice_name: '', voice_id: 0, episodes_view: {}, movie_view: '' });
    if (ep) {
      choice.voice_name = v.voice;
      choice.voice_url = v.url;
      choice.episodes_view[ep.s] = ep.e;
    } else choice.movie_view = id;
    choices[card.id] = choice;
    Lampa.Storage.set(name, choices);
    var last = Lampa.Storage.cache('online_watched_last', 5000, {});
    last[Lampa.Utils.hash(title)] = {
      balanser: v.source, balanser_name: v.name, voice_id: 0, voice_name: v.voice.slice(0, 30),
      season: ep ? ep.s : undefined, episode: ep ? ep.e : undefined
    };
    Lampa.Storage.set('online_watched_last', last);
    var sources = Lampa.Storage.cache('online_last_balanser', 3000, {});
    if (chosen && sources[card.id] !== v.source) addHabit(v.source);
    sources[card.id] = v.source;
    Lampa.Storage.set('online_last_balanser', sources);
  }

  function openOnline(v, ep, limit, done, exact) {
    var job = { off: false };
    var stop = setTimeout(function () {
      end(false);
    }, SOURCE_TIMEOUT);
    var end = function (ok) {
      if (job.off) return;
      job.off = true;
      clearTimeout(stop);
      done(ok);
    };
    openVoice(job, v, ep, limit, end, exact);
    return {
      stop: function () {
        job.off = true;
        clearTimeout(stop);
      }
    };
  }

  /** Та же озвучка того же источника для другой серии; остальные его озвучки — с ней. */
  function otherEpisode(v, was, ep) {
    var list = v.others && v.others.indexOf(v) >= 0 ? v.others : [v];
    var copies = list.map(function (x) {
      var copy = {};
      for (var k in x) copy[k] = x[k];
      copy.stream = null;
      copy.opened = 0;
      if (was && was.s == ep.s) {
        copy.item = (x.items || []).filter(function (y) {
          return hasEpisode(y, ep);
        })[0] || null;
      } else {
        copy.item = copy.items = null;
        copy.url = ''; // ссылка озвучки — на прошлый сезон
      }
      return copy;
    });
    copies.forEach(function (x) {
      x.others = copies;
    });
    return copies[list.indexOf(v)];
  }

  window.lampac_online = { find: findOnline, open: openOnline, episode: otherEpisode, watched: watchedOnline, levels: streamLevels, frame: frameHeight };

  function addSourceSearch(spiderName, spiderUri) {
    var network = new Lampa.Reguest();
    network.timeout(BALANCER_TIMEOUT);

    var source = {
      title: spiderName,
      search: function (params, oncomplite) {
        function searchComplite(links) {
          var keys = Lampa.Arrays.getKeys(links);

          if (keys.length) {
            var status = new Lampa.Status(keys.length);

            status.onComplite = function (result) {
              var rows = [];

              keys.forEach(function (name) {
                var line = result[name];

                if (line && line.data && line.type == 'similar') {
                  var cards = line.data.map(function (item) {
                    item.title = Lampa.Utils.capitalizeFirstLetter(item.title);
                    item.release_date = item.year || '0000';
                    item.balanser = spiderUri;
                    item.source = 'lampac';
                    if (item.img !== undefined) {
                      if (item.img.charAt(0) === '/') item.img = Defined.localhost + item.img.substring(1);
                      if (item.img.indexOf('/proxyimg') !== -1) item.img = account(item.img);
                    }

                    return item;
                  });

                  rows.push(
                    Lampa.Utils.addSource(
                      {
                        title: name,
                        results: cards
                      },
                      'lampac'
                    )
                  );
                }
              });

              oncomplite(rows);
            };

            keys.forEach(function (name) {
              network.silent(
                account(links[name]),
                function (data) {
                  status.append(name, data);
                },
                function () {
                  status.error();
                },
                false,
                {
                  headers: addHeaders()
                }
              );
            });
          } else {
            oncomplite([]);
          }
        }

        network.silent(
          account(Defined.localhost + 'lite/' + spiderUri + '?title=' + params.query),
          function (json) {
            if (json.rch) {
              rchRun(json, function () {
                network.silent(
                  account(Defined.localhost + 'lite/' + spiderUri + '?title=' + params.query),
                  function (links) {
                    searchComplite(links);
                  },
                  function () {
                    oncomplite([]);
                  },
                  false,
                  {
                    headers: addHeaders()
                  }
                );
              });
            } else {
              searchComplite(json);
            }
          },
          function () {
            oncomplite([]);
          },
          false,
          {
            headers: addHeaders()
          }
        );
      },
      onCancel: function () {
        network.clear();
      },
      params: {
        lazy: true,
        align_left: true
      },
      onMore: function (params, close) {
        close();
      },
      onSelect: function (params, close) {
        close();

        Lampa.Activity.push({
          url: params.element.url,
          title: 'Lampac - ' + params.element.title,
          component: 'lampac',
          movie: params.element,
          page: 1,
          search: params.element.title,
          clarification: true,
          balanser: params.element.balanser,
          noinfo: true
        });
      }
    };

    Lampa.Search.addSource(source);
  }

  function startPlugin() {
    if (window.lampa_settings && window.lampa_settings.read_only) return;

    window.lampac_plugin = true;
    Lampa.Component.add('lampac', component);
    var manifest = {
      type: 'video',
      version: LAMPAC_VERSION,
      name: 'Lampac',
      description: 'Плагин для просмотра онлайн сериалов и фильмов',
      component: 'lampac',
      onContextMenu: function onContextMenu(object) {
        return {
          name: Lampa.Lang.translate('lampac_watch'),
          description: ''
        };
      },
      onContextLauch: function onContextLauch(object) {
        resetTemplates();

        var id = Lampa.Utils.hash(object.number_of_seasons ? object.original_name : object.original_title);
        var all = Lampa.Storage.get('clarification_search', '{}');

        Lampa.Activity.push({
          url: '',
          title: Lampa.Lang.translate('title_online'),
          component: 'lampac',
          search: all[id] ? all[id] : object.title,
          search_one: object.title,
          search_two: object.original_title,
          movie: object,
          page: 1,
          clarification: all[id] ? true : false
        });
      }
    };
    addSourceSearch('Spider', 'spider');
    addSourceSearch('Anime', 'spider/anime');
    Lampa.Manifest.plugins = manifest;
    Lampa.Lang.add({
      lampac_watch: {
        //
        ru: 'Смотреть онлайн',
        en: 'Watch online',
        uk: 'Дивитися онлайн',
        zh: '在线观看'
      },
      lampac_video: {
        //
        ru: 'Видео',
        en: 'Video',
        uk: 'Відео',
        zh: '视频'
      },
      lampac_no_watch_history: {
        ru: 'Нет истории просмотра',
        en: 'Not watched yet',
        uk: 'Немає історії перегляду',
        zh: '没有浏览历史'
      },
      lampac_nolink: {
        ru: 'Не удалось извлечь ссылку',
        uk: 'Неможливо отримати посилання',
        en: 'Failed to fetch link',
        zh: '获取链接失败'
      },
      lampac_balanser: {
        //
        ru: 'Источник',
        uk: 'Джерело',
        en: 'Source',
        zh: '来源'
      },
      helper_online_file: {
        //
        ru: 'Удерживайте клавишу "ОК" для вызова контекстного меню',
        uk: 'Утримуйте клавішу "ОК" для виклику контекстного меню',
        en: 'Hold the "OK" key to bring up the context menu',
        zh: '按住“确定”键调出上下文菜单'
      },
      title_online: {
        //
        ru: 'Онлайн',
        uk: 'Онлайн',
        en: 'Online',
        zh: '在线的'
      },
      lampac_voice_subscribe: {
        //
        ru: 'Подписаться на перевод',
        uk: 'Підписатися на переклад',
        en: 'Subscribe to translation',
        zh: '订阅翻译'
      },
      lampac_voice_success: {
        //
        ru: 'Вы успешно подписались',
        uk: 'Ви успішно підписалися',
        en: 'You have successfully subscribed',
        zh: '您已成功订阅'
      },
      lampac_voice_error: {
        //
        ru: 'Возникла ошибка',
        uk: 'Виникла помилка',
        en: 'An error has occurred',
        zh: '发生了错误'
      },
      lampac_clear_all_marks: {
        //
        ru: 'Очистить все метки',
        uk: 'Очистити всі мітки',
        en: 'Clear all labels',
        zh: '清除所有标签'
      },
      lampac_clear_all_timecodes: {
        //
        ru: 'Очистить все тайм-коды',
        uk: 'Очистити всі тайм-коди',
        en: 'Clear all timecodes',
        zh: '清除所有时间代码'
      },
      lampac_change_balanser: {
        //
        ru: 'Изменить балансер',
        uk: 'Змінити балансер',
        en: 'Change balancer',
        zh: '更改平衡器'
      },
      lampac_balanser_dont_work: {
        //
        ru: 'Поиск на ({balanser}) не дал результатов',
        uk: 'Пошук на ({balanser}) не дав результатів',
        en: 'Search on ({balanser}) did not return any results',
        zh: '搜索 ({balanser}) 未返回任何结果'
      },
      lampac_balanser_timeout: {
        //
        ru: 'Источник будет переключен автоматически через <span class="timeout">10</span> секунд.',
        uk: 'Джерело буде автоматично переключено через <span class="timeout">10</span> секунд.',
        en: 'The source will be switched automatically after <span class="timeout">10</span> seconds.',
        zh: '平衡器将在<span class="timeout">10</span>秒内自动切换。'
      },
      lampac_does_not_answer_text: {
        ru: 'Поиск на ({balanser}) не дал результатов',
        uk: 'Пошук на ({balanser}) не дав результатів',
        en: 'Search on ({balanser}) did not return any results',
        zh: '搜索 ({balanser}) 未返回任何结果'
      }
    });
    // ── UI assets: CSS + Lampa templates ──
    function lampacCssHtml() {
      return [
        '<style>',
        '@charset \'UTF-8\';',
        '/* ── prestige card ── */',
        '.online-prestige {',
        '  position: relative;',
        '  -webkit-border-radius: 0.3em;',
        '  border-radius: 0.3em;',
        '  background-color: rgba(0, 0, 0, 0.3);',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '}',
        '.online-prestige__body {',
        '  padding: 1.2em;',
        '  line-height: 1.3;',
        '  -webkit-box-flex: 1;',
        '  -webkit-flex-grow: 1;',
        '  -moz-box-flex: 1;',
        '  -ms-flex-positive: 1;',
        '  flex-grow: 1;',
        '  position: relative;',
        '}',
        '@media screen and (max-width: 480px) {',
        '  .online-prestige__body {',
        '    padding: 0.8em 1.2em;',
        '  }',
        '}',
        '.online-prestige__img {',
        '  position: relative;',
        '  width: 13em;',
        '  -webkit-flex-shrink: 0;',
        '  -ms-flex-negative: 0;',
        '  flex-shrink: 0;',
        '  min-height: 8.2em;',
        '}',
        '.online-prestige__img > img {',
        '  position: absolute;',
        '  top: 0;',
        '  left: 0;',
        '  width: 100%;',
        '  height: 100%;',
        '  -o-object-fit: cover;',
        '  object-fit: cover;',
        '  -webkit-border-radius: 0.3em;',
        '  border-radius: 0.3em;',
        '  opacity: 0;',
        '  -webkit-transition: opacity 0.3s;',
        '  -o-transition: opacity 0.3s;',
        '  -moz-transition: opacity 0.3s;',
        '  transition: opacity 0.3s;',
        '}',
        '.online-prestige__img--loaded > img {',
        '  opacity: 1;',
        '}',
        '@media screen and (max-width: 480px) {',
        '  .online-prestige__img {',
        '    width: 7em;',
        '    min-height: 6em;',
        '  }',
        '}',
        '.online-prestige__folder {',
        '  padding: 1em;',
        '  -webkit-flex-shrink: 0;',
        '  -ms-flex-negative: 0;',
        '  flex-shrink: 0;',
        '}',
        '.online-prestige__folder > svg {',
        '  width: 4.4em !important;',
        '  height: 4.4em !important;',
        '}',
        '.online-prestige__viewed {',
        '  position: absolute;',
        '  top: 1em;',
        '  left: 1em;',
        '  background: rgba(0, 0, 0, 0.45);',
        '  -webkit-border-radius: 100%;',
        '  border-radius: 100%;',
        '  padding: 0.25em;',
        '  font-size: 0.76em;',
        '}',
        '.online-prestige__viewed > svg {',
        '  width: 1.5em !important;',
        '  height: 1.5em !important;',
        '}',
        '.online-prestige__episode-number {',
        '  position: absolute;',
        '  top: 0;',
        '  left: 0;',
        '  right: 0;',
        '  bottom: 0;',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '  -webkit-box-align: center;',
        '  -webkit-align-items: center;',
        '  -moz-box-align: center;',
        '  -ms-flex-align: center;',
        '  align-items: center;',
        '  -webkit-box-pack: center;',
        '  -webkit-justify-content: center;',
        '  -moz-box-pack: center;',
        '  -ms-flex-pack: center;',
        '  justify-content: center;',
        '  font-size: 2em;',
        '}',
        '.online-prestige__loader {',
        '  position: absolute;',
        '  top: 50%;',
        '  left: 50%;',
        '  width: 2em;',
        '  height: 2em;',
        '  margin-left: -1em;',
        '  margin-top: -1em;',
        '  background: url(./img/loader.svg) no-repeat center center;',
        '  -webkit-background-size: contain;',
        '  -o-background-size: contain;',
        '  background-size: contain;',
        '}',
        '.online-prestige__head,',
        '.online-prestige__footer {',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '  -webkit-box-pack: justify;',
        '  -webkit-justify-content: space-between;',
        '  -moz-box-pack: justify;',
        '  -ms-flex-pack: justify;',
        '  justify-content: space-between;',
        '  -webkit-box-align: center;',
        '  -webkit-align-items: center;',
        '  -moz-box-align: center;',
        '  -ms-flex-align: center;',
        '  align-items: center;',
        '}',
        '.online-prestige__timeline {',
        '  margin: 0.8em 0;',
        '}',
        '.online-prestige__timeline > .time-line {',
        '  display: block !important;',
        '}',
        '.online-prestige__title {',
        '  font-size: 1.7em;',
        '  overflow: hidden;',
        '  -o-text-overflow: ellipsis;',
        '  text-overflow: ellipsis;',
        '  display: -webkit-box;',
        '  -webkit-line-clamp: 1;',
        '  line-clamp: 1;',
        '  -webkit-box-orient: vertical;',
        '}',
        '@media screen and (max-width: 480px) {',
        '  .online-prestige__title {',
        '    font-size: 1.4em;',
        '  }',
        '}',
        '.online-prestige__time {',
        '  padding-left: 2em;',
        '}',
        '.online-prestige__info {',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '  -webkit-box-align: center;',
        '  -webkit-align-items: center;',
        '  -moz-box-align: center;',
        '  -ms-flex-align: center;',
        '  align-items: center;',
        '}',
        '.online-prestige__info > * {',
        '  overflow: hidden;',
        '  -o-text-overflow: ellipsis;',
        '  text-overflow: ellipsis;',
        '  display: -webkit-box;',
        '  -webkit-line-clamp: 1;',
        '  line-clamp: 1;',
        '  -webkit-box-orient: vertical;',
        '}',
        '.online-prestige__info > .online-prestige__tagline {', // so much that the others lose less than a pixel's part
        '  -webkit-flex-shrink: 99999;',
        '  -ms-flex-negative: 99999;',
        '  flex-shrink: 99999;',
        '}',
        '.online-prestige__quality {',
        '  padding-left: 1em;',
        '  white-space: nowrap;',
        '}',
        '.online-prestige__scan-file {',
        '  position: absolute;',
        '  bottom: 0;',
        '  left: 0;',
        '  right: 0;',
        '}',
        '.online-prestige__scan-file .broadcast__scan {',
        '  margin: 0;',
        '}',
        '.online-prestige .online-prestige-split {',
        '  font-size: 0.8em;',
        '  margin: 0 1em;',
        '  -webkit-flex-shrink: 0;',
        '  -ms-flex-negative: 0;',
        '  flex-shrink: 0;',
        '}',
        '.online-prestige.focus::after {',
        '  content: \'\';',
        '  position: absolute;',
        '  top: -0.6em;',
        '  left: -0.6em;',
        '  right: -0.6em;',
        '  bottom: -0.6em;',
        '  -webkit-border-radius: 0.7em;',
        '  border-radius: 0.7em;',
        '  border: solid 0.3em #fff;',
        '  z-index: -1;',
        '  pointer-events: none;',
        '}',
        '.online-prestige + .online-prestige {',
        '  margin-top: 1.5em;',
        '}',
        '.online-prestige--folder .online-prestige__footer {',
        '  margin-top: 0.8em;',
        '}',
        '/* ── watched row ── */',
        '.online-prestige-watched {',
        '  padding: 1em;',
        '}',
        '.online-prestige-watched__icon > svg {',
        '  width: 1.5em;',
        '  height: 1.5em;',
        '}',
        '.online-prestige-watched__body {',
        '  padding-left: 1em;',
        '  padding-top: 0.1em;',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '  -webkit-flex-wrap: wrap;',
        '  -ms-flex-wrap: wrap;',
        '  flex-wrap: wrap;',
        '}',
        '.online-prestige-watched__body > span + span::before {',
        '  content: \' ● \';',
        '  vertical-align: top;',
        '  display: inline-block;',
        '  margin: 0 0.5em;',
        '}',
        '/* ── rate badge ── */',
        '.online-prestige-rate {',
        '  display: -webkit-inline-box;',
        '  display: -webkit-inline-flex;',
        '  display: -moz-inline-box;',
        '  display: -ms-inline-flexbox;',
        '  display: inline-flex;',
        '  -webkit-box-align: center;',
        '  -webkit-align-items: center;',
        '  -moz-box-align: center;',
        '  -ms-flex-align: center;',
        '  align-items: center;',
        '}',
        '.online-prestige-rate > svg {',
        '  width: 1.3em !important;',
        '  height: 1.3em !important;',
        '}',
        '.online-prestige-rate > span {',
        '  font-weight: 600;',
        '  font-size: 1.1em;',
        '  padding-left: 0.7em;',
        '}',
        '/* ── empty / error ── */',
        '.online-empty {',
        '  line-height: 1.4;',
        '}',
        '.online-empty__title {',
        '  font-size: 1.8em;',
        '  margin-bottom: 0.3em;',
        '}',
        '.online-empty__time {',
        '  font-size: 1.2em;',
        '  font-weight: 300;',
        '  margin-bottom: 1.6em;',
        '}',
        '.online-empty__buttons {',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '}',
        '.online-empty__buttons > * + * {',
        '  margin-left: 1em;',
        '}',
        '.online-empty__button {',
        '  background: rgba(0, 0, 0, 0.3);',
        '  font-size: 1.2em;',
        '  padding: 0.5em 1.2em;',
        '  -webkit-border-radius: 0.2em;',
        '  border-radius: 0.2em;',
        '  margin-bottom: 2.4em;',
        '}',
        '.online-empty__button.focus {',
        '  background: #fff;',
        '  color: black;',
        '}',
        '.online-empty__templates .online-empty-template:nth-child(2) {',
        '  opacity: 0.5;',
        '}',
        '.online-empty__templates .online-empty-template:nth-child(3) {',
        '  opacity: 0.2;',
        '}',
        '.online-empty-template {',
        '  background-color: rgba(255, 255, 255, 0.3);',
        '  padding: 1em;',
        '  display: -webkit-box;',
        '  display: -webkit-flex;',
        '  display: -moz-box;',
        '  display: -ms-flexbox;',
        '  display: flex;',
        '  -webkit-box-align: center;',
        '  -webkit-align-items: center;',
        '  -moz-box-align: center;',
        '  -ms-flex-align: center;',
        '  align-items: center;',
        '  -webkit-border-radius: 0.3em;',
        '  border-radius: 0.3em;',
        '}',
        '.online-empty-template > * {',
        '  background: rgba(0, 0, 0, 0.3);',
        '  -webkit-border-radius: 0.3em;',
        '  border-radius: 0.3em;',
        '}',
        '.online-empty-template__ico {',
        '  width: 4em;',
        '  height: 4em;',
        '  margin-right: 2.4em;',
        '}',
        '.online-empty-template__body {',
        '  height: 1.7em;',
        '  width: 70%;',
        '}',
        '.online-empty-template + .online-empty-template {',
        '  margin-top: 1em;',
        '}',
        '</style>'
      ].join('\n');
    }

    var LAMPAC_TEMPLATE_PRESTIGE_FULL = [
      '<div class="online-prestige online-prestige--full selector">',
      '  <div class="online-prestige__img">',
      '    <img alt="">',
      '    <div class="online-prestige__loader"></div>',
      '  </div>',
      '  <div class="online-prestige__body">',
      '    <div class="online-prestige__head">',
      '      <div class="online-prestige__title">{title}</div>',
      '      <div class="online-prestige__time">{time}</div>',
      '    </div>',
      '    <div class="online-prestige__timeline"></div>',
      '    <div class="online-prestige__footer">',
      '      <div class="online-prestige__info">{info}</div>',
      '      <div class="online-prestige__quality">{quality}</div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    var LAMPAC_TEMPLATE_CONTENT_LOADING = [
      '<div class="online-empty">',
      '  <div class="broadcast__scan"><div></div></div>',
      '  <div class="online-empty__templates">',
      '    <div class="online-empty-template selector">',
      '      <div class="online-empty-template__ico"></div>',
      '      <div class="online-empty-template__body"></div>',
      '    </div>',
      '    <div class="online-empty-template">',
      '      <div class="online-empty-template__ico"></div>',
      '      <div class="online-empty-template__body"></div>',
      '    </div>',
      '    <div class="online-empty-template">',
      '      <div class="online-empty-template__ico"></div>',
      '      <div class="online-empty-template__body"></div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    var LAMPAC_TEMPLATE_DOES_NOT_ANSWER = [
      '<div class="online-empty">',
      '  <div class="online-empty__title">',
      '    #{lampac_balanser_dont_work}',
      '  </div>',
      '  <div class="online-empty__time">',
      '    #{lampac_balanser_timeout}',
      '  </div>',
      '  <div class="online-empty__buttons">',
      '    <div class="online-empty__button selector cancel">#{cancel}</div>',
      '    <div class="online-empty__button selector change">#{lampac_change_balanser}</div>',
      '  </div>',
      '  <div class="online-empty__templates">',
      '    <div class="online-empty-template">',
      '      <div class="online-empty-template__ico"></div>',
      '      <div class="online-empty-template__body"></div>',
      '    </div>',
      '    <div class="online-empty-template">',
      '      <div class="online-empty-template__ico"></div>',
      '      <div class="online-empty-template__body"></div>',
      '    </div>',
      '    <div class="online-empty-template">',
      '      <div class="online-empty-template__ico"></div>',
      '      <div class="online-empty-template__body"></div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    var LAMPAC_TEMPLATE_PRESTIGE_RATE = [
      '<div class="online-prestige-rate">',
      '  <svg width="17" height="16" viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.3 14.6 8.6l5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.5l5.9-.9z" fill="currentColor"/></svg>',
      '  <span>{rate}</span>',
      '</div>'
    ].join('\n');

    var LAMPAC_TEMPLATE_PRESTIGE_FOLDER = [
      '<div class="online-prestige online-prestige--folder selector">',
      '  <div class="online-prestige__folder">',
      '    <svg viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.2a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.6.8l1.1 1.5h6.7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
      '  </div>',
      '  <div class="online-prestige__body">',
      '    <div class="online-prestige__head">',
      '      <div class="online-prestige__title">{title}</div>',
      '      <div class="online-prestige__time">{time}</div>',
      '    </div>',
      '    <div class="online-prestige__footer">',
      '      <div class="online-prestige__info">{info}</div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    var LAMPAC_TEMPLATE_PRESTIGE_WATCHED = [
      '<div class="online-prestige online-prestige-watched selector">',
      '  <div class="online-prestige-watched__icon">',
      '    <svg width="21" height="21" viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.5 2.5 4.9-5.2"/></svg>',
      '  </div>',
      '  <div class="online-prestige-watched__body"></div>',
      '</div>'
    ].join('\n');

    Lampa.Template.add('lampac_css', lampacCssHtml());
    $('body').append(Lampa.Template.get('lampac_css', {}, true));

    function resetTemplates() {
      Lampa.Template.add('lampac_prestige_full', LAMPAC_TEMPLATE_PRESTIGE_FULL);
      Lampa.Template.add('lampac_content_loading', LAMPAC_TEMPLATE_CONTENT_LOADING);
      Lampa.Template.add('lampac_does_not_answer', LAMPAC_TEMPLATE_DOES_NOT_ANSWER);
      Lampa.Template.add('lampac_prestige_rate', LAMPAC_TEMPLATE_PRESTIGE_RATE);
      Lampa.Template.add('lampac_prestige_folder', LAMPAC_TEMPLATE_PRESTIGE_FOLDER);
      Lampa.Template.add('lampac_prestige_watched', LAMPAC_TEMPLATE_PRESTIGE_WATCHED);
    }

    var LAMPAC_FULL_CARD_BUTTON = [
      '<div class="full-start__button selector view--online lampac--button" data-subtitle="' +
        manifest.name +
        ' v' +
        manifest.version +
        '">',
      '  <svg viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="m10 8.6 5.4 3.4-5.4 3.4z" fill="currentColor"/></svg>',
      '  <span>#{title_online}</span>',
      '</div>'
    ].join('\n');
    var button = LAMPAC_FULL_CARD_BUTTON; // нужна заглушка, а то при страте лампы говорит пусто
    resetTemplates();

    function addButton(e) {
      if (e.render.find('.lampac--button').length) return;
      var btn = $(Lampa.Lang.translate(button));
      // //console.log(btn.clone().removeClass('focus').prop('outerHTML'))
      btn.on('hover:enter', function () {
        resetTemplates();

        var id = Lampa.Utils.hash(e.movie.number_of_seasons ? e.movie.original_name : e.movie.original_title);
        var all = Lampa.Storage.get('clarification_search', '{}');

        Lampa.Activity.push({
          url: '',
          title: Lampa.Lang.translate('title_online'),
          component: 'lampac',
          search: all[id] ? all[id] : e.movie.title,
          search_one: e.movie.title,
          search_two: e.movie.original_title,
          movie: e.movie,
          page: 1,
          clarification: all[id] ? true : false
        });
      });
      e.render.after(btn);
    }
    Lampa.Listener.follow('full', function (e) {
      if (e.type == 'complite') {
        addButton({
          render: e.object.activity.render().find('.view--torrent'),
          movie: e.data.movie
        });
      }
    });
    try {
      if (Lampa.Activity.active().component == 'full') {
        addButton({
          render: Lampa.Activity.active().activity.render().find('.view--torrent'),
          movie: Lampa.Activity.active().card
        });
      }
    } catch (e) { }
    if (Lampa.Manifest.app_digital >= 177) {
      var balansers_sync = [
        'filmix',
        'filmixtv',
        'fxapi',
        'rezka',
        'pizdatoehd',
        'getstv',
        'kinopub',
        'zetflixdb',
        'collaps',
        'hdvb',
        'kodik',
        'bamboo',
        'eneyida',
        'kinoukr',
        'uafilm',
        'uakino',
        'kinotochka',
        'remux',
        'anilibria',
        'animedia',
        'animego',
        'animevost',
        'animebesst',
        'alloha',
        'aladin',
        'mirage',
        'phantom',
        'animelib',
        'moonanime',
        'vibix',
        'fancdn',
        'cdnvideohub',
        'vokino',
        'hydraflix',
        'videasy',
        'vidsrc',
        'movpi',
        'vidlink',
        'smashystream',
        'autoembed',
        'pidtor',
        'videoseed',
        'iptvonline',
        'veoveo',
        'kinoflix',
        'leproduction',
        'vkmovie',
        'kinogo',
        'kinobase',
        'asiage',
        'geosaitebi',
        'mikai',
        'dreamerscast'
      ];
      balansers_sync.forEach(function (name) {
        Lampa.Storage.sync('online_choice_' + name, 'object_object');
      });
      Lampa.Storage.sync('online_watched_last', 'object_object');
    }
  }
  if (!window.lampac_plugin) startPlugin();
})();
