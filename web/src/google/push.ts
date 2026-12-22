import type { Json } from '../model/json';
import { applyOps, type Op, sameContent } from '../model/merge';
import { type Drive, DriveError, type DriveFile, ROOT_FOLDER } from './drive';
import { type Cached, FILES, readFile } from './pull';

/// The only code that writes to Drive.

export const TEST_FOLDER = 'Tagoror-pruebas';
export const BACKUP_FOLDER = 'Tagoror-copias';
const UPLOADS = 3;
const CHECKS = 6;

export interface Pushed {
  /// The file as it was last seen in Drive.
  file: Cached;
  /// Whether every change was seen there after uploading, or had already lost.
  confirmed: boolean;
}

/// Uploads these changes to notes.json, merged with what Drive has right now, and
/// looks again: only what is still there counts as uploaded. If someone wrote over
/// it, their file is merged and uploaded, up to three times.
///
/// Drive cannot be asked to write "only if nobody else has". What a computer uploads
/// between the check and the upload is replaced here, but that computer still has it
/// and puts it back on its next pass: the content is no longer the one it left.
export async function pushNotes(
  drive: Pick<Drive, 'stat' | 'readJson' | 'writeJson'>,
  file: DriveFile,
  read: Cached,
  ops: Op[],
  beforeWriting: () => Promise<void>,
): Promise<Pushed> {
  let current = read;
  let ready = false;
  let uploads = 0;
  for (let checks = 0; ; ++checks) {
    const merged: Json = applyOps(current.root, ops);
    if (sameContent(merged, current.root)) return { file: current, confirmed: true };
    if (uploads === UPLOADS || checks === CHECKS) return { file: current, confirmed: false };
    if (!ready) await beforeWriting();
    ready = true;

    const before = await drive.stat(file);
    if (!before.md5Checksum) throw new DriveError('google-error', 'archivo sin md5');
    if (before.md5Checksum !== current.md5) {
      current = await readFile(drive, before);
      continue;
    }
    const written = await drive.writeJson(file, merged);
    ++uploads;
    const after = await drive.stat(file);
    if (written.md5Checksum && after.md5Checksum === written.md5Checksum)
      return { file: { name: current.name, md5: written.md5Checksum, root: merged }, confirmed: true };
    current = await readFile(drive, after);
  }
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
