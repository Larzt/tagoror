<script setup lang="ts">
import type { Loss } from '../model/merge';
import { differences, titleOf } from '../model/review';
import { useDatos } from '../stores/datos';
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
        <button class="secundario" @click="hacer(datos.descartar, l)">
          {{ datos.actual(l) ? 'Dejarlo como está' : 'Descartar' }}
        </button>
      </div>
      <p v-if="aparte(l) && (l.element?.images as unknown[] | undefined)?.length" class="motivo">
        La nota aparte no lleva las imágenes.
      </p>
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
.botones {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}
</style>
