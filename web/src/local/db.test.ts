import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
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
});
