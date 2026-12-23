import type { Collection } from './collections';
import { changed, type Loss } from './conflict';
import { dayOf, relativeDay, timeLabel } from './dates';
import { type Json, num, objects, str, strings } from './json';
import { KNOWN } from './merge';
import type { Area } from './notes';
import { type Project, words } from './tracking';

/// The two versions of something that changed in two places, in words.

export interface Names {
  areas: Area[];
  projects: Project[];
  collections: Collection[];
}
export interface Difference {
  name: string;
  lost: string;
  now: string;
}

type Say = (v: unknown, whole: Json, names: Names) => string;
const text: Say = (v) => (typeof v === 'number' ? String(v) : str(v));
const moment: Say = (v) =>
  num(v) ? `${relativeDay(dayOf(num(v)), dayOf(Date.now()))} ${timeLabel(num(v))}` : '';
const count = (one: string, many: string): Say => (v) => {
  const n = Array.isArray(v) ? v.length : 0;
  return n ? `${n} ${n === 1 ? one : many}` : '';
};
const REPEATS: Record<string, string> = { weekly: 'Cada semana', yearly: 'Cada año' };

const FIELDS: Record<string, [string, string, Say][]> = {
  n: [
    ['title', 'Título', text],
    ['body', 'Texto', text],
    ['items', 'Lista', (v) => objects(v).map((i) => `${i.done ? '✓' : '○'} ${str(i.text)}`).join('\n')],
    ['dueAtMs', 'Fecha', moment],
    ['repeat', 'Se repite', (v) => REPEATS[str(v)] ?? 'No'],
    ['area', 'Área', (v, _, { areas }) => (areas.find((a) => a.id === (str(v) || 'default')) ?? areas[0])?.name ?? ''],
    ['links', 'Enlaces', (v) => objects(v).map((l) => str(l.label) || str(l.url)).join('\n')],
    ['images', 'Imágenes', count('imagen', 'imágenes')],
  ],
  s: [
    ['task', 'Tarea', text],
    ['project', 'Proyecto', (v, _, { projects }) => projects.find((p) => p.id === v)?.name ?? 'Sin proyecto'],
    ['start', 'Empieza', moment],
    ['end', 'Termina', (v) => moment(v, {}, { areas: [], projects: [], collections: [] }) || 'En marcha'],
    ['paused', 'Pausas', (v) => (num(v) ? words(num(v)) : 'Ninguna')],
  ],
  i: [
    ['title', 'Título', text],
    ['author', 'Autor', text],
    ['state', 'Estado', (v, raw, { collections }) =>
      collections.find((c) => c.id === raw.collection)?.states.find((s) => s.id === v)?.name ?? ''],
    ['progress', 'Página', text],
    ['rating', 'Valoración', text],
    ['note', 'Nota', text],
    ['tags', 'Etiquetas', (v) => strings(v).join(', ')],
  ],
};

export const titleOf = (loss: Loss, now: Json | undefined): string => {
  const o = now ?? loss.element ?? loss.winner ?? {};
  return str(o.title) || str(o.task) || 'Sin título';
};

/// What changes between the version that was lost and the one there is. Of something that
/// is gone, all it had. What has no name here is said to be there.
export function differences(loss: Loss, now: Json | undefined, names: Names): Difference[] {
  const lost = loss.element;
  const fields = FIELDS[loss.key[0]!] ?? [];
  if (!lost) return [];
  const differ = now && changed(lost, now, KNOWN[loss.key[0]!]!);
  const out = fields
    .filter(([f]) => !differ || differ.includes(f))
    .map(([f, name, say]) => ({ name, lost: say(lost[f], lost, names), now: now ? say(now[f], now, names) : '' }))
    .filter((d) => d.lost !== d.now);
  if (differ?.length && !out.length) out.push({ name: 'Otros datos', lost: 'distintos', now: 'distintos' });
  return out;
}
