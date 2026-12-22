// A page with the whole set, to look at after a change:  node sheet.mjs out.html
import { writeFileSync } from 'node:fs';
import { ICONS, ART, FILES, svg, art } from './icons.mjs';

const data = s => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const cell = (body, name, cls = '') => `<div class="c ${cls}">${body}<small>${name}</small></div>`;
writeFileSync(process.argv[2] || 'sheet.html', `<!doctype html><meta charset="utf-8"><title>Иконки Movixio</title><style>
body{margin:0;padding:16px;background:#09080d;color:#f5f4f8;font:11px/1.3 system-ui}h2{font-size:15px;margin:14px 0 8px}
.g{display:flex;flex-wrap:wrap;gap:6px}.c{width:92px;padding:10px 4px 6px;border-radius:10px;background:#17161d;text-align:center;box-sizing:border-box}
.c svg{width:36px;height:36px}.c svg+svg{width:18px;height:18px;margin-left:8px}.c small{display:block;margin-top:6px;color:#8f8c9c;overflow-wrap:anywhere}
.b{width:170px}.b svg{width:150px;height:110px}.f img{width:64px;height:64px;object-fit:contain;background:#2a2833}</style>
<h2>Сетка 24×24</h2><div class="g">${Object.keys(ICONS).map(n => cell(svg(n) + svg(n), n)).join('')}</div>
<h2>Рисунки</h2><div class="g">${Object.keys(ART).map(n => cell(art(n), n, 'b')).join('')}</div>
<h2>Файлы</h2><div class="g">${Object.entries(FILES).map(([n, s]) => cell(`<img src="${data(s)}">`, n.replace('img/', ''), 'f')).join('')}</div>`);
