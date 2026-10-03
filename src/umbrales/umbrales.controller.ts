import { Controller, Get, Post, Put, Delete, Body, Param, ParseIntPipe } from '@nestjs/common';
import { UmbralesService } from './umbrales.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// RF09: solo un Administrador (interno) define y modifica los umbrales de riesgo.
@Controller('umbrales')
@SoloAdminInterno()
export class UmbralesController {
  constructor(private readonly service: UmbralesService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.service.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}