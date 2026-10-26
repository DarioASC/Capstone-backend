import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfiguracionService } from '../configuracion/configuracion.service';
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


// ---------- Sugerencia de umbral por estructura ----------
export interface FichaParaIA {
  nombre: string;
  tipo: string | null;
  latitud: number;
  longitud: number;
  material: string | null;
  altura_m: number | null;
  anio_construccion: number | null;
  estado_conservacion: string | null;
  viento_diseno_kmh: number | null;
  descripcion_tecnica: string | null;
}

export interface SugerenciaUmbral {
  viento_max_kmh: number;
  lluvia_max_mm: number;
  justificacion: string;
  modelo: string;
}

const ESQUEMA_UMBRAL = {
  type: Type.OBJECT,
  properties: {
    viento_max_kmh: { type: Type.INTEGER },
    lluvia_max_mm: { type: Type.INTEGER },
    justificacion: { type: Type.STRING },
  },
  required: ['viento_max_kmh', 'lluvia_max_mm', 'justificacion'],
};

function construirPromptUmbral(f: FichaParaIA): string {
  const dato = (v: unknown, unidad = '') => (v === null || v === undefined || v === '' ? 'no informado' : `${v}${unidad}`);
  return `Eres un ingeniero estructural especialista en cargas de viento y lluvia sobre infraestructura en Chile.
Un sistema de gestión de riesgos necesita un UMBRAL DE ALERTA para UNA estructura concreta: los valores de
viento y lluvia a partir de los cuales conviene avisar al administrador para que tome precauciones.

Datos de la estructura:
- Nombre: ${f.nombre}
- Tipo: ${dato(f.tipo)}
- Ubicación: latitud ${f.latitud}, longitud ${f.longitud}
- Material: ${dato(f.material)}
- Altura: ${dato(f.altura_m, ' m')}
- Año de construcción: ${dato(f.anio_construccion)}
- Estado de conservación: ${dato(f.estado_conservacion)}
- Viento de diseño según plano o ingeniero: ${dato(f.viento_diseno_kmh, ' km/h')}
- Descripción técnica: ${dato(f.descripcion_tecnica)}

Criterios:
- El umbral debe ser PRUDENTE: claramente inferior al nivel que podría causar daño, para dar tiempo de reacción.
- Más altura implica más exposición al viento. Mayor antigüedad o peor estado de conservación implican un umbral más bajo.
- Si existe viento de diseño, el umbral de viento debe quedar claramente por debajo de ese valor.
- La lluvia se mide como milímetros de precipitación informados por el proveedor meteorológico en el momento de la consulta (aprox. una hora).
- Si faltan datos, usa supuestos prudentes y dilo en la justificación.
- viento_max_kmh: entero entre 20 y 200. lluvia_max_mm: entero entre 5 y 200.
- justificacion: en español, máximo 500 caracteres, indicando qué datos pesaron y qué supuestos hiciste.
Responde solo con el JSON pedido.`;
}

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private cliente: GoogleGenAI | null;
  private claveUsada: string | undefined;
  private readonly modelo = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  // Si el modelo principal sigue saturado tras los reintentos, se prueba este.
  private readonly modeloRespaldo = process.env.GEMINI_MODEL_RESPALDO || 'gemini-flash-lite-latest';

  // `config` es opcional: con él, la clave y los modelos pueden cambiarse desde el panel sin reiniciar.
  constructor(@Optional() private readonly config?: ConfiguracionService) {
    const apiKey = process.env.GEMINI_API_KEY;
    this.claveUsada = apiKey;
    // Si falta la clave, dejamos el cliente en null: analizarFoto() lo detecta y
    // lanza un error claro, que InspeccionesService convierte en estado ERROR
    // (en vez de tumbar el backend completo al arrancar).
    this.cliente = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  async analizarFoto(buffer: Buffer, mime: string): Promise<ResultadoAnalisisIA> {
    const { respuesta, modeloUsado } = await this.generarConReintentos(
      [
        { inlineData: { mimeType: mime, data: buffer.toString('base64') } },
        { text: INSTRUCCION },
      ],
      { responseMimeType: 'application/json', responseSchema: ESQUEMA_RESPUESTA },
    );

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

  // La clave puede cambiar desde el panel: se recrea el cliente solo si cambió.
  private async resolverCliente(): Promise<GoogleGenAI | null> {
    if (!this.config) return this.cliente;
    const clave = await this.config.obtener('GEMINI_API_KEY');
    if (clave !== this.claveUsada) {
      this.cliente = clave ? new GoogleGenAI({ apiKey: clave }) : null;
      this.claveUsada = clave;
    }
    return this.cliente;
  }

  // Llama a Gemini con reintentos ante errores temporales y, si el modelo principal sigue
  // saturado, prueba el de respaldo. Lo usan tanto el análisis de fotos como las sugerencias.
  private async generarConReintentos(contents: any[], config: any): Promise<{ respuesta: any; modeloUsado: string }> {
    const cliente = await this.resolverCliente();
    if (!cliente) {
      throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }
    const principal = (await this.config?.obtener('GEMINI_MODEL')) || this.modelo;
    const respaldo = (await this.config?.obtener('GEMINI_MODEL_RESPALDO')) || this.modeloRespaldo;
    const modelos = [principal];
    if (respaldo && respaldo !== principal) modelos.push(respaldo);

    let ultimoError: any;
    for (const modelo of modelos) {
      for (let intento = 1; intento <= INTENTOS_POR_MODELO; intento++) {
        try {
          const respuesta = await cliente.models.generateContent({ model: modelo, contents, config });
          return { respuesta, modeloUsado: modelo };
        } catch (error: any) {
          ultimoError = error;
          if (!CODIGOS_TRANSITORIOS.includes(Number(error?.status))) throw error; // no es temporal
          this.logger.warn(`Gemini (${modelo}) respondió ${error.status}; intento ${intento}/${INTENTOS_POR_MODELO}.`);
          if (intento < INTENTOS_POR_MODELO) await esperar(ESPERA_BASE_MS * 2 ** (intento - 1));
        }
      }
    }
    throw ultimoError;
  }

  // Sugiere un umbral de viento y lluvia para UNA estructura a partir de su ficha técnica.
  // Es solo una ayuda: quien lo recibe decide si lo acepta, lo corrige o lo descarta.
  async sugerirUmbral(ficha: FichaParaIA): Promise<SugerenciaUmbral> {
    const { respuesta, modeloUsado } = await this.generarConReintentos(
      [{ text: construirPromptUmbral(ficha) }],
      { responseMimeType: 'application/json', responseSchema: ESQUEMA_UMBRAL },
    );
    const texto = respuesta.text;
    if (!texto) throw new Error('Gemini no devolvió contenido para la sugerencia.');
    let datos: any;
    try { datos = JSON.parse(texto); } catch { throw new Error('La respuesta de Gemini no es un JSON válido.'); }

    const viento = Math.round(Number(datos.viento_max_kmh));
    const lluvia = Math.round(Number(datos.lluvia_max_mm));
    if (!Number.isFinite(viento) || viento < 1 || viento > 400 || !Number.isFinite(lluvia) || lluvia < 1 || lluvia > 1000) {
      throw new Error('Gemini devolvió valores de umbral fuera de rango.');
    }
    this.logger.log(`Sugerencia de umbral generada (${modeloUsado}): viento ${viento} km/h, lluvia ${lluvia} mm.`);
    return { viento_max_kmh: viento, lluvia_max_mm: lluvia, justificacion: String(datos.justificacion ?? '').slice(0, 800), modelo: modeloUsado };
  }
}
