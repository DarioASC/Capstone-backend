import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Inspeccion } from './inspeccion.entity';
import { Estructura } from '../estructuras/estructura.entity';
import { Diagnostico } from '../diagnosticos/diagnostico.entity';
import { InspeccionesService } from './inspecciones.service';
import { InspeccionesController } from './inspecciones.controller';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { GeminiModule } from '../gemini/gemini.module';

@Module({
  // Estructura: para validar que la estructura inspeccionada exista y esté activa.
  imports: [TypeOrmModule.forFeature([Inspeccion, Estructura, Diagnostico]), AlmacenamientoModule, GeminiModule],
  controllers: [InspeccionesController],
  providers: [InspeccionesService],
  exports: [InspeccionesService],
})
export class InspeccionesModule {}