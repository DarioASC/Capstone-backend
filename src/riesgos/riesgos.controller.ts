import { Controller, Post } from '@nestjs/common';
import { RiesgosService } from './riesgos.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// Disparo manual para pruebas/demo: no hay que esperar al ciclo automático
// (cada RIESGOS_INTERVALO_MINUTOS) para ver el efecto de RF01/RF02 en vivo.
@Controller('riesgos')
@SoloAdminInterno()
export class RiesgosController {
  constructor(private readonly service: RiesgosService) {}

  @Post('evaluar')
  evaluar() {
    return this.service.evaluarTodas();
  }
}