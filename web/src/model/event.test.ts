import { describe, expect, it } from 'vitest';
import { deleteEvent, putEvent } from './edit';
import {
  breaksSkips, categoriesFor, donePatch, type Draft, draftOf, draftPatch, emptyDraft, lockOf, newEvent, patched, problemOf, writableCalendars,
} from './eventform';
import { RESTORE_MS } from './eventmerge';
import { readCategories, readEvents } from './events';
import type { Json } from './json';
import { CalendarDesktop, Google } from './calendar.testing';
import { alive, applyOps, EVENTS, isMarked, learn, type Loss, lossesOf, NOTES, type Op, recover, reopen, replaced, settle, unseenEvent, type World } from './merge';

const raw = (extra: Json = {}): Json => ({
  id: 'a', title: 'T', kind: 'event', date: '2026-12-22', start: '10:00', end: '11:00', repeat: 0,
  category: 'work', remind: false, description: '', doneOn: [], fired: 7, updated: 100, ...extra,
});
const link = { gcalCal: 'yo@x', gcalId: 'g1', gcalHash: 'h' };
const world = (events: Json[], deleted: Json = {}): World => ({
  [NOTES]: { notes: [], deleted }, [EVENTS]: { categories: [], events },
});
const events = (w: World) => w[EVENTS]!.events as Json[];
const edit = (old: Json, patch: Json, now: number, last?: Op) => putEvent(old, patched(old, patch), now, last)!;
const after = (w: World, ...ops: Op[]) => events(applyOps(w, ops))[0];
const form = (e: Json, d: Partial<Draft>) => patched(e, draftPatch(e, { ...draftOf(e), ...d }));

describe('un cambio del móvil sobre lo que hay en Drive', () => {
  it('conserva el enlace, skip y lo que no conoce, aunque llegaran después de leerlo', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    const there = raw({ ...link, skip: ['2026-12-29'], futuro: 1, updated: 150 });
    expect(after(world([there]), op)).toEqual({ ...there, title: 'M', updated: 200 });
  });
  it('se repone si el PC solo ha anotado el enlace o que sonó', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    expect(after(world([raw({ ...link, updated: 300 })]), op)).toMatchObject({ ...link, title: 'M', updated: 301 });
  });
  it('pero si el PC cambió después ese campo, gana el PC', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    const w = world([raw({ title: 'PC', updated: 300 })]);
    expect(applyOps(w, [op])).toBe(w);
    const out = settle(new Map([[op.key, op]]), [op], w, new Set([EVENTS]), 400);
    expect(out.dropped).toEqual([op]);
  });
  it('si cambió otro, se quedan los dos', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    expect(after(world([raw({ description: 'PC', updated: 300 })]), op)).toMatchObject({ title: 'M', description: 'PC' });
  });
  it('fecha y horas van juntas', () => {
    const op = edit(raw(), { start: '09:00' }, 200);
    const w = world([raw({ date: '2026-12-25', updated: 300 })]);
    expect(applyOps(w, [op])).toBe(w);
  });
  it('subido hace más de cinco minutos, volver al valor de antes es cosa del PC', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    const w = world([after(world([raw()]), op)!]);
    const sent = settle(new Map([[op.key, op]]), [op], w, new Set([EVENTS]), 1000).arrived[0]!;
    const back = (updated: number) => world([raw({ updated })]);
    expect(after(back(1000 + RESTORE_MS), sent)!.title).toBe('M');
    expect(after(back(1001 + RESTORE_MS), sent)!.title).toBe('T');
  });
  it('dos cambios seguidos cuentan los dos', () => {
    const first = edit(raw(), { title: 'M' }, 200);
    const seen = after(world([raw()]), first)!;
    const both = edit(seen, { category: 'study' }, 210, first);
    expect(after(world([raw({ ...link, updated: 300 })]), both)).toMatchObject({ title: 'M', category: 'study', ...link });
  });
  it('no pone el cambio sobre una versión vieja que ha perdido el enlace', () => {
    const op = edit(raw(), { title: 'M' }, 500);
    const taught = learn([op], world([raw({ ...link, updated: 300 })]));
    expect(after(world([raw()]), ...taught)).toMatchObject({ ...link, title: 'M' });
  });
  it('ni toma por buena la que escribió el propio móvil antes de ver el enlace', () => {
    const op = edit(raw(), { title: 'M' }, 500);
    const mine = after(world([raw()]), op)!;
    const late = world([raw({ ...link, updated: 300 })]);
    const taught = learn(learn([op], world([mine])), late);
    expect(after(late, ...taught)).toMatchObject({ ...link, title: 'M' });
    expect(after(world([mine]), ...taught)).toMatchObject({ ...link, title: 'M' });
  });
  it('otra hora vuelve a avisar; otro título, no', () => {
    expect(after(world([raw()]), edit(raw(), { start: '09:00' }, 200))!.fired).toBe(0);
    expect(after(world([raw()]), edit(raw(), { title: 'M' }, 200))!.fired).toBe(7);
  });
  it('marcar un día no pisa los que marcó el PC', () => {
    const task = raw({ kind: 'task', repeat: 2, doneOn: ['2026-12-22'] });
    const op = edit(task, donePatch(task, '2026-12-29', true), 200);
    const pc = { ...task, doneOn: ['2026-12-22', '2027-01-05'], updated: 300 };
    expect(after(world([pc]), op)!.doneOn).toEqual(['2026-12-22', '2027-01-05', '2026-12-29']);
    const off = edit(task, donePatch(task, '2026-12-22', false), 200);
    expect(after(world([pc]), off)!.doneOn).toEqual(['2027-01-05']);
  });
  it('nuevo, se añade una vez aunque se aplique dos', () => {
    const op = putEvent(null, raw(), 200)!;
    const once = applyOps(world([]), [op]);
    expect(events(once)).toHaveLength(1);
    expect(applyOps(once, [op])).toBe(once);
  });
});

describe('nada de un evento se pierde en silencio', () => {
  const done = (op: Op, w: World, now = 1000) => settle(new Map([[op.key, op]]), [op], w, new Set([NOTES, EVENTS]), now);
  const upload = (op: Op, old: Json, now = 1000) => done(op, applyOps(world([old]), [op]), now).arrived[0]!;
  it('los casos exactos: el PC lo hace sonar y se detiene, o lo enlaza con Google', () => {
    const op = edit(raw(), { title: 'M', start: '09:00' }, 500);
    const clock = { now: 1000 };
    const rung = new CalendarDesktop(null, clock);
    rung.lists.e = [raw()];
    rung.save(() => rung.set('a', { fired: 1_766_397_600_000 }));
    const google = new Google(clock);
    const linked = new CalendarDesktop(google, clock);
    linked.lists.e = [raw()];
    linked.pass(linked.files());
    expect(linked.events[0]).toMatchObject({ title: 'T', gcalId: expect.any(String) as string });
    for (const pc of [rung, linked]) {
      const there = pc.events[0]!;
      expect(there.updated).toBeGreaterThan(500);
      const w = world([there]);
      const out = after(w, op)!;
      // Another time rings again.
      expect(out).toEqual({ ...there, title: 'M', start: '09:00', fired: 0, updated: Number(there.updated) + 1 });
      expect(done(op, applyOps(w, [op]))).toMatchObject({ dropped: [], losses: [] });
    }
  });
  it('si el PC cambió lo mismo, gana, avisa y se recupera sin tocar lo demás', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    const there = raw({ ...link, title: 'PC', description: 'PC', updated: 300 });
    const { losses } = done(op, world([there]));
    expect(losses).toMatchObject([{ kind: 'mine', element: { title: 'M', description: 'PC' }, winner: { title: 'PC' } }]);
    const back = recover(losses[0]!, world([there]), 400)!;
    expect(after(world([there]), back)).toEqual({ ...there, title: 'M', updated: 400 });
  });
  it('si solo pierde una parte, el resto sube y esa parte se guarda una vez', () => {
    const op = edit(raw(), { title: 'M', description: 'M' }, 200);
    const w = applyOps(world([raw({ title: 'PC', updated: 300 })]), [op]);
    expect(events(w)[0]).toMatchObject({ title: 'PC', description: 'M' });
    const out = done(op, w);
    expect(out.losses).toMatchObject([{ element: { title: 'M' } }]);
    expect(done(out.arrived[0]!, w).losses).toEqual([]);
    // Also if what stays was changed before what lost.
    const first = edit(raw(), { description: 'M' }, 200);
    const later = edit(after(world([raw()]), first)!, { title: 'M' }, 210, first);
    const again = done(later, w);
    expect([again.losses.length, done(again.arrived[0]!, w).losses.length]).toEqual([1, 0]);
  });
  it('si gana el móvil a un cambio del PC que no había visto, guarda el del PC', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    expect(replaced(world([raw({ title: 'PC', updated: 150 })]), [op], 1)).toMatchObject([{ kind: 'theirs', element: { title: 'PC' } }]);
    expect(replaced(world([raw()]), [op], 1)).toEqual([]);
    expect(replaced(world([raw({ title: 'viejo', updated: 50 })]), [op], 1)).toEqual([]);
  });
  it('borrado en el PC sin haberlo visto: avisa, y recuperarlo lo vuelve a crear', () => {
    const op = edit(raw(link), { title: 'M' }, 200);
    const w = world([], { 'e:a': 300 });
    const { losses } = done(op, w);
    expect(losses).toMatchObject([{ kind: 'mine', winner: null, element: { title: 'M' } }]);
    expect(after(w, recover(losses[0]!, w, 250)!)).toMatchObject({ title: 'M', gcalHash: '', updated: 301 });
  });
  it('lo que iba a borrar y cambió en el PC se queda, y avisa', () => {
    const w = world([raw({ title: 'PC', updated: 300 })]);
    const { losses } = done(deleteEvent(raw(), raw(), 200), w);
    expect(losses).toMatchObject([{ kind: 'kept', winner: { title: 'PC' } }]);
    expect(events(applyOps(w, [recover(losses[0]!, w, 400)!]))).toEqual([]);
  });
  it('cambiarlo en el PC más tarde es lo normal: no avisa', () => {
    const sent = upload(edit(raw(), { title: 'M' }, 200), raw());
    const later = 1001 + RESTORE_MS;
    expect(done(sent, world([raw({ title: 'PC', updated: later })]))).toMatchObject({ dropped: [sent], losses: [] });
    expect(done(sent, world([raw({ updated: later })])).losses).toEqual([]);
    // But the old one coming back with an alert stopped since is a computer that was off.
    expect(done(sent, world([raw({ fired: 9, updated: later })])).losses).toHaveLength(1);
  });
  it('un día marcado que se lleva un PC atrasado también avisa; desmarcarlo allí, no', () => {
    const task = raw({ kind: 'task', repeat: 2 });
    const sent = upload(edit(task, donePatch(task, '2026-12-22', true), 200), task);
    const later = 1001 + RESTORE_MS;
    expect(done(sent, world([{ ...task, updated: later }])).losses).toEqual([]);
    expect(done(sent, world([{ ...task, fired: 9, updated: later }])).losses).toHaveLength(1);
  });
  it('un formulario abierto no pisa lo que llegó sin guardarlo', () => {
    const now = raw({ title: 'PC', updated: 150 });
    const kept = (patch: Json): Loss[] => unseenEvent('e:a', raw(), now, patched(now, patch), 1);
    expect(kept({ title: 'M' })).toMatchObject([{ kind: 'theirs', element: { title: 'PC' } }]);
    expect(kept({ description: 'M' })).toEqual([]);
  });
  it('ni un cambio nuevo hecho antes de terminar de subir tapa el que perdió', () => {
    const op = edit(raw(), { title: 'M' }, 200);
    expect(lossesOf(world([raw({ title: 'PC', updated: 300 })]), op, 1)).toHaveLength(1);
    expect(reopen(world([raw({ updated: 300 })]), [op], 1, 9).batch).toHaveLength(1);
  });
});

describe('borrar un evento', () => {
  const op = deleteEvent(raw(), raw(), 200);
  it('deja la marca e: y lo quita, aunque el PC lo haya enlazado después', () => {
    for (const updated of [100, 300]) {
      const w = world([raw({ ...link, fired: 9, updated })]);
      const out = applyOps(w, [op]);
      expect(events(out)).toEqual([]);
      expect(out[NOTES]!.deleted).toEqual({ 'e:a': Math.max(200, updated) });
      expect(events(alive({ ...w, [NOTES]: out[NOTES]! }))).toEqual([]);
    }
  });
  it('no se quita de su archivo hasta que la marca alcanza la última versión', () => {
    expect(isMarked(world([raw()], { 'e:a': 200 }), op)).toBe(true);
    expect(isMarked(world([raw({ updated: 300 })], { 'e:a': 200 }), op)).toBe(false);
  });
  it('un cambio de verdad posterior en el PC le gana', () => {
    for (const change of [{ title: 'PC' }, { doneOn: ['2026-12-22'] }, { date: '2026-12-23' }]) {
      const w = world([raw({ ...change, updated: 300 })]);
      expect(applyOps(w, [op])).toBe(w);
    }
  });
  it('cambiado aquí y borrado sin subir, sigue borrándose', () => {
    const first = edit(raw(), { title: 'M' }, 150);
    const gone = deleteEvent(after(world([raw()]), first)!, raw(), 200, first);
    expect(events(applyOps(world([raw({ ...link, updated: 300 })]), [gone]))).toEqual([]);
  });
  it('una edición posterior a un borrado ajeno lo recupera, y pide al PC que mire en Google', () => {
    const linked = raw(link);
    const back = edit(linked, { title: 'M' }, 300);
    expect(after(world([], { 'e:a': 200 }), back)).toMatchObject({ title: 'M', gcalId: 'g1', gcalHash: '' });
    expect(events(applyOps(world([], { 'e:a': 400 }), [back]))).toEqual([]);
  });
});

describe('qué se puede editar', () => {
  const list = (...l: Json[]) => readEvents({ events: l });
  const google = (id: string, cal: string, gid: string, extra: Json = {}) =>
    raw({ id, gcalCal: cal, gcalId: gid, ...extra });
  const all = list(
    raw(), google('u', 'yo@x', 'g1'), google('gcal-1', 'ajeno', 'g2'), google('gcal-2', 'equipo', 'g3'),
    google('subido', 'equipo', 'g4'), google('gcal-3', 'yo@x', 'g5_20261222'), google('gcal-4', 'yo@x', 'g6', { gcalExpanded: true }),
  );
  it('los propios, los del principal y los de calendarios con algo subido por Tagoror', () => {
    const can = writableCalendars(all, 'Yo@x', []);
    expect(all.map((e) => lockOf(e, can))).toEqual(['', '', 'calendario', '', '', 'suelta', 'suelta']);
    expect(lockOf(all[2]!, writableCalendars(all, 'Yo@x', ['ajeno']))).toBe('');
  });
  it('un día suelto no prueba que se pueda escribir', () => {
    expect(writableCalendars(list(google('x', 'otro', 'g_1')), '', []).size).toBe(0);
  });
  it('categorías: uno enlazado no cambia de calendario', () => {
    const cats = readCategories({ categories: ['mía', 'gcal:yo@x', 'gcal:equipo', 'gcal:ajeno'].map((id) => ({ id, name: id })) });
    const can = writableCalendars(all, 'yo@x', []);
    const ids = (e?: (typeof all)[0]) => categoriesFor(cats, can, e).map((c) => c.id).slice(4);
    expect(ids()).toEqual(['mía', 'gcal:yo@x', 'gcal:equipo']);
    expect(ids(all[1])).toEqual(['mía', 'gcal:yo@x']);
    expect(ids(list(raw({ category: 'gcal:ajeno' }))[0])).toEqual(['mía', 'gcal:yo@x', 'gcal:equipo', 'gcal:ajeno']);
  });
});

describe('la ficha', () => {
  it('abrir y guardar sin tocar nada no cambia nada', () => {
    for (const e of [
      raw(), raw({ end: '09:00' }), raw({ allDay: true, start: '00:00', end: '23:59', endDate: '2026-12-24' }),
      raw({ start: '22:00', end: '02:00', endDate: '2026-12-23' }), raw({ remind: true, remindBefore: 45 }),
      raw({ repeat: 2, until: '2027-02-01', skip: ['2026-12-29'], ...link }),
    ])
      expect(form(e, {})).toEqual(e);
  });
  it('crea con los campos del escritorio', () => {
    const d = { ...emptyDraft('2026-12-22', '2026-12-22', 9), title: ' Cita ' };
    expect(newEvent(d, 'z')).toEqual({ ...raw({ id: 'z', title: 'Cita', fired: 0 }), updated: undefined });
    expect(Object.keys(newEvent({ ...d, allDay: true, lastDay: '2026-12-24', repeat: 0, alert: 30 }, 'z')).sort()).toEqual(
      ['allDay', 'category', 'date', 'description', 'doneOn', 'end', 'endDate', 'fired', 'id', 'kind', 'remind', 'remindBefore', 'repeat', 'start', 'title'],
    );
  });
  it('a última hora propone hasta las 23:59', () => {
    expect(emptyDraft('2026-12-22', '2026-12-22', 23)).toMatchObject({ start: '23:00', end: '23:59' });
    expect(emptyDraft('2026-12-25', '2026-12-22', 23)).toMatchObject({ start: '10:00', end: '11:00' });
  });
  it('todo el día va de 00:00 a 23:59, y al volver recupera horas', () => {
    const all = form(raw(), { allDay: true, lastDay: '2026-12-24' });
    expect(all).toMatchObject({ allDay: true, start: '00:00', end: '23:59', endDate: '2026-12-24' });
    const back = form(all, { allDay: false, start: '09:00', end: '10:00', lastDay: '' });
    expect(back).toEqual(raw({ start: '09:00', end: '10:00' }));
    expect('endDate' in form(raw(), { allDay: true, lastDay: '2026-12-22' })).toBe(false);
  });
  it('uno que cruza la medianoche conserva lo que dura al moverlo', () => {
    const night = raw({ start: '22:00', end: '02:00', endDate: '2026-12-23' });
    expect(problemOf(draftOf(night), night)).toBeNull();
    expect(form(night, { date: '2026-12-30' })).toMatchObject({ date: '2026-12-30', endDate: '2026-12-31', end: '02:00' });
  });
  it('until se conserva, se vacía o desaparece si ya no se repite', () => {
    const serie = raw({ repeat: 2, until: '2027-02-01', skip: ['2026-12-29'] });
    expect(form(serie, { title: 'M' })).toEqual({ ...serie, title: 'M' });
    expect('until' in form(serie, { until: '' })).toBe(false);
    expect('until' in form(serie, { repeat: 0 })).toBe(false);
    expect(breaksSkips(serie, { ...draftOf(serie), date: '2026-12-23' })).toBe(true);
    expect(breaksSkips(serie, { ...draftOf(serie), title: 'M' })).toBe(false);
  });
  it('no deja guardar datos imposibles', () => {
    const bad = (d: Partial<Draft>) => problemOf({ ...draftOf(raw()), ...d })?.field;
    expect(bad({})).toBeUndefined();
    expect(bad({ date: '' })).toBe('date');
    expect(bad({ start: '' })).toBe('start');
    expect(bad({ end: '10:00' })).toBe('end');
    expect(bad({ end: '02:00' })).toBe('end');
    expect(bad({ allDay: true, lastDay: '2026-12-21' })).toBe('lastDay');
    expect(bad({ repeat: 1, until: '2026-12-21' })).toBe('until');
    expect(bad({ repeat: 0, until: '2026-12-21' })).toBeUndefined();
  });
});
