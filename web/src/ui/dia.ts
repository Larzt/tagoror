import { ref } from 'vue';
import type { Day } from '../model/dates';
import { hoy } from './tiempo';

/// The day the planner shows. Saving an event on another date goes there.
export const dia = ref<Day>(hoy.value);
