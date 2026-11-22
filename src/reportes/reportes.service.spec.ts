import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReportesService } from './reportes.service';

const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

const interno: any = { userId: 1, rol: 'admin', tipo_usuario: 'INTERNO', empresa_id: null };
const externo = (e: number | null): any => ({ userId: 2, rol: 'cliente', tipo_usuario: 'EXTERNO', empresa_id: e });

const estructura = (extra: any = {}): any => ({ id: 1, nombre: 'Silo A1', latitud: -33, longitud: -70, estado_riesgo: 'En Riesgo', activo: true, tipo_estructura: { nombre: 'Silo' }, empresa: { id: 5, nombre: 'Empresa A' }, ...extra });
const insp = (id: number, nivel: string | null, extra: any = {}): any => ({
  id, fecha: new Date(`2026-10-0${id}`), estado_procesamiento: 'COMPLETADO', imagen_url: `f${id}.jpg`, usuario: { nombre: 'Ines' },
  diagnostico: nivel ? { nivel_dano: nivel, validacion_manual: false, validado_por: null, payload_ia_json: JSON.stringify({ justificacion: 'Fisura' }) } : null, estructura: { id: 1 }, ...extra,
});

function armar(opc: { estructura?: any; inspecciones?: any[]; totalAlertas?: number; totalInsp?: number; estructuras?: any[] } = {}) {
  const estructurasRepo: any = {
    findOne: vi.fn(async () => (opc.estructura === undefined ? estructura() : opc.estructura)),
    find: vi.fn(async () => opc.estructuras ?? [estructura()]),
  };
  const alertasRepo: any = {
    find: vi.fn(async () => [{ id: 1, fecha_emision: new Date(), descripcion: 'viento' }]),
    count: vi.fn(async () => opc.totalAlertas ?? 1),
    createQueryBuilder: vi.fn(() => { const qb: any = {}; for (const m of ['select', 'addSelect', 'where', 'groupBy']) qb[m] = vi.fn(() => qb); qb.getRawMany = vi.fn(async () => [{ estructura_id: 1, n: '4' }]); return qb; }),
  };
  const lista = opc.inspecciones ?? [insp(2, 'DANO_CRITICO'), insp(1, 'SIN_DANO')];
  const inspeccionesRepo: any = { find: vi.fn(async () => lista), count: vi.fn(async () => opc.totalInsp ?? lista.length), findOne: vi.fn(async () => null) };
  const usuariosRepo: any = { findOne: vi.fn(async () => ({ nombre: 'Darío' })) };
  const almacenamiento: any = { leerBuffer: vi.fn() };
  return { servicio: new ReportesService(estructurasRepo, alertasRepo, inspeccionesRepo, usuariosRepo, almacenamiento), estructurasRepo, alertasRepo, inspeccionesRepo };
}

describe('ReportesService.validarFormato', () => {
  it('acepta pdf y json (sin distinguir mayúsculas) y usa pdf por defecto', () => {
    const { servicio } = armar();
    expect(servicio.validarFormato('JSON')).toBe('json');
    expect(servicio.validarFormato(undefined)).toBe('pdf');
  });
  it('rechaza otros formatos', () => {
    expect(() => armar().servicio.validarFormato('xlsx')).toThrow(BadRequestException);
  });
});

describe('ReportesService.datosEstructura (HU18)', () => {
  it('arma el reporte con resumen, alertas e inspecciones', async () => {
    const d: any = await armar().servicio.datosEstructura(1, interno);
    expect(d.generado_por).toBe('Darío');
    expect(d.estructura).toMatchObject({ nombre: 'Silo A1', tipo: 'Silo', empresa: 'Empresa A', estado_riesgo: 'En Riesgo' });
    expect(d.resumen).toMatchObject({ total_alertas: 1, total_inspecciones: 2, ultimo_nivel: 'DANO_CRITICO' });
    expect(d.resumen.por_nivel).toEqual({ SIN_DANO: 1, DANO_MODERADO: 0, DANO_CRITICO: 1 });
    expect(d.resumen.nota).toBeNull();
  });
  it('las fotos van como enlace al endpoint protegido, no como clave interna', async () => {
    const d: any = await armar().servicio.datosEstructura(1, interno);
    expect(d.inspecciones[0].imagen).toBe('/inspecciones/2/imagen');
    expect(JSON.stringify(d)).not.toContain('f2.jpg');
  });
  it('avisa cuando se recortan resultados (más de 50 alertas o 30 inspecciones)', async () => {
    const d: any = await armar({ totalAlertas: 120 }).servicio.datosEstructura(1, interno);
    expect(d.resumen.nota).toContain('50 alertas');
  });
  it('un JSON de IA corrupto no rompe el reporte', async () => {
    const malo = insp(1, 'SIN_DANO'); malo.diagnostico.payload_ia_json = '{roto';
    const d: any = await armar({ inspecciones: [malo] }).servicio.datosEstructura(1, interno);
    expect(d.inspecciones[0].justificacion).toBeNull();
  });
  it('una inspección sin diagnóstico no cuenta en los niveles', async () => {
    const d: any = await armar({ inspecciones: [insp(1, null)] }).servicio.datosEstructura(1, interno);
    expect(d.resumen.ultimo_nivel).toBeNull();
  });
  it('estructura de otra empresa o inexistente: 404', async () => {
    await expect(armar().servicio.datosEstructura(1, externo(6))).rejects.toBeInstanceOf(NotFoundException);
    await expect(armar({ estructura: null }).servicio.datosEstructura(1, interno)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('el cliente de la misma empresa sí puede', async () => {
    await expect(armar().servicio.datosEstructura(1, externo(5))).resolves.toBeDefined();
  });
});

describe('ReportesService.reporteEstructura – formato JSON', () => {
  it('devuelve un archivo JSON descargable con nombre fechado', async () => {
    const r = await armar().servicio.reporteEstructura(1, 'json', interno);
    expect(r.mime).toContain('application/json');
    expect(r.nombre).toMatch(/^reporte-estructura-1-\d{8}\.json$/);
    expect(JSON.parse(r.buffer.toString('utf8')).estructura.nombre).toBe('Silo A1');
  });
});

describe('ReportesService.datosGeneral (HU18)', () => {
  it('consolida estructuras, alertas e inspecciones', async () => {
    const d: any = await armar().servicio.datosGeneral(interno);
    expect(d.alcance).toBe('Todas las empresas');
    expect(d.resumen).toMatchObject({ total_estructuras: 1, en_riesgo: 1, total_alertas: 4, total_inspecciones: 2, con_dano_critico: 1 });
    expect(d.estructuras[0]).toMatchObject({ alertas: 4, inspecciones: 2, ultimo_nivel: 'DANO_CRITICO' });
  });
  it('el equipo interno puede acotar por empresa', async () => {
    const { servicio, estructurasRepo } = armar();
    const d: any = await servicio.datosGeneral(interno, '5');
    expect(estructurasRepo.find.mock.calls[0][0].where).toEqual({ activo: true, empresa: { id: 5 } });
    expect(d.alcance).toBe('Empresa: Empresa A');
  });
  it('rechaza una empresa inválida', async () => {
    await expect(armar().servicio.datosGeneral(interno, 'abc')).rejects.toBeInstanceOf(BadRequestException);
    await expect(armar().servicio.datosGeneral(interno, '-1')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('un externo queda limitado a SU empresa aunque pida otra', async () => {
    const { servicio, estructurasRepo } = armar();
    await servicio.datosGeneral(externo(5), '99');
    expect(estructurasRepo.find.mock.calls[0][0].where).toEqual({ activo: true, empresa: { id: 5 } });
  });
  it('un externo sin empresa no ve nada', async () => {
    const { servicio, estructurasRepo } = armar({ estructuras: [] });
    const d: any = await servicio.datosGeneral(externo(null));
    expect(estructurasRepo.find.mock.calls[0][0].where).toEqual({ activo: true, empresa: { id: -1 } });
    expect(d.resumen.total_estructuras).toBe(0);
  });
  it('sin estructuras no consulta alertas ni inspecciones', async () => {
    const { servicio, inspeccionesRepo, alertasRepo } = armar({ estructuras: [] });
    await servicio.datosGeneral(interno);
    expect(inspeccionesRepo.find).not.toHaveBeenCalled();
    expect(alertasRepo.createQueryBuilder).not.toHaveBeenCalled();
  });
});
