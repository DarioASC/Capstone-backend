import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Estructura } from '../estructuras/estructura.entity';
import { Alerta } from '../alertas/alerta.entity';
import { Inspeccion } from '../inspecciones/inspeccion.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';

@Module({
  imports: [TypeOrmModule.forFeature([Estructura, Alerta, Inspeccion, Usuario]), AlmacenamientoModule],
  controllers: [ReportesController],
  providers: [ReportesService],
})
export class ReportesModule {}
