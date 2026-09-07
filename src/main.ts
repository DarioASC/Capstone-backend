import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // Agrega esta línea para permitir que Angular se conecte sin errores:
  app.enableCors(); 
  
  // Mantén tu línea original que es perfecta para desplegar en Azure después:
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();