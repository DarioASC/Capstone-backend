import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario, TipoUsuario } from './usuario.entity';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(Usuario)
    private usuarioRepository: Repository<Usuario>,
    private jwtService: JwtService
  ) {}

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
      password_hash: hashedPassword, // <--- Aquí está la corrección clave
      acepta_terminos: usuarioDto.acepta_terminos,
      fecha_aceptacion_terminos: usuarioDto.acepta_terminos ? new Date() : null,
      rol: null,
      tipo_usuario: TipoUsuario.EXTERNO_CLIENTE 
    });

    // 3. Guardamos en la base de datos
    return this.usuarioRepository.save(nuevoUsuario);
  }

  // 1.b CREACIÓN DE USUARIOS CORPORATIVOS (Interno / Externo Invitado)
  // A diferencia del registro público (siempre EXTERNO_CLIENTE, sin rol),
  // este método es para que un Administrador dé de alta personal propio
  // (INTERNO) o auditores/contratistas temporales (EXTERNO_INVITADO).
  // Ambos tipos SÍ requieren un rol (ej: 'admin', 'inspector', 'supervisor').
  async crearUsuarioCorporativo(dto: any) {
    if (dto.tipo_usuario !== TipoUsuario.INTERNO && dto.tipo_usuario !== TipoUsuario.EXTERNO_INVITADO) {
      throw new UnauthorizedException('Este método solo crea usuarios Internos o Invitados. Para clientes, usa el registro público.');
    }
    if (!dto.rol) {
      throw new UnauthorizedException('Los usuarios Internos e Invitados requieren un rol (ej: admin, inspector, supervisor).');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const nuevoUsuario = this.usuarioRepository.create({
      nombre: dto.nombre,
      email: dto.email,
      password_hash: hashedPassword,
      tipo_usuario: dto.tipo_usuario,
      rol: dto.rol,
      // Un admin dando de alta a otro miembro del equipo asume la
      // responsabilidad del tratamiento de datos en su nombre.
      acepta_terminos: true,
      fecha_aceptacion_terminos: new Date()
    });

    return this.usuarioRepository.save(nuevoUsuario);
  }

  // 2. FUNCIÓN DE LOGIN
  async login(datos: any) {
    const usuario = await this.usuarioRepository.findOne({ where: { email: datos.email } });
    
    if (!usuario) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    const passwordValida = await bcrypt.compare(datos.password, usuario.password_hash);
    
    if (!passwordValida) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol, tipo_usuario: usuario.tipo_usuario };
    
    return {
      access_token: await this.jwtService.signAsync(payload),
      nombre: usuario.nombre
    };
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