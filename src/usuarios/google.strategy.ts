import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { Injectable } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private usuariosService: UsuariosService) {
    super({
      // OJO: Estas claves son de prueba. Tendrás que crear las tuyas en Google Cloud Console.
      clientID: '128441299807-hed3lddmkijv1lb9j2uajqqegn14rnnc.apps.googleusercontent.com', 
      clientSecret: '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',
      callbackURL: 'http://localhost:3000/usuarios/google/callback',
      scope: ['email', 'profile'],
    });
  }

  async validate(accessToken: string, refreshToken: string, profile: any, done: VerifyCallback): Promise<any> {
    // Cuando Google responde, le pasamos los datos a nuestro servicio
    const jwt = await this.usuariosService.validarUsuarioGoogle(profile);
    done(null, jwt); // Guarda el token en req.user
  }
}