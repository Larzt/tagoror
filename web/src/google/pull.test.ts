import { describe, expect, it } from 'vitest';
import { Drive } from './drive';
import { type Cached, pull } from './pull';

/// A Drive with these files; a string is served as it is.
function driveWith(content: Record<string, unknown>, extra: object[] = []) {
  const downloads: string[] = [];
  const fetcher = async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.searchParams.get('alt') === 'media') {
      const name = decodeURIComponent(url.pathname.split('/').at(-1)!);
      downloads.push(name);
      const c = content[name];
      if (c instanceof Response) return c;
      return new Response(typeof c === 'string' ? c : JSON.stringify(c));
    }
    if (url.searchParams.get('q')!.startsWith('name ='))
      return Response.json({ files: [{ id: 'carpeta', name: 'Tagoror' }] });
    const files = Object.keys(content).map((name) => ({ id: name, name, md5Checksum: `md5-${name}` }));
    return Response.json({ files: [...files, ...extra] });
  };
  return { drive: new Drive('t', fetcher as typeof fetch), downloads };
}
const cache = (...list: Cached[]) => new Map(list.map((c) => [c.name, c]));

describe('pull', () => {
  it('trae los archivos con sus campos desconocidos, y no pide los que no existen', async () => {
    const root = { notes: [{ id: 'a', futuro: 1 }], raiz: { x: 1 } };
    const { drive } = driveWith({ 'notes.json': root });
    const out = await pull(drive, cache());
    expect(out.files).toEqual([{ name: 'notes.json', md5: 'md5-notes.json', root }]);
    expect(out.problems).toEqual([]);
  });

  it('no descarga lo que no ha cambiado', async () => {
    const { drive, downloads } = driveWith({ 'notes.json': { notes: [] } });
    const out = await pull(drive, cache({ name: 'notes.json', md5: 'md5-notes.json', root: {} }));
    expect(downloads).toEqual([]);
    expect(out.files).toEqual([]);
  });

  it('un archivo ilegible se avisa y no impide leer los demás', async () => {
    for (const bad of ['{"events":[', '{}', '{"events":{}}', '{"events":[1]}']) {
      const { drive } = driveWith({ 'notes.json': { notes: [] }, 'events.json': bad });
      const out = await pull(drive, cache());
      expect(out.files.map((f) => f.name)).toEqual(['notes.json']);
      expect(out.problems).toEqual([{ name: 'events.json', code: 'json-ilegible' }]);
    }
  });

  it('uno que estaba y ha desaparecido no cuenta como vacío', async () => {
    const { drive } = driveWith({ 'notes.json': { notes: [] } });
    const out = await pull(drive, cache({ name: 'events.json', md5: 'x', root: { events: [] } }));
    expect(out.problems).toEqual([{ name: 'events.json', code: 'falta-archivo' }]);
  });

  it('no elige entre dos con el mismo nombre', async () => {
    const { drive, downloads } = driveWith({ 'notes.json': { notes: [] } }, [
      { id: 'otro', name: 'notes.json', md5Checksum: 'z' },
    ]);
    expect((await pull(drive, cache())).problems).toEqual([
      { name: 'notes.json', code: 'archivo-repetido' },
    ]);
    expect(downloads).toEqual([]);
  });

  it('si el token caduca, para todo', async () => {
    const { drive } = driveWith({ 'notes.json': new Response('', { status: 401 }) });
    await expect(pull(drive, cache())).rejects.toMatchObject({ code: 'token-caducado' });
  });
});
