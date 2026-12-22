<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { addDays, dayOf, timeLabel } from '../model/dates';
import { fromLocalTime, localTime, type NewNote } from '../model/edit';
import { useDatos } from '../stores/datos';
import Icono, { type NombreIcono } from '../ui/Icono.vue';

const props = defineProps<{ area: string }>();
const emit = defineEmits<{ cerrar: [] }>();
const TYPES: { id: NewNote['type']; nombre: string; rotulo: string; icono: NombreIcono; pista: string }[] = [
  { id: 'text', nombre: 'Texto', rotulo: 'NOTA DE TEXTO', icono: 'texto', pista: 'Apúntalo antes de que se te olvide' },
  { id: 'check', nombre: 'Lista', rotulo: 'LISTA', icono: 'hecha', pista: 'Título, y debajo un elemento por línea' },
  { id: 'reminder', nombre: 'Aviso', rotulo: 'RECORDATORIO', icono: 'reloj', pista: '¿Qué hay que recordar?' },
  { id: 'markdown', nombre: 'Markdown', rotulo: 'MARKDOWN', icono: 'markdown', pista: 'Título, y debajo el texto' },
];
const datos = useDatos();
const dialog = ref<HTMLDialogElement | null>(null);
const tipo = ref(TYPES[0]!);
const texto = ref('');
const area = ref(props.area);
const cuando = ref('');
const otra = ref(false);

const opened = Date.now();
const today = dayOf(opened);
const atajos = [
  { nombre: 'En 1 h', valor: localTime(opened + 3_600_000) },
  { nombre: 'Hoy 18:00', valor: `${today}T18:00` },
  { nombre: 'Mañana 9:00', valor: `${addDays(today, 1)}T09:00` },
].filter((a) => a.valor > `${today}T${timeLabel(opened)}`);
const listo = computed(
  () => !!texto.value.trim() && (tipo.value.id !== 'reminder' || fromLocalTime(cuando.value) > 0),
);

function guardar() {
  if (!listo.value) return;
  datos.crearNota({
    type: tipo.value.id,
    text: texto.value,
    area: area.value,
    dueAt: fromLocalTime(cuando.value),
  });
  dialog.value?.close();
}
/// A tap outside must not lose what is written.
const fuera = () => texto.value.trim() || dialog.value?.close();

/// iOS draws the keyboard over the page: the sheet goes on top of it.
const teclado = ref(0);
const medir = () => {
  const v = visualViewport;
  teclado.value = v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0;
};
onMounted(() => {
  dialog.value?.showModal();
  visualViewport?.addEventListener('resize', medir);
  visualViewport?.addEventListener('scroll', medir);
});
onBeforeUnmount(() => {
  visualViewport?.removeEventListener('resize', medir);
  visualViewport?.removeEventListener('scroll', medir);
});
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      aria-label="Nueva nota"
      :style="{ marginBottom: `${teclado}px` }"
      @close="emit('cerrar')"
      @click.self="fuera"
    >
      <form :class="{ teclado }" @submit.prevent="guardar">
        <header>
          <button type="button" class="cancelar" @click="dialog?.close()">Cancelar</button>
          <select v-if="datos.areas.length > 1" v-model="area" aria-label="Área">
            <option v-for="a in datos.areas" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
          <button class="guardar" :disabled="!listo">Guardar</button>
        </header>
        <label for="nueva" class="rotulo">{{ tipo.rotulo }}</label>
        <textarea id="nueva" v-model="texto" rows="4" autofocus :placeholder="tipo.pista"></textarea>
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
        <div class="tipos">
          <button
            v-for="t in TYPES"
            :key="t.id"
            type="button"
            :aria-pressed="t.id === tipo.id"
            @click="tipo = t"
          >
            <Icono :nombre="t.icono" :lado="22" />{{ t.nombre }}
          </button>
        </div>
      </form>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog {
  width: 100%;
  max-width: 560px;
  max-height: 85dvh;
  margin: auto auto 0;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.13);
  border-bottom: 0;
  border-radius: 22px 22px 0 0;
  background: #1c1f26;
  color: var(--fg);
  overflow-y: auto;
}
dialog::backdrop {
  background: rgba(0, 0, 0, 0.55);
}
form {
  padding: 10px 16px calc(env(safe-area-inset-bottom) + 14px);
}
form.teclado {
  padding-bottom: 12px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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
textarea {
  display: block;
  width: 100%;
  margin-top: 6px;
  padding: 0 4px;
  border: 0;
  outline: 0;
  resize: none;
  background: none;
  color: var(--fg);
  font: 400 19px/27px 'IBM Plex Sans', sans-serif;
}
.fechas {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 8px;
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
.tipos {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 7px;
  margin-top: 14px;
}
.tipos button {
  height: 62px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  background: none;
  color: var(--text);
  font-size: 12px;
}
.tipos button[aria-pressed='true'] {
  border-color: rgba(124, 156, 255, 0.55);
  background: rgba(124, 156, 255, 0.18);
  color: #a3b9ff;
}
</style>
