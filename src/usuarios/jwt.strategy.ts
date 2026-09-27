import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: 'MI_SECRETO_SÚPER_SEGURO_CAPSTONE_2026', // Debe ser el mismo que pusiste en usuarios.module.ts
    });
  }

  async validate(payload: any) {
    // Esto inyecta el { id, email, rol } en la variable request.user de cada petición
    return { userId: payload.sub, email: payload.email, rol: payload.rol, tipo_usuario: payload.tipo_usuario};
  }
}