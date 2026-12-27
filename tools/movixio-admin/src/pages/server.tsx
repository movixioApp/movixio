import { useEffect, useRef, useState } from 'react';
import { post, signOut, useData, waitForServer, type Release, type Server as Data } from '../api';
import { ago, bytes, count, date, percent, uptime, when } from '../format';
import { Link } from '../nav';
import { Button, Command, Confirm, Icon, Loading, Notice } from '../ui';

const updating = (u: Data['update']) => u.waiting || u.state === 'running';

export function Server() {
  const { data: d, lost, load } = useData<Data>('/server', 5000);
  const [down, setDown] = useState<'restart' | null>(null), [said, setSaid] = useState<{ level: 'ok' | 'bad'; text: string } | null>(null);
  if (!d) return <><h1>Сервер</h1><Loading lost={lost} /></>;

  const restart = async () => {
    setSaid(null);
    const r = await post<{ ok: boolean }>('/server/restart').catch(() => ({ ok: false }));
    if (!r.ok) { setSaid({ level: 'bad', text: 'Перезапустить отсюда не получилось.' }); return; }
    setDown('restart');
    const up = await waitForServer(15 * 60);
    setDown(null);
    setSaid(up ? { level: 'ok', text: 'Сервер перезапущен.' } : { level: 'bad', text: 'Сервер не вернулся за 15 минут. Посмотрите журнал: docker logs --tail 100 movixio' });
    load();
  };
  const m = d.machine;
  return (
    <>
      <h1>Сервер</h1>
      {down && <Notice level="warn">Сервер перезапускается. Обычно это занимает от нескольких секунд до нескольких минут, страница обновится сама.</Notice>}
      {!down && lost && <Notice level="warn">{updating(d.update) ? 'Сервер сейчас заменяется новой версией. Страница обновится сама.' : 'Сервер не отвечает. Повторяем каждые несколько секунд.'}</Notice>}
      {said && <Notice level={said.level}>{said.text}</Notice>}

      <Version d={d} load={load} />

      <section>
        <header><h2>Перезапуск</h2>
          {d.canRestart && <Confirm label="Перезапустить" kind={d.restart ? 'main' : 'plain'} question="Просмотр у всех прервётся. Перезапустить?" yes="Перезапустить" busy={down === 'restart'} disabled={updating(d.update)} onYes={restart} />}
        </header>
        <p>{d.restart ? 'Есть настройки, которые заработают только после перезапуска.' : 'Сейчас не нужен: все настройки уже действуют.'}</p>
        {!d.canRestart && <p className="hint">Этот сервер запущен вручную, поэтому панель не может включить его снова. Перезапустите его сами.</p>}
      </section>

      <section>
        <header><h2>Машина</h2></header>
        <dl className="lines">
          <div><dt>Процессор</dt><dd>{count(m.cores, 'ядро', 'ядра', 'ядер')}, занят на {percent(m.cpu)}</dd></div>
          <div><dt>Память</dt><dd>{bytes(m.used)} из {bytes(m.total)}, Movixio занимает {bytes(m.own)}</dd></div>
          <div><dt>Диск</dt><dd>свободно {bytes(m.diskFree)} из {bytes(m.diskTotal)}</dd></div>
          <div><dt>Порт внутри сервера</dt><dd>{d.port}</dd></div>
          <div><dt>Запущен</dt><dd>{when(m.started)}, работает {uptime(m.started)}</dd></div>
        </dl>
      </section>

      <Password />

      <section>
        <header><h2>Кто вошёл в панель</h2>{d.sessions.length > 1 && <Confirm label="Выйти на остальных" question="Закрыть панель на остальных устройствах?" yes="Закрыть" onYes={async () => { await post('/server/sessions/end'); load(); }} />}</header>
        <ul className="sessions">{d.sessions.map((s, i) => <li key={i}><span>{s.agent}{s.current && <b> это устройство</b>}</span><small>вход {when(s.created)}, последний раз {ago(s.seen)}</small>{s.current && <Button kind="quiet" onClick={signOut}>Выйти</Button>}</li>)}</ul>
      </section>

      <section>
        <header><h2>Статистика</h2><Confirm label="Начать заново" question="Удалить всю статистику? Вернуть её нельзя." yes="Удалить" onYes={async () => { await post('/statistics/reset'); setSaid({ level: 'ok', text: 'Статистика удалена, счёт начат заново.' }); }} /></header>
        <p>Хранится на этом сервере и никуда не отправляется. <Link to="cache">Сколько хранить</Link></p>
      </section>
    </>
  );
}

function Version({ d, load }: { d: Data; load: () => void }) {
  const [release, setRelease] = useState<Release | null>(null), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const u = d.update, going = updating(u), fresh = u.at > 0 && Date.now() / 1000 - u.at < 86400;
  const box = useRef<HTMLElement>(null), mine = useRef(false);
  useEffect(() => { if (u.state === 'done') setRelease(null); }, [u.state, u.current]);
  // the list of changes folds up when the update starts and comes back when it fails: keep what is said about it in sight
  useEffect(() => { if (mine.current) box.current?.scrollIntoView({ block: 'start' }); }, [going, u.state]);
  const check = async () => {
    setBusy(true);
    try { setRelease(await post<Release>('/server/check')); } catch { setRelease({ ok: false, error: 'unreachable', latest: '', same: false, changes: [] }); }
    setBusy(false);
  };
  return (
    <section ref={box}>
      <header><h2>Версия</h2>{!going && <Button kind={release?.ok && !release.same ? 'quiet' : 'plain'} busy={busy} onClick={check}>{busy ? 'Проверяем' : 'Проверить обновления'}</Button>}</header>
      <p>{u.current ? <>Установлена сборка <code>{u.current}</code>.</> : 'Эта сборка сделана вручную, номера выпуска у неё нет.'}</p>
      {going && <Notice level="warn">{u.step || 'Обновление началось'}. Сайт на несколько минут закроется, настройки и данные останутся.</Notice>}
      {!going && fresh && u.state === 'done' && <Notice level="ok">Обновлено {ago(u.at)}.</Notice>}
      {!going && fresh && u.state === 'failed' && <Notice level="bad">Обновить не получилось{u.step ? `: ${u.step}` : ''}. Подробности на сервере, в файле /opt/movixio/control/state/update.log.</Notice>}
      {!release && !going && <p className="hint">Сервер проверяет версию, только когда вы нажимаете кнопку. Сам он никуда не обращается.</p>}

      {release && !going && (!release.ok
        ? <Notice level="bad">{release.error === 'unreachable' ? 'Не удалось связаться с ghcr.io и GitHub. Проверьте, открываются ли они с этого сервера.' : 'Ответ хранилища непонятен. Попробуйте позже.'}</Notice>
        : release.same
          ? <Notice level="ok">У вас последняя версия.</Notice>
          : <div className="release">
              <h3>{u.current ? 'Есть новая версия' : 'Последний выпуск'}{release.built && <> от {date(Date.parse(release.built) / 1000)}</>}</h3>
              {release.changes.length > 0 && <>
                <ul className="changes">{(all ? release.changes : release.changes.slice(0, 6)).map((c, i) => <li key={i}>{c.replace(/`/g, '')}</li>)}</ul>
                {release.changes.length > 6 && <Button kind="quiet" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все: ${release.changes.length}`}</Button>}
              </>}
              {u.automatic
                ? <Confirm kind="main" label="Обновить" question="Сайт закроется на несколько минут, просмотр у всех прервётся." yes="Обновить сейчас" onYes={async () => { mine.current = true; await post('/server/update'); load(); }} />
                : <div className="by-hand"><p>Кнопки обновления здесь нет: её подключает установщик. Выполните на сервере:</p><Command text={u.command} /></div>}
            </div>)}
    </section>
  );
}

/** Five groups of four, without letters that look alike: the same shape the installer makes. */
function invent() {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789', out: string[] = [];
  while (out.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 20) out.push(letters[b % 31]);
  return out.join('').replace(/(.{4})(?=.)/g, '$1-');
}

function Password() {
  const [open, setOpen] = useState(false), [current, setCurrent] = useState(''), [next, setNext] = useState('');
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [done, setDone] = useState(false);
  const save = async () => {
    setBusy(true); setProblem('');
    try {
      const r = await post<{ ok: boolean; problem?: string }>('/server/password', { current, next });
      if (r.ok) { setDone(true); setOpen(false); setCurrent(''); setNext(''); }
      else setProblem({ wrong: 'Нынешний пароль не подошёл.', weak: 'Нужно от 12 знаков: латинские буквы, цифры и знаки, без пробелов.', wait: 'Слишком много попыток. Подождите 15 минут.' }[r.problem ?? ''] ?? 'Пароль не изменён.');
    } catch { setProblem('Сервер не ответил, пароль не изменён.'); }
    setBusy(false);
  };
  return (
    <section>
      <header><h2>Пароль панели</h2>{!open && <Button onClick={() => { setOpen(true); setDone(false); }}>Сменить пароль</Button>}</header>
      {done && <Notice level="ok">Пароль изменён. На остальных устройствах нужно войти заново.</Notice>}
      {!open ? <p>Забытый пароль можно посмотреть на сервере: <Command text="sudo cat /opt/movixio/config/passwd" /></p> : (
        <form className="edit" onSubmit={e => { e.preventDefault(); save(); }}>
          <input type="text" name="username" value="admin" autoComplete="username" readOnly hidden />
          <label><span>Нынешний пароль</span><input className="text" type="password" value={current} autoComplete="current-password" onChange={e => setCurrent(e.target.value)} /></label>
          <label><span>Новый пароль</span><input className="text code" type="text" value={next} autoComplete="new-password" spellCheck={false} onChange={e => setNext(e.target.value)} />
            <small>Запишите его или сохраните в браузере. <button type="button" className="inline" onClick={() => setNext(invent())}>Придумать надёжный</button></small></label>
          {problem && <p className="error" role="alert"><Icon name="bad" size={16} />{problem}</p>}
          <div className="buttons"><Button type="submit" kind="main" busy={busy} disabled={!current || !next}>Сменить</Button><Button kind="quiet" onClick={() => setOpen(false)}>Отмена</Button></div>
        </form>
      )}
    </section>
  );
}
