import type { Collection } from './collections';
import { changed, type Loss } from './conflict';
import { dayOf, relativeDay, timeLabel } from './dates';
import { type Json, num, objects, str, strings } from './json';
import { imagesOf } from './pictures';
import { differs } from './eventmerge';
import { KNOWN } from './merge';
import type { Area } from './notes';
import { type Project, words } from './tracking';

/// The two versions of something that changed in two places, in words.

export interface Names {
  areas: Area[];
  projects: Project[];
  collections: Collection[];
  categories?: { id: string; name: string }[];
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
const when: Say = (v, e) => {
  const today = dayOf(Date.now());
  const days = [str(v), str(e.endDate)].filter(Boolean).map((d) => relativeDay(d, today));
  return `${days.join(' – ')}${e.allDay ? ', todo el día' : ` ${str(e.start)}–${str(e.end)}`}`;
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
  e: [
    ['title', 'Título', text],
    ['kind', 'Tipo', (v) => (v === 'task' ? 'Tarea' : 'Evento')],
    ['date', 'Cuándo', when],
    ['repeat', 'Se repite', (v, e) =>
      (['No', 'Cada día', 'Cada semana', 'Cada mes', 'Cada año'][num(v)] ?? 'Sí') +
      (num(v) && e.until ? `, hasta ${relativeDay(str(e.until), dayOf(Date.now())).toLowerCase()}` : '')],
    ['category', 'Categoría', (v, _, { categories }) => categories?.find((c) => c.id === (str(v) || 'work'))?.name ?? str(v)],
    ['description', 'Descripción', text],
    ['remind', 'Aviso', (v, e) => (v === true ? `${num(e.remindBefore, 10)} min antes` : 'Sin aviso')],
    ['doneOn', 'Días hechos', (v) => strings(v).sort().join(', ')],
  ],
};

export const titleOf = (loss: Loss, now: Json | undefined): string => {
  const o = now ?? loss.element ?? loss.winner ?? {};
  return str(o.title) || str(o.task) || 'Sin título';
};

/// The images of the version that was lost and are not in the one there is.
export const missingImages = (loss: Loss, now: Json | undefined): string[] =>
  loss.key.startsWith('n:') ? imagesOf(loss.element).filter((n) => !imagesOf(now).includes(n)) : [];

/// What changes between the version that was lost and the one there is. Of something that
/// is gone, all it had. What has no name here is said to be there.
export function differences(loss: Loss, now: Json | undefined, names: Names): Difference[] {
  const lost = loss.element;
  const fields = FIELDS[loss.key[0]!] ?? [];
  if (!lost) return [];
  const event = loss.key.startsWith('e:');
  const differ = event ? undefined : now && changed(lost, now, KNOWN[loss.key[0]!]!);
  const out = fields
    .filter(([f]) => !differ || differ.includes(f))
    .map(([f, name, say]) => ({ name, lost: say(lost[f], lost, names), now: now ? say(now[f], now, names) : '' }))
    .filter((d) => d.lost !== d.now);
  if (now && (event ? differs(lost, now) : differ?.length) && !out.length) out.push({ name: 'Otros datos', lost: 'distintos', now: 'distintos' });
  return out;
}
