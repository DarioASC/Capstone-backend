// Sube a la base de datos (tabla "fotos") las fotos que ESTA máquina tiene en la carpeta
// "uploads/inspecciones", para que el resto del equipo también pueda verlas.
//
// Uso (desde la carpeta del backend, con el .env configurado):
//   1) Levanta el backend una vez con el código nuevo (crea la tabla "fotos" sola) y detenlo.
//   2) node scripts/migrar-fotos-a-bd.js
// Es seguro repetirlo: las fotos que ya están en la base se saltan.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const sharp = require('sharp');

const CARPETA = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads', 'inspecciones');
const CLAVE_VALIDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const MAX_BYTES = 4 * 1024 * 1024;
const INTENTOS = [{ lado: 2000, calidad: 82 }, { lado: 1600, calidad: 72 }, { lado: 1200, calidad: 65 }];

// Misma compresión que usa el backend, pero SIN cambiar de formato: la clave de la foto
// (con su extensión) ya está guardada en la inspección y no puede cambiar.
async function comprimir(buffer, ext) {
  for (const { lado, calidad } of INTENTOS) {
    const base = sharp(buffer).rotate().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true });
    const out = ext === 'png' ? await base.png({ compressionLevel: 9 }).toBuffer()
      : ext === 'webp' ? await base.webp({ quality: calidad }).toBuffer()
      : await base.jpeg({ quality: calidad }).toBuffer();
    if (out.length <= MAX_BYTES) return out;
  }
  return null;
}

(async () => {
  if (!fs.existsSync(CARPETA)) { console.error(`No existe la carpeta ${CARPETA}. Nada que migrar.`); process.exit(0); }
  const c = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  });
  try { await c.query('SELECT 1 FROM fotos LIMIT 1'); }
  catch { console.error('Falta la tabla "fotos". Levanta el backend una vez con el código nuevo y vuelve a correr esto.'); await c.end(); process.exit(1); }

  let subidas = 0, yaEstaban = 0, fallidas = 0;
  for (const nombre of fs.readdirSync(CARPETA)) {
    if (!CLAVE_VALIDA.test(nombre)) continue;
    const [filas] = await c.execute('SELECT 1 FROM fotos WHERE clave = ?', [nombre]);
    if (filas.length) { yaEstaban++; continue; }
    try {
      const contenido = await comprimir(fs.readFileSync(path.join(CARPETA, nombre)), nombre.split('.').pop());
      if (!contenido) { console.warn(`  ! ${nombre}: demasiado pesada, se omite`); fallidas++; continue; }
      await c.execute('INSERT INTO fotos (clave, contenido) VALUES (?, ?)', [nombre, contenido]);
      subidas++;
    } catch (e) { console.warn(`  ! ${nombre}: ${e.message}`); fallidas++; }
  }
  console.log(`Listo. Subidas: ${subidas} · ya estaban: ${yaEstaban} · con problemas: ${fallidas}`);
  await c.end();
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
