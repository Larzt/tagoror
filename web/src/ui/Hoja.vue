<script setup lang="ts">
import { onMounted, ref } from 'vue';
import Icono from './Icono.vue';

/// A sheet from the bottom, for the details of something.
defineProps<{ titulo: string }>();
const emit = defineEmits<{ cerrar: [] }>();
const dialog = ref<HTMLDialogElement | null>(null);
onMounted(() => dialog.value?.showModal());
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" :aria-label="titulo" @close="emit('cerrar')" @click.self="dialog?.close()">
      <div class="hoja">
        <header>
          <h2>{{ titulo }}</h2>
          <button class="icono" aria-label="Cerrar" @click="dialog?.close()">
            <Icono nombre="cerrar" />
          </button>
        </header>
        <slot />
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog {
  width: 100%;
  max-width: 560px;
  max-height: 85dvh;
  margin: auto auto 0;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.13);
  border-bottom: 0;
  border-radius: 20px 20px 0 0;
  background: #1c1f26;
  color: var(--fg);
  overflow-y: auto;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: rgba(0, 0, 0, 0.55);
}
.hoja {
  padding: 12px 20px calc(env(safe-area-inset-bottom) + 24px);
}
header {
  display: flex;
  align-items: flex-start;
  margin-right: -10px;
}
h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding-top: 8px;
  font-size: 20px;
  line-height: 28px;
  overflow-wrap: anywhere;
}
</style>
