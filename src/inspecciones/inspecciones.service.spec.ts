import { BadRequestException, NotFoundException } from '@nestjs/common';
import { InspeccionesService } from './inspecciones.service';
import { EstadoInspeccion } from './inspeccion.entity';

const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = Buffer.from('%PDF-1.4 contenido');
const archivo = (buffer: Buffer, nombre = 'foto.jpg') => ({ buffer, size: buffer.length, originalname: nombre, mimetype: 'image/jpeg' });

const interno = { userId: 1, rol: 'inspector', tipo_usuario: 'INTERNO', empresa_id: null };
const externo = (empresa: number | null) => ({ userId: 9, rol: 'inspector', tipo_usuario: 'EXTERNO', empresa_id: empresa });

function qbFalso() {
  const qb: any = {};
  for (const m of ['leftJoin', 'addSelect', 'leftJoinAndSelect', 'orderBy', 'addOrderBy', 'andWhere', 'skip', 'take']) qb[m] = vi.fn(() => qb);
  qb.getManyAndCount = vi.fn(async () => [[], 0]);
  return qb;
}
function armar(opc: { inspeccion?: any; estructura?: any; diagnosticos?: number; gemini?: any } = {}) {
  const inspeccion = opc.inspeccion === undefined ? { id: 3, imagen_url: 'abc.jpg', estado_procesamiento: 'PENDIENTE', estructura: { id: 1, nombre: 'S', empresa: { id: 5 } }, usuario: { id: 1, nombre: 'I' }, diagnostico: null, fecha: new Date() } : opc.inspeccion;
  const qb = qbFalso();
  const repo: any = {
    create: vi.fn((d: any) => ({ ...d })), save: vi.fn(async (i: any) => ({ id: 3, ...i })), findOne: vi.fn(async () => inspeccion),
    update: vi.fn(async () => {}), find: vi.fn(async () => []), createQueryBuilder: vi.fn(() => qb),
  };
  const estructuraBase = opc.estructura === undefined ? { id: 1, activo: true, empresa: { id: 5 } } : opc.estructura;
  const estructurasRepo: any = { findOne: vi.fn(async () => estructuraBase) };
  const diagnosticosRepo: any = { count: vi.fn(async () => opc.diagnosticos ?? 0), create: vi.fn((d: any) => d), save: vi.fn(async (d: any) => d) };
  const almacenamiento: any = { guardar: vi.fn(async () => 'clave.jpg'), eliminar: vi.fn(async () => {}), leerBuffer: vi.fn(async () => JPG), abrir: vi.fn(async () => 'stream') };
  const gemini: any = opc.gemini ?? { analizarFoto: vi.fn(async () => ({ nivel_dano: 'DANO_MODERADO', payload_ia_json: '{}' })) };
  const broker: any = { modo: 'azure-service-bus', publicar: vi.fn(async () => {}), suscribir: vi.fn(async () => {}) };
  return { servicio: new InspeccionesService(repo, estructurasRepo, diagnosticosRepo, almacenamiento, gemini, broker), repo, estructurasRepo, diagnosticosRepo, almacenamiento, gemini, broker, qb, inspeccion };
}

describe('InspeccionesService.crear (RF03)', () => {
  it('crea la inspección PENDIENTE, guarda la foto y encola el análisis', async () => {
    const { servicio, repo, almacenamiento, broker } = armar();
    const v: any = await servicio.crear(interno, 1, archivo(JPG));
    expect(almacenamiento.guardar).toHaveBeenCalledWith(JPG, 'jpg');
    expect(repo.create.mock.calls[0][0]).toMatchObject({ imagen_url: 'clave.jpg', estado_procesamiento: 'PENDIENTE' });
    expect(broker.publicar).toHaveBeenCalledWith(expect.any(String), { inspeccion_id: 3, intento: 1 }, { retrasoMs: 0 });
    expect(v.estado_procesamiento).toBe('PENDIENTE');
  });
  it('acepta PNG', async () => {
    const { servicio, almacenamiento } = armar();
    await servicio.crear(interno, 1, archivo(PNG, 'f.png'));
    expect(almacenamiento.guardar).toHaveBeenCalledWith(PNG, 'png');
  });
  it('rechaza un PDF renombrado como .jpg (se mira el contenido, no el nombre)', async () => {
    const { servicio, almacenamiento } = armar();
    await expect(servicio.crear(interno, 1, archivo(PDF, 'foto.jpg'))).rejects.toBeInstanceOf(BadRequestException);
    expect(almacenamiento.guardar).not.toHaveBeenCalled();
  });
  it('rechaza si no se adjunta archivo o está vacío', async () => {
    const { servicio } = armar();
    await expect(servicio.crear(interno, 1, undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.crear(interno, 1, archivo(Buffer.alloc(0)))).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rechaza estructura ausente, no numérica o negativa', async () => {
    const { servicio } = armar();
    for (const id of [undefined, '', 'abc', -1, 0]) {
      await expect(servicio.crear(interno, id, archivo(JPG))).rejects.toBeInstanceOf(BadRequestException);
    }
  });
  it('rechaza una estructura inexistente o dada de baja', async () => {
    const { servicio, almacenamiento } = armar({ estructura: null });
    await expect(servicio.crear(interno, 1, archivo(JPG))).rejects.toBeInstanceOf(BadRequestException);
    expect(almacenamiento.guardar).not.toHaveBeenCalled();
  });
  it('un inspector externo no puede inspeccionar estructuras de otra empresa', async () => {
    const { servicio } = armar();
    await expect(servicio.crear(externo(6), 1, archivo(JPG))).rejects.toBeInstanceOf(BadRequestException);
  });
  it('un inspector externo sí puede inspeccionar las de su empresa', async () => {
    const { servicio } = armar();
    await expect(servicio.crear(externo(5), 1, archivo(JPG))).resolves.toBeDefined();
  });
  it('si falla el guardado en la base, elimina la foto (no queda huérfana)', async () => {
    const { servicio, repo, almacenamiento } = armar();
    repo.save.mockRejectedValueOnce(new Error('BD caída'));
    await expect(servicio.crear(interno, 1, archivo(JPG))).rejects.toThrow('BD caída');
    expect(almacenamiento.eliminar).toHaveBeenCalledWith('clave.jpg');
  });
  it('si el broker falla, la inspección queda en ERROR (con botón Reintentar)', async () => {
    const { servicio, repo, broker } = armar();
    broker.publicar.mockRejectedValueOnce(new Error('sin broker'));
    await servicio.crear(interno, 1, archivo(JPG));
    expect(repo.update).toHaveBeenCalledWith(3, { estado_procesamiento: EstadoInspeccion.ERROR });
  });
  it('la respuesta no incluye la clave interna ni datos sensibles', async () => {
    const { servicio } = armar({ inspeccion: { id: 3, imagen_url: 'secreta.jpg', estado_procesamiento: 'PENDIENTE', estructura: { id: 1, nombre: 'S', empresa: { id: 5 } }, usuario: { id: 1, nombre: 'I', password_hash: 'xx' }, diagnostico: null } });
    const v = await servicio.crear(interno, 1, archivo(JPG));
    expect(JSON.stringify(v)).not.toContain('secreta.jpg');
    expect(JSON.stringify(v)).not.toContain('password_hash');
    expect((v as any).tiene_imagen).toBe(true);
  });
});

describe('InspeccionesService.procesarConIA (RF04)', () => {
  beforeEach(() => { process.env.IA_REINTENTOS_MS = '10,20'; });

  it('analiza la foto, crea el diagnóstico y completa la inspección', async () => {
    const { servicio, diagnosticosRepo, inspeccion } = armar();
    await servicio.procesarConIA(3);
    expect(diagnosticosRepo.save).toHaveBeenCalledWith(expect.objectContaining({ nivel_dano: 'DANO_MODERADO' }));
    expect(inspeccion.estado_procesamiento).toBe(EstadoInspeccion.COMPLETADO);
  });
  it('es idempotente: si ya estaba COMPLETADO no vuelve a llamar a Gemini', async () => {
    const { servicio, gemini } = armar({ inspeccion: { id: 3, imagen_url: 'a.jpg', estado_procesamiento: 'COMPLETADO' } });
    await servicio.procesarConIA(3);
    expect(gemini.analizarFoto).not.toHaveBeenCalled();
  });
  it('si ya existe un diagnóstico no crea un segundo', async () => {
    const { servicio, diagnosticosRepo, gemini, inspeccion } = armar({ diagnosticos: 1 });
    await servicio.procesarConIA(3);
    expect(gemini.analizarFoto).not.toHaveBeenCalled();
    expect(diagnosticosRepo.save).not.toHaveBeenCalled();
    expect(inspeccion.estado_procesamiento).toBe(EstadoInspeccion.COMPLETADO);
  });
  it('inspección sin foto o inexistente: no hace nada', async () => {
    const a = armar({ inspeccion: null }); await a.servicio.procesarConIA(3);
    const b = armar({ inspeccion: { id: 3, imagen_url: null } }); await b.servicio.procesarConIA(3);
    expect(a.gemini.analizarFoto).not.toHaveBeenCalled();
    expect(b.gemini.analizarFoto).not.toHaveBeenCalled();
  });
  it('error transitorio de Gemini (503): vuelve a PENDIENTE y reencola con espera', async () => {
    const gemini = { analizarFoto: vi.fn(async () => { throw Object.assign(new Error('saturado'), { status: 503 }); }) };
    const { servicio, broker, inspeccion } = armar({ gemini });
    await servicio.procesarConIA(3, 1);
    expect(inspeccion.estado_procesamiento).toBe(EstadoInspeccion.PENDIENTE);
    expect(broker.publicar).toHaveBeenCalledWith(expect.any(String), { inspeccion_id: 3, intento: 2 }, { retrasoMs: 10 });
  });
  it('agotados los reintentos: queda en ERROR', async () => {
    const gemini = { analizarFoto: vi.fn(async () => { throw Object.assign(new Error('saturado'), { status: 503 }); }) };
    const { servicio, inspeccion, broker } = armar({ gemini });
    await servicio.procesarConIA(3, 3);
    expect(inspeccion.estado_procesamiento).toBe(EstadoInspeccion.ERROR);
    expect(broker.publicar).not.toHaveBeenCalled();
  });
  it('error permanente (clave inválida): ERROR inmediato sin reintentar', async () => {
    const gemini = { analizarFoto: vi.fn(async () => { throw Object.assign(new Error('API key not valid'), { status: 400 }); }) };
    const { servicio, inspeccion, broker } = armar({ gemini });
    await servicio.procesarConIA(3, 1);
    expect(inspeccion.estado_procesamiento).toBe(EstadoInspeccion.ERROR);
    expect(broker.publicar).not.toHaveBeenCalled();
  });
});

describe('InspeccionesService.reintentar', () => {
  it('solo reintenta inspecciones en ERROR', async () => {
    const { servicio } = armar();
    await expect(servicio.reintentar(3, interno)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('una inspección en ERROR pasa a PENDIENTE y se reencola', async () => {
    const { servicio, broker, inspeccion } = armar({ inspeccion: { id: 3, imagen_url: 'a.jpg', estado_procesamiento: 'ERROR', estructura: { id: 1, nombre: 'S', empresa: { id: 5 } }, usuario: null, diagnostico: null } });
    await servicio.reintentar(3, interno);
    expect(inspeccion.estado_procesamiento).toBe(EstadoInspeccion.PENDIENTE);
    expect(broker.publicar).toHaveBeenCalled();
  });
});

describe('InspeccionesService – acceso por empresa (multi-tenant)', () => {
  it('el equipo interno ve cualquier inspección', async () => {
    const { servicio } = armar();
    await expect(servicio.findOne(3, interno)).resolves.toMatchObject({ id: 3 });
  });
  it('un externo de la misma empresa la ve', async () => {
    const { servicio } = armar();
    await expect(servicio.findOne(3, externo(5))).resolves.toBeDefined();
  });
  it('un externo de otra empresa recibe 404', async () => {
    const { servicio } = armar();
    await expect(servicio.findOne(3, externo(6))).rejects.toBeInstanceOf(NotFoundException);
  });
  it('inspección inexistente: 404', async () => {
    const { servicio } = armar({ inspeccion: null });
    await expect(servicio.findOne(3, interno)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('abrirImagen: 404 si no tiene foto, o es de otra empresa', async () => {
    const sin = armar({ inspeccion: { id: 3, imagen_url: null, estructura: { empresa: { id: 5 } } } });
    await expect(sin.servicio.abrirImagen(3, interno)).rejects.toBeInstanceOf(NotFoundException);
    const otra = armar();
    await expect(otra.servicio.abrirImagen(3, externo(6))).rejects.toBeInstanceOf(NotFoundException);
  });
  it('abrirImagen devuelve el stream y el mime correcto', async () => {
    const { servicio } = armar({ inspeccion: { id: 3, imagen_url: 'x.png', estructura: { empresa: { id: 5 } } } });
    expect(await servicio.abrirImagen(3, interno)).toEqual({ stream: 'stream', mime: 'image/png' });
  });
});

describe('InspeccionesService.listar (RF10)', () => {
  it('pagina y calcula el total de páginas', async () => {
    const { servicio, qb } = armar();
    qb.getManyAndCount.mockResolvedValue([[], 45]);
    expect(await servicio.listar({}, interno)).toMatchObject({ total: 45, pagina: 1, limite: 20, total_paginas: 3 });
  });
  it('limita la página a 100', async () => {
    const { servicio } = armar();
    expect((await servicio.listar({ limite: '999' }, interno)).limite).toBe(100);
  });
  it('rechaza fechas con formato inválido o imposibles', async () => {
    const { servicio } = armar();
    await expect(servicio.listar({ desde: '01-02-2026' }, interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.listar({ desde: '2026-02-31' }, interno)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rechaza un rango donde desde es posterior a hasta', async () => {
    const { servicio } = armar();
    await expect(servicio.listar({ desde: '2026-05-10', hasta: '2026-05-01' }, interno)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('acepta desde = hasta (un solo día)', async () => {
    const { servicio } = armar();
    await expect(servicio.listar({ desde: '2026-05-10', hasta: '2026-05-10' }, interno)).resolves.toBeDefined();
  });
  it('rechaza nivel de daño, estado o ids inválidos', async () => {
    const { servicio } = armar();
    await expect(servicio.listar({ nivel_dano: 'X' }, interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.listar({ estado: 'X' }, interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.listar({ estructura_id: 'a' }, interno)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.listar({ pagina: '0' }, interno)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('un externo queda restringido a su empresa; sin empresa no ve nada', async () => {
    const a = armar(); await a.servicio.listar({}, externo(5));
    expect(a.qb.andWhere).toHaveBeenCalledWith('emp.id = :empresaId', { empresaId: 5 });
    const b = armar(); await b.servicio.listar({}, externo(null));
    expect(b.qb.andWhere).toHaveBeenCalledWith('1 = 0');
  });
  it('el equipo interno no lleva restricción de empresa', async () => {
    const { servicio, qb } = armar();
    await servicio.listar({}, interno);
    expect(qb.andWhere).not.toHaveBeenCalledWith('1 = 0');
    expect(qb.andWhere).not.toHaveBeenCalledWith('emp.id = :empresaId', expect.anything());
  });
});
