import {
  type Base,
  basesFor,
  changed,
  type Fate,
  fateOf,
  type Loss,
  sameContent,
  whole,
  type Written,
} from './conflict';
import {
  autoOf,
  type Changes,
  collides,
  forced,
  isKnown,
  type Known,
  markSent,
  overlay,
  RESTORE_MS,
  unawares,
  wearing,
  without,
} from './eventmerge';
import { deleteEvent, putEvent } from './edit';
import { isObject, type Json, num, str, strings } from './json';
import { type Pic, picFate, picLoss } from './pictures';

export { type Loss, type Pic, sameContent };

/// Merging this phone's changes with the files in Drive. Pure: no network, no clock
/// and no interface.
///
/// The phone does not keep a whole copy of its own to merge, as the desktop does
/// (Store::mergeRemote()): it keeps the list of what was changed here and applies
/// it over what Drive has. With nothing to apply the result is Drive's file, field
/// by field, known or not, so the two can never upload to each other in a loop.
///
/// The winner is the desktop's: the greater `updated`; a deletion beats an edit of
/// the same instant or before, and loses to a later one. Except that what the desktop
/// stamps on its own does not beat anybody's change: see conflict.ts, and eventmerge.ts
/// for the events.
///
/// Every deletion, of whatever file, leaves its mark in notes.json. So the files are
/// looked at together: deleting a session changes two of them.

/// The root of each file, by name. One that is not here has not been read, and its
/// changes wait.
export type World = Readonly<Record<string, Json>>;
export const NOTES = 'notes.json';
export const TRACKING = 'tracking.json';
export const COLLECTIONS = 'collections.json';
export const EVENTS = 'events.json';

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
  // Only what was touched is written over: see eventmerge.ts.
  e: { file: EVENTS, list: 'events', known: new Set() },
};
export const KNOWN: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries(KINDS).map(([prefix, { known }]) => [prefix, known]),
);
export type Prefix = 'n' | 's' | 'i' | 'e';
/// An image is a change to its note.
const kindOf = (key: string): Kind | undefined =>
  key.startsWith('g:') ? KINDS.n : KINDS[key.slice(0, key.indexOf(':'))];

export interface Put {
  key: string;
  kind: 'put';
  updated: number;
  /// The whole element, with whatever this version does not know.
  element: Json;
  /// When it reached Drive; 0 while it has not.
  sent: number;
  /// What it was made on, and what it was uploaded as: see conflict.ts.
  bases?: Base[];
  written?: Written;
  /// Only for events: what was touched, the stamp of the version it was made on, and what
  /// the desktop had written on its own when it arrived.
  changes?: Changes;
  seen?: number;
  auto?: string;
  /// Only for events: the newest version seen from a computer, and the stamps of those
  /// written here, which have the link with Google of whatever they were written over.
  ///
  /// A computer uploads the link a while after making it, or halfway through a pass
  /// writes an older version over it. A change laid on a version without the link, and
  /// stamped as the newest, would take it away everywhere, and make a second event.
  newest?: Json;
  stamps?: number[];
}
export interface Del {
  key: string;
  kind: 'del';
  updated: number;
  sent: number;
  bases?: Base[];
  /// Only for events: what it said when it was deleted.
  known?: Known;
  /// Only for notes: the images added here, which are not somebody else's news.
  own?: string[];
}
export type Op = Put | Del | Pic;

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
/// Whether notes.json already carries the mark of this deletion, for the version there is.
export const isMarked = (world: World, op: Del): boolean =>
  (tombstone(tombstones(world), op.key) ?? 0) >=
  Math.max(op.updated, updatedOf(elementOf(world, op.key)));

/// What there is under that key.
export const elementOf = (world: World, key: string): Json | undefined => {
  const kind = kindOf(key);
  const root = kind && world[kind.file];
  const found = root && listOf(root, kind.list).find((v) => idOf(v) === idIn(key));
  return isObject(found) ? found : undefined;
};
const isEvent = (key: string) => key.startsWith('e:');
const fate = (op: Put | Del, there: Json | undefined, tomb: number | undefined): Fate =>
  isEvent(op.key)
    ? eventFate(op, there, tomb)
    : fateOf(
        { ...op, element: op.kind === 'put' ? op.element : null },
        there,
        tomb,
        kindOf(op.key)!.known,
      );

/// @name Events
/// @{

/// What the changes to an event go over, and the stamp of the result.
function baseOf(op: Put, there: Json): Json {
  const own = op.stamps?.includes(updatedOf(there));
  return op.newest && (own || updatedOf(op.newest) > updatedOf(there)) ? op.newest : there;
}
const stampOver = (op: Put, there: Json): number =>
  Math.max(op.updated, updatedOf(baseOf(op, there)) + 1, updatedOf(there) + 1);
/// The changes to events with what is learned from the versions in Drive.
export const learn = (ops: Op[], world: World): Op[] =>
  ops.map((op) => {
    if (op.kind !== 'put' || !op.changes) return op;
    const there = elementOf(world, op.key);
    if (!there) return op;
    const known = baseOf(op, there) === op.newest || op.stamps?.includes(updatedOf(there));
    const next = known ? op : { ...op, newest: there };
    const stamp = stampOver(next, there);
    if (next.stamps?.includes(stamp)) return next;
    return { ...next, stamps: [...(next.stamps ?? []), stamp] };
  });
/// What was learned while uploading, for the changes here and also for the ones made
/// again meanwhile.
export function absorb(
  ops: ReadonlyMap<string, Op>,
  batch: Op[],
  learned: ReadonlyMap<string, Op>,
): { ops: Map<string, Op>; batch: Op[] } {
  const next = new Map(ops);
  const out = batch.map((op) => {
    const now = next.get(op.key);
    const more = learned.get(op.key);
    if (!now || now.kind !== 'put' || more?.kind !== 'put' || !more.changes) return op;
    const taught = {
      ...now,
      newest: more.newest,
      stamps: [...new Set([...(now.stamps ?? []), ...(more.stamps ?? [])])],
    };
    next.set(op.key, taught);
    return now === op ? taught : op;
  });
  return { ops: next, batch: out };
}
/// One deleted elsewhere before being changed here. It may be gone from Google too, and
/// without the fingerprint the computer looks, and creates it again if so.
function revived(op: Put): Json {
  const last = op.newest ? overlay(op.newest, op.changes ?? {}).element : op.element;
  return last.gcalId ? { ...last, gcalHash: '' } : last;
}

function eventFate(op: Put | Del, there: Json | undefined, tomb = -1): Fate {
  const { updated } = op;
  const stamp = updatedOf(there);
  if (op.kind === 'del') {
    if (!there)
      return tomb >= updated ? { kind: 'here' } : { kind: 'write', element: null, updated };
    const news = !isKnown(op.known ?? {}, there);
    if (stamp > updated && (news || (op.sent > 0 && stamp > op.sent + RESTORE_MS)))
      return { kind: 'lost', quiet: false };
    return { kind: 'write', element: null, updated: Math.max(updated, stamp), ...(news && { over: there }) };
  }
  const changes = op.changes ?? {};
  if (tomb >= Math.max(updated, stamp)) {
    const made = Object.values(changes).every((c) => !c.from.length);
    return { kind: 'lost', quiet: made || (op.sent > 0 && tomb > op.sent + RESTORE_MS) };
  }
  if (!there) return { kind: 'write', element: revived(op), updated };
  const base = baseOf(op, there);
  const { element, lost, over } = overlay(base, changes, op.seen);
  if (lost.length && lost.length === Object.keys(changes).length)
    return { kind: 'lost', quiet: !unawares(base, changes, lost, op.auto).length };
  if (tomb < stamp && sameContent({ ...element, updated: 0 }, { ...there, updated: 0 }))
    return { kind: 'here' };
  return { kind: 'write', element, updated: stampOver(op, there), ...(over && { over: base }) };
}
/// Of a change to an event, the parts a computer has beaten.
function beaten(op: Op, there: Json | undefined): string[] {
  if (op.kind !== 'put' || !op.changes || !there) return [];
  return overlay(baseOf(op, there), op.changes).lost;
}
/// The change without them, once they are kept.
export function standing(world: World, op: Op): Op {
  const lost = beaten(op, elementOf(world, op.key));
  return lost.length && op.kind === 'put' ? { ...op, changes: without(op.changes!, lost) } : op;
}
/// What a form opened on `base` replaces in an event, as unseen().
export const unseenEvent = (key: string, base: Json, now: Json, next: Json, at: number): Loss[] =>
  collides(base, now, next)
    ? [{ id: `${key} ${updatedOf(now)}`, key, at, kind: 'theirs', element: now, winner: next }]
    : [];
/// @}

/// The note of an image, unless it is marked as deleted; and since when it is.
function noteOf(world: World, op: Pic): [Json | undefined, number | undefined] {
  const there = elementOf(world, `n:${op.note}`);
  const tomb = tombstone(tombstones(world), `n:${op.note}`);
  return [there && (tomb ?? -1) < updatedOf(there) ? there : undefined, tomb];
}
const picIn = (world: World, op: Pic) => picFate(op, ...noteOf(world, op), KINDS.n!.known);
const fateIn = (world: World, op: Op): Fate | { kind: 'wait' } =>
  op.kind === 'pic'
    ? picIn(world, op)
    : fate(op, elementOf(world, op.key), tombstone(tombstones(world), op.key));
/// The changes as they are shown here: also the images still to be uploaded.
export const shown = (ops: Iterable<Op>): Op[] =>
  [...ops].map((op) => (op.kind === 'pic' && !op.ready ? { ...op, ready: true } : op));

/// Drive's files with these changes on them. `world` is not modified, and a file with
/// nothing to change comes back as the same object.
export function applyOps(world: World, ops: Iterable<Op>): World {
  const pics: Pic[] = [];
  const rest: (Put | Del)[] = [];
  for (const op of ops)
    if (op.kind === 'pic') pics.push(op);
    else rest.push(op);
  return apart(world, applyPics(applyElements(world, rest), pics), rest, pics);
}
/// A note's text and its images are changes apart, and any of them may have written it
/// before: what they wrote is looked at together, so that no `updated` is used twice.
function apart(before: World, after: World, rest: (Put | Del)[], pics: Pic[]): World {
  if (after === before || !after[NOTES]) return after;
  const past = new Map<string, Written[]>();
  const add = (key: string, made: Written[] = []) =>
    made.length && past.set(key, [...(past.get(key) ?? []), ...made]);
  for (const op of rest) if (op.kind === 'put' && op.key.startsWith('n:') && op.written) add(op.key, [op.written]);
  for (const op of pics) add(`n:${op.note}`, op.past);
  if (!past.size) return after;
  const was = new Set(listOf(before[NOTES]!, 'notes'));
  let moved = false;
  const notes = listOf(after[NOTES], 'notes').map((v) => {
    const made = past.get(`n:${idOf(v)}`);
    if (!made || was.has(v) || !isObject(v)) return v;
    let updated = updatedOf(v);
    while (made.some((w) => w.updated === updated && !sameContent({ ...v, updated }, w.element))) ++updated;
    if (updated === v.updated) return v;
    moved = true;
    return { ...v, updated };
  });
  return moved ? { ...after, [NOTES]: { ...after[NOTES], notes } } : after;
}
/// After everything else: the note may be a new one, or be deleted here.
function applyPics(world: World, pics: Pic[]): World {
  const root = world[NOTES];
  if (!root) return world;
  let out = world;
  for (const op of [...pics].sort((a, b) => a.updated - b.updated || (a.key < b.key ? -1 : 1))) {
    const to = picIn(out, op);
    if (to.kind !== 'write') continue;
    const notes = listOf(out[NOTES]!, 'notes').map((v) => (idOf(v) === op.note ? to.element : v));
    out = { ...out, [NOTES]: { ...out[NOTES], notes } };
  }
  return out;
}
function applyElements(world: World, ops: (Put | Del)[]): World {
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
    const to = fate(op, isObject(there) ? there : undefined, tomb);
    if (to.kind !== 'write') continue;

    if (!to.element) {
      if (at >= 0) lists.set(kind, list.filter((v) => idOf(v) !== id));
      if (tomb === undefined || tomb < to.updated) {
        deleted = { ...deleted, [op.key]: to.updated };
        marked = true;
      }
      continue;
    }
    const element = { ...to.element, updated: to.updated };
    if (there === undefined && kind.file === NOTES) {
      added.push({ ...op, kind: 'put', element });
    } else {
      const next = [...list];
      if (there === undefined) next.push(element);
      else next[at] = element;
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

const PAST = 10;
/// These changes, remembering what they are about to be written as in one file. Only those
/// that say something new.
///
/// A note and its images are written as one.
export function aboutToWrite(world: World, ops: Op[], file: string): (Put | Pic)[] {
  const alone = applyElements(world, ops.filter((op) => op.kind !== 'pic'));
  const all = applyOps(world, ops);
  return ops.flatMap((op): (Put | Pic)[] => {
    if (op.kind === 'del' || isEvent(op.key) || kindOf(op.key)?.file !== file) return [];
    if (fateIn(op.kind === 'pic' ? alone : world, op).kind !== 'write') return [];
    const element = elementOf(all, op.kind === 'pic' ? `n:${op.note}` : op.key);
    const updated = updatedOf(element);
    if (!element) return [];
    if (op.kind === 'pic') {
      if (op.past?.some((w) => w.updated === updated)) return [];
      return [{ ...op, past: [...(op.past ?? []), { element, updated }].slice(-PAST) }];
    }
    return updated === op.written?.updated ? [] : [{ ...op, written: { element, updated } }];
  });
}
/// The changes on the phone with that noted, also on those changed again meanwhile.
export function noteWritten(ops: ReadonlyMap<string, Op>, about: (Put | Pic)[]): Map<string, Op> {
  const next = new Map(ops);
  for (const op of about) {
    const now = next.get(op.key);
    if (now?.kind === 'pic' && op.kind === 'pic') next.set(op.key, { ...now, past: op.past });
    if (now?.kind !== 'put' || op.kind !== 'put') continue;
    next.set(op.key, now.updated === op.updated ? op : { ...now, written: op.written });
  }
  return next;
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
    batch: learn(ops, world)
      .filter((op) => !old(op))
      .map((op) => (op.kind === 'pic' ? seeing(op, world) : op))
      .map((op) => (op.sent && applyOps(world, [op]) !== world ? { ...op, sent: 0 } : op)),
    expired: ops.filter(old),
  };
}

/// The last version of the note seen with the image, or before it arrives.
function seeing(op: Pic, world: World): Pic {
  const [there] = noteOf(world, op);
  if (!there || there === op.base || (op.sent && picIn(world, op).kind !== 'here')) return op;
  return { ...op, base: there };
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
): { ops: Map<string, Op>; arrived: Op[]; dropped: Op[]; losses: Loss[] } {
  const settled = batch.filter((op) => {
    const files = filesOf(op);
    return ops.get(op.key) === op && files.length > 0 && files.every((f) => confirmed.has(f));
  });
  const dropped: Op[] = [];
  const arrived: Op[] = [];
  const losses: Loss[] = [];
  for (const op of settled) {
    const to = fateIn(world, op);
    if (to.kind === 'lost') {
      dropped.push(op);
      // The images of a note deleted here afterwards go with it.
      const del = op.kind === 'pic' ? ops.get(`n:${op.note}`) : undefined;
      const own = del?.kind === 'del' && del.updated >= op.updated;
      if (!own) losses.push(...lossesOf(world, op, now));
    } else if (to.kind === 'here') {
      losses.push(...lossesOf(world, op, now));
      const left = standing(world, op);
      const [there] = op.kind === 'pic' ? noteOf(world, op) : [elementOf(world, op.key)];
      arrived.push(left.sent ? left : arrive(left, now, there));
    }
  }
  const next = new Map(ops);
  for (const op of dropped) next.delete(op.key);
  for (const op of arrived) next.set(op.key, op);
  return { ops: next, arrived, dropped, losses };
}
const arrive = (op: Op, now: number, there: Json | undefined): Op => ({
  ...op,
  sent: now,
  ...(op.kind === 'put' && op.changes && { changes: markSent(op.changes, now), auto: autoOf(there ?? {}) }),
  ...(op.kind === 'pic' && there && { base: there }),
  ...(op.bases && { bases: op.bases.map((b) => (b.until ? b : { ...b, until: now })) }),
});

/// What is lost if this change is forgotten now: also when another one, made on top of
/// what Drive has, takes its place before the upload ends.
export function lossesOf(world: World, op: Op, now: number): Loss[] {
  if (op.kind === 'pic') {
    const to = picIn(world, op);
    return to.kind === 'lost' && !to.quiet ? [picLoss(op, noteOf(world, op)[0], now)] : [];
  }
  const to = kindOf(op.key) ? fateIn(world, op) : undefined;
  const winner = elementOf(world, op.key) ?? null;
  const parts = beaten(op, winner ?? undefined);
  if (op.kind === 'put' && winner && parts.length) {
    const lost = unawares(baseOf(op, winner), op.changes!, parts, op.auto);
    if (!lost.length) return [];
    const element = forced(winner, op.changes!, lost);
    return [{ id: `${op.key} ${op.updated} ${lost.join()}`, key: op.key, at: now, kind: 'mine', element, winner }];
  }
  if (to?.kind !== 'lost' || to.quiet) return [];
  return [{
    id: `${op.key} ${op.updated}`,
    key: op.key,
    at: now,
    kind: op.kind === 'put' ? 'mine' : 'kept',
    element: op.kind === 'put' ? op.element : null,
    winner,
  }];
}
/// What somebody had really changed in Drive and goes away when these are written.
export const replaced = (world: World, ops: Iterable<Op>, now: number): Loss[] =>
  [...ops].flatMap((op) => {
    const to = kindOf(op.key) ? fateIn(world, op) : undefined;
    if (to?.kind !== 'write' || !('over' in to) || !to.over) return [];
    const id = `${op.key} ${updatedOf(to.over)}`;
    return [{ id, key: op.key, at: now, kind: 'theirs', element: to.over, winner: to.element }];
  });

/// Changes made by the version that did not keep what they were made on. What was read last
/// is still on the phone, and they were made on top of it. If it was read after the change,
/// it may be somebody else's: what it replaces is kept.
export function adoptBases(ops: Op[], world: World, readAt: number): Op[] {
  return ops.map((op) => {
    if (op.kind === 'pic' || op.bases || op.sent) return op;
    if (!kindOf(op.key) || !world[kindOf(op.key)!.file]) return op;
    const there = elementOf(world, op.key);
    const unsure = readAt > op.updated && { unsure: true as const };
    if (there)
      return updatedOf(there) < op.updated ? { ...op, bases: [{ element: there, ...unsure }] } : op;
    const gone = tombstone(tombstones(world), op.key) !== undefined;
    return op.kind === 'put' && !gone && !unsure ? { ...op, bases: [] } : op;
  });
}

/// The version that lost, over what there is now. Null if it says nothing new.
export function recover(loss: Loss, world: World, now: number, last?: Op): Op | null {
  const there = elementOf(world, loss.key);
  const { file, known } = kindOf(loss.key)!;
  if (!world[file]) return null;
  if (isEvent(loss.key)) return recoverEvent(loss, there, world, now, last);
  const mark = tombstone(tombstones(world), loss.key) ?? 0;
  const updated = Math.max(now, updatedOf(there) + 1, mark + 1);
  const common = { key: loss.key, updated, sent: 0, bases: there ? basesFor(there, last) : [] };
  if (!loss.element) return there ? { ...common, kind: 'del' } : null;
  if (there && !changed(loss.element, there, known).length) return null;
  const element: Json = { ...(there ? whole(there, loss.element, known) : loss.element), updated };
  // A note does not name an image that is not in Drive yet: see recoverPics().
  if (!there && loss.photos)
    element.images = strings(element.images).filter((n) => !loss.photos!.includes(n));
  // Its date may be another one: it rings if it is still to come.
  if (there && changed(loss.element, there, known).includes('dueAtMs')) element.fired = false;
  return { ...common, kind: 'put', element };
}
function recoverEvent(loss: Loss, there: Json | undefined, world: World, now: number, last?: Op): Op | null {
  if (!loss.element) return there ? deleteEvent(there, there, now, last) : null;
  if (there) return putEvent(there, wearing(there, loss.element), now, last);
  const after = Math.max(now, (tombstone(tombstones(world), loss.key) ?? 0) + 1);
  // It may be gone from Google too: see revived().
  const { gcalId } = loss.element;
  return putEvent(null, { ...loss.element, ...(gcalId ? { gcalHash: '' } : {}) }, after);
}
/// What a form opened on `base` is about to replace without its user having seen it:
/// `now` was changed meanwhile, in the same fields.
export function unseen(key: string, base: Json, now: Json, patch: Json, at: number): Loss[] {
  const fields = changed(base, now, kindOf(key)!.known);
  if (!fields.some((f) => f in patch && !sameContent(patch[f], now[f]))) return [];
  const winner = { ...now, ...patch };
  return [{ id: `${key} ${updatedOf(now)}`, key, at, kind: 'theirs', element: now, winner }];
}
