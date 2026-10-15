import { Controller, Get, Post, Put, Delete, Body, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EstructurasService } from './estructuras.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';
import { ActorActual } from '../auth/actor';
import type { Actor } from '../auth/actor';

// Lectura: cualquier usuario con sesión, pero cada uno ve SOLO lo de su empresa
// (el equipo interno ve todo). Escritura (crear, editar, dar de baja): solo el
// administrador interno; un cliente es siempre de solo lectura (ERS 2.3).
@Controller('estructuras')
@UseGuards(AuthGuard('jwt'))
export class EstructurasController {
  constructor(private readonly service: EstructurasService) {}

  @Get()
  findAll(@ActorActual() actor: Actor) {
    return this.service.findAll(actor);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number, @ActorActual() actor: Actor) {
    return this.service.findOne(id, actor);
  }

  @Post()
  @SoloAdminInterno()
  create(@Body() data: any) {
    return this.service.create(data);
  }

  @Put(':id')
  @SoloAdminInterno()
  update(@Param('id', ParseIntPipe) id: number, @Body() data: any) {
    return this.service.update(id, data);
  }

  @Delete(':id')
  @SoloAdminInterno()
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(id);
  }
}
