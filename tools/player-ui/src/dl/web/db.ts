// The browser's side of the downloads (web/engine.ts): one IndexedDB database, shared with the service worker
// (tools/abr/dl-sw.js), which serves the files from it under /__mxw/. Both open it with the same version and the
// same stores, so whichever comes first makes them:
//   kv      'state' -> the engine's list (items, groups, pictures, settings), 'client' -> this install's id
//   files   <item id> -> { size, piece, type }: a finished file, the worker serves only these
//   pieces  [<item id>, <n>] -> Blob: bytes n*piece .. (n+1)*piece-1 of the file (the last one shorter)
//   assets  'img/<name>' | 'sub/<name>' -> { type, blob }: posters, stills, logos and subtitles for offline screens

export const DB_NAME = 'movixio-dl';
const DB_VERSION = 1;
const STORES = ['kv', 'files', 'pieces', 'assets'];

let opening: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    let r: IDBOpenDBRequest;
    try {
      r = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    r.onupgradeneeded = () => {
      const db = r.result;
      STORES.forEach((s) => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); });
    };
    r.onsuccess = () => {
      const db = r.result;
      // a newer version elsewhere (another tab of a later build): let it go, the next call opens again
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('indexedDB blocked'));
  });
  opening.catch(() => { opening = null; });
  return opening;
}

function done<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function finished(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('transaction aborted'));
  });
}

export async function get<T = any>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return done(db.transaction(store, 'readonly').objectStore(store).get(key)) as Promise<T | undefined>;
}

export async function put(store: string, key: IDBValidKey, value: any): Promise<void> {
  const db = await openDb();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).put(value, key);
  return finished(t);
}

export async function del(store: string, key: IDBValidKey | IDBKeyRange): Promise<void> {
  const db = await openDb();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).delete(key);
  return finished(t);
}

export async function keys(store: string, range?: IDBKeyRange): Promise<IDBValidKey[]> {
  const db = await openDb();
  return done(db.transaction(store, 'readonly').objectStore(store).getAllKeys(range));
}

/** Every piece of one file: [id, 0] .. [id, +inf]. */
export function piecesOf(id: string): IDBKeyRange {
  return IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
}

/** A file's pieces and its entry go together (a delete, a start over). */
export async function dropFile(id: string): Promise<void> {
  const db = await openDb();
  const t = db.transaction(['pieces', 'files'], 'readwrite');
  t.objectStore('pieces').delete(piecesOf(id));
  t.objectStore('files').delete(id);
  return finished(t);
}
