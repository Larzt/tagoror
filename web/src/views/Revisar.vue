<script setup lang="ts">
import { ref } from 'vue';
import type { Loss } from '../model/merge';
import { differences, missingImages, titleOf } from '../model/review';
import { useDatos } from '../stores/datos';
import Imagen from '../ui/Imagen.vue';
import { ignorarToques } from '../ui/toques';

const datos = useDatos();
const nombres = () => ({
  areas: datos.areas, projects: datos.proyectos, collections: datos.colecciones,
  categories: datos.categorias,
});
function motivo(l: Loss): string {
  const now = datos.actual(l);
  const Lo = /^[ns]:/.test(l.key) ? 'La' : 'Lo';
  const lo = Lo.toLowerCase();
  if (l.kind === 'kept')
    return now
      ? `${Lo} borraste en el móvil, pero en otro equipo se cambió después. No se ha borrado.`
      : 'Ya no existe.';
  if (l.images)
    return now
      ? 'Una imagen que añadiste en el móvil ya no está en la nota, que se cambió en otro equipo.'
      : 'Le añadiste imágenes en el móvil, pero la nota se borró en otro equipo.';
  if (l.kind === 'theirs')
    return now
      ? 'Tu cambio del móvil es posterior y ha sustituido a este, hecho en otro equipo.'
      : `${Lo} borraste en el móvil, y en otro equipo ${lo} habían cambiado antes.`;
  return now
    ? `${Lo} cambiaste en el móvil, pero en otro equipo se cambió después. Ha quedado lo del otro equipo.`
    : `${Lo} cambiaste en el móvil, pero se borró en otro equipo.`;
}
const aparte = (l: Loss) =>
  l.key.startsWith('n:') && !!l.element && l.element.type !== 'voice' && !!datos.actual(l);
/// Photos there is no other copy of are not thrown away with one tap.
const tirando = ref('');
function descartar(l: Loss) {
  if (l.photos?.length && tirando.value !== l.id) tirando.value = l.id;
  else hacer(datos.descartar, l);
}
const fotos = (n: number) =>
  n === 1 ? 'Una de sus fotos solo está en este móvil.' : `${n} de sus fotos solo están en este móvil.`;
/// The next card takes the place of this one under the finger.
function hacer(action: (l: Loss) => void, l: Loss) {
  ignorarToques();
  action(l);
}
</script>

<template>
  <p v-if="!datos.perdidas.length" class="vacio">No hay nada por revisar.</p>
  <template v-else>
    <p class="motivo">
      Se cambió lo mismo en dos sitios y solo podía quedar una versión. Aquí está la otra: no se
      borra hasta que elijas.
    </p>
    <p v-if="datos.modo === 'lectura'" class="motivo">Para recuperarla, activa la edición en Sincronización.</p>
    <article v-for="l in datos.perdidas" :key="l.id" class="tarjeta">
      <h2>{{ titleOf(l, datos.actual(l)) }}</h2>
      <p class="motivo">{{ motivo(l) }}</p>
      <dl v-for="d in differences(l, datos.actual(l), nombres())" :key="d.name">
        <dt>{{ d.name }}</dt>
        <dd>
          <small>{{ l.kind === 'theirs' ? 'En otro equipo' : 'En el móvil' }}</small>
          <span>{{ d.lost || 'Vacío' }}</span>
        </dd>
        <dd v-if="datos.actual(l)">
          <small>Ahora</small>
          <span>{{ d.now || 'Vacío' }}</span>
        </dd>
      </dl>
      <div v-if="missingImages(l, datos.actual(l)).length" class="imagenes">
        <Imagen v-for="n in missingImages(l, datos.actual(l))" :key="n" :nombre="n" alt="Imagen de la versión guardada">
          <p class="motivo">Conecta con Drive para verla.</p>
        </Imagen>
      </div>
      <p v-if="l.photos?.length" class="motivo aviso">{{ fotos(l.photos.length) }}</p>
      <div class="botones">
        <button
          v-if="l.element || datos.actual(l)"
          class="secundario"
          :disabled="!datos.recuperable(l)"
          @click="hacer(datos.recuperar, l)"
        >
          {{ l.kind === 'kept' ? 'Borrar' : !datos.actual(l) ? 'Recuperar' : l.kind === 'mine' ? 'Usar mi versión' : 'Usar la otra versión' }}
        </button>
        <button
          v-if="aparte(l)"
          class="secundario"
          :disabled="!datos.recuperable(l)"
          @click="hacer(datos.recuperarAparte, l)"
        >
          Guardar como nota aparte
        </button>
        <button class="secundario" :class="{ peligro: tirando === l.id }" @click="descartar(l)">
          {{ tirando === l.id ? 'Perder sus fotos' : datos.actual(l) ? 'Dejarlo como está' : 'Descartar' }}
        </button>
      </div>
    </article>
  </template>
</template>

<style scoped>
h2 {
  margin: 0;
  font-size: 18px;
  line-height: 25px;
  overflow-wrap: anywhere;
}
.motivo {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 20px;
  color: var(--soft);
}
dl {
  margin: 14px 0 0;
}
dt {
  font-size: 14px;
  font-weight: 600;
}
dd {
  margin: 6px 0 0;
  padding-left: 10px;
  border-left: 2px solid var(--line);
}
dt + dd {
  border-color: var(--accent);
}
small {
  display: block;
  font-size: 13px;
  line-height: 18px;
  color: var(--soft);
}
span {
  display: block;
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  -webkit-user-select: text;
}
.imagenes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px;
  margin-top: 14px;
}
.imagenes img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 10px;
}
.aviso {
  color: var(--amber);
}
.peligro {
  color: var(--alert);
}
.botones {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}
</style>
