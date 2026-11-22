import { vi } from 'vitest';

const { enviarMail } = vi.hoisted(() => ({ enviarMail: vi.fn() }));
vi.mock('nodemailer', () => ({ createTransport: vi.fn(() => ({ sendMail: (...a: any[]) => enviarMail(...a) })) }));

import { createTransport } from 'nodemailer';
import { CorreoService } from './correo.service';

const SMTP = { SMTP_HOST: 'sandbox.smtp.mailtrap.io', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASS: 'p' };
const base = { ...process.env };
function conEnv(env: Record<string, string | undefined>) {
  process.env = { ...base };
  for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) delete process.env[k];
  Object.assign(process.env, env);
  return new CorreoService();
}
afterAll(() => { process.env = base; });
beforeEach(() => { enviarMail.mockReset(); (createTransport as any).mockClear(); });

describe('CorreoService', () => {
  it('sin variables SMTP_*: no está configurado y enviar devuelve false sin lanzar', async () => {
    const c = conEnv({});
    expect(c.configurado).toBe(false);
    await expect(c.enviar({ para: 'a@x.cl', asunto: 'a', texto: 't' })).resolves.toBe(false);
    expect(enviarMail).not.toHaveBeenCalled();
  });
  it('con una sola variable faltante tampoco se configura', () => {
    expect(conEnv({ ...SMTP, SMTP_PASS: undefined }).configurado).toBe(false);
  });
  it('configurado: envía el correo con remitente por defecto', async () => {
    enviarMail.mockResolvedValue({});
    const c = conEnv(SMTP);
    expect(c.configurado).toBe(true);
    expect(await c.enviar({ para: ['a@x.cl', 'b@x.cl'], asunto: 'Alerta', texto: 'txt', html: '<p>h</p>' })).toBe(true);
    expect(enviarMail).toHaveBeenCalledWith({ from: 'SRIFE <no-responder@srife.cl>', to: ['a@x.cl', 'b@x.cl'], subject: 'Alerta', text: 'txt', html: '<p>h</p>' });
  });
  it('usa SMTP_FROM si existe', async () => {
    enviarMail.mockResolvedValue({});
    await conEnv({ ...SMTP, SMTP_FROM: 'Yo <yo@x.cl>' }).enviar({ para: 'a@x.cl', asunto: 'a', texto: 't' });
    expect(enviarMail.mock.calls[0][0].from).toBe('Yo <yo@x.cl>');
  });
  it('el puerto 587 usa STARTTLS (secure=false) y el 465 TLS directo', () => {
    conEnv(SMTP); expect((createTransport as any).mock.calls[0][0]).toMatchObject({ port: 587, secure: false });
    conEnv({ ...SMTP, SMTP_PORT: '465' }); expect((createTransport as any).mock.calls[1][0]).toMatchObject({ port: 465, secure: true });
  });
  it('si el SMTP falla devuelve false y no lanza (no tumba alertas ni recuperación)', async () => {
    enviarMail.mockRejectedValue(new Error('conexión rechazada'));
    await expect(conEnv(SMTP).enviar({ para: 'a@x.cl', asunto: 'a', texto: 't' })).resolves.toBe(false);
  });
});
