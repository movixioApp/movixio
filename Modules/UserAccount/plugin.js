(function () {
  'use strict';

  var host = '{localhost}';
  var ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 12a5 5 0 100-10 5 5 0 000 10zM3 21a9 9 0 0118 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function whenReady(cb) {
    if (typeof Lampa !== 'undefined' && Lampa.SettingsApi && Lampa.Storage && Lampa.Lang) cb();
    else setTimeout(function () { whenReady(cb); }, 400);
  }

  whenReady(function () {
    if (window.lampac_useraccount_init) return;
    window.lampac_useraccount_init = true;

    Lampa.Lang.add({
      la_title:     { ru: 'Аккаунт (локальный)', en: 'Account (local)', uk: 'Акаунт (локальний)' },
      la_email:     { ru: 'E-mail', en: 'E-mail', uk: 'E-mail' },
      la_password:  { ru: 'Пароль', en: 'Password', uk: 'Пароль' },
      la_login:     { ru: 'Войти', en: 'Sign in', uk: 'Увійти' },
      la_register:  { ru: 'Регистрация', en: 'Register', uk: 'Реєстрація' },
      la_logout:    { ru: 'Выйти', en: 'Sign out', uk: 'Вийти' },
      la_status:    { ru: 'Текущий аккаунт', en: 'Current account', uk: 'Поточний акаунт' },
      la_tg_login:  { ru: 'Войти через Telegram', en: 'Sign in with Telegram', uk: 'Увійти через Telegram' },
      la_menu:      { ru: 'Вход', en: 'Sign in', uk: 'Вхід' }
    });

    Lampa.SettingsApi.addComponent({
      component: 'localaccount',
      name: Lampa.Lang.translate('la_title'),
      icon: ICON
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { name: 'la_status_view', type: 'static' },
      field: { name: Lampa.Lang.translate('la_status') },
      onRender: function (item) {
        var email = Lampa.Storage.get('account_email', '');
        item.find('.settings-param__value').text(email ? email : '—');
      }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { name: 'online_auto_continue', type: 'trigger', 'default': true },
      field: {
        name: 'Авто-продолжение просмотра',
        description: 'Открыл карточку с историей → сразу запускается плеер с последней секунды и источника'
      }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { type: 'button' },
      field: { name: Lampa.Lang.translate('la_tg_login') },
      onChange: function () { startTelegramLogin(); }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      // values MUST be a string for an input param: SettingsApi.addParam -> Params.select sets
      // values[name]=values, and update$3 does `typeof values[name]=='string' ? key : values[name][key]`.
      // Without it values[name] is undefined and opening the account settings throws (reading '' of undefined).
      param: { name: 'la_email', type: 'input', values: '', 'default': '' },
      field: { name: Lampa.Lang.translate('la_email') }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { name: 'la_password', type: 'input', values: '', 'default': '' },
      field: { name: Lampa.Lang.translate('la_password') }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { type: 'button' },
      field: { name: Lampa.Lang.translate('la_login') },
      onChange: function () { auth('/users/login'); }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { type: 'button' },
      field: { name: Lampa.Lang.translate('la_register') },
      onChange: function () { auth('/users/register'); }
    });

    Lampa.SettingsApi.addParam({
      component: 'localaccount',
      param: { type: 'button' },
      field: { name: Lampa.Lang.translate('la_logout') },
      onChange: function () { logout(); }
    });


    // ---- login icon on the main screen (head, top-right) + left menu ----
    function openLogin() {
      var email = Lampa.Storage.get('account_email', '');
      if (email) Lampa.Noty.show('Вы вошли: ' + email + '. Выход — в Настройки → «Аккаунт (локальный)».');
      else startTelegramLogin();
    }

    function addIcons() {
      // top-right head icon (where an account icon is normally expected)
      if (!window.lampac_login_head && Lampa.Head && Lampa.Head.addIcon) {
        try {
          var ic = Lampa.Head.addIcon(ICON, openLogin);
          if (ic && ic.addClass) ic.addClass('open--localaccount');
          if (ic && ic.closest && ic.closest('.head__actions').length) window.lampac_login_head = true;
        } catch (e) {}
      }
      // left menu item (extra discoverability)
      if (!window.lampac_login_menu && Lampa.Menu && Lampa.Menu.addButton) {
        try {
          var mi = Lampa.Menu.addButton(ICON, Lampa.Lang.translate('la_menu'), openLogin);
          if (mi && mi.closest && mi.closest('.menu__list').length) window.lampac_login_menu = true;
        } catch (e) {}
      }
    }

    Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') addIcons(); });
    if (window.appready) addIcons();

    var _tries = 0;
    var _timer = setInterval(function () {
      _tries++;
      addIcons();
      if ((window.lampac_login_head && window.lampac_login_menu) || _tries > 25) clearInterval(_timer);
    }, 700);


    // ---- email / password ----
    function auth(path) {
      var email = (Lampa.Storage.get('la_email', '') || '').trim();
      var password = Lampa.Storage.get('la_password', '') || '';

      if (!email || !password) { Lampa.Noty.show('Введите e-mail и пароль'); return; }

      var body = 'email=' + encodeURIComponent(email) + '&password=' + encodeURIComponent(password);

      var xhr = new XMLHttpRequest();
      xhr.open('POST', host + path, true);
      xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var j = {};
        try { j = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status === 200 && j.secuses && j.account) applyLogin(j.account);
        else Lampa.Noty.show('Ошибка: ' + (j.message || ('HTTP ' + xhr.status)));
      };
      xhr.onerror = function () { Lampa.Noty.show('Сервер недоступен'); };
      xhr.send(body);
    }


    // ---- Telegram login ----
    function startTelegramLogin() {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', host + '/users/telegram/code', true);
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var j = {};
        try { j = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status === 200 && j.secuses && j.code) showTelegramModal(j);
        else Lampa.Noty.show('Telegram-вход недоступен: ' + (j.status || j.message || ('HTTP ' + xhr.status)));
      };
      xhr.onerror = function () { Lampa.Noty.show('Сервер недоступен'); };
      xhr.send();
    }

    // Load window.qrcode (vender/qrcode) on demand — it isn't in index.html on the web client — then run cb.
    function withQrLib(cb) {
      if (window.qrcode) { cb(); return; }
      try { Lampa.Utils.putScriptAsync([host + '/lampa-main/vender/qrcode/qrcode.js'], cb); }
      catch (e) { cb(); }
    }

    // The bot's link in the Telegram app. On a phone the QR is on the same screen, so a button opens it instead.
    // In the Android app straight through its bridge: Lampa's own openBrowser() asks the app for a newer version.
    function openTelegram(link) {
      try {
        if (typeof AndroidJS !== 'undefined' && AndroidJS.openBrowser) { AndroidJS.openBrowser(link); return; }
      } catch (e) {}
      try { window.open(link, '_blank'); } catch (e) {} // a blocked pop-up leaves the QR and the link on screen
    }

    function showTelegramModal(info) {
      var bot = info.bot ? '@' + info.bot : 'бота';
      var tv = false;
      try { tv = Lampa.Platform.tv(); } catch (e) {}
      var button = info.link && !tv;
      // Compact HORIZONTAL layout (QR left, code+link right) so the whole card fits on screen without
      // overflowing off the bottom. Wraps to vertical on very narrow widths.
      var html = $(
        '<div class="about" style="padding:1.1em 1.3em;max-width:34em;margin:0 auto">' +
          '<div style="font-size:1.25em;text-align:center;margin-bottom:.7em">Вход через Telegram</div>' +
          '<div style="display:flex;align-items:center;justify-content:center;gap:1.1em;flex-wrap:wrap">' +
            (info.link ? '<div class="la-qr" style="width:10em;flex:0 0 auto;background:#fff;padding:.55em;border-radius:.5em;line-height:0"></div>' : '') +
            '<div style="text-align:center;min-width:8em">' +
              '<div style="opacity:.85;font-size:.9em;margin-bottom:.35em">Отсканируйте QR или отправьте код боту <b>' + bot + '</b>:</div>' +
              '<div style="font-size:2.1em;letter-spacing:.15em;font-weight:700;margin:.1em 0">' + info.code + '</div>' +
              (info.link ? '<div style="opacity:.65;font-size:.78em;word-break:break-all">' + info.link + '</div>' : '') +
            '</div>' +
          '</div>' +
          (button ? '<div style="text-align:center;margin-top:1em"><div class="simple-button selector la-tg-open">Открыть Telegram</div></div>' : '') +
          '<div class="tg-status" style="text-align:center;margin-top:.9em;opacity:.75;font-size:.9em">Ожидание подтверждения…</div>' +
        '</div>'
      );

      // Scannable QR of the t.me deep link: one scan opens the bot AND passes ?start=<code>, so the user just
      // taps Start — no manual code entry. Falls back silently to the printed code+link if the lib can't load.
      if (info.link) {
        withQrLib(function () {
          try {
            var el = html.find('.la-qr')[0];
            if (!el || !window.qrcode || !Lampa.Utils || !Lampa.Utils.qrcode) return;
            Lampa.Utils.qrcode(info.link, el);
            var svg = el.querySelector('svg');
            if (svg) { svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block'; }
          } catch (e) {}
        });
      }

      if (button) html.find('.la-tg-open').on('hover:enter', function () { openTelegram(info.link); });

      var attempts = 0;
      var maxAttempts = 100; // ~5 min at 3s, the code's lifetime on the server (going to Telegram and back takes a while)
      var timer = null;

      function stop() { if (timer) { clearInterval(timer); timer = null; } }

      function done() {
        stop();
        Lampa.Modal.close();
        Lampa.Controller.toggle('menu');
      }

      Lampa.Modal.open({
        title: 'Telegram',
        html: html,
        size: 'medium',
        onBack: function () { done(); }
      });

      timer = setInterval(function () {
        attempts++;
        if (attempts > maxAttempts) {
          stop();
          html.find('.tg-status').text('Время истекло. Закройте и попробуйте снова.');
          return;
        }

        var chk = new XMLHttpRequest();
        chk.open('GET', host + '/users/telegram/check?code=' + encodeURIComponent(info.code), true);
        chk.onreadystatechange = function () {
          if (chk.readyState !== 4) return;
          var j = {};
          try { j = JSON.parse(chk.responseText); } catch (e) {}
          if (chk.status === 200 && j.secuses && j.account) {
            stop();
            Lampa.Modal.close();
            applyLogin(j.account);
          } else if (j && j.status === 'expired') {
            stop();
            html.find('.tg-status').text('Код истёк. Закройте и попробуйте снова.');
          }
        };
        chk.send();
      }, 3000);
    }


    // ---- shared ----
    function applyLogin(account) {
      // The `account` object (not just account_email) is what timecode.js reads for identity —
      // set both so bookmarks AND watch-progress key to this account.
      Lampa.Storage.set('account', { email: account.email, token: account.token }, true);
      Lampa.Storage.set('account_email', account.email, true);
      Lampa.Storage.set('la_token', account.token, true);
      Lampa.Storage.set('la_password', '', true);
      Lampa.Storage.set('account_use', false);

      Lampa.Noty.show('Вход выполнен: ' + (account.name || account.email));

      try { Lampa.Listener.send('lampac', { name: 'bookmark_pullFromServer' }); } catch (e) {}
      try { Lampa.Listener.send('lampac', { name: 'timecode_pullFromServer' }); } catch (e) {}

      setTimeout(function () { location.reload(); }, 900);
    }

    function logout() {
      Lampa.Storage.set('account', {}, true);
      Lampa.Storage.set('account_email', '', true);
      Lampa.Storage.set('la_token', '', true);
      Lampa.Noty.show('Выход выполнен');
      setTimeout(function () { location.reload(); }, 600);
    }


    // ---- Гейт: смотреть только после входа (за флагом require_login; по умолчанию ВЫКЛ) ----
    // Оборачиваем Lampa.Player.play — универсальную точку входа ЛЮБОГО просмотра (онлайн, торрент, /gst/,
    // авто-продолжение). Если require_login и пользователь не вошёл — вместо плеера показываем вход (QR/код).
    var REQUIRE_LOGIN = ("{require_login}" === "true");

    function isLoggedIn() {
      try { return !!(Lampa.Storage.get('la_token', '') || Lampa.Storage.get('account_email', '')); }
      catch (e) { return false; }
    }

    function promptLoginToWatch() {
      try { Lampa.Player.close(); } catch (e) {}
      try { Lampa.Noty.show('Войдите в аккаунт, чтобы смотреть'); } catch (e) {}
      try { startTelegramLogin(); } catch (e) {}
    }

    function installWatchGate() {
      if (!REQUIRE_LOGIN) return;
      try {
        if (Lampa.Player && typeof Lampa.Player.play === 'function' && !Lampa.Player.__la_gated) {
          var _origPlay = Lampa.Player.play;
          Lampa.Player.play = function () {
            if (!isLoggedIn()) { promptLoginToWatch(); return; }
            return _origPlay.apply(this, arguments);
          };
          Lampa.Player.__la_gated = true;
        }
      } catch (e) {}
    }

    // Перехват КНОПКИ «Смотреть» (.full-start__button.button--play) и других кнопок запуска: клик по ним у
    // незалогиненного сразу открывает окно входа, не давая даже открыть выбор источника/плеер.
    function openLoginWall() {
      try { Lampa.Noty.show('Войдите в аккаунт, чтобы смотреть'); } catch (e) {}
      try { startTelegramLogin(); } catch (e) {}
    }
    function installButtonGate() {
      if (!REQUIRE_LOGIN || window.__la_btn_gate) return;
      window.__la_btn_gate = true;
      var SEL = '.full-start__button.button--play, .button--play, .full-start__button.view--online, .full-start__button.view--torrent, .full-start-button.button--play';
      // capture-фаза + stopImmediatePropagation -> наш обработчик срабатывает ПЕРВЫМ и гасит штатный запуск
      document.addEventListener('click', function (ev) {
        try {
          if (isLoggedIn()) return;
          var t = ev.target;
          var btn = (t && t.closest) ? t.closest(SEL) : null;
          if (!btn) return;
          ev.preventDefault();
          ev.stopPropagation();
          if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
          openLoginWall();
        } catch (e) {}
      }, true);
    }

    // ставим гейты сразу и повторяем несколько раз (Lampa.Player может появиться позже плагина)
    installWatchGate();
    installButtonGate();
    if (REQUIRE_LOGIN && !isLoggedIn()) {
      var _gtries = 0;
      var _gtimer = setInterval(function () {
        _gtries++;
        installWatchGate();
        installButtonGate();
        if ((Lampa.Player && Lampa.Player.__la_gated) || _gtries > 30) clearInterval(_gtimer);
      }, 500);
    }
  });
})();
