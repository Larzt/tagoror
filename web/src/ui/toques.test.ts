import { expect, it, vi } from 'vitest';
import { ignorarToques } from './toques';

it('el segundo toque no llega a lo que queda debajo; los siguientes sí', () => {
  vi.useFakeTimers();
  const page = new EventTarget();
  const pressed = vi.fn();
  ignorarToques(400, page);
  page.addEventListener('click', pressed);
  const tap = () => page.dispatchEvent(new Event('click', { cancelable: true }));
  expect(tap()).toBe(false); // not followed either, if it is a link
  expect(pressed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(400);
  expect(tap()).toBe(true);
  expect(pressed).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});
