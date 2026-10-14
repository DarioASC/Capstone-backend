import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EmpresasService } from './empresas.service';

function crearServicio(existentes: any[] = []) {
  const repo: any = {
    findOne: jest.fn(async ({ where }: any) =>
      existentes.find(e => (where.id !== undefined ? e.id === where.id : e.rut === where.rut)) ?? null),
    create: jest.fn((x: any) => ({ activo: true, ...x })),
    save: jest.fn(async (x: any) => ({ id: x.id ?? 99, ...x })),
    find: jest.fn(async () => []),
  };
  return { svc: new EmpresasService(repo), repo };
}

describe('EmpresasService', () => {
  it('crea una empresa válida normalizando el RUT', async () => {
    const { svc, repo } = crearServicio();
    const e = await svc.crear({ nombre: '  Agro Sur  ', rut: '12345678-k', direccion: ' ', id: 5, activo: false });
    expect(e.nombre).toBe('Agro Sur');
    expect(e.rut).toBe('12345678-K');
    expect(e.direccion).toBeNull();
    expect(repo.create.mock.calls[0][0].id).toBeUndefined();
    expect(repo.create.mock.calls[0][0].activo).toBeUndefined();
  });

  it('rechaza nombre vacío y RUT con formato inválido (400)', async () => {
    const { svc } = crearServicio();
    await expect(svc.crear({ nombre: '   ' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.crear({ nombre: 'X', rut: '12.345.678-9' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza RUT duplicado (409)', async () => {
    const { svc } = crearServicio([{ id: 1, rut: '11111111-1' }]);
    await expect(svc.crear({ nombre: 'Otra', rut: '11111111-1' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('permite actualizar conservando su propio RUT y reactivar', async () => {
    const { svc } = crearServicio([{ id: 1, rut: '11111111-1', nombre: 'A', activo: false }]);
    const e = await svc.actualizar(1, { nombre: 'B', rut: '11111111-1', activo: true });
    expect(e.nombre).toBe('B');
    expect(e.activo).toBe(true);
  });

  it('desactivar es baja lógica y 404 si no existe', async () => {
    const { svc, repo } = crearServicio([{ id: 1, nombre: 'A', activo: true }]);
    const e = await svc.desactivar(1);
    expect(e.activo).toBe(false);
    expect(repo.save).toHaveBeenCalled();
    await expect(svc.desactivar(7)).rejects.toBeInstanceOf(NotFoundException);
  });
});
