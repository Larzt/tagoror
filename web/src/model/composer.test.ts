import { describe, expect, it, vi } from 'vitest';
import { composer } from './composer';
import type { NewNote } from './edit';

const note = (text: string, extra: Partial<NewNote> = {}): NewNote => ({
  type: 'text', title: '', text, area: 'default', dueAt: 0, ...extra,
});

describe('nota nueva', () => {
  it('tocar dos veces «Guardar» la crea una sola vez, también al salir después', () => {
    const create = vi.fn();
    const c = composer(create);
    expect([c.save(note('a')), c.save(note('a'))]).toEqual([true, false]);
    c.leave(note('a'));
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('volver atrás vacía o con espacios no crea nada', () => {
    const create = vi.fn();
    for (const type of ['text', 'check', 'reminder', 'markdown'] as const)
      for (const text of ['', '   ', ' \n \n\t']) composer(create).leave(note(text, { type, title: text, dueAt: 5 }));
    expect(create).not.toHaveBeenCalled();
  });
  it('volver atrás con texto la guarda; un aviso sin fecha, como texto', () => {
    const create = vi.fn();
    composer(create).leave(note('a', { type: 'reminder' }));
    composer(create).leave(note('b', { type: 'reminder', dueAt: 5 }));
    expect(create.mock.calls.map(([n]) => n.type)).toEqual(['text', 'reminder']);
  });
  it('cancelar descarta, y sin fecha un aviso no se guarda', () => {
    const create = vi.fn();
    const c = composer(create);
    expect(c.save(note('a', { type: 'reminder' }))).toBe(false);
    c.cancel();
    c.leave(note('a'));
    expect(create).not.toHaveBeenCalled();
  });
});
