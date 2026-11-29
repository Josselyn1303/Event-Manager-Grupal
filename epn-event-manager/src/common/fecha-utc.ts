/**
 * MANTENIMIENTO ADAPTATIVO – Nueva regla del entorno EPN
 *
 * Todas las fechas que el EPN Event Manager guarda o devuelve deben estar en
 * formato ISO 8601 y en UTC (por ejemplo: 2026-11-29T08:17:19.000Z).
 *
 * Antes se usaba `new Date().toLocaleString()`, que depende del idioma y de la
 * zona horaria de la computadora donde corre el servidor:
 *   - en-US:  "11/29/2026, 3:17:19 AM"
 *   - es-EC:  "29/11/2026, 3:17:19 a. m."
 * Así, el mismo instante se guardaba de formas distintas y otros sistemas
 * no podían interpretar ni ordenar las fechas correctamente.
 *
 * Esta función centraliza la regla para usarla en todos los endpoints.
 */
export function fechaUtcIso(fecha: Date = new Date()): string {
  return fecha.toISOString();
}
