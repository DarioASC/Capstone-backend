import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Foto } from './almacenamiento/foto.entity';
import { AppController } from './app.controller';
import { AppService } from './app.service';

// 1. Entidades
import { Estructura } from './estructuras/estructura.entity';
import { FichaTecnicaEstructura } from './estructuras/ficha-tecnica.entity';
import { UmbralEstructura } from './estructuras/umbral-estructura.entity';
import { Usuario } from './usuarios/usuario.entity';
import { Empresa } from './empresas/empresa.entity';
import { TipoEstructura } from './tipos-estructura/tipo-estructura.entity';
import { Inspeccion } from './inspecciones/inspeccion.entity'; 
import { Alerta } from './alertas/alerta.entity';
import { ObservacionEstructura } from './estructuras/observacion.entity';
import { Diagnostico } from './diagnosticos/diagnostico.entity';

// 2. Módulos
import { EstructurasModule } from './estructuras/estructuras.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { EmpresasModule } from './empresas/empresas.module';
import { InspeccionesModule } from './inspecciones/inspecciones.module';
import { TiposEstructuraModule } from './tipos-estructura/tipos-estructura.module';
import { DiagnosticosModule } from './diagnosticos/diagnosticos.module';
import { ClimaModule } from './clima/clima.module';
import { AlertasModule } from './alertas/alertas.module';
import { RiesgosModule } from './riesgos/riesgos.module';
import { ReportesModule } from './reportes/reportes.module';
import { ConfiguracionModule } from './configuracion/configuracion.module';
import { ConfiguracionApi } from './configuracion/configuracion.entity';
import { BrokerModule } from './broker/broker.module';
import { AuthModule } from './auth/auth.module';
import { GatewayGuard } from './auth/gateway.guard';
import { APP_GUARD } from '@nestjs/core';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'mysql',
      // Por variables de entorno (Docker / nube); los valores por defecto son los de desarrollo local.
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 3306),
      username: process.env.DB_USER ?? 'root',
      password: process.env.DB_PASSWORD ?? 'root',
      database: process.env.DB_NAME ?? 'srife_db',
 
      // TiDB Cloud también exige TLS 1.2 como mínimo.
      ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
      
      // 3. Agregamos TODAS las entidades al arreglo
      entities: [Estructura, FichaTecnicaEstructura, UmbralEstructura, Usuario, Empresa, TipoEstructura, Inspeccion, Alerta, Diagnostico, ObservacionEstructura, ConfiguracionApi, Foto],
      
      synchronize: true, 
    }),
    
    // 4. Cargamos tus módulos funcionales
    EstructurasModule,
    AuthModule,
    UsuariosModule,
    EmpresasModule,
    InspeccionesModule,
    TiposEstructuraModule,
    DiagnosticosModule,
    ClimaModule,
    AlertasModule,
    RiesgosModule,
    BrokerModule,
    ConfiguracionModule,
    ReportesModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: GatewayGuard }],
})
export class AppModule {}
