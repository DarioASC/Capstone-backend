import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ObservacionesService } from './observaciones.service';
import { ConRol } from '../auth/con-rol.decorator';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';
import { ActorActual } from '../auth/actor';
import type { Actor } from '../auth/actor';

// Observaciones del personal sobre una estructura. Las ven y escriben quienes tienen un rol
// operativo (admin, supervisor, inspector); los clientes externos no tienen rol, así que no pasan.
// Cada uno solo alcanza las estructuras de su empresa (el equipo interno, todas).
const PERSONAL = ['admin', 'supervisor', 'inspector'];

@Controller('estructuras/:id/observaciones')
export class ObservacionesController {
  constructor(private readonly service: ObservacionesService) {}

  @Get()
  @ConRol(...PERSONAL)
  listar(@Param('id', ParseIntPipe) id: number, @Query('limite') limite: string, @ActorActual() actor: Actor) {
    return this.service.listar(id, actor, limite);
  }

  @Post()
  @ConRol(...PERSONAL)
  crear(@Param('id', ParseIntPipe) id: number, @Body() body: any, @ActorActual() actor: Actor) {
    return this.service.crear(id, body?.texto, actor);
  }

  @Delete(':observacionId')
  @HttpCode(204)
  @SoloAdminInterno()
  async eliminar(@Param('id', ParseIntPipe) id: number, @Param('observacionId', ParseIntPipe) observacionId: number) {
    await this.service.eliminar(id, observacionId);
  }
}
