// A release's file taken whole (native.ts, "direct") has every voice of it, and a player starts with the file's first one.
// The voice picked at the download is kept here (the item's key -> its number among the file's sound tracks, how many
// there are) and is switched on when the file is played. Another one picked in the player goes on with the next episode.

import type { DlItem } from './native';

declare const Lampa: any;

const KEY = 'mx_dl_track';
const MOST = 400;

type Kept = Record<string, [number, number]>;

function kept(): Kept {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
}

export function keepTrack(items: { key: string; direct?: boolean; audio?: number }[], count: number) {
  const all = kept();
  items.forEach((it) => {
    delete all[it.key];
    if (it.direct && count > 1 && typeof it.audio === 'number') all[it.key] = [it.audio, count];
  });
  Object.keys(all).slice(0, -MOST).forEach((k) => delete all[k]);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* full: the file's first voice */ }
}

/** What the player is given with a downloaded file. */
export function localMark(it: DlItem) {
  return { movixio_local: true, movixio_key: it.key, movixio_group: it.group };
}

/** Another voice picked in the player for the downloaded file that plays: number n of its of. */
export function pickedVoice(n: number, of: number) {
  try {
    const d = Lampa.Player.playdata();
    if (!d || !d.movixio_local || !d.movixio_key || n < 0) return;
    const all = kept();
    all[d.movixio_key] = [n, of];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (e) { /* full, or nothing plays */ }
}

export function hookVoice() {
  let before: { group: string; list: any[] } | null = null;
  const on = (t: any) => t && (t.enabled === true || t.selected === true);
  Lampa.PlayerVideo.listener.follow('tracks', (e: any) => setTimeout(() => { // Lampa's panel has the list by then
    try {
      const d = Lampa.Player.playdata();
      const list: any[] = (e && e.tracks) || [];
      if (!d || !d.movixio_local || !d.movixio_key || d.movixio_voiced || list.length < 2) return;
      d.movixio_voiced = true; // once a file: the list may come again
      const was = before && before.group === d.movixio_group && before.list.length === list.length ? before.list.findIndex(on) : -1;
      before = { group: d.movixio_group, list };
      const w = kept()[d.movixio_key];
      const n = was >= 0 ? was : w && w[1] === list.length ? w[0] : -1;
      if (n < 0 || !list[n] || on(list[n])) return;
      list.forEach((t) => { t.enabled = false; t.selected = false; });
      list[n].enabled = true;
      list[n].selected = true;
    } catch (x) { /* the file's own first voice */ }
  }, 0));
}
