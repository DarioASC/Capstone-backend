import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';

export const CABECERA_GATEWAY = 'x-gateway-key';

// Si GATEWAY_SECRET está definido, el backend SOLO atiende peticiones que traigan esa clave
// en la cabecera x-gateway-key: la agrega el API Gateway (Azure API Management) y nadie más
// la conoce, así que no se puede saltar el gateway llamando directo a la URL del backend.
// Sin GATEWAY_SECRET (desarrollo local) no se exige nada. /salud queda libre para los sondeos.
@Injectable()
export class GatewayGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const secreto = process.env.GATEWAY_SECRET;
    if (!secreto) return true;
    const req = context.switchToHttp().getRequest();
    if (req.path === '/salud') return true;
    const recibido = String(req.headers?.[CABECERA_GATEWAY] ?? '');
    const a = Buffer.from(recibido);
    const b = Buffer.from(secreto);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Acceso solo a través del API Gateway.');
    }
    return true;
  }
}
