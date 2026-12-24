// Measures the pages for the skeletons: src/bones.json, the shapes a page shows on a device that has not opened it yet
// (src/skeleton.js draws them, build.mjs puts them in). Run it after a change of the pages' look, then build again.
//
//   node test/bones.mjs [address] [looks]        (needs Playwright and Chrome; the address runs the build to measure)
//   PLAYWRIGHT=/path/to/playwright CHROME_ARGS="--host-resolver-rules=…" SHOTS=dir node test/bones.mjs https://localhost p,d
//
// looks: p / pl a phone upright / sideways, t / tl a tablet, d a computer, v a TV. Those not named keep what they had.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, '..', 'src', 'bones.json');
const require = createRequire(process.env.PLAYWRIGHT ? join(process.env.PLAYWRIGHT, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const [address = 'http://127.0.0.1:9118/', only = ''] = process.argv.slice(2);
const shots = process.env.SHOTS || '';
if (shots) mkdirSync(shots, { recursive: true });

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const TABLET = 'Mozilla/5.0 (Linux; Android 15; SM-X716B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const TV = 'Mozilla/5.0 (Linux; Android 12; TV Box Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const touch = { isMobile: true, hasTouch: true };
const LOOKS = {
  p: { viewport: { width: 390, height: 844 }, userAgent: ANDROID, ...touch },
  pl: { viewport: { width: 844, height: 390 }, userAgent: ANDROID, ...touch },
  t: { viewport: { width: 820, height: 1180 }, userAgent: TABLET, ...touch },
  tl: { viewport: { width: 1180, height: 820 }, userAgent: TABLET, ...touch },
  d: { viewport: { width: 1440, height: 900 } },
  v: { viewport: { width: 1920, height: 1080 }, userAgent: TV }
};

const film = { id: 157336, method: 'movie', component: 'full', source: 'tmdb', url: '', card: { id: 157336, title: 'Интерстеллар', original_title: 'Interstellar', release_date: '2014-11-05' } };
const PAGES = [
  ['main', null],
  ['category/movie', { url: 'movie', title: 'Фильмы', component: 'category', source: 'tmdb', page: 1 }],
  ['category/tv', { url: 'tv', title: 'Сериалы', component: 'category', source: 'tmdb', page: 1 }],
  ['category/anime', { url: 'anime', title: 'Аниме', component: 'category', source: 'cub', page: 1 }],
  ['category_full', { url: 'movie/upcoming', title: 'Скоро', component: 'category_full', source: 'tmdb', page: 1 }],
  ['actor', { url: '', title: 'Мэттью Макконахи', component: 'actor', id: 10297, source: 'tmdb' }],
  ['full', film],
  ['torrents', '.view--torrent'],
  ['online', '.lampac--button']
];

const book = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const looks = (only ? only.split(',') : Object.keys(LOOKS)).filter((l) => LOOKS[l]);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: (process.env.CHROME_ARGS || '').split(' ').filter(Boolean).map((a) => a.replace(/@/g, ' ')) });

async function measure(look) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', ...LOOKS[look] });
  await ctx.addInitScript(() => { if (!localStorage.getItem('language')) localStorage.setItem('language', 'ru'); }); // a TV asks for it first
  const page = await ctx.newPage();
  const out = { w: LOOKS[look].viewport.width };
  const drawn = () => page.waitForFunction(() => {
    const act = document.querySelector('.activity--active');
    return act && !act.classList.contains('activity--load') && !document.querySelector('.mx-cover');
  }, null, { timeout: 30000 });
  await page.goto(address, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.Lampa && window.appready && window.MxBones, null, { timeout: 40000 });
  await drawn();
  for (const [name, open] of PAGES) {
    try {
      if (typeof open === 'string') {
        const there = await page.evaluate((sel) => {
          const b = Lampa.Activity.active().activity.render().find(sel).first();
          if (!b.length) return false;
          b.trigger('hover:enter');
          return true;
        }, open);
        if (!there) continue;
        await page.waitForTimeout(1200);
      } else if (open) {
        await page.evaluate((o) => Lampa.Activity.push(o), open);
        await page.waitForTimeout(500);
      }
      await drawn();
      await page.waitForTimeout(open ? 1800 : 3000);
      const got = await page.evaluate(() => {
        const a = Lampa.Activity.active();
        const look = MxBones.look();
        const slide = a.activity.render(true);
        return { component: a.component, look, empty: !!slide.querySelector('.activity__body .empty'), s: MxBones.measure(slide) };
      });
      if (got.look !== look) throw new Error('this window is taken for «' + got.look + '»');
      const key = name === 'online' ? got.component : name;
      if (shots) await page.screenshot({ path: join(shots, look + '-' + key.replace('/', '-') + '-1.jpg'), type: 'jpeg', quality: 70 });
      if (got.empty || !got.s) console.log(look, key, 'nothing to measure');
      else {
        out[key] = got.s;
        if (key === 'category/movie') out.category = got.s;
        if (shots) {
          await page.evaluate((s) => {
            const slide = Lampa.Activity.active().activity.render(true);
            const list = s.split(';').map((r) => r.split(',').map(Number));
            slide.querySelector('.activity__body').style.visibility = 'hidden';
            const el = MxBones.draw(list, 1);
            el.id = 'bones-shot';
            slide.appendChild(el);
          }, got.s);
          await page.waitForTimeout(120);
          await page.screenshot({ path: join(shots, look + '-' + key.replace('/', '-') + '-2.jpg'), type: 'jpeg', quality: 70 });
          await page.evaluate(() => {
            document.getElementById('bones-shot').remove();
            Lampa.Activity.active().activity.render(true).querySelector('.activity__body').style.visibility = '';
          });
        }
        console.log(look, key, got.s.split(';').length, 'plates');
      }
      if (typeof open === 'string') { // back to the title
        await page.evaluate(() => Lampa.Activity.backward());
        await page.waitForTimeout(700);
      }
    } catch (e) {
      console.log(look, name, 'FAILED', String(e.message || e).split('\n')[0]);
    }
  }
  try { // the results of a search
    await page.evaluate(() => Lampa.Search.open({ input: 'дюна' }));
    await page.waitForFunction(() => {
      const s = MxBones.searchPage();
      return s && !s.classList.contains('mxb-seek') && s.querySelectorAll('.search__results .card').length > 3;
    }, null, { timeout: 20000 });
    await page.waitForTimeout(1500);
    out.search = await page.evaluate(() => MxBones.measure(MxBones.searchPage().querySelector('.search__results')));
    if (shots) await page.screenshot({ path: join(shots, look + '-search-1.jpg'), type: 'jpeg', quality: 70 });
    console.log(look, 'search', out.search.split(';').length, 'plates');
  } catch (e) {
    console.log(look, 'search', 'FAILED', String(e.message || e).split('\n')[0]);
  }
  book[look] = out;
  await ctx.close();
}

await Promise.all(looks.map((l) => measure(l).catch((e) => console.log(l, 'FAILED', String(e.message || e).split('\n')[0]))));
writeFileSync(file, JSON.stringify(book, null, 1) + '\n');
console.log('bones.json', (JSON.stringify(book).length / 1024).toFixed(1) + ' kB');
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
