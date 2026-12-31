#!/usr/bin/env bash
# Установщик Movixio (альфа): условия → проверка сервера → Docker → вопросы → настройка → запуск.
# Видеокарту для перекодирования находит и подключает сам.
#
#   curl -fsSL https://raw.githubusercontent.com/movixioApp/movixio/main/install.sh -o install.sh
#   sudo bash install.sh
#
# Повторный запуск не трогает данные. Ключи: sudo bash install.sh --help
set -Eeuo pipefail

OWNER="movixioApp"
REPO="movixio"
TERMS_VERSION="2026-12-22"
IMAGE="${MOVIXIO_IMAGE:-ghcr.io/${OWNER,,}/${REPO,,}-server:alpha}"   # адрес образа бывает только строчными
ABR_IMAGE="${MOVIXIO_ABR_IMAGE:-ghcr.io/${OWNER,,}/${REPO,,}-abr:alpha}"   # перекодирование видео
POSTGRES_IMAGE="postgres:18-alpine"
DIR="${MOVIXIO_DIR:-/opt/movixio}"
RAW="https://raw.githubusercontent.com/${OWNER}/${REPO}/main"

MIN_RAM_MB=450          # сервер «на 512 МБ» показывает 460–490 МБ
LIGHT_RAM_MB=1500       # меньше: облегчённый набор модулей
MIN_DISK_MB=8000        # образы ~4 ГБ и место для кэша
MIN_DISK_AGAIN_MB=1000  # образы уже скачаны
SWAPFILE=/swapfile-movixio
FSTAB=/etc/fstab
UNITS="${UNITDIR:-/etc/systemd/system}"
SYS="${SYSFS:-/sys}"    # другие пути нужны только тестам
DEV="${DEVFS:-/dev}"

TEST_IMAGE_PATH="t/p/w500/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg"   # 94 КБ: см. image_state

# ответы (заполняются вопросами, ключами или переменными окружения)
ASSUME_YES=0
ACCEPT_TERMS=0
DIAGNOSTICS="${MOVIXIO_DIAGNOSTICS:-}"      # yes | no
TMDB_KEY="${MOVIXIO_TMDB_KEY:-}"
IMAGES="${MOVIXIO_IMAGES:-}"                # tmdb | imagetmdb | cub | https://свой-адрес
TRANSCODE="${MOVIXIO_TRANSCODE:-}"          # yes | no
GPU="${MOVIXIO_GPU:-auto}"                  # auto | none | nvidia | /dev/dri/renderD128
AUTH="${MOVIXIO_AUTH:-}"                    # telegram | none
BOT_TOKEN="${MOVIXIO_BOT_TOKEN:-}"
BOT_PROXY="${MOVIXIO_PROXY:-}"
REQUIRE_LOGIN="${MOVIXIO_REQUIRE_LOGIN:-}"  # yes | no
PORT="${MOVIXIO_PORT:-}"
RESUME_GB="${MOVIXIO_RESUME_GB:-}"          # место на диске для быстрого продолжения, 0 = выключено
RESUME_DIR="${MOVIXIO_RESUME_DIR:-}"        # папка на другом диске; пусто: рядом с остальными данными
BIND="${MOVIXIO_BIND:-0.0.0.0}"             # 127.0.0.1: только через nginx/Caddy на этом сервере
ADULT=0
ACTION="install"
PURGE=0

BOT_NAME=""
API_HOST=""
IMAGE_HOST=""
RAM_MB=0
CPUS=1
LIGHT=0
GPUS=()                 # найденные видеокарты: "устройство|название"

# ------------------------------------------------------------------ вывод и вопросы

if [ -t 1 ]; then
  B=$'\e[1m'; R=$'\e[31m'; G=$'\e[32m'; Y=$'\e[33m'; D=$'\e[2m'; N=$'\e[0m'
else
  B=''; R=''; G=''; Y=''; D=''; N=''
fi

step() { printf '\n%s== %s%s\n' "$B" "$*" "$N"; }
info() { printf '   %s\n' "$*"; }
ok()   { printf ' %s✓%s %s\n' "$G" "$N" "$*"; }
warn() { printf ' %s!%s %s\n' "$Y" "$N" "$*" >&2; }
die()  { note failed "$*"; printf ' %s✗ %s%s\n' "$R" "$*" "$N" >&2; exit 1; }

note() { # running|done|failed "что происходит": это видно в панели, когда обновление запустили из неё
  [ -n "${MOVIXIO_STATE:-}" ] || return 0
  local text="${2//[\"\\]/}"
  { printf '{"state":"%s","step":"%s","at":%s}\n' "$1" "${text//$'\n'/ }" "$(date +%s)" > "$MOVIXIO_STATE.new" \
    && chmod 644 "$MOVIXIO_STATE.new" && mv -f -- "$MOVIXIO_STATE.new" "$MOVIXIO_STATE"; } || true
}

trap 'note failed "Установщик остановился на строке $LINENO"; printf " %s✗ Установка прервана: строка %s%s\n" "$R" "$LINENO" "$N" >&2' ERR

# Вопросы читаются с терминала (дескриптор 3), а не со стандартного ввода: скрипт может прийти
# по конвейеру (curl | bash). MOVIXIO_ANSWERS — файл с ответами для тестов.
HAVE_TTY=0
open_tty() {
  if [ "$ASSUME_YES" = 1 ]; then return; fi
  if [ -n "${MOVIXIO_ANSWERS:-}" ]; then
    exec 3< "$MOVIXIO_ANSWERS" 4>&1
    HAVE_TTY=1
  elif { : < /dev/tty; } 2>/dev/null; then
    exec 3< /dev/tty 4> /dev/tty
    HAVE_TTY=1
  fi
}
have_tty() { [ "$HAVE_TTY" = 1 ]; }

ask() { # ask ПЕРЕМЕННАЯ "вопрос" "по умолчанию"
  local __v="$1" __q="$2" __d="${3:-}" __a=""
  if have_tty; then
    printf ' %s?%s %s%s: ' "$B" "$N" "$__q" "${__d:+ [$__d]}" >&4
    IFS= read -r __a <&3 || die "Ввод закрыт"
  fi
  printf -v "$__v" '%s' "${__a:-$__d}"
}

ask_secret() { # то же, без показа на экране
  local __v="$1" __q="$2" __a=""
  if have_tty; then
    printf ' %s?%s %s: ' "$B" "$N" "$__q" >&4
    IFS= read -rs __a <&3 || die "Ввод закрыт"
    printf '\n' >&4
  fi
  printf -v "$__v" '%s' "$__a"
}

# Регистр перебирается вручную: в локали C, обычной на серверах, ${a,,} не понимает кириллицу
is_yes() { case "$1" in да|Да|ДА|д|Д|yes|Yes|YES|y|Y) return 0 ;; esac; return 1; }
is_no()  { case "$1" in нет|Нет|НЕТ|н|Н|no|No|NO|n|N) return 0 ;; esac; return 1; }

yes_no() { # yes_no "вопрос" да|нет  → 0 = да
  local a
  while :; do
    ask a "$1 (да/нет)" "$2"
    if is_yes "$a"; then return 0; fi
    if is_no "$a"; then return 1; fi
    warn "Ответьте «да» или «нет»"
  done
}

choose() { # choose ПЕРЕМЕННАЯ "вопрос" номер_по_умолчанию вариант…
  local __v="$1" __q="$2" __d="$3" __n __i=0
  shift 3
  local __o
  for __o in "$@"; do __i=$((__i + 1)); info "$__i) $__o"; done
  while :; do
    ask __n "$__q" "$__d"
    if [[ "$__n" =~ ^[0-9]+$ ]] && [ "$__n" -ge 1 ] && [ "$__n" -le "$#" ]; then
      printf -v "$__v" '%s' "$__n"
      return
    fi
    warn "Введите номер от 1 до $#"
  done
}

random_hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

# 20 букв и цифр группами по 4, без похожих (0 и o, 1 и l): ~99 бит, и можно набрать с телефона
random_password() {
  local abc=abcdefghjkmnpqrstuvwxyz23456789 out="" b
  while :; do
    for b in $(od -An -v -N32 -tu1 /dev/urandom); do
      [ "$b" -lt 248 ] || continue            # 248 = 31 × 8: иначе первые буквы выпадали бы чаще
      out+="${abc:b % 31:1}"
      if [ ${#out} = 24 ]; then printf '%s' "$out"; return; fi
      if [ $((${#out} % 5)) = 4 ]; then out+=-; fi
    done
  done
}

random_uuid() {
  if [ -r /proc/sys/kernel/random/uuid ]; then cat /proc/sys/kernel/random/uuid; return; fi
  local h; h="$(random_hex 16)"
  printf '%s-%s-%s-%s-%s' "${h:0:8}" "${h:8:4}" "${h:12:4}" "${h:16:4}" "${h:20:12}"
}

# ------------------------------------------------------------------ условия

terms_summary() {
  cat <<EOF

${B}Movixio: альфа-версия.${N} Возможны ошибки, потеря данных и изменения без предупреждения.

Коротко об условиях (полный текст: TERMS.md):

 1. Программа предоставляется «КАК ЕСТЬ», без гарантий. Разработчики не отвечают
    за ошибки, простои, потерю данных и убытки в пределах, разрешённых законом.
 2. Movixio собирает ссылки и сведения со сторонних сайтов и из торрент-сетей.
    Проект не размещает и не хранит у себя фильмы, не управляет этими сайтами и
    не проверяет, законно ли на них размещены материалы.
 3. Этот сервер устанавливаете и ведёте ВЫ. Какие источники включить, что
    смотреть и кому дать доступ, решаете вы, и вы отвечаете за соблюдение
    авторских прав и законов своей страны.
 4. Код открыт по лицензии GNU AGPL-3.0. Условия не ограничивают прав,
    которые она даёт. Если вы изменили код и открыли сервер другим людям,
    вы обязаны дать им исходный код своей версии.

${D}Полный текст: ${RAW}/TERMS.md
Обработка данных: ${RAW}/PRIVACY.md${N}

EOF
}

fetch_doc() { # полный текст: рядом со скриптом или из репозитория
  local self="${BASH_SOURCE[0]:-}"
  if [ -f "$self" ] && [ -f "$(dirname "$self")/$1" ]; then
    cat "$(dirname "$self")/$1"
  else
    curl -fsSL -m 20 "$RAW/$1"
  fi
}

accept_terms() {
  step "Условия использования"
  terms_summary
  if [ "$ACCEPT_TERMS" = 1 ]; then
    ok "Условия приняты ключом --accept-terms"
    return
  fi
  have_tty || die "Условия нужно принять: запустите скрипт в терминале или добавьте --accept-terms"
  local a
  while :; do
    ask a "Принимаете условия? (да / нет / текст: показать полностью)" ""
    if is_yes "$a"; then ACCEPT_TERMS=1; ok "Условия приняты"; return; fi
    if is_no "$a"; then info "Без принятия условий установка не продолжится. Ничего не изменено."; exit 0; fi
    case "$a" in
      текст|Текст|ТЕКСТ|text) { fetch_doc TERMS.md || warn "Не удалось загрузить: ${RAW}/TERMS.md"; } >&4 ;;
      *) warn "Напишите «да», «нет» или «текст»" ;;
    esac
  done
}

# Отдельно от условий: это согласие на обработку данных, от него можно отказаться
ask_diagnostics() {
  step "Отчёты об ошибках (по желанию)"
  if [ -z "$DIAGNOSTICS" ]; then
    cat <<EOF
 Movixio может раз в час присылать разработчикам отчёт об ошибках этого сервера.

 Отправляется:    тип ошибки и имена функций, версия Movixio, ОС, число ядер,
                  объём памяти, время работы, случайный номер установки.
                  Получатель видит и сохраняет IP-адрес этого сервера.
 Не отправляется: тексты ошибок, названия фильмов, данные и адреса зрителей,
                  настройки, пароли и токены.
 Для чего:        найти и исправить ошибки. Третьим лицам данные не передаются,
                  хранятся 90 дней.

 Отказ ни на что не влияет. Изменить решение можно в любой момент.
 ${D}Подробнее: ${RAW}/PRIVACY.md${N}

EOF
    if yes_no "Согласны отправлять отчёты об ошибках и IP-адрес сервера?" "нет"; then DIAGNOSTICS=yes; else DIAGNOSTICS=no; fi
  fi
  case "$DIAGNOSTICS" in
    yes) ok "Отчёты об ошибках включены" ;;
    no)  ok "Отчёты об ошибках выключены" ;;
    *)   die "MOVIXIO_DIAGNOSTICS: yes или no" ;;
  esac
}

# ------------------------------------------------------------------ сервер

ram_mb()  { awk '/^MemTotal:/ {print int($2/1024)}' "${MEMINFO:-/proc/meminfo}"; }
swap_mb() { awk '/^SwapTotal:/ {print int($2/1024)}' "${MEMINFO:-/proc/meminfo}"; }

disk_mb() { # свободно там, где будут лежать образы и данные
  local p="$1"
  while [ ! -d "$p" ]; do p="$(dirname "$p")"; done
  # не -m: в новых Ubuntu команды из uutils, и этого ключа у них нет
  df -Pk "$p" | awk 'NR==2 {print int($4/1024)}'
}

image_id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }

check_system() {
  step "Проверка сервера"
  [ "$(uname -s)" = Linux ] || die "Нужен Linux"
  [ "$(id -u)" = 0 ] || die "Запустите от root: sudo bash install.sh"
  command -v curl >/dev/null || die "Нужен curl"

  case "$(uname -m)" in
    x86_64|amd64|aarch64|arm64) ;;
    *) die "Процессор $(uname -m) не поддерживается: нужен x86-64 или ARM64" ;;
  esac

  local disk d need="$MIN_DISK_MB" name="Linux"
  if [ -r /etc/os-release ]; then name="$(. /etc/os-release && echo "${PRETTY_NAME:-$ID}")"; fi
  CPUS="$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc)"
  RAM_MB="$(ram_mb)"
  disk="$(disk_mb "$DIR")"                  # данные
  d="$(disk_mb /var/lib/docker)"            # образы
  if [ "$d" -lt "$disk" ]; then disk="$d"; fi

  info "Система: $name, $(uname -m)"
  [ "$CPUS" -ge 1 ] || die "Нужно хотя бы 1 ядро"
  ok "Ядра: $CPUS"
  [ "$RAM_MB" -ge "$MIN_RAM_MB" ] || die "Память: ${RAM_MB} МБ. Нужно не меньше 512 МБ"
  ok "Память: ${RAM_MB} МБ"
  if [ -n "$(image_id "$IMAGE")" ]; then need="$MIN_DISK_AGAIN_MB"; fi
  [ "$disk" -ge "$need" ] || die "Свободно на диске: ${disk} МБ. Нужно не меньше $((need / 1000)) ГБ"
  ok "Свободно на диске: $((disk / 1000)) ГБ"

  if [ "$RAM_MB" -lt "$LIGHT_RAM_MB" ]; then
    LIGHT=1
    warn "Памяти меньше 1,5 ГБ: включён облегчённый режим."
    info "В нём нет перекодирования, источников, которым нужен браузер, и части"
    info "зарубежных источников. Первый запуск может занять 10–15 минут."
    info "Для семьи удобнее сервер с 2 ГБ памяти и 2 ядрами."
  fi
}

ensure_swap() {
  local have; have="$(swap_mb)"
  if [ "$RAM_MB" -ge 1900 ] || [ "$have" -ge 1000 ]; then return; fi
  local f="$SWAPFILE"
  if [ -e "$f" ]; then return; fi
  if ! yes_no "Памяти мало. Создать файл подкачки 2 ГБ ($f)? Без него сервер может не запуститься" "да"; then return; fi
  if ! { fallocate -l 2G "$f" 2>/dev/null || dd if=/dev/zero of="$f" bs=1M count=2048 status=none; }; then
    rm -f "$f"; warn "Не удалось создать файл подкачки, продолжаем без него"; return
  fi
  chmod 600 "$f"
  if mkswap "$f" >/dev/null 2>&1 && swapon "$f" 2>/dev/null; then
    grep -q "^$f " "$FSTAB" || echo "$f none swap sw 0 0" >> "$FSTAB"
    ok "Файл подкачки включён"
  else
    rm -f "$f"
    warn "Эта система не разрешает файл подкачки (контейнер?), продолжаем без него"
  fi
}

# ------------------------------------------------------------------ Docker

install_docker() {
  local id="" like=""
  if [ -r /etc/os-release ]; then id="$(. /etc/os-release && echo "$ID")"; like="$(. /etc/os-release && echo "${ID_LIKE:-}")"; fi
  case "$id" in
    ubuntu|debian|raspbian|fedora|centos|rhel)
      local s; s="$(mktemp)"
      curl -fsSL https://get.docker.com -o "$s"
      sh "$s"
      rm -f "$s" ;;
    rocky|almalinux)
      dnf -y install dnf-plugins-core
      dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
      dnf -y install docker-ce docker-ce-cli containerd.io docker-compose-plugin ;;
    arch|manjaro)
      pacman -Sy --noconfirm --needed docker docker-compose ;;
    alpine)
      apk add --no-cache docker docker-cli-compose ;;
    *)
      die "Не знаю, как поставить Docker на «${id:-?}» (${like:-?}). Установите его сами (https://docs.docker.com/engine/install/) и запустите скрипт снова" ;;
  esac
}

# Пакет NVIDIA, который передаёт видеокарту контейнеру:
# https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
install_nvidia_toolkit() {
  local id="" src=https://nvidia.github.io/libnvidia-container key=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
  if [ -r /etc/os-release ]; then id="$(. /etc/os-release && echo "$ID")"; fi
  case "$id" in
    ubuntu|debian|raspbian)
      apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg || return 1
      curl -fsSL "$src/gpgkey" | gpg --dearmor --yes -o "$key" || return 1
      curl -fsSL "$src/stable/deb/nvidia-container-toolkit.list" | sed "s#deb https://#deb [signed-by=$key] https://#g" \
        > /etc/apt/sources.list.d/nvidia-container-toolkit.list || return 1
      apt-get update && apt-get install -y nvidia-container-toolkit ;;
    fedora|centos|rhel|rocky|almalinux)
      curl -fsSL "$src/stable/rpm/nvidia-container-toolkit.repo" -o /etc/yum.repos.d/nvidia-container-toolkit.repo || return 1
      dnf install -y nvidia-container-toolkit ;;
    arch|manjaro)
      pacman -S --noconfirm --needed nvidia-container-toolkit ;;
    *) return 1 ;;
  esac
}

restart_docker() {
  if command -v systemctl >/dev/null && [ -d /run/systemd/system ]; then systemctl restart docker
  elif command -v rc-service >/dev/null; then rc-service docker restart
  else service docker restart; fi >/dev/null 2>&1 || true
  start_docker
}

start_docker() {
  if command -v systemctl >/dev/null && [ -d /run/systemd/system ]; then
    systemctl enable --now docker >/dev/null 2>&1 || true
  elif command -v rc-service >/dev/null; then
    rc-update add docker default >/dev/null 2>&1 || true
    rc-service docker start >/dev/null 2>&1 || true
  elif command -v service >/dev/null; then
    service docker start >/dev/null 2>&1 || true
  fi
  local _
  for _ in $(seq 1 15); do docker info >/dev/null 2>&1 && return 0; sleep 1; done
  return 1
}

ensure_docker() {
  step "Docker"
  if command -v docker >/dev/null; then
    ok "Уже установлен: $(docker --version)"
  else
    info "Docker не найден"
    yes_no "Установить Docker из официального источника?" "да" || die "Без Docker установка невозможна"
    install_docker
    command -v docker >/dev/null || die "Docker не установился"
    ok "Установлен: $(docker --version)"
  fi
  start_docker || die "Docker не запускается. Проверьте: systemctl status docker. На серверах OpenVZ и в контейнерах он может не работать"
  docker compose version >/dev/null 2>&1 || die "Нет Docker Compose v2: https://docs.docker.com/compose/install/linux/"
}

# ------------------------------------------------------------------ вопросы

# socks5h: имя сайта ищет прокси, как это делает и сам сервер
curl_proxy() { printf '%s' "${1/#socks5:/socks5h:}"; }

http_code() { curl -s -o /dev/null -m "${3:-10}" -w '%{http_code}' ${2:+-x "$(curl_proxy "$2")"} "$1" 2>/dev/null || true; }

# адрес с ключом уходит в curl через stdin: в списке процессов его не видно
secret_get() { printf 'url = "%s"\n' "$1" | curl -s -m 20 ${2:+-x "$(curl_proxy "$2")"} -K - 2>/dev/null || true; }

valid_tmdb_key()  { [[ "$1" =~ ^[0-9a-f]{32}$ ]]; }
valid_bot_token() { [[ "$1" =~ ^[0-9]{6,12}:[A-Za-z0-9_-]{30,}$ ]]; }
valid_proxy()     { [[ "$1" =~ ^(socks5|http)://[A-Za-z0-9.-]+:[0-9]{2,5}$ ]]; }
valid_url()       { [[ "$1" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._/-]*)?$ ]]; }
valid_port()      { [[ "$1" =~ ^[0-9]{2,5}$ ]] && [ "$1" -ge 80 ] && [ "$1" -le 65535 ]; }

ask_tmdb() {
  step "TMDB: описания, постеры и рейтинги"
  local official=0
  # без ключа TMDB отвечает 401: значит, адрес открывается
  case "$(http_code "https://api.themoviedb.org/3/configuration")" in 200|401) official=1 ;; esac
  if [ "$official" = 1 ]; then
    API_HOST="api.themoviedb.org"
    ok "Официальный адрес TMDB с этого сервера открывается"
  else
    API_HOST="apitmdb.cub.black"
    warn "Официальный адрес TMDB отсюда не открывается: данные пойдут через зеркало $API_HOST"
  fi

  if [ -z "$TMDB_KEY" ]; then
    info "Свой ключ бесплатный: https://www.themoviedb.org/settings/api (поле «API Key»)."
    info "Общий ключ встроен в приложение Lampa. Он работает сразу, но им пользуются все,"
    info "и он может перестать работать."
    local n
    choose n "Какой ключ использовать?" 1 "Общий" "Свой"
    if [ "$n" = 2 ]; then
      while :; do
        ask_secret TMDB_KEY "Ключ TMDB (32 символа, пусто = общий)"
        [ -z "$TMDB_KEY" ] && break
        valid_tmdb_key "$TMDB_KEY" && break
        warn "Это не похоже на ключ «API Key» (v3): нужны 32 символа 0-9 и a-f"
      done
    fi
  fi

  if [ -n "$TMDB_KEY" ]; then
    valid_tmdb_key "$TMDB_KEY" || die "Неверный ключ TMDB"
    if [ "$official" = 0 ]; then
      warn "Ключ будет уходить на стороннее зеркало $API_HOST, его владелец сможет увидеть ключ."
      if ! yes_no "Всё равно использовать свой ключ?" "нет"; then TMDB_KEY=""; fi
    fi
  fi
  if [ -n "$TMDB_KEY" ]; then
    case "$(secret_get "https://$API_HOST/3/configuration?api_key=$TMDB_KEY")" in
      *'"images"'*) ok "Свой ключ принят" ;;
      *) die "TMDB не принял ключ. Проверьте его и запустите скрипт снова" ;;
    esac
  else
    ok "Используется общий ключ"
  fi
}

# full: картинка дошла целиком; cut: оборвалась; none: адрес не отвечает.
# Некоторые провайдеры замораживают соединение после первых ~20 КБ: мелкие постеры видны, фоны пустые
image_state() {
  local code rc=0
  code="$(curl -s -o /dev/null -m 20 --speed-limit 1000 --speed-time 5 -w '%{http_code}' "$1/$TEST_IMAGE_PATH" 2>/dev/null)" || rc=$?
  if [ "$code" != 200 ]; then echo none; elif [ "$rc" = 0 ]; then echo full; else echo cut; fi
}

IMAGE_IDS=(tmdb imagetmdb cub)
IMAGE_HOSTS=(https://image.tmdb.org https://imagetmdb.com https://imagetmdb.cub.black)
IMAGE_STATES=()

check_image_hosts() {
  local i tmp pids=()
  tmp="$(mktemp -d)"
  for i in 0 1 2; do image_state "${IMAGE_HOSTS[i]}" > "$tmp/$i" & pids+=($!); done
  wait "${pids[@]}" || true
  for i in 0 1 2; do IMAGE_STATES[i]="$(cat "$tmp/$i")"; done
  rm -rf -- "$tmp"
}

best_images() { # номер первого источника, который отдаёт картинки целиком
  local i
  for i in 0 1 2; do if [ "${IMAGE_STATES[i]}" = full ]; then echo "$i"; return; fi; done
}

ask_images() {
  step "Откуда брать постеры"
  if [ -z "$IMAGES" ]; then
    local def n own i names=("image.tmdb.org: официальный" "imagetmdb.com: зеркало" "cub.black: зеркало")
    info "Проверяю, что открывается с этого сервера…"
    check_image_hosts
    for i in 0 1 2; do
      case "${IMAGE_STATES[i]}" in
        cut)  names[i]+=" (отсюда большие картинки обрываются)" ;;
        none) names[i]+=" (отсюда не открывается)" ;;
      esac
    done
    def="$(best_images)"; def=$((${def:-0} + 1))
    choose n "Источник картинок" "$def" "${names[@]}" "Свой адрес"
    case "$n" in
      1) IMAGES=tmdb ;;
      2) IMAGES=imagetmdb ;;
      3) IMAGES=cub ;;
      4) while :; do
           ask own "Адрес, например https://images.example.com" ""
           if valid_url "$own"; then IMAGES="${own%/}"; break; fi
           warn "Нужен адрес, который начинается с http:// или https://"
         done ;;
    esac
  fi
  case "$IMAGES" in
    tmdb)      IMAGE_HOST="https://image.tmdb.org" ;;
    imagetmdb) IMAGE_HOST="https://imagetmdb.com" ;;
    cub)       IMAGE_HOST="https://imagetmdb.cub.black" ;;
    *)         valid_url "$IMAGES" || die "Неверный источник картинок: $IMAGES"; IMAGE_HOST="${IMAGES%/}" ;;
  esac
  local state best
  state="$(image_state "$IMAGE_HOST")"
  case "$state" in
    full) ok "Постеры: $IMAGE_HOST"; return ;;
    cut)  warn "$IMAGE_HOST обрывает большие картинки: такие сервер возьмёт у других источников" ;;
    *)    warn "$IMAGE_HOST сейчас не отвечает: картинки сервер возьмёт у других источников" ;;
  esac
  if [ ${#IMAGE_STATES[@]} = 0 ]; then check_image_hosts; fi
  best="$(best_images)"
  if [ -n "$best" ]; then info "Отсюда хорошо открывается ${IMAGE_HOSTS[best]#https://} (MOVIXIO_IMAGES=${IMAGE_IDS[best]})"; fi
  info "Адрес сохранён, сменить его можно так: sudo bash install.sh --reconfigure"
}

# Видеокарты, которые умеют кодировать видео: AMD и Intel через VA-API, NVIDIA через NVENC
find_gpus() {
  GPUS=()
  local f n name
  for f in "$SYS"/class/drm/renderD*/device/uevent; do
    [ -r "$f" ] || continue
    n="${f#"$SYS"/class/drm/}"; n="${n%%/*}"
    [ -e "$DEV/dri/$n" ] || continue
    case "$(sed -n 's/^DRIVER=//p' "$f")" in
      amdgpu|radeon) GPUS+=("$DEV/dri/$n|AMD") ;;
      i915|xe)       GPUS+=("$DEV/dri/$n|Intel") ;;
    esac
  done
  if command -v nvidia-smi >/dev/null; then
    name="$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1 || true)"
    if [ -n "$name" ]; then GPUS+=("nvidia|${name//|/ }"); fi
  fi
}

gpu_title() { # "/dev/dri/renderD128|AMD" → "AMD (/dev/dri/renderD128)"
  if [ "${1%%|*}" = nvidia ]; then printf '%s' "${1#*|}"; else printf '%s (%s)' "${1#*|}" "${1%%|*}"; fi
}

gpu_missing() { # почему видеокарты нет: не передана контейнеру, нет драйвера или нет её самой
  local d vendor="" box=""
  for d in "$SYS"/bus/pci/devices/*; do
    case "$(cat "$d/class" 2>/dev/null)" in 0x03*) ;; *) continue ;; esac
    case "$(cat "$d/vendor" 2>/dev/null)" in 0x10de) vendor=NVIDIA ;; 0x1002) vendor=AMD ;; 0x8086) vendor=Intel ;; esac
  done
  # в LXC список устройств общий с хостом, а сама карта закрыта, пока её не передали
  box="$(systemd-detect-virt -c 2>/dev/null || true)"
  if [ -n "$vendor" ] && [ -n "$box" ] && [ "$box" != none ]; then
    warn "Видеокарта $vendor есть на хосте, но этому контейнеру ($box) она не передана."
    info "В Proxmox: контейнер → Ресурсы → Добавить → Device Passthrough → /dev/dri/renderD128,"
    info "затем перезапустите контейнер и выполните: sudo bash install.sh --reconfigure"
  elif [ -n "$vendor" ]; then
    warn "Видеокарта $vendor есть, но её драйвер не установлен или не работает."
    info "Поставьте драйвер и запустите: sudo bash install.sh --reconfigure"
  else
    info "Видеокарты AMD, Intel или NVIDIA здесь не видно. Если сервер виртуальный, карту"
    info "сначала нужно передать ему в настройках виртуализации."
  fi
}

nvidia_ready() { docker run --rm --gpus all "$POSTGRES_IMAGE" true >/dev/null 2>&1; }

ensure_nvidia() { # 0 = контейнеры видят карту NVIDIA
  info "Проверяю, видят ли контейнеры карту NVIDIA…"
  if nvidia_ready; then return 0; fi
  info "Чтобы контейнер увидел карту NVIDIA, нужен пакет nvidia-container-toolkit."
  info "После установки Docker перезапустится, а с ним и все контейнеры этого сервера."
  yes_no "Установить его из официального источника NVIDIA?" "да" || return 1
  if ! command -v nvidia-ctk >/dev/null; then install_nvidia_toolkit || return 1; fi
  nvidia-ctk runtime configure --runtime=docker >/dev/null 2>&1 || return 1
  restart_docker || die "Docker не запустился после настройки NVIDIA. Проверьте: systemctl status docker"
  nvidia_ready
}

pick_gpu() { # GPU: auto → найденная карта
  local g n list=()
  case "$GPU" in
    none) return ;;
    auto)
      if [ "${#GPUS[@]}" = 0 ]; then GPU=none; return; fi
      if [ "${#GPUS[@]}" = 1 ]; then n=1
      else
        for g in "${GPUS[@]}"; do list+=("$(gpu_title "$g")"); done
        choose n "Какую видеокарту использовать?" 1 "${list[@]}"
      fi
      g="${GPUS[$((n - 1))]}" ;;
    *)
      for g in "${GPUS[@]+"${GPUS[@]}"}" ""; do if [ "${g%%|*}" = "$GPU" ]; then break; fi; done
      [ -n "$g" ] || die "MOVIXIO_GPU: видеокарта «$GPU» не найдена" ;;
  esac
  GPU="${g%%|*}"
  if [ "$GPU" = nvidia ] && ! ensure_nvidia; then
    warn "Карту NVIDIA подключить не удалось: видео будет перекодировать процессор"
    GPU=none
    return
  fi
  ok "Видеокарта подключена: $(gpu_title "$g")"
}

ask_transcode() {
  step "Перекодирование видео на сервере (по желанию)"
  if [ "$LIGHT" = 1 ]; then
    if [ "$TRANSCODE" = yes ]; then warn "MOVIXIO_TRANSCODE=yes не подходит для этого сервера"; fi
    TRANSCODE=no
    info "Недоступно: нужно не меньше 1,5 ГБ памяти. Фильмы идут в исходном качестве."
    return
  fi
  if [ "$GPU" != none ]; then find_gpus; fi
  if [ -z "$TRANSCODE" ]; then
    info "Сервер на ходу сжимает фильм до 1080p, 720p или 480p под скорость интернета зрителя."
    info "Помогает, если интернет медленный или устройство не открывает 4K, HEVC или HDR."
    info "Без этого фильмы идут в исходном качестве."
    local g def=нет
    if [ "${#GPUS[@]}" -gt 0 ]; then
      def=да
      for g in "${GPUS[@]}"; do ok "Найдена видеокарта: $(gpu_title "$g")"; done
    else
      if [ "$GPU" != none ]; then gpu_missing; fi
      warn "Работать будет процессор: один зритель займёт 2–4 ядра, здесь их $CPUS."
      info "Фильмы 4K и HDR слабому процессору могут быть не по силам."
    fi
    if yes_no "Перекодировать видео на сервере?" "$def"; then TRANSCODE=yes; else TRANSCODE=no; fi
  fi
  case "$TRANSCODE" in
    no)  ok "Видео не перекодируется"; return ;;
    yes) ;;
    *)   die "MOVIXIO_TRANSCODE: yes или no" ;;
  esac
  pick_gpu
  if [ "$GPU" = none ]; then ok "Видео перекодирует процессор"; fi
}

# Заданное ключом или переменной проверяется раньше, чем при повторной настройке остановится сайт
resume_given() {
  local saved
  [ -n "$RESUME_DIR" ] || RESUME_DIR="$(env_value MOVIXIO_RESUME_DIR)"
  case "$RESUME_DIR" in ""|/*) ;; *) die "MOVIXIO_RESUME_DIR: нужен полный путь, например /mnt/disk/movixio" ;; esac
  # уже сохранённое входит в то место, о котором спрашивают
  saved="$(du -sk "${RESUME_DIR:-$DIR/data/cache/resume}" 2>/dev/null | cut -f1)" || true
  RESUME_FREE=$(( ($(disk_mb "${RESUME_DIR:-$DIR}") + ${saved:-0} / 1000) / 1000 ))
  if [ -n "$RESUME_GB" ]; then
    if ! [[ "$RESUME_GB" =~ ^[0-9]{1,5}$ ]] || [ $((10#$RESUME_GB)) -gt "$RESUME_FREE" ]; then die "MOVIXIO_RESUME_GB: целое число от 0 до $RESUME_FREE"; fi
  fi
}

ask_resume() {
  step "Быстрое продолжение просмотра (по желанию)"
  local free="$RESUME_FREE" offer=0 n
  for n in 20 10 5 2; do if [ "$free" -ge $((n * 10)) ]; then offer=$n; break; fi; done
  if [ "$LIGHT" = 1 ]; then offer=0; fi   # лишняя работа для слабого сервера
  if [ -z "$RESUME_GB" ]; then
    info "Если фильм с торрента не досмотрели, сервер сохраняет на диск следующие 3 минуты,"
    info "и «Продолжить» начинает сразу, без ожидания раздачи. Просмотренное удаляется само,"
    info "остальное через неделю. Один фильм занимает до 300 МБ."
    info "Свободно: $free ГБ${RESUME_DIR:+ в $RESUME_DIR}. Изменить решение можно в панели управления."
  fi
  while :; do
    n="$RESUME_GB"
    [ -n "$n" ] || ask n "Сколько гигабайт отвести? (0: не нужно)" "$offer"
    if [[ "$n" =~ ^[0-9]{1,5}$ ]] && [ $((10#$n)) -le "$free" ]; then RESUME_GB=$((10#$n)); break; fi
    warn "Введите целое число от 0 до $free"
  done
  if [ "$RESUME_GB" = 0 ]; then ok "Быстрое продолжение выключено"; else ok "Быстрое продолжение: до $RESUME_GB ГБ"; fi
}

# С точки зрения контейнера 127.0.0.1 — это он сам, а не сервер
container_proxy() { sed -E 's#^(socks5|http)://(127\.0\.0\.1|localhost):#\1://host.docker.internal:#' <<<"$1"; }

ask_auth() {
  step "Вход пользователей"
  if [ -z "$AUTH" ]; then
    info "С Telegram-ботом у каждого зрителя свой аккаунт: закладки, история, продолжение просмотра."
    info "Нужен токен бота от @BotFather. Если Telegram с сервера не открывается, нужен ещё"
    info "прокси или VPN с портом SOCKS5 либо HTTP, без логина и пароля."
    info "Без входа всё работает, но закладки и история хранятся только на устройстве зрителя."
    local n
    choose n "Как входить?" 1 "Без входа" "Через Telegram-бота"
    if [ "$n" = 2 ]; then AUTH=telegram; else AUTH=none; fi
  fi
  case "$AUTH" in
    none) ok "Без входа и без Telegram-бота"; return ;;
    telegram) ;;
    *) die "MOVIXIO_AUTH: telegram или none" ;;
  esac

  local need_proxy=0
  case "$(http_code https://api.telegram.org)" in 000|"") need_proxy=1 ;; esac
  if [ "$need_proxy" = 1 ] && [ -z "$BOT_PROXY" ]; then
    warn "Telegram с этого сервера не открывается, нужен прокси"
    while :; do
      ask BOT_PROXY "Прокси, например socks5://127.0.0.1:1080 (пусто = продолжить без входа)" ""
      if [ -z "$BOT_PROXY" ]; then AUTH=none; ok "Без входа и без Telegram-бота"; return; fi
      if ! valid_proxy "$BOT_PROXY"; then warn "Нужен вид socks5://адрес:порт или http://адрес:порт, без логина и пароля"; continue; fi
      case "$(http_code https://api.telegram.org "$BOT_PROXY" 15)" in
        000|"") warn "Через этот прокси Telegram не открывается" ;;
        *) ok "Прокси работает"; break ;;
      esac
    done
  fi
  if [ -n "$BOT_PROXY" ]; then
    valid_proxy "$BOT_PROXY" || die "Прокси: socks5://адрес:порт или http://адрес:порт, без логина и пароля"
    if [[ "$BOT_PROXY" =~ ://(127\.0\.0\.1|localhost): ]]; then
      warn "Прокси на этом же сервере должен принимать соединения из Docker (слушать 172.17.0.1 или 0.0.0.0, а не только 127.0.0.1)"
    fi
  fi

  local me
  while :; do
    if [ -z "$BOT_TOKEN" ]; then ask_secret BOT_TOKEN "Токен бота от @BotFather (пусто = без входа)"; fi
    if [ -z "$BOT_TOKEN" ]; then AUTH=none; ok "Без входа и без Telegram-бота"; return; fi
    if valid_bot_token "$BOT_TOKEN"; then
      me="$(secret_get "https://api.telegram.org/bot$BOT_TOKEN/getMe" "$BOT_PROXY")"
      BOT_NAME="$(sed -nE 's/.*"username":"([A-Za-z0-9_]+)".*/\1/p' <<<"$me")"
      if [ -n "$BOT_NAME" ]; then break; fi
      warn "Telegram не принял токен"
    else
      warn "Это не похоже на токен бота"
    fi
    have_tty || die "Неверный токен Telegram-бота"
    BOT_TOKEN=""
  done
  ok "Бот: @$BOT_NAME"

  if [ -z "$REQUIRE_LOGIN" ]; then
    info "Экран входа — часть приложения. От посторонних сам сервер он не закрывает."
    if yes_no "Просить войти перед просмотром?" "да"; then REQUIRE_LOGIN=yes; else REQUIRE_LOGIN=no; fi
  fi
}

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

ask_port() {
  step "Порт"
  local p="$PORT" old; old="$(env_value MOVIXIO_PORT)"
  while :; do
    if [ -z "$p" ]; then ask p "На каком порту открыть Movixio?" "${old:-9118}"; fi
    if ! valid_port "$p"; then warn "Нужен номер от 80 до 65535"
    elif port_busy "$p"; then warn "Порт $p уже занят"
    else PORT="$p"; ok "Порт: $PORT"; return; fi
    have_tty || die "Порт $p не подходит"
    p=""
  done
}

# ------------------------------------------------------------------ файлы

bool() { if [ "$1" = yes ] || [ "$1" = 1 ]; then echo true; else echo false; fi; }

json_list() { # строки → "a", "b"
  local out="" x
  for x in "$@"; do out="$out${out:+, }\"$x\""; done
  printf '%s' "$out"
}

# Значения проверены выше (valid_*), кавычек и обратных косых в них быть не может
write_init_conf() {
  # сверх списка из config/base.conf: Zona — сайт источника не открывается
  local skip=(Catalog Tracks Transcoding WebLog CacheMedia ForkPlayerXML MsxNative Potok TelegramAuth TelegramAuthBot QRAuth SeriesNotify Zona)
  if [ "$ADULT" = 0 ]; then skip+=(SISI Adult NextHUB); fi
  if [ "$LIGHT" = 1 ]; then skip+=(GStreamer DLNA OnlineENG OnlineGEO OnlineUKR); fi
  local abr=""
  if [ "$TRANSCODE" = yes ]; then
    abr='
      { "name": "Адаптивное качество", "author": "movixio", "status": 1, "url": "{localhost}/abr/abr.js" },'
  else skip+=(Abr); fi
  local heavy=true; if [ "$LIGHT" = 1 ]; then heavy=false; fi
  local tg=false login=false token="" proxy="" id=""
  if [ "$AUTH" = telegram ]; then
    tg=true; token="$BOT_TOKEN"; login="$(bool "$REQUIRE_LOGIN")"; proxy="$(container_proxy "$BOT_PROXY")"
  fi
  if [ "$DIAGNOSTICS" = yes ]; then id="$(random_uuid)"; fi

  cat > "$1" <<EOF
{
  "listen": { "port": 9118 },
  "pgsql": { "enable": true },
  "BaseModule": {
    "SkipModules": [$(json_list "${skip[@]}")]
  },
  "chromium": {
    "enable": $heavy,
    "executablePath": "/usr/bin/chromium"
  },
  "tmdb": {
    "apihost": "$API_HOST",
    "api_key": "$TMDB_KEY",
    "imghost": "${IMAGE_HOST#*://}"
  },
  "imgproxy": {
    "fallback": "$IMAGE_HOST"
  },
  "UserAccount": {
    "require_login": $login,
    "telegram": {
      "enable": $tg,
      "token": "$token",
      "bot": "$BOT_NAME",
      "proxy": "$proxy"
    }
  },
  "Abr": {
    "enable": $(bool "$TRANSCODE"),
    "url": "http://abr:9120"
  },
  "TorrServer": {
    "resume": { "gb": $RESUME_GB }
  },
  "Diagnostics": {
    "enable": $(bool "$DIAGNOSTICS"),
    "install_id": "$id"
  },
  "LampaWeb": {
    "initPlugins": {
      "cubProxy": true,
      "tmdbProxy": true,
      "online": true,
      "sisi": $(bool "$ADULT"),
      "jacred": true,
      "pirate_store": false,
      "torrserver": true,
      "sync": true,
      "bookmark": true,
      "timecode": true,
      "useraccount": $tg,
      "gst": $heavy,
      "watch_together": true
    },
    "customPlugins": [$abr
      { "name": "Movixio: плеер", "author": "movixio", "status": 1, "url": "{localhost}/lampa-main/plugins/player-ui.js" },
      { "name": "Movixio: оформление", "author": "movixio", "status": 1, "url": "{localhost}/lampa-main/plugins/movixio-ui.js" },
      { "name": "Автопоиск", "author": "movixio", "status": 1, "url": "{localhost}/autosearch.js" }
    ]
  }
}
EOF
}

write_compose() {
  local app_mem pg_mem shared conns shm resume=""
  if [ -n "$RESUME_DIR" ]; then resume=$'\n      - "${MOVIXIO_RESUME_DIR}:/lampac/cache/resume"'; fi
  # остальное — системе, Docker и подкачке
  app_mem=$((RAM_MB * 70 / 100)); [ "$app_mem" -ge 350 ] || app_mem=350
  if [ "$LIGHT" = 1 ]; then pg_mem=160; shared=24MB; conns=40; shm=64mb; else pg_mem=512; shared=128MB; conns=100; shm=512mb; fi

  cat > "$1" <<EOF
# Создано установщиком Movixio. Повторная настройка (install.sh --reconfigure) перезапишет этот файл.
name: movixio

services:
  postgres:
    image: $POSTGRES_IMAGE
    container_name: movixio-postgres
    environment:
      POSTGRES_DB: movixio
      POSTGRES_USER: movixio
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD}
    command: ["postgres", "-c", "shared_buffers=$shared", "-c", "max_connections=$conns"]
    mem_limit: ${pg_mem}m
    volumes:
      - pgdata:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U movixio -d movixio"]
      interval: 10s
      timeout: 5s
      retries: 30
    security_opt:
      - no-new-privileges:true
    logging:
      options: { max-size: "10m", max-file: "3" }
    restart: unless-stopped

  movixio:
    image: \${MOVIXIO_IMAGE}
    container_name: movixio
    init: true
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      LAMPAC_PGSQL: "Host=postgres;Port=5432;Database=movixio;Username=movixio;Password=\${POSTGRES_PASSWORD}"
      MALLOC_ARENA_MAX: "2"
    ports:
      - "\${MOVIXIO_BIND}:\${MOVIXIO_PORT}:9118"
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - ./config/init.conf:/lampac/init.conf
      - ./config/passwd:/lampac/passwd
      - ./data/database:/lampac/database
      - ./data/cache:/lampac/cache
      - ./data/torrserver:/lampac/data/ts$resume
    shm_size: $shm
    mem_limit: ${app_mem}m
    memswap_limit: $((app_mem + 2048))m
    pids_limit: 2048
    healthcheck:
      test: ["CMD-SHELL", "curl -fsS http://127.0.0.1:9118/version?type=hash >/dev/null || exit 1"]
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 15m
    logging:
      options: { max-size: "20m", max-file: "3" }
    restart: unless-stopped
EOF
  if [ "$TRANSCODE" = yes ]; then write_abr_service >> "$1"; fi
  printf '\nvolumes:\n  pgdata:\n' >> "$1"
}

write_abr_service() {
  local mem jobs ladder="1080:1920:1080:4500,720:1280:720:2500,480:854:480:1100"
  mem=$((RAM_MB / 2)); [ "$mem" -le 3000 ] || mem=3000
  jobs=$((CPUS / 4)); [ "$jobs" -ge 1 ] || jobs=1
  # слабому процессору 1080p не по силам
  if [ "$GPU" = none ] && [ "$CPUS" -lt 4 ]; then ladder="${ladder#*,}"; fi

  cat <<EOF

  # перекодирование видео; снаружи доступно только через Movixio: /abr/
  abr:
    image: \${MOVIXIO_ABR_IMAGE}
    container_name: movixio-abr
    environment:
      ABR_LAMPAC: "http://movixio:9118"
      ABR_LADDER: "$ladder"
      ABR_MAX_CPU_JOBS: "$jobs"
      ABR_MAX_DISK_MB: "2000"
EOF
  case "$GPU" in
    none) ;;
    nvidia) cat <<EOF
      NVIDIA_DRIVER_CAPABILITIES: "compute,video,utility"
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: all
              capabilities: [gpu]
EOF
      ;;
    *) cat <<EOF
      ABR_VAAPI_DEVICE: "$GPU"
    devices:
      - "$GPU:$GPU"
    group_add:
      - "$(stat -c %g "$GPU")"
EOF
      ;;
  esac
  cat <<EOF
    volumes:
      - ./data/abr:/data
    cpu_shares: 512
    mem_limit: ${mem}m
    pids_limit: 512
    cap_drop: [ALL]
    security_opt:
      - no-new-privileges:true
    logging:
      options: { max-size: "10m", max-file: "3" }
    restart: unless-stopped
EOF
}

env_value() { if [ -f "$DIR/.env" ]; then sed -n "s/^$1=//p" "$DIR/.env" | head -1; fi; }

write_files() {
  step "Настройка"
  umask 077
  mkdir -p "$DIR/config" "$DIR/data/database" "$DIR/data/cache" "$DIR/data/torrserver"
  if [ "$TRANSCODE" = yes ]; then mkdir -p "$DIR/data/abr"; fi
  if [ -n "$RESUME_DIR" ]; then mkdir -p "$RESUME_DIR"; chown 1000:1000 "$RESUME_DIR"; fi

  # пароль базы создаётся один раз: у готовой базы он уже внутри
  local pass; pass="$(env_value POSTGRES_PASSWORD)"
  [ -n "$pass" ] || pass="$(random_hex 24)"
  printf 'MOVIXIO_IMAGE=%s\nMOVIXIO_BIND=%s\nMOVIXIO_PORT=%s\nPOSTGRES_PASSWORD=%s\n' "$IMAGE" "$BIND" "$PORT" "$pass" > "$DIR/.env"
  if [ "$TRANSCODE" = yes ]; then printf 'MOVIXIO_ABR_IMAGE=%s\nMOVIXIO_GPU=%s\n' "$ABR_IMAGE" "$GPU" >> "$DIR/.env"; fi

  if [ -n "$RESUME_DIR" ]; then printf 'MOVIXIO_RESUME_DIR=%s\n' "$RESUME_DIR" >> "$DIR/.env"; fi

  if [ -f "$DIR/config/init.conf" ]; then
    cp -p "$DIR/config/init.conf" "$DIR/config/init.conf.$(date +%Y%m%d-%H%M%S)"
    info "Прежние настройки сохранены рядом: config/init.conf.<дата>. То, что вы меняли в панели, вернулось к обычному"
  fi
  write_init_conf "$DIR/config/init.conf"
  [ -s "$DIR/config/passwd" ] || random_password > "$DIR/config/passwd"
  write_compose "$DIR/docker-compose.yaml"
  note_accepted

  chown -R 1000:1000 "$DIR/config" "$DIR/data"
  ok "Файлы: $DIR"
}

# Что и когда принято: при новой версии условий --update спросит снова
note_accepted() {
  printf 'terms=%s\naccepted=%s\n' "$TERMS_VERSION" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$DIR/accepted.txt"
}

# ------------------------------------------------------------------ обновление кнопкой из панели

# Панель работает в контейнере и обновить себя не может, а дать ей Docker значило бы отдать весь сервер тому, кто её
# взломает. Поэтому она только кладёт записку в control/ask, а служба systemd на сервере запускает этот установщик.

# Сохраняет сам установщик: им пользуется служба, и его не нужно искать для --update и --admin
save_self() {
  local self="${BASH_SOURCE[0]:-}" new="$DIR/install.new"
  if [ -f "$self" ] && [ "$self" -ef "$DIR/install.sh" ]; then return 0; fi
  # пришёл по конвейеру (curl | bash): файла нет
  if [ -f "$self" ]; then cat -- "$self" > "$new"; else curl -fsSL -m 60 "$RAW/install.sh" -o "$new"; fi || { rm -f -- "$new"; return 1; }
  chmod 700 "$new"
  mv -f -- "$new" "$DIR/install.sh"           # не поверх: работающий скрипт bash читает по частям
}

setup_control() {
  local c="$DIR/control" y="$DIR/docker-compose.yaml"
  if ! save_self; then warn "Установщик не сохранён в $DIR: обновлять из панели пока нельзя"; return 0; fi
  # без systemd (Alpine) панель показывает команду, которую нужно выполнить на сервере
  if ! command -v systemctl >/dev/null || [ ! -d "${SYSTEMD_RUN:-/run/systemd/system}" ] || [[ ! "$DIR" =~ ^/[A-Za-z0-9._/-]+$ ]]; then return 0; fi

  mkdir -p "$c/ask" "$c/state"
  chmod 755 "$c" "$c/state"; chmod 700 "$c/ask"
  chown 1000:1000 "$c/ask"                    # сюда контейнер пишет, state только читает

  cat > "$UNITS/movixio-control.path" <<EOF
# Создано установщиком Movixio
[Unit]
Description=Movixio: ждёт просьбу обновиться из панели управления

[Path]
PathExists=$c/ask/request

[Install]
WantedBy=paths.target
EOF
  cat > "$UNITS/movixio-control.service" <<EOF
# Создано установщиком Movixio
[Unit]
Description=Movixio: обновление по просьбе из панели управления
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=oneshot
Environment=MOVIXIO_DIR=$DIR HOME=/root
ExecStart=$(command -v bash) $DIR/install.sh --from-panel
TimeoutStartSec=1h
EOF
  chmod 644 "$UNITS/movixio-control.path" "$UNITS/movixio-control.service"
  if ! { systemctl daemon-reload && systemctl enable --now movixio-control.path; } >/dev/null 2>&1; then
    remove_control
    warn "Служба обновления не запустилась: обновляйте командой sudo bash $DIR/install.sh --update"
    return 0
  fi

  grep -q 'MOVIXIO_CONTROL:' "$y" || sed -i '/^      MALLOC_ARENA_MAX:/a\      MOVIXIO_CONTROL: /control' "$y"
  grep -q '/control/ask' "$y" || sed -i '/^      - \.\/data\/torrserver:/a\      - ./control/ask:/control/ask\n      - ./control/state:/control/state:ro' "$y"
}

remove_control() {
  if [ ! -e "$UNITS/movixio-control.path" ]; then return 0; fi
  systemctl disable --now movixio-control.path >/dev/null 2>&1 || true
  rm -f -- "$UNITS/movixio-control.path" "$UNITS/movixio-control.service"
  systemctl daemon-reload >/dev/null 2>&1 || true
}

# Запускает служба. Записку пишет контейнер, поэтому её содержимое не читается: просить можно только об обновлении
from_panel() {
  [ "$(id -u)" = 0 ] || die "Это запускает служба movixio-control"
  local c="$DIR/control" new="$DIR/install.new"
  rm -rf -- "${c:?}/ask/request"
  export MOVIXIO_STATE="$c/state/state.json"
  installed || die "Movixio не найден в $DIR"
  note running "Проверяется установщик"
  # прежний может не знать, что нужно новой версии
  if curl -fsSL -m 60 "$RAW/install.sh" -o "$new" && head -2 "$new" | grep -q '^# Установщик Movixio' && bash -n "$new"; then
    chmod 700 "$new"
    mv -f -- "$new" "$DIR/install.sh"
  else
    rm -f -- "$new"
  fi
  (umask 077; bash "$DIR/install.sh" --update --yes > "$c/state/update.log" 2>&1) || {
    # причину он записал сам, если его не остановили
    grep -q '"failed"' "$MOVIXIO_STATE" || note failed "Обновление прервалось"
    exit 1
  }
  note "done" "Готово"
}

# ------------------------------------------------------------------ запуск

compose() { docker compose --project-directory "$DIR" -f "$DIR/docker-compose.yaml" "$@"; }

wait_ready() {
  local i max=90
  if [ "$LIGHT" = 1 ]; then max=180; fi
  info "Первый запуск готовит модули, это занимает несколько минут…"
  for i in $(seq 1 "$max"); do
    if curl -fsS -m 5 "http://127.0.0.1:$PORT/version?type=hash" >/dev/null 2>&1; then return 0; fi
    if [ $((i % 12)) = 0 ]; then info "…$((i * 5 / 60)) мин"; fi
    sleep 5
  done
  return 1
}

# Служба сама пробует видеокарту и, если та не кодирует, переходит на процессор: говорим, что вышло
check_transcode() {
  [ -n "$(env_value MOVIXIO_ABR_IMAGE)" ] || return 0
  local i a=""
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    a="$(curl -fsS -m 10 "http://127.0.0.1:$PORT/abr/health" 2>/dev/null || true)"
    if [ -n "$a" ]; then break; fi
    sleep 5
  done
  case "$a:$(env_value MOVIXIO_GPU)" in
    "ok gpu:"*)     ok "Перекодирование: работает видеокарта" ;;
    "ok cpu:none")  ok "Перекодирование: работает процессор" ;;
    "ok cpu:"*)     warn "Видеокарта не смогла кодировать, видео перекодирует процессор. Причина: docker logs movixio-abr" ;;
    *)              warn "Служба перекодирования не ответила: docker logs --tail 50 movixio-abr" ;;
  esac
}

# Закрытый образ и недоступная сеть выглядят похоже, а делать нужно разное
explain_pull() {
  local v image said
  for v in MOVIXIO_IMAGE MOVIXIO_ABR_IMAGE; do
    image="$(env_value "$v")"
    [ -n "$image" ] || continue
    said="$(docker pull -q "$image" 2>&1 || true)"
    if grep -qiE 'unauthorized|denied' <<<"$said"; then
      info "Ответы сохранены: когда образ откроют, просто запустите скрипт снова."
      die "Образ $image закрыт: его должен открыть владелец. С вашим сервером всё в порядке"
    fi
  done
}

launch() {
  step "Загрузка и запуск"
  local what=() v img id old=()
  if [ "${MOVIXIO_SKIP_PULL:-0}" = 1 ]; then what=(postgres); fi
  for v in MOVIXIO_IMAGE MOVIXIO_ABR_IMAGE; do
    img="$(env_value "$v")"; [ -n "$img" ] || continue
    id="$(image_id "$img")"; [ -z "$id" ] || old+=("$img $id")
  done
  note running "Скачивается новая версия"
  if ! compose pull ${what[@]+"${what[@]}"}; then
    explain_pull
    die "Не удалось скачать образы. Проверьте, что с сервера открываются ghcr.io и docker.io, и запустите скрипт снова"
  fi
  note running "Запускается новая версия"
  compose up -d --remove-orphans
  if wait_ready; then
    ok "Movixio работает"
    # прежняя версия занимает ~3 ГБ. Образ, который ещё нужен какому-то контейнеру, Docker не удалит
    for v in ${old[@]+"${old[@]}"}; do
      id="${v#* }"
      if [ "$(image_id "${v% *}")" != "$id" ] && docker image rm "$id" >/dev/null 2>&1; then info "Прежняя версия удалена с диска"; fi
    done
    check_transcode
  else
    note failed "Новая версия не ответила вовремя. Что происходит: docker logs --tail 100 movixio"
    warn "Movixio пока не ответил. Что происходит: docker logs --tail 100 movixio"
    exit 1
  fi
}

address() {
  local ip="$BIND"
  if [ "$ip" = 0.0.0.0 ]; then ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"; fi
  printf 'http://%s:%s' "${ip:-АДРЕС_СЕРВЕРА}" "$PORT"
}

show_admin() {
  cat <<EOF

 ${B}Панель управления:${N}  ${B}$(address)/admin${N}
 ${B}Пароль:${N}             ${B}$(cat "$DIR/config/passwd")${N}
 ${D}В ней посетители, нагрузка, ошибки и просмотры, настройки, кеш, источники и обновление.
 Показать адрес и пароль снова: sudo bash $DIR/install.sh --admin${N}
EOF
}

finish() {
  cat <<EOF

${G}${B}Готово.${N} Откройте в браузере:  ${B}$(address)${N}
EOF
  show_admin
  cat <<EOF

 Настройки:        $DIR/config/init.conf
 Журнал:           docker logs --tail 100 movixio
 Обновить:         sudo bash $DIR/install.sh --update
 Настроить заново: sudo bash $DIR/install.sh --reconfigure
 Удалить:          sudo bash $DIR/install.sh --uninstall

EOF
  if [ "$BIND" = 0.0.0.0 ]; then
    warn "Порт $PORT открыт всем, кто знает адрес сервера: Docker обходит правила ufw."
    info "Не давайте адрес посторонним или закройте порт в панели хостинга."
  fi
  info "Для доступа из интернета поставьте перед Movixio nginx или Caddy с HTTPS: без него"
  info "пароль панели идёт по сети открыто."
}

# ------------------------------------------------------------------ действия

usage() {
  cat <<EOF
Установщик Movixio

  sudo bash install.sh                установить (или обновить, если уже установлен)
  sudo bash install.sh --update       скачать новую версию, настройки не меняются
  sudo bash install.sh --reconfigure  ответить на вопросы заново, данные остаются
  sudo bash install.sh --admin        показать адрес панели управления и пароль
  sudo bash install.sh --new-password задать панели новый случайный пароль
  sudo bash install.sh --uninstall    удалить контейнеры; с --purge ещё и данные

Без вопросов:
  --yes            отвечать значениями по умолчанию
  --accept-terms   принять условия (TERMS.md)
  --adult          включить разделы 18+
  --transcode      перекодировать видео на сервере (--no-transcode: нет)
  --port N         порт
  --resume N       гигабайт на диске для быстрого продолжения (0: выключить)
  --local          открыть порт только на самом сервере (для nginx или Caddy)

Переменные: MOVIXIO_DIR, MOVIXIO_PORT, MOVIXIO_BIND, MOVIXIO_TMDB_KEY,
  MOVIXIO_IMAGES (tmdb | imagetmdb | cub | https://…), MOVIXIO_TRANSCODE (yes | no),
  MOVIXIO_GPU (auto | none | nvidia | /dev/dri/renderD128), MOVIXIO_AUTH (none | telegram),
  MOVIXIO_BOT_TOKEN, MOVIXIO_PROXY, MOVIXIO_REQUIRE_LOGIN (yes | no),
  MOVIXIO_RESUME_GB, MOVIXIO_RESUME_DIR (папка на другом диске),
  MOVIXIO_DIAGNOSTICS (yes | no), MOVIXIO_IMAGE, MOVIXIO_ABR_IMAGE
EOF
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --yes|-y) ASSUME_YES=1 ;;
      --accept-terms) ACCEPT_TERMS=1 ;;
      --adult) ADULT=1 ;;
      --transcode) TRANSCODE=yes ;;
      --no-transcode) TRANSCODE=no ;;
      --port) shift; PORT="${1:-}"; [ -n "$PORT" ] || die "--port: нужен номер" ;;
      --resume) shift; RESUME_GB="${1:-}"; [ -n "$RESUME_GB" ] || die "--resume: нужно число гигабайт" ;;
      --local) BIND=127.0.0.1 ;;
      --update) ACTION=update ;;
      --reconfigure) ACTION=reconfigure ;;
      --admin) ACTION="admin" ;;
      --new-password) ACTION=password ;;
      --from-panel) ACTION=panel ;;           # запускает служба movixio-control
      --uninstall) ACTION=uninstall ;;
      --purge) PURGE=1 ;;
      --help|-h) usage; exit 0 ;;
      *) usage; die "Неизвестный ключ: $1" ;;
    esac
    shift
  done
}

installed() { [ -f "$DIR/docker-compose.yaml" ] && [ -f "$DIR/.env" ]; }
started()   { docker container inspect movixio >/dev/null 2>&1; }

do_install() {
  accept_terms
  check_system
  ensure_docker
  ask_diagnostics
  ask_tmdb
  ask_images
  ask_transcode
  ask_auth
  resume_given
  # свой же порт при повторной настройке не «занят»
  if [ "$ACTION" = reconfigure ]; then compose down >/dev/null 2>&1 || true; fi
  ask_port
  ask_resume
  ensure_swap
  write_files
  setup_control
  launch
  finish
}

do_update() {
  [ "$(id -u)" = 0 ] || die "Запустите от root: sudo bash install.sh --update"
  installed || die "Movixio не найден в $DIR"
  if ! grep -qx "terms=$TERMS_VERSION" "$DIR/accepted.txt" 2>/dev/null; then
    if [ -n "${MOVIXIO_STATE:-}" ]; then die "Изменились условия использования. Прочитайте и примите их на сервере: sudo bash $DIR/install.sh --update"; fi
    info "Условия изменились или ещё не приняты на этом сервере."
    accept_terms
    note_accepted
  fi
  step "Обновление"
  # первые часы образ назывался короче и был закрыт
  sed -i "s#^MOVIXIO_IMAGE=ghcr.io/${OWNER,,}/${REPO,,}:alpha\$#MOVIXIO_IMAGE=$IMAGE#" "$DIR/.env"
  PORT="$(env_value MOVIXIO_PORT)"
  RAM_MB="$(ram_mb)"
  if [ "$RAM_MB" -lt "$LIGHT_RAM_MB" ]; then LIGHT=1; fi
  setup_control
  launch
  BIND="$(env_value MOVIXIO_BIND)"
}

# Пароль здесь не печатается: вывод обновления часто показывают другим
updated() {
  info "Панель управления: $(address)/admin"
  info "Пароль от неё: sudo bash $DIR/install.sh --admin"
}

# Файл перезаписывается на месте: он подключён к контейнеру сам по себе. Панель увидит новый пароль сразу
do_admin() {
  [ "$(id -u)" = 0 ] || die "Запустите от root: sudo bash install.sh --admin"
  installed || die "Movixio не найден в $DIR"
  PORT="$(env_value MOVIXIO_PORT)"; BIND="$(env_value MOVIXIO_BIND)"
  if [ "$ACTION" = password ]; then
    random_password > "$DIR/config/passwd"
    ok "Новый пароль записан, вход по старому закрыт на всех устройствах"
  fi
  show_admin
}

do_uninstall() {
  [ "$(id -u)" = 0 ] || die "Запустите от root: sudo bash install.sh --uninstall"
  installed || die "Movixio не найден в $DIR"
  step "Удаление"
  if [ "$PURGE" = 1 ]; then
    warn "Будут удалены контейнеры, база (аккаунты, закладки, история) и папка $DIR"
    if [ "$ASSUME_YES" = 0 ]; then
      local a; ask a "Чтобы подтвердить, напишите УДАЛИТЬ" ""
      [ "$a" = "УДАЛИТЬ" ] || { info "Ничего не удалено"; exit 0; }
    fi
    remove_control
    compose down -v
    rm -rf -- "${DIR:?}/config" "$DIR/data" "$DIR/control" "$DIR/.env" "$DIR/docker-compose.yaml" "$DIR/accepted.txt" "$DIR/install.sh"
    rmdir "$DIR" 2>/dev/null || true
    ok "Удалено вместе с данными"
  else
    if [ "$ASSUME_YES" = 0 ] && ! yes_no "Удалить контейнеры Movixio? Настройки и данные останутся" "нет"; then
      info "Ничего не удалено"
      exit 0
    fi
    remove_control
    compose down
    ok "Контейнеры удалены. Данные: $DIR и том Docker movixio_pgdata"
  fi
  info "Docker остался"
  if [ -e "$SWAPFILE" ]; then info "Файл подкачки остался: $SWAPFILE"; fi
}

main() {
  parse_args "$@"
  open_tty
  printf '%sMovixio%s · установщик, альфа\n' "$B" "$N"
  case "$ACTION" in
    update) do_update; updated ;;
    admin|password) do_admin ;;
    panel) from_panel ;;
    uninstall) do_uninstall ;;
    reconfigure) installed || die "Movixio не найден в $DIR"; do_install ;;
    install)
      if installed && ! started; then
        info "Настройки в $DIR уже есть, но Movixio не запущен: продолжаю с ними."
        info "Ответить на вопросы заново: --reconfigure"
        do_update
        finish
      elif installed; then
        info "Movixio уже установлен в $DIR, поэтому выполняется обновление."
        info "Ответить на вопросы заново: --reconfigure"
        do_update
        updated
      else
        do_install
      fi ;;
  esac
}

# MOVIXIO_LIB=1: только функции, для тестов
if [ "${MOVIXIO_LIB:-0}" != 1 ]; then main "$@"; fi
