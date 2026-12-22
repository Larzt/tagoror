import { type Day, parts, validDay, weekday } from './dates';
import { bool, clamp, type Json, num, objects, str, strings } from './json';

/// See include/core/event.hpp.

export interface PlannerEvent {
  id: string;
  title: string;
  task: boolean;
  date: Day;
  /// Minutes since midnight.
  start: number;
  end: number;
  repeat: number;
  allDay: boolean;
  endDate: Day;
  until: Day;
  skip: Day[];
  doneOn: Day[];
  category: string;
  description: string;
  remind: boolean;
  remindBefore: number;
  expanded: boolean;
  /// The link with Google Calendar; empty if it is only in Tagoror.
  calendar: string;
  googleId: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

const ACCENT = '#7c9cff';
const BUILTIN: Category[] = [
  { id: 'work', name: 'Trabajo', color: ACCENT },
  { id: 'personal', name: 'Personal', color: '#6fcf97' },
  { id: 'study', name: 'Estudios', color: '#4ecdc4' },
  { id: 'other', name: 'Otros', color: '#b98cff' },
];
const DAILY = 1;
const WEEKLY = 2;
const MONTHLY = 3;
const YEARLY = 4;
const LAST_MINUTE = 23 * 60 + 59;

function minutes(v: unknown, fallback: number): number {
  const m = /^(\d\d):(\d\d)$/.exec(str(v));
  if (!m) return fallback;
  const total = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? total : fallback;
}

export const clockLabel = (min: number): string =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function readEvents(root: Json): PlannerEvent[] {
  return objects(root.events).map((o) => {
    const date = validDay(o.date);
    const endDate = validDay(o.endDate);
    const allDay = bool(o.allDay);
    const start = minutes(o.start, 600);
    let end = minutes(o.end, 660);
    // It never splits across days, and an end before the start is one hour.
    if (allDay || (endDate && endDate > date)) end = LAST_MINUTE;
    else if (end <= start) end = Math.min(start + 60, LAST_MINUTE);
    return {
      id: str(o.id),
      title: str(o.title).trim() || 'Sin título',
      task: o.kind === 'task',
      date,
      start,
      end,
      repeat: clamp(Math.trunc(num(o.repeat)), 0, YEARLY),
      allDay,
      endDate,
      until: validDay(o.until),
      skip: strings(o.skip),
      doneOn: strings(o.doneOn),
      category: str(o.category, 'work'),
      description: str(o.description),
      remind: bool(o.remind),
      remindBefore: clamp(num(o.remindBefore, 10), 0, 24 * 60),
      expanded: bool(o.gcalExpanded),
      calendar: str(o.gcalId) && str(o.gcalCal),
      googleId: str(o.gcalId),
    };
  });
}

export const readCategories = (root: Json): Category[] => [
  ...BUILTIN,
  ...objects(root.categories).map((o) => ({
    id: str(o.id),
    name: str(o.name),
    color: /^#[0-9a-f]{6}$/i.test(str(o.color)) ? str(o.color) : ACCENT,
  })),
];

/// One nobody knows any more is painted in the accent instead of vanishing.
export const categoryOf = (list: Category[], id: string): Category =>
  list.find((c) => c.id === id) ?? { id, name: '', color: ACCENT };

/// A monthly one on the 31st skips short months, and a yearly 29 February only
/// falls on leap years.
export function eventOccursOn(e: PlannerEvent, day: Day): boolean {
  if (e.expanded || !e.date || day < e.date) return false;
  if (e.repeat && e.until && day > e.until) return false;
  if (e.skip.includes(day)) return false;
  const a = parts(day);
  const b = parts(e.date);
  switch (e.repeat) {
    case DAILY:
      return true;
    case WEEKLY:
      return weekday(day) === weekday(e.date);
    case MONTHLY:
      return a.d === b.d;
    case YEARLY:
      return a.d === b.d && a.m === b.m;
    default:
      return e.allDay && e.endDate ? day <= e.endDate : day === e.date;
  }
}

export const repeatName = (e: PlannerEvent): string =>
  ['', 'Cada día', 'Cada semana', 'Cada mes', 'Cada año'][e.repeat] ?? '';

export interface Block {
  event: PlannerEvent;
  column: number;
  columns: number;
}

/// Overlapping events side by side, each run of overlaps with its own columns.
export function layout(events: PlannerEvent[]): Block[] {
  const sorted = [...events].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Block[] = [];
  let group: Block[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const b of group) b.columns = ends.length;
    out.push(...group);
    group = [];
    ends = [];
  };
  for (const event of sorted) {
    if (group.length && event.start >= Math.max(...ends)) close();
    let column = ends.findIndex((end) => end <= event.start);
    if (column < 0) column = ends.length;
    ends[column] = event.end;
    group.push({ event, column, columns: 1 });
  }
  close();
  return out;
}
