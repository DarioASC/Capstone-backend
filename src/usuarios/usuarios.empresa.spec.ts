import { BadRequestException } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';
import { TipoUsuario } from './usuario.entity';

function crear(empresas: any[], usuario: any) {
  const usuarioRepo: any = {
    findOne: jest.fn(async ({ where }: any) => (where.id === usuario.id ? usuario : null)),
    create: jest.fn((x: any) => x),
    save: jest.fn(async (x: any) => x),
  };
  const empresaRepo: any = {
    findOne: jest.fn(async ({ where }: any) => empresas.find(e => e.id === where.id) ?? null),
  };
  return new UsuariosService(usuarioRepo, empresaRepo, {} as any, {} as any);
}

const base = () => ({ id: 2, nombre: 'U', email: 'u@x.cl', tipo_usuario: TipoUsuario.INTERNO, rol: 'inspector', activo: true, empresa: null });

describe('Asignación de empresa a usuarios', () => {
  const empresas = [{ id: 1, nombre: 'Agro', activo: true }, { id: 2, nombre: 'Vieja', activo: false }];

  it('asigna, cambia y quita la empresa', async () => {
    const svc = crear(empresas, base());
    expect((await svc.actualizar(2, { empresa_id: 1 }, 1)).empresa).toEqual({ id: 1, nombre: 'Agro' });
    expect((await svc.actualizar(2, { empresa_id: null }, 1)).empresa).toBeNull();
  });

  it('si no viene empresa_id no la toca', async () => {
    const u: any = { ...base(), empresa: empresas[0] };
    const svc = crear(empresas, u);
    expect((await svc.actualizar(2, { nombre: 'Nuevo' }, 1)).empresa).toEqual({ id: 1, nombre: 'Agro' });
  });

  it('rechaza empresa inexistente, desactivada o inválida (400)', async () => {
    const svc = crear(empresas, base());
    for (const v of [99, 2, 'abc', -1]) {
      await expect(svc.actualizar(2, { empresa_id: v }, 1)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('no filtra password_hash ni google_id', async () => {
    const u: any = { ...base(), password_hash: 'h', google_id: 'g' };
    const r: any = await crear(empresas, u).actualizar(2, {}, 1);
    expect(r.password_hash).toBeUndefined();
    expect(r.google_id).toBeUndefined();
  });
});
