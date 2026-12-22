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
export const enlace = (...to: string[]) => '#/' + to.map(encodeURIComponent).join('/');
