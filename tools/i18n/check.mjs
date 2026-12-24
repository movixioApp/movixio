// Our texts in every language: what a viewer of another one would see in Russian, and tables that do not fit the texts.
//   node tools/i18n/check.mjs                 all sources below; a fault: exit code 1
//   node tools/i18n/check.mjs --list [part]   every fault with its line (part: of a file's name)
//   node tools/i18n/check.mjs --missing en    the texts without a translation, as JSON with their places in the code
//   node tools/i18n/check.mjs --tidy          sorts the tables and drops what no source uses any more
// A text is the first argument of T() or the second of Tn(): a plain string (or one of two by a condition). One that is
// kept in a list or a table is marked there with N(), and T() gets it by its name: T(LIST[i]).
// Russian that no viewer reads is left alone: in patterns, in what goes to the console, and between the comments
// «i18n-off: the reason» and «i18n-on».
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CYR, lines, parse, strings, walk } from './parse.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

// folders are taken whole; the public repository has the same tree
const SOURCES = [
  'tools/movixio-ui/src', 'tools/movixio-desk/src', 'tools/player-ui/src', 'tools/i18n/i18n.js',
  'Modules/AutoSearch/plugin.js', 'Modules/GStreamer/plugins/gst.js', 'Modules/LampaWeb/plugins/lampainit.js',
  'Modules/Sync/TimeCode/plugin.js', 'Modules/Sync/Sync/plugins/bookmark.js', 'tools/abr/abr.js', 'SISI/plugins/sisi.js',
];
const FORMS = { en: 2, uk: 3, be: 3 };
const FULL = Object.keys(FORMS);

const read = (f) => readFileSync(f, 'utf8');
const json = (f, empty) => (existsSync(join(here, f)) ? JSON.parse(read(join(here, f))) : empty);

function sources(path) {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((n) => sources(join(path, n))).filter((f) => /\.(js|ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f));
}

const tables = Object.fromEntries(FULL.map((c) => [c, json(c + '.json', {})]));
const args = process.argv.slice(2);
const mode = args[0] || '';
const places = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join(' ');
const name = (n) => (n.type === 'Identifier' ? n.name : n.type === 'MemberExpression' && !n.computed ? n.property.name : '');

const faults = [];
const used = new Map(); // text -> where

for (const file of SOURCES.flatMap((s) => sources(join(root, s)))) {
  const short = relative(root, file).replace(/\\/g, '/');
  const src = read(file);
  if (!CYR.test(src)) continue;
  const line = lines(src);
  const tree = parse(file, src);
  const inside = new Set();
  const quiet = [...src.matchAll(/i18n-off\b[\s\S]*?(?:i18n-on\b|$)/g)].map((m) => [m.index, m.index + m[0].length]);
  const say = (at, why, text) => faults.push({ file: short, line: line(at), why, text: String(text).replace(/\s+/g, ' ').slice(0, 110) });

  walk(tree, (n) => {
    if (n.type !== 'CallExpression') return;
    const f = name(n.callee);
    if (f !== 'T' && f !== 'Tn' && f !== 'N') return;
    const arg = n.arguments[f === 'Tn' ? 1 : 0];
    const texts = strings(arg);
    if (!texts) {
      // glued with + or filled by a template: no table can have it. A name is fine: its text stands in N() somewhere
      if (!arg || !/^(Identifier|MemberExpression|CallExpression|LogicalExpression)$/.test(arg.type)) say(n.start, 'not a plain string', src.slice(n.start, n.end));
      return;
    }
    walk(arg, (x) => { inside.add(x.start + ':' + x.end); });
    for (const t of texts) {
      if (!used.has(t)) used.set(t, []);
      used.get(t).push(short + ':' + line(n.start));
      const ru = t.split('##')[0];
      if (f === 'Tn' && ru.split('|').length !== 3) say(n.start, 'three forms in Russian', t);
      for (const c of FULL) {
        const own = tables[c][t];
        if (typeof own !== 'string' || !own) say(n.start, 'no translation: ' + c, t);
        else if (places(own) !== places(ru)) say(n.start, 'other places: ' + c, t + ' -> ' + own);
        else if (f === 'Tn' && own.split('|').length !== FORMS[c]) say(n.start, 'forms: ' + c + ' has ' + FORMS[c], own);
      }
    }
  });

  walk(tree, (n) => {
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && name(n.callee.object) === 'console') return false;
    const t = n.type === 'Literal' ? (typeof n.value === 'string' ? n.value : null)
      : n.type === 'TemplateElement' ? n.value.cooked : n.type === 'JSXText' ? n.value.trim() : null;
    if (!t || !CYR.test(t) || inside.has(n.start + ':' + n.end) || quiet.some(([a, b]) => n.start > a && n.start < b)) return;
    say(n.start, 'Russian outside T()', t);
  });
}

if (mode === '--missing') {
  const code = args[1];
  const list = [...used].filter(([t]) => !tables[code][t]).map(([text, where]) => ({ text, where: where.slice(0, 3) }));
  console.log(JSON.stringify(list, null, 1));
} else if (mode === '--tidy') {
  for (const c of FULL) {
    const kept = Object.keys(tables[c]).filter((t) => used.has(t)).sort((a, b) => a.localeCompare(b, 'ru'));
    writeFileSync(join(here, c + '.json'), JSON.stringify(Object.fromEntries(kept.map((t) => [t, tables[c][t]])), null, 1) + '\n');
    console.log(c, kept.length, 'texts,', Object.keys(tables[c]).length - kept.length, 'dropped');
  }
} else {
  if (mode === '--list') for (const f of faults) if (!args[1] || f.file.includes(args[1])) console.log(`${f.file}:${f.line}  ${f.why}  «${f.text}»`);
  const count = {};
  for (const f of faults) count[f.why] = (count[f.why] || 0) + 1;
  const idle = FULL.map((c) => Object.keys(tables[c]).filter((t) => !used.has(t)).length);
  console.log(`${used.size} texts, tables ${FULL.map((c, i) => `${c} ${Object.keys(tables[c]).length - idle[i]}${idle[i] ? ` (+${idle[i]} unused)` : ''}`).join(', ')}`);
  if (faults.length) {
    console.log(count);
    process.exitCode = 1;
  } else console.log('ok');
}
