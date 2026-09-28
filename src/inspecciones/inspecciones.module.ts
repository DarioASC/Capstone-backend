import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Inspeccion } from './inspeccion.entity';
import { InspeccionesService } from './inspecciones.service';
import { InspeccionesController } from './inspecciones.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Inspeccion])],
  controllers: [InspeccionesController],
  providers: [InspeccionesService],
  exports: [InspeccionesService],
})
export class InspeccionesModule {}