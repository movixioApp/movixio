// What a download keeps besides the video: the card, its pictures, seasons and episodes (TMDB through Lampa), so the
// downloads screen looks the same offline.

import { findLogo } from '../lampa/logo';
import type { DlGroup } from './native';
import { groupOf, tmdbImage, trimCard } from './util';

declare const Lampa: any;

export interface EpisodeMeta {
  episode_number: number;
  name?: string;
  overview?: string;
  still_path?: string;
  air_date?: string;
  runtime?: number;
}

export interface SeasonData {
  name?: string;
  overview?: string;
  poster_path?: string;
  episodes: EpisodeMeta[];
}

const seasons = new Map<string, Promise<SeasonData | null>>();

/** TMDB season through Lampa (cached for the session). */
export function seasonData(card: any, season: number): Promise<SeasonData | null> {
  const k = groupOf(card) + ':' + season;
  let p = seasons.get(k);
  if (!p) {
    p = new Promise((resolve) => {
      let done = false;
      const finish = (v: SeasonData | null) => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => finish(null), 12000);
      try {
        Lampa.Api.seasons(card, [season], (data: any) => {
          const s = data && data[season];
          finish(s && Array.isArray(s.episodes) ? s : null);
        });
      } catch (e) {
        finish(null);
      }
    });
    p.then((v) => { if (!v) seasons.delete(k); });
    seasons.set(k, p);
  }
  return p;
}

function logoOf(card: any): Promise<string> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: string) => { if (!done) { done = true; resolve(v || ''); } };
    setTimeout(() => finish(''), 6000);
    try { findLogo(card, finish); } catch (e) { finish(''); }
  });
}

export async function groupMeta(card: any, season?: number, sdata?: SeasonData | null): Promise<DlGroup> {
  const g: DlGroup = {
    group: groupOf(card),
    card: trimCard(card),
    poster: tmdbImage(card.poster_path, 'w500') || card.img || '',
    backdrop: tmdbImage(card.backdrop_path, 'w1280') || '',
    logo: await logoOf(card),
    seasons: {},
  };
  if (season && sdata) {
    g.seasons![String(season)] = {
      name: sdata.name || '',
      overview: sdata.overview || '',
      poster: tmdbImage(sdata.poster_path, 'w300'),
      count: sdata.episodes.length,
    };
  }
  return g;
}
