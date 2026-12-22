import { computed, ref } from 'vue';
import { dayOf } from '../model/dates';

/// One clock for the whole app. `hoy` only changes at midnight, so what depends
/// on the day is not redone every second.
export const ahora = ref(Date.now());
export const hoy = computed(() => dayOf(ahora.value));

const tick = () => {
  if (document.visibilityState === 'visible') ahora.value = Date.now();
};
setInterval(tick, 1000);
document.addEventListener('visibilitychange', tick);
