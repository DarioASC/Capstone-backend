import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DiagnosticosService } from './diagnosticos.service';

const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

const diag = (extra: any = {}): any => ({
  id: 1, nivel_dano: 'DANO_MODERADO', validacion_manual: false, validado_por: null, fecha_validacion: null,
  payload_ia_json: JSON.stringify({ justificacion: 'Fisuras', modelo: 'gemini', analizado_en: '2026-11-01' }),
  inspeccion: { id: 10, estado_procesamiento: 'COMPLETADO', estructura: { empresa: { id: 5 } } }, ...extra,
});
function armar(d: any = diag()) {
  const repo: any = { findOne: vi.fn(async () => d), save: vi.fn(async (x: any) => x) };
  return { servicio: new DiagnosticosService(repo), repo, d };
}
const interno = { userId: 1, rol: 'admin', tipo_usuario: 'INTERNO', empresa_id: null };
const cliente = (empresa: number) => ({ userId: 2, rol: 'cliente', tipo_usuario: 'EXTERNO', empresa_id: empresa });

describe('DiagnosticosService.findOne', () => {
  it('muestra el diagnóstico con la justificación de la IA', async () => {
    const { servicio } = armar();
    expect(await servicio.findOne(1, interno)).toMatchObject({ id: 1, inspeccion_id: 10, nivel_dano: 'DANO_MODERADO', justificacion: 'Fisuras', modelo: 'gemini', validado_por: null });
  });
  it('no expone datos sensibles del usuario (solo el nombre de quien validó)', async () => {
    const { servicio } = armar(diag({ validado_por: { nombre: 'Sofía', password_hash: 'secreto' } }));
    const v: any = await servicio.findOne(1, interno);
    expect(v.validado_por).toBe('Sofía');
    expect(JSON.stringify(v)).not.toContain('secreto');
  });
  it('un JSON de IA corrupto no rompe la vista', async () => {
    const { servicio } = armar(diag({ payload_ia_json: '{no es json' }));
    expect(await servicio.findOne(1, interno)).toMatchObject({ justificacion: null, modelo: null });
  });
  it('el cliente ve diagnósticos de su empresa', async () => {
    const { servicio } = armar();
    await expect(servicio.findOne(1, cliente(5))).resolves.toBeDefined();
  });
  it('el cliente de otra empresa recibe 404 (no se revela que existe)', async () => {
    const { servicio } = armar();
    await expect(servicio.findOne(1, cliente(6))).rejects.toBeInstanceOf(NotFoundException);
  });
  it('un cliente sin empresa no ve nada', async () => {
    const { servicio } = armar();
    await expect(servicio.findOne(1, { ...cliente(5), empresa_id: null })).rejects.toBeInstanceOf(NotFoundException);
  });
  it('diagnóstico inexistente: 404', async () => {
    const { servicio } = armar(null);
    await expect(servicio.findOne(99, interno)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DiagnosticosService.validar (RF11)', () => {
  it('corrige el nivel de daño, registra quién y cuándo', async () => {
    const { servicio, repo, d } = armar();
    await servicio.validar(1, { nivel_dano: 'DANO_CRITICO' }, 42);
    expect(d.nivel_dano).toBe('DANO_CRITICO');
    expect(d.validacion_manual).toBe(true);
    expect(d.validado_por).toEqual({ id: 42 });
    expect(d.fecha_validacion).toBeInstanceOf(Date);
    expect(repo.save).toHaveBeenCalled();
  });
  it('confirmar sin cambios (mismo nivel) también marca la validación manual', async () => {
    const { servicio, d } = armar();
    await servicio.validar(1, { nivel_dano: 'DANO_MODERADO' }, 42);
    expect(d.validacion_manual).toBe(true);
  });
  it('rechaza un nivel de daño inválido o ausente', async () => {
    const { servicio, repo } = armar();
    await expect(servicio.validar(1, { nivel_dano: 'GRAVISIMO' }, 1)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.validar(1, {}, 1)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.validar(1, undefined, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('no se valida un análisis que no terminó (PENDIENTE, PROCESANDO o ERROR)', async () => {
    for (const estado of ['PENDIENTE', 'PROCESANDO', 'ERROR']) {
      const { servicio, repo } = armar(diag({ inspeccion: { id: 10, estado_procesamiento: estado, estructura: { empresa: { id: 5 } } } }));
      await expect(servicio.validar(1, { nivel_dano: 'SIN_DANO' }, 1)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.save).not.toHaveBeenCalled();
    }
  });
  it('diagnóstico inexistente: 404', async () => {
    const { servicio } = armar(null);
    await expect(servicio.validar(99, { nivel_dano: 'SIN_DANO' }, 1)).rejects.toBeInstanceOf(NotFoundException);
  });
});
