<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useAcceso } from './stores/acceso';

const acceso = useAcceso();
onMounted(acceso.preparar);

const logo = `${import.meta.env.BASE_URL}tagoror.svg`;
const instalada =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const textoBoton = computed(() => {
  if (acceso.estado === 'leyendo') return 'Leyendo tus notas…';
  if (acceso.estado === 'esperando') return 'Esperando a Google… Reintentar';
  if (acceso.lectura && !acceso.conectado) return 'Volver a conectar';
  return 'Conectar con Google Drive';
});

const modificado = computed(() => {
  const when = acceso.lectura?.modificado;
  return when
    ? new Date(when).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })
    : 'desconocido';
});
</script>

<template>
  <main :class="{ inicio: !acceso.lectura }">
    <template v-if="!acceso.lectura">
      <img :src="logo" alt="Tagoror" width="104" height="104" />
      <h1>Tus notas del ordenador, en el móvil</h1>
      <p class="lead">Entra con la cuenta de Google que usas en Tagoror y aparecerán aquí.</p>
      <div class="hueco"></div>
    </template>

    <header v-else>
      <h1>Notas</h1>
      <dl>
        <dt>Cuenta</dt>
        <dd>{{ acceso.lectura.cuenta }}</dd>
        <dt>notes.json</dt>
        <dd>{{ acceso.lectura.titulos.length }} notas · {{ modificado }}</dd>
        <dt>Abierta</dt>
        <dd>{{ instalada ? 'como app instalada' : 'en el navegador' }}</dd>
      </dl>
    </header>

    <p v-if="acceso.error" class="error" role="alert">{{ acceso.error }}</p>

    <button
      v-if="!acceso.conectado"
      class="principal"
      :disabled="!acceso.puedeConectar"
      @click="acceso.conectar"
    >
      {{ textoBoton }}
    </button>
    <button
      v-else
      class="secundario"
      :disabled="acceso.estado === 'leyendo'"
      @click="acceso.leer"
    >
      {{ acceso.estado === 'leyendo' ? 'Leyendo tus notas…' : 'Volver a leer' }}
    </button>

    <template v-if="!acceso.lectura">
      <p class="nota">
        Tagoror solo ve los archivos que él mismo ha creado, nada más de tu Drive. Esta prueba solo
        lee: no cambia nada.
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
    </template>

    <ul v-else>
      <li v-for="(titulo, i) in acceso.lectura.titulos" :key="i">{{ titulo }}</li>
    </ul>
  </main>
</template>

<style scoped>
main {
  max-width: 480px;
  min-height: 100dvh;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  padding: calc(env(safe-area-inset-top) + 16px) 16px calc(env(safe-area-inset-bottom) + 24px);
}
main.inicio {
  padding: calc(env(safe-area-inset-top) + 72px) 28px calc(env(safe-area-inset-bottom) + 24px);
}
h1 {
  margin: 0;
  font-size: 28px;
  line-height: 36px;
  font-weight: 600;
  text-wrap: balance;
}
.inicio h1 {
  margin-top: 32px;
  font-size: 32px;
  line-height: 39px;
}
.lead {
  margin: 14px 0 0;
  font-size: 17px;
  line-height: 26px;
  color: var(--text);
}
.hueco {
  flex: 1;
  min-height: 32px;
}
.principal,
.secundario {
  flex: none;
  width: 100%;
  min-height: 54px;
  border: 0;
  border-radius: 14px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 17px;
  font-weight: 600;
}
.secundario {
  min-height: 48px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--fg);
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
.nota {
  margin: 14px 0 0;
  font-size: 14px;
  line-height: 21px;
  color: var(--soft);
}
.error {
  margin: 0 0 16px;
  padding: 14px 16px;
  border: 1px solid rgba(255, 122, 107, 0.5);
  border-radius: 14px;
  background: #2a1d1d;
  color: var(--alert);
  font-size: 15px;
  line-height: 22px;
  overflow-wrap: anywhere;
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
strong {
  font-weight: 600;
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 14px;
  margin: 12px 0 18px;
  font: 400 12px/18px 'IBM Plex Mono', monospace;
}
dt {
  color: var(--muted);
}
dd {
  margin: 0;
  color: var(--text);
  overflow-wrap: anywhere;
}
ul {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}
li {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card);
  font-size: 17px;
  line-height: 24px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
</style>
