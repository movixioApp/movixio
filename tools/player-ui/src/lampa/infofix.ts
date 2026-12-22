// Lampa's «Информация о воспроизведении» (app.min.js PlaybackInfo) and its speed line were written for TorrServer's
// own GStreamer: the tracks from {ts}/gst/<hash>/probe, the speed from the stream address with &stat. Here the remux
// is Lampac's /gst/ module, so the probe 404s («нет ffprobe или gstreamer») and the speed poll asks the HLS playlist
// for JSON (always 0). Their requests are answered from what this server has: the tracks from Lampac's /gst/probe
// in TorrServer's shape, the speed from TorrServer's status of the file.

import { gstStartSource, probeUrl, sourceOf, toPlay, toStat } from './source';

declare const Lampa: any;
declare const $: any;

const W = window as any;

const PROBE = /^(.*?)\/gst\/([0-9a-f]{40})\/probe\?index=(\d+)/i;
const GST_HLS = /\/gst\/(start\.m3u8|\d+\/master\.m3u8)/;

/** TorrServer-gst names of the subtitle formats GStreamer reports (Lampa prints the part after "text/"). */
const SUBS: Record<string, string> = {
  'text/x-raw': 'text/srt',
  'application/x-ass': 'text/ass',
  'application/x-ssa': 'text/ssa',
  'subpicture/x-pgs': 'text/pgs',
  'subpicture/x-dvd': 'text/vobsub',
  'subpicture/x-dvb': 'text/dvb',
};

function transfer(t: any): string {
  const s = String(t.transfer || '') + ' ' + String(t.colorimetry || '');
  if (t.videoTransfer === 2 || /pq|2084/i.test(s)) return 'smpte2084';
  if (t.videoTransfer === 3 || /hlg|b67/i.test(s)) return 'arib-std-b67';
  return '';
}

/** Lampa reads MPEG audio's kind from the caps' mpegversion. */
function audioCaps(t: any): string {
  const codec = String(t.codec || '');
  if (t.capsName !== 'audio/mpeg') return codec;
  if (/aac/i.test(codec)) return 'audio/mpeg, mpegversion=(int)4';
  if (/mp3|layer 3/i.test(codec)) return 'audio/mpeg, mpegversion=(int)1';
  return codec;
}

/** Lampac's ProbeInfo (camelCase) -> what TorrServer's /gst/<hash>/probe answers. */
export function toTorrServerProbe(p: any): any {
  if (!p || !Array.isArray(p.tracks)) return {};
  return {
    Container: p.containerName || '',
    DurationNS: p.durationNs || 0,
    FileSize: 0,
    Tracks: p.tracks.map((t: any) => {
      const sub = t.type === 'subtitle';
      return {
        Type: t.type || '',
        Language: t.language || '',
        Title: t.title || '',
        Width: t.width || 0,
        Height: t.height || 0,
        Channels: t.channels || 0,
        Rate: t.rate || 0,
        FrameRateNum: t.frameRateNum || 0,
        FrameRateDen: t.frameRateDen || 0,
        BitDepth: t.bitDepth || 0,
        CapsName: sub ? SUBS[t.capsName] || t.capsName || '' : t.capsName || '',
        Codec: t.type === 'audio' ? audioCaps(t) : t.codec || '',
        IsDolbyVision: !!t.isDolbyVision,
        DolbyVisionProfile: t.dolbyVisionProfile || 0,
        VideoTransfer: transfer(t),
      };
    }),
  };
}

function playdata(): any {
  try { return Lampa.Player.playdata() || null; } catch (e) { return null; }
}

/** The file the panel asks about: the playing one when it matches, else TorrServer's stream of hash + index. */
function rawFor(base: string, hash: string, index: number): string {
  const src = sourceOf(playdata());
  if (src.raw && src.hash === hash && src.index === index) return src.raw;
  return base + '/stream/x?link=' + hash + '&index=' + index + '&play';
}

function wantsJson(o: any): boolean {
  return o.dataType === 'json' || (Array.isArray(o.dataTypes) && o.dataTypes.indexOf('json') >= 0);
}

/** The panel is open (Lampa's audio-track module asks the same probe at the start of a play: that one stays as is). */
function panelOpen(): boolean {
  return !!document.querySelector('.playback-info--visible');
}

function fixProbe(o: any, m: RegExpExecArray) {
  o.url = probeUrl(rawFor(m[1], m[2].toLowerCase(), +m[3]));
  o.crossDomain = false;
  o.dataFilter = (text: string) => {
    try { return JSON.stringify(toTorrServerProbe(JSON.parse(text))); } catch (e) { return text; }
  };
}

function fixSpeed(o: any, url: string) {
  let raw = gstStartSource(url);
  if (!raw) {
    const src = sourceOf(playdata());
    raw = src.raw;
  }
  if (raw) o.url = toStat(toPlay(raw));
}

export function initInfoFix() {
  if (W.lampac_infofix || typeof $ === 'undefined' || !$.ajaxPrefilter) return;
  W.lampac_infofix = true;
  $.ajaxPrefilter((o: any) => {
    try {
      const url = String(o.url || '');
      if (url.indexOf('/gst/') < 0) return;
      const m = PROBE.exec(url);
      if (m) {
        if (panelOpen()) fixProbe(o, m);
        return;
      }
      if (GST_HLS.test(url) && wantsJson(o)) fixSpeed(o, url);
    } catch (e) { /* the request goes as it was */ }
  });
}
