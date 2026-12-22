<script setup lang="ts">
import { computed, nextTick, onActivated, ref, watch } from 'vue';
import { ageOn, birthdaysOn } from '../model/birthdays';
import {
  addDays,
  type Day,
  monthTitle,
  parts,
  relativeDay,
  shortDate,
  timeLabel,
  weekdayName,
  weekStart,
} from '../model/dates';
import {
  categoryOf,
  clockLabel,
  eventOccursOn,
  layout,
  type PlannerEvent,
  repeatName,
} from '../model/events';
import { noteOccursOn } from '../model/notes';
import { useDatos } from '../stores/datos';
import AvisoSesion from '../ui/AvisoSesion.vue';
import { dia } from '../ui/dia';
import Estado from '../ui/Estado.vue';
import Hoja from '../ui/Hoja.vue';
import Icono from '../ui/Icono.vue';
import { enlace } from '../ui/ruta';
import { ahora, hoy } from '../ui/tiempo';

const HOUR = 54;
const INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const datos = useDatos();
const elegido = ref('');
/// Looked up each time: it may change while it is open.
const abierto = computed(() => datos.eventos.find((e) => e.id === elegido.value));
const rejilla = ref<HTMLElement | null>(null);

const semana = computed(() => {
  const first = weekStart(dia.value);
  return INITIALS.map((inicial, i) => {
    const day = addDays(first, i);
    return { inicial, day, algo: algoEn(day) };
  });
});
const algoEn = (day: Day) =>
  datos.eventos.some((e) => eventOccursOn(e, day)) ||
  datos.notas.some((n) => noteOccursOn(n, day)) ||
  birthdaysOn(datos.cumples, day).length > 0;

const delDia = computed(() =>
  datos.eventos.filter((e) => eventOccursOn(e, dia.value)).sort((a, b) => a.start - b.start),
);
const cumples = computed(() => birthdaysOn(datos.cumples, dia.value));
const enteros = computed(() => delDia.value.filter((e) => e.allDay && !e.task));
const tareas = computed(() => delDia.value.filter((e) => e.task));
const recordatorios = computed(() =>
  datos.notas
    .filter((n) => noteOccursOn(n, dia.value))
    .map((n) => ({ id: n.id, titulo: n.title || 'Sin título', hora: timeLabel(n.dueAt) }))
    .sort((a, b) => a.hora.localeCompare(b.hora)),
);
const bloques = computed(() => layout(delDia.value.filter((e) => !e.allDay && !e.task)));

/// Working hours, stretched to whatever the day holds.
const horas = computed(() => {
  const now = dia.value === hoy.value ? [minutoActual.value] : [];
  const starts = bloques.value.map((b) => b.event.start);
  const ends = bloques.value.map((b) => b.event.end);
  const from = Math.floor(Math.min(8 * 60, ...starts, ...now) / 60);
  const to = Math.ceil(Math.max(20 * 60, ...ends, ...now) / 60);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
});
const minutoActual = computed(() => {
  const d = new Date(ahora.value);
  return d.getHours() * 60 + d.getMinutes();
});
const y = (min: number) => ((min - horas.value[0]! * 60) / 60) * HOUR + 12;

const color = (e: PlannerEvent) => categoryOf(datos.categorias, e.category).color;
const nombreCategoria = (e: PlannerEvent) => categoryOf(datos.categorias, e.category).name;
const rango = (e: PlannerEvent) =>
  e.allDay ? 'Todo el día' : `${clockLabel(e.start)} – ${clockLabel(e.end)}`;
const aviso = (e: PlannerEvent) =>
  !e.remind
    ? ''
    : e.remindBefore === 0
      ? 'Avisa en el ordenador al empezar'
      : `Avisa en el ordenador ${e.remindBefore} min antes`;

const bloqueo = (e: PlannerEvent) => datos.bloqueo(e);
const marcable = (e: PlannerEvent) => datos.eventosEditable && !bloqueo(e);
const calendario = (e: PlannerEvent) =>
  categoryOf(datos.categorias, `gcal:${e.calendar}`).name || e.calendar;
const donde = (e: PlannerEvent) =>
  e.googleId ? `En Google Calendar · ${calendario(e)}` : 'Solo en Tagoror por ahora';

/// Leaves the first thing of the day, or now, near the top.
function situar() {
  void nextTick(() => {
    const first = bloques.value[0]?.event.start ?? 9 * 60;
    const target = dia.value === hoy.value ? Math.max(0, minutoActual.value - 60) : first;
    if (rejilla.value) rejilla.value.scrollTop = y(target) - 20;
  });
}
watch(dia, situar);
// A day left open overnight goes on to the new one.
watch(hoy, (now, before) => {
  if (dia.value === before) dia.value = now;
});
onActivated(situar);
</script>

<template>
  <div class="vista">
    <header>
      <h1>{{ monthTitle(dia, hoy) }}</h1>
      <button v-if="dia !== hoy" class="hoy" @click="dia = hoy">Hoy</button>
      <Estado breve />
      <button class="icono" aria-label="Semana anterior" @click="dia = addDays(dia, -7)">
        <Icono nombre="atras" />
      </button>
      <button class="icono" aria-label="Semana siguiente" @click="dia = addDays(dia, 7)">
        <Icono nombre="adelante" />
      </button>
      <a
        v-if="datos.eventosEditable"
        class="icono"
        aria-label="Nuevo evento o tarea"
        :href="enlace('planner', 'nuevo', dia)"
      >
        <Icono nombre="anadir" />
      </a>
    </header>
    <div class="sesion"><AvisoSesion /></div>
    <div class="semana">
      <button
        v-for="d in semana"
        :key="d.day"
        :aria-label="`${weekdayName(d.day)} ${parts(d.day).d}`"
        :aria-pressed="d.day === dia"
        :class="{ hoy: d.day === hoy }"
        @click="dia = d.day"
      >
        {{ d.inicial }}<span>{{ parts(d.day).d }}</span>
        <i :class="{ algo: d.algo }"></i>
      </button>
    </div>
    <div v-if="cumples.length || enteros.length || tareas.length || recordatorios.length" class="banda">
      <div v-for="b in cumples" :key="b.id" class="fila">
        <Icono nombre="tarta" :lado="20" class="rojo" />
        <span>{{ b.name }} {{ ageOn(b, dia) ? `cumple ${ageOn(b, dia)}` : 'cumple años' }}</span>
      </div>
      <button v-for="e in enteros" :key="e.id" class="fila" @click="elegido = e.id">
        <i class="punto" :style="{ background: color(e) }"></i>
        <span>{{ e.title }}</span><small>todo el día</small>
      </button>
      <div v-for="e in tareas" :key="e.id" class="fila tarea">
        <button
          class="casilla"
          role="checkbox"
          :aria-checked="e.doneOn.includes(dia)"
          :aria-label="`Hecha: ${e.title}`"
          :disabled="!marcable(e)"
          @click="datos.marcarTarea(e.id, dia, !e.doneOn.includes(dia))"
        >
          <Icono
            :nombre="e.doneOn.includes(dia) ? 'hecha' : 'casilla'"
            :lado="20"
            :style="{ color: color(e) }"
          />
        </button>
        <button class="fila" @click="elegido = e.id">
          <span :class="{ hecho: e.doneOn.includes(dia) }">{{ e.title }}</span>
          <small>{{ e.allDay ? '' : clockLabel(e.start) }}</small>
        </button>
      </div>
      <a v-for="n in recordatorios" :key="n.id" class="fila" :href="enlace('notas', n.id)">
        <Icono nombre="campana" :lado="20" class="ambar" />
        <span>{{ n.titulo }}</span><small>{{ n.hora }}</small>
      </a>
    </div>
    <main ref="rejilla">
      <div class="rejilla" :style="{ height: `${(horas.length - 1) * HOUR + 24}px` }">
        <div v-for="h in horas" :key="h" class="hora" :style="{ top: `${y(h * 60)}px` }">
          <span>{{ clockLabel(h * 60) }}</span><i></i>
        </div>
        <div class="bloques">
          <button
            v-for="b in bloques"
            :key="b.event.id"
            :style="{
              '--tinte': color(b.event),
              top: `${y(b.event.start) + 1}px`,
              height: `${Math.max(28, ((b.event.end - b.event.start) / 60) * HOUR - 2)}px`,
              left: `${(100 * b.column) / b.columns}%`,
              width: `calc(${100 / b.columns}% - ${b.columns > 1 ? 3 : 0}px)`,
            }"
            :class="{ corto: b.event.end - b.event.start < 50 }"
            @click="elegido = b.event.id"
          >
            <strong>{{ b.event.title }}</strong>
            <small>{{ rango(b.event) }}</small>
          </button>
        </div>
        <div
          v-if="dia === hoy"
          role="img"
          :aria-label="`Ahora, ${clockLabel(minutoActual)}`"
          class="ahora"
          :style="{ top: `${y(minutoActual) - 1}px` }"
        ></div>
      </div>
    </main>
    <Hoja v-if="abierto" :titulo="abierto.title" @cerrar="elegido = ''">
      <div class="detalle">
        <p>{{ relativeDay(dia, hoy) }}, {{ shortDate(dia, hoy) }} · {{ rango(abierto) }}</p>
        <p v-if="abierto.allDay && abierto.endDate > abierto.date">
          Del {{ shortDate(abierto.date, hoy) }} al {{ shortDate(abierto.endDate, hoy) }}
        </p>
        <p v-else-if="abierto.endDate > abierto.date">
          Termina el {{ shortDate(abierto.endDate, hoy) }} a las
          {{ datos.eventoBruto(abierto.id)?.end }}
        </p>
        <p v-if="repeatName(abierto)">
          {{ repeatName(abierto)
          }}{{ abierto.until ? ` hasta el ${shortDate(abierto.until, hoy)}` : '' }}
        </p>
        <p v-if="nombreCategoria(abierto)">
          <i class="punto" :style="{ background: color(abierto) }"></i>
          {{ nombreCategoria(abierto) }}
        </p>
        <p v-if="aviso(abierto)">{{ aviso(abierto) }}</p>
        <p v-if="abierto.description" class="texto">{{ abierto.description }}</p>
        <p class="origen">{{ donde(abierto) }}</p>
        <template v-if="datos.eventosEditable">
          <p v-if="bloqueo(abierto) === 'suelta'" class="origen">
            Es un día suelto de una serie de Google. Se cambia en Google Calendar o en el ordenador.
          </p>
          <template v-else-if="bloqueo(abierto)">
            <p class="origen">
              Solo lectura: no consta que puedas escribir en «{{ calendario(abierto) }}».
            </p>
            <button class="secundario" @click="datos.permitirCalendario(abierto.calendar, true)">
              Sí puedo escribir en él
            </button>
          </template>
          <template v-else>
            <a class="secundario" :href="enlace('planner', abierto.id)" @click="elegido = ''">
              Editar
            </a>
            <button
              v-if="datos.permitidos.includes(abierto.calendar)"
              class="secundario"
              @click="datos.permitirCalendario(abierto.calendar, false)"
            >
              Volver a solo lectura
            </button>
          </template>
        </template>
      </div>
    </Hoja>
  </div>
</template>

<style scoped>
.hoy {
  height: 44px;
  padding: 0 8px;
  border: 0;
  background: none;
  color: var(--link);
  font-size: 15px;
}
.semana {
  flex: none;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  padding: 0 12px 8px;
  border-bottom: 1px solid var(--line);
}
.semana button {
  height: 66px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: 400 12px var(--mono);
}
.semana span {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 11px;
  color: var(--fg);
  font: 400 16px 'IBM Plex Sans', sans-serif;
}
.semana .hoy span {
  color: var(--accent);
  font-weight: 600;
}
.semana button[aria-pressed='true'] span {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.semana i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
}
.semana i.algo {
  background: var(--muted);
}
.banda {
  flex: none;
  max-height: 34dvh;
  overflow-y: auto;
  padding: 6px 16px;
  border-bottom: 1px solid var(--line);
}
.fila {
  width: 100%;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--fg);
  font-size: 15px;
  text-align: left;
}
.fila > .punto {
  margin: 0 6px;
}
.fila span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.fila small {
  font: 400 12px var(--mono);
  color: var(--soft);
}
.tarea .casilla {
  flex: none;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  margin: 0 -12px;
  padding: 0;
  border: 0;
  background: none;
}
.sesion:not(:empty) {
  flex: none;
  padding: 0 16px;
}
.hecho {
  color: var(--muted);
  text-decoration: line-through;
}
.rojo {
  color: var(--alert);
}
.ambar {
  color: var(--amber);
}
main {
  display: block !important;
  padding: 0 16px 24px !important;
}
.rejilla {
  position: relative;
}
.hora {
  position: absolute;
  left: 0;
  right: 0;
  height: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font: 400 12px var(--mono);
  color: var(--muted);
}
.hora span {
  width: 38px;
}
.hora i {
  flex: 1;
  height: 1px;
  background: var(--hair);
}
.bloques {
  position: absolute;
  inset: 0 0 0 48px;
}
.bloques button {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 12px;
  border: 1px solid color-mix(in srgb, var(--tinte) 50%, transparent);
  border-radius: 9px;
  background: color-mix(in srgb, var(--tinte) 20%, var(--bg));
  color: var(--fg);
  font-size: 15px;
  text-align: left;
  overflow: hidden;
}
.bloques button.corto {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
}
.bloques strong {
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bloques small {
  flex: none;
  font: 400 12px var(--mono);
  color: var(--body);
}
.ahora {
  position: absolute;
  left: 40px;
  right: 0;
  height: 2px;
  background: var(--alert);
  pointer-events: none;
}
.ahora::before {
  content: '';
  position: absolute;
  left: -4px;
  top: -4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--alert);
}
.detalle p {
  margin: 0 0 8px;
  font-size: 16px;
  line-height: 24px;
  color: var(--body);
}
.detalle .origen {
  font-size: 14px;
  line-height: 21px;
  color: var(--soft);
}
.detalle .secundario {
  display: grid;
  place-items: center;
  color: var(--fg);
  margin-top: 10px;
}
.detalle .texto {
  margin-top: 14px;
}
</style>
