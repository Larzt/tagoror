<script lang="ts">
/// The desktop's icons, on its 16-unit grid.
const ICONS = {
  notas: '<rect x="2" y="2" width="12" height="12" rx="3"/><path d="M5 6h6M5 9.5h4"/>',
  planner:
    '<rect x="2.4" y="3.4" width="11.2" height="10.6" rx="2.4"/><path d="M2.4 6.4h11.2M5 1.8v2.6M11 1.8v2.6M5.6 9.8h.01M9 9.8h.01"/>',
  seguimiento: '<path d="M3.8 13V9M8 13V5.6M12.2 13V2.4" stroke-width="1.8"/>',
  colecciones:
    '<rect x="2" y="3" width="3" height="10" rx=".8"/><rect x="6" y="2" width="3" height="11" rx=".8"/><path d="m10.4 3.7 2.5-.7 2.3 9.2-2.5.7z"/>',
  mas: '<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.8"/>',
  buscar: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2 13 13"/>',
  cerrar: '<path d="m4 4 8 8M12 4l-8 8"/>',
  ordenar: '<path d="M2.5 4h7M2.5 8h5M2.5 12h3M12 3v10M10 11l2 2 2-2"/>',
  pausa: '<path d="M5.6 3.6v8.8M10.4 3.6v8.8" stroke-width="2"/>',
  reanudar: '<path d="M5 3.2 12.4 8 5 12.8z" fill="currentColor"/>',
  detener: '<rect x="4" y="4" width="8" height="8" rx="1.4" fill="currentColor"/>',
  atras: '<path d="M10 3.6 5.6 8l4.4 4.4"/>',
  adelante: '<path d="M6 3.6 10.4 8 6 12.4"/>',
  abajo: '<path d="M3.6 6 8 10.4 12.4 6"/>',
  campana: '<path d="M3.4 10.2C4.6 9.4 4.6 6.8 4.6 6c0-3 6.8-3 6.8 0 0 .8 0 3.4 1.2 4.2zM6.4 12h3.2"/>',
  reloj: '<circle cx="8" cy="8" r="5.2"/><path d="M8 5.2V8l2.4 1.2"/>',
  crono: '<circle cx="8" cy="9" r="5"/><path d="M6.4 2.2h3.2M8 2.2V4M8 9l2.2-2.4"/>',
  tarta:
    '<rect x="2.4" y="7.4" width="11.2" height="6.4" rx="1.8"/><path d="M2.4 10.4h11.2M8 4.6v2.8M8 2.6v.4"/>',
  nube: '<path d="M4.6 11.8a2.7 2.7 0 0 1-.2-5.4 3.8 3.8 0 0 1 7.3.7 2.4 2.4 0 0 1-.2 4.7z"/>',
  imagen:
    '<rect x="2.2" y="3.2" width="11.6" height="9.6" rx="2.4"/><path d="m3.6 11.4 3.6-3.8 2.6 2.6 1.4-1.2 1.6 2.4M5.6 6h.01"/>',
  micro: '<rect x="6" y="2" width="4" height="7.4" rx="2"/><path d="M3.8 7.6a4.2 4.2 0 0 0 8.4 0M8 11.8V14"/>',
  enlace:
    '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.6.6M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.6-.6"/>',
  anadir: '<path d="M8 3v10M3 8h10" stroke-width="1.8"/>',
  borrar: '<path d="M3 4.4h10M6.4 4.2V2.6h3.2v1.6M4.4 4.6l.6 8.8h6l.6-8.8"/>',
  texto: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>',
  markdown:
    '<rect x="1.5" y="3.5" width="13" height="9" rx="2"/><path d="M3.8 10V6l1.6 2L7 6v4M11 6v4M9.6 8.6 11 10l1.4-1.4"/>',
  casilla: '<rect x="2.5" y="2.5" width="11" height="11" rx="3"/>',
  hecha: '<rect x="2.5" y="2.5" width="11" height="11" rx="3"/><path d="m5.4 8 2 2.2L11 5.6"/>',
};
export type NombreIcono = keyof typeof ICONS;
</script>

<script setup lang="ts">
withDefaults(defineProps<{ nombre: NombreIcono; lado?: number }>(), { lado: 24 });
</script>

<template>
  <svg
    aria-hidden="true"
    :width="lado"
    :height="lado"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    v-html="ICONS[nombre]"
  />
</template>

<style scoped>
svg {
  flex: none;
}
</style>
