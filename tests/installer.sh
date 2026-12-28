#!/usr/bin/env bash
# Проверка install.sh без Docker, сети и прав root: их заменяют заглушки в начале PATH.
#   bash tests/installer.sh            все части параллельно
#   bash tests/installer.sh telegram   одна часть
set -uo pipefail
export LC_ALL=C   # как на минимальном сервере

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SH="$ROOT/install.sh"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

PARTS=(terms server plain panel service again remove tmdb telegram transcode cards nvidia small keys resume system)
if [ $# = 0 ]; then
  for p in "${PARTS[@]}"; do bash "$0" "$p" > "$T/$p.log" 2>&1 & done
  wait
  for p in "${PARTS[@]}"; do cat "$T/$p.log"; done
  ok="$(cat "$T"/*.log | grep -c '^ok ')"; bad="$(cat "$T"/*.log | grep -c '^FAIL ')"
  done_="$(cat "$T"/*.log | grep -c '^конец части')"
  echo "Пройдено: $ok, ошибок: $bad, частей: $done_ из ${#PARTS[@]}"
  [ "$bad" = 0 ] && [ "$done_" = "${#PARTS[@]}" ]
  exit
fi

PORT=39118
KEY=0123456789abcdef0123456789abcdef
TOKEN=123456789:AAtesttesttesttesttesttesttesttest
PY=python3; "$PY" -c '' 2>/dev/null || PY=python
export PYTHONUTF8=1

check() { # check "что" команда…
  local name="$1"; shift
  if "$@" > "$T/why" 2>&1; then echo "ok   $name"
  else echo "FAIL $name"; tail -3 "$T/why" | sed 's/^/     > /'; if [ -f "$T/out" ]; then tail -6 "$T/out" | sed 's/^/     | /'; fi; fi
}
has()  { grep -qF -- "$1" "$T/out"; }
hasnt() { ! grep -qF -- "$1" "$2"; }
code() { [ "$CODE" = "$1" ]; }
conf() { # conf путь.к.полю значение
  "$PY" - "$MOVIXIO_DIR/config/init.conf" "$1" "$2" <<'PY'
import json, sys
v = json.load(open(sys.argv[1], encoding='utf-8'))
for k in sys.argv[2].split('.'):
    v = v[k]
sys.exit(0 if (v if isinstance(v, str) else json.dumps(v)) == sys.argv[3] else 1)
PY
}
skips() { "$PY" -c "import json,sys; sys.exit(sys.argv[2] not in json.load(open(sys.argv[1],encoding='utf-8'))['BaseModule']['SkipModules'])" "$MOVIXIO_DIR/config/init.conf" "$1"; }
in_compose() { grep -qF -- "$1" "$MOVIXIO_DIR/docker-compose.yaml"; }

# ---------------------------------------------------------------- заглушки

mkdir "$T/bin"
stub() { cat > "$T/bin/$1"; chmod +x "$T/bin/$1"; }
stub uname  <<'S'
#!/bin/sh
if [ "$1" = -m ]; then echo "${STUB_ARCH:-x86_64}"; else echo Linux; fi
S
stub id     <<'S'
#!/bin/sh
echo "${STUB_UID:-0}"
S
stub chown    <<< '#!/bin/sh'
stub df       <<< $'#!/bin/sh\necho; echo "/dev/x 99999999 1 $((${STUB_DISK:-50000} * 1024)) 1% /"'
stub hostname <<< $'#!/bin/sh\nexit 1'
stub sleep    <<< '#!/bin/sh'
stub systemctl <<< $'#!/bin/sh\necho "systemctl $*" >> "$STUB_LOG"; exit "${STUB_SYSTEMCTL:-0}"'
stub systemd-detect-virt <<< $'#!/bin/sh\necho "${STUB_VIRT:-none}"; [ -n "$STUB_VIRT" ]'
stub nvidia-smi <<< $'#!/bin/sh\nif [ -n "$STUB_NVIDIA" ]; then echo "$STUB_NVIDIA"; fi'
stub nvidia-ctk <<< $'#!/bin/sh\necho "nvidia-ctk $*" >> "$STUB_LOG"; touch "$STUB_CTK"'
stub docker <<'S'
#!/bin/sh
echo "$*" >> "$STUB_LOG"
case "$*" in
  --version) echo "Docker version 0-stub" ;;
  *"--gpus"*) [ -e "$STUB_CTK" ] ;;
  "pull -q"*) if [ -n "$STUB_DENIED" ]; then echo "Error response from daemon: error from registry: unauthorized"; exit 1; fi ;;
  *" pull"*) exit "${STUB_PULL:-0}" ;;
  "container inspect"*) exit "${STUB_STARTED:-0}" ;;
  "image inspect"*) [ -n "$STUB_IMAGE" ] || exit 1
    if [ "$STUB_IMAGE" = new ] && grep -q "^compose.* pull" "$STUB_LOG"; then echo sha256:new; else echo sha256:old; fi ;;
esac
S
stub curl <<'S'
#!/usr/bin/env bash
echo "curl $*" >> "$STUB_LOG"
url="" proxy="" code=0 out=""
while [ $# -gt 0 ]; do
  case "$1" in
    -K) read -r _ _ url; url="${url//\"/}" ;;
    -x) shift; proxy="$1" ;;
    -w) code=1; shift ;;
    -o) shift; out="$1" ;;
    -m|--speed-limit|--speed-time) shift ;;
    http*) url="$1" ;;
  esac
  shift
done
answer() { if [ $code = 1 ]; then printf '%s' "$1"; else printf '%s' "$2"; fi; }
case "$url" in
  https://raw.githubusercontent.com/*/install.sh) [ -n "${STUB_NEW:-}" ] && cat "$STUB_NEW" > "$out" ;;
  https://api.themoviedb.org/*api_key=*) [[ "$url" == *"$STUB_KEY" ]] && echo '{"images":{}}' || echo '{"success":false}' ;;
  https://api.themoviedb.org/*) answer "${STUB_TMDB:-401}" "" ;;
  https://apitmdb.cub.black/*) echo '{"images":{}}' ;;
  https://api.telegram.org/bot*) [[ "$url" == *"$STUB_TOKEN/getMe" ]] && echo '{"ok":true,"result":{"username":"TestBot"}}' || echo '{"ok":false}' ;;
  https://api.telegram.org*) if [ -n "$proxy" ]; then answer "$([[ "$proxy" == *:1080 ]] && echo 302 || echo 000)" ""; else answer "${STUB_TG:-302}" ""; fi ;;
  https://image.tmdb.org/*) answer "${STUB_IMG:-200}" "" ;;
  https://imagetmdb.com/*) answer 200 ""; [ -z "${STUB_CUT:-}" ] || exit 28 ;;
  http://127.0.0.1:*/abr/health) echo "${STUB_ABR-ok cpu}" ;;
  http://127.0.0.1:*) exit "${STUB_APP:-0}" ;;
  *) answer 200 "" ;;
esac
S

export PATH="$T/bin:$PATH" STUB_LOG="$T/calls" STUB_KEY="$KEY" STUB_TOKEN="$TOKEN"
mem() { printf 'MemTotal: %d kB\nSwapTotal: %d kB\n' $(($1 * 1024)) $(($2 * 1024)) > "$T/meminfo"; }
export MEMINFO="$T/meminfo" SYSFS="$T/sys" DEVFS="$T/dev" STUB_CTK="$T/ctk" UNITDIR="$T/units" SYSTEMD_RUN="$T/systemd"
card() { # card renderD128 драйвер
  mkdir -p "$SYSFS/class/drm/$1/device" "$DEVFS/dri"
  echo "DRIVER=$2" > "$SYSFS/class/drm/$1/device/uevent"
  : > "$DEVFS/dri/$1"
}

new() { # новый «сервер»
  MOVIXIO_DIR="$T/srv$RANDOM$RANDOM"; export MOVIXIO_DIR
  : > "$STUB_LOG"
  rm -rf "$SYSFS" "$DEVFS" "$STUB_CTK" "$UNITDIR" "$SYSTEMD_RUN"
  mkdir "$UNITDIR"
  mem 4000 2048
}
run() { # run "ответ|ответ|…" ключи…
  local a="$1"; shift
  printf '%s' "$a" | tr '|' '\n' > "$T/answers"; echo >> "$T/answers"
  MOVIXIO_ANSWERS="$T/answers" bash "$SH" "$@" > "$T/out" 2>&1 < /dev/null
  CODE=$?
}
auto() { bash "$SH" --yes --accept-terms "$@" > "$T/out" 2>&1 < /dev/null; CODE=$?; }

# ---------------------------------------------------------------- проверки

part_terms() {
  echo "— условия"
  check "синтаксис" bash -n "$SH"
  new; run "нет"
  check "отказ: выход без ошибки" code 0
  check "отказ: ничего не создано" test ! -e "$MOVIXIO_DIR"
  check "отказ: Docker не вызывался" test ! -s "$STUB_LOG"
  new; run "что|текст|нет"
  check "полный текст показывается" has "Программа предоставляется «как есть»"
  new; bash "$SH" --yes > "$T/out" 2>&1 < /dev/null; CODE=$?
  check "--yes не заменяет согласие" code 1
  check "--yes: подсказка про ключ" has "--accept-terms"
}

part_server() {
  echo "— сервер"
  new; mem 300 0; auto
  check "300 МБ: отказ" code 1
  check "300 МБ: причина" has "не меньше 512 МБ"
  new; STUB_ARCH=i686 auto
  check "32-битный процессор: отказ" code 1
  new; STUB_UID=1000 auto
  check "не root: отказ" has "Запустите от root"
}

part_plain() {
  echo "— обычная установка: общий ключ, без входа"
  new; run "да|нет|1|1|нет|1|$PORT|"
  check "готово" code 0
  check "адрес выведен" has ":$PORT"
  check "настройки: верный JSON, без входа" conf UserAccount.telegram.enable false
  check "ключ TMDB пуст" conf tmdb.api_key ""
  check "официальный TMDB" conf tmdb.apihost api.themoviedb.org
  check "постеры" conf tmdb.imghost image.tmdb.org
  check "отчёты выключены" conf Diagnostics.enable false
  check "номер установки не создан" conf Diagnostics.install_id ""
  check "18+ выключены" skips SISI
  check "магазин плагинов выключен" conf LampaWeb.initPlugins.pirate_store false
  check "GStreamer включён" conf LampaWeb.initPlugins.gst true
  check "без перекодирования: модуля нет" skips Abr
  check "без перекодирования: контейнера нет" hasnt "movixio-abr" "$MOVIXIO_DIR/docker-compose.yaml"
  check "без перекодирования: плагина нет" hasnt "abr.js" "$MOVIXIO_DIR/config/init.conf"
  check "пароль администратора создан" test -s "$MOVIXIO_DIR/config/passwd"
  check "память ограничена" in_compose "mem_limit: 2800m"
  check "образы скачаны и запущены" grep -q " up -d" "$STUB_LOG"
  PASSWORD="$(sed -n 's/^POSTGRES_PASSWORD=//p' "$MOVIXIO_DIR/.env")"
  check "пароль базы случайный" test "${#PASSWORD}" = 48
  check "пароль базы не попал в compose" hasnt "$PASSWORD" "$MOVIXIO_DIR/docker-compose.yaml"
  check "пароль базы не показан" hasnt "$PASSWORD" "$T/out"
  if [ "$("$T/bin/uname" -s)" = "$(/bin/uname -s 2>/dev/null)" ]; then
    check "секреты закрыты от других" test "$(stat -c %a "$MOVIXIO_DIR/.env" "$MOVIXIO_DIR/config/init.conf" | sort -u)" = 600
  fi
}

part_panel() {
  echo "— панель управления: адрес и пароль"
  local first second
  new; run "да|нет|1|1|нет|1|$PORT|"
  first="$(cat "$MOVIXIO_DIR/config/passwd")"
  check "адрес панели показан" has ":$PORT/admin"
  check "пароль: 5 групп по 4, без похожих букв" grep -Eq '^([a-hjkmnp-z2-9]{4}-){4}[a-hjkmnp-z2-9]{4}$' "$MOVIXIO_DIR/config/passwd"
  check "пароль показан" has "$first"
  check "сказано про HTTPS" has "пароль панели идёт по сети открыто"
  check "установщик сохранён" cmp "$SH" "$MOVIXIO_DIR/install.sh"
  check "без systemd службы нет" test -z "$(ls "$UNITDIR")"
  check "без systemd контейнер о службе не знает" hasnt "MOVIXIO_CONTROL" "$MOVIXIO_DIR/docker-compose.yaml"
  run "" --update
  check "обновление: адрес панели" has ":$PORT/admin"
  check "обновление: пароль не печатается" hasnt "$first" "$T/out"
  check "обновление: пароль прежний" test "$first" = "$(cat "$MOVIXIO_DIR/config/passwd")"
  run "" --admin
  check "--admin: адрес и пароль" bash -c "grep -qF ':$PORT/admin' '$T/out' && grep -qF -- '$first' '$T/out'"
  run "" --new-password; second="$(cat "$MOVIXIO_DIR/config/passwd")"
  check "--new-password: другой и показан" bash -c "[ '$first' != '$second' ] && [ ${#second} = 24 ] && grep -qF -- '$second' '$T/out'"
  STUB_UID=1000 run "" --admin
  check "не root: пароль не показан" hasnt "$second" "$T/out"
  new; run "" --admin
  check "не установлено: сказано прямо" has "Movixio не найден"
  new; bash -s -- --yes --accept-terms --port "$PORT" < "$SH" > "$T/out" 2>&1; CODE=$?
  check "по конвейеру без GitHub: установка проходит" code 0
  check "по конвейеру без GitHub: предупреждение" has "Установщик не сохранён"
  new; STUB_NEW="$SH" bash -s -- --yes --accept-terms --port "$PORT" < "$SH" > "$T/out" 2>&1
  check "по конвейеру: установщик скачан" cmp "$SH" "$MOVIXIO_DIR/install.sh"
  check "у каждого сервера свой пароль" test "$second" != "$(cat "$MOVIXIO_DIR/config/passwd")"
}

part_service() {
  echo "— обновление кнопкой из панели"
  local ask log
  state() { grep -qF -- "$1" "$MOVIXIO_DIR/control/state/state.json"; }
  once() { [ "$(grep -cF -- "$1" "$MOVIXIO_DIR/docker-compose.yaml")" = 1 ]; }
  new; mkdir "$SYSTEMD_RUN"; run "да|нет|1|1|нет|1|$PORT|"
  ask="$MOVIXIO_DIR/control/ask/request"; log="$MOVIXIO_DIR/control/state/update.log"
  check "готово" code 0
  check "служба ждёт записку" grep -qx "PathExists=$ask" "$UNITDIR/movixio-control.path"
  check "служба запускает сохранённый установщик" grep -q "^ExecStart=.*bash $MOVIXIO_DIR/install.sh --from-panel$" "$UNITDIR/movixio-control.service"
  check "служба включена" grep -q "systemctl enable --now movixio-control.path" "$STUB_LOG"
  check "контейнер знает о службе" once "MOVIXIO_CONTROL: /control"
  check "записки пишутся, состояние только читается" bash -c "grep -qxF '      - ./control/ask:/control/ask' '$MOVIXIO_DIR/docker-compose.yaml' && grep -qxF '      - ./control/state:/control/state:ro' '$MOVIXIO_DIR/docker-compose.yaml'"
  run "" --update
  check "после обновления строки не повторяются" bash -c "[ \$(grep -c control '$MOVIXIO_DIR/docker-compose.yaml') = 3 ]"
  if "$PY" -c 'import yaml' 2>/dev/null; then
    check "compose: верный YAML" "$PY" -c "import yaml,sys; m=yaml.safe_load(open(sys.argv[1],encoding='utf-8'))['services']['movixio']; assert m['environment']['MOVIXIO_CONTROL']=='/control' and len(m['volumes'])==7" "$MOVIXIO_DIR/docker-compose.yaml"
  fi
  sed -i '/ontrol/d;/CONTROL/d' "$MOVIXIO_DIR/docker-compose.yaml"; run "" --update
  check "прежняя установка получает службу при обновлении" once "./control/ask:/control/ask"

  echo '$(touch '"$T"'/hacked); reconfigure' > "$ask"; : > "$STUB_LOG"; STUB_NEW="$SH" run "" --from-panel
  check "из панели: готово" code 0
  check "из панели: записка убрана" test ! -e "$ask"
  check "из панели: текст записки не выполняется" test ! -e "$T/hacked"
  check "из панели: новый образ запущен" grep -q " up -d" "$STUB_LOG"
  check "из панели: состояние" state '"state":"done"'
  check "из панели: состояние — верный JSON" "$PY" -c "import json,sys; assert json.load(open(sys.argv[1],encoding='utf-8'))['at']>0" "$MOVIXIO_DIR/control/state/state.json"
  check "из панели: пароля нет в журнале" hasnt "$(cat "$MOVIXIO_DIR/config/passwd")" "$log"
  mkdir "$ask"; STUB_NEW="$SH" run "" --from-panel
  check "вместо записки папка: тоже убрана" test ! -e "$ask"
  { cat "$SH"; echo "# новее"; } > "$T/newer"; STUB_NEW="$T/newer" run "" --from-panel
  check "сначала обновляется сам установщик" cmp "$T/newer" "$MOVIXIO_DIR/install.sh"
  { head -3 "$SH"; echo "if then ("; } > "$T/broken"; STUB_NEW="$T/broken" run "" --from-panel
  check "испорченный установщик не берётся" cmp "$T/newer" "$MOVIXIO_DIR/install.sh"
  run "" --from-panel
  check "GitHub не открылся: работает прежний" state '"state":"done"'
  STUB_PULL=1 run "" --from-panel
  check "образ не скачался: код ошибки" code 1
  check "образ не скачался: причина видна в панели" state "Не удалось скачать образы"
  STUB_APP=7 run "" --from-panel
  check "новая версия молчит: причина видна в панели" state "Новая версия не ответила"
  sed -i 's/^terms=.*/terms=2000-01-01/' "$MOVIXIO_DIR/accepted.txt"; run "" --from-panel
  check "новые условия за человека не принимаются" state "Изменились условия использования"

  run "да" --uninstall
  check "удаление: службы больше нет" test -z "$(ls "$UNITDIR")"
  run "УДАЛИТЬ" --uninstall --purge
  check "--purge: папки больше нет" test ! -e "$MOVIXIO_DIR"
  new; mkdir "$SYSTEMD_RUN"; STUB_SYSTEMCTL=1 run "да|нет|1|1|нет|1|$PORT|"
  check "служба не запустилась: установка проходит" code 0
  check "служба не запустилась: панель о ней не знает" hasnt "MOVIXIO_CONTROL" "$MOVIXIO_DIR/docker-compose.yaml"
  check "служба не запустилась: следов нет" test -z "$(ls "$UNITDIR")"
}

part_again() {
  echo "— повторный запуск и настройка заново"
  new; run "да|нет|1|1|нет|1|$PORT|"
  PASSWORD="$(sed -n 's/^POSTGRES_PASSWORD=//p' "$MOVIXIO_DIR/.env")"
  : > "$STUB_LOG"; cp "$MOVIXIO_DIR/config/init.conf" "$T/before"
  run ""
  check "повторный запуск обновляет" has "выполняется обновление"
  check "настройки не изменились" cmp "$T/before" "$MOVIXIO_DIR/config/init.conf"
  run "да|да|1|3|нет|1|$((PORT + 1))|" --reconfigure
  check "настройка заново" code 0
  check "пароль базы прежний" grep -q "$PASSWORD" "$MOVIXIO_DIR/.env"
  check "порт новый" grep -q "MOVIXIO_PORT=$((PORT + 1))" "$MOVIXIO_DIR/.env"
  check "старые настройки сохранены" bash -c "ls '$MOVIXIO_DIR'/config/init.conf.*"
  check "отчёты включены" conf Diagnostics.enable true
  check "номер установки создан" bash -c "grep -Eq '\"install_id\": \"[0-9a-f-]{36}\"' '$MOVIXIO_DIR/config/init.conf'"
  check "постеры cub.black" conf tmdb.imghost imagetmdb.cub.black
  STUB_DISK=4700 STUB_IMAGE=same run "да|нет|1|1|нет|1|$((PORT + 1))|" --reconfigure
  check "образы уже скачаны: 8 ГБ не нужны" code 0
  STUB_DISK=4700 run "да|нет|1|1|нет|1|$((PORT + 1))|" --reconfigure
  check "образов нет: места мало" has "Нужно не меньше 8 ГБ"
  : > "$STUB_LOG"; STUB_IMAGE=same run "" --update
  check "версия та же: образ не трогаем" hasnt "image rm" "$STUB_LOG"
  : > "$STUB_LOG"; STUB_IMAGE=new run "" --update
  check "прежняя версия удалена с диска" grep -qx "image rm sha256:old" "$STUB_LOG"
  sed -i 's/^terms=.*/terms=2000-01-01/' "$MOVIXIO_DIR/accepted.txt"
  run "нет" --update
  check "новые условия: обновление спрашивает снова" has "Условия изменились"
  run "да" --update
  check "новые условия приняты" code 0
  STUB_PULL=1 run "" --update
  check "образы не скачались: понятная ошибка" has "Не удалось скачать образы"
  STUB_PULL=1 STUB_DENIED=1 run "" --update
  check "образ закрыт: сказано прямо" has "закрыт: его должен открыть владелец"
  check "образ закрыт: сеть ни при чём" hasnt "Проверьте, что с сервера" "$T/out"
  sed -i -E 's#^(MOVIXIO_IMAGE=.*)-server:alpha#\1:alpha#' "$MOVIXIO_DIR/.env"; STUB_STARTED=1 run ""
  check "прежнее имя образа заменено" grep -q "^MOVIXIO_IMAGE=ghcr.io/.*-server:alpha$" "$MOVIXIO_DIR/.env"
  check "прошлая установка не закончилась: продолжается" has "Movixio не запущен: продолжаю"
  check "и показывает адрес" has ":$((PORT + 1))"
}

part_remove() {
  echo "— удаление"
  new; run "да|нет|1|1|нет|1|$PORT|"
  PASSWORD="$(sed -n 's/^POSTGRES_PASSWORD=//p' "$MOVIXIO_DIR/.env")"
  run "нет" --uninstall
  check "отказ от удаления" has "Ничего не удалено"
  run "да" --uninstall
  check "данные остались" test -s "$MOVIXIO_DIR/config/init.conf"
  run "да" --uninstall --purge
  check "--purge требует слово" test -s "$MOVIXIO_DIR/config/init.conf"
  run "УДАЛИТЬ" --uninstall --purge
  check "--purge удаляет всё" test ! -e "$MOVIXIO_DIR"
}

part_tmdb() {
  echo "— свой ключ TMDB и свой адрес постеров"
  new; run "да|нет|2|короткий|$KEY|4|мусор|https://images.example.com/|нет|1|$PORT|"
  check "готово" code 0
  check "ключ записан" conf tmdb.api_key "$KEY"
  check "свой адрес" conf imgproxy.fallback https://images.example.com
  check "ключа нет в командах" hasnt "$KEY" "$STUB_LOG"
  check "ключа нет на экране" hasnt "$KEY" "$T/out"
  new; run "да|нет|2|ffffffffffffffffffffffffffffffff"
  check "чужой ключ не принят" has "TMDB не принял ключ"
  new; export STUB_TMDB=000 STUB_IMG=000; run "да|нет|2|$KEY|нет||нет|1|$PORT|"; unset STUB_TMDB STUB_IMG
  check "TMDB закрыт: зеркало" conf tmdb.apihost apitmdb.cub.black
  check "TMDB закрыт: ключ зеркалу без согласия не уходит" conf tmdb.api_key ""
  check "TMDB закрыт: предложено зеркало постеров" conf tmdb.imghost imagetmdb.com
  new; export STUB_CUT=1; run "да|нет|1|2|нет|1|$PORT|"
  check "обрыв виден до выбора" has "2) imagetmdb.com: зеркало (отсюда большие картинки обрываются)"
  check "обрыв: выбор человека сохранён" conf tmdb.imghost imagetmdb.com
  check "обрыв: сказано, что работает" has "Отсюда хорошо открывается image.tmdb.org"
  new; MOVIXIO_IMAGES=imagetmdb auto --port $PORT
  check "обрыв без вопросов: сказано, что работает" has "MOVIXIO_IMAGES=tmdb"
  new; export STUB_IMG=000; run "да|нет|1||нет|1|$PORT|"; unset STUB_CUT STUB_IMG
  check "официальный закрыт, зеркало обрывает: предложено третье" conf tmdb.imghost imagetmdb.cub.black
}

part_telegram() {
  echo "— вход через Telegram"
  new; run "да|нет|1|1|нет|2|мусор|$TOKEN|да|$PORT|"
  check "готово" code 0
  check "бот включён" conf UserAccount.telegram.bot TestBot
  check "вход обязателен" conf UserAccount.require_login true
  check "прокси не нужен" conf UserAccount.telegram.proxy ""
  check "токена нет в командах" hasnt "$TOKEN" "$STUB_LOG"
  check "токена нет на экране" hasnt "$TOKEN" "$T/out"
  new; export STUB_TG=000; run "да|нет|1|1|нет|2|socks5://user:pass@1.2.3.4:1|socks5://1.2.3.4:9999|socks5://127.0.0.1:1080|$TOKEN|нет|$PORT|"
  check "через прокси: готово" code 0
  check "прокси с точки зрения контейнера" conf UserAccount.telegram.proxy socks5://host.docker.internal:1080
  check "вход не обязателен" conf UserAccount.require_login false
  new; run "да|нет|1|1|нет|2||$PORT|"; unset STUB_TG
  check "нет прокси: продолжаем без входа" conf UserAccount.telegram.enable false
}

part_transcode() {
  echo "— перекодирование видео"
  new; run "да|нет|1|1||1|$PORT|"
  check "без видеокарты по умолчанию выключено" conf Abr.enable false
  check "без видеокарты: предупреждение о процессоре" has "Работать будет процессор"
  new; run "да|нет|1|1|да|1|$PORT|"
  check "процессор: готово" code 0
  check "процессор: модуль включён" conf Abr.enable true
  check "процессор: плагин подключён" grep -q "{localhost}/abr/abr.js" "$MOVIXIO_DIR/config/init.conf"
  check "процессор: контейнер есть" in_compose "container_name: movixio-abr"
  check "процессор: устройств нет" hasnt "devices:" "$MOVIXIO_DIR/docker-compose.yaml"
  check "процессор: итог" has "работает процессор"
  check "образ записан" grep -q "^MOVIXIO_ABR_IMAGE=.*-abr:alpha" "$MOVIXIO_DIR/.env"
  check "папка кэша" test -d "$MOVIXIO_DIR/data/abr"

  new; card renderD128 amdgpu; STUB_ABR="ok gpu" run "да|нет|1|1||1|$PORT|"
  check "AMD: найдена, по умолчанию включено" conf Abr.enable true
  check "AMD: передана контейнеру" in_compose "- \"$DEVFS/dri/renderD128:$DEVFS/dri/renderD128\""
  check "AMD: группа устройства" in_compose "- \"$(stat -c %g "$DEVFS/dri/renderD128")\""
  check "AMD: 1080p есть" in_compose "1080:1920:1080"
  check "AMD: итог" has "работает видеокарта"
  : > "$STUB_LOG"; STUB_ABR="ok cpu" run "" --update
  check "AMD не кодирует: сказано прямо" has "Видеокарта не смогла кодировать"
  STUB_ABR="" run "" --update
  check "служба молчит: сказано прямо" has "Служба перекодирования не ответила"
  run "да|нет|1|1|нет|1|$PORT|" --reconfigure
  check "выключено при повторной настройке" hasnt "movixio-abr" "$MOVIXIO_DIR/docker-compose.yaml"
  check "образ больше не нужен" hasnt "ABR_IMAGE" "$MOVIXIO_DIR/.env"

}

part_cards() {
  echo "— выбор видеокарты"
  new; card renderD128 i915; card renderD129 amdgpu; run "да|нет|1|1|да|2|1|$PORT|"
  check "две карты: выбрана вторая" in_compose "ABR_VAAPI_DEVICE: \"$DEVFS/dri/renderD129\""
  new; card renderD128 i915; card renderD129 amdgpu; auto --port "$PORT"
  check "две карты без вопросов: первая" in_compose "ABR_VAAPI_DEVICE: \"$DEVFS/dri/renderD128\""
  new; card renderD128 amdgpu; MOVIXIO_GPU=none auto --port "$PORT" --transcode
  check "MOVIXIO_GPU=none: процессор" hasnt "devices:" "$MOVIXIO_DIR/docker-compose.yaml"
  new; MOVIXIO_GPU=/dev/dri/renderD200 auto --port "$PORT" --transcode
  check "нет такой карты: отказ" has "не найдена"
  new; card renderD128 amdgpu; auto --port "$PORT" --no-transcode
  check "--no-transcode" conf Abr.enable false
  new; card renderD128 virtio_gpu; run "да|нет|1|1||1|$PORT|"
  check "виртуальная карта не подходит" conf Abr.enable false
  new; mem 480 2048; card renderD128 amdgpu; auto --port "$PORT" --transcode
  check "мало памяти: выключено" conf Abr.enable false
  check "мало памяти: объяснено" has "не меньше 1,5 ГБ"
}

part_nvidia() {
  echo "— видеокарта NVIDIA"
  export STUB_NVIDIA="NVIDIA GeForce RTX 3060"
  new; touch "$STUB_CTK"; run "да|нет|1|1||1|$PORT|"
  check "пакет уже стоит: готово" code 0
  check "карта названа" has "$STUB_NVIDIA"
  check "карта передана контейнеру" in_compose "driver: nvidia"
  check "нужные библиотеки" in_compose 'NVIDIA_DRIVER_CAPABILITIES: "compute,video,utility"'
  check "Docker не перенастраивался" hasnt "nvidia-ctk" "$STUB_LOG"
  new; run "да|нет|1|1||да|1|$PORT|"
  check "пакета нет: Docker настроен" grep -q "nvidia-ctk runtime configure --runtime=docker" "$STUB_LOG"
  check "пакета нет: предупреждение о перезапуске" has "Docker перезапустится"
  check "пакета нет: карта передана" in_compose "driver: nvidia"
  new; run "да|нет|1|1||нет|1|$PORT|"
  check "отказ от пакета: процессор" hasnt "driver: nvidia" "$MOVIXIO_DIR/docker-compose.yaml"
  check "отказ от пакета: перекодирование осталось" conf Abr.enable true
  unset STUB_NVIDIA
  new; mkdir -p "$SYSFS/bus/pci/devices/0"; echo 0x030000 > "$SYSFS/bus/pci/devices/0/class"; echo 0x10de > "$SYSFS/bus/pci/devices/0/vendor"
  run "да|нет|1|1||1|$PORT|"
  check "карта без драйвера: подсказка" has "Видеокарта NVIDIA есть, но её драйвер"
  STUB_VIRT=lxc run "да|нет|1|1||1|$PORT|" --reconfigure
  check "карта не передана контейнеру: подсказка" has "этому контейнеру (lxc) она не передана"
}

part_small() {
  echo "— 512 МБ"
  new; mem 480 2048; auto --port "$PORT"
  check "готово" code 0
  check "облегчённый режим" has "облегчённый режим"
  check "быстрое продолжение само не включается" conf TorrServer.resume.gb 0
  check "без GStreamer" skips GStreamer
  check "без браузера" conf chromium.enable false
  check "память контейнера" in_compose "mem_limit: 350m"
  check "память базы" in_compose "mem_limit: 160m"
}

part_keys() {
  echo "— ключи"
  new; auto --port "$PORT" --local --adult
  check "--local" grep -q "MOVIXIO_BIND=127.0.0.1" "$MOVIXIO_DIR/.env"
  check "--adult" conf LampaWeb.initPlugins.sisi true
  new; auto --port 70000
  check "неверный порт: отказ" code 1
  new; auto --чепуха
  check "неизвестный ключ: отказ" code 1
  new; MOVIXIO_TMDB_KEY='","x":"' auto --port "$PORT"
  check "кавычки в ключе не проходят" code 1
  new; STUB_APP=7 auto --port "$PORT"
  check "сервер не ответил: код ошибки и подсказка" has "docker logs"
}

part_resume() {
  echo "— быстрое продолжение: место на диске"
  local all="да|нет|1|1|нет|1|$PORT"
  new; STUB_DISK=150000 run "$all|"
  check "Enter: десятая часть свободного" conf TorrServer.resume.gb 10
  check "сказано, сколько свободно" has "Свободно: 150 ГБ"
  new; run "$all|0"
  check "ноль: выключено" conf TorrServer.resume.gb 0
  new; run "$all|много|900|7"
  check "не число и больше диска: спрошено снова" conf TorrServer.resume.gb 7
  check "без другой папки тома нет" hasnt "cache/resume" "$MOVIXIO_DIR/docker-compose.yaml"
  new; auto --port "$PORT" --resume 3
  check "--resume" conf TorrServer.resume.gb 3
  new; STUB_DISK=15000 auto --port "$PORT"
  check "места мало: само не включается" conf TorrServer.resume.gb 0
  new; MOVIXIO_RESUME_GB=чуть auto --port "$PORT"
  check "неверное число: отказ" code 1
  new; MOVIXIO_RESUME_DIR=папка auto --port "$PORT"
  check "неполный путь: отказ" has "нужен полный путь"
  new; MOVIXIO_RESUME_DIR="$T/other disk" auto --port "$PORT" --resume 4
  check "другой диск: папка создана" test -d "$T/other disk"
  check "другой диск: том подключён" in_compose '- "${MOVIXIO_RESUME_DIR}:/lampac/cache/resume"'
  : > "$STUB_LOG"; run "$all" --reconfigure --resume 99999
  check "места уже не хватает: отказ" code 1
  check "и сайт при этом не остановлен" hasnt "compose down" "$STUB_LOG"
  run "$all|5" --reconfigure
  check "повторная настройка помнит папку" grep -qxF "MOVIXIO_RESUME_DIR=$T/other disk" "$MOVIXIO_DIR/.env"
}

part_system() {
  echo "— Docker и подкачка"
  (
    export MOVIXIO_LIB=1
    # shellcheck source=/dev/null
    . "$SH"
    set +e; trap - ERR
    command() { if [ "$*" = "-v docker" ] && [ ! -e "$T/installed" ]; then return 1; fi; builtin command "$@"; }
    install_docker() { touch "$T/installed"; }
    # shellcheck disable=SC2034
    ASSUME_YES=1
    ensure_docker
  ) > "$T/out" 2>&1
  check "Docker ставится, если его нет" test -e "$T/installed"
  check "Docker: сообщение" has "Установлен: Docker version"
  (
    export MOVIXIO_LIB=1
    # shellcheck source=/dev/null
    . "$SH"
    set +e; trap - ERR
    # shellcheck disable=SC2034
    SWAPFILE="$T/swap" FSTAB="$T/fstab" RAM_MB=480 ASSUME_YES=1
    mem 480 0; : > "$FSTAB"
    fallocate() { : > "$3"; }; mkswap() { :; }; swapon() { :; }
    ensure_swap; ensure_swap
  ) > "$T/out" 2>&1
  check "подкачка создана один раз" test "$(grep -c swap "$T/fstab")" = 1

  if "$PY" -c 'import yaml' 2>/dev/null; then
    new; auto --port "$PORT"
    services() { "$PY" -c "import yaml,sys; d=yaml.safe_load(open(sys.argv[1],encoding='utf-8')); assert sorted(d['services'])==sys.argv[2:] and d['volumes']=={'pgdata': None}, d" "$MOVIXIO_DIR/docker-compose.yaml" "$@"; }
    check "compose: верный YAML" services movixio postgres
    new; card renderD128 amdgpu; auto --port "$PORT"
    check "compose с видеокартой: верный YAML" services abr movixio postgres
    new; touch "$STUB_CTK"; STUB_NVIDIA=RTX auto --port "$PORT"
    check "compose с NVIDIA: верный YAML" services abr movixio postgres
  fi
}

"part_$1"
echo "конец части"
