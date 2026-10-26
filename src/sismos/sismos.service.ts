import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfiguracionService } from '../configuracion/configuracion.service';

export interface Sismo {
  id: string;            // id del evento en USGS (sirve para no alertar dos veces el mismo)
  magnitud: number;
  lugar: string;
  fecha: Date;
  latitud: number;
  longitud: number;
}

export interface ConfigSismos {
  magnitudMinima: number;
  radioKm: number;
  ventanaHoras: number;
}

export function configSismos(): ConfigSismos {
  const num = (v: string | undefined, porDefecto: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : porDefecto);
  return {
    magnitudMinima: num(process.env.SISMOS_MAGNITUD_MIN, 4.5),
    radioKm: num(process.env.SISMOS_RADIO_KM, 150),
    ventanaHoras: num(process.env.SISMOS_VENTANA_HORAS, 6),
  };
}

// Distancia sobre la superficie terrestre entre dos puntos (fórmula de Haversine), en km.
export function distanciaKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Actividad sísmica desde USGS (gratis, sin clave, cobertura mundial). Se hace UNA consulta por
// ciclo con todos los sismos de la ventana y la magnitud mínima; el cruce con cada estructura
// (distancia) se calcula aquí, así no importa cuántas estructuras haya.
@Injectable()
export class SismosService {
  private readonly logger = new Logger(SismosService.name);

  constructor(@Optional() private readonly config?: ConfiguracionService) {}

  // Parámetros vigentes: panel > .env > valores por defecto.
  async configuracion(): Promise<ConfigSismos> {
    if (!this.config) return configSismos();
    return {
      magnitudMinima: await this.config.obtenerNumero('SISMOS_MAGNITUD_MIN', 4.5),
      radioKm: await this.config.obtenerNumero('SISMOS_RADIO_KM', 150),
      ventanaHoras: await this.config.obtenerNumero('SISMOS_VENTANA_HORAS', 6),
    };
  }

  async recientes(config?: ConfigSismos, ahora: Date = new Date()): Promise<Sismo[]> {
    config = config ?? await this.configuracion();
    const desde = new Date(ahora.getTime() - config.ventanaHoras * 3_600_000).toISOString();
    const url =
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
      `&minmagnitude=${config.magnitudMinima}&starttime=${encodeURIComponent(desde)}&orderby=time&limit=500`;
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error(`USGS respondió ${respuesta.status}.`);
    const datos: any = await respuesta.json();
    if (!Array.isArray(datos?.features)) throw new Error('Respuesta de USGS sin la lista de eventos esperada.');

    const sismos: Sismo[] = [];
    for (const f of datos.features) {
      const [lon, lat] = f?.geometry?.coordinates ?? [];
      const mag = f?.properties?.mag;
      if (typeof f?.id !== 'string' || typeof mag !== 'number' || typeof lat !== 'number' || typeof lon !== 'number') continue;
      sismos.push({
        id: f.id,
        magnitud: mag,
        lugar: String(f.properties.place ?? 'ubicación no informada'),
        fecha: new Date(f.properties.time),
        latitud: lat,
        longitud: lon,
      });
    }
    return sismos;
  }
}
