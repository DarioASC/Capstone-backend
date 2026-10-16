import PDFDocument from 'pdfkit';

// Los PDF usan fuentes estándar (Latin-1): tildes y ñ salen bien, pero cualquier
// carácter fuera de ese rango (emojis, etc.) se cambia por "?" en vez de corromper el texto.
const t = (valor: any): string =>
  String(valor ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')       // guiones largos
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\xFF]/g, '?');

const AZUL = '#1e3a5f';
const GRIS = '#64748b';
const LINEA = '#cbd5e1';
const ETIQUETA_NIVEL: Record<string, string> = {
  SIN_DANO: 'Sin daño', DANO_MODERADO: 'Daño moderado', DANO_CRITICO: 'Daño crítico',
};
const COLOR_NIVEL: Record<string, string> = {
  SIN_DANO: '#15803d', DANO_MODERADO: '#b45309', DANO_CRITICO: '#b91c1c',
};

export const etiquetaNivel = (n?: string | null) => (n ? ETIQUETA_NIVEL[n] ?? n : 'Sin diagnóstico');
const fechaHora = (f: any) => (f ? new Date(f).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '—');

function nuevoDocumento() {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: 'Reporte SRIFE', Author: 'SRIFE' } });
  const trozos: Buffer[] = [];
  doc.on('data', (c: Buffer) => trozos.push(c));
  const terminar = () =>
    new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(trozos)));
      doc.on('error', reject);
      // Pie de página con numeración en todas las hojas.
      const rango = doc.bufferedPageRange();
      for (let i = 0; i < rango.count; i++) {
        doc.switchToPage(i);
        // El pie se escribe dentro del margen inferior: sin quitarlo temporalmente,
        // pdfkit agrega una hoja en blanco por cada pie.
        const margenInferior = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.fontSize(8).fillColor(GRIS).text(
          t(`SRIFE — Reporte ejecutivo · Página ${i + 1} de ${rango.count}`),
          40, doc.page.height - 30, { width: doc.page.width - 80, align: 'center', lineBreak: false },
        );
        doc.page.margins.bottom = margenInferior;
      }
      doc.end();
    });
  return { doc, terminar };
}

function encabezado(doc: PDFKit.PDFDocument, titulo: string, subtitulo: string, meta: string) {
  doc.rect(0, 0, doc.page.width, 78).fill(AZUL);
  doc.fillColor('#ffffff').fontSize(20).text('SRIFE', 40, 20, { continued: true }).fontSize(11).text('   Sistema de Revisión de Infraestructuras Físicas', { baseline: 'alphabetic' });
  doc.fontSize(14).text(t(titulo), 40, 48);
  doc.fillColor('#0f172a').fontSize(15).text(t(subtitulo), 40, 96);
  doc.fillColor(GRIS).fontSize(9).text(t(meta), 40, doc.y + 2);
  doc.moveDown(0.8);
}

function seccion(doc: PDFKit.PDFDocument, texto: string) {
  if (doc.y > doc.page.height - 120) doc.addPage();
  doc.moveDown(0.6);
  doc.fillColor(AZUL).fontSize(12).text(t(texto), 40);
  doc.moveTo(40, doc.y + 2).lineTo(doc.page.width - 40, doc.y + 2).strokeColor(AZUL).lineWidth(1).stroke();
  doc.moveDown(0.5);
}

function pares(doc: PDFKit.PDFDocument, filas: [string, string][]) {
  for (const [k, v] of filas) {
    const y = doc.y;
    doc.fillColor(GRIS).fontSize(9).text(t(k), 40, y, { width: 130 });
    doc.fillColor('#0f172a').fontSize(10).text(t(v), 175, y, { width: doc.page.width - 215 });
    doc.moveDown(0.15);
  }
}

// Tabla simple con salto de página y encabezado repetido.
function tabla(doc: PDFKit.PDFDocument, columnas: { titulo: string; ancho: number }[], filas: { celdas: string[]; color?: string[] }[]) {
  const x0 = 40;
  const dibujarEncabezado = () => {
    const y = doc.y;
    doc.rect(x0, y, columnas.reduce((a, c) => a + c.ancho, 0), 18).fill('#e2e8f0');
    let x = x0;
    doc.fillColor('#0f172a').fontSize(8.5);
    for (const c of columnas) { doc.text(t(c.titulo), x + 4, y + 5, { width: c.ancho - 8, lineBreak: false }); x += c.ancho; }
    doc.y = y + 20;
  };
  dibujarEncabezado();
  if (filas.length === 0) {
    doc.fillColor(GRIS).fontSize(9).text('Sin registros.', x0 + 4, doc.y + 2);
    doc.moveDown(0.5);
    return;
  }
  for (const fila of filas) {
    doc.fontSize(8.5);
    const alturas = fila.celdas.map((c, i) => doc.heightOfString(t(c), { width: columnas[i].ancho - 8 }));
    const alto = Math.max(...alturas) + 8;
    if (doc.y + alto > doc.page.height - 50) { doc.addPage(); dibujarEncabezado(); }
    const y = doc.y;
    let x = x0;
    fila.celdas.forEach((c, i) => {
      doc.fillColor(fila.color?.[i] ?? '#0f172a').text(t(c), x + 4, y + 4, { width: columnas[i].ancho - 8 });
      x += columnas[i].ancho;
    });
    doc.moveTo(x0, y + alto).lineTo(x0 + columnas.reduce((a, c) => a + c.ancho, 0), y + alto).strokeColor(LINEA).lineWidth(0.5).stroke();
    doc.y = y + alto;
  }
}

export interface FotoReporte { buffer: Buffer; leyenda: string }

export async function pdfEstructura(d: any, fotos: FotoReporte[]): Promise<Buffer> {
  const { doc, terminar } = nuevoDocumento();
  encabezado(doc, 'Reporte ejecutivo de estructura', d.estructura.nombre,
    `Generado el ${fechaHora(d.generado_en)} por ${d.generado_por}`);

  seccion(doc, '1. Datos de la estructura');
  pares(doc, [
    ['Empresa', d.estructura.empresa ?? 'Sin empresa'],
    ['Tipo', d.estructura.tipo ?? 'Sin tipo'],
    ['Ubicación', `${d.estructura.latitud}, ${d.estructura.longitud}`],
    ['Estado de riesgo actual', d.estructura.estado_riesgo],
  ]);

  seccion(doc, '2. Resumen');
  pares(doc, [
    ['Alertas climáticas', String(d.resumen.total_alertas)],
    ['Inspecciones registradas', String(d.resumen.total_inspecciones)],
    ['Sin daño', String(d.resumen.por_nivel.SIN_DANO)],
    ['Daño moderado', String(d.resumen.por_nivel.DANO_MODERADO)],
    ['Daño crítico', String(d.resumen.por_nivel.DANO_CRITICO)],
    ['Último diagnóstico', etiquetaNivel(d.resumen.ultimo_nivel)],
  ]);

  seccion(doc, '3. Historial de alertas climáticas');
  tabla(doc, [{ titulo: 'Fecha', ancho: 120 }, { titulo: 'Descripción', ancho: 395 }],
    d.alertas.map((a: any) => ({ celdas: [fechaHora(a.fecha), a.descripcion] })));

  seccion(doc, '4. Inspecciones y diagnósticos');
  tabla(doc,
    [{ titulo: 'Fecha', ancho: 100 }, { titulo: 'Inspector', ancho: 110 }, { titulo: 'Análisis', ancho: 70 }, { titulo: 'Nivel de daño', ancho: 90 }, { titulo: 'Validación', ancho: 145 }],
    d.inspecciones.map((i: any) => ({
      celdas: [fechaHora(i.fecha), i.inspector ?? '—', i.estado_procesamiento, etiquetaNivel(i.nivel_dano),
        i.validacion_manual ? `Validado por ${i.validado_por ?? '—'}` : (i.nivel_dano ? 'Solo IA' : '—')],
      color: ['#0f172a', '#0f172a', '#0f172a', COLOR_NIVEL[i.nivel_dano] ?? '#0f172a', '#0f172a'],
    })));

  const conJustificacion = d.inspecciones.filter((i: any) => i.justificacion);
  if (conJustificacion.length) {
    seccion(doc, '5. Justificación del análisis de IA');
    for (const i of conJustificacion) {
      if (doc.y > doc.page.height - 90) doc.addPage();
      doc.fillColor(GRIS).fontSize(8.5).text(`${fechaHora(i.fecha)} — ${etiquetaNivel(i.nivel_dano)}`, 40);
      doc.fillColor('#0f172a').fontSize(9.5).text(t(i.justificacion), 40, doc.y, { width: doc.page.width - 80 });
      doc.moveDown(0.5);
    }
  }

  if (fotos.length) {
    doc.addPage();
    seccion(doc, 'Evidencia fotográfica (inspecciones más recientes)');
    const ancho = 240;
    let col = 0;
    let yFila = doc.y;
    for (const f of fotos) {
      const x = 40 + col * (ancho + 35);
      if (yFila + 210 > doc.page.height - 50) { doc.addPage(); yFila = 50; col = 0; }
      try {
        doc.image(f.buffer, x, yFila, { fit: [ancho, 170], align: 'center' });
      } catch { /* una foto corrupta no debe impedir el reporte */ }
      doc.fillColor(GRIS).fontSize(8).text(t(f.leyenda), x, yFila + 176, { width: ancho });
      col++;
      if (col === 2) { col = 0; yFila += 210; }
    }
  }
  return terminar();
}

export async function pdfGeneral(d: any): Promise<Buffer> {
  const { doc, terminar } = nuevoDocumento();
  encabezado(doc, 'Reporte ejecutivo consolidado', d.alcance,
    `Generado el ${fechaHora(d.generado_en)} por ${d.generado_por}`);

  seccion(doc, '1. Resumen general');
  pares(doc, [
    ['Estructuras', String(d.resumen.total_estructuras)],
    ['En riesgo', String(d.resumen.en_riesgo)],
    ['Alertas climáticas', String(d.resumen.total_alertas)],
    ['Inspecciones', String(d.resumen.total_inspecciones)],
    ['Daño crítico (último diag.)', String(d.resumen.con_dano_critico)],
  ]);

  seccion(doc, '2. Estado por estructura');
  tabla(doc,
    [{ titulo: 'Estructura', ancho: 130 }, { titulo: 'Empresa', ancho: 100 }, { titulo: 'Estado', ancho: 70 }, { titulo: 'Alertas', ancho: 45 }, { titulo: 'Insp.', ancho: 40 }, { titulo: 'Último diagnóstico', ancho: 130 }],
    d.estructuras.map((e: any) => ({
      celdas: [e.nombre, e.empresa ?? 'Sin empresa', e.estado_riesgo, String(e.alertas), String(e.inspecciones), etiquetaNivel(e.ultimo_nivel)],
      color: ['#0f172a', '#0f172a', e.estado_riesgo === 'Sin Riesgo' ? '#0f172a' : '#b91c1c', '#0f172a', '#0f172a', COLOR_NIVEL[e.ultimo_nivel] ?? '#0f172a'],
    })));
  return terminar();
}
