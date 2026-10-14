import {
  Controller, Get, Post, Param, ParseIntPipe, Query, Req, Res, Body,
  UseInterceptors, UploadedFile, StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InspeccionesService, ArchivoSubido } from './inspecciones.service';
import { ConRol } from '../auth/con-rol.decorator';

// Quién puede qué (los clientes externos no tienen rol, así que por ahora quedan fuera:
// todavía no existe el filtrado por empresa que evitaría mostrarles fotos de otros clientes).
const PUEDEN_VER = ['inspector', 'supervisor', 'admin'];
const PUEDEN_CREAR = ['inspector', 'admin'];

const TAMANO_MAXIMO_FOTO = 10 * 1024 * 1024; // 10 MB

@Controller('inspecciones')
export class InspeccionesController {
  constructor(private readonly service: InspeccionesService) {}

  // Historial con filtros (RF10): ?desde=&hasta=&estructura_id=&usuario_id=&nivel_dano=&estado=&pagina=&limite=
  @Get()
  @ConRol(...PUEDEN_VER)
  listar(@Query() query: any) {
    return this.service.listar(query);
  }

  // OJO: debe ir antes de ':id', si no Express intentaría leer "inspectores" como un número.
  @Get('inspectores')
  @ConRol(...PUEDEN_VER)
  inspectores() {
    return this.service.inspectores();
  }

  @Get(':id')
  @ConRol(...PUEDEN_VER)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  // La foto se sirve por aquí (y no como archivo público) para exigir sesión y rol:
  // una etiqueta <img> no puede enviar el token, por eso el frontend la pide como blob.
  @Get(':id/imagen')
  @ConRol(...PUEDEN_VER)
  async imagen(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: any) {
    const { stream, mime } = await this.service.abrirImagen(id);
    res.set({
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(stream, { type: mime, disposition: 'inline' });
  }

  // Vuelve a pedir el análisis de IA de una inspección en estado ERROR.
  @Post(':id/reintentar')
  @ConRol(...PUEDEN_CREAR)
  reintentar(@Param('id', ParseIntPipe) id: number) {
    return this.service.reintentar(id);
  }

  // Crea la inspección y guarda la foto (RF03). Formulario multipart: campos "estructura_id" y "foto".
  // Los guards corren ANTES de leer el archivo, así que sin permiso ni siquiera se procesa la subida.
  @Post()
  @ConRol(...PUEDEN_CREAR)
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: TAMANO_MAXIMO_FOTO, files: 1 } }))
  crear(
    @UploadedFile() foto: ArchivoSubido | undefined,
    @Body('estructura_id') estructuraId: string,
    @Req() req: any,
  ) {
    return this.service.crear(req.user.userId, estructuraId, foto);
  }
}
