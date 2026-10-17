import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  // Sondeo de salud para el API Gateway / contenedor (público, sin datos sensibles).
  @Get('salud')
  salud() {
    return { estado: 'ok', hora: new Date().toISOString() };
  }
}
