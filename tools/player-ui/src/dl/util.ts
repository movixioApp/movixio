import type { DlItem, Quality } from './native';

declare const Lampa: any;

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

export function episodesText(n: number): string {
  return n + ' ' + plural(n, 'серия', 'серии', 'серий');
}

/** 1,4 ГБ / 591 МБ, with a no-break space so the unit does not wrap off its number. */
export function bytes(b: number): string {
  if (!b || b < 0) return '0\u00a0МБ';
  if (b >= 1073741824) return (b / 1073741824).toFixed(b >= 10737418240 ? 0 : 1).replace('.', ',') + '\u00a0ГБ';
  if (b >= 1048576) return Math.max(1, Math.round(b / 1048576)) + '\u00a0МБ';
  return Math.max(1, Math.round(b / 1024)) + '\u00a0КБ';
}

export function speed(bps: number): string {
  if (!bps) return '';
  if (bps >= 1048576) return (bps / 1048576).toFixed(1).replace('.', ',') + ' МБ/с';
  return Math.round(bps / 1024) + ' КБ/с';
}

export function minutes(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 1) return 'меньше минуты';
  if (m < 60) return m + ' мин';
  const h = Math.floor(m / 60);
  return h + ' ч ' + (m % 60) + ' мин';
}

export const QUALITY: Record<Quality, { title: string; note: string; kbps: number; height: number }> = {
  src: { title: 'Исходное', note: 'как в источнике', kbps: 0, height: 0 },
  max: { title: 'Максимальное', note: 'до 1080p', kbps: 6200, height: 1080 },
  opt: { title: 'Оптимальное', note: '720p', kbps: 2330, height: 720 },
  min: { title: 'Минимальное', note: '480p', kbps: 1000, height: 480 },
};

/** The height a preset gives from a source whose best is srcMax (0: not known). */
export function presetHeight(q: Quality, srcMax = 0): number {
  if (q === 'src') return srcMax;
  return srcMax > 0 ? Math.min(QUALITY[q].height, srcMax) : QUALITY[q].height;
}

/** 2160 → 4K, 1440 → 2K, 1080 → 1080p. */
export function heightName(h: number): string {
  return h >= 2160 ? '4K' : h >= 1440 ? '2K' : h + 'p';
}

export function qualityNote(q: Quality, srcMax = 0): string {
  if (q === 'src') return srcMax > 0 ? heightName(srcMax) + ', ' + QUALITY.src.note : QUALITY.src.note;
  return q === 'max' && !(srcMax > 0 && srcMax < 1080) ? QUALITY.max.note : presetHeight(q, srcMax) + 'p';
}

/** Expected size of `sec` seconds in a preset (video + audio, a smaller source caps it). size: what the source files
 *  weigh, when known ("Исходное" of a torrent is about that). */
export function estimate(q: Quality, sec: number, srcMax = 0, size = 0): number {
  if (q === 'src' && size > 0) return size;
  const h = q === 'src' ? srcMax || 1080 : presetHeight(q, srcMax);
  const kbps = h >= 2160 ? 16000 : h >= 1440 ? 9000 : h >= 1080 ? QUALITY.max.kbps : h >= 720 ? QUALITY.opt.kbps
    : h >= 480 ? QUALITY.min.kbps : 700;
  return (kbps * 1000 / 8) * sec;
}

/** 1080 from '1080p' / '1080p Ultra' / '4K' (0: not a height). */
export function heightOf(label: string): number {
  const s = String(label || '').toLowerCase();
  if (/\b(4k|uhd)\b/.test(s)) return 2160;
  if (/\b2k\b/.test(s)) return 1440;
  const m = /(\d{3,4})\s*p/.exec(s) || /^(\d{3,4})$/.exec(s.trim());
  return m ? +m[1] : 0;
}

/** tv:1399 / movie:550 — the group of a card. */
export function groupOf(card: any): string {
  const tv = !!(card && (card.name || card.original_name || card.number_of_seasons || card.first_air_date));
  return (tv ? 'tv:' : 'movie:') + (card && card.id);
}

export function keyOf(card: any, season?: number, episode?: number): string {
  const g = groupOf(card);
  return season && episode ? g + ':s' + season + 'e' + episode : g;
}

export function titleOf(card: any): string {
  return (card && (card.title || card.name || card.original_title || card.original_name)) || '';
}

/** The same hash the online plugin keeps the watched position under (hash_timeline). */
export function timelineHash(card: any, season?: number, episode?: number): string {
  const orig = (card && (card.original_title || card.original_name)) || '';
  try {
    return season
      ? String(Lampa.Utils.hash([season, season > 10 ? ':' : '', episode, orig].join('')))
      : String(Lampa.Utils.hash(orig));
  } catch (e) {
    return '';
  }
}

export function tmdbImage(path: string | undefined, size: string): string {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  try {
    return Lampa.TMDB.image('t/p/' + size + path);
  } catch (e) {
    return '';
  }
}

export function yearOf(card: any): string {
  const d = (card && (card.release_date || card.first_air_date)) || '';
  return d ? String(d).slice(0, 4) : '';
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** 2011-04-17 → 17 апреля 2011 */
export function dateText(d?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  if (!m) return d || '';
  const month = MONTHS[+m[2] - 1];
  return month ? +m[3] + '\u00a0' + month + ' ' + m[1] : d || '';
}

/** A card trimmed to what the downloads screen shows offline. */
export function trimCard(card: any): any {
  const keep = ['id', 'title', 'name', 'original_title', 'original_name', 'overview', 'release_date', 'first_air_date',
    'vote_average', 'runtime', 'number_of_seasons', 'poster_path', 'backdrop_path', 'genres', 'production_countries',
    'origin_country', 'source', 'method', 'imdb_id', 'kinopoisk_id', 'age_rating', 'episode_run_time'];
  const out: any = {};
  keep.forEach((k) => { if (card && card[k] !== undefined) out[k] = card[k]; });
  if (Array.isArray(out.genres)) out.genres = out.genres.slice(0, 4).map((g: any) => ({ id: g.id, name: g.name }));
  if (Array.isArray(out.production_countries)) {
    out.production_countries = out.production_countries.slice(0, 3).map((c: any) => ({ name: c.name, iso_3166_1: c.iso_3166_1 }));
  }
  return out;
}

export function noty(text: string) {
  try { Lampa.Noty.show(text); } catch (e) { /* no Lampa UI */ }
}

/** Downloads are for accounts: say so and open the login (users.js puts it on its header icon). */
export function askLogin() {
  noty('Скачивать можно после входа в аккаунт');
  try {
    const icon = Lampa.Head.render().find('.open--localaccount');
    if (icon.length) setTimeout(() => icon.trigger('hover:enter'), 300);
  } catch (e) { /* no login plugin: the notice says what to do */ }
}

let appTv: boolean | null = null;

/** A TV: Lampa says so, or the Movixio app does (a box whose WebView passes for a phone: a touchscreen, a phone's agent). */
export function isTv(): boolean {
  try { if (Lampa.Platform.tv()) return true; } catch (e) { /* no Lampa yet */ }
  if (appTv === null) {
    try {
      const n = (window as any).MovixioNative;
      appTv = !!(n && typeof n.info === 'function' && JSON.parse(n.info() || '{}').tv === true);
    } catch (e) { appTv = false; }
  }
  return appTv;
}

export function stateText(it: DlItem): string {
  switch (it.state) {
    case 'done': return 'Скачано' + (it.size ? ' · ' + bytes(it.size) : '');
    case 'downloading': return 'Скачивается ' + Math.round((it.progress || 0) * 100) + '%' + (it.total ? ' из ' + bytes(it.total)
      : it.server && it.server.state === 'processing' && it.server.progress ? ' · сервер ' + Math.round(it.server.progress * 100) + '%' : '');
    case 'server': return 'Готовится на сервере' + (it.server && it.server.progress ? ' ' + Math.round(it.server.progress * 100) + '%' : '');
    case 'queued': return 'В очереди';
    case 'wifi': return 'Ждёт Wi‑Fi';
    case 'paused': return 'Пауза · ' + Math.round((it.progress || 0) * 100) + '%';
    case 'space': return 'Не хватает места ' + onDevice();
    case 'error': return 'Ошибка' + (it.error ? ': ' + it.error : '');
    default: return '';
  }
}

/** "с телефона" on a phone, "с устройства" on a TV box. */
export function fromDevice(): string {
  return isTv() ? 'с устройства' : 'с телефона';
}

export function onDevice(): string {
  return isTv() ? 'на устройстве' : 'на телефоне';
}

/** A voice name worth showing ("Неизвестно" from a source is not). */
export function voiceName(v?: string): string {
  const s = String(v || '').trim();
  return /^(неизвестн|unknown|default|по умолчанию)/i.test(s) ? '' : s;
}
