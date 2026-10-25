import { BadRequestException } from '@nestjs/common';
import { validarFicha } from './ficha-tecnica';

describe('Ficha técnica de la estructura', () => {
  it('sin campos de ficha no toca nada (un PUT común no borra la ficha)', () => {
    expect(validarFicha({ nombre: 'Silo' })).toEqual({});
    expect(validarFicha(undefined)).toEqual({});
  });
  it('acepta una ficha completa y redondea la altura a 2 decimales', () => {
    expect(validarFicha({ material: 'Acero', altura_m: '12.345', anio_construccion: 1998, estado_conservacion: 'Regular', viento_diseno_kmh: 120, descripcion_tecnica: '  Torre de celosía  ' }, 2026))
      .toEqual({ material: 'Acero', altura_m: 12.35, anio_construccion: 1998, estado_conservacion: 'Regular', viento_diseno_kmh: 120, descripcion_tecnica: 'Torre de celosía' });
  });
  it('vacío o null quita el dato', () => {
    expect(validarFicha({ material: '', altura_m: null, anio_construccion: '', estado_conservacion: null, viento_diseno_kmh: '  ', descripcion_tecnica: '' }))
      .toEqual({ material: null, altura_m: null, anio_construccion: null, estado_conservacion: null, viento_diseno_kmh: null, descripcion_tecnica: null });
  });
  it.each([
    [{ material: 'Cartón' }],
    [{ altura_m: 0 }], [{ altura_m: -3 }], [{ altura_m: 5000 }], [{ altura_m: 'alta' }],
    [{ anio_construccion: 1700 }], [{ anio_construccion: 2999 }], [{ anio_construccion: 1990.5 }],
    [{ estado_conservacion: 'Excelente' }],
    [{ viento_diseno_kmh: 0 }], [{ viento_diseno_kmh: 401 }], [{ viento_diseno_kmh: 99.5 }],
    [{ descripcion_tecnica: 'x'.repeat(1001) }],
  ])('rechaza %j', dto => expect(() => validarFicha(dto, 2026)).toThrow(BadRequestException));
});
