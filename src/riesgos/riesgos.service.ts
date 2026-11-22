import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Estructura } from '../estructuras/estructura.entity';
import { ClimaService } from '../clima/clima.service';
import { AlertasService } from '../alertas/alertas.service';
import { SismosService, Sismo, distanciaKm } from '../sismos/sismos.service';

// Estos dos valores los pone y quita SOLO este servicio automáticamente.
// 'Precaucion' y 'Peligro' (ver estructuras.service.ts) son criterio manual del
// Administrador y este servicio nunca los toca, ni para ponerlos ni para sacarlos.
export const ESTADO_EN_RIESGO = 'En Riesgo';
export const ESTADO_SIN_RIESGO = 'Sin Riesgo';

const INTERVALO_POR_DEFECTO_MIN = 15;
const RETRASO_INICIAL_MS = 10_000; // deja que el resto de módulos termine de arrancar

export interface ResumenEvaluacion {
  estructuras_evaluadas: number;
  sin_umbral_configurado: number;
  alertas_generadas: number;
  alertas_sismicas: number;
  vueltas_a_la_normalidad: number;
  errores: { estructura_id: number; motivo: string }[];
}

export interface UmbralEfectivo {
  viento_max_kmh: number;
  lluvia_max_mm: number;
}

// Solo vale el umbral propio de cada estructura (ambos valores). Sin él, no se vigila.
export function umbralEfectivo(
  estructura: { umbral?: { umbral_viento_kmh: number | null; umbral_lluvia_mm: number | null } | null },
): UmbralEfectivo | undefined {
  const v = estructura.umbral?.umbral_viento_kmh;
  const l = estructura.umbral?.umbral_lluvia_mm;
  if (v === null || v === undefined || l === null || l === undefined) return undefined;
  return { viento_max_kmh: v, lluvia_max_mm: l };
}

@Injectable()
export class RiesgosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RiesgosService.name);
  private temporizador?: NodeJS.Timeout;
  private corriendo = false; // evita solapar dos evaluaciones si una tarda más que el intervalo

  constructor(
    @InjectRepository(Estructura) private estructurasRepo: Repository<Estructura>,
    private alertas: AlertasService,
    private clima: ClimaService,
    private sismos: SismosService,
  ) {}

  onModuleInit() {
    const minutos = Number(process.env.RIESGOS_INTERVALO_MINUTOS) || INTERVALO_POR_DEFECTO_MIN;
    setTimeout(() => this.evaluarTodas().catch(() => {}), RETRASO_INICIAL_MS);
    this.temporizador = setInterval(() => this.evaluarTodas().catch(() => {}), minutos * 60_000);
    this.logger.log(`Vigilancia climática activa: revisa cada ${minutos} minuto(s).`);
  }

  onModuleDestroy() {
    if (this.temporizador) clearInterval(this.temporizador);
  }

  // RF01 + RF02, de punta a punta: cruza cada estructura activa con su
  // umbral propio, consulta el clima real, y si se excede genera la Alerta y sube el
  // estado a "En Riesgo". Si el clima ya volvió a la normalidad, lo revierte.
  // Nunca lanza: los errores de una estructura no deben tumbar a las demás ni al cron.
  async evaluarTodas(): Promise<ResumenEvaluacion> {
    if (this.corriendo) {
      this.logger.warn('Evaluación anterior aún en curso; se omite este ciclo.');
      return { estructuras_evaluadas: 0, sin_umbral_configurado: 0, alertas_generadas: 0, alertas_sismicas: 0, vueltas_a_la_normalidad: 0, errores: [] };
    }
    this.corriendo = true;
    const resumen: ResumenEvaluacion = {
      estructuras_evaluadas: 0, sin_umbral_configurado: 0, alertas_generadas: 0, alertas_sismicas: 0, vueltas_a_la_normalidad: 0, errores: [],
    };
    try {
      const estructuras = await this.estructurasRepo.find({ where: { activo: true }, relations: { tipo_estructura: true, ficha: true, umbral: true } });

      for (const estructura of estructuras) {
        const umbral = umbralEfectivo(estructura);
        if (!umbral) {
          resumen.sin_umbral_configurado++;
          continue;
        }
        resumen.estructuras_evaluadas++;
        try {
          await this.evaluarUna(estructura, umbral, resumen);
        } catch (error: any) {
          resumen.errores.push({ estructura_id: estructura.id, motivo: error?.message ?? 'Error desconocido' });
          this.logger.error(`No se pudo evaluar el clima de la estructura ${estructura.id} (${estructura.nombre}): ${error?.message}`);
        }
      }
      await this.evaluarSismos(estructuras, resumen);

      if (resumen.alertas_generadas > 0 || resumen.errores.length > 0) {
        this.logger.log(`Evaluación de riesgos: ${resumen.estructuras_evaluadas} evaluadas, ${resumen.alertas_generadas} alerta(s) nueva(s), ${resumen.errores.length} error(es).`);
      }
      return resumen;
    } finally {
      this.corriendo = false;
    }
  }

  // Actividad sísmica: una sola consulta a USGS y se cruza con cada estructura por distancia.
  // Un fallo aquí nunca afecta a la vigilancia climática. No cambia el estado de riesgo de la
  // estructura (eso es criterio del administrador); solo emite la alerta, una vez por sismo.
  private async evaluarSismos(estructuras: Estructura[], resumen: ResumenEvaluacion) {
    const config = await this.sismos.configuracion();
    let recientes: Sismo[];
    try {
      recientes = await this.sismos.recientes(config);
    } catch (error: any) {
      resumen.errores.push({ estructura_id: 0, motivo: `Sismos: ${error?.message}` });
      this.logger.error(`No se pudo consultar la actividad sísmica: ${error?.message}`);
      return;
    }
    for (const estructura of estructuras) {
      for (const sismo of recientes) {
        try {
          const km = distanciaKm(Number(estructura.latitud), Number(estructura.longitud), sismo.latitud, sismo.longitud);
          if (km > config.radioKm) continue;
          if (await this.alertas.existeEvento(estructura.id, sismo.id)) continue;
          const hora = sismo.fecha.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
          await this.alertas.crear(
            estructura,
            `Sismo de magnitud ${sismo.magnitud.toFixed(1)} a ${Math.round(km)} km de la estructura (${sismo.lugar}), ${hora}. Revisar posibles daños.`,
            'SISMO',
            sismo.id,
          );
          resumen.alertas_sismicas++;
        } catch (error: any) {
          resumen.errores.push({ estructura_id: estructura.id, motivo: `Sismo ${sismo.id}: ${error?.message}` });
        }
      }
    }
  }

  private async evaluarUna(estructura: Estructura, umbral: UmbralEfectivo, resumen: ResumenEvaluacion) {
    const condicion = await this.clima.obtenerCondicion(estructura.latitud, estructura.longitud, estructura.ficha?.altura_m ?? null);
    const excedeViento = condicion.viento_kmh > umbral.viento_max_kmh;
    const excedeLluvia = condicion.lluvia_mm > umbral.lluvia_max_mm;
    this.logger.log(
      `[${estructura.nombre}] clima actual: viento ${condicion.viento_kmh} km/h a ${condicion.altura_viento_m} m (umbral ${umbral.viento_max_kmh}), ` +
      `lluvia ${condicion.lluvia_mm} mm (umbral ${umbral.lluvia_max_mm}), estado actual: ${estructura.estado_riesgo}.`,
    );

    if (excedeViento || excedeLluvia) {
      // Solo se genera una alerta nueva al ENTRAR en riesgo, no en cada ciclo
      // mientras la tormenta continúa: si no, se llenaría de alertas repetidas.
      if (estructura.estado_riesgo !== ESTADO_EN_RIESGO) {
        const partes: string[] = [];
        if (excedeViento) partes.push(`viento de ${condicion.viento_kmh} km/h (a ${condicion.altura_viento_m} m de altura${condicion.rafaga_kmh !== null ? `, ráfagas de ${condicion.rafaga_kmh} km/h` : ''}) supera el umbral de ${umbral.viento_max_kmh} km/h`);
        if (excedeLluvia) partes.push(`lluvia de ${condicion.lluvia_mm} mm supera el umbral de ${umbral.lluvia_max_mm} mm`);

        // AlertasService guarda la alerta Y dispara el correo a los administradores
        // en segundo plano (RF01): si Mailtrap falla o está lento, no afecta este ciclo.
        await this.alertas.crear(estructura, `${partes.join(' y ')}.`);
        estructura.estado_riesgo = ESTADO_EN_RIESGO;
        await this.estructurasRepo.save(estructura);
        resumen.alertas_generadas++;
      }
    } else if (estructura.estado_riesgo === ESTADO_EN_RIESGO) {
      // El clima volvió a la normalidad: solo se revierte lo que puso este mismo
      // servicio. Un estado "Precaucion" o "Peligro" puesto a mano no se toca aquí.
      estructura.estado_riesgo = ESTADO_SIN_RIESGO;
      await this.estructurasRepo.save(estructura);
      resumen.vueltas_a_la_normalidad++;
    }
  }
}
