import type { Photo } from '../local/db';
import type { Pic } from '../model/pictures';
import { type Drive, DriveError, type DriveFile } from './drive';

/// Puts the file of an image in images/. Always the same bytes under the same name, however
/// many times it takes, and no file is ever replaced or deleted.
export async function uploadPhoto(
  drive: Drive,
  folder: string,
  op: Pic & { file: string },
  /// What was added here, or the file in Drive it is a copy of.
  source: Photo | DriveFile,
): Promise<DriveFile> {
  try {
    if ('data' in source) return await drive.create({ ...source, id: op.file, name: op.name }, folder);
    return await drive.copy(source, op.name, folder, op.file);
  } catch (e) {
    // The id is only used for this one: an earlier try did arrive, and its answer did not.
    if (e instanceof DriveError && e.code === 'ya-existe')
      return drive.stat({ id: op.file, name: op.name });
    throw e;
  }
}

/// The folder the desktop looks in, made if it is not there yet, as it does.
export async function photoFolder(drive: Drive, root: string): Promise<DriveFile> {
  const { id } = await drive.findRoot(root);
  return (await drive.folders('images', id))[0] ?? (await drive.createFolder('images', id));
}
