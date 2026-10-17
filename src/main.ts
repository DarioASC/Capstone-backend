// Carga las variables de .env en process.env. Debe ser el primer import del
// archivo: todo lo que se importe después ya puede usar process.env con normalidad.
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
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
  
  // Detrás de un API Gateway / balanceador (TRUST_PROXY=1) Express confía en X-Forwarded-*,
  // necesario para que las cookies Secure y la IP del cliente se interpreten bien.
  if (process.env.TRUST_PROXY) {
    (app.getHttpAdapter().getInstance() as any).set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  }

  // Lee las cookies de cada petición (ahí viaja el JWT).
  app.use(cookieParser());

  // CORS ya no es abierto: solo el frontend indicado, y con credenciales
  // (necesario para que el navegador envíe y reciba la cookie de sesión).
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:4200',
    credentials: true,
    // Para que el navegador pueda leer el nombre sugerido del archivo en las descargas de reportes.
    exposedHeaders: ['Content-Disposition'],
  });
  
  // Mantén tu línea original que es perfecta para desplegar en Azure después:
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();