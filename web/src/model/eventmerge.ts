import { bool, type Json, num, str, strings } from './json';

/// How a change to an event is laid over the version in Drive.
///
/// The desktop stamps an event as new also when it only writes down its link with
/// Google or that it rang. With "the greatest `updated` wins" that would undo what was
/// just changed here. So a change to an event is kept as what was touched, and from
/// which value: if the computer's newer version still has that value, it did not change
/// it, and the change goes on top. If it has another one, the computer wins, and what was
/// changed here is kept to be recovered.
///
/// Whatever is not touched stays as it is in Drive: above all the link with Google
/// (gcalCal, gcalId, gcalHash, gcalExpanded) and `skip`. With an older copy of those,
/// the computer would upload the event to Google again.

/// Once uploaded, a change is only put back over a version made this soon after: later
/// on, the old value is somebody changing their mind.
export const RESTORE_MS = 5 * 60_000;

/// By group: 'title', 'when'… or 'done:2026-12-22', as repeating tasks are done by day.
export type Changes = Record<string, Change>;
export interface Change {
  /// The values it had while it was being changed here. Empty for a new event.
  from: unknown[];
  to: unknown;
  at: number;
  /// When it first reached Drive; 0 while it has not.
  sent: number;
}

/// What goes together: a start from one side and an end from the other make no sense.
/// Each value as Event::toJson() writes it, null for what it leaves out.
const GROUPS: Record<string, (e: Json) => Json> = {
  title: (e) => ({ title: str(e.title) }),
  kind: (e) => ({ kind: e.kind === 'task' ? 'task' : 'event' }),
  category: (e) => ({ category: str(e.category, 'work') }),
  description: (e) => ({ description: str(e.description) }),
  when: (e) => ({
    date: str(e.date),
    start: str(e.start, '10:00'),
    end: str(e.end, '11:00'),
    repeat: num(e.repeat),
    allDay: bool(e.allDay) || null,
    endDate: str(e.endDate) || null,
    until: str(e.until) || null,
  }),
  alert: (e) => {
    const before = num(e.remindBefore, 10);
    return { remind: bool(e.remind), remindBefore: before === 10 ? null : before };
  },
};
const DONE = 'done:';

/// The values are flat and always built in the same order.
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const has = (list: unknown[], value: unknown): boolean => list.some((v) => same(v, value));

function valueOf(e: Json, group: string): unknown {
  return group.startsWith(DONE)
    ? strings(e.doneOn).includes(group.slice(DONE.length))
    : GROUPS[group]?.(e);
}
function write(e: Json, group: string, value: unknown): Json {
  if (group.startsWith(DONE)) {
    const day = group.slice(DONE.length);
    const rest = strings(e.doneOn).filter((d) => d !== day);
    return { ...e, doneOn: value ? [...rest, day] : rest };
  }
  const out: Json = { ...e, ...(value as Json) };
  for (const [k, v] of Object.entries(value as Json)) if (v === null) delete out[k];
  // Another time is another alert, as in the desktop's form.
  if (group === 'when' && (out.date !== e.date || out.start !== e.start)) out.fired = 0;
  return out;
}

/// What differs between two versions, on top of the changes not yet settled. `old` is
/// null for a new event.
export function changesBetween(
  old: Json | null,
  next: Json,
  at: number,
  before: Changes = {},
): Changes {
  const out: Changes = { ...before };
  const days = new Set([...strings(old?.doneOn), ...strings(next.doneOn)]);
  for (const group of [...Object.keys(GROUPS), ...[...days].map((d) => DONE + d)]) {
    const to = valueOf(next, group);
    const seen = old ? [valueOf(old, group)] : [];
    if (old && same(seen[0], to)) continue;
    const prev = before[group];
    const from = prev ? [...prev.from, prev.to] : [];
    out[group] = { from: [...from, ...seen.filter((v) => !has(from, v))], to, at, sent: 0 };
  }
  return out;
}

/// The event in Drive with those changes on top: the same object if there is nothing to
/// write. `lost`, what a computer changed afterwards. `over`, whether something it changed
/// before, but later than `seen`, goes away: nobody here knew about it.
export function overlay(
  there: Json,
  changes: Changes,
  seen = Infinity,
): { element: Json; lost: string[]; over: boolean } {
  const updated = num(there.updated);
  let element = there;
  let over = false;
  const lost: string[] = [];
  for (const [group, c] of Object.entries(changes)) {
    const value = valueOf(there, group);
    if (same(value, c.to)) continue;
    const late = c.sent > 0 && updated > c.sent + RESTORE_MS;
    const unknown = !has(c.from, value);
    if (updated > c.at && (late || unknown)) {
      lost.push(group);
      continue;
    }
    over ||= unknown && c.from.length > 0 && updated > seen;
    element = write(element, group, c.to);
  }
  return { element, lost, over };
}

/// What the desktop writes on its own.
export const autoOf = (e: Json): string =>
  JSON.stringify([num(e.fired), str(e.gcalCal), str(e.gcalId), str(e.gcalHash), strings(e.skip)]);

/// Which of the lost changes nobody has decided to undo. It was somebody who had seen them
/// if another one is there, if it is long after they were uploaded, or if it was made here:
/// before that there was nothing to change. But an old value that comes back long after,
/// with an alert or a link since then, is a computer that was off.
export function unawares(there: Json, changes: Changes, lost: string[], auto?: string): string[] {
  const saw = (at: number) =>
    Object.entries(changes).some(
      ([g, c]) => c.sent > 0 && c.at >= at && c.from.length > 0 && same(valueOf(there, g), c.to),
    );
  return lost.filter((g) => {
    const c = changes[g]!;
    if (!c.from.length) return false;
    const late = c.sent > 0 && num(there.updated) > c.sent + RESTORE_MS;
    if (late) return has(c.from, valueOf(there, g)) && auto !== undefined && auto !== autoOf(there);
    return !saw(c.at);
  });
}
/// The event with those changes on it whatever it says, and the changes without them.
export const forced = (there: Json, changes: Changes, groups: string[]): Json =>
  groups.reduce((e, g) => write(e, g, changes[g]!.to), there);
export const without = (changes: Changes, groups: string[]): Changes =>
  Object.fromEntries(Object.entries(changes).filter(([g]) => !groups.includes(g)));

/// Everything a person writes in `from`, on `there`. Not the days marked as done, one by
/// one, nor what the desktop writes.
export const wearing = (there: Json, from: Json): Json =>
  Object.keys(GROUPS).reduce((e, g) => (same(valueOf(e, g), valueOf(from, g)) ? e : write(e, g, valueOf(from, g))), there);
export const differs = (a: Json, b: Json): boolean =>
  Object.keys(GROUPS).some((g) => !same(valueOf(a, g), valueOf(b, g)));
/// Whether two people changed the same between `base`, `now` and `next`.
export const collides = (base: Json, now: Json, next: Json): boolean =>
  Object.keys(GROUPS).some(
    (g) => !same(valueOf(base, g), valueOf(now, g)) && !same(valueOf(now, g), valueOf(next, g)),
  );

export const markSent = (changes: Changes, now: number): Changes =>
  Object.fromEntries(Object.entries(changes).map(([k, c]) => [k, c.sent ? c : { ...c, sent: now }]));

/// What an event was known to say when it was deleted, by group: every version seen here
/// and what was being changed. Its link, whether it rang and the days Google cancelled are
/// left out: the desktop writes those on its own, and they are not an edit.
export type Known = Record<string, unknown[]>;
export function knownOf(versions: Json[], changes: Changes = {}): Known {
  const days = versions.flatMap((e) => strings(e.doneOn)).map((d) => DONE + d);
  const groups = new Set([...Object.keys(GROUPS), ...days, ...Object.keys(changes)]);
  return Object.fromEntries(
    [...groups].map((g) => [
      g,
      [...versions.map((e) => valueOf(e, g)), ...(changes[g] ? [...changes[g].from, changes[g].to] : [])],
    ]),
  );
}
/// Whether a version stamped later says nothing new.
export const isKnown = (known: Known, there: Json): boolean =>
  [...Object.keys(GROUPS), ...strings(there.doneOn).map((d) => DONE + d)].every((g) =>
    has(known[g] ?? [], valueOf(there, g)),
  );
