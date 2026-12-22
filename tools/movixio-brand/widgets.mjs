// The same pictures for the copies of Lampa's files that live in this repository: the TV apps (LG, Samsung) and the
// sisi page. They open with their own img/ folder, not with the server's.
//   node widgets.mjs        after a change in icons.mjs or tv/ (make_png.py); commit what it writes
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, GROUND } from './icons.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const word = readFileSync(join(here, '..', 'player-ui', 'pwa', 'wordmark.png')).toString('base64');
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="325" height="68" viewBox="0 0 960 201">' +
  `<image width="960" height="201" xlink:href="data:image/png;base64,${word}"/></svg>\n`;

const LG = 'Modules/LampaWeb/widgets/lg/app';
const SAMSUNG = 'Modules/LampaWeb/widgets/samsung';
for (const dir of ['Core/wwwroot/sisi', LG, SAMSUNG]) {
  let n = 0;
  for (const [name, body] of Object.entries({ ...FILES, 'img/logo.svg': LOGO })) {
    if (!existsSync(join(root, dir, name))) continue;
    writeFileSync(join(root, dir, name), body);
    n++;
  }
  copyFileSync(join(here, 'files', 'img', 'welcome.jpg'), join(root, dir, 'img', 'welcome.jpg'));
  console.log(dir + ': ' + n + ' svg');
}

const put = (from, to) => copyFileSync(join(here, 'tv', from), join(root, to));
put('icon-80.png', LG + '/icon.png');
put('icon-130.png', LG + '/largeIcon.png');
put('icon-512x423.png', SAMSUNG + '/icon.png');
put('launch-fg.png', SAMSUNG + '/logo_appname_fg.png');
put('launch-bg.png', SAMSUNG + '/logo_appname_bg.png');
put('sisi.png', 'Core/wwwroot/sisi/msx-logo.png');

const edit = (file, pairs) => {
  let s = readFileSync(join(root, file), 'utf8');
  for (const [from, to] of pairs) s = s.replace(from, to);
  writeFileSync(join(root, file), s);
};
edit(LG + '/appinfo.json', [[/("title": ")[^"]*/, '$1Movixio'], [/("iconColor": ")[^"]*/, '$1' + GROUND]]);
edit(LG + '/index.html', [[/<title>[^<]*/, '<title>Movixio']]);
edit(SAMSUNG + '/index.html', [[/<title>[^<]*/, '<title>Movixio']]);
edit(SAMSUNG + '/config.xml', [[/<name>[^<]*/, '<name>Movixio']]);

// Samsung's package lists every file with its checksum. The ones the server fills in itself
// (Controllers/ApiController.cs, BuildSamsWgt) are words, not checksums: they are left alone.
const sum = file => createHash('sha512').update(readFileSync(file)).digest('base64');
for (const sig of ['author-signature.xml', 'signature1.xml']) {
  let fresh = 0;
  const file = join(root, SAMSUNG, sig);
  const out = readFileSync(file, 'utf8').replace(/(<Reference URI="([^"#]+)">[\s\S]*?<DigestValue>)([^<]*)(<\/DigestValue>)/g, (all, a, uri, old, z) => {
    const name = decodeURIComponent(uri);
    if (!/^(img\/|logo_appname_bg)/.test(name) || !existsSync(join(root, SAMSUNG, name))) return all;
    const now = sum(join(root, SAMSUNG, name));
    if (now === old.replace(/\s|&#13;/g, '')) return all;
    fresh++;
    return a + now + z;
  });
  writeFileSync(file, out);
  console.log(sig + ': ' + fresh + ' checksums');
}
