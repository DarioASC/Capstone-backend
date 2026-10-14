import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';

function crear(usuario: any, otrosAdmins = 1) {
  const repo: any = {
    findOne: jest.fn(async ({ where }: any) => (where.id === usuario.id ? usuario : null)),
    save: jest.fn(async (x: any) => x),
    count: jest.fn(async () => otrosAdmins),
  };
  return { svc: new UsuariosService(repo, {} as any, {} as any, {} as any), repo };
}
const u = (extra: any = {}) => ({ id: 1, nombre: 'Ana', email: 'a@x.cl', password_hash: 'h', google_id: 'g',
  tipo_usuario: 'EXTERNO_CLIENTE', rol: null, activo: true, anonimizado: false, reset_token: 't', reset_token_expira: new Date(),
  acepta_terminos: true, fecha_aceptacion_terminos: new Date(), empresa: { id: 3, nombre: 'Agro' }, ...extra });

describe('Perfil', () => {
  it('devuelve el perfil con empresa resumida y sin secretos', async () => {
    const r: any = await crear(u()).svc.perfil(1);
    expect(r.empresa).toEqual({ id: 3, nombre: 'Agro' });
    expect(r.password_hash).toBeUndefined();
    expect(r.google_id).toBeUndefined();
  });

  it('revocar anonimiza: borra todos los datos personales', async () => {
    const { svc, repo } = crear(u());
    expect(await svc.revocarTerminos(1)).toEqual({ anonimizado: true });
    const g = repo.save.mock.calls[0][0];
    expect(g.nombre).toBe('Usuario eliminado');
    expect(g.email).toBe('eliminado-1@anonimo.invalid');
    for (const campo of ['password_hash', 'google_id', 'reset_token', 'reset_token_expira', 'empresa', 'rol', 'fecha_aceptacion_terminos']) {
      expect(g[campo]).toBeNull();
    }
    expect(g.activo).toBe(false);
    expect(g.anonimizado).toBe(true);
  });

  it('no deja al sistema sin administradores', async () => {
    const admin = u({ tipo_usuario: 'INTERNO', rol: 'admin' });
    await expect(crear(admin, 0).svc.revocarTerminos(1)).rejects.toBeInstanceOf(BadRequestException);
    await expect(crear(admin, 1).svc.revocarTerminos(1)).resolves.toEqual({ anonimizado: true });
  });

  it('404 si no existe o ya fue anonimizado', async () => {
    await expect(crear(u()).svc.perfil(9)).rejects.toBeInstanceOf(NotFoundException);
    await expect(crear(u({ anonimizado: true })).svc.revocarTerminos(1)).rejects.toBeInstanceOf(NotFoundException);
  });
});
