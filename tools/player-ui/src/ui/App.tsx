import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { isTv } from '../dl/util';
import { N, T } from '../i18n';
import { choose, setView, stepsOf, unzoom, view, watchView, type Stop, type View } from '../lampa/bars';
import { actions, field, keysAllowed, storage, store, type Hop, type Snapshot } from '../lampa/bridge';
import { startCast } from '../lampa/cast';
import type { Hold } from './hold';
import * as I from './icons';
import { Pinch } from './pinch';
import { AudioSubsPopup, CastPopup, EpisodesPopup, EpisodesTv, SettingsPopup, TogetherPopup, warmEpisodes, type ShareDevice } from './Popups';
import { Timeline } from './Timeline';
import { claim, find, focusables, held, mark, next as nextFocus, release, reveal, sinceKey, type Dir, type TvKey } from './tv';
import { cls, MINUS, useSnapshot, type Pace } from './util';
import { VolumeControl } from './Volume';

type PopupKind = 'audio' | 'settings' | 'episodes' | 'cast' | 'together' | null;
type TvPanel = 'episodes' | 'audio' | 'settings' | 'together';
/** TV: what the last key did, in the middle of the picture for a moment. */
type Pulse = 'play' | 'pause' | 'back' | 'forward';

/** The remote is choosing the picture's size: how it was, and how it is. */
interface Tune { was: View; own: boolean; now: View }

const IDLE_MS = 3000;
/** What the fingers have made of the picture is told a moment longer than they are there. */
const SIZE_MS = 900;
/** A TV's picture is never needed bigger than this. */
const MOST_TV = 2;
/** A TV is watched from a sofa: the controls stay a little longer after the last key. */
const IDLE_TV_MS = 5000;
/** A held arrow with no more word from the remote (its key up got lost) counts as let go. */
const HOLD_LOST_MS = 900;
const SHEET_OUT_MS = 260;
/** The sum beside a ten-second button stays this long after the last press, then goes (styles.css .lpx-jump). */
const JUMP_MS = 520;
/** ...and the video goes this long after it: once the sum has come to its place. */
const JUMP_SEEK_MS = 380;
/** A popup on a big screen fades out a little quicker than it came in (0.2s, styles.css .lpx-pop). */
const POP_OUT_MS = 150;
const touchDevice = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) && !(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
/** A phone: a touch screen whose short side is a phone's. Tablets keep the big-screen layout. */
const phoneSize = () => Math.min(window.innerWidth, window.innerHeight) <= 600;
const canFullscreen = () => !!(document.fullscreenEnabled || (document as any).webkitFullscreenEnabled);

function Btn({ label, onClick, children, className, pop, expanded, tip = 'mid' }: {
  label: string; onClick(): void; children: ReactNode; className?: string; pop?: boolean; expanded?: boolean; tip?: 'start' | 'mid' | 'end';
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={cls('lpx-btn', className, 'lpx-tip--' + tip)}
      aria-label={label}
      aria-haspopup={pop ? 'dialog' : undefined}
      aria-expanded={pop ? !!expanded : undefined}
      data-tip={label}
      data-pop={pop ? '' : undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
    >
      {children}
    </button>
  );
}

/** A series of ten-second jumps one way: the seconds so far; `taps`: by double taps on the picture, not on the button. */
interface Jumps { dir: 1 | -1; sum: number; on: boolean; taps: boolean }

/** Ten seconds back or on, on a touch screen: the number leaves the ring and stands beside it with the sum of the
 *  presses, then the ring has it again. */
function JumpBtn({ dir, jumps, className, onClick }: { dir: 1 | -1; jumps: Jumps | null; className?: string; onClick(): void }) {
  const mine = jumps && jumps.dir === dir ? jumps : null;
  return (
    <Btn
      label={dir > 0 ? T('Вперёд на 10 секунд') : T('Назад на 10 секунд')}
      className={cls('lpx-jump', dir < 0 && 'lpx-jump--back', mine?.on && 'is-on', className)}
      onClick={onClick}
    >
      <I.Ring forward={dir > 0} />
      <span className="lpx-jump__ten" aria-hidden="true">10</span>
      <span className="lpx-jump__sum" aria-hidden="true">{(dir > 0 ? '+' : MINUS) + (mine ? mine.sum : 10)}</span>
    </Btn>
  );
}

/** Phone bottom row: an icon with its name, the way a thumb finds it. */
function LabelBtn({ label, icon, onClick, active, long }: { label: string; icon: ReactNode; onClick(): void; active?: boolean; long?: boolean }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={cls('lpx-lbtn', active && 'is-active', long && 'lpx-lbtn--long')}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={!!active}
      data-pop=""
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
    >
      {icon}
      <span className="lpx-lbtn__text">{label}</span>
    </button>
  );
}

/**
 * Watch Together: its panel. No room yet: how to make one (open or not, who drives); in one: its code and QR, the
 * link once more, who drives, the way out.
 */
function TogetherBtn({ s, active, onOpen, tip, bold }: { s: Snapshot; active: boolean; onOpen(): void; tip?: 'start' | 'mid' | 'end'; bold?: boolean }) {
  const t = s.together;
  if (!t || s.remote) return null;
  const label = t.busy ? T('Создаём комнату') : t.inRoom ? T('Смотрим вместе: {n}', { n: t.viewers }) : T('Смотреть вместе');
  return (
    <Btn
      label={label}
      tip={tip}
      pop
      expanded={active}
      className={cls('lpx-tgbtn', t.inRoom && 'is-on', t.busy && 'is-busy', active && 'is-active')}
      onClick={onOpen}
    >
      {bold ? <I.TogetherBold /> : <I.Together on={t.inRoom} />}
      {t.inRoom && t.viewers > 1 && <span className="lpx-tgbtn__n">{t.viewers}</span>}
    </Btn>
  );
}

/** Someone else drives the room: play, pause, seeking and the episodes are theirs. */
const lockedOf = (s: Snapshot) => !!(s.together && s.together.inRoom && !s.together.control);
/** ...but a video the browser held back may still start while the room plays: that's catching up. */
const playLockedOf = (s: Snapshot) => lockedOf(s) && !(s.together!.playing && s.paused);

/** Chromecast: Chrome's device picker when not connected; connected, our sheet with the device and "Отключить". */
function CastBtn({ s, active, onOpen, tip }: { s: Snapshot; active: boolean; onOpen(): void; tip?: 'start' | 'mid' | 'end' }) {
  if (s.cast === 'none') return null;
  const on = s.cast === 'on';
  const label = on ? (s.castDevice ? T('Трансляция на {device}', { device: s.castDevice }) : T('Трансляция на устройство'))
    : s.cast === 'connecting' ? T('Подключение к устройству') : T('Транслировать на устройство');
  return (
    <Btn
      label={label}
      pop={on}
      expanded={active}
      tip={tip}
      className={cls('lpx-castbtn', on && 'is-on', s.cast === 'connecting' && 'is-connecting', active && 'is-active')}
      onClick={on ? onOpen : startCast}
    >
      <I.Cast on={on} />
    </Btn>
  );
}

/** While a receiver plays: the title's backdrop, dimmed, and where it plays. */
function CastScreen({ s }: { s: Snapshot }) {
  return (
    <div className={cls('lpx-cast', s.loading && 'is-loading')}>
      {s.poster && <div className="lpx-cast__bg" style={{ backgroundImage: 'url(' + JSON.stringify(s.poster) + ')' }} />}
      <div className="lpx-cast__box">
        <span className="lpx-cast__ico"><I.Cast on /></span>
        <div className="lpx-cast__label">{s.loading ? T('Загрузка на устройстве') : T('Трансляция на устройство')}</div>
        <div className="lpx-cast__device">{s.castDevice || 'Chromecast'}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ overlays

/** Season and episode with the episode's name after `sep`, and the HDR kind when the app shows the picture in HDR. */
function TitleInfo({ s, sep }: { s: Snapshot; sep: string }) {
  const text = s.info && s.name ? s.info + sep + s.name : s.info;
  if (!text && !s.hdr) return null;
  return (
    <div className="lpx-title__info">
      {text}
      {s.hdr && <span className="lpx-hdr">{s.hdr}</span>}
    </div>
  );
}

function TopBar({ s, tv }: { s: Snapshot; tv?: boolean }) {
  const [broken, setBroken] = useState('');
  return (
    <div className="lpx-top">
      {!tv && <Btn label={T('Закрыть')} className="lpx-close" tip="start" onClick={actions.close}><I.Close /></Btn>}
      <div className="lpx-title">
        {s.logo && broken !== s.logo
          ? <img className="lpx-title__logo" src={s.logo} alt={s.title} onError={() => setBroken(s.logo)} />
          : <div className="lpx-title__text">{s.title}</div>}
        <TitleInfo s={s} sep=". " />
      </div>
    </div>
  );
}

/** Phone top row: close and picture-in-picture | the title as text | casting and the settings menu. */
function PhoneTop({ s, menuOpen, castOpen, togetherOpen, onMenu, onCast, onTogether }: {
  s: Snapshot; menuOpen: boolean; castOpen: boolean; togetherOpen: boolean; onMenu(): void; onCast(): void; onTogether(): void;
}) {
  return (
    <div className="lpx-top lpx-top--phone">
      <div className="lpx-group">
        <Btn label={T('Закрыть')} onClick={actions.close}><I.Close /></Btn>
        {s.pip && !s.remote && <Btn label={T('Картинка в картинке')} onClick={actions.pip}><I.PipBold /></Btn>}
      </div>
      <div className="lpx-title">
        <div className="lpx-title__text">{s.title}</div>
        <TitleInfo s={s} sep=", " />
      </div>
      <div className="lpx-group lpx-group--end">
        <TogetherBtn s={s} active={togetherOpen} onOpen={onTogether} bold />
        <CastBtn s={s} active={castOpen} onOpen={onCast} />
        <Btn label={T('Настройки')} pop expanded={menuOpen} onClick={onMenu} className={menuOpen ? 'is-active' : ''}><I.MoreBold /></Btn>
      </div>
    </div>
  );
}

const WATCH: Record<string, string> = {
  intro: N('Смотреть заставку'),
  recap: N('Смотреть'),
  credits: N('Смотреть титры'),
  preview: N('Смотреть'),
};

/** The intro, recap or credits playing now. Skipped in an earlier episode, it goes by itself: the button fills meanwhile. */
function SkipPills({ s }: { s: Snapshot }) {
  if (!s.skip) return null;
  const { wait } = s.skip;
  return (
    <div className={cls('lpx-pills', wait > 0 && 'lpx-pills--auto')} key={s.skip.type}>
      <button type="button" tabIndex={-1} data-tv="pill-watch" className="lpx-pill lpx-pill--watch" onClick={(e) => { e.stopPropagation(); actions.dismissSkip(); }}>
        {T(WATCH[s.skip.type] || WATCH.recap)}
      </button>
      <button type="button" tabIndex={-1} data-tv="pill-primary" className={cls('lpx-pill lpx-pill--primary', wait > 0 && 'lpx-pill--count')} onClick={(e) => { e.stopPropagation(); actions.skip(); }}>
        {wait > 0 && (
          <span
            className="lpx-pill__fill lpx-pill__fill--run"
            style={{ ['--lpx-wait' as any]: wait + 's', animationPlayState: s.paused || s.loading ? 'paused' : 'running' }}
          />
        )}
        <span>{T('Пропустить')}</span>
      </button>
    </div>
  );
}

const NEXT_COUNTDOWN = 10;

/** Near the end of an episode (or in its credits): the next one, with a countdown when Lampa plays on by itself. */
function NextUp({ s, onHide }: { s: Snapshot; onHide(): void }) {
  const start = useRef(s.time);
  const auto = !!field('playlist_next');
  const left = Math.max(0, NEXT_COUNTDOWN - (s.time - start.current));
  const fired = useRef(false);

  useEffect(() => {
    if (auto && left <= 0 && !fired.current && !s.paused) {
      fired.current = true;
      actions.next();
    }
  }, [auto, left, s.paused]);

  return (
    <div className="lpx-pills lpx-pills--next">
      <button type="button" tabIndex={-1} data-tv="pill-watch" className="lpx-pill lpx-pill--watch" onClick={(e) => { e.stopPropagation(); if (s.skip && s.skip.type === 'credits') actions.dismissSkip(); onHide(); }}>
        {T('Смотреть титры')}
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-tv="pill-primary"
        className={cls('lpx-pill lpx-pill--primary lpx-pill--next', auto && 'lpx-pill--count')}
        style={auto ? { ['--lpx-left' as any]: String(left / NEXT_COUNTDOWN) } : undefined}
        onClick={(e) => { e.stopPropagation(); actions.next(); }}
      >
        <span className="lpx-pill__fill" />
        <I.NextEpisode />
        <span>{T('Следующая серия')}</span>
      </button>
    </div>
  );
}

/**
 * Another release on its way into this player (Modules/AutoSearch): the picture waits under a shade, what is being done
 * and for how long is said over it, and the way out is one press. The video then changes by itself.
 */
function HopScreen({ hop }: { hop: Hop }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (hop.failed) return undefined;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hop.failed]);
  const seconds = Math.max(0, Math.round((now - hop.began) / 1000));
  const btn = (key: string, label: string, run: () => void, primary?: boolean) => (
    <button
      type="button"
      tabIndex={-1}
      data-tv={key}
      className={cls('lpx-hop__btn', primary && 'is-primary')}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => { e.stopPropagation(); run(); }}
    >
      {label}
    </button>
  );
  return (
    <div className={cls('lpx-hop', hop.kind === 'rescue' && 'lpx-hop--lost')} onClick={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <div className="lpx-hop__box" role="status" aria-live="polite">
        {!hop.failed && <div className="lpx-hop__spin"><I.Spinner /></div>}
        <div className="lpx-hop__kicker">{hop.kicker}</div>
        <div className="lpx-hop__title">{hop.title}</div>
        <div className="lpx-hop__step">
          {hop.step}
          {!hop.failed && seconds > 2 && <span className="lpx-hop__time">{T('{n} с##секунды', { n: seconds })}</span>}
        </div>
        <div className="lpx-hop__btns">
          {hop.failed && btn('hop-retry', T('Повторить'), actions.hopRetry, true)}
          {btn('hop-cancel', hop.kind === 'episode' ? T('Отмена') : T('Закрыть'), actions.hopCancel)}
        </div>
      </div>
    </div>
  );
}

/**
 * Until the video's first frame: the title's picture (a play just started; it fades into the film), or a sheen over the
 * last frame of what played (another quality, sound or release opens at the same second: lampa/start.ts).
 */
function Art({ s }: { s: Snapshot }) {
  return (
    <>
      <div className={cls('lpx-art', s.opening && 'is-on')} style={s.poster ? { backgroundImage: `url("${s.poster.replace(/"/g, '%22')}")` } : undefined} />
      {s.changing && <div className="lpx-sheen" />}
    </>
  );
}

/** What is being got ready while the old video still plays: another sound track, another release. */
function Waiting({ text }: { text: string }) {
  return (
    <div className="lpx-wait" role="status">
      <span className="lpx-wait__spin"><I.Spinner /></span>
      <span className="lpx-wait__text">{T('Включаем: {name}', { name: text })}</span>
    </div>
  );
}

// ------------------------------------------------------------------ TV

/** A button the remote's focus lands on: an icon, with its name for the ones that open a panel. */
function TvBtn({ k, label, icon, text, className, onClick }: { k: string; label: string; icon: ReactNode; text?: boolean; className?: string; onClick(): void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      data-tv={k}
      data-tip={text ? undefined : label}
      className={cls('lpx-tvbtn', text && 'lpx-tvbtn--text', className)}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
    >
      {icon}
      {text && <span className="lpx-tvbtn__text">{label}</span>}
    </button>
  );
}

/** TV bottom row: the panels by name | watching together, settings, the next episode. Play and pause are OK on the seek
 *  bar (or with nothing open); volume, full screen and casting are the TV's. In a room someone else drives the
 *  episodes go. */
function TvBar({ s, tracks, onOpen }: { s: Snapshot; tracks: boolean; onOpen(kind: TvPanel): void }) {
  const locked = lockedOf(s);
  return (
    <div className="lpx-bar lpx-bar--tv">
      <div className="lpx-group">
        {s.hasPlaylist && !locked && <TvBtn k="episodes" text label={T('Серии')} icon={<I.Episodes />} onClick={() => onOpen('episodes')} />}
        {tracks && <TvBtn k="audio" text label={T('Аудио и субтитры')} icon={<I.AudioSubs />} onClick={() => onOpen('audio')} />}
      </div>
      <div className="lpx-group">
        {s.together && !s.remote && (
          <TvBtn
            k="together"
            label={s.together.inRoom ? T('Смотрим вместе: {n}', { n: s.together.viewers }) : T('Смотреть вместе')}
            className={cls('lpx-tgbtn', s.together.inRoom && 'is-on', s.together.busy && 'is-busy')}
            icon={<>
              <I.Together on={s.together.inRoom} />
              {s.together.inRoom && s.together.viewers > 1 && <span className="lpx-tgbtn__n">{s.together.viewers}</span>}
            </>}
            onClick={() => onOpen('together')}
          />
        )}
        <TvBtn k="settings" label={T('Настройки')} icon={<I.Settings />} onClick={() => onOpen('settings')} />
        {s.canNext && !locked && <TvBtn k="next" label={T('Следующая серия')} icon={<I.NextEpisode />} onClick={actions.next} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the picture's size

const percent = (at: number) => Math.round(at * 100) + '\u00a0%';

/** A stop by its name; the size itself between them. */
function sizeName(at: number, stop: Stop | null, v: View): string {
  if (!stop) return percent(at);
  return stop === 'fill' ? T('Заполнить экран') : stop === 'frame' && v.bars ? T('С чёрными полосами') : T('Кадр целиком');
}

/** TV: the size under the remote's arrows. The film plays on, and the picture is what they change. */
function TuneBar({ tune }: { tune: Tune }) {
  const { now } = tune;
  const stop = now.stops.find((s) => Math.abs(s.at - now.at) < 0.005);
  const to = (at: number) => Math.min(1, Math.max(0, (at - 1) / (MOST_TV - 1))) * 100 + '%';
  return (
    <div className="lpx-tune" role="status">
      <div className="lpx-tune__head">
        <span>{T('Размер картинки')}</span>
        <b>{percent(now.at)}</b>
      </div>
      <div className="lpx-tune__track">
        <i style={{ width: to(now.at) }} />
        {now.stops.map((s) => <s key={s.name} style={{ left: to(s.at) }} />)}
        <u style={{ left: to(now.at) }} />
      </div>
      <div className="lpx-tune__name">{stop ? sizeName(now.at, stop.name, now) : T('Свой размер')}</div>
      <div className="lpx-tune__keys">
        <span><ChevronKeys />{T('меньше и больше')}</span>
        <span><kbd>OK</kbd>{T('оставить так')}</span>
        <span><kbd>{T('Назад')}</kbd>{T('вернуть как было')}</span>
      </div>
    </div>
  );
}

const ChevronKeys = () => <><kbd><I.ChevronLeft /></kbd><kbd><I.ChevronRight /></kbd></>;

// ------------------------------------------------------------------ root

export function App() {
  const pace = useRef<Pace>('all');
  const s = useSnapshot(pace);
  const [popup, setPopup] = useState<PopupKind>(null);
  const [leaving, setLeaving] = useState(false);
  const [awake, setAwake] = useState(true);
  const [scrub, setScrub] = useState(false);
  const [overControls, setOverControls] = useState(false);
  const [volFlash, setVolFlash] = useState(0);
  const [jumps, setJumps] = useState<Jumps | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number; long?: boolean } | null>(null);
  // the picture's size: of the viewer's own (0: none), under the fingers now, under the remote's arrows now
  const [zoom, setZoom] = useState({ at: 0 });
  const [sizing, setSizing] = useState<{ text: string; on: boolean } | null>(null);
  const [tune, setTune] = useState<Tune | null>(null);
  const [nextHidden, setNextHidden] = useState(false);
  const [tv] = useState(isTv);
  const [touch] = useState(() => !tv && touchDevice());
  const [phone, setPhone] = useState(() => touch && phoneSize());
  // TV: Back (or playing on) hid the controls, they stay hidden even on pause until another key; an arrow held down;
  // the sign of what a key did
  const [tvHidden, setTvHidden] = useState(false);
  const [hold, setHold] = useState<Hold | null>(null);
  const [pulse, setPulse] = useState<{ kind: Pulse; n: number; again: boolean } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // key: the focused thing; row: the last button on the bar since the controls came up; opener: the button a panel came
  // from; parents: the menu rows the lists on the screen came from
  const focus = useRef({ key: 'seek', row: '', opener: '', parents: [] as string[] });
  const holdRef = useRef<Hold | null>(null);
  const holdWatch = useRef(0);
  const popBack = useRef<(() => boolean) | null>(null);
  // the episodes over the whole screen move by themselves (Popups.tsx EpisodesTv)
  const popNav = useRef<((k: Dir | 'enter') => void) | null>(null);
  const leavingRef = useRef(false);
  const visibleRef = useRef(false);
  const tvKey = useRef<(k: TvKey) => boolean>(() => false);
  const letGo = useRef<() => void>(() => undefined);
  const idle = useRef(0);
  const clickTimer = useRef(0);
  const leaveTimer = useRef(0);
  const swallow = useRef(false);
  const lastTap = useRef({ t: 0, x: 0 });
  const jumpsRef = useRef<Jumps | null>(null);
  const jumpTimer = useRef(0);
  const popupRef = useRef<PopupKind>(null);
  const tuneRef = useRef<Tune | null>(null);
  const sizeTimer = useRef(0);
  const phoneRef = useRef(phone);
  popupRef.current = popup;
  tuneRef.current = tune;
  leavingRef.current = leaving;
  phoneRef.current = phone;

  const wake = useCallback(() => {
    setAwake(true);
    clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setAwake(false), tv ? IDLE_TV_MS : IDLE_MS);
  }, [tv]);

  const openPopup = useCallback((kind: PopupKind) => {
    clearTimeout(leaveTimer.current);
    setLeaving(false);
    setPopup(kind);
  }, []);

  // a phone sheet slides away, a popup on a big screen fades out: either goes only once it is out of sight
  const closePopup = useCallback(() => {
    if (!popupRef.current) return;
    setLeaving(true);
    clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => openPopup(null), phoneRef.current ? SHEET_OUT_MS : POP_OUT_MS);
  }, [openPopup]);

  // a new play (also the next episode): fresh controls, no leftovers
  const session = s.title + '|' + s.info;
  useEffect(() => {
    openPopup(null);
    setNextHidden(false);
    setTvHidden(false);
    endHold(false);
    endTune(false);
    wake();
  }, [session, wake, openPopup]);

  useEffect(() => watchView((at) => setZoom({ at })), []);

  // another source of what plays: a menu that lists the last one's things goes, the rest stays as it is
  useEffect(() => { openPopup(null); }, [s.turn, openPopup]);

  useEffect(() => {
    if (!touch) return undefined;
    const on = () => setPhone(phoneSize());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, [touch]);

  useEffect(() => () => {
    clearTimeout(idle.current);
    clearTimeout(clickTimer.current);
    clearTimeout(leaveTimer.current);
    clearTimeout(jumpTimer.current);
    clearTimeout(sizeTimer.current);
    clearInterval(holdWatch.current);
  }, []);

  // a receiver playing: the screen here is its remote, the controls stay
  const visible = s.open && !(tv && tvHidden) && !tune && !(sizing && sizing.on) && (awake || s.paused || !!popup || scrub || !!hold || overControls || s.remote);
  visibleRef.current = visible;
  pace.current = tv ? (visible && popup !== 'episodes' ? 'second' : 'rare') : phone ? 'second' : 'all';

  const warm = tv && visible && s.hasPlaylist;
  useEffect(() => {
    if (!warm) return undefined;
    const t = window.setTimeout(warmEpisodes, 500);
    return () => clearTimeout(t);
  }, [warm, session]);

  // Lampa lifts subtitles above its own panel; ours lifts them above our controls
  useEffect(() => {
    const player = document.querySelector('.player');
    if (!player) return;
    player.classList.toggle('lpx-controls', visible);
    player.classList.toggle('lpx-phone', phone);
    player.classList.toggle('lpx-casting', s.remote);
  }, [visible, phone, s.remote]);

  // the receiver went away: its sheet goes with it
  useEffect(() => {
    if (popupRef.current === 'cast' && s.cast !== 'on') closePopup();
  }, [s.cast, closePopup]);
  const inRoom = !!(s.together && s.together.inRoom);
  const wasInRoom = useRef(inRoom);
  useEffect(() => {
    if (wasInRoom.current && !inRoom && popupRef.current === 'together') closePopup();
    wasInRoom.current = inRoom;
  }, [inRoom, closePopup]);

  // a card's "watch together": the creation panel opens by itself once the play is on
  const offer = !!(s.open && s.together && s.together.offer);
  useEffect(() => {
    if (!offer) return;
    actions.togetherOffered();
    if (tv) {
      setTvHidden(false);
      openTv('together');
    } else openPopup('together');
  }, [offer]);

  // another release is on its way: the panels go, and the «next episode» countdown does not start over after it
  const hopping = !!s.hop;
  useEffect(() => {
    if (!hopping) return undefined;
    openPopup(null);
    setNextHidden(true);
    endHold(false);
    endTune(false);
    if (tv) return undefined;
    // the phone's and the browser's Back, Esc and Enter mean the wait now, not the player under it
    claim((k) => hopKey(k), () => actions.hopCancel());
    return () => release();
  }, [hopping, tv, openPopup]);

  // messages from the cast module (a receiver that couldn't open the video, a failed connection)
  useEffect(() => {
    if (s.notice) setToast({ text: s.notice.text, n: s.notice.n, long: s.notice.long });
  }, [s.notice]);

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    if (tv) return undefined;  // a TV's keys come through Lampa's controller (below)
    let lastSeek = 0;
    const down = (e: KeyboardEvent) => {
      if (!store.get().open || !keysAllowed()) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const code = e.keyCode;
      let handled = true;
      switch (code) {
        case 32: case 13: case 179: case 415: case 19:
          if (!e.repeat) actions.playPause();
          break;
        case 37: case 39: {
          const now = Date.now();
          if (!e.repeat || now - lastSeek > 140) { lastSeek = now; actions.seekBy(code === 37 ? -10 : 10); }
          break;
        }
        case 38: case 40:
          actions.setVolume((store.get().muted ? 0 : store.get().volume) + (code === 38 ? 0.1 : -0.1));
          setVolFlash(Date.now());
          break;
        case 77:
          if (!e.repeat) { actions.toggleMute(); setVolFlash(Date.now()); }
          break;
        case 70:
          if (!e.repeat) actions.fullscreen();
          break;
        case 27: case 8: case 461: case 10009:
          if (popupRef.current) closePopup();
          else handled = false;   // Lampa's Back closes the player
          break;
        default:
          handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
        wake();
      }
    };
    // Lampa acts on Enter when the key goes up
    const up = (e: KeyboardEvent) => {
      if (store.get().open && e.keyCode === 13 && keysAllowed()) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [wake, closePopup, tv]);

  // ---------------------------------------------------------------- TV remote (ui/tv.ts)

  /** A key while another release is on its way. */
  const hopKey = (k: TvKey): boolean => {
    if (k === 'back') actions.hopCancel();
    else if (k === 'enter') {
      if (tv) press();
      else if (store.get().hop?.failed) actions.hopRetry();
    } else if (tv && (k === 'left' || k === 'right' || k === 'up' || k === 'down')) move(k);
    return true;
  };

  const scope = (): HTMLElement | null => {
    const root = rootRef.current;
    if (!root) return null;
    if (store.get().hop) return root.querySelector<HTMLElement>('.lpx-hop');
    return popupRef.current ? root.querySelector<HTMLElement>('.lpx-pop') : root;
  };

  const setFocus = (el: HTMLElement | null) => {
    if (!el) return;
    const key = el.getAttribute('data-tv') || '';
    focus.current.key = key;
    if (!popupRef.current && key !== 'seek' && key.indexOf('pill') !== 0) focus.current.row = key;
    mark(rootRef.current, el);
    reveal(el);
  };

  /** The focus where it is, or (it went away: a panel opened or changed) on the row a sub-menu came from, the chosen /
   *  playing item, else the first. */
  const refocus = () => {
    if (popupRef.current === 'episodes' && !store.get().hop) return;
    const sc = scope();
    if (!sc) return;
    const cur = find(sc, focus.current.key);
    if (cur) { mark(rootRef.current, cur); return; }
    const all = focusables(sc);
    const pick = popupRef.current
      ? focus.current.parents.map((k) => find(sc, k)).find(Boolean) || all.find((e) => e.classList.contains('is-current') || e.classList.contains('is-selected'))
        || all.find((e) => e.getAttribute('data-tv') !== 'm:back') || all[0]
      : find(sc, focus.current.row) || find(sc, 'seek') || all[0];
    if (pick) {
      setFocus(pick);
      if (popupRef.current) reveal(pick, false);
    }
  };

  const later = (fn: () => void, ms = 40) => window.setTimeout(fn, ms);

  /** The controls come up with the focus on the seek bar. */
  const showTv = () => {
    setTvHidden(false);
    wake();
    if (!visibleRef.current) focus.current.row = '';
    focus.current.key = 'seek';
    later(refocus);
  };

  const hideTv = () => {
    setTvHidden(true);
    clearTimeout(idle.current);
    setAwake(false);
  };

  const flash = (kind: Pulse) => setPulse((old) => ({ kind, n: Date.now(), again: !!old && old.kind === kind }));

  /** Play or pause; true: it plays now. */
  const turn = (): boolean => {
    const st = store.get();
    actions.playPause();
    if (playLockedOf(st)) return false;  // it said who drives
    flash(st.paused ? 'play' : 'pause');
    return st.paused;
  };

  /** The held arrow is let go: the video goes to its mark (`go`), or stays where it is. */
  const endHold = (go: boolean) => {
    const h = holdRef.current;
    if (!h) return;
    clearInterval(holdWatch.current);
    holdRef.current = null;
    setHold(null);
    if (go) actions.seek(h.at);
    wake();
  };

  /** An arrow (or a rewind key). A press: 10 s at once, nothing opens. Held: the controls come up and a mark runs along
   *  the bar, faster and faster; the video goes there when the key is let go, Back calls it off. */
  const sideKey = (dir: 1 | -1) => {
    const st = store.get();
    if (!held()) {
      actions.seekBy(dir * 10);
      if (!lockedOf(st)) flash(dir > 0 ? 'forward' : 'back');
      return;
    }
    if (holdRef.current || lockedOf(st) || st.remote || !(st.duration > 0)) return;
    showTv();
    const h: Hold = { dir, from: st.time, at: st.time, began: performance.now() };
    holdRef.current = h;
    setHold(h);
    setPulse(null);
    clearInterval(holdWatch.current);
    holdWatch.current = window.setInterval(() => { if (sinceKey() > HOLD_LOST_MS) endHold(true); }, 200);
  };

  /** «Подобрать стрелками»: the panel and the controls go, the arrows size the picture. */
  const startTune = () => {
    const now = choose.begin();
    closePopup();
    if (now) setTune({ was: now, own: zoom.at > 0, now });
  };

  const endTune = (stay: boolean) => {
    const t = tuneRef.current;
    if (!t) return;
    if (stay) choose.keep(); else choose.drop(t.was, t.own);
    tuneRef.current = null;
    setTune(null);
    hideTv();
  };

  const tuneKey = (k: TvKey): boolean => {
    const t = tuneRef.current;
    const now = t && view();
    if (!t || !now) { endTune(false); return true; }
    if (k === 'enter') endTune(true);
    else if (k === 'back') endTune(false);
    else if (k === 'playpause') turn();
    else if (k === 'left' || k === 'right') {
      const steps = stepsOf(now.stops, MOST_TV);
      const at = k === 'right' ? steps.find((x) => x > now.at + 0.005) : steps.reverse().find((x) => x < now.at - 0.005);
      if (at) setView(at, 0, 0, 160);
      const then = view();
      if (then) setTune({ ...t, now: then });
    }
    return true;
  };

  const move = (dir: Dir) => {
    if (popNav.current && popupRef.current === 'episodes') { popNav.current(dir); return; }
    const sc = scope();
    if (!sc) return;
    const to = nextFocus(sc, find(sc, focus.current.key), dir);
    if (to) setFocus(to);
  };

  const press = () => {
    if (popNav.current && popupRef.current === 'episodes') { popNav.current('enter'); return; }
    const el = find(scope(), focus.current.key);
    const k = focus.current.key;
    if (k.indexOf('row:') === 0) focus.current.parents = [k];
    // a source in «Качество»: its pictures open as one more list
    if (k.indexOf('q:') === 0) focus.current.parents = [k, focus.current.parents[focus.current.parents.length - 1]];
    if (k === 'm:back') focus.current.key = '';
    if (el) el.click();
    later(refocus);
    later(refocus, 260);
  };

  const openTv = (kind: TvPanel) => {
    focus.current.opener = focus.current.key;
    focus.current.parents = [];
    openPopup(kind);
    later(refocus);
  };

  const closeTv = () => {
    popBack.current = null;
    // back from the episodes the controls slide in anew, from the bar; a menu gives the focus back to its button
    const anew = popupRef.current === 'episodes';
    focus.current.key = (!anew && focus.current.opener) || 'seek';
    if (anew && rootRef.current) mark(rootRef.current, rootRef.current.querySelector<HTMLElement>('[data-tv="seek"]'));
    closePopup();
    later(refocus, POP_OUT_MS + 40);
  };

  tvKey.current = (k: TvKey): boolean => {
    const st = store.get();
    const root = rootRef.current;
    if (!st.open || !root || k === 'stop') return false;
    if (st.hop) return hopKey(k);
    if (tuneRef.current) return tuneKey(k);
    // another key while an arrow is down: Back calls the move off, the rest take the video there first
    if (holdRef.current && !held()) {
      endHold(k !== 'back');
      if (k === 'back') return true;
    }
    if (k === 'playpause' || k === 'play' || k === 'pause') {
      if (k !== 'playpause' && (k === 'play') !== st.paused) return true;
      const on = turn();
      if (popupRef.current) return true;
      if (on) hideTv(); else showTv();
      return true;
    }
    if (k === 'ff' || k === 'rw') {
      if (!popupRef.current) sideKey(k === 'ff' ? 1 : -1);
      return true;
    }
    // the intro is about to be skipped by itself: Back is «watch it», there is no time to go to that button
    if (k === 'back' && !popupRef.current && st.skip?.wait) { actions.dismissSkip(); return true; }
    if (popupRef.current) {
      if (leavingRef.current) return true;
      wake();
      if (k === 'back') {
        if (popBack.current && popBack.current()) { focus.current.key = ''; later(refocus); }
        else closeTv();
      } else if (k === 'enter') press();
      else move(k);
      return true;
    }
    if (!visibleRef.current) {
      if (k === 'back') return false;  // Lampa closes the player
      if (k === 'left' || k === 'right') { sideKey(k === 'right' ? 1 : -1); return true; }
      if (k === 'enter') {
        // a "Пропустить" / "Следующая серия" on the screen takes OK first, the way TV players offer it
        const pill = find(root, 'pill-primary');
        if (pill) { pill.click(); return true; }
        if (!turn()) showTv();  // paused: the controls; it plays on: nothing comes over the picture
        return true;
      }
      showTv();
      return true;
    }
    wake();
    if (k === 'back') { hideTv(); return true; }
    const at = focus.current.key;
    const pill = find(root, 'pill-primary');
    if (at === 'seek') {
      if (k === 'left' || k === 'right') sideKey(k === 'right' ? 1 : -1);
      else if (k === 'enter') { if (turn()) hideTv(); }
      else if (k === 'up') { if (pill) setFocus(pill); else hideTv(); }
      else {
        const bar = root.querySelector('.lpx-bar');
        setFocus(find(root, focus.current.row) || (bar && focusables(bar)[0]));
      }
      return true;
    }
    if (k === 'enter') { press(); return true; }
    if (k === 'up') { if (at.indexOf('pill') === 0) hideTv(); else setFocus(find(root, 'seek')); return true; }
    if (k === 'down' && at.indexOf('pill') === 0) { setFocus(find(root, 'seek')); return true; }
    if (k !== 'down') move(k);
    return true;
  };

  letGo.current = () => endHold(true);

  useEffect(() => {
    if (!tv || !s.open) return undefined;
    claim((k) => tvKey.current(k), () => actions.close(), () => letGo.current());
    return () => release();
  }, [tv, s.open]);

  // whatever re-rendered (a new list, the controls back), the focus mark goes with its key; it is there still: nothing
  // to measure
  useLayoutEffect(() => {
    if (!tv || !(visible || hopping)) return;
    const on = scope()?.querySelector('[data-tv-on]');
    if (!on || on.getAttribute('data-tv') !== focus.current.key || (on as HTMLButtonElement).disabled) refocus();
  });

  const [pinch] = useState(() => new Pinch({
    began() {
      clearTimeout(clickTimer.current);
      clearTimeout(sizeTimer.current);
      clearTimeout(idle.current);
      lastTap.current = { t: 0, x: 0 };
      setAwake(false);
      setToast(null);
    },
    shows: (at, stop, v) => setSizing((old) => {
      const text = sizeName(at, stop, v);
      return old && old.on && old.text === text ? old : { text, on: true };
    }),
    ended() {
      clearTimeout(sizeTimer.current);
      sizeTimer.current = window.setTimeout(() => {
        setSizing((old) => old && { ...old, on: false });
        sizeTimer.current = window.setTimeout(() => setSizing(null), 200);
      }, SIZE_MS);
    },
  }));

  const closeRef = useRef(closeTv);
  closeRef.current = closeTv;
  const closeEpisodes = useCallback(() => closeRef.current(), []);

  if (!s.open) return null;

  const toggle = (kind: Exclude<PopupKind, null>) => (popup === kind && !leaving ? closePopup() : openPopup(kind));

  const onPointerDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse') wake();
    const target = e.target as Element;
    // the scrim closes on its own click, so the tap can't land on whatever lies under it
    if (!popup || target.closest('[data-pop]') || target.classList.contains('lpx-scrim')) return;
    closePopup();
    if (target.classList.contains('lpx-hit')) swallow.current = true;
  };

  const onHitClick = (e: RMouseEvent) => {
    if (swallow.current) { swallow.current = false; return; }
    if (touch) return;
    // single click = play/pause, double click = fullscreen (the single one is held back so it doesn't run twice)
    if (e.detail > 1) { clearTimeout(clickTimer.current); actions.fullscreen(); return; }
    clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => { if (tv) turn(); else actions.playPause(); }, 220);
  };

  /** Ten seconds more, one way: the button on that side shows the sum, also when the controls are away. */
  const jumpBy = (dir: 1 | -1, taps = false) => {
    actions.seekBy(dir * 10, JUMP_SEEK_MS);
    if (visible) wake();
    if (lockedOf(store.get())) return;
    const show = (j: Jumps) => { jumpsRef.current = j; setJumps(j); };
    const was = jumpsRef.current;
    const j: Jumps = { dir, sum: was && was.on && was.dir === dir ? was.sum + 10 : 10, on: true, taps };
    show(j);
    clearTimeout(jumpTimer.current);
    jumpTimer.current = window.setTimeout(() => show({ ...j, on: false }), JUMP_MS);
  };

  const onHitPointerUp = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse') return;
    if (swallow.current) { swallow.current = false; return; }
    if (pinch.busy) return;
    const now = Date.now();
    const part = e.clientX / ((e.currentTarget as HTMLElement).clientWidth || 1);
    const side = part < 0.4 ? -1 : part > 0.6 ? 1 : 0;
    // a double tap began the jumps: every tap after it on that side is ten seconds more
    const j = jumpsRef.current;
    if (j && j.on && j.taps && j.dir === side) { jumpBy(j.dir, true); return; }
    if (now - lastTap.current.t < 300 && Math.abs(e.clientX - lastTap.current.x) < 80) {
      clearTimeout(clickTimer.current);
      lastTap.current = { t: 0, x: 0 };
      if (side) jumpBy(side, true);
      else { actions.playPause(); wake(); }
      return;
    }
    lastTap.current = { t: now, x: e.clientX };
    clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => {
      if (visible) { clearTimeout(idle.current); setAwake(false); } else wake();
    }, 280);
  };

  // phones: one tap between the whole frame and a screen filled edge to edge (Lampa's own "cover" size)
  const filled = storage('player_size', 'default') === 'cover';
  const toggleFill = () => {
    actions.size(filled ? 'default' : 'cover');
    setToast({ text: filled ? T('Кадр целиком') : T('Заполнить экран'), n: Date.now() });
    wake();
  };

  // two fingers on the picture (ui/pinch.ts); what lies over it keeps its own fingers
  const fingers = (e: RPointerEvent) => e.pointerType === 'touch' && !tv && !s.remote && !hopping;
  const onFingerDown = (e: RPointerEvent) => {
    if (!fingers(e)) { pinch.busy = false; return; }
    if (popup || (e.target as Element).closest('.lpx-seek, .lpx-pop, .lpx-scrim')) return;
    pinch.down(e.pointerId, e.clientX, e.clientY);
  };

  const remaining = s.duration > 0 ? s.duration - s.time : Infinity;
  const credits = !!s.skip && s.skip.type === 'credits';
  const showNext = s.canNext && !hopping && !nextHidden && s.duration > 0 && (credits || remaining <= 20) && !s.ended;
  const level = s.muted ? 0 : s.volume;
  const tracks = s.hasTracks || s.hasSubs || s.hasVoices;
  const sheetOpen = (kind: PopupKind) => popup === kind && !leaving;
  // in a room someone else drives: their play, pause, seeking and episodes (the bridge says so when they're tried)
  const locked = lockedOf(s);
  const playLock = playLockedOf(s) ? 'is-locked' : undefined;
  const seekLock = locked ? 'is-locked' : undefined;
  const device: ShareDevice = tv ? 'tv' : touch ? 'phone' : 'desktop';

  return (
    <div
      ref={rootRef}
      className={cls(
        'lpx', visible && 'lpx--visible', touch && 'lpx--touch', phone && 'lpx--phone', tv && 'lpx--tv', s.paused && 'lpx--paused',
        s.loading && 'lpx--loading', hopping && 'lpx--hop', leaving && (phone ? 'lpx--sheet-out' : 'lpx--pop-out'), tv && popup === 'episodes' && !leaving && 'lpx--tvep',
      )}
      onPointerDownCapture={onFingerDown}
      onPointerMoveCapture={(e) => pinch.move(e.pointerId, e.clientX, e.clientY)}
      onPointerUpCapture={(e) => pinch.up(e.pointerId)}
      onPointerCancelCapture={(e) => pinch.up(e.pointerId)}
      onClickCapture={(e) => { if (pinch.busy) { e.stopPropagation(); e.preventDefault(); } }}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') wake(); }}
      // a TV's key turns Lampa's pointer events off, and the page reads that as the mouse leaving: the remote decides there
      onPointerLeave={(e) => { if (!tv && e.pointerType === 'mouse' && !s.paused) { clearTimeout(idle.current); setAwake(false); } }}
    >
      {!s.remote && <Art s={s} />}
      {s.remote && <CastScreen s={s} />}
      <div className="lpx-shade" />
      <div className="lpx-hit" onClick={onHitClick} onPointerUp={onHitPointerUp} />

      {phone
        ? <PhoneTop
            s={s} menuOpen={sheetOpen('settings')} castOpen={sheetOpen('cast')} togetherOpen={sheetOpen('together')}
            onMenu={() => toggle('settings')} onCast={() => toggle('cast')} onTogether={() => toggle('together')}
          />
        : <TopBar s={s} tv={tv} />}

      {touch
        ? !s.remote && !hopping && <div className={cls('lpx-loader lpx-loader--touch', s.loading && 'is-on', s.opening && 'is-now')}><I.Spinner /></div>
        : s.loading && !s.remote && !hopping && !pulse && !hold && <div className="lpx-loader"><I.Spinner /></div>}
      {s.wait && !s.remote && !hopping && <Waiting text={s.wait} />}

      {pulse && (
        <div key={pulse.n} className={cls('lpx-pulse', pulse.again && 'is-again', 'lpx-pulse--' + pulse.kind)} onAnimationEnd={() => setPulse(null)}>
          {pulse.kind === 'play' ? <I.Play /> : pulse.kind === 'pause' ? <I.Pause /> : pulse.kind === 'back' ? <I.Back10 /> : <I.Forward10 />}
        </div>
      )}
      {hold && <div className="lpx-pulse lpx-pulse--hold"><I.Run forward={hold.dir > 0} /></div>}

      {toast && <div key={toast.n} className={cls('lpx-toast', toast.long && 'lpx-toast--long')} onAnimationEnd={() => setToast(null)}>{toast.text}</div>}
      {sizing && <div className={cls('lpx-size', sizing.on && 'is-on')} role="status">{sizing.text}</div>}
      {tune && <TuneBar tune={tune} />}
      {/* a picture bigger than the screen: one press and it is as it was */}
      {touch && zoom.at > 0 && !s.remote && !(sizing && sizing.on) && (
        <button type="button" tabIndex={-1} className="lpx-unzoom" aria-label={T('Вернуть обычный размер')} onClick={(e) => { e.stopPropagation(); unzoom(); wake(); }}>
          {percent(zoom.at)}<I.Close />
        </button>
      )}

      {touch && (
        <div className="lpx-center">
          <JumpBtn dir={-1} jumps={jumps} className={seekLock} onClick={() => jumpBy(-1)} />
          <Btn label={s.paused ? T('Смотреть##плеер') : T('Пауза')} className={cls('lpx-btn--big', s.paused && 'is-paused', playLock)} onClick={() => { actions.playPause(); wake(); }}>
            <I.PauseBold />
            <I.PlayBold />
          </Btn>
          <JumpBtn dir={1} jumps={jumps} className={seekLock} onClick={() => jumpBy(1)} />
        </div>
      )}

      {/* a receiver goes on to the next episode by itself, and skips nothing it isn't told to */}
      {!s.remote && !locked && (showNext ? <NextUp s={s} onHide={() => setNextHidden(true)} /> : <SkipPills s={s} />)}

      <div
        className="lpx-bottom"
        onPointerEnter={(e) => { if (!tv && e.pointerType === 'mouse') setOverControls(true); }}
        onPointerLeave={() => setOverControls(false)}
      >
        <Timeline time={s.time} duration={s.duration} buffered={s.buffered} marks={s.marks} phone={phone} tv={tv} hold={hold} locked={locked} onScrub={setScrub} />
        {tv ? (
          <TvBar s={s} tracks={tracks} onOpen={openTv} />
        ) : phone ? (
          <div className="lpx-bar">
            <div className="lpx-group">
              {s.hasPlaylist && !locked && <LabelBtn label={T('Серии')} icon={<I.EpisodesBold />} active={sheetOpen('episodes')} onClick={() => toggle('episodes')} />}
              {tracks && <LabelBtn label={T('Аудио и субтитры')} long icon={<I.AudioSubsBold />} active={sheetOpen('audio')} onClick={() => toggle('audio')} />}
            </div>
            <div className="lpx-group">
              {!s.remote && <Btn label={filled ? T('Кадр целиком') : T('Заполнить экран')} onClick={toggleFill}><I.FitBold filled={filled} /></Btn>}
              {canFullscreen() && (
                <Btn label={s.fullscreen ? T('Выйти из полноэкранного режима') : T('Во весь экран')} onClick={actions.fullscreen}>
                  <I.Fullscreen exit={s.fullscreen} />
                </Btn>
              )}
              {s.canNext && !locked && <Btn label={T('Следующая серия')} onClick={actions.next}><I.NextEpisode /></Btn>}
            </div>
          </div>
        ) : (
          <div className="lpx-bar">
            <div className="lpx-group">
              {!touch && (
                <>
                  <Btn label={s.paused ? T('Смотреть##плеер') : T('Пауза')} tip="start" className={playLock} onClick={actions.playPause}>
                    {s.paused ? <I.Play /> : <I.Pause />}
                  </Btn>
                  <Btn label={T('Назад на 10 секунд')} className={seekLock} onClick={() => actions.seekBy(-10)}><I.Back10 /></Btn>
                  <Btn label={T('Вперёд на 10 секунд')} className={seekLock} onClick={() => actions.seekBy(10)}><I.Forward10 /></Btn>
                  <VolumeControl volume={s.volume} muted={s.muted || level === 0} flash={volFlash} />
                </>
              )}
              {s.canNext && !locked && <Btn label={T('Следующая серия')} tip={touch ? 'start' : 'mid'} onClick={actions.next}><I.NextEpisode /></Btn>}
            </div>
            <div className="lpx-group">
              {s.hasPlaylist && !locked && <Btn label={T('Серии')} pop expanded={sheetOpen('episodes')} onClick={() => toggle('episodes')} className={sheetOpen('episodes') ? 'is-active' : ''}><I.Episodes /></Btn>}
              {tracks && (
                <Btn label={T('Аудио и субтитры')} pop expanded={sheetOpen('audio')} onClick={() => toggle('audio')} className={sheetOpen('audio') ? 'is-active' : ''}><I.AudioSubs /></Btn>
              )}
              <Btn label={T('Настройки')} pop expanded={sheetOpen('settings')} onClick={() => toggle('settings')} className={cls('lpx-btn--gear', sheetOpen('settings') && 'is-active')}><I.Settings /></Btn>
              <TogetherBtn s={s} active={sheetOpen('together')} onOpen={() => toggle('together')} />
              <CastBtn s={s} active={sheetOpen('cast')} onOpen={() => toggle('cast')} />
              {s.pip && !touch && !s.remote && <Btn label={T('Картинка в картинке')} onClick={actions.pip}><I.Pip /></Btn>}
              <Btn label={s.fullscreen ? T('Выйти из полноэкранного режима') : T('Во весь экран')} tip="end" onClick={actions.fullscreen}>
                <I.Fullscreen exit={s.fullscreen} />
              </Btn>
            </div>
          </div>
        )}
      </div>

      {phone && popup && (
        <div className={cls('lpx-scrim', leaving && 'is-leaving')} onClick={(e) => { e.stopPropagation(); closePopup(); }} />
      )}
      {popup === 'audio' && <AudioSubsPopup lists={s.lists} releases={s.releases} onClose={tv ? closeTv : closePopup} />}
      {popup === 'settings' && <SettingsPopup zoom={zoom.at} quality={s.quality} releases={s.releases} hasFlow={s.hasFlow} onDone={tv ? closeTv : closePopup} tvBack={tv ? popBack : undefined} onTune={tv ? startTune : undefined} />}
      {popup === 'episodes' && (tv ? <EpisodesTv title={s.title} onDone={closeEpisodes} nav={popNav} /> : <EpisodesPopup title={s.title} onDone={closePopup} />)}
      {popup === 'cast' && <CastPopup s={s} onClose={closePopup} />}
      {popup === 'together' && <TogetherPopup s={s} device={device} onClose={tv ? closeTv : closePopup} />}
      {s.hop && <HopScreen hop={s.hop} />}
    </div>
  );
}
