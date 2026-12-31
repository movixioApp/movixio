// The app's tab bar on a phone: Главная, Поиск, Загрузки, Моё, Ещё at the bottom, where the thumb is. It is Lampa's
// own bottom bar with other contents: the same element (Lampa's layout keeps every page above it, and beside it in
// landscape, where it stands on the right) and the same floating panel (Lampa's glass style when that is on).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { N, T } from '../i18n';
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

const LABELS: Record<Tab, string> = { main: N('Главная'), search: N('Поиск'), downloads: N('Загрузки'), mine: N('Моё'), more: N('Ещё') };

function page(): any {
  try {
    return Lampa.Activity.active() || {};
  } catch (e) {
    return {};
  }
}

function component(): string {
  return page().component || '';
}

/** Something of Lampa's lies over the page. */
function covered(): boolean {
  return /\b(?:settings|search|selectbox|menu)--open\b/.test(document.body.className);
}

/** The tab of the open page pressed once more: the page goes to its top. */
function pageTop() {
  const list = document.querySelector('.activity--active .scroll:not(.scroll--horizontal)') as HTMLElement | null;
  if (!list || !list.scrollTop) return;
  if (list.scrollTop > window.innerHeight * 4) list.scrollTop = window.innerHeight * 2; // it does not run past for seconds
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  list.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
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
    const own = (window as any).MxTabs;
    if (own && own.back(tab)) return; // (movixio-ui: that page is open under this one)
    if (tab === 'main') {
      if (c === 'main') return covered() ? undefined : pageTop();
      if (!menuItem('main')) {
        const src = Lampa.Storage.field('source');
        Lampa.Activity.push({ url: '', title: Lampa.Lang.translate('title_main'), component: 'main', source: src });
      }
    } else if (tab === 'search') {
      const open = document.body.classList.contains('search--open'); // a second one lay over the first, empty
      if (open) (document.querySelector('.search .simple-keyboard-input') as HTMLElement | null)?.focus();
      else Lampa.Search.open();
    } else if (tab === 'downloads') {
      if (!downloadsOnTop()) openDownloads();
      else if (!covered()) pageTop();
    } else if (tab === 'mine') {
      if (MINE.indexOf(c) >= 0) return covered() ? undefined : pageTop();
      if (!menuItem('favorite')) Lampa.Activity.push({ url: '', title: T('Избранное'), component: 'bookmarks', page: 1 });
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
  const [tab, light] = useState<Tab | ''>(tabOf(component()) || 'main');
  const lit = useRef(tab);
  const setTab = (t: Tab) => {
    lit.current = t;
    light(t);
  };
  const unread = useUnread();
  useEffect(() => {
    const update = () => {
      const a = page();
      const c = a.component || '';
      const t = tabOf(c);
      if (t) setTab(t);
      else if (a.activity) { // a page of no tab stays with the one it was opened from, after «Назад» as well
        const back = (window as any).MxBack; // the site's look: «Назад» leads to the search from here
        if (back && back.searched && back.searched(a)) a.activity.mxdTab = 'search';
        if (a.activity.mxdTab) setTab(a.activity.mxdTab);
        else a.activity.mxdTab = lit.current;
      }
      document.body.classList.toggle('mx-can-back', !!c && ROOTS.indexOf(c) < 0);
      document.body.classList.toggle('mx-page-dl', c === 'movixio_downloads'); // it has a large title of its own
    };
    // a page opened from the menu belongs to "Ещё" (or to the tab the design plugin opens it from: a chip on
    // Главная); Главная and Избранное there are tabs of their own
    const menu = (e: any) => {
      if (!e || e.type !== 'action') return;
      if (e.action === 'main') setTab('main');
      else if (e.action === 'favorite' || e.action === 'history') setTab('mine');
      else if (e.action) setTab(((window as any).MovixioTab as Tab) || 'more');
    };
    const activity = () => setTimeout(update, 0);
    Lampa.Listener.follow('activity', activity);
    Lampa.Listener.follow('menu', menu);
    const settle = () => flushSync(update); // the site's look is about to show the new page (movixio-ui, move.js)
    window.addEventListener('mx-settle', settle);
    const iv = setInterval(update, 1000); // back and forward move without an event on some Lampa versions
    update();
    return () => {
      clearInterval(iv);
      window.removeEventListener('mx-settle', settle);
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
    <nav className="navigation-bar__body mxd-tabs" aria-label={T('Разделы')}>
      {(['main', 'search', 'downloads', 'mine', 'more'] as Tab[]).map((t) => (
        <button key={t} type="button" className={'mxd-tab' + (tab === t ? ' is-on' : '')} aria-current={tab === t ? 'page' : undefined}
          onClick={() => press(t)}>
          <span className="mxd-tab__ico">
            {t === 'downloads' ? <DownloadsIcon /> : ICONS[t]}
            {t === 'more' && unread && <span className="mxd-tab__dot" />}
          </span>
          <span className="mxd-tab__label">{T(LABELS[t])}</span>
        </button>
      ))}
    </nav>
  );
}

/** The keyboard takes the bottom of the screen: the bar steps aside instead of riding on top of it. */
function watchKeyboard(bar: HTMLElement) {
  const tall: Record<number, number> = {}; // the window's height without a keyboard, by its width
  const check = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // a keyboard is there while a text field has the focus: a lower window without one is a turned or a shared screen
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
    if (!typing || !(tall[w] > h)) tall[w] = h;
    const kb = h < tall[w] * 0.75;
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
