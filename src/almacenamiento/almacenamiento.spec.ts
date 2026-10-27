import { BadRequestException, NotFoundException } from '@nestjs/common';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomBytes, randomUUID } from 'crypto';
import sharp from 'sharp';
import { AlmacenamientoService } from './almacenamiento.service';
import { Foto } from './foto.entity';

// Repositorio falso en memoria: lo mínimo que usa el servicio.
function repoFalso() {
  const filas = new Map<string, Foto>();
  return {
    filas,
    create: (d: Partial<Foto>) => d as Foto,
    save: async (f: Foto) => { filas.set(f.clave, f); return f; },
    findOne: async ({ where }: { where: { clave: string } }) => filas.get(where.clave) ?? null,
    delete: async ({ clave }: { clave: string }) => { filas.delete(clave); },
  };
}

// Imagen de "ruido": no se comprime bien, sirve para forzar el límite de tamaño.
async function ruido(ancho: number, alto: number, formato: 'jpeg' | 'png'): Promise<Buffer> {
  const img = sharp(randomBytes(ancho * alto * 3), { raw: { width: ancho, height: alto, channels: 3 } });
  return formato === 'png' ? img.png({ compressionLevel: 1 }).toBuffer() : img.jpeg({ quality: 95 }).toBuffer();
}

describe('AlmacenamientoService (fotos en la base de datos)', () => {
  let carpeta: string;
  let repo: ReturnType<typeof repoFalso>;
  let servicio: AlmacenamientoService;

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'srife-fotos-'));
    process.env.UPLOADS_DIR = carpeta;
    repo = repoFalso();
    servicio = new AlmacenamientoService(repo as any);
  });
  afterEach(() => {
    delete process.env.UPLOADS_DIR;
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('guarda la foto en la base (no en disco) y devuelve una clave válida', async () => {
    const original = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#808080' } }).jpeg().toBuffer();
    const clave = await servicio.guardar(original, 'jpg');
    expect(clave).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    expect(repo.filas.has(clave)).toBe(true);
    const leida = await servicio.leerBuffer(clave);
    expect((await sharp(leida).metadata()).width).toBe(300);
  });

  it('reduce las fotos grandes a 2000 px como máximo y las deja livianas', async () => {
    const grande = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#336699' } }).jpeg().toBuffer();
    const clave = await servicio.guardar(grande, 'jpg');
    const meta = await sharp(await servicio.leerBuffer(clave)).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(2000);
    expect(meta.width! / meta.height!).toBeCloseTo(4 / 3, 1);
    expect((await servicio.leerBuffer(clave)).length).toBeLessThan(4 * 1024 * 1024);
  });

  it('un PNG muy pesado se convierte a WebP para no pasar el límite de la fila', async () => {
    const pesado = await ruido(2000, 2000, 'png');
    expect(pesado.length).toBeGreaterThan(4 * 1024 * 1024);
    const clave = await servicio.guardar(pesado, 'png');
    expect(clave.endsWith('.webp')).toBe(true);
    expect((await servicio.leerBuffer(clave)).length).toBeLessThanOrEqual(4 * 1024 * 1024);
  });

  it('rechaza un archivo que no es imagen', async () => {
    await expect(servicio.guardar(Buffer.from('no soy una imagen'), 'jpg')).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.filas.size).toBe(0);
  });

  it('abrir devuelve un stream con el contenido de la foto', async () => {
    const original = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#ff0000' } }).png().toBuffer();
    const clave = await servicio.guardar(original, 'png');
    const trozos: Buffer[] = [];
    for await (const t of await servicio.abrir(clave)) trozos.push(Buffer.from(t));
    expect(Buffer.concat(trozos).equals(await servicio.leerBuffer(clave))).toBe(true);
  });

  it('sigue leyendo las fotos antiguas guardadas en disco', async () => {
    const clave = `${randomUUID()}.jpg`;
    const vieja = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#00ff00' } }).jpeg().toBuffer();
    writeFileSync(join(carpeta, clave), vieja);
    expect((await servicio.leerBuffer(clave)).equals(vieja)).toBe(true);
    const trozos: Buffer[] = [];
    for await (const t of await servicio.abrir(clave)) trozos.push(Buffer.from(t));
    expect(Buffer.concat(trozos).equals(vieja)).toBe(true);
  });

  it('da 404 si la foto no existe ni en la base ni en disco', async () => {
    const clave = `${randomUUID()}.jpg`;
    await expect(servicio.leerBuffer(clave)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.abrir(clave)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza claves con rutas raras (../)', async () => {
    await expect(servicio.leerBuffer('../../etc/passwd')).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.abrir('..\\..\\secreto.jpg')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('eliminar borra la foto de la base y no falla si ya no existe', async () => {
    const original = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).jpeg().toBuffer();
    const clave = await servicio.guardar(original, 'jpg');
    await servicio.eliminar(clave);
    expect(repo.filas.has(clave)).toBe(false);
    await expect(servicio.eliminar(clave)).resolves.toBeUndefined();
    await expect(servicio.eliminar('cualquier-cosa')).resolves.toBeUndefined();
  });
});
