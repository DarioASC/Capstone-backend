import { Controller, Get, Query } from '@nestjs/common';
import { AlertasService } from './alertas.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// RF01: "mostrarlas en el panel del Administrador" -> solo el Administrador las lista.
@Controller('alertas')
@SoloAdminInterno()
export class AlertasController {
  constructor(private readonly service: AlertasService) {}

  @Get()
  listar(@Query() query: any) {
    return this.service.listar(query);
  }
}