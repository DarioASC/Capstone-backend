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
    const nuevoUsuario = this.usuarioRepository.create({
      nombre: usuarioDto.nombre,
      email: usuarioDto.email,
      password_hash: hashedPassword, // <--- Aquí está la corrección clave
      acepta_terminos: usuarioDto.acepta_terminos,
      fecha_aceptacion_terminos: usuarioDto.acepta_terminos ? new Date() : null,
      rol: 'inspector', // o 'usuario_estandar'
      tipo_usuario: TipoUsuario.EXTERNO_CLIENTE 
    });

    // 3. Guardamos en la base de datos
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

    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol };
    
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
      // Si no existe, lo registramos automáticamente usando sus datos de Google
      usuario = this.usuarioRepository.create({
        nombre: nombre,
        email: email,
        google_id: googleId,
        rol: 'admin' // O el rol que prefieras
      });
      await this.usuarioRepository.save(usuario);
    } else if (!usuario.google_id) {
      // Si ya existía con contraseña, le vinculamos su cuenta de Google
      usuario.google_id = googleId;
      await this.usuarioRepository.save(usuario);
    }

    // Generamos el Token idéntico al del Login tradicional
    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol };
    return {
      access_token: await this.jwtService.signAsync(payload),
      nombre: usuario.nombre
    };
  }
}