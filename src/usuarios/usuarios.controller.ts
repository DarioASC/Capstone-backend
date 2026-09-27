import { Controller, Post, Body, Get, UseGuards, Req, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsuariosService } from './usuarios.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post('registro')
  registrarUsuario(@Body() body: any) { return this.usuariosService.registrar(body); }

  // Solo un usuario logueado con rol 'admin' puede dar de alta personal
  // Interno o Invitados (RF-07 Gestión de Usuarios y Roles).
  @Post('corporativo')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles('admin')
  crearUsuarioCorporativo(@Body() body: any) {
    return this.usuariosService.crearUsuarioCorporativo(body);
  }

  @Post('login')
  iniciarSesion(@Body() body: any) { return this.usuariosService.login(body); }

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