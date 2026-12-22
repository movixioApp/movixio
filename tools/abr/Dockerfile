# Перекодирование видео для Movixio: FFmpeg и драйверы видеокарт AMD и Intel (linux/amd64 и linux/arm64).
# Драйвер NVIDIA передаёт в контейнер nvidia-container-toolkit.
#   docker build -t movixio-abr:local tools/abr
# Та же основа, что у главного образа: слой Debian хранится один раз.
FROM debian:forky-slim

LABEL org.opencontainers.image.title="Movixio: перекодирование видео" \
    org.opencontainers.image.licenses="AGPL-3.0-only" \
    org.opencontainers.image.source="https://github.com/movixioApp/movixio"

ENV LANG=C.UTF-8 PYTHONUNBUFFERED=1

# va-driver-all: драйверы VA-API этой архитектуры; mesa-vulkan-drivers: HDR → SDR на видеокарте
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      ca-certificates \
      ffmpeg \
      mesa-va-drivers \
      mesa-vulkan-drivers \
      python3 \
      python3-aiohttp \
      tini \
      va-driver-all \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /usr/share/man /usr/share/info \
    && find /usr/share/doc -type f ! -name copyright -delete \
    && useradd -u 1000 -m -s /usr/sbin/nologin abr \
    && mkdir -p /data \
    && chown abr:abr /data

WORKDIR /app
COPY abr.py abr.js /app/

USER abr
EXPOSE 9120
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9120/abr/health', timeout=4)" || exit 1
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["python3", "/app/abr.py"]
