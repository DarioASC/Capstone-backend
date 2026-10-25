import { Controller, Get, Put, Delete, Post, Body, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UmbralEstructuraService } from './umbral-estructura.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// Umbral específico por estructura. Solo el administrador interno lo gestiona.
@Controller('estructuras/:id/umbral')
@UseGuards(AuthGuard('jwt'))
@SoloAdminInterno()
export class UmbralEstructuraController {
  constructor(private readonly service: UmbralEstructuraService) {}

  @Get('clima')
  clima(@Param('id', ParseIntPipe) id: number) {
    return this.service.climaActual(id);
  }

  @Put()
  fijar(@Param('id', ParseIntPipe) id: number, @Body() dto: any) {
    return this.service.fijar(id, dto);
  }

  @Delete()
  quitar(@Param('id', ParseIntPipe) id: number) {
    return this.service.quitar(id);
  }

  @Post('sugerir')
  sugerir(@Param('id', ParseIntPipe) id: number) {
    return this.service.sugerir(id);
  }
}
