// Movixio's name, start screen, icons and colours in a copy of the Lampa client.
//   node apply.mjs <lampa-main> [--strict]
// Give it Lampa's own files: a copy that already has them is left as it is. --strict: stop at a drawing that map.mjs
// does not know (the image build uses it, so a new version of Lampa cannot bring its icons back unnoticed).
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ART, FILES, GROUND, ICONS, art, box, svg, symbol } from './icons.mjs';
import { DRAWINGS, SYMBOLS } from './map.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2];
const strict = process.argv.includes('--strict');
if (!dir || !['app.min.js', 'index.html', 'css/app.css'].every(f => existsSync(join(dir, f)))) {
  console.error('node apply.mjs <папка lampa-main> [--strict]');
  process.exit(2);
}

const read = f => readFileSync(join(dir, f), 'utf8');
const write = (f, s) => {
  mkdirSync(dirname(join(dir, f)), { recursive: true });
  writeFileSync(join(dir, f), s);
};
const once = (s, from, to, what) => {
  const out = s.replace(from, () => to);
  if (out === s) throw new Error('index.html: не нашлось место для «' + what + '»');
  return out;
};

// ---------------------------------------------------------------- the icons in the code
let app = read('app.min.js');
const unknown = [];
let changed = 0;

/** The code holds a drawing inside a string: "…" with \" and \n, or '…' as it is. */
const plain = s => s.replace(/\\n|\\t/g, ' ').replace(/\\(["'/])/g, '$1');
const like = (raw, ours) => raw.includes('\\"') ? ours.replace(/"/g, '\\"') : ours;
const attr = (head, name) => (head.match(new RegExp('\\s' + name + '="([^"]*)"')) || [])[1];
const known = name => {
  if (!ICONS[name] && !ART[name]) throw new Error('map.mjs: нет рисунка ' + name);
  return name;
};

if (!app.includes('data-mx')) {
  app = app.replace(/<symbol[\s\S]*?<\/symbol>/g, raw => {
    const id = attr(plain(raw), 'id');
    const name = SYMBOLS[id];
    if (!name) {
      unknown.push('symbol ' + id);
      return raw;
    }
    changed++;
    return like(raw, `<symbol id="${id}" viewBox="${box(known(name))}" data-mx="${name}">${symbol(name)}</symbol>`);
  });
  // the sprite's own <svg> holds the symbols: it is not a drawing
  app = app.replace(/<svg(?:(?!<svg|<symbol)[\s\S])*?<\/svg>/g, raw => {
    const text = plain(raw);
    if (/<use[\s>]/.test(text) || !/<(path|rect|circle|g|text)[\s>]/.test(text)) return raw;
    const key = createHash('sha1').update(text.replace(/\s+/g, '')).digest('hex').slice(0, 10);
    const name = DRAWINGS[key];
    if (name === null) return raw;
    if (!name) {
      unknown.push('svg ' + key + ' ' + text.slice(0, 90));
      return raw;
    }
    // what the styles and the code hold on to stays: classes and the size
    const head = text.match(/^<svg[^>]*>/)[0];
    const keep = ['class', 'id', 'width', 'height'].map(a => attr(head, a) === undefined ? '' : `${a}="${attr(head, a)}" `).join('');
    const mine = `data-mx="${known(name)}" ${keep}`;
    changed++;
    return like(raw, ART[name] ? art(name, mine) : svg(name, mine));
  });
  app = app.replace('https://yumata.github.io/lampa/img/ili/tv.png', './img/ili/tv.svg');
  // a poster that did not come: the title over our placeholder, not the country and the address of the file
  const failed = /Template\.elem\('div', \{\s*text: vpn\.code\(\)\.toUpperCase\(\)\s*\}\), Template\.elem\('br'\), (Template\.elem\('div', \{\s*text: )load_src\.split\('\?'\)\[0\]/;
  if (failed.test(app)) app = app.replace(failed, "$1_this2.data.title || _this2.data.name || ''");
  else unknown.push('подпись карточки без постера');
  // Lampa shows itself after its plugins, or in 5 s without them: on a slow network that was a page without our look
  // and our rows. The start page's cover (start/boot.js) is over it all this time.
  const hurry = /setTimeout\(showApp, 5000\)/;
  if (hurry.test(app)) app = app.replace(hurry, 'setTimeout(showApp, 30000)');
  else unknown.push('запуск без дополнений через 5 с');
  // every plugin is asked for a second time, for the copy that is used without a network: after the first screen, not
  // in front of its data
  const twice = /updatePluginDB\(original\[u\], u\);/;
  if (twice.test(app)) app = app.replace(twice, 'setTimeout(updatePluginDB, 15000, original[u], u);');
  else unknown.push('вторая загрузка дополнений');
  // the last searches: two of them fit into Lampa's line, a phone and a computer have room for more under the field
  // (a TV hides the rest: movixio-ui's tv.css)
  if (app.includes('var IN_LINE = 2;')) app = app.replace('var IN_LINE = 2;', 'var IN_LINE = 12;');
  else unknown.push('число последних запросов в поиске');
  // dash.js (650 kB to read and compile) is for .mpd addresses only: it comes with the first of them, not at every start
  const libs = /'dash\/dash\.js', (?='qrcode\/qrcode\.js')/;
  const mpd = /if \(\/\\\.mpd\/\.test\(src\) && typeof dashjs !== 'undefined'\) \{\s*DashStream\.create\(src, _video, \{\s*load: (load\$\d+)\s*\}\);\s*\}/;
  if (libs.test(app) && mpd.test(app)) {
    app = app.replace(libs, '').replace(mpd, (all, load) => `if (/\\.mpd/.test(src)) {
      // a player that was closed or got another film meanwhile has another <video>
      var dash_video = _video;
      var dash_start = function dash_start() {
        if (_video !== dash_video || dash_video.isConnected === false) return;
        if (typeof dashjs !== 'undefined') DashStream.create(src, _video, { load: ${load} });
        else ${load}(src);
      };
      if (typeof dashjs !== 'undefined') dash_start();
      else Lampa.Utils.putScriptAsync(['./vender/dash/dash.js'], dash_start);
    }`);
  } else unknown.push('загрузка dash.js');
  write('app.min.js', app);
}

// ---------------------------------------------------------------- the colours under the pictures
// Lampa's greys -> the ground and the first two surfaces of movixio-ui.css, wherever our own styles do not reach
const GREYS = { '#1d1f20': GROUND, '#262829': '#15131b', '#353535': '#1b1922', '#3e3e3e': '#1b1922', '#404040': '#1b1922' };
const css = read('css/app.css');
const recoloured = css.replace(/#(?:1d1f20|262829|353535|3e3e3e|404040)\b/gi, c => GREYS[c.toLowerCase()]);
if (recoloured !== css) write('css/app.css', recoloured);

// ---------------------------------------------------------------- the start page
const INIT = '<script src="/lampainit.js"></script>';
let html = read('index.html');
if (!html.includes('id="mx-brand"')) {
  const css = readFileSync(join(here, 'start', 'brand.css'), 'utf8').replace(/\/\*[\s\S]*?\*\/\s*/g, '').replace(/\n/g, '');
  const script = (...path) => readFileSync(join(here, ...path), 'utf8').replace(/\/\*[\s\S]*?\*\/\s*/g, '').replace(/^\s*(\/\/.*)?\r?\n/gm, '').replace(/^\s+/gm, '').trim();
  // the cover's handler, and the texts' language: both before every other script of the page
  const boot = script('start', 'boot.js') + '\n' + script('..', 'i18n', 'i18n.js');
  const cover = readFileSync(join(here, 'start', 'welcome.html'), 'utf8').trim().replace('/*boot.js*/', () => boot);
  const about = 'Фильмы и сериалы в одном месте: в браузере, на телефоне и на телевизоре.';
  html = once(html, /<title>[^<]*<\/title>/i, '<title>Movixio</title>', 'title');
  html = once(html, /<div class="welcome"><\/div>/i, cover, 'welcome');
  // the server's settings and plugins (/lampainit.js) before Lampa's code, not in a race with it
  if (html.includes(INIT)) {
    html = html.replace(INIT, '');
    html = once(html, /<script>\s*var lampa_url\b/, INIT + '\n    <script>\n        var lampa_url', 'lampainit.js');
  }
  html = once(html, /<\/head>/i, `<style id="mx-brand">${css}</style></head>`, 'style');
  html = html.replace(/(<meta name="description" content=")[^"]*/i, '$1' + about)
    .replace(/(<meta property="og:title" content=")[^"]*/i, '$1Movixio')
    .replace(/(<meta property="og:description" content=")[^"]*/i, '$1' + about)
    .replace(/(<meta name="(?:theme-color|msapplication-TileColor)" content=")[^"]*/gi, '$1' + GROUND)
    .replace(/(<link rel="mask-icon"[^>]*color=")[^"]*/i, '$1#ff3b3b')
    .replace(/(<link rel="manifest" href=")[^"]*/i, '$1movixio/manifest.webmanifest')
    .replace(/(<body[^>]*style="background: )#1d1f20/i, '$1' + GROUND);
  write('index.html', html);
}

// ---------------------------------------------------------------- the files
cpSync(join(here, 'files'), dir, { recursive: true });
for (const [name, body] of Object.entries(FILES)) write(name, body);
const word = readFileSync(join(here, '..', 'player-ui', 'pwa', 'wordmark.png')).toString('base64');
write('img/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="325" height="68" viewBox="0 0 960 201">' +
  `<image width="960" height="201" xlink:href="data:image/png;base64,${word}"/></svg>\n`);

console.log(`Movixio в клиенте: ${changed} иконок в коде, ${Object.keys(FILES).length + 1} файлов svg` + (changed ? '' : ' (код уже был изменён)'));
if (unknown.length) {
  console.log('Незнакомые рисунки (добавьте их в map.mjs):\n  ' + unknown.join('\n  '));
  if (strict) process.exit(1);
}
