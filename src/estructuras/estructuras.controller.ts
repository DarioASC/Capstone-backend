import { Controller, Get, Post, Put, Delete, Body, Param, ParseIntPipe } from '@nestjs/common';
import { EstructurasService } from './estructuras.service';
import { Estructura } from './estructura.entity';

@Controller('estructuras')
export class EstructurasController {
  constructor(private readonly service: EstructurasService) {}

  @Get()
  findAll(): Promise<Estructura[]> {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<Estructura | null> {
    return this.service.findOne(id);
  }

  @Post()
  create(@Body() data: Partial<Estructura>): Promise<Estructura> {
    return this.service.create(data);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() data: Partial<Estructura>,
  ): Promise<Estructura | null> {
    return this.service.update(id, data);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(id);
  }
}