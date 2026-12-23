# Política de privacidad de Tagoror

*Última actualización: 23 de diciembre de 2026 · [English below](#privacy-policy)*

Tagoror es una aplicación de escritorio de código abierto para notas, recordatorios,
temporizadores y un planificador, con una versión web para el móvil que tiene
[su propio apartado](#la-web-para-el-móvil). No tiene servidores propios, no tiene cuentas de
usuario y no recoge estadísticas ni telemetría de ningún tipo.

## Qué datos maneja y dónde se guardan

Todo lo que escribes en la aplicación de escritorio (notas, listas, recordatorios, notas de
voz, imágenes, cumpleaños, eventos, temporizadores, seguimiento y colecciones) se guarda **en
tu ordenador**, en la carpeta de datos que elijas en los ajustes. Solo sale de él si activas
alguna de las sincronizaciones que se explican abajo, y va únicamente al sitio que tú elijas.

## Conexiones a internet

La aplicación de escritorio solo se conecta a internet para estas cuatro cosas. La primera
viene activada y se puede desactivar en los ajustes; las demás no hacen nada hasta que las
configuras:

1. **Buscar actualizaciones.** Una vez al día, o cuando lo pides, consulta la API pública de
   GitHub para saber cuál es la última versión publicada. No envía nada de lo que guardas en
   Tagoror.
2. **Google Drive (opcional).** Para sincronizar tus datos entre equipos.
3. **Google Calendar (opcional).** Para sincronizar el planificador.
4. **WebDAV o Nextcloud (opcional).** Para sincronizar tus datos con el servidor que indiques.

También puedes sincronizar con una **carpeta** de tu ordenador; en ese caso Tagoror no se
conecta a nada. Los enlaces que abres desde la aplicación se abren en tu navegador.

## Sincronización con Google Drive

Si decides sincronizar con Google Drive:

- Para Drive, Tagoror pide el permiso **`drive.file`**, que le deja ver y modificar solo los
  ficheros que la propia aplicación crea. **No puede ver ni leer el resto de tu Google
  Drive.** Si además activas Google Calendar, pide los permisos que se explican en
  [su apartado](#google-calendar).
- Guarda tus datos (notas, cumpleaños, eventos, temporizadores, seguimiento, colecciones,
  notas de voz e imágenes) en una carpeta llamada `Tagoror` de **tu propio** Google Drive, y
  los lee de ahí para mantener iguales todos tus equipos conectados a esa misma cuenta. Los
  datos van directamente entre tu ordenador y tu cuenta de Google; no pasan por ningún
  servidor del autor.
- Lo que se borra en un equipo se borra también en los demás; es lo que significa
  sincronizar. Los ficheros de imágenes y notas de voz que ya se habían subido no se borran
  de Drive. Tus copias de seguridad locales no se sincronizan y siguen en cada equipo.

## Google Calendar

Es una conexión opcional y aparte: funciona con cualquier destino de sincronización, o sin
ninguno. Solo si la activas, el escritorio pide dos permisos más:

- **`calendar.events`**: ver, crear, cambiar y borrar eventos de tus calendarios. Sirve para
  sincronizar el planificador en los dos sentidos.
- **`calendar.calendarlist.readonly`**: ver la lista de tus calendarios, sin modificarla.
  Sirve para que elijas cuáles seguir.

Google concede `calendar.events` para todos los calendarios a los que tienes acceso, pero
Tagoror solo consulta los eventos de los que sigues. Al activarlo empieza siguiendo tu
calendario principal, salvo que otro de tus equipos ya siguiera alguno; puedes cambiarlo en
los ajustes.

**Qué lee.** De la lista: el nombre, el color, los avisos por defecto y si puedes escribir en
cada calendario. De los calendarios que sigues: sus eventos. Google los envía completos, pero
Tagoror solo guarda el título, la descripción, las fechas y horas, la repetición y el aviso,
además de los identificadores que necesita para reconocerlos. No guarda los invitados ni el
lugar. Los eventos que terminaron hace más de 60 días no se importan.

**Qué escribe.** Los eventos y tareas del planificador se crean en el calendario que elijas
para los nuevos, que al principio es el principal. Esto **incluye los que ya tenías en
Tagoror**, salvo los que terminaron hace más de 60 días. Si eliges «Ninguno», se quedan en
Tagoror, excepto los que pongas en la categoría de un calendario que sigues. De cada uno envía el título, la descripción, las fechas y horas, la repetición y el
aviso, y añade unos datos propios: su identificador, su categoría, si es una tarea y qué días
la has completado. Si cambias, mueves o borras en Tagoror un evento de un calendario que
sigues y en el que puedes escribir, también se cambia, se mueve o se borra en Google.

**Dónde se guarda.** Los eventos importados se guardan en `events.json`, en tu carpeta de
datos, junto a los tuyos, y entran en las copias de seguridad locales. **Si sincronizas tus
datos, ese fichero va también al destino que hayas elegido**: Google Drive, tu servidor WebDAV
o la carpeta. Con Google Drive, los verás también en la web del móvil. La lista de calendarios
se guarda en la configuración de la aplicación.

**Cómo dejarlo.**

- Dejar de seguir un calendario quita de Tagoror los eventos de su categoría, pero no los
  borra de Google.
- Desactivar la sincronización del planificador la detiene. Los eventos ya importados se
  quedan en Tagoror y los enviados, en Google. El permiso sigue concedido hasta que lo
  [retires](#tu-cuenta-de-google).

## Tu cuenta de Google

Esto vale para Drive y para Calendar, que usan la misma conexión:

- Para mostrarte qué cuenta has conectado, lee tu dirección de correo a través de la API de
  Drive y la guarda en la configuración de la aplicación. Por eso el permiso `drive.file` se
  pide también si solo usas Calendar.
- La credencial de acceso (token de Google) se guarda **solo en tu ordenador**, en la
  configuración de la aplicación y **sin cifrar**. El autor de Tagoror nunca la recibe.
- El uso que hace Tagoror de la información recibida de las APIs de Google cumple la
  [Política de datos de usuario de los servicios de API de Google](https://developers.google.com/terms/api-services-user-data-policy),
  incluidos los requisitos de uso limitado. Estos datos no se venden ni se usan para
  publicidad, y solo van a los destinos de sincronización que tú elijas.

Puedes **retirar el permiso** en cualquier momento desde *Ajustes → Sincronización → Google
Drive → Desconectar* o, sin necesidad de sincronizar con Drive, desde *Ajustes →
Sincronización → Google Calendar → Cuenta de Google → Desconectar*. Las dos opciones piden a
Google que lo revoque y borran la credencial local. También puedes hacerlo desde
[myaccount.google.com/permissions](https://myaccount.google.com/permissions).

Google concede el permiso a Tagoror en conjunto, no a cada dispositivo. Por eso, retirarlo por
cualquiera de estas vías **puede desconectar también tus demás ordenadores y la web del
móvil**. Los ficheros ya subidos a Drive y los eventos de Google Calendar siguen ahí hasta que
tú los borres.

## WebDAV y Nextcloud

Si eliges esta opción, Tagoror sincroniza con el servidor que indiques, en una carpeta llamada
`Tagoror`:

- **Qué se envía:** lo mismo que con Google Drive, es decir, notas, cumpleaños, eventos
  (incluidos los importados de Google Calendar), temporizadores, seguimiento, colecciones,
  notas de voz e imágenes. Los datos van directamente de tu ordenador a ese servidor, y quien
  lo administra puede tener acceso a ellos: Tagoror no los cifra antes de enviarlos.
- **Credenciales:** la dirección, el usuario y la contraseña se guardan **solo en tu
  ordenador**, en la configuración de la aplicación y **sin cifrar**. El usuario y la contraseña
  se envían a ese servidor para identificarte. Si cambias de usuario o de servidor, o pasas de
  `https` a `http`, sin escribir la contraseña, Tagoror borra la guardada y te la pide antes de
  sincronizar. Es mejor usar una contraseña de aplicación, que puedes anular sin cambiar la
  principal.
- **Conexión:** si no indicas otra cosa, usa `https`. Si escribes una dirección que empieza por
  `http://`, los datos y la contraseña viajan sin cifrar.
- **Cómo dejarlo:** *Olvidar* borra del ordenador la dirección, el usuario y la contraseña.
  Elegir otro destino no los borra. Lo que ya está en el servidor sigue ahí hasta que tú lo
  borres.

## Carpeta sincronizada

Si eliges una carpeta, Tagoror copia en ella esos mismos datos, sin cifrarlos, y lee los que
encuentre. No pide ninguna contraseña ni envía nada por internet. Si esa carpeta la sincroniza
otro programa, como Dropbox, OneDrive o Syncthing, es ese programa el que los envía, según su
propia política. Si cambias de destino, los ficheros siguen en la carpeta hasta que los borres.

## Dónde está la configuración

Las credenciales y los demás datos de conexión no están en la carpeta de datos, así que no se
sincronizan ni entran en las copias de seguridad. En Windows están en el registro, en
`HKEY_CURRENT_USER\Software\Stride\Tagoror`; en Linux, en `~/.config/Stride/Tagoror.conf`.

## La web para el móvil

[tagoror.appstride.org/app](https://tagoror.appstride.org/app/) permite ver y editar desde
el navegador del móvil los datos que el escritorio sincroniza con Google Drive. Su uso es
opcional.

**Con quién se comunica.** El navegador habla directamente con **tu propio** Google Drive.
No hay ningún servidor intermedio: ni el autor ni nadie más recibe tus datos.

- La página se descarga de GitHub Pages. Al abrirla carga también el programa de inicio de
  sesión de Google, aunque no llegues a conectar. GitHub y Google reciben los datos técnicos
  habituales de cualquier visita, como la dirección IP. Consulta las políticas de
  [GitHub](https://docs.github.com/es/site-policy/privacy-policies/github-general-privacy-statement)
  y de [Google](https://policies.google.com/privacy?hl=es).
- No hay estadísticas, publicidad ni otros servicios, y las notas no cargan imágenes de
  otras webs.

**Qué permiso pide.** Solo **`drive.file`**: ver y modificar los ficheros que crea Tagoror,
no el resto de tu Drive. No pide acceso a tu Google Calendar: los eventos importados que
muestra son los que el escritorio guardó en Drive.

- La credencial que da Google dura alrededor de una hora y vive solo en la memoria de la
  página: no se guarda, y desaparece al cerrarla.
- Lee tu dirección de correo de la API de Drive para mostrarte la cuenta, para no mezclar
  los datos de dos cuentas y para que Google te proponga la misma la próxima vez.

**Qué guarda en el dispositivo**, en el almacenamiento del navegador:

- Una copia de tus datos (notas, planificador, cumpleaños, temporizadores, seguimiento y
  colecciones), para abrirlos sin conexión.
- Las imágenes que has abierto.
- Los cambios y las fotos que aún no se han subido, y las versiones que quedan por revisar.
- La dirección de la cuenta y los ajustes de la web.
- Los ficheros de la propia aplicación, para que se abra sin conexión.

Esta copia no va cifrada por Tagoror: la protege el bloqueo del dispositivo. El sistema
puede borrarla por su cuenta, y con ella lo que no se haya subido.

**Qué escribe en tu Drive.** Nada mientras esté en «Solo leer», que es como empieza. Si
activas la edición, cambia los ficheros de la carpeta `Tagoror`, sube las fotos que añadas
y guarda una copia previa en `Tagoror-copias`. «Probar con una copia» usa la carpeta
`Tagoror-pruebas`. Las fotos se convierten antes de subirlas y no llevan la ubicación, la
fecha ni los datos de la cámara. El nombre del fichero sí incluye el momento en que la
añadiste.

**Cómo borrar los datos.**

- **Del móvil:** *Más → Sincronización → Quitar mis datos de este móvil*, que borra todo lo
  anterior salvo los ficheros de la aplicación, que no contienen datos tuyos. Lo que no se
  haya subido se pierde; la web lo avisa antes. También puedes borrar los datos del sitio
  desde los ajustes del navegador.
- **El permiso:** quitar los datos del móvil no lo retira. Se hace en
  [myaccount.google.com/permissions](https://myaccount.google.com/permissions). Google lo
  concede a Tagoror en conjunto, así que retirarlo puede desconectar también tus ordenadores
  y otros móviles.
- **De tu Drive:** la web nunca borra ficheros. Quitar una imagen o borrar una nota no
  elimina el fichero de la imagen, que está en `Tagoror/images`. Tampoco se borran solas las
  carpetas `Tagoror-copias` y `Tagoror-pruebas`. Bórralos tú desde Google Drive.

## Contacto

Para cualquier duda sobre privacidad, abre una incidencia en
[github.com/Larzt/tagoror/issues](https://github.com/Larzt/tagoror/issues).

---

# Privacy policy

*Last updated: 23 December 2026*

Tagoror is an open-source desktop application for notes, reminders, timers and a
planner, with a web version for the phone that has
[its own section](#the-web-app-for-the-phone). It has no servers of its own, no user accounts, and collects no statistics or
telemetry of any kind.

## What data it handles and where it is stored

Everything you write in the desktop application (notes, lists, reminders, voice notes, images,
birthdays, events, timers, tracking and collections) is stored **on your computer**, in the
data folder you choose in settings. It only leaves the computer if you turn on one of the
kinds of sync explained below, and goes only to the place you choose.

## Internet connections

The desktop application connects to the internet only for these four things. The first is on
by default and can be turned off in settings; the others do nothing until you set them up:

1. **Update check.** Once a day, or when you ask, it queries GitHub's public API for the
   latest published version. It sends nothing of what you keep in Tagoror.
2. **Google Drive (optional).** To sync your data between computers.
3. **Google Calendar (optional).** To sync the planner.
4. **WebDAV or Nextcloud (optional).** To sync your data with the server you enter.

You can also sync with a **folder** on your computer; Tagoror then connects to nothing. Links
you open from the application open in your browser.

## Google Drive sync

If you choose to sync with Google Drive:

- For Drive, Tagoror requests the **`drive.file`** permission, which lets it see and change
  only the files the application itself creates. **It cannot see or read the rest of your
  Google Drive.** If you also turn on Google Calendar, it requests the permissions explained
  in [its own section](#google-calendar-1).
- It keeps your data (notes, birthdays, events, timers, tracking, collections, voice notes and
  images) in a folder named `Tagoror` in **your own** Google Drive, and reads it back from
  there to keep all your computers connected to that same account in step. The data goes
  directly between your computer and your Google account; it does not pass through any server
  of the author.
- What you delete on one computer is deleted on the others too; that is what syncing means.
  Image and voice note files already uploaded are not deleted from Drive. Your local backups
  are not synced and stay on each computer.

## Google Calendar

This is a separate, optional connection: it works with any sync destination, or with none.
Only if you turn it on, the desktop requests two more permissions:

- **`calendar.events`**: see, create, change and delete events in your calendars. It is used to
  sync the planner both ways.
- **`calendar.calendarlist.readonly`**: see the list of your calendars, without changing it. It
  is used to let you choose which ones to follow.

Google grants `calendar.events` for every calendar you have access to, but Tagoror only
requests the events of the ones you follow. When turned on it starts by following your primary
calendar, unless another of your computers already followed one; you can change this in
settings.

**What it reads.** From the list: each calendar's name, colour, default reminders and whether
you can write to it. From the calendars you follow: their events. Google sends them complete,
but Tagoror only keeps the title, description, dates and times, repetition and reminder, plus
the identifiers it needs to recognise them. It does not keep guests or location. Events that
ended more than 60 days ago are not imported.

**What it writes.** Planner events and tasks are created in the calendar you choose for new
ones, which at first is the primary one. This **includes those you already had in Tagoror**,
except the ones that ended more than 60 days ago. If you choose "None", they stay in Tagoror,
except those you put in the category of a calendar you follow.
For each one it sends the title, description, dates and times, repetition and reminder, and
adds some data of its own: its identifier, its category, whether it is a task and which days
you completed it. If you change, move or delete in Tagoror an event from a calendar you follow
and can write to, it is also changed, moved or deleted in Google.

**Where it is stored.** Imported events are stored in `events.json`, in your data folder,
alongside your own, and are included in local backups. **If you sync your data, that file also
goes to the destination you chose**: Google Drive, your WebDAV server or the folder. With
Google Drive, you will also see them in the web app for the phone. The list of calendars is
stored in the application's configuration.

**How to stop.**

- Unfollowing a calendar removes the events in its category from Tagoror, but does not delete
  them from Google.
- Turning off planner sync stops it. Events already imported stay in Tagoror, and those already
  sent stay in Google. The permission remains granted until you
  [withdraw it](#your-google-account).

## Your Google account

This applies to both Drive and Calendar, which share the same connection:

- To show you which account is connected, it reads your e-mail address through the Drive API
  and stores it in the application's configuration. That is why `drive.file` is requested even
  if you only use Calendar.
- The access credential (Google token) is stored **only on your computer**, in the
  application's configuration and **unencrypted**. The author of Tagoror never receives it.
- Tagoror's use of information received from Google APIs adheres to the
  [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
  including the Limited Use requirements. This data is not sold or used for advertising, and
  goes only to the sync destinations you choose.

You can **withdraw the permission** at any time from *Settings → Sync → Google Drive →
Disconnect* or, without having to sync with Drive, from *Settings → Sync → Google Calendar →
Google account → Disconnect*. Both ask Google to revoke it and delete the local credential.
You can also do it from
[myaccount.google.com/permissions](https://myaccount.google.com/permissions).

Google grants the permission to Tagoror as a whole, not to each device. Withdrawing it any
of these ways **may therefore also disconnect your other computers and the web app for the phone**. Files
already uploaded to Drive and events in Google Calendar stay there until you delete them.

## WebDAV and Nextcloud

If you choose this option, Tagoror syncs with the server you enter, in a folder named
`Tagoror`:

- **What is sent:** the same as with Google Drive, that is, notes, birthdays, events (including
  those imported from Google Calendar), timers, tracking, collections, voice notes and images.
  The data goes directly from your computer to that server, and whoever runs it may have access
  to it: Tagoror does not encrypt it before sending.
- **Credentials:** the address, user name and password are stored **only on your computer**, in
  the application's configuration and **unencrypted**. The user name and password are sent to
  that server to identify you. If you change the user or the server, or go from `https` to
  `http`, without typing the password, Tagoror deletes the stored one and asks for it before
  syncing. An app password is better, as you can revoke it without changing your main one.
- **Connection:** unless you say otherwise, it uses `https`. If you enter an address starting
  with `http://`, the data and the password travel unencrypted.
- **How to stop:** *Forget* deletes the address, user name and password from the computer.
  Choosing another destination does not. What is already on the server stays there until you
  delete it.

## Synced folder

If you choose a folder, Tagoror copies that same data into it, unencrypted, and reads what it
finds there. It asks for no password and sends nothing over the internet. If another program
syncs that folder, such as Dropbox, OneDrive or Syncthing, it is that program that sends the
data, under its own policy. If you change destination, the files stay in the folder until you
delete them.

## Where the configuration is

Credentials and other connection details are not in the data folder, so they are not synced or
included in backups. On Windows they are in the registry, under
`HKEY_CURRENT_USER\Software\Stride\Tagoror`; on Linux, in `~/.config/Stride/Tagoror.conf`.

## The web app for the phone

[tagoror.appstride.org/app](https://tagoror.appstride.org/app/) lets you see and edit, in
the phone's browser, the data the desktop syncs with Google Drive. Using it is optional.

**Who it talks to.** The browser talks directly to **your own** Google Drive. There is no
server in between: neither the author nor anyone else receives your data.

- The page is downloaded from GitHub Pages. Opening it also loads Google's sign-in program,
  even if you never connect. GitHub and Google receive the usual technical data of any visit,
  such as the IP address. See the policies of
  [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)
  and [Google](https://policies.google.com/privacy?hl=en).
- There are no statistics, advertising or other services, and notes do not load images from
  other websites.

**What permission it asks for.** Only **`drive.file`**: seeing and changing the files
Tagoror creates, not the rest of your Drive. It does not ask for your Google Calendar:
the imported events it shows are the ones the desktop saved to Drive.

- The credential Google gives lasts about an hour and lives only in the page's memory: it is
  not stored, and is gone when you close it.
- It reads your e-mail address from the Drive API to show you the account, to keep the data
  of two accounts apart, and so that Google suggests the same one next time.

**What it keeps on the device**, in the browser's storage:

- A copy of your data (notes, planner, birthdays, timers, tracking and collections), to open
  them without a connection.
- The images you have opened.
- The changes and photos not uploaded yet, and the versions waiting for your review.
- The account's address and the web app's settings.
- The application's own files, so that it opens without a connection.

Tagoror does not encrypt this copy: the device's lock protects it. The system may delete it
on its own, along with anything not uploaded.

**What it writes to your Drive.** Nothing while it is read-only, which is how it starts. If
you turn on editing, it changes the files in the `Tagoror` folder, uploads the photos you
add and keeps an earlier copy in `Tagoror-copias`. Trying it on a copy uses the
`Tagoror-pruebas` folder. Photos are converted before uploading and carry no location, date
or camera details. The file's name does include the moment you added it.

**How to delete the data.**

- **From the phone:** *Más → Sincronización → Quitar mis datos de este móvil* deletes all of
  the above except the application's files, which hold none of your data. Anything not
  uploaded is lost; the app warns you first. You can also delete the site's data in the
  browser's settings.
- **The permission:** removing the data from the phone does not withdraw it. Do that at
  [myaccount.google.com/permissions](https://myaccount.google.com/permissions). Google grants
  it to Tagoror as a whole, so withdrawing it may also disconnect your computers and other
  phones.
- **From your Drive:** the web app never deletes files. Taking out an image or deleting a
  note does not remove the image's file, which is in `Tagoror/images`. The `Tagoror-copias`
  and `Tagoror-pruebas` folders are not deleted on their own either. Delete them yourself
  in Google Drive.

## Contact

For any privacy question, open an issue at
[github.com/Larzt/tagoror/issues](https://github.com/Larzt/tagoror/issues).
