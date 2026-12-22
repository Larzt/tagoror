import { type Day, dayOf, parts, relativeDay, timeLabel, weekday } from './dates';
import { bool, contains, fileName, type Json, num, objects, str, strings } from './json';

/// See include/core/note.hpp and area.hpp.

export type NoteType = 'text' | 'check' | 'reminder' | 'voice' | 'markdown';

export interface Note {
  id: string;
  type: NoteType;
  title: string;
  body: string;
  area: string;
  due: string;
  dueAt: number;
  repeat: 'once' | 'weekly' | 'yearly';
  fired: boolean;
  folded: boolean;
  durationMs: number;
  items: { text: string; done: boolean }[];
  links: { url: string; label: string }[];
  images: string[];
}

export interface Area {
  id: string;
  name: string;
  glyph: string;
}

/// Notes from before areas carry no area: they belong to this one.
const DEFAULT_AREA = 'default';
const TYPES: NoteType[] = ['text', 'check', 'reminder', 'voice', 'markdown'];

export function readNotes(root: Json): Note[] {
  return objects(root.notes).map((o) => ({
    id: str(o.id),
    type: TYPES.find((t) => t === o.type) ?? 'text',
    title: str(o.title).trim(),
    body: str(o.body),
    area: str(o.area) || DEFAULT_AREA,
    due: str(o.due),
    dueAt: num(o.dueAtMs),
    repeat: o.repeat === 'weekly' || o.repeat === 'yearly' ? o.repeat : 'once',
    fired: bool(o.fired),
    folded: bool(o.folded),
    durationMs: num(o.durationMs),
    items: objects(o.items).map((i) => ({ text: str(i.text), done: bool(i.done) })),
    links: objects(o.links).map((l) => ({ url: str(l.url), label: str(l.label) })),
    images: strings(o.images).map(fileName).filter(Boolean),
  }));
}

export function readAreas(root: Json): Area[] {
  const areas = objects(root.areas)
    .map((o) => ({ id: str(o.id), name: str(o.name), glyph: str(o.glyph), pos: num(o.pos) }))
    .sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
  return areas.length ? areas : [{ id: DEFAULT_AREA, name: 'Personal', glyph: '' }];
}

/// The notes of an area. The first one also shows those whose area is gone:
/// a note must never be out of reach.
export function notesIn(notes: Note[], areas: Area[], areaId: string): Note[] {
  const known = new Set(areas.map((a) => a.id));
  const first = areas[0]?.id === areaId;
  return notes.filter((n) => n.area === areaId || (first && !known.has(n.area)));
}

export const canHaveDate = (n: Note): boolean => n.type === 'reminder' || n.type === 'check';
export const isScheduled = (n: Note): boolean => canHaveDate(n) && n.dueAt > 0;

export function dueLabel(n: Note, today: Day): string {
  if (!canHaveDate(n)) return '';
  if (!isScheduled(n)) return n.due;
  return `${relativeDay(dayOf(n.dueAt), today)} ${timeLabel(n.dueAt)}`;
}

export const repeatLabel = (n: Note): string =>
  !isScheduled(n) || n.repeat === 'once' ? '' : n.repeat === 'weekly' ? 'Cada semana' : 'Cada año';

/// Repeating ones match in both directions, dates before the first included.
export function noteOccursOn(n: Note, day: Day): boolean {
  if (!isScheduled(n)) return false;
  const base = dayOf(n.dueAt);
  if (n.repeat === 'weekly') return weekday(day) === weekday(base);
  if (n.repeat === 'yearly') {
    const a = parts(day);
    const b = parts(base);
    return a.d === b.d && a.m === b.m;
  }
  return day === base;
}

export const noteMatches = (n: Note, query: string): boolean =>
  contains(
    query,
    n.title,
    n.body,
    ...n.items.map((i) => i.text),
    ...n.links.flatMap((l) => [l.label, l.url]),
  );

/// An address that can be opened, or empty: a synced note must not run anything.
export function safeUrl(url: string): string {
  const text = url.trim();
  if (!text) return '';
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}
