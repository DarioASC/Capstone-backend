// Broker de eventos asíncronos (ERS 3.1.4, 3.3.1 y 3.3.3).
//
// El resto del sistema solo conoce esta clase abstracta: publica un mensaje en una cola
// y, en otro lugar, se suscribe para procesarlo. Qué hay detrás (Azure Service Bus por
// AMQP, o una cola en memoria cuando no hay Azure configurado) se decide al arrancar.

export const COLAS = {
  // Análisis de una fotografía con IA (RF04).
  ANALISIS_IA: process.env.SB_COLA_ANALISIS ?? 'srife-analisis-ia',
  // Envío de notificaciones de alertas climáticas (RF01).
  NOTIFICACIONES: process.env.SB_COLA_NOTIFICACIONES ?? 'srife-notificaciones',
} as const;

// Cuántas veces se entrega un mensaje antes de darlo por perdido (cola de "mensajes muertos").
export const MAX_ENTREGAS = 5;

export type ManejadorMensaje<T> = (cuerpo: T) => Promise<void>;

export interface EstadoCola {
  cola: string;
  pendientes?: number;
  en_proceso?: number;
  completados?: number;
  muertos?: number;
}

export abstract class Broker {
  abstract readonly modo: 'memoria' | 'azure-service-bus';

  // Deja un mensaje en la cola. `retrasoMs` lo hace visible recién pasado ese tiempo.
  abstract publicar<T extends object>(cola: string, cuerpo: T, opciones?: { retrasoMs?: number }): Promise<void>;

  // Registra quién procesa los mensajes de la cola. Si el manejador lanza un error, el
  // mensaje se reintenta; tras MAX_ENTREGAS intentos pasa a la cola de mensajes muertos.
  abstract suscribir<T extends object>(cola: string, manejador: ManejadorMensaje<T>): Promise<void>;

  abstract estado(): Promise<EstadoCola[]>;
  abstract cerrar(): Promise<void>;
}
