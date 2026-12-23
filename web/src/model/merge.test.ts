import { describe, expect, it } from 'vitest';
import { Desktop, WORDS } from './desktop.testing';
import {
  addItem, areaField, createNote, deleteElement, deleteNote, type Draft, draftOf, draftPatch, dueFields, patchElement, patchNote, putOf, removeItem, setItem,
} from './edit';
import { addPic, imagesOf, removePic } from './pictures';
import type { Json } from './json';
import * as merge from './merge';
import { alive, COLLECTIONS, NOTES, type Op, type Prefix, sameContent, TRACKING, type World } from './merge';
import type { DriveFile } from '../google/drive';
import type { Cached } from '../google/pull';
import { pushChanges, worldOf } from '../google/push';

/// The same functions with notes.json alone.
const applyOps = (root: Json, ops: Op[]): Json => merge.applyOps({ [NOTES]: root }, ops)[NOTES]!;
const reopen = (root: Json, ops: Op[], now: number, keep: number) =>
  merge.reopen({ [NOTES]: root }, ops, now, keep);
const settle = (ops: Map<string, Op>, batch: Op[], root: Json, now: number) =>
  merge.settle(ops, batch, { [NOTES]: root }, new Set([NOTES]), now);

const put = (id: string, updated: number, extra: Json = {}): Op => ({
  key: `n:${id}`,
  kind: 'put',
  updated,
  element: { id, updated, title: `móvil ${updated}`, ...extra },
  sent: 0,
});
const del = (id: string, updated: number): Op => ({ key: `n:${id}`, kind: 'del', updated, sent: 0 });
const drive = (notes: Json[], more: Json = {}): Json => ({
  notes, deleted: {}, orderUpdated: 5, timers: [], areas: [], ...more,
});
const ids = (root: Json) => (root.notes as Json[]).map((n) => n.id);
const find = (root: Json, id: string) => (root.notes as Json[]).find((n) => n.id === id);

describe('edición en ambos lados', () => {
  const root = drive([{ id: 'a', title: 'PC', updated: 100 }, { id: 'b', updated: 1 }]);
  it('gana la más reciente, sin mover la nota', () => {
    const out = applyOps(root, [put('b', 101)]);
    expect(find(out, 'b')!.title).toBe('móvil 101');
    expect(ids(out)).toEqual(['a', 'b']);
    expect(applyOps(root, [put('a', 99)])).toBe(root);
  });
  it('en el mismo instante manda Drive', () => {
    expect(applyOps(root, [put('a', 100)])).toBe(root);
  });
  it('cambios en notas distintas se conservan los dos', () => {
    const out = applyOps(root, [put('b', 200)]);
    expect(find(out, 'a')!.title).toBe('PC');
  });
  it('no modifica lo que recibe', () => {
    const before = structuredClone(root);
    applyOps(root, [put('a', 500), del('b', 500), put('c', 500)]);
    expect(root).toEqual(before);
  });
});

describe('borrado contra edición', () => {
  it('borrar deja la marca de keyOf()', () => {
    const out = applyOps(drive([{ id: 'a', updated: 10 }]), [del('a', 20)]);
    expect(ids(out)).toEqual([]);
    expect(out.deleted).toEqual({ 'n:a': 20 });
  });
  it('una edición posterior en el PC gana al borrado del móvil', () => {
    const root = drive([{ id: 'a', updated: 30 }]);
    expect(applyOps(root, [del('a', 20)])).toBe(root);
  });
  it('una edición posterior en el móvil gana al borrado del PC y quita la marca', () => {
    const out = applyOps(drive([], { deleted: { 'n:a': 20, 'e:x': 3 } }), [put('a', 30)]);
    expect(ids(out)).toEqual(['a']);
    expect(out.deleted).toEqual({ 'e:x': 3 });
  });
  it('un borrado posterior o del mismo instante gana a la edición', () => {
    for (const at of [30, 31]) {
      const root = drive([], { deleted: { 'n:a': at } });
      expect(applyOps(root, [put('a', 30)])).toBe(root);
    }
  });
});

describe('orden', () => {
  it('las nuevas van arriba y el orden del escritorio no se toca', () => {
    const out = applyOps(drive([{ id: 'b', updated: 1 }, { id: 'a', updated: 1 }]), [put('x', 10), put('y', 11)]);
    expect(ids(out)).toEqual(['y', 'x', 'b', 'a']);
    expect(out.orderUpdated).toBe(5);
  });
  it('si el escritorio reordena a la vez, conserva su orden con la nueva arriba', () => {
    const pc = new Desktop();
    pc.create('a', 'a', 1);
    pc.create('b', 'b', 2);
    const drive = pc.files();
    pc.pass(drive);
    drive[NOTES] = JSON.stringify(applyOps(JSON.parse(drive[NOTES]!) as Json, [put('x', 10)]));
    pc.reorder(11);
    pc.pass(drive);
    expect(pc.notes.map((n) => n.id)).toEqual(['x', 'a', 'b']);
  });
});

describe('campos desconocidos', () => {
  const root = drive([{ id: 'a', updated: 1, futuro: { x: 1 }, items: [{ text: 't', done: false, nota: 7 }] }], {
    raiz: [1],
    deleted: { 'zz:1': 4 },
  });
  it('se conservan en la raíz, en la nota y en sus elementos', () => {
    const op = patchNote(find(root, 'a')!, setItem(find(root, 'a')!, 0, { done: true }), 50)!;
    const out = applyOps(root, [op]);
    expect(out.raiz).toEqual([1]);
    expect(out.deleted).toEqual({ 'zz:1': 4 });
    expect(find(out, 'a')).toEqual({
      id: 'a', updated: 50, futuro: { x: 1 }, items: [{ text: 't', done: true, nota: 7 }],
    });
  });
  it('también los que llegaron mientras se editaba aquí', () => {
    const out = applyOps(root, [put('a', 50)]);
    expect(find(out, 'a')!.futuro).toEqual({ x: 1 });
  });
  it('pero no resucita un campo conocido que se quitó aquí', () => {
    const folded = drive([{ id: 'a', updated: 1, area: 'trabajo' }]);
    const op = patchNote(find(folded, 'a')!, areaField('default'), 50)!;
    expect('area' in find(applyOps(folded, [op]), 'a')!).toBe(false);
  });
});

describe('subir solo si hay diferencias', () => {
  it('compara el contenido, no el orden de las claves', () => {
    expect(sameContent({ a: 1, b: [{ c: 2, d: null }] }, { b: [{ d: null, c: 2 }], a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameContent([1, 2], [2, 1])).toBe(false);
    expect(sameContent([], {})).toBe(false);
  });
  it('dos pasadas seguidas no suben nada', () => {
    const ops = [put('a', 50), del('b', 60), put('nueva', 70)];
    const first = applyOps(drive([{ id: 'a', updated: 1 }, { id: 'b', updated: 1 }]), ops);
    const again = applyOps(JSON.parse(JSON.stringify(first)) as Json, ops);
    expect(sameContent(again, first)).toBe(true);
  });
  it('tampoco si el escritorio reescribe la nota sin los campos que no conoce', () => {
    const op = put('a', 50, { futuro: 1 });
    const rewritten = drive([{ id: 'a', updated: 50, title: 'móvil 50' }]);
    expect(applyOps(rewritten, [op])).toBe(rewritten);
  });
});

describe('qué cambios se guardan', () => {
  const DAY = 86_400_000;
  const asMap = (...ops: Op[]) => new Map(ops.map((op) => [op.key, op]));
  it('uno subido se conserva un tiempo, y si otro equipo lo pisa vuelve a pendiente', () => {
    const a = { ...put('a', 50), sent: 60 };
    const b = { ...put('b', 50), sent: 60 };
    const root = drive([{ id: 'a', updated: 50 }]);
    const { batch, expired } = reopen(root, [a, b], 60 + DAY, 30 * DAY);
    expect(batch).toEqual([a, { ...b, sent: 0 }]);
    expect(expired).toEqual([]);
    expect(ids(applyOps(root, batch))).toEqual(['b', 'a']);
  });
  it('vence a los 30 días, pero uno sin subir no vence', () => {
    const sent = { ...put('a', 50), sent: 60 };
    const waiting = put('b', 50);
    expect(reopen(drive([]), [sent, waiting], 60 + 31 * DAY, 30 * DAY)).toEqual({ batch: [waiting], expired: [sent] });
  });
  it('al terminar marca lo que está y olvida lo que ha perdido', () => {
    const ok = put('a', 50);
    const older = put('b', 50);
    const gone = put('c', 50);
    const root = drive([{ id: 'a', title: 'móvil 50', updated: 50 }, { id: 'b', updated: 51 }], { deleted: { 'n:c': 50 } });
    const out = settle(asMap(ok, older, gone), [ok, older, gone], root, 80);
    expect(out).toEqual({ ops: asMap({ ...ok, sent: 80 }), arrived: [{ ...ok, sent: 80 }], dropped: [older, gone], losses: expect.any(Array) as unknown });
    expect(out.losses.map((l) => [l.key, l.kind, l.element, l.winner])).toEqual([
      ['n:b', 'mine', (older as merge.Put).element, { id: 'b', updated: 51 }],
      ['n:c', 'mine', (gone as merge.Put).element, null],
    ]);
  });
  it('no marca lo que se volvió a cambiar durante la subida', () => {
    const newer = put('a', 70);
    const out = settle(asMap(newer), [put('a', 50)], drive([{ id: 'a', updated: 50 }]), 80);
    expect(out).toEqual({ ops: asMap(newer), arrived: [], dropped: [], losses: [] });
  });
});

describe('editar', () => {
  const note = { id: 'a', updated: 1000, title: 'T', items: [{ text: 'x', done: false }] };
  it('sella con la hora, pero nunca antes de la versión que se edita', () => {
    expect(patchNote(note, { title: 'U' }, 2000)!.updated).toBe(2000);
    expect(patchNote(note, { title: 'U' }, 10)!.updated).toBe(1001);
    expect(deleteNote(note, 10).updated).toBe(1000);
  });
  it('sin cambios reales no hay nada que subir', () => {
    expect(patchNote(note, { title: 'T' }, 2000)).toBeNull();
  });
  it('añade y quita elementos', () => {
    expect(addItem(note, 'y').items).toHaveLength(2);
    expect(removeItem(note, 0).items).toEqual([]);
  });
  const create = (type: 'text' | 'check' | 'reminder' | 'markdown', title: string, text: string) =>
    createNote({ type, title, text, area: 'default', dueAt: 5 }, 'z', 9).element;
  it('crea con todos los campos del escritorio', () => {
    expect(Object.keys(create('text', 'a', 'b')).sort()).toEqual(
      ['audio', 'body', 'due', 'dueAtMs', 'durationMs', 'fired', 'id', 'images', 'imagesHidden', 'items', 'level', 'links', 'peaks', 'repeat', 'title', 'type', 'updated'],
    );
    expect(createNote({ type: 'text', title: 'a', text: '', area: 't', dueAt: 0 }, 'z', 9).element.area).toBe('t');
  });
  it('sin título, la primera línea pasa a serlo y no se repite', () => {
    for (const type of ['text', 'reminder', 'markdown'] as const) {
      const a = create(type, ' ', '\n  \nUno\n\ndos\ntres\n');
      expect([a.title, a.body, a.items]).toEqual(['Uno', 'dos\ntres', []]);
      const b = create(type, '', 'Solo');
      expect([b.title, b.body]).toEqual(['Solo', '']);
      // Repeated on purpose is kept.
      const c = create(type, 'Uno', 'Uno\ndos');
      expect([c.title, c.body]).toEqual(['Uno', 'Uno\ndos']);
      expect(create(type, 'Código', '\n    sangrado').body).toBe('    sangrado');
    }
  });
  it('una lista conserva todos sus elementos, con título o sin él', () => {
    const texts = (note: Json) => (note.items as Json[]).map((i) => i.text);
    const a = create('check', '', 'pan\n\n leche \npan');
    expect([a.title, a.body, texts(a)]).toEqual(['Nueva lista', '', ['pan', 'leche', 'pan']]);
    const b = create('check', 'Compra', 'pan\nleche');
    expect([b.title, b.body, texts(b)]).toEqual(['Compra', '', ['pan', 'leche']]);
    expect(texts(create('check', 'Compra', ''))).toEqual([]);
  });
  it('el borrador solo cambia lo que se ha tocado', () => {
    const base = { ...note, body: 'b', futuro: 1, items: [{ text: 'x', done: false, k: 7 }] };
    const change = (d: Partial<Draft>) => draftPatch(base, { ...draftOf(base), ...d });
    expect(change({})).toEqual({});
    expect(change({ title: ' U ' })).toEqual({ title: 'U' });
    expect(change({ area: 't' })).toEqual({ area: 't' });
    const items = [...draftOf(base).items, { text: 'y', done: true, raw: {} }, { text: ' ', done: false, raw: {} }];
    expect(change({ items })).toEqual({ items: [{ text: 'x', done: false, k: 7 }, { text: 'y', done: true }] });
    const at = new Date(2026, 11, 25, 7, 30).getTime();
    expect(change({ due: '2026-12-25T07:30', repeat: 'yearly' })).toEqual(dueFields(at, 'yearly'));
    expect(draftPatch({ ...base, dueAtMs: at + 5000 }, draftOf({ ...base, dueAtMs: at + 5000 }))).toEqual({});
  });
  it('una fecha nueva vuelve a sonar', () => {
    const at = new Date(2026, 11, 25, 7, 30).getTime();
    expect(dueFields(at, 'weekly')).toEqual({ dueAtMs: at, due: 'vie 25 dic 07:30', repeat: 'weekly', fired: false });
    expect(dueFields(0, 'weekly')).toEqual({ dueAtMs: 0, due: '', repeat: 'once', fired: false });
  });
});

describe('varios archivos', () => {
  const world: World = {
    [NOTES]: drive([{ id: 'x', updated: 1 }], { deleted: { 's:muerta': 9 } }),
    [TRACKING]: { projects: [{ id: 'p' }], sessions: [{ id: 'x', updated: 10, futuro: 1 }], raiz: 1 },
    [COLLECTIONS]: { collections: [], items: [{ id: 'x', updated: 10 }] },
  };
  const change = (key: string, updated: number): Op => ({
    key, kind: 'put', updated, element: { id: key.slice(2), updated, title: 'T', task: 'T' }, sent: 0,
  });
  const kill = (key: string, updated: number): Op => ({ key, kind: 'del', updated, sent: 0 });

  it('un cambio solo toca su archivo, aunque el id se repita en otro', () => {
    const out = merge.applyOps(world, [change('s:x', 20)]);
    expect(out[NOTES]).toBe(world[NOTES]);
    expect(out[COLLECTIONS]).toBe(world[COLLECTIONS]);
    expect(out[TRACKING]).toEqual({ ...world[TRACKING], sessions: [{ id: 'x', updated: 20, title: 'T', task: 'T', futuro: 1 }] });
  });
  it('lo nuevo va al final y no cuenta como un cambio de orden', () => {
    const out = merge.applyOps(world, [change('i:y', 20)]);
    expect((out[COLLECTIONS]!.items as Json[]).map((i) => i.id)).toEqual(['x', 'y']);
    expect(out[NOTES]).toBe(world[NOTES]);
  });
  it('borrar una sesión la quita de su archivo y deja la marca en notes.json', () => {
    const out = merge.applyOps(world, [kill('s:x', 20)]);
    expect(out[TRACKING]!.sessions).toEqual([]);
    expect(out[NOTES]!.deleted).toEqual({ 's:muerta': 9, 's:x': 20 });
    expect(ids(out[NOTES]!)).toEqual(['x']);
  });
  it('un borrado del PC gana también a una edición anterior de la sesión', () => {
    expect(merge.applyOps(world, [change('s:muerta', 9)])).toBe(world);
    expect(merge.applyOps(world, [change('s:muerta', 10)])).not.toBe(world);
  });
  it('sin haber leído su archivo, el cambio espera entero', () => {
    const { [TRACKING]: _, ...rest } = world;
    expect(merge.applyOps(rest, [kill('s:x', 20), change('s:y', 5)])).toBe(rest);
  });
  it('lo que ya está marcado como borrado no se enseña aunque siga en su archivo', () => {
    const half: World = { ...world, [TRACKING]: { sessions: [{ id: 'muerta', updated: 9 }, { id: 'viva', updated: 1 }] } };
    expect(alive(half)[TRACKING]!.sessions).toEqual([{ id: 'viva', updated: 1 }]);
    expect(alive(half)[COLLECTIONS]).toBe(half[COLLECTIONS]);
  });
  it('un borrado no se da por hecho hasta confirmar los dos archivos', () => {
    const op = kill('s:x', 20);
    const done = merge.applyOps(world, [op]);
    const ops = new Map([[op.key, op]]);
    for (const names of [[NOTES], [TRACKING]])
      expect(merge.settle(ops, [op], done, new Set(names), 30).arrived).toEqual([]);
    expect(merge.settle(ops, [op], done, new Set([NOTES, TRACKING]), 30).arrived).toEqual([{ ...op, sent: 30 }]);
    // One of the two written over by a computer.
    const sent = { ...op, sent: 30 };
    for (const name of [NOTES, TRACKING])
      expect(merge.reopen({ ...done, [name]: world[name]! }, [sent], 40, 99).batch).toEqual([op]);
  });
});

/// Two computers and a phone doing things at random with the notes, the sessions and the
/// items. The phone uploads with the real pushChanges(), and before each of its requests
/// (reading each file, check, upload, check again, read again) the others may do
/// anything, the phone's own user included; the computers too go request by request, so
/// a pass is cut anywhere, also between a mark in notes.json and its file. Nobody's last
/// word is lost, nothing counts as uploaded without being there, and they stop uploading.
describe('dos ordenadores y un móvil a la vez', () => {
  const SEQUENCES = Number(import.meta.env.VITE_SECUENCIAS ?? 5000);
  const FIRST = Number(import.meta.env.VITE_SEMILLA ?? 1);
  const PLACES: [Prefix, string, string][] = [
    ['n', NOTES, 'notes'], ['s', TRACKING, 'sessions'], ['i', COLLECTIONS, 'items'],
  ];
  function random(seed: number) {
    return (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((seed / 2_147_483_648) * n);
    };
  }

  it('acaban iguales, sin perder el último cambio de nada y sin bucles', async () => {
    const crossed = { foto: 0, pull: 0, stat: 0, write: 0, confirm: 0, read: 0, mitad: 0 };
    let unconfirmed = 0;
    let rung = 0;
    let rungOver = 0;
    let saved = 0;
    const shots = { stayed: 0, gone: 0, kept: 0 };
    for (let seed = FIRST; seed < FIRST + SEQUENCES; ++seed) {
      const rnd = random(seed);
      const files = new Desktop().files();
      const pcs = [new Desktop(), new Desktop()];
      const look = (name: string): Cached => ({
        name, md5: files[name]!, root: JSON.parse(files[name]!) as Json,
      });
      const lookAll = () => new Map(PLACES.map(([, name]) => [name, look(name)]));
      let ops = new Map<string, Op>();
      let read = lookAll();
      let now = 1000;
      let calm = false;
      const last = new Map<string, string | null>(); // the newest word on each thing
      const said = new Set<string>(); // the phone's
      const owed = new Set<string>(); // the phone's, replaced by somebody who had not seen it
      const kept = new Set<unknown>();
      const keep = (losses: merge.Loss[]) => {
        for (const { element } of losses) for (const i of imagesOf(element)) kept.add(i);
        for (const { element } of losses) for (const f of ['title', 'task']) kept.add(element?.[f]);
        saved += losses.length;
      };
      const byPhone = new Set<string>(); // whose last word is the phone's
      const over = (key: string, saw: unknown) => {
        byPhone.delete(key);
        const was = last.get(key);
        if (was && said.has(was) && saw !== was) owed.add(was);
      };
      const pick = (list: Json[]) => list[rnd(list.length)];
      // The photos of the phone: what their file and their user went through.
      const photos = new Map<string, { note: string; gone: boolean }>();
      const inDrive = new Set<string>();
      /// Somebody who has them takes them away.
      const drops = (names: string[]) => { for (const n of names) if (photos.has(n)) photos.get(n)!.gone = true; };
      const phoneShows = () => alive(merge.applyOps(worldOf(read), merge.shown(ops.values())));

      const others = () => {
        now += 10 * (1 + rnd(5)); // two stamps in the same instant are not this test's matter
        const title = `v${now}`;
        const pc = pcs[rnd(2)]!;
        const [kind] = PLACES[rnd(3)]!;
        const n = pick(pc.lists[kind]);
        const key = `${kind}:${String(n?.id)}`;
        const word = n?.[WORDS[kind]];
        switch (rnd(20)) {
          case 0:
            pc.create(`p${now}`, title, now, kind);
            if (kind === 'n' && rnd(3)) pc.schedule(`p${now}`, now - rnd(3), rnd(2) ? 'weekly' : 'once', now);
            last.set(`${kind}:p${now}`, title); break;
          case 1: if (n) { over(key, word); pc.edit(String(n.id), title, now, kind); last.set(key, title); } break;
          case 2: if (n) { over(key, word); if (kind === 'n') drops(imagesOf(n)); pc.remove(String(n.id), now, kind); last.set(key, null); } break;
          case 16: phonePhotos(); break;
          case 17: {
            // An image of the computer, or one taken out there: it is an edit of the whole note.
            const v = pick(pc.notes);
            if (!v || last.get(`n:${String(v.id)}`) !== v.title) break;
            const out = rnd(2) ? imagesOf(v)[0] : undefined;
            if (out) drops([out]);
            else inDrive.add(`pc${now}`);
            pc.images(String(v.id), (all) => (out ? all.filter((i) => i !== out) : [...all, `pc${now}`]), now);
            break;
          }
          case 3: if (pc.notes.length > 1) pc.reorder(now); break;
          case 4: phoneEdits(title); break;
          case 5: {
            // A date, in the past so that it rings at once.
            if (!n || kind !== 'n') break;
            over(key, word);
            pc.edit(String(n.id), title, now);
            pc.schedule(String(n.id), now - rnd(3), rnd(2) ? 'weekly' : 'once', now);
            last.set(key, title);
            break;
          }
          case 6: case 7: case 8: {
            // Stopped on a computer that may not know the last word yet. Between two
            // computers that loses it, and the phone can do nothing: not that case. Nor when
            // it was already stopped in what the phone's was made on: see conflict.test.ts.
            const rings = pc.notes.filter((v) => {
              const k = `n:${String(v.id)}`;
              const bases = ops.get(k)?.bases?.filter((b) => b.element.title === v.title) ?? [];
              return (
                last.get(k) === v.title ||
                (byPhone.has(k) && bases.length > 0 &&
                  // An image the phone had not seen is a reason to keep a note deleted there.
                  imagesOf(v).every((i) => photos.has(i) || ops.get(k)!.bases!.some((b) => imagesOf(b.element).includes(i))) &&
                  bases.every(({ element: b }) => !b.fired && b.dueAtMs === v.dueAtMs))
              );
            });
            const v = rings.find((r) => last.get(`n:${String(r.id)}`) !== r.title) ?? pick(rings);
            if (v && pc.silence(String(v.id), now)) {
              ++rung;
              if (last.get(`n:${String(v.id)}`) !== v.title) ++rungOver;
            }
            break;
          }
          default: for (let i = 1 + rnd(4); i > 0; --i) pc.step(files);
        }
      };
      const phoneEdits = (title: string) => {
        const [kind, name, list] = PLACES[rnd(3)]!;
        const shown = alive(merge.applyOps(worldOf(read), ops.values()));
        const old = rnd(3) ? pick(shown[name]![list] as Json[]) : undefined;
        const kill = !!old && rnd(3) === 0;
        const op = !old
          ? putOf(kind, { id: `m${now}`, [WORDS[kind]]: title, updated: now })
          : kill ? deleteElement(kind, old, now, ops.get(`${kind}:${String(old.id)}`))
            : patchElement(kind, old, { [WORDS[kind]]: title }, now, ops.get(`${kind}:${String(old.id)}`))!;
        // Deleting the note takes all of its photos, seen or not.
        if (kill && kind === 'n') for (const p of photos.values()) if (p.note === old.id) p.gone = true;
        const previous = ops.get(op.key);
        if (previous) keep(merge.lossesOf(worldOf(read), previous, now));
        ops.set(op.key, op);
        if (old) owed.delete(String(old[WORDS[kind]])); // its own user went on from there
        said.add(title);
        last.set(op.key, kill ? null : title);
        byPhone.add(op.key);
      };
      const phonePhotos = () => {
        const old = pick(phoneShows()[NOTES]!.notes as Json[]);
        if (!old) return;
        const [name] = imagesOf(old);
        if (name && !rnd(3)) {
          const op = ops.get(`g:${name}`);
          drops([name]);
          if (op?.kind === 'pic' && !op.ready) ops.delete(op.key);
          else ops.set(`g:${name}`, removePic(old, name, now, op?.kind === 'pic' ? op : undefined));
          return;
        }
        const op = addPic(old, `f${now}`, now);
        ops.set(op.key, op);
        photos.set(op.name, { note: op.note, gone: false });
      };
      const crossing = (step: keyof typeof crossed) => {
        const was = JSON.stringify(files);
        if (!calm) for (let i = rnd(4); i > 0; --i) others();
        if (JSON.stringify(files) !== was) ++crossed[step];
      };

      let wrote = '';
      let patched = 0;
      /// Each file as Drive last told the phone it was.
      let told: Record<string, Json> = {};
      const answer = (file: DriveFile) => {
        const { md5, root } = look(file.name);
        told[file.name] = root;
        return { ...file, md5Checksum: md5 };
      };
      const fake = {
        stat: async (file: DriveFile) => {
          crossing(wrote ? 'confirm' : 'stat');
          wrote = '';
          return answer(file);
        },
        readJson: async (file: DriveFile) => {
          crossing('read');
          return (told[file.name] = look(file.name).root);
        },
        writeJson: async (file: DriveFile, root: Json) => {
          crossing(patched ? 'mitad' : 'write');
          wrote = file.name;
          ++patched;
          if (file.name === NOTES)
            for (const n of root.notes as Json[])
              for (const i of imagesOf(n)) expect(inDrive.has(i), `semilla ${seed}: ${i} sin su archivo`).toBe(true);
          files[file.name] = JSON.stringify(root);
          return { ...file, md5Checksum: files[file.name] };
        },
      };
      const there = new Map(PLACES.map(([, name]) => [name, { id: name, name }]));
      /// As the store does it.
      const phoneSyncs = async (): Promise<boolean> => {
        patched = 0;
        const next = new Map<string, Cached>();
        for (const k of rnd(2) ? [0, 1, 2] : [2, 1, 0]) {
          crossing('pull');
          const name = PLACES[k]![1];
          next.set(name, look(name));
        }
        read = next;
        told = { ...worldOf(read) };
        await phonePushes();
        for (const op of [...ops.values()]) {
          if (op.kind !== 'pic' || op.ready) continue;
          crossing('foto');
          if (!calm && rnd(3)) continue; // cut off
          inDrive.add(op.name);
          const still = ops.get(op.key);
          if (still?.kind === 'pic' && !still.out) ops.set(op.key, { ...still, ready: true });
        }
        await phonePushes();
        return patched > 0;
      };
      const phonePushes = async () => {
        const { batch } = merge.reopen(worldOf(read), [...ops.values()], now, Infinity);
        ops = new Map(batch.map((op) => [op.key, op]));
        const out = await pushChanges(fake, there, read, batch, async () => {}, {
          writing: async (about) => void (ops = merge.noteWritten(ops, about)),
        });
        read = out.files;
        if (batch.length && out.confirmed.size < 3 && PLACES.some(([, n]) => patched && !out.confirmed.has(n)))
          ++unconfirmed;
        const done = merge.settle(ops, out.batch, worldOf(read), out.confirmed, now);
        ops = new Map(
          merge.reopen(worldOf(read), [...done.ops.values()], now, Infinity).batch.map((op) => [op.key, op]),
        );
        keep(done.losses);
        for (const op of done.arrived)
          expect(merge.applyOps(told, [op]) === told, `semilla ${seed}: ${op.key} marcado sin estar`).toBe(true);
      };

      for (let step = 0; step < 60; ++step) {
        if (rnd(5)) others();
        else await phoneSyncs();
      }
      calm = true;
      for (const pc of pcs) pc.upload(files); // the passes that were halfway
      let quiet = 0;
      for (let turn = 0; quiet < 3; ++turn) {
        if (turn > 30) throw new Error(`semilla ${seed}: no dejan de subir`);
        const pc = pcs[turn % 3];
        const uploaded = pc ? pc.pass(files) : await phoneSyncs();
        quiet = uploaded ? 0 : quiet + 1;
      }
      for (const [kind, name, list] of PLACES) {
        const final = look(name).root[list] as Json[];
        const wanted = [...last].filter(([k, t]) => t !== null && k.startsWith(kind)).sort();
        const got = final.map((n) => [`${kind}:${String(n.id)}`, n[WORDS[kind]]]).sort();
        expect(got, `semilla ${seed}`).toEqual(wanted);
        for (const pc of pcs)
          expect(
            (JSON.parse(pc.payload(name)) as Json)[list], `semilla ${seed}`,
          ).toEqual(final);
      }
      const notes = look(NOTES).root.notes as Json[];
      for (const [name, { note, gone }] of photos) {
        const there = imagesOf(notes.find((n) => n.id === note)).filter((i) => i === name).length;
        expect(there, `semilla ${seed}: ${name} repetida`).toBeLessThan(2);
        if (!gone) expect(there === 1 || kept.has(name), `semilla ${seed}: ${name} perdida sin avisar`).toBe(true);
        ++shots[there ? 'stayed' : gone ? 'gone' : 'kept'];
      }
      for (const word of owed) expect(kept.has(word), `semilla ${seed}: ${word} perdido sin avisar`).toBe(true);
      expect([...ops.values()].every((op) => op.sent > 0), `semilla ${seed}`).toBe(true);
    }
    // The crossings this is about did happen, many times.
    console.log(`${SEQUENCES} secuencias; cruces: ${JSON.stringify(crossed)}; sin confirmar: ${unconfirmed}; avisos detenidos: ${rung}, ${rungOver} sobre algo cambiado; versiones guardadas: ${saved}; fotos: ${JSON.stringify(shots)}`);
    if (SEQUENCES >= 5000) for (const n of Object.values(crossed)) expect(n).toBeGreaterThan(500);
    if (SEQUENCES >= 5000) expect(Math.min(rungOver, saved)).toBeGreaterThan(500);
  }, 600_000);
});
