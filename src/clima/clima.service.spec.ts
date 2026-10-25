import { ClimaService, alturaDeViento } from './clima.service';

describe('alturaDeViento', () => {
  it.each([[null, 10], [undefined, 10], [0, 10], [12, 10], [45, 10], [60, 80], [100, 80], [120, 120], [150, 120], [200, 180], ['60.00' as any, 80]])(
    'altura %s -> %s m', (h, esperado) => expect(alturaDeViento(h as any)).toBe(esperado));
});

describe('ClimaService.obtenerCondicion (sin red real)', () => {
  const original = global.fetch;
  afterEach(() => { global.fetch = original; });
  const responder = (cuerpo: any, ok = true, status = 200) => {
    const fetchFalso = vi.fn(async () => ({ ok, status, json: async () => cuerpo }));
    global.fetch = fetchFalso as any;
    return fetchFalso;
  };

  it('estructura baja: pide viento a 10 m con las coordenadas exactas', async () => {
    const f = responder({ elevation: 520, current: { wind_speed_10m: 35, wind_gusts_10m: 50, precipitation: 1.2 } });
    const r = await new ClimaService().obtenerCondicion(-33.45, -70.66, 20);
    const url = (f.mock.calls[0] as any)[0] as string;
    expect(url).toContain('latitude=-33.45&longitude=-70.66');
    expect(url).toContain('current=wind_speed_10m,wind_gusts_10m,precipitation');
    expect(r).toEqual({ viento_kmh: 35, altura_viento_m: 10, rafaga_kmh: 50, lluvia_mm: 1.2, elevacion_m: 520 });
  });

  it('estructura alta: usa el viento del nivel del modelo cercano a su altura', async () => {
    const f = responder({ current: { wind_speed_80m: 70, wind_gusts_10m: 55, precipitation: 0 } });
    const r = await new ClimaService().obtenerCondicion(-33, -70, 60);
    expect((f.mock.calls[0] as any)[0]).toContain('wind_speed_80m');
    expect(r.viento_kmh).toBe(70);
    expect(r.altura_viento_m).toBe(80);
    expect(r.rafaga_kmh).toBe(55);
    expect(r.elevacion_m).toBeNull();
  });

  it('respuesta incompleta o HTTP de error: lanza', async () => {
    responder({ current: { precipitation: 0 } });
    await expect(new ClimaService().obtenerCondicion(0, 0)).rejects.toThrow(/sin los campos/);
    responder({}, false, 500);
    await expect(new ClimaService().obtenerCondicion(0, 0)).rejects.toThrow(/500/);
  });
});
