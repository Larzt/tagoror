import { alike, type Base, type Loss, RESTORE_MS, sameContent, type Written } from './conflict';
import { type Json, num, str, strings } from './json';

/// The images of the notes. Each one added or taken out here is a change of its own, and
/// not part of the note's: the list in Drive is merged image by image, so two devices can
/// add theirs at once, and the text does not wait for a photo to upload.
///
/// A name is written in its note only once its file is in Drive (`ready`). The files
/// themselves are never deleted there, as the desktop does: another note, a cover or a
/// computer that is off may still use one.

export interface Pic {
  key: string;
  kind: 'pic';
  note: string;
  name: string;
  /// When it was picked, or taken out.
  updated: number;
  sent: number;
  /// Whether its file is in Drive. While it is not, this phone may have the only copy.
  ready: boolean;
  out?: true;
  /// The note as it was last seen, with the image once it has arrived.
  base: Json;
  /// Copied in Drive from this other image, for a note kept apart.
  from?: string;
  /// The id its file will have there: asking twice for the same one makes it once.
  file?: string;
  /// What the note has been written as. The same `updated` never goes to two contents; but
  /// the highest one is not kept either: if a slow computer puts an older text back, this
  /// must not make it newer than the text of another one. See applyOps().
  past?: Written[];
  bases?: Base[];
}
export type PicFate =
  | { kind: 'here' }
  | { kind: 'wait' }
  | { kind: 'write'; element: Json; updated: number }
  | { kind: 'lost'; quiet: boolean };

export const picKey = (name: string): string => `g:${name}`;
export const imagesOf = (note: Json | undefined | null): string[] => strings(note?.images);

/// Whether someone took this image out, and did nothing else. Anything more may come from
/// a computer that had not seen it: one that takes another out leaves two missing.
const takenOut = (name: string, base: Json, there: Json, known: ReadonlySet<string>): boolean =>
  num(there.updated) > num(base.updated) &&
  alike(base, there, known) &&
  sameContent(imagesOf(base).filter((n) => n !== name), imagesOf(there));

/// `there` is the note in Drive, if it is there and is not marked as deleted; if it is,
/// `tomb` is when.
export function picFate(
  op: Pic,
  there: Json | undefined,
  tomb: number | undefined,
  known: ReadonlySet<string>,
): PicFate {
  if (!there) {
    if (op.out) return { kind: 'here' };
    return { kind: 'lost', quiet: op.sent > 0 && (tomb ?? 0) > op.sent + RESTORE_MS };
  }
  const images = imagesOf(there);
  if (images.includes(op.name) === !op.out) return { kind: 'here' };
  if (!op.out) {
    if (!op.ready) return { kind: 'wait' };
    const stamp = num(there.updated);
    // Uploaded, and it is not there. Whoever wrote that before it arrived had not seen it.
    if (op.sent && stamp > op.sent) {
      const late = stamp > op.sent + RESTORE_MS;
      // So soon, it may be one that had not seen it and took out what was also taken out here.
      if (takenOut(op.name, op.base, there, known)) return { kind: 'lost', quiet: late };
      if (late) return { kind: 'lost', quiet: false };
    }
  }
  const element: Json = op.out
    ? { ...there, images: images.filter((n) => n !== op.name) }
    : // As the desktop does: what has just been added is shown.
      { ...there, images: [...images, op.name], imagesHidden: false };
  // The least that beats Drive's. With the time of the upload, or even the one when it was
  // picked, a text written on a computer and not uploaded yet would lose to a change that
  // only adds an image. This way that text wins, and the image goes back on top of it.
  const updated = num(there.updated) + 1;
  return { kind: 'write', element: { ...element, updated }, updated };
}

/// What is lost with an image. `there` as in picFate(). `photos` are the ones whose only
/// copy is on this phone.
export function picLoss(op: Pic, there: Json | undefined, at: number): Loss {
  const note = there ?? op.base;
  return {
    id: `n:${op.note} ${op.name}`,
    key: `n:${op.note}`,
    at,
    kind: 'mine',
    element: { ...note, images: [...imagesOf(note).filter((n) => n !== op.name), op.name] },
    winner: there ?? null,
    images: true,
    ...(!op.ready && { photos: [op.name] }),
  };
}

/// The losses of one deleted note together: it comes back whole, or it does not. `old`
/// are the ones already waiting for the user, which keep their place.
export function joinLosses(old: readonly Loss[], fresh: readonly Loss[]): Loss[] {
  const out: Loss[] = [];
  for (const loss of fresh) {
    const gone = (l: Loss) => l.key === loss.key && l.kind === 'mine' && !l.winner && !!l.element;
    const other =
      gone(loss) && [...out, ...old].find((l) => gone(l) && l.id !== loss.id && (l.images || loss.images));
    if (!other) {
      out.push(loss);
      continue;
    }
    // The text of the change to the note, if there is one: the other is only what was seen.
    const text = loss.images ? other : loss;
    const photos = [...new Set([...(other.photos ?? []), ...(loss.photos ?? [])])];
    const { images: _, ...rest } = text;
    const joined: Loss = {
      ...rest,
      id: other.id,
      at: Math.max(other.at, loss.at),
      element: {
        ...text.element,
        images: [...new Set([...imagesOf(other.element), ...imagesOf(loss.element)])],
      },
      ...(other.images && loss.images && { images: true as const }),
      ...(photos.length && { photos }),
    };
    const at = out.indexOf(other);
    if (at < 0) out.push(joined);
    else out[at] = joined;
  }
  return out;
}

/// The name the desktop would give it: the note and a moment. `taken` are all the known
/// ones: a name is never used twice, not even for photos picked together.
export function pictureName(
  note: string,
  at: number,
  taken: (name: string) => boolean,
  suffix = 'jpg',
): string {
  let ms = at;
  while (taken(`${note}-${ms}.${suffix}`)) ++ms;
  return `${note}-${ms}.${suffix}`;
}
export const suffixOf = (name: string): string => /\.([a-z0-9]+)$/i.exec(name)?.[1] ?? 'png';

export function addPic(note: Json, name: string, at: number, more: Partial<Pic> = {}): Pic {
  return { key: picKey(name), kind: 'pic', note: str(note.id), name, updated: at, sent: 0, ready: false, base: note, ...more };
}
/// `last` is the change that added it, if it was here.
export function removePic(note: Json, name: string, at: number, last?: Pic): Pic {
  return { ...addPic(note, name, at), ready: true, out: true, ...(last?.past && { past: last.past }) };
}

/// What brings back the images a version has and the note there is does not. `there` is
/// undefined if the note comes back whole: then only the ones not in Drive are missing.
export function recoverPics(loss: Loss, there: Json | undefined, note: Json, at: number): Pic[] {
  const now = imagesOf(there);
  return imagesOf(loss.element)
    .filter((n) => !now.includes(n) && (there || loss.photos?.includes(n)))
    .map((name) =>
      addPic(note, name, at, { ready: !loss.photos?.includes(name) }),
    );
}
