import { SismosModule } from '../sismos/sismos.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Estructura } from '../estructuras/estructura.entity';
import { RiesgosService } from './riesgos.service';
import { RiesgosController } from './riesgos.controller';
import { ClimaModule } from '../clima/clima.module';
import { AlertasModule } from '../alertas/alertas.module';

@Module({
  imports: [TypeOrmModule.forFeature([Estructura]), ClimaModule, AlertasModule, SismosModule],
  controllers: [RiesgosController],
  providers: [RiesgosService],
})
export class RiesgosModule {}
