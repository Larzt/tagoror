<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import {
  addPages,
  defaultAscending,
  finalState,
  inProgress,
  type Item,
  itemMatches,
  pagePatch,
  percent,
  progressState,
  ratingName,
  ratingPatch,
  SORT_KEYS,
  type SortKey,
  sortedItems,
} from '../model/collections';
import { dayOf, shortDate } from '../model/dates';
import { str } from '../model/json';
import { useDatos } from '../stores/datos';
import { recordarDesplazamiento } from '../ui/desplazamiento';
import Hoja from '../ui/Hoja.vue';
import AvisoSesion from '../ui/AvisoSesion.vue';
import Estado from '../ui/Estado.vue';
import Icono from '../ui/Icono.vue';
import Portada from '../ui/Portada.vue';
import { enlace } from '../ui/ruta';
import { hoy } from '../ui/tiempo';
import { ignorarToques } from '../ui/toques';

const PRIORITIES = ['', 'Baja', 'Media', 'Alta'];
const datos = useDatos();
const elegida = ref('');
/// null: not chosen yet, so the one in progress.
const pestana = ref<string | null>(null);
/// The order chosen here; without one, the collection's own.
const orden = ref<{ key: SortKey; ascending: boolean } | null>(null);
const ordenando = ref(false);
const buscando = ref(false);
const busqueda = ref('');
/// By id: what is on the sheet changes along with the data.
const abiertoId = ref('');
const abierto = computed(() => datos.elementos.find((i) => i.id === abiertoId.value));
const campo = ref<HTMLInputElement | null>(null);
const lista = ref<HTMLElement | null>(null);
const alDesplazar = recordarDesplazamiento(lista);

const coleccion = computed(
  () => datos.colecciones.find((c) => c.id === elegida.value) ?? datos.colecciones[0],
);
const enCurso = computed(() => (coleccion.value ? progressState(coleccion.value) : ''));
const estado = computed(() => {
  const c = coleccion.value;
  if (busqueda.value.trim() || !c) return '';
  if (pestana.value === null) return enCurso.value;
  return c.states.some((s) => s.id === pestana.value) ? pestana.value : '';
});
const criterio = computed(
  () =>
    orden.value ?? {
      key: coleccion.value?.sort ?? 'priority',
      ascending: coleccion.value?.ascending ?? false,
    },
);
const items = computed(() => {
  const c = coleccion.value;
  if (!c) return [];
  const { key, ascending } = criterio.value;
  return sortedItems(datos.elementos, c, estado.value, key, ascending).filter((i) =>
    itemMatches(i, busqueda.value),
  );
});
const tarjetas = computed(() =>
  items.value.filter((i) => enCurso.value && i.state === enCurso.value),
);
const filas = computed(() => items.value.filter((i) => !enCurso.value || i.state !== enCurso.value));
/// Under what is in progress, the start of the queue.
const cola = computed(() => {
  const c = coleccion.value;
  if (!c || !estado.value || estado.value !== enCurso.value || c.states[0]?.id === estado.value)
    return [];
  return sortedItems(datos.elementos, c, c.states[0]!.id, 'priority', false);
});

const tiene = (field: string) => coleccion.value?.fields.includes(field) ?? false;
const nombreEstado = (i: Item) => coleccion.value?.states.find((s) => s.id === i.state)?.name ?? '';
const terminado = (i: Item) => !!coleccion.value && i.state === finalState(coleccion.value);
const fecha = (ms: number) => shortDate(dayOf(ms), hoy.value);
const unidad = computed(() => coleccion.value?.unit ?? '');
const linea = (i: Item) =>
  [
    i.author,
    i.total ? `${i.total.toLocaleString('es')} ${unidad.value}` : '',
    terminado(i) && i.finished ? fecha(i.finished) : '',
  ]
    .filter(Boolean)
    .join(' · ');
const nombreOrden = (key: SortKey) =>
  ({
    priority: estado.value && estado.value === finalState(coleccion.value!) ? 'Valoración' : 'Prioridad',
    year: 'Año',
    author: 'Autor',
    title: 'Título',
    added: estado.value && estado.value === finalState(coleccion.value!) ? 'Fecha de fin' : 'Fecha de alta',
  })[key];
const notaEnlazada = (i: Item) => datos.notas.find((n) => n.id === i.note);
const propios = (i: Item) =>
  (coleccion.value?.custom ?? [])
    .map((f) => ({ ...f, value: str(i.extra[f.key]).trim() }))
    .filter((f) => f.value);

/// The buttons the desktop offers: the page while it is in progress, the rating once
/// finished.
const conPaginas = (i: Item) =>
  datos.coleccionesEditable && tiene('progress') && !!coleccion.value && inProgress(coleccion.value, i.state);
const valorable = (i: Item) => datos.coleccionesEditable && tiene('rating') && terminado(i);
const movible = computed(() => datos.coleccionesEditable && !!coleccion.value?.ownStates);
const mover = (i: Item, state: string) => datos.cambiarEstado(i.id, coleccion.value!, state);
/// From the list: the item leaves its place, and another one gets under the finger.
function moverDesdeLista(i: Item, state: string) {
  ignorarToques();
  mover(i, state);
}
const avanzar = (i: Item, n: number) => datos.cambiarElemento(i.id, (raw) => addPages(raw, n));

/// The item whose page is being typed. In the list and not in the sheet: iOS moves a
/// dialog when the keyboard opens.
const escribiendo = ref('');
const pagina = ref('');
const campoPagina = ref<HTMLInputElement[]>([]);
function escribir(i: Item) {
  escribiendo.value = i.id;
  pagina.value = i.progress ? String(i.progress) : '';
  void nextTick(() => {
    campoPagina.value[0]?.focus();
    campoPagina.value[0]?.select();
    campoPagina.value[0]?.scrollIntoView({ block: 'center' });
  });
}
/// From the sheet: it closes and the field opens in the item's card, which may be under
/// another state if it has just been changed.
function escribirDesdeFicha(i: Item) {
  ignorarToques();
  abiertoId.value = '';
  if (!tarjetas.value.some((t) => t.id === i.id)) pestana.value = i.state;
  escribir(i);
}
function guardarPagina(i: Item) {
  const page = Number(pagina.value.trim());
  if (pagina.value.trim() && Number.isInteger(page) && page >= 0)
    datos.cambiarElemento(i.id, (raw) => pagePatch(raw, page));
  escribiendo.value = '';
}

function cambiar(id: string) {
  elegida.value = id;
  pestana.value = orden.value = null;
}
function ordenar(key: SortKey) {
  const now = criterio.value;
  orden.value = {
    key,
    ascending: now.key === key ? !now.ascending : defaultAscending(key),
  };
}
function buscar() {
  buscando.value = !buscando.value;
  busqueda.value = '';
  if (buscando.value) void nextTick(() => campo.value?.focus());
}
</script>

<template>
  <div class="vista">
    <header>
      <h1>
        <label v-if="datos.colecciones.length > 1" class="selector">
          <span>{{ coleccion?.name }}</span><Icono nombre="abajo" :lado="20" />
          <select
            aria-label="Cambiar de colección"
            :value="coleccion?.id"
            @change="cambiar(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="c in datos.colecciones" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <template v-else>{{ coleccion?.name || 'Colecciones' }}</template>
      </h1>
      <Estado v-if="datos.modo !== 'lectura'" breve />
      <template v-if="coleccion">
        <button class="icono" :aria-label="buscando ? 'Cerrar búsqueda' : 'Buscar'" @click="buscar">
          <Icono :nombre="buscando ? 'cerrar' : 'buscar'" />
        </button>
        <button class="icono" aria-label="Ordenar" @click="ordenando = true">
          <Icono nombre="ordenar" />
        </button>
      </template>
    </header>
    <input
      v-if="buscando"
      ref="campo"
      v-model="busqueda"
      class="buscador"
      type="search"
      placeholder="Título, autor o etiqueta"
      aria-label="Buscar en la colección"
      enterkeyhint="search"
    />
    <div v-if="coleccion && !busqueda.trim()" class="pestanas">
      <button :aria-pressed="!estado" @click="pestana = ''">Todos</button>
      <button
        v-for="s in coleccion.states"
        :key="s.id"
        :aria-pressed="estado === s.id"
        @click="pestana = s.id"
      >
        {{ s.name }}
      </button>
    </div>
    <main ref="lista" @scroll.passive="alDesplazar">
      <AvisoSesion v-if="datos.modo !== 'lectura'" />
      <section v-for="i in tarjetas" :key="i.id" class="tarjeta curso">
        <button class="abrir" @click="abiertoId = i.id">
          <div class="arriba">
            <Portada :item="i" grande />
            <div>
              <small v-if="i.started">DESDE EL {{ fecha(i.started).toUpperCase() }}</small>
              <h2>{{ i.title }}</h2>
              <p>{{ [i.author, i.year || ''].filter(Boolean).join(' · ') }}</p>
            </div>
          </div>
          <template v-if="percent(i) >= 0 && tiene('progress')">
            <div class="barra"><div :style="{ width: `${percent(i)}%` }"></div></div>
            <div class="paginas">
              <span>{{ unidad }} <strong>{{ i.progress }}</strong> / {{ i.total }}</span>
              <span>quedan {{ Math.max(0, i.total - i.progress) }}</span>
            </div>
          </template>
        </button>
        <form
          v-if="escribiendo === i.id && conPaginas(i)"
          class="acciones"
          @submit.prevent="guardarPagina(i)"
        >
          <input
            ref="campoPagina"
            v-model="pagina"
            inputmode="numeric"
            enterkeyhint="done"
            :aria-label="i.total ? `Página, de ${i.total}` : 'Página'"
          />
          <button type="button" @click="escribiendo = ''">Cancelar</button>
          <button class="fuerte">Guardar</button>
        </form>
        <div v-else-if="conPaginas(i) || movible" class="acciones">
          <template v-if="conPaginas(i)">
            <button :aria-label="`Avanzar 10 ${unidad}`" @click="avanzar(i, 10)">+10</button>
            <button :aria-label="`Avanzar 25 ${unidad}`" @click="avanzar(i, 25)">+25</button>
            <button aria-label="Escribir la página" @click="escribir(i)">{{ unidad }} …</button>
          </template>
          <button
            v-if="movible"
            class="fuerte"
            @click="moverDesdeLista(i, finalState(coleccion!))"
          >
            {{ coleccion!.states.at(-1)!.name }}
          </button>
        </div>
      </section>

      <h2 v-if="cola.length" class="rotulo">
        <span>A CONTINUACIÓN</span><span>{{ Math.min(3, cola.length) }} de {{ cola.length }}</span>
      </h2>
      <div class="filas">
        <button v-for="i in [...filas, ...cola.slice(0, 3)]" :key="i.id" @click="abiertoId = i.id">
          <Portada :item="i" />
          <div>
            <strong>{{ i.title }}</strong>
            <span>{{ linea(i) }}</span>
          </div>
          <small v-if="terminado(i) && i.rating" :aria-label="`${i.rating} de 5`">{{ i.rating }}/5</small>
          <small v-else-if="!estado && nombreEstado(i)">{{ nombreEstado(i) }}</small>
        </button>
      </div>
      <p v-if="!coleccion" class="vacio">Todavía no hay colecciones.</p>
      <p v-else-if="!items.length && !cola.length" class="vacio">Aquí no hay nada.</p>
    </main>

    <Hoja v-if="ordenando" titulo="Ordenar por" @cerrar="ordenando = false">
      <button
        v-for="k in SORT_KEYS"
        :key="k"
        class="opcion"
        :aria-pressed="criterio.key === k"
        @click="ordenar(k)"
      >
        <span>{{ nombreOrden(k) }}</span>
        <span v-if="criterio.key === k">{{ criterio.ascending ? 'ascendente' : 'descendente' }}</span>
      </button>
    </Hoja>

    <Hoja v-if="abierto" :titulo="abierto.title" @cerrar="abiertoId = ''">
      <div class="ficha">
        <Portada :item="abierto" grande />
        <dl>
          <template v-if="abierto.author"><dt>Autor</dt><dd>{{ abierto.author }}</dd></template>
          <template v-if="abierto.year"><dt>Año</dt><dd>{{ abierto.year }}</dd></template>
          <template v-if="nombreEstado(abierto)"><dt>Estado</dt><dd>{{ nombreEstado(abierto) }}</dd></template>
          <template v-if="abierto.total && tiene('progress')">
            <dt>Progreso</dt>
            <dd>{{ abierto.progress }} / {{ abierto.total }} {{ unidad }}</dd>
          </template>
          <template v-if="tiene('priority') && !terminado(abierto)">
            <dt>Prioridad</dt><dd>{{ PRIORITIES[abierto.priority] }}</dd>
          </template>
          <template v-if="abierto.rating">
            <dt>Valoración</dt><dd>{{ abierto.rating }}/5 · {{ ratingName(abierto.rating) }}</dd>
          </template>
          <template v-if="abierto.started"><dt>Empezado</dt><dd>{{ fecha(abierto.started) }}</dd></template>
          <template v-if="abierto.finished"><dt>Terminado</dt><dd>{{ fecha(abierto.finished) }}</dd></template>
          <template v-if="abierto.isbn"><dt>ISBN</dt><dd>{{ abierto.isbn }}</dd></template>
          <template v-for="f in propios(abierto)" :key="f.key"><dt>{{ f.name }}</dt><dd>{{ f.value }}</dd></template>
        </dl>
      </div>
      <div v-if="conPaginas(abierto)" class="acciones">
        <button v-for="n in [10, 25]" :key="n" @click="avanzar(abierto, n)">+{{ n }} {{ unidad }}</button>
        <button @click="escribirDesdeFicha(abierto)">Escribir {{ unidad }}</button>
      </div>
      <template v-if="movible">
        <h3>Estado</h3>
        <div class="acciones" role="group" aria-label="Estado">
          <button
            v-for="s in coleccion!.states"
            :key="s.id"
            :aria-pressed="s.id === abierto.state"
            @click="mover(abierto, s.id)"
          >
            {{ s.name }}
          </button>
        </div>
      </template>
      <template v-if="valorable(abierto)">
        <h3>Valoración</h3>
        <div class="acciones" role="group" aria-label="Valoración">
          <button
            v-for="r in 5"
            :key="r"
            :aria-label="`${r}: ${ratingName(r)}`"
            :aria-pressed="r === abierto.rating"
            @click="datos.cambiarElemento(abierto.id, () => ratingPatch(r))"
          >
            {{ r }}
          </button>
        </div>
        <button
          v-if="abierto.rating"
          class="quitar"
          @click="datos.cambiarElemento(abierto.id, () => ratingPatch(0))"
        >
          Quitar la valoración
        </button>
      </template>
      <p v-if="abierto.tags.length" class="etiquetas">
        <span v-for="t in abierto.tags" :key="t">{{ t }}</span>
      </p>
      <p v-if="abierto.synopsis" class="texto">{{ abierto.synopsis }}</p>
      <a v-if="notaEnlazada(abierto)" class="enlace" :href="enlace('notas', abierto.note)">
        <Icono nombre="notas" :lado="20" />{{ notaEnlazada(abierto)!.title || 'Nota enlazada' }}
      </a>
    </Hoja>
  </div>
</template>

<style scoped>
.selector {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}
.selector span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.selector svg {
  color: var(--tab);
}
.selector select {
  position: absolute;
  inset: 0;
  opacity: 0;
  font-size: 16px;
}
.selector:has(select:focus-visible) {
  outline: 2px solid var(--accent);
}
.curso {
  padding: 16px;
}
.abrir {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
}
.acciones {
  display: flex;
  gap: 8px;
  margin: 14px 0 0;
}
.acciones :is(button, input) {
  flex: 1 1 0;
  min-width: 0;
  min-height: 44px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: none;
  font-size: 14px;
}
.acciones input {
  padding: 0 12px;
  font-size: 16px;
}
.acciones .fuerte {
  flex-grow: 1.6;
  border: 0;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.acciones [aria-pressed='true'] {
  border-color: var(--accent);
  background: rgba(124, 156, 255, 0.2);
  font-weight: 600;
}
h3 {
  margin: 16px 0 -6px;
  font-size: 14px;
  color: var(--soft);
}
.quitar {
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  font-size: 14px;
  color: var(--link);
}
.etiquetas,
.texto,
.enlace {
  margin-top: 14px;
}
.arriba {
  display: flex;
  gap: 16px;
}
.arriba > div:last-child {
  flex: 1;
  min-width: 0;
}
.arriba small {
  font: 400 12px var(--mono);
  letter-spacing: 0.4px;
  color: var(--link);
}
.arriba h2 {
  margin: 5px 0 0;
  font-size: 18px;
  line-height: 24px;
  overflow-wrap: anywhere;
}
.arriba p {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--soft);
}
.curso .barra {
  height: 5px;
  margin-top: 16px;
}
.paginas {
  display: flex;
  justify-content: space-between;
  margin-top: 9px;
  font: 400 13px var(--mono);
  color: var(--soft);
}
.paginas strong {
  color: var(--fg);
}
.filas {
  padding: 0 4px;
}
.filas button {
  width: 100%;
  min-height: 68px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 6px 0;
  border: 0;
  background: none;
  text-align: left;
}
.filas button > div:nth-child(2) {
  flex: 1;
  min-width: 0;
}
.filas strong {
  display: block;
  font-size: 16px;
  line-height: 21px;
  overflow-wrap: anywhere;
}
.filas span {
  font-size: 13px;
  line-height: 19px;
  color: var(--soft);
}
.filas small {
  flex: none;
  font: 400 12px var(--mono);
  color: var(--soft);
}
.opcion {
  width: 100%;
  min-height: 50px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0;
  border: 0;
  border-bottom: 1px solid var(--hair);
  background: none;
  font-size: 16px;
}
.opcion[aria-pressed='true'] {
  color: var(--link);
  font-weight: 600;
}
.opcion span + span {
  font: 400 13px var(--mono);
}
.ficha {
  display: flex;
  gap: 16px;
  margin: 12px 0;
}
dl {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-content: start;
  gap: 5px 14px;
  margin: 0;
  font-size: 15px;
  line-height: 21px;
}
dt {
  color: var(--muted);
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.etiquetas {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}
.etiquetas span {
  padding: 3px 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  font-size: 13px;
  color: var(--soft);
}
.enlace {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
}
</style>
