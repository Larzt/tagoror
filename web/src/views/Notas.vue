<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { setItem } from '../model/edit';
import { plainMarkdown } from '../model/markdown';
import { dueLabel, type Note, noteMatches, notesIn } from '../model/notes';
import { countdown } from '../model/timers';
import { useDatos } from '../stores/datos';
import AvisoSesion from '../ui/AvisoSesion.vue';
import { recordarDesplazamiento } from '../ui/desplazamiento';
import Estado from '../ui/Estado.vue';
import Icono from '../ui/Icono.vue';
import { enlace } from '../ui/ruta';
import { hoy } from '../ui/tiempo';
import Nueva from './Nueva.vue';

const MAX_ITEMS = 6;
const datos = useDatos();
const elegida = ref('');
const creando = ref(false);
const buscando = ref(false);
const busqueda = ref('');
const campo = ref<HTMLInputElement | null>(null);
const lista = ref<HTMLElement | null>(null);
const alDesplazar = recordarDesplazamiento(lista);

const area = computed(
  () => datos.areas.find((a) => a.id === elegida.value)?.id ?? datos.areas[0]!.id,
);
/// Searching looks in every area.
const notas = computed(() =>
  busqueda.value.trim()
    ? datos.notas.filter((n) => noteMatches(n, busqueda.value))
    : notesIn(datos.notas, datos.areas, area.value),
);

function buscar() {
  buscando.value = !buscando.value;
  busqueda.value = '';
  if (buscando.value) void nextTick(() => campo.value?.focus());
}
function elegir(id: string) {
  elegida.value = id;
  lista.value?.scrollTo(0, 0);
}
const abrir = (id: string) => (location.hash = enlace('notas', id));
const marcar = (n: Note, k: number, done: boolean) =>
  datos.cambiarNota(n.id, (note) => setItem(note, k, { done }));
const hechas = (n: Note) => n.items.filter((i) => i.done).length;
const resumen = (n: Note) => (n.type === 'markdown' ? plainMarkdown(n.body) : n.body).trim();
const titulo = (n: Note) => n.title || (n.type === 'voice' ? 'Nota de voz' : 'Sin título');
</script>

<template>
  <div class="vista">
    <header>
      <h1>Notas</h1>
      <Estado />
      <button
        class="icono"
        :aria-label="buscando ? 'Cerrar búsqueda' : 'Buscar'"
        @click="buscar"
      >
        <Icono :nombre="buscando ? 'cerrar' : 'buscar'" />
      </button>
    </header>
    <input
      v-if="buscando"
      ref="campo"
      v-model="busqueda"
      class="buscador"
      type="search"
      placeholder="Buscar en todas las notas"
      aria-label="Buscar en todas las notas"
      enterkeyhint="search"
    />
    <div v-if="datos.areas.length > 1 && !busqueda.trim()" class="areas">
      <button
        v-for="a in datos.areas"
        :key="a.id"
        :aria-pressed="a.id === area"
        @click="elegir(a.id)"
      >
        <svg v-if="a.glyph" aria-hidden="true" width="9" height="9" viewBox="0 0 9 9">
          <circle v-if="a.glyph === 'dot'" cx="4.5" cy="4.5" r="4" fill="currentColor" />
          <rect v-else-if="a.glyph === 'square'" x=".5" y=".5" width="8" height="8" rx="1.5" fill="currentColor" />
          <path v-else-if="a.glyph === 'triangle'" d="M4.5.5 9 8.5H0z" fill="currentColor" />
          <path v-else-if="a.glyph === 'diamond'" d="M4.5 0 9 4.5 4.5 9 0 4.5z" fill="currentColor" />
          <circle v-else-if="a.glyph === 'ring'" cx="4.5" cy="4.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8" />
          <rect v-else-if="a.glyph === 'bar'" x="3" width="3" height="9" rx="1" fill="currentColor" />
        </svg>
        {{ a.name }}
      </button>
    </div>
    <main ref="lista" @scroll.passive="alDesplazar">
      <AvisoSesion />
      <section v-for="n in notas" :key="n.id" class="tarjeta" @click="abrir(n.id)">
        <div class="cabeza">
          <Icono v-if="n.type === 'reminder'" nombre="campana" :lado="20" class="ambar" />
          <Icono v-if="n.type === 'voice'" nombre="micro" :lado="20" class="suave" />
          <h2>
            <a :href="enlace('notas', n.id)" @click.stop>{{ titulo(n) }}</a>
          </h2>
          <span v-if="dueLabel(n, hoy)" class="fecha" :class="{ pasada: n.fired }">{{
            dueLabel(n, hoy)
          }}</span>
        </div>
        <template v-if="!n.folded">
          <p v-if="resumen(n)" class="resumen">{{ resumen(n) }}</p>
          <p v-if="n.type === 'voice'" class="resumen">
            {{ countdown(n.durationMs) }} · se escucha en el ordenador
          </p>
          <template v-if="n.items.length">
            <ul>
              <li v-for="(i, k) in n.items.slice(0, MAX_ITEMS)" :key="k" :class="{ hecho: i.done }">
                <button
                  :disabled="!datos.editable"
                  :aria-pressed="i.done"
                  @click.stop="marcar(n, k, !i.done)"
                >
                  <Icono :nombre="i.done ? 'hecha' : 'casilla'" :lado="22" />
                  <span>{{ i.text }}</span>
                </button>
              </li>
              <li v-if="n.items.length > MAX_ITEMS" class="resto">
                y {{ n.items.length - MAX_ITEMS }} más
              </li>
            </ul>
            <div class="avance">
              <div class="barra">
                <div :style="{ width: `${(100 * hechas(n)) / n.items.length}%` }"></div>
              </div>
              <span>{{ hechas(n) }}/{{ n.items.length }}</span>
            </div>
          </template>
          <p v-if="n.images.length" class="adjuntos">
            <Icono nombre="imagen" :lado="16" />
            {{ n.images.length === 1 ? '1 imagen' : `${n.images.length} imágenes` }}
          </p>
        </template>
      </section>
      <p v-if="!notas.length" class="vacio">
        {{ busqueda.trim() ? 'Ninguna nota coincide.' : 'No hay notas en esta área.' }}
      </p>
    </main>
    <button v-if="datos.editable" class="nueva" aria-label="Nueva nota" @click="creando = true">
      <Icono nombre="anadir" :lado="28" />
    </button>
    <Nueva v-if="creando" :area="area" @cerrar="creando = false" />
  </div>
</template>

<style scoped>
.areas {
  flex: none;
  display: flex;
  gap: 6px;
  padding: 4px 16px 10px;
  border-bottom: 1px solid var(--line);
  overflow-x: auto;
  scrollbar-width: none;
}
.areas button {
  flex: none;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 13px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: none;
  color: var(--tab);
  font-size: 15px;
  white-space: nowrap;
}
.areas button[aria-pressed='true'] {
  border-color: rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.075);
  color: var(--fg);
  font-weight: 600;
}
.areas button[aria-pressed='true'] svg {
  color: var(--accent);
}
.vista {
  position: relative;
}
main {
  padding-bottom: 92px !important;
}
.nueva {
  position: absolute;
  right: 18px;
  bottom: 16px;
  width: 58px;
  height: 58px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.tarjeta {
  cursor: pointer;
}
h2 a {
  color: var(--fg);
}
.cabeza {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.cabeza svg {
  margin-top: 2px;
}
.ambar {
  color: var(--amber);
}
.suave {
  color: var(--tab);
}
h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 17px;
  line-height: 24px;
  overflow-wrap: anywhere;
}
.pasada {
  opacity: 0.6;
}
.resumen {
  margin: 6px 0 0;
  font-size: 15px;
  line-height: 22px;
  color: var(--body);
  white-space: pre-line;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
  overflow: hidden;
}
ul {
  margin: 0;
  padding: 6px 0;
  list-style: none;
}
li button {
  width: 100%;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 5px 0;
  border: 0;
  background: none;
  text-align: left;
  text-decoration: inherit;
  font-size: 16px;
  line-height: 22px;
}
li button:disabled {
  opacity: 1;
  /* The tap goes to the card, which opens the note. */
  pointer-events: none;
}
li span {
  min-width: 0;
  overflow-wrap: anywhere;
}
li svg {
  color: #7b808b;
}
.hecho {
  color: var(--muted);
  text-decoration: line-through;
}
.hecho svg {
  color: var(--accent);
}
.resto {
  padding-left: 34px;
  font-size: 14px;
  color: var(--soft);
}
.avance {
  display: flex;
  align-items: center;
  gap: 12px;
  font: 400 12px var(--mono);
  color: var(--muted);
}
.avance .barra {
  flex: 1;
}
.adjuntos {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--soft);
}
</style>
