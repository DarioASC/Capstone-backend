import { Module } from '@nestjs/common';
import { ConfiguracionModule } from '../configuracion/configuracion.module';
import { SismosService } from './sismos.service';

@Module({ imports: [ConfiguracionModule], providers: [SismosService], exports: [SismosService] })
export class SismosModule {}
