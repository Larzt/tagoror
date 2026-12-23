import { dateOf, dayOf, timeLabel } from './dates';
import { type Json, num, objects, str } from './json';
import { basesFor } from './conflict';
import { changesBetween, knownOf } from './eventmerge';
import { type Del, keyFor, type Op, type Prefix, type Put, sameContent } from './merge';
import type { NoteType } from './notes';

/// Changes to a note, or to anything else, as entries for merge.ts. They work on the
/// raw object, so every field that is not being changed stays.

/// After the version being edited, even if the computer's clock runs ahead: if not,
/// an edit made on top of it would lose to it.
const stamp = (note: Json, now: number): number => Math.max(now, num(note.updated) + 1);

/// `undefined` takes a field out. Null if nothing really changes. `last` is the change
/// made here before this one, if there is.
export function patchElement(
  prefix: Prefix,
  old: Json,
  patch: Json,
  now: number,
  last?: Op,
): Put | null {
  const element: Json = { ...old, ...patch };
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete element[k];
  if (sameContent(element, old)) return null;
  element.updated = stamp(old, now);
  return {
    ...putOf(prefix, element),
    bases: basesFor(old, last),
    ...(last?.kind === 'put' && last.written && { written: last.written }),
  };
}

/// Something new.
export const putOf = (prefix: Prefix, element: Json): Put => ({
  key: keyFor(prefix, str(element.id)),
  kind: 'put',
  updated: num(element.updated),
  element,
  sent: 0,
  bases: [],
});
export const deleteElement = (prefix: Prefix, old: Json, now: number, last?: Op): Del => ({
  key: keyFor(prefix, str(old.id)),
  kind: 'del',
  updated: Math.max(now, num(old.updated)),
  sent: 0,
  bases: basesFor(old, last),
});
/// An event, new (`old` null) or changed. `last` is the change made here before this one,
/// if there is: what it touched goes along.
export function putEvent(old: Json | null, next: Json, now: number, last?: Op): Put | null {
  if (old && sameContent(old, next)) return null;
  const updated = old ? stamp(old, now) : now;
  const before = last?.kind === 'put' ? last : undefined;
  return {
    ...putOf('e', { ...next, updated }),
    changes: changesBetween(old, next, updated, before?.changes),
    seen: num(old?.updated),
    newest: before?.newest,
    auto: before?.auto,
    stamps: [...(before?.stamps ?? []), updated],
  };
}
/// `there` is the version in Drive, if any, and `last` as in putEvent().
export const deleteEvent = (old: Json, there: Json | undefined, now: number, last?: Op): Del => ({
  ...deleteElement('e', old, now),
  known: knownOf(there ? [old, there] : [old], last?.kind === 'put' ? last.changes : undefined),
});
export const patchNote = (note: Json, patch: Json, now: number, last?: Op) =>
  patchElement('n', note, patch, now, last);
/// `own` are the images of the note that were added here.
export const deleteNote = (note: Json, now: number, last?: Op, own: string[] = []): Del => ({
  ...deleteElement('n', note, now, last),
  ...(own.length && { own }),
});

export interface NewNote {
  type: Exclude<NoteType, 'voice'>;
  title: string;
  text: string;
  area: string;
  dueAt: number;
}

/// With every field Note::toJson() writes. Without a title, the first line is the
/// title and leaves the text; a list keeps all its lines as items, and is named as the
/// desktop names its own.
export function createNote(n: NewNote, id: string, now: number): Put {
  const list = n.type === 'check';
  const lines = n.text.split('\n').map((l) => l.trimEnd());
  while (lines.length && !lines[0]) lines.shift();
  const title = n.title.trim() || (list ? 'Nueva lista' : (lines.shift() ?? '').trim());
  while (lines.length && !lines[0]) lines.shift();
  const element: Json = {
    id,
    type: n.type,
    title,
    body: list ? '' : lines.join('\n').trimEnd(),
    audio: '',
    durationMs: 0,
    ...dueFields(n.type === 'reminder' ? n.dueAt : 0, 'once'),
    imagesHidden: false,
    images: [],
    peaks: [],
    level: -1,
    items: list
      ? lines.map((t) => t.trim()).filter(Boolean).map((text) => ({ text, done: false }))
      : [],
    links: [],
    ...areaField(n.area),
    updated: now,
  };
  if (element.area === undefined) delete element.area;
  return putOf('n', element);
}

/// Notes in the default area do not store it (Store::setNoteArea()).
export const areaField = (area: string): Json => ({
  area: area === 'default' || !area ? undefined : area,
});

/// A new date rings again. `due` is the label older versions show.
export function dueFields(at: number, repeat: string): Json {
  const day = dayOf(at);
  const label = dateOf(day)
    .toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/[.,]/g, '');
  return {
    dueAtMs: at,
    due: at ? `${label} ${timeLabel(at)}` : '',
    repeat: at ? repeat : 'once',
    fired: false,
  };
}

/// @name Items, by position. What an item has besides its text and mark stays.
/// @{
export const setItem = (note: Json, i: number, patch: Json): Json => ({
  items: objects(note.items).map((item, k) => (k === i ? { ...item, ...patch } : item)),
});
export const addItem = (note: Json, text: string): Json => ({
  items: [...objects(note.items), { text, done: false }],
});
export const removeItem = (note: Json, i: number): Json => ({
  items: objects(note.items).filter((_, k) => k !== i),
});
/// @}

/// What the editor holds while a note is being changed.
export interface Draft {
  title: string;
  body: string;
  area: string;
  /// As <input type="datetime-local"> wants it, or empty.
  due: string;
  repeat: string;
  /// `raw` is the item it came from, with whatever else it had.
  items: { text: string; done: boolean; raw: Json }[];
}

export const localTime = (ms: number): string => (ms > 0 ? `${dayOf(ms)}T${timeLabel(ms)}` : '');
export const fromLocalTime = (text: string): number => (text && new Date(text).getTime()) || 0;

export const draftOf = (note: Json): Draft => ({
  title: str(note.title),
  body: str(note.body),
  area: str(note.area) || 'default',
  due: localTime(num(note.dueAtMs)),
  repeat: str(note.repeat) || 'once',
  items: objects(note.items).map((raw) => ({ text: str(raw.text), done: raw.done === true, raw })),
});

/// Only the fields that differ from the note the draft was made from: the others may
/// have changed elsewhere meanwhile.
export function draftPatch(base: Json, draft: Draft): Json {
  const was = draftOf(base);
  const items = draft.items
    .filter((i) => i.text.trim() || i.text === i.raw.text)
    .map(({ raw, text, done }) => ({ ...raw, text, done }));
  return {
    ...(draft.title !== was.title ? { title: draft.title.trim() } : {}),
    ...(draft.body !== was.body ? { body: draft.body } : {}),
    ...(draft.area !== was.area ? areaField(draft.area) : {}),
    ...(draft.due !== was.due || (draft.due && draft.repeat !== was.repeat)
      ? // The field has no seconds: a date that was not touched keeps them.
        dueFields(draft.due === was.due ? num(base.dueAtMs) : fromLocalTime(draft.due), draft.repeat)
      : {}),
    ...(sameContent(items, was.items.map(({ raw, text, done }) => ({ ...raw, text, done })))
      ? {}
      : { items }),
  };
}
