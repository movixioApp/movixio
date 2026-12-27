const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => readFileSync(path.join(__dirname, file), 'utf8');
const core = file => read('../../../../Core/plugins/' + file);
const sync = read('../plugins/sync_v2/invc-ws.js')
  .replace('{invc-rch_nws}', () => core('invc-rch_nws.js'))
  .replaceAll('{localhost}', 'https://example.org');

function client(seed) {
  const values = { lampac_nws_id: 'copied', lampac_unic_id: 'shared' };
  const Lampa = {
    Storage: {
      get: (k, fallback) => values[k] ?? fallback,
      set: (k, v) => { values[k] = v; },
      value: k => JSON.stringify(values[k]),
    },
    Utils: { uid: n => seed.repeat(n), addUrlComponent: (url, part) => url + (url.includes('?') ? '&' : '?') + part },
    Platform: { is: () => false },
  };
  const ctx = vm.createContext({
    Lampa, reqinfo: { user_uid: 'shared' }, clearTimeout, clearInterval,
    WebSocket: class {
      constructor(url) { this.url = url; }
    },
  });
  ctx.window = ctx;
  vm.runInContext(core('nws-client-es5.js'), ctx);
  vm.runInContext(sync, ctx);
  return ctx;
}

test('restored clients get separate socket IDs and keep the same sync account', () => {
  const a = client('a'), b = client('b');
  const id = ctx => new URL(ctx.nwsClient['example.org'].url).searchParams.get('id');
  assert.notEqual(id(a), id(b));
  for (const ctx of [a, b]) {
    assert.equal(ctx.lwsEvent.uid, 'shared');
    assert.equal(ctx.Lampa.Storage.get('lampac_unic_id'), 'shared');
    assert.equal(ctx.Lampa.Storage.get('lampac_nws_id'), id(ctx));
    const ws = ctx.nwsClient['example.org'];
    const url = ws.socket.url;
    ws.socket.readyState = 3;
    ws.connect();
    assert.equal(ws.socket.url, url);
  }
});

test('replacing a client stops its automatic reconnect', () => {
  const ctx = client('a');
  const old = ctx.nwsClient['example.org'];
  let retries = 0;
  ctx.setTimeout = () => { retries++; };
  old.socket.close = () => old.socket.onclose({});
  vm.runInContext(sync, ctx);
  assert.notEqual(ctx.nwsClient['example.org'], old);
  assert.equal(retries, 0);
});

test('the list that comes during playback is merged and Lampa does not rebuild the page', () => {
  const ctx = client('a');
  const requests = [];
  let rebuilt = 0, looked = 0, playing = true;
  const { Lampa } = ctx;
  Lampa.Arrays = {};
  Lampa.Storage.field = () => false; // no CUB account: our own sync works
  Lampa.Storage.set('favorite', { card: [{ id: 1 }], history: [1] });
  Lampa.Favorite = { read(silent) { if (!silent) rebuilt++; }, get: () => [] };
  Lampa.Player = { opened: () => playing, listener: { follow() {} } };
  Lampa.Activity = { active() { looked++; return null; } }; // the row looks for its page
  Lampa.Listener = { follow() {}, send() {} };
  ctx.document = { addEventListener() {} };
  ctx.XMLHttpRequest = class {
    open(method, url) { this.url = url; }
    send() { requests.push(this); }
  };
  vm.runInContext(read('../plugins/bookmark.js').replaceAll('{token}', ''), ctx);
  const xhr = requests.shift();
  assert.ok(xhr.url.includes('/list'));
  looked = 0;
  Object.assign(xhr, { readyState: 4, status: 200, responseText: JSON.stringify({ card: [{ id: 2 }], history: [2] }) });
  xhr.onreadystatechange();
  assert.deepEqual([...Lampa.Storage.get('favorite').history].sort(), [1, 2]);
  assert.equal(looked, 0);
  assert.equal(rebuilt, 0);
});
