import { Controller, Post, Body } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post('registro')
  registrarUsuario(@Body() body: any) {
    return this.usuariosService.registrar(body);
  }

  // NUEVA RUTA PARA EL LOGIN
  @Post('login')
  iniciarSesion(@Body() body: any) {
    return this.usuariosService.login(body);
  }
}