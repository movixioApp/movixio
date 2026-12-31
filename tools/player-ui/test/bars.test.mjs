// node tools/player-ui/test/bars.test.mjs: the arithmetic of src/lampa/bars.ts
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const ts = fs.readFileSync(new URL('../src/lampa/bars.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '');
const m = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(ts)));
const L = (n, a, z, on = 120, off = 0) => Array.from({ length: n }, (_, i) => (i < a || i >= n - z ? off : on));
let bad = 0;
const eq = (n, g, w) => { const ok = Math.abs(g - w) < 0.011; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, g, w); };
eq('2.39 in 16:9', m.shareOf(L(270, 34, 34)), 0.744);
eq('a full frame', m.shareOf(L(270, 0, 0)), 1);
eq('black', m.shareOf(L(270, 135, 135)), 0);
eq('a dark floor', m.shareOf(L(270, 34, 60)), 0);
eq('no clear edge', m.shareOf(L(270, 34, 34, 40)), 0);
eq('noise in the bars', m.shareOf(L(270, 34, 34, 120, 12)), 0.744);
eq('a lit bar', +m.alive([...L(270, 34, 34).slice(0, 250), 200, ...L(19, 0, 0)], 0.744), 1);
eq('quiet bars', +m.alive(L(270, 34, 34), 0.744), 0);
eq('phone, whole', m.growth('default', 2244, 1008, 3840, 2160, { w: 1, h: 0.744 }), 1.252);
eq('phone, filled', m.growth('cover', 2244, 1008, 3840, 2160, { w: 1, h: 0.744 }), 1 / 0.728 / 1.252);
eq('16:9 screen', m.growth('default', 1920, 1080, 3840, 2160, { w: 1, h: 0.744 }), 1);
eq('16:9 screen, filled', m.growth('cover', 1920, 1080, 3840, 2160, { w: 1, h: 0.744 }), 1 / 0.728);
eq('zoom 115% left alone', m.growth('s115', 2244, 1008, 3840, 2160, { w: 1, h: 0.744 }), 1);
console.log(bad ? bad + ' FAILED' : 'all ok'); process.exit(bad ? 1 : 0);
