import { Controller, Get, Put, Param, ParseIntPipe, Body, Req } from '@nestjs/common';
import { DiagnosticosService } from './diagnosticos.service';
import { ConRol } from '../auth/con-rol.decorator';

// Los mismos roles que ya pueden ver el historial de inspecciones (RF10) pueden ver
// el detalle de un diagnóstico. Solo Supervisor y Admin pueden validarlo (RF11):
// el Inspector que tomó la foto no debería poder autovalidarse su propio trabajo.
const PUEDEN_VER = ['inspector', 'supervisor', 'admin'];
const PUEDEN_VALIDAR = ['supervisor', 'admin'];

@Controller('diagnosticos')
export class DiagnosticosController {
  constructor(private readonly service: DiagnosticosService) {}

  @Get(':id')
  @ConRol(...PUEDEN_VER)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Put(':id')
  @ConRol(...PUEDEN_VALIDAR)
  validar(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: any) {
    return this.service.validar(id, body, req.user.userId);
  }
}