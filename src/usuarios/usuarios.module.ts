import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt'; // <--- Importar
import { Usuario } from './usuario.entity';
import { UsuariosService } from './usuarios.service';
import { UsuariosController } from './usuarios.controller';
import { GoogleStrategy } from './google.strategy';
@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario]),
    // Configuración del Token
    JwtModule.register({
      global: true,
      secret: 'MI_SECRETO_SÚPER_SEGURO_CAPSTONE_2026', // En producción, esto va en un archivo .env
      signOptions: { expiresIn: '8h' }, // El token durará 8 horas
    })
  ],
  providers: [UsuariosService, GoogleStrategy],
  controllers: [UsuariosController],
  exports: [UsuariosService]
})
export class UsuariosModule {}