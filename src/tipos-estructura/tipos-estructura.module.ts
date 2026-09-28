import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TipoEstructura } from './tipo-estructura.entity';
import { TiposEstructuraService } from './tipos-estructura.service';
import { TiposEstructuraController } from './tipos-estructura.controller';

@Module({
  imports: [TypeOrmModule.forFeature([TipoEstructura])],
  controllers: [TiposEstructuraController],
  providers: [TiposEstructuraService],
  exports: [TiposEstructuraService],
})
export class TiposEstructuraModule {}