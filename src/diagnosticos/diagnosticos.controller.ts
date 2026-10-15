import { Controller, Get, Put, Param, ParseIntPipe, Body, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ActorActual } from '../auth/actor';
import type { Actor } from '../auth/actor';
import { DiagnosticosService } from './diagnosticos.service';
import { ConRol } from '../auth/con-rol.decorator';

// Ver el detalle: cualquier usuario con sesión, filtrado por empresa (como el historial, RF10).
// Solo Supervisor y Admin pueden validarlo (RF11):
// el Inspector que tomó la foto no debería poder autovalidarse su propio trabajo.
const PUEDEN_VALIDAR = ['supervisor', 'admin'];

@Controller('diagnosticos')
export class DiagnosticosController {
  constructor(private readonly service: DiagnosticosService) {}

  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  findOne(@Param('id', ParseIntPipe) id: number, @ActorActual() actor: Actor) {
    return this.service.findOne(id, actor);
  }

  @Put(':id')
  @ConRol(...PUEDEN_VALIDAR)
  validar(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: any) {
    return this.service.validar(id, body, req.user.userId);
  }
}