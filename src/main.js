import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crearApp } from './app.js';
import { crearDatos } from './datos.js';
import { crearGoogle } from './google.js';

const entorno = process.env;
// Fechas y horas de los turnos se calculan en la hora local del estudio.
entorno.TZ ||= 'America/Argentina/Buenos_Aires';
const produccion = entorno.NODE_ENV === 'production';

// Sin secreto fijo, las sesiones se cierran cada vez que se reinicia el servidor: aceptable solo en desarrollo.
let secreto = entorno.SECRETO_SESION;
if (!secreto || secreto.length < 32) {
  if (produccion) throw new Error('Falta SECRETO_SESION (mínimo 32 caracteres). Ver .env.example.');
  secreto = randomBytes(32).toString('hex');
}

const carpetaDatos = entorno.CARPETA_DATOS || 'datos';
const carpetaSubidas = join(carpetaDatos, 'subidas');
mkdirSync(carpetaSubidas, { recursive: true });
const puerto = Number(entorno.PUERTO) || 3000;

const datos = crearDatos(join(carpetaDatos, 'estudio.db'));
if (!datos.hayAdmin()) console.warn('Aviso: no hay administradora. Cargá la demo (npm run demo) o creá una con: npm run usuario -- <email> "<nombre>"');

const google = crearGoogle({
  clienteId: entorno.GOOGLE_CLIENT_ID,
  clienteSecreto: entorno.GOOGLE_CLIENT_SECRET,
  urlPublica: (entorno.URL_PUBLICA || `http://localhost:${puerto}`).replace(/\/$/, ''),
  zona: entorno.TZ,
  datos,
});

crearApp({
  datos,
  google,
  carpetaSubidas,
  secreto,
  produccion,
  nombreNegocio: entorno.NOMBRE_NEGOCIO || 'Malva Estudio',
}).listen(puerto, () => console.log(`Estudio en http://localhost:${puerto} (panel: /admin)`));
