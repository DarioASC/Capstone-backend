import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { Injectable } from '@nestjs/common';
import { AuthService } from './auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private authService: AuthService) {
    super({
      // La librería exige un string no vacío o el backend completo no arranca
      // (no solo falla el login). Con un placeholder, la app arranca igual y
      // solo falla si alguien de verdad intenta usar "Continuar con Google".
      clientID: process.env.GOOGLE_CLIENT_ID || 'no-configurado',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'no-configurado',
      callbackURL: process.env.GOOGLE_CALLBACK_URL ?? 'http://localhost:3000/auth/google/callback',
      scope: ['email', 'profile'],
    });
  }

  async validate(accessToken: string, refreshToken: string, profile: any, done: VerifyCallback): Promise<any> {
    // Cuando Google responde, le pasamos los datos a nuestro servicio
    const jwt = await this.authService.validarUsuarioGoogle(profile);
    done(null, jwt); // Guarda el token en req.user
  }
}