import { Injectable, Logger } from '@nestjs/common';

export interface CondicionClimatica {
  viento_kmh: number;
  lluvia_mm: number;
}

// Servicio de clima, aislado detrás de una sola función pública (obtenerCondicion).
// Usa Open-Meteo (gratis, sin API key) por latitud/longitud. Para cambiar de
// proveedor climático más adelante, basta con reescribir esta clase: el resto
// del sistema (RiesgosService) no sabe ni le importa de dónde viene el dato.
@Injectable()
export class ClimaService {
  private readonly logger = new Logger(ClimaService.name);

  async obtenerCondicion(latitud: number, longitud: number): Promise<CondicionClimatica> {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitud}&longitude=${longitud}` +
      `&current=wind_speed_10m,precipitation&wind_speed_unit=kmh&precipitation_unit=mm`;

    const respuesta = await fetch(url);
    if (!respuesta.ok) {
      throw new Error(`Open-Meteo respondió ${respuesta.status} para (${latitud}, ${longitud}).`);
    }
    const datos: any = await respuesta.json();
    const viento = datos?.current?.wind_speed_10m;
    const lluvia = datos?.current?.precipitation;
    if (typeof viento !== 'number' || typeof lluvia !== 'number') {
      throw new Error('Respuesta de Open-Meteo sin los campos esperados (wind_speed_10m/precipitation).');
    }
    return { viento_kmh: viento, lluvia_mm: lluvia };
  }
}