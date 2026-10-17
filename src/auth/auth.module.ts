import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { Usuario } from '../usuarios/usuario.entity';
import { CorreoModule } from '../correo/correo.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { GoogleStrategy } from './google.strategy';

// Módulo de autenticación: no importa UsuariosModule. Emite el JWT (aquí se firma) y
// registra la estrategia 'jwt' que usan los guards del resto de módulos para validarlo.
@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario]),
    CorreoModule,
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '8h' },
    }),
  ],
  providers: [AuthService, JwtStrategy, GoogleStrategy],
  controllers: [AuthController],
})
export class AuthModule {}
