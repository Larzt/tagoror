import { Desktop } from './desktop.testing';
import { isObject, type Json, num, str, strings } from './json';

/// Google Calendar and the desktop's side of it, for the tests: ported from
/// src/core/calendarsync.cpp (handleItem(), upsert(), planPushes(), planDeletes()) and
/// from Store::stampChanges(). One calendar, and only the fields that matter here.

export const CAL = 'cal';
type Fields = Pick<Json, 'title' | 'description' | 'date' | 'repeat' | 'category' | 'kind'> & {
  done: string;
};
export interface Item {
  id: string;
  fields: Fields;
  tagororId: string;
  updated: number;
  seq: number;
  cancelled: boolean;
  /// An occurrence of a series, and the day it had.
  master: string;
  day: string;
}
export interface Clock {
  now: number;
}

export class Google {
  items = new Map<string, Item>();
  private seq = 0;
  constructor(private clock: Clock) {}

  put(id: string, change: Partial<Item>) {
    const old = this.items.get(id) ?? {
      id, fields: fieldsOf({}), tagororId: '', cancelled: false, master: '', day: '',
    };
    this.items.set(id, { ...old, ...change, updated: ++this.clock.now, seq: ++this.seq });
  }
  insert(fields: Fields, tagororId = ''): string {
    const id = `g${this.seq + 1}`;
    this.put(id, { fields, tagororId });
    return id;
  }
  remove(id: string) {
    this.put(id, { cancelled: true });
    for (const i of [...this.items.values()]) if (i.master === id) this.put(i.id, { cancelled: true });
  }
  cancelDay(id: string, day: string) {
    this.put(`${id}_${day}`, { master: id, day, cancelled: true, fields: this.items.get(id)!.fields });
  }
  since(token: number): Item[] {
    return [...this.items.values()].filter((i) => i.seq > token).sort((a, b) => +!!a.master - +!!b.master);
  }
  get token() {
    return this.seq;
  }
  alive(): Item[] {
    return [...this.items.values()].filter((i) => !i.cancelled);
  }
}

export const fieldsOf = (e: Json): Fields => ({
  title: str(e.title),
  description: str(e.description),
  date: str(e.date),
  repeat: num(e.repeat),
  category: str(e.category, 'work'),
  kind: str(e.kind, 'event'),
  done: e.kind === 'task' ? strings(e.doneOn).sort().join() : '',
});
export const fingerprint = (e: Json): string => JSON.stringify(fieldsOf(e));

export class CalendarDesktop extends Desktop {
  private links = new Map<string, string>();
  private token = 0;
  private snap = new Map<string, string>();
  constructor(
    private google: Google | null,
    private clock: Clock,
  ) {
    super();
  }

  get events(): Json[] {
    return this.lists.e;
  }
  /// Store::save(): stamps what changed and marks what is gone.
  save(change: () => void) {
    this.remember();
    change();
    const now = ++this.clock.now;
    this.lists.e = this.events.map((e) => {
      if (this.snap.get(str(e.id)) === snapshot(e)) return e;
      this.deleted.delete(`e:${str(e.id)}`);
      return { ...e, updated: now };
    });
    const ids = new Set(this.events.map((e) => e.id));
    for (const id of this.snap.keys()) if (!ids.has(id)) this.deleted.set(`e:${id}`, now);
    this.remember();
  }
  private remember() {
    this.snap = new Map(this.events.map((e) => [str(e.id), snapshot(e)]));
  }
  set(id: unknown, patch: Json) {
    this.lists.e = this.events.map((e) => (e.id === id ? { ...e, ...patch } : e));
  }
  drop(id: unknown) {
    this.lists.e = this.events.filter((e) => e.id !== id);
  }
  private unlink(id: unknown) {
    this.lists.e = this.events.map((e) => {
      if (e.id !== id) return e;
      const { gcalCal: _c, gcalId: _i, gcalHash: _h, ...rest } = e;
      return rest;
    });
  }
  private link(id: unknown, gid: string, hash: string) {
    this.set(id, { gcalCal: CAL, gcalId: gid, gcalHash: hash });
  }
  private byId = (id: string) => this.events.find((e) => e.id === id);
  private byGoogle = (gid: string) => this.events.find((e) => e.gcalId === gid);

  protected override beforeUploading() {
    const google = this.google;
    if (!google) return this.plan();
    // In one step: what its own user does halfway through is between them and Google. What
    // crosses with the phone are the requests to Drive, before and after.
    this.left.push(() => {
      const items = google.since(this.token);
      this.token = google.token;
      const extra: string[] = [];
      this.save(() => {
        for (const item of items) this.handle(item, extra);
      });
      for (const push of this.pushes(google)) push();
      this.deletes(google, extra);
      for (const e of this.events) if (e.gcalId) this.links.set(str(e.id), str(e.gcalId));
      this.plan();
    });
  }

  private handle(item: Item, extra: string[]) {
    let local = this.byGoogle(item.id);
    if (!local && item.tagororId && !item.master) {
      const t = this.byId(item.tagororId);
      if (t?.gcalId) {
        if (!item.cancelled) extra.push(item.id);
        return;
      }
      local = t;
    }
    const derived = `gcal-${item.id}`;
    if (!local) {
      const d = this.byId(derived);
      if (d && !d.gcalId) local = d;
    }
    const master = item.master ? this.byGoogle(item.master) : undefined;
    if (item.cancelled) {
      if (master && !strings(master.skip).includes(item.day))
        this.set(master.id, { skip: [...strings(master.skip), item.day].sort() });
      if (!local) {
        for (const [id, gid] of this.links) if (gid === item.id) this.links.delete(id);
        return;
      }
      if (local.gcalId && fingerprint(local) !== local.gcalHash && num(local.updated) > item.updated)
        return this.unlink(local.id);
      this.links.delete(str(local.id));
      return this.drop(local.id);
    }
    const remote = JSON.stringify(item.fields);
    if (!local) {
      const id = item.tagororId || derived;
      const at = this.deleted.get(`e:${id}`) ?? 0;
      if (at > 0 && at >= item.updated) return;
      this.lists.e = [
        ...this.events,
        { id, fired: 0, updated: 0, ...toEvent(item.fields), gcalCal: CAL, gcalId: item.id, gcalHash: remote },
      ];
      return;
    }
    if (local.gcalId !== item.id) this.link(local.id, item.id, str(local.gcalHash));
    const mine = fingerprint(local);
    if (mine === remote) return this.set(local.id, { gcalHash: remote });
    if (remote === local.gcalHash) return;
    if (mine !== local.gcalHash && num(local.updated) > item.updated) return;
    this.set(local.id, { ...toEvent(item.fields), gcalHash: remote });
  }

  private pushes(google: Google): (() => void)[] {
    return this.events
      .filter((e) => !e.gcalId || fingerprint(e) !== e.gcalHash)
      .map(({ id }) => () => {
        const e = this.byId(str(id));
        if (!e) return;
        const hash = fingerprint(e);
        const there = google.items.get(str(e.gcalId));
        if (e.gcalId && there && !there.cancelled) {
          google.put(there.id, { fields: fieldsOf(e), tagororId: str(e.id) });
          this.save(() => this.set(id, { gcalHash: hash }));
          return;
        }
        const gid = google.insert(fieldsOf(e), str(e.id));
        this.save(() => this.link(id, gid, hash));
      });
  }
  private deletes(google: Google, extra: string[]) {
    for (const gid of extra) if (!google.items.get(gid)?.cancelled) google.remove(gid);
    for (const [id, gid] of this.links) {
      if (this.byId(id)) continue;
      if (this.deleted.has(`e:${id}`) && !google.items.get(gid)?.cancelled) google.remove(gid);
      this.links.delete(id);
    }
  }
}

const toEvent = ({ done, ...rest }: Fields): Json => ({
  ...rest,
  doneOn: done ? done.split(',') : [],
});
const snapshot = (e: Json): string => {
  const { updated: _, ...rest } = isObject(e) ? e : {};
  return JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)));
};
