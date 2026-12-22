<script setup lang="ts">
import { computed, ref } from 'vue';
import { addDays, dayOf, logTitle, shortDate, timeLabel, weekStart } from '../model/dates';
import {
  byDay,
  clock,
  duration,
  hm,
  isOpen,
  isPaused,
  money,
  projectOf,
  rateLabel,
  type Session,
  total,
  totals,
  words,
} from '../model/tracking';
import { fromLocalTime, localTime } from '../model/edit';
import { closedLength, forgottenEnd, lastProject, recentTasks, span } from '../model/session';
import { useDatos } from '../stores/datos';
import { recordarDesplazamiento } from '../ui/desplazamiento';
import { dejadas, dejar } from '../ui/dejadas';
import AvisoSesion from '../ui/AvisoSesion.vue';
import Estado from '../ui/Estado.vue';
import Icono from '../ui/Icono.vue';
import { enlace } from '../ui/ruta';
import { ahora, hoy } from '../ui/tiempo';
import { ignorarToques } from '../ui/toques';

const PAGE = 14;
const HOUR = 3_600_000;
const datos = useDatos();
const pestana = ref<'registro' | 'resumen' | 'proyectos'>('registro');
const visibles = ref(PAGE);
const lunes = ref(weekStart(hoy.value));
const lista = ref<HTMLElement | null>(null);
const alDesplazar = recordarDesplazamiento(lista);

const dias = computed(() => byDay(datos.sesiones));
const deHoy = computed(() => dias.value.find((d) => d.day === hoy.value)?.sessions ?? []);
const proyecto = (s: Session) => projectOf(datos.proyectos, s.project);

/// As on the desktop, the one that started last. Any other was forgotten elsewhere.
const actual = computed(() => datos.abiertas[0]);
/// The end typed for each; without one, the proposal.
const finales = ref<Record<string, string>>({});
const olvidadas = computed(() =>
  datos.abiertas.slice(1).map((s) => {
    const proposal = forgottenEnd(s, actual.value!);
    const typed = finales.value[s.id];
    const end = typed === undefined ? proposal : fromLocalTime(typed);
    const day = dayOf(end);
    const at = `${day === hoy.value ? '' : `el ${shortDate(day, hoy.value)} `}a las ${timeLabel(end)}`;
    const field = typed ?? localTime(proposal);
    const ms = closedLength(s, end, ahora.value);
    return { s, end, at, field, ms, proposal, ask: datos.seguimientoEditable && !dejadas.value.includes(s.id) };
  }),
);

const tarea = ref('');
/// null: not chosen, so the one the task had last time.
const elegido = ref<string | null>(null);
const suProyecto = computed(
  () => elegido.value ?? lastProject(datos.sesiones, datos.proyectos, tarea.value.trim()),
);
const recientes = computed(() => (datos.seguimientoEditable ? recentTasks(datos.sesiones) : []));
/// What is under the finger changes with each of these: the second half of a double tap
/// would start or stop something else.
function iniciar(task: string, project: string) {
  if (!task) return;
  ignorarToques();
  datos.iniciarSesion(task, project);
  tarea.value = '';
  elegido.value = null;
  (document.activeElement as HTMLElement | null)?.blur();
}
function detener(id: string) {
  ignorarToques();
  datos.detenerSesion(id);
}
function cerrar(id: string, end: number) {
  ignorarToques();
  datos.cerrarSesion(id, end);
}

/// Today's stretches on a line from 8 to 20, wider if the day was.
const linea = computed(() => {
  const midnight = new Date(ahora.value).setHours(0, 0, 0, 0);
  const list = deHoy.value.map((s) => ({
    id: s.id,
    color: proyecto(s).color,
    from: (s.start - midnight) / HOUR,
    to: Math.min(24, ((isOpen(s) ? ahora.value : s.end) - midnight) / HOUR),
  }));
  const from = Math.floor(Math.min(8, ...list.map((s) => s.from)));
  const to = Math.ceil(Math.max(20, ...list.map((s) => s.to)));
  const pct = (h: number) => (100 * (h - from)) / (to - from);
  return {
    marcas: Array.from({ length: 5 }, (_, i) => Math.round(from + ((to - from) * i) / 4)),
    tramos: list.map((s) => ({ ...s, left: pct(s.from), width: Math.max(0.6, pct(s.to) - pct(s.from)) })),
  };
});

const domingo = computed(() => addDays(lunes.value, 6));
const semana = computed(() =>
  totals(datos.sesiones, datos.proyectos, lunes.value, domingo.value, ahora.value),
);
const semanaMs = computed(() => semana.value.reduce((sum, t) => sum + t.ms, 0));
const semanaImporte = computed(() => semana.value.reduce((sum, t) => sum + t.amount, 0));

const proyectos = computed(() =>
  datos.proyectos
    .map((p) => ({ ...p, ms: total(datos.sesiones.filter((s) => s.project === p.id), ahora.value) }))
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'es')),
);
</script>

<template>
  <div class="vista">
    <header>
      <h1>Seguimiento</h1>
      <Estado v-if="datos.modo !== 'lectura'" breve />
      <a
        v-if="datos.seguimientoEditable"
        class="icono"
        aria-label="Añadir sesión"
        :href="enlace('seguimiento', 'nueva')"
      >
        <Icono nombre="anadir" />
      </a>
    </header>
    <div class="pestanas">
      <button :aria-pressed="pestana === 'registro'" @click="pestana = 'registro'">Registro</button>
      <button :aria-pressed="pestana === 'resumen'" @click="pestana = 'resumen'">Resumen</button>
      <button :aria-pressed="pestana === 'proyectos'" @click="pestana = 'proyectos'">
        Proyectos
      </button>
    </div>
    <main ref="lista" @scroll.passive="alDesplazar">
      <AvisoSesion v-if="datos.modo !== 'lectura'" />
      <template v-if="pestana === 'registro'">
        <section v-if="actual" class="reloj" :style="{ '--tinte': proyecto(actual).color }">
          <h2>{{ actual.task }}</h2>
          <p>
            <i class="punto" :style="{ background: proyecto(actual).color }"></i>{{ proyecto(actual).name }}
          </p>
          <div class="cuenta">
            <div role="timer" :class="{ pausa: isPaused(actual) }">
              {{ clock(duration(actual, ahora)) }}
            </div>
            <template v-if="datos.seguimientoEditable">
              <button
                v-if="isPaused(actual)"
                aria-label="Reanudar"
                @click="datos.reanudarSesion(actual.id)"
              >
                <Icono nombre="reanudar" />
              </button>
              <button v-else aria-label="Pausar" @click="datos.pausarSesion(actual.id)">
                <Icono nombre="pausa" />
              </button>
              <button class="detener" aria-label="Detener y guardar" @click="detener(actual.id)">
                <Icono nombre="detener" />
              </button>
            </template>
          </div>
          <small>
            {{ isPaused(actual) ? 'en pausa' : `desde las ${timeLabel(actual.start)}` }} · hoy
            {{ words(total(deHoy, ahora)) }}
          </small>
        </section>

        <section v-for="o in olvidadas" :key="o.s.id" class="tarjeta olvidada" :class="{ ask: o.ask }">
          <h2>
            <i class="punto" :style="{ background: proyecto(o.s).color }"></i>
            <span>{{ o.s.task }}</span>
            <span class="lleva">{{ clock(duration(o.s, ahora)) }}</span>
          </h2>
          <template v-if="o.ask">
            <p>
              También sigue {{ isPaused(o.s) ? 'abierta, en pausa,' : 'en marcha' }} desde
              {{ dayOf(o.s.start) === hoy ? '' : `el ${shortDate(dayOf(o.s.start), hoy)} a ` }}las
              {{ timeLabel(o.s.start) }}. Se propone cerrarla donde
              {{ o.proposal < actual!.start ? 'empezó su pausa' : `empezó «${actual!.task}»` }}.
            </p>
            <label class="fin">
              Fin
              <input
                type="datetime-local"
                :value="o.field"
                @input="finales[o.s.id] = ($event.target as HTMLInputElement).value"
              />
            </label>
            <p :class="{ mal: o.ms < 0 }">
              {{
                o.ms < 0
                  ? 'Esa hora no vale: tiene que ir después del inicio y sus pausas, y no puede ser futura.'
                  : `Quedará en ${words(o.ms)}.`
              }}
            </p>
            <div class="botones">
              <button class="secundario" @click="dejar(o.s.id, true)">Dejarla</button>
              <button class="secundario fuerte" :disabled="o.ms < 0" @click="cerrar(o.s.id, o.end)">
                {{ o.ms < 0 ? 'Cerrarla' : `Cerrarla ${o.at}` }}
              </button>
            </div>
          </template>
          <button
            v-else-if="datos.seguimientoEditable"
            class="enlace-boton"
            @click="dejar(o.s.id, false)"
          >
            Sigue en marcha a la vez. Cerrarla…
          </button>
        </section>

        <form
          v-if="datos.seguimientoEditable"
          class="tarjeta empezar"
          @submit.prevent="iniciar(tarea.trim(), suProyecto)"
        >
          <input
            v-model="tarea"
            aria-label="Tarea nueva"
            :placeholder="actual ? 'Cambiar a otra tarea' : '¿En qué vas a trabajar?'"
            autocomplete="off"
            enterkeyhint="go"
          />
          <template v-if="tarea.trim()">
            <select
              aria-label="Proyecto"
              :value="suProyecto"
              @change="elegido = ($event.target as HTMLSelectElement).value"
            >
              <option value="">Sin proyecto</option>
              <option v-for="p in datos.proyectos.filter((x) => !x.archived)" :key="p.id" :value="p.id">
                {{ p.name }}
              </option>
            </select>
            <button class="iniciar">Iniciar</button>
            <small v-if="actual">Se detendrá «{{ actual.task }}».</small>
          </template>
        </form>
        <p v-else-if="datos.editable" class="pie">
          Todavía no hay seguimiento en Drive. Ábrelo una vez en el ordenador y sincroniza.
        </p>

        <template v-if="recientes.length">
          <h2 class="rotulo"><span>RECIENTES</span></h2>
          <div class="recientes">
            <button
              v-for="s in recientes"
              :key="s.id"
              :aria-label="`Empezar ${s.task}, ${proyecto(s).name}`"
              @click="iniciar(s.rawTask, s.project)"
            >
              <i class="punto" :style="{ background: proyecto(s).color }"></i><span>{{ s.task }}</span>
            </button>
          </div>
        </template>

        <template v-for="d in dias.slice(0, visibles)" :key="d.day">
          <h2 class="rotulo">
            <span>{{ logTitle(d.day, hoy) }}</span><span>{{ words(total(d.sessions, ahora)) }}</span>
          </h2>
          <div v-if="d.day === hoy" class="linea" aria-hidden="true">
            <div><span v-for="(m, i) in linea.marcas" :key="i">{{ m }}</span></div>
            <div>
              <i
                v-for="t in linea.tramos"
                :key="t.id"
                :style="{ left: `${t.left}%`, width: `${t.width}%`, background: t.color }"
              ></i>
            </div>
          </div>
          <ul>
            <li v-for="s in d.sessions" :key="s.id">
              <component
                :is="datos.seguimientoEditable ? 'a' : 'div'"
                class="fila"
                :href="datos.seguimientoEditable ? enlace('seguimiento', s.id) : undefined"
              >
                <div>
                  <strong>{{ s.task }}</strong>
                  <span><i class="punto" :style="{ background: proyecto(s).color }"></i>{{ proyecto(s).name }}</span>
                </div>
                <div class="tiempo">
                  <strong :class="{ vivo: isOpen(s) }">{{ hm(duration(s, ahora)) }}</strong>
                  <span>{{ span(s) }}</span>
                </div>
              </component>
            </li>
          </ul>
        </template>
        <button v-if="dias.length > visibles" class="secundario" @click="visibles += PAGE">
          Ver días anteriores
        </button>
        <p v-if="!dias.length" class="vacio">Todavía no hay sesiones registradas.</p>
      </template>

      <template v-else-if="pestana === 'resumen'">
        <div class="semana">
          <button class="icono" aria-label="Semana anterior" @click="lunes = addDays(lunes, -7)">
            <Icono nombre="atras" />
          </button>
          <strong>{{ shortDate(lunes, hoy) }} – {{ shortDate(domingo, hoy) }}</strong>
          <button
            class="icono"
            aria-label="Semana siguiente"
            :disabled="domingo >= dayOf(ahora)"
            @click="lunes = addDays(lunes, 7)"
          >
            <Icono nombre="adelante" />
          </button>
        </div>
        <section class="tarjeta total">
          <strong>{{ words(semanaMs) }}</strong>
          <span v-if="semanaImporte > 0">{{ money(semanaImporte) }}</span>
        </section>
        <section v-for="t in semana" :key="t.id" class="proyecto">
          <div>
            <i class="punto" :style="{ background: t.color }"></i>
            <strong>{{ t.name }}</strong>
            <span>{{ words(t.ms) }}</span>
          </div>
          <div class="barra">
            <div :style="{ width: `${semanaMs ? (100 * t.ms) / semanaMs : 0}%`, background: t.color }"></div>
          </div>
        </section>
        <p v-if="!semana.length" class="vacio">Nada registrado esa semana.</p>
      </template>

      <template v-else>
        <ul>
          <li v-for="p in proyectos" :key="p.id" :class="{ archivado: p.archived }">
            <div>
              <strong>{{ p.name }}</strong>
              <span>
                <i class="punto" :style="{ background: p.color }"></i>
                {{ [p.client, p.rate >= 0 ? rateLabel(p.rate) : '', p.archived ? 'archivado' : ''].filter(Boolean).join(' · ') || 'Sin cliente' }}
              </span>
            </div>
            <div class="tiempo"><strong>{{ hm(p.ms) }}</strong><span>en total</span></div>
          </li>
        </ul>
        <p v-if="!proyectos.length" class="vacio">No hay proyectos.</p>
      </template>
    </main>
  </div>
</template>

<style scoped>
.reloj {
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--tinte) 60%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--tinte) 14%, transparent);
}
.reloj h2 {
  margin: 0;
  font-size: 18px;
  line-height: 24px;
  overflow-wrap: anywhere;
}
.reloj p {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--body);
}
.cuenta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0 4px;
}
.cuenta button {
  flex: none;
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--tinte) 60%, transparent);
  border-radius: 50%;
  background: none;
}
.cuenta .detener {
  border: 0;
  background: var(--tinte);
  color: #0d1014;
}
.olvidada h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  line-height: 22px;
}
.olvidada h2 span:first-of-type {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.olvidada.ask {
  border-color: rgba(242, 183, 87, 0.45);
  background: rgba(242, 183, 87, 0.09);
}
.olvidada p {
  margin: 6px 0 0;
  font-size: 14px;
  line-height: 21px;
  color: var(--body);
}
.fin {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  font-size: 14px;
  color: var(--soft);
}
.fin input {
  flex: 1;
  min-width: 0;
  height: 46px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--card);
  color: var(--fg);
  font-size: 16px;
}
.olvidada .mal {
  color: var(--alert);
}
.lleva {
  font: 400 14px var(--mono);
  color: var(--soft);
}
.botones {
  display: flex;
  gap: 10px;
  margin-top: 12px;
}
.botones .secundario {
  flex: 1;
  padding: 0 8px;
  font-size: 15px;
}
.botones .fuerte {
  flex: 2;
  border: 0;
  background: var(--amber);
  color: #1d1405;
  font-weight: 600;
}
.enlace-boton {
  min-height: 44px;
  margin-bottom: -8px;
  padding: 0;
  border: 0;
  background: none;
  font-size: 14px;
  color: var(--link);
}
.empezar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  margin: 0;
  padding: 8px;
}
.empezar :is(input, select) {
  min-width: 0;
  height: 46px;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  background: none;
  font-size: 16px;
}
.empezar input {
  grid-column: 1 / -1;
}
.empezar select {
  border: 1px solid var(--line);
}
.empezar option {
  color: #000;
}
.empezar small {
  grid-column: 1 / -1;
  padding: 0 10px 4px;
  font-size: 13px;
  color: var(--soft);
}
.iniciar {
  padding: 0 20px;
  border: 0;
  border-radius: 11px;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.pie {
  margin: 0;
  padding: 0 4px;
  font-size: 14px;
  line-height: 21px;
  color: var(--soft);
}
.recientes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.recientes button {
  min-height: 46px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--card);
  font-size: 14px;
}
.recientes span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reloj [role='timer'] {
  flex: 1;
  font: 400 38px/48px var(--mono);
  letter-spacing: -1px;
}
.reloj .pausa {
  color: var(--soft);
}
.reloj small {
  font: 400 13px var(--mono);
  color: var(--text);
}
.linea > div:first-child {
  display: flex;
  justify-content: space-between;
  padding: 0 2px 5px;
  font: 400 12px var(--mono);
  color: var(--muted);
}
.linea > div:last-child {
  position: relative;
  height: 12px;
  border-radius: 4px;
  overflow: hidden;
  background: var(--hair);
}
.linea i {
  position: absolute;
  top: 0;
  bottom: 0;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li,
.fila {
  display: flex;
  align-items: center;
  gap: 12px;
}
li {
  min-height: 58px;
  padding: 0 4px;
  border-bottom: 1px solid var(--hair);
}
.fila {
  flex: 1;
  min-width: 0;
  min-height: 58px;
  padding: 8px 0;
  color: inherit;
}
:is(li, .fila) > div:first-child {
  flex: 1;
  min-width: 0;
}
li strong {
  display: block;
  font-size: 16px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
li span {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  line-height: 19px;
  color: var(--soft);
}
.tiempo {
  font-family: var(--mono);
}
.tiempo strong {
  font-weight: 400;
  text-align: right;
}
.tiempo span {
  justify-content: flex-end;
  font-size: 12px;
  color: var(--muted);
}
.vivo {
  color: var(--link);
}
.archivado {
  opacity: 0.55;
}
.semana {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.total {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-family: var(--mono);
}
.total strong {
  font-size: 24px;
  font-weight: 400;
}
.total span {
  color: var(--soft);
}
.proyecto {
  padding: 6px 4px;
}
.proyecto > div:first-child {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.proyecto strong {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.proyecto span {
  font: 400 13px var(--mono);
  color: var(--soft);
}
</style>
