import { describe, expect, it } from 'vitest';
import { cleanJpeg } from './jpeg';

const segment = (marker: number, text: string) => {
  const body = [...text].map((c) => c.charCodeAt(0));
  return [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
};
const picture = [...segment(0xdb, 'tabla'), ...segment(0xda, 'x'), 0xff, 0xe1, 1, 2, 0xff, 0xd9];
const jpeg = (...parts: number[][]) => new Uint8Array([0xff, 0xd8, ...parts.flat()]).buffer;

describe('JPEG que se sube', () => {
  it('sale sin ubicación, cámara, miniatura ni comentarios, y con el dibujo intacto', () => {
    const jfif = segment(0xe0, 'JFIF\0datos');
    const icc = segment(0xe2, 'ICC_PROFILE\0perfil');
    const adobe = segment(0xee, 'Adobe\0');
    const dirty = jpeg(
      jfif, segment(0xe1, 'Exif\0\0GPS'), segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0'), [0xff], segment(0xe0, 'JFXX\0mini'),
      icc, segment(0xe2, 'MPF\0'), segment(0xed, 'Photoshop 3.0\0'), adobe, segment(0xfe, 'comentario'), picture,
    );
    expect([...new Uint8Array(cleanJpeg(dirty))]).toEqual([0xff, 0xd8, ...jfif, ...icc, ...adobe, ...picture]);
  });
  it('lo que no es un JPEG, o está cortado, no pasa', () => {
    expect(() => cleanJpeg(new Uint8Array([0x89, 0x50]).buffer)).toThrow();
    expect(() => cleanJpeg(jpeg([0xff, 0xe1, 0xff, 0xff, 1]))).toThrow();
    expect(() => cleanJpeg(jpeg([0xff, 0xe1, 0, 0]))).toThrow();
    expect(() => cleanJpeg(jpeg())).toThrow();
  });
});
