// Carga las variables de .env en process.env. Debe ser el primer import del
// archivo: todo lo que se importe después ya puede usar process.env con normalidad.
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

// Variables sin las que la app no debe arrancar (autenticación local).
// Google y Gemini se avisan pero no bloquean el arranque: sin ellas, esas
// dos funciones puntuales no van a andar, pero el resto del sistema sí.
function validarVariablesDeEntorno() {
  const obligatorias = ['JWT_SECRET'];
  const faltantes = obligatorias.filter(v => !process.env[v]);
  if (faltantes.length) {
    throw new Error(`Faltan variables de entorno obligatorias en .env: ${faltantes.join(', ')}. Revisa .env.example.`);
  }
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    console.warn('[AVISO] Faltan GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET en .env: el login con Google no funcionará.');
  }
  if (!process.env.GEMINI_API_KEY) {
    console.warn('[AVISO] Falta GEMINI_API_KEY en .env: las inspecciones quedarán en ERROR al no poder analizarse con IA.');
  }
}

async function bootstrap() {
  validarVariablesDeEntorno();
  const app = await NestFactory.create(AppModule);
  
  // Agrega esta línea para permitir que Angular se conecte sin errores:
  app.enableCors(); 
  
  // Mantén tu línea original que es perfecta para desplegar en Azure después:
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();