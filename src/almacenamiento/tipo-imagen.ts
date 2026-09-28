export interface TipoImagen {
  extension: 'jpg' | 'png' | 'webp';
  mime: string;
}

const PNG_FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Detecta el tipo real mirando los primeros bytes del archivo ("firma"), no el
// nombre ni el Content-Type que declara el navegador, que son fáciles de falsear.
export function detectarTipoImagen(b: Buffer): TipoImagen | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { extension: 'jpg', mime: 'image/jpeg' };
  }
  if (b.length >= 8 && b.subarray(0, 8).equals(PNG_FIRMA)) {
    return { extension: 'png', mime: 'image/png' };
  }
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    return { extension: 'webp', mime: 'image/webp' };
  }
  return null;
}

export function mimePorClave(clave: string): string {
  if (clave.endsWith('.png')) return 'image/png';
  if (clave.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}