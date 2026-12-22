import { onActivated, type Ref } from 'vue';

/// A tab taken off the page forgets how far it was scrolled: this puts it back.
export function recordarDesplazamiento(el: Ref<HTMLElement | null>) {
  let top = 0;
  onActivated(() => {
    if (el.value) el.value.scrollTop = top;
  });
  return () => (top = el.value?.scrollTop ?? 0);
}
