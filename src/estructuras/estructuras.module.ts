import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Estructura } from './estructura.entity';
import { Empresa } from '../empresas/empresa.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { EstructurasService } from './estructuras.service';
import { EstructurasController } from './estructuras.controller';

@Module({
  // TipoEstructura se necesita para validar que el tipo elegido exista.
  imports: [TypeOrmModule.forFeature([Empresa, Estructura, TipoEstructura])],
  controllers: [EstructurasController],
  providers: [EstructurasService],
  exports: [EstructurasService],
})
export class EstructurasModule {}