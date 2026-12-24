// The preview when the pointer rests on a poster (the canvas's «Новинки» and «Карточки»): a glass card grows out of
// the poster (a spring, 0.35 s, a little bounce), with the backdrop, the name, ▶ / В Моё / Трейлер / Подробнее, the
// facts and a few lines about it. It goes at once (120 ms) when the pointer leaves both, the page moves or a key is
// pressed. The delay is the person's («Превью при наведении»: at once, 0.3 s, 0.7 s, off).

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { bridge, titleOf, useEvent, useMotionLevel, type Card, type Hover, type Rating } from './bridge';
import { Check, Info, Play, Plus, ThumbDown, ThumbUp, Trailer } from './icons';
import { T } from './i18n';

interface Shown {
  card: Card;
  el: HTMLElement;
  left: number;
  top: number;
  width: number;
  origin: string;
}

const EST_TEXT = 176; // the part under the picture, for placing it before it is measured

function place(h: Hover): Shown | null {
  const view = (h.el.querySelector('.card__view') as HTMLElement | null) || h.el;
  const r = view.getBoundingClientRect();
  if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return null;
  const width = Math.round(Math.max(320, Math.min(420, r.width * 2.1)));
  const height = width * 0.5625 + EST_TEXT;
  const left = Math.round(Math.max(16, Math.min(window.innerWidth - width - 16, r.left + r.width / 2 - width / 2)));
  const top = Math.round(Math.max(84, Math.min(window.innerHeight - height - 16, r.top + r.height / 2 - height * 0.42)));
  const ox = Math.round(r.left + r.width / 2 - left);
  const oy = Math.round(r.top + r.height / 2 - top);
  return { card: h.card, el: h.el, left, top, width, origin: ox + 'px ' + oy + 'px' };
}

function PreviewCard({ shown, level, onEnter, onLeave }: { shown: Shown; level: 'full' | 'soft' | 'off'; onEnter: () => void; onLeave: (to: EventTarget | null) => void }) {
  const b = bridge();
  const card = shown.card;
  const [booked, setBooked] = useState(() => b.isBooked(card));
  const [rating, setRating] = useState<Rating>(() => b.rating(card));
  const name = titleOf(card);
  const art = card.backdrop_path ? b.image(card.backdrop_path, 'w780') : card.poster_path ? b.image(card.poster_path, 'w500') : '';
  const meta = b.meta(card);
  const spring = level === 'full' ? { type: 'spring' as const, duration: 0.35, bounce: 0.15 } : { duration: level === 'off' ? 0 : 0.18 };
  const act = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };
  return (
    <motion.article
      className="mvx-preview"
      aria-label={T('Превью: {name}', { name })}
      style={{ left: shown.left, top: shown.top, width: shown.width, transformOrigin: shown.origin }}
      initial={level === 'full' ? { opacity: 0, transform: 'scale(0.94)' } : { opacity: 0 }}
      animate={{ opacity: 1, transform: 'scale(1)', transition: spring }}
      exit={{ opacity: 0, transform: level === 'full' ? 'scale(0.97)' : 'scale(1)', transition: { duration: level === 'off' ? 0 : 0.12, ease: [0.23, 1, 0.32, 1] } }}
      onPointerEnter={onEnter}
      onPointerLeave={(e) => onLeave(e.relatedTarget)}
      onClick={act(() => b.open(card))}
    >
      <div className="mvx-preview__art">
        {art && <img src={art} alt="" decoding="async" draggable={false} />}
        <span className="mvx-preview__fade" aria-hidden="true" />
        <h3 className="mvx-preview__title">{name}</h3>
      </div>
      <div className="mvx-preview__body">
        <div className="mvx-preview__btns">
          <button type="button" className="mvx-pbtn is-play" aria-label={T('Смотреть')} title={T('Смотреть')} onClick={act(() => b.play(card))}>
            <Play />
          </button>
          <button
            type="button"
            className={'mvx-pbtn' + (booked ? ' is-on' : '')}
            aria-label={booked ? T('Убрать из «Моё»') : T('В Моё')}
            aria-pressed={booked}
            title={booked ? T('Убрать из «Моё»') : T('В Моё')}
            onClick={act(() => setBooked(b.book(card)))}
          >
            {booked ? <Check /> : <Plus />}
          </button>
          <button type="button" className="mvx-pbtn" aria-label={T('Трейлер')} title={T('Трейлер')} onClick={act(() => b.trailer(card))}>
            <Trailer />
          </button>
          <button
            type="button"
            className={'mvx-pbtn' + (rating === 'like' ? ' is-on' : '')}
            aria-label={T('Нравится')}
            aria-pressed={rating === 'like'}
            title={T('Нравится')}
            onClick={act(() => setRating(b.rate(card, 'like')))}
          >
            <ThumbUp on={rating === 'like'} />
          </button>
          <button
            type="button"
            className={'mvx-pbtn' + (rating === 'dislike' ? ' is-on' : '')}
            aria-label={T('Не моё')}
            aria-pressed={rating === 'dislike'}
            title={T('Не моё')}
            onClick={act(() => setRating(b.rate(card, 'dislike')))}
          >
            <ThumbDown on={rating === 'dislike'} />
          </button>
          <button type="button" className="mvx-pbtn is-more" aria-label={T('Подробнее')} title={T('Подробнее')} onClick={act(() => b.open(card))}>
            <Info />
          </button>
        </div>
        {meta && <p className="mvx-preview__meta">{meta}</p>}
        {card.overview && <p className="mvx-preview__about">{card.overview}</p>}
      </div>
    </motion.article>
  );
}

export function Preview() {
  const level = useMotionLevel();
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef(0);
  const inside = useRef(false);

  const close = () => {
    window.clearTimeout(timer.current);
    inside.current = false;
    setShown(null);
  };

  useEvent<Hover | null>('hover', (h) => {
    window.clearTimeout(timer.current);
    if (!h) {
      // the pointer may be on its way into the preview
      timer.current = window.setTimeout(() => {
        if (!inside.current) setShown(null);
      }, 90);
      return;
    }
    const pref = bridge().settings().preview;
    if (pref === 'off' || bridge().keyboard()) return;
    const wait = Math.max(0, parseInt(pref, 10) || 0);
    setShown((cur) => (cur && cur.el !== h.el ? null : cur));
    timer.current = window.setTimeout(() => {
      const now = bridge().hover();
      if (!now || now.el !== h.el) return;
      const s = place(now);
      if (s) setShown(s);
    }, wait);
  });
  useEvent('page', close);
  // the page glides under it: it would float away from its poster
  useEvent('glide', close);
  useEvent('settings', () => {
    if (bridge().settings().preview === 'off') close();
  });

  useEffect(() => {
    const onResize = () => close();
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onResize);
      window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <AnimatePresence>
      {shown && (
        <PreviewCard
          key={String(shown.card.id) + shown.left + 'x' + shown.top}
          shown={shown}
          level={level}
          onEnter={() => {
            inside.current = true;
            window.clearTimeout(timer.current);
          }}
          onLeave={(to) => {
            inside.current = false;
            const back = to instanceof Node && shown.el.contains(to);
            if (!back) setShown(null);
          }}
        />
      )}
    </AnimatePresence>
  );
}
