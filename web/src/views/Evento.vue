<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { addDays, shortDate, validDay } from '../model/dates';
import {
  ALERTS,
  breaksSkips,
  categoriesFor,
  type Draft,
  draftOf,
  draftPatch,
  emptyDraft,
  type Field,
  isCalendar,
  problemOf,
  REPEATS,
  spanOf,
} from '../model/eventform';
import { useDatos } from '../stores/datos';
import { dia as diaPlanner } from '../ui/dia';
import { enlace, ir } from '../ui/ruta';
import { hoy } from '../ui/tiempo';
import { ignorarToques } from '../ui/toques';

/// Creating an event or a task, or changing one. A plain page and not a sheet: see
/// Nueva.vue.
const props = defineProps<{ id: string; dia: string }>();
const datos = useDatos();
const nuevo = props.id === 'nuevo';
const evento = datos.eventos.find((e) => e.id === props.id);
const base = !nuevo && evento && !datos.bloqueo(evento) ? datos.eventoBruto(props.id) : undefined;
const falta = !nuevo && !base;
const draft = ref<Draft>(
  base
    ? draftOf(base)
    : emptyDraft(validDay(props.dia) || hoy.value, hoy.value, new Date().getHours()),
);
const enlazado = !!evento?.googleId;
const eraSerie = !!evento?.repeat;
const confirmando = ref(false);
const error = ref('');
const aviso = ref<HTMLElement | null>(null);
async function preguntar() {
  confirmando.value = true;
  await nextTick();
  aviso.value?.scrollIntoView({ block: 'end' });
}

const categorias = computed(() => categoriesFor(datos.categorias, datos.escribibles, evento));
const propias = computed(() => categorias.value.filter((c) => !isCalendar(c.id)));
const calendarios = computed(() => categorias.value.filter((c) => isCalendar(c.id)));
const avisos = computed(() =>
  ALERTS.some(([min]) => min === draft.value.alert)
    ? ALERTS
    : [...ALERTS, [draft.value.alert, `${draft.value.alert} min antes`] as [number, string]],
);
const problema = computed(() => problemOf(draft.value, base));
const falla = (field: Field) => problema.value?.field === field;
/// The day a timed one that lasts beyond its first day ends.
const termina = computed(() => {
  const span = draft.value.allDay ? 0 : spanOf(base);
  return span && validDay(draft.value.date) ? shortDate(addDays(draft.value.date, span), hoy.value) : '';
});
const sinDias = computed(() => !!base && breaksSkips(base, draft.value));

function salir() {
  ignorarToques();
  ir(enlace('planner'));
}
let saved = false;
function guardar() {
  if (problema.value || falta || saved) return;
  if (!base) datos.crearEvento(draft.value);
  else if (!datos.cambiarEvento(props.id, () => draftPatch(base, draft.value), base)) {
    error.value = 'Este evento se ha borrado en otro equipo mientras lo editabas.';
    return;
  }
  saved = true;
  if (!evento || evento.date !== draft.value.date) diaPlanner.value = draft.value.date;
  salir();
}
function borrar() {
  datos.borrarEvento(props.id);
  salir();
}
</script>

<template>
  <form class="vista" @submit.prevent="guardar">
    <header>
      <button type="button" class="cancelar" @click="ir(enlace('planner'))">Cancelar</button>
      <strong>{{ nuevo ? (draft.task ? 'Nueva tarea' : 'Nuevo evento') : 'Editar' }}</strong>
      <button class="guardar" :disabled="!!problema || falta">Guardar</button>
    </header>
    <main v-if="falta"><p class="vacio">Este evento ya no está, o no se puede cambiar aquí.</p></main>
    <main v-else>
      <p v-if="error" class="error">{{ error }}</p>
      <p v-if="eraSerie" class="nota aviso">
        Se repite: lo que cambies vale para toda la serie, también para los días pasados.
      </p>
      <div class="tipo" role="radiogroup" aria-label="Tipo">
        <button
          type="button"
          role="radio"
          :aria-checked="!draft.task"
          @click="draft.task = false"
        >
          Evento
        </button>
        <button type="button" role="radio" :aria-checked="draft.task" @click="draft.task = true">
          Tarea
        </button>
      </div>
      <label>
        Título
        <input v-model="draft.title" autocomplete="off" enterkeyhint="done" />
      </label>
      <label class="linea">
        Todo el día
        <input v-model="draft.allDay" type="checkbox" />
      </label>
      <label>
        Fecha
        <input v-model="draft.date" type="date" />
      </label>
      <label v-if="draft.allDay">
        Último día, si dura varios
        <input v-model="draft.lastDay" type="date" />
      </label>
      <div v-else class="par">
        <label>
          Inicio
          <input v-model="draft.start" type="time" />
        </label>
        <label>
          Fin {{ termina && `(${termina})` }}
          <input v-model="draft.end" type="time" />
        </label>
      </div>
      <p v-if="problema && !falla('until')" class="nota aviso">{{ problema.text }}</p>
      <label>
        Repetición
        <select v-model.number="draft.repeat">
          <option v-for="(name, i) in REPEATS" :key="i" :value="i">{{ name }}</option>
        </select>
      </label>
      <label v-if="draft.repeat">
        Hasta, vacío si no acaba
        <input v-model="draft.until" type="date" />
      </label>
      <p v-if="problema && falla('until')" class="nota aviso">{{ problema.text }}</p>
      <p v-if="sinDias" class="nota aviso">
        Esta serie tiene días anulados. Al cambiar el día, esas anulaciones ya no coincidirán.
      </p>
      <label>
        Categoría
        <select v-model="draft.category">
          <option v-for="c in propias" :key="c.id" :value="c.id">{{ c.name }}</option>
          <optgroup v-if="calendarios.length" label="Google Calendar">
            <option v-for="c in calendarios" :key="c.id" :value="c.id">{{ c.name }}</option>
          </optgroup>
        </select>
      </label>
      <label>
        Aviso en el ordenador
        <select v-model.number="draft.alert">
          <option v-for="[min, name] in avisos" :key="min" :value="min">{{ name }}</option>
        </select>
      </label>
      <label>
        Descripción
        <textarea v-model="draft.description" rows="3"></textarea>
      </label>
      <p class="nota">
        {{
          enlazado
            ? 'Está en Google Calendar: allí cambia cuando sincronice el ordenador.'
            : 'Llega a Google Calendar cuando sincronice el ordenador, si allí está activado.'
        }}
      </p>

      <template v-if="base">
        <button
          v-if="!confirmando"
          type="button"
          class="secundario peligro"
          @click="preguntar"
        >
          {{ eraSerie ? 'Borrar la serie' : 'Borrar' }}
        </button>
        <section v-else ref="aviso" class="tarjeta">
          <p class="texto">
            {{ eraSerie ? 'Se borrará toda la serie, también los días pasados.' : 'Se borrará también en el ordenador.' }}
            {{ enlazado ? 'Y se borrará en Google Calendar cuando sincronice el ordenador.' : '' }}
          </p>
          <div class="botones">
            <button type="button" class="secundario" @click="confirmando = false">Conservar</button>
            <button type="button" class="secundario peligro" @click="borrar">Borrar</button>
          </div>
        </section>
      </template>
    </main>
  </form>
</template>

<style scoped>
form {
  margin: 0;
}
header {
  justify-content: space-between;
}
header button {
  height: 44px;
  border: 0;
  background: none;
  font-size: 16px;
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
main {
  padding-bottom: calc(env(safe-area-inset-bottom) + 24px) !important;
}
label,
legend {
  display: block;
  padding: 0;
  font-size: 14px;
  line-height: 22px;
  color: var(--soft);
}
/* 16px at least: with less, iOS zooms in when typing. */
input,
select,
textarea {
  display: block;
  width: 100%;
  min-width: 0;
  height: 48px;
  margin-top: 4px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--card);
  color: var(--fg);
  font-size: 16px;
  text-align: left;
  -webkit-appearance: none;
  appearance: none;
}
input:disabled {
  color: var(--muted);
}
textarea {
  height: auto;
  padding: 11px 12px;
  line-height: 24px;
  resize: vertical;
}
.linea {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  font-size: 16px;
  color: var(--fg);
}
.linea input {
  width: 24px;
  height: 24px;
  margin: 0;
  padding: 0;
  -webkit-appearance: auto;
  appearance: auto;
  accent-color: var(--accent);
}
option {
  color: #000;
}
.par {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.tipo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.tipo button {
  height: 44px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: none;
  color: var(--soft);
  font-size: 16px;
}
.tipo button[aria-checked='true'] {
  border-color: var(--accent);
  color: var(--fg);
}
.nota {
  margin: 0;
  font-size: 14px;
  line-height: 21px;
  color: var(--soft);
}
.aviso {
  color: var(--amber);
}
.peligro {
  color: var(--alert);
}
.botones {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
</style>
