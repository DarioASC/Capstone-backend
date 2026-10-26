import { Controller, Get, Put, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfiguracionService } from './configuracion.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// Solo el administrador interno. Las claves nunca se devuelven completas (siempre enmascaradas).
@Controller('configuracion')
@UseGuards(AuthGuard('jwt'))
@SoloAdminInterno()
export class ConfiguracionController {
  constructor(private readonly service: ConfiguracionService) {}

  @Get()
  listar() { return this.service.listar(); }

  @Put()
  actualizar(@Body() cambios: any) { return this.service.actualizar(cambios); }

  @Post('probar-gemini')
  probarGemini(@Body() dto: any) { return this.service.probarGemini(dto?.api_key); }
}
