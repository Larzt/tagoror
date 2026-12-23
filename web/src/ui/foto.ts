import { cleanJpeg } from '../model/jpeg';

const SIDE = 2048;
const MAX_BYTES = 2_000_000;
const QUALITIES = [0.85, 0.75, 0.65, 0.5];

/// The photo as it is going to be uploaded: standing the right way up, no larger than
/// needed, and with nothing but the picture. It is drawn again, so the turn that phones
/// note apart ends up in the pixels: the desktop does not look at that note.
export async function prepararFoto(file: Blob): Promise<ArrayBuffer> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const [w, h] = [image.naturalWidth, image.naturalHeight];
    if (!w || !h) throw new Error('sin tamaño');
    const scale = Math.min(1, SIDE / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const pen = canvas.getContext('2d');
    if (!pen) throw new Error('sin memoria');
    // JPEG has no transparency: over white, as the desktop does with its covers.
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob: Blob | null = null;
    for (const quality of QUALITIES) {
      blob = await new Promise<Blob | null>((ready) => canvas.toBlob(ready, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_BYTES) break;
    }
    if (!blob) throw new Error('sin memoria');
    return cleanJpeg(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
    // iOS keeps the memory of a canvas until it is this small.
    canvas.width = canvas.height = 0;
  }
}
