import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { olvidarDejadas } from '../ui/dejadas';
import { AuthError, loadGis, requestToken } from '../google/auth';
import { Drive, DriveError, type DriveErrorCode, type DriveFile, ROOT_FOLDER } from '../google/drive';
import { photoFolder, uploadPhoto } from '../google/photos';
import { type Cached, type Problem, pull } from '../google/pull';
import { backUp, prepareTests, pushChanges, TEST_FOLDER, worldOf } from '../google/push';
import * as db from '../local/db';
import type { Modo } from '../local/db';
import { readBirthdays } from '../model/birthdays';
import { type Collection, readCollections, readItems, statePatch } from '../model/collections';
import { dayOf, timeLabel } from '../model/dates';
import { createNote, deleteElement, deleteEvent, deleteNote, type NewNote, patchElement, patchNote, putEvent, putOf } from '../model/edit';
import {
  type Draft as EventDraft,
  donePatch,
  eventIn,
  lockOf,
  newEvent,
  patched,
  writableCalendars,
} from '../model/eventform';
import { type PlannerEvent, readCategories, readEvents } from '../model/events';
import { type Json, objects, str } from '../model/json';
import {
  absorb,
  adoptBases,
  alive,
  applyOps,
  COLLECTIONS,
  elementOf,
  EVENTS,
  filesOf,
  keyFor,
  type Loss,
  lossesOf,
  noteWritten,
  NOTES,
  type Op,
  type Pic,
  type Prefix,
  recover,
  reopen,
  settle,
  shown,
  standing,
  TRACKING,
  unseen,
  unseenEvent,
} from '../model/merge';
import { readAreas, readNotes } from '../model/notes';
import {
  addPic,
  imagesOf,
  joinLosses,
  picKey,
  pictureName,
  recoverPics,
  removePic,
  suffixOf,
} from '../model/pictures';
import {
  closePatch,
  newSession,
  pausePatch,
  resumePatch,
  startSession,
  stopPatch,
} from '../model/session';
import { readTimers } from '../model/timers';
import { isOpen, readProjects, readSessions } from '../model/tracking';
import { prepararFoto } from '../ui/foto';

const REFRESH_MS = 60_000;
const IMAGES_AT_ONCE = 4;
/// Changes close together go up in one go.
const UPLOAD_AFTER_MS = 1500;
const RETRY_MS = 30_000;
/// How long an uploaded change is kept, to put it back if a computer that was
/// halfway through its own pass writes over it.
const KEEP_MS = 30 * 86_400_000;
/// Copies are made again before writing to files that were not written to before.
const BACKUP_FOR = '4B';

const FOTO_PERDIDA = 'El móvil ha borrado alguna foto que no se había subido. Vuelve a añadirla.';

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
      case 'drive-lleno':
        return 'Tu Google Drive está lleno: las fotos siguen en el móvil, sin subir.';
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
  /// The last change made here to each thing, uploaded or not.
  const ops = shallowRef<ReadonlyMap<string, Op>>(new Map());
  /// Versions that lost against another device, until the user decides.
  const perdidas = shallowRef<Loss[]>([]);
  const modo = ref<Modo>('lectura');
  const cambiando = ref(false);
  /// The account just signed in with, when changes of the previous one would be lost.
  const otraCuenta = ref('');
  const permitidos = ref<string[]>([]);
  let backedUp = 0;

  // Memory only, and out of the reactive state.
  let token = '';
  // Answers from an abandoned attempt are ignored.
  let attempt = 0;
  let forceChooser = false;

  const root = (name: string): Json => files.value.get(name)?.root ?? {};
  const hayDatos = computed(() => files.value.has(NOTES));
  /// What Drive had, with what was changed here on top.
  const mundo = computed(() => alive(applyOps(worldOf(files.value), shown(ops.value.values()))));
  /// The same without the images added or taken out here, which are changes apart: what a
  /// change to a note is made on must not name a file that is not in Drive.
  const mundoSinFotos = computed(() => {
    const rest = [...ops.value.values()].filter((op) => op.kind !== 'pic');
    return rest.length === ops.value.size ? mundo.value : alive(applyOps(worldOf(files.value), rest));
  });
  const raiz = computed(() => mundo.value[NOTES] ?? {});
  const raizSeguimiento = computed(() => mundo.value[TRACKING] ?? {});
  const raizColecciones = computed(() => mundo.value[COLLECTIONS] ?? {});
  const raizEventos = computed(() => mundo.value[EVENTS] ?? {});
  const notas = computed(() => readNotes(raiz.value));
  const areas = computed(() => readAreas(raiz.value));
  const temporizadores = computed(() => readTimers(raiz.value));
  const cumples = computed(() => readBirthdays(root('birthdays.json')));
  const eventos = computed(() => readEvents(raizEventos.value));
  const categorias = computed(() => readCategories(raizEventos.value));
  const proyectos = computed(() => readProjects(raizSeguimiento.value));
  const sesiones = computed(() => readSessions(raizSeguimiento.value));
  const abiertas = computed(() => sesiones.value.filter(isOpen));
  const colecciones = computed(() => readCollections(raizColecciones.value));
  const elementos = computed(() => readItems(raizColecciones.value));
  const avisos = computed(() => problemas.value.map((p) => fileProblem(p.code, p.name)));

  const pendientes = computed(() => [...ops.value.values()].filter((op) => !op.sent).length);
  const fotos = computed(() => [...ops.value.values()].filter((op): op is Pic => op.kind === 'pic'));
  /// The images still to be uploaded, and those there is no other copy of: also the ones of
  /// a note that was deleted elsewhere.
  const sinSubir = computed(() => new Set(fotos.value.filter((op) => !op.ready).map((op) => op.name)));
  const soloAqui = computed(
    () =>
      new Set([
        ...fotos.value.filter((op) => !op.ready && !op.from).map((op) => op.name),
        ...perdidas.value.flatMap((l) => l.photos ?? []),
      ]),
  );
  const preparando = ref('');
  /// What went wrong with a photo. It stays until it is closed: the next read does not fix it.
  const avisoFotos = ref('');
  /// What moving to another account or folder would lose, and how to say it.
  const porPerder = computed(() => pendientes.value + perdidas.value.length);
  const resumenPorPerder = computed(() => {
    const [n, m] = [pendientes.value, perdidas.value.length];
    const waiting = n ? `${n} ${n === 1 ? 'cambio' : 'cambios'} sin subir` : '';
    const review = m ? `${m} ${n ? '' : m === 1 ? 'cambio ' : 'cambios '}por revisar` : '';
    const k = soloAqui.value.size;
    const photos = k ? `, con ${k} ${k === 1 ? 'foto que solo está' : 'fotos que solo están'} en este móvil` : '';
    return [waiting, review].filter(Boolean).join(' y ') + photos;
  });
  const editable = computed(() => modo.value !== 'lectura' && hayDatos.value && !cambiando.value);
  /// Without its file in Drive there is nowhere to write: the desktop creates it.
  const seguimientoEditable = computed(() => editable.value && files.value.has(TRACKING));
  const coleccionesEditable = computed(() => editable.value && files.value.has(COLLECTIONS));

  const eventosEditable = computed(() => editable.value && files.value.has(EVENTS));
  /// The Google calendars whose events can be changed here.
  const escribibles = computed(() =>
    writableCalendars(eventos.value, cuenta.value, permitidos.value),
  );

  /// At start: what is on the phone, and Google's script for the button.
  async function preparar() {
    try {
      const { files: list, meta, ops: all, losses, photos } = await db.load();
      const has = new Set(photos);
      const broken = all.filter((op) => op.kind === 'pic' && !op.ready && !op.from && !has.has(op.name));
      const kept = all.filter((op) => !broken.includes(op));
      if (broken.length) {
        avisoFotos.value = FOTO_PERDIDA;
        void db.saveOps([], broken).catch(() => {});
      }
      const changes = adoptBases(kept, worldOf(new Map(list.map((f) => [f.name, f]))), meta?.readAt ?? 0);
      ops.value = new Map(changes.map((op) => [op.key, op]));
      perdidas.value = losses.sort((a, b) => b.at - a.at);
      soltarFotos(photos);
      // Before anything is read over what they were made on.
      const adopted = changes.filter((op, k) => op !== kept[k]);
      if (adopted.length) void db.saveOps(adopted).catch(() => {});
      modo.value = meta?.modo ?? 'lectura';
      backedUp = meta?.backedUpFor === BACKUP_FOR ? (meta.backedUp ?? 0) : 0;
      files.value = new Map(list.map((f) => [f.name, f]));
      cuenta.value = meta?.account ?? '';
      permitidos.value = meta?.calendars ?? [];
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
        if ((!otherAccount && target === modo.value) || porPerder.value <= discard) return false;
        if (otherAccount) otraCuenta.value = account;
        else error.value = `Hay ${resumenPorPerder.value}: confirma antes de cambiar.`;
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
        perdidas.value = [];
        backedUp = 0;
      }
      files.value = next;
      modo.value = target;
      if (otherAccount) permitidos.value = [];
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

      if (target !== 'lectura') await subir(drive, got.listing, mine);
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
    // Something was changed while this was running. What belongs to a file that cannot be
    // read waits for the next read.
    const damaged = new Set(problemas.value.map((p) => p.name));
    const ready = [...ops.value.values()].some(
      (op) => !op.sent && !filesOf(op).some((name) => damaged.has(name)),
    );
    if (ready && !error.value) programar();
  }

  const meta = (): db.Meta => ({
    account: cuenta.value,
    readAt: leidoEn.value,
    modo: modo.value,
    backedUp,
    backedUpFor: BACKUP_FOR,
    calendars: [...permitidos.value],
  });

  /// First what does not wait for any photo; then the photos, and their names.
  async function subir(drive: Drive, listing: Map<string, DriveFile[]>, mine: number) {
    await subirArchivos(drive, listing, mine);
    if (mine !== attempt) return;
    const some = await subirFotos(drive, mine);
    if (mine === attempt && some) await subirArchivos(drive, listing, mine);
  }

  /// The photos of the notes that are in Drive, one by one. Whether any got there.
  async function subirFotos(drive: Drive, mine: number): Promise<boolean> {
    const world = worldOf(files.value);
    const waiting = fotos.value.filter((op) => !op.ready && !op.out && elementOf(world, keyFor('n', op.note)));
    if (!waiting.length) return false;
    imageFolder ??= await photoFolder(drive, modo.value === 'pruebas' ? TEST_FOLDER : ROOT_FOLDER);
    const list = await listImages(drive);
    let some = false;
    for (const { key } of waiting) {
      if (mine !== attempt) return false;
      let op = ops.value.get(key);
      if (op?.kind !== 'pic' || op.out || op.ready) continue;
      const { name } = op;
      // Somebody else's file with that name: this one, never uploaded, takes another.
      if (!op.file && list.has(op.name)) op = await renombrar(op, (n) => list.has(n));
      if (op.name !== name && !ops.value.has(op.key)) continue;
      const source = op.from ? list.get(op.from)?.[0] : await db.photo(op.name);
      if (mine !== attempt) return false;
      if (!source) {
        quitarCambio(op);
        avisoFotos.value = op.from
          ? 'Una imagen de la nota recuperada ya no está en Drive y se ha quedado sin ella.'
          : FOTO_PERDIDA;
        continue;
      }
      if (!op.file) {
        const next = cambiarFoto(op.key, { file: await drive.newId() });
        if (!next) continue;
        op = next;
        await db.saveOps([op]).catch(() => {});
      }
      let file: DriveFile;
      try {
        file = await uploadPhoto(drive, imageFolder.id, { ...op, file: op.file! }, source);
      } catch (e) {
        if (!(e instanceof DriveError) || ['token-caducado', 'sin-conexion'].includes(e.code)) throw e;
        if (mine !== attempt) return false;
        // Deleted in Drive by hand after arriving: the next try makes another.
        if (e.code === 'falta-archivo') cambiarFoto(op.key, { file: undefined });
        error.value = explain(e, cuenta.value);
        break;
      }
      if (mine !== attempt) return false;
      list.set(op.name, [file]);
      const ready = cambiarFoto(op.key, { ready: true });
      if (!ready) soltarFotos([op.name]);
      else await db.photoArrived(ready, op.name, file.md5Checksum ?? '').catch(() => {});
      some = true;
    }
    return some;
  }
  /// If it is still waiting: its user may have taken it out meanwhile.
  function cambiarFoto(key: string, patch: Partial<Pic>): Pic | undefined {
    const op = ops.value.get(key);
    if (op?.kind !== 'pic' || op.out) return undefined;
    const next = { ...op, ...patch };
    ops.value = new Map(ops.value).set(key, next);
    return next;
  }
  async function renombrar(op: Pic, taken: (name: string) => boolean): Promise<Pic> {
    const name = pictureName(op.note, op.updated, (n) => taken(n) || usado(n), suffixOf(op.name));
    const next = { ...op, name, key: picKey(name) };
    await db.renamePhoto(op, next, op.name, name);
    const all = new Map(ops.value);
    const waiting = all.delete(op.key);
    if (waiting) all.set(next.key, next);
    ops.value = all;
    // Taken out meanwhile: the other name goes too.
    if (!waiting) quitarCambio(next);
    return next;
  }
  function quitarCambio(op: Pic) {
    const next = new Map(ops.value);
    next.delete(op.key);
    ops.value = next;
    void db.saveOps([], [op]).catch(() => {});
    soltarFotos([op.name]);
  }
  /// Forgets the bytes of these, unless something still needs them.
  function soltarFotos(names: string[]) {
    const free = names.filter((name) => !soloAqui.value.has(name));
    void db.dropPhotos(free).catch(() => {});
  }

  /// Each file on its own: one that cannot be read does not stop the others.
  async function subirArchivos(drive: Drive, listing: Map<string, DriveFile[]>, mine: number) {
    const damaged = new Set(problemas.value.map((p) => p.name));
    const writable = new Map<string, DriveFile>();
    for (const [name, [file]] of listing) if (file && !damaged.has(name)) writable.set(name, file);

    const read = files.value;
    // What a computer wrote over shows as waiting until it is back.
    const { batch, expired } = reopen(worldOf(read), [...ops.value.values()], Date.now(), KEEP_MS);
    ops.value = new Map(batch.map((op) => [op.key, op]));
    void db.saveOps([], expired).catch(() => {});
    const got = await pushChanges(drive, writable, read, batch, async () => {
      if (modo.value !== 'real' || backedUp) return;
      const now = Date.now();
      await backUp(drive, listing, `${dayOf(now)} ${timeLabel(now).replace(':', '.')}`);
      backedUp = now;
      await db.save([], meta(), false).catch(() => {});
    }, {
      writing: async (about) => {
        if (mine !== attempt) return;
        ops.value = noteWritten(ops.value, about);
        await db.saveOps(about.map((op) => ops.value.get(op.key)).filter((op) => op !== undefined)).catch(() => {});
      },
      replaced: (losses) => {
        if (mine === attempt) guardar([], [], losses);
      },
    });
    if (mine !== attempt) return;

    files.value = got.files;
    const world = worldOf(got.files);
    const taught = absorb(ops.value, got.batch, got.learned);
    const done = settle(taught.ops, taught.batch, world, got.confirmed, Date.now());
    const left = reopen(world, [...done.ops.values()], Date.now(), KEEP_MS).batch;
    ops.value = new Map(left.map((op) => [op.key, op]));
    await guardar(left, done.dropped, done.losses);
    soltarFotos(done.dropped.flatMap((op) => (op.kind === 'pic' ? [op.name] : [])));
    if (got.failed[0]) {
      error.value = explain(got.failed[0], cuenta.value);
    } else if (batch.some((op) => filesOf(op).some((f) => writable.has(f) && read.has(f) && !got.confirmed.has(f)))) {
      error.value =
        'Otro equipo está cambiando los datos a la vez. Tus cambios siguen pendientes y se volverá a intentar.';
      programar(RETRY_MS);
    }
    const changed = [...got.files.values()].filter((f) => read.get(f.name) !== f);
    if (changed.length) await db.save(changed, meta(), false).catch(() => {});
  }

  /// On the phone, what lost along with the changes that go.
  function guardar(put: Op[], drop: Op[], losses: Loss[]): Promise<void> {
    // The photos of a deleted note, with the note.
    losses = joinLosses(perdidas.value, losses);
    if (losses.length) {
      const ids = new Set(losses.map((l) => l.id));
      perdidas.value = [...losses, ...perdidas.value.filter((l) => !ids.has(l.id))];
    }
    return db.saveOps(put, drop, losses).catch(() => {
      if (losses.length)
        error.value = 'Hay cambios por revisar que no se han podido guardar en el móvil. Revísalos antes de cerrar la app.';
    });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function programar(ms = UPLOAD_AFTER_MS) {
    clearTimeout(timer);
    if (conectado.value) timer = setTimeout(() => void leer(), ms);
  }

  function anotar(...made: (Op | null)[]) {
    const list = made.filter((op) => op !== null);
    if (!list.length || !editable.value) return;
    const next = new Map(ops.value);
    const world = worldOf(files.value);
    const losses: Loss[] = [];
    for (const op of list) {
      const last = next.get(op.key);
      if (last) losses.push(...lossesOf(world, last, Date.now()));
      next.set(op.key, op);
    }
    ops.value = next;
    if (losses.length) void guardar([], [], losses);
    void db.saveOps(list).catch(() => {
      error.value = 'El cambio no se ha podido guardar en el móvil. No cierres la app hasta que se suba.';
    });
    programar();
  }

  const ultimo = (prefix: Prefix, id: string) => ops.value.get(keyFor(prefix, id));
  /// What arrived while a form was open, if saving it replaces it.
  function sinVer(key: string, base: Json | undefined, there: Json | undefined, patch: Json) {
    const losses = base && there ? unseen(key, base, there, patch, Date.now()) : [];
    if (losses.length) void guardar([], [], losses);
  }
  /// A note as it is in the file, for the editor.
  const bruta = (id: string): Json | undefined =>
    objects(mundoSinFotos.value[NOTES]?.notes).find((n) => str(n.id) === id);
  /// `base` stands in for a note that was deleted elsewhere while it was edited.
  function cambiarNota(id: string, patch: (note: Json) => Json, base?: Json) {
    const there = bruta(id);
    const note = there ?? base;
    if (!note) return;
    const made = patch(note);
    sinVer(keyFor('n', id), base, there, made);
    anotar(patchNote(note, made, Date.now(), ultimo('n', id)));
  }
  const crearNota = (n: NewNote) => anotar(createNote(n, crypto.randomUUID(), Date.now()));
  function borrarNota(id: string) {
    const note = bruta(id);
    const own = fotos.value.filter((op) => op.note === id && !op.out).map((op) => op.name);
    if (note) anotar(deleteNote(note, Date.now(), ultimo('n', id), own));
  }

  const usados = new Set<string>();
  /// Whether an image had this name here, ever: it is not given to another.
  const usado = (name: string): boolean =>
    usados.has(name) ||
    ops.value.has(picKey(name)) ||
    objects(raiz.value.notes).some((n) => imagesOf(n).includes(name)) ||
    perdidas.value.some((l) => imagesOf(l.element).includes(name));
  function nombreNuevo(note: string, at: number, suffix?: string): string {
    const name = pictureName(note, at, usado, suffix);
    usados.add(name);
    return name;
  }
  /// One by one, each kept as soon as it is ready. What could not be added is said.
  async function anadirFotos(id: string, picked: File[]) {
    const base = bruta(id);
    if (!base || !editable.value || preparando.value) return;
    const [where, who] = [modo.value, cuenta.value];
    const at = Date.now();
    let unreadable = 0;
    let unsaved = 0;
    avisoFotos.value = '';
    for (const [k, file] of picked.entries()) {
      preparando.value = picked.length > 1 ? `Preparando ${k + 1} de ${picked.length}…` : 'Preparando…';
      let data: ArrayBuffer;
      try {
        data = await prepararFoto(file);
      } catch {
        ++unreadable;
        continue;
      }
      // Meanwhile it moved to another account or folder.
      if (modo.value !== where || cuenta.value !== who) break;
      const name = nombreNuevo(id, at + k);
      const op = addPic(bruta(id) ?? base, name, at + k);
      try {
        await db.savePhotos([{ name, type: 'image/jpeg', data }], [op]);
      } catch {
        ++unsaved;
        continue;
      }
      ops.value = new Map(ops.value).set(op.key, op);
    }
    preparando.value = '';
    const say = (n: number, one: string, many: string) => (n ? (n === 1 ? one : `${n} ${many}`) : '');
    const said = [
      say(unreadable, 'Una imagen no se ha podido abrir y no se ha añadido.', 'imágenes no se han podido abrir y no se han añadido.'),
      say(unsaved, 'Una foto no cabe en el móvil y no se ha añadido.', 'fotos no caben en el móvil y no se han añadido.'),
    ].filter(Boolean);
    avisoFotos.value = said.join(' ');
    programar();
  }
  function quitarFoto(id: string, name: string) {
    const note = bruta(id);
    if (!note || !editable.value) return;
    const last = ops.value.get(picKey(name));
    const pic = last?.kind === 'pic' ? last : undefined;
    // Never uploaded: nothing to say to anybody.
    if (pic && !pic.ready) quitarCambio(pic);
    else anotar(removePic(note, name, Date.now(), pic));
  }

  const sesionBruta = (id: string): Json | undefined =>
    objects(raizSeguimiento.value.sessions).find((s) => str(s.id) === id);
  /// False if it is no longer there: it was deleted on another device.
  function cambiarSesion(id: string, patch: (raw: Json, now: number) => Json, base?: Json): boolean {
    const raw = sesionBruta(id);
    if (!raw || !seguimientoEditable.value) return false;
    const now = Date.now();
    const made = patch(raw, now);
    sinVer(keyFor('s', id), base, raw, made);
    anotar(patchElement('s', raw, made, now, ultimo('s', id)));
    return true;
  }
  const pausarSesion = (id: string) => cambiarSesion(id, pausePatch);
  const reanudarSesion = (id: string) => cambiarSesion(id, resumePatch);
  const detenerSesion = (id: string) => cambiarSesion(id, stopPatch);
  const cerrarSesion = (id: string, end: number) => cambiarSesion(id, (raw) => closePatch(raw, end));
  const proyectoDe = (id: string) => proyectos.value.find((p) => p.id === id);
  function iniciarSesion(task: string, project: string) {
    if (!seguimientoEditable.value) return;
    const current = abiertas.value[0] && sesionBruta(abiertas.value[0].id);
    const last = current && ultimo('s', str(current.id));
    anotar(...startSession(current, task, proyectoDe(project), crypto.randomUUID(), Date.now(), last));
  }
  function crearSesion(s: { task: string; project: string; start: number; end: number }) {
    if (!seguimientoEditable.value) return;
    anotar(newSession({ ...s, project: proyectoDe(s.project) }, crypto.randomUUID(), Date.now()));
  }
  function borrarSesion(id: string) {
    const raw = sesionBruta(id);
    if (raw && seguimientoEditable.value) anotar(deleteElement('s', raw, Date.now(), ultimo('s', id)));
  }

  function cambiarElemento(id: string, patch: (raw: Json, now: number) => Json) {
    const raw = objects(raizColecciones.value.items).find((i) => str(i.id) === id);
    if (!raw || !coleccionesEditable.value) return;
    const now = Date.now();
    anotar(patchElement('i', raw, patch(raw, now), now, ultimo('i', id)));
  }
  const eventoBruto = (id: string) => eventIn(raizEventos.value, id);
  const bloqueo = (e: PlannerEvent) => lockOf(e, escribibles.value);
  function crearEvento(d: EventDraft) {
    if (eventosEditable.value)
      anotar(putEvent(null, newEvent(d, crypto.randomUUID()), Date.now()));
  }
  /// The event, if it is still there and can be changed.
  function cambiable(id: string): Json | undefined {
    const e = eventos.value.find((x) => x.id === id);
    return e && eventosEditable.value && !bloqueo(e) ? eventoBruto(id) : undefined;
  }
  function cambiarEvento(id: string, patch: (raw: Json) => Json, base?: Json): boolean {
    const raw = cambiable(id);
    if (!raw) return false;
    const now = Date.now();
    const next = patched(raw, patch(raw));
    const key = keyFor('e', id);
    const losses = base ? unseenEvent(key, base, raw, next, now) : [];
    if (losses.length) void guardar([], [], losses);
    // What a computer has beaten is kept apart, not carried along.
    const last = ops.value.get(key);
    anotar(putEvent(raw, next, now, last && standing(worldOf(files.value), last)));
    return true;
  }
  const marcarTarea = (id: string, day: string, done: boolean) =>
    cambiarEvento(id, (raw) => donePatch(raw, day, done));
  function borrarEvento(id: string) {
    const raw = cambiable(id);
    const there = eventIn(root(EVENTS), id);
    if (raw) anotar(deleteEvent(raw, there, Date.now(), ops.value.get(`e:${id}`)));
  }
  /// The user's word that a calendar can be written to, or not after all.
  function permitirCalendario(id: string, si: boolean) {
    permitidos.value = permitidos.value.filter((c) => c !== id).concat(si ? id : []);
    void db.save([], meta(), false).catch(() => {});
  }

  const cambiarEstado = (id: string, c: Collection, state: string) =>
    cambiarElemento(id, (raw, now) => statePatch(raw, c, state, now));

  /// @name What lost against another device.
  /// @{
  /// As it is now, or undefined if it was deleted.
  const actual = (l: Loss): Json | undefined => elementOf(mundo.value, l.key);
  function recuperable(l: Loss): boolean {
    if (l.key.startsWith('s:')) return seguimientoEditable.value;
    if (l.key.startsWith('i:')) return coleccionesEditable.value;
    if (!l.key.startsWith('e:')) return editable.value;
    const e = eventos.value.find((v) => keyFor('e', v.id) === l.key);
    return eventosEditable.value && !(e && bloqueo(e));
  }
  function recuperar(l: Loss) {
    if (!recuperable(l)) return;
    const now = Date.now();
    const op = recover(l, mundoSinFotos.value, now, ops.value.get(l.key));
    const there = actual(l);
    const note = op?.kind === 'put' ? op.element : there;
    const pics = l.element && note && l.key.startsWith('n:') ? recoverPics(l, there, note, now) : [];
    anotar(op, ...pics);
    descartar(l);
  }
  /// As another note, with copies of its images under names of its own: the desktop deletes
  /// the files along with the first of the two notes that is deleted.
  async function recuperarAparte(l: Loss) {
    if (!recuperable(l) || !l.element) return;
    const title = `${str(l.element.title)} (recuperada)`.trim();
    const now = Date.now();
    const note = { ...l.element, id: crypto.randomUUID(), title, images: [], updated: now };
    const made: Op[] = [putOf('n', note)];
    const photos: db.Photo[] = [];
    try {
      for (const [k, from] of imagesOf(l.element).entries()) {
        const name = nombreNuevo(note.id, now + k, suffixOf(from));
        const photo = l.photos?.includes(from) ? await db.photo(from) : undefined;
        if (photo) photos.push({ ...photo, name });
        made.push(addPic(note, name, now + k, photo ? {} : { from }));
      }
      if (!perdidas.value.some((v) => v.id === l.id)) return; // a second tap
      if (photos.length) await db.savePhotos(photos, made);
    } catch {
      avisoFotos.value = 'No hay sitio en el móvil para copiar sus fotos. La versión sigue por revisar.';
      return;
    }
    anotar(...made);
    descartar(l);
  }
  function descartar(l: Loss) {
    perdidas.value = perdidas.value.filter((v) => v.id !== l.id);
    void db.dropLoss(l.id).catch(() => {});
    soltarFotos(l.photos ?? []);
  }
  /// @}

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
    perdidas.value = [];
    modo.value = 'lectura';
    backedUp = 0;
    permitidos.value = [];
    olvidarDejadas();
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
    imageList ??= (async () => {
      const none = new Map<string, DriveFile[]>();
      const own = imageFolder ? await drive.list(imageFolder.id) : none;
      // The copy to try things in has no images of its own: the real ones are only read.
      const real = modo.value === 'pruebas' ? await realImages(drive).catch(() => none) : none;
      const all = new Map([...real, ...own]);
      void db.keepImages(new Set(all.keys())).catch(() => {});
      return all;
    })();
    return imageList;
  }
  async function realImages(drive: Drive) {
    const [folder] = await drive.folders('images', (await drive.findRoot()).id);
    return folder ? drive.list(folder.id) : new Map<string, DriveFile[]>();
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
    const pic = ops.value.get(picKey(name));
    // A copy still to be made is the same picture.
    if (pic?.kind === 'pic' && pic.from && !pic.ready) return findImage(pic.from);
    if (soloAqui.value.has(name)) {
      const own = urls.get(name)?.url;
      const photo = own ? undefined : await db.photo(name);
      if (own || photo) return own ?? show('', photo!.type, photo!.data);
    }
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
    perdidas, porPerder, resumenPorPerder, actual, recuperable, recuperar, recuperarAparte, descartar,
    preparar, conectar, leer, refrescar, despedir, olvidar, imagen,
    seguimientoEditable, coleccionesEditable, eventosEditable, escribibles, permitidos,
    eventoBruto, bloqueo, crearEvento, cambiarEvento, marcarTarea, borrarEvento, permitirCalendario,
    bruta, crearNota, cambiarNota, borrarNota,
    sinSubir, soloAqui, preparando, avisoFotos, anadirFotos, quitarFoto,
    sesionBruta, iniciarSesion, pausarSesion, reanudarSesion, detenerSesion, cerrarSesion,
    cambiarSesion, crearSesion, borrarSesion, cambiarElemento, cambiarEstado,
    cambiarModo, resolverCuenta,
  };
});
