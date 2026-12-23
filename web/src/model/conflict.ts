import { isObject, type Json, num, str, strings } from './json';

/// What to do with a change made here when Drive's version is not the one it was made on.
///
/// The desktop stamps an element as changed also when nobody has edited it: an alert that
/// is stopped sets `fired`, or moves `dueAtMs` to the next turn if it repeats. Its version
/// is then the newest, and "the newest wins" would throw away a change that has nothing
/// against it. So each change keeps the versions it was made on: if there is one that says
/// the same as Drive's, only what was changed here goes on top.
///
/// If both sides really changed it, the newest wins, and the other is kept to be recovered.

/// A computer halfway through a pass may still upload something made before seeing the
/// change. This long after the change was uploaded, it has seen it.
export const RESTORE_MS = 5 * 60_000;

export interface Base {
  element: Json;
  /// When what was made on it reached Drive: since then a computer may be undoing it.
  until?: number;
  /// It may not be the one: whatever goes away is kept.
  unsure?: true;
}
/// What a change ended up as in Drive. Two different contents with the same `updated` would
/// go back and forth between two computers for ever.
export interface Written {
  element: Json;
  updated: number;
}
/// The change, as this needs it.
export interface Mine {
  updated: number;
  sent: number;
  /// Null for a deletion.
  element: Json | null;
  /// From the oldest to the last. Empty for something new; undefined if it is not known,
  /// in changes made before they were kept.
  bases?: Base[];
  written?: Written;
  /// For a deletion, the images added here: they are not somebody else's news.
  own?: string[];
}

export type Fate =
  /// Drive already says it.
  | { kind: 'here' }
  /// To be written; `over`, what somebody else had really changed and is lost with it.
  | { kind: 'write'; element: Json | null; updated: number; over?: Json }
  /// Drive's wins. `quiet` if it was changed after seeing this one: nothing is lost.
  | { kind: 'lost'; quiet: boolean };

/// How a card looks. It is nobody's text, and always stays as it is in Drive. So does the
/// list of images, which is merged on its own: see pictures.ts.
const LOOK = ['folded', 'bodyHeight', 'imagesHidden', 'images'];
const APART = new Set(['id', 'updated', 'fired', 'dueAtMs', ...LOOK]);
const DAY = 86_400_000;

const blank = (v: unknown) =>
  v === undefined || v === null || v === '' || v === 0 || v === false ||
  (Array.isArray(v) && !v.length);
/// A field an older Tagoror did not write is the same as what a newer one fills it with.
const missing = (a: unknown, b: unknown) => a === undefined && (b === -1 || b === 'once');
const same = (a: unknown, b: unknown) =>
  (blank(a) && blank(b)) || missing(a, b) || missing(b, a) || sameContent(a, b);

/// Whether the desktop moved a repeating alert to a later turn (AlertCenter::silence()).
/// It leaves the label alone, while whoever picks a date writes both.
function advanced(from: Json, to: Json): boolean {
  const days = (num(to.dueAtMs) - num(from.dueAtMs)) / DAY;
  if (days <= 0 || !num(from.dueAtMs) || str(from.due) !== str(to.due) || from.repeat !== to.repeat)
    return false;
  // With room for the hour that changes twice a year, and for leap years.
  const near = (turn: number, room: number) =>
    days > turn - room && Math.abs(days - Math.round(days / turn) * turn) <= room;
  return from.repeat === 'weekly' ? near(7, 0.1) : from.repeat === 'yearly' && near(365.25, 1.5);
}
const sameDate = (from: Json, to: Json) =>
  num(from.dueAtMs) === num(to.dueAtMs) || advanced(from, to);

/// The fields somebody changed between two versions.
export function changed(from: Json, to: Json, known: ReadonlySet<string>): string[] {
  const out = [...known].filter((f) => !APART.has(f) && !same(from[f], to[f]));
  if (known.has('dueAtMs') && !sameDate(from, to) && !sameDate(to, from)) out.push('dueAtMs');
  return out;
}
/// Whether the desktop wrote something on its own.
const rang = (from: Json, to: Json) =>
  !same(from.fired, to.fired) || num(from.dueAtMs) !== num(to.dueAtMs);

/// Whether nothing but the images differs, not even how the card looks.
export const alike = (a: Json, b: Json, known: ReadonlySet<string>) =>
  [...known].every((f) => f === 'updated' || f === 'images' || same(a[f], b[f]));

/// Whether it has an alert that has been stopped, or may have been.
const stopped = (v: Json) => v.fired === true || (num(v.dueAtMs) > 0 && !same(v.repeat, 'once'));

const copy = (to: Json, from: Json, fields: readonly string[]) => {
  for (const f of fields)
    if (from[f] === undefined) delete to[f];
    else to[f] = from[f];
};
/// Whether Drive has all this change says. When only the repetition was changed here, on
/// an alert that had moved on, the date in Drive is that later turn.
function has(there: Json, mine: Json, bases: Base[] | undefined, known: ReadonlySet<string>) {
  const differs = changed(mine, there, known);
  if (!differs.length) return true;
  return (
    differs.every((f) => f === 'dueAtMs') &&
    !!bases?.some(
      ({ element: b }) =>
        num(b.dueAtMs) === num(mine.dueAtMs) &&
        advanced(b, { ...there, repeat: b.repeat, due: b.due }),
    )
  );
}
/// Drive's version with only what was changed here.
function onTop(there: Json, base: Json, mine: Json, known: ReadonlySet<string>): Json {
  const fields = changed(base, mine, known);
  const out = { ...there };
  copy(out, mine, fields);
  // Another date, or another repetition, rings again.
  if (fields.includes('dueAtMs') || fields.includes('repeat')) out.fired = false;
  return out;
}
/// This version whole, with what is not anybody's to change.
export function whole(there: Json, mine: Json, known: ReadonlySet<string>): Json {
  const out = {
    ...Object.fromEntries(Object.entries(there).filter(([k]) => !known.has(k))),
    ...mine,
  };
  copy(out, there, LOOK.filter((f) => known.has(f)));
  if (same(mine.repeat, there.repeat) && sameDate(mine, there))
    copy(out, there, ['dueAtMs', 'fired'].filter((f) => f in there));
  // An older version that comes back does not make a stopped alert ring again.
  if (mine.fired === true && num(out.dueAtMs) === num(mine.dueAtMs)) out.fired = true;
  return out;
}

export function fateOf(
  mine: Mine,
  there: Json | undefined,
  tomb: number | undefined,
  known: ReadonlySet<string>,
): Fate {
  const { written } = mine;
  if (!written || !mine.element) return decide(mine, there, tomb, known);
  const to = decide({ ...mine, updated: Math.max(mine.updated, written.updated) }, there, tomb, known);
  if (to.kind !== 'write') return to;
  const again = sameContent({ ...to.element, updated: 0 }, { ...written.element, updated: 0 });
  return { ...to, updated: Math.max(to.updated, written.updated + (again ? 0 : 1)) };
}
const unseenImages = ({ bases, own }: Mine, there: Json): boolean => {
  const seen = [...(bases ?? []).flatMap((b) => strings(b.element.images)), ...(own ?? [])];
  return strings(there.images).some((n) => !seen.includes(n));
};
function decide(
  mine: Mine,
  there: Json | undefined,
  tomb: number | undefined,
  known: ReadonlySet<string>,
): Fate {
  const { element, bases, updated, sent } = mine;
  const stamp = num(there?.updated);
  const late = (at: number) => sent > 0 && at > sent + RESTORE_MS;

  if (element && tomb !== undefined && tomb >= updated && tomb >= stamp)
    return { kind: 'lost', quiet: bases?.length === 0 || late(tomb) };
  if (!there) {
    if (element) return { kind: 'write', element, updated };
    return tomb !== undefined && tomb >= updated
      ? { kind: 'here' }
      : { kind: 'write', element: null, updated };
  }
  const dead = tomb !== undefined && tomb >= stamp;
  if (element && !dead && has(there, element, bases, known)) return { kind: 'here' };

  let undone = false;
  for (const { element: base, until, unsure } of [...(bases ?? [])].reverse()) {
    if (changed(base, there, known).length) continue;
    // Deleting a note takes its images along: one nobody had seen here is news.
    if (!element && unseenImages(mine, there)) continue;
    // Uploaded, and the version before it is back: a computer that had not seen it, if it
    // also wrote something on its own; if not, somebody put it back as it was. When an
    // alert was stopped both before and now, there is no telling: Drive's stays, and says so.
    if (until && stamp > until && !(rang(base, there) && stamp <= until + RESTORE_MS)) {
      undone ||= !rang(base, there) && !stopped(there);
      continue;
    }
    const next = Math.max(updated, stamp + 1);
    const over = unsure && { over: there };
    if (!element) return { kind: 'write', element, updated: Math.max(updated, stamp), ...over };
    return { kind: 'write', element: onTop(there, base, element, known), updated: next, ...over };
  }

  if (stamp < updated || (stamp === updated && !element) || dead) {
    const seen = Math.max(...(bases ?? []).map((b) => num(b.element.updated)));
    // Without knowing what it was made on, whatever is replaced is kept.
    const over = !dead && (bases ? bases.length && stamp > seen : !sent) ? { over: there } : {};
    return { kind: 'write', element: element && whole(there, element, known), updated, ...over };
  }
  // Once uploaded, the same instant is the same edit, however the desktop wrote it.
  if (stamp === updated && sent) return { kind: 'here' };
  const last = bases?.at(-1)?.element;
  const differs = element ? changed(element, there, known) : [];
  const saw = !!element && !!last && changed(last, element, known).some((f) => !differs.includes(f));
  return {
    kind: 'lost',
    quiet: bases?.length === 0 || (sent > 0 && (saw || undone || (!!element && late(stamp) && !stale(bases, there, known)))),
  };
}
/// Uploaded long ago, and Drive has again what there was before, with an alert stopped
/// since: from a computer that was off, most likely.
const stale = (bases: Base[] | undefined, there: Json, known: ReadonlySet<string>) =>
  !!bases?.some((b) => !changed(b.element, there, known).length && rang(b.element, there));

const BASES = 10;
/// The versions behind a change made on `old`, after another one or not.
export function basesFor(old: Json, last?: { bases?: Base[]; sent: number }): Base[] {
  const until = last?.sent || undefined;
  const all = [
    ...(last?.bases ?? []).map((b) => (b.until || !until ? b : { ...b, until })),
    { element: old },
  ];
  return all.length > BASES ? [all[0]!, ...all.slice(1 - BASES)] : all;
}

/// A version that lost, until the user says what to do with it.
export interface Loss {
  id: string;
  key: string;
  at: number;
  /// 'mine': what was changed here. 'theirs': what a computer had changed, under a change
  /// made here later. 'kept': something deleted here that a computer had changed.
  kind: 'mine' | 'theirs' | 'kept';
  element: Json | null;
  /// What stayed; null if it was deleted.
  winner: Json | null;
  /// Only its images were lost, not a change to the note itself.
  images?: true;
  /// The images whose only copy is on this phone.
  photos?: string[];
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
