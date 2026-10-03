import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Estructura } from '../estructuras/estructura.entity';
import { Umbral } from '../umbrales/umbral.entity';
import { Alerta } from '../alertas/alerta.entity';
import { RiesgosService } from './riesgos.service';
import { RiesgosController } from './riesgos.controller';
import { ClimaModule } from '../clima/clima.module';

@Module({
  imports: [TypeOrmModule.forFeature([Estructura, Umbral, Alerta]), ClimaModule],
  controllers: [RiesgosController],
  providers: [RiesgosService],
})
export class RiesgosModule {}