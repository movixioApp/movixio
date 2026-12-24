// A page's head under the top bar (the canvas's «Каталог»): its name in the display face, and on «Фильмы», «Сериалы»
// and «Мультфильмы» the catalogue's filters — Жанр (several), Год, Страна, Рейтинг, «Сбросить», and the order on the
// right. It lives in Lampa's page (movixio-ui puts a host at the top of the page's list: it scrolls with the page, the
// keys reach it from the first row as «mvx_head»). A filter changed: the same page anew (movixio-ui asks TMDB).

import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { bridge, useActivate, useBridgeValue, useClasses, useEvent, type Cat, type Head } from './bridge';
import { Popover, PopItem, type PopoverApi } from './Popover';
import { ArrowLeft, Check, Chevron, Reset, SortIcon } from './icons';
import { T } from './i18n';

type Kind = 'movie' | 'tv';

const GENRES: Record<Kind, [number, string][]> = {
  movie: [
    [28, T('Боевики')], [12, T('Приключения')], [35, T('Комедии')], [18, T('Драмы')], [878, T('Фантастика')], [14, T('Фэнтези')],
    [53, T('Триллеры')], [27, T('Ужасы')], [9648, T('Детективы')], [80, T('Криминал')], [10749, T('Мелодрамы')], [10751, T('Семейные')],
    [36, T('Исторические')], [10752, T('Военные')], [37, T('Вестерны')], [10402, T('Музыкальные')], [99, T('Документальные')],
  ],
  tv: [
    [10759, T('Боевики и приключения')], [35, T('Комедии')], [18, T('Драмы')], [10765, T('Фантастика и фэнтези')], [9648, T('Детективы')],
    [80, T('Криминал')], [10751, T('Семейные')], [10762, T('Детские')], [10768, T('Война и политика')], [37, T('Вестерны')],
    [99, T('Документальные')], [10764, T('Реалити-шоу')], [10766, T('Мыльные оперы')],
  ],
};

const COUNTRIES: [string, string][] = [
  ['', T('Любая')], ['RU', T('Россия')], ['SU', T('СССР')], ['US', T('США')], ['GB', T('Великобритания')], ['FR', T('Франция')],
  ['DE', T('Германия')], ['IT', T('Италия')], ['ES', T('Испания')], ['KR', T('Южная Корея')], ['JP', T('Япония')], ['CN', T('Китай')],
  ['IN', T('Индия')], ['TR', T('Турция')], ['CA', T('Канада')], ['AU', T('Австралия')],
];

const RATINGS: [string, string][] = [['', T('Любой')], ['6', T('Выше 6')], ['7', T('Выше 7')], ['8', T('Выше 8')]];

const SORTS: [NonNullable<Cat['o']>, string][] = [['pop', T('Сначала популярные')], ['rate', T('С высоким рейтингом')], ['new', T('Сначала новые')]];

function years(): [string, string][] {
  const y = new Date().getFullYear();
  const list: [string, string][] = [['', T('Любой')]];
  for (let i = 0; i < 4; i++) list.push([String(y - i), String(y - i)]);
  for (let d = Math.floor((y - 4) / 10) * 10; d >= 1970; d -= 10) list.push([d + 's', d === 2000 ? T('2000-е') : T('{year}-е', { year: d })]); // «2000-ні», but «2010-ті»
  list.push(['old', T('До 1970')]);
  return list;
}

const kindOf = (cat: Cat): Kind => (cat.s === 'tv' || (cat.s === 'cartoon' && cat.t === 'tv') ? 'tv' : 'movie');
const nameOf = (list: [string, string][], key: string) => (list.find(([k]) => k === key) || ['', ''])[1];

/** A filter's button: its name, the value chosen (lit), ▾; white while its panel is open. */
function Pill({ label, value, open, onPress, icon, className }: { label: string; value?: string; open: boolean; onPress: (el: HTMLElement) => void; icon?: React.ReactNode; className?: string }) {
  const ref = useActivate<HTMLDivElement>(onPress);
  useClasses(ref, { 'is-set': !!value, 'is-open': open });
  return (
    <div
      ref={ref}
      role="button"
      tabIndex={-1}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={'mvx-pill selector' + (className ? ' ' + className : '')}
    >
      {icon}
      <span className="mvx-pill__label">{label}</span>
      {value && <span className="mvx-pill__value">{value}</span>}
      <span className="mvx-pill__chev">
        <Chevron />
      </span>
    </div>
  );
}

function PlainButton({ label, onPress, icon }: { label: string; onPress: () => void; icon?: React.ReactNode }) {
  const ref = useActivate<HTMLDivElement>(onPress);
  return (
    <div ref={ref} role="button" tabIndex={-1} className="mvx-pill is-plain selector">
      {icon}
      <span className="mvx-pill__label">{label}</span>
    </div>
  );
}

function Seg({ value, options, onPick }: { value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return (
    <div className="mvx-seg" role="radiogroup">
      {options.map(([k, name]) => (
        <SegItem key={k} on={k === value} name={name} onPress={() => k !== value && onPick(k)} />
      ))}
    </div>
  );
}

function SegItem({ on, name, onPress }: { on: boolean; name: string; onPress: () => void }) {
  const ref = useActivate<HTMLDivElement>(onPress);
  useClasses(ref, { 'is-on': on });
  return (
    <div ref={ref} role="radio" aria-checked={on} tabIndex={-1} className="mvx-seg__item selector">
      {name}
    </div>
  );
}

/** One choice of a list (a year, a country, a rating, the order): picked, the page comes anew. */
type Handle = MutableRefObject<PopoverApi | null>;

function ListPanel({ anchor, label, list, value, cols, onClose, onPick, width, handle }: { anchor: HTMLElement; label: string; list: [string, string][]; value: string; cols: number; onClose: () => void; onPick: (k: string) => void; width: number; handle: Handle }) {
  return (
    <Popover anchor={anchor} width={width} label={label} className="mvx-filter" onClose={onClose} handle={handle}>
      {(api) => (
        <div className="mvx-filter__list" role="menu" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {list.map(([k, name]) => (
            <PopItem
              key={k || 'any'}
              role="menuitemradio"
              checked={k === value}
              onPress={() => {
                api.close();
                if (k !== value) onPick(k);
              }}
            >
              <span className="mvx-pop__text">{name}</span>
              {k === value && (
                <span className="mvx-pop__mark">
                  <Check />
                </span>
              )}
            </PopItem>
          ))}
        </div>
      )}
    </Popover>
  );
}

/** Жанр: several at once (a title of all of them); applied when the panel closes («Готово», a click outside, Esc). */
function GenrePanel({ anchor, cat, onClose, onApply, handle }: { anchor: HTMLElement; cat: Cat; onClose: () => void; onApply: (g: number[]) => void; handle: Handle }) {
  const list = GENRES[kindOf(cat)];
  const start = (cat.g || []).filter((id) => list.some(([k]) => k === id));
  const [sel, setSel] = useState<number[]>(start);
  const selRef = useRef(sel);
  selRef.current = sel;
  const done = useRef(false);
  const finish = () => {
    if (!done.current) {
      done.current = true;
      const now = selRef.current;
      if (now.length !== start.length || now.some((id) => start.indexOf(id) < 0)) onApply(now);
    }
    onClose();
  };
  const flip = (id: number) => setSel((cur) => (cur.indexOf(id) >= 0 ? cur.filter((x) => x !== id) : cur.concat(id)));
  return (
    <Popover anchor={anchor} width={460} label={T('Жанр')} className="mvx-filter mvx-filter--genres" onClose={finish} handle={handle}>
      {(api: PopoverApi) => (
        <>
          <div className="mvx-filter__list" role="group" aria-label={T('Жанры')} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            {list.map(([id, name]) => {
              const on = sel.indexOf(id) >= 0;
              return (
                <PopItem key={id} role="menuitemcheckbox" checked={on} onPress={() => flip(id)} className="mvx-check">
                  <span className="mvx-check__box" aria-hidden="true">
                    {on && <Check />}
                  </span>
                  <span className="mvx-pop__text">{name}</span>
                </PopItem>
              );
            })}
          </div>
          <div className="mvx-filter__foot">
            <span className="mvx-filter__note">{sel.length > 1 ? T('Фильмы всех выбранных жанров') : T('Можно выбрать несколько')}</span>
            {sel.length > 0 && (
              <PopItem className="mvx-filter__btn" onPress={() => setSel([])}>
                {T('Сбросить')}
              </PopItem>
            )}
            <PopItem className="mvx-filter__btn is-primary" onPress={() => api.close()}>
              {T('Готово')}
            </PopItem>
          </div>
        </>
      )}
    </Popover>
  );
}

type Open = { id: 'g' | 'y' | 'c' | 'r' | 'o'; anchor: HTMLElement } | null;

function CatalogBar({ cat }: { cat: Cat }) {
  const [open, setOpen] = useState<Open>(null);
  const handle = useRef<PopoverApi | null>(null);
  const b = bridge();
  const apply = (next: Cat) => {
    if (b.catalog) b.catalog(next);
  };
  const toggle = (id: NonNullable<Open>['id']) => (el: HTMLElement) => {
    if (open && open.id === id && handle.current) handle.current.close();
    else setOpen({ id, anchor: el });
  };
  const close = () => setOpen(null);
  const kind = kindOf(cat);
  const genres = GENRES[kind];
  const g = (cat.g || []).filter((id) => genres.some(([k]) => k === id));
  const gName = g.length ? (genres.find(([k]) => k === g[0]) || [0, ''])[1] + (g.length > 1 ? ' +' + (g.length - 1) : '') : '';
  const ys = years();
  const any = g.length > 0 || !!cat.y || !!cat.c || !!cat.r;
  const sort = cat.o || 'pop';
  return (
    <div className="mvx-cat__bar">
      {cat.s === 'cartoon' && (
        <Seg
          value={cat.t === 'tv' ? 'tv' : 'movie'}
          options={[['movie', T('Полнометражные')], ['tv', T('Сериалы')]]}
          onPick={(t) => apply({ ...cat, t: t as Kind, g: [] })}
        />
      )}
      <Pill label={T('Жанр')} value={gName} open={open?.id === 'g'} onPress={toggle('g')} />
      <Pill label={T('Год')} value={cat.y ? nameOf(ys, cat.y) : ''} open={open?.id === 'y'} onPress={toggle('y')} />
      <Pill label={T('Страна')} value={cat.c ? nameOf(COUNTRIES, cat.c) : ''} open={open?.id === 'c'} onPress={toggle('c')} />
      <Pill label={T('Рейтинг')} value={cat.r ? nameOf(RATINGS, cat.r) : ''} open={open?.id === 'r'} onPress={toggle('r')} />
      {any && <PlainButton label={T('Сбросить')} icon={<Reset />} onPress={() => apply({ s: cat.s, t: cat.t, o: cat.o })} />}
      <span className="mvx-cat__gap" aria-hidden="true" />
      <Pill label={nameOf(SORTS, sort)} open={open?.id === 'o'} onPress={toggle('o')} icon={<SortIcon />} className="is-sort" />
      <AnimatePresence>
        {open?.id === 'g' && <GenrePanel key="g" anchor={open.anchor} cat={cat} onClose={close} onApply={(list) => apply({ ...cat, g: list })} handle={handle} />}
        {open?.id === 'y' && (
          <ListPanel key="y" anchor={open.anchor} label={T('Год')} list={ys} value={cat.y || ''} cols={2} width={320} onClose={close} onPick={(y) => apply({ ...cat, y })} handle={handle} />
        )}
        {open?.id === 'c' && (
          <ListPanel key="c" anchor={open.anchor} label={T('Страна')} list={COUNTRIES} value={cat.c || ''} cols={2} width={380} onClose={close} onPick={(c) => apply({ ...cat, c })} handle={handle} />
        )}
        {open?.id === 'r' && (
          <ListPanel key="r" anchor={open.anchor} label={T('Рейтинг')} list={RATINGS} value={cat.r || ''} cols={1} width={220} onClose={close} onPick={(r) => apply({ ...cat, r })} handle={handle} />
        )}
        {open?.id === 'o' && (
          <ListPanel
            key="o"
            anchor={open.anchor}
            label={T('Порядок')}
            list={SORTS}
            value={sort}
            cols={1}
            width={260}
            onClose={close}
            onPick={(o) => apply({ ...cat, o: o as Cat['o'] })}
            handle={handle}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** «Назад» for the mouse (the keys have Esc / Backspace): not one of the head's places, so ↓ from the bar still lands
 *  on the first filter. */
function BackButton() {
  return (
    <button
      type="button"
      className="mvx-phead__back"
      aria-label={T('Назад')}
      title={T('Назад (Esc)')}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        const b = bridge();
        if (b.back) b.back();
      }}
    >
      <ArrowLeft />
    </button>
  );
}

function HeadView({ info }: { info: Head }) {
  return (
    <div className={'mvx-phead' + (info.cat ? ' is-catalog' : '')}>
      {(info.title || info.back) && (
        <div className="mvx-phead__line">
          {info.back && bridge().back && <BackButton />}
          {info.title && <h1 className="mvx-phead__title">{info.title}</h1>}
        </div>
      )}
      {info.cat && <CatalogBar cat={info.cat} />}
    </div>
  );
}

export function PageHead() {
  const host = useBridgeValue<HTMLElement | null>('pagehead', () => {
    const b = bridge();
    return b.headHost ? b.headHost() : null;
  });
  const read = () => {
    const b = bridge();
    return b.head ? b.head() : null;
  };
  const [info, setInfo] = useState<Head | null>(read);
  useEvent('pagehead', () => setInfo(read()));
  useEvent('page', () => setInfo(read()));
  useEffect(() => setInfo(read()), [host]);
  if (!host || !info || !document.body.contains(host)) return null;
  return createPortal(<HeadView info={info} />, host);
}
