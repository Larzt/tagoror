<script setup lang="ts">
import { computed } from 'vue';
import { relativeDay, dayOf, timeLabel } from '../model/dates';
import { useDatos } from '../stores/datos';
import { enlace } from './ruta';
import { hoy } from './tiempo';

/// The dot at the top: green, what is shown is what Drive has; amber, it is the
/// copy on this phone. `breve` leaves the time out, where the title needs the room.
defineProps<{ breve?: boolean }>();
const datos = useDatos();
const cuando = computed(() => {
  if (!datos.leidoEn) return 'sin leer';
  const day = dayOf(datos.leidoEn);
  return day === hoy.value ? timeLabel(datos.leidoEn) : relativeDay(day, hoy.value).toLowerCase();
});
const bien = computed(() => datos.conectado && !datos.error && !datos.avisos.length && !datos.pendientes);
const texto = computed(() => {
  if (datos.estado === 'leyendo') return datos.pendientes ? 'subiendo…' : 'leyendo…';
  return datos.pendientes ? `${datos.pendientes} sin subir` : cuando.value;
});
</script>

<template>
  <a
    :href="enlace('mas', 'sincronizacion')"
    :aria-label="`${bien ? 'Al día con Drive' : 'Copia guardada en el móvil'}, ${texto}`"
  >
    <span :class="{ bien }"></span>{{ breve && !datos.pendientes ? '' : texto }}
  </a>
</template>

<style scoped>
a {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 8px;
  color: var(--muted);
  font: 400 12px var(--mono);
}
span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--amber);
}
span.bien {
  background: var(--green);
}
</style>
