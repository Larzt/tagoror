import { describe, expect, it } from 'vitest';
import { addPic } from '../model/pictures';
import { Drive } from './drive';
import { uploadPhoto } from './photos';

/// images/ in memory. `cut` loses that many answers after doing what was asked.
function folder(cut = 0) {
  const files = new Map<string, { id: string; name: string; bytes: string; parents: string[] }>();
  const asked: string[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^.*\/v3/, '');
    asked.push(`${init?.method} ${path}`);
    if (path === '/files/generateIds') return Response.json({ ids: ['nuevo'] });
    if (init?.method === 'GET') {
      const f = files.get(path.slice(7));
      return f ? Response.json({ id: f.id, name: f.name }) : Response.json({}, { status: 404 });
    }
    let made: { id: string; name: string; parents: string[] };
    let bytes: string;
    if (path.endsWith('/copy')) {
      made = JSON.parse(String(init!.body)) as typeof made;
      bytes = `copia de ${path.split('/')[2]}`;
    } else {
      expect(url.searchParams.get('uploadType')).toBe('multipart');
      const type = new Headers(init!.headers).get('Content-Type')!;
      const mark = /^multipart\/related; boundary=(.+)$/.exec(type)![1]!;
      const parts = (await (init!.body as Blob).text()).split(`--${mark}`);
      expect(parts.at(-1)).toBe('--');
      made = JSON.parse(parts[1]!.split('\r\n\r\n')[1]!) as typeof made;
      bytes = parts[2]!.split('\r\n\r\n')[1]!.replace(/\r\n$/, '');
      expect(parts[2]).toContain('Content-Type: image/jpeg');
    }
    if (files.has(made.id)) return Response.json({ error: { message: 'existe' } }, { status: 409 });
    files.set(made.id, { ...made, bytes });
    if (cut-- > 0) throw new TypeError('cortado');
    return Response.json({ id: made.id, name: made.name });
  };
  return { drive: new Drive('t', fetcher as typeof fetch), files, asked };
}
const op = { ...addPic({ id: 'a' }, 'a-1.jpg', 1), file: 'nuevo' };
const photo = { name: 'a-1.jpg', type: 'image/jpeg', data: new TextEncoder().encode('bytes\r\n\0 de la foto').buffer as ArrayBuffer };

describe('subir una foto', () => {
  it('sube los bytes tal cual, a su carpeta y con su nombre', async () => {
    const t = folder();
    expect(await t.drive.newId()).toBe('nuevo');
    expect(await uploadPhoto(t.drive, 'images', op, photo)).toEqual({ id: 'nuevo', name: 'a-1.jpg' });
    expect([...t.files.values()]).toEqual([
      { id: 'nuevo', name: 'a-1.jpg', mimeType: 'image/jpeg', parents: ['images'], bytes: 'bytes\r\n\0 de la foto' },
    ]);
  });
  it('si se corta la respuesta, el segundo intento no hace otro archivo', async () => {
    for (const source of [photo, { id: 'otra', name: 'b-1.png' }]) {
      const t = folder(1);
      await expect(uploadPhoto(t.drive, 'images', op, source)).rejects.toMatchObject({ code: 'sin-conexion' });
      expect(await uploadPhoto(t.drive, 'images', op, source)).toMatchObject({ id: 'nuevo' });
      expect(t.files.size).toBe(1);
    }
  });
  it('dice que Drive está lleno', async () => {
    const full = async () =>
      Response.json({ error: { message: 'x', errors: [{ reason: 'storageQuotaExceeded' }] } }, { status: 403 });
    await expect(uploadPhoto(new Drive('t', full), 'images', op, photo)).rejects.toMatchObject({ code: 'drive-lleno' });
  });
});
