import { isObject, type Json, num, str } from './json';

/// Merging this phone's changes with notes.json. Pure: no network, no clock and
/// no interface.
///
/// The phone does not keep a whole copy of its own to merge, as the desktop does
/// (Store::mergeRemote()): it keeps the list of what was changed here and applies
/// it over what Drive has. With nothing to apply the result is Drive's file, field
/// by field, known or not, so the two can never upload to each other in a loop.
///
/// The winner is the desktop's: the greater `updated`; a deletion beats an edit of
/// the same instant or before, and loses to a later one.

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

/// Store::keyOf() for a note.
export const noteKey = (id: string): string => `n:${id}`;

/// Every field this version knows of a note (Note::toJson()).
const KNOWN = new Set([
  'id', 'type', 'title', 'body', 'due', 'audio', 'durationMs', 'dueAtMs', 'repeat', 'fired',
  'imagesHidden', 'updated', 'area', 'folded', 'bodyHeight', 'images', 'peaks', 'level', 'items',
  'links',
]);

const notesOf = (root: Json): unknown[] => (Array.isArray(root.notes) ? root.notes : []);
const keyOf = (v: unknown): string => (isObject(v) ? noteKey(str(v.id)) : '');
const updatedOf = (v: unknown): number => (isObject(v) ? num(v.updated) : 0);
const tombstones = (root: Json): Json => (isObject(root.deleted) ? root.deleted : {});

/// Whether what Drive has already beats a change made here.
function beaten(op: Op, there: unknown, tombstone: number | undefined): boolean {
  if (there !== undefined && updatedOf(there) > op.updated) return true;
  return op.kind === 'put' && tombstone !== undefined && tombstone >= op.updated;
}

/// Drive's root with these changes on it. `root` is not modified.
export function applyOps(root: Json, ops: Iterable<Op>): Json {
  let notes = [...notesOf(root)];
  const deleted = { ...tombstones(root) };
  const added: Put[] = [];
  let touched = false;

  for (const op of ops) {
    const at = notes.findIndex((n) => keyOf(n) === op.key);
    const there = at < 0 ? undefined : notes[at];
    const tombstone = op.key in deleted ? num(deleted[op.key]) : undefined;
    if (beaten(op, there, tombstone)) continue;

    if (op.kind === 'del') {
      if (at < 0 && tombstone !== undefined && tombstone >= op.updated) continue;
      notes = notes.filter((n) => keyOf(n) !== op.key);
      deleted[op.key] = Math.max(op.updated, tombstone ?? 0);
    } else {
      // The same instant is the same edit: Drive's copy stays, even if the desktop
      // wrote it without the fields it does not know.
      if (there !== undefined && updatedOf(there) === op.updated) continue;
      if (there === undefined) added.push(op);
      else notes[at] = { ...unknownOf(there as Json), ...op.element };
      delete deleted[op.key];
    }
    touched = true;
  }
  if (!touched) return root;

  // New ones on top, newest first. orderUpdated is not touched: the order is still
  // the one of whoever last arranged the notes, and a note it does not name goes on
  // top there too, so there is never a tie to break.
  added.sort((a, b) => b.updated - a.updated || (a.key < b.key ? -1 : 1));
  return { ...root, notes: [...added.map((op) => op.element), ...notes], deleted };
}

/// Fields a newer Tagoror gave the note while it was being edited here.
const unknownOf = (note: Json): Json =>
  Object.fromEntries(Object.entries(note).filter(([k]) => !KNOWN.has(k)));

/// The changes to upload, before each pass. All of them, even those Drive already has
/// something newer for: that newer thing may be gone by the time of uploading.
///
/// One that has arrived is kept for `keepMs` because the desktop uploads without
/// looking: if it was halfway through a pass, it writes over the phone's version. Then
/// it is waiting again (`sent` back to 0), and this is what puts it back.
export function reopen(
  root: Json,
  ops: Op[],
  now: number,
  keepMs: number,
): { batch: Op[]; expired: Op[] } {
  const old = (op: Op) => op.sent > 0 && now - op.sent > keepMs;
  return {
    batch: ops
      .filter((op) => !old(op))
      .map((op) => (op.sent && applyOps(root, [op]) !== root ? { ...op, sent: 0 } : op)),
    expired: ops.filter(old),
  };
}

/// After a confirmed upload: which changes of the batch are marked as uploaded, and
/// which are forgotten because Drive has something newer. Those changed again
/// meanwhile are left alone.
export function settle(
  ops: ReadonlyMap<string, Op>,
  batch: Op[],
  root: Json,
  now: number,
): { ops: Map<string, Op>; arrived: Op[]; dropped: Op[] } {
  const byKey = new Map(notesOf(root).map((n) => [keyOf(n), n]));
  const deleted = tombstones(root);
  const lost = (op: Op) =>
    beaten(op, byKey.get(op.key), op.key in deleted ? num(deleted[op.key]) : undefined);
  const settled = batch.filter((op) => ops.get(op.key) === op);
  const dropped = settled.filter(lost);
  const arrived = settled
    .filter((op) => !lost(op))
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
