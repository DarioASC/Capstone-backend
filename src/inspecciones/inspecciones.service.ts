import { Injectable, BadRequestException, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Inspeccion, EstadoInspeccion } from './inspeccion.entity';
import { Estructura } from '../estructuras/estructura.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { NivelDano } from '../diagnosticos/diagnostico.entity';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { detectarTipoImagen, mimePorClave } from '../almacenamiento/tipo-imagen';
import { GeminiService, esErrorTransitorio } from '../gemini/gemini.service';
import { Broker, COLAS } from '../broker/broker';

// Mensaje de la cola de análisis: qué inspección analizar y en qué intento va.
export interface MensajeAnalisis { inspeccion_id: number; intento?: number }

// Si Gemini sigue saturado tras sus reintentos inmediatos, se vuelve a intentar más
// tarde (por defecto a los 30 s, 2 min, 10 min y 30 min) antes de marcar ERROR.
function esperasIA(): number[] {
  const lista = (process.env.IA_REINTENTOS_MS ?? '30000,120000,600000,1800000')
    .split(',').map(n => Number(n.trim())).filter(n => Number.isFinite(n) && n >= 0);
  return lista.length ? lista : [30000];
}
import { Diagnostico } from '../diagnosticos/diagnostico.entity';
import { Logger } from '@nestjs/common';
import { Actor, veTodo, puedeVerEmpresa } from '../auth/actor';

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
export class InspeccionesService implements OnModuleInit {
  constructor(
    @InjectRepository(Inspeccion)
    private repo: Repository<Inspeccion>,
    @InjectRepository(Estructura)
    private estructurasRepo: Repository<Estructura>,
    @InjectRepository(Diagnostico)
    private diagnosticosRepo: Repository<Diagnostico>,
    private almacenamiento: AlmacenamientoService,
    private gemini: GeminiService,
    private broker: Broker,
  ) {}

  private readonly logger = new Logger(InspeccionesService.name);

  // Se registra como consumidor de la cola de análisis y, si la cola no es persistente
  // (modo memoria), recupera las inspecciones que quedaron sin analizar antes del reinicio.
  async onModuleInit() {
    await this.broker.suscribir<MensajeAnalisis>(COLAS.ANALISIS_IA, m => this.procesarConIA(m.inspeccion_id, m.intento ?? 1));
    if (this.broker.modo === 'memoria') {
      try {
        const colgadas = await this.repo.find({ where: [{ estado_procesamiento: EstadoInspeccion.PENDIENTE }, { estado_procesamiento: EstadoInspeccion.PROCESANDO }], select: { id: true } });
        for (const i of colgadas) await this.encolarAnalisis(i.id);
        if (colgadas.length) this.logger.log(`Se re-encolaron ${colgadas.length} inspección(es) sin analizar.`);
      } catch (error: any) {
        this.logger.error(`No se pudo recuperar inspecciones pendientes: ${error?.message}`);
      }
    }
  }

  // Publica el pedido de análisis. Si el broker falla, la inspección queda en ERROR
  // (visible, con botón "Reintentar") en vez de quedarse PENDIENTE para siempre.
  private async encolarAnalisis(id: number, intento = 1, retrasoMs = 0) {
    try {
      await this.broker.publicar<MensajeAnalisis>(COLAS.ANALISIS_IA, { inspeccion_id: id, intento }, { retrasoMs });
    } catch (error: any) {
      this.logger.error(`No se pudo encolar el análisis de la inspección ${id}: ${error?.message}`);
      await this.repo.update(id, { estado_procesamiento: EstadoInspeccion.ERROR });
    }
  }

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

  async listar(q: any, actor: Actor) {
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
      .leftJoin('e.empresa', 'emp')
      .leftJoinAndSelect('i.diagnostico', 'd')
      .leftJoinAndSelect('d.validado_por', 'vp')
      .orderBy('i.fecha', 'DESC')
      .addOrderBy('i.id', 'DESC');

    // Multi-tenant: quien no es del equipo interno ve solo las inspecciones de SU empresa
    // (y si no tiene empresa asignada, ninguna).
    if (!veTodo(actor)) {
      if (actor.empresa_id == null) qb.andWhere('1 = 0');
      else qb.andWhere('emp.id = :empresaId', { empresaId: actor.empresa_id });
    }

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
  async inspectores(actor: Actor) {
    const qb = this.repo
      .createQueryBuilder('i')
      .innerJoin('i.usuario', 'u')
      .innerJoin('i.estructura', 'e')
      .innerJoin('e.empresa', 'emp')
      .select(['u.id AS id', 'u.nombre AS nombre'])
      .distinct(true)
      .orderBy('u.nombre', 'ASC');
    if (!veTodo(actor)) {
      qb.where('emp.id = :empresaId', { empresaId: actor.empresa_id ?? 0 });
    }
    return qb.getRawMany<{ id: number; nombre: string }>();
  }

  // Carga la inspección y comprueba que el actor pueda verla. Devuelve 404 (y no 403)
  // para no revelar que existe una inspección de otra empresa.
  private async cargarVisible(id: number, actor: Actor) {
    const inspeccion = await this.repo.findOne({
      where: { id },
      relations: { usuario: true, estructura: { empresa: true }, diagnostico: { validado_por: true } },
    });
    if (!inspeccion || !puedeVerEmpresa(actor, inspeccion.estructura?.empresa?.id)) {
      throw new NotFoundException('Inspección no encontrada.');
    }
    return inspeccion;
  }

  async findOne(id: number, actor: Actor) {
    return this.aVista(await this.cargarVisible(id, actor));
  }

  // ---------- Foto de la inspección ----------

  async abrirImagen(id: number, actor: Actor) {
    const inspeccion = await this.cargarVisible(id, actor);
    if (!inspeccion.imagen_url) {
      throw new NotFoundException('Esta inspección no tiene fotografía.');
    }
    return {
      stream: await this.almacenamiento.abrir(inspeccion.imagen_url),
      mime: mimePorClave(inspeccion.imagen_url),
    };
  }

  // ---------- Análisis automático con IA (RF04) ----------

  // Consumidor de la cola: si lanza, el broker reentrega el mensaje.
  async procesarConIA(inspeccionId: number, intento = 1): Promise<void> {
    const inspeccion = await this.repo.findOne({ where: { id: inspeccionId } });
    if (!inspeccion?.imagen_url) return;
    // Idempotencia: un mensaje duplicado o reentregado no debe crear un segundo diagnóstico.
    // (No se carga la relación `diagnostico`: guardar la inspección con ella en null desvincularía el diagnóstico.)
    if (inspeccion.estado_procesamiento === EstadoInspeccion.COMPLETADO) return;
    if (await this.diagnosticosRepo.count({ where: { inspeccion: { id: inspeccionId } } }) > 0) {
      inspeccion.estado_procesamiento = EstadoInspeccion.COMPLETADO;
      await this.repo.save(inspeccion);
      return;
    }

    inspeccion.estado_procesamiento = EstadoInspeccion.PROCESANDO;
    await this.repo.save(inspeccion);

    try {
      const buffer = await this.almacenamiento.leerBuffer(inspeccion.imagen_url);
      const mime = mimePorClave(inspeccion.imagen_url);
      const resultado = await this.gemini.analizarFoto(buffer, mime);

      // create() en vez de un objeto literal: así TypeORM sabe que es una fila NUEVA.
      const diagnostico = this.diagnosticosRepo.create({
        inspeccion,
        nivel_dano: resultado.nivel_dano,
        payload_ia_json: resultado.payload_ia_json,
      });
      await this.diagnosticosRepo.save(diagnostico);

      inspeccion.estado_procesamiento = EstadoInspeccion.COMPLETADO;
      await this.repo.save(inspeccion);
    } catch (error) {
      const esperas = esperasIA();
      if (esErrorTransitorio(error) && intento <= esperas.length) {
        // Gemini saturado o sin red: no es culpa de la foto. Se vuelve a intentar más tarde.
        const espera = esperas[intento - 1];
        this.logger.warn(`Gemini no disponible para la inspección ${inspeccionId} (intento ${intento}); se reintenta en ${Math.round(espera / 1000)} s.`);
        inspeccion.estado_procesamiento = EstadoInspeccion.PENDIENTE;
        await this.repo.save(inspeccion);
        await this.encolarAnalisis(inspeccionId, intento + 1, espera);
        return;
      }
      this.logger.error(`Gemini no pudo analizar la inspección ${inspeccionId}`, error as Error);
      inspeccion.estado_procesamiento = EstadoInspeccion.ERROR;
      await this.repo.save(inspeccion);
    }
  }

  // Reintento manual de una inspección que quedó en ERROR (p. ej. Gemini saturado).
  async reintentar(id: number, actor: Actor) {
    const inspeccion = await this.cargarVisible(id, actor);
    if (inspeccion.estado_procesamiento !== EstadoInspeccion.ERROR) {
      throw new BadRequestException('Solo se pueden reintentar inspecciones con error.');
    }
    inspeccion.estado_procesamiento = EstadoInspeccion.PENDIENTE;
    await this.repo.save(inspeccion);
    const vista = await this.findOne(id, actor);
    await this.encolarAnalisis(id);
    return vista;
  }

  // ---------- Crear inspección con fotografía (RF03) ----------

  async crear(actor: Actor, estructuraId: any, archivo?: ArchivoSubido) {
    const usuarioId = actor.userId;
    const idEstructura = Number(estructuraId);
    if (estructuraId === undefined || estructuraId === '' || !Number.isInteger(idEstructura) || idEstructura <= 0) {
      throw new BadRequestException('Debes elegir la estructura que estás inspeccionando.');
    }
    const estructura = await this.estructurasRepo.findOne({ where: { id: idEstructura, activo: true }, relations: { empresa: true } });
    // Un inspector externo solo puede inspeccionar estructuras de SU empresa.
    if (!estructura || !puedeVerEmpresa(actor, estructura.empresa?.id)) {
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
      const vista = await this.findOne(guardada.id, actor);

      // RF04: se publica un evento en el broker y NO se espera el análisis. La persona
      // que sube la foto recibe la respuesta al instante (PENDIENTE); un consumidor
      // procesa la cola y el resultado de la IA llega segundos después.
      await this.encolarAnalisis(guardada.id);

      return vista;
    } catch (error) {
      // Si falló el registro en la base, no dejamos la foto huérfana en el disco.
      await this.almacenamiento.eliminar(clave);
      throw error;
    }
  }
}
