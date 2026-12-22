/// Tolerant readers for the synced JSON. The raw objects are never rewritten:
/// each view reads through these, so a field this version does not know stays
/// where it was.

export type Json = Record<string, unknown>;

export function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
export const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
export const bool = (v: unknown): boolean => v === true;
export const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
export const objects = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
export const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v));

/// A bare file name: nothing from a synced file reaches outside images/.
export const fileName = (v: unknown): string => {
  const name = str(v);
  return /[/\\]/.test(name) || name.startsWith('.') ? '' : name;
};

/// Accents and case ignored: nobody types them in a phone's search box.
export const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const contains = (query: string, ...texts: string[]): boolean => {
  const q = fold(query.trim());
  return !q || texts.some((t) => fold(t).includes(q));
};
