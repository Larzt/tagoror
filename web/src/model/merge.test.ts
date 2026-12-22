import { describe, expect, it } from 'vitest';
import { Desktop } from './desktop.testing';
import {
  addItem, areaField, createNote, deleteNote, type Draft, draftOf, draftPatch, dueFields, patchNote, removeItem, setItem,
} from './edit';
import type { Json } from './json';
import { applyOps, type Op, pruneOps, sameContent } from './merge';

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
  it('uno subido se conserva un tiempo, y se repone si otro equipo lo pisa', () => {
    const sent = { ...put('a', 50), sent: 60 };
    const overwritten = drive([{ id: 'b', updated: 1 }]);
    const kept = pruneOps(overwritten, [sent], 60 + DAY, 30 * DAY);
    expect(kept).toEqual([sent]);
    expect(ids(applyOps(overwritten, kept))).toEqual(['a', 'b']);
  });
  it('se olvida al vencer o cuando Drive tiene algo posterior', () => {
    expect(pruneOps(drive([]), [{ ...put('a', 50), sent: 60 }], 60 + 31 * DAY, 30 * DAY)).toEqual([]);
    expect(pruneOps(drive([{ id: 'a', updated: 51 }]), [put('a', 50), del('a', 50)], 60, DAY)).toEqual([]);
    expect(pruneOps(drive([], { deleted: { 'n:a': 50 } }), [put('a', 50)], 60, DAY)).toEqual([]);
  });
  it('uno sin subir no vence', () => {
    expect(pruneOps(drive([]), [put('a', 50)], 999 * DAY, DAY)).toHaveLength(1);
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
  it('crea con la primera línea de título y todos los campos del escritorio', () => {
    const { element } = createNote({ type: 'check', text: 'Compra\npan\n\nleche ', area: 'default', dueAt: 0 }, 'z', 9);
    expect(Object.keys(element).sort()).toEqual(
      ['audio', 'body', 'due', 'dueAtMs', 'durationMs', 'fired', 'id', 'images', 'imagesHidden', 'items', 'level', 'links', 'peaks', 'repeat', 'title', 'type', 'updated'],
    );
    expect(element.items).toEqual([{ text: 'pan', done: false }, { text: 'leche', done: false }]);
    const text = createNote({ type: 'text', text: 'Uno\ndos\ntres', area: 't', dueAt: 0 }, 'z', 9).element;
    expect([text.title, text.body, text.area]).toEqual(['Uno', 'dos\ntres', 't']);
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

/// Two computers and a phone doing things at random, with passes that overlap, and
/// the check that matters: nobody's last word is lost and they stop uploading.
describe('dos ordenadores y un móvil a la vez', () => {
  function random(seed: number) {
    return (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((seed / 2_147_483_648) * n);
    };
  }
  /// As the store keeps them: the last word on each note.
  const record = (ops: Op[], op: Op) => [...ops.filter((o) => o.key !== op.key), op];
  it('acaban iguales, sin perder el último cambio de ninguna nota y sin bucles', () => {
    for (let seed = 1; seed <= 400; ++seed) {
      const rnd = random(seed);
      const file = { text: new Desktop().payload() };
      const pcs = [new Desktop(), new Desktop()];
      let ops: Op[] = [];
      let read = { text: file.text, root: JSON.parse(file.text) as Json };
      let now = 1000;
      const last = new Map<string, string | null>(); // the newest word on each note
      const said = (id: string, title: string | null) => last.set(id, title);

      const phoneReads = () => {
        read = { text: file.text, root: JSON.parse(file.text) as Json };
        ops = pruneOps(read.root, ops, now, Infinity);
      };
      const phoneUploads = (): boolean => {
        for (;;) {
          if (read.text !== file.text) phoneReads();
          const merged = applyOps(read.root, ops);
          if (sameContent(merged, read.root)) return false;
          file.text = JSON.stringify(merged);
          read = { text: file.text, root: merged };
          return true;
        }
      };

      for (let step = 0; step < 60; ++step) {
        now += 1 + rnd(5);
        const title = `v${now}`;
        const pc = pcs[rnd(2)]!;
        const pick = (list: Json[]) => list[rnd(list.length)];
        switch (rnd(11)) {
          case 0: pc.create(`p${now}`, title, now); said(`p${now}`, title); break;
          case 1: { const n = pick(pc.notes); if (n) { pc.edit(String(n.id), title, now); said(String(n.id), title); } break; }
          case 2: { const n = pick(pc.notes); if (n) { pc.remove(String(n.id), now); said(String(n.id), null); } break; }
          case 3: if (pc.notes.length > 1) pc.reorder(now); break;
          case 4: { const id = `m${now}`; ops = record(ops, put(id, now, { title })); said(id, title); break; }
          case 5: case 6: {
            const n = pick(applyOps(read.root, ops).notes as Json[]);
            if (!n) break;
            const kill = rnd(3) === 0;
            const op = kill ? deleteNote(n, now) : patchNote(n, { title }, now)!;
            ops = record(ops, op);
            said(String(n.id), kill ? null : title);
            break;
          }
          case 7: pc.download(file); break; // and it uploads later, whatever happens meanwhile
          case 8: pc.upload(file); break;
          case 9: phoneReads(); break;
          case 10: phoneUploads(); break;
        }
      }
      let quiet = 0;
      let rounds = 0;
      while (quiet < 3) {
        if (++rounds > 30) throw new Error(`semilla ${seed}: no dejan de subir`);
        const who = rounds % 3;
        let uploaded: boolean;
        if (who === 2) { phoneReads(); uploaded = phoneUploads(); }
        else { pcs[who]!.download(file); uploaded = pcs[who]!.upload(file); }
        quiet = uploaded ? 0 : quiet + 1;
      }
      const final = JSON.parse(file.text) as Json;
      const wanted = [...last].filter(([, t]) => t !== null).sort();
      const got = (final.notes as Json[]).map((n) => [n.id, n.title]).sort();
      expect(got, `semilla ${seed}`).toEqual(wanted);
      for (const pc of pcs) expect(pc.notes.map((n) => n.id), `semilla ${seed}`).toEqual(ids(final));
    }
  });
});
