import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TipoUsuario } from '../usuarios/usuario.entity';

@Injectable()
export class TiposGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const tiposRequeridos = this.reflector.getAllAndOverride<TipoUsuario[]>('tipos_usuario', [
      context.getHandler(),
      context.getClass(),
    ]);
    
    if (!tiposRequeridos) {
      return true; // Si la ruta no tiene el decorador, pasa cualquiera
    }

    const request = context.switchToHttp().getRequest();
    const usuario = request.user; // Esto viene del Token JWT

    // Verificamos si el tipo del usuario (ej: EXTERNO_INVITADO) está en la lista de permitidos
    const tieneAcceso = tiposRequeridos.includes(usuario.tipo_usuario);

    if (!tieneAcceso) {
      throw new ForbiddenException('Tu tipo de cuenta (Cliente/Invitado) no tiene acceso a esta función corporativa.');
    }

    return true;
  }
}