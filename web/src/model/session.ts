import { dayOf, timeLabel } from './dates';
import { patchElement, putOf } from './edit';
import { type Json, num, str } from './json';
import type { Op } from './merge';
import { isOpen, isPaused, type Project, type Session } from './tracking';

/// Changes to the log of Seguimiento: Session in include/core/tracking.hpp, and what
/// the desktop's panel and session form do with it.

const MINUTE = 60_000;

const timesOf = (raw: Json) => ({
  start: num(raw.start),
  end: num(raw.end),
  paused: num(raw.paused),
  pauseStart: num(raw.pauseStart),
});
const running = (raw: Json) => timesOf(raw).end === 0;

/// Session::pause(), resume() and stop(), as patches.
export function pausePatch(raw: Json, now: number): Json {
  return running(raw) && !timesOf(raw).pauseStart ? { pauseStart: now } : {};
}
export function resumePatch(raw: Json, now: number): Json {
  const { paused, pauseStart } = timesOf(raw);
  if (!running(raw) || !pauseStart) return {};
  return { paused: paused + Math.max(0, now - pauseStart), pauseStart: 0 };
}
/// Stopped while paused, it ends where the pause began.
export function stopPatch(raw: Json, now: number): Json {
  if (!running(raw)) return {};
  const { start, pauseStart } = timesOf(raw);
  return { end: Math.max(pauseStart || now, start), pauseStart: 0 };
}

/// When a session forgotten on another device ends: where the current one starts, or
/// where its own pause began if that was before.
export const forgottenEnd = (old: Session, current: Session): number =>
  Math.max(old.start, isPaused(old) ? Math.min(old.pauseStart, current.start) : current.start);
/// Closed at the hour chosen on the phone. If it was stopped elsewhere meanwhile, that
/// end stays.
export const closePatch = (raw: Json, end: number): Json =>
  running(raw) ? { end: Math.max(end, timesOf(raw).start), pauseStart: 0 } : {};
/// What it would last, or -1 if it cannot end then: it is still to come, or there is
/// nothing left of the session.
export function closedLength(s: Session, end: number, now: number): number {
  const ms = end - s.start - s.paused;
  return end <= now && ms > 0 ? ms : -1;
}

/// Panel::startTracking(): what runs stops and this starts, with the project's rate.
export function startSession(
  current: Json | undefined,
  task: string,
  project: Project | undefined,
  id: string,
  now: number,
  last?: Op,
): Op[] {
  const stopped = current && patchElement('s', current, stopPatch(current, now), now, last);
  return [...(stopped ? [stopped] : []), newSession({ task, project, start: now, end: 0 }, id, now)];
}

export function newSession(
  s: { task: string; project: Project | undefined; start: number; end: number },
  id: string,
  now: number,
): Op {
  return putOf('s', {
    id,
    task: s.task,
    project: s.project?.id ?? '',
    start: s.start,
    end: s.end,
    paused: 0,
    pauseStart: 0,
    rate: s.project?.rate ?? -1,
    updated: now,
  });
}

const sameTask = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/// The last four different tasks, without what is running. `log` is newest first.
export function recentTasks(log: Session[]): Session[] {
  const same = (a: Session) => (b: Session) => sameTask(a.rawTask, b.rawTask) && a.project === b.project;
  const open = log.filter(isOpen);
  const out: Session[] = [];
  for (const s of log) {
    if (!s.rawTask || open.some(same(s)) || out.some(same(s))) continue;
    if (out.push(s) === 4) break;
  }
  return out;
}
/// The project this task had last time, if it can still be chosen.
export function lastProject(log: Session[], projects: Project[], task: string): string {
  const id = task && log.find((s) => sameTask(s.rawTask, task))?.project;
  return projects.find((p) => p.id === id && !p.archived)?.id ?? '';
}

/// What the form edits. The instants are kept as they are until their field is
/// touched: writing the task again must not round the seconds away.
export interface Draft {
  task: string;
  project: string;
  start: number;
  /// 0 while it runs.
  end: number;
  paused: number;
}
export const draftOf = (raw: Json): Draft => {
  const { start, end, paused } = timesOf(raw);
  return { task: str(raw.task), project: str(raw.project), start, end, paused };
};
/// The gap that was forgotten: from the end of the last session, if it was today, to
/// now. If not, the last half hour.
export function emptyDraft(log: Session[], now: number): Draft {
  const end = now - (now % MINUTE);
  const last = Math.max(0, ...log.map((s) => s.end));
  const start = last > 0 && last < end && dayOf(last) === dayOf(now) ? last - (last % MINUTE) : end - 30 * MINUTE;
  return { task: '', project: '', start, end, paused: 0 };
}

const instant = (day: string, time: string, plusDays = 0): number => {
  const [y = NaN, m = NaN, d = NaN] = day.split('-').map(Number);
  const [h = NaN, min = NaN] = time.split(':').map(Number);
  return new Date(y, m - 1, d + plusDays, h, min).getTime();
};
/// The day and times as typed. An end that is not after the start is of the next day.
/// Null while they do not say an instant.
export function withTimes(d: Draft, day: string, from: string, to: string): Draft | null {
  const start = instant(day, from);
  if (!Number.isFinite(start)) return null;
  if (!d.end) return { ...d, start };
  let end = instant(day, to);
  if (end <= start) end = instant(day, to, 1);
  return Number.isFinite(end) ? { ...d, start, end } : null;
}
/// Worked time, so the end moves with the pauses on top.
export const withDuration = (d: Draft, ms: number): Draft => ({ ...d, end: d.start + ms + d.paused });
export const lasts = (d: Draft, now: number): number => (d.end || now) - d.start - d.paused;
export const isValid = (d: Draft, now: number): boolean =>
  !!d.task.trim() && (d.end ? lasts(d, now) > 0 : d.start < now);

/// The rate a session has with this project: its own if it does not change.
export function rateFor(project: Project | undefined, base?: Json): number {
  if (!project) return -1;
  return base && str(base.project) === project.id ? num(base.rate, -1) : project.rate;
}
/// Only what was changed in the form, so that what happened to the rest meanwhile (it
/// was stopped on the computer) stays.
export function draftPatch(base: Json, d: Draft, project: Project | undefined): Json {
  const old = draftOf(base);
  const patch: Json = {};
  if (d.task.trim() !== old.task) patch.task = d.task.trim();
  if (d.project !== old.project) {
    patch.project = project?.id ?? '';
    patch.rate = rateFor(project, base);
  }
  if (d.start !== old.start) patch.start = d.start;
  if (old.end && d.end !== old.end) patch.end = d.end;
  return patch;
}

/// The other session it overlaps the most, from a minute on.
export function overlap(
  d: Draft,
  id: string,
  log: Session[],
  now: number,
): { ms: number; with: Session } | null {
  let worst: { ms: number; with: Session } | null = null;
  for (const s of log) {
    if (s.id === id) continue;
    const ms = Math.min(d.end || now, s.end || now) - Math.max(d.start, s.start);
    if (ms >= MINUTE && ms > (worst?.ms ?? 0)) worst = { ms, with: s };
  }
  return worst;
}
export const span = (s: Session): string =>
  `${timeLabel(s.start)}–${isOpen(s) ? 'ahora' : timeLabel(s.end)}`;
