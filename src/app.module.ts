import { Module } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: 'localhost',
      port: 3306,
      username: 'root', // Tu usuario de MySQL local (por defecto es root)
      password: '',     // Tu contraseña (en XAMPP suele estar vacía)
      database: 'pdgr_db', // El nombre de la base de datos que creaste
      entities: [],
      synchronize: true, // ¡Útil en desarrollo! Crea las tablas automáticamente
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}