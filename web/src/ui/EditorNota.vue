<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { draftOf, draftPatch } from '../model/edit';
import type { Json } from '../model/json';
import { useDatos } from '../stores/datos';
import Icono from './Icono.vue';

const props = defineProps<{ id: string }>();
const emit = defineEmits<{ cerrar: []; borrada: [] }>();
const datos = useDatos();

let base: Json = datos.bruta(props.id) ?? {};
const type = String(base.type);
const draft = reactive(draftOf(base));
const nuevo = ref('');
const confirmando = ref(false);
const fotos = computed(
  () => datos.notas.find((n) => n.id === props.id)?.images.filter((i) => datos.soloAqui.has(i)).length ?? 0,
);
const conFecha = type === 'check' || type === 'reminder';
const conTexto = computed(() => !['check', 'voice'].includes(type) || !!base.body);

/// Also when leaving any other way than «Cancelar»: what was typed is not lost.
let discard = false;
function guardar() {
  if (discard) return;
  anadir();
  datos.cambiarNota(props.id, () => draftPatch(base, draft), base);
  base = datos.bruta(props.id) ?? base;
}
function terminar(save: boolean) {
  if (save) guardar();
  discard = true;
  emit('cerrar');
}
function anadir() {
  if (nuevo.value.trim()) draft.items.push({ text: nuevo.value.trim(), done: false, raw: {} });
  nuevo.value = '';
}
function borrar() {
  discard = true;
  datos.borrarNota(props.id);
  emit('borrada');
}
const alOcultar = () => document.visibilityState === 'hidden' && guardar();
onMounted(() => document.addEventListener('visibilitychange', alOcultar));
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', alOcultar);
  guardar();
});
</script>

<template>
  <header>
    <button class="texto-boton" @click="terminar(false)">Cancelar</button>
    <span></span>
    <button class="guardar" @click="terminar(true)">Guardar</button>
  </header>
  <main>
    <input v-model="draft.title" class="titulo" aria-label="Título" placeholder="Título" />
    <textarea
      v-if="conTexto"
      v-model="draft.body"
      aria-label="Texto"
      placeholder="Texto"
      :class="{ mono: type === 'markdown' }"
    ></textarea>
    <ul v-if="type === 'check' || draft.items.length">
      <li v-for="(i, k) in draft.items" :key="k">
        <input v-model="i.text" :aria-label="`Elemento ${k + 1}`" />
        <button class="icono" :aria-label="`Quitar elemento ${k + 1}`" @click="draft.items.splice(k, 1)">
          <Icono nombre="cerrar" :lado="20" />
        </button>
      </li>
      <li>
        <input
          v-model="nuevo"
          aria-label="Añadir elemento"
          placeholder="Añadir elemento"
          enterkeyhint="done"
          @keydown.enter.prevent="anadir"
        />
        <button class="icono" aria-label="Añadir" @click="anadir">
          <Icono nombre="anadir" :lado="20" />
        </button>
      </li>
    </ul>
    <div class="campos">
      <label v-if="conFecha">
        Fecha
        <span>
          <input v-model="draft.due" type="datetime-local" />
          <button v-if="draft.due" class="icono" aria-label="Quitar fecha" @click="draft.due = ''">
            <Icono nombre="cerrar" :lado="20" />
          </button>
        </span>
      </label>
      <label v-if="conFecha && draft.due">
        Repetir
        <select v-model="draft.repeat">
          <option value="once">Nunca</option>
          <option value="weekly">Cada semana</option>
          <option value="yearly">Cada año</option>
        </select>
      </label>
      <label v-if="datos.areas.length > 1">
        Área
        <select v-model="draft.area">
          <option v-for="a in datos.areas" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
      </label>
    </div>
    <button v-if="!confirmando" class="secundario peligro" @click="confirmando = true">
      Borrar nota
    </button>
    <section v-else class="tarjeta">
      <p class="texto">
        Se borrará también en el ordenador.
        <strong v-if="fotos">
          {{ fotos === 1 ? 'Tiene una foto que solo está en este móvil: se perderá.' : `Tiene ${fotos} fotos que solo están en este móvil: se perderán.` }}
        </strong>
      </p>
      <div class="botones">
        <button class="secundario" @click="confirmando = false">Conservar</button>
        <button class="secundario peligro" @click="borrar">Borrar</button>
      </div>
    </section>
  </main>
</template>

<style scoped>
header span {
  flex: 1;
}
.texto-boton,
.guardar {
  height: 44px;
  border: 0;
  background: none;
  font-size: 16px;
}
.texto-boton {
  margin-left: -8px;
  color: var(--soft);
}
.guardar {
  padding: 0 16px;
  border-radius: 11px;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
/* 16px at least: with less, iOS zooms in when typing. */
input,
textarea,
select {
  min-width: 0;
  min-height: 46px;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--card);
  color: var(--fg);
  font-size: 16px;
}
option {
  color: #000;
}
.titulo {
  width: 100%;
  font-size: 20px;
  font-weight: 600;
}
textarea {
  width: 100%;
  height: 38vh;
  font-family: inherit;
  line-height: 24px;
}
.mono {
  font-family: var(--mono);
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: flex;
  margin-bottom: 6px;
}
li input {
  flex: 1;
}
.campos {
  display: grid;
  gap: 10px;
}
label {
  display: grid;
  grid-template-columns: 74px minmax(0, 1fr);
  align-items: center;
  font-size: 15px;
  color: var(--soft);
}
label span {
  display: flex;
}
label span input {
  flex: 1;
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
