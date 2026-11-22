import { RiesgosService, umbralEfectivo, ESTADO_EN_RIESGO, ESTADO_SIN_RIESGO } from './riesgos.service';

const vi: any = (globalThis as any).vi ?? (globalThis as any).jest;

const estructura = (extra: any = {}): any => ({
  id: 1, nombre: 'Silo A1', activo: true, latitud: -33.45, longitud: -70.66, estado_riesgo: ESTADO_SIN_RIESGO,
  ficha: { altura_m: 30 }, umbral: { umbral_viento_kmh: 60, umbral_lluvia_mm: 20 }, ...extra,
});
const clima = (viento: number, lluvia: number) => ({ viento_kmh: viento, altura_viento_m: 30, rafaga_kmh: null, lluvia_mm: lluvia, elevacion_m: 500 });

function armar(estructuras: any[], cond: any = clima(10, 0), sismos: any[] = [], errSismos?: any) {
  const estructurasRepo: any = { find: vi.fn(async () => estructuras), save: vi.fn(async (e: any) => e) };
  const alertas: any = { crear: vi.fn(async () => ({ id: 1 })), existeEvento: vi.fn(async () => false) };
  const climaSvc: any = { obtenerCondicion: vi.fn(async () => { if (cond instanceof Error) throw cond; return cond; }) };
  const sismosSvc: any = {
    configuracion: vi.fn(async () => ({ radioKm: 300, magnitudMinima: 4.5 })),
    recientes: vi.fn(async () => { if (errSismos) throw errSismos; return sismos; }),
  };
  return { servicio: new RiesgosService(estructurasRepo, alertas, climaSvc, sismosSvc), estructurasRepo, alertas, climaSvc, sismosSvc };
}

describe('umbralEfectivo', () => {
  it('devuelve el umbral cuando están ambos valores', () => {
    expect(umbralEfectivo({ umbral: { umbral_viento_kmh: 60, umbral_lluvia_mm: 20 } })).toEqual({ viento_max_kmh: 60, lluvia_max_mm: 20 });
  });
  it('sin umbral, o con un solo valor, no se vigila', () => {
    expect(umbralEfectivo({ umbral: null })).toBeUndefined();
    expect(umbralEfectivo({})).toBeUndefined();
    expect(umbralEfectivo({ umbral: { umbral_viento_kmh: 60, umbral_lluvia_mm: null } })).toBeUndefined();
    expect(umbralEfectivo({ umbral: { umbral_viento_kmh: null, umbral_lluvia_mm: 20 } })).toBeUndefined();
  });
  it('el cero es un valor válido (no se confunde con vacío)', () => {
    expect(umbralEfectivo({ umbral: { umbral_viento_kmh: 0, umbral_lluvia_mm: 0 } })).toEqual({ viento_max_kmh: 0, lluvia_max_mm: 0 });
  });
});

describe('RiesgosService.evaluarTodas (RF01/RF02)', () => {
  it('viento sobre el umbral: crea alerta y marca En Riesgo', async () => {
    const e = estructura();
    const { servicio, alertas, estructurasRepo } = armar([e], clima(80, 0));
    const r = await servicio.evaluarTodas();
    expect(alertas.crear).toHaveBeenCalledTimes(1);
    expect(alertas.crear.mock.calls[0][1]).toContain('viento de 80 km/h');
    expect(e.estado_riesgo).toBe(ESTADO_EN_RIESGO);
    expect(estructurasRepo.save).toHaveBeenCalledWith(e);
    expect(r.alertas_generadas).toBe(1);
  });
  it('lluvia sobre el umbral: crea alerta mencionando la lluvia', async () => {
    const { servicio, alertas } = armar([estructura()], clima(10, 35));
    await servicio.evaluarTodas();
    expect(alertas.crear.mock.calls[0][1]).toContain('lluvia de 35 mm');
  });
  it('viento y lluvia a la vez: un solo mensaje con ambas causas', async () => {
    const { servicio, alertas } = armar([estructura()], clima(90, 40));
    await servicio.evaluarTodas();
    expect(alertas.crear).toHaveBeenCalledTimes(1);
    const msg = alertas.crear.mock.calls[0][1];
    expect(msg).toContain('viento'); expect(msg).toContain('lluvia');
  });
  it('justo en el valor del umbral NO alerta (solo si lo supera)', async () => {
    const { servicio, alertas } = armar([estructura()], clima(60, 20));
    const r = await servicio.evaluarTodas();
    expect(alertas.crear).not.toHaveBeenCalled();
    expect(r.alertas_generadas).toBe(0);
  });
  it('clima normal: no alerta ni cambia el estado', async () => {
    const e = estructura();
    const { servicio, alertas, estructurasRepo } = armar([e], clima(10, 1));
    await servicio.evaluarTodas();
    expect(alertas.crear).not.toHaveBeenCalled();
    expect(estructurasRepo.save).not.toHaveBeenCalled();
    expect(e.estado_riesgo).toBe(ESTADO_SIN_RIESGO);
  });
  it('no repite la alerta mientras siga En Riesgo', async () => {
    const { servicio, alertas } = armar([estructura({ estado_riesgo: ESTADO_EN_RIESGO })], clima(90, 0));
    await servicio.evaluarTodas();
    expect(alertas.crear).not.toHaveBeenCalled();
  });
  it('cuando el clima se normaliza revierte En Riesgo a Sin Riesgo', async () => {
    const e = estructura({ estado_riesgo: ESTADO_EN_RIESGO });
    const { servicio } = armar([e], clima(5, 0));
    const r = await servicio.evaluarTodas();
    expect(e.estado_riesgo).toBe(ESTADO_SIN_RIESGO);
    expect(r.vueltas_a_la_normalidad).toBe(1);
  });
  it('no toca un estado puesto a mano (Precaucion / Peligro)', async () => {
    for (const estado of ['Precaucion', 'Peligro']) {
      const e = estructura({ estado_riesgo: estado });
      const { servicio, estructurasRepo } = armar([e], clima(5, 0));
      await servicio.evaluarTodas();
      expect(e.estado_riesgo).toBe(estado);
      expect(estructurasRepo.save).not.toHaveBeenCalled();
    }
  });
  it('una estructura sin umbral no se consulta ni se evalúa', async () => {
    const { servicio, climaSvc } = armar([estructura({ umbral: null })], clima(200, 200));
    const r = await servicio.evaluarTodas();
    expect(climaSvc.obtenerCondicion).not.toHaveBeenCalled();
    expect(r.sin_umbral_configurado).toBe(1);
    expect(r.estructuras_evaluadas).toBe(0);
  });
  it('usa la altura de la ficha técnica para el viento', async () => {
    const { servicio, climaSvc } = armar([estructura({ ficha: { altura_m: 100 } })]);
    await servicio.evaluarTodas();
    expect(climaSvc.obtenerCondicion).toHaveBeenCalledWith(-33.45, -70.66, 100);
  });
  it('sin ficha, consulta el clima con altura nula', async () => {
    const { servicio, climaSvc } = armar([estructura({ ficha: null })]);
    await servicio.evaluarTodas();
    expect(climaSvc.obtenerCondicion).toHaveBeenCalledWith(-33.45, -70.66, null);
  });
  it('si falla el clima de una estructura, las demás se siguen evaluando', async () => {
    const a = estructura({ id: 1 }); const b = estructura({ id: 2, nombre: 'B' });
    const { servicio, climaSvc, alertas } = armar([a, b]);
    climaSvc.obtenerCondicion.mockImplementationOnce(async () => { throw new Error('Open-Meteo caído'); });
    climaSvc.obtenerCondicion.mockImplementationOnce(async () => clima(90, 0));
    const r = await servicio.evaluarTodas();
    expect(r.errores).toEqual([{ estructura_id: 1, motivo: 'Open-Meteo caído' }]);
    expect(alertas.crear).toHaveBeenCalledTimes(1);
  });
  it('no se solapan dos evaluaciones simultáneas', async () => {
    const { servicio, climaSvc } = armar([estructura()]);
    const [r1, r2] = await Promise.all([servicio.evaluarTodas(), servicio.evaluarTodas()]);
    expect(climaSvc.obtenerCondicion).toHaveBeenCalledTimes(1);
    expect([r1.estructuras_evaluadas, r2.estructuras_evaluadas].sort()).toEqual([0, 1]);
  });
});

describe('RiesgosService – sismos', () => {
  const sismo = (extra: any = {}) => ({ id: 'us123', magnitud: 5.4, lugar: 'Valparaíso', latitud: -33.0, longitud: -71.6, fecha: new Date('2026-11-01T10:00:00Z'), ...extra });

  it('sismo dentro del radio: crea alerta tipo SISMO con el id del evento', async () => {
    const { servicio, alertas } = armar([estructura({ umbral: null })], clima(1, 0), [sismo()]);
    const r = await servicio.evaluarTodas();
    expect(alertas.crear).toHaveBeenCalledTimes(1);
    const [, msg, tipo, id] = alertas.crear.mock.calls[0];
    expect(tipo).toBe('SISMO'); expect(id).toBe('us123'); expect(msg).toContain('magnitud 5.4');
    expect(r.alertas_sismicas).toBe(1);
  });
  it('se alerta aunque la estructura no tenga umbral (independiente del clima)', async () => {
    const { servicio, alertas } = armar([estructura({ umbral: null })], clima(1, 0), [sismo()]);
    await servicio.evaluarTodas();
    expect(alertas.crear).toHaveBeenCalled();
  });
  it('sismo fuera del radio: no alerta', async () => {
    const { servicio, alertas } = armar([estructura()], clima(1, 0), [sismo({ latitud: 35, longitud: 139 })]);
    await servicio.evaluarTodas();
    expect(alertas.crear).not.toHaveBeenCalled();
  });
  it('no repite la alerta de un sismo ya notificado', async () => {
    const { servicio, alertas } = armar([estructura()], clima(1, 0), [sismo()]);
    alertas.existeEvento.mockResolvedValue(true);
    await servicio.evaluarTodas();
    expect(alertas.crear).not.toHaveBeenCalled();
  });
  it('el sismo NO cambia el estado de riesgo de la estructura', async () => {
    const e = estructura();
    const { servicio } = armar([e], clima(1, 0), [sismo()]);
    await servicio.evaluarTodas();
    expect(e.estado_riesgo).toBe(ESTADO_SIN_RIESGO);
  });
  it('si USGS falla se registra el error y el clima igual se evalúa', async () => {
    const { servicio, alertas } = armar([estructura()], clima(90, 0), [], new Error('USGS caído'));
    const r = await servicio.evaluarTodas();
    expect(alertas.crear).toHaveBeenCalledTimes(1);
    expect(r.errores[0].motivo).toContain('USGS caído');
  });
});
