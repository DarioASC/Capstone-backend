import { Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Umbral } from './umbral.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';

const VIENTO_MAX_RAZONABLE = 400; // km/h: por encima de esto es casi seguro un error de tipeo
const LLUVIA_MAX_RAZONABLE = 1000; // mm acumulados

@Injectable()
export class UmbralesService {
  constructor(
    @InjectRepository(Umbral)
    private repo: Repository<Umbral>,
    @InjectRepository(TipoEstructura)
    private tiposRepo: Repository<TipoEstructura>,
  ) {}

  private aVista(u: Umbral) {
    return {
      id: u.id,
      tipo_estructura: { id: u.tipo_estructura.id, nombre: u.tipo_estructura.nombre },
      viento_max_kmh: u.viento_max_kmh,
      lluvia_max_mm: u.lluvia_max_mm,
    };
  }

  private enteroPositivo(valor: any, nombre: string, max: number): number {
    const n = Number(valor);
    if (!Number.isInteger(n) || n <= 0) {
      throw new BadRequestException(`${nombre} debe ser un número entero mayor a 0.`);
    }
    if (n > max) {
      throw new BadRequestException(`${nombre} parece demasiado alto (máximo razonable: ${max}). Revisa el valor.`);
    }
    return n;
  }

  private async resolverTipo(id: any): Promise<TipoEstructura> {
    const n = Number(id);
    if (id === undefined || id === '' || !Number.isInteger(n) || n <= 0) {
      throw new BadRequestException('Debes indicar el tipo de estructura.');
    }
    const tipo = await this.tiposRepo.findOne({ where: { id: n } });
    if (!tipo) {
      throw new BadRequestException('El tipo de estructura elegido no existe.');
    }
    return tipo;
  }

  async findAll() {
    const umbrales = await this.repo.find({ relations: { tipo_estructura: true }, order: { id: 'ASC' } });
    return umbrales.map(u => this.aVista(u));
  }

  async findOne(id: number) {
    const umbral = await this.repo.findOne({ where: { id }, relations: { tipo_estructura: true } });
    if (!umbral) {
      throw new NotFoundException('Umbral no encontrado.');
    }
    return this.aVista(umbral);
  }

  // Un tipo de estructura tiene UN solo umbral configurado a la vez (tiene más
  // sentido para RF09 que permitir varios sueltos para el mismo tipo, que
  // dejaría ambiguo cuál aplica). Para cambiar los valores se usa update().
  async create(dto: any) {
    // Se valida el CONTENIDO antes que la duplicidad: así un dato inválido
    // siempre da 400 (corrígelo tú), y el 409 queda solo para el caso real
    // de "esto ya existe, edítalo" con datos por lo demás correctos.
    const tipo = await this.resolverTipo(dto?.tipo_estructura_id);
    const vientoMaxKmh = this.enteroPositivo(dto?.viento_max_kmh, 'El viento máximo', VIENTO_MAX_RAZONABLE);
    const lluviaMaxMm = this.enteroPositivo(dto?.lluvia_max_mm, 'La lluvia máxima', LLUVIA_MAX_RAZONABLE);

    const existente = await this.repo.findOne({ where: { tipo_estructura: { id: tipo.id } } });
    if (existente) {
      throw new ConflictException(
        `El tipo "${tipo.nombre}" ya tiene un umbral configurado (id ${existente.id}). Edítalo en vez de crear uno nuevo.`
      );
    }
    const umbral = this.repo.create({ tipo_estructura: tipo, viento_max_kmh: vientoMaxKmh, lluvia_max_mm: lluviaMaxMm });
    const guardado = await this.repo.save(umbral);
    return this.findOne(guardado.id);
  }

  async update(id: number, dto: any) {
    const umbral = await this.repo.findOne({ where: { id }, relations: { tipo_estructura: true } });
    if (!umbral) {
      throw new NotFoundException('Umbral no encontrado.');
    }
    if (dto?.viento_max_kmh !== undefined) {
      umbral.viento_max_kmh = this.enteroPositivo(dto.viento_max_kmh, 'El viento máximo', VIENTO_MAX_RAZONABLE);
    }
    if (dto?.lluvia_max_mm !== undefined) {
      umbral.lluvia_max_mm = this.enteroPositivo(dto.lluvia_max_mm, 'La lluvia máxima', LLUVIA_MAX_RAZONABLE);
    }
    await this.repo.save(umbral);
    return this.findOne(id);
  }

  async remove(id: number) {
    const umbral = await this.repo.findOne({ where: { id } });
    if (!umbral) {
      throw new NotFoundException('Umbral no encontrado.');
    }
    await this.repo.remove(umbral);
  }
}