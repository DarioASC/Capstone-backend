import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { Estructura } from './estructuras/estructura.entity';
import { EstructurasModule } from './estructuras/estructuras.module';
import { Usuario } from './usuarios/usuario.entity'; // <--- 1. Importamos la nueva entidad
import { UsuariosModule } from './usuarios/usuarios.module'; // <--- 2. Importamos el nuevo módulo

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: 'localhost',
      port: 3306,
      username: 'root',
      password: 'root',
      database: 'sride_db',
      entities: [Estructura, Usuario], // <--- 3. Agregamos Usuario al arreglo de entidades
      synchronize: true,
    }),
    EstructurasModule,
    UsuariosModule, // <--- 4. Agregamos el módulo de usuarios aquí
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}