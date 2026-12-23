<script setup lang="ts">
import { computed, ref } from 'vue';
import { dayOf, shortDate, timeLabel } from '../model/dates';
import {
  type Draft,
  draftOf,
  draftPatch,
  emptyDraft,
  isValid,
  lasts,
  overlap,
  rateFor,
  span,
  withDuration,
  withTimes,
} from '../model/session';
import { hm, money, rateLabel, words } from '../model/tracking';
import { useDatos } from '../stores/datos';
import { enlace, ir } from '../ui/ruta';
import { ahora, hoy } from '../ui/tiempo';
import { ignorarToques } from '../ui/toques';

/// Adding a forgotten session, or changing one. A plain page and not a sheet: see
/// Nueva.vue.
const props = defineProps<{ id: string }>();
const datos = useDatos();
const base = props.id === 'nueva' ? undefined : datos.sesionBruta(props.id);
const falta = props.id !== 'nueva' && !base;
const draft = ref<Draft>(base ? draftOf(base) : emptyDraft(datos.sesiones, Date.now()));
const corre = !draft.value.end;
const confirmando = ref(false);
const error = ref('');

const dia = ref(dayOf(draft.value.start));
const desde = ref(timeLabel(draft.value.start));
const hasta = ref(corre ? '' : timeLabel(draft.value.end));
const horas = ref('');
const minutos = ref('');
/// Whether the fields say a time: while they do not, the draft is the previous one.
const legible = ref(true);
ponerDuracion();

function ponerDuracion() {
  const all = Math.max(0, Math.floor(lasts(draft.value, ahora.value) / 60_000));
  horas.value = String(Math.floor(all / 60));
  minutos.value = String(all % 60);
}
function cambiarHoras() {
  const next = withTimes(draft.value, dia.value, desde.value, hasta.value);
  legible.value = !!next;
  if (!next) return;
  draft.value = next;
  ponerDuracion();
}
function cambiarDuracion() {
  const ms = (Number(horas.value || 0) * 60 + Number(minutos.value || 0)) * 60_000;
  legible.value = Number.isInteger(ms) && ms > 0;
  if (!legible.value) return;
  draft.value = withDuration(draft.value, ms);
  hasta.value = timeLabel(draft.value.end);
}

const proyecto = computed(() => datos.proyectos.find((p) => p.id === draft.value.project));
const elegibles = computed(() =>
  datos.proyectos.filter((p) => !p.archived || p.id === String(base?.project)),
);
const listo = computed(
  () => datos.seguimientoEditable && legible.value && isValid(draft.value, ahora.value),
);
const dura = computed(() => lasts(draft.value, ahora.value));
const tarifa = computed(() => rateFor(proyecto.value, base));
const solape = computed(() =>
  legible.value ? overlap(draft.value, props.id, datos.sesiones, ahora.value) : null,
);
const otroDia = computed(() =>
  draft.value.end && dayOf(draft.value.end) !== dayOf(draft.value.start)
    ? shortDate(dayOf(draft.value.end), hoy.value)
    : '',
);

function salir() {
  ignorarToques();
  ir(enlace('seguimiento'));
}
let saved = false;
function guardar() {
  if (!listo.value || saved) return;
  if (!base) datos.crearSesion({ ...draft.value, task: draft.value.task.trim() });
  else if (!datos.cambiarSesion(props.id, () => draftPatch(base, draft.value, proyecto.value), base)) {
    error.value = 'Esta sesión se ha borrado en otro equipo mientras la editabas.';
    return;
  }
  saved = true;
  salir();
}
function borrar() {
  datos.borrarSesion(props.id);
  salir();
}
</script>

<template>
  <form class="vista" @submit.prevent="guardar">
    <header>
      <button type="button" class="cancelar" @click="ir(enlace('seguimiento'))">Cancelar</button>
      <strong>{{ base ? 'Editar sesión' : 'Añadir sesión' }}</strong>
      <button class="guardar" :disabled="!listo || falta">Guardar</button>
    </header>
    <main v-if="falta"><p class="vacio">Esta sesión ya no está.</p></main>
    <main v-else>
      <p v-if="error" class="error">{{ error }}</p>
      <label>
        Tarea
        <input
          v-model="draft.task"
          placeholder="¿En qué trabajaste?"
          autocomplete="off"
          enterkeyhint="done"
        />
      </label>
      <label>
        Proyecto
        <select v-model="draft.project">
          <option value="">Sin proyecto</option>
          <option v-for="p in elegibles" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
      </label>
      <label>
        Fecha
        <input v-model="dia" type="date" @input="cambiarHoras" />
      </label>
      <div class="par">
        <label>
          Inicio
          <input v-model="desde" type="time" @input="cambiarHoras" />
        </label>
        <label v-if="corre">
          Fin
          <input value="en marcha" disabled />
        </label>
        <label v-else>
          Fin {{ otroDia && `(${otroDia})` }}
          <input v-model="hasta" type="time" @input="cambiarHoras" />
        </label>
      </div>
      <fieldset v-if="!corre">
        <legend>Duración</legend>
        <input v-model="horas" inputmode="numeric" aria-label="Horas" @input="cambiarDuracion" />
        <span>h</span>
        <input v-model="minutos" inputmode="numeric" aria-label="Minutos" @input="cambiarDuracion" />
        <span>min</span>
      </fieldset>
      <p v-if="draft.paused >= 60_000" class="nota">
        {{ words(draft.paused) }} de pausas, que no cuentan en la duración.
      </p>
      <p v-if="legible && !corre && dura <= 0" class="nota aviso">
        Las pausas duran más que la sesión: revisa las horas.
      </p>
      <p v-if="corre && draft.start >= ahora" class="nota aviso">El inicio tiene que haber pasado ya.</p>
      <p v-if="solape" class="nota aviso">
        Se solapa {{ words(solape.ms) }} con «{{ solape.with.task }}» ({{ span(solape.with) }}). Se
        guardará igualmente.
      </p>
      <p v-if="legible && dura > 0 && tarifa >= 0" class="nota importe">
        {{ hm(dura) }} h × {{ rateLabel(tarifa) }} = {{ money((dura / 3_600_000) * tarifa) }}
      </p>

      <template v-if="base">
        <button
          v-if="!confirmando"
          type="button"
          class="secundario peligro"
          @click="confirmando = true"
        >
          Borrar sesión
        </button>
        <section v-else class="tarjeta">
          <p class="texto">Se borrará también en el ordenador.</p>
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
select {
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
option {
  color: #000;
}
.par {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
fieldset {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
}
fieldset input {
  width: 72px;
}
fieldset span {
  margin-right: 8px;
  color: var(--soft);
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
.importe {
  font-family: var(--mono);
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
