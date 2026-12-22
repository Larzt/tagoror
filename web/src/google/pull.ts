import { isObject, type Json } from '../model/json';
import { type Drive, DriveError, type DriveErrorCode, type DriveFile } from './drive';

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
  folderId: string;
  listing: Map<string, DriveFile[]>;
  /// Only those that changed.
  files: Cached[];
  /// Files that could not be read: what was cached of them stays.
  problems: Problem[];
}

export async function pull(drive: Drive, cached: ReadonlyMap<string, Cached>): Promise<Pulled> {
  const folder = await drive.findRoot();
  const listing = await drive.list(folder.id);
  const files: Cached[] = [];
  const problems: Problem[] = [];

  await Promise.all(
    Object.entries(FILES).map(async ([name, list]) => {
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
        const root = await drive.readJson(there);
        if (!Array.isArray(root[list]) || !(root[list] as unknown[]).every(isObject))
          throw new DriveError('json-ilegible', name);
        files.push({ name, md5, root });
      } catch (e) {
        if (!(e instanceof DriveError) || e.code === 'token-caducado') throw e;
        problems.push({ name, code: e.code });
      }
    }),
  );
  return { folderId: folder.id, listing, files, problems };
}
