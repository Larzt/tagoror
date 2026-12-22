import { type Json, num, objects, str } from './json';

/// See include/core/timer.hpp.

const RUNNING = 1;
const PAUSED = 2;
const DONE = 3;

export interface Timer {
  id: string;
  name: string;
  total: number;
  state: number;
  left: number;
  endsAt: number;
}

export const readTimers = (root: Json): Timer[] =>
  objects(root.timers).map((o) => ({
    id: str(o.id),
    name: str(o.name).trim() || 'Temporizador',
    total: num(o.total),
    state: num(o.state),
    left: num(o.left, num(o.total)),
    endsAt: num(o.endsAt),
  }));

export const remaining = (t: Timer, now: number): number =>
  t.state === RUNNING ? Math.max(0, t.endsAt - now) : t.state === DONE ? 0 : t.left;

export const isRunning = (t: Timer, now: number): boolean => t.state === RUNNING && t.endsAt > now;

export const timerState = (t: Timer, now: number): string => {
  if (t.state === RUNNING) return isRunning(t, now) ? 'en marcha' : 'terminado';
  return t.state === PAUSED ? 'en pausa' : t.state === DONE ? 'terminado' : 'parado';
};

/// "4:00", "1:02:05". Rounded up, so it reaches zero when it ends.
export function countdown(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
