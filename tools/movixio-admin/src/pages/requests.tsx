import { post, useData, type Fault, type Requests as Data, type Range } from '../api';
import { Timeline, type Track } from '../chart';
import { ago, count, duration, num, percent, when } from '../format';
import { Confirm, Fold, Loading, Notice, RangeChoice, useRange } from '../ui';
import { minutesIn } from './overview';

const kinds: Record<string, [string, string]> = {
  site: ['Страницы сайта', 'сам сайт, оформление и плеер'],
  catalog: ['Описания фильмов', 'каталог TMDB и списки CUB'],
  images: ['Постеры и фоны', 'картинки через сервер'],
  sources: ['Онлайн-источники', 'поиск фильма на подключённых сайтах'],
  torrents: ['Торренты', 'поиск раздач, автопоиск, TorrServer'],
  video: ['Видео через сервер', 'потоки, звук и перекодирование'],
  accounts: ['Аккаунты и история', 'закладки и место в фильме'],
  other: ['Остальное', 'чужие и ошибочные адреса, роботы'],
};

const tracks = (range: Range): Track[] => [
  { id: 'r', name: { day: 'Запросы в минуту', week: 'Запросы за час', month: 'Запросы за день' }[range], of: p => p.r === undefined ? undefined : Math.round(p.r / minutesIn(range, p.t)), show: num },
  { id: 'e', name: 'Ошибки', of: p => p.e, show: num, as: 'bars', bad: true },
  { id: 'ms', name: 'Обычный ответ', of: p => p.ms, show: duration },
];

/** What the number of the answer means, in words. */
function meaning(f: Fault) {
  if (f.status === 502 || f.status === 504) return 'Сайт, к которому обращался сервер, не ответил';
  if (f.status === 503) return 'Сервер отказался отвечать: перегрузка или часть сервера выключена';
  if (f.text?.startsWith('TaskCanceled') || f.text?.startsWith('Timeout')) return 'Ответа ждали слишком долго';
  if (f.text?.startsWith('HttpRequest') || f.text?.startsWith('Socket')) return 'Не удалось связаться с другим сайтом';
  if (f.text?.startsWith('IO') || f.text?.startsWith('Unauthorized')) return 'Не удалось прочитать или записать файл';
  if (f.text?.includes('Sql') || f.text?.startsWith('Npgsql') || f.text?.startsWith('Db')) return 'Ошибка базы данных';
  return 'Ошибка в программе';
}

/** The pages of the site are never cached by the server: there is nothing to show. */
const none = (k: { id: string; hit: number | null }) => k.hit === null || k.id === 'site';

export function Requests() {
  const [range, setRange] = useRange();
  const { data: d, lost, load } = useData<Data>(`/requests?range=${range}`, 15_000);
  if (!d) return <><h1>Запросы и ошибки</h1><Loading lost={lost} rows={5} /></>;

  const { kinds: rows, faults } = d.list, all = rows.reduce((a, k) => a + k.r, 0), errors = rows.reduce((a, k) => a + k.e, 0);
  const turned = d.series.points.reduce((a, p) => a + (p.l ?? 0), 0);
  return (
    <>
      <h1>Запросы и ошибки</h1>
      {lost && <Notice level="bad">Сервер не отвечает. На странице последние полученные данные.</Notice>}
      <section>
        <header>
          <p className="lead">{all ? <><b>{count(all, 'запрос', 'запроса', 'запросов')}</b> {{ day: 'за сутки', week: 'за 7 дней', month: 'за 30 дней' }[range]}, {errors ? <>из них {count(errors, 'ошибка', 'ошибки', 'ошибок')} ({percent(errors / all * 100)})</> : 'без ошибок'}.</> : 'Запросов ещё не было.'}
            {turned > 0 && <> Ещё {num(turned)} сервер отклонил: их присылали слишком часто.</>}</p>
          <RangeChoice value={range} onChange={setRange} />
        </header>
        <Timeline series={d.series} range={range} tracks={tracks(range)} />
      </section>

      <section>
        <header><h2>Что запрашивают</h2></header>
        {rows.length === 0 ? <p className="hint">Здесь появится список, как только кто-нибудь откроет сайт.</p> : (
          <div className="scroll"><table className="kinds">
            <thead><tr><th>Раздел</th><th className="n">Запросы</th><th className="n">Ошибки</th><th className="n" title="Половина ответов быстрее">Обычный ответ</th><th className="n" title="Медленнее только пять ответов из ста">Медленный</th><th className="n" title="Ответы, за которыми не пришлось обращаться к другим сайтам">Из кеша</th></tr></thead>
            <tbody>{rows.map(k => (
              <tr key={k.id}>
                <td>{kinds[k.id]?.[0] ?? k.id}<small>{kinds[k.id]?.[1]}</small></td>
                <td className="n">{num(k.r)}</td><td data-name="ошибок" className={`n${k.e ? ' bad' : ''}`}>{k.e ? num(k.e) : '0'}</td>
                <td data-name="обычно" className="n">{duration(k.ms)}</td><td data-name="медленно" className="n">{duration(k.slow)}</td><td data-name="из кеша" className={`n${none(k) ? ' none' : ''}`}>{none(k) ? '–' : percent(k.hit!)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <section>
        <header><h2>Ошибки</h2>{faults.length > 0 && <Confirm label="Очистить список" question="Удалить список ошибок?" yes="Удалить" onYes={async () => { await post('/requests/forget'); load(); }} />}</header>
        {faults.length === 0 ? <p className="hint">Ошибок нет. Если они появятся, здесь будет видно, где и почему. Записи хранятся 30 дней.</p> : (
          <ul className="faults">{faults.map(f => (
            <li key={f.key}>
              <Fold label={`${meaning(f)}, ${count(f.count, 'раз', 'раза', 'раз')}`} head={<><span className="what">{meaning(f)}<small>{kinds[f.kind]?.[0] ?? f.kind}</small></span><span className="times">{count(f.count, 'раз', 'раза', 'раз')}</span><span className="ago">{ago(f.last)}</span></>}>
                <dl className="lines">
                  <div><dt>Адрес</dt><dd><code>{f.path}</code></dd></div>
                  <div><dt>Код ответа</dt><dd>{f.status}</dd></div>
                  {f.text && <div><dt>Сообщение</dt><dd><code>{f.text}</code></dd></div>}
                  <div><dt>Впервые</dt><dd>{when(f.first)}</dd></div>
                  <div><dt>В последний раз</dt><dd>{when(f.last)}</dd></div>
                </dl>
              </Fold>
            </li>
          ))}</ul>
        )}
      </section>
    </>
  );
}
