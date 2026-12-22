import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { AuthError, loadGis, requestToken } from '../google/auth';
import { Drive, DriveError, type DriveErrorCode, type DriveFile } from '../google/drive';
import { type Cached, type Problem, pull } from '../google/pull';
import { backUp, prepareTests, pushNotes, TEST_FOLDER } from '../google/push';
import * as db from '../local/db';
import type { Modo } from '../local/db';
import { readBirthdays } from '../model/birthdays';
import { readCollections, readItems } from '../model/collections';
import { dayOf, timeLabel } from '../model/dates';
import { createNote, deleteNote, type NewNote, patchNote } from '../model/edit';
import { readCategories, readEvents } from '../model/events';
import { type Json, objects, str } from '../model/json';
import { applyOps, type Op, reopen, settle } from '../model/merge';
import { readAreas, readNotes } from '../model/notes';
import { readTimers } from '../model/timers';
import { isOpen, readProjects, readSessions } from '../model/tracking';

const REFRESH_MS = 60_000;
const IMAGES_AT_ONCE = 4;
/// Changes close together go up in one go.
const UPLOAD_AFTER_MS = 1500;
const RETRY_MS = 30_000;
/// How long an uploaded change is kept, to put it back if a computer that was
/// halfway through its own pass writes over it.
const KEEP_MS = 30 * 86_400_000;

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
      case 'json-ilegible':
      case 'falta-archivo':
        return fileProblem(e.code, e.message);
      case 'varias-carpetas':
        return `Hay ${e.message} carpetas con el mismo nombre que Tagoror en Drive y no se puede saber cuál es la buena.`;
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
  /// The last change made here to each note, uploaded or not.
  const ops = shallowRef<ReadonlyMap<string, Op>>(new Map());
  const modo = ref<Modo>('lectura');
  const cambiando = ref(false);
  /// The account just signed in with, when changes of the previous one would be lost.
  const otraCuenta = ref('');
  let backedUp = 0;

  // Memory only, and out of the reactive state.
  let token = '';
  // Answers from an abandoned attempt are ignored.
  let attempt = 0;
  let forceChooser = false;

  const root = (name: string): Json => files.value.get(name)?.root ?? {};
  const hayDatos = computed(() => files.value.has('notes.json'));
  /// What Drive had, with what was changed here on top.
  const raiz = computed(() => applyOps(root('notes.json'), ops.value.values()));
  const notas = computed(() => readNotes(raiz.value));
  const areas = computed(() => readAreas(raiz.value));
  const temporizadores = computed(() => readTimers(raiz.value));
  const cumples = computed(() => readBirthdays(root('birthdays.json')));
  const eventos = computed(() => readEvents(root('events.json')));
  const categorias = computed(() => readCategories(root('events.json')));
  const proyectos = computed(() => readProjects(root('tracking.json')));
  const sesiones = computed(() => readSessions(root('tracking.json')));
  const abiertas = computed(() => sesiones.value.filter(isOpen));
  const colecciones = computed(() => readCollections(root('collections.json')));
  const elementos = computed(() => readItems(root('collections.json')));
  const avisos = computed(() => problemas.value.map((p) => fileProblem(p.code, p.name)));

  const pendientes = computed(() => [...ops.value.values()].filter((op) => !op.sent).length);
  const editable = computed(() => modo.value !== 'lectura' && hayDatos.value && !cambiando.value);

  /// At start: what is on the phone, and Google's script for the button.
  async function preparar() {
    try {
      const { files: list, meta, ops: changes } = await db.load();
      ops.value = new Map(changes.map((op) => [op.key, op]));
      modo.value = meta?.modo ?? 'lectura';
      backedUp = meta?.backedUp ?? 0;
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

  /// Reads Drive again and uploads what was changed here. What could not be read
  /// stays as it was, and nothing is uploaded over it.
  ///
  /// `target` is the mode to end up in: it only changes along with the data, so
  /// what is on screen always belongs to the folder that is written to.
  ///
  /// `discard` is how many waiting changes the user has agreed to lose by moving to
  /// another account or folder; with more than those, it stops and asks.
  async function leer(target: Modo = modo.value, discard = 0) {
    if (!conectado.value || estado.value === 'leyendo') return;
    clearTimeout(timer);
    const mine = ++attempt;
    error.value = otraCuenta.value = '';
    estado.value = 'leyendo';
    let account = '';
    try {
      const drive = new Drive(token);
      account = await drive.account();
      const otherAccount = account !== cuenta.value;
      // Writing was allowed for one account, not for whichever comes next.
      if (otherAccount) target = 'lectura';
      const asks = () => {
        if ((!otherAccount && target === modo.value) || pendientes.value <= discard) return false;
        if (otherAccount) otraCuenta.value = account;
        else error.value = 'Hay cambios sin subir: confirma antes de cambiar.';
        estado.value = 'parado';
        return true;
      };
      if (asks()) return;
      if (target === 'pruebas' && target !== modo.value) await prepareTests(drive);
      if (mine !== attempt) return;
      const other = otherAccount || target !== modo.value;
      const known = other ? new Map<string, Cached>() : files.value;
      const got = await pull(drive, known, target === 'pruebas' ? TEST_FOLDER : undefined);
      if (mine !== attempt) return;
      if (asks()) return;

      const next = new Map(known);
      for (const f of got.files) next.set(f.name, f);
      if (other) forgetUrls();
      if (other) {
        ops.value = new Map();
        backedUp = 0;
      }
      files.value = next;
      modo.value = target;
      cuenta.value = account;
      problemas.value = got.problems;
      if (!got.problems.length || other) leidoEn.value = got.problems.length ? 0 : Date.now();
      imageList = null;
      imageFolder = got.listing.get('images')?.find((f) => f.mimeType?.endsWith('.folder')) ?? null;
      const saved = await db
        .save(got.files, meta(), other)
        .then(() => navigator.storage?.persist?.())
        .then(() => true)
        .catch(() => false);
      if (mine !== attempt) return;

      const file = got.listing.get('notes.json')?.[0];
      if (target !== 'lectura' && file && !got.problems.some((p) => p.name === 'notes.json'))
        await subir(drive, file, got.listing, mine);
      if (mine !== attempt) return;
      if (!saved)
        error.value = 'No se han podido guardar las notas en el móvil: sin conexión no se verán.';
    } catch (e) {
      if (mine !== attempt) return;
      if (e instanceof DriveError && e.code === 'token-caducado') desconectar();
      if (e instanceof DriveError && e.code === 'carpeta-no-visible' && modo.value === 'pruebas' && target === 'pruebas') {
        estado.value = 'parado';
        error.value = `La carpeta ${TEST_FOLDER} ya no está en Drive. Vuelve a «Solo leer» en Sincronización.`;
        return;
      }
      if (e instanceof DriveError && e.code === 'carpeta-no-visible') {
        // Usually the wrong account: let them pick another.
        desconectar();
        forceChooser = true;
      }
      error.value = explain(e, account);
    }
    if (mine !== attempt) return;
    estado.value = 'parado';
    // Something was changed while this was running.
    if (pendientes.value && !error.value && !avisos.value.length) programar();
  }

  const meta = (): db.Meta => ({
    account: cuenta.value,
    readAt: leidoEn.value,
    modo: modo.value,
    backedUp,
  });

  async function subir(
    drive: Drive,
    file: DriveFile,
    listing: Map<string, DriveFile[]>,
    mine: number,
  ) {
    const read = files.value.get('notes.json')!;
    // What a computer wrote over shows as waiting until it is back.
    const { batch, expired } = reopen(read.root, [...ops.value.values()], Date.now(), KEEP_MS);
    ops.value = new Map(batch.map((op) => [op.key, op]));
    void db.saveOps([], expired).catch(() => {});
    const { file: after, confirmed } = await pushNotes(drive, file, read, batch, async () => {
      if (modo.value !== 'real' || backedUp) return;
      const now = Date.now();
      await backUp(drive, listing, `${dayOf(now)} ${timeLabel(now).replace(':', '.')}`);
      backedUp = now;
      await db.save([], meta(), false).catch(() => {});
    });
    if (mine !== attempt) return;

    files.value = new Map(files.value).set(after.name, after);
    if (confirmed) {
      const done = settle(ops.value, batch, after.root, Date.now());
      ops.value = done.ops;
      await db.saveOps(done.arrived, done.dropped).catch(() => {});
    } else {
      const waiting = reopen(after.root, [...ops.value.values()], Date.now(), KEEP_MS).batch;
      ops.value = new Map(waiting.map((op) => [op.key, op]));
      await db.saveOps(waiting).catch(() => {});
      error.value =
        'Otro equipo está cambiando las notas a la vez. Tus cambios siguen pendientes y se volverá a intentar.';
      programar(RETRY_MS);
    }
    await db.save([after], meta(), false).catch(() => {});
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function programar(ms = UPLOAD_AFTER_MS) {
    clearTimeout(timer);
    if (conectado.value) timer = setTimeout(() => void leer(), ms);
  }

  function anotar(op: Op | null) {
    if (!op || !editable.value) return;
    ops.value = new Map(ops.value).set(op.key, op);
    void db.saveOps([op]).catch(() => {
      error.value = 'El cambio no se ha podido guardar en el móvil. No cierres la app hasta que se suba.';
    });
    programar();
  }

  /// A note as it is in the file, for the editor.
  const bruta = (id: string): Json | undefined =>
    objects(raiz.value.notes).find((n) => str(n.id) === id);
  /// `base` stands in for a note that was deleted elsewhere while it was edited.
  function cambiarNota(id: string, patch: (note: Json) => Json, base?: Json) {
    const note = bruta(id) ?? base;
    if (note) anotar(patchNote(note, patch(note), Date.now()));
  }
  const crearNota = (n: NewNote) => anotar(createNote(n, crypto.randomUUID(), Date.now()));
  function borrarNota(id: string) {
    const note = bruta(id);
    if (note) anotar(deleteNote(note, Date.now()));
  }

  /// Another folder, or writing or not. `discard` as in leer().
  async function cambiarModo(target: Modo, discard: number) {
    if (!conectado.value || estado.value !== 'parado' || target === modo.value) return;
    cambiando.value = true;
    await leer(target, discard);
    cambiando.value = false;
  }

  /// Answer to `otraCuenta`: lose those changes, or go back to their account.
  function resolverCuenta(discard: number) {
    if (discard) return leer(modo.value, discard);
    otraCuenta.value = '';
    desconectar();
    forceChooser = true;
  }

  function desconectar() {
    token = '';
    conectado.value = false;
  }

  /// When the app comes back to the front.
  function refrescar() {
    void prepararGoogle();
    if (conectado.value && (pendientes.value || Date.now() - leidoEn.value > REFRESH_MS)) void leer();
  }

  /// When it goes to the back: iOS leaves a few seconds, enough to try.
  function despedir() {
    if (pendientes.value) void leer();
  }

  /// Forgets everything on this phone. Drive is not touched.
  async function olvidar() {
    ++attempt;
    clearTimeout(timer);
    desconectar();
    ops.value = new Map();
    modo.value = 'lectura';
    backedUp = 0;
    await db.clear().catch(() => {});
    forgetUrls();
    files.value = new Map();
    problemas.value = [];
    cuenta.value = error.value = otraCuenta.value = '';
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
    modo, cambiando, pendientes, editable, otraCuenta,
    preparar, conectar, leer, refrescar, despedir, olvidar, imagen,
    bruta, crearNota, cambiarNota, borrarNota, cambiarModo, resolverCuenta,
  };
});
