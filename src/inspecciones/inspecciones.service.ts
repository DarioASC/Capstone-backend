import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Inspeccion, EstadoInspeccion } from './inspeccion.entity';
import { Estructura } from '../estructuras/estructura.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { NivelDano } from '../diagnosticos/diagnostico.entity';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { detectarTipoImagen, mimePorClave } from '../almacenamiento/tipo-imagen';
import { GeminiService } from '../gemini/gemini.service';
import { Diagnostico } from '../diagnosticos/diagnostico.entity';
import { Logger } from '@nestjs/common';

// Lo mínimo que usamos del archivo que entrega multer (memoria).
export interface ArchivoSubido {
  buffer: Buffer;
  size: number;
  originalname: string;
  mimetype: string;
}

const LIMITE_POR_DEFECTO = 20;
const LIMITE_MAXIMO = 100;

@Injectable()
export class InspeccionesService {
  constructor(
    @InjectRepository(Inspeccion)
    private repo: Repository<Inspeccion>,
    @InjectRepository(Estructura)
    private estructurasRepo: Repository<Estructura>,
    @InjectRepository(Diagnostico)
    private diagnosticosRepo: Repository<Diagnostico>,
    private almacenamiento: AlmacenamientoService,
    private gemini: GeminiService,
  ) {}

  private readonly logger = new Logger(InspeccionesService.name);

  // Nunca devolvemos la entidad tal cual (Usuario incluye password_hash) ni la
  // clave interna del archivo: solo indicamos si hay foto y se pide por su endpoint.
  private aVista(i: Inspeccion) {
    return {
      id: i.id,
      fecha: i.fecha,
      tiene_imagen: !!i.imagen_url,
      estado_procesamiento: i.estado_procesamiento,
      usuario: i.usuario ? { id: i.usuario.id, nombre: i.usuario.nombre } : null,
      estructura: i.estructura ? { id: i.estructura.id, nombre: i.estructura.nombre } : null,
      diagnostico: i.diagnostico
        ? {
            id: i.diagnostico.id,
            nivel_dano: i.diagnostico.nivel_dano,
            validacion_manual: i.diagnostico.validacion_manual,
            validado_por: i.diagnostico.validado_por ? i.diagnostico.validado_por.nombre : null,
          }
        : null,
    };
  }

  // ---------- Filtros del historial (RF10) ----------

  private entero(valor: any, nombre: string): number | undefined {
    if (valor === undefined || valor === '') return undefined;
    const n = Number(valor);
    if (!Number.isInteger(n) || n <= 0) {
      throw new BadRequestException(`El filtro "${nombre}" no es válido.`);
    }
    return n;
  }

  // Acepta YYYY-MM-DD. `hasta` se interpreta hasta el último instante de ese día.
  private fecha(valor: any, nombre: string, finDeDia: boolean): Date | undefined {
    if (valor === undefined || valor === '') return undefined;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor));
    if (!m) {
      throw new BadRequestException(`${nombre} debe tener formato AAAA-MM-DD.`);
    }
    const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const d = finDeDia ? new Date(anio, mes - 1, dia, 23, 59, 59, 999) : new Date(anio, mes - 1, dia, 0, 0, 0, 0);
    // Rechaza fechas imposibles como 2026-02-31 (JS las "corrige" a marzo).
    if (d.getFullYear() !== anio || d.getMonth() !== mes - 1 || d.getDate() !== dia) {
      throw new BadRequestException(`${nombre} no es una fecha válida.`);
    }
    return d;
  }

  async listar(q: any) {
    const desde = this.fecha(q?.desde, 'La fecha "desde"', false);
    const hasta = this.fecha(q?.hasta, 'La fecha "hasta"', true);
    if (desde && hasta && desde > hasta) {
      throw new BadRequestException('La fecha "desde" no puede ser posterior a "hasta".');
    }
    const estructuraId = this.entero(q?.estructura_id, 'estructura');
    const usuarioId = this.entero(q?.usuario_id, 'inspector');
    const pagina = this.entero(q?.pagina, 'página') ?? 1;
    const limite = Math.min(this.entero(q?.limite, 'límite') ?? LIMITE_POR_DEFECTO, LIMITE_MAXIMO);

    const nivel = q?.nivel_dano ? String(q.nivel_dano) : undefined;
    if (nivel && !Object.values(NivelDano).includes(nivel as NivelDano)) {
      throw new BadRequestException('Nivel de daño inválido.');
    }
    const estado = q?.estado ? String(q.estado) : undefined;
    if (estado && !Object.values(EstadoInspeccion).includes(estado as EstadoInspeccion)) {
      throw new BadRequestException('Estado de procesamiento inválido.');
    }

    // addSelect de columnas concretas: así ni siquiera se lee password_hash desde la BD.
    const qb = this.repo
      .createQueryBuilder('i')
      .leftJoin('i.usuario', 'u').addSelect(['u.id', 'u.nombre'])
      .leftJoin('i.estructura', 'e').addSelect(['e.id', 'e.nombre'])
      .leftJoinAndSelect('i.diagnostico', 'd')
      .leftJoinAndSelect('d.validado_por', 'vp')
      .orderBy('i.fecha', 'DESC')
      .addOrderBy('i.id', 'DESC');

    if (desde) qb.andWhere('i.fecha >= :desde', { desde });
    if (hasta) qb.andWhere('i.fecha <= :hasta', { hasta });
    if (estructuraId) qb.andWhere('e.id = :estructuraId', { estructuraId });
    if (usuarioId) qb.andWhere('u.id = :usuarioId', { usuarioId });
    if (nivel) qb.andWhere('d.nivel_dano = :nivel', { nivel });
    if (estado) qb.andWhere('i.estado_procesamiento = :estado', { estado });

    const [filas, total] = await qb.skip((pagina - 1) * limite).take(limite).getManyAndCount();

    return {
      datos: filas.map(i => this.aVista(i)),
      total,
      pagina,
      limite,
      total_paginas: Math.max(1, Math.ceil(total / limite)),
    };
  }

  // Inspectores que han registrado al menos una inspección (para el filtro del historial).
  async inspectores() {
    return this.repo
      .createQueryBuilder('i')
      .innerJoin('i.usuario', 'u')
      .select(['u.id AS id', 'u.nombre AS nombre'])
      .distinct(true)
      .orderBy('u.nombre', 'ASC')
      .getRawMany<{ id: number; nombre: string }>();
  }

  async findOne(id: number) {
    const inspeccion = await this.repo.findOne({
      where: { id },
      relations: { usuario: true, estructura: true, diagnostico: { validado_por: true } },
    });
    if (!inspeccion) {
      throw new NotFoundException('Inspección no encontrada.');
    }
    return this.aVista(inspeccion);
  }

  // ---------- Foto de la inspección ----------

  async abrirImagen(id: number) {
    const inspeccion = await this.repo.findOne({ where: { id } });
    if (!inspeccion || !inspeccion.imagen_url) {
      throw new NotFoundException('Esta inspección no tiene fotografía.');
    }
    return {
      stream: await this.almacenamiento.abrir(inspeccion.imagen_url),
      mime: mimePorClave(inspeccion.imagen_url),
    };
  }

  // ---------- Análisis automático con IA (RF04) ----------

  private async procesarConIA(inspeccionId: number): Promise<void> {
    const inspeccion = await this.repo.findOne({ where: { id: inspeccionId } });
    if (!inspeccion?.imagen_url) return;

    inspeccion.estado_procesamiento = EstadoInspeccion.PROCESANDO;
    await this.repo.save(inspeccion);

    try {
      const buffer = await this.almacenamiento.leerBuffer(inspeccion.imagen_url);
      const mime = mimePorClave(inspeccion.imagen_url);
      const resultado = await this.gemini.analizarFoto(buffer, mime);

      // create() en vez de un objeto literal: así TypeORM sabe que es una fila NUEVA
      // y hace INSERT (con save() a secas, un objeto con forma de Diagnostico pero sin
      // id podría interpretarse mal si la relación ya trae datos cacheados).
      const diagnostico = this.diagnosticosRepo.create({
        inspeccion,
        nivel_dano: resultado.nivel_dano,
        payload_ia_json: resultado.payload_ia_json,
      });
      await this.diagnosticosRepo.save(diagnostico);

      inspeccion.estado_procesamiento = EstadoInspeccion.COMPLETADO;
      await this.repo.save(inspeccion);
    } catch (error) {
      this.logger.error(`Gemini no pudo analizar la inspección ${inspeccionId}`, error as Error);
      inspeccion.estado_procesamiento = EstadoInspeccion.ERROR;
      await this.repo.save(inspeccion);
    }
  }

  // Reintento manual de una inspección que quedó en ERROR (p. ej. Gemini saturado).
  async reintentar(id: number) {
    const inspeccion = await this.repo.findOne({ where: { id } });
    if (!inspeccion) {
      throw new NotFoundException('Inspección no encontrada.');
    }
    if (inspeccion.estado_procesamiento !== EstadoInspeccion.ERROR) {
      throw new BadRequestException('Solo se pueden reintentar inspecciones con error.');
    }
    inspeccion.estado_procesamiento = EstadoInspeccion.PENDIENTE;
    await this.repo.save(inspeccion);
    const vista = await this.findOne(id);
    this.procesarConIA(id).catch(error =>
      this.logger.error(`Fallo inesperado reintentando inspección ${id}`, error),
    );
    return vista;
  }

  // ---------- Crear inspección con fotografía (RF03) ----------

  async crear(usuarioId: number, estructuraId: any, archivo?: ArchivoSubido) {
    const idEstructura = Number(estructuraId);
    if (estructuraId === undefined || estructuraId === '' || !Number.isInteger(idEstructura) || idEstructura <= 0) {
      throw new BadRequestException('Debes elegir la estructura que estás inspeccionando.');
    }
    const estructura = await this.estructurasRepo.findOne({ where: { id: idEstructura, activo: true } });
    if (!estructura) {
      throw new BadRequestException('La estructura no existe o fue dada de baja.');
    }

    if (!archivo?.buffer?.length) {
      throw new BadRequestException('Debes adjuntar una fotografía.');
    }
    // Se confía en el CONTENIDO del archivo, no en su nombre ni en su Content-Type.
    const tipo = detectarTipoImagen(archivo.buffer);
    if (!tipo) {
      throw new BadRequestException('El archivo no es una imagen válida (se aceptan JPG, PNG o WebP).');
    }

    const clave = await this.almacenamiento.guardar(archivo.buffer, tipo.extension);
    try {
      const nueva = this.repo.create({
        usuario: { id: usuarioId } as Usuario,
        estructura,
        imagen_url: clave,
        estado_procesamiento: EstadoInspeccion.PENDIENTE,
      });
      const guardada = await this.repo.save(nueva);
      // Se arma la respuesta ANTES de lanzar el análisis en segundo plano:
      // si no, hay una carrera y a veces la respuesta llega mostrando ya
      // "PROCESANDO" en lugar de "PENDIENTE", según qué promesa gane.
      const vista = await this.findOne(guardada.id);

      // RF04: el análisis se dispara en segundo plano y NO se espera aquí.
      // La persona que sube la foto recibe la respuesta al instante (estado
      // PENDIENTE); el resultado de la IA llega segundos después. El .catch
      // es obligatorio: sin él, un rechazo de esta promesa "flotante" tumbaría
      // el proceso de Node entero (unhandledRejection), no solo esta petición.
      this.procesarConIA(guardada.id).catch(error =>
        this.logger.error(`Fallo inesperado procesando inspección ${guardada.id}`, error),
      );

      return vista;
    } catch (error) {
      // Si falló el registro en la base, no dejamos la foto huérfana en el disco.
      await this.almacenamiento.eliminar(clave);
      throw error;
    }
  }
}
