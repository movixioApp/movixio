// Builds dist/movixio-ui.js (the CSS inlined) and dist/movixio-ui/ (fonts, the wordmark and the mark, the tables of the
// languages: ../i18n).
// node build.mjs  — no dependencies.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const assets = join(dist, 'movixio-ui');

// the theme, the phone's screens (phone.css: the tab bar, «Ещё», settings, the sheet, search, the card page), the same
// in a tablet's large window (tablet.css),
// the TV's (tv.css: the rail, focus, the card page, «Продолжить», the wait window; old.css: TVs whose browser has no
// grid), a computer's over the TV's
// (pc.css: the scale, the mouse, the rail under the pointer, a row's arrows, search), a computer's own look over that
// (desk.css: no rail, the pages under the top bar, posters with names; desk.js — tools/movixio-desk — draws the rest),
// what a page shows while it is being loaded (skeleton.css, src/skeleton.js; src/ahead.js loads things before they are asked for)
const read = (f) => readFileSync(join(here, 'src', f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  // a brace in a string ([data-skbtn="{SPACE}"]) by its number: counted as a rule's own, it cut the rule in two, and a
  // phone, given the half that names no TV, lost all of the style after it
  .replace(/"[^"\n]*"/g, (t) => t.replace(/\{/g, '\\7b ').replace(/\}/g, '\\7d '))
  .replace(/\s+/g, ' ')
  .replace(/\s*([{};])\s*/g, '$1')
  .trim();
const sheets = ['movixio-ui.css', 'phone.css', 'tablet.css', 'tv.css', 'old.css', 'pc.css', 'desk.css', 'skeleton.css'];

// The style in pieces, in its own order: [who needs it, the rules]. A device puts on the page only what can be its own
// (movixio-ui.js, addStyle): a rule says whose it is by the body's class in every selector of its list, the rest is
// everybody's ('').
const whose = (rule) => {
  if (/^@(font-face|(-webkit-)?keyframes)/.test(rule)) return '';
  const inside = /^@(media|supports)/.test(rule) ? rule.slice(rule.indexOf('{') + 1, -1) : rule;
  const kinds = new Set();
  for (const [, list] of inside.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const s of list.replace(/:not\([^()]*\)/g, '').split(',')) {
      kinds.add(/\.mxu-(pc|desk)\b|\.mvx-/.test(s) ? 'pc' : /\.mxu-phone\b/.test(s) ? 'phone' : /\.mxu-tv\b/.test(s) ? 'tv' : '');
    }
  }
  return kinds.size === 1 ? [...kinds][0] : '';
};
const css = [];
for (const text of sheets.map(read)) {
  for (let i = 0, from = 0, depth = 0; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] !== '}' || --depth) continue;
    const rule = text.slice(from, i + 1);
    const who = whose(rule);
    from = i + 1;
    if (css.length && css[css.length - 1][0] === who) css[css.length - 1][1] += rule;
    else css.push([who, rule]);
  }
}

for (const [who, text] of css) { // every device's part has to stand on its own
  const bare = text.replace(/"[^"]*"|'[^']*'/g, '');
  const odd = /["']/.exec(bare);
  if (odd || (bare.match(/\{/g) || []).length !== (bare.match(/\}/g) || []).length || /(^|\})\s*[\]),>+~]/.test(bare)) {
    throw new Error('a piece of the style (' + (who || 'everybody') + ') is cut in the middle: ' + text.slice(0, 200));
  }
}

// What an older browser loses, in words it does know instead (a TV keeps the browser it was sold with: LG webOS 4–5 and
// Samsung 2018–2021 are Chrome 53–76). A browser drops what it cannot read; these are the cases where it drops too much.
const old = [];
for (const f of sheets) {
  const tv = /^(movixio-ui|tv|skeleton)\.css$/.test(f);
  for (const m of read(f).replace(/@supports[^{]*\{(?:[^{}]*\{[^{}]*\})*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, rule, body] = m;
    const say = (what) => old.push(f + ': ' + rule.trim().slice(0, 90) + ': ' + what);
    if (/(^|;)\s*inset:/.test(body)) say('inset (Chrome 87): write left, top, right, bottom');
    if (tv && /(^|;)\s*--[\w-]+:[^;]*\b(min|max|clamp)\(/.test(body)) say('a variable with min()/max()/clamp() (Chrome 79) takes the place of the one before it: put it into @supports');
    if (/,/.test(rule) && /:focus-visible|:is\(|:where\(|:has\(|:focus-within/.test(rule) && rule.split(',').some((s) => !/:focus-visible|:is\(|:where\(|:has\(|:focus-within/.test(s))) say('a list with a new pseudo-class is lost whole: a rule of its own');
    if (f === 'tv.css' && /(^|;)\s*(row-|column-)?gap:/.test(body) && !/(^|;)\s*grid-(row-|column-)?gap:/.test(body)) say('gap: in a grid write grid-gap before it (Chrome 66), in a flex box use margins (Chrome 84)');
  }
}
if (old.length) throw new Error('older TVs do not know:\n  ' + old.join('\n  '));

let commit = 'dev';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: here, encoding: 'utf8' }).trim();
} catch (e) { /* not a checkout */ }
const version = '1.0.0+' + commit + '.' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

const src = readFileSync(join(here, 'src', 'movixio-ui.js'), 'utf8');
if (!src.includes("'__CSS__'") || !src.includes('__VERSION__')) throw new Error('placeholders missing');
// the shapes of the pages, measured on the test screens (test/bones.mjs writes them)
const bones = existsSync(join(here, 'src', 'bones.json')) ? JSON.stringify(JSON.parse(readFileSync(join(here, 'src', 'bones.json'), 'utf8'))) : 'null';
const skeleton = readFileSync(join(here, 'src', 'skeleton.js'), 'utf8');
if (!skeleton.includes("'__BONES__'")) throw new Error('the place for bones.json is missing');

// the texts' language first (window.MxT), the memory's pure part (window.MxWatchCore), the files with several episodes (window.MxPairs), the skeletons (window.MxBones), the titles' logos (window.MxLogo), what comes ahead (window.MxAhead,
// needs them), the way back (window.MxBack), a TV's rows (window.MxRows), its way from a card to a page (window.MxOpen), a phone's from page to page (window.MxMove), a film's colours over its page (window.MxAir), a TV left alone (window.MxRest), the look, then the memory (src/watch.js needs the first and the look)
const js = [
  readFileSync(join(here, '..', 'i18n', 'i18n.js'), 'utf8'),
  readFileSync(join(here, 'src', 'watch-core.js'), 'utf8'),
  readFileSync(join(here, 'src', 'pairs.js'), 'utf8'),
  skeleton.replace("'__BONES__'", () => bones),
  readFileSync(join(here, 'src', 'logo.js'), 'utf8'),
  readFileSync(join(here, 'src', 'ahead.js'), 'utf8'),
  readFileSync(join(here, 'src', 'back.js'), 'utf8'),
  readFileSync(join(here, 'src', 'tvrows.js'), 'utf8'),
  readFileSync(join(here, 'src', 'tvopen.js'), 'utf8'),
  readFileSync(join(here, 'src', 'move.js'), 'utf8'),
  readFileSync(join(here, 'src', 'air.js'), 'utf8'),
  readFileSync(join(here, 'src', 'tvrest.js'), 'utf8'),
  src.replace("'__CSS__'", () => JSON.stringify(css)).replace('__VERSION__', version),
  readFileSync(join(here, 'src', 'watch.js'), 'utf8')
].join('\n');

// files are overwritten in place (a local test server may hold the folder open)
mkdirSync(join(assets, 'fonts'), { recursive: true });
writeFileSync(join(dist, 'movixio-ui.js'), js);
for (const f of readdirSync(join(here, 'fonts'))) copyFileSync(join(here, 'fonts', f), join(assets, 'fonts', f));
for (const f of readdirSync(join(here, 'assets'))) copyFileSync(join(here, 'assets', f), join(assets, f));
// a table is a script: the home-screen app keeps those for the time without a network
mkdirSync(join(assets, 'lang'), { recursive: true });
const better = JSON.parse(readFileSync(join(here, '..', 'i18n', 'lampa.json'), 'utf8')); // Lampa's own words that read wrong
for (const code of ['en', 'uk', 'be', 'words']) {
  const table = JSON.parse(readFileSync(join(here, '..', 'i18n', code + '.json'), 'utf8'));
  writeFileSync(join(assets, 'lang', code + '.js'), 'MxT.put(' + JSON.stringify(code) + ', ' + JSON.stringify(table) + (better[code] ? ', ' + JSON.stringify(better[code]) : '') + ');\n');
}

execFileSync(process.execPath, ['--check', join(dist, 'movixio-ui.js')]);
const kb = (n) => (n / 1024).toFixed(1) + ' kB';
const share = (...who) => kb(css.reduce((n, [k, rules]) => n + (!k || who.includes(k) ? rules.length : 0), 0));
console.log('movixio-ui', version, kb(js.length), 'css ' + share('phone', 'tv', 'pc') + ' (a TV ' + share('tv') + ', a phone ' + share('phone') + ')');
