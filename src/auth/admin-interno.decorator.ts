import { applyDecorators, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from './roles.guard';
import { TiposGuard } from './tipos.guard';
import { Roles } from './roles.decorator';
import { Tipos } from './tipos.decorator';
import { TipoUsuario } from '../usuarios/usuario.entity';

// Atajo para los endpoints de administración: exige token JWT válido +
// usuario de tipo INTERNO + rol 'admin'. Es la misma condición con la que el
// dashboard muestra el "Panel Admin", ahora aplicada también en el backend.
export const SoloAdminInterno = () =>
  applyDecorators(
    UseGuards(AuthGuard('jwt'), RolesGuard, TiposGuard),
    Roles('admin'),
    Tipos(TipoUsuario.INTERNO),
  );