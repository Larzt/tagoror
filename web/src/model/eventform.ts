import { addDays, type Day, daysBetween, validDay } from './dates';
import { type Category, clockLabel, type PlannerEvent, readEvents } from './events';
import { type Json, objects, str, strings } from './json';

/// Creating and changing events, with the rules of the desktop's form
/// (PlannerView::saveEditor()) and of what Google Calendar lets change.

const CALENDAR = 'gcal:';
const ONCE = 0;

/// The calendars that can be written to. Drive does not say: each computer keeps it in
/// its settings. The main one, whose id is the account, always can; and so can one with
/// an event uploaded by Tagoror, as those imported from Google get an id that starts
/// with "gcal-" (CalendarSync::derivedId()). `allowed` are the ones the user vouched for.
export function writableCalendars(
  events: PlannerEvent[],
  account: string,
  allowed: readonly string[],
): Set<string> {
  const out = new Set(allowed);
  if (account) out.add(account.toLowerCase());
  for (const e of events)
    if (e.calendar && !e.id.startsWith('gcal-') && !isInstance(e)) out.add(e.calendar);
  return out;
}
/// Event::gcalInstance(): one day of a Google series, kept as an event of its own.
const isInstance = (e: PlannerEvent) => e.googleId.includes('_');

export type Locked = '' | 'suelta' | 'calendario';
/// Why an event cannot be changed here.
export function lockOf(e: PlannerEvent, writable: ReadonlySet<string>): Locked {
  if (e.expanded || isInstance(e)) return 'suelta';
  return e.calendar && !writable.has(e.calendar) ? 'calendario' : '';
}

/// Tagoror's, and the Google calendars it can go to. A linked one stays in its calendar:
/// moving it is for the computer. The one it has is always there.
export function categoriesFor(
  all: Category[],
  writable: ReadonlySet<string>,
  current?: PlannerEvent,
): Category[] {
  return all.filter((c) => {
    if (!c.id.startsWith(CALENDAR) || c.id === current?.category) return true;
    const calendar = c.id.slice(CALENDAR.length);
    return current?.calendar ? calendar === current.calendar : writable.has(calendar);
  });
}
export const isCalendar = (category: string): boolean => category.startsWith(CALENDAR);

export interface Draft {
  title: string;
  task: boolean;
  date: Day;
  allDay: boolean;
  start: string;
  end: string;
  /// Last day of an all-day one; empty, the same.
  lastDay: Day;
  repeat: number;
  until: Day;
  category: string;
  /// Minutes before; -1, no alert.
  alert: number;
  description: string;
}

export const ALERTS: [number, string][] = [
  [-1, 'Sin aviso'],
  [0, 'Al empezar'],
  [5, '5 min antes'],
  [10, '10 min antes'],
  [15, '15 min antes'],
  [30, '30 min antes'],
  [60, '1 h antes'],
  [120, '2 h antes'],
  [1440, '1 día antes'],
];
export const REPEATS = ['No se repite', 'Cada día', 'Cada semana', 'Cada mes', 'Cada año'];

/// The next hour if it is for today; ten o'clock on another day.
export function emptyDraft(day: Day, today: Day, hour: number): Draft {
  const from = day === today ? Math.min(hour + 1, 23) : 10;
  return {
    title: '',
    task: false,
    date: day,
    allDay: false,
    start: clockLabel(from * 60),
    end: from === 23 ? '23:59' : clockLabel((from + 1) * 60),
    lastDay: '',
    repeat: ONCE,
    until: '',
    category: 'work',
    alert: -1,
    description: '',
  };
}
const one = (raw: Json): PlannerEvent => readEvents({ events: [raw] })[0]!;

export function draftOf(raw: Json): Draft {
  const e = one(raw);
  return {
    title: str(raw.title),
    task: e.task,
    date: e.date,
    allDay: e.allDay,
    start: clockLabel(e.start),
    // Its own end, not the one it is painted with.
    end: spanOf(raw) ? str(raw.end) : clockLabel(e.end),
    lastDay: e.allDay && e.endDate > e.date ? e.endDate : '',
    repeat: e.repeat,
    until: e.repeat ? e.until : '',
    category: e.category,
    alert: e.remind ? e.remindBefore : -1,
    description: e.description,
  };
}

/// Days a timed event from Google goes on for beyond its first: 1 if it crosses midnight.
/// It keeps them when it is moved.
export function spanOf(raw?: Json): number {
  if (!raw || raw.allDay === true) return 0;
  const from = validDay(raw.date);
  const to = validDay(raw.endDate);
  return from && to > from ? daysBetween(from, to) : 0;
}

export type Field = 'date' | 'start' | 'end' | 'lastDay' | 'until';
/// What stops it from being saved, or null.
export function problemOf(d: Draft, raw?: Json): { field: Field; text: string } | null {
  const time = /^\d\d:\d\d$/;
  if (!validDay(d.date)) return { field: 'date', text: 'Falta la fecha.' };
  if (d.allDay) {
    if (d.lastDay && d.lastDay < d.date)
      return { field: 'lastDay', text: 'El último día no puede ser anterior a la fecha.' };
  } else {
    if (!time.test(d.start)) return { field: 'start', text: 'Falta la hora de inicio.' };
    if (!time.test(d.end)) return { field: 'end', text: 'Falta la hora de fin.' };
    if (!spanOf(raw) && d.end <= d.start)
      return { field: 'end', text: 'El fin tiene que ser posterior al inicio, el mismo día.' };
  }
  if (d.repeat && d.until && d.until < d.date)
    return { field: 'until', text: 'La repetición no puede acabar antes de la fecha.' };
  return null;
}

/// Only what was touched, as Event::toJson() writes it: opening and saving without
/// changes changes nothing, even in an event written in some other way.
export function draftPatch(raw: Json, d: Draft): Json {
  const was = draftOf(raw);
  const out: Json = {};
  const touched = (...keys: (keyof Draft)[]) => keys.some((k) => d[k] !== was[k]);
  if (d.title.trim() !== was.title.trim()) out.title = d.title.trim();
  if (touched('task')) out.kind = d.task ? 'task' : 'event';
  if (touched('date', 'allDay', 'start', 'end', 'lastDay')) {
    const span = d.allDay ? 0 : spanOf(raw);
    out.date = d.date;
    out.allDay = d.allDay || undefined;
    out.start = d.allDay ? '00:00' : d.start;
    out.end = d.allDay ? '23:59' : d.end;
    out.endDate = d.allDay
      ? d.lastDay > d.date ? d.lastDay : undefined
      : span ? addDays(d.date, span) : undefined;
  }
  if (touched('repeat', 'until')) {
    out.repeat = d.repeat;
    out.until = d.repeat && d.until ? d.until : undefined;
  }
  if (touched('category')) out.category = d.category;
  if (touched('alert')) {
    out.remind = d.alert >= 0;
    // Without an alert the previous lead stays, to come back to it.
    if (d.alert >= 0) out.remindBefore = d.alert === 10 ? undefined : d.alert;
  }
  if (d.description !== was.description) out.description = d.description;
  return out;
}
/// `undefined` takes a field out.
export function patched(raw: Json, patch: Json): Json {
  const out = { ...raw, ...patch };
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete out[k];
  return out;
}

/// With every field the desktop always writes.
export const newEvent = (d: Draft, id: string): Json =>
  patched(
    {
      id,
      title: '',
      kind: 'event',
      date: '',
      start: '10:00',
      end: '11:00',
      repeat: ONCE,
      category: 'work',
      remind: false,
      description: '',
      doneOn: [],
      fired: 0,
    },
    draftPatch({}, d),
  );

export const donePatch = (raw: Json, day: Day, done: boolean): Json => {
  const rest = strings(raw.doneOn).filter((d) => d !== day);
  return { doneOn: done ? [...rest, day] : rest };
};

/// Whether some day cancelled in Google would stop matching the series.
export const breaksSkips = (raw: Json, d: Draft): boolean => {
  const was = draftOf(raw);
  return (
    strings(raw.skip).length > 0 && d.repeat > 0 && (d.date !== was.date || d.repeat !== was.repeat)
  );
};
export const eventIn = (root: Json, id: string): Json | undefined =>
  objects(root.events).find((e) => str(e.id) === id);
