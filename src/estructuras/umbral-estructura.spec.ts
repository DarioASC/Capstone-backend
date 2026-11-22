import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { UmbralEstructuraService } from './umbral-estructura.service';
import { umbralEfectivo } from '../riesgos/riesgos.service';

// Funciona con Jest (el del proyecto) y con Vitest.
const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

function armar(estructura: any, sugerencia?: any, errorIA?: any) {
  const repo: any = {
    findOne: vi.fn(async () => estructura),
    save: vi.fn(async (e: any) => e),
  };
  // Repositorio de la tabla umbrales_estructura (1:1 con la estructura).
  const umbralesRepo: any = {
    create: vi.fn((d: any) => ({ ...d })),
    save: vi.fn(async (u: any) => u),
    remove: vi.fn(async (u: any) => u),
  };
  const gemini: any = {
    sugerirUmbral: vi.fn(async () => { if (errorIA) throw errorIA; return sugerencia; }),
  };
  const clima: any = { obtenerCondicion: vi.fn(async () => ({ viento_kmh: 30, altura_viento_m: 10, rafaga_kmh: 40, lluvia_mm: 0, elevacion_m: 500 })) };
  return { clima, servicio: new UmbralEstructuraService(repo, umbralesRepo, gemini, clima), repo, umbralesRepo, gemini };
}
const fichaVacia = { material: null, altura_m: null, anio_construccion: null, estado_conservacion: null, viento_diseno_kmh: null, descripcion_tecnica: null };
const base = (): any => ({ id: 1, nombre: 'T', activo: true, latitud: -33, longitud: -70, tipo_estructura: { id: 2, nombre: 'Torre' },
  umbral: null, ficha: { ...fichaVacia, material: 'Acero', altura_m: 30 } });

describe('UmbralEstructuraService', () => {
  it('fija un umbral válido creando su fila', async () => {
    const { servicio, umbralesRepo } = armar(base());
    expect(await servicio.fijar(1, { viento_max_kmh: 70, lluvia_max_mm: 20 })).toEqual({ id: 1, umbral_viento_kmh: 70, umbral_lluvia_mm: 20 });
    expect(umbralesRepo.save).toHaveBeenCalledTimes(1);
  });
  it('si ya tenía umbral, actualiza la misma fila (no crea otra)', async () => {
    const existente = { id: 9, umbral_viento_kmh: 50, umbral_lluvia_mm: 10 };
    const { servicio, umbralesRepo } = armar({ ...base(), umbral: existente });
    expect(await servicio.fijar(1, { viento_max_kmh: 80, lluvia_max_mm: 30 })).toEqual({ id: 1, umbral_viento_kmh: 80, umbral_lluvia_mm: 30 });
    expect(umbralesRepo.create).not.toHaveBeenCalled();
    expect(umbralesRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 9, umbral_viento_kmh: 80 }));
  });
  it.each([
    [{ viento_max_kmh: 0, lluvia_max_mm: 20 }], [{ viento_max_kmh: 70 }], [{ viento_max_kmh: 70.5, lluvia_max_mm: 20 }],
    [{ viento_max_kmh: 401, lluvia_max_mm: 20 }], [{ viento_max_kmh: 70, lluvia_max_mm: 1001 }], [{ viento_max_kmh: 'a', lluvia_max_mm: 1 }],
  ])('rechaza %j', async (dto) => {
    const { servicio, umbralesRepo } = armar(base());
    await expect(servicio.fijar(1, dto)).rejects.toBeInstanceOf(BadRequestException);
    expect(umbralesRepo.save).not.toHaveBeenCalled();
  });
  it('quitar borra la fila y deja la estructura sin umbral', async () => {
    const e = { ...base(), umbral: { id: 9, umbral_viento_kmh: 70, umbral_lluvia_mm: 20 } };
    const { servicio, umbralesRepo } = armar(e);
    expect(await servicio.quitar(1)).toEqual({ id: 1, umbral_viento_kmh: null, umbral_lluvia_mm: null });
    expect(umbralesRepo.remove).toHaveBeenCalledTimes(1);
  });
  it('quitar sin umbral previo no falla ni borra nada', async () => {
    const { servicio, umbralesRepo } = armar(base());
    expect(await servicio.quitar(1)).toEqual({ id: 1, umbral_viento_kmh: null, umbral_lluvia_mm: null });
    expect(umbralesRepo.remove).not.toHaveBeenCalled();
  });
  it('estructura inexistente o dada de baja: 404', async () => {
    await expect(armar(null).servicio.fijar(1, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(armar({ ...base(), activo: false }).servicio.quitar(1)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('sugerir sin datos de ficha: 400 y no llama a la IA', async () => {
    const e = { ...base(), ficha: null };
    const { servicio, gemini } = armar(e);
    await expect(servicio.sugerir(1)).rejects.toBeInstanceOf(BadRequestException);
    expect(gemini.sugerirUmbral).not.toHaveBeenCalled();
  });
  it('sugerir NO guarda nada y pasa la ficha', async () => {
    const { servicio, repo, gemini } = armar(base(), { viento_max_kmh: 60, lluvia_max_mm: 20, justificacion: 'ok', modelo: 'm' });
    const r = await servicio.sugerir(1);
    expect(r.viento_max_kmh).toBe(60);
    expect(repo.save).not.toHaveBeenCalled();
    const ficha = (gemini.sugerirUmbral.mock.calls[0] as any)[0];
    expect(ficha).toMatchObject({ tipo: 'Torre', material: 'Acero', altura_m: 30 });
  });
  it('sugerir limita el viento al de diseño', async () => {
    const e = { ...base(), ficha: { ...fichaVacia, material: 'Acero', viento_diseno_kmh: 50 } };
    const { servicio } = armar(e, { viento_max_kmh: 90, lluvia_max_mm: 20, justificacion: 'x', modelo: 'm' });
    const r = await servicio.sugerir(1);
    expect(r.viento_max_kmh).toBe(50);
    expect(r.justificacion).toContain('viento de diseño');
  });
  it('si la IA falla: 503 con mensaje amigable', async () => {
    const { servicio } = armar(base(), undefined, Object.assign(new Error('x'), { status: 503 }));
    await expect(servicio.sugerir(1)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('climaActual', () => {
  it('consulta el clima con la ubicación y la altura de la estructura', async () => {
    const { servicio, clima } = armar({ ...base(), ficha: { ...fichaVacia, altura_m: 60 } });
    const r = await servicio.climaActual(1);
    expect(clima.obtenerCondicion).toHaveBeenCalledWith(-33, -70, 60);
    expect(r.viento_kmh).toBe(30);
  });
  it('si el proveedor falla: 503', async () => {
    const { servicio, clima } = armar(base());
    clima.obtenerCondicion.mockRejectedValue(new Error('caído'));
    await expect(servicio.climaActual(1)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('umbralEfectivo', () => {
  it('usa el umbral de la estructura si tiene ambos valores', () => {
    expect(umbralEfectivo({ umbral: { umbral_viento_kmh: 50, umbral_lluvia_mm: 10 } })).toEqual({ viento_max_kmh: 50, lluvia_max_mm: 10 });
  });
  it('sin umbral o incompleto: undefined (no se vigila)', () => {
    expect(umbralEfectivo({ umbral: null })).toBeUndefined();
    expect(umbralEfectivo({})).toBeUndefined();
    expect(umbralEfectivo({ umbral: { umbral_viento_kmh: 50, umbral_lluvia_mm: null } })).toBeUndefined();
  });
});
