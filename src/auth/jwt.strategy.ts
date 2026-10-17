import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { extraerJwtDeCookie } from './cookie-sesion';
import { Usuario } from '../usuarios/usuario.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectRepository(Usuario)
    private usuarioRepository: Repository<Usuario>,
  ) {
    super({
      // El token se lee SOLO de la cookie HttpOnly (ya no de la cabecera Authorization).
      jwtFromRequest: ExtractJwt.fromExtractors([extraerJwtDeCookie]),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET as string, // el mismo JWT_SECRET del .env que firma el token
    });
  }

  async validate(payload: any) {
    // Consultamos la BD en cada petición (en vez de confiar ciegamente en el
    // token) para que dos cosas surtan efecto AL INSTANTE, sin esperar las 8h
    // de vida del token:
    //  1) Si un admin desactivó la cuenta, el token deja de funcionar.
    //  2) Si un admin cambió el rol/tipo del usuario, se usa el valor vigente.
    const usuario = await this.usuarioRepository.findOne({ where: { id: payload.sub }, relations: { empresa: true } });
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('Cuenta inexistente o desactivada.');
    }

    // Esto inyecta { userId, email, rol, tipo_usuario, empresa_id } en request.user de cada petición
    return {
      userId: usuario.id, email: usuario.email, rol: usuario.rol,
      tipo_usuario: usuario.tipo_usuario,
      empresa_id: usuario.empresa?.id ?? null, // para filtrar por empresa (multi-tenant)
    };
  }
}