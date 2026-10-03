import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Umbral } from './umbral.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { UmbralesService } from './umbrales.service';
import { UmbralesController } from './umbrales.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Umbral, TipoEstructura])],
  controllers: [UmbralesController],
  providers: [UmbralesService],
  exports: [UmbralesService],
})
export class UmbralesModule {}