import { describe, expect, it, vi } from 'vitest';
import { Drive, DriveError, noteTitles } from './drive';

type Handler = (url: URL) => Response | Promise<Response>;

function fake(handler: Handler) {
  const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
    handler(new URL(String(input))),
  );
  return { drive: new Drive('token-de-prueba', fetcher as typeof fetch), fetcher };
}

const files = (...list: object[]) => Response.json({ files: list });

async function codeOf(work: Promise<unknown>) {
  const error = await work.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DriveError);
  return (error as DriveError).code;
}

describe('findRoot', () => {
  it('busca la carpeta Tagoror en la raíz, solo con GET', async () => {
    const { drive, fetcher } = fake(() => files({ id: 'c1', name: 'Tagoror' }));
    expect((await drive.findRoot()).id).toBe('c1');
    const [url, init] = fetcher.mock.calls[0]!;
    const q = new URL(String(url)).searchParams.get('q');
    expect(q).toContain("name = 'Tagoror'");
    expect(q).toContain("'root' in parents");
    expect(q).toContain('trashed = false');
    expect(init?.method ?? 'GET').toBe('GET');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('si no la ve, falla sin crear nada y dice cuántos archivos ve', async () => {
    const { drive, fetcher } = fake(() => files());
    await expect(drive.findRoot()).rejects.toMatchObject({
      code: 'carpeta-no-visible',
      message: '0',
    });
    for (const [, init] of fetcher.mock.calls) expect(init?.method ?? 'GET').toBe('GET');
  });

  it('no elige entre varias', async () => {
    const { drive } = fake(() => files({ id: 'a' }, { id: 'b' }));
    expect(await codeOf(drive.findRoot())).toBe('varias-carpetas');
  });
});

describe('findFile', () => {
  it('sigue las páginas del listado, aunque una venga vacía', async () => {
    const { drive } = fake((url) =>
      url.searchParams.get('pageToken') === 'p2'
        ? files({ id: 'n', name: 'notes.json' })
        : Response.json({ files: [], nextPageToken: 'p2' }),
    );
    expect((await drive.findFile('c1', 'notes.json')).id).toBe('n');
  });

  it('avisa si falta o si está repetido', async () => {
    const none = fake(() => files({ id: 'x', name: 'events.json' })).drive;
    expect(await codeOf(none.findFile('c1', 'notes.json'))).toBe('falta-archivo');
    const two = fake(() => files({ id: '1', name: 'notes.json' }, { id: '2', name: 'notes.json' }));
    expect(await codeOf(two.drive.findFile('c1', 'notes.json'))).toBe('archivo-repetido');
  });
});

describe('readJson', () => {
  const file = { id: 'n', name: 'notes.json' };
  const read = (body: BodyInit) => fake(() => new Response(body)).drive.readJson(file);

  it('devuelve el contenido', async () => {
    expect(await read('{"notes":[],"otro":"ñ"}')).toEqual({ notes: [], otro: 'ñ' });
  });

  it('nunca toma por vacío un archivo ilegible', async () => {
    for (const body of ['', '{"notes":[', '[]', 'null', new Uint8Array([0x7b, 0xff, 0x7d])])
      expect(await codeOf(read(body))).toBe('json-ilegible');
  });
});

describe('errores de red y de Google', () => {
  it('distingue token caducado, error de Google y falta de conexión', async () => {
    const expired = fake(() => new Response('{}', { status: 401 })).drive;
    expect(await codeOf(expired.account())).toBe('token-caducado');

    const refused = fake(() =>
      Response.json({ error: { message: 'API desactivada' } }, { status: 403 }),
    ).drive;
    await expect(refused.account()).rejects.toMatchObject({
      code: 'google-error',
      message: 'API desactivada',
    });

    const offline = fake(() => Promise.reject(new TypeError('Failed to fetch'))).drive;
    expect(await codeOf(offline.account())).toBe('sin-conexion');
  });

  it('una descarga cortada a medias es un fallo, no un archivo ilegible', async () => {
    const cut = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"notes":'));
        c.error(new Error('cortado'));
      },
    });
    const { drive } = fake(() => new Response(cut));
    expect(await codeOf(drive.readJson({ id: 'n', name: 'notes.json' }))).toBe('sin-conexion');
  });
});

describe('noteTitles', () => {
  it('respeta el orden y nombra las notas sin título', () => {
    expect(noteTitles({ notes: [{ title: 'Uno' }, { title: '  ' }, {}] })).toEqual([
      'Uno',
      'Sin título',
      'Sin título',
    ]);
  });

  it('sin lista de notas, el archivo es ilegible', () => {
    expect(() => noteTitles({})).toThrow(DriveError);
  });
});
