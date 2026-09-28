import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TiposEstructuraService } from './tipos-estructura.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

@Controller('tipos-estructura')
export class TiposEstructuraController {
  constructor(private readonly service: TiposEstructuraService) {}

  // Cualquier usuario con sesión puede ver los tipos (los necesita para registrar estructuras).
  @Get()
  @UseGuards(AuthGuard('jwt'))
  findAll() {
    return this.service.findAll();
  }

  // Solo un admin interno puede agregar tipos nuevos.
  @Post()
  @SoloAdminInterno()
  create(@Body() body: any) {
    return this.service.create(body);
  }
}