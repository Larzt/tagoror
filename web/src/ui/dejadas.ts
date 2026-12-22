import { ref } from 'vue';

/// Sessions left running on purpose while another one does, so as not to ask again on
/// this phone. Only their ids.
const KEY = 'dejadas';

const read = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
};
export const dejadas = ref(read());

export function dejar(id: string, yes: boolean) {
  dejadas.value = [...dejadas.value.filter((d) => d !== id), ...(yes ? [id] : [])].slice(-20);
  try {
    localStorage.setItem(KEY, JSON.stringify(dejadas.value));
  } catch {
    // Without storage it asks again the next time.
  }
}
export function olvidarDejadas() {
  dejadas.value = [];
  try {
    localStorage.removeItem(KEY);
  } catch {
    // There was nothing kept.
  }
}
