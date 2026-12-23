import { aboutToWrite, applyOps, filesOf, isMarked, learn, type Loss, NOTES, type Op, type Pic, type Put, replaced, sameContent, type World } from '../model/merge';
import { type Drive, DriveError, type DriveFile, ROOT_FOLDER } from './drive';
import { type Cached, FILES, readFile } from './pull';

/// The only code that writes the synced files. The photos are in photos.ts.

export const TEST_FOLDER = 'Tagoror-pruebas';
export const BACKUP_FOLDER = 'Tagoror-copias';
const UPLOADS = 3;
const CHECKS = 6;

export interface Pushed {
  /// The files as they were last seen in Drive.
  files: Map<string, Cached>;
  /// Those where every change was seen after uploading, or had already lost.
  confirmed: Set<string>;
  /// Those that could not be read or written. The others went on.
  failed: DriveError[];
  /// The changes, as noteWritten() leaves them.
  batch: Op[];
  /// The changes to events with what was learned on the way: see learn().
  learned: Map<string, Op>;
}
/// What the phone has to keep, as it happens: the app may be closed at any moment.
export interface Keep {
  /// Before writing: what these changes are about to be written as.
  writing?: (ops: (Put | Pic)[]) => Promise<void>;
  /// What somebody else had really changed, and has been replaced.
  replaced?: (losses: Loss[]) => void;
}

type Writer = Pick<Drive, 'stat' | 'readJson' | 'writeJson'>;

export const worldOf = (files: ReadonlyMap<string, Cached>): World =>
  Object.fromEntries([...files].map(([name, f]) => [name, f.root]));

/// Uploads these changes, merged with what Drive has right now, and looks again: only
/// what is still there counts as uploaded.
///
/// notes.json goes first because it carries the marks of what was deleted: an element
/// is only taken out of its file once its mark is in Drive. The other way round, a
/// computer that still has it would put it back.
///
/// `files` are the ones that can be written to; the changes of the others wait.
export async function pushChanges(
  drive: Writer,
  files: ReadonlyMap<string, DriveFile>,
  read: ReadonlyMap<string, Cached>,
  batch: Op[],
  beforeWriting: () => Promise<void>,
  keep: Keep = {},
): Promise<Pushed> {
  const out: Pushed = { files: new Map(read), confirmed: new Set(), failed: [], batch, learned: new Map() };
  const usable = (name: string) => files.has(name) && read.has(name);
  let ops = batch.filter((op) => filesOf(op).every(usable));
  let copied = false;
  const prepare = async (about: (Put | Pic)[]) => {
    if (!copied) await beforeWriting();
    copied = true;
    if (!about.length) return;
    await keep.writing?.(about);
    const by = new Map(about.map((op) => [op.key, op]));
    const noted = (op: Op) => by.get(op.key) ?? op;
    ops = ops.map(noted);
    out.batch = out.batch.map(noted);
  };

  for (const name of new Set([NOTES, ...ops.flatMap(filesOf)])) {
    if (!usable(name)) continue;
    const mine = () => {
      const world = worldOf(out.files);
      ops = learn(ops, world);
      for (const op of ops) out.learned.set(op.key, op);
      return name === NOTES ? ops : ops.filter((op) => op.kind !== 'del' || isMarked(world, op));
    };
    try {
      if (await pushFile(drive, files.get(name)!, out.files, mine, prepare, keep.replaced ?? (() => {}))) out.confirmed.add(name);
    } catch (e) {
      // Without a connection, a session or its copy, there is nothing to go on with.
      const own = e instanceof DriveError && !['token-caducado', 'sin-conexion'].includes(e.code);
      if (!own || !copied) throw e;
      out.failed.push(e);
    }
  }
  return out;
}

/// One file. If someone wrote over it, theirs is merged and uploaded, up to three
/// times. Whether it was confirmed; `seen` is kept up to date.
///
/// Drive cannot be asked to write "only if nobody else has". What a computer uploads
/// between the check and the upload is replaced here, but that computer still has it
/// and puts it back on its next pass: the content is no longer the one it left.
async function pushFile(
  drive: Writer,
  file: DriveFile,
  seen: Map<string, Cached>,
  ops: () => Op[],
  prepare: (about: (Put | Pic)[]) => Promise<void>,
  onReplaced: (losses: Loss[]) => void,
): Promise<boolean> {
  const { name } = file;
  let uploads = 0;
  for (let checks = 0; ; ++checks) {
    const current = seen.get(name)!;
    const merged = applyOps(worldOf(seen), ops())[name]!;
    if (sameContent(merged, current.root)) return true;
    if (uploads === UPLOADS || checks === CHECKS) return false;
    // The copies first: after them, nothing but the check before writing.
    await prepare(aboutToWrite(worldOf(seen), ops(), name));

    const before = await drive.stat(file);
    if (!before.md5Checksum) throw new DriveError('google-error', 'archivo sin md5');
    if (before.md5Checksum !== current.md5) {
      seen.set(name, await readFile(drive, before));
      continue;
    }
    const over = replaced(worldOf(seen), ops().filter((op) => filesOf(op).at(-1) === name), Date.now());
    const written = await drive.writeJson(file, merged).catch((e: unknown) => {
      // Cut off: it may have been written all the same.
      if (over.length && e instanceof DriveError && e.code === 'sin-conexion') onReplaced(over);
      throw e;
    });
    if (over.length) onReplaced(over);
    ++uploads;
    const after = await drive.stat(file);
    if (written.md5Checksum && after.md5Checksum === written.md5Checksum) {
      seen.set(name, { name, md5: written.md5Checksum, root: merged });
      return true;
    }
    seen.set(name, await readFile(drive, after));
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
