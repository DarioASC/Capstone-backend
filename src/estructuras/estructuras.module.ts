import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Estructura } from './estructura.entity';
import { EstructurasService } from './estructuras.service';
import { EstructurasController } from './estructuras.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Estructura])],
  controllers: [EstructurasController],
  providers: [EstructurasService],
  exports: [EstructurasService],
})
export class EstructurasModule {}