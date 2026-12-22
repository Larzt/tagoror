import type { Cached } from '../google/pull';

/// What was read last, to open the app without a connection. Drive is the good
/// copy: iOS may delete this whenever it wants.

export interface Meta {
  account: string;
  /// When Drive was last read in full.
  readAt: number;
}
export interface CachedImage {
  name: string;
  md5: string;
  type: string;
  data: ArrayBuffer;
}

const NAME = 'tagoror';
const VERSION = 1;
const STORES = ['files', 'images', 'meta'];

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
      request.result.createObjectStore('files', { keyPath: 'name' });
      request.result.createObjectStore('images', { keyPath: 'name' });
      request.result.createObjectStore('meta');
    };
    request.onsuccess = () => {
      // iOS closes it behind the app's back after a while in the background.
      request.result.onclose = () => (opening = null);
      resolve(request.result);
    };
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
  });
  return opening;
}

export async function load(): Promise<{ files: Cached[]; meta: Meta | undefined }> {
  const tx = (await open()).transaction(['files', 'meta']);
  const [files, meta] = await Promise.all([
    result(tx.objectStore('files').getAll() as IDBRequest<Cached[]>),
    result(tx.objectStore('meta').get('meta') as IDBRequest<Meta | undefined>),
  ]);
  return { files, meta };
}

/// All or nothing. `replace` first empties what belonged to another account.
export async function save(files: Cached[], meta: Meta, replace: boolean): Promise<void> {
  const tx = (await open()).transaction(STORES, 'readwrite');
  if (replace) for (const s of STORES) tx.objectStore(s).clear();
  for (const f of files) tx.objectStore('files').put(f);
  tx.objectStore('meta').put(meta, 'meta');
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
