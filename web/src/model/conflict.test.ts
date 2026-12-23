import { describe, expect, it } from 'vitest';
import { Desktop } from './desktop.testing';
import { deleteNote, draftOf, draftPatch, dueFields, patchElement, patchNote } from './edit';
import type { Json } from './json';
import * as merge from './merge';
import { NOTES, type Op, type Put, TRACKING, type World } from './merge';
import { differences, titleOf } from './review';

const MIN = 60_000;
const DAY = 86_400_000;
const at = (day: number, hour = 9) => new Date(2026, 5, day, hour).getTime();
const note = (updated: number, more: Json = {}): Json => ({
  id: 'a', type: 'reminder', title: 'Dentista', body: 'texto', updated, items: [],
  ...dueFields(at(1), 'once'), ...more,
});
const world = (...notes: Json[]): World => ({ [NOTES]: { notes, deleted: {} } });
const gone = (stamp: number): World => ({ [NOTES]: { notes: [], deleted: { 'n:a': stamp } } });
const see = (w: World): Json | undefined => (w[NOTES]!.notes as Json[])[0];
const settle = (op: Op, there: World, now = 5000) =>
  merge.settle(new Map([[op.key, op]]), [op], there, new Set([NOTES, TRACKING]), now);
/// Uploads it over `there`: what Drive has afterwards, and the change once uploaded.
const upload = (op: Op, there: World, now: number) => {
  const drive = merge.applyOps(there, [op]);
  return { drive, sent: settle(op, drive, now).arrived[0]! };
};
const silenced = (w: World, now: number, more: Json = {}): World => {
  const pc = new Desktop();
  pc.lists.n = structuredClone(w[NOTES]!.notes as Json[]);
  expect(pc.silence('a', now)).toBe(true);
  return world({ ...see(w), ...pc.notes[0], ...more });
};

describe('un aviso que suena en el PC mientras el móvil tiene un cambio sin subir', () => {
  const t = at(1);
  const base = note(100);
  it('el caso exacto: editado en t+500, detenido en t+1000', () => {
    const op = patchNote(base, { title: 'Dentista a las 10' }, t + 500)!;
    const there = silenced(world(base), t + 1000, { futuro: 7 });
    expect(see(there)).toMatchObject({ fired: true, updated: t + 1000 });
    const out = merge.applyOps(there, [op]);
    expect(see(out)).toEqual({
      ...base, title: 'Dentista a las 10', fired: true, futuro: 7, updated: t + 1001,
    });
    expect(settle(op, there).dropped).toEqual([]);
    // Once there, there is nothing else to upload, and it counts as uploaded.
    expect(merge.applyOps(out, [op])).toBe(out);
    expect(settle(op, out)).toMatchObject({ dropped: [], losses: [], arrived: [{ sent: 5000 }] });
  });
  it('semanal: se queda con el siguiente turno del PC', () => {
    const weekly = note(100, dueFields(at(1), 'weekly'));
    const op = patchNote(weekly, { body: 'otro' }, t + 500)!;
    const out = merge.applyOps(silenced(world(weekly), t + 1000), [op]);
    expect(see(out)).toMatchObject({ body: 'otro', dueAtMs: at(8), fired: false, updated: t + 1001 });
  });
  it('anual, también con el 29 de febrero', () => {
    for (const [from, to] of [[[2026, 5, 1], [2027, 5, 1]], [[2024, 1, 29], [2028, 1, 29]]] as const) {
      const yearly = note(100, dueFields(new Date(from[0], from[1], from[2], 9).getTime(), 'yearly'));
      const next = new Date(to[0], to[1], to[2], 9).getTime();
      const op = patchNote(yearly, { body: 'otro' }, 500)!;
      const out = merge.applyOps(world({ ...yearly, dueAtMs: next, updated: 1000 }), [op]);
      expect(see(out)).toMatchObject({ body: 'otro', dueAtMs: next, updated: 1001 });
    }
  });
  it('si cambié la fecha, vuelve a sonar', () => {
    for (const repeat of ['once', 'weekly']) {
      const from = note(100, dueFields(at(1), repeat));
      const op = patchNote(from, dueFields(at(3), repeat), t + 500)!;
      const out = merge.applyOps(silenced(world(from), t + 1000), [op]);
      expect(see(out)).toMatchObject({ ...dueFields(at(3), repeat), updated: t + 1001 });
    }
  });
  it('si solo cambié la repetición, no pierde el turno ni se da por perdido', () => {
    const weekly = note(100, dueFields(at(1), 'weekly'));
    for (const repeat of ['yearly', 'once']) {
      const op = patchNote(weekly, draftPatch(weekly, { ...draftOf(weekly), repeat }), t + 500)!;
      const out = merge.applyOps(silenced(world(weekly), t + 1000), [op]);
      expect(see(out)).toMatchObject({ repeat, dueAtMs: at(8), fired: false });
      expect(settle(op, out)).toMatchObject({ dropped: [], losses: [], arrived: [{}] });
    }
  });
  it('tocar otra cosa no le quita los segundos a la fecha', () => {
    const odd = note(100, { dueAtMs: at(1) + 5000 });
    const patch = draftPatch(odd, { ...draftOf(odd), repeat: 'weekly' });
    expect(patch.dueAtMs).toBe(at(1) + 5000);
  });
  it('un borrado también se hace, con una marca que gana al aviso', () => {
    const op = deleteNote(base, t + 500);
    const out = merge.applyOps(silenced(world(base), t + 1000), [op]);
    expect(out[NOTES]).toEqual({ notes: [], deleted: { 'n:a': t + 1000 } });
  });
  it('ni que una versión nueva escriba los campos que faltaban', () => {
    const { repeat: _, due: __, ...old } = base;
    const op = patchNote(old, { title: 'Yo' }, 500)!;
    const there = world({ ...old, repeat: 'once', due: '', level: -1, peaks: [], fired: true, updated: 1000 });
    expect(see(merge.applyOps(there, [op]))).toMatchObject({ title: 'Yo', fired: true, updated: 1001 });
  });
  it('plegar la tarjeta en el PC tampoco cuenta como un cambio de la nota', () => {
    const op = patchNote(base, { title: 'Yo' }, 500)!;
    const out = merge.applyOps(world({ ...base, folded: true, bodyHeight: 90, updated: 1000 }), [op]);
    expect(see(out)).toMatchObject({ title: 'Yo', folded: true, bodyHeight: 90, updated: 1001 });
  });
});

describe('cuando el PC ha cambiado el contenido', () => {
  const base = note(100);
  const mine = patchNote(base, { title: 'Yo' }, 500)!;
  const theirs = { ...base, title: 'PC', updated: 1000 };
  it('gana la más reciente, y la mía se guarda con aviso', () => {
    const there = world(theirs);
    expect(merge.applyOps(there, [mine])).toBe(there);
    const out = settle(mine, there);
    expect(out.dropped).toEqual([mine]);
    expect(out.losses).toEqual([
      { id: 'n:a 500', key: 'n:a', at: 5000, kind: 'mine', element: mine.element, winner: theirs },
    ]);
  });
  it('posponer el aviso o moverlo en el PC es contenido', () => {
    const there = world({ ...base, ...dueFields(at(1, 11), 'once'), updated: 1000 });
    expect(settle(mine, there).losses).toHaveLength(1);
  });
  it('si gana la mía, se guarda la suya', () => {
    const older = world({ ...theirs, updated: 400 });
    expect(see(merge.applyOps(older, [mine]))!.title).toBe('Yo');
    expect(merge.replaced(older, [mine], 9)).toMatchObject([
      { kind: 'theirs', element: { title: 'PC' }, winner: { title: 'Yo' } },
    ]);
    expect(merge.replaced(world(base), [mine], 9)).toEqual([]);
  });
  it('si allí se borró, avisa y se puede recuperar', () => {
    const there = gone(1000);
    const [loss] = settle(mine, there).losses;
    expect(loss).toMatchObject({ kind: 'mine', winner: null });
    const back = merge.recover(loss!, there, 2000)!;
    expect(see(merge.applyOps(there, [back]))).toMatchObject({ title: 'Yo', updated: 2000 });
  });
  it('si yo la borraba, no se borra y avisa', () => {
    const [loss] = settle(deleteNote(base, 500), world(theirs)).losses;
    expect(loss).toMatchObject({ kind: 'kept', element: null, winner: { title: 'PC' } });
    const again = merge.recover(loss!, world(theirs), 2000)!;
    expect(merge.applyOps(world(theirs), [again])[NOTES]).toEqual({ notes: [], deleted: { 'n:a': 2000 } });
  });
  it('recuperar la mía la pone entera, con los campos desconocidos y el aviso de Drive', () => {
    const there = world({ ...theirs, fired: true, futuro: 1 });
    const [loss] = settle(mine, there).losses;
    const back = merge.recover(loss!, there, 900)!;
    expect(see(merge.applyOps(there, [back]))).toEqual({
      ...base, title: 'Yo', fired: true, futuro: 1, updated: 1001,
    });
    expect(merge.recover(loss!, world({ ...base, title: 'Yo', updated: 3 }), 900)).toBeNull();
  });
  it('un formulario abierto no pisa lo que llegó mientras tanto sin guardarlo', () => {
    const now = { ...theirs, updated: 700 };
    expect(merge.unseen('n:a', base, now, { title: 'Yo' }, 9)).toMatchObject([
      { kind: 'theirs', element: { title: 'PC' } },
    ]);
    expect(merge.unseen('n:a', base, now, { body: 'b' }, 9)).toEqual([]);
    expect(merge.unseen('n:a', base, { ...base, fired: true, updated: 700 }, dueFields(9, 'once'), 9)).toEqual([]);
  });
  it('en una sesión pasa lo mismo', () => {
    const raw = { id: 'x', task: 'T', start: 1, end: 0, paused: 0, pauseStart: 0, rate: -1, updated: 100 };
    const there: World = {
      [NOTES]: { notes: [], deleted: {} },
      [TRACKING]: { sessions: [{ ...raw, end: 900, updated: 1000 }] },
    };
    const op = patchElement('s', raw, { task: 'Otra' }, 500)!;
    expect(settle(op, there).losses).toMatchObject([{ kind: 'mine', element: { task: 'Otra', end: 0 } }]);
  });
});

describe('después de subirlo', () => {
  const base = note(100);
  const mine = patchNote(base, { title: 'Yo' }, 500)!;
  const { sent } = upload(mine, world(base), 5000);
  it('un PC a medias que no lo había visto no se lo lleva, aunque detuviera el aviso', () => {
    for (const stamp of [1000, 5000 + MIN]) {
      const there = world({ ...base, fired: true, updated: stamp });
      expect(see(merge.applyOps(there, [sent]))).toMatchObject({ title: 'Yo', fired: true, updated: stamp + 1 });
    }
  });
  it('editarlo luego en el PC es lo normal: no avisa', () => {
    const later = world({ ...base, title: 'PC', updated: 5000 + 10 * MIN });
    expect(settle(sent, later)).toMatchObject({ dropped: [sent], losses: [] });
    // Another field, right after: whoever did it had this one.
    const saw = world({ ...base, title: 'Yo', body: 'más', updated: 5000 + MIN });
    expect(settle(sent, saw)).toMatchObject({ dropped: [sent], losses: [] });
  });
  it('dejarlo a propósito como estaba también', () => {
    expect(settle(sent, world({ ...base, updated: 5000 + MIN }))).toMatchObject({ dropped: [sent], losses: [] });
  });
  it('un PC que estaba apagado y lo pisa días después avisa', () => {
    const there = world({ ...base, fired: true, updated: 5000 + 3 * DAY });
    expect(settle(sent, there).losses).toMatchObject([{ kind: 'mine', element: { title: 'Yo' } }]);
  });
  it('lo que borré y vuelve días después, cambiado en un PC que estaba apagado, avisa', () => {
    const op = { ...deleteNote(base, 500), sent: 5000 };
    const there = world({ ...base, title: 'PC', updated: 5000 + 3 * DAY });
    expect(settle(op, there).losses).toMatchObject([{ kind: 'kept', winner: { title: 'PC' } }]);
  });
  it('si el aviso ya estaba detenido no se puede saber: avisa', () => {
    const old = note(100, { fired: true });
    const op = upload(patchNote(old, { title: 'Yo' }, 500)!, world(old), 5000).sent;
    expect(settle(op, world({ ...old, updated: 5000 + MIN })).losses).toHaveLength(1);
  });
  it('una versión vieja que vuelve no hace sonar otra vez un aviso detenido', () => {
    const stopped = note(300, { fired: true, title: 'B' });
    const op = upload(patchNote(stopped, { title: 'Yo' }, 500)!, world(stopped), 5000).sent;
    expect(see(merge.applyOps(world(note(200)), [op]))).toMatchObject({ title: 'Yo', fired: true });
  });
  it('dos contenidos distintos nunca llevan el mismo updated', () => {
    let op: Op = mine;
    const stamps = new Set<unknown>();
    for (const there of [world(base), world({ ...base, fired: true, updated: 90 }), world({ ...base, folded: true, updated: 80 })]) {
      const [about] = merge.aboutToWrite(there, [op], NOTES);
      op = about ?? op;
      stamps.add(see(merge.applyOps(there, [op]))!.updated);
    }
    expect(stamps.size).toBe(3);
  });
});

describe('los cambios pendientes de la versión publicada', () => {
  const base = note(100);
  const old = (updated: number): Put => {
    const { bases: _, ...op } = patchNote(base, { title: 'Yo' }, updated)!;
    return op;
  };
  it('parten de lo último que se leyó, que sigue en el móvil', () => {
    const [op] = merge.adoptBases([old(500)], world(base), 200);
    expect(op!.bases).toEqual([{ element: base }]);
    const there = world({ ...base, fired: true, updated: 1000 });
    expect(see(merge.applyOps(there, [op!]))).toMatchObject({ title: 'Yo', fired: true, updated: 1001 });
  });
  it('una nota creada aquí no parte de nada', () => {
    expect(merge.adoptBases([old(500)], world(), 200)[0]!.bases).toEqual([]);
  });
  it('si se leyó después puede no ser la suya: guarda también lo que sustituye', () => {
    const [sure] = merge.adoptBases([old(500)], world(base), 200);
    const [unsure] = merge.adoptBases([old(500)], world(base), 600);
    const rang = world({ ...base, fired: true, updated: 1000 });
    expect(see(merge.applyOps(rang, [unsure!]))).toMatchObject({ title: 'Yo', fired: true });
    expect([sure, unsure].map((op) => merge.replaced(rang, [op!], 9).length)).toEqual([0, 1]);
  });
  it('si lo leído ya era más nuevo no se sabe: gana la más reciente, y se guarda la otra', () => {
    const [op] = merge.adoptBases([old(500)], world({ ...base, title: 'PC', updated: 600 }), 700);
    expect(op!.bases).toBeUndefined();
    expect(settle(op!, world({ ...base, title: 'PC', updated: 600 })).losses).toHaveLength(1);
    expect(merge.replaced(world({ ...base, title: 'PC', updated: 400 }), [op!], 9)).toHaveLength(1);
  });
});

describe('enseñar las dos versiones', () => {
  const names = { areas: [{ id: 'default', name: 'Personal', glyph: '' }], projects: [], collections: [] };
  const loss = (element: Json): merge.Loss => ({ id: '1', key: 'n:a', at: 1, kind: 'mine', element, winner: null });
  const base = note(100);
  it('solo lo que cambia, y todo si ya no existe', () => {
    const items = [{ text: 'pan', done: true }];
    const mine = loss({ ...base, title: 'Yo', items, fired: true, folded: true });
    expect(differences(mine, base, names)).toEqual([
      { name: 'Título', lost: 'Yo', now: 'Dentista' },
      { name: 'Lista', lost: '✓ pan', now: '' },
    ]);
    expect(differences(mine, undefined, names).map((d) => d.name)).toEqual(
      ['Título', 'Texto', 'Lista', 'Fecha', 'Se repite', 'Área'],
    );
    expect(titleOf(mine, undefined)).toBe('Yo');
  });
  it('si no sabe nombrarlo, al menos lo dice', () => {
    expect(differences(loss({ ...base, audio: 'x' }), base, names)).toHaveLength(1);
  });
});
