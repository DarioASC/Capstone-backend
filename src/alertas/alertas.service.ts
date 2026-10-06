import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Alerta } from './alerta.entity';
import { Estructura } from '../estructuras/estructura.entity';
import { Usuario, TipoUsuario } from '../usuarios/usuario.entity';
import { CorreoService } from '../correo/correo.service';

const LIMITE_POR_DEFECTO = 20;
const LIMITE_MAXIMO = 100;

@Injectable()
export class AlertasService {
  private readonly logger = new Logger(AlertasService.name);

  constructor(
    @InjectRepository(Alerta)
    private repo: Repository<Alerta>,
    @InjectRepository(Usuario)
    private usuariosRepo: Repository<Usuario>,
    private correo: CorreoService,
  ) {}

  // RF01, de punta a punta: crea la alerta y dispara el correo a los administradores
  // en segundo plano (mismo patrón que el análisis de Gemini en inspecciones: la
  // alerta queda guardada de inmediato, el correo no bloquea ni puede tumbar el ciclo
  // de vigilancia climática de RiesgosService si Mailtrap está lento o mal configurado).
  async crear(estructura: Estructura, descripcion: string): Promise<Alerta> {
    const alerta = await this.repo.save(this.repo.create({ estructura, descripcion, notificada: false }));
    this.notificarEnSegundoPlano(alerta).catch(() => {});
    return alerta;
  }

  private async notificarEnSegundoPlano(alerta: Alerta): Promise<void> {
    try {
      const admins = await this.usuariosRepo.find({
        where: { tipo_usuario: TipoUsuario.INTERNO, rol: 'admin', activo: true },
      });
      const destinatarios = admins.map(a => a.email).filter(Boolean);
      if (destinatarios.length === 0) {
        this.logger.warn(`Alerta ${alerta.id} generada, pero no hay administradores activos a quién notificar.`);
        return;
      }
      const enviado = await this.correo.enviar({
        para: destinatarios,
        asunto: `[SRIFE] Alerta climática: ${alerta.estructura.nombre}`,
        texto: `Se generó una alerta para la estructura "${alerta.estructura.nombre}":\n\n${alerta.descripcion}\n\nRevisa el panel de Alertas en SRIFE para más detalles.`,
        html: `<p>Se generó una alerta para la estructura <strong>${alerta.estructura.nombre}</strong>:</p><p>${alerta.descripcion}</p><p>Revisa el panel de Alertas en SRIFE para más detalles.</p>`,
      });
      if (enviado) {
        alerta.notificada = true;
        await this.repo.save(alerta);
      }
    } catch (error: any) {
      // Nunca debe tumbar el ciclo de vigilancia climática: solo se registra.
      this.logger.error(`No se pudo notificar la alerta ${alerta.id}: ${error?.message}`);
    }
  }

  private aVista(a: Alerta) {
    return {
      id: a.id,
      estructura: a.estructura ? { id: a.estructura.id, nombre: a.estructura.nombre } : null,
      fecha_emision: a.fecha_emision,
      descripcion: a.descripcion,
      notificada: a.notificada,
    };
  }

  // RF01: listado para el panel del Administrador, con el mismo estilo de
  // paginación que ya usa el historial de inspecciones (RF10).
  async listar(q: any) {
    const estructuraId = q?.estructura_id !== undefined && q?.estructura_id !== '' ? Number(q.estructura_id) : undefined;
    if (estructuraId !== undefined && (!Number.isInteger(estructuraId) || estructuraId <= 0)) {
      throw new BadRequestException('El filtro "estructura" no es válido.');
    }
    const pagina = Math.max(1, Number(q?.pagina) || 1);
    const limite = Math.min(Number(q?.limite) || LIMITE_POR_DEFECTO, LIMITE_MAXIMO);

    const qb = this.repo
      .createQueryBuilder('a')
      .leftJoin('a.estructura', 'e').addSelect(['e.id', 'e.nombre'])
      .orderBy('a.fecha_emision', 'DESC');
    if (estructuraId) qb.andWhere('e.id = :estructuraId', { estructuraId });

    const [filas, total] = await qb.skip((pagina - 1) * limite).take(limite).getManyAndCount();
    return {
      datos: filas.map(a => this.aVista(a)),
      total,
      pagina,
      limite,
      total_paginas: Math.max(1, Math.ceil(total / limite)),
    };
  }

  // Para la campanita del dashboard (RF12): cuántas alertas no se han revisado.
  contarNoNotificadas() {
    return this.repo.count({ where: { notificada: false } });
  }
}