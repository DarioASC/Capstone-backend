import { Controller, Post, Body, Get, Put, Delete, Param, ParseIntPipe, UseGuards, Req } from '@nestjs/common';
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
}
