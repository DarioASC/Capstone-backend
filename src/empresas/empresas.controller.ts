import { Controller, Post, UseGuards, Get } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Tipos } from '../auth/tipos.decorator';
import { TiposGuard } from '../auth/tipos.guard';
import { TipoUsuario } from '../usuarios/usuario.entity';

@Controller('empresas')
export class EmpresasController {

  // CASO 1: Nivel de seguridad Máximo (Solo staff de tu proyecto SRIFE)
  @UseGuards(AuthGuard('jwt'), RolesGuard, TiposGuard)
  @Roles('admin')
  @Tipos(TipoUsuario.INTERNO) // <-- Aplica la lógica tipo Entra ID
  @Post('crear')
  crearEmpresa() {
    return "Solo un Admin que sea empleado interno (desarrollador/soporte) puede registrar nuevas empresas clientes.";
  }

  // CASO 2: Seguridad para el cliente que contrató el software
  @UseGuards(AuthGuard('jwt'), TiposGuard)
  @Tipos(TipoUsuario.INTERNO, TipoUsuario.EXTERNO_CLIENTE) 
  @Get('reportes')
  verReportes() {
    return "Los internos y los clientes oficiales pueden ver reportes, pero los INVITADOS no.";
  }
}