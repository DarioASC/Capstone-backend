import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import sharp from 'sharp';
import { Estructura } from '../estructuras/estructura.entity';
import { Alerta } from '../alertas/alerta.entity';
import { Inspeccion } from '../inspecciones/inspeccion.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Actor, veTodo, puedeVerEmpresa } from '../auth/actor';
import { pdfEstructura, pdfGeneral, etiquetaNivel, FotoReporte } from './pdf-reporte';

const MAX_ALERTAS = 50;
const MAX_INSPECCIONES = 30;
const MAX_FOTOS = 6;

export type FormatoReporte = 'pdf' | 'json';
export interface ArchivoReporte { buffer: Buffer; mime: string; nombre: string }

const dos = (n: number) => String(n).padStart(2, '0');
const sello = () => { const d = new Date(); return `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}`; };

@Injectable()
export class ReportesService {
  private readonly logger = new Logger(ReportesService.name);

  constructor(
    @InjectRepository(Estructura) private estructurasRepo: Repository<Estructura>,
    @InjectRepository(Alerta) private alertasRepo: Repository<Alerta>,
    @InjectRepository(Inspeccion) private inspeccionesRepo: Repository<Inspeccion>,
    @InjectRepository(Usuario) private usuariosRepo: Repository<Usuario>,
    private almacenamiento: AlmacenamientoService,
  ) {}

  validarFormato(valor: any): FormatoReporte {
    const f = String(valor ?? 'pdf').toLowerCase();
    if (f !== 'pdf' && f !== 'json') throw new BadRequestException('El formato debe ser "pdf" o "json".');
    return f;
  }

  private async nombreDe(actor: Actor): Promise<string> {
    const u = await this.usuariosRepo.findOne({ where: { id: actor.userId } });
    return u?.nombre ?? 'Usuario';
  }

  // ---------- Reporte de UNA estructura ----------
  async datosEstructura(id: number, actor: Actor) {
    const estructura = await this.estructurasRepo.findOne({
      where: { id, activo: true },
      relations: { tipo_estructura: true, empresa: true },
    });
    // 404 (y no 403) si es de otra empresa: no se revela que existe.
    if (!estructura || !puedeVerEmpresa(actor, estructura.empresa?.id)) {
      throw new NotFoundException('Estructura no encontrada.');
    }

    const alertas = await this.alertasRepo.find({
      where: { estructura: { id } }, order: { fecha_emision: 'DESC' }, take: MAX_ALERTAS,
    });
    const totalAlertas = await this.alertasRepo.count({ where: { estructura: { id } } });
    const inspecciones = await this.inspeccionesRepo.find({
      where: { estructura: { id } },
      relations: { usuario: true, diagnostico: { validado_por: true } },
      order: { fecha: 'DESC', id: 'DESC' },
      take: MAX_INSPECCIONES,
    });
    const totalInspecciones = await this.inspeccionesRepo.count({ where: { estructura: { id } } });

    const filas = inspecciones.map(i => {
      let justificacion: string | null = null;
      if (i.diagnostico?.payload_ia_json) {
        try { const p = JSON.parse(i.diagnostico.payload_ia_json); if (typeof p.justificacion === 'string') justificacion = p.justificacion; } catch { /* payload corrupto: se omite */ }
      }
      return {
        inspeccion_id: i.id,
        fecha: i.fecha,
        inspector: i.usuario?.nombre ?? null,
        estado_procesamiento: i.estado_procesamiento,
        nivel_dano: i.diagnostico?.nivel_dano ?? null,
        validacion_manual: !!i.diagnostico?.validacion_manual,
        validado_por: i.diagnostico?.validado_por?.nombre ?? null,
        justificacion,
        tiene_imagen: !!i.imagen_url,
        // Las fotos se piden por este endpoint (exige sesión y filtra por empresa).
        imagen: i.imagen_url ? `/inspecciones/${i.id}/imagen` : null,
      };
    });

    const porNivel = { SIN_DANO: 0, DANO_MODERADO: 0, DANO_CRITICO: 0 };
    for (const f of filas) if (f.nivel_dano) porNivel[f.nivel_dano as keyof typeof porNivel]++;

    return {
      generado_en: new Date().toISOString(),
      generado_por: await this.nombreDe(actor),
      estructura: {
        id: estructura.id,
        nombre: estructura.nombre,
        tipo: estructura.tipo_estructura?.nombre ?? null,
        empresa: estructura.empresa?.nombre ?? null,
        latitud: estructura.latitud,
        longitud: estructura.longitud,
        estado_riesgo: estructura.estado_riesgo,
      },
      resumen: {
        total_alertas: totalAlertas,
        total_inspecciones: totalInspecciones,
        por_nivel: porNivel,
        ultimo_nivel: filas.find(f => f.nivel_dano)?.nivel_dano ?? null,
        nota: totalAlertas > MAX_ALERTAS || totalInspecciones > MAX_INSPECCIONES
          ? `Se muestran las ${MAX_ALERTAS} alertas y las ${MAX_INSPECCIONES} inspecciones más recientes.` : null,
      },
      alertas: alertas.map(a => ({ id: a.id, fecha: a.fecha_emision, descripcion: a.descripcion })),
      inspecciones: filas,
    };
  }

  private async fotosPara(datos: any): Promise<FotoReporte[]> {
    const fotos: FotoReporte[] = [];
    const candidatas = datos.inspecciones.filter((i: any) => i.tiene_imagen).slice(0, MAX_FOTOS);
    for (const i of candidatas) {
      try {
        const insp = await this.inspeccionesRepo.findOne({ where: { id: i.inspeccion_id } });
        if (!insp?.imagen_url) continue;
        const original = await this.almacenamiento.leerBuffer(insp.imagen_url);
        // Se reduce la foto para que el PDF no pese decenas de MB.
        const chica = await sharp(original).rotate().resize({ width: 900, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
        fotos.push({ buffer: chica, leyenda: `${new Date(i.fecha).toLocaleDateString('es-CL')} — ${etiquetaNivel(i.nivel_dano)}` });
      } catch (e: any) {
        this.logger.warn(`Reporte: se omitió la foto de la inspección ${i.inspeccion_id}: ${e?.message}`);
      }
    }
    return fotos;
  }

  async reporteEstructura(id: number, formato: FormatoReporte, actor: Actor): Promise<ArchivoReporte> {
    const datos = await this.datosEstructura(id, actor);
    const base = `reporte-estructura-${id}-${sello()}`;
    if (formato === 'json') {
      return { buffer: Buffer.from(JSON.stringify(datos, null, 2), 'utf8'), mime: 'application/json; charset=utf-8', nombre: `${base}.json` };
    }
    return { buffer: await pdfEstructura(datos, await this.fotosPara(datos)), mime: 'application/pdf', nombre: `${base}.pdf` };
  }

  // ---------- Reporte consolidado ----------
  // El equipo interno puede acotarlo a una empresa (?empresa_id=); un usuario externo
  // siempre queda limitado a SU empresa, no importa lo que pida.
  async datosGeneral(actor: Actor, empresaId?: any) {
    let empresa: number | null = null;
    if (!veTodo(actor)) {
      if (actor.empresa_id == null) empresa = -1; // sin empresa: no ve nada
      else empresa = actor.empresa_id;
    } else if (empresaId !== undefined && empresaId !== '') {
      const n = Number(empresaId);
      if (!Number.isInteger(n) || n <= 0) throw new BadRequestException('La empresa indicada no es válida.');
      empresa = n;
    }

    const estructuras = await this.estructurasRepo.find({
      where: empresa === null ? { activo: true } : { activo: true, empresa: { id: empresa } },
      relations: { tipo_estructura: true, empresa: true },
      order: { nombre: 'ASC' },
    });
    const ids = estructuras.map(e => e.id);

    const alertas = ids.length
      ? await this.alertasRepo.createQueryBuilder('a').select('a.estructura_id', 'estructura_id').addSelect('COUNT(*)', 'n')
          .where('a.estructura_id IN (:...ids)', { ids }).groupBy('a.estructura_id').getRawMany()
      : [];
    const inspecciones = ids.length
      ? await this.inspeccionesRepo.find({
          where: { estructura: { id: In(ids) } }, relations: { estructura: true, diagnostico: true },
          order: { fecha: 'DESC', id: 'DESC' },
        })
      : [];

    const alertasPor = new Map<number, number>(alertas.map((r: any) => [Number(r.estructura_id), Number(r.n)]));
    const inspPor = new Map<number, Inspeccion[]>();
    for (const i of inspecciones) {
      const k = i.estructura.id;
      (inspPor.get(k) ?? inspPor.set(k, []).get(k)!).push(i);
    }

    const filas = estructuras.map(e => {
      const insp = inspPor.get(e.id) ?? [];
      return {
        id: e.id,
        nombre: e.nombre,
        tipo: e.tipo_estructura?.nombre ?? null,
        empresa: e.empresa?.nombre ?? null,
        estado_riesgo: e.estado_riesgo,
        alertas: alertasPor.get(e.id) ?? 0,
        inspecciones: insp.length,
        ultimo_nivel: insp.find(i => i.diagnostico)?.diagnostico?.nivel_dano ?? null,
      };
    });

    const nombreEmpresa = empresa !== null && empresa > 0 ? (estructuras[0]?.empresa?.nombre ?? `Empresa ${empresa}`) : null;
    return {
      generado_en: new Date().toISOString(),
      generado_por: await this.nombreDe(actor),
      alcance: nombreEmpresa ? `Empresa: ${nombreEmpresa}` : (veTodo(actor) ? 'Todas las empresas' : 'Sin empresa asignada'),
      resumen: {
        total_estructuras: filas.length,
        en_riesgo: filas.filter(f => f.estado_riesgo === 'En Riesgo').length,
        total_alertas: filas.reduce((a, f) => a + f.alertas, 0),
        total_inspecciones: filas.reduce((a, f) => a + f.inspecciones, 0),
        con_dano_critico: filas.filter(f => f.ultimo_nivel === 'DANO_CRITICO').length,
      },
      estructuras: filas,
    };
  }

  async reporteGeneral(formato: FormatoReporte, actor: Actor, empresaId?: any): Promise<ArchivoReporte> {
    const datos = await this.datosGeneral(actor, empresaId);
    const base = `reporte-general-${sello()}`;
    if (formato === 'json') {
      return { buffer: Buffer.from(JSON.stringify(datos, null, 2), 'utf8'), mime: 'application/json; charset=utf-8', nombre: `${base}.json` };
    }
    return { buffer: await pdfGeneral(datos), mime: 'application/pdf', nombre: `${base}.pdf` };
  }
}
