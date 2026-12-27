// The way in: a first visit, a slow or a broken network, a site or a viewer without the look. The local files (a copy
// of Lampa after apply.mjs, Modules/LampaWeb/plugins/lampainit.js, tools/movixio-ui/dist) over the live site; nothing plays.
//   PLAYWRIGHT=<…/node_modules/playwright> node test/boot.mjs <lampa-main after apply.mjs> [name] [--shots=<dir>]
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { chromium } = createRequire(join(process.env.PLAYWRIGHT || '.', 'package.json'))('playwright');
const [site, only] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const ORIGIN = 'https://movixio.ru';
const LOOK = '/lampa-main/plugins/movixio-ui.js';
const text = (...p) => readFileSync(join(...p), 'utf8');

// lampainit.js as the server gives it out (Controllers/ApiController.cs), with the site's own list of plugins
const live = await (await fetch(ORIGIN + '/lampainit.js')).text();
const offered = JSON.parse(live.match(/(?:var plugins_add|var offered) = (\[.*?\]);/)[1]);
const init = (list = offered) => Object.entries({
  initiale: JSON.stringify(list), 'lampainit-invc': text(root, 'Modules/LampaWeb/plugins/lampainit-invc.js'), pirate_store: '', deny: '',
  country: 'RU', localhost: ORIGIN, jachost: 'movixio.ru', full_btn_priority_hash: '1', btn_priority_forced: 'true', token: '',
}).reduce((s, [k, v]) => s.replaceAll('{' + k + '}', v), text(root, 'Modules/LampaWeb/plugins/lampainit.js').replace("'{blocked_titles}'", 'null'));

const js = 'application/javascript; charset=utf-8';
const FILES = {
  '/': ['text/html; charset=utf-8', text(site, 'index.html').replace('<head>', '<head><base href="/lampa-main/" />')],
  '/lampa-main/app.min.js': [js, text(site, 'app.min.js')],
  '/lampa-main/css/app.css': ['text/css; charset=utf-8', text(site, 'css/app.css')],
  '/lampainit.js': [js, init()],
  [LOOK]: [js, text(root, 'tools/movixio-ui/dist/movixio-ui.js')],
  '/lampa-main/plugins/movixio-ui/desk.js': [js, text(root, 'tools/movixio-ui/dist/movixio-ui/desk.js')],
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const IPHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
const TV = { viewport: { width: 1280, height: 720 }, userAgent: 'Mozilla/5.0 (Linux; Android 12; box Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' };
const PC = { viewport: { width: 1440, height: 900 } };

const browser = await chromium.launch({ channel: 'chrome', headless: true });

/** answer(path, n): null = the local file, 'fail' = the connection breaks, a string = this body; n counts the asks. */
async function open(o = {}) {
  const ctx = await browser.newContext({ ...(o.device || PC), serviceWorkers: 'block' });
  const asked = {};
  await ctx.route((u) => u.origin === ORIGIN && !!FILES[u.pathname], async (rt) => {
    const path = new URL(rt.request().url()).pathname;
    asked[path] = (asked[path] || 0) + 1;
    const a = o.answer ? await o.answer(path, asked[path]) : null;
    if (a === 'fail') return rt.abort('failed');
    await rt.fulfill({ contentType: FILES[path][0], body: a || FILES[path][1], headers: { 'cache-control': 'no-store' } }).catch(() => {});
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  await p.addInitScript(({ keep }) => {
    if (keep && !localStorage.getItem('language')) for (const k in keep) localStorage.setItem(k, keep[k]);
    // what a viewer could see: the page without the cover, and whose look it had
    window.__seen = {};
    (function tick() {
      const b = document.body;
      if (b && document.getElementById('app') && !document.querySelector('.mx-cover') && document.querySelector('.head')) window.__seen[b.classList.contains('mxu') ? 'ours' : 'lampa'] = 1;
      if (document.querySelector('.lang')) window.__seen.lang = 1;
      if (document.querySelector('.noty--visible') && !document.querySelector('.mx-cover')) window.__seen['noty: ' + document.querySelector('.noty').innerText.slice(0, 60)] = 1;
      requestAnimationFrame(tick);
    })();
  }, { keep: o.keep || null });
  await p.goto(ORIGIN + (o.url || '/'), { waitUntil: 'commit' });
  const t = {
    ctx, p, asked, errors,
    until: (fn, ms = 40000) => p.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false),
    opened: (ms) => t.until(() => window.MxBoot && !document.querySelector('.mx-cover'), ms),
    seen: () => p.evaluate(() => Object.keys(window.__seen).sort().join()),
    // Lampa's menu items without a handler: a press on them does nothing
    dead: () => p.evaluate(() => [...document.querySelectorAll('.menu .menu__item')].filter((m) => !(window.$._data(m, 'events') || {})['hover:enter']).map((m) => m.textContent.trim())),
    look: () => p.evaluate(() => (document.body.classList.contains('mxu') ? 'ours' : 'lampa')),
    list: () => p.evaluate(() => JSON.parse(localStorage.getItem('plugins') || '[]')),
    say: () => p.evaluate(() => { const s = document.querySelector('.mx-say.is-on'); return s ? s.innerText.trim() : ''; }),
    shot: (n) => (shots ? p.screenshot({ path: join(shots, n + '.png') }) : null),
  };
  return t;
}

const tests = {
  async 'первый вход, компьютер'(ok) {
    const t = await open();
    ok('открылось', await t.opened());
    ok('видно только наше', (await t.seen()) === 'ours', await t.seen());
    const list = await t.list();
    // sync.js brings bookmark.js and timecode.js itself
    const missing = offered.filter((o) => !/\/(bookmark|timecode)\.js/.test(o.url) && !list.some((p) => p.url === o.url));
    ok('дополнения на месте', !missing.length, missing);
    ok('каждое загружено один раз', await t.p.evaluate((urls) => urls.every((u) => [...document.scripts].filter((s) => s.src.split('?')[0] === u).length === 1), offered.map((o) => o.url)));
    ok('настройки нового зрителя', await t.p.evaluate(() => localStorage.language === 'ru' && localStorage.source === 'cub' && localStorage.lampac_initiale === 'true' && localStorage.player === 'inner' && /^w(300|500)$/.test(localStorage.poster_size)),
      await t.p.evaluate(() => ['language', 'source', 'lampac_initiale', 'player', 'poster_size'].map((k) => k + '=' + localStorage[k]).join()));
    ok('без ошибок', !t.errors.length, t.errors);
    ok('пункты меню отвечают', !(await t.dead()).length, await t.dead());
    await t.p.reload({ waitUntil: 'commit' });
    ok('второй вход открылся', (await t.until(() => window.MxBoot && window.appready && !document.querySelector('.mx-cover'))) && (await t.seen()) === 'ours', await t.seen());
    ok('список не вырос', (await t.list()).length === list.length);
    ok('пункты меню отвечают и теперь', !(await t.dead()).length, await t.dead());
    return t;
  },
  async 'первый вход, телефон'(ok) {
    const t = await open({ device: IPHONE });
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    ok('пункты меню отвечают', !(await t.dead()).length, await t.dead());
    return t;
  },
  async 'первый вход, телевизор: пульт под заставкой'(ok) {
    const t = await open({ device: TV, keep: { language: 'ru' } }); // a TV without one is asked for it first
    await t.until(() => window.appready);
    const under = await t.p.evaluate(() => !!document.querySelector('.mx-cover'));
    for (let i = 0; i < 4; i++) await t.p.keyboard.press('ArrowLeft');
    await t.p.keyboard.press('Enter');
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    ok('пункты меню отвечают', !(await t.dead()).length, await t.dead());
    ok('Лампа нажатий не слышала', under && await t.p.evaluate(() => !document.body.classList.contains('menu--open') && !document.body.classList.contains('settings--open') && Lampa.Activity.active().component === 'main'));
    return t;
  },
  async 'ссылка на фильм'(ok) {
    const t = await open({ device: IPHONE, url: '/?card=603&media=movie' });
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    ok('открыт фильм', await t.p.evaluate(() => !!document.querySelector('.activity--active .full-start-new')));
    return t;
  },
  async 'ушёл с выбора языка, вернулся'(ok) {
    const t = await open({ keep: { lampac_unic_id: 'abcd1234' } });
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    return t;
  },
  async 'постоянный зритель со своим списком'(ok) {
    const own = { url: 'https://example.com/mine.js', status: 0, name: 'Моё', author: '@me' };
    const moved = { url: 'https://old.example.org/online.js', status: 1, name: 'Онлайн', author: 'lampac' };
    const t = await open({ keep: { language: 'ru', lampac_initiale: 'true', source: 'tmdb', plugins: JSON.stringify([own, moved, offered[0], ORIGIN + '/lampa-main/plugins/modification.js?mine']) }, answer: () => null });
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    const list = await t.list();
    ok('своё осталось и осталось выключенным', list.some((p) => p.url === own.url && p.status === 0) && list.some((p) => /\?mine$/.test(p.url)));
    ok('наше со старого адреса заменено', !list.some((p) => p.url === moved.url) && list.some((p) => p.url === ORIGIN + '/online.js'));
    ok('настройки не тронуты', await t.p.evaluate(() => localStorage.source === 'tmdb'));
    return t;
  },
  async 'оформление загрузилось с третьего раза'(ok) {
    const t = await open({ answer: (path, n) => (path === LOOK && n < 3 ? 'fail' : null) });
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    return t;
  },
  async 'оформление не загружается совсем'(ok) {
    let broken = true;
    const t = await open({ device: TV, keep: { language: 'ru' }, answer: (path) => (path === LOOK && broken ? 'fail' : null) });
    ok('сказано по-русски', await t.until(() => document.querySelector('.mx-say.is-stop')) && /Не получилось загрузить Movixio/.test(await t.say()));
    ok('Лампу не видно', (await t.seen()) === '');
    ok('одна кнопка', await t.p.evaluate(() => [...document.querySelectorAll('.mx-say button')].filter((b) => b.offsetWidth).length === 1));
    await t.shot('stop');
    await t.p.keyboard.press('Enter');
    await wait(1500);
    ok('пульт: ещё одна попытка', await t.until(() => document.querySelector('.mx-say.is-twice')));
    await wait(500);
    await t.shot('stop-twice');
    ok('теперь две кнопки', await t.p.evaluate(() => [...document.querySelectorAll('.mx-say button')].filter((b) => b.offsetWidth).length === 2));
    await t.p.keyboard.press('ArrowRight');
    await t.p.keyboard.press('Enter');
    ok('открылось без оформления', (await t.opened(3000)) && (await t.look()) === 'lampa');
    broken = false;
    await t.p.reload({ waitUntil: 'commit' });
    ok('сеть вернулась: наше', (await t.until(() => window.MxBoot && window.appready && !document.querySelector('.mx-cover'))) && (await t.seen()) === 'ours', await t.seen());
    return t;
  },
  async 'не загрузился код Лампы'(ok) {
    const t = await open({ answer: (path) => (path === '/lampa-main/app.min.js' ? 'fail' : null) });
    ok('наш экран с кнопкой', await t.until(() => document.querySelector('.mx-say.is-stop')) && (await t.seen()) === '');
    return t;
  },
  async 'lampainit.js со второго раза'(ok) {
    const t = await open({ answer: (path, n) => (path === '/lampainit.js' && n === 1 ? 'fail' : null) });
    ok('видно только наше', (await t.opened()) && (await t.seen()) === 'ours', await t.seen());
    return t;
  },
  async 'lampainit.js не загружается совсем'(ok) {
    const t = await open({ answer: (path) => (path === '/lampainit.js' ? 'fail' : null) });
    ok('наш экран с кнопкой', await t.until(() => document.querySelector('.mx-say.is-stop')) && (await t.seen()) === '', await t.seen());
    ok('Лампа не запускалась', await t.p.evaluate(() => !window.Lampa));
    ok('четыре попытки', t.asked['/lampainit.js'] === 4, t.asked['/lampainit.js']);
    return t;
  },
  async 'lampainit.js пришёл после запуска Лампы'(ok) {
    const page = FILES['/'][1].replace('<script src="/lampainit.js"></script>', '').replace('</body>', '<script>setTimeout(function(){var s=document.createElement("script");s.src="/lampainit.js";document.body.appendChild(s)},6000)</script></body>');
    const t = await open({ keep: { language: 'ru' }, answer: (path) => (path === '/' ? page : null) });
    ok('дополнения догружены', await t.until(() => document.body.classList.contains('mxu') && !document.querySelector('.mx-cover')) && (await t.seen()) === 'ours', await t.seen());
    ok('каждое один раз', await t.p.evaluate((urls) => urls.every((u) => [...document.scripts].filter((s) => s.src.split('?')[0] === u).length === 1), offered.map((o) => o.url)));
    return t;
  },
  async 'оформление упало на этом устройстве'(ok) {
    const t = await open({ answer: (path) => (path === LOOK ? 'window.__movixio_ui="x";throw new Error("broken")' : null) });
    ok('Лампа открылась', (await t.opened()) && (await t.look()) === 'lampa');
    return t;
  },
  async 'старый файл оформления из кэша браузера'(ok) {
    const old = FILES[LOOK][1].replace(/window\.MxBoot/g, 'window.MxNone');
    const t = await open({ answer: (path) => (path === LOOK ? old : null) });
    await t.until(() => window.appready && window.__movixio_ui);
    ok('открылся без долгого ожидания', (await t.opened(4000)) && (await t.seen()) === 'ours', await t.seen());
    return t;
  },
  async 'сайт без оформления'(ok) {
    const t = await open({ answer: (path) => (path === '/lampainit.js' ? init(offered.filter((p) => !/movixio-ui/.test(p.url))) : null) });
    const at = Date.now();
    await t.until(() => window.appready);
    ok('открылся сразу', (await t.opened(4000)) && (await t.look()) === 'lampa', Date.now() - at);
    return t;
  },
  async 'зритель выключил оформление'(ok) {
    const t = await open({ keep: { language: 'ru', lampac_initiale: 'true', plugins: JSON.stringify(offered.map((p) => (/movixio-ui/.test(p.url) ? { ...p, status: 0 } : p))) } });
    await t.until(() => window.appready);
    ok('открылся сразу', (await t.opened(4000)) && (await t.look()) === 'lampa');
    return t;
  },
};

let bad = 0;
const names = Object.keys(tests).filter((n) => !only || n.includes(only));
const lines = {};
const one = async (n) => {
  const out = (lines[n] = []);
  let t = null;
  try {
    t = await tests[n]((what, v, more) => { if (!v) bad++; out.push((v ? '  ok   ' : '  FAIL ') + what + (v || more === undefined ? '' : ' ' + JSON.stringify(more))); });
  } catch (e) {
    bad++;
    out.push('  FAIL ' + String(e).slice(0, 300));
  }
  if (t) await t.ctx.close();
};
const queue = names.slice();
await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await one(queue.shift()); }));
for (const n of names) console.log(n + '\n' + lines[n].join('\n'));
console.log(bad ? 'FAILED: ' + bad : 'all passed');
await Promise.race([browser.close(), wait(5000)]);
process.exit(bad ? 1 : 0);
