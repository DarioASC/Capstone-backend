import { applyDecorators, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';

// Atajo: exige token JWT válido + que el usuario tenga UNO de los roles indicados.
// Ej: @ConRol('inspector', 'admin'). Los clientes externos no tienen rol, así que nunca pasan.
export const ConRol = (...roles: string[]) =>
  applyDecorators(UseGuards(AuthGuard('jwt'), RolesGuard), Roles(...roles));