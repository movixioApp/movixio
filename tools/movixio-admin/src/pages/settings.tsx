import { useEffect, useState, type ReactNode } from 'react';
import { Address, Check, pictures, tmdb } from '../address';
import { post, useData, type SettingsState as State, type Values } from '../api';
import { Link } from '../nav';
import { Button, Command, Loading, Notice, Row, Secret, Select, Switch, Text } from '../ui';

type Changes = Partial<Record<keyof Values, string | boolean>>;
type Answer = { ok: boolean; errors?: Record<string, string>; state?: State; file?: 'broken' | 'closed'; line?: number };

const wrong: Record<string, Record<string, string>> = {
  tmdbKey: { format: 'Это не похоже на ключ «API Key» (v3): нужны 32 символа, цифры и буквы от a до f' },
  tmdbHost: { format: 'Нужен адрес без https://, например api.example.com' },
  images: { format: 'Адрес должен начинаться с http:// или https://' },
  telegramToken: { format: 'Это не похоже на токен бота', empty: 'Нужен токен бота от @BotFather', token: 'Telegram не принял этот токен' },
  telegramProxy: { format: 'Нужен вид socks5://адрес:порт или http://адрес:порт, без логина и пароля', unreachable: 'Telegram не ответил. Если он закрыт для этого сервера, укажите работающий прокси' },
};

export function Settings() {
  const { data: d, lost, setData } = useData<State>('/settings');
  const [changes, setChanges] = useState<Changes>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<ReactNode>(null);
  const dirty = Object.keys(changes).length > 0;

  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [dirty]);

  if (!d) return <><h1>Настройки</h1><Loading lost={lost} rows={6} /></>;
  const v = d.values;
  const set = <K extends keyof Values>(id: K, value: string | boolean | undefined) => {
    setSaid(null);
    setErrors(e => { const { [id]: _, ...rest } = e; return rest; });
    setChanges(c => { const next = { ...c, [id]: value }; if (value === undefined || value === v[id]) delete next[id]; return next; });
  };
  const flag = (id: 'telegram' | 'requireLogin' | 'adult' | 'respectBlocked' | 'transcoding' | 'diagnostics') => (changes[id] ?? v[id]) as boolean;
  const text = (id: 'tmdbHost' | 'images' | 'telegramProxy') => (changes[id] ?? v[id]) as string;
  const error = (id: string) => errors[id] && (wrong[id]?.[errors[id]] ?? 'Это значение не подходит');

  const save = async () => {
    setBusy(true); setSaid(null); setErrors({});
    try {
      const r = await post<Answer>('/settings', changes);
      if (r.ok && r.state) { setData(r.state); setChanges({}); setSaid(<Notice level="ok">Сохранено.{r.state.restart ? ' Часть настроек заработает после перезапуска.' : ' Уже работает.'}</Notice>); }
      else if (r.errors) setErrors(r.errors);
      else setSaid(<Notice level="bad">{r.file === 'broken' ? <>Файл init.conf повреждён{r.line ? ` (строка ${r.line})` : ''}, поэтому сервер его не трогает. Исправьте файл или верните копию из папки database/backup/init.</> : 'Файл init.conf закрыт для записи.'}</Notice>);
    } catch { setSaid(<Notice level="bad">Сервер не ответил, настройки не сохранены.</Notice>); }
    setBusy(false);
  };

  return (
    <>
      <h1>Настройки</h1>
      <p className="lead">То, о чём спрашивал установщик. Менять можно в любой момент, прежний файл настроек сохраняется рядом.</p>
      {said}
      {d.restart && !said && <Notice level="warn" action={<Link to="server">К перезапуску</Link>}>Часть настроек заработает после перезапуска.</Notice>}

      <section>
        <header><h2>Описания и постеры</h2></header>
        <Row title="Адрес TMDB" note="Отсюда приходят названия, актёры и рейтинги. Зеркало нужно, если официальный адрес с сервера не открывается." error={error('tmdbHost')}>
          <Address label="Адрес TMDB" options={tmdb} value={text('tmdbHost')} onChange={x => set('tmdbHost', x)} placeholder="api.example.com" />
          <Check what="tmdb" value={changes.tmdbKey as string | undefined} names={tmdb} />
        </Row>
        <Row title="Ключ TMDB" error={error('tmdbKey')}
          note={<>Без своего ключа работает общий, он встроен в приложение Lampa. Им пользуются все, и он может перестать отвечать. Свой ключ бесплатный: <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">themoviedb.org</a>, поле «API Key».{text('tmdbHost') !== 'api.themoviedb.org' && <b> Владелец зеркала сможет увидеть ваш ключ.</b>}</>}>
          <Secret label="Ключ TMDB" saved={v.tmdbKey} value={changes.tmdbKey as string | undefined} onChange={x => set('tmdbKey', x)} empty="общий ключ" clear="пусто: общий ключ" invalid={!!errors.tmdbKey} />
        </Row>
        <Row title="Откуда брать картинки" note="Этот источник спрашивается первым. Если он не отвечает или обрывает картинку, сервер сам берёт её у остальных. Проверка покажет, какие открываются отсюда. Сроки и место на диске настраиваются в разделе «Кеш»." error={error('images')}>
          <Address label="Откуда брать картинки" options={pictures} value={text('images')} onChange={x => set('images', x)} placeholder="https://images.example.com" />
          <Check what="images" value={text('images')} names={pictures} />
        </Row>
      </section>

      <section>
        <header><h2>Вход зрителей</h2></header>
        {!d.can.telegram ? <p className="hint">Модуль аккаунтов на этом сервере выключен.</p> : <>
          <Row title="Вход через Telegram" note={<>У каждого зрителя свои закладки, история и «Продолжить». Без входа всё это хранится только на его устройстве.{v.telegram && d.bot && <> Сейчас работает бот <b>@{d.bot}</b>.</>}</>}>
            <Switch on={flag('telegram')} label="Вход через Telegram" onChange={x => set('telegram', x)} />
          </Row>
          {flag('telegram') && <>
            <Row title="Токен бота" note="Его выдаёт @BotFather в Telegram. Перед сохранением сервер проверит токен." error={error('telegramToken')}>
              <Secret label="Токен бота" saved={v.telegramToken} value={changes.telegramToken as string | undefined} onChange={x => set('telegramToken', x)} empty="123456789:AA…" invalid={!!errors.telegramToken} />
            </Row>
            <Row title="Прокси для Telegram" note="Нужен, только если Telegram с сервера не открывается. На фильмы не влияет. Если прокси стоит на этом же сервере, вместо 127.0.0.1 пишите host.docker.internal." error={error('telegramProxy')}>
              <Text label="Прокси для Telegram" value={text('telegramProxy')} onChange={x => set('telegramProxy', x)} placeholder="socks5://адрес:порт" invalid={!!errors.telegramProxy} />
            </Row>
            <Row title="Просить войти перед просмотром" note="Это экран в приложении. От посторонних сам сервер он не закрывает.">
              <Switch on={flag('requireLogin')} label="Просить войти перед просмотром" onChange={x => set('requireLogin', x)} />
            </Row>
          </>}
        </>}
      </section>

      <section>
        <header><h2>Что показывать</h2></header>
        <Row title="Скрывать закрытое по требованию правообладателей" note="Фильмы и сериалы из списка CUB не будут открываться.">
          <Switch on={flag('respectBlocked')} label="Скрывать закрытое по требованию правообладателей" onChange={x => set('respectBlocked', x)} />
        </Row>
        {d.can.adult && <Row title="Разделы 18+" note="Появятся у всех зрителей этого сервера. Заработает после перезапуска.">
          <Switch on={flag('adult')} label="Разделы 18+" onChange={x => set('adult', x)} />
        </Row>}
      </section>

      <section>
        <header><h2>Видео</h2></header>
        <Row title="Перекодировать видео на сервере" wide={!d.can.transcoding}
          note={d.can.transcoding ? 'Сервер сжимает фильм до 1080p, 720p или 480p под интернет зрителя. Один зритель занимает видеокарту или 2–4 ядра процессора.' : 'Служба перекодирования не установлена. Её добавляет установщик, он же подключит видеокарту. Он задаст все вопросы заново, а то, что вы меняли в панели, вернётся к обычному:'}>
          {d.can.transcoding ? <Switch on={flag('transcoding')} label="Перекодировать видео на сервере" onChange={x => set('transcoding', x)} /> : <Command text="sudo bash /opt/movixio/install.sh --reconfigure" />}
        </Row>
      </section>

      <section>
        <header><h2>Отчёты об ошибках</h2></header>
        <Row title="Отправлять отчёты разработчикам"
          note="Раз в час, если были ошибки: тип ошибки, имена функций, версия, система, число ядер, память, время работы и случайный номер установки. Получатель видит и хранит 90 дней адрес этого сервера. Тексты ошибок, названия фильмов, зрители, настройки и пароли не отправляются.">
          <Switch on={flag('diagnostics')} label="Отправлять отчёты разработчикам" disabled={!d.can.diagnostics} onChange={x => set('diagnostics', x)} />
        </Row>
      </section>

      <div className={`savebar${dirty ? ' up' : ''}`} inert={!dirty}>
        <span>{Object.keys(errors).length ? 'Проверьте отмеченные поля' : 'Есть несохранённые изменения'}</span>
        <Button kind="quiet" onClick={() => { setChanges({}); setErrors({}); }}>Отменить</Button>
        <Button kind="main" busy={busy} onClick={save}>Сохранить</Button>
      </div>
    </>
  );
}
