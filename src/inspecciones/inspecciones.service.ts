import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Inspeccion } from './inspeccion.entity';

@Injectable()
export class InspeccionesService {
  constructor(
    @InjectRepository(Inspeccion)
    private repo: Repository<Inspeccion>,
  ) {}

  // Las relaciones traen entidades completas: Usuario incluye password_hash.
  // Por eso NUNCA devolvemos la entidad tal cual; armamos una vista con solo
  // los campos que el frontend necesita.
  private aVista(i: Inspeccion) {
    return {
      id: i.id,
      fecha: i.fecha,
      imagen_url: i.imagen_url,
      estado_procesamiento: i.estado_procesamiento,
      usuario: i.usuario ? { id: i.usuario.id, nombre: i.usuario.nombre } : null,
      estructura: i.estructura ? { id: i.estructura.id, nombre: i.estructura.nombre } : null,
      diagnostico: i.diagnostico
        ? {
            id: i.diagnostico.id,
            nivel_dano: i.diagnostico.nivel_dano,
            validacion_manual: i.diagnostico.validacion_manual,
          }
        : null,
    };
  }

  async findAll() {
    const inspecciones = await this.repo.find({
      relations: { usuario: true, estructura: true, diagnostico: true },
      order: { fecha: 'DESC' },
    });
    return inspecciones.map(i => this.aVista(i));
  }

  async findOne(id: number) {
    const inspeccion = await this.repo.findOne({
      where: { id },
      relations: { usuario: true, estructura: true, diagnostico: true },
    });
    if (!inspeccion) {
      throw new NotFoundException('Inspección no encontrada.');
    }
    return this.aVista(inspeccion);
  }
}