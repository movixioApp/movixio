// The viewer's language: tools/i18n/i18n.js, where the Russian text itself is the key. Our own page has it before any
// plugin; on somebody else's Lampa it comes with this one, and its tables from the server this plugin came from.

import '../../i18n/i18n.js';
import { AT_HOME, LANG } from './home';

type Vars = Record<string, string | number>;

interface I18n {
  T(text: string, vars?: Vars): string;
  Tn(n: number, forms: string, vars?: Vars): string;
  N(text: string): string;
  num(value: number, digits?: number): string;
  day(date: Date, how?: { year?: number; week?: number }): string;
  intl(): string[];
  base(url: string): void;
  want(): void;
}

const own = (window as unknown as { MxT: I18n }).MxT;

if (!AT_HOME && LANG) {
  own.base(LANG);
  own.want();
}

export const T = own.T;
export const Tn = own.Tn;
export const N = own.N;
export const num = own.num;
export const day = own.day;
export const intl = own.intl;

const LANGS: Record<string, string> = { ru: N('Русский'), rus: N('Русский'), uk: N('Украинский'), ukr: N('Украинский'), en: N('Английский'), eng: N('Английский') };

/** A sound track's language code («RU», «eng») as a word; a code nobody knows stays a code. */
export function langName(code: string): string {
  const c = String(code || '').toLowerCase();
  if (LANGS[c]) return T(LANGS[c]);
  try {
    const name: string = new (Intl as any).DisplayNames(intl(), { type: 'language' }).of(c);
    if (name && name.toLowerCase() !== c) return name.charAt(0).toUpperCase() + name.slice(1);
  } catch (e) { /* an old browser, or not a code */ }
  return c.toUpperCase();
}

export const EPISODES = N('{n} серия|{n} серии|{n} серий');

/** «1 сезон, 2 серия», or the half that is known; «1 сезон, 3–4 серии» of a file with several episodes (to: its last). */
export function placeText(season: number, episode: number, to = 0): string {
  if (episode && to > episode) return T(season ? '{s} сезон, {a}–{b} серии' : '{a}–{b} серии', { s: season, a: episode, b: to });
  if (season && episode) return T('{s} сезон, {e} серия', { s: season, e: episode });
  return season ? T('{n} сезон', { n: season }) : episode ? T('{e} серия', { e: episode }) : '';
}
