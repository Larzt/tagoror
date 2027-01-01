# Changelog

All notable changes to Tagoror are recorded here. Versions follow
[semantic versioning](https://semver.org), and the format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.3.19] — 2027-01-01

### Added

- **Colecciones: a sorted list is split under headings.** Each saga, author,
  decade, month, initial, priority or rating has its name, how many items it
  has and a line, in the grid and in the lists. In the grid, short groups share
  a line.
- **Colecciones: the sidebar's blocks can be collapsed** by clicking their
  title, and stay that way. The value being filtered by remains in sight.

### Changed

- **Colecciones: the wide mode also says on top what is being filtered**, with
  *Quitar el filtro*.
- **Sagas: "Dune, libro 3" counts as *Dune***, number 3, without the word for
  the number. Also with *vol.*, *tomo*, *parte* and the like.

## [1.3.18] — 2027-01-01

### Added

- **Colecciones: sort and filter by saga.** Saga, or any other field of your
  own, is now in the sort menu and among the filters: in the sidebar when
  wide, in the filter button when narrow.
  - **Sorted by saga**, each one is in reading order: by its number if it has
    one, else by year. What belongs to none goes last, and the lists say the
    saga under the title.
  - **Numbered sagas count as one.** *Mistborn 1*, *Mistborn #2* and
    *Mistborn (3)* are all filtered as *Mistborn*.
  - Saga is always offered as a filter; other fields, once two items share a
    value.

## [1.3.17] — 2026-12-29

### Fixed

- **Colecciones: the tabs follow the order set in *Editar*.** The state in
  progress (*Leyendo*) was always shown first, wherever it had been placed.
- **Colecciones: changing tab leaves nothing selected.** The wide mode marked
  the first item of the new tab while the detail still showed the previous
  one. Now only what is clicked is selected, and the detail empties when a
  search, a filter or a change of state takes that item out of the list.
- **WebDAV: changing the server or the user asks for the password again.**
  Saving with the password left empty kept the old one and sent it to the new
  server, unencrypted too when going from https to http.
- **Google can be disconnected from the Google Calendar settings.** The button
  only appeared after choosing Google Drive as the destination, which started
  uploading the data. It now says beforehand what else gets disconnected, and
  disconnecting during a sync no longer leaves it waiting for Calendar.

## [1.3.16] — 2026-12-16

### Changed

- **Colecciones: ratings with names, given and seen without opening the
  item.** Something finished is rated from 1 to 5, each step with its name:
  1 *No me gustó nada*, 2 *Está bien*, 3 *Recomendado*, 4 *Excelente*,
  5 *Obra maestra*.
  - **Seen at a glance.** In the lists (*Leído*, the wide mode's list) the
    name shows in the accent beside five stones; in the wide mode's grid it
    replaces the state under the cover, with its stones, and is in the
    tooltip. Not rated reads *sin valorar*.
  - **Given in one click.** The stones in the list are clicked: the n-th
    gives n, the one already given clears it, and while hovered they show,
    with the name in the tooltip, what a click would leave. The right-click
    menu of a row or a cover lists the five by name, and the wide mode's
    card has 1–5 buttons. *Editar* still has it too.
  - Ratings given before keep their number.

### Fixed

- **Colecciones: reordering the states no longer drops *en curso*.** Moving
  the state in progress (*Leyendo*) to the first or last place, or another
  state past it, quietly took the mark off it, and with it the reading card,
  the percentage and the page, in the list and in *Editar*. That move is now
  not offered, with a tooltip saying why; the pages read were never lost.
- **Planner: saving an edit no longer jumps to another day.** Pressing Enter
  (or *Guardar*) after editing an event took the planner to the date in the
  form, which for a repeating event is the series' first day, far from the
  one being looked at. It now stays where it was, and moves only for a new
  event or when the date itself was changed.

## [1.3.15] — 2026-12-03

### Fixed

- **Every tag can be reached.** The *+ Tag* list showed the first eight and
  the rest only by typing; it now scrolls (wheel or arrows) through all of
  them. The sidebar listed the eight most used and nothing else: the rest are
  behind *N more*, and the one filtered by always shows. In the narrow layout,
  with many tags the filter menu is a search over a scrolling list instead of
  a menu taller than the screen.
- **Picking tags.** The list stays open, so several can be added in a row,
  and opens above *+ Tag* when there is no room below, instead of covering it
  and running off the screen.
- **Long tags no longer widen the item form.** Chips were laid in a grid of
  three columns as wide as their longest tag, which pushed fields and buttons
  out of the dialog; they now wrap by width, in the form and in the detail.
- **Edit collection** used only the height its first draw needed, so the tag
  list was seen through a slot; it now takes the room there is, the rows line
  up whatever their count, and a new one scrolls into view.
- A tag filter that leaves a tab empty says so ("Nothing here with this
  filter", with *Remove the filter*) instead of "Nothing matches the search",
  and the detail no longer shows the item the filter left out.
- Tags with the same count are sorted alphabetically with accents in place
  (*Épica* with the E's), and the collection name in the header is no longer
  cut short ("Libra…").

## [1.3.14] — 2026-12-03

### Added

- **Notices can be dismissed.** The new version notice, the sync error and
  *Session deleted* have a × next to their button. A dismissed version stays
  away until a newer one is out; a dismissed sync error, until a sync goes
  through or a different error comes (and on the next start). Alarms keep
  *Stop*, and the missing data folder cannot be dismissed: nothing is saved
  while it shows.

## [1.3.13] — 2026-12-03

### Fixed

- **The tray icon no longer crashes Tagoror.** On desktops whose tray goes
  through D-Bus (Waybar, Plasma, …) Tagoror closed with a segfault at startup,
  when it rebuilt the tray menu: the old menu was deleted before the tray had
  the new one. Now the icon appears and closing leaves it in the tray.
- **Opening Tagoror again brings it to the front on tiling compositors.** On
  Hyprland, Sway and i3, opening it from the launcher, a bar button or the tray
  while it was already open on another workspace did nothing: the compositor
  ignores a window that asks for focus on its own. Tagoror now asks the
  compositor to go to it, as Discord or Spotify do. Closing it still only sends
  it to the background, and the tray icon there always brings it forward
  instead of hiding it.

### Added

- **Settings → Window → Tray icon**, on by default. Off suits a bar with its
  own Tagoror button, such as Waybar, so there are not two icons: on a tiling
  compositor closing still sends it to the background, and elsewhere closing
  quits, since there is no icon to come back from.

## [1.3.12] — 2026-11-29

### Added

- **Colecciones: tags of your own, picked from a list.** Each collection has
  its list of tags, under *Etiquetas* in *Editar colección*: **+ Etiqueta**
  adds one, a row's name renames it on every item that has it, and **×**
  takes it off them (the count beside it says on how many). Two renamed to
  the same name become one.
- In the item's card, **+ Etiqueta** opens the list with a **search field**
  over it instead of a field where the tag had to be typed: typing filters
  it, Enter or a click picks one, and a name that is not there is offered as
  *Crear «…»*; it joins the list on *Guardar*.
- Tags typed on items before this version make up each collection's first
  list, A–Z, and lists and items compare tags without case, so
  "Fantasía" and "fantasía" are one.

## [1.3.11] — 2026-11-29

### Changed

- **Tiling compositors (Hyprland, Sway, i3, niri, river): always a window.**
  There is no desktop to stick the widget on, so Tagoror opens as an ordinary
  window whatever *Modo aplicación* says (the preference is kept for regular
  desktops). The header keeps only **close**, which sends it to the
  background as Discord does: reminders and timers keep running, and the
  tray icon or launching Tagoror again brings it back, even with no tray in
  the bar. Minimise, maximise, the dock, the resize grips and the
  *Modo aplicación* switch are gone there; **Ctrl+M** also sends it to the
  background, and **Ctrl+Q** or *Salir de Tagoror* in "⋯" quits.

## [1.3.10] — 2026-11-09

### Changed

- **New events take a double click** on an empty hour of the day and week
  views. A single click there no longer opens the form, so clicking around the
  planner does not start an event by accident. Enter, **+** and the right-click
  menu work as before.

## [1.3.9] — 2026-11-09

### Changed

- **Colecciones, wide mode: a large cover in the item's card.** It was 70 px
  beside the title, too small to make a picture out; now it sits on top,
  centred, as wide as the column allows up to 240 px at 2:3, and follows the
  column as its edge is dragged. The kicker, title and author go under it. A
  cover without a picture shows the title in letters that grow with it.

## [1.3.8] — 2026-11-09

### Fixed

- **Colecciones, wide mode: the sidebar scrolls.** Collections, lengths,
  eight tags and the goal need some 520 px; in a shorter window they were
  squeezed into each other. The goal's heading is elided rather than pushed
  out when the sidebar is at its narrowest.
- **Colecciones: fields of your own show in the item's card.** A book's
  *Saga* (or any field added to a collection) was only seen in *Editar*; the
  wide mode's card lists the ones filled in, before the synopsis, and the
  tiles' tooltip has them too.

## [1.3.7] — 2026-11-08

### Added

- **Colecciones, wide mode: columns that can be resized and a detail that can
  be hidden**, as in Spotify. The hairlines between the collections, the
  centre and the item's card can be dragged (in the accent while hovered):
  the sidebar from 160 to 360 px, the card from 240 to 520, the centre
  taking what is left and the grid redoing its columns as it goes. An *ⓘ*
  button next to the grid/list switch hides or shows the card. The widths
  and whether the card is shown are remembered.

## [1.3.6] — 2026-11-08

### Fixed

- **Colecciones: the yearly goal.** It counts what was finished this year,
  so anything finished with no date counted nowhere, silently: three books
  read showed "0 / 6". Now:
  - The card of something finished has **Terminado el**, the day it was
    finished — today when it is moved there in the card, editable, and
    empty for "no date".
  - The RETO card says how many finished have no date and so do not count.
  - The goal is changed right on it (*Cambiar*), or set with *Ponerse un
    reto* when there is none; before, only *Editar colección* had it, and
    nothing said so (its menu entry now reads "Nombre, estados, campos y
    reto").
  - The narrow panel shows it too, in the finished tab under this year's
    figures; before it was only in the wide mode's sidebar.
  - Sorted by date, something finished with no date says "sin fecha de fin"
    instead of a bare "terminado".

## [1.3.5] — 2026-11-08

### Added

- **The pages' order in the navigation can be changed**: *Ajustes → General
  → Orden de las páginas* moves each one up or down. *Notas* is the app
  itself and stays first. Pages turned off keep their place for when they
  come back, and the shortcuts stay with their page (Ctrl+2 is the planner
  wherever it sits).

### Changed

- In Spanish the *Planner* is now the ***Planificador*** — in the
  navigation, its page, the palette, the shortcuts, the features and
  Colecciones' "Bloque de lectura en el Planificador". English keeps
  *Planner*.

## [1.3.4] — 2026-11-08

### Added

- **Colecciones: cover pictures.** A book, game, film, series or record can
  have a picture as its cover instead of a colour. In its card, a click on the
  cover offers *Elegir imagen…*, *Quitar imagen* (back to the colour) or
  *Cambiar el color*; an image file dragged onto the cover does too. The
  picture fills the cover wherever it shows — the rows, the reading card, the
  grid (shaded so the year, title and author still read over it) and the
  wide mode's card.
  - It is copied into `images/`, next to the notes' pictures, scaled down to
    720 px tall and saved as JPEG, and synced with them. Nothing is copied
    until *Guardar*; replacing or removing a picture, or deleting the item,
    deletes its file.

## [1.3.3] — 2026-11-08

### Added

- **Colecciones: synopsis.** Books have a *Sinopsis* field — a few lines,
  edited in a box that wraps — shown in the wide mode's card. It is on in the
  Libros template and turns on by itself in existing libraries (it can be
  switched off in the collection's fields like any other). A field of your
  own called *Sinopsis* becomes the built-in one, text included.
- **Colecciones: filter by length.** In a library, by pages: up to 250,
  251–500 or over 500, each with its count. Wide, under the tags in the
  sidebar; narrow, in the filter button's menu (the old tag button), which
  has the tags too. It combines with the tag, and the narrow panel says what
  filters on top — *Solo «Fantasía» · Hasta 250 p.*

### Fixed

- **Colecciones: changing the page no longer needs *Editar*.** The wide
  mode's card has the reading card's progress — bar, "p. 212 / 496", what is
  left, *+10 p.*, *+25 p.* and the page typed — and the right-click menu of a
  book in progress has them too, from the grid or the list.

## [1.3.2] — 2026-11-08

### Fixed

- **Colecciones, narrow panel**: a tag chosen in the wide mode stayed on when
  the window was narrowed, where the tags are not shown, so only that tag's
  items appeared with no way to tell why or to clear it. Now the narrow panel
  says it on top — *Solo «Fantasía»* — with *Quitar el filtro*, and a tag
  button next to the sort lists every tag with its count, to filter or go back
  to all. The empty messages count the tag as a filter, and *A continuación*
  is hidden while filtering.

## [1.3.1] — 2026-11-08

### Fixed

- **Colecciones, wide mode**: the grid's tiles no longer lose information at
  some window sizes. The columns follow the window as it is resized, each tile
  keeps the height its width needs (the state and priority under the cover
  were cut off), and a long title wraps into the lines the cover has room for
  and ends in "…", instead of losing its beginning. The state under a tile is
  elided before it reaches the priority stones ("por escuchar"), and the
  tooltip has the whole title, author and progress.
- **Colecciones, list mode**: what is in progress shows its progress — a bar
  under the title and "p. 212 / 496 · 43%" on the right — in *Todos* and in
  the in-progress tab. Tiles show the percentage next to the state too.
- Every template is covered, not only Libros: tiles show the year and the
  author only if the collection uses those fields, and the progress uses each
  template's unit (episodes, etc.).

## [1.3.0] — 2026-11-08

### Added

- **Colecciones, a new page (Ctrl+6)**: lists of things that move through
  states, starting with a library — *Pendiente*, *Leyendo* and *Leído*.
  - *Leyendo* shows a card per book with its cover, since when, the progress
    bar ("p. 212 / 496", "43% · 284 p. to go"), quick *+10 p.* and *+25 p.*,
    a field for the page and *Terminado*, which files it as read today. Under
    the cards, the next three in the queue, one click from starting.
  - *Pendiente* is the queue: by priority, with a grip to reorder it by hand
    (dropping a book among another priority gives it that priority), and its
    total of pages.
  - *Leído* has this year's figures — books, pages, average per month — and
    the rating as stones.
  - Sort by priority (rating among the read), year, author by surname, title
    or date added (finished among the read), each with its own direction and a
    row that turns it round in words; the order is kept per collection.
  - Each book has a card: cover colour, title, author and what it sorts by
    (the last word unless told, for "Liu Cixin" or "García Márquez"), year,
    pages, date added, state, progress, priority, rating, tags and a reading
    note — a Markdown note created the first time and opened on its page.
  - Collections are made from a template (Libros today; Películas, Series,
    Juegos, Discos and En blanco share the shape) whose states can be
    renamed, reordered, added or removed, and whose fields can be switched on
    or off, plus fields of your own and a yearly goal.
  - In the app mode's width it becomes three columns: the collections, tags
    and the yearly goal; *Todos* and the states as a grid of covers or a list;
    and the selected book's card, with a reading block in the Planner and the
    clock in Seguimiento.
  - Stored in `collections.json` next to the notes, with the same backups and
    sync as the other files. It is one more part that can be turned off.
- **Choose which parts of Tagoror to use.** The first start opens a welcome
  with a switch for each optional part — the *Planner*, *Timers*,
  *Cumpleaños* and *Seguimiento* pages, and *Checklists*, *Recordatorios*,
  *Notas de voz* and *Notas Markdown* — all on; text notes are always there.
  *Settings → General → Funciones* changes it later.
- A part turned off disappears from the navigation, from its shortcuts, the
  command palette, the tray menu and the new-note menu (and reminders from the
  planner's form), and stops ringing: birthdays and planner events no longer
  sound, and what was ringing goes quiet. **Nothing is deleted**: notes of a
  type turned off stay on the list, and turning a part back on brings back
  everything it had.
- Existing installs keep everything on and never see the welcome.

### Changed

- Section titles (*A CONTINUACIÓN*, the days in Seguimiento, the command
  palette's groups…) are in the muted grey (#8b909a) instead of #636872, which
  barely read on the panel.

## [1.2.6] — 2026-11-08

### Added

- **Taller text notes, to read them comfortably**: hovering a text or Markdown
  note's body shows a grip on its bottom edge; drag it to give the note any
  height, with a scrollbar for whatever still does not fit. The right-click
  menu has *Más alta* (a step taller) and, once resized, *Tamaño original*,
  which brings back the usual card that grows with its text — as does a double
  click on the grip. Each note keeps its own height, and it syncs with it.

## [1.2.5] — 2026-11-08

### Fixed

- **Markdown: a list or a quote no longer swallows the text after it.** A
  plain line right under `- item` or `> quote` was taken, as CommonMark does,
  as more of that item, so everything written after a list ended up inside its
  last point. Now that line starts a paragraph of its own; to carry on an item
  on the next line, indent it (`  more of the item`). This applies to the
  Markdown note's preview and to its card.

## [1.2.4] — 2026-11-08

### Added

- **Any colour for a planner category**: under the ten default swatches, the
  category editor has a field for another colour — `#rrggbb` or a name such as
  `teal` — with a sample that follows what is typed; Enter saves it. Custom
  colours already used by other categories show up as extra swatches (up to
  five), so a colour typed once is one click away the next time.

## [1.2.3] — 2026-11-08

### Added

- **Long planner titles can wrap**: *Settings → Appearance → Títulos del
  planificador* chooses between *Cortar* (one line ending in "…", as before and
  still the default) and *Varias líneas*. Wrapped, a block in the day and week
  views uses every line it has room for, keeping the time underneath, and a
  month chip grows to up to three lines; `+N more` counts whatever no longer
  fits in the cell.

## [1.2.2] — 2026-11-03

### Added

- **A date range for repeating events and tasks**: under *Repetición* the
  form now has *Se repite hasta*, the last day of the series. It runs from the
  event's date to that day, both included; left empty it repeats with no end,
  as before. Dragging the series moves its last day with it, and Google
  Calendar receives it as the rule's end.

## [1.2.1] — 2026-11-03

### Added

- **Delete from the right click** in the planner: events, tasks and reminders
  go without opening the form. On a repeating event it reads *Eliminar la
  serie*, since it removes the whole series, as the form's Delete does.

## [1.2.0] — 2026-11-03

Copy and paste in the planner, to repeat a task on another day without
writing it again.

### Added

- **Ctrl+C copies** the event, task or reminder under the pointer (or the
  block with keyboard focus), and **Ctrl+V pastes** it where the pointer is: on
  the day or week grid at that quarter hour, keeping its length; on the month
  or the all-day band on that day, at its own time. Off the view it goes to the
  selected day. What is copied is taken whole, so it can still be pasted after
  the original is edited or deleted, as many times as needed.
- **Ctrl+D duplicates** in place: the copy appears beside the original, ready
  to be dragged elsewhere, and the clipboard is left alone.
- **Right click** on an item: open, copy, duplicate and paste; on an empty hour
  or day: paste there or create something new.
- **Duplicar** in the edit form (also Ctrl+D) turns it into a new one with the
  same fields and the date selected, for a copy on another day; the original is
  not touched.
- A copy is a new element: unticked, not rung yet, and not linked to the
  original's Google event — in a Google calendar's category it is uploaded as a
  new one. A copied series starts again on the day it is pasted. A pasted
  checklist starts unticked and gets its own copy of the images.
- Copying also puts the title, day and time on the system clipboard as text, to
  paste into a note or a message. Copying something else elsewhere replaces it,
  as with any clipboard.
- *Settings → Shortcuts* lists the three under *Planner*.

### Fixed

- **A right click on a month day or the all-day band** no longer opens the day
  as if it were a left click.

## [1.1.0] — 2026-10-26

Seguimiento: a fifth page with a clock that adds up your hours, per task and
per project.

### Added

- **Seguimiento** (**Ctrl+5**), after Birthdays in the navigation; no existing
  shortcut changes. Type what you are on and press Enter, or click a recent
  task: the clock counts up on a card in the project's colour, with pause and
  stop. The project is optional and remembered per task.
  **Ctrl+Shift+Space** pauses or resumes from any page.
- **In the navigation**, while a session runs, the item reads `h:mm` after a
  dot in the project's colour — hollow and dimmed while paused — and hovering
  it shows a card with the task, pause and stop.
- **Registro**: sessions grouped by day with their totals, and today's line
  from 8 to 20 h with the unlogged gaps hatched. ▶ starts a session again, ⋯
  edits, duplicates (Ctrl+D), moves it to another project or deletes it (Del),
  with *Undo* in the notices instead of a question.
- **Adding a past session** (+ or Ctrl+N on the page) proposes the end of the
  last session and now; start, end and duration recompute each other, and
  overlaps warn without blocking.
- **Resumen**: the week or the month as bars stacked by project, total hours
  with the daily average, and the estimated amount of what has a rate.
- **Proyectos** with eight fixed colours, an optional client and hourly rate.
  Changing the rate asks whether past sessions follow it; archiving hides a
  project without losing its hours.
- **Export to CSV** for invoicing, from the period on screen: per session or
  per day and task, optional totals per project, with a preview. In Spanish it
  uses `;` and a decimal comma, as Excel expects.
- From 720 px wide the clock spans the page and Registro and Resumen sit side
  by side.
- Sessions are kept in their own `tracking.json`, backed up with the rest under
  the same timestamp and synced like the other files.

## [1.0.4] — 2026-10-16

A "+" for new areas, alarm tones to choose from, a compact layout, finished
lists that say so and a title that stays put.

### Added

- **A "+" after the last area tab creates an area**, as in a browser's tab
  bar. It is a bare grey "+", so it does not compete with the filled new-note
  one at the end of the row. Double-clicking the empty strip after it does the
  same, and Ctrl+T still works.
- **Alarm tone and volume.** *Appearance → Alarm* offers four built-in tones —
  two beeps (the one so far), bell, digital and rising — or a WAV of your own
  (16-bit PCM, up to 8 MB, copied into the data folder), plus a volume slider;
  it was fixed at 60 %. Picking a tone, letting go of the slider or *Test*
  plays it once. If the custom file goes missing, the two beeps ring instead
  of silence.
- **Density.** *Appearance → Density → Compact* tightens the cards' margins
  and the gaps between them, so more notes fit.

### Changed

- **A folded checklist shows when it is finished.** With every item ticked,
  its count turns into a ✓ in the accent (✓ 4/4), so a done list can be told
  apart without unfolding it.

### Fixed

- **Leaving a Markdown note no longer selects its title.** Back on the list
  the card is scrolled into view but the focus stays on the list, so the next
  key pressed does not overwrite the note's name.

## [1.0.3] — 2026-10-13

Checklists that ring, and the minimise button where you expect it.

### Added

- **Checklists can have a reminder.** Optional: *Añadir recordatorio* in the
  list's menu gives it a date, with the same quick picks and repetition as a
  reminder. A dated list shows its date above the items, rings, appears on the
  planner and can be silenced or postponed like any reminder. *Quitar fecha*
  takes it back to a plain list.

### Changed

- **In app mode minimise comes after ⋯**, together with maximise and close
  (⋯ – □ ✕), where window buttons usually sit. As a panel, folding to the dock
  stays before ⋯.

## [1.0.2] — 2026-10-13

App mode in Tagoror's own clothes, and the timer on the folded dock.

### Changed

- **App mode no longer has the system's white title bar.** The window keeps
  Tagoror's look: the header is its title bar (drag to move, double click to
  maximise), its edges resize it, and minimise, maximise and close sit next
  to ⋯. Maximised, switching page no longer resizes the window, and the size
  saved is the one it restores to.
- **The folded dock shows the running timer.** The countdown of the timer that
  ends first sits in a pill over the tile's bottom edge, as it does on the
  Timers item of the navigation.

## [1.0.1] — 2026-10-10

Folding in one click, resizing that works on Windows, and no more flashing window.

### Changed

- **Folding to the dock is back in the header**, a button next to ⋯ on every
  page, so the panel gets out of the way in one click instead of two. In app
  mode the same button minimises. Ctrl+M and the entry in ⋯ still work.
- New screenshots of the 1.0 interface and the new icon in the README, on the
  website and in the AppStream data.

### Fixed

- **A tiny window flashed in the middle of the desktop** when switching area
  (or anything else that rebuilds the list) with a checklist or a repeating
  reminder in it. The pencil of each checklist item and the repeat icon were
  shown before being placed in their card, and a widget shown with no parent
  opens as a window of its own until it is placed.
- **Resizing from the edges on Windows.** The grab band outside the frame let
  clicks through to the window behind wherever the shadow faded out — along
  the whole top edge, among others — and the band over the frame itself was
  3 px wide with no resize cursor. Each edge and corner now has a grip of its
  own that always takes the mouse and shows the cursor, with larger corners.

## [1.0.0] — 2026-10-09

A simpler interface: one fixed place for everything.

### Added

- **Markdown notes.** A note type of its own (Ctrl+⇧M): the card shows it
  rendered, and clicking opens its page — the raw text with the syntax dimmed
  and line numbers, or the preview (Ctrl+E), with a formatting bar (bold,
  italic, heading, list, code; Ctrl+B and Ctrl+I) while you edit. There Enter
  is a new line and Ctrl+Enter takes you back.
- **Fold any note** to its title with the chevron. Folded, it still says what
  matters: a checklist's 2/4, a reminder's time (in red while it rings), a
  recording's length.
- **Sync with more than Google Drive.** *Settings → Sync* offers a **WebDAV**
  server (Nextcloud, ownCloud, most NAS — best with an app password) or a
  **synced folder** kept in step by Syncthing, Dropbox, OneDrive or the
  Nextcloud client, besides Google Drive. All three merge note by note, so two
  computers editing at once don't overwrite each other. Choose when it runs: on
  save, every 5 minutes, or by hand. If you already used Drive, nothing changes.
- **Google Calendar is a connection of its own**, independent of where the
  notes sync: it works with any of the three, or with none.
- **Settings in tabs**: General, Appearance, Sync, Shortcuts (every shortcut
  in one place) and About.
- **A start screen** that says what it is waiting for — loading, syncing,
  looking for updates — while the stones of the tagoror light up in a ring.
  It only appears when there is something to wait for, and never when
  Tagoror starts hidden: the new `--tray` option starts it straight into the
  tray, for autostart.
- **Command palette (Ctrl+K)**, also in the ⋯ menu: type to go to any page,
  create any kind of note or switch area, from anywhere. Accents don't matter —
  *cumple* finds Birthdays, *recor* a new reminder — and ↑↓, Enter and Esc
  drive it.

### Changed

- **Text notes are plain text.** What you type is what you see. Text notes you
  had already written in Markdown were turned into Markdown notes when 1.0
  first opened them, so none of your formatting was lost.
- **Navigation that stays put.** Notes, Planner, Timers and Birthdays live in a
  bar along the bottom, with the open page marked; widen the panel past 480 px
  (the planner does) and it becomes a rail on the left. Before, each page was a
  header button that took you back to the notes when pressed again. Ctrl+1…4
  open them.
- **The header is just the page's name and ⋯** — settings (Ctrl+,), app mode,
  fold to the dock (Ctrl+M) and *About Tagoror* moved there. Settings has a
  back arrow; Escape still closes any page.
- **One row for the areas, search and new notes.** The search box unfolds over
  the tabs when you press the magnifier or Ctrl+F, and says so when nothing
  matches. The **+** opens the note types with their shortcuts: Ctrl+N for a
  text note straight away, Ctrl+⇧L, Ctrl+⇧R and Ctrl+⇧V for the others.
- **Area shortcuts are now Alt+1…9** (Ctrl+1…4 belong to the pages).
- **One place for notices.** A ringing reminder, birthday, timer or event, a
  data folder that isn't there, a failed sync and a new version all show in a
  single card over the bottom of the list, most urgent first, with *1 of N* to
  see the rest. Alarms can be stopped or snoozed from there. Nothing slides in
  under the header pushing your notes down any more.
- **Timers, redone.** The running (or chosen) timer sits on top with its
  ring and *Pause*, *+1 min* and *Reset*; the rest are listed as saved, and
  the *Quick* chips (1′ to 45′) start one at once. The **+** in the header
  opens the form for a named one.
- **Birthdays, redone.** The next one sits on a card with a soft colour
  backdrop and the days left in large figures; everyone else is a card in a
  grid of one or two columns, by month. **+** in the header adds one.
- **The dock is the tagoror's ring of stones.** While something rings the
  stones turn red, a halo beats around it and a badge counts the alarms.
- **The running timer's countdown** shows in the navigation, and a red dot on
  Notes tells you a reminder is ringing while you are on another page.

### Fixed

- Two computers that had never reordered their notes could keep sending their
  own order to each other on every sync; they now settle on one.

### Removed

- The footer with its counters and hints, and the resize corner — the panel
  resizes from any edge since 4.3.

## [0.17.0] — 2026-10-09

A date picker, Enter to finish, resizing from any edge, and a new typeface and icon.

### Added

- **Date picker for reminders.** The date menu now has a small month to pick
  the day, a column of times in steps of **5 or 15 minutes** (the choice is
  remembered) and quick picks — in an hour, today or tomorrow at 18:00,
  tomorrow at 09:00, next Monday at 09:00. Days already gone can't be chosen;
  the arrows, Page Up/Down and Enter work inside the grid, and *Save* confirms.
  It replaces the field where the date had to be typed as `dd/MM HH:mm`.
  A birthday's alert time is picked from the same column of times.
- **Resize from any edge.** The panel can be grabbed by any of its four edges
  or corners, not only the bottom-right one. In app mode the system frame
  already did this.

### Changed

- **Enter finishes, Shift+Enter breaks the line.** In a text note or a
  reminder's details, Enter now finishes writing (Ctrl+Enter too) and
  Shift+Enter starts a new line; the footer says so while you write. Enter in
  a note's title finishes it as well. An input method composing a word keeps
  its Enter.
- **IBM Plex Sans is the default typeface**, bundled together with IBM Plex
  Mono, which times, dates and counters already asked for but which was only
  there if it happened to be installed. They replace Libron, which is no
  longer bundled; the system's font or any installed one can still be chosen
  in *Settings → Appearance → Typeface*. Both are under the SIL Open Font
  License 1.1, installed alongside Tagoror's.
- **New icon**: seven stones in a ring around the sun, with a simplified
  version for small sizes.

### Fixed

- The *New timer* card no longer runs off the right edge of the panel at its
  minimum width.

## [0.16.0] — 2026-10-06

Search and new note next to the notes, a typeface of its own, and copying a note as text.

### Added

- **Copy a note's contents.** Right-click a text, checklist or reminder note and
  pick *Copy contents*: its title, date, text (as Markdown), checklist items as
  `- [ ]` / `- [x]` tasks and links go to the clipboard. Voice notes don't
  offer it — their content is the recording.

### Changed

- **Choose the typeface.** *Settings → Appearance → Typeface* switches between
  [Libron](https://github.com/nicoverbruggen/libron) (SIL Open Font License
  1.1), now the default and shipped inside the binary so it looks the same on
  every system, the system's own font, or any font installed on the computer —
  type its name, or just the start of it. Times, dates and counters keep their
  monospaced face. Libron's licence is installed alongside Tagoror's.

- **Search box and new-note button under the workspaces.** They left the header
  for a row of their own right below the area tabs, only on the note list. The
  search box is always there — no need to open it first — and the **+** sits
  beside it. **Ctrl+F** jumps to the search and **Ctrl+N** opens the new-note
  menu.

## [0.15.0] — 2026-10-03

A fuller tray menu, and app mode behaving like an ordinary window.

### Added

- **More in the tray menu.** Besides showing, hiding and creating notes, it can
  now **bring Tagoror to the front** (out of the desktop layer until you send it
  back), **send it to the back**, fold or unfold it (minimise in app mode),
  **open any page** directly — notes, planner, timers, birthdays or settings —
  and switch **Always on top** and **App mode** without opening settings.

### Changed

- **Size per page is now the widget's alone.** In app mode the window keeps the
  size and place you give it whichever page is open, and the switch no longer
  shows in settings. Your choice is kept for when you go back to the widget.

## [0.14.0] — 2026-09-29

Workspaces, the planner in step with Google Calendar, an ordinary-window mode,
and events you move by dragging them.

### Added

- **Workspace areas.** The note list is split into tabs (*Personal*, *Work*,
  whatever you need), each with an optional monochrome glyph. **Ctrl+T**
  creates one, **Ctrl+1…9** switch, **F2** renames, and dropping a card on a
  tab moves the note there. Deleting an area asks whether to move its notes or
  delete them. Areas sync through Google Drive; which one is open is kept per
  computer.
- **Sync with Google Calendar**, both ways, as part of the Google Drive sync.
  Turn it on per computer in *Settings → Google Calendar*; each calendar you
  follow becomes a planner category with Google's name and colour, and events
  in Tagoror's own categories go to the calendar you choose. Repeating events,
  all-day and multi-day events come across; unfollowing a calendar never
  deletes anything in Google.
- **App mode** (*Settings → Window*): Tagoror as an ordinary window with the
  system's title bar, in the taskbar and Alt+Tab, instead of the frameless
  widget on the desktop. The **–** button minimises instead of folding to the
  dock.
- **Drag to reschedule in the planner.** In the day and week views drag an
  event or reminder to another hour or day (in 15-minute steps), or drag its
  bottom edge to change when it ends; in the all-day band and the month view,
  drag it to another day. Moving one occurrence of a repeating event moves the
  series, as editing it does. Escape cancels the drag.
- The planner has **all-day and multi-day events** and a **yearly** repeat.

### Changed

- The planner's categories show Google calendars apart from Tagoror's own,
  under their own heading, both in the side panel and in the event form.
- New screenshots in the README and on the website, all in English.
- Code comments are now in English and in Doxygen format.

## [0.13.0] — 2026-09-27

Checklist items you can reorder, and a website.

### Added

- **Reorder checklist items.** Drag the grip at the end of an item's row, or
  press **Alt+↑** / **Alt+↓** on its checkbox; the list scrolls along when a
  drag reaches its edge, and the focus follows the item so it can keep moving.
- **A landing page** at <https://larzt.github.io/tagoror/>, in Spanish and
  English, with downloads for Linux and Windows.

### Fixed

- **Builds made from an older build tree reported an old version**, so the
  update check saw the release already installed as a new one. The version
  now follows `CMakeLists.txt` unless it is overridden on purpose, and the
  AppImage script passes it explicitly.

## [0.12.0] — 2026-09-27

A tidier settings page, and pages that no longer push each other around.

### Changed

- **The settings page is organised into sections.** Each one has a header
  with its icon and keeps its options together in one group, separated by
  thin lines; accent, opacity and text size are gathered under *Appearance*,
  and the language and text-size choices are a single segmented control with
  equal widths instead of loose buttons.

### Fixed

- **One page's size moved the others.** With *Size per page* on, a large page
  that opened leftwards or upwards near the screen edge dragged the window's
  corner along, and every page after it opened from there. All pages are now
  placed from the note list's position, so each one always opens in the same
  place, and folding to the dock and back no longer shifts anything.

## [0.11.0] — 2026-09-27

Categories of your own in the planner, a choice of how early an event alerts,
an alarm that no longer rings forever, and a window size for each page.

### Added

- **Your own planner categories.** Create them with a name and one of ten
  colours from *New category* in the side panel or *New…* in the event form;
  the pencil next to each one renames it, recolours it or deletes it (its
  events move to *Other*). They live in `events.json`, are backed up with the
  events and sync through Google Drive like everything else.
- **How early an event alerts**: none, at the start, 5, 10, 15 or 30 minutes,
  1 or 2 hours, or a day before. Existing events keep their ten minutes.
- **Size per page.** The planner, timers, birthdays and settings each remember
  their own window size, so enlarging one no longer enlarges the note list.
  It can be turned off in settings (*Window → Size per page*).

### Changed

- **The alarm goes quiet after a minute** instead of looping until someone
  stops it. Whatever rang stays red on its card, in the alarm strip and on the
  dock and tray icon until it is acknowledged. A new alarm restarts the minute.
- The alarm strip says the day, not just the time, when an event alerted the
  day before.

### Fixed

- **Closing a page selected the first note's title**, as if to edit it: the
  focus now stays on the page's header button.

## [0.10.0] — 2026-09-22

A planner in place of the calendar, timers, Markdown in text notes, a text-size
setting and a panel that can be used without the mouse.

### Added

- **Planner.** The calendar button now opens day, week and month views with
  events and tasks of their own: a start and an end, a category, an optional
  daily, weekly or monthly repeat, and an alert ten minutes before. Tasks are
  ticked per day, so a repeating one is not marked done all at once. Reminders
  and birthdays are drawn on the same grid and can be hidden by category. The
  panel widens while the planner is open and goes back to its size afterwards.
  Events live in `events.json`, backed up together with the notes.
- **Timers.** A page of their own from the stopwatch button: create one with a
  name and a duration (or 1/5/10/25 minutes), pause, reset or delete it. A
  timer stores when it ends, so time keeps running with the app closed. The
  running one counts down in the footer; when it finishes the alarm plays and a
  red strip offers *+1 min* or *Stop*.
- **Markdown in text notes** (and in reminder details): headings, bold,
  italic, code, lists, checkboxes, quotes and links are shown formatted and turn
  back into plain text while you edit. Single line breaks are kept, so existing
  notes look the same.
- **Text size**, in four steps with a live sample, from settings. It scales
  what you write and leaves the chrome alone.
- **Keyboard navigation.** Tab reaches everything clickable — menu rows,
  settings rows, switches, swatches, link rows, the date chip, timers and each
  block of the planner — Enter or Space activates it, arrows move through menus
  and the month, and the focus ring only appears when the focus came from the
  keyboard.

- **Sync between computers through Google Drive.** Connect the same Google
  account on several computers and they share notes, planner events and tasks,
  birthdays, timers, voice notes and images through a `Tagoror` folder in your
  Drive. Changes are merged element by element — the newer version of each note
  or event wins, what exists on only one side is added, deletions propagate —
  so nothing is overwritten wholesale. It asks for the narrowest permission
  (`drive.file`). Builds need an OAuth client ID (see the README); without one
  the option is shown disabled.

### Fixed

- **Deleting a reminder while it was ringing left the alarm playing**, with
  nothing left on screen to stop it. Deleting a ringing timer or event, or
  reloading the notes from a backup or another folder, now stops it too.

### Changed

- The day list under the month grid is gone with the old calendar: picking a
  day opens it in the day view instead.

## [0.9.0] — 2026-09-18

Two new pages and a settings screen that is no longer a dropdown. The version
jumps to 0.9.0 because the panel stopped being "a list of notes with a calendar
attached": it now has four pages, and birthdays are kept in a file of their own.

### Added

- **Birthdays.** A page of their own, reached from the cake button in the
  header. The next birthday due is highlighted on a card — whether it falls
  today or in three months — and the rest are listed under month separators.
  Each person keeps a name, a day (the year is optional: without it there is no
  "turns 32"), a free-text relation, and an optional reminder that rings on the
  day through the same alarm as everything else. Today's card offers to mark
  them as greeted, a mark that expires on its own at the end of the year.
  - A birthday is **not** a yearly reminder note. Twenty of them in the note
    list would be twenty cards nobody wants to read there.
  - The list can be ordered **by how long is left** — the current month first,
    wrapping round the year — or **by the calendar**, January to December. The
    choice is remembered.
  - A 29 February is only ever a 29 February: it waits for the leap year
    instead of sliding to the 28th, the same rule repeating reminders follow.
- **Renaming checklist items.** Each row has a pencil that turns its text into a
  field; Enter or clicking away saves it, Escape leaves it alone. Clearing the
  field does **not** delete the item — there is a button for that, and emptying
  it by accident must not cost the line.

### Changed

- **Settings are a page, not a dropdown.** A menu row had nowhere to put a
  switch, a slider and a folder path without becoming a column taller than the
  panel it covered. The accent, the opacity, the language, the window options,
  the storage folder, the backups and the microphone now live on a page built
  like the calendar and the birthdays pages. Backups and the custom accent
  colour stay as their own menus, reached from a button: they are dialogues
  with their own flow, not rows.
- The header title names the page you are on, and **Escape closes any page**
  back to the note list.
- **Birthdays are stored in `birthdays.json`**, beside `notes.json` in the same
  data folder, so they still travel with the notes and still ride the USB
  stick. A folder from an earlier version has them inside `notes.json` and they
  are moved across on first run. Both halves are backed up together under one
  timestamp, and restoring one restores the other; a copy from before the split
  has no birthdays half, and then the current ones are left alone rather than
  wiped.

### Fixed

- **A checklist item that was one long unbroken word clipped every card in the
  list.** `wordWrap` breaks at spaces, so a password or a separator-less file
  name demanded the width of that whole word as the card's minimum — measured,
  335px against the 284 the list has — and one card over the edge clips all of
  them. The card's minimum no longer depends on what anybody types.

## [0.8.0] — 2026-09-07

This release exists because Tagoror lost someone's notes. A storage folder on a
USB stick that was not mounted yet made the app believe it was a fresh install,
and the demo notes it seeded were then written over the real file the moment the
stick appeared. Everything below follows from that: one rule for the bug, and a
backup system so that a bug of that shape can never again be the end of the
story.

### Fixed

- **The app no longer conjures a storage folder that is not there.**
  `appDataDir()` used to `mkpath()` a hand-picked folder, which on an unmounted
  volume silently built the whole path on top of the empty mount point. A
  chosen folder is now never created on startup — it was created when it was
  chosen, and if it is missing, it is missing. `audioDir()`/`imageDir()` carry
  the same guard.
- **A file that cannot be read is never overwritten.** `Store::load()` used to
  treat "cannot open `notes.json`" as "fresh install", seed the demo notes, and
  let the next save truncate the real file. It now distinguishes three
  outcomes — no file, a file that reads, and a file that should be there and
  cannot be reached — and in the third it goes read-only: nothing is seeded and
  `save()` writes nothing at all.
- **Saving is atomic.** `notes.json` is written to a temporary file and renamed
  over the old one, so a write interrupted halfway — the drive pulled, the
  machine cut — can no longer leave a JSON that does not parse. A `notes.json`
  that does not parse is every note, not the last few.
- With the storage folder missing, the interface follows the system language
  instead of always falling back to Spanish. There is no saved preference to
  read in that state, and the warning is the only thing on screen.

### Added

- **Backups.** A copy of `notes.json` is set aside in `<data>/backups/` before
  it is overwritten. The ten most recent are kept and older ones are pruned.
  Backups live inside the storage folder, so they travel to the USB stick with
  the notes, and changing the folder carries the history across.
- **A menu of their own**, at *Settings → Backups…*:
  - *Make a copy now*, for a copy on demand.
  - *How often* — never, or every 1, 3, 7, 15 or 30 days.
  - *At what time* — every three hours as a preset, or any `HH:mm` you type.
  - The next scheduled run, spelled out, so the schedule can be checked.
  - *Go back to a copy* — the list of what exists, with date and note count.
    Restoring sets the current state aside as a copy first, so restoring the
    wrong one is not the mistake there is no coming back from.
- A scheduled copy is made even if the app was closed at that hour: it catches
  up on the next launch, over the file as just read.
- **A warning under the header** while the storage folder is unavailable, saying
  plainly that nothing is being saved. A panel that opens empty and silent is
  how notes get lost without anyone noticing.
- The folder is **picked up on its own** when it appears — a USB stick mounted
  ten minutes after login is noticed within five seconds, and anything typed in
  the meantime is kept, not discarded.
- **Choosing a storage folder that already holds notes now asks** which you
  meant: open the notes already there, or move these ones over. Assuming the
  second is what overwrote the file in the first place.

### Changed

- The settings row for the storage folder shows *Unavailable* when it is, and
  the backups row shows the schedule.
- `Popup` gained `addChoice()`: chips where one is marked as the current
  setting, as opposed to `addChips()`, which is a list of actions.

### Infrastructure

- **Releases are published automatically.** A push to `main` carrying a version
  that has no tag yet is the release: `.github/workflows/release.yml` tags it,
  builds the AppImage, the double-click installer and both Windows packages,
  and attaches them with the notes taken from this file. A missing changelog
  section fails the release before anything is compiled.
- `windows.yml` gained a `workflow_call` trigger so the release reuses its build
  instead of repeating it.

### Notes on versioning

The last released tag was `v0.5.0`; the version in `CMakeLists.txt`, the
`PKGBUILD` and the Flatpak manifest had been left behind at `0.3.0`, and one
commit since is titled `0.7.0` without ever having been tagged or bumped. This
release moves every one of those to **0.8.0** at once — a number ahead of both
readings, so no packaging channel sees a version go backwards.

## [0.5.0] — 2026-08-23

Tagged; the version files were not bumped at the time.

- MIT `LICENSE` added at the root and installed with every package.

## [0.4.0] — 2026-08-21

Tagged; the version files were not bumped at the time.

- Rebranded from Codex to Tagoror, carrying existing notes over from the old
  folder and settings scope.
- Card reordering by drag, more foldable sections, images attached to notes.

## [0.3.0] — 2026-08-21

- Language selector (Spanish/English), a system tray icon, and a panel that
  folds and unfolds without wandering off its corner.

## [0.2.0] — 2026-08-21

## [0.1.0] — 2026-08-21

[0.8.0]: https://github.com/Larzt/tagoror/releases/tag/v0.8.0
[0.5.0]: https://github.com/Larzt/tagoror/releases/tag/v0.5.0
[0.4.0]: https://github.com/Larzt/tagoror/releases/tag/v0.4.0
