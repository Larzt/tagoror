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
import { useDatos } from '../stores/datos';
import { recordarDesplazamiento } from '../ui/desplazamiento';
import Icono from '../ui/Icono.vue';
import { ahora, hoy } from '../ui/tiempo';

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
    <header><h1>Seguimiento</h1></header>
    <div class="pestanas">
      <button :aria-pressed="pestana === 'registro'" @click="pestana = 'registro'">Registro</button>
      <button :aria-pressed="pestana === 'resumen'" @click="pestana = 'resumen'">Resumen</button>
      <button :aria-pressed="pestana === 'proyectos'" @click="pestana = 'proyectos'">
        Proyectos
      </button>
    </div>
    <main ref="lista" @scroll.passive="alDesplazar">
      <template v-if="pestana === 'registro'">
        <section
          v-for="s in datos.abiertas"
          :key="s.id"
          class="reloj"
          :style="{ '--tinte': proyecto(s).color }"
        >
          <h2>{{ s.task }}</h2>
          <p><i class="punto" :style="{ background: proyecto(s).color }"></i>{{ proyecto(s).name }}</p>
          <div role="timer" :class="{ pausa: isPaused(s) }">{{ clock(duration(s, ahora)) }}</div>
          <small>
            {{ isPaused(s) ? 'en pausa' : `desde las ${timeLabel(s.start)}` }} · hoy
            {{ words(total(deHoy, ahora)) }}
          </small>
        </section>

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
              <div>
                <strong>{{ s.task }}</strong>
                <span><i class="punto" :style="{ background: proyecto(s).color }"></i>{{ proyecto(s).name }}</span>
              </div>
              <div class="tiempo">
                <strong :class="{ vivo: isOpen(s) }">{{ hm(duration(s, ahora)) }}</strong>
                <span>{{ timeLabel(s.start) }}–{{ isOpen(s) ? 'ahora' : timeLabel(s.end) }}</span>
              </div>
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
.reloj div {
  margin-top: 10px;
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
li {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--hair);
}
li > div:first-child {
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
