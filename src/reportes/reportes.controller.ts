import { Controller, Get, Param, ParseIntPipe, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ReportesService } from './reportes.service';
import { ActorActual } from '../auth/actor';
import type { Actor } from '../auth/actor';

// RF05: cualquier usuario con sesión (inspector, admin, cliente) puede descargar el reporte,
// pero siempre limitado a lo que le corresponde: el servicio filtra por empresa.
@Controller('reportes')
@UseGuards(AuthGuard('jwt'))
export class ReportesController {
  constructor(private readonly service: ReportesService) {}

  private entregar(res: any, a: { buffer: Buffer; mime: string; nombre: string }) {
    res.set({
      'Content-Disposition': `attachment; filename="${a.nombre}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(a.buffer, { type: a.mime });
  }

  @Get('general')
  async general(@Query('formato') formato: string, @Query('empresa_id') empresaId: string,
                @ActorActual() actor: Actor, @Res({ passthrough: true }) res: any) {
    const f = this.service.validarFormato(formato);
    return this.entregar(res, await this.service.reporteGeneral(f, actor, empresaId));
  }

  @Get('estructuras/:id')
  async estructura(@Param('id', ParseIntPipe) id: number, @Query('formato') formato: string,
                   @ActorActual() actor: Actor, @Res({ passthrough: true }) res: any) {
    const f = this.service.validarFormato(formato);
    return this.entregar(res, await this.service.reporteEstructura(id, f, actor));
  }
}
