import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Estructura } from './estructura.entity';
import { ObservacionEstructura } from './observacion.entity';
import { Actor, puedeVerEmpresa } from '../auth/actor';

const LIMITE_POR_DEFECTO = 50;
const LIMITE_MAXIMO = 100;
const LARGO_MAXIMO = 1000;

@Injectable()
export class ObservacionesService {
  constructor(
    @InjectRepository(ObservacionEstructura) private repo: Repository<ObservacionEstructura>,
    @InjectRepository(Estructura) private estructurasRepo: Repository<Estructura>,
  ) {}

  // 404 (y no 403) si la estructura no existe o es de otra empresa: no se revela que existe.
  private async estructuraVisible(id: number, actor: Actor): Promise<Estructura> {
    const estructura = await this.estructurasRepo.findOne({ where: { id, activo: true }, relations: { empresa: true } });
    if (!estructura || !puedeVerEmpresa(actor, estructura.empresa?.id)) {
      throw new NotFoundException('Estructura no encontrada.');
    }
    return estructura;
  }

  private aVista(o: ObservacionEstructura) {
    const u = o.usuario;
    return {
      id: o.id,
      texto: o.texto,
      fecha: o.fecha,
      // Nunca se expone el correo; una cuenta anonimizada se muestra como "Usuario eliminado".
      autor: u && !u.anonimizado ? { nombre: u.nombre, rol: u.rol } : { nombre: 'Usuario eliminado', rol: null },
    };
  }

  async listar(estructuraId: number, actor: Actor, limite?: any) {
    await this.estructuraVisible(estructuraId, actor);
    const n = Math.min(Math.max(1, Number(limite) || LIMITE_POR_DEFECTO), LIMITE_MAXIMO);
    const filas = await this.repo.find({
      where: { estructura: { id: estructuraId } },
      relations: { usuario: true },
      order: { fecha: 'DESC', id: 'DESC' },
      take: n,
    });
    return filas.map(o => this.aVista(o));
  }

  async crear(estructuraId: number, texto: any, actor: Actor) {
    const estructura = await this.estructuraVisible(estructuraId, actor);
    const t = typeof texto === 'string' ? texto.trim() : '';
    if (!t) throw new BadRequestException('Escribe la observación.');
    if (t.length > LARGO_MAXIMO) throw new BadRequestException(`La observación no puede superar los ${LARGO_MAXIMO} caracteres.`);
    const guardada = await this.repo.save(this.repo.create({ estructura, usuario: { id: actor.userId } as any, texto: t }));
    const completa = await this.repo.findOne({ where: { id: guardada.id }, relations: { usuario: true } });
    return this.aVista(completa as ObservacionEstructura);
  }

  // Solo el administrador interno (lo exige el controlador): para quitar algo escrito por error.
  async eliminar(estructuraId: number, observacionId: number) {
    const obs = await this.repo.findOne({ where: { id: observacionId, estructura: { id: estructuraId } } });
    if (!obs) throw new NotFoundException('Observación no encontrada.');
    await this.repo.remove(obs);
  }
}
