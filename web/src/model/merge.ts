import { isObject, type Json, num, str } from './json';

/// Merging this phone's changes with the files in Drive. Pure: no network, no clock
/// and no interface.
///
/// The phone does not keep a whole copy of its own to merge, as the desktop does
/// (Store::mergeRemote()): it keeps the list of what was changed here and applies
/// it over what Drive has. With nothing to apply the result is Drive's file, field
/// by field, known or not, so the two can never upload to each other in a loop.
///
/// The winner is the desktop's: the greater `updated`; a deletion beats an edit of
/// the same instant or before, and loses to a later one.
///
/// Every deletion, of whatever file, leaves its mark in notes.json. So the files are
/// looked at together: deleting a session changes two of them.

/// The root of each file, by name. One that is not here has not been read, and its
/// changes wait.
export type World = Readonly<Record<string, Json>>;
export const NOTES = 'notes.json';
export const TRACKING = 'tracking.json';
export const COLLECTIONS = 'collections.json';

/// What can be changed here, by its prefix in Store::keyOf(), with every field this
/// version knows of it (its toJson()).
interface Kind {
  file: string;
  list: string;
  known: ReadonlySet<string>;
}
const KINDS: Record<string, Kind> = {
  n: {
    file: NOTES,
    list: 'notes',
    known: new Set([
      'id', 'type', 'title', 'body', 'due', 'audio', 'durationMs', 'dueAtMs', 'repeat', 'fired',
      'imagesHidden', 'updated', 'area', 'folded', 'bodyHeight', 'images', 'peaks', 'level', 'items',
      'links',
    ]),
  },
  s: {
    file: TRACKING,
    list: 'sessions',
    known: new Set([
      'id', 'task', 'project', 'start', 'end', 'paused', 'pauseStart', 'rate', 'updated',
    ]),
  },
  i: {
    file: COLLECTIONS,
    list: 'items',
    known: new Set([
      'id', 'collection', 'title', 'author', 'authorKey', 'year', 'total', 'progress', 'state',
      'priority', 'queuePos', 'rating', 'tags', 'color', 'cover', 'added', 'started', 'finished',
      'isbn', 'synopsis', 'note', 'extra', 'updated',
    ]),
  },
};
export type Prefix = 'n' | 's' | 'i';
const kindOf = (key: string): Kind | undefined => KINDS[key.slice(0, key.indexOf(':'))];

export interface Put {
  key: string;
  kind: 'put';
  updated: number;
  /// The whole element, with whatever this version does not know.
  element: Json;
  /// When it reached Drive; 0 while it has not.
  sent: number;
}
export interface Del {
  key: string;
  kind: 'del';
  updated: number;
  sent: number;
}
export type Op = Put | Del;

/// Store::keyOf().
export const keyFor = (prefix: Prefix, id: string): string => `${prefix}:${id}`;

const listOf = (root: Json, name: string): unknown[] => {
  const list = root[name];
  return Array.isArray(list) ? list : [];
};
const idOf = (v: unknown): string => (isObject(v) ? str(v.id) : '');
const updatedOf = (v: unknown): number => (isObject(v) ? num(v.updated) : 0);
const tombstones = (world: World): Json => {
  const deleted = world[NOTES]?.deleted;
  return isObject(deleted) ? deleted : {};
};
const tombstone = (deleted: Json, key: string): number | undefined =>
  Object.hasOwn(deleted, key) ? num(deleted[key]) : undefined;
const idIn = (key: string) => key.slice(key.indexOf(':') + 1);

/// The files a change has to reach to be done.
export function filesOf(op: Op): string[] {
  const file = kindOf(op.key)?.file;
  if (!file) return [];
  return op.kind === 'del' && file !== NOTES ? [NOTES, file] : [file];
}
/// Whether notes.json already carries the mark of this deletion.
export const isMarked = (world: World, op: Del): boolean =>
  (tombstone(tombstones(world), op.key) ?? 0) >= op.updated;

/// Whether what Drive has already beats a change made here.
function beaten(op: Op, there: unknown, tomb: number | undefined): boolean {
  if (there !== undefined && updatedOf(there) > op.updated) return true;
  return op.kind === 'put' && tomb !== undefined && tomb >= op.updated;
}

/// Drive's files with these changes on them. `world` is not modified, and a file with
/// nothing to change comes back as the same object.
export function applyOps(world: World, ops: Iterable<Op>): World {
  const lists = new Map<Kind, unknown[]>();
  const added: Put[] = [];
  let deleted = tombstones(world);
  let marked = false;

  for (const op of ops) {
    const kind = kindOf(op.key);
    const root = kind && world[kind.file];
    if (!kind || !root) continue;
    const list = lists.get(kind) ?? listOf(root, kind.list);
    const id = idIn(op.key);
    const at = list.findIndex((v) => idOf(v) === id);
    const there = at < 0 ? undefined : list[at];
    const tomb = tombstone(deleted, op.key);
    if (beaten(op, there, tomb)) continue;

    if (op.kind === 'del') {
      if (at >= 0) lists.set(kind, list.filter((v) => idOf(v) !== id));
      if (tomb === undefined || tomb < op.updated) {
        deleted = { ...deleted, [op.key]: op.updated };
        marked = true;
      }
      continue;
    }
    // The same instant is the same edit: Drive's copy stays, even if the desktop
    // wrote it without the fields it does not know.
    if (there !== undefined && updatedOf(there) === op.updated) continue;
    if (there === undefined && kind.file === NOTES) {
      added.push(op);
    } else {
      const next = [...list];
      if (there === undefined) next.push(op.element);
      else next[at] = { ...unknownOf(there as Json, kind), ...op.element };
      lists.set(kind, next);
    }
    // In another file the old mark stays: it loses to the element, and the desktop
    // takes it away on its own.
    if (kind.file === NOTES && tomb !== undefined) {
      deleted = { ...deleted };
      delete deleted[op.key];
      marked = true;
    }
  }
  if (added.length) {
    // New notes on top, newest first. orderUpdated is not touched: the order is still
    // the one of whoever last arranged the notes, and a note it does not name goes on
    // top there too, so there is never a tie to break.
    added.sort((a, b) => b.updated - a.updated || (a.key < b.key ? -1 : 1));
    const notes = lists.get(KINDS.n!) ?? listOf(world[NOTES]!, 'notes');
    lists.set(KINDS.n!, [...added.map((op) => op.element), ...notes]);
  }
  if (!lists.size && !marked) return world;

  const out: Record<string, Json> = { ...world };
  for (const [kind, list] of lists) out[kind.file] = { ...out[kind.file], [kind.list]: list };
  if (marked && out[NOTES]) out[NOTES] = { ...out[NOTES], deleted };
  return out;
}

/// Without what is marked as deleted and is still in its file: the two files are
/// uploaded one after the other, by the computers too.
export function alive(world: World): World {
  const deleted = tombstones(world);
  const out: Record<string, Json> = { ...world };
  for (const [prefix, { file, list }] of Object.entries(KINDS)) {
    const root = out[file];
    if (!root || file === NOTES) continue;
    const all = listOf(root, list);
    const left = all.filter(
      (v) => (tombstone(deleted, `${prefix}:${idOf(v)}`) ?? -1) < updatedOf(v),
    );
    if (left.length < all.length) out[file] = { ...root, [list]: left };
  }
  return out;
}

/// Fields a newer Tagoror gave the element while it was being edited here.
const unknownOf = (element: Json, kind: Kind): Json =>
  Object.fromEntries(Object.entries(element).filter(([k]) => !kind.known.has(k)));

/// The changes to upload, before each pass. All of them, even those Drive already has
/// something newer for: that newer thing may be gone by the time of uploading.
///
/// One that has arrived is kept for `keepMs` because the desktop uploads without
/// looking: if it was halfway through a pass, it writes over the phone's version. Then
/// it is waiting again (`sent` back to 0), and this is what puts it back.
export function reopen(
  world: World,
  ops: Op[],
  now: number,
  keepMs: number,
): { batch: Op[]; expired: Op[] } {
  const old = (op: Op) => op.sent > 0 && now - op.sent > keepMs;
  return {
    batch: ops
      .filter((op) => !old(op))
      .map((op) => (op.sent && applyOps(world, [op]) !== world ? { ...op, sent: 0 } : op)),
    expired: ops.filter(old),
  };
}

/// After uploading: which changes of the batch are marked as uploaded, and which are
/// forgotten because Drive has something newer. Only those whose files were all
/// `confirmed`; those changed again meanwhile are left alone too.
export function settle(
  ops: ReadonlyMap<string, Op>,
  batch: Op[],
  world: World,
  confirmed: ReadonlySet<string>,
  now: number,
): { ops: Map<string, Op>; arrived: Op[]; dropped: Op[] } {
  const deleted = tombstones(world);
  const lost = (op: Op) => {
    const { file, list } = kindOf(op.key)!;
    const there = listOf(world[file]!, list).find((v) => idOf(v) === idIn(op.key));
    return beaten(op, there, tombstone(deleted, op.key));
  };
  const settled = batch.filter((op) => {
    const files = filesOf(op);
    return ops.get(op.key) === op && files.length > 0 && files.every((f) => confirmed.has(f));
  });
  const dropped = settled.filter(lost);
  const arrived = settled
    .filter((op) => !lost(op) && applyOps(world, [op]) === world)
    .map((op) => (op.sent ? op : { ...op, sent: now }));
  const next = new Map(ops);
  for (const op of dropped) next.delete(op.key);
  for (const op of arrived) next.set(op.key, op);
  return { ops: next, arrived, dropped };
}

/// The same content, whatever the order of the keys: Qt and JavaScript write the
/// same JSON with different bytes.
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameContent(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && sameContent(a[k], b[k]))
  );
}
