// A glass panel that opens from a button of the top bar or of a page's head (the «Ещё» menu, the profile, a
// catalogue's filter). It grows out of its button (a short fade and rise, 180 ms, the strong ease-out; a fade only
// with reduced motion / «Мягкие»), and goes on a click outside it, on Esc / Back, when the page moves or changes.
// While it is open it has the keys (movixio-ui's «mvx_pop»: the arrows walk its items by where they are, Enter
// presses one); closed, the keys go back to its button.

import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { bridge, useActivate, useClasses, useEvent, useMotionLevel } from './bridge';

export const EASE = [0.23, 1, 0.32, 1] as const;

interface Place {
  left: number;
  top: number;
  origin: string;
  maxHeight: number;
}

function place(anchor: HTMLElement, width: number, align: 'start' | 'end' | 'center'): Place {
  const r = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const w = Math.min(width, vw - 24);
  let left = align === 'end' ? r.right - w : align === 'center' ? r.left + r.width / 2 - w / 2 : r.left;
  left = Math.round(Math.max(12, Math.min(vw - w - 12, left)));
  const top = Math.round(r.bottom + 10);
  const ox = Math.round(Math.max(0, Math.min(w, r.left + r.width / 2 - left)));
  return { left, top, origin: ox + 'px 0px', maxHeight: Math.max(160, window.innerHeight - top - 16) };
}

/** The click the present press ends with goes nowhere. */
function dropClick() {
  const off = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointerdown', off, true);
  };
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    off();
  };
  const up = () => window.setTimeout(off, 60); // the click comes right after it, or not at all
  window.addEventListener('click', stop, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointerdown', off, true);
}

export interface PopoverApi {
  /** Close it now and give the keys back (before an action that opens something else). */
  close: () => void;
}

export function Popover({
  anchor,
  width,
  align = 'start',
  label,
  className,
  onClose,
  handle,
  children,
}: {
  anchor: HTMLElement;
  width: number;
  align?: 'start' | 'end' | 'center';
  label: string;
  className?: string;
  onClose: () => void;
  /** The opener's hold on it: its button pressed again closes it the same way a click outside does. */
  handle?: MutableRefObject<PopoverApi | null>;
  children: (api: PopoverApi) => ReactNode;
}) {
  const level = useMotionLevel();
  const box = useRef<HTMLDivElement | null>(null);
  const release = useRef<(() => void) | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [at, setAt] = useState<Place>(() => place(anchor, width, align));

  const close = () => {
    const r = release.current;
    release.current = null;
    if (r) r();
    closeRef.current();
  };
  const api = useRef<PopoverApi>({ close });
  api.current.close = close;

  useLayoutEffect(() => {
    if (!handle) return;
    const mine = api.current;
    handle.current = mine;
    return () => {
      if (handle.current === mine) handle.current = null;
    };
  }, [handle]);

  // the keys: taken once it is drawn, given back when it goes
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    try {
      const b = bridge();
      release.current = b.keys ? b.keys(el, () => api.current.close(), anchor) : null;
    } catch (e) {
      release.current = null;
    }
    return () => {
      const r = release.current;
      release.current = null;
      if (r) r();
    };
  }, [anchor]);

  // a press outside (its own button toggles it itself), the window resized or left
  useEffect(() => {
    const down = (e: PointerEvent) => {
      // after a key Lampa keeps the pointer off the page until the mouse moves: the press has the document under it
      const t = (e.target === document.documentElement ? document.elementFromPoint(e.clientX, e.clientY) : e.target) as Element | null;
      if (!t || (box.current && box.current.contains(t)) || anchor.contains(t)) return;
      api.current.close();
      // the press has closed the panel, it does not open the title under it as well; the bar's and the head's own
      // buttons answer at once
      if (!t.closest || !t.closest('.mvx-top, .mvx-head-host')) dropClick();
    };
    const away = () => api.current.close();
    const resize = () => setAt(place(anchor, width, align));
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', resize);
    window.addEventListener('blur', away);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('resize', resize);
      window.removeEventListener('blur', away);
    };
  }, [anchor, width, align]);

  useEvent('page', () => api.current.close());
  useEvent('glide', () => api.current.close());

  const full = level === 'full';
  return createPortal(
    <motion.div
      ref={box}
      role="dialog"
      aria-label={label}
      className={'mvx-pop' + (className ? ' ' + className : '')}
      style={{ left: at.left, top: at.top, width: Math.min(width, window.innerWidth - 24), maxHeight: at.maxHeight, transformOrigin: at.origin }}
      initial={full ? { opacity: 0, transform: 'translateY(-6px) scale(0.97)' } : { opacity: 0 }}
      animate={{ opacity: 1, transform: 'translateY(0px) scale(1)', transition: { duration: level === 'off' ? 0 : 0.18, ease: EASE } }}
      exit={{ opacity: 0, transform: full ? 'translateY(-4px) scale(0.98)' : 'translateY(0px) scale(1)', transition: { duration: level === 'off' ? 0 : 0.12, ease: EASE } }}
    >
      {children(api.current)}
    </motion.div>,
    document.getElementById('mvx-root') || document.body,
  );
}

/** An item of a popover: a row the pointer and the keys press (Lampa's «hover:enter» or a click, once). */
export function PopItem({
  onPress,
  className,
  role = 'menuitem',
  checked,
  active,
  children,
  title,
}: {
  onPress: () => void;
  className?: string;
  role?: string;
  checked?: boolean;
  active?: boolean;
  children: ReactNode;
  title?: string;
}) {
  const ref = useActivate<HTMLDivElement>(onPress);
  useClasses(ref, { 'is-on': !!checked, 'is-active': !!active });
  return (
    <div
      ref={ref}
      role={role}
      tabIndex={-1}
      title={title}
      aria-checked={checked === undefined ? undefined : checked}
      className={'mvx-pop__item selector' + (className ? ' ' + className : '')}
    >
      {children}
    </div>
  );
}
