import {
  Injectable,
  Logger,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Not } from 'typeorm';
import { Usuario, TipoUsuario } from './usuario.entity';
import { Empresa } from '../empresas/empresa.entity';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { CorreoService } from '../correo/correo.service';

// Roles que puede tener un usuario INTERNO o EXTERNO_INVITADO (según el ERS).
export const ROLES_VALIDOS = ['admin', 'supervisor', 'inspector'];
// Qué roles puede tener cada tipo de cuenta. Admin y supervisor son cargos del
// equipo propio: un invitado externo (contratista/auditor) solo puede ser inspector.
export const ROLES_POR_TIPO: Record<string, string[]> = {
  INTERNO: ['admin', 'supervisor', 'inspector'],
  EXTERNO_INVITADO: ['inspector'],
};
const LARGO_MIN_PASSWORD_ADMIN = 8;

// Recuperación de contraseña: cuánto dura el link, y cuánto hay que esperar
// antes de poder pedir uno nuevo (para no poder spamear el correo de otra
// persona pidiendo recuperaciones una y otra vez).
const RECUPERACION_VIGENCIA_MS = 60 * 60 * 1000; // 1 hora
const RECUPERACION_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutos

@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    @InjectRepository(Usuario)
    private usuarioRepository: Repository<Usuario>,
    @InjectRepository(Empresa)
    private empresaRepository: Repository<Empresa>,
    private jwtService: JwtService,
    private correo: CorreoService,
  ) {}

  // Nunca devolvemos password_hash ni google_id al frontend: solo indicamos
  // con qué método(s) puede entrar la cuenta.
  private aVista(u: Usuario) {
    const { password_hash, google_id, empresa, ...resto } = u;
    return {
      ...resto,
      empresa: empresa ? { id: empresa.id, nombre: empresa.nombre } : null,
      con_password: !!password_hash,
      con_google: !!google_id,
    };
  }

  // Empresa a asignar: null/undefined = sin empresa. Debe existir y estar activa.
  private async resolverEmpresa(id: any): Promise<Empresa | null> {
    if (id === null || id === undefined || id === '') return null;
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) {
      throw new BadRequestException('Empresa inválida.');
    }
    const empresa = await this.empresaRepository.findOne({ where: { id: n } });
    if (!empresa || !empresa.activo) {
      throw new BadRequestException('La empresa seleccionada no existe o está desactivada.');
    }
    return empresa;
  }

  // Regla del modelo tipo Entra ID:
  //  - EXTERNO_CLIENTE  -> SIN rol (null)
  //  - INTERNO / EXTERNO_INVITADO -> CON rol (uno de ROLES_VALIDOS)
  // Devuelve el rol ya normalizado o lanza 400 si la combinación es inválida.
  private validarTipoYRol(tipo: TipoUsuario, rol: string | null | undefined): string | null {
    if (!Object.values(TipoUsuario).includes(tipo)) {
      throw new BadRequestException('Tipo de usuario inválido.');
    }
    if (tipo === TipoUsuario.EXTERNO_CLIENTE) {
      return null;
    }
    if (!rol || !ROLES_VALIDOS.includes(rol)) {
      throw new BadRequestException(`Los usuarios Internos e Invitados requieren un rol válido (${ROLES_VALIDOS.join(', ')}).`);
    }
    const permitidos = ROLES_POR_TIPO[tipo] ?? [];
    if (!permitidos.includes(rol)) {
      throw new BadRequestException(`Un usuario ${tipo === TipoUsuario.INTERNO ? 'Interno' : 'Invitado externo'} solo puede tener el rol: ${permitidos.join(', ')}.`);
    }
    return rol;
  }

  // 1. FUNCIÓN DE REGISTRO
  async registrar(usuarioDto: any) {
    // 1. Encriptamos la contraseña obligatoriamente
    const hashedPassword = await bcrypt.hash(usuarioDto.password, 10);

    // 2. Creamos el usuario asignando la contraseña al campo correcto (password_hash)
    // El autoregistro público SIEMPRE crea un Cliente Externo (EXTERNO_CLIENTE),
    // y este tipo de usuario va SIN rol (rol: null), tal como lo definimos en el
    // modelo tipo Entra ID: solo INTERNO y EXTERNO_INVITADO tienen rol.
    const nuevoUsuario = this.usuarioRepository.create({
      nombre: usuarioDto.nombre,
      email: usuarioDto.email,
      password_hash: hashedPassword,
      acepta_terminos: usuarioDto.acepta_terminos,
      fecha_aceptacion_terminos: usuarioDto.acepta_terminos ? new Date() : null,
      rol: null,
      tipo_usuario: TipoUsuario.EXTERNO_CLIENTE
    });

    // 3. Guardamos en la base de datos
    return this.aVista(await this.usuarioRepository.save(nuevoUsuario));
  }

  // 1.b CREACIÓN DE USUARIOS CORPORATIVOS (Interno / Externo Invitado)
  // A diferencia del registro público (siempre EXTERNO_CLIENTE, sin rol),
  // este método es para que un Administrador dé de alta personal propio
  // (INTERNO) o auditores/contratistas temporales (EXTERNO_INVITADO).
  // Ambos tipos SÍ requieren un rol (ej: 'admin', 'inspector', 'supervisor').
  async crearUsuarioCorporativo(dto: any) {
    // OJO: usamos 400 (BadRequest) y no 401: el interceptor del frontend cierra
    // la sesión ante cualquier 401, y un error de validación no debe desloguear al admin.
    if (dto.tipo_usuario !== TipoUsuario.INTERNO && dto.tipo_usuario !== TipoUsuario.EXTERNO_INVITADO) {
      throw new BadRequestException('Este método solo crea usuarios Internos o Invitados. Para clientes, usa el registro público.');
    }
    const rol = this.validarTipoYRol(dto.tipo_usuario, dto.rol);

    if (!dto.nombre?.trim() || !dto.email?.trim()) {
      throw new BadRequestException('Nombre y correo son obligatorios.');
    }
    if (!dto.password || dto.password.length < LARGO_MIN_PASSWORD_ADMIN) {
      throw new BadRequestException(`La contraseña debe tener al menos ${LARGO_MIN_PASSWORD_ADMIN} caracteres.`);
    }
    const existente = await this.usuarioRepository.findOne({ where: { email: dto.email.trim() } });
    if (existente) {
      throw new ConflictException('Ya existe un usuario con ese correo.');
    }

    const empresa = await this.resolverEmpresa(dto.empresa_id);
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const nuevoUsuario = this.usuarioRepository.create({
      nombre: dto.nombre.trim(),
      email: dto.email.trim(),
      password_hash: hashedPassword,
      tipo_usuario: dto.tipo_usuario,
      rol,
      ...(empresa ? { empresa } : {}),
      // Un admin dando de alta a otro miembro del equipo asume la
      // responsabilidad del tratamiento de datos en su nombre.
      acepta_terminos: true,
      fecha_aceptacion_terminos: new Date()
    });

    return this.aVista(await this.usuarioRepository.save(nuevoUsuario));
  }

  // 1.c LISTAR USUARIOS (RF07 - Leer)
  async listar() {
    const usuarios = await this.usuarioRepository.find({ where: { anonimizado: false }, relations: { empresa: true }, order: { id: 'ASC' } });
    return usuarios.map(u => this.aVista(u));
  }

  // 1.d ACTUALIZAR USUARIO (RF07 - Actualizar)
  // Permite cambiar nombre, tipo, rol, estado (activo) y, opcionalmente, la contraseña.
  // El correo no se modifica (es el identificador y el vínculo con Google).
  // `adminId` es el usuario que hace el cambio: se le impide dejarse a sí mismo
  // sin acceso (desactivarse o quitarse el rol), para que siempre quede al menos un admin.
  async actualizar(id: number, dto: any, adminId: number) {
    const usuario = await this.usuarioRepository.findOne({ where: { id }, relations: { empresa: true } });
    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    const esElMismo = usuario.id === adminId;

    if (dto.nombre !== undefined) {
      if (!String(dto.nombre).trim()) {
        throw new BadRequestException('El nombre no puede estar vacío.');
      }
      usuario.nombre = String(dto.nombre).trim();
    }

    const nuevoTipo = dto.tipo_usuario ?? usuario.tipo_usuario;
    const nuevoRol = dto.rol !== undefined ? dto.rol : usuario.rol;
    const rolFinal = this.validarTipoYRol(nuevoTipo, nuevoRol);

    if (esElMismo && (nuevoTipo !== usuario.tipo_usuario || rolFinal !== usuario.rol)) {
      throw new BadRequestException('No puedes cambiar tu propio tipo de cuenta ni tu rol. Pídeselo a otro administrador.');
    }
    usuario.tipo_usuario = nuevoTipo;
    usuario.rol = rolFinal;

    // Asignar / cambiar / quitar empresa (empresa_id: null la quita).
    if ('empresa_id' in dto) {
      usuario.empresa = (await this.resolverEmpresa(dto.empresa_id)) as Empresa;
    }

    if (dto.activo !== undefined) {
      if (esElMismo && dto.activo === false) {
        throw new BadRequestException('No puedes desactivar tu propia cuenta.');
      }
      usuario.activo = !!dto.activo;
    }

    if (dto.password) {
      if (dto.password.length < LARGO_MIN_PASSWORD_ADMIN) {
        throw new BadRequestException(`La contraseña debe tener al menos ${LARGO_MIN_PASSWORD_ADMIN} caracteres.`);
      }
      usuario.password_hash = await bcrypt.hash(dto.password, 10);
    }

    return this.aVista(await this.usuarioRepository.save(usuario));
  }

  // 1.e DESACTIVAR USUARIO (RF07 - baja lógica, no se borra la fila)
  async desactivar(id: number, adminId: number) {
    if (id === adminId) {
      throw new BadRequestException('No puedes desactivar tu propia cuenta.');
    }
    const usuario = await this.usuarioRepository.findOne({ where: { id }, relations: { empresa: true } });
    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    usuario.activo = false;
    return this.aVista(await this.usuarioRepository.save(usuario));
  }

  // 2. FUNCIÓN DE LOGIN
  async login(datos: any) {
    const usuario = await this.usuarioRepository.findOne({ where: { email: datos.email } });
    
    if (!usuario) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    // Cuentas creadas solo con Google no tienen password_hash: bcrypt.compare
    // fallaría con un error 500 en vez de un 401 limpio.
    const passwordValida = usuario.password_hash
      ? await bcrypt.compare(datos.password, usuario.password_hash)
      : false;
    
    if (!passwordValida) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    // Se revisa DESPUÉS de validar la contraseña para no revelar a un tercero
    // si una cuenta existe/está desactivada sin conocer sus credenciales.
    if (!usuario.activo) {
      throw new UnauthorizedException('Tu cuenta está desactivada. Contacta a un administrador.');
    }

    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol, tipo_usuario: usuario.tipo_usuario };
    
    return {
      access_token: await this.jwtService.signAsync(payload), // el controlador lo pone en la cookie y NO lo devuelve
      nombre: usuario.nombre,
      sesion: { sub: usuario.id, email: usuario.email, rol: usuario.rol, tipo_usuario: usuario.tipo_usuario, nombre: usuario.nombre },
      // true si revocó su consentimiento: el frontend le pide aceptar de nuevo antes de entrar.
      requiere_terminos: !usuario.acepta_terminos
    };
  }

  // PERFIL: datos de la propia cuenta (nunca contraseña ni id de Google).
  async perfil(userId: number) {
    const usuario = await this.usuarioRepository.findOne({ where: { id: userId }, relations: { empresa: true } });
    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    return this.aVista(usuario);
  }

  // Revocar el consentimiento de datos (legislación chilena): se ANONIMIZA la cuenta.
  // Se borran todos los datos personales (nombre, correo, contraseña, Google, empresa,
  // rol, tokens). La fila no se elimina porque las inspecciones y diagnósticos que
  // registró la referencian: quedan como "Usuario eliminado", sin forma de identificarla.
  async revocarTerminos(userId: number) {
    const usuario = await this.usuarioRepository.findOne({ where: { id: userId } });
    if (!usuario || usuario.anonimizado) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    // No se puede dejar el sistema sin ningún administrador.
    if (usuario.activo && usuario.tipo_usuario === TipoUsuario.INTERNO && usuario.rol === 'admin') {
      const otros = await this.usuarioRepository.count({
        where: { tipo_usuario: TipoUsuario.INTERNO, rol: 'admin', activo: true, anonimizado: false, id: Not(userId) },
      });
      if (otros === 0) {
        throw new BadRequestException('Eres el único administrador: nombra a otro antes de eliminar tu cuenta.');
      }
    }

    usuario.nombre = 'Usuario eliminado';
    usuario.email = `eliminado-${usuario.id}@anonimo.invalid`; // único y sin datos reales
    usuario.password_hash = null as any;
    usuario.google_id = null as any;
    usuario.reset_token = null;
    usuario.reset_token_expira = null;
    usuario.empresa = null as any;
    usuario.rol = null;
    usuario.tipo_usuario = TipoUsuario.EXTERNO_CLIENTE;
    usuario.activo = false;
    usuario.anonimizado = true;
    usuario.acepta_terminos = false;
    usuario.fecha_aceptacion_terminos = null;
    await this.usuarioRepository.save(usuario);
    this.logger.log(`Cuenta ${usuario.id} anonimizada por retiro de consentimiento.`);
    return { anonimizado: true };
  }
  // Agregar al final de UsuariosService
  async validarUsuarioGoogle(perfil: any) {
    const email = perfil.emails[0].value;
    const nombre = perfil.displayName;
    const googleId = perfil.id;

    let usuario = await this.usuarioRepository.findOne({ where: { email } });

    if (!usuario) {
      // Si no existe, lo registramos automáticamente usando sus datos de Google.
      // Igual que en el registro tradicional: por defecto es un Cliente Externo
      // SIN rol (rol: null). Además, todavía no ha marcado el checklist de
      // términos (eso se hace en un paso aparte, ver aceptarTerminos()).
      usuario = this.usuarioRepository.create({
        nombre: nombre,
        email: email,
        google_id: googleId,
        rol: null,
        tipo_usuario: TipoUsuario.EXTERNO_CLIENTE,
        acepta_terminos: false,
        fecha_aceptacion_terminos: null
      });
      await this.usuarioRepository.save(usuario);
    } else if (!usuario.activo) {
      // Cuenta dada de baja por un administrador: no emitimos token.
      return { cuentaDesactivada: true };
    } else if (!usuario.google_id) {
      // Si ya existía con contraseña, le vinculamos su cuenta de Google
      usuario.google_id = googleId;
      await this.usuarioRepository.save(usuario);
    }

    // Generamos el Token idéntico al del Login tradicional
    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol, tipo_usuario: usuario.tipo_usuario };
    return {
      access_token: await this.jwtService.signAsync(payload),
      nombre: usuario.nombre,
      email: usuario.email,
      // Si todavía no ha aceptado los términos (usuario nuevo, o uno antiguo
      // creado antes de este checklist), se lo exigimos antes de dejarlo entrar.
      requiereTerminos: !usuario.acepta_terminos
    };
  }

  // --- RECUPERACIÓN DE CONTRASEÑA ---

  // Siempre responde lo mismo exista o no el correo (y aunque esté en cooldown),
  // para no dejarle saber a un desconocido si un correo está o no registrado.
  async solicitarRecuperacion(email: string): Promise<{ mensaje: string }> {
    const mensaje = 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.';
    const usuario = await this.usuarioRepository.findOne({ where: { email: String(email ?? '').trim() } });

    if (!usuario || !usuario.activo) {
      return { mensaje }; // no se revela si existe, está inactivo, o nunca se registró
    }

    // Cooldown: si ya tiene un token emitido hace menos de 2 minutos, no se
    // genera ni se envía uno nuevo (evita martillar Mailtrap o el buzón real).
    if (usuario.reset_token_expira) {
      const emitidoHace = RECUPERACION_VIGENCIA_MS - (usuario.reset_token_expira.getTime() - Date.now());
      if (emitidoHace >= 0 && emitidoHace < RECUPERACION_COOLDOWN_MS) {
        return { mensaje };
      }
    }

    usuario.reset_token = randomBytes(32).toString('hex');
    usuario.reset_token_expira = new Date(Date.now() + RECUPERACION_VIGENCIA_MS);
    await this.usuarioRepository.save(usuario);

    const urlFrontend = process.env.FRONTEND_URL || 'http://localhost:4200';
    const enlace = `${urlFrontend}/restablecer-password?token=${usuario.reset_token}`;

    // El correo se intenta en segundo plano: si Mailtrap falla o está lento,
    // la respuesta al usuario no debe demorarse ni verse afectada (mismo
    // patrón que las alertas climáticas y el análisis de Gemini).
    this.correo.enviar({
      para: usuario.email,
      asunto: 'Recupera tu contraseña — SRIFE',
      texto: `Recibimos una solicitud para restablecer tu contraseña.\n\nSi fuiste tú, entra a este enlace (válido por 1 hora):\n${enlace}\n\nSi no fuiste tú, ignora este correo: tu contraseña no cambiará.`,
      html: `<p>Recibimos una solicitud para restablecer tu contraseña.</p><p>Si fuiste tú, entra a este enlace (válido por 1 hora):</p><p><a href="${enlace}">${enlace}</a></p><p>Si no fuiste tú, ignora este correo: tu contraseña no cambiará.</p>`,
    }).catch((e) => this.logger.error(`No se pudo enviar el correo de recuperación a ${usuario.email}: ${e?.message}`));

    return { mensaje };
  }

  async restablecerPassword(token: string, nuevaPassword: string): Promise<{ mensaje: string }> {
    if (!token || typeof token !== 'string') {
      throw new BadRequestException('Token inválido.');
    }
    if (!nuevaPassword || nuevaPassword.length < LARGO_MIN_PASSWORD_ADMIN) {
      throw new BadRequestException(`La contraseña debe tener al menos ${LARGO_MIN_PASSWORD_ADMIN} caracteres.`);
    }
    const usuario = await this.usuarioRepository.findOne({ where: { reset_token: token } });
    if (!usuario || !usuario.reset_token_expira || usuario.reset_token_expira.getTime() < Date.now()) {
      throw new BadRequestException('El enlace es inválido o ya expiró. Solicita uno nuevo.');
    }

    usuario.password_hash = await bcrypt.hash(nuevaPassword, 10);
    // Token de un solo uso: se invalida apenas se usa, no sirve para entrar dos veces.
    usuario.reset_token = null;
    usuario.reset_token_expira = null;
    await this.usuarioRepository.save(usuario);

    return { mensaje: 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.' };
  }

  // 3. ACEPTAR TÉRMINOS (usado por el flujo de Google SSO, que no pasa por
  // el formulario de registro donde normalmente se marca el checkbox)
  async aceptarTerminos(email: string) {
    const usuario = await this.usuarioRepository.findOne({ where: { email } });
    if (!usuario) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    usuario.acepta_terminos = true;
    usuario.fecha_aceptacion_terminos = new Date();
    await this.usuarioRepository.save(usuario);
    return { acepta_terminos: true };
  }
}