(function () {
  "use strict";

  if (window.WatchTogether_plugin_started) {
    console.log("[WatchTogether]", "Already running.");
    return;
  }
  window.WatchTogether_plugin_started = true;

  var META = {
    name: "WatchTogether",
    version: "2.0.0",
    author: "arabianq, nrsua, levende",
  };

  var DEFAULT_RELAY = "{relay}";
  var DEFAULT_INVITE = "{invite}";
  // Wire-protocol constants shared with all lparty clients (JustPlus etc.) — do not rename.
  var LOBBY_CHANNEL = "lparty-lobby-v1";
  var ROOM_PREFIX = "lparty-r-";

  function slavic(n, one, few, many) {
    var d = n % 10;
    var h = n % 100;
    return (
      n + (d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many)
    );
  }

  var _rawLang = (Lampa.Storage.get("language") || "en").toLowerCase();
  var i18n = {
    uk: {
      menu_title: "WatchTogether",
      settings_title: "WatchTogether",
      param_show_head: "Відображати WatchTogether на головній",
      param_show_head_descr:
        "Кнопка WatchTogether у верхній панелі головного екрана.",
      param_name: "Ім'я користувача",
      param_name_descr:
        "Як вас бачитимуть інші в кімнатах. Якщо очистити - буде згенеровано випадкове ім'я.",
      param_use_pwd: "Використовувати пароль",
      param_use_pwd_descr:
        "Запитувати пароль при створенні кімнати та підставляти у власні кімнати.",
      param_pwd: "Пароль за замовчуванням",
      param_pwd_descr: "Буде використано при створенні кімнат із паролем.",
      param_publish: "Показувати кімнату в списку",
      param_publish_descr:
        "Вимкніть, щоб до вашої кімнати можна було зайти лише за кодом.",
      param_relay: "Адреса реле",
      param_relay_descr: "WebSocket-реле. За замовчуванням " + DEFAULT_RELAY,
      param_invite: "Адреса запрошення",
      param_invite_descr:
        "Базове посилання для QR-коду. За замовчуванням " + DEFAULT_INVITE,
      head_title: "WatchTogether - список кімнат",
      create_btn: "Створити кімнату за посиланням",
      join_code_btn: "Увійти за кодом кімнати",
      full_card_btn: "WatchTogether - Дивитися з друзями",
      settings_open_rooms: "Відкрити список кімнат",
      settings_open_rooms_descr:
        "Показує список доступних кімнат і дозволяє створити свою",
      empty_list: "Відкритих кімнат немає",
      searching: "Пошук кімнат...",
      input_url: "Посилання на потік (m3u8 / mp4)",
      input_room_name: "Назва кімнати",
      input_password: "Пароль кімнати",
      input_join_password: "Введіть пароль кімнати",
      input_room_code: "Код кімнати",
      connecting: "Підключення...",
      create_fail: "Не вдалося створити кімнату",
      create_ok: function (n) {
        return 'Кімнату "' + n + '" створено';
      },
      room_code: function (c) {
        return "Код кімнати: " + c;
      },
      join_ok: function (n) {
        return 'Ви увійшли до кімнати "' + n + '"';
      },
      no_room: "Кімнату не знайдено або невірний пароль",
      no_stream: "У цій кімнаті немає потоку",
      kicked: "Ви увійшли до цієї кімнати з іншого пристрою",
      host_left: "Хост покинув кімнату - перегляд завершено",
      net_err: "Помилка мережі",
      need_url: "Не задано посилання на потік",
      publish_needs_pwd: "Немає у публічному списку: доступ лише за кодом",
      create_from_player: "Поділитися останнім потоком",
      pending_share:
        "Запустіть відтворення - кімнату буде створено автоматично",
      label_owner: "Хост",
      label_members: "Глядачів",
      badge_room: "Кімната",
      badge_viewers: "Глядачів",
      notice_joined: function (n) {
        return n + " приєднався";
      },
      notice_left: function (n) {
        return n + " покинув кімнату";
      },
      notice_paused: function (n) {
        return n + " поставив паузу";
      },
      notice_resumed: function (n) {
        return n + " продовжив відтворення";
      },
      notice_seeked: function (n) {
        return n + " перемотав";
      },
      notice_host_changed: function (n) {
        return "Новий хост: " + n;
      },
      player_create_descr: "Створити кімнату на цей потік",
      player_qr_descr: "Показати QR-код для запрошення друзів",
      qr_title: "Приєднатися до кімнати",
      qr_hint: "Скануйте камерою телефона",
      qr_copy: "Копіювати посилання",
      qr_share: "Поділитися",
      qr_copied: "Посилання скопійовано",
      qr_copy_fail: "Не вдалося скопіювати посилання",
      already_in_room: function (n) {
        return 'Ви вже в кімнаті "' + n + '"';
      },
      leave_btn: "Покинути кімнату",
      left_ok: "Ви покинули кімнату",
      notice_hold: "Пауза - чекаємо, поки всі завантажать буфер",
      notice_go: "Усі готові - продовжуємо",
      room_word: "Кімната",
      wait_connect: "Підключаємося до кімнати…",
      wait_host: "Чекаємо на ведучого…",
      wait_video: "Завантажуємо відео…",
      wait_sync: "Наздоганяємо інших…",
      room_gone: "Кімнату закрито або не знайдено",
      create_title: "Нова кімната",
      opt_public: "Відкрита кімната",
      opt_public_descr: "Її побачать усі у списку кімнат",
      opt_all: "Керують усі",
      opt_all_descr:
        "Пауза, перемотування та серії в усіх глядачів. Вимкнено — керуєте лише ви",
      create_go: "Створити кімнату",
      create_for: function (t) {
        return "Створити кімнату: " + t;
      },
      create_hint: "Увімкніть фільм і натисніть «Дивитися разом» у плеєрі",
      public_rooms: "Відкриті кімнати",
      ctl_by: function (n) {
        return "Керує " + n;
      },
      ctl_got: "Вам передали керування",
      ctl_to: function (n) {
        return "Тепер керує " + n;
      },
      ctl_all_on: "Тепер керують усі",
      ctl_all_off: function (n) {
        return "Тепер керує лише " + n;
      },
      ctl_away: function (n) {
        return n + " перепідключається…";
      },
      ctl_host: "ведучий",
      state_playing: "дивляться",
      state_paused: "на паузі",
      joined_room: function (n, c) {
        return "Ви в кімнаті «" + n + "»" + (c ? " · " + c : "");
      },
      wait_tap: "Натисніть, щоб дивитися",
      login_first: "Увійдіть в акаунт, щоб дивитися разом",
      mode_all: "Керують усі",
      viewers: function (n) {
        return slavic(n, " глядач", " глядачі", " глядачів");
      },
    },
    be: {
      menu_title: "WatchTogether",
      settings_title: "WatchTogether",
      param_show_head: "Паказваць WatchTogether на галоўнай",
      param_show_head_descr:
        "Кнопка WatchTogether у верхняй панэлі галоўнага экрана.",
      param_name: "Імя карыстальніка",
      param_name_descr:
        "Як вас будуць бачыць у пакоях. Калі ачысціць - будзе створана выпадковае імя.",
      param_use_pwd: "Выкарыстоўваць пароль",
      param_use_pwd_descr:
        "Пытацца пароль пры стварэнні пакоя і падстаўляць у свае пакоі.",
      param_pwd: "Пароль па змаўчанні",
      param_pwd_descr: "Будзе выкарыстаны пры стварэнні пакояў з паролем.",
      param_publish: "Паказваць пакой у спісе",
      param_publish_descr:
        "Выключыце, каб у ваш пакой можна было ўвайсці толькі па кодзе.",
      param_relay: "Адрас рэле",
      param_relay_descr: "WebSocket-рэле. Па змаўчанні " + DEFAULT_RELAY,
      param_invite: "Адрас запрашэння",
      param_invite_descr:
        "Базавая спасылка для QR-кода. Па змаўчанні " + DEFAULT_INVITE,
      head_title: "Глядзім разам",
      room_word: "Пакой",
      create_btn: "Стварыць пакой па спасылцы",
      join_code_btn: "Увайсці па кодзе пакоя",
      full_card_btn: "Глядзець разам з сябрамі",
      settings_open_rooms: "Адкрыць спіс пакояў",
      settings_open_rooms_descr:
        "Паказвае спіс даступных пакояў і дазваляе стварыць свой",
      empty_list: "Адкрытых пакояў няма",
      searching: "Пошук пакояў...",
      input_url: "Спасылка на паток (m3u8 / mp4)",
      input_room_name: "Назва пакоя",
      input_password: "Пароль пакоя",
      input_join_password: "Увядзіце пароль пакоя",
      input_room_code: "Код пакоя",
      connecting: "Падключэнне...",
      create_fail: "Не атрымалася стварыць пакой",
      create_ok: function (n) {
        return 'Пакой "' + n + '" створаны';
      },
      room_code: function (c) {
        return "Код пакоя: " + c;
      },
      join_ok: function (n) {
        return 'Вы ўвайшлі ў пакой "' + n + '"';
      },
      no_room: "Пакой не знойдзены або няправільны пароль",
      no_stream: "У гэтым пакоі няма патоку",
      kicked: "Вы ўвайшлі ў пакой з іншай прылады",
      host_left: "Вядучы пакінуў пакой - прагляд завершаны",
      net_err: "Памылка сеткі",
      need_url: "Не зададзена спасылка на паток",
      publish_needs_pwd: "Няма ў адкрытым спісе: доступ толькі па кодзе",
      create_from_player: "Падзяліцца апошнім патокам",
      pending_share:
        "Запусціце прайграванне - пакой будзе створаны аўтаматычна",
      label_owner: "Вядучы",
      label_members: "Гледачоў",
      badge_room: "Пакой",
      badge_viewers: "Гледачоў",
      notice_joined: function (n) {
        return n + " далучыўся";
      },
      notice_left: function (n) {
        return n + " пакінуў пакой";
      },
      notice_paused: function (n) {
        return n + " паставіў паўзу";
      },
      notice_resumed: function (n) {
        return n + " працягнуў прагляд";
      },
      notice_seeked: function (n) {
        return n + " перамотаў";
      },
      notice_host_changed: function (n) {
        return "Новы вядучы: " + n;
      },
      player_create_descr: "Стварыць пакой з гэтым патокам",
      player_qr_descr: "Паказаць QR-код, каб запрасіць сяброў",
      qr_title: "Далучыцца да пакоя",
      qr_hint: "Навядзіце камеру тэлефона",
      qr_copy: "Скапіяваць спасылку",
      qr_share: "Падзяліцца",
      qr_copied: "Спасылка скапіявана",
      qr_copy_fail: "Не атрымалася скапіяваць спасылку",
      already_in_room: function (n) {
        return 'Вы ўжо ў пакоі "' + n + '"';
      },
      leave_btn: "Пакінуць пакой",
      left_ok: "Вы пакінулі пакой",
      notice_hold: "Паўза - чакаем, пакуль усе загрузяць буфер",
      notice_go: "Усе гатовыя - працягваем",
      wait_connect: "Падключаемся да пакоя…",
      wait_host: "Чакаем вядучага…",
      wait_video: "Загружаем відэа…",
      wait_sync: "Даганяем астатніх…",
      room_gone: "Пакой закрыты або не знойдзены",
      create_title: "Новы пакой",
      opt_public: "Адкрыты пакой",
      opt_public_descr: "Яго ўбачаць усе ў спісе пакояў",
      opt_all: "Кіруюць усе",
      opt_all_descr:
        "Паўза, перамотка і серыі ва ўсіх гледачоў. Выключана — кіруеце толькі вы",
      create_go: "Стварыць пакой",
      create_for: function (t) {
        return "Стварыць пакой: " + t;
      },
      create_hint: "Уключыце фільм і націсніце «Глядзець разам» у плэеры",
      public_rooms: "Адкрытыя пакоі",
      ctl_by: function (n) {
        return "Кіруе " + n;
      },
      ctl_got: "Вам перадалі кіраванне",
      ctl_to: function (n) {
        return "Цяпер кіруе " + n;
      },
      ctl_all_on: "Цяпер кіруюць усе",
      ctl_all_off: function (n) {
        return "Цяпер кіруе толькі " + n;
      },
      ctl_away: function (n) {
        return n + " перападключаецца…";
      },
      ctl_host: "вядучы",
      state_playing: "глядзяць",
      state_paused: "на паўзе",
      joined_room: function (n, c) {
        return "Вы ў пакоі «" + n + "»" + (c ? " · " + c : "");
      },
      wait_tap: "Націсніце, каб глядзець",
      login_first: "Увайдзіце ва ўліковы запіс, каб глядзець разам",
      mode_all: "Кіруюць усе",
      viewers: function (n) {
        return slavic(n, " глядач", " гледачы", " гледачоў");
      },
    },
    en: {
      menu_title: "WatchTogether",
      settings_title: "WatchTogether",
      param_show_head: "Show WatchTogether on the main screen",
      param_show_head_descr:
        "WatchTogether button in the top bar of the main screen.",
      param_name: "Display name",
      param_name_descr:
        "How others see you in rooms. Clear it to generate a random name.",
      param_use_pwd: "Use password",
      param_use_pwd_descr:
        "Ask for password when creating a room and prefill your default.",
      param_pwd: "Default password",
      param_pwd_descr: "Used when creating password-protected rooms.",
      param_publish: "List room publicly",
      param_publish_descr: "Turn off to make your room reachable by code only.",
      param_relay: "Relay address",
      param_relay_descr: "WebSocket relay. Default is " + DEFAULT_RELAY,
      param_invite: "Invite address",
      param_invite_descr:
        "Base link used in the QR code. Default is " + DEFAULT_INVITE,
      head_title: "WatchTogether - available rooms",
      room_word: "Room",
      create_btn: "Create room from URL",
      join_code_btn: "Join by room code",
      full_card_btn: "WatchTogether - Watch with friends",
      settings_open_rooms: "Open room browser",
      settings_open_rooms_descr:
        "Shows the list of available rooms and lets you create your own",
      empty_list: "No open rooms",
      searching: "Looking for rooms...",
      input_url: "Stream URL (m3u8 / mp4)",
      input_room_name: "Room name",
      input_password: "Room password",
      input_join_password: "Enter room password",
      input_room_code: "Room code",
      connecting: "Connecting...",
      create_fail: "Failed to create room",
      create_ok: function (n) {
        return 'Room "' + n + '" created';
      },
      room_code: function (c) {
        return "Room code: " + c;
      },
      join_ok: function (n) {
        return 'Joined room "' + n + '"';
      },
      no_room: "Room not found or wrong password",
      no_stream: "This room has no stream",
      kicked: "You joined this room from another device",
      host_left: "Host left the room - session ended",
      net_err: "Network error",
      need_url: "Stream URL is empty",
      publish_needs_pwd: "Not in the public list: access by code only",
      create_from_player: "Share last stream",
      pending_share: "Start playback - the room will be created automatically",
      label_owner: "Host",
      label_members: "Viewers",
      badge_room: "Room",
      badge_viewers: "Viewers",
      notice_joined: function (n) {
        return n + " joined";
      },
      notice_left: function (n) {
        return n + " left the room";
      },
      notice_paused: function (n) {
        return n + " paused";
      },
      notice_resumed: function (n) {
        return n + " resumed playback";
      },
      notice_seeked: function (n) {
        return n + " seeked";
      },
      notice_host_changed: function (n) {
        return "New host: " + n;
      },
      player_create_descr: "Create a room for this stream",
      player_qr_descr: "Show a QR code to invite friends",
      qr_title: "Join the room",
      qr_hint: "Scan with your phone camera",
      qr_copy: "Copy link",
      qr_share: "Share",
      qr_copied: "Link copied",
      qr_copy_fail: "Could not copy the link",
      already_in_room: function (n) {
        return 'You are already in room "' + n + '"';
      },
      leave_btn: "Leave room",
      left_ok: "You left the room",
      notice_hold: "Paused - waiting for everyone to buffer",
      notice_go: "Everyone is ready - resuming",
      wait_connect: "Connecting to the room…",
      wait_host: "Waiting for the host…",
      wait_video: "Loading the video…",
      wait_sync: "Catching up with the room…",
      room_gone: "The room is closed or doesn't exist",
      create_title: "New room",
      opt_public: "Public room",
      opt_public_descr: "Anyone finds it in the room list",
      opt_all: "Everyone controls",
      opt_all_descr: "Anyone may pause, seek and switch episodes. Off: only you do",
      create_go: "Create room",
      create_for: function (t) {
        return "Create a room: " + t;
      },
      create_hint: "Start a movie and press «Watch together» in the player",
      public_rooms: "Public rooms",
      ctl_by: function (n) {
        return "Controlled by " + n;
      },
      ctl_got: "You're in control now",
      ctl_to: function (n) {
        return n + " is in control now";
      },
      ctl_all_on: "Everyone controls now",
      ctl_all_off: function (n) {
        return "Only " + n + " controls now";
      },
      ctl_away: function (n) {
        return n + " is reconnecting…";
      },
      ctl_host: "the host",
      state_playing: "watching",
      state_paused: "paused",
      joined_room: function (n, c) {
        return "You're in «" + n + "»" + (c ? " · " + c : "");
      },
      wait_tap: "Press to watch",
      login_first: "Sign in to watch together",
      mode_all: "Everyone controls",
      viewers: function (n) {
        return n + (n === 1 ? " viewer" : " viewers");
      },
    },
    ru: {
      menu_title: "WatchTogether",
      settings_title: "WatchTogether",
      param_show_head: "Показывать WatchTogether на главной",
      param_show_head_descr:
        "Кнопка WatchTogether в верхней панели главного экрана.",
      param_name: "Имя пользователя",
      param_name_descr:
        "Как вас будут видеть в комнатах. Если очистить - будет сгенерировано случайное имя.",
      param_use_pwd: "Использовать пароль",
      param_use_pwd_descr:
        "Запрашивать пароль при создании комнаты и подставлять в свои комнаты.",
      param_pwd: "Пароль по умолчанию",
      param_pwd_descr: "Будет использоваться при создании комнат с паролем.",
      param_publish: "Показывать комнату в списке",
      param_publish_descr:
        "Выключите, чтобы в вашу комнату можно было войти только по коду.",
      param_relay: "Адрес реле",
      param_relay_descr: "WebSocket-реле. По умолчанию " + DEFAULT_RELAY,
      param_invite: "Адрес приглашения",
      param_invite_descr:
        "Базовая ссылка для QR-кода. По умолчанию " + DEFAULT_INVITE,
      head_title: "Смотрим вместе",
      room_word: "Комната",
      create_btn: "Создать комнату по ссылке",
      join_code_btn: "Войти по коду комнаты",
      full_card_btn: "Смотреть вместе с друзьями",
      settings_open_rooms: "Открыть список комнат",
      settings_open_rooms_descr:
        "Показывает список доступных комнат и позволяет создать свою",
      empty_list: "Открытых комнат нет",
      searching: "Поиск комнат...",
      input_url: "Ссылка на поток (m3u8 / mp4)",
      input_room_name: "Название комнаты",
      input_password: "Пароль комнаты",
      input_join_password: "Введите пароль комнаты",
      input_room_code: "Код комнаты",
      connecting: "Подключение...",
      create_fail: "Не удалось создать комнату",
      create_ok: function (n) {
        return 'Комната "' + n + '" создана';
      },
      room_code: function (c) {
        return "Код комнаты: " + c;
      },
      join_ok: function (n) {
        return 'Вошли в комнату "' + n + '"';
      },
      no_room: "Комната не найдена или неверный пароль",
      no_stream: "В этой комнате нет потока",
      kicked: "Вы вошли в комнату с другого устройства",
      host_left: "Хост покинул комнату - просмотр завершён",
      net_err: "Ошибка сети",
      need_url: "Не задана ссылка на поток",
      publish_needs_pwd: "Нет в публичном списке: доступ только по коду",
      create_from_player: "Поделиться последним потоком",
      pending_share:
        "Запустите воспроизведение - комната будет создана автоматически",
      label_owner: "Хост",
      label_members: "Зрителей",
      badge_room: "Комната",
      badge_viewers: "Зрителей",
      notice_joined: function (n) {
        return n + " присоединился";
      },
      notice_left: function (n) {
        return n + " покинул комнату";
      },
      notice_paused: function (n) {
        return n + " поставил паузу";
      },
      notice_resumed: function (n) {
        return n + " продолжил воспроизведение";
      },
      notice_seeked: function (n) {
        return n + " перемотал";
      },
      notice_host_changed: function (n) {
        return "Новый хост: " + n;
      },
      player_create_descr: "Создать комнату с этим потоком",
      player_qr_descr: "Показать QR-код для приглашения друзей",
      qr_title: "Присоединиться к комнате",
      qr_hint: "Сканируйте камерой телефона",
      qr_copy: "Копировать ссылку",
      qr_share: "Поделиться",
      qr_copied: "Ссылка скопирована",
      qr_copy_fail: "Не удалось скопировать ссылку",
      already_in_room: function (n) {
        return 'Вы уже в комнате "' + n + '"';
      },
      leave_btn: "Покинуть комнату",
      left_ok: "Вы покинули комнату",
      notice_hold: "Пауза - ждём, пока все загрузят буфер",
      notice_go: "Все готовы - продолжаем",
      wait_connect: "Подключаемся к комнате…",
      wait_host: "Ждём ведущего…",
      wait_video: "Загружаем видео…",
      wait_sync: "Догоняем остальных…",
      room_gone: "Комната закрыта или не найдена",
      create_title: "Новая комната",
      opt_public: "Открытая комната",
      opt_public_descr: "Её увидят все в списке комнат",
      opt_all: "Управляют все",
      opt_all_descr:
        "Пауза, перемотка и серии у всех зрителей. Выключено — управляете только вы",
      create_go: "Создать комнату",
      create_for: function (t) {
        return "Создать комнату: " + t;
      },
      create_hint: "Включите фильм и нажмите «Смотреть вместе» в плеере",
      public_rooms: "Открытые комнаты",
      ctl_by: function (n) {
        return "Управляет " + n;
      },
      ctl_got: "Вам передали управление",
      ctl_to: function (n) {
        return "Теперь управляет " + n;
      },
      ctl_all_on: "Теперь управляют все",
      ctl_all_off: function (n) {
        return "Теперь управляет только " + n;
      },
      ctl_away: function (n) {
        return n + " переподключается…";
      },
      ctl_host: "ведущий",
      state_playing: "смотрят",
      state_paused: "на паузе",
      joined_room: function (n, c) {
        return "Вы в комнате «" + n + "»" + (c ? " · " + c : "");
      },
      wait_tap: "Нажмите, чтобы смотреть",
      login_first: "Войдите в аккаунт, чтобы смотреть вместе",
      mode_all: "Управляют все",
      viewers: function (n) {
        return slavic(n, " зритель", " зрителя", " зрителей");
      },
    },
  };
  // a language without a newer phrase takes it in English
  var T = {};
  (function () {
    var base = i18n.en;
    var own = i18n[_rawLang] || base;
    var k;
    for (k in base) if (base.hasOwnProperty(k)) T[k] = base[k];
    for (k in own) if (own.hasOwnProperty(k)) T[k] = own[k];
  })();

  var LOBBY_COLLECT_MS = 1500;
  // a weak network can take seconds for the socket alone
  var JOIN_TIMEOUT_MS = 20000;
  var JOIN_EMPTY_TIMEOUT_MS = 2500;
  // an invitation: the host may be on its way back (a server restart, a dropped connection)
  var JOIN_EMPTY_LINK_MS = 6000;
  // the waiting screen gives way to the player after this, whatever it is doing
  var WAIT_MAX_MS = 25000;
  // how long a joining room waits for Lampa's start page to load before it plays anyway
  var PAGE_SETTLE_MAX_MS = 15000;
  var REJOIN_KEY = "watchtogether_rejoin";
  // an invitation waiting for the account (its login reloads the page)
  var INVITE_KEY = "watchtogether_invite_pending";
  var PING_INTERVAL_MS = 4000;
  // On joining: a quick run of clock pings, so the min-RTT offset is good within a second or two.
  var PING_BURST = 6;
  var PING_BURST_MS = 250;
  var ECHO_TIMEOUT_MS = 15000;
  var RECONNECT_MS = 4000;

  var ROOM_ORPHAN_MS = 20000;
  var EPISODE_SWITCH_MS = 20000;

  var SYNC_HEARTBEAT_MS = 2000;
  var SYNC_TOLERANCE_S = 0.3;
  var SYNC_CORRECT_ON_S = 0.7;
  var SYNC_HARD_SEEK_S = 1.5;
  var SYNC_HARD_SEEK_APPLE_S = 3.0;
  // Apple (no rate nudges): a drift past this, on two heartbeats running, gets one quiet seek - at most every 10 s
  var SYNC_APPLE_DRIFT_S = 0.5;
  var SYNC_APPLE_DRIFT_COOLDOWN_MS = 10000;
  // what a catch-up seek of ours costs here (the seek and its buffering), learned: the next one aims that much ahead
  var seekLeadS = 0.3;
  var leadSeekAt = 0;
  var SEEK_GUARD_MS = 4000;
  // the others jump the moment a seek lands: a scrub ends in one more broadcast this long after its last move
  var SEEK_BROADCAST_MIN_MS = 300;
  var SEEK_MIN_JUMP_S = 1.0;
  var SYNC_RATE_GAIN = 0.1;
  var SYNC_MAX_RATE_OFFSET = 0.1;
  var SYNC_RATE_RESET_MS = 4000;
  var REWIND_GRACE_MS = 2500;

  // Playback speed of the room. Announced in the sp field of
  // state/sync/act/hold/go frames; the rate correction works around this base.
  var roomSpeed = 1.0;

  function applyRoomSpeed(m) {
    if (!m || typeof m.sp !== "number" || !(m.sp >= 0.25 && m.sp <= 4.0))
      return;
    if (Math.abs(m.sp - roomSpeed) < 0.005) return;
    roomSpeed = m.sp;
    var vid = getVideo();
    if (
      vid &&
      canAdjustRate() &&
      !vid._lp_correcting &&
      !isSystemSyncing &&
      Math.abs((vid.playbackRate || 1) - roomSpeed) > 0.01
    ) {
      vid.playbackRate = roomSpeed;
    }
  }

  var HOLD_MAX_MS = 15000;
  var HOLD_BUFFER_S = 6;
  var HOLD_MIN_BUFFER_S = 2;
  var HOLD_STALL_MS = 3000;
  var HOLD_NUDGE_MS = 4000;
  var NO_RANGES = -2;
  var OUT_OF_RANGE = -1;
  var PENDING_SHARE_MS = 300000;
  var SHARE_START_DELAY_MS = 600;
  var HARD_SEEK_COOLDOWN_MS = 3000;
  var PENDING_ACT_MAX_MS = 15000;
  var RECONNECT_HELLO_MS = 60000;
  var LOG_LIMIT = 400;

  var logRing = [];

  var playerLaunch = Lampa.Storage.get("watchtogether_player", "inner");

  function lplog() {
    var text = Array.prototype.slice.call(arguments).join(" ");
    var stamp = new Date().toISOString().substr(11, 12);

    logRing.push(stamp + "  " + text);
    if (logRing.length > LOG_LIMIT) logRing.shift();

    return text;
  }

  var pid = Lampa.Storage.get("watchtogether_pid", "");
  if (!pid) {
    pid = Lampa.Utils.uid(12).toLowerCase();
    Lampa.Storage.set("watchtogether_pid", pid);
  }

  // Proves the pid to the server, which keeps a room's rights (who drives it) by pid. Never shown to anyone.
  var authKey = String(Lampa.Storage.get("watchtogether_key", "") || "");
  if (authKey.length < 16) {
    authKey = Lampa.Utils.uid(24) + Lampa.Utils.uid(8);
    Lampa.Storage.set("watchtogether_key", authKey);
  }

  var NAME_ADJECTIVES = [
    "Amber",
    "Arctic",
    "Atomic",
    "Brave",
    "Bright",
    "Calm",
    "Chilly",
    "Clever",
    "Cosmic",
    "Crimson",
    "Curious",
    "Dizzy",
    "Dusty",
    "Electric",
    "Emerald",
    "Fancy",
    "Fearless",
    "Frosty",
    "Fuzzy",
    "Gentle",
    "Golden",
    "Happy",
    "Hidden",
    "Humble",
    "Indigo",
    "Iron",
    "Jolly",
    "Lively",
    "Lucky",
    "Lunar",
    "Magic",
    "Marble",
    "Mighty",
    "Mystic",
    "Neon",
    "Nimble",
    "Noble",
    "Northern",
    "Plasma",
    "Polar",
    "Quiet",
    "Rapid",
    "Retro",
    "Royal",
    "Rusty",
    "Scarlet",
    "Shiny",
    "Silent",
    "Silver",
    "Sleepy",
    "Snowy",
    "Solar",
    "Sunny",
    "Swift",
    "Thunder",
    "Tiny",
    "Turbo",
    "Velvet",
    "Vivid",
    "Wild",
  ];

  var NAME_NOUNS = [
    "Badger",
    "Bandit",
    "Bear",
    "Beaver",
    "Bison",
    "Camel",
    "Captain",
    "Cheetah",
    "Comet",
    "Condor",
    "Cookie",
    "Coyote",
    "Crane",
    "Dingo",
    "Dolphin",
    "Donkey",
    "Dragon",
    "Eagle",
    "Falcon",
    "Ferret",
    "Fox",
    "Gecko",
    "Ghost",
    "Gibbon",
    "Griffin",
    "Hamster",
    "Hawk",
    "Hedgehog",
    "Heron",
    "Husky",
    "Ibex",
    "Jaguar",
    "Kitten",
    "Koala",
    "Kraken",
    "Lemur",
    "Leopard",
    "Lion",
    "Llama",
    "Lynx",
    "Mammoth",
    "Marmot",
    "Meteor",
    "Monkey",
    "Moose",
    "Narwhal",
    "Ninja",
    "Nomad",
    "Ocelot",
    "Octopus",
    "Osprey",
    "Otter",
    "Owl",
    "Panda",
    "Panther",
    "Parrot",
    "Pelican",
    "Penguin",
    "Pilot",
    "Pirate",
    "Puffin",
    "Puma",
    "Rabbit",
    "Raccoon",
    "Ranger",
    "Raven",
    "Rhino",
    "Robot",
    "Rocket",
    "Salmon",
    "Seal",
    "Shark",
    "Sparrow",
    "Tiger",
    "Toucan",
    "Turtle",
    "Viking",
    "Walrus",
    "Wizard",
    "Wolf",
    "Wombat",
    "Yeti",
    "Zebra",
  ];

  function pickOne(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  // an adjective and an animal that agree ("Смелый Барсук")
  var NAME_ADJECTIVES_RU = [
    "Смелый", "Тихий", "Быстрый", "Весёлый", "Хитрый", "Добрый", "Ловкий", "Мудрый", "Яркий", "Звёздный",
    "Северный", "Солнечный", "Лунный", "Бодрый", "Отважный", "Ясный", "Шустрый", "Сонный", "Важный", "Пушистый",
  ];
  var NAME_NOUNS_RU = [
    "Барсук", "Енот", "Лис", "Волк", "Медведь", "Ёж", "Заяц", "Бобр", "Филин", "Сокол", "Кит", "Тигр", "Лев",
    "Пингвин", "Дельфин", "Ястреб", "Олень", "Кот", "Хомяк", "Суслик", "Тюлень", "Орёл", "Жираф", "Слон", "Бизон",
  ];

  function russianScreen() {
    return _rawLang === "ru" || _rawLang === "be";
  }

  function randomDisplayName() {
    if (russianScreen())
      return pickOne(NAME_ADJECTIVES_RU) + " " + pickOne(NAME_NOUNS_RU);
    return (
      pickOne(NAME_ADJECTIVES) +
      pickOne(NAME_NOUNS) +
      (10 + Math.floor(Math.random() * 90))
    );
  }

  function getDisplayName() {
    var custom = (Lampa.Storage.get("watchtogether_display_name", "") || "")
      .toString()
      .trim();
    // made up here earlier in English ("SwiftOtter42"), shown on a Russian screen: a Russian one instead
    if (custom && russianScreen() && /^[A-Z][a-z]+[A-Z][a-z]+\d\d$/.test(custom))
      custom = "";
    if (!custom) {
      custom = randomDisplayName();
      Lampa.Storage.set("watchtogether_display_name", custom);
      lplog("display name generated: " + custom);
    }
    return custom;
  }

  function isUsePassword() {
    return Lampa.Storage.field("watchtogether_use_password") === true;
  }

  function getDefaultPassword() {
    return (
      Lampa.Storage.get("watchtogether_default_password", "") || ""
    ).toString();
  }

  function isPublish() {
    return Lampa.Storage.field("watchtogether_publish") !== false;
  }

  function isShowHead() {
    return Lampa.Storage.get("watchtogether_show_head", "true") === true;
  }

  function getRelay() {
    var v = (Lampa.Storage.get("watchtogether_relay", "") || "")
      .toString()
      .trim();
    if (!v) v = DEFAULT_RELAY;
    if (v.charAt(v.length - 1) !== "/") v += "/";
    return v;
  }

  function getInvite() {
    var v = (Lampa.Storage.get("watchtogether_invite", "") || "")
      .toString()
      .trim();
    // an address kept from when invitations opened a page of their own: now they open Lampa itself
    v = v.replace(/watch_together\/?$/, "");
    return v || DEFAULT_INVITE;
  }

  function safe(s) {
    return (s + "").replace(/[<>&"']/g, function (c) {
      return "&#" + c.charCodeAt(0) + ";";
    });
  }

  var uiPrevController = "content";

  function controllerName() {
    try {
      var e = Lampa.Controller.enabled();
      return (e && e.name) || "";
    } catch (err) {
      return "";
    }
  }

  function rememberController() {
    var name = controllerName();
    if (
      name &&
      name !== "select" &&
      name !== "keybord" &&
      name !== "settings_input"
    )
      uiPrevController = name;
    return uiPrevController;
  }

  function restoreController(name) {
    var target = name || uiPrevController || "content";

    if (target === "content" && playerIsOpen()) target = "player";

    try {
      Lampa.Controller.toggle(target);
      if (controllerName() === target) return;
    } catch (err) {}

    if (playerIsOpen()) {
      try {
        Lampa.Controller.toggle("player");
      } catch (err) {}
      if (controllerName() === "player") return;
    }

    try {
      Lampa.Controller.toggle("content");
    } catch (err) {}
  }

  function askInput(params, done) {
    Lampa.Input.edit(
      {
        title: params.title,
        value: params.value || "",
        free: true,
        nosave: true,
      },
      function (value) {
        restoreController();
        done(value);
      }
    );
  }

  function closeSettings() {
    var guard = 0;
    while ($("body").hasClass("settings--open") && guard++ < 4) {
      var name = controllerName();
      if (name !== "settings" && name !== "settings_component") break;
      try {
        Lampa.Controller.back();
      } catch (err) {
        break;
      }
    }
  }

  function playerIsOpen() {
    try {
      if (Lampa.Player && typeof Lampa.Player.opened === "function")
        return !!Lampa.Player.opened();
    } catch (err) {}
    return !!document.querySelector(".player");
  }

  var SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  function sha256hex(str) {
    var msg = unescape(encodeURIComponent(str));
    var len = msg.length;
    var bitLen = len * 8;
    var blocks = (((len + 8) >> 6) + 1) * 16;
    var w = [];
    var i, j;

    for (i = 0; i < blocks; i++) w[i] = 0;
    for (i = 0; i < len; i++)
      w[i >> 2] |= (msg.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
    w[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
    w[blocks - 1] = bitLen;

    var H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
      0x1f83d9ab, 0x5be0cd19,
    ];
    var m = [];

    function rr(v, n) {
      return (v >>> n) | (v << (32 - n));
    }

    for (i = 0; i < blocks; i += 16) {
      var a = H[0],
        b = H[1],
        c = H[2],
        d = H[3],
        e = H[4],
        f = H[5],
        g = H[6],
        h = H[7];

      for (j = 0; j < 64; j++) {
        if (j < 16) {
          m[j] = w[i + j] | 0;
        } else {
          var s0 = rr(m[j - 15], 7) ^ rr(m[j - 15], 18) ^ (m[j - 15] >>> 3);
          var s1 = rr(m[j - 2], 17) ^ rr(m[j - 2], 19) ^ (m[j - 2] >>> 10);
          m[j] = (m[j - 16] + s0 + m[j - 7] + s1) | 0;
        }
        var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + SHA_K[j] + m[j]) | 0;
        var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;

        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }

      H[0] = (H[0] + a) | 0;
      H[1] = (H[1] + b) | 0;
      H[2] = (H[2] + c) | 0;
      H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0;
      H[5] = (H[5] + f) | 0;
      H[6] = (H[6] + g) | 0;
      H[7] = (H[7] + h) | 0;
    }

    var out = "";
    for (i = 0; i < 8; i++) {
      for (j = 3; j >= 0; j--) {
        var byte = (H[i] >>> (j * 8)) & 0xff;
        out += (byte < 16 ? "0" : "") + byte.toString(16);
      }
    }
    return out;
  }

  function roomChannel(roomId, password) {
    return (
      ROOM_PREFIX +
      sha256hex((roomId || "").toUpperCase() + "|" + (password || "")).substr(
        0,
        24
      )
    );
  }

  function newRoomId() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var id = "";
    for (var i = 0; i < 6; i++)
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    return id;
  }

  function Sock(opts) {
    var self = this;
    this.channel = opts.channel;
    this.alias = opts.alias || "";
    this.echo = !!opts.echo;
    this.onEvent = opts.onEvent || function () {};
    this.reconnect = !!opts.reconnect;
    this.ws = null;
    this.uid = null;
    this.members = [];
    this.closed = false;
    this.retryTimer = null;
    this.fails = 0;

    this.url = function () {
      var q = "announce=true&list=true";
      if (self.echo) q += "&echo=true";
      if (self.alias) q += "&as=" + encodeURIComponent(self.alias);
      return getRelay() + encodeURIComponent(self.channel) + "?" + q;
    };

    this.open = function () {
      if (self.closed) return;
      if (self.ws && (self.ws.readyState === 0 || self.ws.readyState === 1))
        return;

      try {
        self.ws = new WebSocket(self.url());
      } catch (err) {
        self.scheduleRetry();
        return;
      }

      self.ws.onopen = function () {
        self.fails = 0;
        console.log("[WatchTogether] ws open", self.channel);
        self.onEvent({ kind: "open" });
      };

      self.ws.onmessage = function (e) {
        var d;
        try {
          d = JSON.parse(e.data);
        } catch (err) {
          return;
        }
        if (!d) return;

        if (d.type === "join") {
          if (d.self) {
            self.uid = d.uid;
            self.members = [];
            var list = d.users || [];
            for (var i = 0; i < list.length; i++) {
              if (!self.findMember(list[i].uid))
                self.members.push({
                  uid: list[i].uid,
                  alias: list[i].alias || "",
                });
            }
            if (!self.findMember(self.uid))
              self.members.push({ uid: self.uid, alias: self.alias });
            self.onEvent({
              kind: "ready",
              date: d.date,
              total: d.total,
              members: self.members,
            });
          } else {
            if (!self.findMember(d.uid))
              self.members.push({ uid: d.uid, alias: d.alias || "" });
            self.onEvent({
              kind: "join",
              date: d.date,
              uid: d.uid,
              alias: d.alias || "",
              total: d.total,
            });
          }
          return;
        }

        if (d.type === "leave") {
          for (var k = self.members.length - 1; k >= 0; k--) {
            if (self.members[k].uid === d.uid) self.members.splice(k, 1);
          }
          self.onEvent({
            kind: "leave",
            date: d.date,
            uid: d.uid,
            alias: d.alias || "",
            total: d.total,
          });
          return;
        }

        if (d.type === "error") {
          console.log("[WatchTogether] relay error:", d.message);
          self.onEvent({ kind: "error", date: d.date, text: d.message });
          return;
        }

        if (d.message && typeof d.message === "object") {
          self.onEvent({
            kind: "msg",
            date: d.date,
            uid: d.uid,
            alias: d.alias || "",
            msg: d.message,
            mine: d.uid === self.uid,
          });
        }
      };

      self.ws.onclose = function () {
        console.log(
          "[WatchTogether] ws close",
          self.channel,
          self.closed ? "(by us)" : "(remote)"
        );
        self.uid = null;
        self.members = [];
        self.onEvent({ kind: "close" });
        self.scheduleRetry();
      };

      self.ws.onerror = function () {};
    };

    // 1 s, 2 s, then every RECONNECT_MS: a blip is over quickly, a dead network isn't hammered
    this.scheduleRetry = function () {
      if (!self.reconnect || self.closed) return;
      if (self.retryTimer) clearTimeout(self.retryTimer);
      var delay = Math.min(RECONNECT_MS, 1000 * Math.pow(2, self.fails));
      self.fails++;
      self.retryTimer = setTimeout(function () {
        self.retryTimer = null;
        self.open();
      }, delay);
    };

    this.findMember = function (uid) {
      for (var i = 0; i < self.members.length; i++)
        if (self.members[i].uid === uid) return self.members[i];
      return null;
    };

    this.alive = function () {
      return !!self.ws && self.ws.readyState === 1;
    };

    this.send = function (obj) {
      if (!self.alive()) return false;
      try {
        self.ws.send(JSON.stringify(obj));
        return true;
      } catch (err) {
        return false;
      }
    };

    this.close = function () {
      self.closed = true;
      if (self.retryTimer) {
        clearTimeout(self.retryTimer);
        self.retryTimer = null;
      }
      if (self.ws) {
        try {
          self.ws.close();
        } catch (err) {}
        self.ws = null;
      }
    };
  }

  var room = null;
  var lobbyHost = null;
  var inRoom = false;
  var joining = false;
  var joinTimer = null;

  var currentRoomId = null;
  var currentRoomPassword = "";
  var currentRoomName = "";
  var currentRoomOwner = null;
  var currentRoomMeta = {
    title: "",
    poster: "",
    url: "",
    tmdb_id: 0,
    source: "",
    type: "",
  };

  var pidByUid = {};

  // A managed room (made by this plugin): the server keeps its rights. Who made it, who drives it (play, pause,
  // seek, episodes), whether everyone may, who is in - as the server last said (ctl frames).
  var roomManaged = false;
  var roomMode = "one";
  var roomPublic = false;
  var roomCreator = "";
  var roomCreatorName = "";
  var roomController = "";
  var roomControllerName = "";
  var controllerAway = false;
  var roomPeople = [];
  var roomArt = { backdrop: "", logo: "", duration: 0 };
  // the room's clock as last heard: where a follower that moved its player itself goes back to
  var lastRoomSync = null;
  // the player-ui asks for its creation panel (a room offered from a card's menu)
  var offerCreate = false;
  var unloading = false;
  // the episode a member's player switches to came from the room, not from its own playlist
  var remoteSwitch = false;

  var episodeSwitchAt = 0;
  var roomAliveAt = 0;

  function markEpisodeSwitch() {
    episodeSwitchAt = Date.now();
  }
  function clearEpisodeSwitch() {
    episodeSwitchAt = 0;
  }
  function isEpisodeSwitching() {
    return (
      episodeSwitchAt > 0 && Date.now() - episodeSwitchAt < EPISODE_SWITCH_MS
    );
  }

  var serverTimeOffset = 0;
  var pingSamples = [];
  var echoSeq = 0;
  var echoPending = {};
  var pingTimer = null;
  var watchdogTimer = null;

  var isSystemSyncing = false;
  var lastUserActionTime = 0;
  var rewindUntil = 0;
  var lastHardSeekAt = 0;
  var knownPids = {};

  var holdActive = false;
  var holdPosition = 0;
  var holdWaiting = {};
  var holdReadySent = false;
  var holdTimer = null;
  var holdBufferSeen = -1;
  var holdBufferAt = 0;
  var holdNudgeDone = false;
  var initialSyncLock = false;
  var targetInitialState = null;
  var expectedState = { seek: -1, play: false, pause: false };

  var lastStreamUrl = null;
  var lastStreamTitle = null;
  var pendingShareCard = null;
  var pendingShareAt = 0;
  var lastViewedCard = null;

  function serverNow() {
    return Date.now() + serverTimeOffset;
  }

  function iAmHost() {
    return !!currentRoomOwner && currentRoomOwner === pid;
  }

  function memberCount() {
    return room ? room.members.length : 0;
  }

  // Play, pause, seek and episodes: everyone's in an unmanaged room or when all drive, else the controller's.
  function canControl() {
    return !inRoom || !roomManaged || roomMode === "all" || roomController === pid;
  }

  function isLocked() {
    return inRoom && roomManaged && !canControl();
  }

  function controllerLabel() {
    return roomControllerName || T.ctl_host;
  }

  function sendAuth() {
    if (room && room.alive())
      room.send({ t: "auth", u: pid, ak: authKey, n: getDisplayName() });
  }

  // who is in, as the server lists them; this device first
  function people() {
    var list = [];
    var me = null;
    for (var i = 0; i < roomPeople.length; i++) {
      var p = roomPeople[i];
      var item = {
        pid: p.pid,
        name: p.name || "",
        me: p.pid === pid,
        controller: p.pid === roomController,
        creator: p.pid === roomCreator,
      };
      if (item.me) me = item;
      else list.push(item);
    }
    if (me) list.unshift(me);
    return list;
  }

  // the last choices on the creation panel
  function roomDefaults() {
    return {
      pub: Lampa.Storage.get("watchtogether_room_pub", "false") === true ||
        Lampa.Storage.get("watchtogether_room_pub", "false") === "true",
      mode: Lampa.Storage.get("watchtogether_room_mode", "one") === "all" ? "all" : "one",
    };
  }

  function saveRoomDefaults(o) {
    Lampa.Storage.set("watchtogether_room_pub", o.pub ? "true" : "false");
    Lampa.Storage.set("watchtogether_room_mode", o.mode === "all" ? "all" : "one");
  }

  // the backdrop and logo the player-ui shows for what plays (for the room list and the waiting screen)
  function playerArt() {
    var a = window.lampac_player_art || {};
    return {
      backdrop: String(a.poster || ""),
      logo: String(a.logo || ""),
      duration: roomArt.duration || 0,
    };
  }

  var lockNoticeAt = 0;
  function lockNotice() {
    if (Date.now() - lockNoticeAt < 4000) return;
    lockNoticeAt = Date.now();
    Lampa.Noty.show(T.ctl_by(controllerLabel()));
  }

  // A follower moved its player itself (a key the player-ui doesn't own, a native control): straight back to
  // where the room is, without a word to the others.
  function snapToRoom(notice) {
    if (notice) lockNotice();
    var vid = getVideo();
    if (!vid || !lastRoomSync) return;
    isSystemSyncing = true;
    applySync(
      vid,
      lastRoomSync.state,
      lastRoomSync.position,
      lastRoomSync.atServerTime,
      true
    );
    setTimeout(function () {
      isSystemSyncing = false;
    }, 500);
  }

  // The host's clock. A host stuck loading reads as paused, so nobody runs on ahead of it.
  function hostLiveState(vid) {
    if (!vid || vid.paused) return "paused";
    if (
      (vid._lp_buffering || vid.readyState < 3) &&
      vid._lp_wait_at &&
      Date.now() - vid._lp_wait_at > 1200
    )
      return "paused";
    return "playing";
  }

  function rememberRejoin() {
    try {
      sessionStorage.setItem(REJOIN_KEY, roomMarker());
    } catch (err) {}
  }

  function forgetRejoin() {
    try {
      sessionStorage.removeItem(REJOIN_KEY);
    } catch (err) {}
  }

  // The /gst/ address a host plays is its own task: it dies with the host's player and is rebuilt under a new
  // id. Members get the start address instead: the same source, one task for the whole room (uid wt<room>),
  // rebuilt by the server whenever it is gone. The host's account stays out of it.
  function shareUrl(url, roomId) {
    url = String(url || "");
    if (!roomId || url.indexOf("/gst/") === -1) return url;
    var raw = "";
    var audio = 0;
    var m = url.match(/[?&]linkencode=([^&#]+)/);
    if (m) {
      try {
        raw = Lampa.Base64.decode(decodeURIComponent(m[1]));
      } catch (err) {
        raw = "";
      }
    }
    if (!raw) raw = String(window.lampac_gst_source || "");
    if (!raw) return url;
    var a = url.match(/[?&]audio=(\d+)/);
    if (a) audio = parseInt(a[1], 10) || 0;
    raw = raw.replace(/&(preload|stat|m3u)/g, "&play");
    return (
      serverOrigin() +
      "/gst/start.m3u8?linkencode=" +
      encodeURIComponent(Lampa.Base64.encode(raw)) +
      "&uid=wt" +
      encodeURIComponent(String(roomId).toUpperCase()) +
      "&audio=" +
      audio
    );
  }

  function serverOrigin() {
    var o = getInvite().match(/^https?:\/\/[^/]+/);
    return o ? o[0] : location.protocol + "//" + location.host;
  }

  function getTmdbId(card) {
    if (!card) return 0;
    return card.id || card.tmdb_id || 0;
  }

  function getCardPoster(card) {
    if (!card) return "";
    if (card.poster_path)
      return "https://image.tmdb.org/t/p/w300" + card.poster_path;
    return card.img || card.background_image || "";
  }

  function expectedPositionNow(state, basePosition, atServerTime) {
    if (state !== "playing" || !atServerTime || atServerTime <= 0)
      return basePosition;
    var elapsedSec = (serverNow() - atServerTime) / 1000;
    if (elapsedSec < 0 || elapsedSec > 3600) return basePosition;
    return basePosition + elapsedSec;
  }

  function roomSend(obj) {
    if (!room || !room.alive()) return false;
    obj.u = pid;
    obj.k = ++echoSeq;
    echoPending[obj.k] = Date.now();
    return room.send(obj);
  }

  function handleEcho(key, serverDate) {
    var t0 = echoPending[key];
    if (!t0) return;
    delete echoPending[key];

    var t1 = Date.now();
    var rtt = t1 - t0;
    var offset = serverDate + rtt / 2 - t1;

    pingSamples.push({ offset: offset, rtt: rtt });
    if (pingSamples.length > 8) pingSamples.shift();

    var best = pingSamples[0];
    for (var i = 1; i < pingSamples.length; i++)
      if (pingSamples[i].rtt < best.rtt) best = pingSamples[i];
    serverTimeOffset = best.offset;
  }

  var burstTimers = [];
  function pingBurst() {
    for (var i = 0; i < burstTimers.length; i++) clearTimeout(burstTimers[i]);
    burstTimers = [];
    for (var n = 1; n <= PING_BURST; n++)
      burstTimers.push(
        setTimeout(function () {
          if (room && room.alive()) roomSend({ t: "ping" });
        }, n * PING_BURST_MS)
      );
  }

  function startClockTimers() {
    stopClockTimers();
    pingTimer = setInterval(function () {
      if (room && room.alive()) roomSend({ t: "ping" });
    }, PING_INTERVAL_MS);

    watchdogTimer = setInterval(function () {
      if (!room || !room.alive()) return;
      var now = Date.now();
      for (var key in echoPending) {
        if (!echoPending.hasOwnProperty(key)) continue;
        if (now - echoPending[key] > ECHO_TIMEOUT_MS) {
          console.log(
            "[WatchTogether]",
            lplog("echo watchdog timeout - forcing reconnect")
          );
          echoPending = {};
          try {
            room.ws.close();
          } catch (err) {}
          return;
        }
      }
    }, 5000);
  }

  function stopClockTimers() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (watchdogTimer) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
  }

  function buildAd() {
    return {
      id: currentRoomId,
      name: currentRoomName,
      title: currentRoomMeta.title || "",
      poster: currentRoomMeta.poster || "",
      owner: getDisplayName(),
      members: memberCount(),
      pwd: currentRoomPassword ? 1 : 0,
      tmdb: currentRoomMeta.tmdb_id || 0,
      type: currentRoomMeta.type || "movie",
    };
  }

  function startLobbyAgent() {
    stopLobbyAgent();
    // the server lists managed rooms itself (/watchtogether/rooms)
    if (roomManaged) return;
    if (!isPublish()) return;
    // Never advertise a passwordless room, even one we only joined or inherited as host:
    // the lobby is a public relay, so anyone reading it could walk straight in.
    if (!currentRoomPassword) return;

    lobbyHost = new Sock({
      channel: LOBBY_CHANNEL,
      alias: "",
      echo: false,
      reconnect: true,
      onEvent: function (e) {
        if (e.kind !== "msg" || e.mine) return;
        if (!e.msg || e.msg.t !== "who") return;
        if (!inRoom || !currentRoomId) return;

        var ad = buildAd();
        setTimeout(
          function () {
            if (lobbyHost && inRoom) lobbyHost.send({ t: "ad", r: ad });
          },
          Math.floor(Math.random() * 350) + 50
        );
      },
    });
    lobbyHost.open();
  }

  function stopLobbyAgent() {
    if (lobbyHost) {
      lobbyHost.close();
      lobbyHost = null;
    }
  }

  function discoverRooms(done) {
    var found = {};
    var finished = false;

    var probe = new Sock({
      channel: LOBBY_CHANNEL,
      alias: "",
      echo: false,
      reconnect: false,
      onEvent: function (e) {
        if (e.kind === "ready") {
          probe.send({ t: "who" });
          return;
        }
        if (
          e.kind === "msg" &&
          !e.mine &&
          e.msg &&
          e.msg.t === "ad" &&
          e.msg.r &&
          e.msg.r.id
        ) {
          found[e.msg.r.id] = e.msg.r;
        }
      },
    });
    probe.open();

    setTimeout(function () {
      if (finished) return;
      finished = true;
      probe.close();

      var list = [];
      for (var id in found) {
        if (!found.hasOwnProperty(id)) continue;
        list.push(found[id]);
      }
      list.sort(function (a, b) {
        return (b.members || 0) - (a.members || 0);
      });
      done(list);
    }, LOBBY_COLLECT_MS);
  }

  var ICON_FILM =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5"/></svg>';

  function ensureRoomStyle() {
    if (document.getElementById("watchtogether-room-style")) return;

    var style = document.createElement("style");

    style.id = "watchtogether-room-style";
    style.textContent =
      ".selectbox-item__icon > .watchtogether-poster{width:3.4em;height:5.1em;border-radius:0.3em;" +
      "background-color:#15131b;object-fit:cover;}" +
      ".watchtogether-poster--empty{display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,0.4);}" +
      ".watchtogether-poster--empty > svg{width:1.6em;height:1.6em;}";

    document.head.appendChild(style);
  }

  function roomPosterStub() {
    return (
      '<div class="watchtogether-poster watchtogether-poster--empty">' +
      ICON_FILM +
      "</div>"
    );
  }

  function roomPoster(r) {
    if (!r.poster) return roomPosterStub();
    return '<img class="watchtogether-poster" src="' + safe(r.poster) + '" />';
  }

  function bindPosterFallback(item) {
    item.find("img.watchtogether-poster").on("error", function () {
      $(this).replaceWith(roomPosterStub());
    });
  }

  var browserBusy = false;

  // A GET for JSON from this server; done(null) on anything but a good answer within 6 s (jQuery: old TVs too).
  function fetchJson(url, done) {
    var finished = false;
    var finish = function (j) {
      if (finished) return;
      finished = true;
      done(j);
    };
    try {
      $.ajax({
        url: url,
        dataType: "json",
        cache: false,
        timeout: 6000,
        success: function (j) {
          finish(j);
        },
        error: function () {
          finish(null);
        },
      });
    } catch (err) {
      finish(null);
    }
  }

  // What the server knows of a room by its code (with its password: its channel); done(null) when it can't say.
  function lookupRoom(code, password, done) {
    var url =
      serverOrigin() + "/watchtogether/room?code=" + encodeURIComponent(code || "");
    if (password)
      url += "&ch=" + encodeURIComponent(roomChannel(code, password));
    fetchJson(url, function (j) {
      done(j && typeof j === "object" ? j : null);
    });
  }

  // the server's rooms (public managed ones) first, then what the lobby adds (other clients' rooms)
  function mergeRooms(managed, lobby) {
    var out = [];
    var seen = {};
    var i;
    for (i = 0; i < managed.length; i++) {
      var r = managed[i];
      if (!r || !r.code || seen[r.code]) continue;
      seen[r.code] = true;
      out.push({
        id: r.code,
        name: r.name || "",
        title: r.title || "",
        poster: r.poster || "",
        backdrop: r.backdrop || "",
        logo: r.logo || "",
        pwd: r.pwd ? 1 : 0,
        members: r.viewers || 0,
        controller: r.controller || "",
        mode: r.mode || "",
        state: r.state || "",
        managed: true,
      });
    }
    for (i = 0; i < lobby.length; i++) {
      var a = lobby[i];
      if (!a || !a.id || seen[a.id]) continue;
      seen[a.id] = true;
      out.push(a);
    }
    return out;
  }

  function openRoomBrowser() {
    if (browserBusy) return;
    browserBusy = true;

    rememberController();
    dropStaleRoom();

    Lampa.Noty.show(T.searching);

    var managed = null;
    var lobby = null;
    var finish = function () {
      if (managed === null || lobby === null) return;
      browserBusy = false;
      showRoomList(mergeRooms(managed, lobby));
    };
    fetchJson(serverOrigin() + "/watchtogether/rooms", function (j) {
      managed = j && j.length !== undefined ? j : [];
      finish();
    });
    discoverRooms(function (list) {
      lobby = list || [];
      finish();
    });
  }

  function showRoomList(rooms) {
    rememberController();

    var items = [];

    if (inRoom) {
      items.push({
        title:
          '<span style="color:#ff8a80">&#10005; ' +
          T.leave_btn +
          " [" +
          safe(currentRoomId || "") +
          "]</span>",
        action: "leave",
      });
    }

    items.push({ title: "# " + T.join_code_btn, action: "code" });

    if (rooms.length) ensureRoomStyle();

    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      var line2 = [];

      if (r.title && r.title !== r.name) line2.push(safe(r.title));
      if (r.managed)
        line2.push(
          safe(r.mode === "all" ? T.mode_all : T.ctl_by(r.controller || T.ctl_host))
        );
      else if (r.owner) line2.push(T.label_owner + ": " + safe(r.owner));
      line2.push(T.viewers(r.members || 0));
      if (r.state) line2.push(r.state === "playing" ? T.state_playing : T.state_paused);

      items.push({
        template: "selectbox_icon",
        icon: roomPoster(r),
        title:
          "<b>" +
          safe(r.name || r.title || r.id) +
          '</b> <span style="opacity:.5">' +
          safe(r.id) +
          "</span>" +
          (r.pwd ? " &#128274;" : ""),
        subtitle: line2.join(" &middot; "),
        onDraw: bindPosterFallback,
        room: r,
      });
    }

    if (rooms.length === 0) {
      items.push({
        title: '<span style="opacity:.6">' + T.empty_list + "</span>",
        subtitle: T.create_hint,
        disabled: true,
      });
    }

    Lampa.Select.show({
      title: T.public_rooms,
      items: items,
      onSelect: function (a) {
        restoreController();

        if (a.disabled) return;
        if (a.action === "leave") return manualLeaveRoom();
        if (a.action === "code") return askRoomCode();
        if (a.room) return tryJoinRoom(a.room);
      },
      onBack: function () {
        restoreController();
      },
    });
  }

  function manualLeaveRoom() {
    if (!inRoom && !joining) return;
    leaveRoom(true);
    Lampa.Noty.show(T.left_ok);
  }

  // a code typed on a Russian keyboard: its letters' Cyrillic look-alikes
  var CODE_LOOKALIKES = {
    "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "Р": "P", "С": "C", "Т": "T", "Х": "X", "У": "Y",
  };

  function normalizeCode(v) {
    return String(v || "")
      .toUpperCase()
      .replace(/[АВЕКМНРСТХУ]/g, function (c) {
        return CODE_LOOKALIKES[c] || c;
      })
      .replace(/[^A-Z0-9]/g, "");
  }

  function askRoomCode() {
    askInput({ title: T.input_room_code, value: "" }, function (val) {
      var id = normalizeCode(val);
      if (id) joinCode(id, false);
    });
  }

  // a code typed in, or a bare ?room=CODE in the address: the server says what room it is and whether it has a password
  function joinCode(id, link) {
    Lampa.Noty.show(T.connecting);
    lookupRoom(id, "", function (info) {
      if (info && info.found === false) {
        Lampa.Noty.show(T.room_gone);
        if (link) forgetInvite();
        return;
      }
      // no answer from the lookup: the room itself is asked
      tryJoinRoom({
        id: id,
        pwd: info && info.pwd ? 1 : 0,
        name: (info && (info.name || info.title)) || id,
        title: (info && info.title) || "",
        backdrop: (info && info.backdrop) || "",
        logo: (info && info.logo) || "",
        managed: !!(info && info.managed),
        link: link,
      });
    });
  }

  function tryJoinRoom(r) {
    dropStaleRoom();

    if (inRoom) {
      Lampa.Noty.show(
        T.already_in_room(currentRoomName || currentRoomId || "")
      );
      return;
    }

    var opts = {
      info: r.title || r.backdrop || r.logo ? { title: r.title, backdrop: r.backdrop, logo: r.logo, poster: r.poster } : null,
      link: !!r.link,
    };

    if (!r.pwd) return joinRoom(r.id, "", r.name || r.id, opts);

    var prefill = isUsePassword() ? getDefaultPassword() : "";
    askInput({ title: T.input_join_password, value: prefill }, function (val) {
      joinRoom(r.id, val || "", r.name || r.id, opts);
    });
  }

  function resetRoomState() {
    stopClockTimers();

    $(".watchtogether-room-badge").remove();

    var vid = getVideo();
    if (vid) clearRateAdjust(vid);

    if (expectedSeekTimer) {
      clearTimeout(expectedSeekTimer);
      expectedSeekTimer = null;
    }
    clearPendingSync();
    expectedState = { seek: -1, play: false, pause: false };
    initialSyncLock = false;
    targetInitialState = null;
    isSystemSyncing = false;
    rewindUntil = 0;
    holdActive = false;
    holdPosition = 0;
    holdWaiting = {};
    holdReadySent = false;
    resetHoldProgress();
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    inRoom = false;
    joining = false;
    currentRoomId = null;
    currentRoomPassword = "";
    currentRoomName = "";
    currentRoomOwner = null;
    currentRoomMeta = {
      title: "",
      poster: "",
      url: "",
      tmdb_id: 0,
      source: "",
      type: "",
    };
    lastStreamUrl = stripRoomParam(lastStreamUrl);
    pidByUid = {};
    knownPids = {};
    echoPending = {};
    pingSamples = [];
    lastHardSeekAt = 0;
    clearEpisodeSwitch();
    roomAliveAt = 0;

    roomManaged = false;
    roomMode = "one";
    roomPublic = false;
    roomCreator = "";
    roomCreatorName = "";
    roomController = "";
    roomControllerName = "";
    controllerAway = false;
    roomPeople = [];
    roomArt = { backdrop: "", logo: "", duration: 0 };
    lastRoomSync = null;
    remoteSwitch = false;
    offerCreate = false;
    waitHide(true);

    createPending = false;
    if (createTimer) {
      clearTimeout(createTimer);
      createTimer = null;
    }
    if (joinTimer) {
      clearTimeout(joinTimer);
      joinTimer = null;
    }
  }

  function dropStaleRoom() {
    if ((inRoom || joining) && !playerIsOpen()) {
      console.log(
        "[WatchTogether]",
        lplog("stale room detected (player closed) - leaving")
      );
      leaveRoom(true);
      return true;
    }
    return false;
  }

  function leaveRoom(sendBye) {
    if (inRoom || joining)
      console.log("[WatchTogether]", lplog("leave room", currentRoomId || ""));
    // left on purpose (or the room is gone): a reload doesn't bring this tab back in
    if (!unloading) forgetRejoin();
    if (room) {
      if (sendBye && room.alive()) roomSend({ t: "bye" });
      room.close();
      room = null;
    }
    stopLobbyAgent();
    resetRoomState();
  }

  function stripRoomParam(url) {
    if (!url) return url;
    return url.replace(/([?&])room=[^&]*&?/, "$1").replace(/[?&]$/, "");
  }

  function withRoomParam(url) {
    if (!url || !currentRoomId || url.search(/[?&]room=/) !== -1) return url;
    var data = btoa(
      unescape(
        encodeURIComponent(currentRoomId + ":" + (currentRoomPassword || ""))
      )
    );
    return (
      url +
      (url.indexOf("?") === -1 ? "?" : "&") +
      "room=" +
      encodeURIComponent(data)
    );
  }

  function inviteLink() {
    return withRoomParam(getInvite());
  }

  function connectRoom(roomId, password, onReady) {
    if (room) {
      room.close();
      room = null;
    }

    currentRoomId = roomId;
    currentRoomPassword = password || "";
    roomAliveAt = Date.now();

    room = new Sock({
      channel: roomChannel(roomId, password),
      alias: getDisplayName(),
      echo: true,
      reconnect: true,
      onEvent: onRoomEvent,
    });
    room._onReady = onReady;
    room.open();
    startClockTimers();
  }

  function androidRoomHandoff(roomId, password, name, meta) {
    currentRoomId = roomId;
    currentRoomPassword = password || "";
    currentRoomName = name || roomId;
    currentRoomMeta = {
      title: (meta && meta.title) || "",
      poster: (meta && meta.poster) || "",
      url: (meta && meta.url) || inviteLink(),
      tmdb_id: (meta && meta.tmdb_id) || 0,
      source: (meta && meta.source) || "",
      type: (meta && meta.type) || "movie",
    };

    console.log(
      "[WatchTogether] android player: room",
      roomId,
      "handed to player, no relay socket from lampa"
    );

    closeSettings();
    playRoomStream(
      currentRoomMeta.url,
      currentRoomMeta.title || currentRoomName,
      currentRoomMeta.poster
    );
  }

  // opts.link: an invitation (the host may be on its way back: an empty room gets a little longer); opts.info:
  // what the room list or the code lookup knows already (the waiting screen shows it at once)
  function joinRoom(roomId, password, fallbackName, opts) {
    opts = opts || {};
    if (playerLaunch === "android")
      return androidRoomHandoff(roomId, password, fallbackName, null);

    joining = true;
    currentRoomName = fallbackName || roomId;

    waitShow(T.wait_connect, waitMediaOf(opts.info));
    if (!opts.info)
      lookupRoom(roomId, password, function (info) {
        if (joining && info && info.found) waitMedia(waitMediaOf(info));
      });

    connectRoom(roomId, password, function (ev) {
      console.log("[WatchTogether] join: channel ready, total", ev.total);
      roomSend({ t: "hello", n: getDisplayName() });
      waitStep(ev.total <= 1 ? T.wait_host : T.wait_connect, 30);

      if (ev.total <= 1) {
        if (joinTimer) clearTimeout(joinTimer);
        joinTimer = setTimeout(
          failJoin,
          opts.link ? JOIN_EMPTY_LINK_MS : JOIN_EMPTY_TIMEOUT_MS
        );
      }
    });

    if (joinTimer) clearTimeout(joinTimer);
    joinTimer = setTimeout(failJoin, JOIN_TIMEOUT_MS);
  }

  function failJoin() {
    if (!joining) return;
    console.log("[WatchTogether] join failed - no answer from room");
    Lampa.Noty.show(currentRoomPassword ? T.no_room : T.room_gone);
    forgetInvite();
    leaveRoom(false);
  }

  // Back on the waiting screen (before the player is up): the join is off
  function cancelJoin() {
    console.log("[WatchTogether]", lplog("join cancelled"));
    forgetInvite();
    leaveRoom(true);
  }

  function extendJoinDeadline() {
    if (!joining) return;
    if (joinTimer) clearTimeout(joinTimer);
    joinTimer = setTimeout(failJoin, JOIN_TIMEOUT_MS);
  }

  function acceptRoomState(msg, atServerTime) {
    if (joinTimer) {
      clearTimeout(joinTimer);
      joinTimer = null;
    }
    joining = false;

    if (!msg.url) {
      Lampa.Noty.show(T.no_stream);
      leaveRoom(true);
      return;
    }

    inRoom = true;
    roomAliveAt = Date.now();
    currentRoomName = msg.rn || currentRoomName;
    currentRoomOwner = msg.own || null;
    if (typeof msg.sp === "number" && msg.sp >= 0.25 && msg.sp <= 4.0)
      roomSpeed = msg.sp;
    currentRoomMeta = {
      title: msg.ti || "",
      poster: msg.po || "",
      url: msg.url,
      tmdb_id: msg.tm || 0,
      source: msg.src || "",
      type: msg.ty || "movie",
    };

    var roomState = msg.s === "playing" ? "playing" : "paused";
    var roomPos = msg.p || 0;

    // a managed room: its rights as the state has them (ctl frames keep them current) and its art
    if (msg.m === "one" || msg.m === "all") {
      roomManaged = true;
      roomMode = msg.m;
      roomPublic = !!msg.pub;
      if (msg.c) roomController = String(msg.c);
      if (msg.cr) roomCreator = String(msg.cr);
      // this device drives the room (it came back to it): it hosts, whoever sent the frame
      if (roomController === pid) currentRoomOwner = pid;
    }
    roomArt = {
      backdrop: msg.bd || "",
      logo: msg.lg || "",
      duration: msg.du || 0,
    };
    lastRoomSync = { state: roomState, position: roomPos, atServerTime: atServerTime };
    rememberRejoin();
    waitMedia({
      title: currentRoomMeta.title || currentRoomName,
      background: roomArt.backdrop || currentRoomMeta.poster,
      logo: roomArt.logo,
    });
    waitStep(T.wait_video, 50);

    var needsInitialSync = roomState === "playing" || roomPos > 0.5;

    initialSyncLock = needsInitialSync;
    targetInitialState = needsInitialSync
      ? {
          state: roomState,
          position: roomPos,
          atServerTime: atServerTime,
        }
      : null;

    Lampa.Noty.show(
      roomManaged
        ? T.joined_room(
            currentRoomName,
            roomController === pid ? "" : roomMode === "all" ? T.mode_all : T.ctl_by(controllerLabel())
          )
        : T.join_ok(currentRoomName)
    );

    closeSettings();

    whenPageSettled(function () {
      if (!inRoom || playerIsOpen()) return;
      playRoomStream(
        currentRoomMeta.url,
        currentRoomMeta.title || currentRoomName,
        currentRoomMeta.poster || ""
      );
    });
  }

  // Lampa's page (the start page at boot, or the card it reopens) closes every window - the player too - when it has
  // loaded: its activity starts over. done() once the page has loaded (PAGE_SETTLE_MAX_MS at most).
  function whenPageSettled(done) {
    var since = Date.now();
    var loading = function () {
      var act = document.querySelector(".activity--active");
      return !act || act.classList.contains("activity--load");
    };
    (function check() {
      var busy = true;
      try {
        busy = loading();
      } catch (err) {
        busy = false;
      }
      if (busy && Date.now() - since < PAGE_SETTLE_MAX_MS) {
        setTimeout(check, 150);
        return;
      }
      if (Date.now() - since > 150) lplog("page settled in " + (Date.now() - since) + " ms");
      // the page's own start runs right after its loader goes: past it
      setTimeout(done, busy ? 0 : 200);
    })();
  }

  function askCreateRoom() {
    if (lastStreamUrl) {
      Lampa.Select.show({
        title: T.create_btn,
        items: [
          {
            title:
              T.create_from_player + " (" + safe(lastStreamTitle || "") + ")",
            share: true,
          },
          { title: T.input_url, share: false },
        ],
        onSelect: function (a) {
          restoreController();

          if (a.share)
            askRoomDetails({
              stream_url: lastStreamUrl,
              title: lastStreamTitle || "",
            });
          else promptStreamUrl();
        },
        onBack: function () {
          restoreController();
        },
      });
    } else {
      promptStreamUrl();
    }
  }

  function promptStreamUrl() {
    askInput({ title: T.input_url, value: "" }, function (val) {
      if (!val) return Lampa.Noty.show(T.need_url);
      askRoomDetails({ stream_url: val, title: "" });
    });
  }

  function askRoomDetails(seed) {
    askInput(
      {
        title: T.input_room_name,
        value: seed.title || "Room " + Math.floor(Math.random() * 1000),
      },
      function (name) {
        if (!name) name = "Room";
        seed.name = name;

        askRoomPassword(seed, function () {
          createRoom(seed, false);
        });
      }
    );
  }

  // Publishing implies a password, so ask for one whenever either switch wants it.
  // An empty answer is allowed - the room is then simply kept out of the lobby list.
  function askRoomPassword(seed, done) {
    if (!isUsePassword() && !isPublish()) {
      seed.password = "";
      return done();
    }

    askInput(
      { title: T.input_password, value: getDefaultPassword() },
      function (pwd) {
        seed.password = pwd || "";
        done();
      }
    );
  }

  var createPending = false;
  var createTimer = null;
  function createRoom(seed, hostAlreadyPlaying) {
    if (createPending) return;

    if (!hostAlreadyPlaying) dropStaleRoom();

    if (inRoom) {
      Lampa.Noty.show(
        T.already_in_room(currentRoomName || currentRoomId || "")
      );
      return;
    }
    if (!seed.stream_url) {
      Lampa.Noty.show(T.need_url);
      return;
    }

    createPending = true;

    var id = newRoomId();
    seed.stream_url = shareUrl(seed.stream_url, id);

    // the server keeps who drives it (this device, until it hands the room over)
    roomManaged = true;
    roomMode = seed.mode === "all" ? "all" : "one";
    roomPublic = !!seed.pub;
    roomCreator = pid;
    roomCreatorName = getDisplayName();
    roomController = pid;
    roomControllerName = getDisplayName();

    currentRoomName = seed.name || "Room-" + id;
    currentRoomOwner = pid;
    currentRoomMeta = {
      title: seed.title || "",
      poster: seed.poster || "",
      url: seed.stream_url,
      tmdb_id: seed.tmdb_id || 0,
      source: seed.source || "",
      type: seed.type || "movie",
    };

    connectRoom(id, seed.password || "", function () {
      createPending = false;
      if (createTimer) {
        clearTimeout(createTimer);
        createTimer = null;
      }

      inRoom = true;
      joining = false;
      roomAliveAt = Date.now();

      initialSyncLock = false;
      targetInitialState = null;

      startLobbyAgent();
      rememberRejoin();
      // the room is the server's to know at once: its state now, not at the first heartbeat
      sendHostState();
      runCreateWaiters(true);

      // the player's own panel shows the room; otherwise one notification (each Noty replaces the last, so the
      // name and the code travel together; Noty renders .html(), its time is in ms)
      if (!seed.quiet)
        Lampa.Noty.show(
          [T.create_ok(currentRoomName), T.room_code(id)].join("<br>"),
          { time: 8000 }
        );

      var vid = getVideo();

      if (hostAlreadyPlaying && playerIsOpen() && vid) {
        // the state went out above
      } else {
        if (hostAlreadyPlaying)
          console.log(
            "[WatchTogether]",
            lplog("player was expected open but is not - starting it")
          );

        closeSettings();

        playRoomStream(
          currentRoomMeta.url,
          currentRoomMeta.title || currentRoomName,
          currentRoomMeta.poster || ""
        );
      }
    });

    if (createTimer) clearTimeout(createTimer);
    createTimer = setTimeout(function () {
      createTimer = null;
      if (createPending) {
        createPending = false;
        Lampa.Noty.show(T.create_fail);
        leaveRoom(false);
        runCreateWaiters(false);
      }
    }, JOIN_TIMEOUT_MS);
  }

  // opts: {pub, mode, quiet} as the player's panel chose them; else the last choices
  function autoCreateRoomFromPending(card, streamUrl, quick, opts) {
    var title =
      card.title ||
      card.name ||
      card.original_title ||
      card.original_name ||
      lastStreamTitle ||
      "";
    var type =
      card.name || card.number_of_seasons || card.first_air_date
        ? "tv"
        : "movie";

    var d = opts || roomDefaults();
    var seed = {
      stream_url: streamUrl,
      title: title,
      poster: getCardPoster(card),
      tmdb_id: getTmdbId(card),
      source: card.source || "tmdb",
      type: type,
      name: title || T.room_word + " " + Math.floor(Math.random() * 1000),
      // a private room is simply unlisted (its code and link let in); the old password option still applies
      password: isUsePassword() ? getDefaultPassword() : "",
      pub: !!d.pub,
      mode: d.mode === "all" ? "all" : "one",
      quiet: !!d.quiet,
    };

    createRoom(seed, true);
  }

  function onRoomEvent(e) {
    if (e.kind === "ready") {
      echoPending = {};
      pingBurst();
      // the pid first: a managed room's rights go by it (a returning controller gets its room back)
      sendAuth();

      if (room && room._onReady) {
        var cb = room._onReady;
        room._onReady = null;
        cb(e);
        return;
      }

      if (inRoom) {
        roomSend({
          t: "hello",
          n: getDisplayName(),
          cd: iAmHost() && (roomManaged || isPublish()) ? currentRoomId : undefined,
        });
        if (iAmHost()) sendHostState();
      }
      updateRoomBadge();
      return;
    }

    if (e.kind === "close") {
      updateRoomBadge();
      return;
    }

    if (e.kind === "join") {
      updateRoomBadge();
      return;
    }

    if (e.kind === "leave") {
      onMemberLeave(e);
      return;
    }

    if (e.kind !== "msg" || !e.msg) return;

    if (e.mine) {
      if (e.msg.k) handleEcho(e.msg.k, e.date);
      return;
    }

    var m = e.msg;
    if (m.u) pidByUid[e.uid] = m.u;

    if (m.u === pid && m.t === "hello") {
      Lampa.Noty.show(T.kicked);
      leaveRoom(false);
      return;
    }

    // the server's word on a managed room (the relay drops anyone else's)
    if (m.t === "ctl") {
      if (e.uid === "lampac") onCtl(m);
      return;
    }

    if (m.t === "hello") {
      if (!inRoom) return;

      var seenAt = m.u ? knownPids[m.u] : 0;
      var reconnected = seenAt && Date.now() - seenAt < RECONNECT_HELLO_MS;
      if (m.u) knownPids[m.u] = Date.now();
      // a weak network's reconnects aren't news
      if (!reconnected) Lampa.Noty.show(T.notice_joined(m.n || e.alias));

      console.log(
        "[WatchTogether] hello from",
        m.u,
        reconnected ? "(reconnect)" : "(new)"
      );

      // a managed room never stops for a newcomer: it catches up behind its waiting screen
      if (iAmHost() && !reconnected && !roomManaged) startJoinHold(m.u);

      setTimeout(
        function () {
          if (!inRoom) return;
          roomSend({ t: "me", n: getDisplayName() });
          if (iAmHost()) sendHostState();
        },
        Math.floor(Math.random() * 250) + 50
      );
      updateRoomBadge();
      return;
    }

    if (m.t === "hold") {
      if (!inRoom && !joining) return;
      if (currentRoomOwner && m.u !== currentRoomOwner) return;
      extendJoinDeadline();
      applyRoomSpeed(m);
      applyHold(m.p || 0);
      return;
    }

    if (m.t === "ready") {
      markHoldReady(m.u);
      return;
    }

    if (m.t === "go") {
      if (!inRoom && !joining) return;
      if (currentRoomOwner && m.u !== currentRoomOwner) return;
      applyRoomSpeed(m);
      releaseHold(typeof m.p === "number" ? m.p : holdPosition);
      return;
    }

    if (m.t === "me") {
      updateRoomBadge();
      return;
    }

    if (m.t === "state") {
      if (joining) acceptRoomState(m, e.date);
      return;
    }
    if (m.t === "host") {
      currentRoomOwner = m.u;
      clearPendingSync();
      // a managed room's ctl frame says who drives in plain words
      if (!roomManaged && !joining) Lampa.Noty.show(T.notice_host_changed(m.n || e.alias));
      return;
    }

    if (m.t === "url") {
      if (!inRoom || !m.url) return;
      // a managed room's server let it through already (the controller's, or anyone's when all drive)
      if (!roomManaged && currentRoomOwner && m.u !== currentRoomOwner) return;

      currentRoomMeta.url = m.url;
      currentRoomMeta.title = m.ti || currentRoomMeta.title;
      lastRoomSync = { state: "paused", position: 0, atServerTime: e.date };
      remoteSwitch = true;
      markEpisodeSwitch();
      clearPendingSync();
      try {
        playRoomStream(m.url, m.ti || currentRoomName, "");
      } catch (err) {}
      return;
    }

    if (m.t === "sync" || m.t === "act") {
      if (!inRoom) return;

      if (
        m.t === "sync" &&
        (iAmHost() || (currentRoomOwner && m.u !== currentRoomOwner))
      )
        return;

      applyRoomSpeed(m);

      if (m.t === "act" && m.v) {
        var text = formatNotice(m.v, m.n || e.alias);
        if (text) Lampa.Noty.show(text);
      }

      var state = m.s === "playing" ? "playing" : "paused";
      var position = m.p || 0;
      lastRoomSync = { state: state, position: position, atServerTime: e.date };

      // вхідна пауза на кінці серії — це природне завершення відео у партнера, а не дія користувача
      if (m.t === "act" && state === "paused") {
        var d = getVideo() && getVideo().duration;
        if (d && isFinite(d) && d > 0 && position >= d - 1.0) return;
      }

      if (initialSyncLock) {
        targetInitialState = {
          state: state,
          position: position,
          atServerTime: e.date,
        };
        return;
      }

      var vid = getVideo();
      if (!vid) return;

      if (isRewinding() || holdActive) return;
      if (Date.now() - lastUserActionTime < 2000) return;
      // a seek of ours is waiting out the debounce - the heartbeat cannot know about it yet,
      // so its position is stale by definition. explicit acts still get through
      if (m.t === "sync" && pendingSeekBroadcast) return;

      // anything newer supersedes a deferred seek - never let a stale snapshot outlive it
      pendingAct = null;

      isSystemSyncing = true;
      // an explicit act lands at once (the members react the moment the controller does); heartbeats correct gently
      applySync(vid, state, position, e.date, m.t === "act");
      setTimeout(function () {
        isSystemSyncing = false;
      }, 500);

      // an explicit seek that could not land (buffering / seek cooldown) is kept and retried
      // instead of being dropped - dropping it lets our heartbeat drag the peer back.
      // threshold matches applySync's hard seek, so a drift it chose to fix by playbackRate
      // is not mistaken for a missed seek
      if (m.t === "act" && m.v === "seeked") {
        var target = expectedPositionNow(state, position, e.date);
        if (Math.abs((vid.currentTime || 0) - target) > hardSeekThreshold()) {
          pendingAct = {
            state: state,
            position: position,
            atServerTime: e.date,
            at: Date.now(),
            until: Date.now() + PENDING_ACT_MAX_MS,
          };
          console.log(
            "[WatchTogether]",
            "act seek deferred, target",
            target.toFixed(2)
          );
        }
      }
      return;
    }

    if (m.t === "bye") {
      updateRoomBadge();
      return;
    }
  }

  // The server's word on a managed room (ctl frames): who drives, who made it, how, who is in, and why it says so.
  function onCtl(m) {
    var known = roomManaged;
    var prevController = roomController;
    var prevMode = roomMode;

    roomManaged = true;
    roomMode = m.m === "all" ? "all" : "one";
    roomPublic = !!m.pub;
    if (m.cr) roomCreator = String(m.cr);
    if (m.crn) roomCreatorName = String(m.crn);
    roomController = String(m.c || "");
    roomControllerName = String(m.cn || "");
    controllerAway = !!m.off;

    var list = [];
    var mem = m.mem && m.mem.length ? m.mem : [];
    for (var i = 0; i < mem.length; i++)
      if (mem[i] && mem[i].p)
        list.push({ pid: String(mem[i].p), name: String(mem[i].n || "") });
    roomPeople = list;

    // the server says another drives: this device stops hosting (its clock would only be refused)
    if (roomController !== pid && currentRoomOwner === pid)
      currentRoomOwner = controllerAway || !roomController ? "lampac" : roomController;

    var why = m.why || "";
    if (why === "denied") {
      // something this device did that it may not: back to where the room is
      snapToRoom(true);
    } else if (known && roomController && roomController !== prevController) {
      Lampa.Noty.show(roomController === pid ? T.ctl_got : T.ctl_to(controllerLabel()));
    } else if (known && roomMode !== prevMode) {
      Lampa.Noty.show(
        roomMode === "all" ? T.ctl_all_on : T.ctl_all_off(controllerLabel())
      );
    } else if (why === "away" && roomController !== pid) {
      Lampa.Noty.show(T.ctl_away(controllerLabel()));
    }

    // handed over: what this device had queued for the room is not its to send any more
    if (prevController === pid && roomController !== pid) clearPendingSync();
    // the room is this device's to drive now: its clock goes out at once (the heartbeat follows)
    if (inRoom && roomController === pid && prevController !== pid) {
      currentRoomOwner = pid;
      clearPendingSync();
      sendHostState();
    }
  }

  function sendHostState() {
    var vid = getVideo();
    var o = {
      t: "state",
      rn: currentRoomName,
      own: currentRoomOwner || pid,
      // the code in the clear lets the server find and list this room; an unmanaged room withholds it when
      // publishing is off (a managed one is listed by the server only when public)
      cd: roomManaged || isPublish() ? currentRoomId : undefined,
      url: currentRoomMeta.url,
      ti: currentRoomMeta.title,
      po: currentRoomMeta.poster,
      tm: currentRoomMeta.tmdb_id,
      src: currentRoomMeta.source,
      ty: currentRoomMeta.type,
      s: roomManaged ? hostLiveState(vid) : hostPlaybackState(),
      p: hostPlaybackPosition(),
      sp: roomSpeed,
    };
    if (roomManaged) {
      var art = playerArt();
      o.m = roomMode;
      o.c = roomController || pid;
      o.cr = roomCreator || pid;
      o.pub = roomPublic ? 1 : 0;
      o.bd = art.backdrop;
      o.lg = art.logo;
      o.du = vid && isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
    }
    roomSend(o);
  }

  function hostPlaybackState() {
    var vid = getVideo();
    if (!vid) return "paused";
    return vid.paused ? "paused" : "playing";
  }

  function hostPlaybackPosition() {
    var vid = getVideo();
    return vid ? vid.currentTime || 0 : 0;
  }

  function onMemberLeave(e) {
    if (!inRoom) {
      updateRoomBadge();
      return;
    }

    var leaverPid = pidByUid[e.uid];
    delete pidByUid[e.uid];

    var leaverName = e.alias || "";
    if (roomManaged && leaverPid) {
      // a weak network drops and comes back: only someone still gone a few seconds later has left
      setTimeout(function () {
        if (!inRoom) return;
        for (var i = 0; i < roomPeople.length; i++)
          if (roomPeople[i].pid === leaverPid) return;
        Lampa.Noty.show(T.notice_left(leaverName));
      }, 6000);
    } else Lampa.Noty.show(T.notice_left(leaverName));
    updateRoomBadge();

    if (leaverPid && holdWaiting[leaverPid]) markHoldReady(leaverPid);

    var hostGone = currentRoomOwner && leaverPid === currentRoomOwner;
    // a managed room's server decides who drives next
    if (!hostGone || roomManaged) return;

    setTimeout(function () {
      if (!inRoom || !room || !room.uid) return;
      if (hostStillPresent()) return;

      var uids = [room.uid];
      for (var i = 0; i < room.members.length; i++) {
        if (room.members[i].uid !== room.uid) uids.push(room.members[i].uid);
      }
      uids.sort();

      if (uids[0] === room.uid) {
        currentRoomOwner = pid;
        clearPendingSync();
        roomSend({ t: "host", n: getDisplayName() });
        Lampa.Noty.show(T.notice_host_changed(getDisplayName()));
        startLobbyAgent();
      }
    }, 500);
  }

  function hostStillPresent() {
    if (!currentRoomOwner) return false;
    if (currentRoomOwner === pid) return true;
    if (!room) return false;
    for (var i = 0; i < room.members.length; i++) {
      if (pidByUid[room.members[i].uid] === currentRoomOwner) return true;
    }
    return false;
  }

  function formatNotice(verb, who) {
    if (!who) return "";
    if (verb === "joined") return T.notice_joined(who);
    if (verb === "left") return T.notice_left(who);
    if (verb === "paused") return T.notice_paused(who);
    if (verb === "resumed" || verb === "playing") return T.notice_resumed(who);
    if (verb === "seeked") return T.notice_seeked(who);
    if (verb === "host_changed") return T.notice_host_changed(who);
    return who + " · " + verb;
  }

  function getVideo() {
    var vid = null;
    if (typeof Lampa.PlayerVideo !== "undefined" && Lampa.PlayerVideo.video)
      vid = Lampa.PlayerVideo.video();
    if (!vid)
      vid =
        document.querySelector(".player-video__display video") ||
        document.querySelector(".player video") ||
        document.querySelector("video");
    return vid;
  }

  function roomMarker() {
    if (!currentRoomId) return "";
    try {
      return btoa(
        unescape(
          encodeURIComponent(currentRoomId + ":" + (currentRoomPassword || ""))
        )
      );
    } catch (err) {
      return "";
    }
  }

  function playRoomStream(url, title, poster) {
    console.log(
      "[WatchTogether]",
      "start room stream via",
      playerLaunch,
      url ? url.substr(0, 60) : ""
    );

    if (Lampa.Player.runas) Lampa.Player.runas(playerLaunch);

    Lampa.Player.play({
      url: url,
      title: title || "",
      poster: poster || "",
      launch_player: playerLaunch,
      // for our player (no card behind a room's stream): the title's logo and backdrop
      logo: roomArt.logo || "",
      background: roomArt.backdrop || "",
    });
  }

  function pauseVideo(vid) {
    if (typeof Lampa.PlayerVideo !== "undefined" && Lampa.PlayerVideo.pause)
      Lampa.PlayerVideo.pause();
    else if (vid) vid.pause();
  }

  function playVideo(vid, onFail) {
    if (typeof Lampa.PlayerVideo !== "undefined" && Lampa.PlayerVideo.play)
      return Lampa.PlayerVideo.play();
    if (!vid) return;
    var p = vid.play();
    if (p && p["catch"])
      p["catch"](function () {
        if (onFail) onFail();
      });
  }

  function bufferedAhead(vid, position) {
    var ranges;

    try {
      ranges = vid.buffered;
    } catch (err) {
      return NO_RANGES;
    }
    if (!ranges || !ranges.length) return NO_RANGES;

    for (var i = 0; i < ranges.length; i++) {
      if (position >= ranges.start(i) - 1 && position <= ranges.end(i)) {
        return ranges.end(i) - position;
      }
    }

    return OUT_OF_RANGE;
  }

  function holdReadyNow(vid) {
    if (!vid) return false;

    var now = Date.now();
    var ahead = bufferedAhead(vid, holdPosition);

    if (ahead > holdBufferSeen + 0.25) {
      holdBufferSeen = ahead;
      holdBufferAt = now;
    }

    if (ahead === NO_RANGES) return vid.readyState >= 3;

    if (ahead >= HOLD_BUFFER_S) return true;
    if (vid.readyState >= 4 && ahead > 0) return true;

    var idle = now - (holdBufferAt || now);

    if (ahead >= HOLD_MIN_BUFFER_S && idle > HOLD_STALL_MS) {
      console.log(
        "[WatchTogether]",
        "hold: buffer stopped growing at",
        ahead.toFixed(2) + "s - accepting"
      );
      return true;
    }

    if (!holdNudgeDone && idle > HOLD_NUDGE_MS && vid.readyState >= 1) {
      holdNudgeDone = true;
      console.log(
        "[WatchTogether]",
        "hold: nudging loader, ahead=" +
          ahead.toFixed(2) +
          " pos=" +
          (vid.currentTime || 0).toFixed(2)
      );
      setExpectedSeek(holdPosition);
      vid.currentTime = holdPosition + 0.05;
    }

    return false;
  }

  function resetHoldProgress() {
    holdBufferSeen = -1;
    holdBufferAt = Date.now();
    holdNudgeDone = false;
  }

  function startJoinHold(newcomerPid) {
    if (!inRoom || !iAmHost()) return;

    var vid = getVideo();

    if (!holdActive) {
      holdActive = true;
      holdPosition = vid ? vid.currentTime || 0 : 0;
      holdWaiting = {};
      holdReadySent = false;
      resetHoldProgress();

      if (vid && !vid.paused) {
        expectPause();
        pauseVideo(vid);
      }

      Lampa.Noty.show(T.notice_hold);
      console.log("[WatchTogether]", "hold start at", holdPosition.toFixed(2));
    }

    if (newcomerPid && newcomerPid !== pid) holdWaiting[newcomerPid] = true;

    roomSend({ t: "hold", p: holdPosition, sp: roomSpeed });

    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = setTimeout(finishHold, HOLD_MAX_MS);
  }

  function markHoldReady(fromPid) {
    if (!holdActive || !iAmHost()) return;
    if (fromPid) delete holdWaiting[fromPid];
    checkHoldDone();
  }

  function checkHoldDone() {
    if (!holdActive || !iAmHost()) return;

    for (var key in holdWaiting) {
      if (holdWaiting.hasOwnProperty(key)) return;
    }

    if (!holdReadyNow(getVideo())) return;

    finishHold();
  }

  function finishHold() {
    if (!holdActive) return;

    var position = holdPosition;

    console.log("[WatchTogether]", "hold finish at", position.toFixed(2));
    roomSend({ t: "go", p: position, sp: roomSpeed });
    releaseHold(position);
  }

  function releaseHold(position) {
    var wasHolding = holdActive;

    holdActive = false;
    holdWaiting = {};
    holdReadySent = false;
    resetHoldProgress();
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }

    initialSyncLock = false;
    targetInitialState = null;

    if (wasHolding) Lampa.Noty.show(T.notice_go);

    var vid = getVideo();
    if (!vid) return;

    if (
      typeof position === "number" &&
      Math.abs((vid.currentTime || 0) - position) > 0.5
    ) {
      setExpectedSeek(position);
      vid.currentTime = position;
    }

    if (vid.paused) {
      expectPlay();
      playVideo(vid, function () {
        expectedState.play = false;
      });
    }
  }

  function applyHold(position) {
    holdActive = true;
    holdPosition = position || 0;
    holdReadySent = false;
    resetHoldProgress();

    Lampa.Noty.show(T.notice_hold);
    console.log("[WatchTogether]", "hold received at", holdPosition.toFixed(2));

    var vid = getVideo();
    if (!vid) return;

    if (!vid.paused) {
      expectPause();
      pauseVideo(vid);
    }

    if (Math.abs((vid.currentTime || 0) - holdPosition) > 1) {
      setExpectedSeek(holdPosition);
      vid.currentTime = holdPosition;
    }
  }

  function holdTick() {
    if (!holdActive) return;

    if (iAmHost()) return checkHoldDone();

    if (holdReadySent) return;

    var vid = getVideo();
    if (!holdReadyNow(vid)) return;
    if (!roomSend({ t: "ready" })) return;

    holdReadySent = true;
    console.log(
      "[WatchTogether]",
      "hold: ready sent, ahead=" + bufferedAhead(vid, holdPosition).toFixed(2)
    );
  }

  function sendSync(state, verb) {
    if (!inRoom || initialSyncLock || holdActive) return;
    // a member that may not drive the room: whatever it did is undone, quietly for the others
    if (isLocked()) {
      lastUserActionTime = 0;
      if (verb) snapToRoom(true);
      return;
    }
    var vid = getVideo();
    if (!vid) return;

    if (verb) {
      roomSend({
        t: "act",
        s: state,
        p: vid.currentTime || 0,
        v: verb,
        n: getDisplayName(),
        sp: roomSpeed,
      });
    } else {
      roomSend({ t: "sync", s: state, p: vid.currentTime || 0, sp: roomSpeed });
    }
  }

  var expectedSeekTimer = null;
  var seekGuardUntil = 0;
  var lastSeekBroadcastAt = 0;
  var lastKnownPosition = 0;
  var pendingSeekBroadcast = null;
  var pendingAct = null;

  // both carry a position that only makes sense for the video that was playing when they were
  // recorded - they must die with it, or they land on the next episode
  function clearPendingSync() {
    if (pendingSeekBroadcast) {
      clearTimeout(pendingSeekBroadcast);
      pendingSeekBroadcast = null;
    }
    pendingAct = null;
  }

  function applyPendingAct() {
    if (!pendingAct) return;

    if (Date.now() > pendingAct.until) {
      console.log(
        "[WatchTogether]",
        "act seek given up after " + PENDING_ACT_MAX_MS + "ms"
      );
      pendingAct = null;
      return;
    }

    // same gates the live path applies - a retry must never outrank a newer local action
    if (lastUserActionTime > pendingAct.at) {
      console.log(
        "[WatchTogether]",
        "act seek dropped, superseded by local action"
      );
      pendingAct = null;
      return;
    }
    if (!inRoom || initialSyncLock || isRewinding() || holdActive) return;
    if (Date.now() - lastUserActionTime < 2000) return;

    var vid = getVideo();
    if (!vid) return;
    if (videoBusy(vid)) return;
    if (Date.now() - lastHardSeekAt <= HARD_SEEK_COOLDOWN_MS) return;

    var act = pendingAct;
    pendingAct = null;

    console.log("[WatchTogether]", "act seek retry");
    isSystemSyncing = true;
    applySync(vid, act.state, act.position, act.atServerTime);
    setTimeout(function () {
      isSystemSyncing = false;
    }, 500);
  }

  function setExpectedSeek(pos) {
    expectedState.seek = pos;
    seekGuardUntil = Date.now() + SEEK_GUARD_MS;

    if (expectedSeekTimer) clearTimeout(expectedSeekTimer);
    expectedSeekTimer = setTimeout(function () {
      expectedSeekTimer = null;
      expectedState.seek = -1;
    }, SEEK_GUARD_MS);
  }

  function clearExpectedSeek() {
    if (expectedSeekTimer) {
      clearTimeout(expectedSeekTimer);
      expectedSeekTimer = null;
    }
    expectedState.seek = -1;
    seekGuardUntil = 0;
  }

  function seekIsOurs() {
    return Date.now() < seekGuardUntil;
  }

  function broadcastUserSeek(vid) {
    if (isLocked()) {
      snapToRoom(true);
      return;
    }
    if (
      Math.abs((vid.currentTime || 0) - lastKnownPosition) < SEEK_MIN_JUMP_S
    ) {
      console.log(
        "[WatchTogether]",
        "seek ignored, position barely moved",
        (vid.currentTime || 0).toFixed(2)
      );
      return;
    }

    if (isRewinding()) rewindUntil = Date.now() + 400;
    lastKnownPosition = vid.currentTime || 0;
    lastUserActionTime = Date.now();

    // throttle defers the burst, never drops it - a dropped seek means the host
    // heartbeat drags us back to its old position two seconds later
    if (Date.now() - lastSeekBroadcastAt < SEEK_BROADCAST_MIN_MS) {
      console.log(
        "[WatchTogether]",
        "seek broadcast deferred at",
        (vid.currentTime || 0).toFixed(2)
      );
      // debounce, not a periodic flush: a long scrub must end in ONE extra broadcast,
      // not one every SEEK_BROADCAST_MIN_MS - each of those costs everyone a hard seek
      if (pendingSeekBroadcast) clearTimeout(pendingSeekBroadcast);
      pendingSeekBroadcast = setTimeout(function () {
        pendingSeekBroadcast = null;
        if (!inRoom || initialSyncLock || holdActive) return;
        var v = getVideo();
        if (!v) return;
        lastSeekBroadcastAt = Date.now();
        lastKnownPosition = v.currentTime || 0;
        lastUserActionTime = Date.now();
        sendSync(v.paused ? "paused" : "playing", "seeked");
      }, SEEK_BROADCAST_MIN_MS);
      return;
    }

    if (pendingSeekBroadcast) {
      clearTimeout(pendingSeekBroadcast);
      pendingSeekBroadcast = null;
    }
    lastSeekBroadcastAt = Date.now();
    sendSync(vid.paused ? "paused" : "playing", "seeked");
  }

  function isRewinding() {
    return Date.now() < rewindUntil;
  }

  // a pause or play of the page's video that came without a hand on it: the page hidden, or no user activation
  // where the browser can tell
  function notByUser() {
    try {
      if (document.hidden) return true;
      var ua = navigator.userActivation;
      return !!(ua && !ua.isActive);
    } catch (err) {
      return false;
    }
  }

  function onUserRewind() {
    if (!inRoom || initialSyncLock) return;
    // a member that may not seek: its seek is put right where it lands (broadcastUserSeek)
    if (isLocked()) return;
    rewindUntil = Date.now() + REWIND_GRACE_MS;
    lastUserActionTime = Date.now();
    clearExpectedSeek();
  }

  function expectPlay() {
    expectedState.play = true;
    setTimeout(function () {
      expectedState.play = false;
    }, 500);
  }

  function expectPause() {
    expectedState.pause = true;
    setTimeout(function () {
      expectedState.pause = false;
    }, 500);
  }

  function clearRateAdjust(vid) {
    if (vid._lp_rate_timeout) {
      clearTimeout(vid._lp_rate_timeout);
      vid._lp_rate_timeout = null;
    }
    vid._lp_correcting = false;
    if (!canAdjustRate()) return;
    if (vid.playbackRate !== roomSpeed) vid.playbackRate = roomSpeed;
  }

  function videoBusy(vid) {
    // a seek in flight is the loader working - same rule as buffering, do not fight it.
    // a long jump can stay seeking for many seconds; correcting position mid-flight
    // is what dragged the seeker back to the old spot
    return !!vid._lp_buffering || vid.readyState < 3 || !!vid.seeking;
  }

  var appleNative = (function () {
    try {
      return !!(
        Lampa.Platform &&
        (Lampa.Platform.is("apple") || Lampa.Platform.is("apple_tv"))
      );
    } catch (err) {
      return false;
    }
  })();

  function canAdjustRate() {
    return !appleNative;
  }

  function hardSeekThreshold() {
    return appleNative ? SYNC_HARD_SEEK_APPLE_S : SYNC_HARD_SEEK_S;
  }

  // a heartbeat's catch-up of a playing room aims ahead by what our seeks cost; an explicit act lands where it says
  function seekLead(state, force) {
    if (force || state !== "playing") return 0;
    leadSeekAt = Date.now();
    return seekLeadS;
  }

  // the video moves again after a catch-up seek: what it cost goes into the next one's aim
  function leadSeekDone() {
    if (!leadSeekAt) return;
    var took = (Date.now() - leadSeekAt) / 1000;
    leadSeekAt = 0;
    if (took > 0 && took < 5) seekLeadS = Math.max(0.1, Math.min(1.5, seekLeadS * 0.5 + took * 0.5));
  }

  // force: an explicit act or a snap back - it lands now, whatever the video is doing and however recent the
  // last hard seek
  function applySync(vid, state, basePosition, atServerTime, force) {
    if (vid.currentTime === undefined) return;

    var busy = !force && videoBusy(vid);

    if (busy) {
      clearRateAdjust(vid);
    } else {
      var expected = expectedPositionNow(state, basePosition, atServerTime);
      var diff = vid.currentTime - expected;
      var absDiff = Math.abs(diff);

      if (absDiff > hardSeekThreshold()) {
        clearRateAdjust(vid);
        vid._lp_correcting = false;
        vid._lp_drift_n = 0;

        if (force || Date.now() - lastHardSeekAt > HARD_SEEK_COOLDOWN_MS) {
          lastHardSeekAt = Date.now();
          var target = expected + seekLead(state, force);
          console.log(
            "[WatchTogether]",
            "hard seek",
            vid.currentTime.toFixed(2),
            "->",
            target.toFixed(2)
          );
          setExpectedSeek(target);
          vid.currentTime = target;
        } else {
          console.log(
            "[WatchTogether]",
            "hard seek skipped (cooldown), drift",
            absDiff.toFixed(2)
          );
        }
      } else if (force && state === "paused" && absDiff > 0.05) {
        clearRateAdjust(vid);
        vid._lp_drift_n = 0;
        setExpectedSeek(expected);
        vid.currentTime = expected;
      } else if (
        canAdjustRate() &&
        (vid._lp_correcting
          ? absDiff > SYNC_TOLERANCE_S
          : absDiff > SYNC_CORRECT_ON_S)
      ) {
        vid._lp_correcting = true;

        var raw = diff * SYNC_RATE_GAIN;
        var offset = Math.max(
          -SYNC_MAX_RATE_OFFSET,
          Math.min(SYNC_MAX_RATE_OFFSET, raw)
        );
        var newRate = roomSpeed - offset;
        if (Math.abs(vid.playbackRate - newRate) > 0.005)
          vid.playbackRate = newRate;
        if (vid._lp_rate_timeout) clearTimeout(vid._lp_rate_timeout);
        vid._lp_rate_timeout = setTimeout(function () {
          vid._lp_rate_timeout = null;
          vid._lp_correcting = false;
          if (vid.playbackRate !== roomSpeed) vid.playbackRate = roomSpeed;
        }, SYNC_RATE_RESET_MS);
      } else if (!canAdjustRate() && absDiff > SYNC_APPLE_DRIFT_S) {
        // an explicit act lands now; a heartbeat's drift once it holds (two running), at most every 10 s
        vid._lp_drift_n = force ? 2 : (vid._lp_drift_n || 0) + 1;
        if (vid._lp_drift_n >= 2 && (force || Date.now() - lastHardSeekAt > SYNC_APPLE_DRIFT_COOLDOWN_MS)) {
          vid._lp_drift_n = 0;
          lastHardSeekAt = Date.now();
          var aim = expected + seekLead(state, force);
          console.log("[WatchTogether]", "drift seek", vid.currentTime.toFixed(2), "->", aim.toFixed(2));
          setExpectedSeek(aim);
          vid.currentTime = aim;
        }
      } else {
        vid._lp_correcting = false;
        vid._lp_drift_n = 0;
        clearRateAdjust(vid);
      }
    }

    if (state === "paused" && !vid.paused) {
      expectPause();
      clearRateAdjust(vid);
      pauseVideo(vid);
      return;
    }

    if (state === "playing" && vid.paused && !busy) {
      expectPlay();
      playVideo(vid, function () {
        expectedState.play = false;
      });
    }
  }

  setInterval(function () {
    if (inRoom || joining) {
      if (playerIsOpen()) roomAliveAt = Date.now();
      else if (roomAliveAt && Date.now() - roomAliveAt > ROOM_ORPHAN_MS) {
        console.log(
          "[WatchTogether]",
          lplog("room without player - auto leave")
        );
        leaveRoom(true);
      }
    }

    if (!inRoom) {
      $(".watchtogether-room-badge").remove();
      return;
    }

    // before the video check - a deferred act must be able to expire while there is no player,
    // otherwise it silences the host heartbeat indefinitely
    applyPendingAct();

    var vid = getVideo();
    if (!vid) return;
    updateRoomBadge();
    holdTick();
    waitCheck();

    // our own seek that never produced a 'seeked' event (target equals current position) would
    // otherwise keep the guard armed for the full SEEK_GUARD_MS and swallow the next user seek
    if (
      expectedState.seek >= 0 &&
      !vid.seeking &&
      Math.abs((vid.currentTime || 0) - expectedState.seek) <= 0.5
    )
      clearExpectedSeek();

    if (!seekIsOurs()) lastKnownPosition = vid.currentTime || 0;

    if (vid._lp_hooked) return;
    vid._lp_hooked = true;

    // A joining client starts at the room's speed before the first sync lands.
    if (canAdjustRate() && Math.abs((vid.playbackRate || 1) - roomSpeed) > 0.01)
      vid.playbackRate = roomSpeed;

    var enforceInitial = function () {
      if (!initialSyncLock || !targetInitialState) return;
      var expected = expectedPositionNow(
        targetInitialState.state,
        targetInitialState.position,
        targetInitialState.atServerTime
      );
      if (Math.abs(vid.currentTime - expected) > 1) {
        setExpectedSeek(expected);
        vid.currentTime = expected;
      }
      if (targetInitialState.state === "paused") {
        expectPause();
        pauseVideo(vid);
      } else {
        expectPlay();
        playVideo(vid);
      }
      if (!vid._lp_enforce_timeout) {
        vid._lp_enforce_timeout = setTimeout(function () {
          vid._lp_enforce_timeout = null;
          initialSyncLock = false;
          targetInitialState = null;
          expectedState.play = false;
          expectedState.pause = false;
        }, 3000);
      }
    };

    if (vid.readyState >= 1) enforceInitial();
    else vid.addEventListener("loadedmetadata", enforceInitial);
    vid.addEventListener("canplay", enforceInitial);

    // the waiting screen goes once the video is where the room is
    vid.addEventListener("loadedmetadata", function () {
      waitStep(T.wait_sync, 75);
    });
    vid.addEventListener("canplay", waitCheck);
    vid.addEventListener("playing", waitCheck);
    vid.addEventListener("seeked", waitCheck);

    vid.addEventListener("waiting", function () {
      vid._lp_buffering = true;
      vid._lp_wait_at = Date.now();
      console.log(
        "[WatchTogether]",
        "buffering start at",
        (vid.currentTime || 0).toFixed(2)
      );
    });
    vid.addEventListener("canplay", function () {
      if (vid._lp_buffering)
        console.log(
          "[WatchTogether]",
          "buffering end at",
          (vid.currentTime || 0).toFixed(2)
        );
      vid._lp_buffering = false;
    });
    vid.addEventListener("playing", function () {
      if (vid._lp_buffering)
        console.log(
          "[WatchTogether]",
          "buffering end at",
          (vid.currentTime || 0).toFixed(2)
        );
      vid._lp_buffering = false;
      leadSeekDone();
    });
    vid.addEventListener("error", function () {
      console.log(
        "[WatchTogether]",
        "video error",
        vid.error ? "code " + vid.error.code : ""
      );
    });
    vid.addEventListener("stalled", function () {
      console.log("[WatchTogether]", "video stalled");
    });

    vid.addEventListener("ratechange", function () {
      if (
        !inRoom ||
        initialSyncLock ||
        holdActive ||
        isSystemSyncing ||
        vid._lp_correcting
      )
        return;
      var newRate = vid.playbackRate || 1.0;
      if (!(newRate >= 0.25 && newRate <= 4.0)) return;
      if (Math.abs(newRate - roomSpeed) < 0.01) return;
      roomSpeed = newRate;
      lastUserActionTime = Date.now();
      // Only the host drives the room speed; guests keep it for themselves.
      if (iAmHost()) {
        roomSend({
          t: "act",
          s: vid.paused ? "paused" : "playing",
          p: vid.currentTime || 0,
          n: getDisplayName(),
          sp: roomSpeed,
        });
      }
    });

    vid.addEventListener("play", function () {
      var offsync = !!vid._lp_offsync;
      vid._lp_offsync = false;
      if (initialSyncLock) {
        if (targetInitialState && targetInitialState.state === "paused") {
          pauseVideo(vid);
        }
        return;
      }
      var wasExpected = expectedState.play;
      expectedState.play = false;
      if (wasExpected) return;

      if (holdActive) {
        console.log(
          "[WatchTogether]",
          "user started playback during hold - releasing it"
        );
        lastUserActionTime = Date.now();

        if (iAmHost()) {
          finishHold();
        } else {
          holdReadySent = true;
          roomSend({ t: "ready" });
          releaseHold(holdPosition);
        }
        return;
      }

      if (isRewinding()) {
        lastUserActionTime = Date.now();
        return;
      }
      if (vid._lp_buffer_paused) {
        vid._lp_buffer_paused = false;
        return;
      }
      // it stopped on its own while the room played on: it catches up instead of moving the others
      if (offsync && lastRoomSync && lastRoomSync.state === "playing") {
        snapToRoom(false);
        return;
      }
      lastUserActionTime = Date.now();
      sendSync("playing", "resumed");
    });

    vid.addEventListener("pause", function () {
      leadSeekAt = 0;
      clearRateAdjust(vid);
      if (initialSyncLock) return;
      var wasExpected = expectedState.pause;
      expectedState.pause = false;
      if (wasExpected) return;

      if (isRewinding()) {
        lastUserActionTime = Date.now();
        return;
      }
      if (vid._lp_buffering || vid.readyState < 3) {
        vid._lp_buffer_paused = true;
        return;
      }
      if (vid.ended) return;
      // stopped by the browser or the system, not by its viewer: a member doesn't stop the room for that
      if (roomManaged && roomController !== pid && notByUser()) {
        vid._lp_offsync = true;
        console.log("[WatchTogether]", lplog("paused, not by the viewer - the room plays on"));
        return;
      }
      lastUserActionTime = Date.now();
      sendSync("paused", "paused");
    });

    vid.addEventListener("seeked", function () {
      if (vid.readyState >= 3 && !vid.paused) leadSeekDone();
      if (!isSystemSyncing) clearRateAdjust(vid);
      if (initialSyncLock) {
        if (targetInitialState) {
          var expected = expectedPositionNow(
            targetInitialState.state,
            targetInitialState.position,
            targetInitialState.atServerTime
          );
          if (Math.abs(vid.currentTime - expected) > 1) {
            setExpectedSeek(expected);
            vid.currentTime = expected;
          }
        }
        return;
      }
      if (isSystemSyncing) return;

      if (seekIsOurs()) {
        console.log(
          "[WatchTogether]",
          "own seek settled at",
          (vid.currentTime || 0).toFixed(2)
        );
        clearExpectedSeek();
        lastKnownPosition = vid.currentTime || 0;
        return;
      }

      if (expectedState.seek !== -1) clearExpectedSeek();

      broadcastUserSeek(vid);
    });

    // announce the jump when it STARTS, not when it settles: currentTime already holds the
    // target, while a long jump can stay unsettled for many seconds - and an unannounced
    // seeker gets dragged back by the host heartbeat the moment its buffer is ready
    vid.addEventListener("seeking", function () {
      // deliberately NOT gated on isSystemSyncing: that flag stays up 500ms after every
      // applied sync, i.e. a quarter of the time at a 2s heartbeat, and it swallowed any
      // user seek started in that window. seekIsOurs() is armed only when we actually
      // moved the position ourselves, which is the real question here
      if (initialSyncLock || seekIsOurs()) return;
      broadcastUserSeek(vid);
    });
  }, 1000);

  setInterval(function () {
    if (!inRoom || initialSyncLock || isSystemSyncing || holdActive) return;
    if (!iAmHost()) return;
    if (expectedState.seek !== -1) return;
    if (pendingAct) return;
    var vid = getVideo();
    if (!vid) return;
    if (vid.ended) return;
    sendSync(roomManaged ? hostLiveState(vid) : vid.paused ? "paused" : "playing", null);
  }, SYNC_HEARTBEAT_MS);

  var debugRefreshTimer = null;

  function buildDebugHtml() {
    var wsState =
      room && room.ws
        ? ["CONNECTING", "OPEN", "CLOSING", "CLOSED"][room.ws.readyState] ||
          "UNKNOWN"
        : "NO_WS";
    var lastRtt = pingSamples.length
      ? pingSamples[pingSamples.length - 1].rtt
      : "-";
    var bestRtt = "-";
    for (var i = 0; i < pingSamples.length; i++) {
      if (bestRtt === "-" || pingSamples[i].rtt < bestRtt)
        bestRtt = pingSamples[i].rtt;
    }
    var pendingCount = 0;
    for (var k in echoPending) {
      if (echoPending.hasOwnProperty(k)) pendingCount++;
    }

    var pos = "-",
      bufRdy = "-";
    var vid = getVideo();
    if (vid) {
      pos = (vid.currentTime || 0).toFixed(2);
      bufRdy = vid.readyState + (vid._lp_buffering ? "*" : "");
    }

    return [
      "<div><b>Relay:</b> " + safe(wsState) + "</div>",
      "<div><b>Room:</b> " +
        safe(currentRoomId || "-") +
        (currentRoomPassword ? " &#128274;" : "") +
        "</div>",
      "<div><b>Role:</b> " + (iAmHost() ? "host" : "guest") + "</div>",
      "<div><b>Members:</b> " + memberCount() + "</div>",
      "<div><b>Lobby:</b> " +
        (lobbyHost && lobbyHost.alive() ? "published" : "off") +
        "</div>",
      "<div><b>Clock offset:</b> " + Math.round(serverTimeOffset) + " ms</div>",
      "<div><b>RTT last/best:</b> " + lastRtt + " / " + bestRtt + " ms</div>",
      "<div><b>Echo pending:</b> " + pendingCount + "</div>",
      "<div><b>initialSyncLock:</b> " + initialSyncLock + "</div>",
      "<div><b>Video:</b> " + pos + " s (ready " + bufRdy + ")</div>",
    ].join("");
  }

  function updateRoomBadge() {
    if (!inRoom || !currentRoomId) return;

    var nameContainer = $(".player-info__name, .player-panel__name");
    if (nameContainer.length && !$(".watchtogether-room-badge").length) {
      var badge = $(
        '<div class="watchtogether-room-badge" style="position:relative;display:inline-block;margin-left:15px;padding:4px 12px;background:rgba(255,255,255,0.15);border-radius:6px;font-size:0.85em;color:#fff;cursor:pointer;">' +
          '<span class="watchtogether-room-badge-text"></span>' +
          '<div class="watchtogether-debug-panel" style="display:none;position:absolute;top:100%;left:0;margin-top:6px;padding:8px 12px;background:rgba(0,0,0,0.9);border:1px solid rgba(255,255,255,0.25);border-radius:6px;z-index:9999;white-space:nowrap;font-family:monospace;font-size:0.85em;line-height:1.5;text-align:left;color:#fff;"></div>' +
          "</div>"
      );
      badge.on("mouseenter", function () {
        var $p = $(this).find(".watchtogether-debug-panel");
        $p.html(buildDebugHtml()).css("display", "block");
        if (debugRefreshTimer) clearInterval(debugRefreshTimer);
        debugRefreshTimer = setInterval(function () {
          if ($p.is(":visible")) $p.html(buildDebugHtml());
          else {
            clearInterval(debugRefreshTimer);
            debugRefreshTimer = null;
          }
        }, 500);
      });
      badge.on("mouseleave", function () {
        $(this).find(".watchtogether-debug-panel").css("display", "none");
        if (debugRefreshTimer) {
          clearInterval(debugRefreshTimer);
          debugRefreshTimer = null;
        }
      });
      nameContainer.after(badge);
    }

    var $badge = $(".watchtogether-room-badge");
    if (!$badge.length) return;

    var ok = room && room.alive();
    var dotColor = ok ? "#00e676" : "#ff5252";
    var dot =
      '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' +
      dotColor +
      ';margin-right:8px;vertical-align:middle;"></span>';

    $badge
      .find(".watchtogether-room-badge-text")
      .html(
        dot +
          T.badge_room +
          ': <b style="color:#00e676;">' +
          safe(currentRoomName || currentRoomId) +
          "</b> " +
          '<span style="opacity:.6">[' +
          safe(currentRoomId) +
          "]</span> | " +
          T.badge_viewers +
          ": <b>" +
          memberCount() +
          "</b>"
      );
  }

  var passwordParamItem = null;
  function updatePasswordVisibility() {
    if (passwordParamItem)
      passwordParamItem.toggleClass("hide", !isUsePassword());
  }

  var displayNameParamItem = null;
  function syncDisplayNameField() {
    var name = getDisplayName();
    if (displayNameParamItem)
      displayNameParamItem.find(".settings-param__value").text(name);
  }

  function registerSettings() {
    if (!Lampa.SettingsApi) return;

    Lampa.SettingsApi.addComponent({
      component: "lparty",
      name: T.settings_title,
      icon: '<svg viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.8-3 3.2-4.8 6-4.8s5.2 1.8 6 4.8M15.5 5.6a3.2 3.2 0 0 1 0 6M17.5 14.9c1.8.6 3 2.2 3.5 4.6"/></svg>',
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: { name: "watchtogether_meta", type: "static" },
      field: {
        name: META.name + " v" + META.version,
        description: "Authors: " + META.author,
      },
      onRender: function (item) {
        item.on("hover:enter", function () {});
      },
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: { name: "watchtogether_open_rooms", type: "button" },
      field: {
        name: T.settings_open_rooms,
        description: T.settings_open_rooms_descr,
      },
      onChange: function () {
        openRoomBrowser();
      },
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: {
        name: "watchtogether_show_head",
        type: "trigger",
        default: true,
      },
      field: { name: T.param_show_head, description: T.param_show_head_descr },
      onChange: function () {
        syncHeadIcon();
      },
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: {
        name: "watchtogether_display_name",
        type: "input",
        values: "",
        default: "",
        placeholder: getDisplayName(),
      },
      field: { name: T.param_name, description: T.param_name_descr },
      onRender: function (item) {
        displayNameParamItem = item;
        syncDisplayNameField();
      },
      onChange: function () {
        syncDisplayNameField();
      },
    });

    if (Lampa.Platform.is("android")) {
      Lampa.SettingsApi.addParam({
        component: "lparty",
        param: {
          name: "watchtogether_player",
          type: "select",
          values: {
            inner: Lampa.Lang.translate("settings_param_player_inner"),
            android: "Android",
          },
          default: "inner",
        },
        field: {
          name: Lampa.Lang.translate("settings_player_type"),
          description: Lampa.Lang.translate("settings_player_type_descr"),
        },
        onChange: function (value) {
          Lampa.Storage.set("watchtogether_player", value);
          playerLaunch = value;
        },
      });
    }

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: {
        name: "watchtogether_use_password",
        type: "trigger",
        default: false,
      },
      field: { name: T.param_use_pwd, description: T.param_use_pwd_descr },
      onChange: function () {
        updatePasswordVisibility();
      },
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: {
        name: "watchtogether_default_password",
        type: "input",
        values: "",
        default: "",
        placeholder: "",
      },
      field: { name: T.param_pwd, description: T.param_pwd_descr },
      onRender: function (item) {
        passwordParamItem = item;
        updatePasswordVisibility();
      },
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: {
        name: "watchtogether_relay",
        type: "input",
        values: "",
        default: DEFAULT_RELAY,
        placeholder: DEFAULT_RELAY,
      },
      field: { name: T.param_relay, description: T.param_relay_descr },
    });

    Lampa.SettingsApi.addParam({
      component: "lparty",
      param: {
        name: "watchtogether_invite",
        type: "input",
        values: "",
        default: DEFAULT_INVITE,
        placeholder: DEFAULT_INVITE,
      },
      field: { name: T.param_invite, description: T.param_invite_descr },
    });
  }

  var headButton = null;

  function addHeadIcon() {
    if (window.WatchTogether_head_added) return;
    if (!Lampa.Head || typeof Lampa.Head.addIcon !== "function") return;
    window.WatchTogether_head_added = true;

    var svg =
      '<svg width="24" height="24" viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.8-3 3.2-4.8 6-4.8s5.2 1.8 6 4.8M15.5 5.6a3.2 3.2 0 0 1 0 6M17.5 14.9c1.8.6 3 2.2 3.5 4.6"/></svg>';
    headButton = Lampa.Head.addIcon(svg, openRoomBrowser);
    if (headButton && headButton.attr) headButton.attr("title", T.menu_title);
  }

  function syncHeadIcon() {
    var show = isShowHead();
    if (show) addHeadIcon();
    if (headButton && headButton.toggleClass)
      headButton.toggleClass("hide", !show);
  }

  if (window.appready) syncHeadIcon();
  else
    Lampa.Listener.follow("app", function (e) {
      if (e.type === "ready") syncHeadIcon();
    });

  Lampa.Listener.follow("full", function (e) {
    if (e.type !== "complite") return;

    var cardData =
      (e.data && e.data.movie) ||
      (e.object && e.object.activity && e.object.activity.object
        ? e.object.activity.object.item
        : null) ||
      (e.object && e.object.item);
    if (!cardData) return;

    lastViewedCard = cardData;
  });

  function onPlayerStart(e) {
    if (!e || !e.url) return;
    lastStreamUrl = e.url;
    lastStreamTitle =
      (e.movie && (e.movie.title || e.movie.name)) || e.title || "";

    roomAliveAt = Date.now();

    var switching = isEpisodeSwitching();
    clearEpisodeSwitch();

    if (switching && inRoom) {
      var fromRoom = remoteSwitch;
      remoteSwitch = false;
      if (fromRoom) return;
      if (canControl()) {
        currentRoomMeta.url = shareUrl(e.url, currentRoomId);
        currentRoomMeta.title = lastStreamTitle;
        roomSend({ t: "url", url: currentRoomMeta.url, ti: lastStreamTitle });
        // the new episode's length and art, once its video says
        if (iAmHost())
          setTimeout(function () {
            if (inRoom && iAmHost()) sendHostState();
          }, 2500);
      } else if (currentRoomMeta.url && e.url !== currentRoomMeta.url) {
        // a member that may not switch episodes did (a key our player doesn't own): back to the room's
        lockNotice();
        remoteSwitch = true;
        markEpisodeSwitch();
        setTimeout(function () {
          if (inRoom)
            playRoomStream(
              currentRoomMeta.url,
              currentRoomMeta.title || currentRoomName,
              currentRoomMeta.poster || ""
            );
        }, 300);
      }
      return;
    }

    if (pendingShareCard) {
      var card = pendingShareCard;
      var url = e.url;
      var fresh = Date.now() - pendingShareAt < PENDING_SHARE_MS;

      pendingShareCard = null;
      pendingShareAt = 0;

      if (fresh) {
        uiPrevController = "player";

        setTimeout(function () {
          // our player asks how (public, who drives) in its own panel; Lampa's makes the room as last time
          if (window.lampac_player_ui_active && !inRoom) {
            offerCreate = true;
            return;
          }
          console.log("[WatchTogether]", "auto create room from card menu");
          autoCreateRoomFromPending(card, url);
        }, SHARE_START_DELAY_MS);
      }
    }
  }

  if (typeof Lampa.PlayerVideo !== "undefined" && Lampa.PlayerVideo.listener) {
    Lampa.PlayerVideo.listener.follow("start", onPlayerStart);
    Lampa.PlayerVideo.listener.follow("rewind", onUserRewind);
  }

  if (typeof Lampa.Player !== "undefined" && Lampa.Player.listener) {
    Lampa.Player.listener.follow("start", onPlayerStart);
    Lampa.Player.listener.follow("destroy", function () {
      clearPendingSync();

      var vid = getVideo();
      if (vid) {
        vid._lp_hooked = false;
        clearRateAdjust(vid);
      }

      if (!inRoom && !joining) return;

      if (isEpisodeSwitching()) return;

      leaveRoom(true);
    });
  }

  if (
    typeof Lampa.PlayerPlaylist !== "undefined" &&
    Lampa.PlayerPlaylist.listener &&
    Lampa.PlayerPlaylist.listener.follow
  ) {
    Lampa.PlayerPlaylist.listener.follow("select", function () {
      // anyone's switch keeps the room (a member that may not switch is put back on the room's episode)
      if (inRoom) markEpisodeSwitch();
    });
  }

  window.addEventListener("beforeunload", function () {
    if (!inRoom) return;
    // a reload comes back in (this tab's session): no goodbye, so the room keeps this device's place meanwhile
    unloading = true;
    rememberRejoin();
    if (room) room.close();
  });

  var ICON_COPY =
    '<svg width="1.3em" height="1.3em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M5.6 15.5H5A1.5 1.5 0 0 1 3.5 14V5A1.5 1.5 0 0 1 5 3.5h9A1.5 1.5 0 0 1 15.5 5v.6"/></svg>';
  var ICON_SHARE =
    '<svg width="1.3em" height="1.3em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14.5V4M7.8 8.2 12 4l4.2 4.2M5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6"/></svg>';

  function canShare() {
    try {
      return (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      );
    } catch (err) {
      return false;
    }
  }

  function legacyCopy(text) {
    try {
      var area = document.createElement("textarea");

      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";

      document.body.appendChild(area);
      area.select();
      if (area.setSelectionRange) area.setSelectionRange(0, text.length);

      var ok = document.execCommand("copy");

      document.body.removeChild(area);

      return !!ok;
    } catch (err) {
      return false;
    }
  }

  function copyToClipboard(text, done) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () {
            done(true);
          },
          function () {
            done(legacyCopy(text));
          }
        );
        return;
      }
    } catch (err) {}

    done(legacyCopy(text));
  }

  function ensureQrStyle() {
    if (document.getElementById("watchtogether-qr-style")) return;

    var style = document.createElement("style");

    style.id = "watchtogether-qr-style";
    style.textContent =
      ".watchtogether-qr-actions{display:flex;justify-content:center;gap:0.8em;margin-top:0.9em;}" +
      ".watchtogether-qr-btn{display:inline-flex;align-items:center;justify-content:center;width:2.8em;height:2.8em;" +
      "border-radius:50%;background:rgba(255,255,255,0.14);color:#fff;cursor:pointer;" +
      "transition:background 0.2s,color 0.2s,transform 0.2s;padding:0.7em;}" +
      ".watchtogether-qr-btn.focus,.watchtogether-qr-btn:hover{background:#fff;color:#000;transform:scale(1.08);}";

    document.head.appendChild(style);
  }

  // Lampa's QR library (vender/qrcode), loaded the first time it is needed
  var qrWaiters = null;
  function withQrLib(done) {
    if (window.qrcode) return done(true);
    if (qrWaiters) {
      qrWaiters.push(done);
      return;
    }
    qrWaiters = [done];
    var finish = function (ok) {
      var list = qrWaiters || [];
      qrWaiters = null;
      for (var i = 0; i < list.length; i++) {
        try {
          list[i](ok);
        } catch (err) {}
      }
    };
    try {
      var tag = document.createElement("script");
      tag.src = serverOrigin() + "/lampa-main/vender/qrcode/qrcode.js";
      tag.async = true;
      tag.onload = function () {
        finish(!!window.qrcode);
      };
      tag.onerror = function () {
        finish(false);
      };
      document.head.appendChild(tag);
    } catch (err) {
      finish(false);
    }
  }

  // The room's invitation as a QR code (an svg filling el); done(drawn).
  function drawQr(el, text, done) {
    withQrLib(function (ok) {
      var drawn = false;
      if (ok && el) {
        try {
          var qr = window.qrcode(0, "M");
          qr.addData(text || inviteLink(), "Byte");
          qr.make();
          el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
          drawn = !!el.querySelector("svg");
        } catch (err) {}
      }
      if (done) done(drawn);
    });
  }

  function showRoomQr() {
    var link = inviteLink();

    var isMobile =
      Lampa.Platform &&
      Lampa.Platform.screen &&
      Lampa.Platform.screen("mobile");
    uiPrevController = isMobile ? "player" : "player_panel";

    ensureQrStyle();

    var actions =
      '<div class="watchtogether-qr-actions">' +
      '<div class="watchtogether-qr-btn selector" data-watchtogether-action="copy" title="' +
      safe(T.qr_copy) +
      '">' +
      ICON_COPY +
      "</div>" +
      (canShare()
        ? '<div class="watchtogether-qr-btn selector" data-watchtogether-action="share" title="' +
          safe(T.qr_share) +
          '">' +
          ICON_SHARE +
          "</div>"
        : "") +
      "</div>";

    var body = $(
      '<div style="text-align:center;">' +
        '<div style="font-size:1.6em;font-weight:300;margin-bottom:0.8em;">' +
        T.qr_title +
        " - " +
        safe(currentRoomName || currentRoomId || "") +
        "</div>" +
        '<div class="watchtogether-qr-code" style="width:20em;max-width:70vw;margin:0 auto;background:#fff;padding:0.8em;border-radius:0.6em;box-sizing:border-box;"></div>' +
        '<div style="margin-top:1em;opacity:0.7;">' +
        T.qr_hint +
        "</div>" +
        '<div style="margin-top:0.5em;font-size:0.8em;opacity:0.5;word-break:break-all;">' +
        safe(link) +
        "</div>" +
        actions +
        "</div>"
    );

    drawQr(body.find(".watchtogether-qr-code")[0], link);

    Lampa.Modal.open({
      title: "",
      size: "medium",
      html: body,
      select: body.find('[data-watchtogether-action="copy"]')[0],
      onSelect: function (item) {
        var target = $(item);
        var action =
          target.attr("data-watchtogether-action") ||
          target
            .closest("[data-watchtogether-action]")
            .attr("data-watchtogether-action");

        if (action === "copy") {
          copyToClipboard(link, function (ok) {
            lplog("invite link copy", ok ? "ok" : "failed");
            Lampa.Noty.show(ok ? T.qr_copied : T.qr_copy_fail);
          });
          return;
        }

        if (action === "share") {
          try {
            var shared = navigator.share({
              title: T.qr_title,
              text: currentRoomName || currentRoomId || T.qr_title,
              url: link,
            });

            if (shared && shared["catch"])
              shared["catch"](function (err) {
                if (err && err.name === "AbortError") return;
                lplog("share failed", err && err.name);
              });
          } catch (err) {
            lplog("share threw", err && err.message);
          }
        }
      },
      onBack: function () {
        Lampa.Modal.close();
        restoreController();
      },
    });
  }

  function createRoomFromPlayer() {
    dropStaleRoom();

    if (inRoom) {
      Lampa.Noty.show(
        T.already_in_room(currentRoomName || currentRoomId || "")
      );
      return;
    }
    if (!lastStreamUrl) {
      Lampa.Noty.show(T.need_url);
      return;
    }

    var isMobile =
      Lampa.Platform &&
      Lampa.Platform.screen &&
      Lampa.Platform.screen("mobile");
    uiPrevController = isMobile ? "player" : "player_panel";
    restoreController();

    autoCreateRoomFromPending(lastViewedCard || {}, lastStreamUrl);
  }

  if (
    typeof Lampa.Select !== "undefined" &&
    Lampa.Select.listener &&
    Lampa.Select.listener.follow
  ) {
    Lampa.Select.listener.follow("preshow", function (e) {
      if (!e || !e.active || !Array.isArray(e.active.items)) return;

      var items = e.active.items;
      var hasPlayer = false,
        hasFileMenu = false,
        isPlayerSettings = false,
        alreadyInjected = false;

      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it) continue;
        if (it.player) hasPlayer = true;
        if (it.mark || it.timeclear || it.clearmark) hasFileMenu = true;
        if (
          it.method === "size" ||
          it.method === "speed" ||
          it.method === "subs" ||
          it.method === "share" ||
          it.method === "segments"
        )
          isPlayerSettings = true;
        if (it.watchtogether_inject || it.watchtogether_inject_player)
          alreadyInjected = true;
      }
      if (alreadyInjected) return;

      if (hasPlayer && hasFileMenu) {
        items.push({
          title: T.full_card_btn,
          player: "inner",
          watchtogether_inject: true,
        });

        var originalOnSelect = e.active.onSelect;
        e.active.onSelect = function (a) {
          if (a && a.watchtogether_inject) {
            pendingShareCard = lastViewedCard || {};
            pendingShareAt = Date.now();
            Lampa.Noty.show(T.pending_share);
          }
          if (originalOnSelect) originalOnSelect(a);
        };
        return;
      }

      if (isPlayerSettings) {
        if (window.lampac_player_ui_active) return;
        items.push({
          title: T.full_card_btn,
          subtitle: inRoom ? T.player_qr_descr : T.player_create_descr,
          method: "watchtogether_create",
          watchtogether_inject_player: true,
        });

        var originalOnSelectP = e.active.onSelect;
        e.active.onSelect = function (a) {
          if (a && a.watchtogether_inject_player) {
            if (inRoom) showRoomQr();
            else createRoomFromPlayer();
            return;
          }
          if (originalOnSelectP) originalOnSelectP(a);
        };
      }
    });
  }

  // ---------------------------------------------------------------- the new player's button (player-ui)
  //
  // window.WatchTogether.status() / .share(mode, cb) / .leave(); 'lampac-wt' on window when the status changes.
  // share makes a room from what plays (when there is none yet) and hands its link out: 'telegram' - the bot
  // writes it to the account's Telegram (phones, TVs); 'copy' - the clipboard (computers).

  var createWaiters = [];
  function runCreateWaiters(ok) {
    var list = createWaiters;
    createWaiters = [];
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](ok);
      } catch (err) {}
    }
  }

  function humans() {
    if (!room) return 0;
    var n = 0;
    for (var i = 0; i < room.members.length; i++)
      if (room.members[i].uid !== "lampac") n++;
    return n;
  }

  function wtStatus() {
    var managed = inRoom && roomManaged;
    var list = managed ? people() : [];
    var d = roomDefaults();
    return {
      inRoom: inRoom,
      busy: !!(joining || createPending),
      host: inRoom && iAmHost(),
      online: !!(room && room.alive()),
      viewers: inRoom ? Math.max(1, list.length || humans()) : 0,
      name: currentRoomName || "",
      code: inRoom ? currentRoomId : "",
      link: inRoom ? inviteLink() : "",
      // a managed room: how it goes and who is in
      managed: managed,
      mode: roomMode,
      pub: roomPublic,
      creator: managed && roomCreator === pid,
      control: canControl(),
      controller: managed && roomController !== pid ? controllerLabel() : "",
      away: managed && controllerAway,
      people: list,
      // the card's "watch together": the player opens its creation panel
      offer: offerCreate && !inRoom,
      defPub: d.pub,
      defMode: d.mode,
      // the room plays: a member whose video the browser held back may start it
      playing: !!(inRoom && lastRoomSync && lastRoomSync.state === "playing"),
      title: currentRoomMeta.title || lastStreamTitle || "",
    };
  }

  var lastStatusKey = "";
  setInterval(function () {
    var st = wtStatus();
    var key = JSON.stringify(st);
    if (key === lastStatusKey) return;
    lastStatusKey = key;
    try {
      window.dispatchEvent(new CustomEvent("lampac-wt", { detail: st }));
    } catch (err) {}
  }, 500);

  function shareText() {
    var title = currentRoomMeta.title || lastStreamTitle || currentRoomName || "";
    return (
      "🍿 Смотрим вместе" +
      (title ? ": " + title : "") +
      "\n" +
      inviteLink() +
      "\nКод комнаты: " +
      currentRoomId
    );
  }

  // The bot writes to the Telegram chat the account logged in with.
  function telegramSend(text, done) {
    var token = "";
    try {
      token = String(Lampa.Storage.get("la_token", "") || "");
    } catch (err) {}
    if (!token) return done(false, "no token");
    var finished = false;
    var finish = function (ok, why) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      done(ok, why);
    };
    var timer = setTimeout(function () {
      finish(false, "timeout");
    }, 8000);
    fetch(
      serverOrigin() +
        "/users/telegram/send?token=" +
        encodeURIComponent(token) +
        "&text=" +
        encodeURIComponent(text),
      { credentials: "omit", cache: "no-store" }
    )
      .then(function (r) {
        return r.json();
      })
      .then(function (j) {
        finish(!!(j && j.secuses), (j && j.message) || "");
      })
      ["catch"](function () {
        finish(false, "network");
      });
  }

  function deliverLink(mode, cb) {
    var link = inviteLink();
    var copy = function (prefix) {
      copyToClipboard(link, function (ok) {
        cb(ok, ok ? prefix + "Ссылка скопирована, отправьте её друзьям" : link);
      });
    };
    // a phone's own share sheet (any messenger), else the clipboard
    if (mode === "share" && canShare()) {
      try {
        var sp = navigator.share({ title: "Смотрим вместе", text: shareText() });
        if (sp && sp.then) {
          sp.then(
            function () {
              cb(true, "");
            },
            function (err) {
              if (err && err.name === "AbortError") cb(true, "");
              else copy("");
            }
          );
          return;
        }
      } catch (err) {}
    }
    if (mode !== "telegram") return copy("");
    telegramSend(shareText(), function (ok, why) {
      lplog("telegram link", ok ? "sent" : "failed: " + why);
      if (ok) return cb(true, "Ссылка у вас в Telegram, перешлите её друзьям");
      var unlinked = why === "no telegram linked" || why === "no token";
      // no Telegram behind the account: the phone's own share sheet, else the clipboard
      if (canShare()) {
        try {
          var p = navigator.share({ title: "Смотрим вместе", text: shareText() });
          if (p && p.then) {
            p.then(
              function () {
                cb(true, "");
              },
              function (err) {
                if (err && err.name === "AbortError") cb(true, "");
                else copy(unlinked ? "Telegram не привязан. " : "");
              }
            );
            return;
          }
        } catch (err) {}
      }
      copy(unlinked ? "Telegram не привязан. " : "");
    });
  }

  // The player's creation panel: a room from what plays, as chosen there; cb(ok, text).
  function wtCreate(opts, cb) {
    cb = cb || function () {};
    opts = opts || {};
    offerCreate = false;
    dropStaleRoom();
    if (inRoom) return cb(true, "");
    var then = function (ok) {
      cb(ok, ok ? "" : T.create_fail);
    };
    if (createPending) {
      createWaiters.push(then);
      return;
    }
    if (!lastStreamUrl) return cb(false, T.need_url);
    var d = { pub: !!opts.pub, mode: opts.mode === "all" ? "all" : "one", quiet: true };
    saveRoomDefaults(d);
    createWaiters.push(then);
    autoCreateRoomFromPending(lastViewedCard || {}, lastStreamUrl, true, d);
    // createRoom said no before it began (already in a room, no address)
    if (!createPending) runCreateWaiters(inRoom);
  }

  // rights in a managed room: the server checks who asks
  function wtGive(toPid) {
    if (!inRoom || !roomManaged || !toPid) return false;
    return roomSend({ t: "give", to: String(toPid) });
  }

  function wtTake() {
    if (!inRoom || !roomManaged) return false;
    return roomSend({ t: "take" });
  }

  function wtMode(mode, pub) {
    if (!inRoom || !roomManaged) return false;
    var o = { t: "mode", m: mode === "all" ? "all" : "one" };
    if (typeof pub === "boolean") o.pub = pub;
    return roomSend(o);
  }

  function wtShare(mode, cb) {
    cb = cb || function () {};
    dropStaleRoom();
    if (inRoom) return deliverLink(mode, cb);
    var then = function (ok) {
      if (ok) deliverLink(mode, cb);
      else cb(false, T.create_fail);
    };
    if (createPending) {
      createWaiters.push(then);
      return;
    }
    if (!lastStreamUrl) return cb(false, T.need_url);
    createWaiters.push(then);
    autoCreateRoomFromPending(lastViewedCard || {}, lastStreamUrl, true);
    // createRoom said no before it began (already in a room, no address)
    if (!createPending) runCreateWaiters(inRoom);
  }

  window.WatchTogether = {
    version: META.version,
    log: function () {
      return logRing.join("\n");
    },
    dump: function () {
      console.log(logRing.join("\n"));
      return logRing.length;
    },
    state: function () {
      var vid = getVideo();
      return {
        room: currentRoomId,
        name: currentRoomName,
        host: iAmHost(),
        owner: currentRoomOwner,
        inRoom: inRoom,
        joining: joining,
        members: memberCount(),
        relay: room && room.ws ? room.ws.readyState : null,
        lobby: !!(lobbyHost && lobbyHost.alive()),
        managed: roomManaged,
        mode: roomMode,
        pub: roomPublic,
        controller: roomController,
        creator: roomCreator,
        away: controllerAway,
        people: roomPeople,
        hold: holdActive,
        holdPosition: holdPosition,
        holdWaiting: Object.keys(holdWaiting),
        initialSyncLock: initialSyncLock,
        clockOffset: Math.round(serverTimeOffset),
        echoPending: Object.keys(echoPending).length,
        video: vid
          ? {
              position: vid.currentTime,
              paused: vid.paused,
              rate: vid.playbackRate,
              readyState: vid.readyState,
              buffering: !!vid._lp_buffering,
            }
          : null,
      };
    },
    leave: function () {
      leaveRoom(true);
      return "left";
    },
    status: wtStatus,
    share: wtShare,
    create: wtCreate,
    give: wtGive,
    take: wtTake,
    mode: wtMode,
    qr: drawQr,
    // the creation panel was shown (or dismissed): the card's offer is used up
    offered: function () {
      offerCreate = false;
    },
    rooms: openRoomBrowser,
    // a title's own «Смотреть вместе» (movixio-ui): the room is offered as soon as this title plays, as from the
    // card menu's item; false in a room already (the caller opens the room's window instead)
    prepare: function (card) {
      dropStaleRoom();
      if (inRoom || joining) return false;
      pendingShareCard = card || lastViewedCard || {};
      pendingShareAt = Date.now();
      return true;
    },
  };

  // ---------------------------------------------------------------- the waiting screen (joining a room)
  //
  // Lampa's own loading screen (its media-loading markup and styles): the title's backdrop and logo filling up as
  // the room comes in - the socket, the room's state, the video at the room's place. Over the player (z 52: under
  // Lampa's menus, messages and keyboard) until the video is where the room is; WAIT_MAX_MS at most.

  var waitEl = null;
  var waitTimer = null;
  var waitShownAt = 0;
  var waitKey = "";
  var waitTap = false;
  var waitPrevController = "";

  function waitMediaOf(info) {
    info = info || {};
    return {
      title: info.title || info.name || "",
      background: info.backdrop || info.poster || "",
      logo: info.logo || "",
    };
  }

  function waitMark(media, cls) {
    var mark = $('<div class="media-loading__mark-content ' + cls + '"></div>');
    if (media.logo) {
      var img = $('<img class="media-loading__logo" alt="">');
      img.on("error", function () {
        // a logo that doesn't load: the title in letters
        waitKey = "";
        waitMedia({ title: media.title, background: media.background, logo: "" });
      });
      mark.append(img.attr("src", media.logo));
    } else
      mark.append(
        $('<div class="media-loading__title"></div>').text(media.title || T.head_title)
      );
    return mark;
  }

  function waitMedia(media) {
    if (!waitEl) return;
    media = media || {};
    var key = [media.title || "", media.background || "", media.logo || ""].join("|");
    if (key === waitKey) return;
    // nothing new to show: keep what is there
    if (!media.title && !media.background && !media.logo && waitKey) return;
    waitKey = key;
    var bd = waitEl.find(".media-loading__backdrop");
    if (media.background) bd.attr("src", media.background).removeClass("hide");
    else bd.attr("src", "").addClass("hide");
    waitEl
      .find(".media-loading__mark-background")
      .empty()
      .append(waitMark(media, "media-loading__mark-content--background"));
    waitEl
      .find(".media-loading__mark-fill")
      .empty()
      .append(waitMark(media, "media-loading__mark-content--foreground"));
    waitEl.toggleClass("media-loading--text", !media.logo);
  }

  function waitStep(text, progress) {
    if (!waitEl) return;
    if (text && !waitTap) waitEl.find(".media-loading__speed").text(text);
    if (typeof progress === "number") {
      var fill = waitEl.find(".media-loading__mark-fill");
      var now = parseFloat(fill[0].style.width) || 0;
      if (progress > now) fill.css("width", Math.min(100, progress) + "%");
    }
  }

  function waitShow(text, media) {
    if (!waitEl) {
      waitEl = $(
        '<div class="media-loading media-loading--standalone watchtogether-wait" style="z-index:52">' +
          '<img class="media-loading__backdrop hide" alt="">' +
          '<div class="media-loading__shade"></div>' +
          '<div class="media-loading__content">' +
          '<div class="media-loading__mark">' +
          '<div class="media-loading__mark-background"></div>' +
          '<div class="media-loading__mark-fill"></div>' +
          "</div>" +
          '<div class="media-loading__status"><div class="media-loading__row media-loading__row--main">' +
          '<span class="media-loading__speed"></span>' +
          "</div></div>" +
          "</div></div>"
      );
      // the browser held the room's video back (no tap yet on this page): a tap starts it
      waitEl.on("click", function () {
        if (!waitTap) return;
        var vid = getVideo();
        if (vid) {
          expectPlay();
          playVideo(vid);
        }
        waitHide();
      });
      waitKey = "";
      waitTap = false;
      waitShownAt = Date.now();
      $("body").append(waitEl);
      waitController(true);
    }
    waitMedia(media && (media.title || media.background || media.logo) ? media : { title: "" });
    waitStep(text, 8);
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = setTimeout(function () {
      waitTimer = null;
      waitHide();
    }, WAIT_MAX_MS);
  }

  function waitHide(immediate) {
    if (!waitEl) return;
    var el = waitEl;
    waitEl = null;
    waitTap = false;
    if (waitTimer) {
      clearTimeout(waitTimer);
      waitTimer = null;
    }
    waitController(false);
    // in the room for real: the invitation is used up
    if (inRoom) forgetInvite();
    if (immediate) {
      el.remove();
      return;
    }
    el.find(".media-loading__mark-fill").css("width", "100%");
    el.addClass("media-loading--leaving");
    setTimeout(function () {
      el.remove();
    }, 320);
  }

  // Back on the waiting screen cancels the join while Lampa's player isn't up; once it is, its own Back leaves
  // the room (the player closes).
  function waitController(on) {
    if (on) {
      if (playerIsOpen()) return;
      waitPrevController = controllerName();
      try {
        Lampa.Controller.add("watchtogether_wait", {
          invisible: true,
          toggle: function () {
            Lampa.Controller.clear();
          },
          back: cancelJoin,
        });
        Lampa.Controller.toggle("watchtogether_wait");
      } catch (err) {}
      return;
    }
    if (controllerName() !== "watchtogether_wait") return;
    if (playerIsOpen()) {
      try {
        Lampa.Controller.toggle("player");
      } catch (err) {}
    } else restoreController(waitPrevController || "content");
  }

  // the room's video is at the room's place (or as near as it gets): the screen gives way
  function waitCheck() {
    if (!waitEl || !inRoom || !playerIsOpen()) return;
    var vid = getVideo();
    if (!vid || vid.readyState < 2 || vid.seeking) return;
    var t = targetInitialState || lastRoomSync;
    if (t) {
      var expected = expectedPositionNow(t.state, t.position, t.atServerTime);
      if (Math.abs((vid.currentTime || 0) - expected) > 3 && Date.now() - waitShownAt < WAIT_MAX_MS - 8000)
        return;
      if (t.state === "playing" && vid.paused) {
        // the browser won't start it without a tap on this page: ask for one
        if (vid.readyState >= 3 && !waitTap && Date.now() - waitShownAt > 2500) {
          waitTap = true;
          waitEl.css("cursor", "pointer");
          waitEl.find(".media-loading__speed").text(T.wait_tap);
          waitStep("", 95);
          // the remote's OK goes to our player (its play key starts the video), the screen follows on "playing"
          waitController(false);
        }
        return;
      }
    }
    waitHide();
  }

  // ---------------------------------------------------------------- invitations (/?room=) and a reload in a room

  // our links carry base64("CODE:password"); a bare code typed into the address (?room=R2P2Y8) is taken too
  function decodeMarker(raw) {
    try {
      var text = decodeURIComponent(escape(atob(decodeURIComponent(String(raw)))));
      var i = text.indexOf(":");
      var code = normalizeCode(i >= 0 ? text.substr(0, i) : text);
      if (i >= 0 && code.length >= 4 && code.length <= 16) return { code: code, pwd: text.substr(i + 1) };
    } catch (err) {}
    var bare = String(raw);
    try {
      bare = decodeURIComponent(bare);
    } catch (err) {}
    if (!/^[\s0-9A-Za-z\u0400-\u04ff-]{4,24}$/.test(bare)) return null;
    bare = normalizeCode(bare);
    return bare.length >= 4 && bare.length <= 16 ? { code: bare, pwd: "", bare: true } : null;
  }

  // read at once and taken off the address (a reload or a copied address doesn't walk back in); it waits in this
  // tab's session until the room plays
  (function takeInvite() {
    var m = String(location.search || "").match(/[?&]room=([^&#]+)/);
    if (!m) return;
    try {
      sessionStorage.setItem(INVITE_KEY, m[1]);
    } catch (err) {}
    try {
      var q = String(location.search)
        .replace(/([?&])room=[^&#]*&?/, "$1")
        .replace(/[?&]$/, "");
      history.replaceState(history.state, "", location.pathname + q + location.hash);
    } catch (err) {}
  })();

  function forgetInvite() {
    try {
      sessionStorage.removeItem(INVITE_KEY);
    } catch (err) {}
  }

  // the account plugin's gate: watching needs an account here
  function needsLogin() {
    try {
      if (!Lampa.Player || !Lampa.Player.__la_gated) return false;
      return !(Lampa.Storage.get("la_token", "") || Lampa.Storage.get("account_email", ""));
    } catch (err) {
      return false;
    }
  }

  function startPending() {
    var raw = "";
    var link = true;
    try {
      raw = sessionStorage.getItem(INVITE_KEY) || "";
    } catch (err) {}
    if (!raw) {
      link = false;
      try {
        raw = sessionStorage.getItem(REJOIN_KEY) || "";
      } catch (err) {}
    }
    var inv = raw ? decodeMarker(raw) : null;
    if (!inv) {
      forgetInvite();
      return;
    }
    if (inRoom || joining) return;
    if (needsLogin()) {
      // its login reloads the page: the invitation waits in this tab's session until then
      Lampa.Noty.show(T.login_first);
      try {
        Lampa.Player.play({ url: "about:blank", title: "" });
      } catch (err) {}
      return;
    }
    console.log("[WatchTogether]", lplog((link ? "invitation " : "rejoin ") + inv.code + (inv.bare ? " (code)" : "")));
    if (inv.bare) joinCode(inv.code, true);
    else joinRoom(inv.code, inv.pwd, inv.code, { link: true });
  }

  // once Lampa is up, with our player loaded (it plays the room) - or 4 s without it
  (function whenReady() {
    var started = 0;
    var go = function () {
      if (!started) started = Date.now();
      if (!window.lampac_player_ui && Date.now() - started < 4000) {
        setTimeout(go, 200);
        return;
      }
      setTimeout(startPending, 300);
    };
    if (window.appready) go();
    else
      Lampa.Listener.follow("app", function (e) {
        if (e.type === "ready") go();
      });
  })();

  registerSettings();
  console.log(
    "[WatchTogether]",
    lplog(
      "started, relay: " +
        getRelay() +
        ", lang: " +
        _rawLang +
        ", name: " +
        getDisplayName()
    )
  );
})();
