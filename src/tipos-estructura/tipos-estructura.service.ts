import { Injectable, OnModuleInit, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TipoEstructura } from './tipo-estructura.entity';

// Tipos con los que arranca el sistema (el ERS menciona torres, puentes y antenas;
// el resto son los ejemplos que ya usaba la entidad). Se cargan solo si la tabla está vacía.
const TIPOS_INICIALES = ['Silo', 'Bodega', 'Invernadero', 'Torre', 'Puente', 'Antena'];

@Injectable()
export class TiposEstructuraService implements OnModuleInit {
  constructor(
    @InjectRepository(TipoEstructura)
    private repo: Repository<TipoEstructura>,
  ) {}

  async onModuleInit() {
    if ((await this.repo.count()) === 0) {
      await this.repo.save(TIPOS_INICIALES.map(nombre => this.repo.create({ nombre })));
    }
  }

  findAll(): Promise<TipoEstructura[]> {
    return this.repo.find({ order: { nombre: 'ASC' } });
  }

  async create(dto: any): Promise<TipoEstructura> {
    const nombre = String(dto?.nombre ?? '').trim();
    if (!nombre) {
      throw new BadRequestException('El nombre del tipo es obligatorio.');
    }
    if (nombre.length > 100) {
      throw new BadRequestException('El nombre del tipo no puede superar los 100 caracteres.');
    }
    // La búsqueda no distingue mayúsculas (colación por defecto de MySQL): "silo" == "Silo".
    if (await this.repo.findOne({ where: { nombre } })) {
      throw new ConflictException('Ya existe un tipo de estructura con ese nombre.');
    }
    return this.repo.save(this.repo.create({ nombre }));
  }
}