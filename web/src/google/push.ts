import type { Json } from '../model/json';
import { applyOps, type Op, sameContent } from '../model/merge';
import { type Drive, DriveError, type DriveFile, ROOT_FOLDER } from './drive';
import { type Cached, FILES, readFile } from './pull';

/// The only code that writes to Drive.

export const TEST_FOLDER = 'Tagoror-pruebas';
export const BACKUP_FOLDER = 'Tagoror-copias';
const TRIES = 5;

/// Uploads these changes to notes.json, merged with what Drive has right now. Hands
/// back the file as it ends up; without real differences nothing is uploaded.
///
/// Drive cannot be asked to write "only if nobody else has", so it is checked just
/// before. The moment in between is covered by keeping the changes for a while (see
/// pruneOps()), and by the desktop, which merges again what it still has.
export async function pushNotes(
  drive: Drive,
  file: DriveFile,
  read: Cached,
  ops: Op[],
  beforeWriting: () => Promise<void>,
): Promise<Cached> {
  let current = read;
  let ready = false;
  for (let i = 0; i < TRIES; ++i) {
    const merged: Json = applyOps(current.root, ops);
    if (sameContent(merged, current.root)) return current;
    if (!ready) await beforeWriting();
    ready = true;

    const there = await drive.stat(file);
    if (!there.md5Checksum) throw new DriveError('google-error', 'archivo sin md5');
    if (there.md5Checksum !== current.md5) {
      current = await readFile(drive, there);
      continue;
    }
    const written = await drive.writeJson(file, merged);
    return { name: current.name, md5: written.md5Checksum ?? '', root: merged };
  }
  throw new DriveError('cambia-sin-parar', file.name);
}

/// Dated copies of the synced files, outside the folder the desktop reads. If one
/// fails, so does this, and nothing is uploaded.
export async function backUp(
  drive: Drive,
  listing: Map<string, DriveFile[]>,
  stamp: string,
): Promise<void> {
  const folder = (await drive.folders(BACKUP_FOLDER))[0] ?? (await drive.createFolder(BACKUP_FOLDER));
  await Promise.all(
    Object.keys(FILES).flatMap((name) =>
      (listing.get(name) ?? []).map((f) => drive.copy(f, `${stamp} ${name}`, folder.id)),
    ),
  );
}

/// The folder to try things in, with copies of the real files. What it already has
/// stays, so it can be run again if it was cut halfway.
export async function prepareTests(drive: Drive): Promise<void> {
  const real = await drive.list((await drive.findRoot(ROOT_FOLDER)).id);
  const folder = (await drive.folders(TEST_FOLDER))[0] ?? (await drive.createFolder(TEST_FOLDER));
  const has = await drive.list(folder.id);
  await Promise.all(
    Object.keys(FILES).map(async (name) => {
      const file = real.get(name)?.[0];
      if (file && !has.has(name)) await drive.copy(file, name, folder.id);
    }),
  );
}
