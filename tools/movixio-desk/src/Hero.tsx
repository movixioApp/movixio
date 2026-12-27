// The main page's hero (the canvas's «Главная»): today's titles over a full-bleed backdrop under the top bar. The
// backdrop drifts slowly (a CSS animation: it runs off the main thread), the next one cross-fades in, the title comes
// word by word out of a blur, the lines under it follow; «Далее в подборке» shows what comes next, its bar fills while
// the title stays (9 s; held under the pointer, while the keys are in the hero, when the page has scrolled on or the
// tab is hidden). The keys reach its buttons from the first row (Lampa's «mvx_hero» place, movixio-ui).
// Reduced motion / «Мягкие»: fades only; «Без анимаций»: no motion at all.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'motion/react';
import { bridge, titleOf, useActivate, useBridgeValue, useClasses, useEvent, useMotionLevel, type LogoArt, type Slide } from './bridge';
import { Check, Info, Play, Plus, Star, Together, Trailer } from './icons';
import { T } from './i18n';

const STAY_MS = 9000;
const EASE = [0.23, 1, 0.32, 1] as const;

function preload(src: string) {
  if (!src) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
}

function HeroButton({ className, label, onPress, children, magnet, on }: { className: string; label?: string; onPress: () => void; children: React.ReactNode; magnet?: boolean; on?: boolean }) {
  const ref = useActivate<HTMLDivElement>(onPress);
  useClasses(ref, { 'is-on': !!on });
  const level = useMotionLevel();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 18, mass: 0.6 });
  const sy = useSpring(y, { stiffness: 260, damping: 18, mass: 0.6 });
  const pull = magnet && level === 'full';
  return (
    <motion.div
      ref={ref}
      role="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      className={'mvx-hbtn selector ' + className}
      style={pull ? { x: sx, y: sy } : undefined}
      // the press: Motion's own (its inline transform for the magnet would hide the stylesheet's :active scale)
      whileTap={level === 'off' ? undefined : { scale: 0.97, transition: { duration: 0.1, ease: [0.23, 1, 0.32, 1] } }}
      onPointerMove={
        pull
          ? (e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const dx = e.clientX - (r.left + r.width / 2);
              const dy = e.clientY - (r.top + r.height / 2);
              x.set(Math.max(-6, Math.min(6, dx * 0.12)));
              y.set(Math.max(-4, Math.min(4, dy * 0.18)));
            }
          : undefined
      }
      onPointerLeave={
        pull
          ? () => {
              x.set(0);
              y.set(0);
            }
          : undefined
      }
    >
      {children}
    </motion.div>
  );
}

function Title({ text, level }: { text: string; level: 'full' | 'soft' | 'off' }) {
  const words = text.split(/\s+/).filter(Boolean);
  const long = text.length > 22 || words.some((w) => w.length > 12);
  const longer = text.length > 36 || words.some((w) => w.length > 15);
  return (
    <h1 className={'mvx-hero__title' + (longer ? ' is-longer' : long ? ' is-long' : '')} aria-label={text}>
      {words.map((w, i) => (
        <motion.span
          key={i + w}
          aria-hidden="true"
          className="mvx-hero__word"
          variants={{
            hide: level === 'full' ? { opacity: 0, filter: 'blur(12px)', transform: 'translateY(14px)' } : { opacity: 0 },
            show: {
              opacity: 1,
              filter: 'blur(0px)',
              transform: 'translateY(0px)',
              transition: { duration: level === 'off' ? 0 : 0.55, ease: EASE, delay: level === 'off' ? 0 : 0.08 + i * 0.06 },
            },
          }}
        >
          {w}
          {i < words.length - 1 ? ' ' : ''}
        </motion.span>
      ))}
    </h1>
  );
}

const LOGO_WAIT_MS = 900; // longer than that and the name is shown, for as long as the title stays

/** The title in its own letters; its room is kept while the picture comes. None, or none that can be seen here: the name. */
function Name({ slide, text, level }: { slide: Slide; text: string; level: 'full' | 'soft' | 'off' }) {
  const logo = slide.logo;
  const ask = bridge().logo;
  const size = useRef({ w: 0, h: 0 });
  // undefined: on its way
  const [art, setArt] = useState<LogoArt | null | undefined>(() => {
    let now: LogoArt | null | undefined = logo && ask ? undefined : null;
    if (logo && ask) size.current = ask(logo, (a) => (now = a));
    return now;
  });
  useEffect(() => {
    if (art !== undefined || !logo || !ask) return;
    let live = true;
    const end = (a: LogoArt | null) => {
      if (live) setArt(a);
      live = false;
    };
    ask(logo, end);
    const late = setTimeout(() => end(null), LOGO_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(late);
    };
  }, []);
  if (art === null) return <Title text={text} level={level} />;
  return (
    <h1 className="mvx-hero__title is-logo" aria-label={text} style={{ '--lw': size.current.w, '--lh': size.current.h } as React.CSSProperties}>
      {art && (
        <motion.img
          src={art.src}
          alt=""
          draggable={false}
          className={art.white ? 'is-white' : undefined}
          initial="hide"
          animate="show"
          variants={{
            hide: level === 'full' ? { opacity: 0, transform: 'translateY(14px) scale(0.97)' } : { opacity: 0 },
            show: { opacity: 1, transform: 'translateY(0px) scale(1)', transition: { duration: level === 'off' ? 0 : 0.6, ease: EASE, delay: level === 'off' ? 0 : 0.08 } },
          }}
        />
      )}
    </h1>
  );
}

const rise = (level: 'full' | 'soft' | 'off', delay: number) => ({
  hide: level === 'full' ? { opacity: 0, transform: 'translateY(10px)' } : { opacity: 0 },
  show: { opacity: 1, transform: 'translateY(0px)', transition: { duration: level === 'off' ? 0 : 0.45, ease: EASE, delay: level === 'off' ? 0 : delay } },
});

function HeroBody({ slide, level }: { slide: Slide; level: 'full' | 'soft' | 'off' }) {
  const b = bridge();
  const card = slide.card;
  const facts = slide.tv || { meta: slide.meta, chips: [], descr: card.overview || '' };
  const [booked, setBooked] = useState(() => b.isBooked(card));
  const [label, setLabel] = useState(() => b.playLabel(card));
  useEffect(() => {
    setBooked(b.isBooked(card));
    setLabel(b.playLabel(card));
  }, [card]);
  const words = (slide.title || titleOf(card)).trim();
  return (
    <motion.div className="mvx-hero__body" initial="hide" animate="show" exit={{ opacity: 0, transition: { duration: level === 'off' ? 0 : 0.15 } }}>
      {slide.badge && (
        <motion.span className="mvx-hero__badge" variants={rise(level, 0)}>
          <i aria-hidden="true" />
          {slide.badge}
        </motion.span>
      )}
      <Name slide={slide} text={words} level={level} />
      {facts.meta && (
        <motion.p className="mvx-hero__meta" variants={rise(level, 0.22)}>
          {facts.meta}
        </motion.p>
      )}
      {facts.chips.length > 0 && (
        <motion.div className="mvx-hero__chips" variants={rise(level, 0.28)}>
          {facts.chips.map((c) =>
            c.charAt(0) === '★' ? (
              <span key={c} className="mvx-chip is-rate">
                <Star />
                {c.slice(1)}
              </span>
            ) : (
              <span key={c} className="mvx-chip">
                {c}
              </span>
            ),
          )}
        </motion.div>
      )}
      {facts.descr && (
        <motion.p className="mvx-hero__descr" variants={rise(level, 0.34)}>
          {facts.descr}
        </motion.p>
      )}
      <motion.div className="mvx-hero__btns" variants={rise(level, 0.4)}>
        <HeroButton className="is-play" onPress={() => b.play(card)} magnet>
          <Play />
          <span>{label}</span>
        </HeroButton>
        <HeroButton className="is-soft" onPress={() => b.trailer(card)}>
          <Trailer />
          <span>{T('Трейлер')}</span>
        </HeroButton>
        <HeroButton className="is-round" on={booked} label={booked ? T('Убрать из «Моё»') : T('В Моё')} onPress={() => setBooked(b.book(card))}>
          {booked ? <Check /> : <Plus />}
        </HeroButton>
        {b.hasTogether() && (
          <HeroButton className="is-round" label={T('Смотреть вместе')} onPress={() => b.together(card)}>
            <Together />
          </HeroButton>
        )}
        <HeroButton className="is-round" label={T('Подробнее')} onPress={() => b.open(card)}>
          <Info />
        </HeroButton>
      </motion.div>
    </motion.div>
  );
}

/** A slide's still: the 780 one at once (light, it comes quickly), the sharp one for this screen fades in over it
 *  when it has come; a sharp one already in the cache shows at once. */
function HeroArt({ path, sharp }: { path: string; sharp: string }) {
  const light = bridge().image(path, 'w780');
  const img = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth) setReady(true);
  }, [sharp]);
  if (light === sharp) return <img src={sharp} alt="" decoding="async" draggable={false} />;
  return (
    <>
      <img src={light} alt="" decoding="async" draggable={false} />
      <img
        ref={img}
        className={'mvx-hero__hi' + (ready ? ' is-ready' : '')}
        src={sharp}
        alt=""
        decoding="async"
        draggable={false}
        onLoad={() => setReady(true)}
      />
    </>
  );
}

function Hero({ host }: { host: HTMLElement }) {
  const b = bridge();
  const level = useMotionLevel();
  const [slides, setSlides] = useState<Slide[]>([]);
  const [index, setIndex] = useState(0);
  const [pointer, setPointer] = useState(false);
  const [keys, setKeys] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  const box = useRef<HTMLElement | null>(null);
  // the hero's height, kept by a ResizeObserver: read in render it forced a layout on every step of the page
  const heroH = useRef(700);
  // only «is the hero mostly scrolled away» re-renders the hero, not every pixel the page moves
  const far = useBridgeValue('scroll', () => b.scrollY() > heroH.current * 0.55);

  useEffect(() => {
    let live = true;
    b.hero((list) => {
      if (!live || !list || !list.length) return;
      setSlides(list);
      list.slice(0, 2).forEach((s) => {
        preload(b.backdrop(s.backdrop, 0.8));
        b.logoAhead?.(s);
      });
    });
    const vis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  const go = useCallback(
    (i: number) => {
      if (!slides.length) return;
      const n = (i + slides.length) % slides.length;
      setIndex(n);
      const next = slides[(n + 1) % slides.length];
      preload(b.backdrop(next.backdrop, 0.8));
      b.logoAhead?.(next);
    },
    [slides],
  );

  useEvent<number>('herostep', (d) => go(index + d));
  useEvent<boolean>('herokeys', (on) => setKeys(!!on));

  const filled = slides.length > 0;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    heroH.current = el.offsetHeight || heroH.current;
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      heroH.current = el.offsetHeight || heroH.current;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [filled]);
  const paused = pointer || keys || hidden || far;

  if (!slides.length) {
    // the hero's shape while its titles come (one sweep: a single element, cheap)
    return (
      <section className="mvx-hero is-empty" aria-hidden="true" ref={box}>
        <div className="mvx-hero__content">
          <div className="mvx-hero__skel">
            <i className="mvx-skel mvx-skel--badge" />
            <i className="mvx-skel mvx-skel--title" />
            <i className="mvx-skel mvx-skel--title is-short" />
            <i className="mvx-skel mvx-skel--line" />
            <i className="mvx-skel mvx-skel--line is-short" />
            <span className="mvx-hero__skel-btns">
              <i className="mvx-skel mvx-skel--btn" />
              <i className="mvx-skel mvx-skel--btn is-ghost" />
            </span>
          </div>
        </div>
      </section>
    );
  }
  const slide = slides[index];
  const queue = [1, 2, 3].map((k) => slides[(index + k) % slides.length]).filter((s, k, all) => s !== slide && all.indexOf(s) === k);
  const art = b.backdrop(slide.backdrop, 0.8);

  return (
    <section
      ref={box}
      className={'mvx-hero' + (paused ? ' is-paused' : '') + (level === 'full' ? ' is-live' : '')}
      aria-roledescription="carousel"
      aria-label={T('Новое и популярное')}
      onPointerEnter={() => setPointer(true)}
      onPointerLeave={() => setPointer(false)}
    >
      <div className="mvx-hero__art" aria-hidden="true">
        <AnimatePresence initial={false}>
          <motion.div
            key={slide.backdrop + index}
            className="mvx-hero__img"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: level === 'off' ? 0 : 0.8, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: level === 'off' ? 0 : 0.8, ease: EASE } }}
          >
            <HeroArt path={slide.backdrop} sharp={art} />
          </motion.div>
        </AnimatePresence>
        <div className="mvx-hero__shade" />
      </div>
      <div className="mvx-hero__content">
        <AnimatePresence mode="wait" initial={true}>
          <HeroBody key={index + ':' + slide.title} slide={slide} level={level} />
        </AnimatePresence>
      </div>
      {queue.length > 0 && (
        <div className="mvx-hero__queue">
          <p className="mvx-hero__kicker">{T('Далее в подборке')}</p>
          {queue.map((s, k) => (
            <button
              key={s.title + k}
              type="button"
              className="mvx-qcard"
              onClick={() => go(slides.indexOf(s))}
              aria-label={T('Показать: {name}', { name: s.title })}
            >
              <img src={b.image(s.backdrop, 'w300')} alt="" decoding="async" draggable={false} />
              <span className="mvx-qcard__text">
                <span className="mvx-qcard__title">{s.title}</span>
                <span className="mvx-qcard__sub">{(s.tv && s.tv.meta ? s.tv.meta : s.meta).split(' · ').slice(0, 2).join(' · ')}</span>
              </span>
              {k === 0 && (
                <span className="mvx-qcard__bar" aria-hidden="true">
                  <i key={index} onAnimationEnd={() => go(index + 1)} style={{ animationDuration: STAY_MS + 'ms' }} />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      <div className="mvx-hero__dots" aria-hidden="true">
        {slides.map((s, i) => (
          <span key={s.title + i} className={i === index ? 'is-on' : ''} onClick={() => go(i)} />
        ))}
      </div>
    </section>
  );
}

export function HeroPortal() {
  const host = useBridgeValue('hero', () => bridge().heroHost());
  if (!host || !document.body.contains(host)) return null;
  return createPortal(<Hero key={'h'} host={host} />, host);
}
