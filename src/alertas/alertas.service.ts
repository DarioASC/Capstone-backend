import { Injectable, BadRequestException, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Alerta } from './alerta.entity';
import { Estructura } from '../estructuras/estructura.entity';
import { Usuario, TipoUsuario } from '../usuarios/usuario.entity';
import { CorreoService } from '../correo/correo.service';
import { Broker, COLAS } from '../broker/broker';

const LIMITE_POR_DEFECTO = 20;
const LIMITE_MAXIMO = 100;

@Injectable()
export class AlertasService implements OnModuleInit {
  private readonly logger = new Logger(AlertasService.name);

  constructor(
    @InjectRepository(Alerta)
    private repo: Repository<Alerta>,
    @InjectRepository(Usuario)
    private usuariosRepo: Repository<Usuario>,
    private correo: CorreoService,
    private broker: Broker,
  ) {}

  async onModuleInit() {
    await this.broker.suscribir<{ alerta_id: number }>(COLAS.NOTIFICACIONES, m => this.notificar(m.alerta_id));
  }

  // RF01, de punta a punta: guarda la alerta y publica un evento en el broker; un
  // consumidor envía el correo a los administradores. La alerta queda guardada de
  // inmediato y el correo no puede tumbar el ciclo de vigilancia climática.
  async crear(estructura: Estructura, descripcion: string): Promise<Alerta> {
    const alerta = await this.repo.save(this.repo.create({ estructura, descripcion, notificada: false }));
    try {
      await this.broker.publicar(COLAS.NOTIFICACIONES, { alerta_id: alerta.id });
    } catch (error: any) {
      this.logger.error(`No se pudo encolar la notificación de la alerta ${alerta.id}: ${error?.message}`);
    }
    return alerta;
  }

  // Consumidor de la cola de notificaciones. Si lanza, el broker reintenta.
  async notificar(alertaId: number): Promise<void> {
    const alerta = await this.repo.findOne({ where: { id: alertaId }, relations: { estructura: true } });
    if (!alerta || alerta.notificada) return; // idempotente
    const admins = await this.usuariosRepo.find({
      where: { tipo_usuario: TipoUsuario.INTERNO, rol: 'admin', activo: true },
    });
    const destinatarios = admins.map(a => a.email).filter(Boolean);
    if (destinatarios.length === 0) {
      this.logger.warn(`Alerta ${alerta.id} generada, pero no hay administradores activos a quién notificar.`);
      return;
    }
    if (!this.correo.configurado) {
      this.logger.warn(`Alerta ${alerta.id}: no hay SMTP configurado, no se envía correo.`);
      return;
    }
    const nombre = alerta.estructura?.nombre ?? 'estructura';
    const enviado = await this.correo.enviar({
      para: destinatarios,
      asunto: `[SRIFE] Alerta climática: ${nombre}`,
      texto: `Se generó una alerta para la estructura "${nombre}":\n\n${alerta.descripcion}\n\nRevisa el panel de Alertas en SRIFE para más detalles.`,
      html: `<p>Se generó una alerta para la estructura <strong>${nombre}</strong>:</p><p>${alerta.descripcion}</p><p>Revisa el panel de Alertas en SRIFE para más detalles.</p>`,
    });
    if (!enviado) throw new Error('El servidor de correo rechazó el envío.'); // el broker reintenta
    alerta.notificada = true;
    await this.repo.save(alerta);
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