// The canvas's top bar: the wordmark, the sections, «Ещё» (every other section of Lampa's menu, in groups), search,
// «Смотреть вместе», the notices, settings, the profile (its menu: the account, «Моё», history, settings; or «Войти»).
// Transparent over the hero, glass once the page moves under it or a menu is open. A soft plate glides to the
// section under the pointer (Motion's shared layout); the keys walk it as Lampa's «mvx_top» place (movixio-ui), the
// white plate on the focused item; a menu takes the keys while it is open («mvx_pop»).

import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { bridge, useActivate, useBridgeValue, useClasses, useEvent, type Notices, type Profile, type Section } from './bridge';
import { Popover, PopItem, type PopoverApi } from './Popover';
import { Bell, Bookmark, Chevron, Clock, Gear, Keyboard, Login, Search, Shield, Together, User } from './icons';
import { openKeysHelp } from './KeysHelp';
import { T } from './i18n';

const NAV: [string, string][] = [
  ['main', T('Главная')],
  ['movie', T('Фильмы')],
  ['tv', T('Сериалы')],
  ['cartoon', T('Мультфильмы')],
  ['favorite', T('Моё')],
];

const GROUPS: [string, string][] = [
  ['watch', T('Смотреть')],
  ['find', T('Подобрать')],
  ['mine', T('Моё')],
  ['plug', T('Расширения')], // the plugins' buttons of Lampa's own top bar
  ['service', T('Служебное')],
];

const PILL = { type: 'spring' as const, duration: 0.35, bounce: 0.15 };

type Menu = { kind: 'more' | 'me'; anchor: HTMLElement } | null;

function NavItem({
  id,
  label,
  active,
  lit,
  onLight,
  onPress,
  more,
  open,
}: {
  id: string;
  label: string;
  active: boolean;
  lit: boolean;
  onLight: (id: string | null) => void;
  onPress: (el: HTMLDivElement) => void;
  more?: boolean;
  open?: boolean;
}) {
  const ref = useActivate<HTMLDivElement>(onPress);
  useClasses(ref, { 'is-active': active, 'is-open': !!open });
  return (
    <div
      ref={ref}
      role={more ? 'button' : 'link'}
      tabIndex={-1}
      aria-current={active && !more ? 'page' : undefined}
      aria-haspopup={more ? 'dialog' : undefined}
      aria-expanded={more ? !!open : undefined}
      className={'mvx-top__item selector' + (more ? ' mvx-top__more' : '')}
      onPointerEnter={() => onLight(id)}
      onPointerLeave={() => onLight(null)}
    >
      {lit && <motion.span layoutId="mvx-top-pill" className="mvx-top__pill" transition={PILL} aria-hidden="true" />}
      <span className="mvx-top__label">{label}</span>
      {more && (
        <span className="mvx-top__chev" aria-hidden="true">
          <Chevron />
        </span>
      )}
      {active && <motion.span layoutId="mvx-top-dot" className="mvx-top__dot" transition={PILL} aria-hidden="true" />}
    </div>
  );
}

function Tool({
  label,
  onPress,
  children,
  className,
  expanded,
  active,
}: {
  label: string;
  onPress: (el: HTMLDivElement) => void;
  children: React.ReactNode;
  className?: string;
  expanded?: boolean;
  active?: boolean;
}) {
  const ref = useActivate<HTMLDivElement>(onPress);
  useClasses(ref, { 'is-active': !!active });
  return (
    <div
      ref={ref}
      role="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      aria-expanded={expanded}
      className={'mvx-top__tool selector' + (className ? ' ' + className : '')}
    >
      {children}
    </div>
  );
}

/** «Ещё»: Lampa's other sections (a feed, anime, the catalogue, history, torrents, other plugins' pages) in columns. */
/** How wide a column of «Ещё» is: its longest title, the icon before it and the edges. */
function columnWidth(titles: string[]): number {
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return 248;
  pen.font = '600 15px ' + (getComputedStyle(document.body).getPropertyValue('--mxu-text-font') || 'sans-serif');
  return Math.min(320, Math.max(176, Math.ceil(Math.max(0, ...titles.map((t) => pen.measureText(t).width))) + 62));
}

function MoreMenu({ anchor, section, onClose, handle }: { anchor: HTMLElement; section: string; onClose: () => void; handle: React.MutableRefObject<PopoverApi | null> }) {
  const b = bridge();
  const list: Section[] = b.sections ? b.sections() : [];
  const known = GROUPS.map(([id]) => id);
  const groups = GROUPS.map(([id, name]) => ({ id, name, items: list.filter((s) => (known.indexOf(s.group) >= 0 ? s.group : 'watch') === id) })).filter(
    (g) => g.items.length,
  );
  const cols = groups.map((g) => columnWidth(g.items.map((s) => s.title)));
  const width = cols.length ? cols.reduce((sum, w) => sum + w, 0) + (cols.length - 1) * 12 + 24 : 272;
  return (
    <Popover anchor={anchor} width={width} label={T('Все разделы')} className="mvx-more" onClose={onClose} handle={handle}>
      {(api) =>
        groups.length ? (
          <div className="mvx-more__cols" style={{ gridTemplateColumns: cols.map((w) => `minmax(0, ${w}fr)`).join(' ') }}>
            {groups.map((g) => (
              <section key={g.id} className="mvx-more__col" aria-label={g.name}>
                <h3 className="mvx-pop__kicker">{g.name}</h3>
                {g.items.map((s) => (
                  <PopItem
                    key={s.key}
                    active={!!s.action && s.action === section}
                    onPress={() => {
                      api.close();
                      if (b.openSection) b.openSection(s.key);
                    }}
                  >
                    <span className="mvx-pop__ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s.icon }} />
                    <span className="mvx-pop__text">{s.title}</span>
                  </PopItem>
                ))}
              </section>
            ))}
          </div>
        ) : (
          <p className="mvx-pop__empty">{T('Других разделов нет')}</p>
        )
      }
    </Popover>
  );
}

/** The profile's menu: who (or «Вы не вошли» and «Войти»), the account, «Моё», history, settings. */
function MeMenu({ anchor, profile, onClose, handle }: { anchor: HTMLElement; profile: Profile; onClose: () => void; handle: React.MutableRefObject<PopoverApi | null> }) {
  const b = bridge();
  const signed = profile.signed === undefined ? !!profile.letter : profile.signed;
  const history = (b.sections ? b.sections() : []).find((s) => s.action === 'history');
  return (
    <Popover anchor={anchor} width={300} align="end" label={T('Профиль')} className="mvx-me" onClose={onClose} handle={handle}>
      {(api) => {
        const act = (fn: () => void) => () => {
          api.close();
          fn();
        };
        return (
          <>
            <div className="mvx-me__head">
              <span className={'mvx-me__ava' + (profile.letter ? ' is-letter' : '')}>{profile.letter || <User />}</span>
              <span className="mvx-me__who">
                <b>{signed ? T('Мой профиль') : profile.has ? T('Вы не вошли') : T('Гость')}</b>
                <span>
                  {signed ? profile.sub || T('Синхронизация включена') : profile.has ? T('Закладки и история — на всех ваших устройствах') : T('Вход на этом сервере не настроен')}
                </span>
              </span>
            </div>
            {!signed && profile.has && (
              <PopItem className="mvx-me__login" onPress={act(() => (b.login ? b.login() : b.openProfile()))}>
                <Login />
                <span className="mvx-pop__text">{T('Войти')}</span>
              </PopItem>
            )}
            <div className="mvx-pop__sep" role="separator" />
            {signed && profile.has && b.openAccount && (
              <PopItem onPress={act(() => b.openAccount && b.openAccount())}>
                <span className="mvx-pop__ico">
                  <Shield />
                </span>
                <span className="mvx-pop__text">{T('Аккаунт и вход')}</span>
              </PopItem>
            )}
            <PopItem onPress={act(() => b.go('favorite'))}>
              <span className="mvx-pop__ico">
                <Bookmark />
              </span>
              <span className="mvx-pop__text">{T('Моё')}</span>
            </PopItem>
            {history && (
              <PopItem onPress={act(() => b.openSection && b.openSection(history.key))}>
                <span className="mvx-pop__ico">
                  <Clock />
                </span>
                <span className="mvx-pop__text">{T('История просмотров')}</span>
              </PopItem>
            )}
            <PopItem onPress={act(() => b.go('settings'))}>
              <span className="mvx-pop__ico">
                <Gear />
              </span>
              <span className="mvx-pop__text">{T('Настройки')}</span>
            </PopItem>
            <PopItem onPress={act(openKeysHelp)}>
              <span className="mvx-pop__ico">
                <Keyboard />
              </span>
              <span className="mvx-pop__text">{T('Клавиши')}</span>
              <kbd className="mvx-pop__kbd">?</kbd>
            </PopItem>
          </>
        );
      }}
    </Popover>
  );
}

const NO_NOTICES: Notices = { has: false, unread: false };

export function TopBar() {
  const page = useBridgeValue('page', () => bridge().page());
  // only crossing the line re-renders the bar (it was every pixel of every glide)
  const scrolled = useBridgeValue('scroll', () => bridge().scrollY() > 24);
  const [hover, setHover] = useState<string | null>(null);
  const [profile, setProfile] = useState(() => bridge().profile());
  const [together, setTogether] = useState(() => bridge().hasTogether());
  const [notices, setNotices] = useState<Notices>(() => {
    const b = bridge();
    return b.notices ? b.notices() : NO_NOTICES;
  });
  const [menu, setMenu] = useState<Menu>(null);
  const handle = useRef<PopoverApi | null>(null);
  const refresh = () => {
    const b = bridge();
    setProfile(b.profile());
    // «Смотреть вместе» is another plugin's head button: once seen it stays (the head may be redrawn meanwhile)
    setTogether((on) => on || b.hasTogether());
    if (b.notices) setNotices(b.notices());
  };
  useEvent('page', refresh);
  useEvent('head', refresh);
  useEvent<Notices>('notices', (n) => setNotices(n || NO_NOTICES));
  const searchRef = useActivate<HTMLDivElement>(() => bridge().go('search'));
  useClasses(searchRef, { 'is-active': page.section === 'search' });

  const toggle = (kind: 'more' | 'me') => (el: HTMLElement) => {
    if (menu && menu.kind === kind && handle.current) handle.current.close();
    else setMenu({ kind, anchor: el });
  };
  const close = () => setMenu(null);

  const section = page.section;
  const inNav = NAV.some(([id]) => id === section);
  const inMore = !!section && !inNav && section !== 'search' && section !== 'settings';
  const solid = scrolled || section === 'search' || section === 'settings' || !!menu;
  const lit = hover ?? (inNav ? section : inMore ? 'more' : null);
  const signed = profile.signed === undefined ? !!profile.letter : profile.signed;
  const b = bridge();

  return (
    <header className={'mvx-top' + (solid ? ' is-solid' : '') + (page.full ? ' is-title' : '')} aria-label="Movixio">
      <div className="mvx-top__glass" aria-hidden="true" />
      <div className="mvx-top__row">
        <button type="button" className="mvx-top__logo" aria-label={T('Movixio — на главную')}
          onMouseDown={(e) => e.preventDefault() /* Enter on a film later pressed it: the button had kept the browser's focus */}
          onClick={() => bridge().go('main')}>
          <img src={b.assets + 'wordmark.png'} alt="Movixio" width={120} height={25} draggable={false} />
        </button>
        <nav className="mvx-top__nav" aria-label={T('Разделы')}>
          {NAV.map(([id, label]) => (
            <NavItem key={id} id={id} label={label} active={section === id} lit={lit === id} onLight={setHover} onPress={() => bridge().go(id)} />
          ))}
          {b.sections && (
            <NavItem
              id="more"
              label={T('Ещё')}
              more
              open={menu?.kind === 'more'}
              active={inMore}
              lit={lit === 'more'}
              onLight={setHover}
              onPress={toggle('more')}
            />
          )}
        </nav>
        <div className="mvx-top__tools">
          <div ref={searchRef} role="button" tabIndex={-1} className="mvx-top__search selector" aria-label={T('Поиск')}>
            <Search />
            <span>{T('Поиск')}</span>
            <kbd aria-hidden="true">/</kbd>
          </div>
          {together && (
            <Tool label={T('Смотреть вместе')} onPress={() => bridge().together()}>
              <Together />
            </Tool>
          )}
          {notices.has && (
            <Tool
              label={notices.unread ? T('Уведомления: есть новые') : T('Уведомления')}
              onPress={() => {
                const x = bridge();
                if (x.openNotices) x.openNotices();
              }}
              className="mvx-top__bell"
            >
              <Bell />
              {notices.unread && <i className="mvx-top__badge" aria-hidden="true" />}
            </Tool>
          )}
          <Tool label={T('Настройки')} onPress={() => bridge().go('settings')} active={section === 'settings'}>
            <Gear />
          </Tool>
          <Tool
            label={signed ? T('Профиль') : T('Войти')}
            onPress={toggle('me')}
            expanded={menu?.kind === 'me'}
            active={menu?.kind === 'me'}
            className="mvx-top__me"
          >
            {profile.letter ? <span className="mvx-top__ava">{profile.letter}</span> : <User />}
          </Tool>
        </div>
      </div>
      <AnimatePresence>
        {menu?.kind === 'more' && <MoreMenu key="more" anchor={menu.anchor} section={section} onClose={close} handle={handle} />}
        {menu?.kind === 'me' && <MeMenu key="me" anchor={menu.anchor} profile={profile} onClose={close} handle={handle} />}
      </AnimatePresence>
    </header>
  );
}
