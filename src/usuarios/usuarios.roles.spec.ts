import { BadRequestException } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';

function crear() {
  const repo: any = { findOne: jest.fn(async () => null), create: jest.fn((x: any) => x), save: jest.fn(async (x: any) => x) };
  return new UsuariosService(repo, repo, {} as any, {} as any);
}
const dto = (tipo: string, rol: string) => ({ nombre: 'X', email: `${tipo}${rol}@x.cl`, password: 'clave12345', tipo_usuario: tipo, rol });

describe('Roles según tipo de cuenta', () => {
  it('un invitado externo NO puede ser admin ni supervisor', async () => {
    for (const rol of ['admin', 'supervisor']) {
      await expect(crear().crearUsuarioCorporativo(dto('EXTERNO_INVITADO', rol))).rejects.toBeInstanceOf(BadRequestException);
    }
  });
  it('un invitado externo sí puede ser inspector', async () => {
    await expect(crear().crearUsuarioCorporativo(dto('EXTERNO_INVITADO', 'inspector'))).resolves.toBeTruthy();
  });
  it('un interno puede ser admin, supervisor o inspector', async () => {
    for (const rol of ['admin', 'supervisor', 'inspector']) {
      await expect(crear().crearUsuarioCorporativo(dto('INTERNO', rol))).resolves.toBeTruthy();
    }
  });
  it('rol inexistente sigue siendo 400', async () => {
    await expect(crear().crearUsuarioCorporativo(dto('INTERNO', 'jefe'))).rejects.toBeInstanceOf(BadRequestException);
  });
});
