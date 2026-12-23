<script setup lang="ts">
import { nextTick, ref } from 'vue';
import type { Note } from '../model/notes';
import { useDatos } from '../stores/datos';
import Icono from './Icono.vue';
import Imagen from './Imagen.vue';
import { ignorarToques } from './toques';

/// The images of a note: seeing them, adding some and taking them out.
const props = defineProps<{ nota: Note }>();
const datos = useDatos();
const quitando = ref('');

function elegir(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  // Picking the same one again has to count as a change.
  input.value = '';
  if (files.length) void datos.anadirFotos(props.nota.id, files);
}
/// Under a tall image, the question could be out of sight.
async function preguntar(name: string) {
  quitando.value = name;
  await nextTick();
  document.querySelector('.preguntando')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function quitar(name: string) {
  ignorarToques();
  quitando.value = '';
  datos.quitarFoto(props.nota.id, name);
}
</script>

<template>
  <section v-if="nota.images.length || (datos.editable && nota.type !== 'voice')">
    <h2 v-if="nota.images.length" class="rotulo">IMÁGENES</h2>
    <div class="imagenes">
      <figure v-for="(n, k) in nota.images" :key="n">
        <Imagen :nombre="n" :alt="`Imagen ${k + 1}`">
          <p>
            {{ datos.conectado ? 'Esta imagen no está en Drive todavía.' : 'Conecta con Drive para ver esta imagen.' }}
          </p>
        </Imagen>
        <figcaption v-if="datos.sinSubir.has(n) || datos.editable">
          <span v-if="datos.soloAqui.has(n)" class="pendiente">Sin subir: solo está en este móvil</span>
          <span v-else-if="datos.sinSubir.has(n)" class="pendiente">Sin subir</span>
          <button
            v-if="datos.editable && quitando !== n"
            :aria-label="`Quitar imagen ${k + 1}`"
            @click="preguntar(n)"
          >
            Quitar
          </button>
        </figcaption>
        <div v-if="datos.editable && quitando === n" class="tarjeta preguntando">
          <p v-if="datos.soloAqui.has(n)" class="texto">Todavía no se ha subido: se borrará de este móvil.</p>
          <p v-else-if="datos.sinSubir.has(n)" class="texto">Se quitará de esta nota.</p>
          <p v-else class="texto">
            Se quitará también en el ordenador. El archivo se queda en tu Drive, en Tagoror/images:
            si quieres que desaparezca del todo, bórralo allí.
          </p>
          <div class="botones">
            <button class="secundario" @click="quitando = ''">Conservar</button>
            <button class="secundario peligro" @click="quitar(n)">Quitar imagen</button>
          </div>
        </div>
      </figure>
    </div>
    <p v-if="datos.avisoFotos" class="fallo" role="alert">{{ datos.avisoFotos }}</p>
    <label v-if="datos.editable && nota.type !== 'voice'" class="secundario elegir" :class="{ espera: datos.preparando }">
      <Icono nombre="imagen" :lado="20" />
      {{ datos.preparando || 'Añadir imágenes' }}
      <input type="file" accept="image/*" multiple :disabled="!!datos.preparando" @change="elegir" />
    </label>
  </section>
</template>

<style scoped>
.rotulo {
  padding: 10px 0 4px;
}
.imagenes {
  display: grid;
  gap: 14px;
  padding-top: 6px;
}
figure {
  margin: 0;
}
.imagenes img {
  display: block;
  width: 100%;
  border-radius: 12px;
}
figure > p {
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
figcaption {
  display: flex;
  align-items: center;
  min-height: 44px;
  font-size: 14px;
}
.pendiente {
  color: var(--amber);
}
figcaption button {
  height: 44px;
  margin-left: auto;
  padding: 0 4px 0 16px;
  border: 0;
  background: none;
  color: var(--soft);
  font-size: 15px;
}
.botones {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
/* Clear of the edge, and of the bar below. */
.preguntando {
  scroll-margin-bottom: 90px;
}
.peligro,
.fallo {
  color: var(--alert);
}
.fallo {
  margin: 10px 0 0;
  font-size: 14px;
  line-height: 20px;
}
.elegir {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
  cursor: pointer;
}
.espera {
  color: var(--soft);
}
/* Over the whole button: hidden with display, some browsers do not open it. */
.elegir input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  font-size: 16px;
  cursor: pointer;
}
.elegir:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
