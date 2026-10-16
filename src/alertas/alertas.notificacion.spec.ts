import { AlertasService } from './alertas.service';
import { COLAS } from '../broker/broker';

function armar(opts: { enviar?: boolean; admins?: any[]; notificada?: boolean; smtp?: boolean } = {}) {
  const alerta: any = { id: 1, descripcion: 'lluvia', notificada: opts.notificada ?? false, estructura: { nombre: 'Silo A' } };
  const repo: any = { findOne: async () => alerta, save: async (a: any) => a, create: (x: any) => x };
  const usuarios: any = { find: async () => opts.admins ?? [{ email: 'a@x.cl' }] };
  const correo: any = { configurado: opts.smtp ?? true, enviar: vi.fn(async () => opts.enviar ?? true) };
  const broker: any = { publicar: vi.fn(async () => {}), suscribir: vi.fn(async () => {}) };
  return { svc: new AlertasService(repo, usuarios, correo, broker), alerta, correo, broker };
}

describe('Notificación de alertas por broker', () => {
  it('crear() publica un evento en la cola de notificaciones', async () => {
    const { svc, broker } = armar();
    await svc.crear({ nombre: 'Silo A' } as any, 'lluvia');
    expect(broker.publicar).toHaveBeenCalledWith(COLAS.NOTIFICACIONES, { alerta_id: undefined });
  });
  it('crear() no falla si el broker está caído', async () => {
    const { svc, broker } = armar();
    broker.publicar.mockRejectedValue(new Error('caído'));
    await expect(svc.crear({ nombre: 'S' } as any, 'x')).resolves.toBeTruthy();
  });
  it('notificar() envía el correo y marca la alerta', async () => {
    const { svc, alerta, correo } = armar();
    await svc.notificar(1);
    expect(correo.enviar).toHaveBeenCalled();
    expect(alerta.notificada).toBe(true);
  });
  it('notificar() lanza si el correo falla (para que el broker reintente)', async () => {
    const { svc } = armar({ enviar: false });
    await expect(svc.notificar(1)).rejects.toThrow();
  });
  it('notificar() es idempotente y no reintenta sin SMTP ni administradores', async () => {
    const a = armar({ notificada: true }); await a.svc.notificar(1); expect(a.correo.enviar).not.toHaveBeenCalled();
    const b = armar({ smtp: false }); await b.svc.notificar(1); expect(b.correo.enviar).not.toHaveBeenCalled();
    const c = armar({ admins: [] }); await c.svc.notificar(1); expect(c.correo.enviar).not.toHaveBeenCalled();
  });
});
