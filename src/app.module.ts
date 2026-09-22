import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { Estructura } from './estructuras/estructura.entity';
import { EstructurasModule } from './estructuras/estructuras.module';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: 'localhost',
      port: 3306,
      username: 'root',
      password: 'root',
      database: 'sride_db',
      entities: [Estructura],
      synchronize: true,
    }),
    EstructurasModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}