<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { composer, isReady } from '../model/composer';
import { addDays, dayOf, timeLabel } from '../model/dates';
import { fromLocalTime, localTime, type NewNote } from '../model/edit';
import { useDatos } from '../stores/datos';
import { enlace, ir } from '../ui/ruta';
import { ignorarToques } from '../ui/toques';

const props = defineProps<{ area: string }>();
const TYPES: { id: NewNote['type']; nombre: string; pista: string }[] = [
  { id: 'text', nombre: 'Texto', pista: 'Escribe aquí' },
  { id: 'check', nombre: 'Lista', pista: 'Un elemento por línea' },
  { id: 'reminder', nombre: 'Aviso', pista: 'Detalles, si hacen falta' },
  { id: 'markdown', nombre: 'Markdown', pista: 'Escribe aquí en Markdown' },
];
const datos = useDatos();
const campo = ref<HTMLInputElement | null>(null);
const contenido = ref<HTMLTextAreaElement | null>(null);
const tipo = ref(TYPES[0]!);
const titulo = ref('');
const cuerpo = ref('');
const area = ref(datos.areas.find((a) => a.id === props.area)?.id ?? datos.areas[0]!.id);
const cuando = ref('');
const otra = ref(false);

const opened = Date.now();
const today = dayOf(opened);
const atajos = [
  { nombre: 'En 1 h', valor: localTime(opened + 3_600_000) },
  { nombre: 'Hoy 18:00', valor: `${today}T18:00` },
  { nombre: 'Mañana 9:00', valor: `${addDays(today, 1)}T09:00` },
].filter((a) => a.valor > `${today}T${timeLabel(opened)}`);
const nota = computed<NewNote>(() => ({
  type: tipo.value.id,
  title: titulo.value,
  text: cuerpo.value,
  area: area.value,
  dueAt: fromLocalTime(cuando.value),
}));
const listo = computed(() => isReady(nota.value));

const redaccion = composer(datos.crearNota);
function guardar() {
  if (!redaccion.save(nota.value)) return;
  ignorarToques();
  ir(enlace('notas'));
}
function cancelar() {
  redaccion.cancel();
  ir(enlace('notas'));
}
/// A plain page, not a <dialog>: iOS moves a dialog when the keyboard opens and
/// draws the cursor where the field used to be.
onMounted(() => {
  campo.value?.focus();
  visualViewport?.addEventListener('resize', medir);
});
/// The page ends where the keyboard starts, so a long text scrolls inside its field
/// and never goes under it. Only the bottom moves: the fields stay where they are.
const alto = ref('');
function medir() {
  const v = visualViewport!;
  alto.value = innerHeight - v.height > 100 && v.offsetTop < 1 ? `${v.height}px` : '';
}
onBeforeUnmount(() => {
  visualViewport?.removeEventListener('resize', medir);
  redaccion.leave(nota.value);
});
</script>

<template>
  <form class="vista" :class="{ teclado: alto }" :style="{ height: alto }" @submit.prevent="guardar">
    <header>
      <button type="button" class="cancelar" @click="cancelar">Cancelar</button>
      <select v-if="datos.areas.length > 1" v-model="area" aria-label="Área">
        <option v-for="a in datos.areas" :key="a.id" :value="a.id">{{ a.name }}</option>
      </select>
      <button class="guardar" :disabled="!listo">Guardar</button>
    </header>
    <div class="pestanas" role="group" aria-label="Tipo de nota">
      <button
        v-for="t in TYPES"
        :key="t.id"
        type="button"
        :aria-pressed="t.id === tipo.id"
        @click="tipo = t"
      >
        {{ t.nombre }}
      </button>
    </div>
    <main>
      <input
        id="nueva"
        ref="campo"
        v-model="titulo"
        aria-label="Título"
        placeholder="Título"
        autocomplete="off"
        enterkeyhint="next"
        @keydown.enter.prevent="contenido?.focus()"
      />
      <div v-if="tipo.id === 'reminder'" class="fechas">
        <button
          v-for="a in atajos"
          :key="a.nombre"
          type="button"
          :aria-pressed="!otra && cuando === a.valor"
          @click="((cuando = a.valor), (otra = false))"
        >
          {{ a.nombre }}
        </button>
        <button type="button" :aria-pressed="otra" @click="otra = true">Otra…</button>
        <input v-if="otra" v-model="cuando" type="datetime-local" aria-label="Fecha y hora" />
      </div>
      <textarea
        id="cuerpo"
        ref="contenido"
        v-model="cuerpo"
        aria-label="Contenido"
        :placeholder="tipo.pista"
        :class="{ mono: tipo.id === 'markdown' }"
      ></textarea>
    </main>
  </form>
</template>

<style scoped>
form {
  margin: 0;
}
header {
  display: flex;
  justify-content: space-between;
}
header button,
header select {
  height: 44px;
  border: 0;
  background: none;
  font-size: 16px;
}
header select {
  min-width: 0;
  font-weight: 600;
  text-align: center;
}
.cancelar {
  padding: 0 8px 0 4px;
  color: var(--soft);
}
.guardar {
  padding: 0 16px;
  border-radius: 11px;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
option {
  color: #000;
}
main {
  padding: 4px 20px calc(env(safe-area-inset-bottom) + 12px) !important;
}
.teclado main {
  padding-bottom: 8px !important;
}
#nueva,
#cuerpo {
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 0;
  outline: 0;
  background: none;
  color: var(--fg);
}
#nueva {
  min-height: 44px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--hair);
  font-size: 20px;
  font-weight: 600;
}
#cuerpo {
  flex: 1 0 96px;
  resize: none;
  font: 400 17px/25px 'IBM Plex Sans', sans-serif;
}
#cuerpo.mono {
  font-family: var(--mono);
  font-size: 16px;
}
.fechas {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.fechas :is(button, input) {
  height: 44px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 11px;
  background: none;
  font-size: 14px;
}
.fechas input {
  flex: 1 0 100%;
  font-size: 16px;
}
.fechas button[aria-pressed='true'] {
  border-color: rgba(242, 183, 87, 0.5);
  background: rgba(242, 183, 87, 0.13);
  color: var(--amber);
}
</style>
