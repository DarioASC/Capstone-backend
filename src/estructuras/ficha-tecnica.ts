import { BadRequestException } from '@nestjs/common';

// Ficha técnica de una estructura: los datos que permiten estimar cuánto viento o lluvia
// aguanta (se usan al definir su umbral y para el asistente de IA). Todos son opcionales.
export const MATERIALES = ['Hormigón armado', 'Acero', 'Madera', 'Albañilería', 'Mixto', 'Otro'];
export const ESTADOS_CONSERVACION = ['Bueno', 'Regular', 'Malo'];

export interface FichaTecnica {
  material: string | null;
  altura_m: number | null;
  anio_construccion: number | null;
  estado_conservacion: string | null;
  viento_diseno_kmh: number | null;
  descripcion_tecnica: string | null;
}

const vacio = (v: any) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

// Toma SOLO los campos de la ficha que vengan en el body (así un PUT sin ellos no los borra),
// valida cada uno y devuelve lo que hay que guardar. Vacío/null = quitar el dato.
export function validarFicha(dto: any, anioActual = new Date().getFullYear()): Partial<FichaTecnica> {
  const f: Partial<FichaTecnica> = {};
  if (!dto || typeof dto !== 'object') return f;

  if ('material' in dto) {
    if (vacio(dto.material)) f.material = null;
    else if (!MATERIALES.includes(dto.material)) {
      throw new BadRequestException(`Material inválido. Debe ser uno de: ${MATERIALES.join(', ')}.`);
    } else f.material = dto.material;
  }

  if ('altura_m' in dto) {
    if (vacio(dto.altura_m)) f.altura_m = null;
    else {
      const n = Number(dto.altura_m);
      if (!Number.isFinite(n) || n <= 0 || n > 1000) {
        throw new BadRequestException('La altura debe ser un número mayor que 0 y hasta 1000 metros.');
      }
      f.altura_m = Math.round(n * 100) / 100;
    }
  }

  if ('anio_construccion' in dto) {
    if (vacio(dto.anio_construccion)) f.anio_construccion = null;
    else {
      const n = Number(dto.anio_construccion);
      if (!Number.isInteger(n) || n < 1800 || n > anioActual) {
        throw new BadRequestException(`El año de construcción debe ser un número entero entre 1800 y ${anioActual}.`);
      }
      f.anio_construccion = n;
    }
  }

  if ('estado_conservacion' in dto) {
    if (vacio(dto.estado_conservacion)) f.estado_conservacion = null;
    else if (!ESTADOS_CONSERVACION.includes(dto.estado_conservacion)) {
      throw new BadRequestException(`Estado de conservación inválido. Debe ser: ${ESTADOS_CONSERVACION.join(', ')}.`);
    } else f.estado_conservacion = dto.estado_conservacion;
  }

  if ('viento_diseno_kmh' in dto) {
    if (vacio(dto.viento_diseno_kmh)) f.viento_diseno_kmh = null;
    else {
      const n = Number(dto.viento_diseno_kmh);
      if (!Number.isInteger(n) || n <= 0 || n > 400) {
        throw new BadRequestException('El viento de diseño debe ser un entero positivo de hasta 400 km/h.');
      }
      f.viento_diseno_kmh = n;
    }
  }

  if ('descripcion_tecnica' in dto) {
    if (vacio(dto.descripcion_tecnica)) f.descripcion_tecnica = null;
    else {
      const t = String(dto.descripcion_tecnica).trim();
      if (t.length > 1000) throw new BadRequestException('La descripción técnica no puede superar los 1000 caracteres.');
      f.descripcion_tecnica = t;
    }
  }
  return f;
}
