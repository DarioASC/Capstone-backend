import { Module } from '@nestjs/common';
import { SismosService } from './sismos.service';

@Module({ providers: [SismosService], exports: [SismosService] })
export class SismosModule {}
