import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';

// 1. Entidades
import { Estructura } from './estructuras/estructura.entity';
import { Usuario } from './usuarios/usuario.entity';
import { Empresa } from './empresas/empresa.entity';
import { TipoEstructura } from './tipos-estructura/tipo-estructura.entity';
import { Inspeccion } from './inspecciones/inspeccion.entity'; 

// 2. Módulos
import { EstructurasModule } from './estructuras/estructuras.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { EmpresasModule } from './empresas/empresas.module';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: 'localhost',
      port: 3306,
      username: 'root',
      password: 'root',      // Tu contraseña correcta
      database: 'sride_db',  // Tu base de datos original
      
      // 3. Agregamos TODAS las entidades al arreglo
      entities: [Estructura, Usuario, Empresa, TipoEstructura, Inspeccion],
      
      synchronize: true, 
    }),
    
    // 4. Cargamos tus módulos funcionales
    EstructurasModule,
    UsuariosModule,
    EmpresasModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}