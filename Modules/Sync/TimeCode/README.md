# TimeCode

Учёт и синхронизация **таймкодов** (пользовательские отметки на шкале времени): данные в **SQLite** через **`SqlContext`**, API под **`/timecode/`**, JS-плагин **`timecode.js`** (на диске шаблон **`plugin.js`**).

Пространство имён: **`TimeCode`**.

## Интерфейс

**`IModuleLoaded`**, **`IModuleConfigure`** — в **`Configure`** регистрируется **`AddDbContextFactory<SqlContext>`** (как в **Sync**).

## Жизненный цикл (`ModInit`)

| Этап | Действие |
|------|----------|
| **`Loaded`** | **`modpath = baseconf.path`**, **`updateConf()`**, **`UpdateInitFile`**, вставка **`limit_map`** в **`WAF`**, **`SqlContext.Initialization(ApplicationServices)`** |
| **`Dispose`** | отписка от **`UpdateInitFile`** (**`NwsEvents` здесь не вызывается** — в отличие от **Sync** / **Storage**) |

## Конфигурация

Секция в `init.conf`: **`TimeCode`** — **`ModuleInvoke.Init("TimeCode", new ModuleBaseConf { … })`**.

Дефолт в коде — только WAF:

| Префикс | Лимит |
|---------|--------|
| **`^/timecode/`** | **10** запросов / **1** с |
| **`^/ai/`** | **3** запроса / **5** с |
| **`^/introdb/`** | **5** запросов / **1** с |

Секция **`introskip`** (`SkipConf` в **`SkipSegments.cs`**) — метки пропуска:

| Поле | По умолчанию | Смысл |
|------|--------------|-------|
| **`enable`** | `true` | выключатель **`/introdb/segments`** |
| **`theintrodb_key`**, **`skipdb_key`** | `""` | личные ключи TheIntroDB / SkipDB (чтение работает и без них; ключи только в `init.conf`, клиенту не уходят) |
| **`aniskip`** | `true` | аниме через AniSkip (TMDB → MAL по списку Fribb/anime-lists, `cache/introskip/`) |
| **`prefetch_next`** | `true` | после серии заранее спросить следующую |
| **`recheck_empty_hours`** | `24` | через сколько снова спросить серию без меток |
| **`refresh_days`** | `30` | через сколько в фоне перепроверить найденные метки |

Расширения **`ModuleBaseConf`** — общие поля базового модуля.

## HTTP (`TimeCodeController`)

| Маршрут | Метод | Назначение |
|---------|-------|------------|
| **`timecode.js`**, **`timecode/js/{token}`** | **GET** | Читает **`{modpath}/plugin.js`**, подставляет **`{localhost}`**, **`{token}`** |
| **`/timecode/all`** | **GET** | Query **`card_id`** — словарь таймкодов пользователя по карточке (требуется **`requestInfo.user_uid`**) |
| **`/timecode/add`** | **POST** | Query **`card_id`**, form **`id`**, **`data`** — upsert записи в таблицу **`timecodes`** (семафор **`SqlContext.semaphoreKey`**) |
| **`introdb/segments`** | **GET** | Query **`imdb_id`**, **`tmdb_id`**, для сериала **`season`** + **`episode`** — где заставка, пересказ, титры и превью: `{intro, recap, credits, preview: {start_sec, end_sec \| null, source} \| null, sources}` (`end_sec: null` — до конца видео) |

## Сохранение места (`plugin.js`)

- Во время просмотра место уходит на сервер раз в несколько секунд, а точная секунда — сразу: на паузе, при закрытии плеера и когда страницу свернули или закрыли (**`sendBeacon`**).
- При открытии карточки побеждает **более поздняя** отметка (**`updated`**), а не та, что дальше: отмотали назад на одном устройстве — на другом будет то же место. У старых отметок без времени берётся та, что дальше.
- Нет сети — отметки ждут в браузере (**`lampac_timecode_unsent`**, до 50) и уходят, когда сеть вернулась. Если за это время на сервере появилась более новая, она остаётся.
- Конец серии на титрах отмечает серию просмотренной целиком.

## Метки пропуска (`SkipSegments.cs`)

Сервер спрашивает параллельно **TheIntroDB** (`api.theintrodb.org/v4/media`, фильмы и сериалы), **SkipDB** (`api.skipdb.tv`), **IntroDB** (`api.introdb.app`, только сериалы) и для аниме **AniSkip** (`api.aniskip.com`). Из ответов по каждому типу берётся метка с наибольшим весом; согласие других источников (±5 с) добавляет вес. Ответ на всё — не дольше 6,5 с.

Всё хранится навсегда в таблице **`skipsegments`** (контекст **`SkipContext`**, та же Postgres; без неё — SQLite **`database/SkipSegments.sql`**): итог для плеера и сырые ответы каждого источника. Найденные метки не затираются пустым или неудачным ответом.

В плеере (**`plugin.js`**) кнопка «Пропустить» стоит всю заставку. Кто нажал её один раз, тому в следующих сериях этого сериала то же место пропускается само через 5 секунд (кнопка заполняется), пока зритель не выберет «Смотреть заставку». Выбор хранится в браузере (`lampac_seg_skipped`), титров не касается, при совместном просмотре само ничего не пропускается.

**`getUserid`**: по умолчанию **`user_uid`**, при **`profile_id`** в query — составной id; очистка символов regex’ом.

## Зависимости

- **EF Core**: фабрика **`IDbContextFactory<SqlContext>`**; БД SQLite **`database/TimeCode.sql`** (отдельно от **`database/Sync.sql`** модуля **Sync**).
- Таблица **`timecodes`**, модель **`SqlModel`** — в **`SqlContext.cs`**.

## Связь с Sync / Storage

**Sync** создаёт каталоги **`database/storage`**. **TimeCode** хранит таймкоды в **`database/TimeCode.sql`**, закладки **Sync** — в **`database/Sync.sql`**. Модуль **TimeCode** **не** вызывает **`NwsEvents`**.

## Файлы

| Файл | Роль |
|------|------|
| **`ModInit.cs`** | WAF, EF, инициализация БД |
| **`Controller.cs`** | **`/timecode/*`**, выдача JS |
| **`plugin.js`** | Шаблон клиентского скрипта (отдаётся как **`timecode.js`**) |
| **`SqlContext.cs`**, **`SqlModel`** | Персистентность |
| **`SkipSegments.cs`** | Метки пропуска: источники, слияние, таблица **`skipsegments`**, TMDB → MAL |
