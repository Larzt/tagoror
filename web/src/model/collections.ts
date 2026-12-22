import { bool, clamp, contains, fileName, isObject, type Json, num, objects, str, strings } from './json';

/// See include/core/collection.hpp and src/core/collection.cpp.

const WORDS: Record<string, { unit: string; states: [string, boolean][] }> = {
  books: { unit: 'p.', states: [['Pendiente', false], ['Leyendo', true], ['Leído', false]] },
  movies: { unit: 'min', states: [['Por ver', false], ['Vista', false]] },
  series: { unit: 'ep.', states: [['Por ver', false], ['Viendo', true], ['Vista', false]] },
  games: { unit: 'h', states: [['Pendiente', false], ['Jugando', true], ['Terminado', false]] },
  records: { unit: 'pistas', states: [['Por escuchar', false], ['Escuchado', false]] },
  blank: { unit: 'u.', states: [['Pendiente', false], ['En curso', true], ['Hecho', false]] },
};
const COVERS = [
  '#3f6b73', '#7a6a3a', '#7a3f4a', '#3d5a80', '#6b4f7a', '#4f6d5a',
  '#3f5f7a', '#8a5a44', '#55606e', '#5a4a6e', '#3d6a5a', '#6e4a3a',
];
const RATINGS = ['', 'No me gustó nada', 'Está bien', 'Recomendado', 'Excelente', 'Obra maestra'];

export type SortKey = 'priority' | 'year' | 'author' | 'title' | 'added';
export const SORT_KEYS: SortKey[] = ['priority', 'year', 'author', 'title', 'added'];
/// High priority and newest additions first; the rest, oldest or A first.
export const defaultAscending = (key: SortKey): boolean => key !== 'priority' && key !== 'added';

export interface State {
  id: string;
  name: string;
  inProgress: boolean;
}
export interface Collection {
  id: string;
  name: string;
  unit: string;
  states: State[];
  /// Whether the file has them: made-up ones cannot be written in an item.
  ownStates: boolean;
  fields: string[];
  custom: { key: string; name: string }[];
  sort: SortKey;
  ascending: boolean;
  pos: number;
}
export interface Item {
  id: string;
  collection: string;
  title: string;
  author: string;
  authorKey: string;
  year: number;
  total: number;
  progress: number;
  state: string;
  priority: number;
  queuePos: number;
  rating: number;
  tags: string[];
  color: string;
  cover: string;
  added: number;
  started: number;
  finished: number;
  isbn: string;
  synopsis: string;
  note: string;
  extra: Json;
}

export const ratingName = (r: number): string => RATINGS[r] ?? '';
export const finalState = (c: Collection): string => c.states.at(-1)?.id ?? '';
export const inProgress = (c: Collection, state: string): boolean =>
  c.states.some((s) => s.id === state && s.inProgress);
export const progressState = (c: Collection): string => c.states.find((s) => s.inProgress)?.id ?? '';

export const readCollections = (root: Json): Collection[] =>
  objects(root.collections)
    .map((o) => {
      const words = WORDS[str(o.template)] ?? WORDS.books!;
      const states = objects(o.states).map((s) => ({
        id: str(s.id),
        name: str(s.name),
        inProgress: bool(s.inProgress),
      }));
      const sort = SORT_KEYS.find((k) => k === o.sort) ?? 'priority';
      return {
        id: str(o.id),
        name: str(o.name),
        unit: words.unit,
        states: states.length
          ? states
          : words.states.map(([name, inProgress]) => ({ id: name, name, inProgress })),
        ownStates: states.length > 0,
        fields: strings(o.fields),
        custom: objects(o.custom).map((f) => ({ key: str(f.key), name: str(f.name) })),
        sort,
        ascending: typeof o.ascending === 'boolean' ? o.ascending : defaultAscending(sort),
        pos: num(o.pos),
      };
    })
    .sort((a, b) => a.pos - b.pos);

export const readItems = (root: Json): Item[] => objects(root.items).map(readItem);
function readItem(o: Json): Item {
  return {
    id: str(o.id),
    collection: str(o.collection),
    title: str(o.title).trim() || 'Sin título',
    author: str(o.author).trim(),
    authorKey: str(o.authorKey).trim(),
    year: num(o.year),
    total: Math.max(0, num(o.total)),
    progress: Math.max(0, num(o.progress)),
    state: str(o.state),
    priority: clamp(num(o.priority, 2), 1, 3),
    queuePos: num(o.queuePos),
    rating: clamp(num(o.rating), 0, 5),
    tags: strings(o.tags),
    color: COVERS[clamp(Math.trunc(num(o.color)), 0, COVERS.length - 1)]!,
    cover: fileName(o.cover),
    added: num(o.added),
    started: num(o.started),
    finished: num(o.finished),
    isbn: str(o.isbn),
    synopsis: str(o.synopsis),
    note: str(o.note),
    extra: isObject(o.extra) ? o.extra : {},
  };
}

/// 0–100, or -1 without a total.
export const percent = (i: Item): number =>
  i.total > 0 ? clamp(Math.round((i.progress * 100) / i.total), 0, 100) : -1;

const collator = new Intl.Collator('es', { sensitivity: 'accent', numeric: true });
const sortAuthor = (i: Item) => i.authorKey || i.author.split(/\s+/).at(-1) || '';
const tieBreak = (a: Item, b: Item) =>
  a.queuePos - b.queuePos || a.added - b.added || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/// The items of a state (empty: all) in the given order. Among the finished ones
/// "priority" is the rating and "added" the day they were finished.
export function sortedItems(
  items: Item[],
  c: Collection,
  state: string,
  key: SortKey = c.sort,
  ascending: boolean = c.ascending,
): Item[] {
  const finished = !!state && state === finalState(c);
  const primary = (a: Item, b: Item): number => {
    switch (key) {
      case 'priority':
        return finished ? a.rating - b.rating : a.priority - b.priority;
      case 'year':
        return a.year - b.year;
      case 'author':
        return collator.compare(sortAuthor(a), sortAuthor(b));
      case 'title':
        return collator.compare(a.title, b.title);
      case 'added':
        return finished ? a.finished - b.finished : a.added - b.added;
    }
  };
  return items
    .filter((i) => i.collection === c.id && (!state || i.state === state))
    .sort((a, b) => {
      // Unknown years go last either way.
      if (key === 'year' && !a.year !== !b.year) return a.year ? -1 : 1;
      const r = primary(a, b);
      if (r) return ascending ? r : -r;
      return (key === 'author' && collator.compare(a.title, b.title)) || tieBreak(a, b);
    });
}

export const itemMatches = (i: Item, query: string): boolean =>
  contains(query, i.title, i.author, ...i.tags);

// Changes, as patches of the raw item for patchElement().

/// CollectionsView::addPages() and its editor: never beyond the total, and reaching it
/// does not finish the item.
export const pagePatch = (raw: Json, page: number): Json => {
  const { total } = readItem(raw);
  return { progress: Math.max(0, total > 0 ? Math.min(page, total) : page) };
};
/// The page typed, or null if it is not one: then nothing is saved. As QString::toInt()
/// on the desktop, which has no pages beyond 32 bits either.
export function typedPage(text: string): number | null {
  const page = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  return page <= 2_147_483_647 ? page : null;
}
export const addPages = (raw: Json, pages: number): Json =>
  pagePatch(raw, readItem(raw).progress + pages);

export const ratingPatch = (rating: number): Json => ({ rating: clamp(rating, 0, 5) });

/// Coll::setState()
export function statePatch(raw: Json, c: Collection, state: string, now: number): Json {
  const item = readItem(raw);
  if (item.state === state || !c.ownStates || !c.states.some((s) => s.id === state)) return {};
  const final = finalState(c);
  const patch: Json = { state };
  if (inProgress(c, state) && !item.started) patch.started = now;
  if (state === final) {
    patch.finished = now;
    if (item.total > 0 && c.fields.includes('progress')) patch.progress = item.total;
  } else if (item.state === final) {
    patch.finished = 0;
  }
  return patch;
}
