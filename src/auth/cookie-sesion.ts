// Cookie de sesión: el JWT viaja SOLO aquí. Al ser HttpOnly, el JavaScript del
// navegador (y por lo tanto cualquier XSS) no puede leerla ni robarla.
export const NOMBRE_COOKIE = 'srife_token';
const OCHO_HORAS_MS = 8 * 60 * 60 * 1000; // igual que la vida del JWT

// En producción (HTTPS) COOKIE_SECURE=true hace que solo viaje cifrada.
// COOKIE_SAMESITE=none (frontend y API en sitios distintos, p. ej. detrás de un API Gateway
// con otro dominio) obliga a que la cookie sea Secure: los navegadores rechazan SameSite=None sin HTTPS.
function sameSite(): 'lax' | 'strict' | 'none' {
  const v = (process.env.COOKIE_SAMESITE ?? 'lax').toLowerCase();
  return v === 'none' || v === 'strict' ? v : 'lax';
}

function esSegura() {
  return process.env.COOKIE_SECURE === 'true' || sameSite() === 'none';
}

export function opcionesCookie() {
  return {
    httpOnly: true,
    secure: esSegura(),
    // Lax (por defecto): el navegador no la envía en peticiones POST/PUT/DELETE originadas
    // en otro sitio, lo que bloquea el CSRF sin necesidad de tokens adicionales.
    sameSite: sameSite(),
    maxAge: OCHO_HORAS_MS,
    path: '/',
  };
}

export function ponerCookieSesion(res: any, jwt: string) {
  res.cookie(NOMBRE_COOKIE, jwt, opcionesCookie());
}

export function borrarCookieSesion(res: any) {
  const { maxAge, ...sinMaxAge } = opcionesCookie();
  res.clearCookie(NOMBRE_COOKIE, sinMaxAge);
}

// Extractor para passport-jwt: lee el token de la cookie.
export const extraerJwtDeCookie = (req: any): string | null => req?.cookies?.[NOMBRE_COOKIE] ?? null;

export const URL_FRONTEND = () => process.env.FRONTEND_URL ?? 'http://localhost:4200';
