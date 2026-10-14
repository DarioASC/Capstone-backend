import { Controller, Post, Body, Get, Put, Delete, Param, ParseIntPipe, UseGuards, Req, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsuariosService } from './usuarios.service';
import { SoloAdminInterno } from '../auth/admin-interno.decorator';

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

  @Post('login')
  iniciarSesion(@Body() body: any) { return this.usuariosService.login(body); }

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
  @Post('aceptar-terminos')
  aceptarTerminos(@Body() body: { email: string }) {
    return this.usuariosService.aceptarTerminos(body.email);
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

    // Cuenta dada de baja por un administrador: no hay token, volvemos al login con aviso.
    if (req.user?.cuentaDesactivada) {
      return res.redirect('http://localhost:4200/login?error=cuenta-desactivada');
    }

    // Al declarar req como any, ya podemos acceder directamente a req.user
    const token = req.user?.access_token;
    const nombre = req.user?.nombre;
    const email = req.user?.email;
    const requiereTerminos = req.user?.requiereTerminos;
    
    // Redirigimos de vuelta a Angular pasándole el token por la URL.
    // Si aún no ha aceptado los términos, avisamos al frontend para que
    // muestre el checklist antes de dejarlo entrar al dashboard.
    res.redirect(`http://localhost:4200/login?token=${token}&nombre=${encodeURIComponent(nombre)}&email=${encodeURIComponent(email)}&requiereTerminos=${requiereTerminos}`);
  }
}