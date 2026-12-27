import { useMemo, useState } from 'react';
import { post, useData, type Source } from '../api';
import { count, duration, num, percent, plural } from '../format';
import { Button, Choice, Fold, Icon, Loading, Notice, Secret, Switch, Text, useRange } from '../ui';

const places: [string, string, string?][] = [
  ['ru', 'Русские'], ['paid', 'По подписке', 'Нужен свой аккаунт или ключ этого сервиса.'], ['anime', 'Аниме'],
  ['ua', 'Украинские'], ['en', 'Английские', 'Без перевода на русский.'], ['ge', 'Грузинские'], ['other', 'Другие'],
];
type Filter = 'all' | 'on' | 'poor';

/** Asked at least ten times and found something in less than one case of ten. */
const poor = (s: Source) => !!s.stats && s.stats.r >= 10 && (s.stats.r - s.stats.e) / s.stats.r < .1;

export function Sources() {
  const [range] = useRange();
  const time = range === 'day' ? 'week' : range;   // a day says too little about a source
  const { data, lost, setData, load } = useData<Source[]>(`/sources?range=${time}`);
  const [filter, setFilter] = useState<Filter>('all');
  const [find, setFind] = useState('');
  const [problem, setProblem] = useState('');

  const shown = useMemo(() => (data ?? []).filter(s =>
    (filter === 'all' || (filter === 'on' ? s.enable : s.enable && poor(s))) && (!find || `${s.name} ${s.id} ${s.host}`.toLowerCase().includes(find.trim().toLowerCase()))), [data, filter, find]);
  if (!data) return <><h1>Источники</h1><Loading lost={lost} rows={7} /></>;

  const change = async (id: string, what: Partial<{ enable: boolean; host: string; proxy: boolean; login: string; passwd: string; token: string }>) => {
    setProblem('');
    if (what.enable !== undefined) setData(d => d && d.map(s => s.id === id ? { ...s, enable: what.enable! } : s));   // the switch answers at once
    try {
      const r = await post<{ ok: boolean; field?: string; file?: string }>('/sources', { id, ...what });
      if (!r.ok) setProblem(r.file === 'broken' ? 'Файл init.conf повреждён, поэтому настройка не сохранена.' : r.file ? 'Файл init.conf закрыт для записи.' : '');
      await load();
      return r;
    } catch { setProblem('Сервер не ответил, настройка не сохранена.'); await load(); return { ok: false }; }
  };

  const on = data.filter(s => s.enable).length, weak = data.filter(s => s.enable && poor(s)).length;
  return (
    <>
      <h1>Источники</h1>
      <p className="lead">Сайты, на которых сервер ищет видео, когда зритель открывает «Онлайн». {plural(on, 'Включён', 'Включено', 'Включено')} {num(on)} из {num(data.length)}. Чем меньше лишних, тем быстрее список. Справа видно, как часто источник находил фильм за {time === 'week' ? '7' : '30'} дней. Включайте только те, которыми вправе пользоваться.</p>
      {problem && <Notice level="bad">{problem}</Notice>}
      <div className="tools">
        <label className="find"><Icon name="search" size={18} /><input type="search" value={find} placeholder="Найти источник" onChange={e => setFind(e.target.value)} /></label>
        <Choice<Filter> label="Какие показать" value={filter} onChange={setFilter} options={[['all', 'Все'], ['on', 'Включённые'], ['poor', weak ? `Почти не находят: ${weak}` : 'Почти не находят']]} />
      </div>
      {shown.length === 0 && <p className="hint">{filter === 'poor' && !find ? 'Таких нет: источники, к которым обращались хотя бы десять раз, что-то находят.' : 'Ничего не найдено.'}</p>}
      {places.map(([place, title, note]) => {
        const list = shown.filter(s => s.place === place);
        return list.length > 0 && (
          <section key={place}>
            <header><h2>{title}</h2><span className="hint">{num(list.filter(s => s.enable).length)} из {num(list.length)}</span></header>
            {note && <p className="hint">{note}</p>}
            <ul className="sources">{list.map(s => <Item key={s.id} s={s} change={change} />)}</ul>
          </section>
        );
      })}
    </>
  );
}

function Item({ s, change }: { s: Source; change: (id: string, what: object) => Promise<{ ok: boolean; field?: string }> }) {
  const found = s.stats ? s.stats.r - s.stats.e : 0;
  return (
    <li className={s.enable ? '' : 'off'}>
      <Switch on={s.enable} label={s.name} onChange={enable => change(s.id, { enable })} />
      <Fold label={`${s.name}: настройки`} head={<>
        <span className="what">{s.name}<small>{s.host.replace(/^https?:\/\//, '') || 'адрес встроен'}</small></span>
        <span className={`found${s.enable && poor(s) ? ' weak' : ''}`}>
          {s.stats ? <>{s.enable && poor(s) && <Icon name="warn" size={16} />}нашёл {percent(found / s.stats.r * 100)}<small>{num(found)} из {num(s.stats.r)}, {duration(s.stats.ms)}</small></> : null}
        </span>
      </>}><Edit s={s} change={change} /></Fold>
    </li>
  );
}

function Edit({ s, change }: { s: Source; change: (id: string, what: object) => Promise<{ ok: boolean; field?: string }> }) {
  const [host, setHost] = useState(s.host), [login, setLogin] = useState(s.account?.login ?? '');
  const [passwd, setPasswd] = useState<string>(), [token, setToken] = useState<string>();
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<{ ok: boolean; field?: string } | null>(null);

  const what: Record<string, unknown> = {};
  if (host.trim() !== s.host) what.host = host.trim();
  if (s.account && login.trim() !== s.account.login) what.login = login.trim();
  if (passwd !== undefined) what.passwd = passwd;
  if (token !== undefined) what.token = token;
  const changed = Object.keys(what).length > 0;

  return (
    <form className="edit" onSubmit={async e => {
      e.preventDefault(); setBusy(true); const r = await change(s.id, what); setBusy(false); setSaid(r);
      if (r.ok) { setPasswd(undefined); setToken(undefined); }
    }}>
      <label><span>Адрес сайта</span><Text label="Адрес сайта" value={host} onChange={v => { setHost(v); setSaid(null); }} placeholder="https://" invalid={said?.field === 'host'} />
        <small>{said?.field === 'host' ? 'Адрес должен начинаться с http:// или https://' : 'Если сайт переехал, впишите новый адрес. Пустое поле возвращает прежний.'}</small></label>
      {s.account && <>
        <label><span>Логин</span><Text label="Логин" value={login} onChange={setLogin} /></label>
        <div><span>Пароль</span><Secret label="Пароль" saved={s.account.passwd} value={passwd} onChange={setPasswd} empty="не задан" /></div>
        <div><span>Ключ (token)</span><Secret label="Ключ" saved={s.account.token} value={token} onChange={setToken} empty="не задан" /></div>
      </>}
      <div className="line"><Switch on={s.proxy} label="Видео через сервер" onChange={proxy => change(s.id, { proxy })} /><span>Видео идёт через этот сервер<small>Помогает, когда у зрителя сайт не открывается. Нагружает канал сервера.</small></span></div>
      <div className="buttons"><Button type="submit" kind="main" busy={busy} disabled={!changed}>Сохранить</Button>{said?.ok && !changed && <span className="done"><Icon name="ok" size={18} />Сохранено</span>}</div>
    </form>
  );
}
