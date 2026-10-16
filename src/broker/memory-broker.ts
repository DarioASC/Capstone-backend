import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Broker, EstadoCola, ManejadorMensaje, MAX_ENTREGAS } from './broker';

interface Mensaje { id: string; cuerpo: any; entregas: number; disponibleEn: number }
interface Cola {
  pendientes: Mensaje[];
  muertos: Mensaje[];
  manejador?: ManejadorMensaje<any>;
  enProceso: number;
  completados: number;
}

const CONCURRENCIA = 2;
// Espera antes de reentregar un mensaje que falló (se duplica en cada intento).
const esperaBaseMs = () => Number(process.env.BROKER_REINTENTO_MS) || 1000;

// Cola en memoria: sirve para desarrollar y para correr sin Azure. Mismo comportamiento
// que el broker real (reintentos, mensajes muertos, mensajes con retraso), pero NO
// sobrevive a un reinicio del backend: por eso, en este modo, el servicio de
// inspecciones vuelve a encolar al arrancar las que quedaron sin analizar.
export class MemoryBroker extends Broker {
  readonly modo = 'memoria' as const;
  private readonly logger = new Logger('MemoryBroker');
  private readonly colas = new Map<string, Cola>();
  private temporizadores = new Set<NodeJS.Timeout>();

  private cola(nombre: string): Cola {
    let c = this.colas.get(nombre);
    if (!c) { c = { pendientes: [], muertos: [], enProceso: 0, completados: 0 }; this.colas.set(nombre, c); }
    return c;
  }

  async publicar<T extends object>(nombre: string, cuerpo: T, opciones?: { retrasoMs?: number }): Promise<void> {
    const retraso = Math.max(0, opciones?.retrasoMs ?? 0);
    this.cola(nombre).pendientes.push({ id: randomUUID(), cuerpo, entregas: 0, disponibleEn: Date.now() + retraso });
    this.agendarBombeo(nombre, retraso);
  }

  async suscribir<T extends object>(nombre: string, manejador: ManejadorMensaje<T>): Promise<void> {
    this.cola(nombre).manejador = manejador;
    this.bombear(nombre); // procesa lo que se hubiera publicado antes de suscribirse
  }

  private agendarBombeo(nombre: string, retraso: number) {
    if (retraso <= 0) { setImmediate(() => this.bombear(nombre)); return; }
    const t = setTimeout(() => { this.temporizadores.delete(t); this.bombear(nombre); }, retraso);
    t.unref?.();
    this.temporizadores.add(t);
  }

  private bombear(nombre: string) {
    const c = this.cola(nombre);
    if (!c.manejador) return;
    while (c.enProceso < CONCURRENCIA) {
      const ahora = Date.now();
      const i = c.pendientes.findIndex(m => m.disponibleEn <= ahora);
      if (i === -1) {
        // Si quedan mensajes con retraso, se vuelve a mirar cuando venza el más próximo
        // (el temporizador puede dispararse unos milisegundos antes de tiempo).
        if (c.pendientes.length) this.agendarBombeo(nombre, Math.max(1, Math.min(...c.pendientes.map(m => m.disponibleEn)) - ahora));
        return;
      }
      const [mensaje] = c.pendientes.splice(i, 1);
      void this.procesar(nombre, c, mensaje);
    }
  }

  private async procesar(nombre: string, c: Cola, m: Mensaje) {
    c.enProceso++;
    m.entregas++;
    try {
      await c.manejador!(m.cuerpo);
      c.completados++;
    } catch (error: any) {
      if (m.entregas >= MAX_ENTREGAS) {
        c.muertos.push(m);
        this.logger.error(`[${nombre}] mensaje ${m.id} a la cola de muertos tras ${m.entregas} intentos: ${error?.message}`);
      } else {
        const espera = esperaBaseMs() * 2 ** (m.entregas - 1);
        this.logger.warn(`[${nombre}] mensaje ${m.id} falló (intento ${m.entregas}/${MAX_ENTREGAS}); se reintenta en ${espera} ms: ${error?.message}`);
        m.disponibleEn = Date.now() + espera;
        c.pendientes.push(m);
        this.agendarBombeo(nombre, espera);
      }
    } finally {
      c.enProceso--;
      this.bombear(nombre);
    }
  }

  async estado(): Promise<EstadoCola[]> {
    return [...this.colas.entries()].map(([cola, c]) => ({
      cola, pendientes: c.pendientes.length, en_proceso: c.enProceso, completados: c.completados, muertos: c.muertos.length,
    }));
  }

  async cerrar() {
    for (const t of this.temporizadores) clearTimeout(t);
    this.temporizadores.clear();
  }
}
