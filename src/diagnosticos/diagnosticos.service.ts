import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Diagnostico, NivelDano } from './diagnostico.entity';
import { EstadoInspeccion } from '../inspecciones/inspeccion.entity';
import { Actor, puedeVerEmpresa } from '../auth/actor';

@Injectable()
export class DiagnosticosService {
  constructor(
    @InjectRepository(Diagnostico)
    private repo: Repository<Diagnostico>,
  ) {}

  // Nunca devolvemos la entidad tal cual: la relación trae la Inspección completa,
  // y esta a su vez al Usuario que la subió (con su password_hash).
  private aVista(d: Diagnostico) {
    // El JSON de Gemini es texto libre guardado para auditoría; si algún día cambia
    // de forma o viene corrupto, igual queremos mostrar el resto del diagnóstico.
    let justificacion: string | null = null;
    let modelo: string | null = null;
    let analizado_en: string | null = null;
    if (d.payload_ia_json) {
      try {
        const payload = JSON.parse(d.payload_ia_json);
        justificacion = typeof payload.justificacion === 'string' ? payload.justificacion : null;
        modelo = typeof payload.modelo === 'string' ? payload.modelo : null;
        analizado_en = typeof payload.analizado_en === 'string' ? payload.analizado_en : null;
      } catch {
        // Payload corrupto o con otra forma: se omiten estos tres campos, no se rompe la vista.
      }
    }
    return {
      id: d.id,
      inspeccion_id: d.inspeccion?.id,
      nivel_dano: d.nivel_dano,
      justificacion,
      modelo,
      analizado_en,
      validacion_manual: d.validacion_manual,
      // Solo el nombre (no el objeto completo): el frontend lo interpola directo
      // en el texto "validado por ...", e igual lo hace GET /inspecciones para
      // esta misma información. Debe ser el mismo formato en ambos endpoints.
      validado_por: d.validado_por ? d.validado_por.nombre : null,
      fecha_validacion: d.fecha_validacion,
    };
  }

  private async cargar(id: number): Promise<Diagnostico> {
    const diagnostico = await this.repo.findOne({
      where: { id },
      relations: { inspeccion: { estructura: { empresa: true } }, validado_por: true },
    });
    if (!diagnostico) {
      throw new NotFoundException('Diagnóstico no encontrado.');
    }
    return diagnostico;
  }

  // 404 (y no 403) si el diagnóstico es de otra empresa: no se revela que existe.
  async findOne(id: number, actor: Actor) {
    const diagnostico = await this.cargar(id);
    if (!puedeVerEmpresa(actor, diagnostico.inspeccion?.estructura?.empresa?.id)) {
      throw new NotFoundException('Diagnóstico no encontrado.');
    }
    return this.aVista(diagnostico);
  }

  // RF11: un supervisor (o admin) confirma o corrige el nivel de daño que entregó la IA.
  // Para "solo confirmar sin cambiar nada", el frontend manda el mismo nivel_dano que ya tenía.
  async validar(id: number, dto: any, usuarioId: number) {
    const nivel = dto?.nivel_dano;
    if (!Object.values(NivelDano).includes(nivel)) {
      throw new BadRequestException(`Nivel de daño inválido. Debe ser uno de: ${Object.values(NivelDano).join(', ')}.`);
    }
    const diagnostico = await this.cargar(id);

    // Solo tiene sentido validar un análisis que efectivamente terminó. Uno en ERROR
    // no tiene un resultado de IA que confirmar, y uno PENDIENTE/PROCESANDO aún no existe.
    if (diagnostico.inspeccion.estado_procesamiento !== EstadoInspeccion.COMPLETADO) {
      throw new ForbiddenException('Solo se puede validar un diagnóstico cuyo análisis de IA ya terminó (estado Completado).');
    }

    diagnostico.nivel_dano = nivel;
    diagnostico.validacion_manual = true;
    diagnostico.validado_por = { id: usuarioId } as any;
    diagnostico.fecha_validacion = new Date();

    await this.repo.save(diagnostico);
    return this.aVista(await this.cargar(id));
  }
}