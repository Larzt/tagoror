import { describe, expect, it } from 'vitest';
import { addPages, pagePatch, ratingPatch, readCollections, statePatch, typedPage } from './collections';
import type { Json } from './json';
import type { Put } from './merge';
import {
  closedLength, closePatch, draftOf, draftPatch, emptyDraft, forgottenEnd, isValid, lastProject, lasts, newSession, overlap,
  pausePatch, rateFor, recentTasks, resumePatch, startSession, stopPatch, withDuration, withTimes,
} from './session';
import { duration, type Project, readSessions } from './tracking';

const MIN = 60_000;
const at = (h: number, m = 0, s = 0, day = 22) => new Date(2026, 11, day, h, m, s).getTime();
const raw = (extra: Json = {}): Json => ({
  id: 'a', task: 'Tarea', project: 'p', start: at(9), end: 0, paused: 0, pauseStart: 0, rate: 30, updated: at(9), ...extra,
});
const project = (id: string, rate = -1, archived = false): Project => ({ id, name: id, color: '', client: '', rate, archived });
const log = (...list: Json[]) => readSessions({ sessions: list });
const one = (s: Json) => log(s)[0]!;

describe('Session de tracking.hpp', () => {
  it('pausar y reanudar suma la pausa', () => {
    const paused = { ...raw(), ...pausePatch(raw(), at(9, 30)) };
    expect(paused.pauseStart).toBe(at(9, 30));
    expect(pausePatch(paused, at(9, 40))).toEqual({});
    const back = { ...paused, ...resumePatch(paused, at(9, 45)) };
    expect([back.paused, back.pauseStart]).toEqual([15 * MIN, 0]);
    expect(resumePatch(back, at(10))).toEqual({});
    expect(duration(one(back), at(10))).toBe(45 * MIN);
  });
  it('reanudar con el reloj atrasado no resta', () => {
    expect(resumePatch(raw({ paused: 5, pauseStart: at(10) }), at(9))).toEqual({ paused: 5, pauseStart: 0 });
  });
  it('detener termina ahora; en pausa, donde empezó la pausa', () => {
    expect(stopPatch(raw(), at(10))).toEqual({ end: at(10), pauseStart: 0 });
    expect(stopPatch(raw({ pauseStart: at(9, 30) }), at(10))).toEqual({ end: at(9, 30), pauseStart: 0 });
    expect(stopPatch(raw(), at(8))).toEqual({ end: at(9), pauseStart: 0 });
    expect(stopPatch(raw({ end: at(9, 5) }), at(10))).toEqual({});
  });
});

describe('iniciar', () => {
  it('detiene la que corre y copia la tarifa del proyecto', () => {
    const [stopped, started] = startSession(raw({ futuro: 1 }), 'Otra', project('q', 45), 'b', at(11)) as Put[];
    expect(stopped!.element).toMatchObject({ id: 'a', end: at(11), futuro: 1, updated: at(11) });
    expect(started).toMatchObject({ key: 's:b', updated: at(11) });
    expect(started!.element).toEqual({
      id: 'b', task: 'Otra', project: 'q', start: at(11), end: 0, paused: 0, pauseStart: 0, rate: 45, updated: at(11),
    });
  });
  it('sin proyecto no hay tarifa, y sin nada en marcha no hay nada que detener', () => {
    const ops = startSession(undefined, 'Otra', undefined, 'b', 5) as Put[];
    expect(ops).toHaveLength(1);
    expect([ops[0]!.element.project, ops[0]!.element.rate]).toEqual(['', -1]);
  });
  it('recientes: cuatro distintas, sin la que corre', () => {
    const list = log(
      raw({ id: '0', task: 'Corre', start: 100 }),
      raw({ id: '1', task: 'corre', start: 99, end: 1 }),
      ...['Uno', 'uno', 'Dos', '', 'Tres', 'Cuatro', 'Cinco'].map((task, i) => raw({ id: `x${i}`, task, start: 90 - i, end: 1 })),
      raw({ id: 'z', task: 'Uno', project: 'q', start: 95, end: 1 }),
    );
    expect(recentTasks(list).map((s) => s.task + s.project)).toEqual(['Unoq', 'Unop', 'Dosp', 'Tresp']);
  });
  it('propone el proyecto de la última vez, si no está archivado', () => {
    const list = log(raw({ end: 1 }));
    expect(lastProject(list, [project('p')], 'tarea')).toBe('p');
    expect(lastProject(list, [project('p', 0, true)], 'tarea')).toBe('');
    expect(lastProject(list, [project('p')], '')).toBe('');
  });
});

describe('dos en marcha', () => {
  const now = raw({ id: 'b', start: at(10, 32) });
  it('la olvidada se cierra donde empieza la actual, o en su pausa si fue antes', () => {
    expect(forgottenEnd(one(raw()), one(now))).toBe(at(10, 32));
    expect(forgottenEnd(one(raw({ pauseStart: at(10) })), one(now))).toBe(at(10));
    expect(forgottenEnd(one(raw({ pauseStart: at(11) })), one(now))).toBe(at(10, 32));
  });
  it('se cierra a la hora elegida, no a la actual', () => {
    expect(closePatch(raw(), at(9, 50))).toEqual({ end: at(9, 50), pauseStart: 0 });
    expect(closePatch(raw({ pauseStart: at(9, 30) }), at(9, 50))).toEqual({ end: at(9, 50), pauseStart: 0 });
  });
  it('si se detuvo en otro equipo mientras tanto, conserva ese fin', () => {
    expect(closePatch(raw({ end: at(9, 40) }), at(9, 50))).toEqual({});
  });
  it('dice cuánto quedará, y no admite un fin futuro ni sin tiempo trabajado', () => {
    const s = one(raw({ paused: 10 * MIN }));
    expect(closedLength(s, at(10), at(11))).toBe(50 * MIN);
    expect(closedLength(s, at(11, 1), at(11))).toBe(-1);
    expect(closedLength(s, at(9, 10), at(11))).toBe(-1);
    expect(closedLength(s, at(8), at(11))).toBe(-1);
    expect(closedLength(s, 0, at(11))).toBe(-1);
  });
});

describe('formulario de sesión', () => {
  const done = raw({ start: at(9, 0, 20), end: at(10, 0, 40), paused: 10 * MIN });
  it('sin tocar nada no cambia nada, ni los segundos', () => {
    expect(draftPatch(done, draftOf(done), project('p', 99))).toEqual({});
    expect(draftPatch(done, { ...draftOf(done), task: ' Nueva ' }, project('p', 99))).toEqual({ task: 'Nueva' });
  });
  it('otro proyecto trae su tarifa; el mismo conserva la suya', () => {
    expect(rateFor(project('p', 99), done)).toBe(30);
    expect(draftPatch(done, { ...draftOf(done), project: 'q' }, project('q', 45))).toEqual({ project: 'q', rate: 45 });
    expect(draftPatch(done, { ...draftOf(done), project: '' }, undefined)).toEqual({ project: '', rate: -1 });
  });
  it('un fin anterior al inicio es del día siguiente', () => {
    const d = withTimes(draftOf(done), '2026-12-22', '23:30', '00:15')!;
    expect([d.start, d.end]).toEqual([at(23, 30), at(0, 15, 0, 23)]);
    expect(lasts(d, 0)).toBe(35 * MIN);
    expect(withTimes(draftOf(done), '2026-12-22', '', '10:00')).toBeNull();
    expect(withTimes(draftOf(done), '', '09:00', '10:00')).toBeNull();
  });
  it('la duración mueve el fin, con las pausas aparte', () => {
    const d = withDuration({ ...draftOf(done), start: at(9) }, 60 * MIN);
    expect(d.end).toBe(at(10, 10));
    expect(lasts(d, 0)).toBe(60 * MIN);
  });
  it('en marcha solo se mueve el inicio, y si se detuvo mientras tanto no se reabre', () => {
    const d = withTimes(draftOf(raw()), '2026-12-22', '08:45', '')!;
    expect(draftPatch(raw(), d, project('p'))).toEqual({ start: at(8, 45) });
    expect([isValid(d, at(9)), isValid(d, at(8))]).toEqual([true, false]);
  });
  it('no se guarda sin tarea ni con las pausas más largas que la sesión', () => {
    expect(isValid({ ...draftOf(done), task: ' ' }, 0)).toBe(false);
    expect(isValid({ ...draftOf(done), end: at(9, 5) }, 0)).toBe(false);
  });
  it('una nueva propone el hueco desde la última de hoy, o media hora', () => {
    const now = at(12, 0, 30);
    expect(emptyDraft(log(done), now)).toMatchObject({ start: at(10), end: at(12) });
    expect(emptyDraft(log(raw({ start: 1, end: at(20, 0, 0, 21) })), now)).toMatchObject({ start: at(11, 30), end: at(12) });
    const op = newSession({ task: 'T', project: project('p', 7), start: 1, end: 2 }, 'z', 3) as Put;
    expect(op.element).toMatchObject({ start: 1, end: 2, rate: 7, updated: 3 });
  });
  it('avisa del mayor solape con otra, desde un minuto', () => {
    const list = log(done, raw({ id: 'b', task: 'B', start: at(9, 50), end: at(11) }), raw({ id: 'c', start: at(8), end: at(9, 1) }));
    expect(overlap(draftOf(done), 'a', list, 0)).toMatchObject({ with: { id: 'b' } });
    expect(overlap({ ...draftOf(done), end: at(9, 50, 30) }, 'a', list.filter((s) => s.id === 'b'), 0)).toBeNull();
  });
});

describe('colecciones', () => {
  const [c] = readCollections({
    collections: [{ id: 'c', template: 'books', fields: ['progress', 'rating'], states: [{ id: 'x' }, { id: 'y', inProgress: true }, { id: 'z' }] }],
  });
  const item = (extra: Json = {}): Json => ({ id: 'i', collection: 'c', state: 'x', total: 100, progress: 0, started: 0, finished: 0, ...extra });
  it('la página no pasa del total ni baja de cero, y llegar al final no termina', () => {
    expect(addPages(item({ progress: 95 }), 10)).toEqual({ progress: 100 });
    expect(pagePatch(item(), 500)).toEqual({ progress: 100 });
    expect(pagePatch(item({ total: 0 }), 500)).toEqual({ progress: 500 });
    expect(pagePatch(item(), -3)).toEqual({ progress: 0 });
  });
  it('la página escrita: vacía o ilegible no guarda nada; 0 vale; de más, el total sin terminar', () => {
    for (const bad of ['', '  ', '-1', '12a', '1.5', '1e2', '0x10', '9999999999']) expect(typedPage(bad), bad).toBeNull();
    expect([typedPage('0'), typedPage(' 213 '), typedPage('007')]).toEqual([0, 213, 7]);
    const reading = item({ state: 'y', progress: 40, started: 1 });
    expect(pagePatch(reading, typedPage('0')!)).toEqual({ progress: 0 });
    expect(pagePatch(reading, typedPage('999')!)).toEqual({ progress: 100 });
  });
  it('empezar apunta la fecha solo la primera vez', () => {
    expect(statePatch(item(), c!, 'y', 5)).toEqual({ state: 'y', started: 5 });
    expect(statePatch(item({ started: 2 }), c!, 'y', 5)).toEqual({ state: 'y' });
  });
  it('terminar pone la fecha y la última página; volver atrás la quita', () => {
    expect(statePatch(item({ state: 'y', progress: 40 }), c!, 'z', 5)).toEqual({ state: 'z', finished: 5, progress: 100 });
    expect(statePatch(item({ total: 0 }), c!, 'z', 5)).toEqual({ state: 'z', finished: 5 });
    expect(statePatch(item(), { ...c!, fields: [] }, 'z', 5)).toEqual({ state: 'z', finished: 5 });
    expect(statePatch(item({ state: 'z', started: 1, finished: 4 }), c!, 'y', 5)).toEqual({ state: 'y', finished: 0 });
  });
  it('no escribe un estado que la colección no tiene en el archivo', () => {
    expect(statePatch(item(), c!, 'nada', 5)).toEqual({});
    expect(statePatch(item(), c!, 'x', 5)).toEqual({});
    const [bare] = readCollections({ collections: [{ id: 'c', template: 'books' }] });
    expect(statePatch(item(), bare!, bare!.states[1]!.id, 5)).toEqual({});
  });
  it('la valoración va de 0 a 5', () => {
    expect([ratingPatch(9), ratingPatch(0)]).toEqual([{ rating: 5 }, { rating: 0 }]);
  });
});
