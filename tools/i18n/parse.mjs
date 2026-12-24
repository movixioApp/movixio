// The syntax tree of our sources (js, ts, tsx) with parents. The parser is oxc: it comes with rolldown, in player-ui's
// node_modules (npm ci there first).
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const tools = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = ['player-ui', 'movixio-desk'].map((p) => join(tools, p, 'node_modules/rolldown/dist/utils-index.mjs')).find(existsSync);
if (!home) throw new Error('no parser: run «npm ci» in tools/player-ui');
const { parseSync } = await import(pathToFileURL(home).href);

export const CYR = /[\u0400-\u04FF]/;

export function parse(file, src) {
  const lang = file.endsWith('.tsx') ? 'tsx' : file.endsWith('.ts') ? 'ts' : 'js';
  const module = lang !== 'js' || /\.mjs$/.test(file) || /^\s*(import|export)\s/m.test(src);
  const r = parseSync(file, src, { lang, sourceType: module ? 'module' : 'script' });
  if (r.errors && r.errors.length) throw new Error(file + ': ' + JSON.stringify(r.errors.slice(0, 3)));
  return r.program;
}

/** Every node, its parent and the name it has there; `visit` answers false to stay out of it. */
export function walk(node, visit, parent = null, key = '') {
  if (!node || typeof node.type !== 'string') return;
  if (visit(node, parent, key) === false) return;
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (!v || typeof v !== 'object') continue;
    if (Array.isArray(v)) {
      for (const c of v) if (c && typeof c.type === 'string') walk(c, visit, node, k);
    } else if (typeof v.type === 'string') walk(v, visit, node, k);
  }
}

/** Offset -> line number. */
export function lines(src) {
  const at = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) at.push(i + 1);
  return (pos) => {
    let a = 0, b = at.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (at[m] <= pos) a = m;
      else b = m - 1;
    }
    return a + 1;
  };
}

/** The strings an argument can be: a literal, a template without places, one of two by a condition; else null. */
export function strings(n) {
  while (n && n.type === 'ParenthesizedExpression') n = n.expression;
  if (!n) return null;
  if (n.type === 'Literal' && typeof n.value === 'string') return [n.value];
  if (n.type === 'TemplateLiteral' && !n.expressions.length) return [n.quasis[0].value.cooked];
  if (n.type === 'ConditionalExpression') {
    const a = strings(n.consequent), b = strings(n.alternate);
    return a && b ? [...a, ...b] : null;
  }
  return null;
}
