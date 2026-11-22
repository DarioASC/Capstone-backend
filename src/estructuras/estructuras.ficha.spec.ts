import { BadRequestException } from '@nestjs/common';
import { EstructurasService } from './estructuras.service';

// Funciona con Jest (el del proyecto) y con Vitest.
const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

const vacia = { material: null, altura_m: null, anio_construccion: null, estado_conservacion: null, viento_diseno_kmh: null, descripcion_tecnica: null };

// Repositorios falsos: lo mínimo que usa el servicio.
function armar(estructura: any) {
  const repo: any = {
    create: vi.fn((d: any) => ({ id: 5, activo: true, ...d })),
    save: vi.fn(async (e: any) => e),
    findOne: vi.fn(async () => estructura),
    find: vi.fn(async () => [estructura]),
  };
  const fichasRepo: any = {
    create: vi.fn((d: any) => ({ ...d })),
    save: vi.fn(async (f: any) => f),
    remove: vi.fn(async (f: any) => f),
  };
  const tiposRepo: any = { findOne: vi.fn(async () => ({ id: 2, nombre: 'Torre' })) };
  const empresasRepo: any = { findOne: vi.fn(async () => ({ id: 1, nombre: 'E', activo: true })) };
  return { servicio: new EstructurasService(repo, tiposRepo, empresasRepo, fichasRepo), repo, fichasRepo };
}
const est = (extra: any = {}): any => ({
  id: 1, nombre: 'Torre 1', latitud: -33, longitud: -70, estado_riesgo: 'Sin Riesgo', activo: true,
  tipo_estructura: { id: 2, nombre: 'Torre' }, empresa: { id: 1, nombre: 'E', rut: 'secreto' }, ficha: null, umbral: null, ...extra,
});
const interno: any = { tipo_usuario: 'INTERNO', rol: 'admin', empresa_id: null };

describe('EstructurasService con ficha técnica y umbral en tablas propias', () => {
  it('la API sigue entregando la estructura "plana" (ficha y umbral dentro)', async () => {
    const { servicio } = armar(est({
      ficha: { id: 1, ...vacia, material: 'Acero', altura_m: 42 },
      umbral: { id: 1, umbral_viento_kmh: 70, umbral_lluvia_mm: 20 },
    }));
    const [v]: any[] = await servicio.findAll(interno);
    expect(v).toMatchObject({ id: 1, nombre: 'Torre 1', material: 'Acero', altura_m: 42, umbral_viento_kmh: 70, umbral_lluvia_mm: 20, viento_diseno_kmh: null });
    expect(v.ficha).toBeUndefined();
    expect(v.umbral).toBeUndefined();
    expect(v.empresa).toEqual({ id: 1, nombre: 'E' }); // nunca el RUT
  });

  it('una estructura sin ficha ni umbral muestra todos esos campos en null', async () => {
    const { servicio } = armar(est());
    const [v]: any[] = await servicio.findAll(interno);
    expect(v).toMatchObject({ material: null, altura_m: null, umbral_viento_kmh: null, umbral_lluvia_mm: null });
  });

  it('crear con datos de ficha crea la fila de ficha', async () => {
    const { servicio, fichasRepo } = armar(est());
    await servicio.create({ nombre: 'T', latitud: -33, longitud: -70, material: 'Acero', altura_m: 30 });
    expect(fichasRepo.save).toHaveBeenCalledWith(expect.objectContaining({ material: 'Acero', altura_m: 30 }));
  });

  it('crear sin datos de ficha NO crea fila de ficha', async () => {
    const { servicio, fichasRepo } = armar(est());
    await servicio.create({ nombre: 'T', latitud: -33, longitud: -70 });
    expect(fichasRepo.save).not.toHaveBeenCalled();
  });

  it('editar solo los datos propios no toca la ficha existente', async () => {
    const ficha = { id: 1, ...vacia, material: 'Acero' };
    const { servicio, fichasRepo } = armar(est({ ficha }));
    await servicio.update(1, { nombre: 'Nuevo nombre' });
    expect(fichasRepo.save).not.toHaveBeenCalled();
    expect(fichasRepo.remove).not.toHaveBeenCalled();
  });

  it('editar un dato de la ficha actualiza la MISMA fila y conserva los demás', async () => {
    const ficha = { id: 1, ...vacia, material: 'Acero', altura_m: 30 };
    const { servicio, fichasRepo } = armar(est({ ficha }));
    await servicio.update(1, { altura_m: 50 });
    expect(fichasRepo.create).not.toHaveBeenCalled();
    expect(fichasRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 1, material: 'Acero', altura_m: 50 }));
  });

  it('vaciar todos los datos de la ficha elimina su fila', async () => {
    const ficha = { id: 1, ...vacia, material: 'Acero' };
    const { servicio, fichasRepo } = armar(est({ ficha }));
    await servicio.update(1, { material: '' });
    expect(fichasRepo.remove).toHaveBeenCalledTimes(1);
    expect(fichasRepo.save).not.toHaveBeenCalled();
  });

  it('un dato de ficha inválido da 400 y no guarda la estructura', async () => {
    const { servicio, repo, fichasRepo } = armar(est());
    await expect(servicio.update(1, { altura_m: -5 })).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
    expect(fichasRepo.save).not.toHaveBeenCalled();
  });

  it('el PUT de la estructura nunca puede fijar el umbral', async () => {
    const { servicio, repo } = armar(est());
    await servicio.update(1, { umbral_viento_kmh: 10, umbral_lluvia_mm: 10, nombre: 'X' });
    const guardado = (repo.save.mock.calls[0] as any)[0];
    expect(guardado.umbral_viento_kmh).toBeUndefined();
  });
});
