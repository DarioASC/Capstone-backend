import { Controller, Post, Body, Get, UseGuards, Req, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsuariosService } from './usuarios.service';

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post('registro')
  registrarUsuario(@Body() body: any) { return this.usuariosService.registrar(body); }

  @Post('login')
  iniciarSesion(@Body() body: any) { return this.usuariosService.login(body); }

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
    
    // Redirigimos de vuelta a Angular pasándole el token por la URL
    res.redirect(`http://localhost:4200/login?token=${token}&nombre=${encodeURIComponent(nombre)}`);
  }
}