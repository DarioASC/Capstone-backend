import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Alerta } from './alerta.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { AlertasService } from './alertas.service';
import { AlertasController } from './alertas.controller';
import { CorreoModule } from '../correo/correo.module';

@Module({
  imports: [TypeOrmModule.forFeature([Alerta, Usuario]), CorreoModule],
  controllers: [AlertasController],
  providers: [AlertasService],
  exports: [AlertasService],
})
export class AlertasModule {}