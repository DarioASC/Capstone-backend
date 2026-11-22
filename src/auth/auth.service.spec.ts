import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

const usuario = (extra: any = {}): any => ({
  id: 1, nombre: 'Ana', email: 'ana@srife.cl', rol: 'admin', tipo_usuario: 'INTERNO', activo: true, acepta_terminos: true,
  password_hash: bcrypt.hashSync('Clave1234', 4), google_id: null, reset_token: null, reset_token_expira: null, ...extra,
});
function armar(u: any = usuario()) {
  const repo: any = {
    findOne: vi.fn(async () => u),
    create: vi.fn((d: any) => ({ id: 99, activo: true, ...d })),
    save: vi.fn(async (x: any) => x),
  };
  const jwt: any = { signAsync: vi.fn(async () => 'TOKEN') };
  const correo: any = { enviar: vi.fn(async () => true) };
  return { servicio: new AuthService(repo, jwt, correo), repo, jwt, correo, u };
}

describe('AuthService.login (HU1)', () => {
  it('credenciales correctas: entrega token y datos de sesión', async () => {
    const { servicio, jwt } = armar();
    const r: any = await servicio.login({ email: 'ana@srife.cl', password: 'Clave1234' });
    expect(r.access_token).toBe('TOKEN');
    expect(r.sesion).toMatchObject({ sub: 1, rol: 'admin', tipo_usuario: 'INTERNO' });
    expect(r.requiere_terminos).toBe(false);
    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: 1, email: 'ana@srife.cl', rol: 'admin', tipo_usuario: 'INTERNO' });
  });
  it('el token no lleva la contraseña', async () => {
    const { servicio, jwt } = armar();
    await servicio.login({ email: 'ana@srife.cl', password: 'Clave1234' });
    expect(JSON.stringify(jwt.signAsync.mock.calls[0][0])).not.toContain('password');
  });
  it('contraseña incorrecta: 401 con mensaje genérico', async () => {
    const { servicio } = armar();
    await expect(servicio.login({ email: 'ana@srife.cl', password: 'mala' })).rejects.toThrow('Correo o contraseña incorrectos');
  });
  it('correo inexistente: el mismo mensaje (no revela si la cuenta existe)', async () => {
    const { servicio } = armar(null);
    await expect(servicio.login({ email: 'x@x.cl', password: 'Clave1234' })).rejects.toThrow('Correo o contraseña incorrectos');
  });
  it('cuenta creada solo con Google (sin contraseña): 401 limpio, no error 500', async () => {
    const { servicio } = armar(usuario({ password_hash: null }));
    await expect(servicio.login({ email: 'ana@srife.cl', password: 'cualquiera' })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('cuenta desactivada: se rechaza solo después de validar la contraseña', async () => {
    const a = armar(usuario({ activo: false }));
    await expect(a.servicio.login({ email: 'ana@srife.cl', password: 'Clave1234' })).rejects.toThrow(/desactivada/);
    const b = armar(usuario({ activo: false }));
    await expect(b.servicio.login({ email: 'ana@srife.cl', password: 'mala' })).rejects.toThrow('Correo o contraseña incorrectos');
  });
  it('si revocó los términos, pide aceptarlos de nuevo', async () => {
    const { servicio } = armar(usuario({ acepta_terminos: false }));
    expect((await servicio.login({ email: 'ana@srife.cl', password: 'Clave1234' }) as any).requiere_terminos).toBe(true);
  });
});

describe('AuthService.sesion', () => {
  it('devuelve los datos de la sesión', async () => {
    const { servicio } = armar();
    expect(await servicio.sesion(1)).toMatchObject({ sub: 1, email: 'ana@srife.cl', nombre: 'Ana' });
  });
  it('cuenta inexistente o desactivada: 401', async () => {
    await expect(armar(null).servicio.sesion(1)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(armar(usuario({ activo: false })).servicio.sesion(1)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('AuthService.validarUsuarioGoogle', () => {
  const perfil = { id: 'g-1', displayName: 'Nuevo', emails: [{ value: 'nuevo@gmail.com' }] };
  it('usuario nuevo: se registra como cliente externo sin rol y debe aceptar términos', async () => {
    const { servicio, repo } = armar(null);
    const r: any = await servicio.validarUsuarioGoogle(perfil);
    expect(repo.create.mock.calls[0][0]).toMatchObject({ email: 'nuevo@gmail.com', google_id: 'g-1', rol: null, tipo_usuario: 'EXTERNO_CLIENTE', acepta_terminos: false });
    expect(r.requiereTerminos).toBe(true);
    expect(r.access_token).toBe('TOKEN');
  });
  it('usuario existente sin Google: se vincula su cuenta', async () => {
    const { servicio, repo, u } = armar();
    await servicio.validarUsuarioGoogle({ ...perfil, emails: [{ value: 'ana@srife.cl' }] });
    expect(u.google_id).toBe('g-1');
    expect(repo.save).toHaveBeenCalled();
  });
  it('cuenta desactivada: no se emite token', async () => {
    const { servicio } = armar(usuario({ activo: false }));
    expect(await servicio.validarUsuarioGoogle(perfil)).toEqual({ cuentaDesactivada: true });
  });
});

describe('AuthService – recuperación de contraseña (HU2)', () => {
  const MSG = 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.';
  it('correo registrado: genera token de 1 hora y envía el enlace', async () => {
    const { servicio, correo, u } = armar();
    const antes = Date.now();
    expect(await servicio.solicitarRecuperacion('ana@srife.cl')).toEqual({ mensaje: MSG });
    expect(u.reset_token).toMatch(/^[0-9a-f]{64}$/);
    const dur = u.reset_token_expira.getTime() - antes;
    expect(dur).toBeGreaterThan(59 * 60_000); expect(dur).toBeLessThanOrEqual(60 * 60_000 + 1000);
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(correo.enviar.mock.calls[0][0].texto).toContain(u.reset_token);
  });
  it('responde lo mismo si el correo no existe o la cuenta está inactiva, y no envía nada', async () => {
    const a = armar(null);
    expect(await a.servicio.solicitarRecuperacion('nadie@x.cl')).toEqual({ mensaje: MSG });
    const b = armar(usuario({ activo: false }));
    expect(await b.servicio.solicitarRecuperacion('ana@srife.cl')).toEqual({ mensaje: MSG });
    expect(a.correo.enviar).not.toHaveBeenCalled(); expect(b.correo.enviar).not.toHaveBeenCalled();
  });
  it('cooldown de 2 minutos: un segundo pedido inmediato no genera otro token', async () => {
    const { servicio, correo, repo } = armar(usuario({ reset_token: 'viejo', reset_token_expira: new Date(Date.now() + 59 * 60_000) }));
    await servicio.solicitarRecuperacion('ana@srife.cl');
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('pasado el cooldown se puede pedir otro', async () => {
    const { servicio, correo } = armar(usuario({ reset_token: 'viejo', reset_token_expira: new Date(Date.now() + 30 * 60_000) }));
    await servicio.solicitarRecuperacion('ana@srife.cl');
    expect(correo.enviar).toHaveBeenCalledTimes(1);
  });
  it('si el correo falla, igual responde bien (no se rompe)', async () => {
    const { servicio, correo } = armar();
    correo.enviar.mockRejectedValueOnce(new Error('SMTP caído'));
    await expect(servicio.solicitarRecuperacion('ana@srife.cl')).resolves.toEqual({ mensaje: MSG });
  });
  it('restablecer: guarda la nueva contraseña cifrada e invalida el token (un solo uso)', async () => {
    const { servicio, u } = armar(usuario({ reset_token: 'tok', reset_token_expira: new Date(Date.now() + 60_000) }));
    await servicio.restablecerPassword('tok', 'NuevaClave99');
    expect(await bcrypt.compare('NuevaClave99', u.password_hash)).toBe(true);
    expect(u.password_hash).not.toBe('NuevaClave99');
    expect(u.reset_token).toBeNull(); expect(u.reset_token_expira).toBeNull();
  });
  it('rechaza token vencido, desconocido o ausente', async () => {
    await expect(armar(usuario({ reset_token_expira: new Date(Date.now() - 1000) })).servicio.restablecerPassword('tok', 'NuevaClave99')).rejects.toBeInstanceOf(BadRequestException);
    await expect(armar(null).servicio.restablecerPassword('tok', 'NuevaClave99')).rejects.toBeInstanceOf(BadRequestException);
    await expect(armar().servicio.restablecerPassword('', 'NuevaClave99')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rechaza una contraseña de menos de 8 caracteres', async () => {
    const { servicio } = armar(usuario({ reset_token: 'tok', reset_token_expira: new Date(Date.now() + 60_000) }));
    await expect(servicio.restablecerPassword('tok', '1234567')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AuthService.aceptarTerminos', () => {
  it('marca los términos aceptados con fecha', async () => {
    const { servicio, u } = armar(usuario({ acepta_terminos: false }));
    expect(await servicio.aceptarTerminos(1)).toEqual({ acepta_terminos: true });
    expect(u.acepta_terminos).toBe(true); expect(u.fecha_aceptacion_terminos).toBeInstanceOf(Date);
  });
  it('usuario inexistente: 401', async () => {
    await expect(armar(null).servicio.aceptarTerminos(1)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
