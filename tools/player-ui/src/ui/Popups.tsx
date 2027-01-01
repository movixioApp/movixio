import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  actions, airedEpisode, back, cardSeasons, askSources, checkingReleases, episodes, extras, field, fullEpisodes, genericName,
  openPanelMenu, episodeOnScreen, goToEpisode, ownMenu, pick, pickTrack, playEpisode, playingEpisode, runExtra, searchEpisode, seasonMeta, seasonsKnown, stay, storage,
  t, takeVoice, voices, watchedPercent, type Episode, type Menu, type MenuItem, type SeasonMeta, type Snapshot, type Voice,
} from '../lampa/bridge';
import { barsNow, setBars, view, type Bars } from '../lampa/bars';
import { day, EPISODES, langName, N, num, placeText, T, Tn } from '../i18n';
import { stopCast } from '../lampa/cast';
import { setStats, statsOn } from '../stats';
import { Bars as BarsIcon, Cast, Check, ChevronLeft, ChevronRight, Close, Flow, More, Play, Quality, Size, Speed, Spinner, Stats, Together } from './icons';
import { pictureLabel, qualityValue, qualityView, type QualityRow } from './quality';
import { cls } from './util';

// ------------------------------------------------------------------ shared pieces

/**
 * A popup above the controls; on phones a sheet from the bottom edge (the grip and the title only show there) that
 * follows a finger pulling it down and goes away past a third of its height or on a flick.
 */
function Popup({ kind, title, closable, onClose, children }: {
  kind: string; title?: string; closable?: boolean; onClose(): void; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    const el = box.current;
    if (!el || !el.closest('.lpx--phone') || (e.target as Element).closest('.lpx-pop__close')) return;
    drag.current = { id: e.pointerId, y: e.clientY, t: performance.now(), dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    el.style.transition = 'none';
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !box.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    box.current.style.transform = 'translate3d(0,' + d.dy + 'px,0)';
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = box.current;
    if (!d || d.id !== e.pointerId || !el) return;
    drag.current = null;
    el.style.transition = '';
    const speed = d.dy / Math.max(1, performance.now() - d.t);
    if (d.dy > el.offsetHeight / 3 || (d.dy > 24 && speed > 0.45)) {
      el.style.transform = 'translate3d(0,100%,0)';
      onClose();
    } else {
      el.style.transform = '';
    }
  };

  return (
    <div ref={box} className={'lpx-pop lpx-pop--' + kind} data-pop="" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
      <div className="lpx-pop__grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span className="lpx-pop__grip" />
        {title && <div className="lpx-pop__head">{title}</div>}
        {closable && (
          <button type="button" tabIndex={-1} className="lpx-pop__close" aria-label={T('Закрыть')} onClick={onClose}><Close /></button>
        )}
      </div>
      <div className="lpx-pop__body">{children}</div>
    </div>
  );
}

interface Label {
  title: string;
  note: string;
}

/** "2 / Русский / Дубляж, Студия / 6 Ch" from Lampa's track menu -> Русский + "Дубляж, Студия · 6 Ch". */
function trackLabel(it: MenuItem): Label {
  const parts = it.title.split(' / ').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1 && /^\d+$/.test(parts[0])) parts.shift();
  let title = parts.shift() || it.title;
  if (/^[a-z]{2,3}$/i.test(title)) title = langName(title);
  return { title: title.charAt(0).toUpperCase() + title.slice(1), note: [...parts, it.note].filter(Boolean).join(' · ') };
}

/** Rows of a list on their way: the places of a title and a line under it. */
function BoneRows({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="lpx-item lpx-item--bone" aria-hidden="true">
          <span className="lpx-item__body">
            <span className="lpx-bone" style={{ width: 62 - (i % 3) * 11 + '%' }} />
            <span className="lpx-bone lpx-bone--thin" style={{ width: 38 + (i % 2) * 9 + '%' }} />
          </span>
        </span>
      ))}
    </>
  );
}

function plainLabel(it: MenuItem): Label {
  return { title: it.title, note: it.note };
}

function Rows({ menu, onPick, label = plainLabel, tv = 'm' }: {
  menu: Menu; onPick(it: MenuItem): void; label?(it: MenuItem): Label; /** focus keys' prefix (ui/tv.ts) */ tv?: string;
}) {
  return (
    <>
      {menu.items.map((it) => {
        if (it.separator) return <div key={it.key} className="lpx-sect">{it.title}</div>;
        const l = label(it);
        const mark = !menu.nomark && it.selected && !it.checkbox;
        return (
          <button
            key={it.key}
            type="button"
            tabIndex={-1}
            data-tv={it.disabled ? undefined : tv + ':' + it.key}
            className={cls('lpx-item', mark && 'is-selected', it.disabled && 'is-disabled', it.checkbox && 'lpx-item--switch')}
            onClick={() => onPick(it)}
          >
            {mark && <span className="lpx-item__check"><Check /></span>}
            <span className="lpx-item__body">
              <span className="lpx-item__title">
                {l.title}
                {l.note && <span className="lpx-item__note">{l.note}</span>}
              </span>
              {it.subtitle && <span className="lpx-item__sub">{it.subtitle}</span>}
            </span>
            {it.checkbox && <span className={cls('lpx-switch', it.checked && 'is-on')} />}
          </button>
        );
      })}
    </>
  );
}

function QualityRows({ menu, onPick }: { menu: Menu; onPick(it: MenuItem): void }) {
  const view = qualityView(menu);
  // the list grows while it is open: a source keeps the remote's focus wherever its row goes
  const id = (r: QualityRow) => (r.item.raw && r.item.raw.instance && r.item.raw.instance.mx_other ? r.item.raw.instance.mx_online : r.item.key);
  const draw = (r: QualityRow) => (
    <button
      key={id(r)}
      type="button"
      tabIndex={-1}
      data-tv={r.item.disabled ? undefined : 'q:' + id(r)}
      className={cls('lpx-item', r.item.selected && 'is-selected', r.item.disabled && 'is-disabled')}
      onClick={() => onPick(r.item)}
    >
      {r.item.selected && <span className="lpx-item__check"><Check /></span>}
      <span className="lpx-item__body">
        <span className="lpx-item__title">
          {r.title}
          {r.note && <span className="lpx-item__note">{r.note}</span>}
        </span>
        {r.more && <span className="lpx-item__sub">{r.more}</span>}
      </span>
      {r.more && <ChevronRight />}
    </button>
  );
  return (
    <>
      {view.own && <div className="lpx-sect">{view.own}</div>}
      {view.top.map(draw)}
      {view.releases.length > 0 && <div className="lpx-sect lpx-sect--gap">{T('Раздачи')}</div>}
      {view.releases.map(draw)}
      {view.online.length > 0 && <div className="lpx-sect lpx-sect--gap">{T('Онлайн-источники')}</div>}
      {view.online.map(draw)}
      {view.compressed.length > 0 && <div className="lpx-sect lpx-sect--gap">{T('Сжатие на сервере')}</div>}
      {view.compressed.map(draw)}
      {checkingReleases() && <BoneRows n={2} />}
    </>
  );
}

// ------------------------------------------------------------------ audio and subtitles

const SUB_SIZES: [string, string, string][] = [
  ['small', 'settings_param_subtitles_size_small', N('Мелкий')],
  ['normal', 'settings_param_subtitles_size_normal', N('Обычный')],
  ['large', 'settings_param_subtitles_size_bigger', N('Крупный')],
];

/** A voice of another release: its language and studio, the release under them. */
function VoiceRow({ v, onPick }: { v: Voice; onPick(): void }) {
  return (
    <button type="button" tabIndex={-1} data-tv={'v:' + v.id} className={cls('lpx-item', v.on && 'is-selected')} aria-busy={v.on} onClick={onPick}>
      {v.on && <span className="lpx-item__check lpx-item__check--wait"><Spinner /></span>}
      <span className="lpx-item__body">
        <span className="lpx-item__title">
          {v.lang ? langName(v.lang) : v.name || T('Другая дорожка')}
          {v.lang && v.name && <span className="lpx-item__note">{v.name}</span>}
        </span>
        {v.release && <span className="lpx-item__sub">{v.release}</span>}
      </span>
    </button>
  );
}

export function AudioSubsPopup({ lists, releases, onClose }: { /** Snapshot.lists */ lists: number; /** Snapshot.releases */ releases: number; onClose(): void }) {
  const [tracks, setTracks] = useState<Menu | null>(() => openPanelMenu('tracks'));
  const [subs, setSubs] = useState<Menu | null>(() => openPanelMenu('subs'));
  const [size, setSize] = useState(() => storage('subtitles_size', 'normal'));

  // the lists change under an open popup; the wait skips the stream's own list, which is replaced at once
  const seen = useRef(lists);
  useEffect(() => {
    if (seen.current === lists) return undefined;
    const timer = setTimeout(() => {
      seen.current = lists;
      const audio = openPanelMenu('tracks');
      const text = openPanelMenu('subs');
      if (audio) setTracks(audio);
      if (text) setSubs(text);
    }, 60);
    return () => clearTimeout(timer);
  }, [lists]);

  // the other releases' voices: the first look has the server check more of them
  const other = useMemo(() => voices(true), [lists, releases]);
  const coming = !!other && other.list.some((v) => v.on);

  const choose = (name: 'tracks' | 'subs', set: (m: Menu) => void) => (it: MenuItem) => {
    if (name === 'tracks') stay(it.key);
    const m = pickTrack(name, it);
    if (m) set(m);
  };

  const more = !!other && (other.list.length > 0 || other.busy);
  if (!tracks && !subs && !more) {
    return <Popup kind="audio" title={T('Аудио и субтитры')} onClose={onClose}><div className="lpx-empty">{T('Других дорожек нет')}</div></Popup>;
  }
  return (
    <Popup kind={(tracks || more) && subs ? 'audio' : 'audio lpx-pop--single'} title={T('Аудио и субтитры')} onClose={onClose}>
      {(tracks || more) && (
        <div className="lpx-col">
          <div className="lpx-sect">{T('Аудио')}</div>
          <div className="lpx-scroll">
            {tracks && <Rows menu={coming ? { ...tracks, nomark: true } : tracks} onPick={choose('tracks', setTracks)} label={trackLabel} tv="a" />}
            {!tracks && other && other.now && (
              <button type="button" tabIndex={-1} data-tv="a:now" className={cls('lpx-item', !coming && 'is-selected')} onClick={() => stay()}>
                {!coming && <span className="lpx-item__check"><Check /></span>}
                <span className="lpx-item__body">
                  <span className="lpx-item__title">
                    {other.now.lang ? langName(other.now.lang) : other.now.name || T('Дорожка этого видео')}
                    {other.now.lang && other.now.name && <span className="lpx-item__note">{other.now.name}</span>}
                  </span>
                </span>
              </button>
            )}
            {more && other && (
              <>
                <div className="lpx-sect lpx-sect--gap">{T('Другие озвучки')}</div>
                {other.list.map((v) => <VoiceRow key={v.id} v={v} onPick={() => takeVoice(v.id)} />)}
                {other.busy && <BoneRows n={other.list.length ? 1 : 3} />}
              </>
            )}
          </div>
        </div>
      )}
      {subs && (
        <div className="lpx-col">
          <div className="lpx-sect">{T('Субтитры')}</div>
          <div className="lpx-scroll"><Rows menu={subs} onPick={choose('subs', setSubs)} label={trackLabel} tv="s" /></div>
          <div className="lpx-sizes">
            <span className="lpx-sizes__label">{T('Размер')}</span>
            <span className="lpx-seg" role="radiogroup" aria-label={T('Размер субтитров')}>
              {SUB_SIZES.map(([value, key, fallback], i) => (
                <button
                  key={value}
                  type="button"
                  tabIndex={-1}
                  role="radio"
                  aria-checked={size === value}
                  data-tv={'sz:' + value}
                  title={t(key, T(fallback))}
                  className={cls('lpx-seg__opt', size === value && 'is-on')}
                  onClick={() => { actions.subtitleSize(value); setSize(value); }}
                >
                  <span style={{ fontSize: 0.75 + i * 0.1875 + 'em' }}>A</span>
                </button>
              ))}
            </span>
          </div>
        </div>
      )}
    </Popup>
  );
}

// ------------------------------------------------------------------ settings

const SPEEDS = ['0.25', '0.50', '0.75', 'default', '1.25', '1.50', '1.75', '2'];
const SIZES = ['default', 'cover', 'fill', 's115', 's130', 'v115', 'v130'];

function speedLabel(v: string) {
  return v === 'default' ? T('Обычная##скорость') : num(parseFloat(v)) + '×';
}

function sizeLabel(v: string) {
  return t('player_size_' + v + '_title', v === 'default' ? T('По умолчанию') : v);
}

function speedMenu(): Menu {
  const sel = storage('player_speed', 'default');
  return ownMenu({
    title: t('player_video_speed', T('Скорость')),
    items: SPEEDS.map((v) => ({ title: speedLabel(v), value: v, selected: v === sel })),
    onSelect: (a: any) => actions.speed(a.value),
  });
}

/** The viewer's own size ('': none). */
function ownSize(zoom: number): string {
  return zoom > 0 ? Math.round(zoom * 100) + '\u00a0%' : '';
}

function sizeMenu(zoom: number, onTune?: () => void): Menu {
  const sel = zoom > 0 ? 'own' : storage('player_size', 'default');
  const v = onTune ? view() : null;
  return ownMenu({
    title: t('player_video_size', T('Размер видео')),
    items: [
      ...(v && v.free ? [{ title: T('Подобрать стрелками'), subtitle: T('Картинка меняется сразу, на ваших глазах'), value: 'own', selected: sel === 'own' }] : []),
      ...SIZES.map((x) => ({ title: sizeLabel(x), subtitle: t('player_size_' + x + '_descr', ''), value: x, selected: x === sel })),
    ],
    onSelect: (a: any) => (a.value === 'own' && onTune ? onTune() : actions.size(a.value)),
  });
}

const BARS: [Bars, string, string][] = [
  ['cut', N('Убирать'), N('Картинка крупнее, её пропорции те же')],
  ['here', N('Вернуть в этом видео'), N('Если плеер обрезал лишнее')],
  ['never', N('Никогда не убирать'), N('Во всех видео, как в файле')],
];

function barsMenu(): Menu {
  const sel = barsNow();
  return ownMenu({
    title: T('Чёрные полосы'),
    items: BARS.map(([value, title, subtitle]) => ({ title: T(title), subtitle: T(subtitle), value, selected: value === sel })),
    onSelect: (a: any) => setBars(a.value),
  });
}

interface Row {
  id: string;
  icon: ReactNode;
  label: string;
  value: string;
  open(): Menu | null;
}

function selectedTitle(m: Menu | null): string {
  const it = m && m.items.find((i) => i.selected);
  return it ? it.title + (it.note ? ' ' + it.note : '') : '';
}

function qualityMenu(): Menu | null {
  const m = openPanelMenu('quality');
  return m ? { ...m, kind: 'quality' } : null;
}

function buildRows(panelQuality: string, hasFlow: boolean, zoom: number, onTune?: () => void): Row[] {
  const rows: Row[] = [];
  const quality = qualityMenu();
  if (quality) {
    rows.push({ id: 'quality', icon: <Quality />, label: t('player_quality', T('Качество')), value: qualityValue(quality, panelQuality), open: () => { askSources(); return qualityMenu(); } });
  }
  if (hasFlow) {
    const flow = openPanelMenu('flow');
    if (flow) rows.push({ id: 'flow', icon: <Flow />, label: t('player_flow', T('Поток')), value: selectedTitle(flow), open: () => openPanelMenu('flow') });
  }
  rows.push({ id: 'speed', icon: <Speed />, label: T('Скорость'), value: speedLabel(storage('player_speed', 'default')), open: speedMenu });
  rows.push({ id: 'size', icon: <Size />, label: t('player_video_size', T('Размер видео')), value: ownSize(zoom) || sizeLabel(storage('player_size', 'default')), open: () => sizeMenu(zoom, onTune) });
  const bars = barsNow();
  if (bars) rows.push({ id: 'bars', icon: <BarsIcon />, label: T('Чёрные полосы'), value: bars === 'cut' ? T('Убраны') : T('На месте'), open: barsMenu });
  extras().forEach((x) => {
    rows.push({
      id: x.id,
      icon: x.icon ? <span className="lpx-ico lpx-ico--foreign" dangerouslySetInnerHTML={{ __html: x.icon }} /> : <More />,
      label: x.title,
      value: '',
      open: () => runExtra(x),
    });
  });
  const stats = statsOn();
  rows.push({ id: 'stats', icon: <Stats />, label: T('Статистика для разработчиков'), value: stats ? T('Вкл') : T('Выкл'), open: () => { setStats(!stats); return null; } });
  rows.push({ id: 'more', icon: <More />, label: T('Другие настройки'), value: '', open: () => openPanelMenu('settings') });
  return rows;
}

/** Moving to a menu that is already open lower in the stack (Lampa reopens a parent by showing it again) pops back to it. */
function goTo(stack: Menu[], m: Menu): Menu[] {
  const i = stack.findIndex((x) => x.title === m.title);
  return i >= 0 ? [...stack.slice(0, i), { ...m, kind: stack[i].kind }] : [...stack, m];
}

export function SettingsPopup({ quality, releases, hasFlow, zoom, onDone, tvBack, onTune }: {
  quality: string; /** Snapshot.releases */ releases: number; hasFlow: boolean; /** The viewer's own size of the picture, 0: none. */ zoom: number; onDone(): void;
  /** TV: the remote's Back goes up a menu first (true), and closes the popup only from its root (false). */
  tvBack?: { current: (() => boolean) | null };
  /** TV: the size by the remote's arrows; this popup goes. */
  onTune?(): void;
}) {
  const [stack, setStack] = useState<Menu[]>([]);
  const [version, setVersion] = useState(0);
  // which way the last move went: a menu we come back to slides in from the left
  const [dir, setDir] = useState<'in' | 'back'>('in');
  // rows read Lampa's current values: rebuilt whenever we come back to the root
  const rows = useMemo(() => buildRows(quality, hasFlow, zoom, onTune), [version, quality, hasFlow, zoom, releases]);
  const top = stack.length ? stack[stack.length - 1] : null;

  // the server has checked one more release: its row takes the place of an empty one
  const seen = useRef(releases);
  useEffect(() => {
    if (seen.current === releases) return;
    seen.current = releases;
    if (!top || top.kind !== 'quality') return;
    const m = qualityMenu();
    if (m) setStack((s) => [...s.slice(0, -1), m]);
  }, [releases]);

  const openRow = (row: Row) => {
    const m = row.open();
    if (m) { setDir('in'); setStack([m]); }
    else onDone();      // a plain action (an extra button without a menu)
  };
  const choose = (it: MenuItem) => {
    if (!top) return;
    const r = pick(top, it);
    // a source with several pictures (Modules/AutoSearch): its own list
    if ('next' in r) { setDir('in'); setStack((s) => goTo(s, top.kind === 'quality' ? { ...r.next, kind: 'sizes' } : r.next)); }
    else if ('stay' in r) setStack((s) => [...s.slice(0, -1), r.stay]);
    else { setDir('back'); setStack([]); setVersion((v) => v + 1); }
  };
  const goBack = () => {
    if (!top) return;
    setDir('back');
    const parent = back(top);
    setStack((s) => (parent ? goTo(s.slice(0, -1), parent) : s.slice(0, -1)));
    setVersion((v) => v + 1);
  };

  useEffect(() => {
    if (!tvBack) return undefined;
    tvBack.current = top ? () => { goBack(); return true; } : null;
    return () => { tvBack.current = null; };
  });

  return (
    <Popup kind="settings" title={top ? undefined : T('Настройки')} onClose={onDone}>
      {top ? (
        <div className={cls('lpx-sub', dir === 'back' && 'lpx-back')} key={top.title + stack.length}>
          <button type="button" tabIndex={-1} data-tv="m:back" className="lpx-sub__head" onClick={goBack}>
            <ChevronLeft />
            <span>{top.title}</span>
          </button>
          <div className="lpx-scroll">
            {top.kind === 'quality' ? <QualityRows menu={top} onPick={choose} /> : <Rows menu={top} onPick={choose} label={top.kind === 'sizes' ? pictureLabel : undefined} />}
          </div>
        </div>
      ) : (
        <div className={cls('lpx-root', dir === 'back' && 'lpx-back')} key="root">
          {rows.map((row) => (
            <button key={row.id} type="button" tabIndex={-1} data-tv={'row:' + row.id} className="lpx-row-item" onClick={() => openRow(row)}>
              <span className="lpx-row-item__icon">{row.icon}</span>
              <span className="lpx-row-item__label">{row.label}</span>
              {row.value && <span className="lpx-row-item__value">{row.value}</span>}
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
    </Popup>
  );
}

// ------------------------------------------------------------------ episodes

/** "2011-04-17" -> "17 апреля 2011" */
function airDate(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  return m && +m[2] >= 1 && +m[2] <= 12 ? day(new Date(+m[1], +m[2] - 1, +m[3]), { year: 1 }) : '';
}

/** An episode's still: its place is there at once, the picture comes in over it. wait: TMDB hasn't answered yet. */
function Still({ src, wait, now }: { src: string; wait: boolean; /** Not only once it is in sight. */ now?: boolean }) {
  const [state, setState] = useState<'' | 'on' | 'bad'>('');
  const img = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => { // the browser has it already: no blink
    setState(img.current && img.current.complete && img.current.naturalWidth ? 'on' : '');
  }, [src]);
  if (!src || state === 'bad') return wait ? <span className="lpx-bone lpx-bone--fill" /> : null;
  return (
    <>
      {state !== 'on' && <span className="lpx-bone lpx-bone--fill" />}
      <img ref={img} src={src} alt="" loading={now ? 'eager' : 'lazy'} decoding="async" className={cls('lpx-still', state === 'on' && 'is-on')} onLoad={() => setState('on')} onError={() => setState('bad')} />
    </>
  );
}

/** What an episode is called and about, while TMDB is asked. */
function BoneLines({ about }: { about?: boolean }) {
  return about
    ? <><span className="lpx-bone" style={{ width: '96%' }} /><span className="lpx-bone" style={{ width: '71%' }} /></>
    : <><span className="lpx-bone" style={{ width: '64%' }} /><span className="lpx-bone lpx-bone--thin" style={{ width: '38%' }} /></>;
}

/** A row of the episodes list: the playlist's episode (it plays at once) or, in the full list, one auto-search finds. */
interface EpRow {
  key: string;
  season: number;
  episode: number;
  num: number;
  /** The playlist's item; null: the playing release doesn't have it (auto-search finds it). */
  item: Episode | null;
  current: boolean;
  percent: number;
  minutes: number;
  img: string;
  name: string;
  /** "2014-11-30" */
  date: string;
  overview: string;
  /** Out already: an episode yet to come can't be played. */
  aired: boolean;
  /** Its season's names, dates and stills are still on their way. */
  wait: boolean;
}

function rowOf(ep: Episode, meta: SeasonMeta, n = ep.episode): EpRow {
  const m = (meta[ep.season] || {})[n];
  const pair = ep.to > ep.episode; // a file with several episodes: each has a row of its own
  return {
    key: 'p' + ep.key + (n > ep.episode ? '.' + n : ''), season: ep.season, episode: n, num: n || ep.key + 1, item: ep,
    current: ep.current && (!pair || episodeOnScreen() === n), percent: pair ? watchedPercent(ep.season, n) : ep.percent,
    minutes: (m && m.minutes) || (pair ? 0 : ep.minutes), img: (m && m.still) || ep.img,
    name: (m && !genericName(m.name) ? m.name : '') || (pair ? '' : ep.title), date: m ? m.date : '', overview: m ? m.overview : '',
    aired: true, wait: ep.season > 0 && !meta[ep.season],
  };
}

/** The rows of the playlist's files. */
function rowsOf(list: Episode[], meta: SeasonMeta): EpRow[] {
  const out: EpRow[] = [];
  list.forEach((ep) => { for (let n = ep.episode; n <= Math.max(ep.episode, ep.to); n++) out.push(rowOf(ep, meta, n)); });
  return out;
}

/**
 * Season n's rows: the playlist's episodes; the full list («Автопоиск в списке серий») shows every episode TMDB has for
 * it (1..count while its season is fetched), the playlist's where it has them.
 */
function seasonRows(n: number, list: Episode[], meta: SeasonMeta, full: boolean, count: number): EpRow[] {
  const own = list.filter((e) => e.season === n);
  if (!full || !n) return rowsOf(own, meta);
  const tm = meta[n] || {};
  const nums = new Set<number>(Object.keys(tm).map(Number).filter((x) => x > 0));
  if (!nums.size) for (let i = 1; i <= count; i++) nums.add(i);
  own.forEach((ep) => { for (let e = ep.episode; e > 0 && e <= ep.to; e++) nums.add(e); });
  const cur = playingEpisode();
  // the playing file has numbers of its own: it marks itself; one Lampa couldn't number is marked here by the play's
  const listed = list.some((x) => x.current && x.season > 0);
  const rows = Array.from(nums).sort((a, b) => a - b).map((num): EpRow => {
    const ep = own.find((x) => x.episode <= num && num <= x.to);
    if (ep) return rowOf(ep, meta, num);
    const m = tm[num];
    const date = m ? m.date : '';
    return {
      key: 's' + n + 'e' + num, season: n, episode: num, num, item: null,
      current: !listed && cur.s === n && cur.e <= num && num <= cur.to, percent: watchedPercent(n, num),
      minutes: m ? m.minutes : 0, img: m ? m.still : '', name: m && !genericName(m.name) ? m.name : '', date,
      overview: m ? m.overview : '', aired: airedEpisode(n, num, date), wait: !meta[n],
    };
  });
  // the playlist's own episodes with no number stay, at the end
  own.forEach((ep) => { if (!ep.episode) rows.push(rowOf(ep, meta)); });
  return rows;
}

/** The playlist's episode plays at once; one the release lacks is found by auto-search (this player waits for it). */
function pickRow(r: EpRow, onDone: () => void) {
  if (r.item) {
    if (!r.item.current) playEpisode(r.item, r.episode);
    else if (r.item.to > r.item.episode) goToEpisode(r.episode);
    onDone();
    return;
  }
  if (!r.aired) return;
  onDone();
  if (!r.current) searchEpisode(r.season, r.episode);
}

/** The full list applies (auto-search, its setting, a series): not over a playlist Lampa couldn't number, whose
 *  episodes could not be told from the ones auto-search would look for. */
function fullList(list: Episode[]): boolean {
  return fullEpisodes() && !(list.length > 1 && list.some((e) => !e.season));
}

/** The seasons the list offers: the playlist's, and in the full list every season out. */
function listSeasons(list: Episode[], full: boolean): { seasons: number[]; counts: Record<number, number> } {
  const counts: Record<number, number> = {};
  const set = new Set<number>(list.map((e) => e.season).filter((n) => n > 0));
  if (full) cardSeasons().forEach((x) => { set.add(x.n); counts[x.n] = x.count; });
  return { seasons: Array.from(set).sort((a, b) => a - b), counts };
}

/** "Сейчас", "Выйдет 12 января 2027", or the air date. */
function rowInfo(r: EpRow): ReactNode {
  const date = airDate(r.date);
  if (!r.aired) return <span className="lpx-ep__info">{date ? T('Выйдет {day}', { day: date }) : T('Скоро')}</span>;
  if (!r.current && !date) return null;
  return (
    <span className="lpx-ep__info">
      {r.current && <em className="lpx-ep__now">{T('Сейчас')}</em>}
      {r.current && date ? ' · ' : ''}
      {date}
    </span>
  );
}

/**
 * The series' episodes the way a catalogue shows them: a season row, then each episode with its still and length,
 * "2. Name", the air date and what it is about. Names, dates and descriptions come from TMDB. Without the full list the
 * playlist decides which episodes are here; with it («Автопоиск в списке серий», Modules/AutoSearch) every season is,
 * and an episode the playing release lacks is found by auto-search.
 */
export function EpisodesPopup({ title, onDone }: { title: string; onDone(): void }) {
  const list = useMemo<Episode[]>(() => episodes(), []);
  const full = useMemo(() => fullList(list), [list]);
  const { seasons, counts } = useMemo(() => listSeasons(list, full), [list, full]);
  const playing = list.find((e) => e.current);
  const [season, setSeason] = useState(() => {
    const now = (playing && playing.season) || playingEpisode().s;
    return seasons.indexOf(now) >= 0 ? now : seasons[0] || 0;
  });
  const [meta, setMeta] = useState<SeasonMeta>({});
  const scroller = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);

  // TMDB's names and stills: the playlist's seasons at once; in the full list also the one shown, as it is chosen
  useEffect(() => {
    let alive = true;
    const own = list.map((e) => e.season).filter((n) => n > 0);
    const want = full ? Array.from(new Set(own.concat(season > 0 ? [season] : []))) : seasons;
    if (want.length) seasonMeta(want, (m) => { if (alive) setMeta((old) => ({ ...old, ...m })); });
    return () => { alive = false; };
  }, [list, full, season, seasons]);

  // open at the episode that plays, and stay there when the descriptions come in (unless the person has moved the list)
  const put = useRef(-1);
  const place = () => {
    const box = scroller.current;
    const cur = box && box.querySelector<HTMLElement>('.is-current');
    if (!box) return;
    box.scrollTop = cur ? cur.offsetTop - box.clientHeight / 3 : 0;
    put.current = box.scrollTop;
  };
  useLayoutEffect(() => {
    const box = scroller.current;
    if (box && put.current >= 0 && Math.abs(box.scrollTop - put.current) < 2) place();
  }, [meta]);
  // the season chosen in sight in its row
  useLayoutEffect(() => {
    place();
    const row = tabs.current;
    const on = row && row.querySelector<HTMLElement>('.is-on');
    if (row && on) row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  }, [season]);

  const rows = useMemo(() => seasonRows(season, list, meta, full, counts[season] || 0), [season, list, meta, full, counts]);
  const elsewhere = full && season > 0 && !list.some((e) => e.season === season);
  const auto = !!field('playlist_next');
  return (
    <Popup kind="episodes" title={title} closable onClose={onDone}>
      <div className="lpx-pop__title">
        {T('Серии')}
        <span className="lpx-pop__hint">{auto ? T('Следующая включится сама') : ''}</span>
      </div>
      {seasons.length > 0 && (
        <div
          className="lpx-seasons"
          role="tablist"
          aria-label={T('Сезон')}
          ref={tabs}
          // a mouse's wheel slides a row of many seasons
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY;
          }}
        >
          <span className="lpx-seasons__label">{T('Сезон')}</span>
          {seasons.map((n) => (
            <button
              key={n}
              type="button"
              tabIndex={-1}
              role="tab"
              aria-selected={n === season}
              className={cls('lpx-seasons__tab', n === season && 'is-on')}
              onClick={() => setSeason(n)}
            >
              {n}
            </button>
          ))}
        </div>
      )}
      <div className="lpx-scroll" ref={scroller}>
        {elsewhere && <div className="lpx-ep-note">{T('Этого сезона здесь нет — серию найдёт автопоиск')}</div>}
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            tabIndex={-1}
            disabled={!r.aired}
            className={cls('lpx-ep', r.current && 'is-current', !r.aired && 'is-soon')}
            onClick={() => pickRow(r, onDone)}
          >
            <span className="lpx-ep__still">
              <Still src={r.img} wait={r.wait} />
              <span className="lpx-ep__num">{r.num}</span>
              {r.minutes > 0 && <span className="lpx-ep__dur">{T('{m} мин', { m: r.minutes })}</span>}
              {r.percent > 0 && <span className="lpx-ep__bar"><span style={{ transform: `scaleX(${r.percent / 100})` }} /></span>}
            </span>
            <span className="lpx-ep__text">
              {r.wait && !r.name ? <BoneLines /> : (
                <>
                  <span className="lpx-ep__title">{r.name ? r.num + '. ' + r.name : placeText(0, r.num)}</span>
                  {r.wait && !r.current ? <span className="lpx-bone lpx-bone--thin" style={{ width: '38%' }} /> : rowInfo(r)}
                </>
              )}
            </span>
            {r.wait ? <span className="lpx-ep__about lpx-ep__about--wait"><BoneLines about /></span> : r.overview && <span className="lpx-ep__about">{r.overview}</span>}
          </button>
        ))}
      </div>
    </Popup>
  );
}

/** From this share on an episode counts as seen (Lampa's own mark). */
const WATCHED = 90;

// TV: sizes of the episodes' screen in em (styles.css .lpx-tvep: keep them equal)
const CARD_EM = 18;
const STEP_EM = 18.4;
const SEASON_EM = 24;
/** The season above has no descriptions in sight: it stays this much closer. */
const ABOVE_EM = 6;

/** How many whole stills fit after the first, and the width of the screen between its margins (em). */
function tvRoom(): { place: number; wide: number } {
  const em = window.innerHeight * 0.026;
  const wide = (window.innerWidth - 2 * 0.0884 * window.innerHeight) / em;
  return { place: Math.max(0, Math.floor((wide - CARD_EM) / STEP_EM)), wide };
}

/** Where a row of `n` stills stands (in stills) for number `i` to have the focus: the frame goes over the screen to its
 *  last whole place, then the row moves under it; one still stays in sight on the left. */
function tvSlide(i: number, from: number, n: number): number {
  const { place, wide } = tvRoom();
  const max = Math.max(0, (n * STEP_EM - (STEP_EM - CARD_EM) - wide) / STEP_EM);
  const low = i - place;
  const high = Math.max(0, place > 0 ? i - 1 : i);
  return Math.max(0, Math.min(max, high, Math.max(from, low)));
}

/** The nearest episode to number `i` that can be played; -1: none. */
function nearest(rows: EpRow[], i: number): number {
  for (let d = 0; d < rows.length; d++) {
    if (rows[i - d] && rows[i - d].aired) return i - d;
    if (rows[i + d] && rows[i + d].aired) return i + d;
  }
  return -1;
}

/** An episode of the TV's row. It renders again only for its own news: a key on a TV box has no time for the whole list. */
const TvCard = memo(function TvCard({ r, j, i, on, pick, point }: {
  r: EpRow; j: number; i: number; on: boolean; pick(r: EpRow): void; point(j: number, i: number, x: number, y: number): void;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={!r.aired}
      data-tv={'ep:' + r.key}
      data-tv-on={on ? '' : undefined}
      className={cls('lpx-tvcard', r.current && 'is-current', !r.aired && 'is-soon')}
      style={{ left: i * STEP_EM + 'em' }}
      onMouseMove={(e) => { if (r.aired && !on) point(j, i, e.clientX, e.clientY); }}
      onClick={() => pick(r)}
    >
      <span className="lpx-tvcard__still">
        <span className="lpx-tvcard__num">{r.num}</span>
        <Still src={r.img} wait={r.wait} now />
        {r.percent >= WATCHED && !r.current && <span className="lpx-tvcard__seen"><Check /></span>}
        {r.minutes > 0 && <span className="lpx-tvcard__dur">{T('{m} мин', { m: r.minutes })}</span>}
        {r.percent > 0 && <span className="lpx-tvcard__bar"><span style={{ transform: `scaleX(${r.percent / 100})` }} /></span>}
        <span className="lpx-tvcard__on"><span className="lpx-tvcard__play"><Play /></span></span>
      </span>
      <span className="lpx-tvcard__title">
        {r.current && <em className="lpx-tvcard__now">{T('Сейчас')}</em>}
        {!r.aired && <em className="lpx-tvcard__soon">{r.date ? T('Выйдет {day}', { day: airDate(r.date) }) : T('Скоро')}</em>}
        {r.wait && !r.name ? <span className="lpx-bone" style={{ width: '64%' }} /> : r.name ? r.num + '. ' + r.name : placeText(0, r.num)}
      </span>
      {r.wait ? <span className="lpx-tvcard__about"><BoneLines about /></span> : r.overview && <span className="lpx-tvcard__about">{r.overview}</span>}
    </button>
  );
});

/** The other seasons come once the screen has opened (ms). */
const NEAR_MS = 240;

/** The seasons of the TV's screen, in its order. */
function tvSeasons(list: Episode[], full: boolean): { seasons: number[]; counts: Record<number, number> } {
  const got = listSeasons(list, full);
  // what has no numbers (a file Lampa couldn't read) is one row under the title
  if (list.some((e) => !e.season)) got.seasons = [0].concat(got.seasons);
  return got;
}

/** TV: names and stills of the episodes are asked for while the controls are on the screen, before their button is
 *  pressed: the screen then opens with them. */
export function warmEpisodes() {
  const list = episodes();
  const real = tvSeasons(list, fullList(list)).seasons.filter((n) => n > 0);
  if (real.length) seasonMeta(real, () => undefined);
}

/**
 * TV: the series' episodes over the picture, a row of stills for each season (the playlist's; with the full list every
 * season out). The season with the focus always stands at the same height, the others are dimmed; the remote moves along
 * a row and between rows keeping its place on the screen, OK plays the episode — one the playing release lacks through
 * auto-search. It opens on the episode that plays. Only what is near the focus is drawn (transforms, no scrolling: a TV
 * box moves them without repainting), `nav` takes the remote's keys from App.tsx.
 */
export const EpisodesTv = memo(function EpisodesTv({ title, onDone, nav }: {
  title: string; onDone(): void; nav: { current: ((k: 'up' | 'down' | 'left' | 'right' | 'enter') => void) | null };
}) {
  const list = useMemo<Episode[]>(() => episodes(), []);
  const full = useMemo(() => fullList(list), [list]);
  const { seasons, counts } = useMemo(() => tvSeasons(list, full), [list, full]);
  const [meta, setMeta] = useState<SeasonMeta>(() => seasonsKnown(seasons));
  const [near, setNear] = useState(false);
  const pointer = useRef({ x: -1, y: -1 });
  const wheel = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setNear(true), NEAR_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let alive = true;
    const known = seasonsKnown(seasons);
    const real = seasons.filter((n) => n > 0 && !known[n]);
    if (real.length) seasonMeta(real, (m) => { if (alive) setMeta((old) => ({ ...old, ...m })); });
    return () => { alive = false; };
  }, [seasons]);

  const all = useMemo(
    () => seasons.map((n) => (n ? seasonRows(n, list, meta, full, counts[n] || 0) : list.filter((e) => !e.season).map((ep) => rowOf(ep, meta)))),
    [seasons, list, meta, full, counts],
  );

  // the season with the focus; each season's episode and where its row stands. Nothing moved yet: the one playing
  const [moved, setMoved] = useState<{ at: number; col: Record<number, { i: number; x: number }> } | null>(null);
  const start = useMemo(() => {
    let at = all.findIndex((rows) => rows.some((r) => r.current));
    if (at < 0) at = Math.max(0, seasons.indexOf(playingEpisode().s));
    if (all[at] && nearest(all[at], 0) < 0) at = Math.max(0, all.findIndex((rows) => nearest(rows, 0) >= 0));
    const rows = all[at] || [];
    const i = Math.max(0, nearest(rows, Math.max(0, rows.findIndex((r) => r.current))));
    return { at, col: { [at]: { i, x: tvSlide(i, 0, rows.length) } } as Record<number, { i: number; x: number }> };
  }, [all, seasons]);
  const now = moved || start;
  const place = (j: number) => now.col[j] || { i: Math.max(0, nearest(all[j], 0)), x: 0 };

  const go = (at: number, i: number) => {
    const was = place(at);
    setNear(true);
    const seen = i - was.x >= 0 && i - was.x <= tvRoom().place + 0.01;
    setMoved({ at, col: { ...now.col, [at]: { i, x: seen && at !== now.at ? was.x : tvSlide(i, was.x, all[at].length) } } });
  };

  useLayoutEffect(() => {
    nav.current = (k) => {
      const { i, x } = place(now.at);
      const rows = all[now.at] || [];
      if (k === 'enter') {
        if (rows[i]) pickRow(rows[i], onDone);
      } else if (k === 'left' || k === 'right') {
        const d = k === 'right' ? 1 : -1;
        let to = i + d;
        while (rows[to] && !rows[to].aired) to += d;
        if (rows[to]) go(now.at, to);
      } else {
        const d = k === 'down' ? 1 : -1;
        for (let j = now.at + d; j >= 0 && j < all.length; j += d) {
          const to = nearest(all[j], Math.max(0, Math.min(all[j].length - 1, Math.round(i - x + place(j).x))));
          if (to >= 0) { go(j, to); return; }
        }
      }
    };
    return () => { nav.current = null; };
  });

  const goRef = useRef(go);
  goRef.current = go;
  const pick = useCallback((r: EpRow) => pickRow(r, onDone), [onDone]);
  const point = useCallback((j: number, i: number, x: number, y: number) => {
    // only a pointer that really moved: a row sliding under it sends the same place again
    const p = pointer.current;
    if (p.x === x && p.y === y) return;
    const fresh = p.x >= 0;
    p.x = x;
    p.y = y;
    if (fresh) goRef.current(j, i);
  }, []);

  const { place: last } = tvRoom();
  return (
    <div
      className="lpx-pop lpx-pop--tvep"
      data-pop=""
      role="dialog"
      aria-label={T('Серии')}
      // a remote with a pointer: its wheel goes over the seasons
      onWheel={(e) => {
        const t = Date.now();
        if (t - wheel.current < 220 || Math.abs(e.deltaY) < 4 || !nav.current) return;
        wheel.current = t;
        nav.current(e.deltaY > 0 ? 'down' : 'up');
      }}
    >
      <div className="lpx-tvep">
        {seasons.map((n, j) => {
          const off = j - now.at;
          if (Math.abs(off) > 2 || (off && !near)) return null;
          const rows = all[j];
          const elsewhere = full && n > 0 && !list.some((e) => e.season === n);
          const { i: on, x } = place(j);
          const wide = near && !off;
          const first = Math.max(0, Math.floor(x) - (wide ? 4 : 1));
          const end = Math.ceil(x) + last + (wide ? 6 : 2);
          return (
            <section
              key={n}
              className={cls('lpx-tvep__season', !off && 'is-on', off < 0 && 'is-above')}
              style={{ transform: `translateY(${off * SEASON_EM + (off < 0 ? ABOVE_EM : 0)}em)` }}
            >
              <div className="lpx-tvep__head">
                {n > 0 ? placeText(n, 0) + ', ' + Tn(rows.length, EPISODES) : title}
                {elsewhere && <span className="lpx-tvep__note">{' · ' + T('найдёт автопоиск')}</span>}
              </div>
              <div className="lpx-tvep__row" style={{ transform: `translateX(${-x * STEP_EM}em)` }}>
                {rows.map((r, i) => i < first || i > end ? null : (
                  <TvCard key={r.key} r={r} j={j} i={i} on={!off && i === on} pick={pick} point={point} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
});

// ------------------------------------------------------------------ casting

/** The connected receiver: what it is doing, and the way back to this screen. */
export function CastPopup({ s, onClose }: { s: Snapshot; onClose(): void }) {
  const status = !s.remote ? T('Подключено') : s.loading ? T('Загрузка') : s.paused ? T('На паузе') : T('Идёт трансляция');
  return (
    <Popup kind="cast" title={T('Трансляция')} onClose={onClose}>
      <div className="lpx-castpop">
        <div className="lpx-castpop__dev">
          <span className="lpx-castpop__ico"><Cast on /></span>
          <span className="lpx-castpop__text">
            <span className="lpx-castpop__name">{s.castDevice || 'Chromecast'}</span>
            <span className="lpx-castpop__state">{status}</span>
          </span>
        </div>
        <button type="button" tabIndex={-1} className="lpx-castpop__stop" onClick={() => { stopCast(); onClose(); }}>
          {T('Отключить')}
        </button>
      </div>
    </Popup>
  );
}

function viewers(n: number): string {
  return Tn(n, '{n} зритель|{n} зрителя|{n} зрителей');
}

/** A room option: a row with a switch (the creation panel, and the room's creator later). */
function SwitchRow({ k, title, sub, on, onClick }: { k: string; title: string; sub: string; on: boolean; onClick(): void }) {
  return (
    <button type="button" tabIndex={-1} data-tv={k} role="switch" aria-checked={on} className="lpx-item lpx-item--switch" onClick={onClick}>
      <span className="lpx-item__body">
        <span className="lpx-item__title">{title}</span>
        <span className="lpx-item__sub">{sub}</span>
      </span>
      <span className={cls('lpx-switch', on && 'is-on')} />
    </button>
  );
}

const pubText = (on: boolean) => (on ? T('Её увидят все в списке открытых комнат') : T('Войти можно только по ссылке или коду'));
const modeText = (all: boolean, mine: boolean) => (all ? T('Пауза и перемотка у каждого')
  : mine ? T('Пауза, перемотка и серии только у вас') : T('Пауза, перемотка и серии только у ведущего'));

/** The invitation as a QR code for a phone's camera; nothing when it can't be drawn. */
function TogetherQr({ link }: { link: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<boolean | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !link) return undefined;
    let alive = true;
    actions.togetherQr(el, link, (ok) => { if (alive) setDrawn(ok); });
    return () => { alive = false; };
  }, [link]);
  return <div ref={box} role="img" aria-label={T('QR-код приглашения')} className={cls('lpx-tgqr', drawn && 'is-on', drawn === false && 'is-gone')} />;
}

export type ShareDevice = 'tv' | 'phone' | 'desktop';

/** Where the link goes first: a TV sends it to Telegram (and shows the QR), a phone too (or its own share sheet),
 *  a computer copies it. */
function shareButtons(device: ShareDevice): { mode: 'telegram' | 'copy' | 'share'; label: string }[] {
  if (device === 'tv') return [{ mode: 'telegram', label: T('Отправить ссылку в Telegram') }];
  if (device === 'phone') {
    const native = typeof (navigator as any).share === 'function';
    return [
      { mode: 'telegram', label: T('Отправить в Telegram') },
      { mode: native ? 'share' : 'copy', label: native ? T('Поделиться ссылкой') : T('Скопировать ссылку') },
    ];
  }
  return [{ mode: 'copy', label: T('Скопировать ссылку') }, { mode: 'telegram', label: T('Отправить в Telegram') }];
}

/**
 * Watching together. Not in a room: the creation panel (open or not, who drives) for what plays. In one: its code
 * and QR, the link once more, who is in (the creator, or whoever drives, hands the control over), the creator's
 * options, the way out. A remote moves over all of it (data-tv); OK lands first on the main button.
 */
export function TogetherPopup({ s, device, onClose }: { s: Snapshot; device: ShareDevice; onClose(): void }) {
  const t = s.together;
  const [pub, setPub] = useState(() => !!(t && t.defPub));
  const [mode, setMode] = useState<'one' | 'all'>(() => (t && t.defMode === 'all' ? 'all' : 'one'));
  if (!t) return null;
  const what = t.title || s.title;

  if (!t.inRoom) {
    return (
      <Popup kind="together" onClose={onClose}>
        <div className="lpx-tg lpx-scroll" key="create">
          <div className="lpx-tg__lead">
            <span className="lpx-tg__ico"><Together /></span>
            <span className="lpx-tg__text">
              <span className="lpx-tg__title">{T('Смотреть вместе')}</span>
              {what && <span className="lpx-tg__note">{what}</span>}
            </span>
          </div>
          <p className="lpx-tg__about">{T('Друзья откроют ссылку и будут смотреть с вами секунда в секунду.')}</p>
          <SwitchRow k="tg:pub" title={T('Открытая комната')} sub={pubText(pub)} on={pub} onClick={() => setPub(!pub)} />
          <SwitchRow k="tg:mode" title={T('Управляют все')} sub={modeText(mode === 'all', true)} on={mode === 'all'} onClick={() => setMode(mode === 'all' ? 'one' : 'all')} />
          <div className="lpx-tg__acts">
            <button
              type="button"
              tabIndex={-1}
              data-tv="tg:create"
              aria-busy={t.busy}
              className={cls('lpx-castpop__stop is-primary is-current', t.busy && 'is-busy')}
              onClick={() => { if (!t.busy) actions.togetherCreate(pub, mode); }}
            >
              {t.busy ? T('Создаём комнату…') : T('Создать комнату')}
            </button>
          </div>
        </div>
      </Popup>
    );
  }

  const one = t.managed && t.mode === 'one';
  const drive = !t.managed ? (t.host ? T('вы ведущий') : '')
    : t.mode === 'all' ? T('управляют все')
      : t.control ? T('управляете вы')
        : t.controller ? T('управляет {name}', { name: t.controller }) : T('управляет ведущий');
  const state = !t.online ? T('Переподключение…')
    : [viewers(t.viewers), drive].filter(Boolean).join(' · ') + (t.away ? ' (' + T('нет связи') + ')' : '');
  const canGive = one && (t.creator || t.control);
  const shares = shareButtons(device);

  return (
    <Popup kind="together" onClose={onClose}>
      <div className="lpx-tg lpx-scroll" key="room">
        <div className="lpx-tg__room">
          {device !== 'phone' && t.link && <TogetherQr link={t.link} />}
          <div className="lpx-tg__text">
            <span className="lpx-tg__label">{T('Комната')}</span>
            <span className="lpx-tg__code">{t.code}</span>
            <span className={cls('lpx-tg__state', !t.online && 'is-warn')}>{state}</span>
            {device !== 'phone' && <span className="lpx-tg__hint">{T('Наведите камеру телефона на код или введите код комнаты на другом устройстве')}</span>}
          </div>
        </div>
        <div className="lpx-tg__acts">
          {shares.map((b, i) => (
            <button
              key={b.mode}
              type="button"
              tabIndex={-1}
              data-tv={'tg:' + b.mode}
              className={cls('lpx-castpop__stop', i === 0 && 'is-primary is-current')}
              onClick={() => actions.together(b.mode)}
            >
              {b.label}
            </button>
          ))}
        </div>
        {t.people.length > 0 && (
          <>
            <div className="lpx-sect">{T('В комнате')}</div>
            {t.people.map((p) => {
              const give = canGive && !p.me && !p.controller;
              return (
                <button
                  key={p.pid}
                  type="button"
                  tabIndex={-1}
                  data-tv={give ? 'tg:p:' + p.pid : undefined}
                  className={cls('lpx-tgp', give ? 'lpx-tgp--give' : 'is-static')}
                  onClick={give ? () => actions.togetherGive(p.pid) : undefined}
                >
                  <span className="lpx-tgp__ava" aria-hidden="true">{(p.name || '?').trim().charAt(0).toUpperCase()}</span>
                  <span className="lpx-tgp__body">
                    <span className="lpx-tgp__name">{p.name || T('Гость')}{p.me && <span className="lpx-tgp__me">{' · ' + T('вы')}</span>}</span>
                    {give && <span className="lpx-tgp__act">{T('Передать управление')}</span>}
                  </span>
                  {one && p.controller && <span className="lpx-tgp__badge">{T('управляет')}</span>}
                </button>
              );
            })}
          </>
        )}
        {t.creator && (
          <>
            <div className="lpx-sect">{T('Настройки комнаты')}</div>
            {one && !t.control && (
              <div className="lpx-tg__acts">
                <button type="button" tabIndex={-1} data-tv="tg:take" className="lpx-castpop__stop" onClick={actions.togetherTake}>
                  {T('Забрать управление')}
                </button>
              </div>
            )}
            <SwitchRow k="tg:rmode" title={T('Управляют все')} sub={modeText(t.mode === 'all', false)} on={t.mode === 'all'} onClick={() => actions.togetherMode(t.mode === 'all' ? 'one' : 'all', t.pub)} />
            <SwitchRow k="tg:rpub" title={T('Открытая комната')} sub={pubText(t.pub)} on={t.pub} onClick={() => actions.togetherMode(t.mode, !t.pub)} />
          </>
        )}
        <div className="lpx-tg__acts lpx-tg__acts--end">
          <button type="button" tabIndex={-1} data-tv="tg:leave" className="lpx-castpop__stop" onClick={() => { actions.leaveTogether(); onClose(); }}>
            {T('Выйти из комнаты')}
          </button>
        </div>
      </div>
    </Popup>
  );
}
