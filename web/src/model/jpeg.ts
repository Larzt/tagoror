/// Leaves in a JPEG only what is needed to draw it: no place, date, camera, thumbnail nor
/// comments. A drawing exported by the browser should have none of that, but each one adds
/// what it likes, and this must not depend on it.
export function cleanJpeg(data: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(data);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('no es un JPEG');
  const parts: Uint8Array<ArrayBuffer>[] = [bytes.slice(0, 2)];
  for (let at = 2; ; ) {
    if (bytes[at] !== 0xff) throw new Error('JPEG dañado');
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      ++at; // padding
      continue;
    }
    const end = at + 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (!(end <= bytes.length) || end < at + 4) throw new Error('JPEG dañado');
    // From here on, the picture itself.
    if (marker === 0xda) {
      parts.push(bytes.slice(at));
      break;
    }
    if (!isExtra(marker, bytes.subarray(at + 4, end))) parts.push(bytes.slice(at, end));
    at = end;
  }
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

/// Only the colours stay: the profile (APP2) and Adobe's transform (APP14).
function isExtra(marker: number, content: Uint8Array): boolean {
  const starts = (text: string) => [...text].every((c, i) => content[i] === c.charCodeAt(0));
  if (marker === 0xe0) return !starts('JFIF\0');
  if (marker === 0xe2) return !starts('ICC_PROFILE\0');
  if (marker === 0xee) return !starts('Adobe');
  return (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
}
