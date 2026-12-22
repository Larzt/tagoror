import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { AuthError, loadGis, requestToken } from '../google/auth';
import { Drive, DriveError, type DriveErrorCode, type DriveFile } from '../google/drive';
import { type Cached, type Problem, pull } from '../google/pull';
import * as db from '../local/db';
import { readBirthdays } from '../model/birthdays';
import { readCollections, readItems } from '../model/collections';
import { readCategories, readEvents } from '../model/events';
import type { Json } from '../model/json';
import { readAreas, readNotes } from '../model/notes';
import { readTimers } from '../model/timers';
import { isOpen, readProjects, readSessions } from '../model/tracking';

const REFRESH_MS = 60_000;
const IMAGES_AT_ONCE = 4;

function fileProblem(code: DriveErrorCode, name: string): string {
  switch (code) {
    case 'json-ilegible':
      return `${name} no se puede leer: el contenido está dañado.`;
    case 'falta-archivo':
      return `${name} no está en la carpeta Tagoror de Drive.`;
    case 'archivo-repetido':
      return `Hay más de un ${name} en la carpeta Tagoror.`;
    case 'sin-conexion':
      return `${name} no se ha podido descargar.`;
    default:
      return `Google Drive no ha dejado leer ${name}.`;
  }
}

function explain(e: unknown, account: string): string {
  if (e instanceof AuthError)
    switch (e.code) {
      case 'gis-no-carga':
        return 'No se pudo cargar el inicio de sesión de Google. Comprueba la conexión.';
      case 'ventana-bloqueada':
        return 'El navegador ha bloqueado la ventana de Google.';
      case 'ventana-cerrada':
        return 'La ventana de Google se cerró antes de terminar.';
      case 'permiso-denegado':
        return 'No se ha concedido el permiso de Drive.';
      default:
        return `Google no completó el inicio de sesión (${e.message}).`;
    }
  if (e instanceof DriveError)
    switch (e.code) {
      case 'token-caducado':
        return ''; // the reconnect notice already says it
      case 'sin-conexion':
        return 'No hay conexión con Google Drive.';
      case 'carpeta-no-visible':
        return `No se ve la carpeta Tagoror en la cuenta ${account || 'conectada'}. Comprueba que es la misma que usa el ordenador.`;
      case 'varias-carpetas':
        return `Hay ${e.message} carpetas llamadas Tagoror en Drive y no se puede saber cuál es la buena.`;
      default:
        return `Google Drive respondió con un error (${e.message}).`;
    }
  return `Error inesperado (${e instanceof Error ? e.message : String(e)}).`;
}

export const useDatos = defineStore('datos', () => {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  const cargado = ref(false);
  const googleListo = ref(false);
  const estado = ref<'parado' | 'esperando' | 'leyendo'>('parado');
  const conectado = ref(false);
  const error = ref('');
  const problemas = ref<Problem[]>([]);
  const cuenta = ref('');
  const leidoEn = ref(0);
  const files = shallowRef<ReadonlyMap<string, Cached>>(new Map());

  // Memory only, and out of the reactive state.
  let token = '';
  // Answers from an abandoned attempt are ignored.
  let attempt = 0;
  let forceChooser = false;

  const root = (name: string): Json => files.value.get(name)?.root ?? {};
  const hayDatos = computed(() => files.value.has('notes.json'));
  const notas = computed(() => readNotes(root('notes.json')));
  const areas = computed(() => readAreas(root('notes.json')));
  const temporizadores = computed(() => readTimers(root('notes.json')));
  const cumples = computed(() => readBirthdays(root('birthdays.json')));
  const eventos = computed(() => readEvents(root('events.json')));
  const categorias = computed(() => readCategories(root('events.json')));
  const proyectos = computed(() => readProjects(root('tracking.json')));
  const sesiones = computed(() => readSessions(root('tracking.json')));
  const abiertas = computed(() => sesiones.value.filter(isOpen));
  const colecciones = computed(() => readCollections(root('collections.json')));
  const elementos = computed(() => readItems(root('collections.json')));
  const avisos = computed(() => problemas.value.map((p) => fileProblem(p.code, p.name)));

  /// At start: what is on the phone, and Google's script for the button.
  async function preparar() {
    try {
      const { files: list, meta } = await db.load();
      files.value = new Map(list.map((f) => [f.name, f]));
      cuenta.value = meta?.account ?? '';
      leidoEn.value = meta?.readAt ?? 0;
    } catch {
      // Without local storage (private browsing) it still works while connected.
    }
    cargado.value = true;
    await prepararGoogle();
  }

  async function prepararGoogle() {
    if (!clientId || googleListo.value) return;
    try {
      await loadGis();
      googleListo.value = true;
    } catch {
      // Offline: said only if they try to connect.
    }
  }

  /// Nothing may be awaited before requestToken(): see loadGis().
  async function conectar() {
    error.value = '';
    if (!clientId) {
      error.value = 'Falta configurar VITE_GOOGLE_CLIENT_ID.';
      return;
    }
    if (!googleListo.value) {
      await prepararGoogle();
      error.value = googleListo.value
        ? 'Ya se puede conectar: vuelve a tocar el botón.'
        : explain(new AuthError('gis-no-carga'), '');
      return;
    }
    const mine = ++attempt;
    estado.value = 'esperando';
    try {
      const fresh = await requestToken(clientId, forceChooser ? '' : cuenta.value);
      if (mine !== attempt) return;
      token = fresh;
      forceChooser = false;
      conectado.value = true;
    } catch (e) {
      if (mine !== attempt) return;
      estado.value = 'parado';
      error.value = explain(e, '');
      return;
    }
    await leer();
  }

  /// Reads Drive again. What could not be read stays as it was.
  async function leer() {
    if (!conectado.value || estado.value === 'leyendo') return;
    const mine = ++attempt;
    error.value = '';
    estado.value = 'leyendo';
    let account = '';
    try {
      const drive = new Drive(token);
      account = await drive.account();
      const other = account !== cuenta.value;
      const known = other ? new Map<string, Cached>() : files.value;
      const got = await pull(drive, known);
      if (mine !== attempt) return;

      const next = new Map(known);
      for (const f of got.files) next.set(f.name, f);
      if (other) forgetUrls();
      files.value = next;
      cuenta.value = account;
      problemas.value = got.problems;
      if (!got.problems.length || other) leidoEn.value = got.problems.length ? 0 : Date.now();
      imageList = null;
      imageFolder = got.listing.get('images')?.find((f) => f.mimeType?.endsWith('.folder')) ?? null;
      await db
        .save(got.files, { account, readAt: leidoEn.value }, other)
        .then(() => navigator.storage?.persist?.())
        .catch(() => {
          error.value = 'No se han podido guardar las notas en el móvil: sin conexión no se verán.';
        });
    } catch (e) {
      if (mine !== attempt) return;
      if (e instanceof DriveError && e.code === 'token-caducado') desconectar();
      if (e instanceof DriveError && e.code === 'carpeta-no-visible') {
        // Usually the wrong account: let them pick another.
        desconectar();
        forceChooser = true;
      }
      error.value = explain(e, account);
    }
    if (mine === attempt) estado.value = 'parado';
  }

  function desconectar() {
    token = '';
    conectado.value = false;
  }

  /// When the app comes back to the front.
  function refrescar() {
    void prepararGoogle();
    if (conectado.value && Date.now() - leidoEn.value > REFRESH_MS) void leer();
  }

  /// Forgets everything on this phone. Drive is not touched.
  async function olvidar() {
    ++attempt;
    desconectar();
    await db.clear().catch(() => {});
    forgetUrls();
    files.value = new Map();
    problemas.value = [];
    cuenta.value = error.value = '';
    leidoEn.value = 0;
    estado.value = 'parado';
  }

  // Images: downloaded the first time they are shown, and kept.
  let imageFolder: DriveFile | null = null;
  let imageList: Promise<Map<string, DriveFile[]>> | null = null;
  const urls = new Map<string, { md5: string; url: string }>();
  let running = 0;
  const queue: (() => void)[] = [];

  function forgetUrls() {
    for (const { url } of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    imageFolder = imageList = null;
  }

  function listImages(drive: Drive): Promise<Map<string, DriveFile[]>> {
    if (!imageFolder) return Promise.resolve(new Map());
    imageList ??= drive.list(imageFolder.id).then((list) => {
      void db.keepImages(new Set(list.keys())).catch(() => {});
      return list;
    });
    return imageList;
  }

  /// An address for an image, or empty if it is neither here nor in Drive.
  async function imagen(name: string): Promise<string> {
    if (running >= IMAGES_AT_ONCE) await new Promise<void>((go) => queue.push(go));
    ++running;
    try {
      return await findImage(name);
    } catch {
      return urls.get(name)?.url ?? '';
    } finally {
      --running;
      queue.shift()?.();
    }
  }

  async function findImage(name: string): Promise<string> {
    const show = (md5: string, type: string, data: ArrayBuffer) => {
      const url = URL.createObjectURL(new Blob([data], { type }));
      urls.set(name, { md5, url });
      return url;
    };
    let there: DriveFile | undefined;
    let drive: Drive | null = null;
    if (conectado.value) {
      drive = new Drive(token);
      // Failing here only means showing the copy on the phone.
      there = await listImages(drive).then(
        (list) => list.get(name)?.[0],
        () => undefined,
      );
    }
    const same = (md5: string) => !there || !there.md5Checksum || there.md5Checksum === md5;
    const shown = urls.get(name);
    if (shown && same(shown.md5)) return shown.url;
    const kept = await db.image(name).catch(() => undefined);
    if (kept && same(kept.md5)) return show(kept.md5, kept.type, kept.data);
    if (!there || !drive) return '';
    const image = {
      name,
      md5: there.md5Checksum ?? '',
      type: there.mimeType ?? '',
      data: await drive.download(there),
    };
    void db.saveImage(image).catch(() => {});
    return show(image.md5, image.type, image.data);
  }

  return {
    cargado, estado, conectado, error, avisos, cuenta, leidoEn, hayDatos,
    notas, areas, temporizadores, cumples, eventos, categorias,
    proyectos, sesiones, abiertas, colecciones, elementos,
    preparar, conectar, leer, refrescar, olvidar, imagen,
  };
});
