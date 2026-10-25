import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Estructura } from './estructura.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { Empresa } from '../empresas/empresa.entity';
import { Actor, veTodo } from '../auth/actor';
import { validarFicha } from './ficha-tecnica';

@Injectable()
export class EstructurasService {
  constructor(
    @InjectRepository(Estructura)
    private repo: Repository<Estructura>,
    @InjectRepository(TipoEstructura)
    private tiposRepo: Repository<TipoEstructura>,
    @InjectRepository(Empresa)
    private empresasRepo: Repository<Empresa>,
  ) {}

  private static readonly CON_TIPO = { tipo_estructura: true, empresa: true };

  // Del Empresa solo salen id y nombre (nunca RUT, dirección ni teléfono).
  private aVista(e: Estructura) {
    return { ...e, empresa: e.empresa ? { id: e.empresa.id, nombre: e.empresa.nombre } : null };
  }

  private async resolverEmpresa(id: any): Promise<Empresa | null> {
    if (id === null || id === undefined || id === '') return null;
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) throw new BadRequestException('Empresa inválida.');
    const empresa = await this.empresasRepo.findOne({ where: { id: n } });
    if (!empresa || !empresa.activo) {
      throw new BadRequestException('La empresa seleccionada no existe o está desactivada.');
    }
    return empresa;
  }

  private numeroEnRango(valor: any, campo: string, min: number, max: number): number {
    // Number('') da 0 y Number(null) da 0: los rechazamos a mano para no guardar 0,0 por accidente.
    if (valor === null || valor === undefined || valor === '' || !Number.isFinite(Number(valor))) {
      throw new BadRequestException(`${campo} debe ser un número.`);
    }
    const n = Number(valor);
    if (n < min || n > max) {
      throw new BadRequestException(`${campo} debe estar entre ${min} y ${max}.`);
    }
    return n;
  }

  private async resolverTipo(id: any): Promise<TipoEstructura | null> {
    if (id === null) return null; // se permite dejar la estructura sin tipo
    const n = Number(id);
    if (id === '' || !Number.isInteger(n) || n <= 0) {
      throw new BadRequestException('Tipo de estructura inválido.');
    }
    const tipo = await this.tiposRepo.findOne({ where: { id: n } });
    if (!tipo) {
      throw new BadRequestException('El tipo de estructura elegido no existe.');
    }
    return tipo;
  }

  // Solo se copian los campos permitidos: nunca se guarda el body tal cual
  // (evita que alguien envíe id, activo, empresa, etc. y los pise).
  private async armarCampos(dto: any, esCreacion: boolean): Promise<Partial<Estructura>> {
    const campos: Partial<Estructura> = {};

    if (esCreacion || dto?.nombre !== undefined) {
      const nombre = String(dto?.nombre ?? '').trim();
      if (!nombre) throw new BadRequestException('El nombre es obligatorio.');
      if (nombre.length > 150) throw new BadRequestException('El nombre no puede superar los 150 caracteres.');
      campos.nombre = nombre;
    }
    if (esCreacion || dto?.latitud !== undefined) {
      campos.latitud = this.numeroEnRango(dto?.latitud, 'La latitud', -90, 90);
    }
    if (esCreacion || dto?.longitud !== undefined) {
      campos.longitud = this.numeroEnRango(dto?.longitud, 'La longitud', -180, 180);
    }
    if (dto?.estado_riesgo !== undefined) {
      const estado = String(dto.estado_riesgo).trim();
      if (!estado || estado.length > 50) throw new BadRequestException('Estado de riesgo inválido.');
      campos.estado_riesgo = estado;
    }
    if (dto && 'tipo_estructura_id' in dto) {
      campos.tipo_estructura = (await this.resolverTipo(dto.tipo_estructura_id)) as TipoEstructura;
    }
    if (dto && 'empresa_id' in dto) {
      campos.empresa = (await this.resolverEmpresa(dto.empresa_id)) as Empresa;
    }
    // Ficha técnica (todos los campos son opcionales; solo se tocan los que vienen en el body)
    Object.assign(campos, validarFicha(dto));
    return campos;
  }

  // Solo estructuras activas: las dadas de baja (RF06) se conservan en la base
  // para no romper el historial de alertas e inspecciones, pero no se listan.
  // Quien no es del equipo INTERNO ve únicamente las de su propia empresa.
  async findAll(actor: Actor) {
    if (!veTodo(actor) && actor.empresa_id == null) return [];
    const estructuras = await this.repo.find({
      where: veTodo(actor) ? { activo: true } : { activo: true, empresa: { id: actor.empresa_id as number } },
      relations: EstructurasService.CON_TIPO,
      order: { id: 'ASC' },
    });
    return estructuras.map(e => this.aVista(e));
  }

  // Sin filtro de empresa: solo para uso interno de este servicio (rutas de administración).
  private async cargar(id: number): Promise<Estructura> {
    const estructura = await this.repo.findOne({
      where: { id, activo: true },
      relations: EstructurasService.CON_TIPO,
    });
    if (!estructura) {
      throw new NotFoundException('Estructura no encontrada.');
    }
    return estructura;
  }

  async findOne(id: number, actor: Actor) {
    const estructura = await this.cargar(id);
    // 404 (y no 403) para no revelar que existe una estructura de otra empresa.
    if (!veTodo(actor) && (actor.empresa_id == null || estructura.empresa?.id !== actor.empresa_id)) {
      throw new NotFoundException('Estructura no encontrada.');
    }
    return this.aVista(estructura);
  }

  async create(dto: any) {
    const campos = await this.armarCampos(dto, true);
    const guardada = await this.repo.save(this.repo.create(campos));
    return this.aVista(await this.cargar(guardada.id));
  }

  async update(id: number, dto: any) {
    const estructura = await this.cargar(id);
    const campos = await this.armarCampos(dto, false);
    Object.assign(estructura, campos);
    await this.repo.save(estructura);
    return this.aVista(await this.cargar(id));
  }

  // Baja lógica (RF06): la fila NO se borra.
  async remove(id: number): Promise<void> {
    const estructura = await this.cargar(id);
    estructura.activo = false;
    await this.repo.save(estructura);
  }
}
