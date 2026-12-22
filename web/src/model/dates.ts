/// Days are "YYYY-MM-DD" in local time, as the planner stores them.

export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export const makeDay = (y: number, m: number, d: number): Day =>
  `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
export const dayOf = (when: Date | number): Day => {
  const d = new Date(when);
  return makeDay(d.getFullYear(), d.getMonth() + 1, d.getDate());
};
export function parts(day: Day): { y: number; m: number; d: number } {
  const [y = 0, m = 0, d = 0] = day.split('-').map(Number);
  return { y, m, d };
}
/// Noon, so a clock change never moves it to another day.
export const dateOf = (day: Day): Date => {
  const { y, m, d } = parts(day);
  return new Date(y, m - 1, d, 12);
};
/// The day if it exists ("2026-02-30" does not), or empty.
export function validDay(v: unknown): Day {
  if (typeof v !== 'string') return '';
  const day = v.slice(0, 10);
  return /^\d{4}-\d\d-\d\d$/.test(day) && dayOf(dateOf(day)) === day ? day : '';
}
export function addDays(day: Day, n: number): Day {
  const d = dateOf(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
}
export const daysBetween = (from: Day, to: Day): number =>
  Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000);
/// 1 Monday … 7 Sunday.
export const weekday = (day: Day): number => dateOf(day).getDay() || 7;
export const weekStart = (day: Day): Day => addDays(day, 1 - weekday(day));

const format = (day: Day, options: Intl.DateTimeFormatOptions) =>
  dateOf(day).toLocaleDateString('es', options).replace(/\./g, '');
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const timeLabel = (ms: number): string => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const weekdayName = (day: Day): string => capital(format(day, { weekday: 'long' }));
/// "22 dic", or "22 dic 2025" from another year.
export const shortDate = (day: Day, today: Day = dayOf(Date.now())): string =>
  format(day, {
    day: 'numeric',
    month: 'short',
    ...(parts(day).y === parts(today).y ? {} : { year: 'numeric' }),
  });
/// "Diciembre", with the year when it is another one.
export function monthTitle(day: Day, today: Day): string {
  const name = capital(format(day, { month: 'long' }));
  return parts(day).y === parts(today).y ? name : `${name} ${parts(day).y}`;
}
/// "Hoy", "Mañana", "Viernes" within the week, "22 dic" beyond.
export function relativeDay(day: Day, today: Day): string {
  const n = daysBetween(today, day);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  return n > 1 && n < 7 ? weekdayName(day) : shortDate(day, today);
}
/// "HOY · MAR 22 DIC"
export function logTitle(day: Day, today: Day): string {
  const n = daysBetween(day, today);
  const date = `${format(day, { weekday: 'short' })} ${shortDate(day, today)}`;
  return (n === 0 ? `Hoy · ${date}` : n === 1 ? `Ayer · ${date}` : date).toUpperCase();
}
