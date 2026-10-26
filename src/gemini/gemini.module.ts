import { Module } from '@nestjs/common';
import { ConfiguracionModule } from '../configuracion/configuracion.module';
import { GeminiService } from './gemini.service';

@Module({
  imports: [ConfiguracionModule],
  providers: [GeminiService],
  exports: [GeminiService],
})
export class GeminiModule {}