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