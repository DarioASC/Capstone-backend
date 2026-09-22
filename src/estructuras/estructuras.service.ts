import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Estructura } from './estructura.entity';

@Injectable()
export class EstructurasService {
  constructor(
    @InjectRepository(Estructura)
    private repo: Repository<Estructura>,
  ) {}

  findAll(): Promise<Estructura[]> {
    return this.repo.find();
  }

  findOne(id: number): Promise<Estructura | null> {
    return this.repo.findOneBy({ id });
  }

  create(data: Partial<Estructura>): Promise<Estructura> {
    const nueva = this.repo.create(data);
    return this.repo.save(nueva);
  }

  async update(id: number, data: Partial<Estructura>): Promise<Estructura | null> {
    await this.repo.update(id, data);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    await this.repo.delete(id);
  }
}