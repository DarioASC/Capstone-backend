import { createParamDecorator, ExecutionContext } from '@nestjs/common';

// Quién hace la petición (lo arma JwtStrategy desde la base de datos en cada llamada).
export interface Actor {
  userId: number;
  rol: string | null;
  tipo_usuario: string;
  empresa_id: number | null;
}

// Multi-tenant (ERS 2.3): el equipo INTERNO ve todas las empresas. Cualquier otro tipo
// (cliente o invitado externo) solo ve lo que pertenece a SU empresa; si no tiene
// empresa asignada, no ve nada.
export const veTodo = (actor: Actor): boolean => actor.tipo_usuario === 'INTERNO';

export const puedeVerEmpresa = (actor: Actor, empresaId: number | null | undefined): boolean =>
  veTodo(actor) || (actor.empresa_id != null && empresaId === actor.empresa_id);

// Inyecta en el controlador al usuario autenticado (lo que armó JwtStrategy).
export const ActorActual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest().user,
);
