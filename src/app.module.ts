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
import { Umbral } from './umbrales/umbral.entity';
import { Alerta } from './alertas/alerta.entity';
import { Diagnostico } from './diagnosticos/diagnostico.entity';

// 2. Módulos
import { EstructurasModule } from './estructuras/estructuras.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { EmpresasModule } from './empresas/empresas.module';
import { InspeccionesModule } from './inspecciones/inspecciones.module';
import { TiposEstructuraModule } from './tipos-estructura/tipos-estructura.module';
import { DiagnosticosModule } from './diagnosticos/diagnosticos.module';
import { ClimaModule } from './clima/clima.module';
import { UmbralesModule } from './umbrales/umbrales.module';
import { AlertasModule } from './alertas/alertas.module';
import { RiesgosModule } from './riesgos/riesgos.module';
import { ReportesModule } from './reportes/reportes.module';
import { BrokerModule } from './broker/broker.module';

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
      entities: [Estructura, Usuario, Empresa, TipoEstructura, Inspeccion, Umbral, Alerta, Diagnostico],
      
      synchronize: true, 
    }),
    
    // 4. Cargamos tus módulos funcionales
    EstructurasModule,
    UsuariosModule,
    EmpresasModule,
    InspeccionesModule,
    TiposEstructuraModule,
    DiagnosticosModule,
    ClimaModule,
    UmbralesModule,
    AlertasModule,
    RiesgosModule,
    BrokerModule,
    ReportesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}