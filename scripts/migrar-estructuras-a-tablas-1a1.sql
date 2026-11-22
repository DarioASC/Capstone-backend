-- Separa la ficha técnica y el umbral de "estructuras" en sus propias tablas (relación 1:1):
--   fichas_tecnicas(estructura_id UNIQUE, material, altura_m, ...)
--   umbrales_estructura(estructura_id UNIQUE, umbral_viento_kmh, umbral_lluvia_mm)
--
-- ORDEN (importante: con synchronize: true el backend BORRA las columnas viejas al arrancar):
--   PASO 1) Ejecuta SOLO la sección 1 en la consola SQL de TiDB Cloud (antes de levantar el código nuevo).
--   PASO 2) Levanta el backend con el código nuevo (crea las tablas nuevas y quita las columnas viejas).
--   PASO 3) Ejecuta la sección 2 (copia los datos) y revisa la sección 3.
--   PASO 4) Cuando todo esté bien, ejecuta la sección 4 (limpieza).
-- Es seguro repetir los pasos 1 y 3 si algo falla.

-- ============ 1) RESPALDO (antes de levantar el backend nuevo) ============
DROP TABLE IF EXISTS estructuras_respaldo;
CREATE TABLE estructuras_respaldo AS
SELECT id AS estructura_id, material, altura_m, anio_construccion, estado_conservacion,
       viento_diseno_kmh, descripcion_tecnica, umbral_viento_kmh, umbral_lluvia_mm
FROM estructuras;
SELECT COUNT(*) AS filas_respaldadas FROM estructuras_respaldo;

-- ============ 2) COPIAR LOS DATOS (después de levantar el backend nuevo) ============
INSERT INTO fichas_tecnicas (estructura_id, material, altura_m, anio_construccion, estado_conservacion, viento_diseno_kmh, descripcion_tecnica)
SELECT r.estructura_id, r.material, r.altura_m, r.anio_construccion, r.estado_conservacion, r.viento_diseno_kmh, r.descripcion_tecnica
FROM estructuras_respaldo r
WHERE (r.material IS NOT NULL OR r.altura_m IS NOT NULL OR r.anio_construccion IS NOT NULL
       OR r.estado_conservacion IS NOT NULL OR r.viento_diseno_kmh IS NOT NULL OR r.descripcion_tecnica IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM fichas_tecnicas f WHERE f.estructura_id = r.estructura_id);

INSERT INTO umbrales_estructura (estructura_id, umbral_viento_kmh, umbral_lluvia_mm)
SELECT r.estructura_id, r.umbral_viento_kmh, r.umbral_lluvia_mm
FROM estructuras_respaldo r
WHERE r.umbral_viento_kmh IS NOT NULL AND r.umbral_lluvia_mm IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM umbrales_estructura u WHERE u.estructura_id = r.estructura_id);

-- ============ 3) VERIFICAR: cada par de números debe ser igual ============
SELECT (SELECT COUNT(*) FROM estructuras_respaldo WHERE material IS NOT NULL OR altura_m IS NOT NULL OR anio_construccion IS NOT NULL
          OR estado_conservacion IS NOT NULL OR viento_diseno_kmh IS NOT NULL OR descripcion_tecnica IS NOT NULL) AS fichas_esperadas,
       (SELECT COUNT(*) FROM fichas_tecnicas) AS fichas_copiadas,
       (SELECT COUNT(*) FROM estructuras_respaldo WHERE umbral_viento_kmh IS NOT NULL AND umbral_lluvia_mm IS NOT NULL) AS umbrales_esperados,
       (SELECT COUNT(*) FROM umbrales_estructura) AS umbrales_copiados;

-- ============ 4) LIMPIEZA (solo cuando la verificación esté bien) ============
-- DROP TABLE estructuras_respaldo;
-- DROP TABLE IF EXISTS umbrales;   -- tabla antigua de umbrales por tipo (ya no se usa)
