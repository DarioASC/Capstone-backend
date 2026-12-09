import {
  Injectable,
  Logger,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { Usuario, TipoUsuario } from '../usuarios/usuario.entity';
import { CorreoService } from '../correo/correo.service';

const LARGO_MIN_PASSWORD = 8;

// Recuperación de contraseña: cuánto dura el link, y cuánto hay que esperar
// antes de poder pedir uno nuevo (para no poder spamear el correo de otra
// persona pidiendo recuperaciones una y otra vez).
const RECUPERACION_VIGENCIA_MS = 60 * 60 * 1000; // 1 hora
const RECUPERACION_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutos

// Autenticación DESACOPLADA de la gestión de usuarios (RNF/entrega): este servicio es el
// único que verifica credenciales y emite el JWT. No depende de UsuariosService; el único
// contrato compartido con el resto del sistema es la tabla `usuarios` y el JWT en cookie.
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(Usuario)
    private usuarioRepository: Repository<Usuario>,
    private jwtService: JwtService,
    private correo: CorreoService,
  ) {}

  // --- LOGIN CON CORREO Y CONTRASEÑA ---
  async login(datos: any) {
    // Solo se aceptan textos: un objeto en el cuerpo (p. ej. {"email": {...}}) no debe llegar a la consulta.
    const email = typeof datos?.email === 'string' ? datos.email.trim() : '';
    const password = typeof datos?.password === 'string' ? datos.password : '';
    if (!email || !password) {
      throw new BadRequestException('Ingresa tu correo y tu contraseña.');
    }
    // Largos absurdos no pueden ser una credencial real: mismo mensaje que cualquier credencial incorrecta.
    if (email.length > 254 || password.length > 128) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    const usuario = await this.usuarioRepository.findOne({ where: { email } });
    
    if (!usuario) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    // Cuentas creadas solo con Google no tienen password_hash: bcrypt.compare
    // fallaría con un error 500 en vez de un 401 limpio.
    const passwordValida = usuario.password_hash
      ? await bcrypt.compare(password, usuario.password_hash)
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

  // Datos de la sesión vigente (la cookie ya fue validada por JwtStrategy).
  async sesion(userId: number) {
    const u = await this.usuarioRepository.findOne({ where: { id: userId } });
    if (!u || !u.activo) throw new UnauthorizedException('Cuenta inexistente o desactivada.');
    return { sub: u.id, email: u.email, rol: u.rol, tipo_usuario: u.tipo_usuario, nombre: u.nombre };
  }

  // --- LOGIN CON GOOGLE ---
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
    if (!nuevaPassword || nuevaPassword.length < LARGO_MIN_PASSWORD) {
      throw new BadRequestException(`La contraseña debe tener al menos ${LARGO_MIN_PASSWORD} caracteres.`);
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
  async aceptarTerminos(userId: number) {
    const usuario = await this.usuarioRepository.findOne({ where: { id: userId } });
    if (!usuario) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    usuario.acepta_terminos = true;
    usuario.fecha_aceptacion_terminos = new Date();
    await this.usuarioRepository.save(usuario);
    return { acepta_terminos: true };
  }
}
