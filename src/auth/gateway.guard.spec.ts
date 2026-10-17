import { GatewayGuard } from './gateway.guard';

const ctx = (path: string, key?: string): any => ({
  switchToHttp: () => ({ getRequest: () => ({ path, headers: key === undefined ? {} : { 'x-gateway-key': key } }) }),
});

describe('GatewayGuard', () => {
  afterEach(() => { delete process.env.GATEWAY_SECRET; });

  it('sin GATEWAY_SECRET no exige nada (desarrollo local)', () => {
    expect(new GatewayGuard().canActivate(ctx('/estructuras'))).toBe(true);
  });
  it('con GATEWAY_SECRET rechaza si falta o es incorrecta la clave', () => {
    process.env.GATEWAY_SECRET = 'clave-gw';
    const g = new GatewayGuard();
    expect(() => g.canActivate(ctx('/estructuras'))).toThrow();
    expect(() => g.canActivate(ctx('/estructuras', 'otra'))).toThrow();
  });
  it('con la clave correcta deja pasar, y /salud siempre', () => {
    process.env.GATEWAY_SECRET = 'clave-gw';
    const g = new GatewayGuard();
    expect(g.canActivate(ctx('/estructuras', 'clave-gw'))).toBe(true);
    expect(g.canActivate(ctx('/salud'))).toBe(true);
  });
});
