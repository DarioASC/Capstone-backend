import { Controller, Get, Post, Put, Delete, Param, Body, ParseIntPipe } from '@nestjs/common';
import { EmpresasService } from './empresas.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// Gestión de empresas clientes: solo admin de tipo INTERNO.
@Controller('empresas')
@SoloAdminInterno()
export class EmpresasController {
  constructor(private readonly empresasService: EmpresasService) {}

  @Get()
  listar() { return this.empresasService.listar(); }

  // Debe ir antes de ':id' para que "activas" no se interprete como un id.
  @Get('activas')
  listarActivas() { return this.empresasService.listarActivas(); }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) { return this.empresasService.findOne(id); }

  @Post()
  crear(@Body() body: any) { return this.empresasService.crear(body); }

  @Put(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.empresasService.actualizar(id, body);
  }

  @Delete(':id')
  desactivar(@Param('id', ParseIntPipe) id: number) { return this.empresasService.desactivar(id); }
}
