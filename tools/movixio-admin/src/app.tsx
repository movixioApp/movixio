import { useEffect, useState, type FormEvent } from 'react';
import { call, hasKey, post, setKey, signOut, whenClosed } from './api';
import { Link, usePage } from './nav';
import { Button, Command, Icon, type IconName } from './ui';
import { Cache } from './pages/cache';
import { Films } from './pages/films';
import { Overview } from './pages/overview';
import { Requests } from './pages/requests';
import { Server } from './pages/server';
import { Settings } from './pages/settings';
import { Sources } from './pages/sources';

const pages: [string, string, IconName, () => React.JSX.Element][] = [
  ['overview', 'Обзор', 'overview', Overview],
  ['films', 'Просмотры', 'films', Films],
  ['requests', 'Запросы', 'requests', Requests],
  ['sources', 'Источники', 'sources', Sources],
  ['cache', 'Кеш', 'cache', Cache],
  ['settings', 'Настройки', 'settings', Settings],
  ['server', 'Сервер', 'server', Server],
];
const file = (name: string) => import.meta.env.BASE_URL + name;

export function App() {
  const [signed, setSigned] = useState<boolean | null>(null);
  const page = usePage();
  const [id, title, , Page] = pages.find(p => p[0] === page) ?? pages[0];

  useEffect(() => {
    whenClosed(() => setSigned(false));
    let again = 0;
    const ask = () => call<{ signed: boolean }>('GET', '/me').then(r => setSigned(r.signed && hasKey())).catch(() => { again = window.setTimeout(ask, 3000); });
    ask();
    return () => clearTimeout(again);
  }, []);
  useEffect(() => { document.title = signed ? `${title} · Movixio` : 'Movixio: управление сервером'; }, [title, signed]);

  if (signed === null) return null;
  if (!signed) return <SignIn onDone={() => setSigned(true)} />;
  return (
    <div className="shell">
      <nav aria-label="Разделы">
        <a className="brand" href="/" title="Открыть сайт" target="_blank" rel="noopener"><img src={file('wordmark.png')} alt="Movixio" width="124" height="26" /></a>
        <div className="links">{pages.map(([to, name, icon]) => <Link key={to} to={to} current={to === id}><Icon name={icon} /><span>{name}</span></Link>)}</div>
        <button type="button" className="exit" onClick={signOut}><Icon name="exit" /><span>Выйти</span></button>
      </nav>
      <main key={id}><Page /></main>
    </div>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const enter = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setProblem('');
    try {
      const r = await post<{ ok: boolean; key?: string; problem?: string }>('/login', { password: password.trim() });
      if (r.ok) { setKey(r.key!); onDone(); return; }
      setProblem(r.problem === 'wait' ? 'Слишком много попыток. Подождите 15 минут.' : 'Пароль не подошёл.');
    } catch { setProblem('Сервер не ответил. Попробуйте ещё раз.'); }
    setBusy(false);
  };
  return (
    <main className="signin">
      <form onSubmit={enter}>
        <img src={file('mark.png')} alt="Movixio" width="64" height="54" />
        <h1>Управление сервером</h1>
        <input type="text" name="username" value="admin" autoComplete="username" readOnly hidden />
        <input className="text" type="password" name="password" autoFocus autoComplete="current-password" placeholder="Пароль" aria-label="Пароль" aria-invalid={!!problem} value={password} onChange={e => { setPassword(e.target.value); setProblem(''); }} />
        {problem && <p className="error" role="alert"><Icon name="bad" size={16} />{problem}</p>}
        <Button type="submit" kind="main" busy={busy} disabled={!password}>Войти</Button>
        <div className="where"><p>Пароль показал установщик. Посмотреть его ещё раз можно на сервере:</p><Command text="sudo cat /opt/movixio/config/passwd" /></div>
      </form>
    </main>
  );
}
