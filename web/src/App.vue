<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { clock, duration, isPaused } from './model/tracking';
import { useDatos } from './stores/datos';
import Icono, { type NombreIcono } from './ui/Icono.vue';
import { detalle, enlace, seccion, subdetalle } from './ui/ruta';
import { ahora } from './ui/tiempo';
import Colecciones from './views/Colecciones.vue';
import Evento from './views/Evento.vue';
import Inicio from './views/Inicio.vue';
import Mas from './views/Mas.vue';
import Nota from './views/Nota.vue';
import Nueva from './views/Nueva.vue';
import Notas from './views/Notas.vue';
import Planner from './views/Planner.vue';
import Seguimiento from './views/Seguimiento.vue';
import Sesion from './views/Sesion.vue';

const TABS: { id: string; nombre: string; icono: NombreIcono }[] = [
  { id: 'notas', nombre: 'Notas', icono: 'notas' },
  { id: 'planner', nombre: 'Planner', icono: 'planner' },
  { id: 'seguimiento', nombre: 'Seguimiento', icono: 'seguimiento' },
  { id: 'colecciones', nombre: 'Colecciones', icono: 'colecciones' },
  { id: 'mas', nombre: 'Más', icono: 'mas' },
];
const VIEWS: Record<string, object> = { planner: Planner, seguimiento: Seguimiento, colecciones: Colecciones };

const datos = useDatos();
const hayVersion = ref(false);
const actual = computed(() => (TABS.some((t) => t.id === seccion.value) ? seccion.value : 'notas'));
const creando = computed(
  () => actual.value === 'notas' && detalle.value === 'nueva' && datos.editable,
);
const nota = computed(() =>
  actual.value === 'notas' && detalle.value !== 'nueva' ? detalle.value : '',
);
/// The session form, "nueva" for another one.
const sesion = computed(() =>
  actual.value === 'seguimiento' && datos.seguimientoEditable ? detalle.value : '',
);
/// The event form, "nuevo" for another one on the day that follows.
const evento = computed(() =>
  actual.value === 'planner' && datos.eventosEditable ? detalle.value : '',
);
const enMarcha = computed(() => datos.abiertas[0]);
/// Hours and minutes: the tab has no room for the seconds.
const reloj = computed(() =>
  enMarcha.value ? clock(duration(enMarcha.value, ahora.value)).slice(0, -3) : '',
);

onMounted(() => {
  void datos.preparar();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') datos.refrescar();
    // After whatever the open view saves on this same event.
    else setTimeout(datos.despedir);
  });
  addEventListener('online', () => datos.refrescar());

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    // Only a change of version is worth a notice, not the first install.
    const first = !navigator.serviceWorker.controller;
    let seen = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!first || seen) hayVersion.value = true;
      seen = true;
    });
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }
});
const recargar = () => location.reload();
</script>

<template>
  <Inicio v-if="datos.cargado && !datos.hayDatos" />
  <div v-else-if="datos.cargado" class="app">
    <button v-if="hayVersion" class="version" @click="recargar">
      Hay una versión nueva. Toca para actualizar.
    </button>
    <div class="contenido">
      <Nueva v-if="creando" :area="subdetalle" />
      <Sesion v-if="sesion" :id="sesion" :key="sesion" />
      <Evento v-if="evento" :id="evento" :key="evento" :dia="subdetalle" />
      <Nota v-if="nota" :id="nota" :key="nota" />
      <KeepAlive>
        <Notas v-if="actual === 'notas' && !nota && !creando" />
      </KeepAlive>
      <!-- With v-if alone every section gets the same key, and KeepAlive reuses the first. -->
      <KeepAlive>
        <component :is="VIEWS[actual]" v-if="VIEWS[actual] && !sesion && !evento" :key="actual" />
      </KeepAlive>
      <Mas v-if="actual === 'mas'" :pagina="detalle" />
    </div>
    <nav v-if="!nota && !creando && !sesion && !evento" aria-label="Principal">
      <a
        v-for="t in TABS"
        :key="t.id"
        :href="enlace(t.id)"
        :aria-current="t.id === actual ? 'page' : undefined"
        :aria-label="t.nombre"
      >
        <span><Icono :nombre="t.icono" :lado="22" /></span>
        <small v-if="t.id === 'seguimiento' && enMarcha" class="reloj">
          <i :class="{ pausa: isPaused(enMarcha) }"></i>{{ reloj }}
        </small>
        <small v-else>{{ t.nombre }}</small>
      </a>
    </nav>
  </div>
</template>

<style scoped>
.app {
  height: 100%;
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
}
.contenido {
  flex: 1;
  min-height: 0;
}
.version {
  flex: none;
  padding: calc(env(safe-area-inset-top) + 12px) 16px 12px;
  border: 0;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 14px;
  font-weight: 600;
}
nav {
  flex: none;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  /* The home indicator only needs part of its margin: the labels go closer. */
  padding: 8px 6px max(env(safe-area-inset-bottom) - 12px, 10px);
  border-top: 1px solid var(--line);
}
nav a {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  color: var(--tab);
}
nav a > span {
  width: 56px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 15px;
}
nav small {
  font-size: 12px;
  line-height: 16px;
}
nav a[aria-current] {
  color: var(--fg);
}
nav a[aria-current] > span {
  background: rgba(124, 156, 255, 0.2);
  color: var(--accent);
}
nav a[aria-current] small {
  font-weight: 600;
}
.reloj {
  display: flex;
  align-items: center;
  gap: 5px;
  font-family: var(--mono);
  color: var(--fg);
}
.reloj i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #6f9bff;
}
.reloj i.pausa {
  background: var(--muted);
}
</style>
