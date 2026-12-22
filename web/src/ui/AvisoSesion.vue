<script setup lang="ts">
import { useDatos } from '../stores/datos';
import Icono from './Icono.vue';

const datos = useDatos();
</script>

<template>
  <section v-if="!datos.conectado" aria-label="Sin conectar con Drive" class="sesion">
    <div>
      <Icono nombre="nube" />
      <div>
        <h2>Vuelve a conectar con Drive</h2>
        <p v-if="datos.pendientes">
          {{ datos.pendientes === 1 ? 'Hay 1 cambio guardado' : `Hay ${datos.pendientes} cambios guardados` }}
          en el móvil. Se subirán al conectar.
        </p>
        <p v-else>Mientras tanto ves lo último que se guardó en el móvil.</p>
      </div>
    </div>
    <button @click="datos.conectar">
      {{ datos.estado === 'esperando' ? 'Esperando a Google… Reintentar' : 'Conectar' }}
    </button>
  </section>
  <p v-if="datos.modo === 'pruebas'" class="pruebas">
    Modo de pruebas: ves y cambias la copia de Tagoror-pruebas, no tus notas.
  </p>
  <p v-if="datos.error" class="error" role="alert">{{ datos.error }}</p>
  <p v-for="a in datos.avisos" :key="a" class="error" role="alert">
    {{ a }} Se ve lo último que se pudo leer.
  </p>
</template>

<style scoped>
.sesion {
  flex: none;
  padding: 14px 16px 16px;
  border: 1px solid rgba(242, 183, 87, 0.45);
  border-radius: 14px;
  background: rgba(242, 183, 87, 0.09);
}
.sesion > div {
  display: flex;
  gap: 12px;
}
svg {
  color: var(--amber);
}
h2 {
  margin: 0;
  font-size: 16px;
  line-height: 23px;
}
p {
  margin: 2px 0 0;
  font-size: 14px;
  line-height: 20px;
  color: #c9ccd3;
}
button {
  width: 100%;
  height: 46px;
  margin-top: 12px;
  border: 0;
  border-radius: 11px;
  background: var(--amber);
  color: #1d1405;
  font-size: 15px;
  font-weight: 600;
}
.pruebas {
  margin: 0 4px;
  color: var(--amber);
}
.error {
  margin: 0;
  color: var(--alert);
}
</style>
