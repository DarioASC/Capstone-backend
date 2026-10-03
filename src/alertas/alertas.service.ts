import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Alerta } from './alerta.entity';

const LIMITE_POR_DEFECTO = 20;
const LIMITE_MAXIMO = 100;

@Injectable()
export class AlertasService {
  constructor(
    @InjectRepository(Alerta)
    private repo: Repository<Alerta>,
  ) {}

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