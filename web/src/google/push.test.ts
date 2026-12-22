import { describe, expect, it, vi } from 'vitest';
import type { Json } from '../model/json';
import type { Op } from '../model/merge';
import { Drive } from './drive';
import { backUp, prepareTests, pushNotes } from './push';

/// A Drive in memory. `before` runs ahead of each request, to get in the middle.
function fakeDrive(before: (method: string, path: string) => void = () => {}) {
  const files = new Map<string, { id: string; name: string; parent: string; text?: string }>();
  let next = 0;
  const add = (name: string, parent: string, text?: string) => {
    const id = `id${++next}`;
    files.set(id, { id, name, parent, text });
    return id;
  };
  const calls: string[] = [];
  const show = (id: string) => {
    const f = files.get(id)!;
    return { id, name: f.name, ...(f.text === undefined ? {} : { md5Checksum: `md5:${f.text}` }) };
  };
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^.*\/drive\/v3/, '');
    before(method, path);
    calls.push(`${method} ${path}`);
    const [, , id = '', action] = path.split('/');
    const body = (init?.body ? JSON.parse(String(init.body)) : {}) as Json;
    if (method === 'PATCH') {
      expect(url.pathname).toMatch(/^\/upload\//);
      files.get(id)!.text = JSON.stringify(body);
      return Response.json(show(id));
    }
    if (action === 'copy')
      return Response.json(show(add(String(body.name), (body.parents as string[])[0]!, files.get(id)!.text)));
    if (method === 'POST') return Response.json(show(add(String(body.name), 'root')));
    if (url.searchParams.get('alt') === 'media') return new Response(files.get(id)!.text);
    if (id) return Response.json(show(id));
    const q = url.searchParams.get('q')!;
    const name = /name = '(.*?)'/.exec(q)?.[1];
    const parent = /'([^']*)' in parents/.exec(q)?.[1];
    return Response.json({
      files: [...files.values()]
        .filter((f) => (!name || f.name === name) && (!parent || f.parent === parent))
        .map((f) => show(f.id)),
    });
  };
  return { drive: new Drive('t', fetcher as typeof fetch), files, add, calls };
}

const ROOT = { notes: [{ id: 'a', updated: 1, title: 'PC' }], deleted: {}, orderUpdated: 1, raiz: 'x' };
const put = (id: string, updated: number): Op => ({
  key: `n:${id}`, kind: 'put', updated, element: { id, updated, title: 'móvil' }, sent: 0,
});
function withNotes(before?: (method: string, path: string) => void) {
  const fake = fakeDrive(before);
  const text = JSON.stringify(ROOT);
  const id = fake.add('notes.json', 'carpeta', text);
  const read = { name: 'notes.json', md5: `md5:${text}`, root: ROOT };
  const now = () => JSON.parse(fake.files.get(id)!.text!) as Json;
  return { ...fake, id, read, now, file: { id, name: 'notes.json' } };
}
const nothing = async () => {};

describe('subir', () => {
  it('mezcla y deja lo que no conoce', async () => {
    const t = withNotes();
    const out = await pushNotes(t.drive, t.file, t.read, [put('b', 5)], nothing);
    expect(t.now()).toEqual({ ...ROOT, notes: [{ id: 'b', updated: 5, title: 'móvil' }, ROOT.notes[0]] });
    expect(out.root).toEqual(t.now());
    expect(t.calls).toEqual([`GET /files/${t.id}`, `PATCH /files/${t.id}`]);
  });

  it('sin diferencias no hace ni una petición', async () => {
    const t = withNotes();
    const copy = vi.fn(nothing);
    expect(await pushNotes(t.drive, t.file, t.read, [put('a', 0)], copy)).toBe(t.read);
    expect(t.calls).toEqual([]);
    expect(copy).not.toHaveBeenCalled();
  });

  it('si el PC ha subido mientras tanto, vuelve a mezclar y no pierde lo suyo', async () => {
    const t = withNotes();
    const text = JSON.stringify({ ...ROOT, notes: [{ id: 'pc', updated: 9 }, ...ROOT.notes] });
    t.files.get(t.id)!.text = text;
    await pushNotes(t.drive, t.file, t.read, [put('a', 5)], nothing);
    expect((t.now().notes as Json[]).map((n) => [n.id, n.title])).toEqual([['pc', undefined], ['a', 'móvil']]);
  });

  it('si lo que hay ahora está dañado, no sube encima', async () => {
    for (const bad of ['', '{"notes":[', '{}']) {
      const t = withNotes();
      t.files.get(t.id)!.text = bad;
      await expect(pushNotes(t.drive, t.file, t.read, [put('a', 5)], nothing)).rejects.toMatchObject({
        code: 'json-ilegible',
      });
      expect(t.files.get(t.id)!.text).toBe(bad);
    }
  });

  it('si no deja de cambiar, lo deja para luego', async () => {
    let n = 1;
    const t = withNotes((method, path) => {
      if (method === 'GET' && path.startsWith('/files/'))
        t.files.get(t.id)!.text = JSON.stringify({ ...ROOT, orderUpdated: ++n });
    });
    await expect(pushNotes(t.drive, t.file, t.read, [put('a', 5)], nothing)).rejects.toMatchObject({
      code: 'cambia-sin-parar',
    });
    expect(t.calls.some((c) => c.startsWith('PATCH'))).toBe(false);
  });

  it('si falla la copia previa, no sube', async () => {
    const t = withNotes();
    const fail = () => Promise.reject(new Error('sin copia'));
    await expect(pushNotes(t.drive, t.file, t.read, [put('a', 5)], fail)).rejects.toThrow('sin copia');
    expect(t.now()).toEqual(ROOT);
  });
});

describe('copias y pruebas', () => {
  it('copia los JSON con fecha fuera de la carpeta Tagoror', async () => {
    const t = fakeDrive();
    const root = t.add('Tagoror', 'root');
    t.add('notes.json', root, 'uno');
    t.add('events.json', root, 'dos');
    t.add('images', root);
    await backUp(t.drive, await t.drive.list(root), '2026-12-22 21.30');
    const folder = [...t.files.values()].find((f) => f.name === 'Tagoror-copias')!;
    const copies = [...t.files.values()].filter((f) => f.parent === folder.id);
    expect(copies.map((f) => [f.name, f.text]).sort()).toEqual([
      ['2026-12-22 21.30 events.json', 'dos'],
      ['2026-12-22 21.30 notes.json', 'uno'],
    ]);
    expect((await t.drive.list(root)).size).toBe(3);
  });

  it('prepara la carpeta de pruebas sin tocar la real, y repetirlo no pisa nada', async () => {
    const t = fakeDrive();
    const root = t.add('Tagoror', 'root');
    t.add('notes.json', root, 'uno');
    await prepareTests(t.drive);
    const folder = [...t.files.values()].find((f) => f.name === 'Tagoror-pruebas')!;
    const copy = [...t.files.values()].find((f) => f.parent === folder.id)!;
    expect(copy.text).toBe('uno');
    copy.text = 'cambiado';
    await prepareTests(t.drive);
    expect([...t.files.values()].filter((f) => f.parent === folder.id)).toEqual([copy]);
    expect(copy.text).toBe('cambiado');
    expect(t.calls.some((c) => c.startsWith('PATCH'))).toBe(false);
  });
});
