import { describe, expect, it } from 'vitest';
import { Desktop } from './desktop.testing';
import {
  addItem, areaField, createNote, deleteNote, type Draft, draftOf, draftPatch, dueFields, patchNote, removeItem, setItem,
} from './edit';
import type { Json } from './json';
import { applyOps, type Op, reopen, sameContent, settle } from './merge';
import { pushNotes } from '../google/push';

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
    const file = { text: '' };
    pc.upload(file);
    file.text = JSON.stringify(applyOps(JSON.parse(file.text) as Json, [put('x', 10)]));
    pc.reorder(11);
    pc.download(file);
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
    const root = drive([{ id: 'a', updated: 50 }, { id: 'b', updated: 51 }], { deleted: { 'n:c': 50 } });
    const out = settle(asMap(ok, older, gone), [ok, older, gone], root, 80);
    expect(out).toEqual({ ops: asMap({ ...ok, sent: 80 }), arrived: [{ ...ok, sent: 80 }], dropped: [older, gone] });
  });
  it('no marca lo que se volvió a cambiar durante la subida', () => {
    const newer = put('a', 70);
    const out = settle(asMap(newer), [put('a', 50)], drive([{ id: 'a', updated: 50 }]), 80);
    expect(out).toEqual({ ops: asMap(newer), arrived: [], dropped: [] });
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

/// Two computers and a phone doing things at random. The phone uploads with the real
/// pushNotes(), and before each of its requests (check, upload, check again, read)
/// the others may do anything, the phone's own user included. Nobody's last word is
/// lost, nothing counts as uploaded without being there, and they stop uploading.
describe('dos ordenadores y un móvil a la vez', () => {
  const SEQUENCES = 5000;
  function random(seed: number) {
    return (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((seed / 2_147_483_648) * n);
    };
  }

  it('acaban iguales, sin perder el último cambio de ninguna nota y sin bucles', async () => {
    const crossed = { stat: 0, write: 0, confirm: 0, read: 0 };
    let unconfirmed = 0;
    for (let seed = 1; seed <= SEQUENCES; ++seed) {
      const rnd = random(seed);
      const file = { text: new Desktop().payload() };
      const pcs = [new Desktop(), new Desktop()];
      const parse = () => JSON.parse(file.text) as Json;
      const look = () => ({ name: 'notes.json', md5: file.text, root: parse() });
      let ops = new Map<string, Op>();
      let read = look();
      let now = 1000;
      let calm = false;
      const last = new Map<string, string | null>(); // the newest word on each note
      const pick = (list: Json[]) => list[rnd(list.length)];

      const others = () => {
        now += 1 + rnd(5);
        const title = `v${now}`;
        const pc = pcs[rnd(2)]!;
        const n = pick(pc.notes);
        switch (rnd(9)) {
          case 0: pc.create(`p${now}`, title, now); last.set(`p${now}`, title); break;
          case 1: if (n) { pc.edit(String(n.id), title, now); last.set(String(n.id), title); } break;
          case 2: if (n) { pc.remove(String(n.id), now); last.set(String(n.id), null); } break;
          case 3: if (pc.notes.length > 1) pc.reorder(now); break;
          case 4: case 5: pc.download(file); break; // and it uploads later, whatever happens meanwhile
          case 6: case 7: pc.upload(file); break;
          case 8: phoneEdits(title); break;
        }
      };
      const phoneEdits = (title: string) => {
        const old = rnd(3) ? pick(applyOps(read.root, ops.values()).notes as Json[]) : undefined;
        const kill = !!old && rnd(3) === 0;
        const op = !old ? put(`m${now}`, now, { title }) : kill ? deleteNote(old, now) : patchNote(old, { title }, now)!;
        ops.set(op.key, op);
        last.set(op.key.slice(2), kill ? null : title);
      };
      const crossing = (step: keyof typeof crossed) => {
        const was = file.text;
        if (!calm) for (let i = rnd(4); i > 0; --i) others();
        if (file.text !== was) ++crossed[step];
      };

      let wrote = false;
      let patched = false;
      const fake = {
        stat: async () => {
          crossing(wrote ? 'confirm' : 'stat');
          wrote = false;
          return { id: 'n', name: 'notes.json', md5Checksum: file.text };
        },
        readJson: async () => (crossing('read'), parse()),
        writeJson: async (_: unknown, root: Json) => {
          crossing('write');
          wrote = patched = true;
          file.text = JSON.stringify(root);
          return { id: 'n', name: 'notes.json', md5Checksum: file.text };
        },
      };
      /// As the store does it.
      const phoneSyncs = async (): Promise<boolean> => {
        patched = false;
        read = look();
        const { batch } = reopen(read.root, [...ops.values()], now, Infinity);
        ops = new Map(batch.map((op) => [op.key, op]));
        const out = await pushNotes(fake, { id: 'n', name: 'notes.json' }, read, batch, async () => {});
        read = out.file;
        if (!out.confirmed) {
          ++unconfirmed;
          return patched;
        }
        const done = settle(ops, batch, read.root, now);
        ops = done.ops;
        // Nothing has happened since Drive was last asked: it must really be there.
        const there = parse();
        for (const op of done.arrived)
          expect(applyOps(there, [op]) === there, `semilla ${seed}: ${op.key} marcado sin estar`).toBe(true);
        return patched;
      };

      for (let step = 0; step < 60; ++step) {
        if (rnd(5)) others();
        else await phoneSyncs();
      }
      calm = true;
      let quiet = 0;
      for (let turn = 0; quiet < 3; ++turn) {
        if (turn > 30) throw new Error(`semilla ${seed}: no dejan de subir`);
        const pc = pcs[turn % 3];
        const uploaded = pc ? (pc.download(file), pc.upload(file)) : await phoneSyncs();
        quiet = uploaded ? 0 : quiet + 1;
      }
      const final = parse();
      const wanted = [...last].filter(([, t]) => t !== null).sort();
      const got = (final.notes as Json[]).map((n) => [n.id, n.title]).sort();
      expect(got, `semilla ${seed}`).toEqual(wanted);
      for (const pc of pcs) expect(pc.notes.map((n) => n.id), `semilla ${seed}`).toEqual(ids(final));
      expect([...ops.values()].every((op) => op.sent > 0), `semilla ${seed}`).toBe(true);
    }
    // The crossings this is about did happen, many times.
    console.log(`${SEQUENCES} secuencias; cruces: ${JSON.stringify(crossed)}; sin confirmar: ${unconfirmed}`);
    for (const n of Object.values(crossed)) expect(n).toBeGreaterThan(500);
  }, 60_000);
});
