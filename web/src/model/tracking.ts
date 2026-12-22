import { type Day, dayOf } from './dates';
import { bool, clamp, type Json, num, objects, str } from './json';

/// See include/core/tracking.hpp.

const PALETTE = [
  '#6f9bff', '#4fc99a', '#f2b757', '#ff7a6b', '#b98cff', '#45bdd8', '#ef86b8', '#a9b85f',
];
const NO_PROJECT = '#8b909a';

export interface Project {
  id: string;
  name: string;
  color: string;
  client: string;
  /// Per hour; negative: none.
  rate: number;
  archived: boolean;
}

export interface Session {
  id: string;
  /// To show: never empty.
  task: string;
  rawTask: string;
  project: string;
  start: number;
  /// 0 while it runs.
  end: number;
  paused: number;
  pauseStart: number;
  rate: number;
}

export const readProjects = (root: Json): Project[] =>
  objects(root.projects).map((o) => ({
    id: str(o.id),
    name: str(o.name).trim() || 'Sin nombre',
    color: PALETTE[clamp(Math.trunc(num(o.color)), 0, PALETTE.length - 1)]!,
    client: str(o.client).trim(),
    rate: num(o.rate, -1),
    archived: bool(o.archived),
  }));

/// Newest first.
export const readSessions = (root: Json): Session[] =>
  objects(root.sessions)
    .map((o) => ({
      id: str(o.id),
      task: str(o.task).trim() || 'Sin tarea',
      rawTask: str(o.task).trim(),
      project: str(o.project),
      start: num(o.start),
      end: num(o.end),
      paused: num(o.paused),
      pauseStart: num(o.pauseStart),
      rate: num(o.rate, -1),
    }))
    .sort((a, b) => b.start - a.start);

export const isOpen = (s: Session): boolean => s.end === 0;
export const isPaused = (s: Session): boolean => isOpen(s) && s.pauseStart > 0;

/// From start to end without the pauses.
export function duration(s: Session, now: number): number {
  const pause = s.paused + (isPaused(s) ? Math.max(0, now - s.pauseStart) : 0);
  return Math.max(0, (isOpen(s) ? now : s.end) - s.start - pause);
}
export const amount = (s: Session, now: number): number =>
  s.rate >= 0 ? (duration(s, now) / 3_600_000) * s.rate : 0;
export const total = (list: Session[], now: number): number =>
  list.reduce((sum, s) => sum + duration(s, now), 0);

export const projectOf = (list: Project[], id: string): Pick<Project, 'name' | 'color'> =>
  list.find((p) => p.id === id) ?? { name: 'Sin proyecto', color: NO_PROJECT };

export function byDay(list: Session[]): { day: Day; sessions: Session[] }[] {
  const out: { day: Day; sessions: Session[] }[] = [];
  for (const s of list) {
    const day = dayOf(s.start);
    const last = out.at(-1);
    if (last?.day === day) last.sessions.push(s);
    else out.push({ day, sessions: [s] });
  }
  return out;
}

export interface ProjectTotal {
  id: string;
  name: string;
  color: string;
  ms: number;
  amount: number;
}

/// What each project adds up to between two days, both included, longest first.
export function totals(
  sessions: Session[],
  projects: Project[],
  from: Day,
  to: Day,
  now: number,
): ProjectTotal[] {
  const out = new Map<string, ProjectTotal>();
  for (const s of sessions) {
    const day = dayOf(s.start);
    if (day < from || day > to) continue;
    const known = projects.some((p) => p.id === s.project) ? s.project : '';
    const t = out.get(known) ?? { id: known, ...pick(projectOf(projects, known)), ms: 0, amount: 0 };
    t.ms += duration(s, now);
    t.amount += amount(s, now);
    out.set(known, t);
  }
  return [...out.values()].sort((a, b) => b.ms - a.ms);
}
const pick = ({ name, color }: Pick<Project, 'name' | 'color'>) => ({ name, color });

const pad = (n: number) => String(n).padStart(2, '0');
/// "1:06:15"
export function clock(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
/// "1:25", hours and minutes.
export function hm(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}
/// "2 h 31 min"
export function words(ms: number): string {
  const all = Math.floor(Math.max(0, ms) / 60_000);
  const h = Math.floor(all / 60);
  const m = all % 60;
  return !h ? `${m} min` : !m ? `${h} h` : `${h} h ${m} min`;
}
export const money = (n: number): string =>
  `${n.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const rateLabel = (rate: number): string =>
  `${rate.toLocaleString('es', Number.isInteger(rate) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/h`;
