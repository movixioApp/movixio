// Shared pieces of the downloads screens: icons (own drawings), the progress ring, a bottom sheet over Lampa's UI.

import { useEffect, useRef, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { overall, type DlItem } from './native';

declare const Lampa: any;

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const IcoDownload = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M12 4.5v10.5M7.5 11l4.5 4.5 4.5-4.5M5.5 19.5h13" /></svg>
);
/** The header button: a fuller glyph, the same visual weight as Lampa's own head icons. */
export const IcoDownloadHead = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M12 3v12M6.8 10.2 12 15.4l5.2-5.2M4 15.5V18a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2.5" /></svg>
);
export const IcoCheck = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S} strokeWidth={2.4}><path d="M6 12.5l4 4 8-9" /></svg>
);
export const IcoPause = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" fill="currentColor"><rect x="7.5" y="6.5" width="3" height="11" rx="1" /><rect x="13.5" y="6.5" width="3" height="11" rx="1" /></svg>
);
export const IcoStop = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" fill="currentColor"><rect x="8.5" y="8.5" width="7" height="7" rx="1.2" /></svg>
);
export const IcoAlert = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M12 7.5v6" /><circle cx="12" cy="17" r="0.6" fill="currentColor" /></svg>
);
export const IcoPlay = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z" /></svg>
);
export const IcoTrash = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7M10.5 10.5v5.5M13.5 10.5v5.5" /></svg>
);
export const IcoRetry = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M19 12a7 7 0 1 1-2.2-5.1M19 4.5v4h-4" /></svg>
);
export const IcoWifi = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M3.5 9.5a12 12 0 0 1 17 0M6.5 12.7a7.6 7.6 0 0 1 11 0M9.5 15.8a3.3 3.3 0 0 1 5 0" /><circle cx="12" cy="18.6" r="0.7" fill="currentColor" /></svg>
);
export const IcoBack = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M14.5 5.5L8 12l6.5 6.5" /></svg>
);
export const IcoMore = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="18" cy="12" r="1.7" /></svg>
);
export const IcoOffline = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><path d="M3.5 9.5a12 12 0 0 1 4.3-2.8M11 5.6a12 12 0 0 1 9.5 3.9M6.5 12.7a7.6 7.6 0 0 1 3.6-2M14.3 10.6a7.6 7.6 0 0 1 3.2 2.1M9.5 15.8a3.3 3.3 0 0 1 5 0M4 4l16 16" /></svg>
);
export const IcoPhone = () => (
  <svg className="mxd-ico" viewBox="0 0 24 24" {...S}><rect x="7" y="3.5" width="10" height="17" rx="2.2" /><path d="M10.5 17.5h3" /></svg>
);

/** The state of one download as a small round button: ⬇ / ring / ✓ / !. */
export function StateIcon({ item, big }: { item?: DlItem; big?: boolean }) {
  const cls = 'mxd-state' + (big ? ' mxd-state--big' : '');
  if (!item) return <span className={cls}><IcoDownload /></span>;
  if (item.state === 'done') return <span className={cls + ' is-done'}><IcoCheck /></span>;
  if (item.state === 'error' || item.state === 'space') return <span className={cls + ' is-error'}><IcoAlert /></span>;
  const p = overall(item);
  const waiting = item.state === 'queued' || item.state === 'wifi' || (item.state === 'server' && !(item.server && item.server.progress));
  return (
    <span className={cls + ' is-ring' + (waiting ? ' is-wait' : '') + (item.state === 'paused' ? ' is-paused' : '')}>
      <Ring value={p} />
      {item.state === 'paused' ? <IcoDownload /> : <IcoStop />}
    </span>
  );
}

export function Ring({ value }: { value: number }) {
  const r = 10.5;
  const c = 2 * Math.PI * r;
  return (
    <svg className="mxd-ring" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r={r} className="mxd-ring__track" />
      <circle cx="12" cy="12" r={r} className="mxd-ring__bar" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))} />
    </svg>
  );
}

// ------------------------------------------------------------------ bottom sheet over Lampa

let sheetHost: HTMLElement | null = null;
let sheetRoot: Root | null = null;

/** The element the remote is on now, to give the focus back to once a sheet or a select closes (Lampa's own toggle
 *  of the screen would put it on the first row). */
export function rememberFocus(): () => void {
  const el = document.querySelector('.selector.focus') as HTMLElement | null;
  return () => {
    if (!el || !el.isConnected || el.offsetParent === null) return;
    try { (window as any).Navigator.focus(el); } catch (e) { /* no Navigator */ }
  };
}

/** The remote in a sheet: what it comes to is brought into sight (a long sheet, a row of chips that goes on). */
function walk(way: string) {
  try {
    (window as any).Navigator.move(way);
    const el = sheetHost && sheetHost.querySelector('.selector.focus');
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'center' });
  } catch (e) { /* no Navigator */ }
}

/** A phone's sheet goes down as it came. What goes is a still copy of it: the sheet itself is over at once, and nothing in
 *  it changes on the way (the download it began, its search). */
function slideOut() {
  const layer = sheetHost && sheetHost.querySelector('.mxd-sheet-layer');
  if (!layer || !document.body.classList.contains('true--mobile') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const out = document.createElement('div');
  out.className = 'mxd-sheet-host is-out';
  out.setAttribute('aria-hidden', 'true');
  out.appendChild(layer.cloneNode(true));
  document.body.appendChild(out);
  const from = layer.querySelectorAll('*');
  out.firstElementChild!.querySelectorAll('*').forEach((el, i) => {
    el.classList.remove('selector', 'focus');
    if (from[i].scrollTop) el.scrollTop = from[i].scrollTop;
    if (from[i].scrollLeft) el.scrollLeft = from[i].scrollLeft;
  });
  setTimeout(() => out.remove(), 240);
}

/** Show a sheet; it closes itself through `close`. Lampa's Back (remote, Android back) closes it too. */
export function openSheet(render: (close: () => void) => ReactNode, onClosed?: () => void) {
  if (!sheetHost) {
    sheetHost = document.createElement('div');
    sheetHost.className = 'mxd-sheet-host';
    document.body.appendChild(sheetHost);
    sheetRoot = createRoot(sheetHost);
  }
  let prev = '';
  try { prev = Lampa.Controller.enabled().name; } catch (e) { /* no controller */ }
  const restore = rememberFocus();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    slideOut();
    sheetRoot!.render(null);
    try { if (prev && prev !== 'mx_sheet') { Lampa.Controller.toggle(prev); restore(); } } catch (e) { /* gone */ }
    if (onClosed) onClosed();
  };
  try {
    Lampa.Controller.add('mx_sheet', {
      invisible: true,
      toggle: () => {
        const el = sheetHost!.querySelector('.mxd-sheet');
        if (el) {
          Lampa.Controller.collectionSet(el);
          Lampa.Controller.collectionFocus(false, el);
        }
      },
      up: () => walk('up'),
      down: () => walk('down'),
      left: () => walk('left'),
      right: () => walk('right'),
      back: close,
    });
  } catch (e) { /* no controller */ }
  sheetRoot!.render(<SheetFrame key={Date.now()} onClose={close}>{render(close)}</SheetFrame>);
  setTimeout(() => { try { Lampa.Controller.toggle('mx_sheet'); } catch (e) { /* no controller */ } }, 30);
  return close;
}

function SheetFrame({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (el) requestAnimationFrame(() => el.classList.add('is-in'));
  }, []);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (!box.current) return;
    drag.current = { id: e.pointerId, y: e.clientY, t: performance.now(), dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    box.current.style.transition = 'none';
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
    const v = d.dy / Math.max(1, performance.now() - d.t);
    if (d.dy > el.offsetHeight / 3 || (d.dy > 24 && v > 0.45)) {
      el.style.transform = 'translate3d(0,100%,0)';
      setTimeout(onClose, 160);
    } else {
      el.style.transform = '';
    }
  };

  return (
    <div className="mxd-sheet-layer" onClick={onClose}>
      <div ref={box} className="mxd-sheet" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="mxd-sheet__grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span className="mxd-sheet__grip" />
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * A button for a finger, a mouse and Lampa's remote. Lampa sends a native 'hover:enter' for OK on the remote and,
 * 20 ms after a click, for any `.selector` it navigates; the click itself is handled at once. Whichever comes first
 * wins, the other one (within 450 ms) is the same press.
 */
/** A press on a plain element: its own click (Lampa drops clicks it cannot tell came from a finger or a mouse) and
 *  Lampa's hover:enter (OK on a remote, or Lampa's own click), counted once. */
export function bindPress(el: HTMLElement, fn: () => void) {
  let last = 0;
  const fire = () => {
    const t = Date.now();
    if (t - last < 450) return;
    last = t;
    fn();
  };
  el.addEventListener('click', (e) => { e.stopPropagation(); fire(); });
  el.addEventListener('hover:enter', fire);
}

export function Btn({ className, onPress, children, label }: {
  className?: string; onPress(): void; children?: ReactNode; label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(onPress);
  const last = useRef(0);
  fn.current = onPress;
  const fire = () => {
    const t = Date.now();
    if (t - last.current < 450) return;
    last.current = t;
    fn.current();
  };
  const fireRef = useRef(fire);
  fireRef.current = fire;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = () => fireRef.current();
    el.addEventListener('hover:enter', h);
    return () => el.removeEventListener('hover:enter', h);
  }, []);
  return (
    <div ref={ref} role="button" aria-label={label} className={'selector ' + (className || '')}
      onClick={(e) => { e.stopPropagation(); fire(); }}>
      {children}
    </div>
  );
}
