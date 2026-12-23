import { describe, expect, it } from 'vitest';
import { RESTORE_MS } from './conflict';
import { Desktop } from './desktop.testing';
import { deleteNote, patchNote, putOf } from './edit';
import { type Json, objects } from './json';
import { aboutToWrite, applyOps, elementOf, type Loss, lossesOf, noteWritten, NOTES, type Op, type Pic, recover, reopen, settle, shown, type World } from './merge';
import { addPic, imagesOf, joinLosses, pictureName, recoverPics, removePic } from './pictures';

const raw = (more: Json = {}): Json => ({ id: 'a', type: 'text', title: 'T', body: 'texto', images: ['a-1.png'], imagesHidden: true, updated: 50, ...more });
const world = (notes: Json[], deleted: Json = {}): World => ({ [NOTES]: { notes, deleted } });
const ready = (op: Pic): Pic => ({ ...op, ready: true });
const note = (w: World) => elementOf(w, 'n:a')!;
const all = new Set([NOTES]);
const done = (w: World, ops: Op[], now: number) => settle(new Map(ops.map((o) => [o.key, o])), ops, w, all, now);
const photo = addPic(raw(), 'a-100.jpg', 100);
/// The photo in Drive since `at`.
const sent = (at: number, over = raw()) => {
  const w = applyOps(world([over]), [ready(photo)]);
  return { w, op: done(w, [ready(photo)], at).arrived[0] as Pic };
};

describe('añadir una imagen', () => {
  it('no se nombra en Drive hasta que está su archivo, y aquí se ve ya', () => {
    const w = world([raw()]);
    expect(applyOps(w, [photo])).toBe(w);
    expect(imagesOf(note(applyOps(w, shown([photo]))))).toEqual(['a-1.png', 'a-100.jpg']);
    expect(done(w, [photo], 1)).toMatchObject({ arrived: [], dropped: [], losses: [] });
  });
  it('el texto cambiado a la vez sube sin esperarla, y sin nombrarla', () => {
    const text = patchNote(raw(), { title: 'U' }, 120)!;
    expect(note(applyOps(world([raw()]), [text, photo]))).toMatchObject({ title: 'U', images: ['a-1.png'] });
  });
  it('la deja a la vista en el PC, y conserva lo que no conoce', () => {
    expect(note(applyOps(world([raw({ futuro: 1 })]), [ready(photo)]))).toEqual(
      raw({ images: ['a-1.png', 'a-100.jpg'], imagesHidden: false, updated: 51, futuro: 1 }),
    );
  });
  it('caso exacto: un texto escrito en el PC, antes o después de la foto y sin subir, no se pierde', () => {
    for (const typed of [90, 200]) {
      const pc = new Desktop();
      pc.lists.n = [raw()];
      const drive = pc.files();
      pc.pass(drive);
      pc.edit('a', 'Escrito en el PC', typed);
      // The photo was picked at 100 and is done uploading at 300, with the PC still offline.
      const read = () => ({ [NOTES]: JSON.parse(drive[NOTES]!) as Json });
      const up = applyOps(read(), [ready(photo)]);
      const { arrived } = done(up, [ready(photo)], 300);
      drive[NOTES] = JSON.stringify(up[NOTES]);
      pc.pass(drive);
      expect(pc.notes[0]).toMatchObject({ title: 'Escrito en el PC', images: ['a-1.png'] });
      // The PC had not seen the photo. The next pass of the phone puts it back on its text.
      const { batch } = reopen(read(), arrived, 400, 1e9);
      expect(batch).toMatchObject([{ sent: 0 }]);
      drive[NOTES] = JSON.stringify(applyOps(read(), batch)[NOTES]);
      pc.pass(drive);
      expect(pc.notes[0]).toMatchObject({ title: 'Escrito en el PC', images: ['a-1.png', 'a-100.jpg'], imagesHidden: false });
    }
  });
  it('si el PC añade otra a la vez, quedan las dos', () => {
    const w = world([raw({ images: ['a-1.png', 'a-99.png'], updated: 200 })]);
    expect(imagesOf(note(applyOps(w, [ready(photo)])))).toEqual(['a-1.png', 'a-99.png', 'a-100.jpg']);
  });
  it('también si a la vez choca el texto', () => {
    const text = patchNote(raw(), { title: 'móvil' }, 120)!;
    const w = world([raw({ title: 'PC', images: ['a-99.png'], updated: 200 })]);
    expect(note(applyOps(w, [text, ready(photo)]))).toMatchObject({ title: 'PC', images: ['a-99.png', 'a-100.jpg'] });
  });
  it('en una nota nueva, entra cuando la nota ya está', () => {
    const made = putOf('n', { id: 'a', title: 'N', images: [], updated: 90 });
    expect(note(applyOps(world([]), [ready(photo), made]))).toMatchObject({ title: 'N', images: ['a-100.jpg'] });
  });
  it('dos contenidos nunca van con el mismo sello', () => {
    const w = world([raw()]);
    const [first] = aboutToWrite(w, [ready(photo)], NOTES);
    // Not known whether it was written; meanwhile the note in Drive is another one.
    const other = applyOps(world([raw({ body: 'otro' })]), [first!]);
    expect(note(other).updated).toBe(52);
    expect(note(applyOps(w, [first!])).updated).toBe(51);
    // Also when what wrote it was the text.
    const text = patchNote(raw({ images: [] }), { title: 'U' }, 51)!;
    const ops = noteWritten(new Map<string, Op>([[text.key, text]]), aboutToWrite(world([raw({ images: [] })]), [text], NOTES));
    expect(note(applyOps(world([raw({ title: 'U', images: [], body: 'x' })]), [...ops.values(), ready(photo)])).updated).toBe(52);
  });
});

describe('quitar una imagen', () => {
  it('la quita de la nota, sin tocar las demás', () => {
    const w = world([raw({ images: ['a-1.png', 'a-2.png'] })]);
    expect(note(applyOps(w, [removePic(raw(), 'a-1.png', 100)]))).toMatchObject({ images: ['a-2.png'], updated: 51 });
  });
  it('si un PC atrasado la devuelve, se vuelve a quitar', () => {
    const out = { ...removePic(raw(), 'a-1.png', 100), sent: 110 };
    expect(reopen(world([raw({ updated: 9e9 })]), [out], 1e10, 1e12).batch).toMatchObject([{ sent: 0 }]);
  });
  it('quitarla en el PC es una decisión: no vuelve, y con el tiempo tampoco avisa', () => {
    const { w, op } = sent(300);
    const at = (stamp: number, more: Json = {}) => world([{ ...note(w), images: ['a-1.png'], ...more, updated: stamp }]);
    expect(applyOps(at(400), [op])[NOTES]).toEqual(at(400)[NOTES]);
    // So soon it might be a computer that had not seen it: it says so.
    expect(lossesOf(at(400), op, 1)).toMatchObject([{ kind: 'mine', images: true, element: { images: ['a-1.png', 'a-100.jpg'] } }]);
    expect(lossesOf(at(301 + RESTORE_MS), op, 1)).toEqual([]);
  });
  it('si falta junto a otro cambio, se repone; y si ha pasado mucho, avisa', () => {
    const { w, op } = sent(300);
    const pc = (stamp: number) => world([{ ...note(w), images: ['a-1.png'], title: 'PC', updated: stamp }]);
    for (const stamp of [200, 299 + RESTORE_MS]) expect(note(applyOps(pc(stamp), [op]))).toMatchObject({ title: 'PC', images: ['a-1.png', 'a-100.jpg'] });
    const late = pc(301 + RESTORE_MS);
    expect(applyOps(late, [op])).toBe(late);
    expect(done(late, [op], 1).losses).toMatchObject([{ winner: { title: 'PC' }, element: { title: 'PC', images: ['a-1.png', 'a-100.jpg'] } }]);
  });
});

describe('la nota se borra con la foto sin subir', () => {
  const gone = (at = 200) => world([], { 'n:a': at });
  it('caso exacto: borrada en el PC, avisa y guarda la nota con la foto', () => {
    for (const at of [90, 200]) {
      const { dropped, losses } = done(gone(at), [photo], 300);
      expect(dropped).toEqual([photo]);
      expect(losses).toMatchObject([{ key: 'n:a', kind: 'mine', winner: null, photos: ['a-100.jpg'], element: { title: 'T', images: ['a-1.png', 'a-100.jpg'] } }]);
    }
  });
  it('al recuperarla vuelve la nota, y la foto sigue pendiente de subir', () => {
    const [loss] = done(gone(), [photo], 300).losses;
    const back = recover(loss!, gone(), 400)!;
    const pics = recoverPics(loss!, undefined, (back as { element: Json }).element, 400);
    expect(pics).toMatchObject([{ name: 'a-100.jpg', ready: false }]);
    // Its file is not in Drive yet: the note does not say it is.
    expect(note(applyOps(gone(), [back, ...pics]))).toMatchObject({ title: 'T', images: ['a-1.png'] });
    expect(imagesOf(note(applyOps(gone(), shown([back, ...pics]))))).toEqual(['a-1.png', 'a-100.jpg']);
  });
  it('con la nota de vuelta, recupera solo las imágenes que le faltan', () => {
    const [loss] = done(gone(), [photo], 300).losses;
    const there = raw({ title: 'otra', images: ['a-5.png'] });
    expect(recoverPics(loss!, there, there, 400).map((p) => [p.name, p.ready])).toEqual([['a-1.png', true], ['a-100.jpg', false]]);
  });
  it('varias fotos y el texto de la misma nota son un solo aviso', () => {
    const text = patchNote(raw(), { title: 'móvil' }, 120)!;
    const { losses } = done(gone(), [photo, addPic(raw(), 'a-101.jpg', 101), text], 300);
    expect(losses).toHaveLength(3);
    const [one, ...rest] = joinLosses([], losses);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ photos: ['a-100.jpg', 'a-101.jpg'], element: { title: 'móvil', images: ['a-1.png', 'a-100.jpg', 'a-101.jpg'] } });
    expect(one!.images).toBeUndefined();
    // And one that comes later joins the one that is waiting.
    const [late] = done(gone(), [addPic(raw(), 'a-102.jpg', 102)], 400).losses;
    expect(joinLosses([one!], [late!])).toMatchObject([{ id: one!.id, photos: ['a-100.jpg', 'a-101.jpg', 'a-102.jpg'], element: { title: 'móvil' } }]);
    // Two changes to the note alone are not.
    const alone = (id: string): Loss => ({ id, key: 'n:a', at: 1, kind: 'mine', element: raw(), winner: null });
    expect(joinLosses([alone('x')], [alone('y')])).toEqual([alone('y')]);
  });
  it('si la borro yo en el móvil, no avisa; si ese borrado no vale, la foto sigue', () => {
    const del = deleteNote(raw(), 150, undefined, [photo.name]);
    expect(done(applyOps(world([raw()]), [del, photo]), [del, photo], 300)).toMatchObject({ dropped: [photo], losses: [] });
    const pc = world([raw({ title: 'PC', updated: 200 })]);
    const { ops, losses } = done(pc, [del, photo], 300);
    expect([...ops.keys()]).toEqual([photo.key]);
    expect(losses).toMatchObject([{ kind: 'kept' }]);
    // Deleted, back again, and the photo was added after that.
    expect(done(gone(), [{ ...del, updated: 60 }, photo], 300).losses).toHaveLength(1);
  });
  it('borrada mucho después de subir la foto, es una decisión', () => {
    const { op } = sent(300);
    expect(done(gone(301 + RESTORE_MS), [op], 1).losses).toEqual([]);
    expect(done(gone(400), [op], 1).losses).toMatchObject([{ winner: null }]);
  });
});

describe('borrar una nota con imágenes', () => {
  const del = deleteNote(raw(), 150);
  it('si el PC le ha añadido otra que no se había visto, no se borra y avisa', () => {
    const w = world([raw({ images: ['a-1.png', 'a-9.png'], updated: 200 })]);
    expect(applyOps(w, [del])).toBe(w);
    expect(done(w, [del], 1).losses).toMatchObject([{ kind: 'kept' }]);
  });
  it('las añadidas aquí no cuentan', () => {
    const w = world([raw({ images: ['a-1.png', 'a-100.jpg'], updated: 200 })]);
    expect(objects(applyOps(w, [deleteNote(raw(), 150, undefined, ['a-100.jpg'])])[NOTES]!.notes)).toEqual([]);
  });
});

describe('nombres', () => {
  it('los del escritorio, y nunca dos iguales', () => {
    const taken = new Set<string>();
    const made = [1, 2, 3].map(() => {
      const name = pictureName('a', 100, (n) => taken.has(n));
      taken.add(name);
      return name;
    });
    expect(made).toEqual(['a-100.jpg', 'a-101.jpg', 'a-102.jpg']);
  });
});
