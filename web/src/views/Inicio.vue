<script setup lang="ts">
import { computed } from 'vue';
import { useDatos } from '../stores/datos';

const datos = useDatos();
const logo = `${import.meta.env.BASE_URL}tagoror.svg`;
const instalada =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const boton = computed(() =>
  datos.estado === 'leyendo'
    ? 'Leyendo tus notas…'
    : datos.estado === 'esperando'
      ? 'Esperando a Google… Reintentar'
      : datos.conectado
        ? 'Volver a leer'
        : 'Conectar con Google Drive',
);
</script>

<template>
  <main>
    <img :src="logo" alt="Tagoror" width="104" height="104" />
    <h1>Tus notas del ordenador, en el móvil</h1>
    <p class="lead">Entra con la cuenta de Google que usas en Tagoror y aparecerán aquí.</p>
    <div class="hueco"></div>
    <p v-if="datos.error" class="error" role="alert">{{ datos.error }}</p>
    <p v-for="a in datos.avisos" :key="a" class="error" role="alert">{{ a }}</p>
    <button
      class="principal"
      :disabled="datos.estado === 'leyendo'"
      @click="datos.conectado ? datos.leer() : datos.conectar()"
    >
      {{ boton }}
    </button>
    <p class="nota">
      Tagoror solo ve los archivos que él mismo ha creado, nada más de tu Drive. Por ahora el móvil
      solo lee: para cambiar algo, usa el ordenador.
    </p>
    <div v-if="!instalada" class="instalar">
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#8fabff"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M12 15V3M8 6.6 12 3l4 3.6M8 10H6v11h12V10h-2" />
      </svg>
      <p>
        Para tenerlo como una app: <strong>Compartir</strong> y luego
        <strong>Añadir a pantalla de inicio</strong>.
      </p>
    </div>
  </main>
</template>

<style scoped>
main {
  max-width: 480px;
  height: 100%;
  overflow-y: auto;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  padding: calc(env(safe-area-inset-top) + 72px) 28px calc(env(safe-area-inset-bottom) + 24px);
}
main > * {
  flex: none;
}
h1 {
  margin: 32px 0 0;
  font-size: 32px;
  line-height: 39px;
  text-wrap: balance;
}
.lead {
  margin: 14px 0 0;
  font-size: 17px;
  line-height: 26px;
  color: var(--text);
}
.hueco {
  flex: 1 0 32px;
}
.error {
  margin-bottom: 16px;
}
.nota {
  margin: 14px 0 0;
  font-size: 14px;
  line-height: 21px;
  color: var(--soft);
}
.instalar {
  display: flex;
  gap: 14px;
  margin-top: 24px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card);
}
.instalar svg {
  flex: none;
}
.instalar p {
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  color: #d4d6db;
}
</style>
