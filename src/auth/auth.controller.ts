import { Controller, Post, Get, Body, UseGuards, Req, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { ponerCookieSesion, borrarCookieSesion, URL_FRONTEND } from './cookie-sesion';

// Servicio de autenticación (desacoplado de /usuarios). Todo lo que tenga que ver con
// "quién eres" vive aquí: login, logout, Google, recuperación de contraseña, términos.
// A través del API Gateway se publica bajo /auth/*.
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // El JWT se entrega en una cookie HttpOnly; en el cuerpo solo van datos de
  // sesión no sensibles (para que la interfaz sepa qué mostrar).
  @Post('login')
  async login(@Body() body: any, @Res({ passthrough: true }) res: any) {
    const { access_token, ...resto } = await this.auth.login(body);
    ponerCookieSesion(res, access_token);
    return resto;
  }

  // Cerrar sesión: el servidor borra la cookie (el navegador no puede hacerlo: es HttpOnly).
  @Post('logout')
  logout(@Res({ passthrough: true }) res: any) {
    borrarCookieSesion(res);
    return { mensaje: 'Sesión cerrada.' };
  }

  // Quién soy según la cookie vigente (la interfaz lo usa para verificar la sesión).
  @Get('sesion')
  @UseGuards(AuthGuard('jwt'))
  sesion(@Req() req: any) {
    return this.auth.sesion(req.user.userId);
  }

  // --- RECUPERACIÓN DE CONTRASEÑA (públicas) ---

  @Post('olvide-password')
  olvidePassword(@Body() body: { email: string }) {
    return this.auth.solicitarRecuperacion(body?.email);
  }

  @Post('restablecer-password')
  restablecerPassword(@Body() body: { token: string; password: string }) {
    return this.auth.restablecerPassword(body?.token, body?.password);
  }

  // Checklist de términos (flujo de Google o cuentas que revocaron). Solo la PROPIA cuenta.
  @Post('aceptar-terminos')
  @UseGuards(AuthGuard('jwt'))
  aceptarTerminos(@Req() req: any) {
    return this.auth.aceptarTerminos(req.user.userId);
  }

  // --- GOOGLE ---

  // 1. El frontend navega aquí y el servidor lo manda a la web de Google.
  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth(@Req() req: any) {}

  // 2. Google vuelve aquí con los datos del usuario.
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  googleCallback(@Req() req: any, @Res() res: any) {
    // Cuenta dada de baja por un administrador: no hay sesión, volvemos al login con aviso.
    if (req.user?.cuentaDesactivada) {
      return res.redirect(`${URL_FRONTEND()}/login?error=cuenta-desactivada`);
    }
    // El JWT va en la cookie HttpOnly y NO en la URL (queda en historial, logs y Referer).
    ponerCookieSesion(res, req.user.access_token);
    res.redirect(`${URL_FRONTEND()}/login?google=ok&requiereTerminos=${!!req.user.requiereTerminos}`);
  }
}
