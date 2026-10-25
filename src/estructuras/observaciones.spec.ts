import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ObservacionesService } from './observaciones.service';

const interno = { userId: 1, rol: 'admin', tipo_usuario: 'INTERNO', empresa_id: null };
const externoA = { userId: 2, rol: 'inspector', tipo_usuario: 'EXTERNO_INVITADO', empresa_id: 10 };
const externoSinEmpresa = { userId: 3, rol: 'inspector', tipo_usuario: 'EXTERNO_INVITADO', empresa_id: null };

function armar() {
  const guardadas: any[] = [];
  const estructuras: any = { findOne: async ({ where }: any) => (where.id === 5 ? { id: 5, empresa: { id: 10 } } : where.id === 6 ? { id: 6, empresa: { id: 99 } } : null) };
  const repo: any = {
    create: (x: any) => x,
    save: async (x: any) => { const o = { id: guardadas.length + 1, fecha: new Date(), ...x }; guardadas.push(o); return o; },
    findOne: async ({ where }: any) => guardadas.find(g => g.id === where.id && (!where.estructura || g.estructura.id === where.estructura.id)) ?? null,
    find: async () => guardadas.slice().reverse(),
    remove: async (o: any) => { guardadas.splice(guardadas.indexOf(o), 1); },
  };
  return { svc: new ObservacionesService(repo, estructuras), guardadas };
}

describe('Observaciones del personal', () => {
  it('crea una observación con texto limpio y devuelve el autor sin correo', async () => {
    const { svc, guardadas } = armar();
    guardadas.push({ id: 0 }); guardadas.pop();
    const r: any = await svc.crear(5, '  Grieta nueva en la base  ', externoA);
    expect(guardadas[0].texto).toBe('Grieta nueva en la base');
    expect(guardadas[0].usuario).toEqual({ id: 2 });
    expect(r.autor).toBeDefined();
    expect(JSON.stringify(r)).not.toContain('email');
  });
  it('rechaza texto vacío, solo espacios o demasiado largo', async () => {
    const { svc } = armar();
    await expect(svc.crear(5, '', interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.crear(5, '   ', interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.crear(5, undefined, interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.crear(5, 'x'.repeat(1001), interno)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('multi-tenant: una estructura de otra empresa (o sin empresa del usuario) da 404', async () => {
    const { svc } = armar();
    await expect(svc.crear(6, 'hola', externoA)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.listar(6, externoA)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.listar(5, externoSinEmpresa)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.listar(404, interno)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('el equipo interno alcanza cualquier empresa', async () => {
    const { svc } = armar();
    await expect(svc.crear(6, 'revisión interna', interno)).resolves.toBeTruthy();
  });
  it('una cuenta anonimizada se muestra como "Usuario eliminado"', async () => {
    const { svc, guardadas } = armar();
    await svc.crear(5, 'algo', interno);
    guardadas[0].usuario = { nombre: 'Usuario eliminado', anonimizado: true, rol: null };
    const l: any[] = await svc.listar(5, interno);
    expect(l[0].autor).toEqual({ nombre: 'Usuario eliminado', rol: null });
  });
  it('eliminar quita la observación y da 404 si no existe en esa estructura', async () => {
    const { svc, guardadas } = armar();
    await svc.crear(5, 'borrar', interno);
    await expect(svc.eliminar(6, 1)).rejects.toBeInstanceOf(NotFoundException);
    await svc.eliminar(5, 1);
    expect(guardadas.length).toBe(0);
  });
});
