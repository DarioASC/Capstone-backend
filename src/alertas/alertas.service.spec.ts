import { BadRequestException } from '@nestjs/common';
import { AlertasService } from './alertas.service';

const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

function qbFalso(filas: any[] = [], total = 0) {
  const qb: any = {};
  for (const m of ['leftJoin', 'addSelect', 'orderBy', 'andWhere', 'skip', 'take']) qb[m] = vi.fn(() => qb);
  qb.getManyAndCount = vi.fn(async () => [filas, total]);
  return qb;
}
function armar(opciones: { alerta?: any; admins?: any[]; correoConfigurado?: boolean; correoOk?: boolean; brokerFalla?: boolean } = {}) {
  const alerta = opciones.alerta === undefined ? { id: 7, tipo: 'CLIMA', descripcion: 'viento fuerte', notificada: false, correo_enviado: false, estructura: { nombre: 'Silo A1' } } : opciones.alerta;
  const qb = qbFalso();
  const repo: any = {
    create: vi.fn((d: any) => ({ ...d })),
    save: vi.fn(async (a: any) => ({ id: 7, ...a })),
    findOne: vi.fn(async () => alerta),
    count: vi.fn(async () => 0),
    createQueryBuilder: vi.fn(() => qb),
  };
  const usuariosRepo: any = { find: vi.fn(async () => opciones.admins ?? [{ email: 'admin@srife.cl' }]) };
  const correo: any = { configurado: opciones.correoConfigurado ?? true, enviar: vi.fn(async () => opciones.correoOk ?? true) };
  const broker: any = {
    publicar: vi.fn(async () => { if (opciones.brokerFalla) throw new Error('broker caído'); }),
    suscribir: vi.fn(async () => {}),
  };
  return { servicio: new AlertasService(repo, usuariosRepo, correo, broker), repo, usuariosRepo, correo, broker, qb, alerta };
}

describe('AlertasService.crear', () => {
  it('guarda la alerta y publica el evento de notificación', async () => {
    const { servicio, repo, broker } = armar();
    const a = await servicio.crear({ id: 1 } as any, 'texto');
    expect(repo.save).toHaveBeenCalled();
    expect(a.id).toBe(7);
    expect(broker.publicar).toHaveBeenCalledWith(expect.any(String), { alerta_id: 7 });
  });
  it('recorta la descripción a 500 caracteres', async () => {
    const { servicio, repo } = armar();
    await servicio.crear({ id: 1 } as any, 'x'.repeat(900));
    expect(repo.create.mock.calls[0][0].descripcion).toHaveLength(500);
  });
  it('tipo por defecto CLIMA y notificada=false', async () => {
    const { servicio, repo } = armar();
    await servicio.crear({ id: 1 } as any, 'a');
    expect(repo.create.mock.calls[0][0]).toMatchObject({ tipo: 'CLIMA', notificada: false, evento_externo_id: null });
  });
  it('si el broker falla, la alerta igual queda guardada y no lanza', async () => {
    const { servicio, repo } = armar({ brokerFalla: true });
    await expect(servicio.crear({ id: 1 } as any, 'a')).resolves.toBeDefined();
    expect(repo.save).toHaveBeenCalled();
  });
  it('se suscribe a la cola de notificaciones al iniciar', async () => {
    const { servicio, broker } = armar();
    await servicio.onModuleInit();
    expect(broker.suscribir).toHaveBeenCalledTimes(1);
  });
});

describe('AlertasService.notificar (RF01)', () => {
  it('envía el correo a los administradores activos y marca notificada', async () => {
    const { servicio, correo, repo, alerta } = armar({ admins: [{ email: 'a@x.cl' }, { email: 'b@x.cl' }] });
    await servicio.notificar(7);
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(correo.enviar.mock.calls[0][0].para).toEqual(['a@x.cl', 'b@x.cl']);
    expect(correo.enviar.mock.calls[0][0].asunto).toContain('climática');
    expect(alerta.notificada).toBe(true);
    expect(repo.save).toHaveBeenCalled();
  });
  it('alerta sísmica: asunto distinto', async () => {
    const { servicio, correo } = armar({ alerta: { id: 7, tipo: 'SISMO', descripcion: 'x', notificada: false, correo_enviado: false, estructura: { nombre: 'S' } } });
    await servicio.notificar(7);
    expect(correo.enviar.mock.calls[0][0].asunto).toContain('sísmica');
  });
  it('es idempotente: una alerta ya notificada no reenvía', async () => {
    const { servicio, correo } = armar({ alerta: { id: 7, notificada: true } });
    await servicio.notificar(7);
    expect(correo.enviar).not.toHaveBeenCalled();
  });
  it('alerta inexistente: no hace nada', async () => {
    const { servicio, correo } = armar({ alerta: null });
    await expect(servicio.notificar(99)).resolves.toBeUndefined();
    expect(correo.enviar).not.toHaveBeenCalled();
  });
  it('sin administradores activos no envía', async () => {
    const { servicio, correo } = armar({ admins: [] });
    await servicio.notificar(7);
    expect(correo.enviar).not.toHaveBeenCalled();
  });
  it('sin SMTP configurado no envía y no lanza', async () => {
    const { servicio, correo } = armar({ correoConfigurado: false });
    await expect(servicio.notificar(7)).resolves.toBeUndefined();
    expect(correo.enviar).not.toHaveBeenCalled();
  });
  it('si el correo falla: guarda el avance y lanza error para que el broker reintente', async () => {
    const { servicio, alerta, repo } = armar({ correoOk: false });
    await expect(servicio.notificar(7)).rejects.toThrow(/correo/);
    expect(alerta.notificada).toBe(false);
    expect(repo.save).toHaveBeenCalled();
  });
  it('no reenvía el correo si ya se había enviado antes', async () => {
    const { servicio, correo, alerta } = armar({ alerta: { id: 7, tipo: 'CLIMA', descripcion: 'x', notificada: false, correo_enviado: true, estructura: { nombre: 'S' } } });
    await servicio.notificar(7);
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(alerta.notificada).toBe(true);
  });
});

describe('AlertasService.listar y contadores', () => {
  it('pagina con valores por defecto', async () => {
    const { servicio, qb } = armar();
    qb.getManyAndCount.mockResolvedValue([[{ id: 1, tipo: 'CLIMA', descripcion: 'd', notificada: false, estructura: { id: 3, nombre: 'S' } }], 45]);
    const r = await servicio.listar({});
    expect(r).toMatchObject({ total: 45, pagina: 1, limite: 20, total_paginas: 3 });
    expect(r.datos[0].estructura).toEqual({ id: 3, nombre: 'S' });
  });
  it('limita el tamaño de página a 100', async () => {
    const { servicio } = armar();
    expect((await servicio.listar({ limite: 5000 })).limite).toBe(100);
  });
  it('filtra por tipo y estructura', async () => {
    const { servicio, qb } = armar();
    await servicio.listar({ tipo: 'sismo', estructura_id: '4' });
    expect(qb.andWhere).toHaveBeenCalledWith('e.id = :estructuraId', { estructuraId: 4 });
    expect(qb.andWhere).toHaveBeenCalledWith('a.tipo = :tipo', { tipo: 'SISMO' });
  });
  it('rechaza un tipo o una estructura inválidos', async () => {
    const { servicio } = armar();
    await expect(servicio.listar({ tipo: 'INCENDIO' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.listar({ estructura_id: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.listar({ estructura_id: '-2' })).rejects.toBeInstanceOf(BadRequestException);
  });
  it('existeEvento y contarNoNotificadas consultan el repositorio', async () => {
    const { servicio, repo } = armar();
    repo.count.mockResolvedValueOnce(1).mockResolvedValueOnce(5);
    expect(await servicio.existeEvento(1, 'us1')).toBe(true);
    expect(await servicio.contarNoNotificadas()).toBe(5);
  });
});
