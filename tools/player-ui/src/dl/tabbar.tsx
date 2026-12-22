// The app's tab bar on a phone: Главная, Поиск, Загрузки, Моё, Ещё at the bottom, where the thumb is. It is Lampa's
// own bottom bar with other contents: the same element (Lampa's layout keeps every page above it, and beside it in
// landscape, where it stands on the right) and the same floating panel (Lampa's glass style when that is on).

import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { active, overall, useDl } from './native';
import { downloadsOnTop, openDownloads } from './page';
import { Ring } from './ui';

declare const Lampa: any;
declare const $: any;

type Tab = 'main' | 'search' | 'downloads' | 'mine' | 'more';

const MINE = ['bookmarks', 'favorite', 'watch_history'];
const ROOTS = ['main', 'movixio_downloads'].concat(MINE);

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

// own drawings; the class "f" is filled on the open tab
const ICONS: Record<Tab, ReactNode> = {
  main: <svg viewBox="0 0 24 24" {...S}><path className="f" d="M4 10.4 12 4l8 6.4V19a1.6 1.6 0 0 1-1.6 1.6H15v-5.4H9v5.4H5.6A1.6 1.6 0 0 1 4 19z" /></svg>,
  search: <svg viewBox="0 0 24 24" {...S}><circle cx="11" cy="11" r="6.6" /><path d="M16 16l4.2 4.2" /></svg>,
  downloads: <svg viewBox="0 0 24 24" {...S}><path d="M12 3.5v11M7.2 10 12 14.8 16.8 10M4.5 15.5V18a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-2.5" /></svg>,
  mine: <svg viewBox="0 0 24 24" {...S}><path className="f" d="M6.5 4.6A1.6 1.6 0 0 1 8.1 3h7.8a1.6 1.6 0 0 1 1.6 1.6V21L12 17.3 6.5 21z" /></svg>,
  more: (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5.5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="18.5" cy="12" r="1.9" />
    </svg>
  ),
};

const LABELS: Record<Tab, string> = { main: 'Главная', search: 'Поиск', downloads: 'Загрузки', mine: 'Моё', more: 'Ещё' };

function component(): string {
  try {
    const a = Lampa.Activity.active();
    return (a && a.component) || '';
  } catch (e) {
    return '';
  }
}

/** The tab of a page, '' for a page of none (a film, a category: the last tab stays lit). */
function tabOf(c: string): Tab | '' {
  if (c === 'main') return 'main';
  if (c === 'movixio_downloads') return 'downloads';
  if (MINE.indexOf(c) >= 0) return 'mine';
  return '';
}

/** Press one of Lampa's menu items: its own way to the page (parental control, the page reloaded when open). */
function menuItem(action: string): boolean {
  const el = document.querySelector('.menu .menu__item[data-action="' + action + '"]');
  if (!el) return false;
  $(el).trigger('hover:enter');
  return true;
}

function go(tab: Tab) {
  const c = component();
  try {
    if (tab === 'main') {
      if (c === 'main') return;
      if (!menuItem('main')) {
        const src = Lampa.Storage.field('source');
        Lampa.Activity.push({ url: '', title: Lampa.Lang.translate('title_main'), component: 'main', source: src });
      }
    } else if (tab === 'search') {
      Lampa.Search.open();
    } else if (tab === 'downloads') {
      if (!downloadsOnTop()) openDownloads();
    } else if (tab === 'mine') {
      if (MINE.indexOf(c) >= 0) return;
      if (!menuItem('favorite')) Lampa.Activity.push({ url: '', title: 'Избранное', component: 'bookmarks', page: 1 });
    } else {
      Lampa.Menu.toggle();
    }
  } catch (e) {
    try { console.warn('[movixio] tab', tab, e); } catch (x) { /* no console */ }
  }
}

function DownloadsIcon() {
  const s = useDl();
  const work = s.items.filter(active);
  const p = work.length ? work.reduce((a, x) => a + overall(x), 0) / work.length : 0;
  return (
    <>
      {ICONS.downloads}
      {work.length > 0 && <span className="mxd-tab__ring"><Ring value={p} /></span>}
      {work.length > 0 && <span className="mxd-tab__badge">{work.length > 99 ? '99+' : work.length}</span>}
    </>
  );
}

/** Lampa's bell is in the menu now: its unread dot goes on "Ещё". */
function useUnread(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const bell = document.querySelector('.head .notice--icon');
    if (!bell) return undefined;
    const read = () => setOn(bell.classList.contains('active'));
    read();
    const mo = new MutationObserver(read);
    mo.observe(bell, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  return on;
}

function TabBar() {
  const [tab, setTab] = useState<Tab | ''>(tabOf(component()) || 'main');
  const unread = useUnread();
  useEffect(() => {
    const update = () => {
      const c = component();
      const t = tabOf(c);
      if (t) setTab(t);
      document.body.classList.toggle('mx-can-back', !!c && ROOTS.indexOf(c) < 0);
      document.body.classList.toggle('mx-page-dl', c === 'movixio_downloads'); // it has a large title of its own
    };
    // a page opened from the menu belongs to "Ещё"; Главная and Избранное there are tabs of their own
    const menu = (e: any) => {
      if (!e || e.type !== 'action') return;
      if (e.action === 'main') setTab('main');
      else if (e.action === 'favorite' || e.action === 'history') setTab('mine');
      else if (e.action) setTab('more');
    };
    const activity = () => setTimeout(update, 0);
    Lampa.Listener.follow('activity', activity);
    Lampa.Listener.follow('menu', menu);
    const iv = setInterval(update, 1000); // back and forward move without an event on some Lampa versions
    update();
    return () => {
      clearInterval(iv);
      try {
        Lampa.Listener.remove('activity', activity);
        Lampa.Listener.remove('menu', menu);
      } catch (e) { /* gone */ }
    };
  }, []);

  const press = (t: Tab) => {
    if (t === 'main' || t === 'downloads' || t === 'mine') setTab(t);
    go(t);
  };

  return (
    <nav className="navigation-bar__body mxd-tabs" aria-label="Разделы">
      {(['main', 'search', 'downloads', 'mine', 'more'] as Tab[]).map((t) => (
        <button key={t} type="button" className={'mxd-tab' + (tab === t ? ' is-on' : '')} aria-current={tab === t ? 'page' : undefined}
          onClick={() => press(t)}>
          <span className="mxd-tab__ico">
            {t === 'downloads' ? <DownloadsIcon /> : ICONS[t]}
            {t === 'more' && unread && <span className="mxd-tab__dot" />}
          </span>
          <span className="mxd-tab__label">{LABELS[t]}</span>
        </button>
      ))}
    </nav>
  );
}

/** The keyboard takes the bottom of the screen: the bar steps aside instead of riding on top of it. */
function watchKeyboard(bar: HTMLElement) {
  let tallest = { portrait: 0, landscape: 0 };
  const check = () => {
    const key = window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    const h = window.innerHeight;
    if (h > tallest[key]) tallest = { ...tallest, [key]: h };
    const kb = h < tallest[key] * 0.75;
    if (bar.classList.contains('is-hidden') !== kb) {
      bar.classList.toggle('is-hidden', kb);
      try { Lampa.Layer.update(); } catch (e) { /* older Lampa */ }
    }
  };
  window.addEventListener('resize', check);
  check();
}

/**
 * Turns Lampa's bottom bar into the tab bar, for the whole run, in both orientations. Lampa makes its bar only when
 * it starts as a phone's screen: a phone held sideways (more than 1280 pixels across) starts as a TV's, and then the
 * bar is made here, where Lampa would put it (its page layout makes room for any .navigation-bar).
 */
export function initTabBar(): boolean {
  let bar = document.querySelector('.navigation-bar') as HTMLElement | null;
  if (!bar) {
    if (!document.body) return false;
    bar = document.createElement('div');
    bar.className = 'navigation-bar';
    document.body.appendChild(bar);
  }
  if (bar.classList.contains('mx-tabbar')) return true;
  bar.innerHTML = '';
  bar.classList.add('mx-tabbar');
  document.body.classList.add('mx-tabs');
  createRoot(bar).render(<TabBar />);
  watchKeyboard(bar);
  setTimeout(() => {
    try { Lampa.Layer.update(); } catch (e) { /* older Lampa */ }
  }, 50);
  return true;
}
