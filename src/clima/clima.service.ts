import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfiguracionService } from '../configuracion/configuracion.service';

export interface CondicionClimatica {
  viento_kmh: number;          // viento sostenido a la altura de la estructura
  altura_viento_m: number;     // altura del modelo usada (10, 80, 120 o 180 m)
  rafaga_kmh: number | null;   // ráfaga máxima a 10 m (referencia)
  lluvia_mm: number;
  elevacion_m: number | null;  // elevación del terreno en ese punto, según el modelo
}

// Open-Meteo entrega el viento a 10, 80, 120 y 180 m. Una torre de 60 m no sufre el viento
// de 10 m, así que se elige el nivel del modelo más cercano a la altura de la ficha técnica.
export function alturaDeViento(alturaEstructuraM?: number | null): 10 | 80 | 120 | 180 {
  const h = Number(alturaEstructuraM);
  if (!Number.isFinite(h) || h <= 0) return 10;
  if (h <= 45) return 10;
  if (h <= 100) return 80;
  if (h <= 150) return 120;
  return 180;
}

// Servicio de clima, aislado detrás de una sola función pública (obtenerCondicion).
// Usa Open-Meteo (gratis, sin API key) con la latitud/longitud EXACTAS de cada estructura
// (el modelo ajusta por relieve) y, si hay ficha técnica, el viento a la altura de la estructura.
@Injectable()
export class ClimaService {
  private readonly logger = new Logger(ClimaService.name);

  constructor(@Optional() private readonly config?: ConfiguracionService) {}

  async obtenerCondicion(latitud: number, longitud: number, alturaEstructuraM?: number | null): Promise<CondicionClimatica> {
    const altura = alturaDeViento(alturaEstructuraM);
    const variableViento = altura === 10 ? 'wind_speed_10m' : `wind_speed_${altura}m`;
    // Con clave comercial (opcional, desde el panel) se usa el servidor de pago de Open-Meteo.
    const clave = await this.config?.obtener('CLIMA_API_KEY');
    const host = clave ? 'customer-api.open-meteo.com' : 'api.open-meteo.com';
    const url =
      `https://${host}/v1/forecast?latitude=${latitud}&longitude=${longitud}` +
      `&current=${variableViento},wind_gusts_10m,precipitation&wind_speed_unit=kmh&precipitation_unit=mm` +
      (clave ? `&apikey=${encodeURIComponent(clave)}` : '');

    const respuesta = await fetch(url);
    if (!respuesta.ok) {
      throw new Error(`Open-Meteo respondió ${respuesta.status} para (${latitud}, ${longitud}).`);
    }
    const datos: any = await respuesta.json();
    const viento = datos?.current?.[variableViento];
    const lluvia = datos?.current?.precipitation;
    if (typeof viento !== 'number' || typeof lluvia !== 'number') {
      throw new Error(`Respuesta de Open-Meteo sin los campos esperados (${variableViento}/precipitation).`);
    }
    const rafaga = datos?.current?.wind_gusts_10m;
    return {
      viento_kmh: viento,
      altura_viento_m: altura,
      rafaga_kmh: typeof rafaga === 'number' ? rafaga : null,
      lluvia_mm: lluvia,
      elevacion_m: typeof datos?.elevation === 'number' ? datos.elevation : null,
    };
  }
}
