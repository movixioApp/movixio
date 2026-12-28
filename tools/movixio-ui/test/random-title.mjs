// A viewer's visit with a title nobody chose beforehand, on every look: a first visit, a random title (a card of the main
// page, a search for its name, or one of the titles in a list), its page walked to the end, «Смотреть», the player, a jump
// forward, back to the title and back to the main page. After every step the screen is looked over (look() below): words
// off the edge, cut or lying on each other, buttons under something else, pictures that did not come, plates left behind.
//
//   node test/random-title.mjs [address] [looks]          looks: phone,side,tablet,tabside,ipad,pc,tv (…side: lying)
//   SEED=12345     the same run once more (every run prints its own)
//   TITLES=f.json  [{ "method": "movie"|"tv", "card": {…TMDB card…} }]: titles people open, taken from there too
//   ROUNDS=2       titles in one visit
//   SHOTS=dir      a picture of every step; without it only of the steps with something to say, into the system's temp
//   PLAYWRIGHT, CHROME_ARGS: as in bones.mjs
//
// Nothing real is played or kept: auto-search, TorrServer, bookmarks and timecodes are answered here, the film is
// media/clip.mp4 (two minutes of colour bars), and nothing but GET leaves for the site.
import { readFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(process.env.PLAYWRIGHT ? join(process.env.PLAYWRIGHT, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const [address = 'http://127.0.0.1:9118/', only = 'phone,pc,tv'] = process.argv.slice(2);
const seed = +(process.env.SEED || Math.floor(Math.random() * 1e6));
const rounds = +(process.env.ROUNDS || 2);
const shots = process.env.SHOTS || '';
const shotDir = shots || mkdtempSync(join(tmpdir(), 'movixio-'));
if (shots) mkdirSync(shots, { recursive: true });
const listed = process.env.TITLES ? JSON.parse(readFileSync(process.env.TITLES, 'utf8')) : [];
const clip = readFileSync(join(here, 'media', 'clip.mp4'));

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const TABLET = 'Mozilla/5.0 (Linux; Android 15; SM-X716B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const TV = 'Mozilla/5.0 (Linux; Android 12; TV Box Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const finger = { isMobile: true, hasTouch: true };
const LOOKS = {
  phone: { viewport: { width: 390, height: 844 }, userAgent: ANDROID, deviceScaleFactor: 2, ...finger, small: 10 },
  side: { viewport: { width: 844, height: 390 }, userAgent: ANDROID, deviceScaleFactor: 2, ...finger, small: 10 },
  tablet: { viewport: { width: 800, height: 1280 }, userAgent: TABLET, ...finger, small: 11 },
  tabside: { viewport: { width: 1280, height: 800 }, userAgent: TABLET, ...finger, small: 11 },
  ipad: { viewport: { width: 820, height: 1180 }, userAgent: IPAD, ...finger, small: 11 },
  pc: { viewport: { width: 1440, height: 900 }, small: 10 },
  tv: { viewport: { width: 1920, height: 1080 }, userAgent: TV, small: 16 }
};

/** A small generator with a seed: a run can be repeated. */
function dice(n) {
  let s = n >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ what is wrong on the screen

function lookOver(small) {
  const W = innerWidth, H = innerHeight, out = [];
  const say = (what, el, text, more) => out.push(what + ': .' + String((el.className && el.className.baseVal === undefined ? el.className : el.tagName) || el.tagName).trim().split(/\s+/).slice(0, 2).join('.') +
    (text ? ' «' + text.trim().replace(/\s+/g, ' ').slice(0, 40) + '»' : '') + (more ? ' ' + more : ''));
  if (document.scrollingElement.scrollWidth > W + 1) out.push('the page is wider than the window: ' + document.scrollingElement.scrollWidth);
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W) return false;
    for (let x = el; x && x !== document.documentElement; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.05) return false;
    }
    return true;
  };
  // seen at this point: nothing lies over it (a point outside the window says nothing)
  const at = (el, x, y) => {
    if (x < 1 || y < 1 || x > W - 1 || y > H - 1) return null;
    const a = document.elementFromPoint(x, y);
    return !!a && (el.contains(a) || a.contains(el));
  };
  const slides = (el) => { // it may go off the side: a row slides there
    for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (/auto|scroll/.test(s.overflowX) || /scroll--horizontal|scroll__body|mxu-hero|mxd-chips|__track|mvx-/.test(String(x.className))) return true;
    }
    return false;
  };
  /** The lines of a text as one sees them: cut by the element itself and by everything it lies in. */
  const lines = (el, node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    let l = 0, t = 0, r = W, b = H;
    for (let x = el; x && x !== document.body; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = x.getBoundingClientRect();
      l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); b = Math.min(b, q.bottom);
    }
    return [...range.getClientRects()].map((q) => ({ l: Math.max(l, q.left), t: Math.max(t, q.top + q.height * 0.14), r: Math.min(r, q.right), b: Math.min(b, q.bottom - q.height * 0.14) })).filter((q) => q.r - q.l > 2 && q.b - q.t > 2);
  };
  // the computer's bar over a page that has moved up and the phone's tabs are glass: what passes under is a blur, not words
  const glass = [...document.querySelectorAll('.mvx-top.is-solid, .navigation-bar, .navigation-bar__body, .mxu-phone.mxu-scrolled .head')].filter(shown).map((el) => ({ el, r: el.getBoundingClientRect() }));
  const blurred = (el, q) => glass.some((g) => !g.el.contains(el) && (q.t + q.b) / 2 > g.r.top && (q.t + q.b) / 2 < g.r.bottom && q.l < g.r.right && q.r > g.r.left);
  const texts = [];
  document.querySelectorAll('body *').forEach((el) => {
    if (/^(SCRIPT|STYLE|OPTION)$/i.test(el.tagName) || el.ownerSVGElement || !el.childNodes.length) return; // a word in an icon is the icon
    const own = [...el.childNodes].filter((c) => c.nodeType === 3 && c.nodeValue.trim());
    if (!own.length || !shown(el)) return;
    const s = getComputedStyle(el);
    const t = own.map((c) => c.nodeValue).join(' ');
    const range = document.createRange();
    range.selectNodeContents(own[0]);
    const r = range.getBoundingClientRect();
    if (r.width < 2) return;
    const seen = at(el, r.left + Math.min(r.width, W - r.left) / 2, r.top + r.height / 2);
    if (seen === false) return; // under a window, a bar: not on the screen now
    if (/undefined|NaN|\[object |\bnull\b|\{[a-z_]+\}|#\{/.test(t)) say('odd words', el, t);
    if ((r.right > W + 2 || r.left < -2) && !slides(el)) say('off the edge', el, t, Math.round(r.left) + '…' + Math.round(r.right));
    const clamp = s.webkitLineClamp && s.webkitLineClamp !== 'none';
    if (s.overflowX !== 'visible' && s.display !== 'inline' && s.textOverflow !== 'ellipsis' && !clamp && !/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2) {
      say('cut', el, t, el.scrollWidth + ' > ' + el.clientWidth);
    }
    const px = parseFloat(s.fontSize);
    if (px > 0 && px < small) say('tiny', el, t, s.fontSize);
    if (seen && +s.opacity > 0.5) lines(el, own[0]).filter((q) => !blurred(el, q)).forEach((r) => texts.push({ el, t, r }));
  });
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (/mxu-cut__more/.test(a.el.className + ' ' + b.el.className)) continue; // «Ещё»: the line fades out under it
      const w = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l), h = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
      if (w < 3 || h < 3) continue;
      const least = Math.min((a.r.r - a.r.l) * (a.r.b - a.r.t), (b.r.r - b.r.l) * (b.r.b - b.r.t));
      if (w * h > least * 0.3) say('words on words', a.el, a.t, 'and «' + b.t.trim().slice(0, 30) + '»');
    }
  }
  document.querySelectorAll('.activity--active img').forEach((im) => {
    if (!shown(im) || !im.getAttribute('src')) return;
    const r = im.getBoundingClientRect();
    if (r.left > W - 20 || r.top > H - 20 || r.width < 24) return;
    if (!im.complete || !im.naturalWidth) say('a picture has not come', im, '', String(im.src).slice(-60));
    else if (/img_load|img_broken/.test(im.src)) { // a title without a poster and an episode without a still have a stand-in rightly
      const card = im.closest('.card');
      if (card && card.card_data && card.card_data.poster_path) say('a stand-in for a picture', im, '', im.src.split('/').pop());
    }
  });
  const busy = document.querySelector('.activity--active.activity--load');
  if (busy) out.push('the page is still loading');
  else if (document.querySelector('.activity--active .activity__loader .mxb')) out.push('plates left on a finished page');
  return [...new Set(out)];
}

// ------------------------------------------------------------------ one visit

async function visit(browser, name) {
  const { small, ...device } = LOOKS[name];
  const roll = dice(seed * 31 + name.length * 7919 + name.charCodeAt(0));
  const pick = (list) => list[Math.floor(roll() * list.length)];
  const wrong = [];
  const log = [];
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', serviceWorkers: 'block', ...device });
  const json = (o) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  const HASH = 'd'.repeat(40);
  let asked = { s: 0, e: 0 };
  await ctx.route((u) => u.protocol.startsWith('http'), async (r) => {
    const q = r.request();
    const u = new URL(q.url());
    const path = u.pathname;
    if (/^\/autosearch\//.test(path)) {
      if (/prepare$/.test(path)) asked = { s: +u.searchParams.get('s') || 0, e: +u.searchParams.get('e') || 0 };
      return r.fulfill(json({ state: 'ready', key: 'test', ladder_done: true, ladder: [], pick: { hash: HASH, magnet: 'magnet:?xt=urn:btih:' + HASH, title: 'Тест 1080p', label: '1080p', tier: '1080', voice: 'rus', size: 61006, seeders: 12, tracker: 'test', file: { id: 1, s: asked.s, e: asked.e } } }));
    }
    if (/^\/ts\//.test(path)) {
      if (/\/cache$/.test(path)) return r.fulfill(json({ Capacity: 67108864, Filled: 67108864, Pieces: {}, Readers: [], Torrent: {} }));
      if (/\/stream\//.test(path) && u.searchParams.has('stat')) return r.fulfill(json({ stat: 3, preloaded_bytes: 67108864, preload_size: 67108864, download_speed: 2500000, active_peers: 5, total_peers: 9, connected_seeders: 4 }));
      if (/\/stream\//.test(path)) {
        const m = /bytes=(\d+)-(\d*)/.exec(q.headers().range || '');
        const a = m ? +m[1] : 0, z = m && m[2] ? Math.min(+m[2], clip.length - 1) : clip.length - 1;
        return r.fulfill({ status: m ? 206 : 200, contentType: 'video/mp4', headers: { 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', ...(m ? { 'content-range': 'bytes ' + a + '-' + z + '/' + clip.length } : {}) }, body: clip.subarray(a, z + 1) });
      }
      if (/\/settings$/.test(path)) return r.fulfill(json({ CacheSize: 67108864 }));
      if (/\/gst\//.test(path)) return r.fulfill({ status: 404, body: '' });
      const two = (n) => ('0' + n).slice(-2);
      const file = asked.e ? 'Test.S' + two(asked.s) + 'E' + two(asked.e) + '.1080p.mp4' : 'Test.1080p.mp4';
      const want = q.postData() || '';
      return r.fulfill(json(/"list"/.test(want) ? [] : { hash: HASH, title: 'Тест', stat: 3, stat_string: 'Torrent working', file_stats: [{ id: 1, path: file, length: clip.length }] }));
    }
    if (/^\/(bookmark|timecode|storage)\//.test(path) && !/\.js$|\/js\//.test(path)) return r.fulfill(json(/\/(list|all)$/.test(path) ? {} : { success: true }));
    if (/^\/(gst|abr|lite|proxy)\b/.test(path) && !/\.js$|\/js\//.test(path)) return r.fulfill(json({}));
    if (/^\/introdb\//.test(path)) return r.fulfill(json({})); // «Пропустить» takes the remote's keys: another test's matter
    if (!/^(GET|HEAD|OPTIONS)$/.test(q.method())) return r.fulfill(json({ success: true }));
    return r.continue();
  });
  // Playwright's finger is one, a tablet's screen feels five: an iPad is told from a Mac by them
  if (device.hasTouch) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { configurable: true, get: () => 5 }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
  page.on('console', (m) => { if (/\[movixio|\[mx|movixio-ui\]/.test(m.text()) && /warn|error/.test(m.type())) errors.push(m.text().slice(0, 200)); });
  const cdp = await ctx.newCDPSession(page);
  const wait = (ms) => page.waitForTimeout(ms);
  const size = device.viewport;
  const touch = !!device.hasTouch;
  const keys = name === 'tv';
  let step = 0;

  /** The screen after a step: looked over once it has had the time to come (pictures: up to five seconds). */
  const look = async (what, patience = 5000) => {
    const end = Date.now() + patience;
    let found = [];
    do {
      await wait(350);
      found = await page.evaluate(lookOver, small).catch((e) => ['the page does not answer: ' + String(e).slice(0, 80)]);
    } while (found.length && Date.now() < end);
    step++;
    const file = join(shotDir, name + '-' + String(step).padStart(2, '0') + '-' + what.replace(/[^\p{L}\d]+/gu, '-').slice(0, 40) + '.jpg');
    if (shots || found.length) await page.screenshot({ path: file, type: 'jpeg', quality: 72 }).catch(() => {});
    found.forEach((f) => wrong.push(what + ': ' + f + (shots ? '' : '  → ' + file)));
  };
  const must = (what, ok, more = '') => { if (!ok) wrong.push(what + (more ? ': ' + more : '')); return ok; };
  const until = (fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms, polling: 150 }).then(() => true, () => false);

  /** A press as this device makes it: a finger, a mouse, OK of the remote on the element in focus. */
  const press = async (find, arg) => {
    // a mouse reaches what is under the screen's end with the wheel (a computer's look scrolls by itself)
    if (!touch && !keys) for (let i = 0; i < 14; i++) {
      const y = await page.evaluate(([src, arg]) => { const el = (0, eval)('(' + src + ')')(arg); return el ? el.getBoundingClientRect().top + Math.min(el.offsetHeight / 2, 90) : 0; }, [String(find), arg]);
      if (y >= 70 && y <= size.height - 40 || !y) break;
      await page.mouse.move(size.width / 2, size.height / 2);
      await page.mouse.wheel(0, y < 70 ? -300 : 300);
      await wait(420);
    }
    // and a card past the row's right end with a swipe along the row (a touchpad's)
    if (!touch && !keys) for (let i = 0; i < 12; i++) {
      const q = await page.evaluate(([src, arg]) => { const el = (0, eval)('(' + src + ')')(arg); const r = el && el.getBoundingClientRect(); return r ? { y: r.top + Math.min(r.height / 2, 90), out: r.right > innerWidth - 4 } : null; }, [String(find), arg]);
      if (!q || !q.out) break;
      await page.mouse.move(size.width / 2, q.y);
      await page.mouse.wheel(400, 0);
      await wait(420);
    }
    const box = await page.evaluate(([src, arg]) => {
      const el = (0, eval)('(' + src + ')')(arg);
      if (!el) return null;
      let r = el.getBoundingClientRect();
      const px = r.left + r.width / 2, py = r.top + Math.min(r.height / 2, 90);
      if (px < 4 || py < 4 || px > innerWidth - 4 || py > innerHeight - 4) {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        r = el.getBoundingClientRect();
      }
      const x = Math.max(4, Math.min(innerWidth - 4, r.left + r.width / 2)), y = Math.max(4, Math.min(innerHeight - 4, r.top + Math.min(r.height / 2, 90)));
      const over = document.elementFromPoint(x, y);
      return { x, y, over: over && !(el.contains(over) || over.contains(el)) ? String(over.className || over.tagName).slice(0, 60) : '' };
    }, [String(find), arg]);
    if (!box) return false;
    if (keys) {
      await page.evaluate(([src, arg]) => {
        const el = (0, eval)('(' + src + ')')(arg);
        Lampa.Controller.collectionFocus(el, el.closest('.scroll, .full-start-new, .search__results') || document.body);
        Lampa.Utils.trigger(el, 'hover:focus');
      }, [String(find), arg]);
      await wait(250);
      await page.keyboard.press('Enter');
      return true;
    }
    if (box.over) wrong.push('a button lies under something: ' + box.over);
    await wait(120);
    if (touch) await page.touchscreen.tap(box.x, box.y);
    else await page.mouse.click(box.x, box.y);
    return true;
  };

  /** The remote's way to a card of the main page: down to its row, right to the card, OK. */
  const walkTo = async (id) => {
    const on = () => page.evaluate((id) => {
      const mine = (c) => c.card_data && c.card_data.id === id;
      const st = window.MxRows && MxRows.stage(); // a TV shows copies, and Lampa is told where the remote is only at rest (tvrows.js)
      const here = st && st.rows[st.at];
      const f = here && document.querySelector('.mxu-stage .focus') ? here.cards[here.i].real : document.querySelector('.activity--active .focus');
      const row = f && f.closest('.items-line');
      return { it: !!f && !!mine(f), row: !!row && !row.classList.contains('mxw-line') && [...row.querySelectorAll('.card')].some(mine) };
    }, id);
    for (let i = 0; i < 14 && !(await on()).row; i++) { await page.keyboard.press('ArrowDown'); await wait(350); }
    for (let i = 0; i < 24 && !(await on()).it; i++) { await page.keyboard.press(i < 8 ? 'ArrowLeft' : 'ArrowRight'); await wait(130); if (i < 8 && (await page.evaluate(() => !!document.querySelector('.menu .focus')))) { await page.keyboard.press('ArrowRight'); await wait(300); i = 7; } }
    if (!must('the remote gets to the card', (await on()).it)) return false;
    await page.keyboard.press('Enter');
    return true;
  };

  /** Down the page by most of a screen. */
  const down = async () => {
    if (keys) return page.keyboard.press('ArrowDown');
    if (!touch) { await page.mouse.move(size.width / 2, size.height / 2); return page.mouse.wheel(0, 600); }
    const x = size.width / 2, y = size.height * 0.78, dy = size.height * 0.55;
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x, y }]);
    for (let i = 1; i <= 12; i++) { await send('touchMove', [{ x, y: y - (dy * i) / 12 }]); await wait(14); }
    await wait(140);
    await send('touchMove', [{ x, y: y - dy }]);
    await send('touchEnd', []);
  };
  const up = async () => {
    if (keys) for (let i = 0; i < 14; i++) { await page.keyboard.press('ArrowUp'); await wait(90); if (await page.evaluate(() => !!document.querySelector('.activity--active .full-start-new__buttons .focus'))) break; }
    else if (!touch) await page.mouse.wheel(0, -9000);
    else await page.evaluate(() => { const s = document.querySelector('.activity--active .scroll'); if (s) s.scrollTop = 0; });
    await wait(700);
  };
  const back = async () => {
    if (keys || !touch) await page.keyboard.press('Escape');
    else await page.evaluate(() => history.back());
    await wait(700);
  };

  try {
    const began = Date.now();
    await page.goto(address, { waitUntil: 'domcontentloaded' });
    // the first visit of a TV starts with the choice of a language; the remote stands on the browser's own
    if (keys) {
      if (must('a TV asks for the language', await until(() => { const f = document.querySelector('.lang .selector.focus'); return f && f.dataset.code === 'ru'; }, null, 30000))) {
        await wait(700);
        await look('the languages');
        await page.keyboard.press('Enter');
      }
    }
    const drawn = () => until(() => window.Lampa && window.appready && !document.querySelector('.mx-cover') && !document.querySelector('.activity--active.activity--load') && document.querySelectorAll('.activity--active .items-line').length > 1, null, 60000);
    if (!must('the main page opens', await drawn())) throw new Error('no main page');
    log.push('main page ' + ((Date.now() - began) / 1000).toFixed(1) + ' s');
    await wait(1500);
    await look('the main page');

    for (let round = 1; round <= rounds; round++) {
      // which title, and how the viewer comes to it
      // («Продолжить просмотр» is not among them: its card goes on with the film at once; nor is a row the look has
      // hidden, the one the computer's big picture is made of)
      const cards = await page.evaluate(() => [...document.querySelectorAll('.activity--active .items-line')].filter((l) => !/Продолжить/.test((l.querySelector('.items-line__title') || {}).textContent || '')).slice(0, 6).map((l) => [...l.querySelectorAll('.card')].slice(0, 5).filter((c) => c.offsetWidth && c.card_data && c.card_data.id && (c.card_data.release_date || c.card_data.first_air_date)).map((c) => ({ id: c.card_data.id, name: c.card_data.title || c.card_data.name, tv: !!(c.card_data.name || c.card_data.first_air_date) }))).filter((l) => l.length));
      let way = pick(listed.length ? ['card', 'list', 'search'] : ['card', 'search']);
      const known = listed.length ? pick(listed) : null;
      const card = pick(pick(cards));
      const title = way === 'card' || !known ? card : { id: known.card.id, name: known.card.title || known.card.name, tv: known.method === 'tv', known };
      log.push(way + ' «' + title.name + '» ' + (title.tv ? 'tv' : 'movie') + ' ' + title.id);
      const from = Date.now();
      if (way === 'card' && keys) await walkTo(title.id);
      else if (way === 'card') await press((id) => [...document.querySelectorAll('.activity--active .items-line')].filter((l) => !/Продолжить/.test((l.querySelector('.items-line__title') || {}).textContent || '')).map((l) => [...l.querySelectorAll('.card')].find((c) => c.card_data && c.card_data.id === id && c.offsetWidth)).find(Boolean), title.id);
      else if (way === 'list') await page.evaluate((k) => Lampa.Activity.push({ url: '', component: 'full', id: k.card.id, method: k.method, card: k.card, source: 'tmdb' }), title.known);
      else {
        await page.evaluate((q) => Lampa.Search.open({ input: q }), title.name);
        const there = await until((id) => [...document.querySelectorAll('.search .card')].some((c) => c.card_data && c.card_data.id === id && c.offsetWidth), title.id, 20000);
        if (!must('the search finds «' + title.name + '»', there)) { await back(); await back(); continue; }
        await look('the search');
        if (keys) { // the remote's way: right from the keyboard, down from the sources' line, then to its row and along it
          const on = () => page.evaluate((id) => {
            const f = document.querySelector('.search .focus');
            const it = [...document.querySelectorAll('.search .card')].find((c) => c.card_data && c.card_data.id === id && c.offsetWidth);
            if (!f || !it) return '';
            if (f === it) return 'it';
            if (!f.classList.contains('card')) return f.closest('.search__sources') ? 'ArrowDown' : 'ArrowRight';
            const a = f.closest('.items-line'), z = it.closest('.items-line');
            if (a !== z) return a.compareDocumentPosition(z) & 4 ? 'ArrowDown' : 'ArrowUp';
            return f.compareDocumentPosition(it) & 4 ? 'ArrowRight' : 'ArrowLeft';
          }, title.id);
          let key = await on();
          for (let i = 0; i < 60 && key !== 'it'; i++) { await page.keyboard.press(key || 'ArrowRight'); await wait(/Down|Up/.test(key) ? 350 : 130); key = await on(); }
          must('the remote gets to «' + title.name + '» in the search', key === 'it');
          await page.keyboard.press('Enter');
        } else await press((id) => [...document.querySelectorAll('.search .card')].find((c) => c.card_data && c.card_data.id === id && c.offsetWidth), title.id);
      }
      const open = await until((id) => { const a = Lampa.Activity.active(); return a && a.component === 'full' && +a.id === +id && a.activity && !a.activity.render(true).classList.contains('activity--load') && a.activity.render(true).querySelector('.full-start-new__title'); }, title.id, 25000);
      if (!must('«' + title.name + '» opens', open, 'by ' + way)) { await look('it did not open', 500); break; }
      log.push('  its page ' + ((Date.now() - from) / 1000).toFixed(1) + ' s');
      const said = await page.evaluate(() => document.querySelector('.activity--active .full-start-new__title').textContent.trim());
      must('its name is on it', said.toLowerCase().replace(/[^\p{L}\d]/gu, '').includes(title.name.toLowerCase().replace(/[^\p{L}\d]/gu, '').slice(0, 12)), said);
      await wait(900);
      await look('the title ' + title.name);
      for (let i = 1; i <= (keys ? 4 : 5); i++) { await down(); await wait(500); await look('down the title ' + i + ' ' + title.name); }
      await up();

      // «Смотреть»
      const pressed = await press(() => [...document.querySelectorAll('.activity--active .full-start-new__buttons .button--play, .activity--active .full-start-new__buttons .button--mx-resume')].find((b) => b.offsetWidth));
      if (must('«Смотреть» or «Продолжить» is there', pressed)) {
        const at = Date.now();
        const plays = await until(() => window.Lampa && Lampa.Player.opened() && [...document.querySelectorAll('video')].some((v) => v.currentTime > 0.3), null, 20000);
        if (must('the film starts', plays, 'after ' + Math.round((Date.now() - at) / 1000) + ' s')) {
          log.push('  plays in ' + ((Date.now() - at) / 1000).toFixed(1) + ' s');
          if (!touch) await page.mouse.move(size.width / 2, size.height / 2 + 20);
          else await page.touchscreen.tap(size.width / 2, size.height * 0.4);
          await look('the player', 2500);
          const was = await page.evaluate(() => Math.max(...[...document.querySelectorAll('video')].map((v) => v.currentTime)));
          if (touch) await page.evaluate(() => { const v = [...document.querySelectorAll('video')].find((x) => x.currentTime > 0); Lampa.PlayerVideo && Lampa.PlayerVideo.to ? Lampa.PlayerVideo.to(v.currentTime + 60) : (v.currentTime += 60); });
          else for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await wait(250); }
          const went = await until((t) => [...document.querySelectorAll('video')].some((v) => v.currentTime > t + 6 && !v.seeking), was, 9000);
          must('the film goes on from another place', went, 'from ' + was.toFixed(1));
          for (let i = 0; i < 4 && (await page.evaluate(() => Lampa.Player.opened())); i++) await back();
          must('back closes the player', !(await page.evaluate(() => Lampa.Player.opened())));
        }
        await wait(900);
        const st = await page.evaluate(() => ({ c: Lampa.Activity.active().component, modal: !!document.querySelector('.modal'), ctrl: (Lampa.Controller.enabled() || {}).name }));
        must('after the film: the title\'s page, nothing over it', st.c === 'full' && !st.modal, JSON.stringify(st));
        await look('the title after the film');
      } else await look('no button', 500);
      for (let i = 0; i < 4 && (await page.evaluate(() => Lampa.Activity.active().component)) !== 'main'; i++) await back();
      must('back to the main page', await drawn());
      if (way === 'search') await page.evaluate(() => { if (document.body.classList.contains('search--open')) Lampa.Search.close(); });
      await wait(900);
      await look('the main page again ' + round);
    }
  } catch (e) {
    wrong.push('the visit broke off: ' + String(e.message || e).split('\n')[0]);
    await page.screenshot({ path: join(shotDir, name + '-broke-off.jpg'), type: 'jpeg', quality: 72 }).catch(() => {});
  }
  [...new Set(errors)].forEach((e) => wrong.push('an error on the page: ' + e));
  await ctx.close().catch(() => {});
  return { name, log, wrong: [...new Set(wrong)], steps: step };
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean).map((a) => a.replace(/@/g, ' '))] });
const looks = only.split(',').filter((l) => LOOKS[l]);
const t0 = Date.now();
const done = await Promise.all(looks.map((l) => visit(browser, l)));
let bad = 0;
for (const v of done) {
  bad += v.wrong.length;
  console.log('\n' + v.name + ': ' + (v.wrong.length ? v.wrong.length + ' to look at' : 'all right') + ', ' + v.steps + ' screens\n  ' + v.log.join('\n  '));
  v.wrong.forEach((w) => console.log('  ✗ ' + w));
}
console.log('\nseed ' + seed + ', ' + Math.round((Date.now() - t0) / 1000) + ' s, pictures: ' + shotDir);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(bad ? 1 : 0);
