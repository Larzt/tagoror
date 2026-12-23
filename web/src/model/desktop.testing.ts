import { isObject, type Json, num, objects, strings } from './json';
import { COLLECTIONS, EVENTS, NOTES, type Prefix, TRACKING } from './merge';

/// The desktop's side of the sync, for the tests: a pass of SyncEngine (list, download
/// one by one, merge, decide what to upload, upload one by one without looking) and
/// Store::mergeRemote() with mergeList(), applyTombstones() and syncPayload(), for
/// notes, sessions and items. Ported from src/core/store.cpp and syncengine.cpp; it is
/// not part of the app.

export type Files = Record<string, string>;
const FIELDS = ['id', 'title', 'task', 'due', 'dueAtMs', 'repeat', 'fired', 'images', 'imagesHidden', 'updated'];
/// Where each thing keeps its words.
export const WORDS: Record<Prefix, string> = { n: 'title', s: 'task', i: 'title', e: 'title' };
const WEEK = 7 * 86_400_000;
const PLACES: [Prefix, string, string][] = [
  ['n', NOTES, 'notes'],
  ['s', TRACKING, 'sessions'],
  ['i', COLLECTIONS, 'items'],
  ['e', EVENTS, 'events'],
];

export class Desktop {
  lists: Record<Prefix, Json[]> = { n: [], s: [], i: [], e: [] };
  deleted = new Map<string, number>();
  orderUpdated = 0;
  /// The hash of each file when it was last merged or uploaded.
  private seen: Files = {};
  private listing: Files = {};
  private roots: Record<string, Json> = {};
  private there: Files = {};
  /// What is left of the pass that is running.
  protected left: ((drive: Files) => void)[] = [];
  private uploads = 0;

  get notes() {
    return this.lists.n;
  }
  create(id: string, title: string, now: number, kind: Prefix = 'n') {
    this.lists[kind] = [{ id, [WORDS[kind]]: title, updated: now }, ...this.lists[kind]];
    this.deleted.delete(`${kind}:${id}`);
    if (kind === 'n') this.orderUpdated = now;
  }
  edit(id: string, title: string, now: number, kind: Prefix = 'n') {
    this.lists[kind] = this.lists[kind].map((n) => (n.id === id ? { ...n, [WORDS[kind]]: title, updated: now } : n));
  }
  /// Whoever changes the date writes its label too, and it rings again.
  schedule(id: string, at: number, repeat: string, now: number) {
    this.lists.n = this.notes.map((n) =>
      n.id === id ? { ...n, dueAtMs: at, due: `el ${at}`, repeat, fired: false, updated: now } : n,
    );
  }
  /// AlertCenter::silence(), and stampChanges() after it. Whether it was ringing.
  silence(id: string, now: number): boolean {
    const n = this.notes.find((v) => v.id === id);
    const at = num(n?.dueAtMs);
    if (!n || !at || n.fired || at > now) return false;
    const weeks = Math.floor((now - at) / WEEK) + 1;
    const rang = n.repeat === 'weekly' ? { dueAtMs: at + weeks * WEEK, fired: false } : { fired: true };
    this.lists.n = this.notes.map((v) => (v === n ? { ...n, ...rang, updated: now } : v));
    return true;
  }
  /// NoteCard::addImages() and «Quitar imagen».
  images(id: string, change: (names: string[]) => string[], now: number) {
    this.lists.n = this.notes.map((n) =>
      n.id === id ? { ...n, images: change(strings(n.images)), imagesHidden: false, updated: now } : n,
    );
  }
  remove(id: string, now: number, kind: Prefix = 'n') {
    this.lists[kind] = this.lists[kind].filter((n) => n.id !== id);
    this.deleted.set(`${kind}:${id}`, now);
    if (kind === 'n') this.orderUpdated = now;
  }
  reorder(now: number) {
    this.notes.push(this.notes.shift()!);
    this.orderUpdated = now;
  }

  /// First half of a pass, up to having everything downloaded.
  download(drive: Files) {
    this.begin();
    while (this.left.length > 1) this.step(drive);
  }
  /// Second half: merges, and uploads what differs from what it saw. Whether it did.
  upload(drive: Files): boolean {
    this.uploads = 0;
    while (this.left.length) this.step(drive);
    return this.uploads > 0;
  }
  pass(drive: Files): boolean {
    this.download(drive);
    return this.upload(drive);
  }
  /// The next request of the pass, starting one if there is none.
  step(drive: Files) {
    if (!this.left.length) this.begin();
    this.left.shift()!(drive);
  }

  private begin() {
    this.roots = {};
    this.there = {};
    this.left = [
      (drive) => (this.listing = { ...drive }),
      ...PLACES.map(([, name]) => (drive: Files) => {
        this.there[name] = this.listing[name]!;
        if (this.listing[name] === this.seen[name]) return;
        this.there[name] = drive[name]!;
        this.roots[name] = JSON.parse(drive[name]!) as Json;
      }),
      () => this.mergeAndPlan(),
    ];
  }

  private mergeAndPlan() {
    this.merge();
    for (const name of Object.keys(this.roots)) this.seen[name] = this.listing[name]!;
    this.beforeUploading();
  }
  /// Google Calendar goes here: see calendar.testing.ts.
  protected beforeUploading() {
    this.plan();
  }
  protected plan() {
    for (const [, name] of PLACES) {
      const payload = this.payload(name);
      if (payload === this.there[name]) continue;
      this.left.push((drive) => {
        drive[name] = this.seen[name] = payload;
        ++this.uploads;
      });
    }
  }

  private merge() {
    const deleted = this.roots[NOTES]?.deleted;
    if (isObject(deleted))
      for (const [k, v] of Object.entries(deleted))
        this.deleted.set(k, Math.max(this.deleted.get(k) ?? 0, num(v)));

    for (const [kind, name, list] of PLACES) {
      if (!this.roots[name]) continue;
      const local = this.lists[kind];
      const added: Json[] = [];
      for (const r of objects(this.roots[name][list]).map((o) => (kind === 'e' ? o : known(o)))) {
        const tomb = this.deleted.get(`${kind}:${r.id}`);
        if (tomb !== undefined && tomb >= num(r.updated)) continue;
        const i = local.findIndex((n) => n.id === r.id);
        if (i < 0) added.push(r);
        else if (num(r.updated) > num(local[i]!.updated)) local[i] = r;
      }
      this.lists[kind] = [...added, ...local];
    }

    if (this.roots[NOTES]) this.mergeOrder(this.roots[NOTES]);
    for (const [kind] of PLACES)
      this.lists[kind] = this.lists[kind].filter((n) => {
        const key = `${kind}:${n.id}`;
        const tomb = this.deleted.get(key);
        if (tomb === undefined) return true;
        if (tomb >= num(n.updated)) return false;
        this.deleted.delete(key);
        return true;
      });
  }

  private mergeOrder(root: Json) {
    const remoteOrder = num(root.orderUpdated);
    if (remoteOrder < this.orderUpdated) return;
    const ids = objects(root.notes).map((r) => r.id);
    const ordered = [
      ...this.notes.filter((n) => !ids.includes(n.id)),
      ...ids.flatMap((id) => this.notes.filter((n) => n.id === id)),
    ];
    const key = (list: Json[]) => list.map((n) => n.id).join(',');
    if (remoteOrder > this.orderUpdated || key(ordered) < key(this.notes)) {
      this.lists.n = ordered;
      this.orderUpdated = remoteOrder;
    }
  }

  payload(name = NOTES): string {
    const sorted = (kind: Prefix) =>
      this.lists[kind].map((o) => (kind === 'e' ? o : known(o))).sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
    const root: Json =
      name === TRACKING
        ? { projects: [], sessions: sorted('s') }
        : name === COLLECTIONS
          ? { collections: [], items: sorted('i') }
          : name === EVENTS
          ? { categories: [], events: sorted('e') }
          : {
              areas: [],
              deleted: Object.fromEntries([...this.deleted].sort(([a], [b]) => (a < b ? -1 : 1))),
              notes: this.notes.map(known),
              orderUpdated: this.orderUpdated,
              timers: [],
            };
    return JSON.stringify(root, null, 4);
  }
  /// What it would leave in an empty Drive.
  files(): Files {
    return Object.fromEntries(PLACES.map(([, name]) => [name, this.payload(name)]));
  }
}

/// It only keeps the fields it knows, always in the same order.
const known = (o: Json): Json =>
  Object.fromEntries(FIELDS.filter((f) => f in o).map((f) => [f, o[f]]));
