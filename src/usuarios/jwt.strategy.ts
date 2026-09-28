import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Usuario } from './usuario.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectRepository(Usuario)
    private usuarioRepository: Repository<Usuario>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: 'MI_SECRETO_SÚPER_SEGURO_CAPSTONE_2026', // Debe ser el mismo que pusiste en usuarios.module.ts
    });
  }

  async validate(payload: any) {
    // Consultamos la BD en cada petición (en vez de confiar ciegamente en el
    // token) para que dos cosas surtan efecto AL INSTANTE, sin esperar las 8h
    // de vida del token:
    //  1) Si un admin desactivó la cuenta, el token deja de funcionar.
    //  2) Si un admin cambió el rol/tipo del usuario, se usa el valor vigente.
    const usuario = await this.usuarioRepository.findOne({ where: { id: payload.sub } });
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('Cuenta inexistente o desactivada.');
    }

    // Esto inyecta { userId, email, rol, tipo_usuario } en request.user de cada petición
    return { userId: usuario.id, email: usuario.email, rol: usuario.rol, tipo_usuario: usuario.tipo_usuario };
  }
}