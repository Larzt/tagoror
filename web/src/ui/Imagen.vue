<script setup lang="ts">
import { ref, watch } from 'vue';
import { useDatos } from '../stores/datos';

/// An image of images/, from the phone or from Drive. What goes in the slot is
/// shown until it arrives, and if it cannot.
const props = defineProps<{ nombre: string; alt: string }>();
const datos = useDatos();
const url = ref('');

watch(
  [() => props.nombre, () => datos.leidoEn, () => datos.conectado],
  async ([nombre], old) => {
    if (nombre !== old[0]) url.value = '';
    const found = nombre ? await datos.imagen(nombre) : '';
    if (nombre === props.nombre) url.value = found;
  },
  { immediate: true },
);
</script>

<template>
  <img v-if="url" :src="url" :alt="alt" />
  <slot v-else />
</template>
