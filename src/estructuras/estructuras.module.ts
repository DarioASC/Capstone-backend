import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Estructura } from './estructura.entity';
import { FichaTecnicaEstructura } from './ficha-tecnica.entity';
import { UmbralEstructura } from './umbral-estructura.entity';
import { Empresa } from '../empresas/empresa.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { EstructurasService } from './estructuras.service';
import { EstructurasController } from './estructuras.controller';
import { ObservacionEstructura } from './observacion.entity';
import { ObservacionesService } from './observaciones.service';
import { ObservacionesController } from './observaciones.controller';
import { ClimaModule } from '../clima/clima.module';
import { GeminiModule } from '../gemini/gemini.module';
import { UmbralEstructuraService } from './umbral-estructura.service';
import { UmbralEstructuraController } from './umbral-estructura.controller';

@Module({
  // TipoEstructura se necesita para validar que el tipo elegido exista.
  imports: [TypeOrmModule.forFeature([Empresa, Estructura, TipoEstructura, ObservacionEstructura, FichaTecnicaEstructura, UmbralEstructura]), GeminiModule, ClimaModule],
  controllers: [EstructurasController, ObservacionesController, UmbralEstructuraController],
  providers: [EstructurasService, ObservacionesService, UmbralEstructuraService],
  exports: [EstructurasService],
})
export class EstructurasModule {}