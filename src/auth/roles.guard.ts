import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // 1. Miramos qué roles exige esta ruta
    const rolesRequeridos = this.reflector.get<string[]>('roles', context.getHandler());
    
    // Si la ruta no tiene el decorador @Roles, dejamos pasar a cualquiera que tenga token
    if (!rolesRequeridos) {
      return true;
    }

    // 2. Obtenemos al usuario que viene en la petición (extraído del Token JWT)
    const request = context.switchToHttp().getRequest();
    const usuario = request.user; 

    if (!usuario) {
      return false;
    }

    // 3. Comparamos: ¿El rol del usuario está dentro de los permitidos?
    return rolesRequeridos.includes(usuario.rol);
  }
}