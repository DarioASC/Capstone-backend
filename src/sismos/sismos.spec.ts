import { SismosService, distanciaKm, configSismos } from './sismos.service';
import { RiesgosService } from '../riesgos/riesgos.service';

describe('distanciaKm', () => {
  it('mismo punto = 0; Santiago–Valparaíso ≈ 100 km', () => {
    expect(distanciaKm(-33.45, -70.66, -33.45, -70.66)).toBeCloseTo(0, 5);
    const d = distanciaKm(-33.45, -70.66, -33.05, -71.62);
    expect(d).toBeGreaterThan(90); expect(d).toBeLessThan(120);
  });
});

describe('configSismos', () => {
  afterEach(() => { delete process.env.SISMOS_MAGNITUD_MIN; delete process.env.SISMOS_RADIO_KM; });
  it('valores por defecto y override por entorno; inválido vuelve al defecto', () => {
    expect(configSismos()).toEqual({ magnitudMinima: 4.5, radioKm: 150, ventanaHoras: 6 });
    process.env.SISMOS_MAGNITUD_MIN = '5.5'; process.env.SISMOS_RADIO_KM = 'abc';
    expect(configSismos()).toMatchObject({ magnitudMinima: 5.5, radioKm: 150 });
  });
});

describe('SismosService.recientes (sin red real)', () => {
  const original = global.fetch;
  afterEach(() => { global.fetch = original; });
  it('parsea el GeoJSON de USGS y descarta eventos incompletos', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ features: [
      { id: 'us1', properties: { mag: 5.2, place: '40 km W of Coquimbo, Chile', time: 1760000000000 }, geometry: { coordinates: [-71.5, -30.0, 25] } },
      { id: 'us2', properties: { mag: null, place: 'x', time: 1 }, geometry: { coordinates: [0, 0] } },
    ] }) }));
    global.fetch = f as any;
    const r = await new SismosService().recientes({ magnitudMinima: 4.5, radioKm: 150, ventanaHoras: 6 });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'us1', magnitud: 5.2, latitud: -30, longitud: -71.5 });
    expect((f.mock.calls[0] as any)[0]).toContain('minmagnitude=4.5');
  });
  it('error HTTP: lanza', async () => {
    global.fetch = (async () => ({ ok: false, status: 503 })) as any;
    await expect(new SismosService().recientes()).rejects.toThrow(/503/);
  });
});

describe('RiesgosService: alertas sísmicas', () => {
  const sismoCerca = { id: 'us1', magnitud: 5.2, lugar: 'cerca', fecha: new Date('2026-10-25T12:00:00Z'), latitud: -33.5, longitud: -70.7 };
  const sismoLejos = { id: 'us2', magnitud: 6.0, lugar: 'lejos', fecha: new Date(), latitud: 10, longitud: 10 };
  function armar(recientes: any[] | Error, yaAlertado = false) {
    const estructura: any = { id: 1, nombre: 'Torre', latitud: -33.45, longitud: -70.66, activo: true, estado_riesgo: 'Sin Riesgo', tipo_estructura: null };
    const estructurasRepo: any = { find: vi.fn(async () => [estructura]) };
    const alertas: any = { crear: vi.fn(async () => ({})), existeEvento: vi.fn(async () => yaAlertado) };
    const sismos: any = { configuracion: vi.fn(async () => ({ magnitudMinima: 4.5, radioKm: 150, ventanaHoras: 6 })), recientes: vi.fn(async () => { if (recientes instanceof Error) throw recientes; return recientes; }) };
    const clima: any = {};
    return { svc: new RiesgosService(estructurasRepo, alertas, clima, sismos), alertas };
  }
  it('alerta solo por el sismo dentro del radio, con tipo SISMO e id del evento', async () => {
    const { svc, alertas } = armar([sismoCerca, sismoLejos]);
    const r = await svc.evaluarTodas();
    expect(r.alertas_sismicas).toBe(1);
    expect(alertas.crear).toHaveBeenCalledTimes(1);
    const [, texto, tipo, id] = alertas.crear.mock.calls[0] as any;
    expect(tipo).toBe('SISMO'); expect(id).toBe('us1');
    expect(texto).toContain('magnitud 5.2');
  });
  it('no repite la alerta de un sismo ya avisado', async () => {
    const { svc, alertas } = armar([sismoCerca], true);
    expect((await svc.evaluarTodas()).alertas_sismicas).toBe(0);
    expect(alertas.crear).not.toHaveBeenCalled();
  });
  it('si USGS falla, lo informa sin tumbar la evaluación', async () => {
    const { svc } = armar(new Error('USGS caído'));
    const r = await svc.evaluarTodas();
    expect(r.alertas_sismicas).toBe(0);
    expect(r.errores[0].motivo).toContain('USGS caído');
  });
});
