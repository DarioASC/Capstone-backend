import { Global, Logger, Module, OnModuleDestroy, Inject } from '@nestjs/common';
import { Broker } from './broker';
import { MemoryBroker } from './memory-broker';
import { ServiceBusBroker } from './servicebus-broker';
import { BrokerController } from './broker.controller';

// Global: cualquier módulo puede inyectar `Broker` sin importar nada.
@Global()
@Module({
  controllers: [BrokerController],
  providers: [
    {
      provide: Broker,
      useFactory: (): Broker => {
        const logger = new Logger('BrokerModule');
        const conexion = process.env.AZURE_SERVICEBUS_CONNECTION_STRING;
        if (conexion) {
          logger.log('Broker de eventos: Azure Service Bus (AMQP).');
          return new ServiceBusBroker(conexion);
        }
        logger.warn('Broker de eventos: cola EN MEMORIA (falta AZURE_SERVICEBUS_CONNECTION_STRING). Sirve para desarrollo: los mensajes no sobreviven a un reinicio.');
        return new MemoryBroker();
      },
    },
  ],
  exports: [Broker],
})
export class BrokerModule implements OnModuleDestroy {
  constructor(@Inject(Broker) private broker: Broker) {}
  async onModuleDestroy() { await this.broker.cerrar(); }
}
