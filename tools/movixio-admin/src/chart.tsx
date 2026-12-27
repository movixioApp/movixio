import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Point, Range, Series } from './api';
import { clock, count, date, num, percent } from './format';

export type Track = {
  id: string; name: string; of: (p: Point) => number | undefined; show: (n: number) => string;
  /** bars: separate events (errors), area: a level that is always there */
  as?: 'area' | 'bars'; max?: number; bad?: boolean; unit?: string;
};

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 1, 2, 5, 10, 20, 50… not less than the value */
function ceiling(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map(i => i * p).find(i => i >= v)!;
}

const H = 58, top = 6;

/** x in the middle of the period, a break where the server was off */
function shape(values: (number | undefined)[], width: number, max: number) {
  const step = width / values.length, y = (v: number) => H - (Math.min(v, max) / max) * (H - top);
  const runs: [number, number][][] = [];
  let run: [number, number][] | null = null;
  values.forEach((v, i) => {
    if (v === undefined) { run = null; return; }
    if (!run) runs.push(run = []);
    run.push([(i + .5) * step, y(v)]);
  });
  const line = runs.map(r => 'M' + r.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L')).join('');
  const area = runs.map(r => `M${r[0][0].toFixed(1)} ${H}L${r.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L')}L${r.at(-1)![0].toFixed(1)} ${H}Z`).join('');
  return { line, area, dots: runs.filter(r => r.length === 1).map(r => r[0]), y, step };
}

function ticks(points: Point[], range: Range, width: number) {
  const n = points.length, room = Math.max(2, Math.floor(width / 76));
  const at: { i: number; text: string }[] = [];
  points.forEach((p, i) => {
    const d = new Date(p.t * 1000), h = d.getHours(), m = d.getMinutes();
    if (range === 'day' && m === 0 && h % (room >= 12 ? 2 : room >= 8 ? 3 : room >= 6 ? 4 : 6) === 0) at.push({ i, text: clock(p.t) });
    if (range === 'week' && h === 12) at.push({ i, text: d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric' }) });
    if (range === 'month' && (n - 1 - i) % Math.ceil(n / Math.min(room, 10)) === 0) at.push({ i, text: d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) });
  });
  return at.filter(t => (t.i + .5) / n * width > 18 && (t.i + .5) / n * width < width - 18);
}

function span(p: Point, step: number, range: Range, last: boolean) {
  const still = last ? ', ещё идёт' : '';
  if (range === 'month') return date(p.t, true) + still;
  if (range === 'week') return `${date(p.t, true)}, ${clock(p.t)}–${clock(p.t + step)}${still}`;
  return `${clock(p.t)}–${clock(p.t + step)}${still}`;
}

/**
 * Several measures over one time axis, one under another like the tracks of an editor, because what matters is what
 * happened at the same moment: visitors came, errors grew, the processor was busy. One playhead goes through all of
 * them, and the numbers under it stand next to the names.
 */
export function Timeline({ series, range, tracks }: { series: Series; range: Range; tracks: Track[] }) {
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const { points, step } = series, n = points.length;
  const drawn = useMemo(() => tracks.map(t => {
    const values = points.map(t.of);
    const max = t.max ?? ceiling(Math.max(0, ...values.filter(v => v !== undefined)));
    return { ...t, values, max, ...shape(values, width || 1, max) };
  }), [points, tracks, width]);

  const lastSeen = points.findLastIndex(p => p.r !== undefined);
  const shown = at ?? lastSeen, point = points[shown];
  const move = (e: PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    setAt(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left) / box.width * n))));
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
    if (e.key === 'Escape') setAt(null);
    if (!by) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(n - 1, shown + by)));
  };

  return (
    <div className="timeline" tabIndex={0} role="group" aria-label="Графики по времени. Стрелки влево и вправо двигают отметку" onKeyDown={key} onBlur={() => setAt(null)}>
      <p className={`moment${at === null ? '' : ' on'}`} aria-live="polite">
        {point ? <><b>{span(point, step, range, shown === n - 1)}</b>{at !== null && point.r === undefined && ' · нет данных'}</> : 'Пока нет данных'}
      </p>
      <div className="tracks">
        {drawn.map(t => {
          const v = point && t.of(point);
          return (
            <div key={t.id} className={`track${t.bad ? ' bad' : ''}`}>
              <div className="name"><span>{t.name}</span><b>{v === undefined ? '–' : t.show(v)}</b></div>
              <div className="plot">
                <span className="most">{t.show(t.max)}</span>
                {width > 0 && (
                  <svg width={width} height={H + 1} aria-hidden="true">
                    <path className="grid" d={`M0 ${top + .5}H${width}M0 ${H + .5}H${width}`} />
                    {t.as === 'bars'
                      ? t.values.map((v, i) => v ? <rect key={i} className="bar" x={i * t.step + Math.min(1, t.step * .15)} width={Math.max(1.5, Math.min(24, t.step - 2))} y={Math.min(t.y(v), H - 3)} height={Math.max(3, H - t.y(v))} rx={Math.min(3, t.step / 3)} /> : null)
                      : <><path className="wash" d={t.area} /><path className="line" d={t.line} />{t.dots.map(([a, b]) => <circle key={a} className="dot" cx={a} cy={b} r="3" />)}</>}
                    {at !== null && v !== undefined && t.as !== 'bars' && <circle className="here" cx={(shown + .5) * t.step} cy={t.y(v)} r="4" />}
                  </svg>
                )}
              </div>
            </div>
          );
        })}
        <div className="axis">{width > 0 && ticks(points, range, width).map(t => <span key={t.i} style={{ left: `${(t.i + .5) / n * 100}%` }}>{t.text}</span>)}</div>
        <div className="reach" ref={ref} onPointerMove={move} onPointerDown={move} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null); }}>
          {at !== null && <i style={{ transform: `translateX(${((at + .5) / n * width).toFixed(1)}px)` }} />}
        </div>
      </div>
      <Table series={series} range={range} tracks={tracks} />
    </div>
  );
}

/** The same numbers as text; for a day by the hour, or it would be 288 lines. */
function Table({ series, range, tracks }: { series: Series; range: Range; tracks: Track[] }) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => {
    if (!open) return [];
    const each = range === 'day' ? 12 : 1, out: { t: number; values: string[] }[] = [];
    for (let i = 0; i < series.points.length; i += each) {
      const part = series.points.slice(i, i + each).filter(p => p.r !== undefined);
      if (part.length) out.push({ t: part[0].t, values: tracks.map(t => { const v = part.map(p => t.of(p) ?? 0); return t.show(t.as === 'bars' ? v.reduce((a, b) => a + b, 0) : Math.max(...v)); }) });
    }
    return out.reverse();
  }, [open, series, range, tracks]);
  return (
    <details className="as-table" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Показать таблицей</summary>
      <div className="scroll"><table>
        <thead><tr><th>Время</th>{tracks.map(t => <th key={t.id} className="n">{t.name}{t.as === 'bars' ? '' : ', до'}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.t}><td>{range === 'month' ? date(r.t) : `${date(r.t)}, ${clock(r.t)}`}</td>{r.values.map((v, i) => <td key={i} className="n">{v}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  );
}

export function Days({ days, since }: { days: { d: string; v: number; w: number; fresh: number }[]; since: string | null }) {
  const [at, setAt] = useState<number | null>(null);
  const all = useMemo(() => {
    const known = new Map(days.map(d => [d.d, d])), out = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const id = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      out.push({ t: d.getTime() / 1000, day: known.get(id) ?? null });
    }
    return out;
  }, [days]);
  const max = ceiling(Math.max(0, ...days.map(d => d.v))), shown = all[at ?? 29];
  return (
    <div className="days">
      <p className={`moment${at === null ? '' : ' on'}`} aria-live="polite">
        <b>{date(shown.t, true)}{at === null || at === 29 ? ', сегодня' : ''}</b>
        {shown.day ? `: ${count(shown.day.v, 'посетитель', 'посетителя', 'посетителей')}, видео смотрели ${num(shown.day.w)}` : ': нет данных'}
      </p>
      <div className="columns" onPointerLeave={() => setAt(null)}>
        <span className="most">{num(max)}</span>
        {all.map((d, i) => (
          <button key={d.t} type="button" tabIndex={i === (at ?? 29) ? 0 : -1} className={i === at ? 'on' : ''} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}
            aria-label={`${date(d.t)}: ${d.day ? `${d.day.v}, смотрели ${d.day.w}` : 'нет данных'}`}
            onKeyDown={e => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (by) ((by < 0 ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling) as HTMLElement | null)?.focus();
            }}>
            {d.day && d.day.v > 0 && <i style={{ height: `${d.day.v / max * 100}%` }}><i style={{ height: `${d.day.w / d.day.v * 100}%` }} /></i>}
          </button>
        ))}
      </div>
      <div className="ends"><span>{date(all[0].t)}</span><span className="legend"><i className="all" />зашли <i className="some" />смотрели</span><span>сегодня</span></div>
      {since && days.length < 30 && <p className="hint">Считаем с {date(new Date(since).getTime() / 1000)}.</p>}
    </div>
  );
}

export function Shares({ rows, total, most = 6 }: { rows: { name: string; n: number }[]; total: number; most?: number }) {
  const top = rows.slice(0, most), rest = rows.slice(most).reduce((a, r) => a + r.n, 0);
  if (rest) top.push({ name: 'Остальные', n: rest });
  if (!top.length) return <p className="hint">Пока никого не было.</p>;
  return (
    <ul className="shares">
      {top.map(r => <li key={r.name}><span>{r.name}</span><i><i style={{ width: `${r.n / total * 100}%` }} /></i><b>{num(r.n)}</b><em>{percent(r.n / total * 100)}</em></li>)}
    </ul>
  );
}
