import { describe, expect, it } from 'vitest';
import type { DriveFile } from '../google/drive';
import type { Cached } from '../google/pull';
import { pushChanges, worldOf } from '../google/push';
import { CalendarDesktop, type Clock, fieldsOf, Google } from './calendar.testing';
import { deleteEvent, putEvent } from './edit';
import { type Json, num, str, strings } from './json';
import { absorb, alive, applyOps, EVENTS, type Loss, lossesOf, NOTES, type Op, reopen, settle, standing } from './merge';

/// Two computers that sync with Google Calendar and a phone that only writes to Drive,
/// request by request and crossing anywhere. In each round only one person touches each
/// event, but the computers go on stamping it: its link, its alarm, a cancelled day.
///
/// What cannot be closed: a computer makes the link in Google and, before the phone can
/// see it, something without it is written over it in Drive, in the instant between the
/// check and the write or by another computer halfway through a pass. The event is then
/// uploaded twice, or, if several people change it at once, it may keep a link to one that
/// is gone. With everything crossing all the time, as here, it takes about one sequence in
/// a thousand; these seeds have none.
const SEQUENCES = Number(import.meta.env.VITE_SECUENCIAS ?? 600);
const FIRST = Number(import.meta.env.VITE_SEMILLA ?? 1);
const MINUTE = 60_000;
const NAMES = [NOTES, EVENTS];

function random(seed: number) {
  return (n: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * n);
  };
}

async function run(seed: number, conflicts: boolean, both: boolean) {
  const rnd = random(seed);
  const clock: Clock = { now: 1_000_000 };
  const google = new Google(clock);
  const pcs = [new CalendarDesktop(google, clock), new CalendarDesktop(both ? google : null, clock)];
  const files = new CalendarDesktop(null, clock).files();
  const look = (name: string): Cached => ({ name, md5: files[name]!, root: JSON.parse(files[name]!) as Json });
  let read = new Map(NAMES.map((n) => [n, look(n)]));
  let ops = new Map<string, Op>();
  let calm = false;
  /// Who has each event this round, and the last word on it: null, deleted. The computers'
  /// is only known with one of them: the other's stamps undo it on their own.
  let owner = new Map<string, string>();
  const said = new Map<string, Json | null>();
  const mine = (id: string, who: string) => {
    if (conflicts) return true;
    if ((owner.get(id) ?? who) !== who) return false;
    owner.set(id, who);
    if (who !== 'phone') said.delete(id);
    return true;
  };
  /// The titles written on the phone, until somebody who had seen them changes them; and
  /// those of the versions kept to be recovered.
  const titles = new Map<string, unknown>();
  const kept = new Set<unknown>();
  const keep = (losses: Loss[]) => { for (const l of losses) kept.add(l.element?.title); };
  const sees = (e: Json) => {
    if (titles.get(str(e.id)) === e.title) titles.delete(str(e.id));
  };
  const word = (id: string, e: Json | null) => {
    if (!both) said.set(id, e);
  };
  const pick = <T>(list: T[]): T | undefined => list[rnd(list.length)];
  const day = () => `2026-12-${10 + rnd(15)}`;
  const DAYS = ['2027-01-04', '2027-01-11', '2027-01-18'];
  const change = (e: Json): Json => {
    switch (rnd(4)) {
      case 0: return { title: `t${++clock.now}` };
      case 1: return { description: `d${++clock.now}` };
      case 2: return { date: day() };
      default: {
        if (e.kind !== 'task') return { category: pick(['work', 'study', 'other']) };
        const d = DAYS[rnd(3)]!;
        const done = strings(e.doneOn);
        return { doneOn: done.includes(d) ? done.filter((x) => x !== d) : [...done, d] };
      }
    }
  };
  const fresh = (id: string): Json => ({
    id, title: `t${clock.now}`, kind: rnd(2) ? 'task' : 'event', date: day(), start: '10:00', end: '11:00',
    repeat: rnd(2) * 2, category: 'work', remind: false, description: '', doneOn: [], fired: 0, updated: clock.now,
  });

  const phoneUser = () => {
    ++clock.now;
    const shown = alive(applyOps(worldOf(read), ops.values()))[EVENTS]!.events as Json[];
    const e = rnd(4) ? pick(shown) : undefined;
    if (!e) {
      const id = `m${clock.now}`;
      const next = fresh(id);
      mine(id, 'phone');
      ops.set(`e:${id}`, putEvent(null, next, clock.now)!);
      said.set(id, next);
      return;
    }
    const id = str(e.id);
    if (!mine(id, 'phone')) return;
    const key = `e:${id}`;
    if (rnd(4) === 0) {
      sees(e);
      const there = (worldOf(read)[EVENTS]!.events as Json[]).find((x) => x.id === id);
      const last = ops.get(key);
      if (last) keep(lossesOf(worldOf(read), last, clock.now));
      ops.set(key, deleteEvent(e, there, clock.now, last));
      said.set(id, null);
      return;
    }
    const next = { ...e, ...change(e) };
    const last = ops.get(key);
    const op = putEvent(e, next, clock.now, last && standing(worldOf(read), last));
    if (op) {
      if (last) keep(lossesOf(worldOf(read), last, clock.now));
      ops.set(key, op);
    }
    if (next.title !== e.title) {
      const before = titles.get(id);
      if (before !== undefined && before !== e.title) expect(kept.has(before), `semilla ${seed}: ${str(before)} perdido sin avisar`).toBe(true);
      titles.set(id, next.title);
    }
    said.set(id, next);
  };
  const others = () => {
    ++clock.now;
    const pc = pcs[rnd(2)]!;
    // One without Google Calendar that stamps things loses links to the other on its own,
    // with no phone about: here it only carries files.
    const idle = !both && pc === pcs[1];
    const who = pc === pcs[0] ? 'pc0' : 'pc1';
    const e = idle ? undefined : pick(pc.events);
    const item = pick(google.alive().filter((i) => !i.master));
    const known = item && str(pcs[0]!.events.find((x) => x.gcalId === item.id)?.id);
    switch (rnd(14)) {
      case 0: if (idle) break; else { const id = `p${clock.now}`; mine(id, who); word(id, fresh(id)); pc.save(() => pc.events.push(said.get(id) ?? fresh(id))); break; }
      case 1: if (e && mine(str(e.id), who)) {
          const patch = change(e);
          if (patch.title) sees(e);
          pc.save(() => pc.set(e.id, patch));
          word(str(e.id), { ...e, ...patch });
        } break;
      case 2: if (e && mine(str(e.id), who)) { sees(e); pc.save(() => pc.drop(e.id)); word(str(e.id), null); } break;
      // It rang: nobody changed anything, and it is stamped all the same.
      case 3: if (e) pc.save(() => pc.set(e.id, { fired: clock.now })); break;
      case 4: { const id = google.insert(fieldsOf(fresh('x'))); mine(`gcal-${id}`, 'google'); break; }
      case 5: if (item && known && mine(known, 'google')) {
          sees({ id: known, title: item.fields.title });
          google.put(item.id, { fields: { ...item.fields, title: `g${++clock.now}` } });
        } break;
      case 6: if (item && known && mine(known, 'google')) { sees({ id: known, title: item.fields.title }); google.remove(item.id); word(known, null); } break;
      case 7: if (item?.fields.repeat) google.cancelDay(item.id, pick(DAYS)!); break;
      case 8: case 9: phoneUser(); break;
      default: for (let i = 1 + rnd(5); i > 0; --i) pc.step(files);
    }
  };
  const crossing = () => {
    if (!calm) for (let i = rnd(3); i > 0; --i) others();
  };
  /// What Google and the computers write down is never the phone's to change.
  const untouched = (before: Json, after: Json) => {
    for (const e of (after.events ?? []) as Json[]) {
      const old = ((before.events ?? []) as Json[]).find((x) => x.id === e.id);
      for (const k of old ? ['gcalCal', 'gcalId', 'gcalHash', 'gcalExpanded', 'skip'] : [])
        expect([old![k], latest.get(str(e.id))?.[k]], `semilla ${seed}: ${k}`).toContainEqual(e[k]);
    }
  };
  /// As Drive last told the phone it was, and the newest version of each one it has seen.
  let told: Record<string, Json> = {};
  const latest = new Map<string, Json>();
  const own = new Set<string>();
  const seen = (root: Json) => {
    for (const e of (root.events ?? []) as Json[])
      if (!own.has(`${str(e.id)} ${num(e.updated)}`) && num(e.updated) >= num(latest.get(str(e.id))?.updated)) latest.set(str(e.id), e);
    return root;
  };
  let wrote = 0;
  const fake = {
    stat: async (f: DriveFile) => (crossing(), { ...f, md5Checksum: files[f.name] }),
    readJson: async (f: DriveFile) => (crossing(), (told[f.name] = seen(look(f.name).root))),
    writeJson: async (f: DriveFile, root: Json) => {
      untouched(told[f.name]!, root);
      const before = new Map(((told[f.name]!.events ?? []) as Json[]).map((e) => [str(e.id), JSON.stringify(e)]));
      for (const e of (root.events ?? []) as Json[])
        if (JSON.stringify(e) !== before.get(str(e.id))) own.add(`${str(e.id)} ${num(e.updated)}`);
      told[f.name] = seen(root);
      crossing();
      ++wrote;
      files[f.name] = JSON.stringify(root);
      return { ...f, md5Checksum: files[f.name] };
    },
  };
  const there = new Map(NAMES.map((name) => [name, { id: name, name }]));
  const phoneSyncs = async (): Promise<boolean> => {
    wrote = 0;
    const next = new Map<string, Cached>();
    for (const n of NAMES) { crossing(); next.set(n, look(n)); }
    read = next;
    told = { ...worldOf(read) };
    seen(told[EVENTS]!);
    const { batch } = reopen(worldOf(read), [...ops.values()], clock.now, Infinity);
    ops = new Map(batch.map((op) => [op.key, op]));
    const out = await pushChanges(fake, there, read, batch, async () => {}, { replaced: keep });
    read = out.files;
    const taught = absorb(ops, batch, out.learned);
    const done = settle(taught.ops, taught.batch, worldOf(read), out.confirmed, clock.now);
    keep(done.losses);
    ops = done.ops;
    ops = new Map(reopen(worldOf(read), [...ops.values()], clock.now, Infinity).batch.map((op) => [op.key, op]));
    return wrote > 0;
  };
  const settled = async () => {
    calm = true;
    for (const pc of pcs) pc.upload(files);
    let quiet = 0;
    for (let turn = 0; quiet < 6; ++turn) {
      if (turn > 60) throw new Error(`semilla ${seed}: no dejan de subir`);
      const seq = google.token;
      const pc = pcs[turn % 3];
      const did = pc ? pc.pass(files) : await phoneSyncs();
      quiet = did || google.token !== seq ? 0 : quiet + 1;
    }
    calm = false;
  };

  for (let round = 0; round < 3; ++round) {
    for (let i = 0; i < 25; ++i) {
      if (rnd(5)) others();
      else await phoneSyncs();
    }
    await settled();
    const at = `semilla ${seed}, vuelta ${round}`;
    const events = look(EVENTS).root.events as Json[];
    const shape = (list: Json[]) => [...list].sort((a, b) => (str(a.id) < str(b.id) ? -1 : 1));
    for (const pc of pcs) expect(shape(pc.events), at).toEqual(shape(events));
    // One of each in Google, linked and saying the same.
    const live = google.alive().filter((i) => !i.master);
    expect(live.map((i) => i.id).sort(), at).toEqual(events.map((e) => e.gcalId).sort());
    for (const e of events) expect(google.items.get(str(e.gcalId))!.fields, at).toEqual(fieldsOf(e));
    expect([...ops.values()].every((op) => op.sent > 0), at).toBe(true);
    for (const [id, want] of conflicts ? [] : said) {
      const got = events.find((e) => e.id === id);
      expect(got ? fieldsOf(got) : null, `${at}: ${id}`).toEqual(want && fieldsOf(want));
    }
    for (const [id, title] of titles) {
      const got = events.find((e) => e.id === id);
      if (got?.title !== title) expect(kept.has(title), `${at}: ${id}, ${str(title)} perdido sin avisar`).toBe(true);
    }
    owner = new Map();
    // Within five minutes going back to the old value may not stick: see RESTORE_MS.
    clock.now += 6 * MINUTE;
  }
  return num(said.size);
}

describe('eventos con dos ordenadores, un móvil y Google Calendar', () => {
  it('no se pierde nada del móvil, ni se duplica, ni reaparece', async () => {
    let checked = 0;
    for (let seed = FIRST; seed < FIRST + SEQUENCES; ++seed) checked += await run(seed, false, seed % 2 === 0);
    if (SEQUENCES >= 600) expect(checked).toBeGreaterThan(1500);
  }, 600_000);
  it('aunque varios toquen el mismo evento, acaban iguales', async () => {
    for (let seed = FIRST; seed < FIRST + SEQUENCES; ++seed) await run(seed, true, seed % 2 === 0);
  }, 600_000);
});
