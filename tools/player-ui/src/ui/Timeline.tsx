import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { T } from '../i18n';
import { actions, type SkipMark } from '../lampa/bridge';
import { holdAt, type Hold } from './hold';
import { clock, cls, MINUS } from './util';

interface Props {
  time: number;
  duration: number;
  buffered: number;
  /** Intro, recap, credits, preview: coloured bands on the bar, their name next to the time over them. */
  marks?: SkipMark[];
  /** Phone layout: elapsed above the bar on the left, remaining on the right, no switching. */
  phone?: boolean;
  /** TV: the bar takes the remote's focus, the time goes with its knob; `hold`: an arrow is held, its mark runs. */
  tv?: boolean;
  hold?: Hold | null;
  /** In a room someone else drives: the bar only shows where it is (a press says who drives). */
  locked?: boolean;
  onScrub(active: boolean): void;
}

const TIME_MODE = 'lpx_time_mode';
/** As long as the longest glide of a jump (styles.css .lpx-tl--jump). */
const GLIDE_MS = 350;

/** The two times need this much room (em) not to run into each other. */
const TIMES_EM = 4.6;

/** Where a held arrow has got to: a tick with its time, and the stretch from the knob to it. */
function HoldMark({ hold, time, duration, hours }: { hold: Hold; time: number; duration: number; hours: boolean }) {
  const mark = useRef<HTMLDivElement>(null);
  const reach = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const now = useRef(time);
  now.current = time;
  useLayoutEffect(() => {
    const el = mark.current!;
    const bar = el.parentElement!;
    const room = (TIMES_EM * parseFloat(getComputedStyle(el).fontSize)) / (el.offsetWidth || 1);
    let raf = 0;
    const draw = () => {
      hold.at = holdAt(hold, duration, performance.now());
      const a = Math.min(1, now.current / duration);
      const b = hold.at / duration;
      el.style.transform = `translateX(${b * 100}%)`;
      reach.current!.style.transform = `translateX(${Math.min(a, b) * 100}%) scaleX(${Math.abs(b - a)})`;
      const c = clock(hold.at, hours);
      if (text.current!.textContent !== c) text.current!.textContent = c;
      bar.classList.toggle('lpx-tl--near', Math.abs(b - a) < room);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); bar.classList.remove('lpx-tl--near'); };
  }, [hold, duration, hours]);
  return (
    <>
      <div className="lpx-tl__reach"><div ref={reach} /></div>
      <div ref={mark} className="lpx-tl__run lpx-tl__run--hold">
        <span className="lpx-tl__tick" />
        <span ref={text} className="lpx-tl__at" />
      </div>
    </>
  );
}

export function Timeline({ time, duration, buffered, marks, phone, tv, hold, locked, onScrub }: Props) {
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

  const played = drag !== null ? drag : known ? Math.min(1, time / duration) : 0;
  const tip = drag !== null ? drag : hover;
  const at = tip !== null ? tip : last;
  const width = bar.current ? bar.current.offsetWidth : 1000;
  const edge = Math.min(0.5, (hours ? 36 : 26) / width);
  const shown = drag !== null ? drag * duration : time;
  const lay = phone || tv;
  // a TV and a phone: a jump glides there, to its end whatever else is drawn meanwhile; the time going by just stands
  // where it is (a glide each second keeps a TV box busy)
  const before = useRef(time);
  const glide = useRef(0);
  if (lay && Math.abs(time - before.current) > 3) glide.current = Date.now() + GLIDE_MS;
  const jump = Date.now() < glide.current;
  useEffect(() => { before.current = time; }, [time]);
  const bands = known && marks ? marks.map((m) => ({ ...m, to: Math.min(duration, m.end ?? duration) })).filter((m) => m.to > m.start) : [];
  const over = bands.find((m) => at * duration >= m.start && at * duration < m.to);
  const label = lay
    ? (known ? MINUS + clock(duration - shown, hours) : '')
    : elapsed || !known
      ? clock(shown, hours) + (known ? ' / ' + clock(duration, hours) : '')
      : MINUS + clock(duration - shown, hours);

  return (
    <div className="lpx-seek">
      {(phone || (tv && !known)) && <div className="lpx-elapsed">{clock(shown, hours)}</div>}
      <div
        ref={bar}
        data-tv={tv ? 'seek' : undefined}
        className={cls('lpx-tl', drag !== null && 'lpx-tl--drag', jump && 'lpx-tl--jump', !known && 'lpx-tl--live', locked && 'lpx-tl--locked')}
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
        {known && phone && <div className="lpx-tl__run" style={{ transform: `translateX(${played * 100}%)` }}><span className="lpx-tl__thumb" /></div>}
        {known && !lay && <div className="lpx-tl__thumb" style={{ left: played * 100 + '%' }} />}
        {known && tv && hold && <HoldMark hold={hold} time={time} duration={duration} hours={hours} />}
        {known && tv && (
          <div className="lpx-tl__run" style={{ transform: `translateX(${played * 100}%)` }}>
            <span className="lpx-tl__thumb" />
            <span className="lpx-tl__at">{clock(shown, hours)}</span>
          </div>
        )}
        {known && !(tv && drag !== null) && (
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
