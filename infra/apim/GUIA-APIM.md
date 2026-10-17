# API Gateway de SRIFE con Azure API Management

Arquitectura:

```
Navegador (Angular) ──► API Management (gateway) ──► Backend NestJS ──► MySQL
                              │                          │
                       agrega x-gateway-key        valida la clave, el JWT en cookie
                       limita el uso               y el rol de cada endpoint
```

El gateway es la **única puerta pública**. El backend rechaza (403) cualquier petición que no
traiga la cabecera `x-gateway-key` (variable `GATEWAY_SECRET`).

## 0. Requisito: el backend debe estar en internet

API Management no puede llamar a `localhost`. Opciones:
- **Desplegar** el backend (Azure Container Apps o App Service con la imagen del `Dockerfile`), o
- **Túnel temporal** para probar: `devtunnel host -p 3000 --allow-anonymous` (Visual Studio Dev Tunnels) o ngrok.

Variables del backend en ese entorno: ver `.env.example` (`JWT_SECRET`, `DB_*`, `FRONTEND_URL`,
`GATEWAY_SECRET`, `TRUST_PROXY=1`, `COOKIE_SECURE=true`, y `COOKIE_SAMESITE=none` si el frontend
está en otro dominio que el gateway).

## 1. Crear la instancia
Portal Azure → *API Management services* → Crear. Grupo `rg-srife`, nombre p. ej. `srife-apim-dasc`,
nivel **Consumption** (pago por uso, se crea en minutos; los niveles Developer/Standard tardan ~1 h y cuestan más).

## 2. Clave del gateway
APIM → *Named values* → Añadir: nombre `gateway-key`, tipo **Secret**, valor = un texto largo aleatorio.
Ese mismo valor va en el backend como `GATEWAY_SECRET`.

## 3. Registrar el backend como API
APIM → *APIs* → Añadir API → **HTTP**:
- Display name: `SRIFE`
- Web service URL: la URL pública del backend (p. ej. `https://srife-backend.azurecontainerapps.io`)
- API URL suffix: vacío
- **Desmarca "Subscription required"** (Settings de la API): la autenticación real es el JWT en cookie
  y los navegadores no mandan claves de suscripción en el preflight CORS.

## 4. Operaciones comodín (reenvían cualquier ruta)
Añade una operación por método, con URL `/*`: **GET, POST, PUT, DELETE, OPTIONS**
(nombre p. ej. `GET todo`). Así `/auth/*`, `/usuarios/*`, `/estructuras/*`, `/reportes/*`… pasan sin definirlas una a una.
CORS lo resuelve el backend (`FRONTEND_URL`, con credenciales); por eso OPTIONS también pasa al backend.

## 5. Política
*All operations* → *Inbound processing* → editor de código → pega `politica-api.xml`.

## 6. Conectar el frontend y Google
- Frontend: en `src/app/config/api.ts` cambia `API_URL` por la URL del gateway
  (`https://srife-apim-dasc.azure-api.net`).
- Google Cloud Console → credenciales OAuth → URI de redireccionamiento:
  `https://srife-apim-dasc.azure-api.net/auth/google/callback`, y el mismo valor en `GOOGLE_CALLBACK_URL`.

## 7. Probar
- `https://<gateway>/salud` → `{ "estado": "ok" }`
- `https://<backend-directo>/estructuras` → **403** (no se puede saltar el gateway)
- `https://<gateway>/estructuras` sin sesión → **401**; con sesión (cookie) → datos según rol.

## Notas
- Con frontend y gateway en dominios distintos, la cookie necesita `COOKIE_SAMESITE=none` y HTTPS.
  Algunos navegadores bloquean cookies de terceros (p. ej. ventanas de incógnito): lo más estable es
  servir frontend y gateway bajo el mismo dominio propio.
- Las fotos se guardan en disco (`UPLOADS_DIR`): en un contenedor hay que montar un volumen persistente.
- Al terminar la evaluación, elimina el grupo de recursos para no gastar crédito.
