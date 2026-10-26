import { BadRequestException } from '@nestjs/common';
import { ConfiguracionService, enmascarar } from './configuracion.service';
import { GeminiService } from '../gemini/gemini.service';
import { SismosService } from '../sismos/sismos.service';
import { ClimaService } from '../clima/clima.service';

function repoFalso() {
  const filas = new Map<string, any>();
  return {
    filas,
    find: vi.fn(async () => [...filas.values()]),
    save: vi.fn(async (fs: any[]) => { for (const f of fs) filas.set(f.clave, { ...f }); return fs; }),
    delete: vi.fn(async (claves: string[]) => { for (const c of claves) filas.delete(c); }),
  };
}
function servicio() {
  process.env.SECRETS_KEY = 'clave-maestra-de-prueba';
  const repo = repoFalso();
  return { repo, svc: new ConfiguracionService(repo as any) };
}
const ENV = ['GEMINI_API_KEY', 'GEMINI_MODEL', 'SISMOS_RADIO_KM', 'CLIMA_API_KEY'];
beforeEach(() => ENV.forEach(k => delete process.env[k]));

describe('ConfiguracionService', () => {
  it('enmascara: solo muestra los últimos 4 caracteres', () => {
    expect(enmascarar('AIzaSyABCDEFG1234')).toBe('••••••1234');
    expect(enmascarar('abc')).toBe('••••');
  });

  it('el secreto se guarda CIFRADO y nunca se lista completo', async () => {
    const { svc, repo } = servicio();
    const lista = await svc.actualizar({ GEMINI_API_KEY: 'AIzaSy-secreta-12345' });
    const guardado = repo.filas.get('GEMINI_API_KEY').valor;
    expect(guardado).not.toContain('secreta');
    expect(guardado.startsWith('v1:')).toBe(true);
    const fila: any = lista.find(f => f.clave === 'GEMINI_API_KEY');
    expect(fila.valor).toBe('••••••2345');
    expect(fila.origen).toBe('panel');
    expect(JSON.stringify(lista)).not.toContain('secreta');
    expect(await svc.obtener('GEMINI_API_KEY')).toBe('AIzaSy-secreta-12345');
  });

  it('un valor no secreto se guarda tal cual y manda sobre el .env', async () => {
    const { svc } = servicio();
    process.env.SISMOS_RADIO_KM = '100';
    expect(await svc.obtenerNumero('SISMOS_RADIO_KM', 150)).toBe(100);
    await svc.actualizar({ SISMOS_RADIO_KM: '250' });
    expect(await svc.obtenerNumero('SISMOS_RADIO_KM', 150)).toBe(250);
  });

  it('borrar (vacío/null) vuelve al .env o al valor por defecto', async () => {
    const { svc } = servicio();
    process.env.GEMINI_MODEL = 'modelo-env';
    await svc.actualizar({ GEMINI_MODEL: 'modelo-panel' });
    expect(await svc.obtener('GEMINI_MODEL')).toBe('modelo-panel');
    await svc.actualizar({ GEMINI_MODEL: '' });
    expect(await svc.obtener('GEMINI_MODEL')).toBe('modelo-env');
    expect(await svc.obtenerNumero('SISMOS_MAGNITUD_MIN', 4.5)).toBe(4.5);
  });

  it('el origen se informa: panel / entorno / sin configurar', async () => {
    const { svc } = servicio();
    process.env.GEMINI_API_KEY = 'del-entorno-9999';
    const l: any[] = await svc.listar();
    expect(l.find(f => f.clave === 'GEMINI_API_KEY')).toMatchObject({ origen: 'entorno', valor: '••••••9999' });
    expect(l.find(f => f.clave === 'CLIMA_API_KEY')).toMatchObject({ origen: 'sin configurar', valor: null });
  });

  it.each([
    [{ NO_EXISTE: '1' }], [{ SISMOS_MAGNITUD_MIN: '0' }], [{ SISMOS_MAGNITUD_MIN: '12' }], [{ SISMOS_RADIO_KM: 'abc' }],
    [{ GEMINI_MODEL: 'x'.repeat(501) }], [null], [['a']],
  ])('rechaza %j', async (dto) => {
    const { svc, repo } = servicio();
    await expect(svc.actualizar(dto as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('si cambió la llave maestra, el secreto no se puede leer y se usa el .env (sin romper)', async () => {
    const { svc } = servicio();
    await svc.actualizar({ GEMINI_API_KEY: 'clave-vieja-1111' });
    process.env.SECRETS_KEY = 'otra-llave-distinta';
    process.env.GEMINI_API_KEY = 'respaldo-env-2222';
    expect(await svc.obtener('GEMINI_API_KEY')).toBe('respaldo-env-2222');
  });

  it('probarGemini: clave válida, rechazada y sin clave', async () => {
    const { svc } = servicio();
    svc.crearClienteGemini = () => ({ models: { generateContent: async () => ({ text: 'OK' }) } });
    expect(await svc.probarGemini('clave-x')).toMatchObject({ ok: true });
    svc.crearClienteGemini = () => ({ models: { generateContent: async () => { throw Object.assign(new Error('x'), { status: 403 }); } } });
    expect(await svc.probarGemini('mala')).toMatchObject({ ok: false });
    await expect(svc.probarGemini('')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Los consumidores leen el panel en vivo', () => {
  it('Gemini: la clave y el modelo cambian sin reiniciar', async () => {
    const { svc } = servicio();
    const gemini = new GeminiService(svc);
    await expect(gemini.analizarFoto(Buffer.from('x'), 'image/jpeg')).rejects.toThrow('GEMINI_API_KEY');
    await svc.actualizar({ GEMINI_API_KEY: 'recien-guardada-0001', GEMINI_MODEL: 'modelo-del-panel' });
    const generateContent = vi.fn(async () => ({ text: JSON.stringify({ nivel_dano: 'SIN_DANO', justificacion: 'ok' }) }));
    // Se reemplaza el cliente que construye el servicio para no usar la red.
    await (gemini as any).resolverCliente();
    (gemini as any).cliente = { models: { generateContent } };
    await gemini.analizarFoto(Buffer.from('x'), 'image/jpeg');
    expect((generateContent.mock.calls[0] as any)[0].model).toBe('modelo-del-panel');
  });

  it('Sismos: usa los parámetros del panel', async () => {
    const { svc } = servicio();
    await svc.actualizar({ SISMOS_MAGNITUD_MIN: '5.5', SISMOS_RADIO_KM: '300' });
    expect(await new SismosService(svc).configuracion()).toEqual({ magnitudMinima: 5.5, radioKm: 300, ventanaHoras: 6 });
  });

  it('Clima: con clave comercial usa el servidor de pago con apikey', async () => {
    const { svc } = servicio();
    const original = global.fetch;
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ current: { wind_speed_10m: 1, precipitation: 0 } }) }));
    global.fetch = f as any;
    try {
      await new ClimaService(svc).obtenerCondicion(0, 0);
      expect((f.mock.calls[0] as any)[0]).toContain('https://api.open-meteo.com');
      await svc.actualizar({ CLIMA_API_KEY: 'k-comercial' });
      await new ClimaService(svc).obtenerCondicion(0, 0);
      const url = (f.mock.calls[1] as any)[0] as string;
      expect(url).toContain('customer-api.open-meteo.com');
      expect(url).toContain('apikey=k-comercial');
    } finally { global.fetch = original; }
  });
});
