import type { NewNote } from './edit';

/// The new note while it is being written: whatever way it ends, it is created once
/// at most.
const hasText = (n: NewNote): boolean => !!(n.title.trim() || n.text.trim());
export const isReady = (n: NewNote): boolean =>
  hasText(n) && (n.type !== 'reminder' || n.dueAt > 0);

export function composer(create: (n: NewNote) => void) {
  let done = false;
  return {
    /// Whether it was saved now; a second tap finds it done.
    save(n: NewNote): boolean {
      if (done || !isReady(n)) return false;
      done = true;
      create(n);
      return true;
    },
    cancel() {
      done = true;
    },
    /// Going back is not «Cancelar»: what was typed stays, without a date if it had none.
    leave(n: NewNote) {
      if (done || !hasText(n)) return;
      done = true;
      create(isReady(n) ? n : { ...n, type: 'text' });
    },
  };
}
