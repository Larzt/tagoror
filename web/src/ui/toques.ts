/// Swallows the taps that come right after a page closes: the second half of a double
/// tap would press whatever is now under the finger.
export function ignorarToques(ms = 400, where: EventTarget = window) {
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  where.addEventListener('click', swallow, { capture: true });
  setTimeout(() => where.removeEventListener('click', swallow, { capture: true }), ms);
}
