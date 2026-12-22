import { type Day, daysBetween, makeDay, parts, shortDate, validDay } from './dates';
import { type Json, num, objects, str } from './json';

/// See include/core/birthday.hpp.

export interface Birthday {
  id: string;
  name: string;
  day: number;
  month: number;
  /// 0: unknown, and then there is no age.
  year: number;
  relation: string;
}

export const readBirthdays = (root: Json): Birthday[] =>
  objects(root.birthdays).map((o) => ({
    id: str(o.id),
    name: str(o.name).trim() || 'Sin nombre',
    day: num(o.day, 1),
    month: num(o.month, 1),
    year: num(o.year),
    relation: str(o.relation).trim(),
  }));

/// The next one, today included, or empty. A 29 February waits for a leap year.
export function nextBirthday(b: Birthday, today: Day): Day {
  const { y } = parts(today);
  for (let year = y; year <= y + 8; ++year) {
    const day = validDay(makeDay(year, b.month, b.day));
    if (day && day >= today) return day;
  }
  return '';
}

export const birthdaysOn = (list: Birthday[], day: Day): Birthday[] =>
  list.filter((b) => validDay(makeDay(parts(day).y, b.month, b.day)) === day);

export const ageOn = (b: Birthday, day: Day): number =>
  b.year > 0 ? Math.max(0, parts(day).y - b.year) : 0;

export interface Upcoming {
  birthday: Birthday;
  next: Day;
  when: string;
  detail: string;
}

export const upcoming = (list: Birthday[], today: Day): Upcoming[] =>
  list
    .map((birthday) => ({ birthday, next: nextBirthday(birthday, today) }))
    .filter((x) => x.next)
    .sort((a, b) => a.next.localeCompare(b.next) || a.birthday.name.localeCompare(b.birthday.name))
    .map(({ birthday, next }) => {
      const n = daysBetween(today, next);
      const age = ageOn(birthday, next);
      return {
        birthday,
        next,
        when:
          n === 0
            ? 'hoy'
            : n === 1
              ? 'mañana'
              : n < 14
                ? `en ${n} días`
                : n < 60
                  ? `en ${Math.floor(n / 7)} sem`
                  : `en ${Math.floor(n / 30)} meses`,
        detail: [shortDate(next, today), age ? `cumple ${age}` : '', birthday.relation]
          .filter(Boolean)
          .join(' · '),
      };
    });
