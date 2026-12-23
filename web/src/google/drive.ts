/// Access to the Tagoror folder in Drive. The desktop app creates that folder when
/// it is missing; this one never does, and it only writes through push.ts and photos.ts.

import { isObject, type Json } from '../model/json';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FILE_FIELDS = 'id,name,md5Checksum,modifiedTime,mimeType';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const ROOT_FOLDER = 'Tagoror';
const TIMEOUT_MS = 60_000;
/// A photo on a bad connection.
const UPLOAD_MS = 180_000;

export type DriveErrorCode =
  | 'token-caducado'
  | 'sin-conexion'
  | 'google-error'
  | 'carpeta-no-visible'
  | 'varias-carpetas'
  | 'falta-archivo'
  | 'archivo-repetido'
  | 'json-ilegible'
  | 'ya-existe'
  | 'drive-lleno';

export class DriveError extends Error {
  constructor(readonly code: DriveErrorCode, detail = '') {
    super(detail || code);
    this.name = 'DriveError';
  }
}

export interface DriveFile {
  id: string;
  name: string;
  md5Checksum?: string;
  modifiedTime?: string;
  mimeType?: string;
}

/// A body that is not JSON.
interface Raw {
  body: Blob;
  type: string;
}

export class Drive {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /// Which account this is: with the wrong one the folder is missing too, and
  /// that must not be mistaken for a permission problem.
  async account(): Promise<string> {
    const about = await this.json('/about', { fields: 'user(emailAddress,displayName)' });
    const user = isObject(about.user) ? about.user : {};
    return String(user.emailAddress ?? user.displayName ?? '');
  }

  /// Folders with this name; Drive allows several.
  folders(name: string, parent = 'root'): Promise<DriveFile[]> {
    return this.query(
      `name = '${name}' and mimeType = '${FOLDER_MIME}' and '${parent}' in parents and trashed = false`,
    );
  }

  async findRoot(name = ROOT_FOLDER): Promise<DriveFile> {
    const found = await this.folders(name);
    if (found.length > 1) throw new DriveError('varias-carpetas', String(found.length));
    if (found[0]) return found[0];
    // Whether anything at all is visible tells "another account or no folder yet"
    // from "this client cannot see what the desktop one created".
    const visible = await this.query('trashed = false');
    throw new DriveError('carpeta-no-visible', String(visible.length));
  }

  /// What a folder holds, by name. Drive allows repeated names, so each one has a
  /// list: which of two is the good one is not for this code to guess.
  async list(folderId: string): Promise<Map<string, DriveFile[]>> {
    const out = new Map<string, DriveFile[]>();
    for (const f of await this.query(`'${folderId}' in parents and trashed = false`))
      out.set(f.name, [...(out.get(f.name) ?? []), f]);
    return out;
  }

  /// The parsed file. Anything that is not a readable JSON object is an error,
  /// never an empty file.
  async readJson(file: DriveFile): Promise<Json> {
    const bytes = await this.download(file);
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw new DriveError('json-ilegible', file.name);
    }
    if (!isObject(value)) throw new DriveError('json-ilegible', file.name);
    return value;
  }

  download(file: DriveFile): Promise<ArrayBuffer> {
    return this.get(`/files/${encodeURIComponent(file.id)}`, { alt: 'media' }, (r) =>
      r.arrayBuffer(),
    );
  }

  /// One file as it is now, to know whether it changed since it was read.
  async stat(file: DriveFile): Promise<DriveFile> {
    const now = await this.json(`/files/${encodeURIComponent(file.id)}`, {
      fields: `${FILE_FIELDS},trashed`,
    });
    if (now.trashed === true) throw new DriveError('falta-archivo', file.name);
    return now as unknown as DriveFile;
  }

  async createFolder(name: string, parent?: string): Promise<DriveFile> {
    return (await this.json('/files', { fields: FILE_FIELDS }, 'POST', {
      name,
      mimeType: FOLDER_MIME,
      ...(parent && { parents: [parent] }),
    })) as unknown as DriveFile;
  }

  /// Copied by Drive itself, byte by byte; the original is not touched.
  async copy(file: DriveFile, name: string, folderId: string, id?: string): Promise<DriveFile> {
    const url = `/files/${encodeURIComponent(file.id)}/copy`;
    return (await this.json(url, { fields: FILE_FIELDS }, 'POST', {
      name,
      parents: [folderId],
      ...(id && { id }),
    })) as unknown as DriveFile;
  }

  /// An id for a file still to be made. Asking twice for the same one makes it once: the
  /// second time it is 'ya-existe', also when the first answer never arrived.
  async newId(): Promise<string> {
    const { ids } = await this.json('/files/generateIds', { count: '1', space: 'drive' });
    if (!Array.isArray(ids) || typeof ids[0] !== 'string')
      throw new DriveError('google-error', 'sin identificador');
    return ids[0];
  }

  /// A new file, whole or not at all.
  async create(
    file: { id: string; name: string; type: string; data: ArrayBuffer },
    folderId: string,
  ): Promise<DriveFile> {
    const { id, name, type, data } = file;
    const mark = `tagoror-${id}`;
    const about = JSON.stringify({ id, name, mimeType: type, parents: [folderId] });
    const body = new Blob([
      `--${mark}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${about}\r\n`,
      `--${mark}\r\nContent-Type: ${type}\r\n\r\n`,
      data,
      `\r\n--${mark}--`,
    ]);
    const params = { uploadType: 'multipart', fields: FILE_FIELDS };
    return (await this.json(`${UPLOAD}/files`, params, 'POST', {
      body,
      type: `multipart/related; boundary=${mark}`,
    })) as unknown as DriveFile;
  }

  /// Replaces the content. Only push.ts calls it, with something already merged.
  async writeJson(file: DriveFile, root: Json): Promise<DriveFile> {
    const url = `${UPLOAD}/files/${encodeURIComponent(file.id)}`;
    const params = { uploadType: 'media', fields: FILE_FIELDS };
    return (await this.json(url, params, 'PATCH', root)) as unknown as DriveFile;
  }

  private async query(q: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken = '';
    do {
      const params: Record<string, string> = {
        q,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        spaces: 'drive',
        pageSize: '1000',
      };
      if (pageToken) params.pageToken = pageToken;
      const page = await this.json('/files', params);
      if (!Array.isArray(page.files)) throw new DriveError('google-error', 'listado sin archivos');
      out.push(...(page.files as DriveFile[]));
      pageToken = typeof page.nextPageToken === 'string' ? page.nextPageToken : '';
    } while (pageToken);
    return out;
  }

  private async json(
    path: string,
    params: Record<string, string>,
    method = 'GET',
    body?: Json | Raw,
  ): Promise<Json> {
    const value: unknown = await this.get(path, params, (r) => r.json(), method, body);
    if (!isObject(value)) throw new DriveError('google-error', 'respuesta inesperada');
    return value;
  }

  /// The body is read in here too: a connection cut halfway is a failed download.
  private async get<T>(
    path: string,
    params: Record<string, string>,
    read: (r: Response) => Promise<T>,
    method = 'GET',
    body?: Json | Raw,
  ): Promise<T> {
    let response: Response;
    const raw = body?.body instanceof Blob ? (body as Raw) : undefined;
    try {
      response = await this.fetcher(`${path.startsWith('/') ? API : ''}${path}?${new URLSearchParams(params)}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(body ? { 'Content-Type': raw?.type ?? 'application/json; charset=UTF-8' } : {}),
        },
        body: raw?.body ?? (body && JSON.stringify(body, null, 4)),
        cache: 'no-store',
        signal: AbortSignal.timeout(raw ? UPLOAD_MS : TIMEOUT_MS),
      });
      if (response.ok) return await read(response);
    } catch {
      throw new DriveError('sin-conexion');
    }
    if (response.status === 401) throw new DriveError('token-caducado');
    if (response.status === 409) throw new DriveError('ya-existe');
    const answer: unknown = await response.json().catch(() => null);
    const error = isObject(answer) && isObject(answer.error) ? answer.error : {};
    if (JSON.stringify(error).includes('storageQuotaExceeded')) throw new DriveError('drive-lleno');
    throw new DriveError('google-error', String(error.message ?? response.status));
  }
}
