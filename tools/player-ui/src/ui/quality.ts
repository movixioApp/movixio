// The quality list in the reference style: "Авто 1080p", "Оригинал", "1080p FullHD", "720p"... Lampa and abr.js
// name the entries "⚡ Авто", "⚡ 1080p", "Оригинал 1080p" with notes like "сжатие": the glyphs and notes go, the
// server-compressed copies get a section of their own so they don't look like the source's own 1080p.

import { T } from '../i18n';
import type { Menu, MenuItem } from '../lampa/bridge';

declare const Lampa: any;

// abr.js names its entries in the viewer's language, with the words this file has for them
// \b is ASCII-only in JS: it never matches after a Cyrillic word
const AUTO = /^(авто|auto)(?![a-zа-яё])/i;
const isAuto = (s: string) => AUTO.test(s) || s === T('Авто');
const isOriginal = (s: string) => /^оригинал/i.test(s) || s.indexOf(T('Оригинал')) === 0;
/** What an entry says of itself; abr's «сжатие» is said by the section instead. */
const noteOf = (it: MenuItem) => [sourceOf(it), /сжатие/i.test(it.note) || it.note === T('сжатие') ? '' : it.note].filter(Boolean).join(' · ');
/** An online source by its name; '' for everything else. */
const sourceOf = (it: MenuItem): string => (it.raw && it.raw.instance && it.raw.instance.mx_source) || '';

/** «1440p, 1080p, 720p» under a source with several pictures. */
function smaller(it: MenuItem): string {
  const list: number[] = (it.raw && it.raw.instance && it.raw.instance.mx_sizes) || [];
  return list.length > 1 ? list.slice(1).filter((p) => p >= 360).slice(0, 5).map((p) => p + 'p').join(', ') || list[1] + 'p' : '';
}

/** A picture in a source's own list. */
export function pictureLabel(it: MenuItem): { title: string; note: string } {
  const r = row(it).row;
  return { title: r.title, note: r.note };
}

const GLYPHS = /^[\s☀-➿️‍]+|^[\uD83C-\uDBFF][\uDC00-\uDFFF]\s*/;

export interface QualityRow {
  item: MenuItem;
  title: string;
  note: string;
  /** The smaller pictures of an online source: a press opens the list of all of them. */
  more?: string;
}

export interface QualityView {
  /** The online source that plays, by its name: `top` is its own qualities then, the releases stand by themselves. */
  own: string;
  top: QualityRow[];
  releases: QualityRow[];
  /** The server's online sources next to what plays (Modules/AutoSearch). */
  online: QualityRow[];
  compressed: QualityRow[];
}

/** 1920×800 is a 1080p film in a wide frame: the class comes from the larger of height and width·9/16. */
export function resolutionLabel(width: number, height: number): string {
  const h = Math.max(height || 0, Math.round(((width || 0) * 9) / 16));
  if (!h) return '';
  if (h >= 2000) return '2160p';
  if (h >= 1300) return '1440p';
  if (h >= 1000) return '1080p';
  if (h >= 650) return '720p';
  if (h >= 540) return '576p';
  if (h >= 420) return '480p';
  if (h >= 300) return '360p';
  return '240p';
}

function playing(): string {
  try {
    const v = Lampa.PlayerVideo.video();
    return v ? resolutionLabel(v.videoWidth, v.videoHeight) : '';
  } catch (e) {
    return '';
  }
}

function badge(p: number): string {
  if (p >= 2000) return '4K';
  if (p >= 1300) return '2K';
  if (p >= 1000) return 'FullHD';
  return '';
}

/** The picture's range as the source names it («2160p HDR», «2160p Dolby Vision» from «Автопоиск»): it stays next to
 *  the class («4K HDR»), the title keeps only the resolution. */
function range(title: string): string {
  if (/dolby\s*vision|(^|[^a-z])dv([^a-z]|$)/i.test(title)) return 'DV';
  if (/hdr10(\+|plus)/i.test(title)) return 'HDR10+';
  if (/hdr/i.test(title)) return 'HDR';
  return '';
}

function clean(s: string) {
  let out = s;
  for (let i = 0; i < 3 && GLYPHS.test(out); i++) out = out.replace(GLYPHS, '');
  return out.trim();
}

function row(it: MenuItem): { row: QualityRow; kind: 'auto' | 'source' | 'compressed' } {
  const raw = it.title.trim();
  const compressed = /^[☀-➿]/.test(raw) && !isAuto(clean(raw));
  const title = clean(raw);
  if (isAuto(title)) {
    return { kind: 'auto', row: { item: it, title: T('Авто'), note: it.selected ? playing() : '' } };
  }
  const m = /(\d{3,4})\s*[pрi]?\b/i.exec(title);
  const res = m ? parseInt(m[1], 10) : 0;
  if (isOriginal(title) && !res) {
    return { kind: 'source', row: { item: it, title: T('Оригинал'), note: it.selected ? playing() : '' } };
  }
  if (res) {
    const own = noteOf(it); // the source's own label (an HDR mark and the like) stays
    const hdr = range(title);
    const cls = [badge(res), hdr && own.toLowerCase().indexOf(hdr.toLowerCase()) < 0 ? hdr : ''].filter(Boolean).join(' ');
    return {
      kind: compressed ? 'compressed' : 'source',
      row: { item: it, title: res + 'p', note: [cls, own].filter(Boolean).join(' · ') },
    };
  }
  const own = noteOf(it);
  return { kind: compressed ? 'compressed' : 'source', row: { item: it, title, note: own.indexOf(title + ' · ') === 0 ? own.slice(title.length + 3) : own === title ? '' : own } };
}

export function qualityView(menu: Menu): QualityView {
  const auto: QualityRow[] = [];
  const source: QualityRow[] = [];
  const online: QualityRow[] = [];
  const compressed: QualityRow[] = [];
  const releases: QualityRow[] = [];
  const of = (it: MenuItem) => (it.raw && it.raw.instance) || {};
  const ours = menu.items.find((it) => sourceOf(it) && !of(it).mx_other);
  const own = ours ? sourceOf(ours) : '';
  menu.items.forEach((it) => {
    if (it.separator) return;
    const r = row(it);
    if (own && (of(it).mx_hash || of(it).mx_all)) { releases.push(r.row); return; }
    // under the source's name a row says the picture alone
    if (own && sourceOf(it) === own && !of(it).mx_other) r.row.note = r.kind === 'auto' ? r.row.note : badge(parseInt(r.row.title, 10) || 0);
    if (it.raw && it.raw.instance && it.raw.instance.mx_other) online.push({ ...r.row, more: smaller(it) });
    else (r.kind === 'auto' ? auto : r.kind === 'source' ? source : compressed).push(r.row);
  });
  // without a source list of its own the compressed copies are the list: no section needed
  if (!source.length) return { own, top: [...auto, ...compressed], releases, online, compressed: [] };
  return { own, top: [...auto, ...source], releases, online, compressed };
}

/** "Авто (1080p)" / "Оригинал" / "720p" for the settings row. */
export function qualityValue(menu: Menu | null, fallback: string): string {
  if (menu) {
    const v = qualityView(menu);
    const sel = [...v.top, ...v.compressed].find((r) => r.item.selected);
    if (sel) return sel.title + (sel.note && /^\d/.test(sel.note) ? ' (' + sel.note + ')' : '');
  }
  return !fallback || /^auto$/i.test(fallback) ? T('Авто') : clean(fallback);
}
