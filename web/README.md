# Tagoror en el móvil

Aplicación web para leer y editar desde el iPhone las notas de Tagoror. Se publica en
[tagoror.appstride.org/app](https://tagoror.appstride.org/app/) y se puede añadir a la
pantalla de inicio. Está hecha con Vue 3 y TypeScript.

Usa los mismos archivos JSON que el escritorio guarda en la carpeta `Tagoror` de Google
Drive. No hay servidor: el navegador habla directamente con Google. Qué guarda en el
dispositivo y qué permiso pide está en la [política de privacidad](../PRIVACY.md).

- Edita notas (con imágenes), eventos y tareas del planner y sesiones de seguimiento, y en
  las colecciones el progreso, el estado y la valoración. El resto solo se ve.
- Funciona sin conexión: los cambios esperan en el móvil y se suben al conectar.
- Arranca en «Solo leer». «Probar con una copia» trabaja en `Tagoror-pruebas`. «Editar mis
  notas» escribe en los datos reales, y antes del primer cambio los copia en
  `Tagoror-copias`.

## Dónde está cada cosa

| Carpeta | Contenido |
|---|---|
| `src/model/` | Reglas de mezcla. Son puras: sin red, reloj ni interfaz |
| `src/google/` | Acceso a Drive. Solo `push.ts` escribe los JSON y solo `photos.ts` sube imágenes |
| `src/local/db.ts` | IndexedDB: copia leída, cambios sin subir, fotos y versiones perdidas |
| `src/stores/datos.ts` | Une todo lo anterior con las pantallas |
| `src/views/`, `src/ui/` | Pantallas y piezas |

## Probar en local

Hace falta Node. Copia `env.example` como `.env.local` y pon el Client ID de un cliente
OAuth de Google de tipo *Web application*, nunca su secret. Entre sus orígenes autorizados
tiene que estar `http://localhost:5173`.

```sh
npm install
npm run dev      # http://localhost:5173/app/
npm run check    # tipos
npm test         # tests y simulación de varios ordenadores y un móvil
npm run build    # tipos y compilación a docs/app/
```

`npm run dev` entra en el Drive real de quien se conecte: conviene empezar por «Probar con
una copia». Con `VITE_SECUENCIAS` y `VITE_SEMILLA` se elige cuántas secuencias se simulan y
desde cuál.

## Publicar

GitHub Pages sirve `docs/` desde `main`, así que **un push a `main` publica la web**.
`docs/app/` sale de `npm run build`: no se edita a mano, y va en el mismo commit que el
cambio de `web/` del que procede. La versión del escritorio va aparte: `release.yml` solo
la publica cuando sube la de `CMakeLists.txt`.

## Reglas de sincronización

El móvil y los ordenadores escriben en los mismos archivos sin coordinarse, y el escritorio
sube sin volver a mirar. Romper una de estas reglas hace perder notas reales.

1. **Nunca se pisa un archivo entero.** Se descarga, se mezcla elemento a elemento por
   `id`, se vuelve a mirar Drive y se sube. Un JSON ilegible o una descarga fallida
   detiene ese archivo y avisa: nunca se trata como vacío ni se sube encima.
2. **Los campos desconocidos se conservan**, en la raíz y en cada elemento. Sin nada que
   cambiar, el resultado es el archivo de Drive, y no se sube.
3. **Lo que el escritorio escribe solo no gana a un cambio del usuario.** Detener un aviso
   o enlazar con Google también renueva `updated`, así que «gana el más reciente» no
   basta: cada cambio del móvil recuerda sobre qué versión se hizo
   (`conflict.ts`, `eventmerge.ts`).
4. **Nada se pierde sin avisar.** Si los dos lados cambiaron lo mismo, gana el `updated`
   mayor y la otra versión queda en «Cambios por revisar» para recuperarla.
5. **Nunca se borran archivos de Drive.** Quitar una imagen o borrar una nota solo cambia
   el JSON.
6. **Los borrados dejan su marca** en `deleted` de `notes.json`, con la clave de `keyOf()`.
   La marca se sube antes de quitar el elemento de su archivo.
7. **Primero la imagen y después su nombre en la nota**, para que ninguna nota apunte a un
   archivo que no existe. Un nombre no se reutiliza, y se reintenta siempre con los
   mismos bytes.
8. **Un mismo `updated` nunca lleva dos contenidos distintos**: dos equipos se los
   pasarían sin fin. Añadir o quitar una imagen usa el de Drive + 1, no la hora, para no
   ganar a un texto escrito en un PC y aún sin subir.

Los tests cubren estas reglas. Al cambiar una, conviene quitar la protección a propósito y ver
que algún test falla: si no falla ninguno, no la está cubriendo nadie.

## Si cambias el escritorio

La web repite en TypeScript la lógica del escritorio, y nada avisa si dejan de coincidir:
los tests de la web usan una copia, no el C++. **Revisa `web/src/model/` y sus tests si
cambia algo de esto:**

| En el escritorio | En la web |
|---|---|
| Formato de un JSON: `toJson()` / `fromJson()`, nombres, valores por defecto | `KINDS` en `merge.ts`, `GROUPS` en `eventmerge.ts` y los lectores (`notes.ts`, `events.ts`, `tracking.ts`, `collections.ts`…) |
| `Store::stampChanges()`, `mergeList()`, `applyTombstones()`, `mergeRemote()`, `keyOf()` | `merge.ts`, `conflict.ts` y la copia de `desktop.testing.ts` |
| Orden o comprobaciones de `SyncEngine`, también las imágenes | `google/push.ts`, `google/photos.ts`, `pictures.ts` y `desktop.testing.ts` |
| Campos que escribe solo: `fired` y `dueAtMs` en las notas; `firedMs`, `gcalCal`, `gcalId`, `gcalHash` y `gcalExpanded` en los eventos | `conflict.ts`, `eventmerge.ts` |
| `CalendarSync` | `eventmerge.ts`, `eventform.ts` y la copia de `calendar.testing.ts` |

Pon al día primero las copias (`desktop.testing.ts`, `calendar.testing.ts`): con una copia
vieja, los tests pasan aunque la web pierda datos. Un campo nuevo que el escritorio
escriba solo es el caso más peligroso: la web lo tomaría por un cambio del usuario.

## Límites conocidos de la web

- Solo funciona con Google Drive, no con WebDAV ni con una carpeta sincronizada.
- Áreas, temporizadores, cumpleaños, proyectos, las propias colecciones y las categorías
  no se editan. Las notas de voz no se graban ni se escuchan. El planner no tiene vista de
  semana ni de mes.
- En las colecciones no se añaden, borran ni completan fichas. Tampoco se cambian los días
  sueltos de una serie de Google ni los eventos de calendarios en los que no consta que
  se pueda escribir.
- No avisa con la app cerrada.
- No habla con Google Calendar: lo que se cambia en el móvil llega allí cuando sincroniza
  un PC.
- Hay que volver a conectar con Google al abrirla y cuando caduca el token.
- Una foto sin subir puede ser la única copia. Si iOS borra los datos de la app, se pierde.
- Las imágenes se suben como JPEG de 2048 px como mucho: sin transparencia, animación ni
  metadatos. Las quitadas siguen en Drive hasta que se borran allí a mano.
- El escritorio sí compara notas enteras: si dos PC cambian la misma, gana la más reciente
  y la web no puede guardar la otra.
- Si otro equipo deshace un cambio del móvil en los 5 minutos siguientes a subirlo, no
  siempre se distingue de un equipo atrasado: la web lo repone o avisa.
- En la simulación, unas 2 de cada 1.000 secuencias en las que varios equipos y Google
  Calendar cambian un evento casi a la vez lo dejan duplicado o mal enlazado.
- `desktop.testing.ts` y `calendar.testing.ts` son copias a mano: demuestran que la web se
  entiende con ellas, no con el C++.
