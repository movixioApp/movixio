# Образ Movixio для linux/amd64 и linux/arm64.
#   docker build -t movixio:local .
#   sudo MOVIXIO_IMAGE=movixio:local MOVIXIO_SKIP_PULL=1 bash install.sh

ARG DOTNET_VERSION=10.0.16
ARG DOTNET_SDK_VERSION=10.0.405

# ── Интерфейс: плеер, оформление и панель управления ──────────────────────────
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS ui
WORKDIR /ui
COPY tools/player-ui/package.json tools/player-ui/package-lock.json player-ui/
COPY tools/movixio-desk/package.json tools/movixio-desk/package-lock.json movixio-desk/
COPY tools/movixio-admin/package.json tools/movixio-admin/package-lock.json movixio-admin/
RUN npm ci --no-audit --no-fund --prefix player-ui \
    && npm ci --no-audit --no-fund --prefix movixio-desk \
    && npm ci --no-audit --no-fund --prefix movixio-admin
COPY tools/player-ui player-ui
COPY tools/movixio-desk movixio-desk
COPY tools/movixio-ui movixio-ui
COPY tools/movixio-admin movixio-admin
COPY tools/i18n i18n
RUN npm run build --prefix player-ui \
    && npm run build --prefix movixio-desk \
    && npm run build --prefix movixio-admin \
    && node movixio-ui/build.mjs \
    && mkdir -p /out/plugins /out/movixio \
    && cp player-ui/dist/player-ui.js /out/plugins/ \
    && cp -r movixio-ui/dist/movixio-ui.js movixio-ui/dist/movixio-ui /out/plugins/ \
    && cp player-ui/pwa/*.png player-ui/pwa/manifest.webmanifest /out/movixio/

# ── Клиент Lampa (GPL-2.0) ────────────────────────────────────────────────────
# Версия — та, что указана в Modules/LampaWeb/ModInit.cs. Что изменено:
#   index.html подключает /lampainit.js, как это делает Modules/LampaWeb/Services/LampaCron.cs при обновлении;
#   название, заставка, иконки и цвета фона — Movixio (tools/movixio-brand). --strict останавливает сборку, если
#   в новой версии Lampa появился рисунок, которого мы не знаем.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS client
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /client
COPY Modules/LampaWeb/ModInit.cs .
RUN TREE="$(sed -n 's/.*tree = "\([0-9a-f]\{40\}\)".*/\1/p' ModInit.cs)" \
    && test -n "$TREE" \
    && mkdir -p /out \
    && curl -fSL --retry 3 "https://github.com/yumata/lampa/archive/${TREE}.tar.gz" | tar -xz -C /out --strip-components=1 \
    && cd /out \
    && sed -i 's#</body>#<script src="/lampainit.js"></script></body>#' index.html \
    && grep -q '/lampainit.js' index.html \
    && mkdir -p plugins \
    && touch personal.lampa plugins/modification.js \
    && printf '[]' > plugins_black_list.json \
    && printf '%s' "$TREE" > tree
COPY tools/movixio-brand movixio-brand
COPY tools/i18n i18n
COPY tools/player-ui/pwa player-ui/pwa
RUN node movixio-brand/apply.mjs /out --strict

# ── Сервер ────────────────────────────────────────────────────────────────────
FROM --platform=$BUILDPLATFORM debian:13-slim AS builder
ARG BUILDARCH
ARG TARGETARCH
ARG DOTNET_VERSION
ARG DOTNET_SDK_VERSION
ARG LAMPAC_VERSION=dev
ARG GIT_COMMIT=
ARG GITHUB_SERVER_URL
ARG GITHUB_REPOSITORY
ARG GITHUB_REF
ARG GITHUB_RUN_ID

# git нужен пакету GitInfo, даже когда папки .git в образе нет
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git libicu76 xz-utils \
    && rm -rf /var/lib/apt/lists/*

RUN case "$BUILDARCH" in \
      amd64) ARCH=x64 ;; \
      arm64) ARCH=arm64 ;; \
      *) echo "Unsupported BUILDARCH: $BUILDARCH" && exit 1 ;; \
    esac \
    && mkdir -p /opt/dotnet \
    && curl -fSL "https://builds.dotnet.microsoft.com/dotnet/Sdk/${DOTNET_SDK_VERSION}/dotnet-sdk-${DOTNET_SDK_VERSION}-linux-${ARCH}.tar.gz" | tar -oxz -C /opt/dotnet

# Среда выполнения .NET и FFmpeg — под архитектуру готового образа. FFmpeg — последняя сборка месяца: такие BtbN хранит
# два года, а адрес «latest» однажды пропал, и образ перестал собираться
RUN case "$TARGETARCH" in \
      amd64) ARCH=x64; FF=linux64; FFSUM=d6f0959892078e58b7e1c7f90c00a8385c69bbcbfbce7a26f53892523ab972d7 ;; \
      arm64) ARCH=arm64; FF=linuxarm64; FFSUM=6845ae01fb79bd25224c27d63a201eff24888c7c59e7e533c6e4ce07da3fa8ea ;; \
      *) echo "Unsupported TARGETARCH: $TARGETARCH" && exit 1 ;; \
    esac \
    && mkdir -p /out/usr/share/dotnet /out/lampac/data /out/usr/share/licenses/ffmpeg \
    && curl -fSL "https://builds.dotnet.microsoft.com/dotnet/aspnetcore/Runtime/${DOTNET_VERSION}/aspnetcore-runtime-${DOTNET_VERSION}-linux-${ARCH}.tar.gz" | tar -oxz -C /out/usr/share/dotnet \
    && mkdir /tmp/ff \
    && curl -fSL -o /tmp/ff.tar.xz "https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-N-129410-g7deb6639f9-${FF}-gpl.tar.xz" \
    && echo "$FFSUM  /tmp/ff.tar.xz" | sha256sum -c - \
    && tar -xJf /tmp/ff.tar.xz -C /tmp/ff --strip-components=1 \
    && mv /tmp/ff/bin/ffmpeg /tmp/ff/bin/ffprobe /out/lampac/data/ \
    && mv /tmp/ff/LICENSE.txt /out/usr/share/licenses/ffmpeg/ \
    && rm -rf /tmp/ff /tmp/ff.tar.xz

WORKDIR /build
COPY . .

RUN RID="linux-$([ "$TARGETARCH" = amd64 ] && echo x64 || echo arm64)" \
    && DOTNET_CLI_TELEMETRY_OPTOUT=1 /opt/dotnet/dotnet publish Core/Core.csproj \
      --configuration Release --runtime "$RID" --output /out/lampac \
      -p:PlaywrightPlatform="$RID" \
      -p:LAMPAC_VERSION="$LAMPAC_VERSION" \
      -p:SourceRevisionId="$GIT_COMMIT" \
      -p:BuildRef="$GITHUB_REF" \
      -p:GITHUB_SERVER_URL="$GITHUB_SERVER_URL" \
      -p:GITHUB_REPOSITORY="$GITHUB_REPOSITORY" \
      -p:GITHUB_REF="$GITHUB_REF" \
      -p:GITHUB_RUN_ID="$GITHUB_RUN_ID" \
    && touch /out/lampac/isdocker \
    && cp LICENSE NOTICE.md /out/lampac/

# ── Готовый образ ─────────────────────────────────────────────────────────────
# forky, а не trixie: нужен GStreamer 1.28.5 или новее
FROM debian:forky-slim AS runner

LABEL org.opencontainers.image.title="Movixio" \
    org.opencontainers.image.description="Movixio: домашний медиасервер на основе Lampac и Lampa (альфа)" \
    org.opencontainers.image.licenses="AGPL-3.0-only" \
    org.opencontainers.image.source="https://github.com/movixioApp/movixio"

ENV DOTNET_ROOT=/usr/share/dotnet \
    PATH="${PATH}:/usr/share/dotnet" \
    DOTNET_RUNNING_IN_CONTAINER=true \
    DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false \
    DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    MALLOC_ARENA_MAX=2

WORKDIR /lampac
EXPOSE 9118

# Chromium из Debian, а не Google Chrome: Chrome нельзя раздавать в своём образе.
# Из документации пакетов остаются только файлы copyright: их требуют лицензии.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      ca-certificates \
      chromium \
      curl \
      fontconfig \
      fonts-dejavu-core \
      gstreamer1.0-libav \
      gstreamer1.0-plugins-bad \
      gstreamer1.0-plugins-base \
      gstreamer1.0-plugins-base-apps \
      gstreamer1.0-plugins-good \
      gstreamer1.0-plugins-ugly \
      gstreamer1.0-tools \
      imagemagick \
      libgstreamer-plugins-base1.0-0 \
      libgstreamer1.0-0 \
      libicu78 \
      libjpeg-dev \
      libnspr4 \
      libpng-dev \
      libwebp-dev \
      xvfb \
    && mkdir -p /tmp/.X11-unix \
    && chmod 1777 /tmp/.X11-unix \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /usr/share/man /usr/share/info \
    && find /usr/share/doc -type f ! -name copyright -delete \
    && groupadd -r -g 1000 lampac \
    && useradd -r -u 1000 -g lampac -d /lampac lampac

COPY --chown=lampac:lampac --from=builder /out /
COPY --chown=lampac:lampac --from=client /out /lampac/wwwroot/lampa-main
COPY --chown=lampac:lampac --from=ui /out /lampac/wwwroot/lampa-main
COPY --chown=lampac:lampac --from=ui /ui/movixio-admin/dist /lampac/wwwroot/admin

HEALTHCHECK --interval=30s --timeout=10s --start-period=15m --retries=5 \
    CMD curl -fsS http://127.0.0.1:9118/version?type=hash >/dev/null || exit 1

USER lampac
ENTRYPOINT ["/usr/share/dotnet/dotnet", "Core.dll"]
