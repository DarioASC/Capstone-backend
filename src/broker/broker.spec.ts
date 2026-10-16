import { MemoryBroker } from './memory-broker';
import { ServiceBusBroker } from './servicebus-broker';
import { MAX_ENTREGAS } from './broker';

const esperar = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('MemoryBroker', () => {
  beforeEach(() => { process.env.BROKER_REINTENTO_MS = '5'; });

  it('entrega los mensajes al suscriptor, también los publicados antes de suscribirse', async () => {
    const b = new MemoryBroker();
    const recibidos: number[] = [];
    await b.publicar('q', { n: 1 });
    await b.suscribir<{ n: number }>('q', async m => { recibidos.push(m.n); });
    await b.publicar('q', { n: 2 });
    await esperar(30);
    expect(recibidos.sort()).toEqual([1, 2]);
    await b.cerrar();
  });

  it('reintenta si el manejador falla y termina entregando', async () => {
    const b = new MemoryBroker();
    let llamadas = 0;
    await b.suscribir('q', async () => { llamadas++; if (llamadas < 3) throw new Error('falla'); });
    await b.publicar('q', {});
    await esperar(200);
    expect(llamadas).toBe(3);
    const [e] = await b.estado();
    expect(e.completados).toBe(1);
    expect(e.muertos).toBe(0);
    await b.cerrar();
  });

  it('manda a muertos tras MAX_ENTREGAS intentos', async () => {
    const b = new MemoryBroker();
    let llamadas = 0;
    await b.suscribir('q', async () => { llamadas++; throw new Error('siempre'); });
    await b.publicar('q', {});
    await esperar(600);
    expect(llamadas).toBe(MAX_ENTREGAS);
    expect((await b.estado())[0].muertos).toBe(1);
    await b.cerrar();
  });

  it('respeta el retraso', async () => {
    const b = new MemoryBroker();
    const t0 = Date.now(); let t1 = 0;
    await b.suscribir('q', async () => { t1 = Date.now(); });
    await b.publicar('q', {}, { retrasoMs: 60 });
    await esperar(30);
    expect(t1).toBe(0);
    await esperar(80);
    expect(t1 - t0).toBeGreaterThanOrEqual(55);
    await b.cerrar();
  });
});

// SDK de Azure simulado: no hay red ni Azure en las pruebas.
function clienteFalso(opts: { programarFalla?: boolean } = {}) {
  const enviados: any[] = []; const programados: any[] = [];
  const receptor: any = {
    completeMessage: vi.fn(async () => {}), abandonMessage: vi.fn(async () => {}),
    deadLetterMessage: vi.fn(async () => {}), close: vi.fn(async () => {}),
    handlers: null as any,
    subscribe(h: any) { this.handlers = h; },
  };
  const cliente: any = {
    createSender: () => ({
      sendMessages: async (m: any) => { enviados.push(m); },
      scheduleMessages: async (m: any, f: Date) => { if (opts.programarFalla) throw new Error('Basic'); programados.push({ m, f }); },
      close: async () => {},
    }),
    createReceiver: () => receptor,
    close: async () => {},
  };
  return { cliente, enviados, programados, receptor };
}

describe('ServiceBusBroker (SDK simulado)', () => {
  it('publica y programa mensajes', async () => {
    const f = clienteFalso();
    const b = new ServiceBusBroker('x', f.cliente);
    await b.publicar('q', { a: 1 });
    await b.publicar('q', { a: 2 }, { retrasoMs: 1000 });
    expect(f.enviados[0].body).toEqual({ a: 1 });
    expect(f.programados[0].m.body).toEqual({ a: 2 });
    expect(f.programados[0].f.getTime()).toBeGreaterThan(Date.now());
  });

  it('completa el mensaje si el manejador funciona', async () => {
    const f = clienteFalso();
    const b = new ServiceBusBroker('x', f.cliente);
    const visto: any[] = [];
    await b.suscribir('q', async m => { visto.push(m); });
    await f.receptor.handlers.processMessage({ body: { a: 1 }, deliveryCount: 1, messageId: 'm' });
    expect(visto).toEqual([{ a: 1 }]);
    expect(f.receptor.completeMessage).toHaveBeenCalled();
  });

  it('abandona si falla y manda a muertos en la última entrega', async () => {
    const f = clienteFalso();
    const b = new ServiceBusBroker('x', f.cliente);
    await b.suscribir('q', async () => { throw new Error('x'); });
    await f.receptor.handlers.processMessage({ body: {}, deliveryCount: 1, messageId: 'm' });
    expect(f.receptor.abandonMessage).toHaveBeenCalledTimes(1);
    await f.receptor.handlers.processMessage({ body: {}, deliveryCount: MAX_ENTREGAS, messageId: 'm' });
    expect(f.receptor.deadLetterMessage).toHaveBeenCalledTimes(1);
    expect(f.receptor.completeMessage).not.toHaveBeenCalled();
  });
});
