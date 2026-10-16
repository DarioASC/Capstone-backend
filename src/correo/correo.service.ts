import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';

export interface CorreoAEnviar {
  para: string | string[];
  asunto: string;
  texto: string;
  html?: string;
}

// Envío de correo aislado detrás de un solo método público (enviar). Pensado
// para Mailtrap en desarrollo (sandbox SMTP: los correos nunca llegan a bandejas
// reales, solo se ven en tu panel de Mailtrap) y cualquier SMTP real en producción
// sin cambiar una línea de código, solo las variables de entorno.
//
// Si faltan las variables SMTP_*, el servicio NO lanza error: registra un aviso
// y el método enviar() no hace nada. Así el resto del sistema (alertas, registro
// de usuarios) sigue funcionando sin que falte esto configurado, igual que ya
// hace GeminiService cuando falta su API key.
@Injectable()
export class CorreoService {
  private readonly logger = new Logger(CorreoService.name);
  private transportador: Transporter | null = null;

  constructor() {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
      this.logger.warn('Falta configurar SMTP_* en .env: los correos (alertas, recuperación de contraseña) no se enviarán, solo se registrarán en el log.');
      return;
    }
    this.transportador = createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      // Mailtrap (y la mayoría de SMTP de pruebas) usan STARTTLS en el puerto
      // 587, no TLS directo: 'secure' debe ir en false para que ese puerto funcione.
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }

  // true si hay SMTP configurado (si no, no tiene sentido reintentar un envío).
  get configurado(): boolean {
    return this.transportador !== null;
  }

  async enviar(correo: CorreoAEnviar): Promise<boolean> {
    if (!this.transportador) {
      this.logger.warn(`[Correo NO enviado, falta SMTP_*] Para: ${correo.para} | Asunto: ${correo.asunto}`);
      return false;
    }
    try {
      await this.transportador.sendMail({
        from: process.env.SMTP_FROM || 'SRIFE <no-responder@srife.cl>',
        to: correo.para,
        subject: correo.asunto,
        text: correo.texto,
        html: correo.html,
      });
      return true;
    } catch (error: any) {
      // Un correo que falla nunca debe tumbar el flujo que lo pidió (crear una
      // alerta, recuperar contraseña): se registra el error y se sigue.
      this.logger.error(`No se pudo enviar el correo a ${correo.para}: ${error?.message}`);
      return false;
    }
  }
}