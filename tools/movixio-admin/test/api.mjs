// The panel's API against a running TEST server: it changes init.conf and the password and puts them back.
//   node test/api.mjs http://127.0.0.1:9218 <server folder>
// The folder is the one with init.conf and passwd. Do not point it at a server people use.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [base, folder] = process.argv.slice(2);
if (!base || !folder) { console.error('usage: node test/api.mjs http://127.0.0.1:9218 <server folder>'); process.exit(2); }

const init = join(folder, 'init.conf'), passwd = join(folder, 'passwd');
const before = readFileSync(init, 'utf8'), password = readFileSync(passwd, 'utf8').trim();
let cookie = '', key = '1', failed = 0, count = 0;
const ok = (name, good, seen) => { count++; if (!good) { failed++; console.log(`✗ ${name}`, seen === undefined ? '' : JSON.stringify(seen).slice(0, 300)); } else console.log(`✓ ${name}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function call(method, path, body, headers = {}) {
  const r = await fetch(`${base}/admin/api${path}`, {
    method, redirect: 'manual',
    headers: { cookie, 'X-Admin': key, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const set = r.headers.getSetCookie().find(i => i.startsWith('mx_admin='));
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch {}
  return { status: r.status, data, set, headers: r.headers };
}
const get = p => call('GET', p), post = (p, b, h) => call('POST', p, b, h);
const conf = () => JSON.parse(readFileSync(init, 'utf8'));
const hit = (path, ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', o = {}) => fetch(base + path, { headers: { 'user-agent': ua }, ...o }).then(r => r.arrayBuffer().then(() => r.status));

try {
  // — closed without a sign-in
  for (const p of ['/overview', '/requests', '/films', '/sources', '/cache', '/settings', '/server']) ok(`closed: ${p}`, (await get(p)).status === 401);
  for (const p of ['/settings', '/sources', '/cache/clear', '/server/restart', '/server/update', '/server/password', '/statistics/reset', '/requests/forget', '/server/sessions/end', '/server/check', '/settings/check'])
    ok(`closed: POST ${p}`, (await post(p)).status === 401);

  // — sign-in
  ok('a wrong password', (await post('/login', { password: 'x' })).data?.problem === 'wrong');
  ok('no header, no answer', (await post('/login', { password }, { 'X-Admin': '' })).status === 403);
  const signed = await post('/login', { password });
  ok('the right password', signed.data?.ok === true && !!signed.set, signed);
  ok('cookie flags', /httponly/i.test(signed.set) && /samesite=strict/i.test(signed.set) && /path=\/admin/i.test(signed.set), signed.set);
  ok('not Secure over http', !/secure/i.test(signed.set));
  cookie = signed.set.split(';')[0];
  ok('the cookie alone is not enough', (await get('/overview')).status === 401 && (await post('/server/restart')).status === 401);
  key = signed.data.key;
  ok('with the key of the page it is', (await get('/overview')).status === 200);
  ok('the cookie is not the password', !cookie.includes(password));
  ok('Secure behind https', /secure/i.test((await post('/login', { password }, { 'X-Forwarded-Proto': 'https' })).set));
  ok('signed in', (await get('/me')).data.signed === true);
  ok('no-store', (await get('/me')).headers.get('cache-control') === 'no-store');
  const page = async h => (await fetch(base + '/admin', { headers: { cookie, ...h } })).text();
  ok('a person gets the key with the page', (await page({ 'Sec-Fetch-Dest': 'document' })).includes(key) && (await page({})).includes(key));
  ok('a script and a frame do not', !(await page({ 'Sec-Fetch-Dest': 'empty' })).includes(key) && !(await page({ 'Sec-Fetch-Dest': 'iframe' })).includes(key));
  ok('no answers for other sites', !(await call('GET', '/overview', null, { Origin: 'https://evil.example' })).headers.get('access-control-allow-origin'));
  const stored = readFileSync(join(folder, 'database/admin/sessions.json'), 'utf8');
  ok('the token itself is not on the disk', !stored.includes(cookie.split('=')[1]) && !stored.includes(password));

  // — settings: saved, the rest untouched
  const s = await post('/settings', { tmdbHost: 'apitmdb.cub.black', images: 'https://image.tmdb.org/', requireLogin: true, cacheCatalog: 4320, respectBlocked: true });
  ok('settings saved', s.data.ok === true, s.data);
  ok('and taken by the server', s.data.state?.values.tmdbHost === 'apitmdb.cub.black' && s.data.state.values.cacheCatalog === 4320 && s.data.state.values.requireLogin === true && s.data.state.values.respectBlocked === true, s.data.state);
  let c = conf();
  ok('the picture address goes to both places', c.imgproxy.fallback === 'https://image.tmdb.org' && c.tmdb.imghost === 'image.tmdb.org', c.imgproxy);
  const was = JSON.parse(before.replace(/^\s*\/\/.*$/gm, ''));
  ok('other keys are as they were', c.listen.port === was.listen.port && c.chromium.enable === false && JSON.stringify(c.BaseModule) === JSON.stringify(was.BaseModule));
  ok('no restart needed for these', s.data.state.restart === false);
  ok('the previous file is kept', readdirSync(join(folder, 'database/backup/init')).some(f => f.startsWith('panel-')));

  // — refused
  const secret = 'cdef'.repeat(8);
  for (const [name, body] of [['a bad key', { tmdbKey: 'zzz' }], ['a bad address', { images: 'javascript:alert(1)' }], ['a quote in the host', { tmdbHost: 'a"b' }], ['too small a term', { cacheCatalog: 1 }],
    ['text for a flag', { adult: 'yes' }], ['an unknown setting', { 'BaseModule.LoadModules': [] }], ['Telegram without a token', { telegram: true }]]) {
    const at = readFileSync(init, 'utf8'), r = await post('/settings', body);
    ok(`refused: ${name}`, r.data.ok === false && Object.keys(r.data.errors).length === 1 && readFileSync(init, 'utf8') === at, r.data);
  }

  // — secrets are written and never shown
  await post('/settings', { tmdbKey: secret });
  const shown = JSON.stringify((await get('/settings')).data);
  ok('the key is saved', conf().tmdb.api_key === secret);
  ok('and shown only by its end', !shown.includes(secret) && shown.includes('"tail":"cdef"'));
  await post('/settings', { tmdbKey: '' });
  ok('an empty key means the shared one', conf().tmdb.api_key === '' && (await get('/settings')).data.values.tmdbKey.set === false);

  // — a setting read only at the start
  const adult = await post('/settings', { adult: true });
  ok('18+ on', adult.data.state?.values.adult === true && !conf().BaseModule.SkipModules.includes('SISI') && conf().LampaWeb.initPlugins.sisi === true, adult.data);
  ok('a restart is asked for', adult.data.state?.restart === true);
  const off = await post('/settings', { adult: false });
  ok('18+ off again, nothing to restart', off.data.state?.restart === false && ['SISI', 'Adult', 'NextHUB'].every(i => conf().BaseModule.SkipModules.includes(i)), off.data.state);
  const diag = await post('/settings', { diagnostics: true });
  ok('reports get an id of the server', /^[0-9a-f-]{36}$/.test(conf().Diagnostics.install_id) && diag.data.state.values.diagnostics === true);
  await post('/settings', { diagnostics: false });

  // — sources
  const list = (await get('/sources')).data, one = list.find(i => i.place === 'ru' && i.host);
  ok('sources are listed with their group', list.length > 50 && ['ru', 'ua', 'anime', 'en', 'paid'].every(p => list.some(i => i.place === p)), list.length);
  ok('off', (await post('/sources', { id: one.id, enable: !one.enable })).data.ok === true && (await get('/sources')).data.find(i => i.id === one.id).enable === !one.enable);
  await post('/sources', { id: one.id, enable: one.enable });
  ok('another address', (await post('/sources', { id: one.id, host: 'https://mirror.example/' })).data.ok && (await get('/sources')).data.find(i => i.id === one.id).host === 'https://mirror.example');
  ok('empty address = the default one', (await post('/sources', { id: one.id, host: '' })).data.ok && (await get('/sources')).data.find(i => i.id === one.id).host === one.host);
  ok('a wrong address is refused', (await post('/sources', { id: one.id, host: 'ftp://x' })).data.field === 'host');
  ok('an unknown source is refused', (await post('/sources', { id: 'listen', enable: false })).data.field === 'id');
  const paid = list.find(i => i.place === 'paid'), mark = ['made', 'up', '123456'].join('-');
  await post('/sources', { id: paid.id, token: mark, login: 'me' });
  const after = JSON.stringify((await get('/sources')).data);
  ok('the token of a source is not shown', !after.includes(mark) && after.includes('"tail":"3456"') && after.includes('"login":"me"'));

  // — a broken init.conf is not overwritten
  const good = readFileSync(init, 'utf8');
  writeFileSync(init, '{ "listen": { "port": 9218 }, oops');
  const broken = await post('/settings', { requireLogin: false });
  ok('a broken init.conf is left alone', broken.data.ok === false && broken.data.file === 'broken' && readFileSync(init, 'utf8').endsWith('oops'), broken.data);
  writeFileSync(init, good);
  await sleep(1500);

  // — statistics
  await post('/statistics/reset');
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', tv = 'Mozilla/5.0 (Linux; Android 12; TV Box) lampa_client';
  await hit('/lampainit.js?uid=t-tv', tv); await hit('/lampainit.js?uid=t-ph', phone); await hit('/lampainit.js?uid=t-pc'); await hit('/lampainit.js?uid=t-pc');
  await hit('/no/such/page'); await hit('/version'); await hit('/admin/api/me');
  await hit('/timecode/add?uid=t-tv&card_id=1', tv, { method: 'POST', body: new URLSearchParams({ id: '1', data: '{"percent":5}' }) });
  const o = (await get('/overview')).data;
  ok('three visitors, one watching', o.now.online === 3 && o.now.watching === 1 && o.visitors.total === 3 && o.visitors.watched === 1, o.now);
  ok('by device', o.now.devices.tv === 1 && o.now.devices.phone === 1 && o.now.devices.pc === 1, o.now.devices);
  ok('the panel and the health check are not counted', o.hour.answers === 6, o.hour);
  ok('a missing page is not an error', o.hour.errors === 0, o.hour);
  for (const [range, n] of [['day', 288], ['week', 168], ['month', 30], ['nonsense', 288]]) ok(`points: ${range}`, (await get(`/overview?range=${range}`)).data.series.points.length === n);
  const kept = readFileSync(join(folder, 'database/admin/stats.json'), 'utf8');
  ok('no ids or addresses in the file', !kept.includes('t-tv') && !kept.includes('127.0.0.1'));

  // — cache
  const cache = (await get('/cache')).data;
  ok('cache is measured', ['answers', 'images', 'sources', 'resume', 'other'].every(id => cache.parts.some(i => i.id === id)) && cache.disk.total > 0, cache.parts);
  ok('the database is described', ['sqlite', 'postgres'].includes(cache.database.kind) && cache.database.tables.every(t => t.rows >= 0 && t.bytes > 0), cache.database);
  ok('the rest cannot be cleared', (await post('/cache/clear', { id: '../database' })).status === 400 && (await post('/cache/clear', { id: 'other' })).status === 400 && (await post('/cache/clear', {})).status === 400);
  for (const [id, dir] of [['answers', 'static'], ['images', 'imgproxy'], ['sources', 'fdb']]) {
    mkdirSync(join(folder, 'cache', dir), { recursive: true });
    writeFileSync(join(folder, 'cache', dir, 'zz-test-file'), 'x');
    const r = await post('/cache/clear', { id });
    ok(`cleared: ${id}`, r.data.ok === true && r.data.removed > 0 && !existsSync(join(folder, 'cache', dir, 'zz-test-file')) && (await get('/cache')).data.parts.find(i => i.id === id).files === 0, r.data);
  }
  mkdirSync(join(folder, 'cache/resume'), { recursive: true });
  for (const f of ['zz.bin', 'zz.json', 'zz.part']) writeFileSync(join(folder, 'cache/resume', f), 'x');
  const minutes = await post('/cache/clear', { id: 'resume' });
  ok('cleared: resume, but not what is being recorded', minutes.data.removed === 2 && existsSync(join(folder, 'cache/resume/zz.part')) && (await get('/cache')).data.parts.find(i => i.id === 'resume').files === 0, minutes.data);
  rmSync(join(folder, 'cache/resume/zz.part'), { force: true });
  ok('the site answers after that', await hit('/lampainit.js?uid=t-pc') === 200 && await hit('/admin') === 200);

  // — terms and limits
  const terms = await post('/settings', { cacheCatalog: 0, cacheLists: 0, cacheImages: 43200, cacheImagesMax: 2000, marks: false, marksRefresh: 90, marksEmpty: 72, keepStatistics: 180 });
  c = conf();
  ok('terms are saved', terms.data.ok === true && c.tmdb.cache_api === 0 && c.cub.cache_api === 0 && c.imgproxy.cache_time === 43200 && c.imgproxy.cache_max_mb === 2000 && c.introskip.enable === false && c.introskip.refresh_days === 90 && c.introskip.recheck_empty_hours === 72 && c.Admin.keep_days === 180, terms.data);
  ok('and need no restart', terms.data.state.restart === false && terms.data.state.values.cacheImagesMax === 2000 && terms.data.state.values.marks === false);
  const space = await post('/settings', { resumeSpace: 20, resumeDays: 14 });
  ok('space for the next minutes', space.data.ok === true && conf().TorrServer.resume.gb === 20 && conf().TorrServer.resume.days === 14 && space.data.state.values.resumeSpace === 20 && space.data.state.can.resume === true && space.data.state.restart === false, space.data);
  ok('and off', (await post('/settings', { resumeSpace: 0 })).data.state.values.resumeSpace === 0);
  for (const [name, body] of [['a negative space', { resumeSpace: -1 }], ['kept for no days', { resumeDays: 0 }], ['a day of images', { cacheImages: 60 }], ['a tiny limit', { cacheImagesMax: 5 }], ['positions for a week', { keepPositions: 7 }], ['statistics for ever', { keepStatistics: 0 }], ['marks never again', { marksRefresh: 0 }], ['half a day', { cacheLists: 0.5 }], ['less than nothing', { keepPositions: -1 }]])
    ok(`refused: ${name}`, (await post('/settings', body)).data.ok === false);
  const nowhere = await post('/settings', { warm: 'http://127.0.0.1:9' });
  ok('an address the server cannot open is not warmed', nowhere.data.ok === false && nowhere.data.errors.warm === 'unreachable' && !conf().imgproxy.warm_hosts?.length, nowhere.data);
  ok('a file address is not either', (await post('/settings', { warm: 'file:///etc/passwd' })).data.errors?.warm === 'unreachable');

  // — what is watched
  const all = (await get('/films?range=all')).data, week = (await get('/films?range=week')).data;
  ok('films are counted', all.enabled === true && all.list.every(f => /^[0-9]+_(movie|tv)$/.test(f.card) && f.viewers > 0) && all.viewers >= week.viewers && all.list.length >= week.list.length, all);
  ok('the most watched come first', all.list.filter(f => !f.now).every((f, i, l) => i === 0 || l[i - 1].viewers >= f.viewers));
  ok('and nobody is named', !/user|uid|email|@/i.test(JSON.stringify(all.list.map(f => Object.keys(f)))) && !JSON.stringify(all).includes('t-tv'), Object.keys(all.list[0] ?? {}));

  // — password
  ok('too weak', (await post('/server/password', { current: password, next: 'short' })).data.problem === 'weak');
  ok('spaces are refused', (await post('/server/password', { current: password, next: 'abcd efgh ijkl mnop' })).data.problem === 'weak');
  const second = await post('/login', { password }), mine = [cookie, key], next = 'new-pass-word-9876';
  ok('changed', (await post('/server/password', { current: password, next })).data.ok === true && readFileSync(passwd, 'utf8') === next);
  ok('this session stays', (await get('/me')).data.signed === true);
  cookie = second.set.split(';')[0]; ok('the others end', (await get('/me')).data.signed === false);
  [cookie, key] = mine;
  writeFileSync(passwd, password);   // what «install.sh --new-password» does
  ok('a password changed on the server ends the session', (await get('/me')).data.signed === false);
  const again = await post('/login', { password });
  cookie = again.set.split(';')[0]; key = again.data.key;
  ok('and the new one is known at once', (await get('/me')).data.signed === true);
  await post('/logout');
  ok('signed out for good', (await get('/me')).data.signed === false);

  // — guessing
  cookie = ''; key = '1';
  for (let i = 0; i < 5; i++) await post('/login', { password: 'guess' + i });
  const blocked = await post('/login', { password });
  ok('after five wrong ones even the right one waits', blocked.status === 429 && blocked.data.problem === 'wait', blocked.data);
} catch (e) { failed++; console.log('✗ stopped:', e); }
finally {
  writeFileSync(init, before);
  writeFileSync(passwd, password);
}
console.log(failed ? `\n${failed} of ${count} failed` : `\n${count} checks passed`);
process.exit(failed ? 1 : 0);
