<script setup lang="ts">
import { computed, ref } from 'vue';
import { addItem, setItem } from '../model/edit';
import { renderMarkdown } from '../model/markdown';
import { dueLabel, repeatLabel, safeUrl } from '../model/notes';
import { countdown } from '../model/timers';
import { useDatos } from '../stores/datos';
import EditorNota from '../ui/EditorNota.vue';
import Estado from '../ui/Estado.vue';
import Icono from '../ui/Icono.vue';
import Imagen from '../ui/Imagen.vue';
import { enlace } from '../ui/ruta';
import { hoy } from '../ui/tiempo';

const props = defineProps<{ id: string }>();
const datos = useDatos();
const nota = computed(() => datos.notas.find((n) => n.id === props.id));
const area = computed(
  () => datos.areas.find((a) => a.id === nota.value?.area)?.name ?? datos.areas[0]!.name,
);
const html = computed(() =>
  nota.value?.type === 'markdown' ? renderMarkdown(nota.value.body) : '',
);
const editando = ref(false);
const nuevo = ref('');
const marcar = (k: number, done: boolean) =>
  datos.cambiarNota(props.id, (n) => setItem(n, k, { done }));
function anadir() {
  const text = nuevo.value.trim();
  if (text) datos.cambiarNota(props.id, (n) => addItem(n, text));
  nuevo.value = '';
}
const volver = () => (location.hash = enlace('notas'));
const hechas = computed(() => nota.value?.items.filter((i) => i.done).length ?? 0);
</script>

<template>
  <div v-if="editando" class="vista">
    <EditorNota :id="id" @cerrar="editando = false" @borrada="volver" />
  </div>
  <div v-else class="vista">
    <header>
      <a class="volver" :href="enlace('notas')"><Icono nombre="atras" :lado="22" />Notas</a>
      <span class="hueco"></span>
      <Estado />
      <button v-if="nota && datos.editable" class="editar" @click="editando = true">Editar</button>
    </header>
    <main v-if="nota">
      <h1>{{ nota.title || (nota.type === 'voice' ? 'Nota de voz' : 'Sin título') }}</h1>
      <div class="datos">
        <span v-if="dueLabel(nota, hoy)" class="ficha ambar">
          <Icono nombre="reloj" :lado="18" />{{ dueLabel(nota, hoy) }}
        </span>
        <span v-if="repeatLabel(nota)" class="ficha">{{ repeatLabel(nota) }}</span>
        <span class="ficha">{{ area }}</span>
      </div>
      <!-- Rendered with raw HTML off: see model/markdown.ts. -->
      <div v-if="html" class="markdown" v-html="html"></div>
      <p v-else-if="nota.body" class="texto">{{ nota.body }}</p>
      <p v-if="nota.type === 'voice'" class="tarjeta voz">
        <Icono nombre="micro" />Dura {{ countdown(nota.durationMs) }}. Las notas de voz se escuchan en
        el ordenador.
      </p>
      <section v-if="nota.items.length || (nota.type === 'check' && datos.editable)">
        <div v-if="nota.items.length" class="avance">
          <div class="barra">
            <div :style="{ width: `${(100 * hechas) / nota.items.length}%` }"></div>
          </div>
          <span>{{ hechas }}/{{ nota.items.length }}</span>
        </div>
        <ul>
          <li v-for="(i, k) in nota.items" :key="k" :class="{ hecho: i.done }">
            <button :disabled="!datos.editable" :aria-pressed="i.done" @click="marcar(k, !i.done)">
              <Icono :nombre="i.done ? 'hecha' : 'casilla'" />
              <span>{{ i.text }}</span>
            </button>
          </li>
        </ul>
        <input
          v-if="nota.type === 'check' && datos.editable"
          v-model="nuevo"
          class="anadir"
          aria-label="Añadir elemento"
          placeholder="Añadir elemento"
          enterkeyhint="done"
          @keydown.enter.prevent="anadir"
          @blur="anadir"
        />
      </section>
      <section v-if="nota.links.length">
        <h2 class="rotulo">ENLACES</h2>
        <component
          :is="safeUrl(l.url) ? 'a' : 'span'"
          v-for="(l, k) in nota.links"
          :key="k"
          class="enlace"
          :href="safeUrl(l.url) || undefined"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icono nombre="enlace" :lado="20" /><span>{{ l.label || l.url }}</span>
        </component>
      </section>
      <section v-if="nota.images.length">
        <h2 class="rotulo">IMÁGENES</h2>
        <div class="imagenes">
          <Imagen v-for="(n, k) in nota.images" :key="n" :nombre="n" :alt="`Imagen ${k + 1}`">
            <p>
              {{
                datos.modo === 'pruebas'
                  ? 'Las imágenes no se copian a la carpeta de pruebas.'
                  : datos.conectado
                    ? 'Cargando imagen…'
                    : 'Conecta con Drive para ver esta imagen.'
              }}
            </p>
          </Imagen>
        </div>
      </section>
    </main>
    <main v-else><p class="vacio">Esta nota ya no existe.</p></main>
  </div>
</template>

<style scoped>
main {
  padding: 8px 20px calc(env(safe-area-inset-bottom) + 32px) !important;
}
h1 {
  margin: 0;
  font-size: 26px;
  line-height: 34px;
  overflow-wrap: anywhere;
}
.datos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.ficha {
  min-height: 36px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 13px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 11px;
  font-size: 15px;
}
.ficha.ambar {
  border-color: rgba(242, 183, 87, 0.45);
  background: rgba(242, 183, 87, 0.12);
  color: var(--amber);
  font-weight: 600;
}
.voz {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  color: var(--soft);
}
.avance {
  display: flex;
  align-items: center;
  gap: 12px;
  font: 400 13px var(--mono);
  color: var(--soft);
}
.avance .barra {
  flex: 1;
}
ul {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.hueco {
  flex: 1;
}
.editar {
  height: 44px;
  padding: 0 10px;
  border: 0;
  background: none;
  color: var(--link);
  font-size: 16px;
}
.anadir {
  width: 100%;
  min-height: 52px;
  padding: 0 0 0 36px;
  border: 0;
  outline: 0;
  background: none;
  font-size: 17px;
}
li {
  border-bottom: 1px solid var(--hair);
}
li button {
  width: 100%;
  min-height: 50px;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 0;
  border: 0;
  background: none;
  text-align: left;
  text-decoration: inherit;
  font-size: 17px;
  line-height: 24px;
}
li button:disabled {
  opacity: 1;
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
.rotulo {
  padding: 10px 0 4px;
}
.enlace {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 16px;
}
.enlace span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.imagenes {
  display: grid;
  gap: 10px;
  padding-top: 6px;
}
.imagenes img {
  width: 100%;
  border-radius: 12px;
}
.imagenes p {
  margin: 0;
  min-height: 118px;
  display: grid;
  place-items: center;
  padding: 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.07);
  color: var(--soft);
  font-size: 14px;
  text-align: center;
}
.markdown {
  font-size: 16px;
  line-height: 25px;
  color: var(--body);
  overflow-wrap: anywhere;
}
.markdown :deep(:is(h1, h2, h3, h4, h5, h6)) {
  margin: 18px 0 6px;
  color: var(--fg);
  font-size: 17px;
  line-height: 1.3;
}
.markdown :deep(h1) {
  font-size: 21px;
}
.markdown :deep(h2) {
  font-size: 19px;
}
.markdown :deep(> :first-child) {
  margin-top: 0;
}
.markdown :deep(:is(p, ul, ol, pre, blockquote)) {
  margin: 0 0 10px;
}
.markdown :deep(:is(ul, ol)) {
  padding-left: 22px;
}
.markdown :deep(li.tarea) {
  margin-left: -20px;
  list-style: none;
}
.markdown :deep(blockquote) {
  padding-left: 12px;
  border-left: 3px solid var(--line);
  color: var(--soft);
  font-style: italic;
}
.markdown :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  font: 400 14px var(--mono);
  color: var(--amber);
}
.markdown :deep(pre) {
  padding: 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  overflow-x: auto;
}
.markdown :deep(pre code) {
  padding: 0;
  background: none;
  color: var(--body);
}
.markdown :deep(table) {
  display: block;
  overflow-x: auto;
  border-collapse: collapse;
}
.markdown :deep(:is(td, th)) {
  padding: 6px 10px;
  border: 1px solid var(--line);
  text-align: left;
}
.markdown :deep(hr) {
  border: 0;
  border-top: 1px solid var(--line);
}
</style>
