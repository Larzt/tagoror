/// Read-only access to the Tagoror folder in Drive. Every request is a GET: the
/// desktop app creates the folder when it is missing, this one never does.

const API = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const ROOT_FOLDER = 'Tagoror';
const TIMEOUT_MS = 60_000;

export type DriveErrorCode =
  | 'token-caducado'
  | 'sin-conexion'
  | 'google-error'
  | 'carpeta-no-visible'
  | 'varias-carpetas'
  | 'falta-archivo'
  | 'archivo-repetido'
  | 'json-ilegible';

export class DriveError extends Error {
  constructor(readonly code: DriveErrorCode, detail = '') {
    super(detail || code);
    this.name = 'DriveError';
  }
}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

export type JsonObject = Record<string, unknown>;

export function isObject(v: unknown): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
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

  async findRoot(): Promise<DriveFile> {
    const found = await this.query(
      `name = '${ROOT_FOLDER}' and mimeType = '${FOLDER_MIME}' and 'root' in parents and trashed = false`,
    );
    if (found.length > 1) throw new DriveError('varias-carpetas', String(found.length));
    if (found[0]) return found[0];
    // Whether anything at all is visible tells "another account or no folder yet"
    // from "this client cannot see what the desktop one created".
    const visible = await this.query('trashed = false');
    throw new DriveError('carpeta-no-visible', String(visible.length));
  }

  /// Drive allows repeated names, so finding two is an error and not a choice.
  async findFile(folderId: string, name: string): Promise<DriveFile> {
    const all = await this.query(`'${folderId}' in parents and trashed = false`);
    const found = all.filter((f) => f.name === name);
    if (found.length > 1) throw new DriveError('archivo-repetido', name);
    if (!found[0]) throw new DriveError('falta-archivo', name);
    return found[0];
  }

  /// The parsed file. Anything that is not a readable JSON object is an error,
  /// never an empty file.
  async readJson(file: DriveFile): Promise<JsonObject> {
    const bytes = await this.get(`/files/${encodeURIComponent(file.id)}`, { alt: 'media' }, (r) =>
      r.arrayBuffer(),
    );
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw new DriveError('json-ilegible', file.name);
    }
    if (!isObject(value)) throw new DriveError('json-ilegible', file.name);
    return value;
  }

  private async query(q: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken = '';
    do {
      const params: Record<string, string> = {
        q,
        fields: 'nextPageToken,files(id,name,modifiedTime)',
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

  private async json(path: string, params: Record<string, string>): Promise<JsonObject> {
    const value: unknown = await this.get(path, params, (r) => r.json());
    if (!isObject(value)) throw new DriveError('google-error', 'respuesta inesperada');
    return value;
  }

  /// The body is read in here too: a connection cut halfway is a failed download.
  private async get<T>(
    path: string,
    params: Record<string, string>,
    read: (r: Response) => Promise<T>,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(`${API}${path}?${new URLSearchParams(params)}`, {
        headers: { Authorization: `Bearer ${this.token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return await read(response);
    } catch {
      throw new DriveError('sin-conexion');
    }
    if (response.status === 401) throw new DriveError('token-caducado');
    const body: unknown = await response.json().catch(() => null);
    const error = isObject(body) && isObject(body.error) ? body.error : {};
    throw new DriveError('google-error', String(error.message ?? response.status));
  }
}

/// The notes' titles, in the file's order.
export function noteTitles(root: JsonObject): string[] {
  if (!Array.isArray(root.notes)) throw new DriveError('json-ilegible', 'notes.json');
  return root.notes.map((n: unknown) => {
    const title = isObject(n) && typeof n.title === 'string' ? n.title.trim() : '';
    return title || 'Sin título';
  });
}
