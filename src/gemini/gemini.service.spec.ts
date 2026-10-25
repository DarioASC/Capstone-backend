import { GeminiService } from './gemini.service';
import { NivelDano } from '../diagnosticos/diagnostico.entity';

// Sin acceso a la red real de Gemini: se reemplaza el cliente interno por uno falso
// y se prueba solo la lógica de parseo/validación que escribimos nosotros.
function conRespuestaFalsa(texto: string | undefined) {
  const servicio = new GeminiService();
  (servicio as any).cliente = {
    models: { generateContent: async () => ({ text: texto }) },
  };
  return servicio;
}

describe('GeminiService.analizarFoto (sin red real)', () => {
  it('sin GEMINI_API_KEY, el cliente queda null y se lanza un error claro', async () => {
    delete process.env.GEMINI_API_KEY;
    const servicio = new GeminiService();
    await expect(servicio.analizarFoto(Buffer.from('x'), 'image/jpeg'))
      .rejects.toThrow('GEMINI_API_KEY');
  });

  it('respuesta válida: devuelve el nivel de daño y arma el payload JSON', async () => {
    const servicio = conRespuestaFalsa(JSON.stringify({ nivel_dano: 'DANO_MODERADO', justificacion: 'Grieta visible en la base.' }));
    const r = await servicio.analizarFoto(Buffer.from('foto'), 'image/jpeg');
    expect(r.nivel_dano).toBe(NivelDano.DANO_MODERADO);
    const payload = JSON.parse(r.payload_ia_json);
    expect(payload.justificacion).toContain('Grieta');
    expect(payload.modelo).toBeTruthy();
  });

  it('nivel_dano fuera del enum: se rechaza aunque el JSON sea válido', async () => {
    const servicio = conRespuestaFalsa(JSON.stringify({ nivel_dano: 'CATASTROFICO', justificacion: 'x' }));
    await expect(servicio.analizarFoto(Buffer.from('foto'), 'image/jpeg')).rejects.toThrow(/no reconocido/);
  });

  it('JSON malformado: error claro en vez de una excepción críptica', async () => {
    const servicio = conRespuestaFalsa('esto no es json{{{');
    await expect(servicio.analizarFoto(Buffer.from('foto'), 'image/jpeg')).rejects.toThrow(/JSON válido/);
  });

  it('respuesta vacía: error claro', async () => {
    const servicio = conRespuestaFalsa(undefined);
    await expect(servicio.analizarFoto(Buffer.from('foto'), 'image/jpeg')).rejects.toThrow(/no devolvió contenido/);
  });
});
describe('GeminiService.sugerirUmbral (sin red real)', () => {
  const ficha: any = {
    nombre: 'Torre Norte', tipo: 'Torre', latitud: -33.4, longitud: -70.6, material: 'Acero', altura_m: 40,
    anio_construccion: 1998, estado_conservacion: 'Regular', viento_diseno_kmh: 120, descripcion_tecnica: null,
  };

  it('respuesta válida: devuelve enteros y la justificación', async () => {
    const s = conRespuestaFalsa(JSON.stringify({ viento_max_kmh: 62.4, lluvia_max_mm: 25, justificacion: 'Torre alta y antigua.' }));
    const r = await s.sugerirUmbral(ficha);
    expect(r).toMatchObject({ viento_max_kmh: 62, lluvia_max_mm: 25, justificacion: 'Torre alta y antigua.' });
    expect(r.modelo).toBeTruthy();
  });

  it('valores fuera de rango: se rechazan', async () => {
    const s = conRespuestaFalsa(JSON.stringify({ viento_max_kmh: 900, lluvia_max_mm: 25, justificacion: 'x' }));
    await expect(s.sugerirUmbral(ficha)).rejects.toThrow(/fuera de rango/);
  });

  it('JSON malformado: error claro', async () => {
    await expect(conRespuestaFalsa('no{json').sugerirUmbral(ficha)).rejects.toThrow(/JSON válido/);
  });

  it('el prompt incluye los datos de la ficha', async () => {
    const generateContent = vi.fn(async () => ({ text: JSON.stringify({ viento_max_kmh: 60, lluvia_max_mm: 20, justificacion: 'ok' }) }));
    const s = new GeminiService();
    (s as any).cliente = { models: { generateContent } };
    await s.sugerirUmbral(ficha);
    const texto = (generateContent.mock.calls[0] as any)[0].contents[0].text;
    expect(texto).toContain('Torre Norte');
    expect(texto).toContain('Acero');
    expect(texto).toContain('120 km/h');
  });

  it('sin clave: error claro', async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(new GeminiService().sugerirUmbral(ficha)).rejects.toThrow('GEMINI_API_KEY');
  });
});
