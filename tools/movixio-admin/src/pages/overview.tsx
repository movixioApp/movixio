import type { ReactNode } from 'react';
import { useData, type Overview as Data, type Range } from '../api';
import { Days, Shares, Timeline, type Track } from '../chart';
import { bytes, count, country, num, percent, plural, uptime } from '../format';
import { Link } from '../nav';
import { Loading, Notice, RangeChoice, useRange } from '../ui';

const devices: Record<string, string> = { tv: 'Телевизоры', phone: 'Телефоны', tablet: 'Планшеты', pc: 'Компьютеры' };

export const minutesIn = (range: Range, t: number) => range === 'day' ? Math.max(1, Math.min(5, (Date.now() / 1000 - t) / 60)) : 1;

const tracks: Record<Range, Track[]> = Object.fromEntries((['day', 'week', 'month'] as Range[]).map(range => [range, [
  { id: 'v', name: range === 'day' ? 'На сайте' : 'Посетители', of: p => p.v, show: num },
  { id: 'r', name: range === 'day' ? 'Запросы в минуту' : range === 'week' ? 'Запросы за час' : 'Запросы за день', of: p => p.r === undefined ? undefined : Math.round(p.r / minutesIn(range, p.t)), show: num },
  { id: 'e', name: 'Ошибки', of: p => p.e, show: num, as: 'bars', bad: true },
  { id: 'c', name: 'Процессор', of: p => p.c, show: percent, max: 100 },
  { id: 'm', name: 'Память', of: p => p.m, show: percent, max: 100 },
] satisfies Track[]])) as unknown as Record<Range, Track[]>;

/** An address from the outside without https: the password travels as it is typed. */
const openPassword = location.protocol === 'http:' && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[|[^.]+$|.+\.(local|lan|home)$)/.test(location.hostname);

function troubles(d: Data) {
  const list: { level: 'warn' | 'bad'; text: ReactNode; to?: string; act?: string }[] = [];
  const { hour, machine: m } = d, part = hour.answers ? hour.errors / hour.answers : 0;
  if (m.diskTotal && m.diskFree < 10e9 && m.diskFree / m.diskTotal < .1) list.push({ level: m.diskFree < 3e9 ? 'bad' : 'warn', text: <>На диске мало места: осталось {bytes(m.diskFree)}. Когда оно закончится, сервер перестанет сохранять данные.</>, to: 'cache', act: 'Освободить' });
  if (hour.errors >= 10 && part > .02) list.push({ level: 'bad', text: <>За последний час {count(hour.errors, 'ошибка', 'ошибки', 'ошибок')} на {count(hour.answers, 'запрос', 'запроса', 'запросов')}.</>, to: 'requests', act: 'Какие' });
  if (m.memory > 92) list.push({ level: 'warn', text: <>Память почти занята: {percent(m.memory)} из {bytes(m.total)}.</> });
  const late = d.series.points.filter(p => p.c !== undefined && p.t > Date.now() / 1000 - 1200);
  if (late.length && late.every(p => p.c! > 85)) list.push({ level: 'warn', text: <>Процессор занят на {percent(m.cpu)} уже больше 15 минут. Чаще всего так бывает из-за перекодирования видео.</> });
  if (openPassword) list.push({ level: 'warn', text: 'Панель открыта без HTTPS: пароль идёт по сети в открытом виде. Поставьте перед сервером nginx или Caddy с сертификатом.' });
  if (d.restart) list.push({ level: 'warn', text: 'Часть настроек заработает после перезапуска.', to: 'server', act: 'К перезапуску' });
  return list;
}

export function Overview() {
  const [range, setRange] = useRange();
  const { data: d, lost } = useData<Data>(`/overview?range=${range}`, 10_000);
  if (!d) return <><h1>Обзор</h1><Loading lost={lost} rows={5} /></>;

  const bad = troubles(d), { visitors: v, now, machine: m } = d;
  const time = { day: 'за сегодня', week: 'за 7 дней', month: 'за 30 дней' }[range];
  const more = v.previous !== null && range !== 'day' ? v.total - v.previous : null;
  return (
    <>
      <h1 className="state">
        {bad.some(i => i.level === 'bad') ? 'Нужно ваше внимание. ' : 'Всё работает. '}
        <span>{now.online ? <>Сейчас на сайте {count(now.online, 'посетитель', 'посетителя', 'посетителей')}{now.watching ? <>, {num(now.watching)} {plural(now.watching, 'смотрит', 'смотрят', 'смотрят')} видео</> : ''}.</> : 'Сейчас на сайте никого нет.'}</span>
      </h1>
      {lost && <Notice level="bad">Сервер не отвечает. На странице последние полученные данные.</Notice>}
      {bad.map((i, k) => <Notice key={k} level={i.level} action={i.to && <Link to={i.to}>{i.act}</Link>}>{i.text}</Notice>)}

      <section>
        <header><h2>Что происходит</h2><RangeChoice value={range} onChange={setRange} /></header>
        <Timeline series={d.series} range={range} tracks={tracks[range]} />
      </section>

      <section>
        <header><h2>Посетители</h2></header>
        <p className="lead">
          {time[0].toUpperCase() + time.slice(1)}: <b>{count(v.total, 'посетитель', 'посетителя', 'посетителей')}</b>, из них {count(v.fresh, 'новый', 'новых', 'новых')}. Видео смотрели {num(v.watched)}.
          {more !== null && <> Это {more === 0 ? 'столько же, сколько' : more > 0 ? <>на {num(more)} больше, чем</> : <>на {num(-more)} меньше, чем</>} {range === 'week' ? 'неделей раньше' : 'месяцем раньше'}.</>}
          {!!d.accounts && <> Всего {plural(d.accounts, 'зарегистрирован', 'зарегистрировано', 'зарегистрировано')} {count(d.accounts, 'аккаунт', 'аккаунта', 'аккаунтов')}.</>}
        </p>
        <div className="people">
          <Days days={v.days} since={v.since} />
          <div><h3>С чего заходят</h3><Shares total={v.total} rows={Object.entries(v.devices).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ name: devices[id] ?? id, n }))} /></div>
          <div><h3>Откуда</h3><Shares total={v.total} rows={v.countries.map(c => ({ name: country(c.code), n: c.n }))} /></div>
        </div>
        <p className="hint">Посетитель — это одно устройство или один аккаунт. Адреса и имена панель не хранит.</p>
      </section>

      <section>
        <header><h2>Сервер</h2></header>
        <dl className="facts">
          <div><dt>Процессор</dt><dd>{percent(m.cpu)}<small>{count(m.cores, 'ядро', 'ядра', 'ядер')}</small></dd></div>
          <div><dt>Память</dt><dd>{percent(m.memory)}<small>{bytes(m.used)} из {bytes(m.total)}, Movixio занимает {bytes(m.own)}</small></dd></div>
          <div><dt>Диск</dt><dd>{bytes(m.diskFree)}<small>свободно из {bytes(m.diskTotal)}</small></dd></div>
          <div><dt>Отдаёт сейчас</dt><dd>{m.sent ? `${num(m.sent * 8 / 1e6 < 10 ? Math.round(m.sent * 8 / 1e5) / 10 : m.sent * 8 / 1e6)} Мбит/с` : 'ничего'}</dd></div>
          <div><dt>Работает без перерыва</dt><dd>{uptime(m.started)}</dd></div>
        </dl>
      </section>
    </>
  );
}
