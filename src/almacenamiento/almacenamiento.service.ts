import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createReadStream, promises as fs } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import sharp from 'sharp';
import { Foto } from './foto.entity';

// Nombres que genera este servicio: UUID + extensión. Se valida antes de tocar
// la base o el disco para que un valor raro (ej: "../../etc/passwd") nunca pase.
const CLAVE_VALIDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

// Una fila de TiDB/MySQL no debe pasar de unos pocos MB: se deja bastante margen.
const MAX_BYTES_GUARDADOS = 4 * 1024 * 1024;

// Intentos de compresión, de más a menos calidad. Casi siempre alcanza el primero.
const INTENTOS: { lado: number; calidad: number }[] = [
  { lado: 2000, calidad: 82 },
  { lado: 1600, calidad: 72 },
  { lado: 1200, calidad: 65 },
];

type Extension = 'jpg' | 'png' | 'webp';

// Almacenamiento de fotografías en la BASE DE DATOS (tabla "fotos").
//
// Antes se guardaban en una carpeta del servidor, y por eso cada integrante del equipo (o cada
// despliegue) solo veía las fotos que él mismo subió. Ahora la foto viaja a la base compartida.
// Para pasar a Azure Blob Storage basta con reemplazar esta clase por otra con los mismos
// 4 métodos (guardar / leerBuffer / abrir / eliminar): nada más del sistema se entera.
//
// Compatibilidad: las fotos antiguas (guardadas en disco) se siguen leyendo desde la carpeta
// "uploads" si existen en esta máquina; para compartirlas hay que migrarlas
// (scripts/migrar-fotos-a-bd.js).
@Injectable()
export class AlmacenamientoService {
  // Carpeta donde estaban las fotos antes (solo se lee, ya no se escribe en ella).
  readonly directorio = process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads', 'inspecciones');

  constructor(@InjectRepository(Foto) private fotos: Repository<Foto>) {}

  private validarClave(clave: string): void {
    if (!CLAVE_VALIDA.test(clave)) {
      throw new NotFoundException('Archivo no encontrado.');
    }
  }

  // Corrige la orientación (EXIF), limita el tamaño y vuelve a comprimir. Así la foto pesa
  // cientos de KB en vez de varios MB, la IA la analiza más rápido y se quitan datos EXIF
  // (por ejemplo, la ubicación del celular).
  private async comprimir(buffer: Buffer, extension: Extension): Promise<{ buffer: Buffer; extension: Extension }> {
    let ultimo: { buffer: Buffer; extension: Extension } | null = null;
    for (const { lado, calidad } of INTENTOS) {
      const base = sharp(buffer).rotate().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true });
      let resultado: Buffer;
      let ext: Extension = extension;
      if (extension === 'png') {
        resultado = await base.clone().png({ compressionLevel: 9 }).toBuffer();
        if (resultado.length > MAX_BYTES_GUARDADOS) {
          // Un PNG con mucho detalle (captura, foto convertida) pesa demasiado: se pasa a WebP.
          resultado = await base.clone().webp({ quality: calidad }).toBuffer();
          ext = 'webp';
        }
      } else if (extension === 'webp') {
        resultado = await base.webp({ quality: calidad }).toBuffer();
      } else {
        resultado = await base.jpeg({ quality: calidad }).toBuffer();
      }
      ultimo = { buffer: resultado, extension: ext };
      if (resultado.length <= MAX_BYTES_GUARDADOS) return ultimo;
    }
    throw new BadRequestException('La imagen es demasiado pesada o compleja. Prueba con una foto de menor resolución.');
  }

  async guardar(buffer: Buffer, extension: string): Promise<string> {
    const ext = (['jpg', 'png', 'webp'].includes(extension) ? extension : 'jpg') as Extension;
    let comprimida: { buffer: Buffer; extension: Extension };
    try {
      comprimida = await this.comprimir(buffer, ext);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('El archivo no es una imagen válida (se aceptan JPG, PNG o WebP).');
    }
    const clave = `${randomUUID()}.${comprimida.extension}`;
    await this.fotos.save(this.fotos.create({ clave, contenido: comprimida.buffer }));
    return clave;
  }

  // Lee la foto completa en memoria: la usa GeminiService para enviarla a la IA y el PDF del reporte.
  async leerBuffer(clave: string): Promise<Buffer> {
    this.validarClave(clave);
    const foto = await this.fotos.findOne({ where: { clave } });
    if (foto) return Buffer.from(foto.contenido);
    try {
      return await fs.readFile(join(this.directorio, clave)); // foto antigua guardada en disco
    } catch {
      throw new NotFoundException('El archivo de la fotografía no está disponible.');
    }
  }

  async abrir(clave: string): Promise<Readable> {
    this.validarClave(clave);
    const foto = await this.fotos.findOne({ where: { clave } });
    if (foto) return Readable.from(Buffer.from(foto.contenido));
    const ruta = join(this.directorio, clave);
    try {
      await fs.access(ruta);
    } catch {
      throw new NotFoundException('El archivo de la fotografía no está disponible.');
    }
    return createReadStream(ruta);
  }

  async eliminar(clave: string): Promise<void> {
    if (!CLAVE_VALIDA.test(clave)) return;
    await this.fotos.delete({ clave });
    try {
      await fs.unlink(join(this.directorio, clave));
    } catch {
      // Si no estaba en disco (lo normal ahora) no hay nada que borrar.
    }
  }
}
