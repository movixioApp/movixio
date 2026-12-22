<p align="center"><img src=".github/assets/banner.png" alt="Movixio" width="640"></p>

<p align="center">
  <a href="https://github.com/movixioApp/movixio/actions/workflows/checks.yml"><img src="https://github.com/movixioApp/movixio/actions/workflows/checks.yml/badge.svg" alt="Проверки"></a>
  <a href="https://github.com/movixioApp/movixio/actions/workflows/image.yml"><img src="https://github.com/movixioApp/movixio/actions/workflows/image.yml/badge.svg" alt="Образ"></a>
  <img src="https://img.shields.io/badge/статус-альфа-ff3b3b" alt="Статус: альфа">
  <a href="LICENSE"><img src="https://img.shields.io/badge/лицензия-AGPL--3.0-blue" alt="Лицензия AGPL-3.0"></a>
</p>

Movixio — домашний медиасервер, который вы ставите на свой компьютер или VPS. Он ищет фильмы и сериалы у сторонних источников и показывает их в одном интерфейсе: в браузере, на телефоне и на телевизоре. Сделан на основе [Lampac NextGen](https://github.com/lampac-nextgen/lampac) и [Lampa](https://github.com/yumata/lampa).

*Self-hosted media server with its own UI on top of Lampac NextGen and Lampa. Alpha. The interface and docs are in Russian.*

> [!WARNING]
> **Это альфа-версия.** Возможны ошибки, потеря данных и изменения без предупреждения. Делайте резервные копии.

> [!IMPORTANT]
> Movixio — агрегатор. Он не содержит и не хранит фильмы, а источники разработчикам не принадлежат. За то, что вы смотрите и кому даёте доступ, отвечаете вы. Подробнее: [условия использования](TERMS.md).

## Установка

Нужен сервер с Linux и права root.

```bash
curl -fsSL https://raw.githubusercontent.com/movixioApp/movixio/main/install.sh -o install.sh
sudo bash install.sh
```

Установщик покажет условия, проверит сервер, при необходимости поставит Docker, задаст несколько вопросов и запустит Movixio. Адрес он выведет в конце, обычно это `http://адрес-сервера:9118`.

| | Минимум | Удобно |
| --- | --- | --- |
| Память | 512 МБ (облегчённый режим, нужен файл подкачки) | 2 ГБ |
| Процессор | 1 ядро, x86-64 или ARM64 | 2 ядра |
| Диск | 8 ГБ | 20 ГБ и больше |

**Системы:** Ubuntu, Debian, Raspberry Pi OS, Fedora, CentOS, RHEL, Rocky, AlmaLinux, Arch, Alpine (сначала `apk add bash curl`). На других системах поставьте [Docker](https://docs.docker.com/engine/install/) сами. Автоматически проверяется только Ubuntu.

### Что спросит установщик

1. **Условия.** Без согласия установка не начнётся.
2. **Отчёты об ошибках.** По желанию, ответ по умолчанию «нет». Что в них входит: [PRIVACY.md](PRIVACY.md).
3. **TMDB.** Общий ключ или свой ([получить бесплатно](https://www.themoviedb.org/settings/api)).
4. **Постеры.** `image.tmdb.org`, `imagetmdb.com`, `cub.black` или свой адрес.
5. **Перекодирование видео.** Сервер на ходу сжимает фильм до 1080p, 720p или 480p. Это помогает при медленном интернете и на устройствах, которые не открывают 4K, HEVC или HDR. Видеокарту установщик находит и подключает сам, см. [ниже](#видеокарта).
6. **Вход.** Через Telegram-бота (нужен токен от [@BotFather](https://t.me/BotFather), а если Telegram с сервера не открывается, ещё и прокси) или без входа.
7. **Порт.** По умолчанию 9118.

### Видеокарта

Для перекодирования подходят карты **AMD**, **Intel** (в том числе встроенные) и **NVIDIA**. Драйвер должен уже стоять на сервере, остальное сделает установщик:

- найдёт карту и передаст её контейнеру, а если карт несколько, спросит, какую взять;
- для NVIDIA предложит поставить `nvidia-container-toolkit`. После этого Docker перезапустится вместе с остальными вашими контейнерами;
- в конце напишет, заработала карта или видео перекодирует процессор.

Без видеокарты один зритель займёт 2–4 ядра процессора, а фильмы 4K и HDR слабому процессору могут быть не по силам, поэтому ответ по умолчанию «нет». Если сервер — виртуальная машина или контейнер LXC, карту сначала нужно передать ему на хосте. В Proxmox для LXC это «Ресурсы → Добавить → Device Passthrough» и путь `/dev/dri/renderD128`. Поставили карту позже? Запустите `sudo bash install.sh --reconfigure`.

> Проверено на AMD Radeon RX 470 и на процессоре. Intel и NVIDIA пока не проверялись на настоящих картах: [сообщите](https://github.com/movixioApp/movixio/issues), если что-то не так.

### Облегчённый режим

Включается сам, если памяти меньше 1,5 ГБ. В нём нет перекодирования, источников, которым нужен браузер, и части зарубежных источников. Первый запуск может занять 10–15 минут.

## Управление

```bash
sudo bash install.sh --update        # обновить, настройки не меняются
sudo bash install.sh --reconfigure   # ответить на вопросы заново
sudo bash install.sh --uninstall     # удалить; с --purge вместе с данными
docker logs --tail 100 movixio       # журнал
docker logs --tail 100 movixio-abr   # журнал перекодирования
```

Всё лежит в `/opt/movixio`: настройки в `config/init.conf`, служебный пароль администратора в `config/passwd`, данные в `data`. База хранится в томе Docker `movixio_pgdata`.

Резервная копия базы:

```bash
docker exec movixio-postgres pg_dump -U movixio movixio | gzip > movixio.sql.gz
```

Установка без вопросов, например для Ansible:

```bash
sudo MOVIXIO_IMAGES=imagetmdb bash install.sh --yes --accept-terms --port 9118
```

Все ключи и переменные: `bash install.sh --help`.

### Доступ из интернета

Поставьте Movixio с ключом `--local` и направьте на него домен. Пример для Caddy, сертификат он получит сам:

```
movies.example.com {
    reverse_proxy 127.0.0.1:9118
}
```

## Чего пока нет

- Скачивания фильмов для просмотра без интернета.
- Проверенной работы на 512 МБ с несколькими зрителями одновременно.
- Приложений для телефона и телевизора: Movixio открывается в браузере.

## Разработка

Как собрать, проверить и предложить изменение: [CONTRIBUTING.md](CONTRIBUTING.md). Об уязвимостях сообщайте [закрыто](SECURITY.md).

## Лицензия

[GNU AGPL-3.0](LICENSE). Если вы изменили Movixio и открыли его другим людям, дайте им исходный код своей версии. Авторы исходных проектов и сторонние компоненты: [NOTICE.md](NOTICE.md).

*This product uses the TMDB API but is not endorsed or certified by TMDB.*
