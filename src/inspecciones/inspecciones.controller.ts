import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InspeccionesService } from './inspecciones.service';

// Todas las rutas exigen token JWT válido. La creación de inspecciones (subida
// de fotos, RF03) y los filtros del historial (RF10) se agregan en el paso siguiente.
@Controller('inspecciones')
@UseGuards(AuthGuard('jwt'))
export class InspeccionesController {
  constructor(private readonly service: InspeccionesService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }
}