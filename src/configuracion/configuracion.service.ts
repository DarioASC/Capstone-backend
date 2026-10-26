import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { ConfiguracionApi } from './configuracion.entity';

export interface DefinicionClave {
  etiqueta: string;
  grupo: 'Gemini' | 'Clima' | 'Sismos';
  secreto: boolean;
  tipo: 'texto' | 'numero';
  min?: number;
  max?: number;
  ayuda?: string;
}

// Lista cerrada: solo estas claves se pueden leer o escribir desde el panel.
export const CLAVES: Record<string, DefinicionClave> = {
  GEMINI_API_KEY: { etiqueta: 'Clave de la API de Gemini', grupo: 'Gemini', secreto: true, tipo: 'texto', ayuda: 'Se obtiene en Google AI Studio.' },
  GEMINI_MODEL: { etiqueta: 'Modelo principal', grupo: 'Gemini', secreto: false, tipo: 'texto', ayuda: 'Por defecto: gemini-flash-latest' },
  GEMINI_MODEL_RESPALDO: { etiqueta: 'Modelo de respaldo', grupo: 'Gemini', secreto: false, tipo: 'texto', ayuda: 'Se usa si el principal está saturado. Por defecto: gemini-flash-lite-latest' },
  CLIMA_API_KEY: { etiqueta: 'Clave de la API del clima (opcional)', grupo: 'Clima', secreto: true, tipo: 'texto', ayuda: 'Open-Meteo gratuito no la necesita. Solo si contrataste su plan comercial.' },
  SISMOS_MAGNITUD_MIN: { etiqueta: 'Magnitud mínima del sismo', grupo: 'Sismos', secreto: false, tipo: 'numero', min: 1, max: 9, ayuda: 'Por defecto: 4.5' },
  SISMOS_RADIO_KM: { etiqueta: 'Radio de búsqueda (km)', grupo: 'Sismos', secreto: false, tipo: 'numero', min: 1, max: 2000, ayuda: 'Por defecto: 150' },
  SISMOS_VENTANA_HORAS: { etiqueta: 'Ventana de tiempo (horas)', grupo: 'Sismos', secreto: false, tipo: 'numero', min: 1, max: 72, ayuda: 'Sismos de las últimas N horas. Por defecto: 6' },
};

export function enmascarar(valor: string): string {
  return valor.length <= 4 ? '••••' : '••••••' + valor.slice(-4);
}

@Injectable()
export class ConfiguracionService {
  private readonly logger = new Logger(ConfiguracionService.name);
  private cache: Map<string, ConfiguracionApi> | null = null;
  // Reemplazable en pruebas para no llamar a Gemini de verdad.
  crearClienteGemini = (apiKey: string): { models: { generateContent: (a: any) => Promise<any> } } => new GoogleGenAI({ apiKey }) as any;

  constructor(@InjectRepository(ConfiguracionApi) private repo: Repository<ConfiguracionApi>) {}

  // ---- cifrado de secretos (AES-256-GCM) ----
  private llaveMaestra(): Buffer {
    const base = process.env.SECRETS_KEY || process.env.JWT_SECRET;
    if (!base) throw new BadRequestException('Falta SECRETS_KEY (o JWT_SECRET) en el servidor: sin ella no se pueden guardar claves de forma segura.');
    return createHash('sha256').update(base).digest();
  }

  cifrar(texto: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.llaveMaestra(), iv);
    const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), datos.toString('base64')].join(':');
  }

  descifrar(guardado: string): string | undefined {
    try {
      const [v, iv, tag, datos] = guardado.split(':');
      if (v !== 'v1') return undefined;
      const d = createDecipheriv('aes-256-gcm', this.llaveMaestra(), Buffer.from(iv, 'base64'));
      d.setAuthTag(Buffer.from(tag, 'base64'));
      return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
    } catch {
      this.logger.error('No se pudo descifrar un ajuste guardado (¿cambió SECRETS_KEY/JWT_SECRET?). Se ignora y se usa el .env.');
      return undefined;
    }
  }

  // ---- lectura ----
  private async cargar(): Promise<Map<string, ConfiguracionApi>> {
    if (!this.cache) this.cache = new Map((await this.repo.find()).map(f => [f.clave, f]));
    return this.cache;
  }

  private valorDePanel(fila?: ConfiguracionApi): string | undefined {
    if (!fila) return undefined;
    return fila.secreto ? this.descifrar(fila.valor) : fila.valor;
  }

  // Valor efectivo: lo del panel; si no hay, lo del .env; si no, undefined.
  async obtener(clave: string): Promise<string | undefined> {
    const delPanel = this.valorDePanel((await this.cargar()).get(clave));
    if (delPanel !== undefined && delPanel !== '') return delPanel;
    return process.env[clave] || undefined;
  }

  async obtenerNumero(clave: string, porDefecto: number): Promise<number> {
    const n = Number(await this.obtener(clave));
    return Number.isFinite(n) && n > 0 ? n : porDefecto;
  }

  // Lo que ve el panel: los secretos siempre enmascarados.
  async listar() {
    const filas = await this.cargar();
    return Object.entries(CLAVES).map(([clave, def]) => {
      const delPanel = this.valorDePanel(filas.get(clave));
      const delEntorno = process.env[clave] || undefined;
      const origen = delPanel ? 'panel' : delEntorno ? 'entorno' : 'sin configurar';
      const efectivo = delPanel ?? delEntorno;
      return {
        clave, etiqueta: def.etiqueta, grupo: def.grupo, secreto: def.secreto, tipo: def.tipo, ayuda: def.ayuda ?? null,
        origen,
        valor: efectivo === undefined ? null : def.secreto ? enmascarar(efectivo) : efectivo,
      };
    });
  }

  // ---- escritura ----
  // `cambios`: clave -> nuevo valor. Texto vacío o null borra el ajuste del panel (vuelve al .env).
  async actualizar(cambios: Record<string, any>) {
    if (!cambios || typeof cambios !== 'object' || Array.isArray(cambios)) {
      throw new BadRequestException('Formato inválido.');
    }
    const aGuardar: ConfiguracionApi[] = [];
    const aBorrar: string[] = [];
    for (const [clave, bruto] of Object.entries(cambios)) {
      const def = CLAVES[clave];
      if (!def) throw new BadRequestException(`El ajuste "${clave}" no existe.`);
      if (bruto === null || bruto === undefined || String(bruto).trim() === '') { aBorrar.push(clave); continue; }
      const texto = String(bruto).trim();
      if (texto.length > 500) throw new BadRequestException(`"${def.etiqueta}" es demasiado largo.`);
      if (def.tipo === 'numero') {
        const n = Number(texto);
        if (!Number.isFinite(n) || n < (def.min ?? 0) || n > (def.max ?? Infinity)) {
          throw new BadRequestException(`"${def.etiqueta}" debe ser un número entre ${def.min} y ${def.max}.`);
        }
      }
      const fila = new ConfiguracionApi();
      fila.clave = clave; fila.secreto = def.secreto;
      fila.valor = def.secreto ? this.cifrar(texto) : texto;
      aGuardar.push(fila);
    }
    if (aGuardar.length) await this.repo.save(aGuardar);
    if (aBorrar.length) await this.repo.delete(aBorrar);
    this.cache = null;
    this.logger.log(`Configuración actualizada: ${[...aGuardar.map(f => f.clave), ...aBorrar].join(', ')}.`);
    return this.listar();
  }

  // Prueba una clave de Gemini (la escrita en el formulario o, si no hay, la vigente) con una llamada mínima.
  async probarGemini(apiKeyNueva?: string) {
    const apiKey = (apiKeyNueva ?? '').trim() || await this.obtener('GEMINI_API_KEY');
    if (!apiKey) throw new BadRequestException('No hay ninguna clave de Gemini para probar.');
    const modelo = (await this.obtener('GEMINI_MODEL')) || 'gemini-flash-latest';
    try {
      const r = await this.crearClienteGemini(apiKey).models.generateContent({ model: modelo, contents: [{ text: 'Responde solo: OK' }] });
      if (!r?.text) return { ok: false, mensaje: 'Gemini respondió, pero sin contenido.' };
      return { ok: true, mensaje: `Conexión correcta con ${modelo}.` };
    } catch (error: any) {
      const status = Number(error?.status);
      this.logger.warn(`Prueba de Gemini fallida (HTTP ${status || '?'}).`);
      if (status === 400 || status === 401 || status === 403) return { ok: false, mensaje: 'Gemini rechazó la clave. Revisa que esté bien copiada y habilitada.' };
      if (status === 404) return { ok: false, mensaje: `El modelo "${modelo}" no existe o no está disponible para esta clave.` };
      if (status === 429) return { ok: true, mensaje: 'La clave es válida, pero el límite de uso está agotado por ahora.' };
      return { ok: false, mensaje: 'No se pudo contactar a Gemini ahora. Intenta de nuevo en unos minutos.' };
    }
  }
}
