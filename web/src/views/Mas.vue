<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { photoSizes } from '../local/db';
import { upcoming } from '../model/birthdays';
import { dayOf, relativeDay, timeLabel } from '../model/dates';
import { countdown, isRunning, remaining, timerState } from '../model/timers';
import type { Modo } from '../local/db';
import { useDatos } from '../stores/datos';
import AvisoSesion from '../ui/AvisoSesion.vue';
import Icono, { type NombreIcono } from '../ui/Icono.vue';
import { enlace } from '../ui/ruta';
import { ahora, hoy } from '../ui/tiempo';
import Revisar from './Revisar.vue';

const props = defineProps<{ pagina: string }>();
const TITLES: Record<string, string> = {
  temporizadores: 'Temporizadores',
  cumples: 'Cumpleaños',
  sincronizacion: 'Sincronización',
  avisos: 'Avisos',
  revisar: 'Cambios por revisar',
};
const datos = useDatos();
const confirmando = ref(false);
/// What the photos that are only here take.
const ocupan = ref('');
watchEffect(async () => {
  const n = datos.soloAqui.size;
  if (props.pagina !== 'sincronizacion' || !n) return void (ocupan.value = '');
  const { bytes } = await photoSizes().catch(() => ({ bytes: 0 }));
  const size = bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1).replace('.', ',')} MB`;
  ocupan.value = `${n}, ${size}`;
});
/// The mode waiting for a yes.
const activando = ref<Modo | null>(null);
const MODOS: { id: Modo; nombre: string; detalle: string }[] = [
  { id: 'lectura', nombre: 'Solo leer', detalle: 'No se escribe nada en Drive.' },
  {
    id: 'pruebas',
    nombre: 'Probar con una copia',
    detalle: 'Crea la carpeta Tagoror-pruebas con una copia de tus datos. El ordenador no la ve.',
  },
  {
    id: 'real',
    nombre: 'Editar mis notas',
    detalle: 'También el planner, el seguimiento y las colecciones. Los cambios llegan al ordenador; antes del primero se guarda una copia con fecha en Tagoror-copias.',
  },
];
function elegir(modo: Modo) {
  activando.value = null;
  if (modo === datos.modo) return;
  if (modo === 'real' || datos.porPerder) activando.value = modo;
  else void datos.cambiarModo(modo, 0);
}
function activar() {
  const modo = activando.value;
  activando.value = null;
  if (modo) void datos.cambiarModo(modo, datos.porPerder);
}
const titulo = computed(() => TITLES[props.pagina]);
const proximos = computed(() => upcoming(datos.cumples, hoy.value));

const leido = computed(() =>
  datos.leidoEn
    ? `${relativeDay(dayOf(datos.leidoEn), hoy.value).toLowerCase()} a las ${timeLabel(datos.leidoEn)}`
    : 'todavía no',
);
const resumenTimers = computed(
  () =>
    datos.temporizadores
      .slice(0, 2)
      .map((t) => `${t.name} ${countdown(remaining(t, ahora.value) || t.total)}`)
      .join(' · ') || 'Ninguno',
);
const resumenCumples = computed(() => {
  const next = proximos.value[0];
  if (!next) return 'Ninguno';
  return next.when === 'hoy' ? `Hoy: ${next.birthday.name}` : `${next.birthday.name}, ${next.when}`;
});
const filas = computed<{ ruta: string; icono: NombreIcono; color: string; detalle: string }[][]>(
  () => [
    [
      { ruta: 'temporizadores', icono: 'crono', color: '', detalle: resumenTimers.value },
      { ruta: 'cumples', icono: 'tarta', color: 'var(--alert)', detalle: resumenCumples.value },
    ],
    [
      {
        ruta: 'sincronizacion',
        icono: 'nube',
        color: datos.conectado ? 'var(--green)' : 'var(--amber)',
        detalle: `Google Drive · ${datos.conectado ? 'leído' : 'sin conectar, leído'} ${leido.value}`,
      },
      { ruta: 'avisos', icono: 'campana', color: '', detalle: 'Suenan en el ordenador' },
    ],
  ],
);

async function olvidar() {
  await datos.olvidar();
  location.hash = '';
}
</script>

<template>
  <div class="vista">
    <header v-if="titulo">
      <a class="volver" :href="enlace('mas')"><Icono nombre="atras" :lado="22" />Más</a>
    </header>
    <header v-else><h1>Más</h1></header>

    <main v-if="!titulo">
      <template v-for="(grupo, g) in filas" :key="g">
        <h2 v-if="g" class="rotulo">AJUSTES</h2>
        <nav class="grupo" :aria-label="g ? 'Ajustes' : 'Más secciones'">
          <a v-for="f in grupo" :key="f.ruta" :href="enlace('mas', f.ruta)">
            <Icono :nombre="f.icono" :style="{ color: f.color || 'var(--tab)' }" />
            <span><strong>{{ TITLES[f.ruta] }}</strong><small>{{ f.detalle }}</small></span>
            <Icono nombre="adelante" :lado="16" />
          </a>
        </nav>
      </template>
      <p class="pie">
        {{
          datos.modo === 'lectura'
            ? 'Ahora el móvil solo lee. Para cambiar cosas aquí, entra en Sincronización.'
            : 'Aquí se cambian las notas, el planner, el seguimiento y las colecciones. Lo demás, por ahora, en el ordenador.'
        }}
      </p>
    </main>

    <main v-else>
      <h1>{{ titulo }}</h1>

      <template v-if="pagina === 'temporizadores'">
        <section v-for="t in datos.temporizadores" :key="t.id" class="tarjeta timer">
          <span><strong>{{ t.name }}</strong><small>{{ timerState(t, ahora) }}</small></span>
          <div :class="{ vivo: isRunning(t, ahora) }">{{ countdown(remaining(t, ahora)) }}</div>
        </section>
        <p v-if="!datos.temporizadores.length" class="vacio">No hay temporizadores.</p>
        <p v-else class="pie">Se ven aquí, pero solo suenan en el ordenador.</p>
      </template>

      <template v-else-if="pagina === 'cumples'">
        <section v-for="c in proximos" :key="c.birthday.id" class="cumple">
          <span><strong>{{ c.birthday.name }}</strong><small>{{ c.detail }}</small></span>
          <em :class="{ hoy: c.when === 'hoy' }">{{ c.when }}</em>
        </section>
        <p v-if="!proximos.length" class="vacio">No hay cumpleaños.</p>
      </template>

      <Revisar v-else-if="pagina === 'revisar'" />

      <template v-else-if="pagina === 'sincronizacion'">
        <AvisoSesion />
        <dl class="tarjeta">
          <dt>Cuenta</dt><dd>{{ datos.cuenta || 'ninguna' }}</dd>
          <dt>Leído</dt><dd>{{ leido }}</dd>
          <dt>Sin subir</dt><dd>{{ datos.pendientes || 'nada' }}</dd>
          <template v-if="ocupan"><dt>Fotos solo aquí</dt><dd>{{ ocupan }}</dd></template>
        </dl>
        <button
          v-if="datos.conectado"
          class="secundario"
          :disabled="datos.estado === 'leyendo'"
          @click="datos.leer()"
        >
          {{ datos.estado === 'leyendo' ? 'Sincronizando…' : 'Sincronizar ahora' }}
        </button>
        <h2 class="rotulo">NOTAS EN ESTE MÓVIL</h2>
        <div class="grupo" role="radiogroup" aria-label="Notas en este móvil">
          <button
            v-for="m in MODOS"
            :key="m.id"
            role="radio"
            :aria-checked="datos.modo === m.id"
            :disabled="!datos.conectado || datos.estado !== 'parado'"
            @click="elegir(m.id)"
          >
            <i></i><span><strong>{{ m.nombre }}</strong><small>{{ m.detalle }}</small></span>
          </button>
        </div>
        <p v-if="!datos.conectado" class="pie">Conecta con Drive para cambiarlo.</p>
        <section v-if="activando" class="tarjeta">
          <p v-if="datos.porPerder" class="texto aviso">
            Hay {{ datos.resumenPorPerder }}. Si cambias de modo ahora, se {{ datos.porPerder === 1 ? 'perderá' : 'perderán' }}.
            Para conservarlos, cancela y {{ datos.pendientes ? 'pulsa «Sincronizar ahora»' : 'revísalos' }}.
          </p>
          <p v-if="activando === 'real'" class="texto">
            A partir de ahora, lo que cambies aquí cambia también en el ordenador.
            {{ datos.modo === 'pruebas' ? 'Lo que has hecho en las pruebas se queda en su carpeta.' : '' }}
          </p>
          <div class="botones">
            <button class="secundario" @click="activando = null">Cancelar</button>
            <button class="secundario" :class="{ peligro: datos.porPerder }" @click="activar">
              {{ datos.porPerder ? 'Perderlos y cambiar' : activando === 'real' ? 'Activar' : 'Cambiar' }}
            </button>
          </div>
        </section>
        <p class="pie">
          Google pide conectar de nuevo cada vez que abres la app o al cabo de una hora. Hasta
          entonces ves la copia guardada aquí. Las imágenes se guardan la primera vez que las abres.
        </p>
        <button v-if="!confirmando" class="secundario peligro" @click="confirmando = true">
          Quitar mis datos de este móvil
        </button>
        <section v-else class="tarjeta">
          <p class="texto">
            Se borra la copia de este móvil. En Drive y en el ordenador no cambia nada.
            <strong v-if="datos.porPerder" class="aviso">Hay {{ datos.resumenPorPerder }}: se {{ datos.porPerder === 1 ? 'perderá' : 'perderán' }}.</strong>
          </p>
          <div class="botones">
            <button class="secundario" @click="confirmando = false">Cancelar</button>
            <button class="secundario peligro" @click="olvidar">
              {{ datos.porPerder ? 'Perderlos y quitar' : 'Quitar' }}
            </button>
          </div>
        </section>
      </template>

      <template v-else>
        <p class="texto">Por ahora este móvil no avisa de nada: los avisos suenan en el ordenador.</p>
        <p class="texto">
          Si en el ordenador sincronizas el planificador con Google Calendar, la app de Google
          Calendar puede avisarte aquí de esos eventos.
        </p>
        <p class="texto">
          Las notas de tipo recordatorio, los temporizadores y los cumpleaños no se envían a Google
          Calendar: solo suenan en el ordenador.
        </p>
      </template>
    </main>
  </div>
</template>

<style scoped>
main > h1 {
  margin: 0 4px 6px;
  font-size: 26px;
  line-height: 34px;
}
.grupo {
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card);
}
.grupo a {
  min-height: 62px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 14px;
  color: var(--fg);
}
.grupo a + a {
  border-top: 1px solid var(--hair);
}
.grupo button {
  width: 100%;
  min-height: 62px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  border: 0;
  background: none;
  text-align: left;
}
.grupo button + button {
  border-top: 1px solid var(--hair);
}
.grupo i {
  flex: none;
  width: 20px;
  height: 20px;
  border: 1.5px solid #7b808b;
  border-radius: 50%;
}
.grupo button[aria-checked='true'] i {
  border: 6px solid var(--accent);
}
.grupo a > svg:last-child {
  color: var(--muted);
}
span {
  flex: 1;
  min-width: 0;
}
span strong {
  display: block;
  font-size: 16px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
small {
  display: block;
  font-size: 13px;
  line-height: 18px;
  color: var(--soft);
}
.pie {
  margin: 6px 4px 0;
  font-size: 14px;
  line-height: 21px;
  color: var(--soft);
}
.timer,
.cumple {
  display: flex;
  align-items: center;
  gap: 12px;
}
.timer div {
  font: 400 24px var(--mono);
  color: var(--soft);
}
.timer .vivo {
  color: var(--link);
}
.cumple {
  min-height: 58px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--hair);
}
.cumple em {
  font: 400 13px var(--mono);
  color: var(--soft);
}
.cumple .hoy {
  color: var(--alert);
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px 16px;
  margin: 0;
  font-size: 15px;
}
dt {
  color: var(--muted);
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.aviso {
  color: var(--amber);
}
.aviso + .texto {
  margin-top: 10px;
}
.peligro {
  color: var(--alert);
}
.botones {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
</style>
