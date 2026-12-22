import { describe, expect, it } from 'vitest';
import { nextBirthday, readBirthdays, upcoming } from './birthdays';
import { readCollections, readItems, sortedItems } from './collections';
import { addDays, logTitle, relativeDay, validDay, weekStart } from './dates';
import { eventOccursOn, layout, readEvents } from './events';
import { contains, fileName } from './json';
import { plainMarkdown, renderMarkdown } from './markdown';
import { dueLabel, noteOccursOn, notesIn, readAreas, readNotes, safeUrl } from './notes';
import { countdown, readTimers, remaining, timerState } from './timers';
import { duration, readProjects, readSessions, totals, words } from './tracking';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const HOUR = 3_600_000;

describe('fechas', () => {
  it('suma días por encima de los cambios de hora y de año', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
  });
  it('rechaza los días que no existen', () => {
    expect(validDay('2026-02-30')).toBe('');
    expect(validDay('')).toBe('');
    expect(validDay('2028-02-29')).toBe('2028-02-29');
  });
  it('dice el día en relación con hoy', () => {
    const today = '2026-12-22';
    expect(relativeDay('2026-12-23', today)).toBe('Mañana');
    expect(relativeDay('2026-12-25', today)).toBe('Viernes');
    expect(relativeDay('2026-12-29', today)).toBe('29 dic');
    expect(relativeDay('2027-01-05', today)).toBe('5 ene 2027');
    expect(logTitle('2026-12-22', today)).toBe('HOY · MAR 22 DIC');
  });
});

describe('notas', () => {
  const root = {
    areas: [
      { id: 'b', name: 'Trabajo', pos: 1 },
      { id: 'default', name: 'Personal', pos: 0 },
    ],
    notes: [
      { id: '1', title: 'Uno' },
      { id: '2', title: 'Dos', area: 'b' },
      { id: '3', title: 'Tres', area: 'borrada' },
      { id: '4', type: 'del-futuro', images: ['ok.png', '../../fuera.png', '.oculto'] },
    ],
  };
  it('ordena las áreas y no pierde las notas de una borrada', () => {
    const notes = readNotes(root);
    const areas = readAreas(root);
    expect(areas.map((a) => a.name)).toEqual(['Personal', 'Trabajo']);
    expect(notesIn(notes, areas, 'default').map((n) => n.id)).toEqual(['1', '3', '4']);
    expect(notesIn(notes, areas, 'b').map((n) => n.id)).toEqual(['2']);
  });
  it('un tipo desconocido se lee como texto, y ninguna imagen sale de su carpeta', () => {
    const last = readNotes(root).at(-1)!;
    expect(last.type).toBe('text');
    expect(last.images).toEqual(['ok.png']);
    expect(fileName('a\\b.png')).toBe('');
  });
  it('enseña la fecha y las repeticiones como el escritorio', () => {
    const [n] = readNotes({
      notes: [{ id: 'r', type: 'reminder', dueAtMs: at(2026, 12, 25, 7, 30), repeat: 'weekly' }],
    });
    expect(dueLabel(n!, '2026-12-22')).toBe('Viernes 07:30');
    expect(noteOccursOn(n!, '2026-12-18')).toBe(true);
    expect(noteOccursOn(n!, '2026-12-19')).toBe(false);
    const [free] = readNotes({ notes: [{ type: 'reminder', due: 'cuando pueda' }] });
    expect(dueLabel(free!, '2026-12-22')).toBe('cuando pueda');
    expect(noteOccursOn(free!, '2026-12-22')).toBe(false);
  });
  it('solo abre direcciones normales', () => {
    expect(safeUrl('example.com/x')).toBe('https://example.com/x');
    expect(safeUrl('localhost:8080')).toBe('https://localhost:8080/');
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl(' data:text/html,x')).toBe('');
    expect(safeUrl('')).toBe('');
  });
  it('busca sin tildes ni mayúsculas', () => {
    expect(contains('CANCION', 'Una canción')).toBe(true);
    expect(contains('perro', 'Una canción')).toBe(false);
  });
});

describe('markdown', () => {
  it('no deja pasar HTML, imágenes remotas ni enlaces peligrosos', () => {
    const html = renderMarkdown(
      '<img src=x onerror=alert(1)>\n\n![a](https://example.com/a.png)\n\n[b](javascript:alert(1))',
    );
    expect(html).not.toMatch(/<img/);
    expect(html).not.toMatch(/href="javascript/);
  });
  it('dibuja las tareas y resume sin marcas', () => {
    expect(renderMarkdown('- [x] hecho\n- [ ] falta')).toMatch(/☑ hecho[\s\S]*☐ falta/);
    expect(plainMarkdown('# Título\n\nUn **texto** con `código`')).toBe('Título\nUn texto con código');
  });
});

describe('planner', () => {
  const event = (o: object) => readEvents({ events: [{ date: '2026-01-31', ...o }] })[0]!;
  it('repite como Event::occursOn()', () => {
    const monthly = event({ repeat: 3 });
    expect(eventOccursOn(monthly, '2026-02-28')).toBe(false);
    expect(eventOccursOn(monthly, '2026-03-31')).toBe(true);
    expect(eventOccursOn(monthly, '2025-12-31')).toBe(false);
    const weekly = event({ repeat: 2, until: '2026-02-14', skip: ['2026-02-07'] });
    expect(eventOccursOn(weekly, '2026-02-07')).toBe(false);
    expect(eventOccursOn(weekly, '2026-02-14')).toBe(true);
    expect(eventOccursOn(weekly, '2026-02-21')).toBe(false);
    expect(eventOccursOn(event({ gcalExpanded: true }), '2026-01-31')).toBe(false);
  });
  it('solo los de todo el día cubren varios', () => {
    const range = { endDate: '2026-02-02' };
    expect(eventOccursOn(event({ ...range, allDay: true }), '2026-02-01')).toBe(true);
    expect(eventOccursOn(event(range), '2026-02-01')).toBe(false);
    expect(event(range).end).toBe(23 * 60 + 59);
  });
  it('un final anterior al inicio es una hora', () => {
    expect(event({ start: '10:00', end: '09:00' }).end).toBe(660);
    expect(event({ start: '23:30', end: '23:00' }).end).toBe(23 * 60 + 59);
  });
  it('pone en columnas los que se pisan', () => {
    const list = readEvents({
      events: [
        { id: 'a', date: '2026-01-01', start: '09:00', end: '11:00' },
        { id: 'b', date: '2026-01-01', start: '10:00', end: '10:30' },
        { id: 'c', date: '2026-01-01', start: '10:30', end: '12:00' },
        { id: 'd', date: '2026-01-01', start: '12:00', end: '13:00' },
      ],
    });
    expect(layout(list).map((b) => [b.event.id, b.column, b.columns])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 1, 2],
      ['d', 0, 1],
    ]);
  });
});

describe('cumpleaños', () => {
  it('el 29 de febrero espera al año bisiesto', () => {
    const [b] = readBirthdays({ birthdays: [{ name: 'X', day: 29, month: 2 }] });
    expect(nextBirthday(b!, '2026-01-01')).toBe('2028-02-29');
  });
  it('ordena por el que viene antes', () => {
    const list = readBirthdays({
      birthdays: [
        { name: 'Lejos', day: 21, month: 12, year: 1990 },
        { name: 'Hoy', day: 22, month: 12, year: 1995 },
        { name: 'Mal', day: 31, month: 2 },
      ],
    });
    const out = upcoming(list, '2026-12-22');
    expect(out.map((u) => [u.birthday.name, u.when])).toEqual([
      ['Hoy', 'hoy'],
      ['Lejos', 'en 12 meses'],
    ]);
    expect(out[0]!.detail).toBe('22 dic · cumple 31');
  });
});

describe('temporizadores', () => {
  it('cuentan aunque la app estuviera cerrada', () => {
    const [t] = readTimers({ timers: [{ total: 60_000, state: 1, endsAt: 90_000 }] });
    expect(remaining(t!, 60_000)).toBe(30_000);
    expect(timerState(t!, 100_000)).toBe('terminado');
    expect(countdown(3_725_000)).toBe('1:02:05');
  });
});

describe('seguimiento', () => {
  const root = {
    projects: [{ id: 'p', name: 'Web', color: 99 }],
    sessions: [
      { id: 'a', project: 'p', start: at(2026, 12, 21, 9), end: at(2026, 12, 21, 11), paused: HOUR / 2, rate: 40 },
      { id: 'b', project: 'borrado', start: at(2026, 12, 22, 9), end: 0, pauseStart: at(2026, 12, 22, 10) },
    ],
  };
  const now = at(2026, 12, 22, 12);
  it('resta las pausas, también la que está en curso', () => {
    const [b, a] = readSessions(root);
    expect(duration(a!, now)).toBe(1.5 * HOUR);
    expect(duration(b!, now)).toBe(HOUR);
    expect(words(1.5 * HOUR)).toBe('1 h 30 min');
  });
  it('suma por proyecto dentro del rango', () => {
    const out = totals(readSessions(root), readProjects(root), '2026-12-21', '2026-12-27', now);
    expect(out.map((t) => [t.name, t.ms / HOUR, t.amount])).toEqual([
      ['Web', 1.5, 60],
      ['Sin proyecto', 1, 0],
    ]);
  });
});

describe('colecciones', () => {
  const c = readCollections({
    collections: [{ id: 'c', states: [{ id: 'p' }, { id: 'l', inProgress: true }, { id: 'f' }] }],
  })[0]!;
  const items = readItems({
    items: [
      { id: '1', collection: 'c', state: 'p', title: 'B', priority: 1, year: 0, author: 'Ana Zeta' },
      { id: '2', collection: 'c', state: 'p', title: 'a', priority: 3, queuePos: 2, year: 1999, author: 'Zoe Alba' },
      { id: '3', collection: 'c', state: 'p', title: 'C', priority: 3, queuePos: 1, year: 2001, author: 'X', authorKey: 'Mar' },
      { id: '4', collection: 'c', state: 'f', title: 'D', rating: 9, color: -4, cover: '../x' },
      { id: '5', collection: 'otra', state: 'p', title: 'E' },
    ],
  });
  const ids = (...args: Parameters<typeof sortedItems>) => sortedItems(...args).map((i) => i.id);
  it('ordena como Coll::sorted()', () => {
    expect(ids(items, c, 'p')).toEqual(['3', '2', '1']);
    expect(ids(items, c, 'p', 'title', true)).toEqual(['2', '1', '3']);
    expect(ids(items, c, 'p', 'author', true)).toEqual(['2', '3', '1']);
    expect(ids(items, c, 'p', 'year', true)).toEqual(['2', '3', '1']);
    expect(ids(items, c, 'p', 'year', false)).toEqual(['3', '2', '1']);
  });
  it('acota los valores raros', () => {
    const d = items[3]!;
    expect([d.rating, d.color, d.cover]).toEqual([5, '#3f6b73', '']);
  });
});
