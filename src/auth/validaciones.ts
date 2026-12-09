// Reglas de validación compartidas por el registro y el login.
// El frontend aplica las mismas reglas (login.ts) para avisar antes de enviar,
// pero la validación que cuenta es esta: el servidor nunca confía en el navegador.

export const LARGO_MIN_PASSWORD = 8;
// bcrypt solo considera los primeros 72 bytes: más allá no aporta seguridad.
export const LARGO_MAX_PASSWORD = 72;
export const LARGO_MAX_EMAIL = 254;
export const LARGO_MIN_NOMBRE = 2;
export const LARGO_MAX_NOMBRE = 100; // igual que la columna `nombre`

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizarEmail(valor: string): string {
  return valor.trim().toLowerCase();
}

export function errorNombre(valor: unknown): string | null {
  if (typeof valor !== 'string') return 'Ingresa tu nombre completo.';
  const nombre = valor.trim();
  if (nombre.length < LARGO_MIN_NOMBRE) return `El nombre debe tener al menos ${LARGO_MIN_NOMBRE} caracteres.`;
  if (nombre.length > LARGO_MAX_NOMBRE) return `El nombre no puede superar los ${LARGO_MAX_NOMBRE} caracteres.`;
  if (!/\p{L}/u.test(nombre)) return 'El nombre debe incluir letras.';
  return null;
}

export function errorEmail(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor.trim()) return 'Ingresa tu correo electrónico.';
  const email = valor.trim();
  if (email.length > LARGO_MAX_EMAIL || !REGEX_EMAIL.test(email)) {
    return 'Ingresa un correo válido, por ejemplo nombre@empresa.cl.';
  }
  return null;
}

export function errorPassword(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor) return 'Ingresa una contraseña.';
  if (valor.length < LARGO_MIN_PASSWORD) return `La contraseña debe tener al menos ${LARGO_MIN_PASSWORD} caracteres.`;
  if (Buffer.byteLength(valor, 'utf8') > LARGO_MAX_PASSWORD) {
    return `La contraseña no puede superar los ${LARGO_MAX_PASSWORD} caracteres.`;
  }
  if (!/\p{L}/u.test(valor) || !/\d/.test(valor)) return 'La contraseña debe incluir al menos una letra y un número.';
  return null;
}
