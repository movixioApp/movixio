// «?» on a computer: the keys of the site and of the player in one window (the canvas's glass). Lampa's controller
// gives the window the keys while it is open (Esc / Backspace close it, «?» too); a click outside or on ✕ closes it.
// The player's keys are player-ui's own (tools/player-ui/src/ui/App.tsx): keep the list in step with it.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { bridge, useActivate, useEvent, useMotionLevel } from './bridge';
import { EASE } from './Popover';
import { Close } from './icons';
import { T } from './i18n';

type Row = [keys: string[], what: string];

const SITE: Row[] = [
  [['/'], T('Поиск')],
  [['←', '↑', '→', '↓'], T('Ходить по экрану')],
  [['Enter'], T('Открыть')],
  [['Esc', 'Backspace'], T('Назад')],
  [[T('Колёсико')], T('Листать страницу')],
  [[T('Правая кнопка'), T('Enter (держать)')], T('Действия: закладки, «Моё», отметить серию просмотренной')],
  [['?'], T('Эта подсказка')],
];

const PLAYER: Row[] = [
  [[T('Пробел'), 'Enter'], T('Пауза и продолжение')],
  [['←', '→'], T('На 10 секунд назад и вперёд')],
  [['↑', '↓'], T('Громкость')],
  [['M'], T('Без звука')],
  [['F'], T('Во весь экран')],
  [['Esc', 'Backspace'], T('Закрыть плеер')],
];

let opener: ((on?: boolean) => void) | null = null;

/** Opens the window (the profile menu's «Клавиши»). */
export function openKeysHelp() {
  if (opener) opener(true);
}

function Rows({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section className="mvx-keys__col">
      <h3 className="mvx-keys__kicker">{title}</h3>
      <dl className="mvx-keys__list">
        {rows.map(([keys, what]) => (
          <div className="mvx-keys__row" key={what}>
            <dt>
              {keys.map((k, i) => (
                <span key={k}>
                  {i > 0 && <i className="mvx-keys__or">{keys.length > 2 ? '' : T('или')}</i>}
                  <kbd>{k}</kbd>
                </span>
              ))}
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const level = useMotionLevel();
  const box = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const x = useActivate<HTMLDivElement>(() => closeRef.current());
  useLayoutEffect(() => {
    const el = box.current;
    const b = bridge();
    if (!el || !b.keys) return undefined;
    return b.keys(el, () => closeRef.current(), null);
  }, []);
  const d = level === 'off' ? 0 : 1;
  return (
    <motion.div
      className="mvx-keys"
      role="presentation"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.18 * d, ease: EASE } }}
      exit={{ opacity: 0, transition: { duration: 0.14 * d } }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) closeRef.current();
      }}
    >
      <motion.div
        ref={box}
        className="mvx-keys__panel"
        role="dialog"
        aria-modal="true"
        aria-label={T('Клавиши')}
        initial={level === 'full' ? { opacity: 0, transform: 'translateY(10px) scale(0.98)' } : { opacity: 0 }}
        animate={{ opacity: 1, transform: 'translateY(0px) scale(1)', transition: { duration: 0.22 * d, ease: EASE } }}
        exit={level === 'full' ? { opacity: 0, transform: 'translateY(6px) scale(0.98)', transition: { duration: 0.14 * d } } : { opacity: 0, transition: { duration: 0.12 * d } }}
      >
        <div className="mvx-keys__head">
          <h2 className="mvx-keys__title">{T('Клавиши')}</h2>
          <div ref={x} className="mvx-keys__close selector" role="button" aria-label={T('Закрыть')} title={T('Закрыть (Esc)')}>
            <Close />
          </div>
        </div>
        <div className="mvx-keys__cols">
          <Rows title={T('На сайте')} rows={SITE} />
          <Rows title={T('В плеере')} rows={PLAYER} />
        </div>
      </motion.div>
    </motion.div>
  );
}

export function KeysHelp() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    opener = (on) => setOpen((v) => (on === undefined ? !v : on));
    return () => {
      opener = null;
    };
  }, []);
  useEvent('keyshelp', () => setOpen((v) => !v));
  useEvent('page', () => setOpen(false));
  const root = document.getElementById('mvx-root');
  if (!root) return null;
  return createPortal(<AnimatePresence>{open && <Panel key="keys" onClose={() => setOpen(false)} />}</AnimatePresence>, root);
}
