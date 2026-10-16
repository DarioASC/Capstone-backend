import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ServiceBusClient, ServiceBusReceiver, ServiceBusSender } from '@azure/service-bus';
import { Broker, EstadoCola, ManejadorMensaje, MAX_ENTREGAS } from './broker';

// Azure Service Bus (protocolo AMQP, ERS 3.1.4). Los mensajes quedan guardados en Azure:
// si el backend o la IA se caen, siguen en la cola y se procesan al volver (ERS 3.3.3).
//
// Las colas hay que crearlas en Azure con los nombres de COLAS (ver .env.example).
export class ServiceBusBroker extends Broker {
  readonly modo = 'azure-service-bus' as const;
  private readonly logger = new Logger('ServiceBusBroker');
  private readonly cliente: ServiceBusClient;
  private readonly emisores = new Map<string, ServiceBusSender>();
  private readonly receptores: ServiceBusReceiver[] = [];
  private readonly colasUsadas = new Set<string>();

  constructor(cadenaConexion: string, cliente?: ServiceBusClient) {
    super();
    this.cliente = cliente ?? new ServiceBusClient(cadenaConexion);
  }

  private emisor(cola: string): ServiceBusSender {
    let e = this.emisores.get(cola);
    if (!e) { e = this.cliente.createSender(cola); this.emisores.set(cola, e); }
    return e;
  }

  async publicar<T extends object>(cola: string, cuerpo: T, opciones?: { retrasoMs?: number }): Promise<void> {
    this.colasUsadas.add(cola);
    const mensaje = { body: cuerpo, messageId: randomUUID(), contentType: 'application/json' };
    const retraso = opciones?.retrasoMs ?? 0;
    const emisor = this.emisor(cola);
    if (retraso > 0) {
      try {
        // Los mensajes programados exigen el nivel Standard de Service Bus.
        await emisor.scheduleMessages(mensaje, new Date(Date.now() + retraso));
        return;
      } catch (error: any) {
        // En el nivel Basic no existen: se emula esperando aquí y publicando después.
        // (Si el backend se reinicia en medio de la espera, ese reintento se pierde.)
        this.logger.warn(`No se pudo programar el mensaje en "${cola}" (${error?.message}); se reintenta con espera local.`);
        const t = setTimeout(() => { emisor.sendMessages(mensaje).catch(e => this.logger.error(`Reintento diferido falló: ${e?.message}`)); }, retraso);
        t.unref?.();
        return;
      }
    }
    await emisor.sendMessages(mensaje);
  }

  async suscribir<T extends object>(cola: string, manejador: ManejadorMensaje<T>): Promise<void> {
    this.colasUsadas.add(cola);
    const receptor = this.cliente.createReceiver(cola); // modo "peek-lock": el mensaje no se pierde hasta completarlo
    this.receptores.push(receptor);
    receptor.subscribe(
      {
        processMessage: async (m) => {
          try {
            await manejador(m.body as T);
            await receptor.completeMessage(m);
          } catch (error: any) {
            if ((m.deliveryCount ?? 1) >= MAX_ENTREGAS) {
              // Demasiados intentos: se aparta a la cola de mensajes muertos para revisarlo a mano.
              await receptor.deadLetterMessage(m, { deadLetterReason: 'ReintentosAgotados', deadLetterErrorDescription: String(error?.message ?? error).slice(0, 500) });
              this.logger.error(`[${cola}] mensaje ${m.messageId} a la cola de muertos: ${error?.message}`);
            } else {
              await receptor.abandonMessage(m); // vuelve a la cola y Azure lo reentrega
              this.logger.warn(`[${cola}] mensaje ${m.messageId} falló (entrega ${m.deliveryCount}/${MAX_ENTREGAS}): ${error?.message}`);
            }
          }
        },
        processError: async (args) => {
          this.logger.error(`[${cola}] error del receptor (${args.errorSource}): ${args.error?.message}`);
        },
      },
      { autoCompleteMessages: false, maxConcurrentCalls: 2 },
    );
  }

  async estado(): Promise<EstadoCola[]> {
    // El conteo de mensajes se ve en el portal de Azure; aquí solo se informa qué colas se usan.
    return [...this.colasUsadas].map(cola => ({ cola }));
  }

  async cerrar() {
    for (const r of this.receptores) await r.close().catch(() => {});
    for (const e of this.emisores.values()) await e.close().catch(() => {});
    await this.cliente.close().catch(() => {});
  }
}
