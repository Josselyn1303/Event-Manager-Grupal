/**
 * MANTENIMIENTO ADAPTATIVO – Migración de fechas antiguas a ISO 8601 UTC
 *
 * Los eventos guardados ANTES del cambio tienen la fecha en formato local
 * (p. ej. "29/11/2026, 3:17:19 a. m." o "11/29/2026, 3:17:19 AM").
 * Este script los convierte al nuevo formato ISO 8601 UTC para que toda
 * la base cumpla la misma regla.
 *
 * Uso (con el Event Manager APAGADO), dentro de la carpeta epn-event-manager:
 *   node scripts/migrar-fechas-utc.js            -> solo muestra qué cambiaría
 *   node scripts/migrar-fechas-utc.js --aplicar  -> hace una copia de respaldo y aplica
 *
 * Las fechas antiguas se interpretan en la zona horaria de esta computadora,
 * que es donde fueron registradas.
 */
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const RUTA_DB = path.join(__dirname, '..', 'db', 'events.sqlite');
const APLICAR = process.argv.includes('--aplicar');

// Cada tabla usa un nombre distinto para la fecha (anti-patrón del taller)
const TABLAS = [
  { tabla: 'create_events', columna: 'recorded_at' },
  { tabla: 'update_events', columna: 'timestamp' },
  { tabla: 'delete_events', columna: 'createdAt' },
  { tabla: 'query_events', columna: 'event_date' },
];

const ES_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

// Convierte "29/11/2026, 3:17:19 a. m." / "11/29/2026, 3:17:19 AM" / "29/11/2026, 15:17:19"
function fechaLocalAIso(texto) {
  const n = String(texto).match(/\d+/g);
  if (!n || n.length < 5) return null;
  let [a, b, anio, h, min, seg = 0] = n.map(Number);
  const t = String(texto).toLowerCase();
  const formatoUSA = /\b(am|pm)\b/.test(t); // "AM/PM" en inglés => mes/día/año
  const [dia, mes] = formatoUSA ? [b, a] : [a, b];
  const pm = /p\.?\s?m\.?/.test(t);
  const am = /a\.?\s?m\.?/.test(t);
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(anio, mes - 1, dia, h, min, seg);
  return isNaN(d) ? null : d.toISOString();
}

if (!fs.existsSync(RUTA_DB)) {
  console.log('No se encontró la base de datos en', RUTA_DB);
  process.exit(1);
}

if (APLICAR) {
  const respaldo = RUTA_DB.replace('.sqlite', `.respaldo-${Date.now()}.sqlite`);
  fs.copyFileSync(RUTA_DB, respaldo);
  console.log('Copia de respaldo creada:', path.basename(respaldo), '\n');
}

const db = new Database(RUTA_DB);
let convertidas = 0, yaIso = 0, noReconocidas = 0;

for (const { tabla, columna } of TABLAS) {
  const existe = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(tabla);
  if (!existe) continue;
  const filas = db.prepare(`SELECT id, "${columna}" AS fecha FROM ${tabla}`).all();
  const actualizar = db.prepare(`UPDATE ${tabla} SET "${columna}" = ? WHERE id = ?`);

  for (const { id, fecha } of filas) {
    if (!fecha || ES_ISO.test(fecha)) { yaIso++; continue; }
    const iso = fechaLocalAIso(fecha);
    if (!iso) {
      noReconocidas++;
      console.log(`  ? ${tabla}#${id}: "${fecha}" (formato no reconocido, se deja igual)`);
      continue;
    }
    console.log(`  ${tabla}#${id}: "${fecha}"  ->  ${iso}`);
    if (APLICAR) actualizar.run(iso, id);
    convertidas++;
  }
}
db.close();

console.log(`\n${APLICAR ? 'Convertidas' : 'Se convertirían'}: ${convertidas} · Ya en ISO: ${yaIso} · No reconocidas: ${noReconocidas}`);
if (!APLICAR && convertidas > 0) {
  console.log('Para aplicar los cambios: node scripts/migrar-fechas-utc.js --aplicar');
}
