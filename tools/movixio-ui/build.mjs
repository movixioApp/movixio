// Builds dist/movixio-ui.js (the CSS inlined) and dist/movixio-ui/ (fonts, the wordmark and the mark).
// node build.mjs  — no dependencies.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const assets = join(dist, 'movixio-ui');

// the theme, the phone's screens (phone.css: the tab bar, «Ещё», settings, the sheet, search, the card page),
// the TV's (tv.css: the rail, focus, the card page, «Продолжить», the wait window), a computer's over the TV's
// (pc.css: the scale, the mouse, the rail under the pointer, a row's arrows, search), a computer's own look over that
// (desk.css: no rail, the pages under the top bar, posters with names; desk.js — tools/movixio-desk — draws the rest)
const css = ['movixio-ui.css', 'phone.css', 'tv.css', 'pc.css', 'desk.css'].map((f) => readFileSync(join(here, 'src', f), 'utf8')).join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\s*([{};])\s*/g, '$1')
  .trim();

let commit = 'dev';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: here, encoding: 'utf8' }).trim();
} catch (e) { /* not a checkout */ }
const version = '1.0.0+' + commit + '.' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

const src = readFileSync(join(here, 'src', 'movixio-ui.js'), 'utf8');
if (!src.includes("'__CSS__'") || !src.includes('__VERSION__')) throw new Error('placeholders missing');
// the memory's pure part first (window.MxWatchCore), the look, then the memory (src/watch.js needs both)
const js = [
  readFileSync(join(here, 'src', 'watch-core.js'), 'utf8'),
  src.replace("'__CSS__'", () => JSON.stringify(css)).replace('__VERSION__', version),
  readFileSync(join(here, 'src', 'watch.js'), 'utf8')
].join('\n');

// files are overwritten in place (a local test server may hold the folder open)
mkdirSync(join(assets, 'fonts'), { recursive: true });
writeFileSync(join(dist, 'movixio-ui.js'), js);
for (const f of readdirSync(join(here, 'fonts'))) copyFileSync(join(here, 'fonts', f), join(assets, 'fonts', f));
for (const f of readdirSync(join(here, 'assets'))) copyFileSync(join(here, 'assets', f), join(assets, f));

execFileSync(process.execPath, ['--check', join(dist, 'movixio-ui.js')]);
console.log('movixio-ui', version, (js.length / 1024).toFixed(1) + ' kB', 'css ' + (css.length / 1024).toFixed(1) + ' kB');
