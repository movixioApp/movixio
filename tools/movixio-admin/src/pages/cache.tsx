import { useState, type ReactNode } from 'react';
import { Address, Check, pictures } from '../address';
import { post, useData, type Cache as Data, type Values } from '../api';
import { bytes, count, dec, num, percent } from '../format';
import { Link } from '../nav';
import { Button, Confirm, Icon, Loading, Notice, Row, Select, Switch, Text, useToast } from '../ui';

const day = 1440;
type Term = 'cacheCatalog' | 'cacheLists' | 'cacheImages' | 'cacheImagesMax' | 'resumeSpace' | 'resumeDays' | 'marksRefresh' | 'marksEmpty' | 'keepPositions' | 'keepStatistics';
const minutes = (m: number) => m % day === 0 ? count(m / day, 'день', 'дня', 'дней') : m % 60 === 0 ? count(m / 60, 'час', 'часа', 'часов') : count(m, 'минута', 'минуты', 'минут');
const days = (n: number) => n === 365 ? '1 год' : n === 180 ? 'полгода' : count(n, 'день', 'дня', 'дней');
const volume = (n: number) => n ? bytes(n * 1e6) : 'Без ограничения';
const terms: Record<Term, [number[], (n: number) => string]> = {
  cacheCatalog: [[360, 720, day, 3 * day, 7 * day, 14 * day], minutes],
  cacheLists: [[60, 180, 360, 720, day], minutes],
  cacheImages: [[7, 14, 30, 90, 180, 365].map(d => d * day), m => days(m / day)],
  cacheImagesMax: [[0, 500, 1000, 2000, 5000, 10000, 20000, 50000], volume],
  resumeSpace: [[2, 5, 10, 20, 50, 100, 200], n => `${n} ГБ`],
  resumeDays: [[3, 7, 14, 30], days],
  marksRefresh: [[7, 14, 30, 90, 180], days],
  marksEmpty: [[6, 12, 24, 72, 168], h => minutes(h * 60)],
  keepPositions: [[0, 365, 180, 90], n => n ? days(n) : 'Всегда'],
  keepStatistics: [[30, 90, 180, 365], days],
};
/** What a switch turns on when it was off. */
const usual = { cacheCatalog: day, cacheLists: 180, cacheImages: 30 * day };

/** A tenth of the free space, 2 to 20 GB. */
const share = (free: number) => [20, 10, 5].find(n => n * 1e10 <= free) ?? 2;

const tables: Record<string, string> = { users: 'Аккаунты', bookmarks: 'Закладки и история', storage: 'Настройки зрителей', timecodes: 'Места остановки', skipsegments: 'Метки заставок' };

export function Cache() {
  const { data: d, lost, load, setData } = useData<Data>('/cache');
  const [busy, setBusy] = useState(''), [asked, setAsked] = useState<number | null>(null), [toast, say] = useToast();
  if (!d) return <><h1>Кеш и база данных</h1><Loading lost={lost} rows={6} /></>;

  const v = d.settings.values, can = d.settings.can, base = d.database;
  const size = (id: string) => d.parts.find(p => p.id === id)!;
  const ours = d.parts.reduce((a, p) => a + p.bytes, 0), others = Math.max(0, d.disk.total - d.disk.free - ours);

  const save = async (changes: Partial<Values>, done = 'Сохранено, уже работает') => {
    setData({ ...d, settings: { ...d.settings, values: { ...v, ...changes } } });
    let errors: Record<string, string> = {};
    try {
      const r = await post<{ ok: boolean; errors?: Record<string, string>; file?: string }>('/settings', changes);
      errors = r.errors ?? {};
      if (r.ok) say('ok', done);
      else if (errors.warm) say('bad', 'Не включено: сервер не смог открыть сам себя по этому адресу. Откройте панель по адресу, которым пользуются зрители.');
      else if (errors.images) say('bad', 'Адрес должен начинаться с http:// или https://');
      else say('bad', r.file ? 'Не сохранено: файл init.conf повреждён или закрыт для записи.' : 'Это значение не подходит.');
    } catch { say('bad', 'Сервер не ответил, настройка не сохранена.'); }
    await load();
    return !Object.keys(errors).length;
  };
  const clear = async (id: 'answers' | 'images' | 'sources' | 'resume' | 'marks', done: string) => {
    setBusy(id);
    try { await post('/cache/clear', { id }); await load(); say('ok', done); }
    catch { say('bad', 'Не получилось очистить: сервер не ответил.'); }
    setBusy('');
  };
  const term = (id: Term, label: string, change = (n: number) => { save({ [id]: n }); }) => {
    const [list, words] = terms[id], now = v[id];
    return <Select short label={label} value={String(now)} options={(list.includes(now) ? list : [...list, now]).map(n => [String(n), words(n)])} onChange={n => change(Number(n))} />;
  };
  /** On or off, and how long when on. */
  const kept = (id: keyof typeof usual, title: string, note: ReactNode) => (
    <Row title={title} note={note}>
      <div className="with-term">{v[id] !== 0 && term(id, `${title}: срок`)}<Switch on={v[id] !== 0} label={title} onChange={on => save({ [id]: on ? usual[id] : 0 })} /></div>
    </Row>
  );
  const wipe = (id: 'answers' | 'images' | 'sources', done: string) =>
    <Confirm label="Очистить" question={`Удалить ${count(size(id).files, 'файл', 'файла', 'файлов')}, ${bytes(size(id).bytes)}?`} yes="Удалить" busy={busy === id} disabled={!size(id).files} onYes={() => clear(id, done)} />;
  const amount = (id: string) => size(id).files ? `${count(size(id).files, 'файл', 'файла', 'файлов')}, ${bytes(size(id).bytes)}` : 'пока пусто';

  const site = location.origin.replace(/^https?:\/\//, ''), old = asked === null ? 0 : base.older[asked] ?? 0;
  const parts: [string, string, number][] = [['images', 'Картинки', size('images').bytes], ['answers', 'Описания и списки', size('answers').bytes], ['sources', 'Ответы источников', size('sources').bytes], ['resume', 'Быстрое продолжение', size('resume').bytes], ['other', 'Служебное', size('other').bytes], ['others', 'Остальное на диске', others]];

  return (
    <>
      <h1>Кеш и база данных</h1>
      <p className="lead">Сервер запоминает картинки и ответы других сайтов, поэтому страницы открываются сразу. Очищать кеш не опасно: нужное скачается заново.</p>
      {d.settings.restart && <Notice level="warn" action={<Link to="server">К перезапуску</Link>}>Часть настроек заработает после перезапуска.</Notice>}

      <section>
        <header><h2>Место на диске</h2><span className="hint">свободно {bytes(d.disk.free)} из {bytes(d.disk.total)}</span></header>
        <div className="disk" role="img" aria-label={`Кеш занимает ${bytes(ours)}, свободно ${bytes(d.disk.free)}`}>
          {parts.map(([id, , n]) => n > 0 && <i key={id} className={id} style={{ flexGrow: n / d.disk.total * 1000 }} />)}
          <i className="free" style={{ flexGrow: d.disk.free / d.disk.total * 1000 }} />
        </div>
        <ul className="keys">{parts.map(([id, name, n]) => <li key={id} className={id}>{name} {bytes(n)}</li>)}</ul>
      </section>

      <section>
        <header><h2>Постеры и фоны</h2>{wipe('images', 'Картинки удалены')}</header>
        <p className="hint">Сейчас: {amount('images')}.{d.hits.images !== null && v.cacheImages !== 0 && <> За неделю {percent(d.hits.images)} показов обошлись без скачивания.</>}</p>
        <Row title="Откуда брать картинки" note="Этот источник спрашивается первым. Если он не отвечает или обрывает картинку, сервер сам берёт её у остальных.">
          <Source value={v.images} save={x => save({ images: x }, 'Сохранено. Новые картинки пойдут с этого адреса')} />
        </Row>
        {can.images && <>
          {kept('cacheImages', 'Хранить на сервере', 'Срок идёт с последнего показа: то, что смотрят часто, не удаляется.')}
          {v.cacheImages !== 0 && <Row title="Занимать не больше" note="Когда места не хватает, первыми удаляются картинки, которые давно не показывали.">{term('cacheImagesMax', 'Занимать не больше')}</Row>}
        </>}
      </section>

      <section>
        <header><h2>Описания и списки</h2>{wipe('answers', 'Описания и списки удалены')}</header>
        <p className="hint">Сейчас: {amount('answers')}.{d.hits.answers !== null && <> За неделю {percent(d.hits.answers)} ответов взяты из кеша.</>}</p>
        {kept('cacheCatalog', 'Описания фильмов (TMDB)', 'Названия, актёры и рейтинги. Меняются редко: чем дольше срок, тем быстрее открываются страницы.')}
        {kept('cacheLists', 'Подборки и «сейчас смотрят» (CUB)', 'При большом сроке новинки появятся на главной позже.')}
        {can.images && <Row title="Готовить главную заранее" note={<>Раз в 4 часа сервер сам обновляет списки главной, и первому зрителю не нужно ждать. {v.warm ? <>Работает для адреса {v.warm.replace(/^https?:\/\//, '')}.</> : <>Включится для адреса, по которому открыта панель: {site}.</>}</>}>
          <Switch on={!!v.warm} label="Готовить главную заранее" onChange={on => save({ warm: on ? location.origin : '' })} />
        </Row>}
      </section>

      <section>
        <header><h2>Ответы источников</h2>{wipe('sources', 'Ответы источников удалены')}</header>
        <p className="hint">Сейчас: {amount('sources')}. Что нашлось у источников и где лежит видео. Срок от минут до часов задаёт сам источник. Очистите, если источник починили, а фильм в нём всё ещё не находится.</p>
      </section>

      {can.resume && <section>
        <header><h2>Быстрое продолжение</h2><Confirm label="Очистить" question={`Удалить ${bytes(size('resume').bytes)}?`} yes="Удалить" busy={busy === 'resume'} disabled={!size('resume').files} onYes={() => clear('resume', 'Удалено')} /></header>
        <p className="hint">Если фильм с торрента не досмотрели, сервер сохраняет на диск следующие 3 минуты. «Продолжить» начинает с них сразу, а раздача подключается тем временем. Просмотренное удаляется само.{v.resumeSpace > 0 && <> Сейчас: {size('resume').files ? `${count(size('resume').files, 'место', 'места', 'мест')}, ${bytes(size('resume').bytes)}` : 'пока пусто'}.</>}</p>
        <Row title="Отвести место на диске" note={v.resumeSpace > 0 ? 'Одно место занимает до 300 МБ. Когда всё занято, первым удаляется самое старое.' : `Выключено. Свободно ${bytes(d.disk.free)}.`}>
          <div className="with-term">{v.resumeSpace > 0 && term('resumeSpace', 'Отвести место на диске')}<Switch on={v.resumeSpace > 0} label="Быстрое продолжение" onChange={on => save({ resumeSpace: on ? share(d.disk.free) : 0 }, on ? 'Включено, заработает в течение 10 минут' : 'Выключено, место освобождено')} /></div>
        </Row>
        {v.resumeSpace > 0 && <Row title="Хранить, если не вернулись" note="Потом фильм тоже продолжится с того же места, только начнётся не сразу.">{term('resumeDays', 'Хранить, если не вернулись')}</Row>}
      </section>}

      {can.marks && <section>
        <header><h2>Метки заставок</h2><Confirm label="Очистить" question={`Удалить ${count(base.marks.all, 'запись', 'записи', 'записей')}?`} yes="Удалить" busy={busy === 'marks'} disabled={!base.marks.all} onYes={() => clear('marks', 'Метки удалены')} /></header>
        <p className="hint">По ним работает кнопка «Пропустить заставку». {base.marks.all === base.marks.empty ? 'Пока ни одной не нашлось: сервер ищет их, когда кто-нибудь включает фильм.' : <>Хранятся в базе: найдены для {count(base.marks.all - base.marks.empty, 'фильма или серии', 'фильмов и серий', 'фильмов и серий')}{base.marks.empty > 0 && <>, ещё для {num(base.marks.empty)} их нигде нет</>}.</>}</p>
        <Row title="Искать метки" note="Сервер спрашивает открытые базы TheIntroDB, SkipDB, IntroDB и AniSkip. Если выключить, кнопки не будет."><Switch on={v.marks} label="Искать метки" onChange={on => save({ marks: on })} /></Row>
        {v.marks && <>
          <Row title="Перепроверять найденные" note="Метки уточняют, поэтому иногда их стоит спросить снова.">{term('marksRefresh', 'Перепроверять найденные')}</Row>
          <Row title="Искать снова, если не нашлись" note="У новых серий метки появляются через день-два после выхода.">{term('marksEmpty', 'Искать снова, если не нашлись')}</Row>
        </>}
      </section>}

      <section>
        <header><h2>База данных</h2></header>
        <p className="hint">{base.kind === 'postgres'
          ? <>PostgreSQL, {bytes(base.size)}.{base.memory !== null && <> Из памяти, без обращения к диску, взяты {dec(base.memory)} % данных{base.memory >= 95 ? ': быстрее уже некуда' : ''}.</>}</>
          : 'SQLite: отдельный файл для каждого раздела.'}</p>
        {base.tables.length > 0 && <div className="scroll"><table className="base">
          <thead><tr><th>Что хранится</th><th className="n">Записей</th><th className="n">Размер</th></tr></thead>
          <tbody>{base.tables.map(t => <tr key={t.id}><td>{tables[t.id] ?? t.id}</td><td className="n">{num(t.rows)}</td><td className="n">{bytes(t.bytes)}</td></tr>)}</tbody>
        </table></div>}
        {can.marks && <Row title="Хранить места остановки" note="По ним работают «Продолжить просмотр» и страница «Просмотры». Срок идёт с последнего просмотра.">
          {asked === null
            ? term('keepPositions', 'Хранить места остановки', n => n && (v.keepPositions === 0 || n < v.keepPositions) ? setAsked(n) : save({ keepPositions: n }))
            : <div className="ask" role="group" aria-label="Подтверждение">
                <p>{old ? <>Сейчас удалятся {count(old, 'место', 'места', 'мест')} остановки, вернуть их нельзя.</> : 'Сейчас удалять нечего.'} Дальше сервер сам будет удалять то, к чему не возвращались {days(asked)}.</p>
                <div className="buttons"><Button kind={old ? 'danger' : 'main'} onClick={() => { save({ keepPositions: asked }); setAsked(null); }}>{old ? 'Удалить старые' : 'Включить'}</Button><Button kind="quiet" onClick={() => setAsked(null)}>Отмена</Button></div>
              </div>}
        </Row>}
        <Row title="Хранить статистику панели" note="Посетители, запросы и ошибки по дням.">{term('keepStatistics', 'Хранить статистику панели')}</Row>
      </section>
      {toast}
    </>
  );
}

/** A known address is saved at once, one's own by the button. */
function Source({ value, save }: { value: string; save: (x: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const put = async (x: string) => { setBusy(true); if (await save(x.trim())) setDraft(null); setBusy(false); };
  return (
    <>
      <Address label="Откуда брать картинки" options={pictures} value={draft ?? value} placeholder="https://images.example.com" onChange={(x, picked) => { setDraft(x); if (picked) put(x); }} />
      {draft !== null && draft !== value && <Button kind="main" busy={busy} disabled={!draft.trim()} onClick={() => put(draft)}>Сохранить адрес</Button>}
      <Check what="images" value={draft ?? value} names={pictures} />
    </>
  );
}
