const whole = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const tenth = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const regions = new Intl.DisplayNames(['ru'], { type: 'region' });

export const num = (n: number) => whole.format(n);
export const dec = (n: number) => tenth.format(n);
export const percent = (n: number) => `${n < 10 ? dec(n) : num(n)} %`;

/** plural(3, 'посетитель', 'посетителя', 'посетителей') → «посетителя» */
export function plural(n: number, one: string, few: string, many: string) {
  const d = Math.abs(n) % 100, u = d % 10;
  return d > 10 && d < 20 ? many : u === 1 ? one : u > 1 && u < 5 ? few : many;
}
export const count = (n: number, one: string, few: string, many: string) => `${num(n)} ${plural(n, one, few, many)}`;

export function bytes(n: number) {
  for (const [size, unit] of [[1e12, 'ТБ'], [1e9, 'ГБ'], [1e6, 'МБ']] as const) if (n >= size) return `${n / size < 100 ? dec(n / size) : num(n / size)} ${unit}`;
  return n > 0 ? `${num(Math.max(1, n / 1e3))} КБ` : '0';
}
export const duration = (ms: number) => ms < 1000 ? `${num(ms)} мс` : `${dec(ms / 1000)} с`;

export const clock = (t: number) => new Date(t * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
export const date = (t: number, weekday = false) =>
  new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(weekday ? { weekday: 'short' } : {}) });

export function when(t: number) {
  const day = (d: Date) => d.toDateString(), at = new Date(t * 1000), now = new Date(), was = new Date();
  was.setDate(was.getDate() - 1);
  return `${day(at) === day(now) ? 'сегодня' : day(at) === day(was) ? 'вчера' : date(t)}, ${clock(t)}`;
}
export function ago(t: number) {
  const s = Math.max(0, Date.now() / 1000 - t);
  if (s < 90) return 'только что';
  if (s < 3600) return `${count(Math.round(s / 60), 'минуту', 'минуты', 'минут')} назад`;
  if (s < 86400) return `${count(Math.round(s / 3600), 'час', 'часа', 'часов')} назад`;
  return when(t);
}
export function uptime(started: number) {
  const m = Math.floor((Date.now() / 1000 - started) / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? count(d, 'день', 'дня', 'дней') : h ? count(h, 'час', 'часа', 'часов') : count(Math.max(1, m), 'минута', 'минуты', 'минут');
}
export const country = (code: string) => { try { return code ? regions.of(code) ?? code : 'Не определена'; } catch { return code; } };
