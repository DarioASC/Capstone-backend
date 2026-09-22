import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from './usuario.entity';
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
  async registrar(datos: any) {
    const saltRounds = 10;
    const passwordEncriptada = await bcrypt.hash(datos.password, saltRounds);

    const nuevoUsuario = this.usuarioRepository.create({
      nombre: datos.nombre,
      email: datos.email,
      password_hash: passwordEncriptada,
      rol: 'admin'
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

    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol };
    
    return {
      access_token: await this.jwtService.signAsync(payload),
      nombre: usuario.nombre
    };
  }
}