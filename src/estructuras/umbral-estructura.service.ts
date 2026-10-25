import { Injectable, BadRequestException, NotFoundException, ServiceUnavailableException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Estructura } from './estructura.entity';
import { ClimaService } from '../clima/clima.service';
import { GeminiService, esErrorTransitorio } from '../gemini/gemini.service';

const VIENTO_MAX_RAZONABLE = 400; // mismos límites que el umbral por tipo
const LLUVIA_MAX_RAZONABLE = 1000;

// Umbral de una estructura: es el ÚNICO que se usa para vigilarla.
// Ambos valores van juntos; sin ellos la estructura no se vigila.
@Injectable()
export class UmbralEstructuraService {
  private readonly logger = new Logger(UmbralEstructuraService.name);

  constructor(
    @InjectRepository(Estructura) private repo: Repository<Estructura>,
    private gemini: GeminiService,
    private clima: ClimaService,
  ) {}

  private entero(valor: any, nombre: string, max: number): number {
    const n = Number(valor);
    if (valor === null || valor === '' || !Number.isInteger(n) || n <= 0) {
      throw new BadRequestException(`${nombre} debe ser un número entero mayor a 0.`);
    }
    if (n > max) {
      throw new BadRequestException(`${nombre} parece demasiado alto (máximo razonable: ${max}). Revisa el valor.`);
    }
    return n;
  }

  private async cargar(id: number): Promise<Estructura> {
    const e = await this.repo.findOne({ where: { id }, relations: { tipo_estructura: true } });
    if (!e || e.activo === false) throw new NotFoundException('Estructura no encontrada.');
    return e;
  }

  private respuesta(e: Estructura) {
    return { id: e.id, umbral_viento_kmh: e.umbral_viento_kmh, umbral_lluvia_mm: e.umbral_lluvia_mm };
  }

  async fijar(id: number, dto: any) {
    const e = await this.cargar(id);
    e.umbral_viento_kmh = this.entero(dto?.viento_max_kmh, 'El viento máximo', VIENTO_MAX_RAZONABLE);
    e.umbral_lluvia_mm = this.entero(dto?.lluvia_max_mm, 'La lluvia máxima', LLUVIA_MAX_RAZONABLE);
    await this.repo.save(e);
    return this.respuesta(e);
  }

  async quitar(id: number) {
    const e = await this.cargar(id);
    e.umbral_viento_kmh = null;
    e.umbral_lluvia_mm = null;
    await this.repo.save(e);
    return this.respuesta(e);
  }

  // Clima actual EN LA UBICACIÓN de la estructura (a su altura), para ayudar a elegir el umbral.
  async climaActual(id: number) {
    const e = await this.cargar(id);
    try {
      return await this.clima.obtenerCondicion(Number(e.latitud), Number(e.longitud), e.altura_m !== null && e.altura_m !== undefined ? Number(e.altura_m) : null);
    } catch (error: any) {
      this.logger.warn(`No se pudo obtener el clima de la estructura ${id}: ${error?.message}`);
      throw new ServiceUnavailableException('No se pudo consultar el clima en este momento.');
    }
  }

  // No guarda nada: solo propone. El administrador decide si lo acepta (PUT).
  async sugerir(id: number) {
    const e = await this.cargar(id);
    const hayFicha = [e.material, e.altura_m, e.anio_construccion, e.estado_conservacion, e.viento_diseno_kmh, e.descripcion_tecnica]
      .some(v => v !== null && v !== undefined && v !== '');
    if (!hayFicha) {
      throw new BadRequestException('Completa al menos un dato de la ficha técnica (material, altura, estado…) para poder sugerir un umbral.');
    }

    try {
      const s = await this.gemini.sugerirUmbral({
        nombre: e.nombre,
        tipo: e.tipo_estructura?.nombre ?? null,
        latitud: Number(e.latitud),
        longitud: Number(e.longitud),
        material: e.material ?? null,
        altura_m: e.altura_m !== null && e.altura_m !== undefined ? Number(e.altura_m) : null,
        anio_construccion: e.anio_construccion ?? null,
        estado_conservacion: e.estado_conservacion ?? null,
        viento_diseno_kmh: e.viento_diseno_kmh ?? null,
        descripcion_tecnica: e.descripcion_tecnica ?? null,
      });
      // Nunca sugerir un viento mayor al que la estructura fue diseñada para resistir.
      if (e.viento_diseno_kmh && s.viento_max_kmh > e.viento_diseno_kmh) {
        s.viento_max_kmh = e.viento_diseno_kmh;
        s.justificacion += ` (Ajustado al viento de diseño de ${e.viento_diseno_kmh} km/h.)`;
      }
      return s;
    } catch (error: any) {
      this.logger.warn(`No se pudo sugerir umbral para la estructura ${id}: ${error?.message}`);
      if (/GEMINI_API_KEY/.test(error?.message ?? '') || esErrorTransitorio(error)) {
        throw new ServiceUnavailableException('El asistente de IA no está disponible ahora. Intenta de nuevo en unos minutos o ingresa los valores a mano.');
      }
      throw new ServiceUnavailableException('El asistente de IA no pudo generar una sugerencia. Ingresa los valores a mano.');
    }
  }
}
