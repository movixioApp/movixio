// Title logo the way Lampa's own card page picks it: TMDB images.logos in the interface language, then English,
// then language-neutral. The full card usually carries images already; otherwise one /images request per title.

declare const Lampa: any;

const cache = new Map<string, string>();

function lang(code: unknown) {
  return String(code || '').toLowerCase().split(/[-_]/)[0];
}

function choose(logos: any[]): string {
  if (!Array.isArray(logos) || !logos.length) return '';
  let preferred = 'ru';
  try { preferred = lang(Lampa.Storage.field('tmdb_lang')) || 'ru'; } catch (e) { /* default */ }
  const order: (string | null)[] = [preferred, 'en', null].filter((c, i, l) => l.indexOf(c) === i);
  for (const code of order) {
    const logo = logos.find((l) => (code === null ? !l.iso_639_1 : lang(l.iso_639_1) === code));
    if (logo && logo.file_path) return logo.file_path;
  }
  const any = logos.find((l) => l.file_path);
  return any ? any.file_path : '';
}

function image(path: string): string {
  if (/^(https?:)?\/\//i.test(path)) return path;
  try { return Lampa.Api.img(path, 'w500'); } catch (e) { /* older Lampa */ }
  try { return Lampa.TMDB.image('t/p/w500' + path); } catch (e) { return ''; }
}

/** Calls back with a logo URL, or '' when the title has none (the UI then shows the title as text). */
export function findLogo(card: any, done: (url: string) => void) {
  if (!card) return done('');
  const own = choose(card.images && card.images.logos);
  if (own) return done(image(own));
  if (card.logo && typeof card.logo === 'string') return done(card.logo);
  const id = card.id;
  if (!id || (card.source && card.source !== 'tmdb' && card.source !== 'cub')) return done('');
  const method = card.name || card.original_name || card.first_air_date || card.number_of_seasons ? 'tv' : 'movie';
  const key = method + '/' + id;
  if (cache.has(key)) return done(cache.get(key) || '');
  try {
    const url = Lampa.TMDB.api(key + '/images?include_image_language=' + [lang(Lampa.Storage.field('tmdb_lang')) || 'ru', 'en', 'null'].join(',') + '&api_key=' + Lampa.TMDB.key());
    const net = new Lampa.Reguest();
    net.timeout(8000);
    net.silent(url, (json: any) => {
      const path = choose(json && json.logos);
      const found = path ? image(path) : '';
      cache.set(key, found);
      done(found);
    }, () => { cache.set(key, ''); done(''); });
  } catch (e) {
    done('');
  }
}
