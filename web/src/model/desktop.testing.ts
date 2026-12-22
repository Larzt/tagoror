import { isObject, type Json, num, objects } from './json';

/// The desktop's side of the sync, for the tests: Store::stampChanges(),
/// mergeList(), applyTombstones(), mergeRemote() and syncPayload(), for the notes.
/// Ported line by line from src/core/store.cpp; it is not part of the app.

const FIELDS = ['id', 'title', 'updated'];

export class Desktop {
  notes: Json[] = [];
  deleted = new Map<string, number>();
  orderUpdated = 0;
  seen = '';
  private remote = { text: '', md5: '' };

  create(id: string, title: string, now: number) {
    this.notes.unshift({ id, title, updated: now });
    this.deleted.delete(`n:${id}`);
    this.orderUpdated = now;
  }
  edit(id: string, title: string, now: number) {
    this.notes = this.notes.map((n) => (n.id === id ? { ...n, title, updated: now } : n));
  }
  remove(id: string, now: number) {
    this.notes = this.notes.filter((n) => n.id !== id);
    this.deleted.set(`n:${id}`, now);
    this.orderUpdated = now;
  }
  reorder(now: number) {
    this.notes.push(this.notes.shift()!);
    this.orderUpdated = now;
  }

  /// First half of a pass: list, download and merge.
  download(drive: { text: string }) {
    this.remote = { text: drive.text, md5: drive.text };
    if (drive.text === this.seen) return;
    this.merge(JSON.parse(drive.text) as Json);
    this.seen = drive.text;
  }
  /// Second half: uploads if it differs from what it downloaded, without looking.
  upload(drive: { text: string }): boolean {
    const payload = this.payload();
    if (payload === this.remote.md5) return false;
    drive.text = this.seen = payload;
    return true;
  }

  private merge(root: Json) {
    if (isObject(root.deleted))
      for (const [k, v] of Object.entries(root.deleted))
        this.deleted.set(k, Math.max(this.deleted.get(k) ?? 0, num(v)));
    const remote = objects(root.notes).map((o) =>
      // It only keeps the fields it knows.
      Object.fromEntries(FIELDS.filter((f) => f in o).map((f) => [f, o[f]])),
    ) as Json[];

    const added: Json[] = [];
    for (const r of remote) {
      const tomb = this.deleted.get(`n:${r.id}`);
      if (tomb !== undefined && tomb >= num(r.updated)) continue;
      const i = this.notes.findIndex((n) => n.id === r.id);
      if (i < 0) added.push(r);
      else if (num(r.updated) > num(this.notes[i]!.updated)) this.notes[i] = r;
    }
    this.notes = [...added, ...this.notes];

    const remoteOrder = num(root.orderUpdated);
    if (remoteOrder >= this.orderUpdated) {
      const ids = remote.map((r) => r.id);
      const ordered = [
        ...this.notes.filter((n) => !ids.includes(n.id)),
        ...ids.flatMap((id) => this.notes.filter((n) => n.id === id)),
      ];
      const key = (list: Json[]) => list.map((n) => n.id).join(',');
      if (remoteOrder > this.orderUpdated || key(ordered) < key(this.notes)) {
        this.notes = ordered;
        this.orderUpdated = remoteOrder;
      }
    }
    this.notes = this.notes.filter((n) => {
      const tomb = this.deleted.get(`n:${n.id}`);
      if (tomb === undefined) return true;
      if (tomb >= num(n.updated)) return false;
      this.deleted.delete(`n:${n.id}`);
      return true;
    });
  }

  payload(): string {
    const deleted = Object.fromEntries([...this.deleted].sort(([a], [b]) => (a < b ? -1 : 1)));
    return JSON.stringify(
      { areas: [], deleted, notes: this.notes, orderUpdated: this.orderUpdated, timers: [] },
      null,
      4,
    );
  }
}
