(function () {
    'use strict';

    var unic_id = Lampa.Storage.get('lampac_unic_id', '');
    if (!unic_id) {
      unic_id = Lampa.Utils.uid(8).toLowerCase();
      Lampa.Storage.set('lampac_unic_id', unic_id);
    }
	
	var preview_timer, preview_video;

	function escapeHtml(text) {
		return $('<div></div>').text(text == null ? '' : text).html();
	}
	
	function hidePreview() {
		clearTimeout(preview_timer);

		if (preview_video) {
			  var vid = preview_video.find('video')
			  
			  var pausePromise;

				try{
					pausePromise = vid.pause()
				}
				catch(e){ }

				if (pausePromise !== undefined) {
					pausePromise.then(function(){
						
					})
					.catch(function(e){
						
					});
				}
	
		  preview_video.addClass('hide');
		  preview_video = false;
		}
	  }

	  function preview(target, element) {
		hidePreview();
		preview_timer = setTimeout(function() {
		  if (!element.preview) return;
		  var video = target.find('video');
		  var container = target.find('.dlna-video-preview');

		  if (!video) {
			video = document.createElement('video');
			container = document.createElement('div');
			container.addClass('dlna-video-preview');
			container.style.position = 'absolute';
			container.style.width = '100%';
			container.style.height = '100%';
			container.style.left = '0';
			container.style.top = '0';
			container.style.overflow = 'hidden';
			container.style.borderRadius = '1em';
			video.style.position = 'absolute';
			video.style.width = '100%';
			video.style.height = '100%';
			video.style.left = '0';
			video.style.top = '0';
			video.style.objectFit = 'cover';
			container.append(video);
			target.find('.card__img').after(container);
			video.src = element.preview;
			
			video.addEventListener('ended', function() {
				container.addClass('hide')
				target.find('.card__file-icon').removeClass('hide')
			})
			
			video.addEventListener("playing", function (){
				target.find('.card__file-icon').addClass('hide')
			})

			video.load();
		  }

		  preview_video = container;
		  
		  var playPromise;

			try{
				playPromise = video.play()
			}
			catch(e){ }


			if (playPromise !== undefined) {
				playPromise.then(function(){
					
				})
				.catch(function(e){
					console.log('DLNA','video preview error play', e.message)
				});
			}

		  container.removeClass('hide');
		}, 1500);
	  }
			
    function Dlna(object) {
      var network = new Lampa.Reguest();
      var scroll = new Lampa.Scroll({
        mask: true,
        over: true
      });
      var last;
      var html = $('<div></div>');
      var body = $('<div class="category-full lampac-dnla-files"></div>');
      var head = $('<div class="lampac-dnla-head"></div>');
      var path = [];
      var managers = [];
      var managers_timer;
      var managers_active = false;
      var managers_generation = 0;
      var managers_network = new Lampa.Reguest();
      var empty_start;
      var media_formats = ['asf', 'wmv', 'divx', 'avi', 'mp4', 'm4v', 'mov', '3gp', '3g2', 'mkv', 'trp', 'tp', 'mts', 'mpg', 'mpeg', 'dat', 'vob', 'rm', 'rmvb', 'm2ts', 'ts', 'aac', 'flac', 'mpga', 'mpega', 'mp2', 'm4a', 'oga', 'ogg', 'spx', 'weba', 'wav', 'dif', 'dv', 'fli', 'mpe', 'mpv', 'm4s', 'ogv', 'qt'];
      var icon_back = "<svg width=\"27\" height=\"27\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14.8 5 7.8 12l7 7\"/></svg>";
      var icon_folder = "<svg width=\"43\" height=\"43\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3.5 7.2a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.6.8l1.1 1.5h6.7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z\"/></svg>";
      var icon_play = "<svg width=\"512\" height=\"512\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"m10 8.6 5.4 3.4-5.4 3.4z\" fill=\"currentColor\"/></svg>";
      var icon_file = "<svg width=\"37\" height=\"37\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z\"/><path d=\"M13.8 3.8v4.4h4.4\"/><path d=\"M9 12.4h6M9 16h4\"/></svg>\n    ";
      function account(url) {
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
        return url;
      }
      this.create = function () {
        Lampa.Background.immediately('');
        path.push({
          name: 'Главная',
          url: window.lampac_dlna_adres
        });
        html.append(head);
        html.append(scroll.render());
        scroll.append(body);
        scroll.minus(head);
        this.load(path[path.length - 1].url);
        this.road();
        this.managers();
        return this.render();
      };
      this.road = function () {
        head.empty().append($('<div></div>').text(path.map(function (p) {
          return p.name;
        }).join(' / ')));
      };
      this.clear = function () {
        last = false;
        body.empty();
        scroll.reset();
        this.activity.loader(false);
      };
      this.draw = function (data) {
        empty_start = false;
        this.clear();
        if (path.length > 1) {
          Lampa.Arrays.insert(data, 0, {
            type: 'folder',
            name: 'Назад',
            back: true
          });
        }
        this.append(data);
        this.progress();
        this.activity.toggle();
      };
      this.empty = function (msg) {
        var empty = new Lampa.Empty({
          title: msg ? 'Ошибка' : '',
          descr: msg
        });
        html.empty().append(empty.render());
        empty_start = empty.start.bind(empty);
        this.activity.loader(false);
        this.activity.toggle();
      };
      this.load = function (url) {
        var _this = this;
        this.activity.loader(true);
        network.clear();
        network.timeout(5000);
        network["native"](account(url), function (data) {
          if (path.length == 1 && data.accsdb) {
            _this.empty(data.msg);
          } else if (data.length) _this.draw(data);else _this.empty();
        }, function () {
          if (path.length == 1) {
            _this.empty();
          } else {
            _this.draw([]);
          }
        });
      };
      this.managers = function () {
        var _this2 = this;

        if (managers_active) return;

        managers_active = true;
        var generation = ++managers_generation;

        var update = function update() {
          if (!managers_active || generation != managers_generation) return;

          managers_network.timeout(2000);
          managers_network["native"](account(window.lampac_dlna_adres + '/tracker/managers'), function (data) {
            if (!managers_active || generation != managers_generation) return;

            managers = Array.isArray(data) ? data : [];
            _this2.progress();
            managers_timer = setTimeout(update, managers.length ? 3000 : 10000);
          }, function () {
            if (!managers_active || generation != managers_generation) return;

            managers_timer = setTimeout(update, 10000);
          });
        };

        update();
      };
      this.stopManagers = function () {
        managers_active = false;
        managers_generation++;
        clearTimeout(managers_timer);
        managers_timer = false;
        managers_network.clear();
      };
      this.findManager = function (file_name) {
        var finded;
        var manager = managers.find(function (f) {
          return f.name == file_name || f.infoHash == file_name;
        });
        if (manager){ 
			finded = {
			  percent: manager.partialProgress,
			  speed: manager.monitor.downloadSpeed,
			  hash: manager.infoHash,
			  peers: manager.peers,
			  state: manager.state,
			  files: manager.files
			};
		}
		else {
          for (var m = 0; m < managers.length; m++) {
            if (managers[m].files) {
              var _manager = managers[m].files.find(function (f) {
                return f.path == file_name;
              });
              if (_manager) {
                finded = {
                  percent: _manager.bytesDownloaded / _manager.length * 100,
                  speed: managers[m].monitor.downloadSpeed,
                  hash: managers[m].infoHash,
				  peers: managers[m].peers,
				  state: managers[m].state,
				  files: managers[m].files
                };
              }
            }
          }
        }
        return finded;
      };
	  function speedName(manager) {
        if (manager.speed && manager.state !== 'Paused' && manager.state !== 'Error')
		  return Lampa.Utils.bytesToSize(manager.speed * 8, true);
		if (manager.state == 'Downloading' && manager.peers)
		  return 'peers ' + (manager.peers && manager.peers.available > 0 ? manager.peers.available : 0);
        return manager.state.toLowerCase();
      }
      this.progress = function () {
        var self = this;
        body.find('.card').each(function () {
          var card = $(this);
          var name = card.data('name');
          var manager = self.findManager(name);
          var mahager_card = card.find('.lampac-dlna-manager');
          mahager_card.toggleClass('active', manager ? true : card.data('info') ? true : false);
          if (manager) {
            var percent = Math.round(manager.percent);
            if (isNaN(percent)) percent = 0;
            mahager_card.find('.lampac-dlna-manager__progress > div').css('width', percent + '%');
            mahager_card.find('.lampac-dlna-manager__percent').text(percent + ' %');
            mahager_card.find('.lampac-dlna-manager__speed').text(speedName(manager));
          }
          card.data('download', manager ? (['Stopped','Stopping'].indexOf(manager.state) == -1 ? manager.hash : false) : false);
        });
      };
      this.append = function (data) {
        var _this3 = this;
        data.forEach(function (element) {
          var card = Lampa.Template.get('card', {
            title: escapeHtml(element.type == 'file' && element.episode && element.episode.name ? element.episode.name : element.name)
          });
          card.data('name', element.name);
          var icon = $('<div class="card__file-icon"></div>');
          var exe = (element.path || '').split('.').pop().toLowerCase();
          var play = media_formats.indexOf(exe) >= 0;
          var timeline = Lampa.Timeline.view(Lampa.Utils.hash(element.name));
          icon.append(element.type == 'folder' ? element.back ? icon_back : icon_folder : play ? icon_play : icon_file);
          card.addClass('card--collection');
          card.find('.card__view').append(icon);
          card.find('.card__img').attr('src', element.img ? (element.img.indexOf('tmdb:') !== -1 ? Lampa.TMDB.image(element.img.replace(/^tmdb:/, '')) : account(element.img)) : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E");
          if (element.type == 'file' && element.length > 0) card.find('.card__view').append('<div class="card__type"><div>' + Lampa.Utils.bytesToSize(element.length) + '</div></div>');
          card.find('.card__age').remove();
          card.find('.card__view').append("<div class=\"lampac-dlna-manager\">\n                <div class=\"lampac-dlna-manager__body\">\n                    <div class=\"lampac-dlna-manager__percent\"></div>\n                    <div class=\"lampac-dlna-manager__speed\"></div>\n                </div>\n\n                <div class=\"time-line lampac-dlna-manager__progress\"><div></div></div>\n            </div>");
		  if (element.type == 'folder' && element.length) {
            card.find('.card__view').append('<div class="card__folder-files">' + element.length + '</div>');
          }
		  if (element.type == 'file' && element.tmdb && !_this3.findManager(element.name)) {
			  card.data('info',true);
			  card.find('.lampac-dlna-manager').addClass('active');
			  card.find('.lampac-dlna-manager__percent').text(Lampa.Utils.secondsToTime(((element.episode ? element.episode.runtime : element.tmdb.runtime) || 0) * 60,true));
			  card.find('.lampac-dlna-manager__speed').text(element.s ? 'S-' + element.s + '/E-' + element.e : '');
			  
			  var hash_timeline = Lampa.Utils.hash(element.s ? [element.s,element.e,element.tmdb.original_name].join('') : element.tmdb.original_title);
			  
			  timeline = Lampa.Timeline.view(hash_timeline);
			  
			  card.find('.lampac-dlna-manager__progress').remove();
			  card.find('.lampac-dlna-manager').append(Lampa.Timeline.render(timeline));
            // S1 E1
			// runtime
			// сколько просмотрел или просто отметку что смотрел
          }
          card.on('hover:focus', function () {
            last = card[0];
            scroll.update(card, true);
			preview(card[0], element)
          });
          card.on('hover:enter', function () {
			  hidePreview()
			  // мышью и пальцем hover:focus не приходит, и last остаётся на первой карточке —
			  // после выхода из плеера список отбрасывало в начало
			  last = card[0];
            if (element.type == 'folder') {
              if (element.back) {
                _this3.back();
              } else {
                path.push({
                  name: element.name,
                  url: element.uri
                });
                _this3.load(element.uri);
              }
              _this3.road();
            } else if (play) {
              var subtitles = element.subtitles;
              if (subtitles && Lampa.Arrays.isArray()) {
                subtitles.forEach(function (s) {
                  s.url = account(s.url);
                });
              }
              var video = {
                title: escapeHtml(element.name),
                url: account(element.uri),
                subtitles: subtitles,
                timeline: timeline
              };
              Lampa.Player.play(video);
              Lampa.Player.playlist([video]);
            }
          }).on('hover:long', function () {
            if (!element.back) {
              var download = card.data('download');
			  var manager = _this3.findManager(element.name);
			  var menu = [];
			  
			  if(element.tmdb){
				  menu.push({
					  title: 'Перейти в карточку',
					  action: 'view'
				  });
			  }
			  
			  if(download){
				  if(manager.hash){
					  if(manager.state == 'Paused' || manager.state == 'Error'){
						  menu.push({
							  title: 'Возобновить загрузку',
							  action: 'start'
						  });
					  }
					  else if(manager.state == 'Downloading'){
						  menu.push({
							  title: 'Поставить на паузу',
							  action: 'pause'
						  });
					  }
				  }
				  
				  menu.push({
					  title: 'Остановить загрузку',
					  action: 'stop'
				  });
				  
				  menu.push({
					  title: 'Список загружаемых файлов',
					  action: 'change'
				  });
			  }
			  else{
				  menu.push({
					  title: 'Удалить файл',
					  action: 'delete'
				  });
			  }
			  
              Lampa.Select.show({
                title: 'Действие',
                items: menu,
                onSelect: function onSelect(a) {
					Lampa.Controller.toggle('content');
					
                    if (a.action == 'stop' || a.action == 'start' || a.action == 'pause') {
                      network["native"](account(window.lampac_dlna_adres + '/tracker/'+a.action+'?infohash=' + encodeURIComponent(download)), false, false, {}, {
                        dataType: 'text'
                      });
                    }
					else if (a.action == 'change') {
						var files = manager.files.map(function(fi, i){
							return {
								index: i,
								title: escapeHtml(fi.path),
								checked: fi.priority == 'Normal',
								checkbox: true
							}
						})
						Lampa.Select.show({
							title: 'Файлы',
							items: files,
							onBack: function(){
								var select = files.filter(function (s) {
								  return s.checked;
								}).map(function (s) {
								  return 'indexs=' + s.index;
								}).join('&');
								
								network["native"](account(window.lampac_dlna_adres + '/tracker/changefilepriority?infohash=' + encodeURIComponent(download) + '&' + select), false, false, {}, {
									dataType: 'text'
								});
								
								Lampa.Bell.push({text: 'Успешно'})
					  
								Lampa.Controller.toggle('content');
							}
						})
                    } 
					else if(a.action == 'delete') {
                      var files = body.find('.card');
                      last = files.eq(files.index(card) - 1)[0];
                      card.remove();
                      network["native"](account(window.lampac_dlna_adres + '/delete?path=' + encodeURIComponent(element.path)), false, false, {}, {
                        dataType: 'text'
                      });
                    }
					else if(a.action == 'view'){
						Lampa.Activity.push({
							url: '',
							component: 'full',
							id: element.tmdb.id,
							method: element.tmdb.name ? 'tv' : 'movie',
							card: element.tmdb,
							source: 'tmdb'
						});
					}
                },
                onBack: function onBack() {
                  Lampa.Controller.toggle('content');
                }
              });
            }
          });
          body.append(card);
        });
      };
      this.back = function () {
        if (path.length > 1) {
          path.pop();
          this.load(path[path.length - 1].url);
        } else {
          Lampa.Activity.backward();
        }
      };
      this.start = function () {
        this.managers();

        if (empty_start) {
          empty_start();
          return;
        }

        Lampa.Controller.add('content', {
          toggle: function toggle() {
            Lampa.Controller.collectionSet(scroll.render());
            Lampa.Controller.collectionFocus(last || false, scroll.render());
          },
          left: function left() {
            if (Navigator.canmove('left')) Navigator.move('left');else Lampa.Controller.toggle('menu');
          },
          right: function right() {
            if (Navigator.canmove('right')) Navigator.move('right');
          },
          up: function up() {
            if (Navigator.canmove('up')) Navigator.move('up');else Lampa.Controller.toggle('head');
          },
          down: function down() {
            if (Navigator.canmove('down')) Navigator.move('down');
          },
          back: this.back.bind(this)
        });
        Lampa.Controller.toggle('content');
      };
      this.pause = function () {
        this.stopManagers();
      };
      this.stop = function () {
        this.stopManagers();
      };
      this.render = function () {
        return html;
      };
      this.destroy = function () {
		hidePreview()
        this.stopManagers();
        network.clear();
        scroll.destroy();
        html.remove();
		
      };
    }

    window.lampac_dlna_adres = '{localhost}/dlna';
    function startPlugin() {
      window.plugin_lampac_dlna = true;
      Lampa.Template.add('lampac_dlna_css', "\n        <style>\n        .lampac-dnla-files .card__file-icon{left:50%;top:50%;width:5em;height:5em;margin-left:-2.5em;margin-top:-2.5em;background-color:transparent;-webkit-border-radius:0;border-radius:0;position:absolute}.lampac-dnla-files .card__file-icon>svg{width:5em !important;height:5em !important}.lampac-dnla-files .card__title{word-break:break-all;line-height:1.4;max-height:4.3em}.lampac-dnla-files .card__folder-files{position:absolute;top:50%;left:50%;width:3em;text-align:center;margin-left:-1.5em;margin-top:-0.5em;color:#000;font-size:1.5em;font-weight:700}.lampac-dnla-head{padding:2em 1.5em 1em 1.5em}.lampac-dnla-head>div{font-size:1.4em;font-weight:300;word-break:break-all}.lampac-dlna-manager{display:none;position:absolute;left:0;bottom:0;right:0;padding:1em}.lampac-dlna-manager__body{display:-webkit-box;display:-webkit-flex;display:-moz-box;display:-ms-flexbox;display:flex;-webkit-box-pack:justify;-webkit-justify-content:space-between;-moz-box-pack:justify;-ms-flex-pack:justify;justify-content:space-between}.lampac-dlna-manager.active{display:block}\n        </style>\n    ");
      $('body').append(Lampa.Template.get('lampac_dlna_css', {}, true));
      Lampa.Component.add('lampac_dnla', Dlna);
      function account(url) {
        if (url.indexOf('account_email=') == -1) {
          var email = Lampa.Storage.get('account_email');
          if (email) url = Lampa.Utils.addUrlComponent(url, 'account_email=' + encodeURIComponent(email));
        }
        if (url.indexOf('uid=') == -1) {
          var uid = Lampa.Storage.get('lampac_unic_id', '');
          if (uid) url = Lampa.Utils.addUrlComponent(url, 'uid=' + encodeURIComponent(uid));
        }
        return url;
      }
      function add() {
        var button = $("<li class=\"menu__item selector\" data-action=\"sisi\">\n            <div class=\"menu__ico\">\n                <svg width=\"512\" height=\"512\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3.5 7.2a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.6.8l1.1 1.5h6.7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z\"/></svg>\n            </div>\n            <div class=\"menu__text\">DLNA</div>\n        </li>");
        button.on('hover:enter', function () {
          Lampa.Activity.push({
            url: '',
            title: 'DLNA',
            component: 'lampac_dnla',
            page: 1
          });
        });
        $('.menu .menu__list').eq(0).append(button);
      }
	  function percecing(){
		  var id = Lampa.Utils.uid(4);
		  var start = Date.now();
		  var maxtime = 180000;
		  var timer = setInterval(function(){
			  var percent = Math.min(100,Math.round((Date.now() - start) / maxtime * 100));
			  
			  if(percent == 100) clearInterval(timer);
	
			  Lampa.Processing.push('dlna_download_' + id, percent);
		  },1000);
		  
		  return function(){
			  clearInterval(timer);
			  Lampa.Processing.push('dlna_download_' + id, 100);
		  };
	  }
      if (window.appready) add();else {
        Lampa.Listener.follow('app', function (e) {
          if (e.type == 'ready') add();
        });
      }
      if (Lampa.Manifest.app_digital >= 161) {
        var network = new Lampa.Reguest();
		var timeout = 180000;
        Lampa.Listener.follow('torrent', function (data) {
          if (data.type == 'onlong') {
            var enabled = Lampa.Controller.enabled().name;
            data.menu.push({
              title: 'Загрузить в DLNA',
              onSelect: function onSelect() {
                
                var magnet = data.element.MagnetUri || data.element.Link;
				
				Lampa.Select.show({
					title: 'Действие',
					items: [
						{
							title: 'Все файлы',
							action: 'all'
						},
						{
							title: 'Последние 1-10 файлов',
							action: 'latest'
						},
						{
							title: 'Выбрать файлы',
							action: 'select'
						}
					],
					onSelect: function(a){
						var thumb = '';
						var movie = Lampa.Storage.get('activity').movie;
						if (movie && movie.backdrop_path) {
						  thumb = Lampa.Api.img(movie.backdrop_path, 'w400');
						}
						
						var downloadUri = window.lampac_dlna_adres + '/tracker/download?path=' + encodeURIComponent(magnet) + '&thumb=' + encodeURIComponent(thumb) + '&id=' + movie.id + '&serial=' + (movie.name || movie.original_name ? true : false);
									
						if(a.action == 'all'){
							Lampa.Controller.toggle(enabled);
							
							//var down = percecing();
							network.timeout(timeout);
							network["native"](account(downloadUri), function (result) {
								//down();
								Lampa.Bell.push({text: result.status ? 'Добавлено в загрузку' : 'Ошибка при добавлении в загрузку'});
							  }, function () {
								//down();
								Lampa.Bell.push({text:'Ошибка при добавлении в загрузку'});
							  },{},{timeout:timeout});
						}
						else if(a.action == 'latest'){
							var files = []
							
							for(var i = 1; i <= 10; i++){
								files.push({
									title: i,
									files: i,
									selected: i == 1
								})
							}
							
							Lampa.Select.show({
								title: 'Количество',
								items: files,
								onSelect: function(c){
									Lampa.Controller.toggle(enabled);
									
									//var down = percecing();
									network.timeout(timeout);
									network["native"](account(downloadUri + '&lastCount=' + c.files), function (result) {
										//down();
										Lampa.Bell.push({text: result.status ? 'Добавлено в загрузку' : 'Ошибка при добавлении в загрузку'});
									  }, function () {
										//down();
										Lampa.Bell.push({text:'Ошибка при добавлении в загрузку'});
									  },{},{timeout:timeout});
								},
								onBack: function onBack() {
									Lampa.Controller.toggle(enabled);
								}
							})
							
							
						}
						else{
							Lampa.Controller.toggle(enabled);
							Lampa.Loading.start(function () {
							  network.clear();
							  Lampa.Loading.stop();
							}, 'ожидайте, получение данных занимает несколько минут...');
							
							network.timeout(timeout);
							network["native"](account(window.lampac_dlna_adres + '/tracker/show?path=' + encodeURIComponent(magnet)), function (files) {
							  Lampa.Loading.stop();
							  if (files.length) {
								var items = files.map(function (file, index) {
								  return {
									title: escapeHtml(file.path),
									checkbox: true,
									index: index,
									checked: true
								  };
								});
								Lampa.Arrays.insert(items, 0, {
								  title: 'Начать загрузку'
								});
								Lampa.Select.show({
								  title: 'Выбрать файлы',
								  fullsize: true,
								  items: items,
								  onSelect: function onSelect(a) {
									var select = items.filter(function (s) {
									  return s.checked;
									}).map(function (s) {
									  return 'indexs=' + s.index;
									}).join('&');
									//var down = percecing();
									
									if (select) {
									  Lampa.Controller.toggle(enabled);
									  
									  network.timeout(timeout);
									  network["native"](account(downloadUri + '&' + select), function (result) {
										//down();
										Lampa.Bell.push({text: result.status ? 'Добавлено в загрузку' : 'Ошибка при добавлении в загрузку'});
									  }, function () {
										//down();
										Lampa.Bell.push({text:'Ошибка при добавлении в загрузку'});
									  }, {});
									}
									Lampa.Controller.toggle(enabled);
								  },
								  onBack: function onBack() {
									Lampa.Controller.toggle(enabled);
								  }
								});
							  } else {
								Lampa.Noty.show('Не удалось получить данные');
							  }
							}, function () {
							  Lampa.Loading.stop();
							  Lampa.Noty.show('Не удалось получить данные');
							});
						}
					},
					onBack: function onBack() {
                        Lampa.Controller.toggle(enabled);
                    }
				});
				
                
              }
            });
          }
        });
      }
    }
    if (!window.plugin_lampac_dlna) startPlugin();

})();
