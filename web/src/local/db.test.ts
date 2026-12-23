import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Op } from '../model/merge';
import * as db from './db';

const file = (name: string, md5: string) => ({ name, md5, root: { notes: [], futuro: [1] } });
const picture = (name: string) => ({ name, md5: 'm', type: 'image/png', data: new ArrayBuffer(2) });

describe('caché local', () => {
  beforeEach(() => db.clear());

  it('guarda y devuelve los archivos enteros', async () => {
    await db.save([file('notes.json', '1')], { account: 'a@example.com', readAt: 5 }, false);
    expect(await db.load()).toEqual({
      files: [file('notes.json', '1')],
      meta: { account: 'a@example.com', readAt: 5 },
      ops: [],
      losses: [],
      photos: [],
    });
  });

  it('al leer de nuevo solo cambia lo que llega', async () => {
    const meta = { account: 'a@example.com', readAt: 5 };
    await db.save([file('events.json', '1'), file('notes.json', '1')], meta, false);
    await db.save([file('notes.json', '2')], meta, false);
    expect((await db.load()).files.map((f) => f.name + f.md5)).toEqual(['events.json1', 'notes.json2']);
  });

  it('con otra cuenta no queda nada de la anterior', async () => {
    await db.save([file('events.json', '1')], { account: 'a@example.com', readAt: 5 }, false);
    await db.saveImage(picture('x.png'));
    await db.save([file('notes.json', '1')], { account: 'b@example.com', readAt: 6 }, true);
    expect((await db.load()).files.map((f) => f.name)).toEqual(['notes.json']);
    expect(await db.image('x.png')).toBeUndefined();
  });

  it('olvida las imágenes que ya no están en Drive', async () => {
    await db.saveImage(picture('a.png'));
    await db.saveImage(picture('b.png'));
    await db.keepImages(new Set(['b.png']));
    expect(await db.image('a.png')).toBeUndefined();
    expect((await db.image('b.png'))?.type).toBe('image/png');
  });

  it('guarda los cambios sin subir, y no olvida uno posterior al que se subió', async () => {
    const op = (updated: number): Op => ({ key: 'n:a', kind: 'del', updated, sent: 0 });
    await db.saveOps([op(1)]);
    await db.saveOps([op(2)]);
    await db.saveOps([], [op(1)]);
    expect((await db.load()).ops).toEqual([op(2)]);
    await db.saveOps([], [op(2)]);
    expect((await db.load()).ops).toEqual([]);
  });

  it('guarda lo que ha perdido a la vez que olvida el cambio, y se va con la cuenta', async () => {
    const op: Op = { key: 'n:a', kind: 'del', updated: 1, sent: 0 };
    const loss = { id: 'n:a 1', key: 'n:a', at: 2, kind: 'kept', element: null, winner: { id: 'a' } } as const;
    await db.saveOps([op]);
    await db.saveOps([], [op], [loss]);
    await db.saveOps([], [], [loss]);
    expect(await db.load()).toMatchObject({ ops: [], losses: [loss] });
    await db.dropLoss(loss.id);
    expect((await db.load()).losses).toEqual([]);
    await db.saveOps([], [], [loss]);
    await db.save([], { account: 'b@example.com', readAt: 6 }, true);
    expect((await db.load()).losses).toEqual([]);
  });

  it('guarda la foto y su cambio a la vez, y al subir pasa a ser una copia más', async () => {
    const op = { key: 'g:a-1.jpg', kind: 'pic', updated: 1, sent: 0, ready: false } as Op;
    const data = new Uint8Array([1, 2, 3]).buffer;
    await db.savePhotos([{ name: 'a-1.jpg', type: 'image/jpeg', data }], [op]);
    expect(await db.load()).toMatchObject({ ops: [op], photos: ['a-1.jpg'] });
    expect(await db.photoSizes()).toEqual({ count: 1, bytes: 3 });
    await db.keepImages(new Set());
    await db.renamePhoto(op, { ...op, key: 'g:a-2.jpg' }, 'a-1.jpg', 'a-2.jpg');
    expect(await db.load()).toMatchObject({ ops: [{ key: 'g:a-2.jpg' }], photos: ['a-2.jpg'] });
    expect(new Uint8Array((await db.photo('a-2.jpg'))!.data)).toEqual(new Uint8Array([1, 2, 3]));
    await db.photoArrived({ ...op, key: 'g:a-2.jpg' }, 'a-2.jpg', 'md5');
    expect((await db.load()).photos).toEqual([]);
    expect(await db.image('a-2.jpg')).toMatchObject({ md5: 'md5', type: 'image/jpeg' });
  });

  it('sin sitio, suelta las descargadas; y si aun así no cabe, no guarda ni la foto ni el cambio', async () => {
    const op = { key: 'g:a-1.jpg', kind: 'pic', updated: 1, sent: 0 } as Op;
    const one = { name: 'a-1.jpg', type: 'image/jpeg', data: new ArrayBuffer(2) };
    const real = IDBObjectStore.prototype.put;
    let room = 1;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
      if (this.name === 'photos' && room-- > 0) throw new DOMException('lleno', 'QuotaExceededError');
      return k === undefined ? real.call(this, v) : real.call(this, v, k);
    });
    await db.saveImage(picture('x.png'));
    await db.savePhotos([one], [op]);
    expect(await db.image('x.png')).toBeUndefined();
    expect((await db.load()).photos).toEqual(['a-1.jpg']);
    await db.clear();
    room = 9;
    await expect(db.savePhotos([one], [op])).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(await db.load()).toMatchObject({ photos: [], ops: [] });
    put.mockRestore();
  });

  it('actualiza la base de la fase 2 sin perder lo guardado', async () => {
    await db.load();
    vi.resetModules();
    vi.stubGlobal('indexedDB', new IDBFactory());
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('tagoror', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('files', { keyPath: 'name' }).put(file('notes.json', '1'));
        request.result.createObjectStore('images', { keyPath: 'name' });
        request.result.createObjectStore('meta').put({ account: 'a', readAt: 1 }, 'meta');
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    const fresh = await import('./db');
    expect(await fresh.load()).toEqual({
      files: [file('notes.json', '1')],
      meta: { account: 'a', readAt: 1 },
      ops: [],
      losses: [],
      photos: [],
    });
    vi.unstubAllGlobals();
  });

  it('actualiza la de la fase 3 con sus cambios sin subir, y esa versión ya no la abre', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', new IDBFactory());
    const op: Op = { key: 'n:a', kind: 'del', updated: 1, sent: 0 };
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('tagoror', 2);
      request.onupgradeneeded = () => {
        for (const name of ['files', 'images']) request.result.createObjectStore(name, { keyPath: 'name' });
        request.result.createObjectStore('meta').put({ account: 'a', readAt: 1, modo: 'real', backedUp: 7 }, 'meta');
        request.result.createObjectStore('ops', { keyPath: 'key' }).put(op);
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    const got = await (await import('./db')).load();
    expect([got.ops, got.meta?.modo, got.meta?.backedUpFor]).toEqual([[op], 'real', undefined]);
    await expect(
      new Promise((resolve, reject) => {
        const old = indexedDB.open('tagoror', 3);
        old.onsuccess = resolve;
        old.onerror = () => reject(old.error);
      }),
    ).rejects.toMatchObject({ name: 'VersionError' });
    vi.unstubAllGlobals();
  });

  it('espera un momento a que la versión anterior suelte la base', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', new IDBFactory());
    const old = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('tagoror', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('files', { keyPath: 'name' }).put(file('notes.json', '1'));
        request.result.createObjectStore('images', { keyPath: 'name' });
        request.result.createObjectStore('meta');
      };
      request.onsuccess = () => resolve(request.result);
    });
    const loading = (await import('./db')).load();
    setTimeout(() => old.close(), 50);
    expect((await loading).files).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
