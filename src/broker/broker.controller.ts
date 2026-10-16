import { Controller, Get } from '@nestjs/common';
import { Broker } from './broker';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

// Para que el administrador (y la demo) vea que el broker está activo y cómo van las colas.
@Controller('broker')
@SoloAdminInterno()
export class BrokerController {
  constructor(private readonly broker: Broker) {}

  @Get('estado')
  async estado() {
    return { modo: this.broker.modo, colas: await this.broker.estado() };
  }
}
