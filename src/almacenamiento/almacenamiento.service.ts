import { Injectable, OnModuleInit, NotFoundException } from '@nestjs/common';
import { createReadStream, mkdirSync, promises as fs, ReadStream } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';

// Nombres que genera este servicio: UUID + extensión. Se valida antes de tocar
// el disco para que un valor raro (ej: "../../etc/passwd") jamás salga de la carpeta.
const CLAVE_VALIDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

// Almacenamiento de fotografías en una carpeta del servidor.
//
// Para pasar a Azure Blob Storage basta con crear otra clase con estos mismos 3 métodos
// (guardar / abrir / eliminar) y cambiar cuál se inyecta: nada más del sistema se entera.
// En la base de datos (inspecciones.imagen_url) se guarda la "clave" que devuelve guardar().
@Injectable()
export class AlmacenamientoService implements OnModuleInit {
  // Configurable con la variable de entorno UPLOADS_DIR (útil en producción/Docker).
  readonly directorio = process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads', 'inspecciones');

  onModuleInit() {
    mkdirSync(this.directorio, { recursive: true });
  }

  private ruta(clave: string): string {
    if (!CLAVE_VALIDA.test(clave)) {
      throw new NotFoundException('Archivo no encontrado.');
    }
    return join(this.directorio, clave);
  }

  async guardar(buffer: Buffer, extension: string): Promise<string> {
    const clave = `${randomUUID()}.${extension}`;
    // flag 'wx': falla si el archivo ya existe, nunca pisa uno anterior.
    await fs.writeFile(this.ruta(clave), buffer, { flag: 'wx' });
    return clave;
  }

  // Lee el archivo completo en memoria: lo usa GeminiService para enviarlo a la IA.
  // Las fotos las limita InspeccionesService a 10 MB, así que esto no compromete memoria.
  async leerBuffer(clave: string): Promise<Buffer> {
    try {
      return await fs.readFile(this.ruta(clave));
    } catch {
      throw new NotFoundException('El archivo de la fotografía no está disponible.');
    }
  }

  async abrir(clave: string): Promise<ReadStream> {
    const ruta = this.ruta(clave);
    try {
      await fs.access(ruta);
    } catch {
      throw new NotFoundException('El archivo de la fotografía no está disponible.');
    }
    return createReadStream(ruta);
  }

  async eliminar(clave: string): Promise<void> {
    try {
      await fs.unlink(this.ruta(clave));
    } catch {
      // Si ya no existe no hay nada que borrar.
    }
  }
}