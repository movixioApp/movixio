#!/usr/bin/env python3
"""abr: adaptive-bitrate HLS transcoded on the fly (ffmpeg + VA-API on the GPU) for Lampac.

The player gets a normal VOD HLS master: H.264 video variants on a fixed SEG-second grid (1080/720/480 boxes,
never above the source, never above the source bitrate) plus every audio track of the source as an AAC stereo
rendition. Nothing is transcoded until a segment is asked for: each (session, track) has at most one ffmpeg
job that starts at the requested segment, runs ahead of the player by LOOKAHEAD segments and is then paused
(SIGSTOP), resumed when the player catches up, restarted on a seek, and killed when nobody asks for it.

  GET /abr/master.m3u8?src=URL[&only=720]  master playlist (only=: a single variant, for a fixed quality)
  GET /abr/s/<sid>/<track>.m3u8           VOD media playlist (all segments known up front)
  GET /abr/s/<sid>/<track>/<n>.ts         segment n, encoded on demand
  GET /abr/info?src=URL                   probe summary (JSON)
  GET /abr/status                         encoders and sessions (no source URLs)
  GET /abr/abr.js                         the Lampa client plugin
  GET /abr/health

Segment timing: keyframes are forced every SEG seconds (expr:gte(t,n_forced*SEG)), a job for segment n is
started with -ss n*SEG (accurate input seek, timestamps restart at 0 so the forced keyframes and the HLS
muxer cuts land on the global grid) and -output_ts_offset n*SEG, so a segment encoded by any job has the
same timestamps. Video and audio are separate jobs with the same grid.
"""
import asyncio
import hashlib
import ipaddress
import itertools
import json
import logging
import math
import os
import re
import shutil
import signal
import socket
import time
import urllib.parse

from aiohttp import web

log = logging.getLogger("abr")


def _env_int(name, default):
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


ROOT = os.environ.get("ABR_ROOT", "/data")
PORT = _env_int("ABR_PORT", 9120)
SEG = _env_int("ABR_SEG", 4)                        # seconds per segment
LOOKAHEAD = _env_int("ABR_LOOKAHEAD", 45)           # encode at most this many segments ahead of the player
RESUME = _env_int("ABR_RESUME", 30)                 # ...and resume a paused encoder when it is this close
NEAR = _env_int("ABR_NEAR", 8)                      # wait for a running encoder if it is this close, else restart
KEEP_BEHIND = _env_int("ABR_KEEP_BEHIND", 45)       # segments kept behind the player (short rewinds)
JOB_IDLE = _env_int("ABR_JOB_IDLE", 180)            # kill an encoder nobody asked for in this many seconds
LEVEL_LEFT = _env_int("ABR_LEVEL_LEFT", 10)         # ...or this many, if the player went on with another quality
SEG_TTL = _env_int("ABR_SEG_TTL", 1800)             # drop a session's segments after this idle time
META_TTL = _env_int("ABR_META_TTL", 86400)          # forget a session (playlists stop working) after this
MAX_VIDEO_JOBS = _env_int("ABR_MAX_VIDEO_JOBS", 6)  # concurrent GPU encoders
MAX_CPU_JOBS = _env_int("ABR_MAX_CPU_JOBS", 2)      # concurrent x264 encoders when there is no GPU
MAX_DISK_MB = _env_int("ABR_MAX_DISK_MB", 6000)
SEG_WAIT = _env_int("ABR_SEG_WAIT", 90)             # give up on a segment after this many seconds
BUSY_WAIT = _env_int("ABR_BUSY_WAIT", 5)             # wait this long for a free encoder before giving up
PROBE_TIMEOUT = _env_int("ABR_PROBE_TIMEOUT", 60)
AUDIO_KBPS = _env_int("ABR_AUDIO_KBPS", 128)
DEVICE = os.environ.get("ABR_VAAPI_DEVICE", "/dev/dri/renderD128")
NVIDIA = "/dev/nvidiactl"                           # there when the NVIDIA runtime gave the card to the container
FORCE_CPU = os.environ.get("ABR_FORCE_CPU", "") in ("1", "true", "yes")
TONEMAP = os.environ.get("ABR_TONEMAP", "1") not in ("0", "false", "no")  # libplacebo HDR/DV -> SDR on the GPU
CPU_THREADS = _env_int("ABR_CPU_THREADS", 4)
CORES = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count() or 1  # given to us
LAMPAC = os.environ.get("ABR_LAMPAC", "http://movixio:9118").rstrip("/")
INTERNAL_HOSTS = {h.strip().lower() for h in os.environ.get(
    "ABR_INTERNAL_HOSTS",
    "movixio:9118,lampac:9118").split(",")
    if h.strip()}
USER_AGENT = os.environ.get(
    "ABR_USER_AGENT",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
# box name : box width : box height : target video kbps
LADDER = []
for _item in os.environ.get("ABR_LADDER", "1080:1920:1080:4500,720:1280:720:2500,480:854:480:1100").split(","):
    _q, _w, _h, _k = (int(x) for x in _item.split(":"))
    LADDER.append((_q, _w, _h, _k))
META_VERSION = 5  # bump when build_meta changes: older meta.json files are re-probed
CLIENT_JS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "abr.js")

GPU = False  # VA-API works (AMD, Intel), set by detect_gpu()
LOW_POWER = []  # ["-low_power", "1"] for Intel cards that have only this encoder, set by detect_gpu()
NVENC = False  # an NVIDIA card encodes, set by detect_gpu(); never together with GPU
PLACEBO = False  # libplacebo works (Vulkan/RADV): HDR and Dolby Vision are tone-mapped, set by detect_gpu()
_gen = itertools.count(1)
sessions = {}   # sid -> Session
_probing = {}   # sid -> Future[Session]

CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "*",
}

LANGS = {
    "rus": ("ru", "Русский"), "eng": ("en", "English"), "ukr": ("uk", "Українська"), "bel": ("be", "Беларуская"),
    "kaz": ("kk", "Қазақша"), "jpn": ("ja", "日本語"), "kor": ("ko", "한국어"), "chi": ("zh", "中文"),
    "zho": ("zh", "中文"), "ger": ("de", "Deutsch"), "deu": ("de", "Deutsch"), "fre": ("fr", "Français"),
    "fra": ("fr", "Français"), "spa": ("es", "Español"), "ita": ("it", "Italiano"), "pol": ("pl", "Polski"),
    "tur": ("tr", "Türkçe"), "por": ("pt", "Português"), "hin": ("hi", "हिन्दी"),
}

HW_DECODE = {  # what the RX 470 (UVD 6.3) decodes; anything else is decoded on the CPU and uploaded
    "h264": {"yuv420p", "yuvj420p"},
    "hevc": {"yuv420p", "yuv420p10le"},
    "mpeg2video": {"yuv420p"},
    "vc1": {"yuv420p"},
}


def mono():
    return time.monotonic()


def on_card():
    return GPU or NVENC


# ---------------------------------------------------------------------------------------------- source / probe

def request_host(req):
    """The site the player came through (the reverse proxy passes it on): its links are Lampac's own, whatever the domain is called."""
    if req is None:
        return ""
    return (req.headers.get("X-Forwarded-Host") or req.host or "").split(",")[0].strip().lower()


async def normalize_src(raw, req=None):
    """http(s) only; Lampac's own links go to the Lampac container directly; everything else must be public."""
    if not raw:
        raise web.HTTPBadRequest(text="src required")
    u = urllib.parse.urlsplit(raw.strip())
    if u.scheme not in ("http", "https") or not u.hostname or "@" in u.netloc:
        raise web.HTTPBadRequest(text="bad src")
    host = u.hostname.lower()
    hostport = host + (f":{u.port}" if u.port else "")
    own = request_host(req)
    if host in INTERNAL_HOSTS or hostport in INTERNAL_HOSTS or (own and own in (host, hostport)):
        base = urllib.parse.urlsplit(LAMPAC)
        u = u._replace(scheme=base.scheme, netloc=base.netloc)
        return urllib.parse.urlunsplit(u).replace("&preload", "&play")
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, u.port or (443 if u.scheme == "https" else 80),
                                                             type=socket.SOCK_STREAM)
    except OSError:
        raise web.HTTPBadGateway(text="src host does not resolve")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise web.HTTPForbidden(text="src must be a public address")
    return urllib.parse.urlunsplit(u)


def input_opts(src):
    opts = ["-protocol_whitelist", "http,https,tcp,tls,crypto", "-user_agent", USER_AGENT, "-rw_timeout", "30000000"]
    if not re.search(r"\.m3u8(\?|$)", urllib.parse.urlsplit(src).path + "?"):
        opts += ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_on_network_error", "1",
                 "-reconnect_delay_max", "4"]
    return opts


async def ffprobe(src):
    args = ["ffprobe", "-v", "error", *input_opts(src), "-show_format", "-show_streams", "-of", "json", src]
    proc = await asyncio.create_subprocess_exec(*args, stdout=asyncio.subprocess.PIPE,
                                                stderr=asyncio.subprocess.PIPE)
    try:
        out, err = await asyncio.wait_for(proc.communicate(), PROBE_TIMEOUT)
    except asyncio.TimeoutError:
        proc.kill()
        raise web.HTTPGatewayTimeout(text="source probe timed out")
    if proc.returncode != 0:
        msg = err.decode("utf-8", "replace").strip().splitlines()[-1:] or ["?"]
        log.warning("probe failed: %s", msg[0][:300])
        raise web.HTTPBadGateway(text="source is not readable: " + msg[0][:200])
    return json.loads(out or b"{}")


def _bps(s):
    for k in ("bit_rate",):
        if s.get(k):
            try:
                return int(s[k])
            except ValueError:
                pass
    tags = s.get("tags") or {}
    for k, v in tags.items():
        if k.upper().startswith("BPS") or k == "variant_bitrate":
            try:
                return int(v)
            except ValueError:
                pass
    return 0


def _ratio(v, default=1.0):
    try:
        a, b = str(v).split(":") if ":" in str(v) else str(v).split("/")
        a, b = float(a), float(b)
        return a / b if a > 0 and b > 0 else default
    except (ValueError, ZeroDivisionError):
        return default


def _even(x):
    return max(2, int(round(x / 2.0)) * 2)


def h264_level(w, h, fps):
    mbs = math.ceil(w / 16) * math.ceil(h / 16) * max(fps, 1)
    if mbs <= 40500:
        return "30", "avc1.64001e"
    if mbs <= 108000:
        return "31", "avc1.64001f"
    if mbs <= 245760:
        return "40", "avc1.640028"
    return "42", "avc1.64002a"


def build_meta(src, pr):
    fmt = pr.get("format") or {}
    streams = pr.get("streams") or []
    duration = 0.0
    try:
        duration = float(fmt.get("duration") or 0)
    except ValueError:
        pass
    if duration <= 0:
        for s in streams:
            try:
                duration = max(duration, float(s.get("duration") or 0))
            except ValueError:
                pass
    if duration <= 1:
        raise web.HTTPUnprocessableEntity(text="unknown duration (live stream?)")

    vids = [s for s in streams if s.get("codec_type") == "video"
            and not (s.get("disposition") or {}).get("attached_pic")
            and s.get("codec_name") not in ("mjpeg", "png", "bmp", "gif", "webp")
            and int(s.get("height") or 0) > 0 and int(s.get("width") or 0) > 0]
    if not vids:
        raise web.HTTPUnprocessableEntity(text="no video stream")
    v = max(vids, key=lambda s: (int(s.get("height") or 0), _bps(s)))
    sw, sh = int(v["width"]), int(v["height"])
    sar = _ratio(v.get("sample_aspect_ratio") or "1:1")
    dw = sw * sar  # display width
    fps = _ratio(v.get("avg_frame_rate") or "0/1", 0) or _ratio(v.get("r_frame_rate") or "0/1", 0)
    if fps > 120 or fps <= 0:
        fps = 25.0

    audios_all = [s for s in streams if s.get("codec_type") == "audio"]
    vkbps = _bps(v) // 1000
    if not vkbps and fmt.get("bit_rate") and len({s.get("index") for s in vids}) == 1:
        try:
            vkbps = max(0, int(fmt["bit_rate"]) - sum(_bps(a) or 192000 for a in audios_all)) // 1000
        except ValueError:
            vkbps = 0

    codec = v.get("codec_name") or "?"
    pix = v.get("pix_fmt") or ""
    # Dolby Vision: profile 5 has no HDR transfer in the VUI at all (IPTPQc2, the RPU carries the colours)
    dovi = next((int(sd.get("dv_profile") or 0) or -1 for sd in v.get("side_data_list") or []
                 if sd.get("side_data_type") == "DOVI configuration record"), 0)
    hdr = v.get("color_transfer") in ("smpte2084", "arib-std-b67") or bool(dovi)
    interlaced = (v.get("field_order") or "progressive") not in ("progressive", "unknown")

    video = []
    for q, bw, bh, kbps in LADDER:
        # fit the DISPLAY size into the box, scale the STORED size by that: an anamorphic source keeps its SAR
        # (setsar cannot touch VA-API frames)
        scale = min(bw / dw, bh / sh, 1.0)
        w, h = _even(sw * scale), _even(sh * scale)
        k = kbps
        if vkbps:
            # never more bits than the source spends on the same picture (sub-linear in pixels)
            k = min(k, max(250, int(vkbps * 0.85 * ((w * h) / float(sw * sh)) ** 0.7)))
        lvl, cstr = h264_level(w, h, fps)
        var = {"id": f"v{q}", "q": q, "w": w, "h": h, "kbps": k, "maxrate": int(k * 1.5), "level": lvl,
               "codecs": cstr}
        if video and (video[-1]["w"], video[-1]["h"]) == (w, h):
            video[-1] = var  # the source already fits this smaller box: name (and bitrate) it after the smaller one
        else:
            video.append(var)

    audio = []
    seen_a = set()
    # a track is named a<ord>, ord = its number among the source's audio streams: the same number the GStreamer
    # remux (/gst/ ...&audio=N) uses, so the player keeps the chosen voice-over when it switches between the two
    for ord_, s in enumerate(audios_all):
        tags = s.get("tags") or {}
        lang = (tags.get("language") or "").lower()
        title = (tags.get("title") or "").strip()
        ch = int(s.get("channels") or 2)
        key = (lang, title, ch, s.get("codec_name"))
        if key in seen_a:  # HLS sources repeat the same muxed track in every variant
            continue
        seen_a.add(key)
        if lang in ("", "und", "unk", "mis", "zxx"):
            code, lname = "", ""
        else:
            code, lname = LANGS.get(lang, (lang[:2] if len(lang) == 2 else "", lang.upper()))
        name = title or lname or f"Дорожка {len(audio) + 1}"
        if title and lname and lname.lower() not in title.lower():
            name = f"{lname} · {title}"
        if ch >= 6:
            name += f" ({ch - 1}.1)"
        name = name.replace('"', "'")
        base, k = name, 2
        while any(a["name"] == name for a in audio):  # NAME must be unique within the HLS group
            name, k = f"{base} #{k}", k + 1
        audio.append({"id": f"a{ord_}", "ord": ord_, "index": s["index"], "name": name,
                      "lang": code, "channels": ch, "codec": s.get("codec_name"),
                      "default": bool((s.get("disposition") or {}).get("default"))})
    if audio:
        rus = [a for a in audio if a["lang"] == "ru"]
        pick = next((a for a in rus if a["default"]), None) or (rus[0] if rus else None) \
            or next((a for a in audio if a["default"]), None) or audio[0]
        for a in audio:
            a["default"] = a is pick

    return {
        "ver": META_VERSION, "src": src, "created": time.time(), "duration": duration,
        "source": {"w": sw, "h": sh, "dw": int(round(dw)), "codec": codec, "pix": pix, "fps": round(fps, 3),
                   "kbps": vkbps, "hdr": hdr, "trc": v.get("color_transfer"), "dovi": dovi, "interlaced": interlaced, "index": v["index"],
                   "hwdec": codec in HW_DECODE and pix in HW_DECODE[codec]},
        "video": video, "audio": audio,
    }


# ---------------------------------------------------------------------------------------------- jobs

class Job:
    def __init__(self, sess, tid, start, proc, outdir):
        self.sess, self.tid, self.start, self.proc, self.outdir = sess, tid, start, proc, outdir
        self.video = tid.startswith("v")
        self.gpu = on_card()
        self.t0 = time.time()
        self.produced = start - 1
        self.stopped = False
        self.touched = mono()
        self.gen = next(_gen)
        self.rc = None
        self.started = mono()

    @property
    def alive(self):
        return self.rc is None

    def scan(self):
        """Advance over segments THIS run has finished (older files from earlier runs do not count)."""
        while True:
            try:
                st = os.stat(os.path.join(self.outdir, f"{self.produced + 1}.ts"))
            except FileNotFoundError:
                return
            if st.st_mtime < self.t0 - 0.5:
                return
            self.produced += 1

    def _sig(self, sig):
        try:
            os.kill(self.proc.pid, sig)
        except ProcessLookupError:
            pass

    def pause(self):
        if self.alive and not self.stopped:
            self._sig(signal.SIGSTOP)
            self.stopped = True

    def resume(self):
        if self.alive and self.stopped:
            self._sig(signal.SIGCONT)
            self.stopped = False

    def kill(self):
        if self.alive:
            self._sig(signal.SIGKILL)
        self.stopped = False

    async def watch(self):
        self.rc = await self.proc.wait()
        self.scan()
        lvl = logging.INFO if self.rc in (0, -9) else logging.WARNING
        log.log(lvl, "job %s/%s from %d ended rc=%s at %d (%.0fs)", self.sess.sid[:8], self.tid, self.start,
                self.rc, self.produced, mono() - self.started)
        if self.rc not in (0, -9):
            tail = []
            try:
                with open(os.path.join(self.outdir, "ffmpeg.log"), "rb") as f:
                    f.seek(max(0, os.path.getsize(f.name) - 800))
                    tail = f.read().decode("utf-8", "replace").strip().splitlines()[-4:]
                for line in tail:
                    log.warning("  ffmpeg: %s", line[:300])
            except OSError:
                pass
            if self.video and self.gpu and any(x in l for l in tail for x in GPU_ERRORS):
                gpu_lost()


# the last two: NVENC refuses one more session (a limit of consumer cards) or its driver is not in the container
GPU_ERRORS = ("VA display", "Device creation failed", "OpenEncodeSessionEx failed", "Cannot load lib")


def gpu_lost():
    """The GPU stopped opening (e.g. amdgpu runtime PM stuck in 'error'): encode on the CPU until it is back."""
    global GPU, NVENC
    if on_card():
        GPU = NVENC = False
        log.error("GPU: the card is gone, falling back to x264 on the CPU (rechecked every minute)")


def video_jobs_alive():
    return [j for s in sessions.values() for j in s.jobs.values() if j.video and j.alive]


class Session:
    def __init__(self, sid, meta):
        self.sid, self.meta = sid, meta
        self.dir = os.path.join(ROOT, sid)
        self.jobs = {}
        self.last_req = {}
        self.touched = mono()
        self.tracks = {t["id"]: t for t in meta["video"] + meta["audio"]}
        dur = meta["duration"]
        self.nseg = max(1, math.ceil(dur / SEG - 0.01))
        self.last_dur = dur - SEG * (self.nseg - 1)
        self._lock = asyncio.Lock()

    def touch(self):
        self.touched = mono()

    @property
    def tonemap(self):
        """An HDR or Dolby Vision source, and libplacebo works: tone-map it to SDR (see cmd)."""
        src = self.meta["source"]
        return PLACEBO and bool(src.get("hdr") or src.get("dovi"))

    def cpu_tonemap(self):
        """The same without a GPU, on the already scaled picture. HDR10 and HLG only: Dolby Vision profile 5 has
        neither transfer (its colours are in the RPU) and stays as it is. Mobius keeps everything up to SDR white
        as bright as it was; peak: 1000 nits."""
        trc = self.meta["source"].get("trc")
        if not TONEMAP or trc not in ("smpte2084", "arib-std-b67"):
            return ""
        return (f",zscale=tin={trc}:pin=bt2020:min=bt2020nc:rin=tv:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709"
                ",tonemap=mobius:desat=0:peak=10,zscale=t=bt709:m=bt709:r=tv")

    def seg_path(self, tid, n):
        return os.path.join(self.dir, tid, f"{n}.ts")

    # -- playlists
    def master(self, only=None, aud=None):
        """aud: the source audio stream number (as in /gst/ &audio=N) to make the default track."""
        m, sid = self.meta, self.sid
        out = ["#EXTM3U", "#EXT-X-VERSION:6", "#EXT-X-INDEPENDENT-SEGMENTS"]
        pick = next((a for a in m["audio"] if aud is not None and a.get("ord", int(a["id"][1:])) == aud), None)
        for a in m["audio"]:
            lang = f',LANGUAGE="{a["lang"]}"' if a["lang"] else ""
            default = a is pick if pick else a["default"]
            out.append(f'#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="{a["name"]}"{lang},'
                       f'DEFAULT={"YES" if default else "NO"},AUTOSELECT=YES,CHANNELS="2",'
                       f'URI="s/{sid}/{a["id"]}.m3u8"')
        vids = m["video"]
        if not GPU and CORES < 8 and self.cpu_tonemap():
            # 1080p of HDR in floats takes four cores just to keep up with the film
            vids = [v for v in vids if v["q"] <= 720] or vids[-1:]
        if only:
            le = [v for v in vids if v["q"] <= only]
            vids = [le[0] if le else vids[-1]]
        for v in vids:
            akb = AUDIO_KBPS if m["audio"] else 0
            codecs = v["codecs"] + (",mp4a.40.2" if m["audio"] else "")
            # no RESOLUTION on purpose: Lampa pins hls.js to the level matching its "default quality" setting
            # (levelDefault) and with it ABR would never switch; the quality menu comes from data.quality.
            attrs = (f'BANDWIDTH={(v["maxrate"] + akb) * 1000},AVERAGE-BANDWIDTH={(v["kbps"] + akb) * 1000},'
                     f'CODECS="{codecs}",FRAME-RATE={m["source"]["fps"]:.3f}')
            if m["audio"]:
                attrs += ',AUDIO="aud"'
            out += ["#EXT-X-STREAM-INF:" + attrs, f"s/{sid}/{v['id']}.m3u8"]
        return "\n".join(out) + "\n"

    def media(self, tid):
        out = ["#EXTM3U", "#EXT-X-VERSION:6", f"#EXT-X-TARGETDURATION:{SEG + 1}", "#EXT-X-MEDIA-SEQUENCE:0",
               "#EXT-X-PLAYLIST-TYPE:VOD", "#EXT-X-INDEPENDENT-SEGMENTS"]
        for i in range(self.nseg):
            d = SEG if i < self.nseg - 1 else self.last_dur
            out += [f"#EXTINF:{d:.3f},", f"{tid}/{i}.ts"]
        out.append("#EXT-X-ENDLIST")
        return "\n".join(out) + "\n"

    # -- encoding
    def cmd(self, tid, n, outdir):
        m, t = self.meta, self.tracks[tid]
        src = m["src"]
        start = n * SEG
        args = ["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "warning", "-nostats"]
        video = tid.startswith("v")
        if video and GPU:
            args += ["-init_hw_device", f"vaapi=va:{DEVICE}", "-filter_hw_device", "va"]
            if m["source"]["hwdec"]:
                args += ["-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi"]
        elif video and NVENC and m["source"]["hwdec"]:
            args += ["-hwaccel", "cuda"]  # frames come back to RAM: scaling and tone mapping are on the CPU
        args += input_opts(src)
        if start > 0:
            args += ["-ss", f"{start:.3f}"]
        args += ["-i", src]
        if video:
            w, h, k = t["w"], t["h"], t["kbps"]
            args += ["-map", f"0:{m['source']['index']}", "-an", "-sn", "-dn"]
            if GPU:
                vf = "format=nv12|p010le|vaapi,hwupload"
                if m["source"]["interlaced"]:
                    vf += ",deinterlace_vaapi"
                if self.tonemap:
                    # HDR10/HLG/Dolby Vision -> SDR BT.709 by libplacebo on Vulkan (RADV): tone mapping with
                    # per-scene peak detection, and the Dolby Vision RPU applied (profile 5 is green/purple
                    # without it). Mesa's scale_vaapi only clips: everything above ~150 nits went flat white.
                    # VA-API scales first and leaves the colours alone, so only the small picture crosses PCIe.
                    vf += (f",scale_vaapi=w={w}:h={h}:format=p010,hwdownload,format=p010le"
                           f",libplacebo=w={w}:h={h}:format=nv12:colorspace=bt709:color_primaries=bt709"
                           ":color_trc=bt709:range=tv:tonemapping=auto:peak_detect=true,hwupload")
                else:
                    # colour conversion inside scale_vaapi: -color_* output options would make ffmpeg insert a
                    # software scaler in front of the encoder, which cannot take VA-API frames
                    vf += (f",scale_vaapi=w={w}:h={h}:format=nv12:out_color_matrix=bt709"
                           ":out_color_primaries=bt709:out_color_transfer=bt709:out_range=tv")
                args += ["-vf", vf, "-c:v", "h264_vaapi", *LOW_POWER, "-profile:v", "high", "-level", t["level"],
                         "-rc_mode", "VBR", "-b:v", f"{k}k", "-maxrate", f"{t['maxrate']}k",
                         "-bufsize", f"{k * 2}k", "-bf", "0"]
            else:
                vf = ("yadif," if m["source"]["interlaced"] else "") + \
                     f"scale={w}:{h}:flags=bicubic{self.cpu_tonemap()},format=yuv420p"
                if NVENC:
                    args += ["-vf", vf, "-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-bf", "0",
                             "-forced-idr", "1", "-no-scenecut", "1"]
                else:
                    args += ["-vf", vf, "-c:v", "libx264", "-preset", "veryfast",
                             "-x264-params", "scenecut=0:open_gop=0", "-threads", str(CPU_THREADS)]
                args += ["-profile:v", "high", "-level", f"{int(t['level']) / 10:.1f}", "-b:v", f"{k}k",
                         "-maxrate", f"{t['maxrate']}k", "-bufsize", f"{k * 2}k",
                         "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
            args += ["-force_key_frames", f"expr:gte(t,n_forced*{SEG})"]
        else:
            args += ["-map", f"0:{t['index']}", "-vn", "-sn", "-dn", "-c:a", "aac", "-b:a", f"{AUDIO_KBPS}k",
                     "-ac", "2", "-ar", "48000"]
        args += ["-output_ts_offset", f"{start:.3f}", "-max_muxing_queue_size", "4096",
                 "-f", "hls", "-hls_time", str(SEG), "-hls_list_size", "0", "-hls_segment_type", "mpegts",
                 "-hls_flags", "temp_file+independent_segments", "-start_number", str(n),
                 "-hls_segment_filename", os.path.join(outdir, "%d.ts"), os.path.join(outdir, "ff.m3u8")]
        return args

    async def start_job(self, tid, n):
        old = self.jobs.pop(tid, None)
        if old:
            old.kill()
        if tid.startswith("v"):
            busy = video_jobs_alive()
            if len(busy) >= (MAX_VIDEO_JOBS if on_card() else MAX_CPU_JOBS):
                # first another quality of THIS video the player has just left (hls.js ABR switched level), then
                # an encoder nobody has asked anything for a while
                # (a request still waiting for a segment touches its job every 0.15 s)
                idle = sorted((j for j in busy if j.sess is self and mono() - j.touched > 1), key=lambda j: j.touched) \
                    or sorted((j for j in busy if mono() - j.touched > 15), key=lambda j: j.touched)
                if not idle:
                    return None
                log.info("job %s/%s stopped for %s/%s", idle[0].sess.sid[:8], idle[0].tid, self.sid[:8], tid)
                idle[0].kill()
        outdir = os.path.join(self.dir, tid)
        os.makedirs(outdir, exist_ok=True)
        for name in os.listdir(outdir):
            if name.endswith(".tmp"):
                try:
                    os.remove(os.path.join(outdir, name))
                except OSError:
                    pass
        logpath = os.path.join(outdir, "ffmpeg.log")
        try:
            if os.path.getsize(logpath) > 1 << 20:
                os.remove(logpath)
        except OSError:
            pass
        with open(logpath, "ab") as logf:
            logf.write(f"--- start {n} {time.strftime('%F %T')}\n".encode())
            logf.flush()
            proc = await asyncio.create_subprocess_exec(*self.cmd(tid, n, outdir), stdin=asyncio.subprocess.DEVNULL,
                                                        stdout=asyncio.subprocess.DEVNULL, stderr=logf)
        job = Job(self, tid, n, proc, outdir)
        self.jobs[tid] = job
        asyncio.create_task(job.watch())
        log.info("job %s/%s from %d (%s%s%s)", self.sid[:8], tid, n, "gpu" if (job.video and job.gpu) else "cpu",
                 "+hwdec" if job.video and job.gpu and self.meta["source"]["hwdec"] else "",
                 "+tonemap" if job.video and (self.tonemap if GPU else self.cpu_tonemap()) else "")
        return job

    async def produce(self, tid, n, gone=None):
        """Wait until segment n of track tid exists, starting/restarting its encoder as needed.

        gone() is true once the client dropped the request: a player that seeks or switches quality aborts the
        segments it no longer needs, and such a stale request must not restart the encoder at its old position
        (that killed the job serving the new position: ping-pong of restarts, "segment not produced")."""
        path = self.seg_path(tid, n)
        deadline = mono() + SEG_WAIT
        my_gen = None
        restarts = 0
        busy_until = mono() + BUSY_WAIT
        while mono() < deadline:
            if os.path.exists(path):
                return True
            if gone and gone():
                return False
            async with self._lock:
                job = self.jobs.get(tid)
                if job:
                    job.scan()
                usable = job and job.alive and job.start <= n <= job.produced + NEAR
                if usable and my_gen is None:
                    my_gen = job.gen  # this request rides on that run: if another run replaces it, step aside
                if not usable:
                    if my_gen is not None and job and job.gen != my_gen:
                        return False  # a newer request (seek) took this track over
                    if job and not job.alive and job.rc == 0 and n > job.produced and job.start <= n:
                        return False  # source ended before this segment
                    if restarts >= 2:
                        return False
                    job = await self.start_job(tid, n)
                    if job:
                        restarts += 1
                        my_gen = job.gen
                    elif mono() > busy_until:
                        log.warning("no free encoder for %s/%s", self.sid[:8], tid)
                        return False
                if job:  # else every encoder is busy: the quality the player has just left frees one in a second
                    job.touched = mono()
                    self.last_req[tid] = n
                    if job.stopped and job.produced - n <= RESUME:
                        job.resume()
            await asyncio.sleep(0.15)
        return os.path.exists(path)

    def close(self, keep_meta=True):
        for j in self.jobs.values():
            j.kill()
        self.jobs.clear()
        for name in os.listdir(self.dir) if os.path.isdir(self.dir) else []:
            p = os.path.join(self.dir, name)
            if os.path.isdir(p):
                shutil.rmtree(p, ignore_errors=True)
        if not keep_meta:
            shutil.rmtree(self.dir, ignore_errors=True)


def sid_of(src):
    return hashlib.sha1(src.encode()).hexdigest()[:20]


async def session_for_src(src):
    sid = sid_of(src)
    s = sessions.get(sid) or load_session(sid)
    if s:
        return s
    fut = _probing.get(sid)
    if fut is None:
        fut = asyncio.get_running_loop().create_future()
        _probing[sid] = fut

        async def run():
            try:
                t = mono()
                meta = build_meta(src, await ffprobe(src))
                os.makedirs(os.path.join(ROOT, sid), exist_ok=True)
                with open(os.path.join(ROOT, sid, "meta.json"), "w", encoding="utf-8") as f:
                    json.dump(meta, f, ensure_ascii=False)
                s = Session(sid, meta)
                sessions[sid] = s
                src_ = meta["source"]
                log.info("session %s: %dx%d %s %s %dk %.0fs, video %s, audio %d (probe %.1fs)", sid[:8], src_["w"],
                         src_["h"], src_["codec"],
                         f"DV{src_['dovi']}" if src_["dovi"] else ("HDR" if src_["hdr"] else "SDR"),
                         src_["kbps"], meta["duration"],
                         "/".join(f'{v["h"]}p@{v["kbps"]}k' for v in meta["video"]), len(meta["audio"]), mono() - t)
                fut.set_result(s)
            except BaseException as e:  # noqa: BLE001 - handed to every waiter
                fut.set_exception(e)
            finally:
                _probing.pop(sid, None)

        asyncio.create_task(run())
    return await asyncio.shield(fut)


def load_session(sid):
    if not re.fullmatch(r"[0-9a-f]{20}", sid):
        return None
    s = sessions.get(sid)
    if s:
        return s
    try:
        with open(os.path.join(ROOT, sid, "meta.json"), encoding="utf-8") as f:
            meta = json.load(f)
    except (OSError, ValueError):
        return None
    # v3 (before the a<ord> track ids) stays readable: torrents have no duplicate tracks, so a<N> was already
    # the stream number there, and players that were watching during an update keep their segments; v4 only lacks
    # source.dovi (a Dolby Vision profile 5 session from before keeps its untone-mapped picture until it expires)
    if meta.get("ver") not in (3, 4, META_VERSION):
        return None
    s = Session(sid, meta)
    sessions[sid] = s
    return s


# ---------------------------------------------------------------------------------------------- housekeeping

async def monitor():
    tick = 0
    while True:
        await asyncio.sleep(0.5)
        tick += 1
        try:
            for s in list(sessions.values()):
                # the player plays one quality at a time: when hls.js switched level, the encoder of the level it left
                # would keep encoding up to LOOKAHEAD segments for nothing (and hold a GPU/CPU slot for 3 minutes)
                # (the same for the voice-over: one audio track at a time)
                for kind in (True, False):
                    group = [j for j in s.jobs.values() if j.video is kind and j.alive]
                    if len(group) > 1:
                        newest = max(j.touched for j in group)
                        for j in group:
                            if newest - j.touched > LEVEL_LEFT and mono() - j.touched > LEVEL_LEFT:
                                log.info("job %s/%s: the player went on with another track, killed", s.sid[:8], j.tid)
                                j.kill()
                for tid, j in list(s.jobs.items()):
                    j.scan()
                    if j.alive:
                        last = s.last_req.get(tid, j.start)
                        ahead = j.produced - last
                        if not j.stopped and ahead >= LOOKAHEAD:
                            j.pause()
                        elif j.stopped and ahead <= RESUME:
                            j.resume()
                        if mono() - j.touched > JOB_IDLE:
                            log.info("job %s/%s idle, killed", s.sid[:8], tid)
                            j.kill()
                    elif mono() - j.touched > 60:
                        s.jobs.pop(tid, None)
                if tick % 20 == 0:
                    prune(s)
            if tick % 60 == 0:
                expire()
            if tick % 120 == 0 and not on_card() and not FORCE_CPU:
                await detect_gpu(quiet=True)
        except Exception:  # noqa: BLE001 - keep the loop alive
            log.exception("monitor")


def prune(s):
    for tid, last in s.last_req.items():
        d = os.path.join(s.dir, tid)
        job = s.jobs.get(tid)
        try:
            names = os.listdir(d)
        except OSError:
            continue
        for name in names:
            if not name.endswith(".ts"):
                continue
            try:
                i = int(name[:-3])
            except ValueError:
                continue
            ahead_ok = i <= last + LOOKAHEAD + NEAR or (job and job.alive and job.start <= i <= job.produced + 1)
            if i < last - KEEP_BEHIND or not ahead_ok:
                try:
                    os.remove(os.path.join(d, name))
                except OSError:
                    pass


def expire():
    now = mono()
    for sid, s in list(sessions.items()):
        idle = now - s.touched
        if idle > SEG_TTL and (s.jobs or s.last_req):
            log.info("session %s idle %.0fs: segments dropped", sid[:8], idle)
            s.close()
            s.last_req.clear()
            sessions.pop(sid, None)
    # whole sessions (meta too) after META_TTL, and the disk cap
    try:
        entries = []
        for name in os.listdir(ROOT):
            p = os.path.join(ROOT, name)
            if not os.path.isdir(p):
                continue
            try:
                mt = os.path.getmtime(os.path.join(p, "meta.json"))
            except OSError:
                mt = os.path.getmtime(p)
            s = sessions.get(name)
            last = time.time() - (now - s.touched) if s else mt
            if not s and time.time() - mt > META_TTL:
                shutil.rmtree(p, ignore_errors=True)
                continue
            entries.append((last, name, p))
        total = disk_usage_mb(ROOT)
        for last, name, p in sorted(entries):
            if total <= MAX_DISK_MB:
                break
            s = sessions.get(name)
            if s and now - s.touched < 60:
                continue
            freed = disk_usage_mb(p)
            if s:
                s.close()
                s.last_req.clear()
                sessions.pop(name, None)
            else:
                for sub in os.listdir(p):
                    if os.path.isdir(os.path.join(p, sub)):
                        shutil.rmtree(os.path.join(p, sub), ignore_errors=True)
            total -= freed
            log.info("disk cap: dropped segments of %s (%.0f MB)", name[:8], freed)
    except OSError:
        log.exception("expire")


def disk_usage_mb(path):
    total = 0
    for dirpath, _dirs, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(dirpath, f))
            except OSError:
                pass
    return total / 1048576


async def try_encoder(*args):
    """A second of video through ffmpeg: (it worked, what it said)."""
    proc = await asyncio.create_subprocess_exec("ffmpeg", "-hide_banner", "-loglevel", "error", *args, "-f", "null", "-",
                                                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
    try:
        _out, err = await asyncio.wait_for(proc.communicate(), 60)
    except asyncio.TimeoutError:
        proc.kill()
        return False, "timeout"
    return proc.returncode == 0, err.decode("utf-8", "replace").strip()[-300:]


async def detect_gpu(quiet=False):
    """The card is used only if it encodes with the same rate control as a real job (see Session.cmd)."""
    global GPU, NVENC, LOW_POWER
    vaapi, nvidia = os.path.exists(DEVICE), os.path.exists(NVIDIA)
    if FORCE_CPU or not (vaapi or nvidia):
        if not quiet:
            log.warning("GPU: %s", "disabled by ABR_FORCE_CPU" if FORCE_CPU else f"{DEVICE} not present, CPU (x264)")
        return
    picture = ["-f", "lavfi", "-i", "testsrc2=s=1280x720:r=25:d=1"]
    rate = ["-b:v", "1000k", "-maxrate", "1500k", "-bufsize", "2000k", "-bf", "0"]
    ok = False
    if vaapi:
        for low in ([], ["-low_power", "1"]):
            ok, err = await try_encoder("-init_hw_device", f"vaapi=va:{DEVICE}", "-filter_hw_device", "va", *picture,
                                        "-vf", "format=nv12,hwupload,scale_vaapi=w=640:h=360",
                                        "-c:v", "h264_vaapi", *low, "-rc_mode", "VBR", *rate)
            if ok:
                LOW_POWER = low
                break
        if ok and not GPU:
            log.info("GPU: VA-API h264 encode OK on %s%s", DEVICE, " (low power)" if LOW_POWER else "")
        elif not ok and not quiet:
            log.warning("GPU: VA-API test failed: %s", err)
    GPU = ok
    if not GPU and nvidia:
        NVENC, err = await try_encoder(*picture, "-pix_fmt", "yuv420p", "-c:v", "h264_nvenc", "-preset", "p4",
                                       "-rc", "vbr", *rate)
        if NVENC:
            log.info("GPU: NVENC h264 encode OK")
        elif not quiet:
            log.warning("GPU: NVENC test failed: %s", err)
    if not on_card() and not quiet:
        log.warning("GPU: does not work, CPU (x264)")
    if GPU and TONEMAP and not PLACEBO:
        await detect_placebo()


async def detect_placebo():
    """libplacebo needs a Vulkan driver (Mesa RADV); without it HDR goes through scale_vaapi (clipped)."""
    global PLACEBO
    proc = await asyncio.create_subprocess_exec(
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25:d=0.4",
        "-vf", "format=p010le,libplacebo=w=320:h=180:format=nv12:colorspace=bt709:color_primaries=bt709"
               ":color_trc=bt709:range=tv:tonemapping=auto", "-f", "null", "-",
        stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
    try:
        _out, err = await asyncio.wait_for(proc.communicate(), 30)
    except asyncio.TimeoutError:
        proc.kill()
        err = b"timeout"
    PLACEBO = proc.returncode == 0
    if PLACEBO:
        log.info("HDR: libplacebo tone mapping OK (Vulkan), HDR10/HLG/Dolby Vision -> SDR on the GPU")
    else:
        log.warning("HDR: libplacebo test failed, HDR is only clipped by scale_vaapi: %s",
                    err.decode("utf-8", "replace").strip()[-300:])


# ---------------------------------------------------------------------------------------------- http

@web.middleware
async def cors_mw(request, handler):
    if request.method == "OPTIONS":
        return web.Response(status=204, headers=CORS)
    try:
        resp = await handler(request)
    except web.HTTPException as e:
        e.headers.update(CORS)
        raise
    if not resp.prepared:
        resp.headers.update(CORS)
    return resp


def m3u8(text):
    return web.Response(text=text, content_type="application/vnd.apple.mpegurl",
                        headers={"Cache-Control": "no-cache"})


async def h_master(req):
    src = await normalize_src(req.query.get("src", ""), req)
    s = await session_for_src(src)
    s.touch()
    only = req.query.get("only", "")
    aud = req.query.get("a", "")
    return m3u8(s.master(int(only) if only.isdigit() else None, int(aud) if aud.isdigit() else None))


async def h_media(req):
    s = load_session(req.match_info["sid"])
    tid = req.match_info["tid"]
    if not s or tid not in s.tracks:
        raise web.HTTPNotFound(text="no such session/track")
    s.touch()
    return m3u8(s.media(tid))


async def h_segment(req):
    s = load_session(req.match_info["sid"])
    tid = req.match_info["tid"]
    n = int(req.match_info["n"])
    if not s or tid not in s.tracks or not 0 <= n < s.nseg:
        raise web.HTTPNotFound(text="no such segment")
    s.touch()
    path = s.seg_path(tid, n)
    headers = {"Content-Type": "video/mp2t", "Cache-Control": "private, max-age=600", **CORS}
    if os.path.exists(path):
        s.last_req[tid] = n
        j = s.jobs.get(tid)
        if j:
            j.touched = mono()
        try:
            return web.FileResponse(path, headers=headers)
        except FileNotFoundError:
            pass
    # headers go out at once: hls.js / Lampa time out a request with no first byte, not a slow one
    resp = web.StreamResponse(headers=headers)
    await resp.prepare(req)

    def gone():
        t = req.transport
        return t is None or t.is_closing()

    ok = await s.produce(tid, n, gone)
    if not ok:
        if gone():
            return resp  # the player dropped it (seek / quality switch): nothing to report
        log.warning("segment %s/%s/%d not produced", s.sid[:8], tid, n)
        if req.transport:
            req.transport.abort()  # a network error makes hls.js retry; an empty 200 would be a parse error
        return resp
    try:
        with open(path, "rb") as f:
            data = f.read()
        await resp.write(data)
        await resp.write_eof()
    except (ConnectionError, OSError):
        pass
    return resp


async def h_info(req):
    src = await normalize_src(req.query.get("src", ""), req)
    s = await session_for_src(src)
    m = s.meta
    return web.json_response({"sid": s.sid, "duration": m["duration"], "source": m["source"], "video": m["video"],
                              "audio": m["audio"], "gpu": on_card()}, headers={"Cache-Control": "no-cache"})


async def h_status(_req):
    out = {"gpu": on_card(), "tonemap": PLACEBO, "device": "nvidia" if NVENC else DEVICE, "video_jobs": len(video_jobs_alive()),
           "max_video_jobs": MAX_VIDEO_JOBS if on_card() else MAX_CPU_JOBS,
           "disk_mb": round(disk_usage_mb(ROOT)), "sessions": []}
    for s in sessions.values():
        src = s.meta["source"]
        out["sessions"].append({
            "sid": s.sid[:8], "idle": round(mono() - s.touched), "source": f'{src["w"]}x{src["h"]} {src["codec"]}',
            "jobs": [{"track": t, "start": j.start, "at": j.produced, "player": s.last_req.get(t),
                      "state": "run" if j.alive and not j.stopped else ("paused" if j.alive else f"exit {j.rc}")}
                     for t, j in s.jobs.items()]})
    return web.json_response(out, headers={"Cache-Control": "no-cache"})


async def h_js(req):
    try:
        with open(CLIENT_JS, encoding="utf-8") as f:
            js = f.read()
    except OSError:
        raise web.HTTPNotFound()
    proto = req.headers.get("X-Forwarded-Proto") or req.scheme
    host = req.headers.get("X-Forwarded-Host") or req.host
    js = js.replace("{abr_base}", f"{proto}://{host}/abr/")
    return web.Response(text=js, content_type="application/javascript",
                        headers={"Cache-Control": "no-cache"})


async def h_health(_req):
    return web.Response(text="ok gpu" if on_card() else "ok cpu")


async def on_startup(app):
    os.makedirs(ROOT, exist_ok=True)
    # segments from a previous run are not trusted (their encoder is gone); playlists (meta) survive
    for name in os.listdir(ROOT):
        p = os.path.join(ROOT, name)
        if os.path.isdir(p):
            for sub in os.listdir(p):
                if os.path.isdir(os.path.join(p, sub)):
                    shutil.rmtree(os.path.join(p, sub), ignore_errors=True)
    await detect_gpu()
    app["monitor"] = asyncio.create_task(monitor())


async def on_cleanup(app):
    app["monitor"].cancel()
    for s in sessions.values():
        for j in s.jobs.values():
            j.kill()


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    app = web.Application(middlewares=[cors_mw])
    app.router.add_get("/abr/master.m3u8", h_master)
    app.router.add_get(r"/abr/s/{sid:[0-9a-f]{20}}/{tid:[va][0-9]+}.m3u8", h_media)
    app.router.add_get(r"/abr/s/{sid:[0-9a-f]{20}}/{tid:[va][0-9]+}/{n:[0-9]+}.ts", h_segment)
    app.router.add_get("/abr/info", h_info)
    app.router.add_get("/abr/status", h_status)
    app.router.add_get("/abr/abr.js", h_js)
    app.router.add_get("/abr/health", h_health)
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)
    web.run_app(app, port=PORT, access_log=None, handler_cancellation=False)


if __name__ == "__main__":
    main()
