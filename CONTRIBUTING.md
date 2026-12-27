# Участие в разработке

Ошибки и идеи пишите в [Issues](https://github.com/movixioApp/movixio/issues). Приложите версию (`/version`), ОС, объём памяти и конец журнала: `docker logs --tail 100 movixio`. Удалите из журнала токены, адреса и имена.

## Сборка

```bash
docker build -t movixio:local .
sudo MOVIXIO_IMAGE=movixio:local MOVIXIO_SKIP_PULL=1 bash install.sh
```

Без Docker нужны .NET SDK 10 и Node.js 24:

```bash
dotnet build Core/Core.csproj -c Release -p:PlaywrightPlatform=none
(cd tools/player-ui && npm ci && npm run build)
(cd tools/movixio-desk && npm ci && npm run build)
node tools/movixio-ui/build.mjs
(cd tools/movixio-admin && npm ci && npm run build)   # панель управления: dist/ → wwwroot/admin
```

## Проверки

```bash
bash tests/installer.sh        # установщик: Docker и сеть заменены заглушками
shellcheck -S warning install.sh tests/installer.sh
node tools/i18n/check.mjs      # у каждого текста есть перевод (нужен npm ci в tools/player-ui)
```

## Правила

- Один pull request — одно изменение, с описанием, что и зачем.
- Никаких паролей, токенов, личных адресов и имён серверов в коде, примерах и тестах.
- Тексты интерфейса пишутся по-русски внутри `T('…')`, переводы лежат в `tools/i18n`: порядок описан в [README](tools/i18n/README.md).
- Новое поле в отчёте об ошибках сначала описывается в [PRIVACY.md](PRIVACY.md).
- Ваш код распространяется по AGPL-3.0. Чужой код добавляйте, только если его лицензия с ней совместима, и указывайте автора в [NOTICE.md](NOTICE.md).
