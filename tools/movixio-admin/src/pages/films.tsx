import { useState } from 'react';
import { useData, type Films as Data } from '../api';
import { ago, count, dec, num, plural } from '../format';
import { Choice, Loading, Notice } from '../ui';

type Span = 'day' | 'week' | 'month' | 'all';
type Kind = 'both' | 'movie' | 'tv';
const spans: [Span, string][] = [['day', 'Сутки'], ['week', 'Неделя'], ['month', 'Месяц'], ['all', 'Всё время']];
const time = { day: 'За сутки', week: 'За 7 дней', month: 'За 30 дней', all: 'За всё время' };
const hours = (h: number) => h < 1 ? 'меньше часа' : h < 10 ? `${dec(h)} ч` : `${num(h)} ч`;

export function Films() {
  const [span, setSpan] = useState<Span>('week'), [kind, setKind] = useState<Kind>('both'), [all, setAll] = useState(false);
  const { data: d, lost } = useData<Data>(`/films?range=${span}`, 20_000);
  if (!d) return <><h1>Просмотры</h1><Loading lost={lost} rows={6} /></>;
  if (!d.enabled) return <><h1>Просмотры</h1><Notice level="warn">Сервер не запоминает, где зрители остановились (модуль TimeCode выключен), поэтому считать нечего.</Notice></>;

  const list = d.list.filter(f => kind === 'both' || f.card.endsWith(kind)), most = Math.max(1, ...list.map(f => f.viewers)), shown = all ? list : list.slice(0, 25);
  return (
    <>
      <h1>Просмотры</h1>
      {lost && <Notice level="bad">Сервер не отвечает. На странице последние полученные данные.</Notice>}
      <p className="lead">
        {d.viewers ? <>{time[span]} <b>{count(d.viewers, 'зритель', 'зрителя', 'зрителей')}</b> {plural(d.viewers, 'смотрел', 'смотрели', 'смотрели')} {count(d.films, 'фильм', 'фильма', 'фильмов')} и {count(d.series, 'сериал', 'сериала', 'сериалов')}, вместе около {count(d.hours, 'часа', 'часов', 'часов')}.</>
          : <>{time[span]} никто ничего не смотрел.</>}
        {d.now > 0 && <> Прямо сейчас {plural(d.now, 'смотрит', 'смотрят', 'смотрят')} <b>{count(d.now, 'зритель', 'зрителя', 'зрителей')}</b>.</>}
      </p>
      <div className="tools">
        <Choice label="За какое время" value={span} options={spans} onChange={s => { setSpan(s); setAll(false); }} />
        <Choice<Kind> label="Что показать" value={kind} options={[['both', 'Всё'], ['movie', 'Фильмы'], ['tv', 'Сериалы']]} onChange={k => { setKind(k); setAll(false); }} />
      </div>

      {list.length ? (
        <ol className="films">
          {shown.map((f, i) => {
            const [id, type] = f.card.split('_'), tv = type === 'tv';
            return (
              <li key={f.card}>
                <span className="place">{i + 1}</span>
                <span className="poster">{f.poster && <img src={`/imgproxy/t/p/w154${f.poster}`} alt="" width="46" height="69" loading="lazy" />}</span>
                <span className="what">
                  <a href={`/?card=${id}&media=${type}`} target="_blank" rel="noopener">{f.name ?? `Без названия, номер ${id}`}</a>
                  <small>{tv ? 'сериал' : 'фильм'}{f.year && `, ${f.year}`}{f.now > 0 && <em>{plural(f.now, 'сейчас смотрит', 'сейчас смотрят', 'сейчас смотрят')} {num(f.now)}</em>}</small>
                </span>
                <span className="views"><b>{count(f.viewers, 'зритель', 'зрителя', 'зрителей')}</b><i><i style={{ width: `${f.viewers / most * 100}%` }} /></i></span>
                <span className="much">{tv ? count(f.episodes, 'серия', 'серии', 'серий') : f.finished ? `досмотрели ${num(f.finished)}` : 'никто не досмотрел'}<small>{hours(f.hours)}</small></span>
                <span className="ago">{ago(f.last)}</span>
              </li>
            );
          })}
        </ol>
      ) : <p className="hint films-none">Здесь появятся названия, как только кто-нибудь посмотрит хотя бы минуту.</p>}
      {list.length > 25 && <button type="button" className="button plain" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все: ${num(list.length)}`}</button>}

      <p className="hint films-note">
        Считается каждый, кто посмотрел хотя бы минуту. У сериалов серии всех зрителей сложены вместе. Кто именно что смотрел, панель не показывает.
        {d.unknown > 0 && <> Ещё {count(d.unknown, 'просмотр', 'просмотра', 'просмотров')} без названия: плеер не сообщил, что это было.</>}
      </p>
    </>
  );
}
