import { computed, ref } from 'vue';

/// Addresses after the #: "#/notas/ID" is ['notas', 'ID'].
const read = () =>
  location.hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });

const partes = ref(read());
addEventListener('hashchange', () => (partes.value = read()));

export const seccion = computed(() => partes.value[0] ?? 'notas');
export const detalle = computed(() => partes.value[1] ?? '');
/// Goes there at once, without waiting for the event: iOS only opens the keyboard for
/// a field focused within the tap itself.
export function ir(address: string) {
  location.hash = address;
  partes.value = read();
}
export const subdetalle = computed(() => partes.value[2] ?? '');
export const enlace = (...to: string[]) => '#/' + to.map(encodeURIComponent).join('/');
