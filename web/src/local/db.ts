import type { Cached } from '../google/pull';
import type { Loss, Op } from '../model/merge';

/// What was read last, to open the app without a connection, and the changes made
/// here that Drive does not have yet. Drive is the good copy: iOS may delete this
/// whenever it wants.

/// Which folder is used, and whether it is written to.
export type Modo = 'lectura' | 'pruebas' | 'real';

export interface Meta {
  account: string;
  /// When Drive was last read in full.
  readAt: number;
  modo?: Modo;
  /// When the copies were made before the first upload; 0 if not yet.
  backedUp?: number;
  /// For which delivery they were made: writing to more files asks for new ones.
  backedUpFor?: string;
  /// Google calendars the user has said can be written to.
  calendars?: string[];
}
export interface CachedImage {
  name: string;
  md5: string;
  type: string;
  data: ArrayBuffer;
}

const NAME = 'tagoror';
/// 3: changes to more than notes. 4: the versions that lost. A page still running the
/// previous version would drop them without a word, so it must not open this.
const VERSION = 4;
const BLOCKED_MS = 3000;
const STORES = ['files', 'images', 'meta', 'ops', 'losses'];

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const base = request.result;
      if (!base.objectStoreNames.contains('files')) {
        base.createObjectStore('files', { keyPath: 'name' });
        base.createObjectStore('images', { keyPath: 'name' });
        base.createObjectStore('meta');
      }
      if (!base.objectStoreNames.contains('ops')) base.createObjectStore('ops', { keyPath: 'key' });
      if (!base.objectStoreNames.contains('losses')) base.createObjectStore('losses', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      // iOS closes it behind the app's back after a while in the background.
      request.result.onclose = () => (opening = null);
      // Another tab brings a newer version: do not stand in its way.
      request.result.onversionchange = () => {
        request.result.close();
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
    // The previous version still holds it: usually for a moment, while its page goes
    // away. If it is another tab, work without local storage rather than wait.
    request.onblocked = () => {
      setTimeout(() => {
        if (request.readyState === 'done') return;
        opening = null;
        reject(new Error('otra pestaña usa una versión anterior'));
      }, BLOCKED_MS);
    };
  });
  return opening;
}

export async function load(): Promise<{
  files: Cached[];
  meta: Meta | undefined;
  ops: Op[];
  losses: Loss[];
}> {
  const tx = (await open()).transaction(['files', 'meta', 'ops', 'losses']);
  const [files, meta, ops, losses] = await Promise.all([
    result(tx.objectStore('files').getAll() as IDBRequest<Cached[]>),
    result(tx.objectStore('meta').get('meta') as IDBRequest<Meta | undefined>),
    result(tx.objectStore('ops').getAll() as IDBRequest<Op[]>),
    result(tx.objectStore('losses').getAll() as IDBRequest<Loss[]>),
  ]);
  return { files, meta, ops, losses };
}

/// All or nothing. `replace` first empties what belonged to another account or
/// folder, changes included.
export async function save(files: Cached[], meta: Meta, replace: boolean): Promise<void> {
  const tx = (await open()).transaction(STORES, 'readwrite');
  if (replace) for (const s of STORES) tx.objectStore(s).clear();
  for (const f of files) tx.objectStore('files').put(f);
  tx.objectStore('meta').put(meta, 'meta');
  await done(tx);
}

/// `drop` only goes if it is still that same change, not a later one. The versions that
/// lost are kept at the same time: a change is never forgotten without them.
export async function saveOps(put: Op[], drop: Op[] = [], losses: Loss[] = []): Promise<void> {
  const tx = (await open()).transaction(['ops', 'losses'], 'readwrite');
  for (const loss of losses) tx.objectStore('losses').put(loss);
  const store = tx.objectStore('ops');
  for (const op of drop) {
    const kept = await result(store.get(op.key) as IDBRequest<Op | undefined>);
    if (kept?.updated === op.updated) store.delete(op.key);
  }
  for (const op of put) store.put(op);
  await done(tx);
}

export async function dropLoss(id: string): Promise<void> {
  const tx = (await open()).transaction('losses', 'readwrite');
  tx.objectStore('losses').delete(id);
  await done(tx);
}

export async function image(name: string): Promise<CachedImage | undefined> {
  return result((await open()).transaction('images').objectStore('images').get(name));
}
export async function saveImage(value: CachedImage): Promise<void> {
  const tx = (await open()).transaction('images', 'readwrite');
  tx.objectStore('images').put(value);
  await done(tx);
}
/// Forgets the images that are no longer in Drive.
export async function keepImages(names: ReadonlySet<string>): Promise<void> {
  const tx = (await open()).transaction('images', 'readwrite');
  const store = tx.objectStore('images');
  for (const key of await result(store.getAllKeys())) if (!names.has(String(key))) store.delete(key);
  await done(tx);
}

export async function clear(): Promise<void> {
  const tx = (await open()).transaction(STORES, 'readwrite');
  for (const s of STORES) tx.objectStore(s).clear();
  await done(tx);
}
