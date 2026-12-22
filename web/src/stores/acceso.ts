import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { AuthError, loadGis, requestToken } from '../google/auth';
import { Drive, DriveError, noteTitles } from '../google/drive';

export interface Lectura {
  cuenta: string;
  titulos: string[];
  modificado: string;
}

/// What to tell the user, with enough detail to know which check failed.
function explain(e: unknown, account: string): string {
  if (e instanceof AuthError)
    switch (e.code) {
      case 'gis-no-carga':
        return 'No se pudo cargar el inicio de sesión de Google. Comprueba la conexión y si hay algún bloqueador.';
      case 'ventana-bloqueada':
        return 'El navegador ha bloqueado la ventana de Google.';
      case 'ventana-cerrada':
        return 'La ventana de Google se cerró sin devolver la respuesta. Si llegaste a dar el permiso, apúntalo: es justo lo que estamos probando.';
      case 'permiso-denegado':
        return 'No se ha concedido el permiso de Drive.';
      default:
        return `Google no completó el inicio de sesión (${e.message}).`;
    }
  if (e instanceof DriveError)
    switch (e.code) {
      case 'token-caducado':
        return 'La sesión ha caducado. Vuelve a conectar.';
      case 'sin-conexion':
        return 'La descarga ha fallado: no hay conexión con Google Drive.';
      case 'carpeta-no-visible':
        return (
          `No se ve la carpeta Tagoror en la cuenta ${account || 'conectada'} ` +
          `(archivos visibles para esta web: ${e.message}). ` +
          'Comprueba que es la misma cuenta que usa el ordenador.'
        );
      case 'varias-carpetas':
        return `Hay ${e.message} carpetas llamadas Tagoror y no se puede saber cuál es la buena.`;
      case 'falta-archivo':
        return `La carpeta Tagoror está, pero dentro no se ve ${e.message}.`;
      case 'archivo-repetido':
        return `Hay más de un ${e.message} en la carpeta Tagoror.`;
      case 'json-ilegible':
        return `${e.message} no se puede leer: el contenido está dañado. No se ha tocado nada.`;
      default:
        return `Google Drive respondió con un error (${e.message}).`;
    }
  return `Error inesperado (${e instanceof Error ? e.message : String(e)}).`;
}

export const useAcceso = defineStore('acceso', () => {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  const listo = ref(false);
  const estado = ref<'parado' | 'esperando' | 'leyendo'>('parado');
  const error = ref(clientId ? '' : 'Falta configurar VITE_GOOGLE_CLIENT_ID en web/.env.local.');
  const lectura = ref<Lectura | null>(null);
  const conectado = ref(false);

  // Kept out of the reactive state, so no devtool or persistence plugin sees it.
  let token = '';
  // Answers from an abandoned attempt are ignored.
  let attempt = 0;

  const puedeConectar = computed(() => !!clientId && estado.value !== 'leyendo');

  async function preparar() {
    if (!clientId) return;
    try {
      await loadGis();
      listo.value = true;
      error.value = '';
    } catch (e) {
      error.value = explain(e, '');
    }
  }

  /// Nothing may be awaited before requestToken(): see loadGis().
  async function conectar() {
    if (!clientId) return;
    if (!listo.value) return preparar();
    const mine = ++attempt;
    error.value = '';
    estado.value = 'esperando';
    try {
      const fresh = await requestToken(clientId);
      if (mine !== attempt) return;
      token = fresh;
      conectado.value = true;
    } catch (e) {
      if (mine !== attempt) return;
      estado.value = 'parado';
      error.value = explain(e, '');
      return;
    }
    await leer();
  }

  async function leer() {
    const mine = ++attempt;
    error.value = '';
    estado.value = 'leyendo';
    let cuenta = '';
    try {
      const drive = new Drive(token);
      cuenta = await drive.account();
      const folder = await drive.findRoot();
      const file = await drive.findFile(folder.id, 'notes.json');
      const titulos = noteTitles(await drive.readJson(file));
      if (mine !== attempt) return;
      lectura.value = { cuenta, titulos, modificado: file.modifiedTime ?? '' };
    } catch (e) {
      if (mine !== attempt) return;
      // No folder usually means the wrong account: back to signing in, to pick another.
      if (
        e instanceof DriveError &&
        (e.code === 'token-caducado' || e.code === 'carpeta-no-visible')
      ) {
        token = '';
        conectado.value = false;
      }
      error.value = explain(e, cuenta);
    }
    estado.value = 'parado';
  }

  return { listo, estado, error, lectura, conectado, puedeConectar, preparar, conectar, leer };
});
