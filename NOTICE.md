# Авторы и лицензии

Movixio распространяется по **GNU AGPL-3.0** (файл [LICENSE](LICENSE)).

## Происхождение

Movixio — изменённая версия [Lampac NextGen](https://github.com/lampac-nextgen/lampac) (AGPL-3.0), которая продолжает [Lampac](https://github.com/immisterio/Lampac) автора immisterio. Права на исходный код принадлежат его авторам. Изменения Movixio сделаны в 2025–2026 годах и распространяются по той же лицензии. Movixio не связан с авторами этих проектов и не одобрен ими.

Основные изменения: интерфейс и плеер (`tools/movixio-ui`, `tools/movixio-desk`, `tools/player-ui`), панель управления, «Автопоиск», «Смотреть вместе», локальные учётные записи, хранение данных в PostgreSQL, отчёты об ошибках, установщик.

Файлы Android-приложения, библиотеки GStreamer для Windows и шрифты Segoe UI из исходного проекта сюда не входят.

## Клиент Lampa

[Lampa](https://github.com/yumata/lampa), автор Yumata, **GPL-2.0**. Образ содержит изменённую копию. При сборке в ней меняются название, заставка, иконки, цвета фона, подпись карточки без постера, порядок загрузки дополнений и библиотеки dash.js, число последних запросов в поиске, а `index.html` подключает `/lampainit.js`. Всё это делают `Dockerfile` и `tools/movixio-brand`, остальной код Lampa не тронут. Точная версия записана в `Modules/LampaWeb/ModInit.cs` (поле `tree`), исходный код: `https://github.com/yumata/lampa/tree/<версия>`. Части Lampa, тоже с нашими картинками, есть в `Modules/LampaWeb/widgets` и `Core/wwwroot/sisi`. Это отдельная программа, которая работает в браузере.

## Входит в репозиторий

| Компонент | Лицензия |
| --- | --- |
| [React](https://react.dev), [Motion](https://motion.dev) (попадают в собранный интерфейс) | MIT |
| Шрифты [Onest](https://github.com/googlefonts/onest) и [Unbounded](https://github.com/w3f/unbounded) | SIL OFL 1.1, тексты в `tools/movixio-ui/fonts` |
| [MonoTorrent](https://github.com/alanmcgovern/monotorrent), [Mono.Nat](https://github.com/alanmcgovern/Mono.Nat), [ReusableTasks](https://github.com/alanmcgovern/ReusableTasks) | MIT |
| [BencodeNET](https://github.com/Krusen/BencodeNET) | The Unlicense |
| [Telegram.Bot](https://github.com/TelegramBots/Telegram.Bot) | MIT |
| [Gir.Core](https://github.com/gircore/gir.core) | MIT |
| webOSTV.js | Apache-2.0, текст рядом с файлом |
| simple-keyboard, Notify.js, jQuery | MIT |
| `libgsthdrtonemap` | исходный код в `Modules/GStreamer/native`; собирается с GStreamer (LGPL), FFmpeg (GPL) и zimg (WTFPL) |

Пакеты NuGet и npm перечислены в `Directory.Packages.props` и `package-lock.json`, лицензии указаны на их страницах.

**GeoLite2.** This product includes GeoLite2 data created by MaxMind, available from <https://www.maxmind.com>.

## Входит только в образы контейнеров

| Компонент | Лицензия |
| --- | --- |
| Debian и его пакеты, в том числе Chromium (BSD и другие), GStreamer (LGPL, отдельные модули GPL), ImageMagick | файлы `/usr/share/doc/*/copyright` внутри образа; исходный код: <https://sources.debian.org> |
| [.NET](https://github.com/dotnet) | MIT |
| [FFmpeg](https://ffmpeg.org), сборка [BtbN](https://github.com/BtbN/FFmpeg-Builds) | GPL-3.0, текст в `/usr/share/licenses/ffmpeg`; исходный код и сценарии сборки по ссылкам |
| Образ перекодирования `movixio-abr`: FFmpeg (GPL), Mesa (MIT), драйверы Intel VA-API (MIT, BSD), Python (PSF), aiohttp (Apache-2.0) из Debian | файлы `/usr/share/doc/*/copyright` внутри образа; исходный код: <https://sources.debian.org> |

## Загружается при работе

[TorrServer](https://github.com/YouROK/TorrServer), GPL-3.0: сервер скачивает его с GitHub автора при первом запуске.

## Данные

*This product uses the TMDB API but is not endorsed or certified by TMDB.*

Названия и знаки других проектов и служб принадлежат их владельцам.
