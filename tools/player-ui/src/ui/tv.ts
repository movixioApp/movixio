// TV remotes. Lampa's Keypad turns every platform's keys (D-pad, OK, Back, media keys; Android's Back arrives as
// history.back) into calls on the active Controller. While our player is open on a TV it holds a controller of its
// own, and a focus moves over the controls and the open panel by where things are on the screen: whatever carries
// data-tv="<key>" can take it, the one that has it carries data-tv-on (set here, so React re-renders keep it).

declare const Lampa: any;

export type TvKey = 'up' | 'down' | 'left' | 'right' | 'enter' | 'back' | 'playpause' | 'play' | 'pause' | 'ff' | 'rw' | 'stop';
export type Dir = 'up' | 'down' | 'left' | 'right';

const NAME = 'lpx_tv';
// Lampa's player code hands the keys back to these whenever its own pieces close: we take them again
const PLAYER = ['player', 'player_panel', 'player_rewind'];

type Handler = (k: TvKey) => boolean;
let handler: Handler | null = null;
let onUnhandled: (() => void) | null = null;
let onUp: (() => void) | null = null;
let added = false;
let followed = false;

// The key that is down now. Lampa passes a held key on as more presses of it (one in 100 ms at most) and doesn't say
// which they are; every way an OK works here has a key going up, so a press without one in between is a held key.
let downCode = 0;
let downAt = 0;
let isHeld = false;
const LOST_MS = 1500;  // ...unless that key up got lost (a window over the page took it)

function keyDown(e: KeyboardEvent) {
  const now = Date.now();
  isHeld = e.keyCode === downCode && now - downAt < LOST_MS;
  downCode = e.keyCode;
  downAt = now;
}

function keyUp() {
  downCode = 0;
  isHeld = false;
  if (onUp) onUp();
}

/** The press being handled is a key held down, not a new one. */
export const held = () => isHeld;
/** How long ago the remote last said its key is down (ms). */
export const sinceKey = () => Date.now() - downAt;

function enabled(): string {
  try { return Lampa.Controller.enabled().name || ''; } catch (e) { return ''; }
}

function send(k: TvKey): boolean {
  try { return !!handler && handler(k); } catch (e) {
    try { console.error('[player-ui]', e); } catch (x) { /* no console */ }
    return true;
  }
}

function add() {
  if (added) return;
  added = true;
  Lampa.Controller.add(NAME, {
    invisible: true,
    toggle() { /* the focus is ours */ },
    up() { send('up'); },
    down() { send('down'); },
    left() { send('left'); },
    right() { send('right'); },
    enter() { send('enter'); },
    playpause() { send('playpause'); },
    play() { send('play'); },
    pause() { send('pause'); },
    rewindForward() { send('ff'); },
    rewindBack() { send('rw'); },
    stop() { if (!send('stop') && onUnhandled) onUnhandled(); },
    back() { if (!send('back') && onUnhandled) onUnhandled(); },
  });
}

function follow() {
  if (followed) return;
  followed = true;
  try {
    Lampa.Controller.listener.follow('toggle', (e: any) => {
      if (!handler || !e || PLAYER.indexOf(e.name) < 0) return;
      setTimeout(() => { if (handler && PLAYER.indexOf(enabled()) >= 0) Lampa.Controller.toggle(NAME); }, 0);
    });
  } catch (e) { /* older Lampa: the claim below still holds until its own pieces take the keys */ }
}

/** The remote's keys come to `h` while the player is open; a Back (or Stop) it leaves goes to `unhandled`; `up`: a key
 *  was let go. */
export function claim(h: Handler, unhandled: () => void, up?: () => void) {
  handler = h;
  onUnhandled = unhandled;
  onUp = up || null;
  downCode = 0;
  isHeld = false;
  // before Lampa's own listeners (they are on the window too, without capture)
  window.addEventListener('keydown', keyDown, true);
  window.addEventListener('keyup', keyUp, true);
  try {
    add();
    follow();
    if (enabled() !== NAME) Lampa.Controller.toggle(NAME);
  } catch (e) { /* no controller: the page keeps Lampa's */ }
}

export function release() {
  handler = null;
  onUnhandled = null;
  onUp = null;
  window.removeEventListener('keydown', keyDown, true);
  window.removeEventListener('keyup', keyUp, true);
  try {
    if (enabled() === NAME && Lampa.Player.opened()) Lampa.Controller.toggle('player');
  } catch (e) { /* the player is gone: Lampa has toggled its own */ }
}

// ------------------------------------------------------------------ focus

function shown(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && !(el as HTMLButtonElement).disabled;
}

export function focusables(scope: Element): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('[data-tv]')).filter(shown);
}

export function find(scope: Element | null, key: string | null): HTMLElement | null {
  if (!scope || !key) return null;
  const el = focusables(scope).find((e) => e.getAttribute('data-tv') === key);
  return el || null;
}

// a step to anything out of line with where the focus is costs more than any step along the line
const OUT_OF_LINE = 1e6;

/** How far `b` is from `a` going `dir`; null when it isn't that way at all. What is in line with `a` (its row going
 *  left or right, its column going up or down) always comes first: from a button, Right is the next button on the
 *  bar, never the seek bar above it, however wide that is. */
function score(a: DOMRect, b: DOMRect, dir: Dir): number | null {
  const ax = (a.left + a.right) / 2;
  const ay = (a.top + a.bottom) / 2;
  const bx = (b.left + b.right) / 2;
  const by = (b.top + b.bottom) / 2;
  let main: number;
  let cross: number;
  let overlap: number;
  if (dir === 'left' || dir === 'right') {
    if ((dir === 'right' ? bx - ax : ax - bx) <= 1) return null;
    main = dir === 'right' ? b.left - a.right : a.left - b.right;
    overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    cross = Math.abs(by - ay);
  } else {
    if ((dir === 'down' ? by - ay : ay - by) <= 1) return null;
    main = dir === 'down' ? b.top - a.bottom : a.top - b.bottom;
    overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    cross = Math.abs(bx - ax);
  }
  const d = Math.max(0, main) + cross * (overlap > 0 ? 0.3 : 3);
  return overlap > 0 ? d : d + OUT_OF_LINE;
}

/** The nearest focusable from `from` going `dir` (null: nothing that way). */
export function next(scope: Element, from: HTMLElement | null, dir: Dir): HTMLElement | null {
  const all = focusables(scope);
  if (!from || all.indexOf(from) < 0) return all[0] || null;
  const a = from.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of all) {
    if (el === from) continue;
    const s = score(a, el.getBoundingClientRect(), dir);
    if (s !== null && s < bestScore) { bestScore = s; best = el; }
  }
  return best;
}

/** Marks `el` (only it) as focused inside `root`. */
export function mark(root: Element | null, el: HTMLElement | null) {
  if (!root) return;
  root.querySelectorAll('[data-tv-on]').forEach((e) => { if (e !== el) e.removeAttribute('data-tv-on'); });
  if (el && !el.hasAttribute('data-tv-on')) el.setAttribute('data-tv-on', '');
}

function scrollable(p: HTMLElement, axis: 'x' | 'y'): boolean {
  const st = getComputedStyle(p);
  return axis === 'x'
    ? p.scrollWidth > p.clientWidth + 1 && /(auto|scroll)/.test(st.overflowX)
    : p.scrollHeight > p.clientHeight + 1 && /(auto|scroll)/.test(st.overflowY);
}

/** Brings `el` into view inside its own scrolling boxes (never the layer itself), a margin from their edges. */
export function reveal(el: HTMLElement, smooth = true) {
  for (let p = el.parentElement; p && !p.classList.contains('lpx'); p = p.parentElement) {
    const sx = scrollable(p, 'x');
    const sy = scrollable(p, 'y');
    if (!sx && !sy) continue;
    const pr = p.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    let left = p.scrollLeft;
    let top = p.scrollTop;
    if (sx) {
      const m = Math.min(pr.width * 0.12, Math.max(0, (pr.width - r.width) / 2));
      if (r.left < pr.left + m) left -= pr.left + m - r.left;
      else if (r.right > pr.right - m) left += r.right - (pr.right - m);
    }
    if (sy) {
      const m = Math.min(pr.height * 0.18, Math.max(0, (pr.height - r.height) / 2));
      if (r.top < pr.top + m) top -= pr.top + m - r.top;
      else if (r.bottom > pr.bottom - m) top += r.bottom - (pr.bottom - m);
    }
    if (left !== p.scrollLeft || top !== p.scrollTop) {
      try { p.scrollTo({ left, top, behavior: smooth ? 'smooth' : 'auto' }); } catch (e) { p.scrollLeft = left; p.scrollTop = top; }
    }
  }
}
