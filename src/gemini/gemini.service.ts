import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI, Type } from '@google/genai';
import { NivelDano } from '../diagnosticos/diagnostico.entity';

export interface ResultadoAnalisisIA {
  nivel_dano: NivelDano;
  payload_ia_json: string;
}

// Le pedimos a Gemini SOLO estos dos campos, en JSON estricto (nada de texto libre
// alrededor): así el resultado se puede guardar y mostrar sin tener que interpretarlo.
const ESQUEMA_RESPUESTA = {
  type: Type.OBJECT,
  properties: {
    nivel_dano: { type: Type.STRING, enum: Object.values(NivelDano) },
    justificacion: { type: Type.STRING },
  },
  required: ['nivel_dano', 'justificacion'],
};

const INSTRUCCION = `Eres un ingeniero estructural que audita fotografías de infraestructura física
(torres, puentes, antenas, silos, bodegas, etc.) para un sistema de gestión de riesgos.

Analiza la fotografía adjunta y clasifica el nivel de daño visible en EXACTAMENTE uno de estos
tres valores:
- SIN_DANO: la estructura se ve en condiciones normales, sin daño visible.
- DANO_MODERADO: hay daño visible (grietas, corrosión, deformación) pero no compromete la
  integridad estructural de inmediato.
- DANO_CRITICO: hay daño severo que representa un riesgo inminente (colapso parcial, grietas
  estructurales mayores, corrosión avanzada en elementos de carga, etc.).

Responde solo con el JSON pedido. No agregues texto fuera del JSON.`;

// Errores TEMPORALES de Google (sobrecarga, límite de uso, caída momentánea):
// vale la pena reintentar. Los demás (clave inválida, imagen rechazada) no.
const CODIGOS_TRANSITORIOS = [429, 500, 502, 503, 504];
const INTENTOS_POR_MODELO = 3;

// ¿Vale la pena volver a intentar más tarde? Sobrecarga o límite de uso de Google, o
// una caída de red: sí. Una clave inválida o una imagen rechazada: no.
export function esErrorTransitorio(error: any): boolean {
  if (CODIGOS_TRANSITORIOS.includes(Number(error?.status))) return true;
  return ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED'].includes(error?.code ?? error?.cause?.code);
}
const ESPERA_BASE_MS = 2000; // 2 s, 4 s, ... entre intentos
const esperar = (ms: number) => new Promise(r => setTimeout(r, ms));

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly cliente: GoogleGenAI | null;
  private readonly modelo = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  // Si el modelo principal sigue saturado tras los reintentos, se prueba este.
  private readonly modeloRespaldo = process.env.GEMINI_MODEL_RESPALDO || 'gemini-flash-lite-latest';

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    // Si falta la clave, dejamos el cliente en null: analizarFoto() lo detecta y
    // lanza un error claro, que InspeccionesService convierte en estado ERROR
    // (en vez de tumbar el backend completo al arrancar).
    this.cliente = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  async analizarFoto(buffer: Buffer, mime: string): Promise<ResultadoAnalisisIA> {
    if (!this.cliente) {
      throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }

    const modelos = [this.modelo];
    if (this.modeloRespaldo && this.modeloRespaldo !== this.modelo) modelos.push(this.modeloRespaldo);

    let respuesta: any;
    let modeloUsado = this.modelo;
    let ultimoError: any;
    exterior: for (const modelo of modelos) {
      for (let intento = 1; intento <= INTENTOS_POR_MODELO; intento++) {
        try {
          respuesta = await this.cliente.models.generateContent({
            model: modelo,
            contents: [
              { inlineData: { mimeType: mime, data: buffer.toString('base64') } },
              { text: INSTRUCCION },
            ],
            config: {
              responseMimeType: 'application/json',
              responseSchema: ESQUEMA_RESPUESTA,
            },
          });
          modeloUsado = modelo;
          break exterior;
        } catch (error: any) {
          ultimoError = error;
          if (!CODIGOS_TRANSITORIOS.includes(Number(error?.status))) throw error; // no es temporal
          this.logger.warn(`Gemini (${modelo}) respondió ${error.status}; intento ${intento}/${INTENTOS_POR_MODELO}.`);
          if (intento < INTENTOS_POR_MODELO) await esperar(ESPERA_BASE_MS * 2 ** (intento - 1));
        }
      }
    }
    if (!respuesta) throw ultimoError;

    const texto = respuesta.text;
    if (!texto) {
      throw new Error('Gemini no devolvió contenido para esta fotografía.');
    }

    let datos: any;
    try {
      datos = JSON.parse(texto);
    } catch {
      throw new Error('La respuesta de Gemini no es un JSON válido.');
    }

    // Verificación extra: aunque el esquema ya restringe el valor, confirmamos
    // que corresponda a nuestro enum antes de guardarlo en la base de datos.
    if (!Object.values(NivelDano).includes(datos.nivel_dano)) {
      throw new Error(`Gemini devolvió un nivel de daño no reconocido: ${datos.nivel_dano}`);
    }

    this.logger.log(`Análisis completado: ${datos.nivel_dano}`);
    return {
      nivel_dano: datos.nivel_dano,
      payload_ia_json: JSON.stringify({
        modelo: modeloUsado,
        nivel_dano: datos.nivel_dano,
        justificacion: datos.justificacion,
        analizado_en: new Date().toISOString(),
      }),
    };
  }
}
