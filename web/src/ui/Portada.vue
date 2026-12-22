<script setup lang="ts">
import type { Item } from '../model/collections';
import Imagen from './Imagen.vue';

defineProps<{ item: Item; grande?: boolean }>();
</script>

<template>
  <div class="portada" :class="{ grande }" :style="{ background: item.color }">
    <Imagen :nombre="item.cover" alt=""><template v-if="grande">{{ item.title }}</template></Imagen>
  </div>
</template>

<style scoped>
.portada {
  flex: none;
  width: 38px;
  height: 54px;
  border-radius: 5px;
  box-shadow: inset 3px 0 0 rgba(0, 0, 0, 0.18);
  color: #fff;
  font-size: 11px;
  line-height: 1.15;
  font-weight: 600;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.grande {
  width: 78px;
  height: 116px;
  padding: 9px 8px;
}
.grande:has(img) {
  padding: 0;
}
.portada :deep(img) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
