import { Controller, Post, Body, Get, Put, Delete, Param, ParseIntPipe, UseGuards, Req, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsuariosService } from './usuarios.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';
import { ponerCookieSesion, borrarCookieSesion, URL_FRONTEND } from '../auth/cookie-sesion';

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post('registro')
  registrarUsuario(@Body() body: any) { return this.usuariosService.registrar(body); }

  // --- GESTIÓN DE USUARIOS (RF-07) ---
  // Todas estas rutas exigen: token válido + tipo INTERNO + rol 'admin'.

  // Alta de personal Interno o Invitados.
  @Post('corporativo')
  @SoloAdminInterno()
  crearUsuarioCorporativo(@Body() body: any) {
    return this.usuariosService.crearUsuarioCorporativo(body);
  }

  // Listado de todas las cuentas (sin contraseñas ni ids de Google).
  @Get()
  @SoloAdminInterno()
  listar() {
    return this.usuariosService.listar();
  }

  // Edita nombre, tipo, rol, estado (activo) o contraseña.
  @Put(':id')
  @SoloAdminInterno()
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: any) {
    return this.usuariosService.actualizar(id, body, req.user.userId);
  }

  // Baja lógica: la cuenta queda desactivada pero no se borra.
  @Delete(':id')
  @SoloAdminInterno()
  desactivar(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.usuariosService.desactivar(id, req.user.userId);
  }

  // --- MI PERFIL (cualquier usuario con sesión, sobre su PROPIA cuenta) ---
  // El id sale siempre del token, nunca de la URL: nadie puede ver ni tocar el perfil de otro.
  @Get('perfil')
  @UseGuards(AuthGuard('jwt'))
  perfil(@Req() req: any) {
    return this.usuariosService.perfil(req.user.userId);
  }

  @Post('perfil/revocar-terminos')
  @UseGuards(AuthGuard('jwt'))
  revocarTerminos(@Req() req: any) {
    return this.usuariosService.revocarTerminos(req.user.userId);
  }

  // El JWT se entrega en una cookie HttpOnly; en el cuerpo solo van datos de
  // sesión no sensibles (para que la interfaz sepa qué mostrar).
  @Post('login')
  async iniciarSesion(@Body() body: any, @Res({ passthrough: true }) res: any) {
    const { access_token, ...resto } = await this.usuariosService.login(body);
    ponerCookieSesion(res, access_token);
    return resto;
  }

  // Cerrar sesión: el servidor borra la cookie (el navegador no puede hacerlo: es HttpOnly).
  @Post('logout')
  cerrarSesion(@Res({ passthrough: true }) res: any) {
    borrarCookieSesion(res);
    return { mensaje: 'Sesión cerrada.' };
  }

  // --- RECUPERACIÓN DE CONTRASEÑA (públicas, como login/registro) ---

  @Post('olvide-password')
  olvidePassword(@Body() body: { email: string }) {
    return this.usuariosService.solicitarRecuperacion(body?.email);
  }

  @Post('restablecer-password')
  restablecerPassword(@Body() body: { token: string; password: string }) {
    return this.usuariosService.restablecerPassword(body?.token, body?.password);
  }

  // Checklist de términos y protección de datos: usado por el flujo de Google SSO,
  // que no pasa por el formulario de registro donde normalmente se marca el checkbox.
  // Ahora exige sesión: solo se puede aceptar los términos de la PROPIA cuenta.
  @Post('aceptar-terminos')
  @UseGuards(AuthGuard('jwt'))
  aceptarTerminos(@Req() req: any) {
    return this.usuariosService.aceptarTerminos(req.user.email);
  }

  // --- RUTAS DE GOOGLE ---

  // 1. Angular llama a esta ruta y NestJS lo manda a la web de Google
  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth(@Req() req: any) {} // <-- Cambio explícito a : any

  // 2. Google responde a esta ruta con los datos del usuario
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  googleAuthRedirect(@Req() req: any, @Res() res: any) { // <-- Cambio explícito a : any

    // Cuenta dada de baja por un administrador: no hay sesión, volvemos al login con aviso.
    if (req.user?.cuentaDesactivada) {
      return res.redirect(`${URL_FRONTEND()}/login?error=cuenta-desactivada`);
    }

    // El JWT va en la cookie HttpOnly y NO en la URL (la URL queda en el historial,
    // en logs y en la cabecera Referer). Si aún no ha aceptado los términos, avisamos
    // al frontend para que muestre el checklist antes de dejarlo entrar al dashboard.
    ponerCookieSesion(res, req.user.access_token);
    res.redirect(`${URL_FRONTEND()}/login?google=ok&requiereTerminos=${!!req.user.requiereTerminos}`);
  }
}
