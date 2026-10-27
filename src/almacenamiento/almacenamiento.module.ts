import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoService } from './almacenamiento.service';
import { Foto } from './foto.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Foto])],
  providers: [AlmacenamientoService],
  exports: [AlmacenamientoService],
})
export class AlmacenamientoModule {}
