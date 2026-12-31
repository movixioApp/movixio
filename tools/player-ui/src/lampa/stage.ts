// The app turns the phone for the player. It does it under a dark screen of its own (MxUi.turn): the page is laid out
// anew for the other shape out of sight, and what is seen is the page fading into the player and back. An app that
// can't do it yet turns the phone as it always did (dl/shell.ts, immersive).

declare const Lampa: any;

const W = window as any;
let on = false;
let changing = 0; // an episode is being changed: Lampa closes its player and opens it again
let check = 0;
let held = false;

const can = () => !!W.MovixioNative && typeof W.MovixioNative.turn === 'function';

/** true: the player (or its first screen) is what is seen; false: the page. */
export function stage(v: boolean) {
  clearTimeout(check);
  if (v === on || !can()) return;
  on = v;
  try { W.MovixioNative.turn(v); } catch (e) { /* the page stays as it is */ }
  // the phone did not turn back (it is held that way): the page is told now
  if (!v) setTimeout(() => { if (held && !on) window.dispatchEvent(new Event('resize')); }, 700);
}

/** Lampa lays its whole page out anew at every turn, row by row: seconds on a slow phone, and all for a page nobody sees
 *  under the player. It hears of the turn when the page is seen again, and by then the phone is as it was. (A listener
 *  of ours can't stop the event: a window calls them in the order they came, and Lampa's was the first.) */
function hold() {
  const all = W.$ && W.$._data && W.$._data(window, 'events');
  ((all && all.resize) || []).forEach((it: any) => {
    const fn = it.handler;
    it.handler = function () {
      held = on;
      if (!on) fn.apply(this, arguments);
    };
  });
}

/** opening(): the player's first screen is there, the player follows. */
export function initStage(opening: () => boolean) {
  if (!can()) return;
  hold();
  const left = () => { if (!opening() && !Lampa.Player.opened()) stage(false); };
  Lampa.PlayerPlaylist.listener.follow('select', () => { changing = Date.now(); });
  Lampa.Player.listener.follow('start', () => stage(true));
  Lampa.Player.listener.follow('destroy', () => {
    if (!opening() && Date.now() - changing > 1000) return stage(false);
    clearTimeout(check);
    check = window.setTimeout(left, 1500);
  });
}
