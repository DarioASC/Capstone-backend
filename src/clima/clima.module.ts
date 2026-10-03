import { Module } from '@nestjs/common';
import { ClimaService } from './clima.service';

@Module({
  providers: [ClimaService],
  exports: [ClimaService],
})
export class ClimaModule {}