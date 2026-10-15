import {
  Controller, Get, Post, Param, ParseIntPipe, Query, Req, Res, Body,
  UseInterceptors, UploadedFile, StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InspeccionesService, ArchivoSubido } from './inspecciones.service';
import { ConRol } from '../auth/con-rol.decorator';
import { AuthGuard } from '@nestjs/passport';
import { UseGuards } from '@nestjs/common';
import { ActorActual } from '../auth/actor';
import type { Actor } from '../auth/actor';

// Quién puede qué:
//  - VER (historial, detalle, foto): cualquier usuario con sesión, incluidos los clientes
//    externos sin rol (solo lectura). El servicio filtra por empresa: cada uno ve únicamente
//    lo suyo y el equipo interno ve todo.
//  - CREAR / reintentar: solo roles operativos.
const PUEDEN_CREAR = ['inspector', 'admin'];

const TAMANO_MAXIMO_FOTO = 10 * 1024 * 1024; // 10 MB

@Controller('inspecciones')
export class InspeccionesController {
  constructor(private readonly service: InspeccionesService) {}

  // Historial con filtros (RF10): ?desde=&hasta=&estructura_id=&usuario_id=&nivel_dano=&estado=&pagina=&limite=
  @Get()
  @UseGuards(AuthGuard('jwt'))
  listar(@Query() query: any, @ActorActual() actor: Actor) {
    return this.service.listar(query, actor);
  }

  // OJO: debe ir antes de ':id', si no Express intentaría leer "inspectores" como un número.
  @Get('inspectores')
  @UseGuards(AuthGuard('jwt'))
  inspectores(@ActorActual() actor: Actor) {
    return this.service.inspectores(actor);
  }

  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  findOne(@Param('id', ParseIntPipe) id: number, @ActorActual() actor: Actor) {
    return this.service.findOne(id, actor);
  }

  // La foto se sirve por aquí (y no como archivo público) para exigir sesión y rol:
  // una etiqueta <img> no puede enviar el token, por eso el frontend la pide como blob.
  @Get(':id/imagen')
  @UseGuards(AuthGuard('jwt'))
  async imagen(@Param('id', ParseIntPipe) id: number, @ActorActual() actor: Actor, @Res({ passthrough: true }) res: any) {
    const { stream, mime } = await this.service.abrirImagen(id, actor);
    res.set({
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(stream, { type: mime, disposition: 'inline' });
  }

  // Vuelve a pedir el análisis de IA de una inspección en estado ERROR.
  @Post(':id/reintentar')
  @ConRol(...PUEDEN_CREAR)
  reintentar(@Param('id', ParseIntPipe) id: number, @ActorActual() actor: Actor) {
    return this.service.reintentar(id, actor);
  }

  // Crea la inspección y guarda la foto (RF03). Formulario multipart: campos "estructura_id" y "foto".
  // Los guards corren ANTES de leer el archivo, así que sin permiso ni siquiera se procesa la subida.
  @Post()
  @ConRol(...PUEDEN_CREAR)
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: TAMANO_MAXIMO_FOTO, files: 1 } }))
  crear(
    @UploadedFile() foto: ArchivoSubido | undefined,
    @Body('estructura_id') estructuraId: string,
    @ActorActual() actor: Actor,
  ) {
    return this.service.crear(actor, estructuraId, foto);
  }
}
