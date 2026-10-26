import { Module } from '@nestjs/common';
import { ConfiguracionModule } from '../configuracion/configuracion.module';
import { ClimaService } from './clima.service';

@Module({
  imports: [ConfiguracionModule],
  providers: [ClimaService],
  exports: [ClimaService],
})
export class ClimaModule {}