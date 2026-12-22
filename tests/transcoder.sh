#!/usr/bin/env bash
# Перекодирование на настоящем видео: ролик HDR10 с русским звуком → Movixio → /abr/ → готовые куски.
# Нужен установленный Movixio с перекодированием:  sudo bash tests/transcoder.sh [http://127.0.0.1:9118]
set -Eeuo pipefail

SITE="${1:-http://127.0.0.1:9118}"
CLIP="movixio-test-$$.mp4"
T="$(mktemp -d)"
trap 'rm -rf "$T"; docker exec -u 0 movixio rm -f "/lampac/wwwroot/$CLIP" || true; docker exec -u 0 movixio-abr rm -f /tmp/clip.mp4 /tmp/part.ts || true' EXIT

fail() { echo "✗ $*" >&2; docker logs --tail 30 movixio-abr >&2; exit 1; }
get()  { curl -fsS -m 120 "$@"; }
# grep -q закрывает поток раньше curl, и pipefail принимает это за ошибку: сначала ответ целиком
has()  { local body; body="$(get "$1")" && grep -qF -- "$2" <<< "$body"; }

echo "Работает: $(get "$SITE/abr/health")"
has "$SITE/abr/abr.js" "'$SITE/abr/'" || fail "abr.js не знает адрес сервера"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$SITE/abr/status")" = 404 ] || fail "внутренний адрес /abr/status открыт"

# серый кадр яркостью 203 нита: так в HDR выглядит обычный белый лист
docker exec movixio-abr ffmpeg -v error -y \
  -f lavfi -i "color=c=black:s=1920x1080:r=24:d=16,format=yuv420p10le,lutyuv=y=573:u=512:v=512" \
  -f lavfi -i "sine=f=440:d=16" -map 0 -map 1 -metadata:s:a:0 language=rus \
  -c:v libx265 -preset ultrafast -x265-params "log-level=none:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc" \
  -color_primaries bt2020 -color_trc smpte2084 -colorspace bt2020nc -tag:v hvc1 -c:a aac /tmp/clip.mp4 2>&1 | grep -v "thread affinity" || true
docker cp movixio-abr:/tmp/clip.mp4 "$T/clip.mp4" || fail "ролик не создан"
docker cp "$T/clip.mp4" "movixio:/lampac/wwwroot/$CLIP"
docker exec -u 0 movixio chmod 644 "/lampac/wwwroot/$CLIP"

has "$SITE/abr/info?src=$SITE/$CLIP" '"hdr": true' || fail "HDR не распознан"
get "$SITE/abr/master.m3u8?src=$SITE/$CLIP" > "$T/master.m3u8"
grep -q 'NAME="Русский"' "$T/master.m3u8" || fail "нет звуковой дорожки: $(cat "$T/master.m3u8")"

for track in $(grep -oE 's/[0-9a-f]{20}/[va][0-9]+' "$T/master.m3u8"); do
  has "$SITE/abr/$track.m3u8" '#EXT-X-ENDLIST' || fail "$track: нет списка кусков"
  for n in 2 0; do                                  # сначала перемотка вперёд, потом назад
    get "$SITE/abr/$track/$n.ts" -o "$T/$n.ts" || fail "$track/$n: кусок не получен"
    docker cp "$T/$n.ts" movixio-abr:/tmp/part.ts
    docker exec -u 0 movixio-abr chmod 644 /tmp/part.ts
    what="$(docker exec movixio-abr ffprobe -v error -show_entries stream=codec_name,height:format=start_time,duration -of csv=p=0 /tmp/part.ts | tr '\n' ' ')"
    echo "  ${track##*/} кусок $n: $what"
    case "$what" in h264*|aac*) ;; *) fail "$track/$n: не то видео" ;; esac
  done
  case "$track" in */v*)
    light="$(docker exec movixio-abr ffmpeg -v error -i /tmp/part.ts -frames:v 1 -vf signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=- -f null - | sed -n 's/.*YAVG=\([0-9]*\).*/\1/p' | sed 1q)"
    echo "  ${track##*/} яркость белого: $light из 235"
    [ "$light" -ge 190 ] || fail "HDR слишком тёмный: $light" ;;
  esac
done
docker logs movixio-abr 2>&1 | grep -E 'GPU|HDR|job .* from' | tail -12
echo "✓ Перекодирование работает"
