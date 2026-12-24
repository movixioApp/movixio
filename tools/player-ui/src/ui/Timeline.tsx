import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { T } from '../i18n';
import { actions, type SkipMark } from '../lampa/bridge';
import { clock, cls, MINUS } from './util';

interface Props {
  time: number;
  duration: number;
  buffered: number;
  /** Intro, recap, credits, preview: coloured bands on the bar, their name next to the time over them. */
  marks?: SkipMark[];
  /** Phone layout: elapsed above the bar on the left, remaining on the right, no switching. */
  phone?: boolean;
  /** TV: the phone's labels, the bar takes the remote's focus, `preview` is where the arrows have moved to so far. */
  tv?: boolean;
  preview?: number | null;
  /** In a room someone else drives: the bar only shows where it is (a press says who drives). */
  locked?: boolean;
  onScrub(active: boolean): void;
}

const TIME_MODE = 'lpx_time_mode';

export function Timeline({ time, duration, buffered, marks, phone, tv, preview, locked, onScrub }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  // where the pointer (or finger) last was over the bar: the time there fades out in place
  const [last, setLast] = useState(0);
  const [elapsed, setElapsed] = useState(() => localStorage.getItem(TIME_MODE) === 'elapsed');
  const known = duration > 0 && isFinite(duration);
  const hours = known && duration >= 3600;

  const ratio = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return r.width ? Math.max(0, Math.min(1, (x - r.left) / r.width)) : 0;
  };

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (!known || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    if (locked) { actions.lockedNotice(); return; }
    bar.current!.setPointerCapture(e.pointerId);
    const r = ratio(e.clientX);
    setDrag(r);
    setLast(r);
    onScrub(true);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!known) return;
    const r = ratio(e.clientX);
    setLast(r);
    if (drag !== null) setDrag(r);
    if (e.pointerType === 'mouse') setHover(r);
  };
  const end = (e: RPointerEvent<HTMLDivElement>, commit: boolean) => {
    if (drag === null) return;
    const r = ratio(e.clientX);
    setDrag(null);
    if (e.pointerType !== 'mouse') setHover(null);
    onScrub(false);
    if (commit) actions.seek(r * duration);
  };

  const pv = preview != null && known ? Math.max(0, Math.min(1, preview / duration)) : null;
  const played = drag !== null ? drag : pv !== null ? pv : known ? Math.min(1, time / duration) : 0;
  const tip = drag !== null ? drag : pv !== null ? pv : hover;
  const at = tip !== null ? tip : last;
  const width = bar.current ? bar.current.offsetWidth : 1000;
  const edge = Math.min(0.5, (hours ? 36 : 26) / width);
  const shown = drag !== null ? drag * duration : pv !== null ? pv * duration : time;
  const lay = phone || tv;
  const bands = known && marks ? marks.map((m) => ({ ...m, to: Math.min(duration, m.end ?? duration) })).filter((m) => m.to > m.start) : [];
  const over = bands.find((m) => at * duration >= m.start && at * duration < m.to);
  const label = lay
    ? (known ? MINUS + clock(duration - shown, hours) : '')
    : elapsed || !known
      ? clock(shown, hours) + (known ? ' / ' + clock(duration, hours) : '')
      : MINUS + clock(duration - shown, hours);

  return (
    <div className="lpx-seek">
      {lay && <div className={cls('lpx-elapsed', (drag !== null || pv !== null) && 'is-drag')}>{clock(shown, hours)}</div>}
      <div
        ref={bar}
        data-tv={tv ? 'seek' : undefined}
        className={cls('lpx-tl', drag !== null && 'lpx-tl--drag', pv !== null && 'lpx-tl--preview', !known && 'lpx-tl--live', locked && 'lpx-tl--locked')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => end(e, true)}
        onPointerCancel={(e) => end(e, false)}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => e.stopPropagation()}
        role="slider"
        aria-label={T('Перемотка')}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration) || 0}
        aria-valuenow={Math.round(shown)}
        aria-readonly={locked || undefined}
      >
        <div className="lpx-tl__track">
          <div className="lpx-tl__buf" style={{ transform: `scaleX(${known ? Math.min(1, buffered / duration) : 0})` }} />
          <div className="lpx-tl__hover" style={{ transform: `scaleX(${at})` }} />
          <div className="lpx-tl__played" style={{ transform: `scaleX(${played})` }} />
          {bands.map((m) => (
            <div
              key={m.type}
              className={cls('lpx-tl__mark', 'lpx-tl__mark--' + m.type)}
              style={{ left: (m.start / duration) * 100 + '%', width: ((m.to - m.start) / duration) * 100 + '%', background: m.color || undefined }}
            />
          ))}
        </div>
        {known && <div className="lpx-tl__thumb" style={{ left: played * 100 + '%' }} />}
        {known && (
          <div
            className={cls('lpx-tl__tip', tip !== null && 'is-on')}
            style={{ left: Math.max(edge, Math.min(1 - edge, at)) * 100 + '%' }}
            aria-hidden="true"
          >
            {clock(at * duration, hours)}
            {over && <span className="lpx-tl__tip-mark"> · {over.name}</span>}
          </div>
        )}
      </div>
      <button
        type="button"
        tabIndex={-1}
        className="lpx-clock"
        onClick={(e) => {
          e.stopPropagation();
          if (lay) return;
          const next = !elapsed;
          setElapsed(next);
          localStorage.setItem(TIME_MODE, next ? 'elapsed' : 'remaining');
        }}
      >
        {label}
      </button>
    </div>
  );
}
