import { isObject, type Json } from '../model/json';
import { type Drive, DriveError, type DriveErrorCode, type DriveFile, ROOT_FOLDER } from './drive';

/// One read of the synced files. No writes, here or in Drive: the caller keeps
/// what comes back.

/// Each file with the list it cannot be without.
export const FILES: Record<string, string> = {
  'notes.json': 'notes',
  'birthdays.json': 'birthdays',
  'events.json': 'events',
  'tracking.json': 'sessions',
  'collections.json': 'collections',
};

export interface Cached {
  name: string;
  md5: string;
  root: Json;
}
export interface Problem {
  name: string;
  code: DriveErrorCode;
}
export interface Pulled {
  listing: Map<string, DriveFile[]>;
  /// Only those that changed.
  files: Cached[];
  /// Files that could not be read: what was cached of them stays.
  problems: Problem[];
}

/// A file, checked: without its list it is damaged, not empty.
export async function readFile(drive: Pick<Drive, 'readJson'>, file: DriveFile): Promise<Cached> {
  const root = await drive.readJson(file);
  const list = root[FILES[file.name]!];
  if (!Array.isArray(list) || !list.every(isObject))
    throw new DriveError('json-ilegible', file.name);
  return { name: file.name, md5: file.md5Checksum ?? '', root };
}

export async function pull(
  drive: Drive,
  cached: ReadonlyMap<string, Cached>,
  folderName = ROOT_FOLDER,
): Promise<Pulled> {
  const folder = await drive.findRoot(folderName);
  const listing = await drive.list(folder.id);
  const files: Cached[] = [];
  const problems: Problem[] = [];

  await Promise.all(
    Object.keys(FILES).map(async (name) => {
      try {
        const [there, another] = listing.get(name) ?? [];
        if (another) throw new DriveError('archivo-repetido', name);
        if (!there) {
          // The desktop uploads the others only once they exist; but one that was
          // here and is gone is not an empty one.
          if (name === 'notes.json' || cached.has(name)) throw new DriveError('falta-archivo', name);
          return;
        }
        const md5 = there.md5Checksum ?? '';
        if (md5 && cached.get(name)?.md5 === md5) return;
        files.push(await readFile(drive, there));
      } catch (e) {
        if (!(e instanceof DriveError) || e.code === 'token-caducado') throw e;
        problems.push({ name, code: e.code });
      }
    }),
  );
  return { listing, files, problems };
}
