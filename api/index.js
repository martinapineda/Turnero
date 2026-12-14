// Demo en Vercel: la misma app como función, con una base de ejemplo en /tmp.
// shortcut: /tmp se borra al reiniciarse la función y cada instancia tiene su propia base; para uso real, base y archivos externos.
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const entorno = process.env;
entorno.TZ = 'America/Argentina/Buenos_Aires';
entorno.CARPETA_DATOS = '/tmp/datos';
const carpetaSubidas = join(entorno.CARPETA_DATOS, 'subidas');
mkdirSync(carpetaSubidas, { recursive: true });
// Imports dinámicos: cargar.js lee CARPETA_DATOS al importarse.
if (!existsSync(join(entorno.CARPETA_DATOS, 'estudio.db'))) await import('../demo/cargar.js');
const { crearApp } = await import('../src/app.js');
const { crearDatos } = await import('../src/datos.js');
const { crearGoogle } = await import('../src/google.js');

// Fijo entre instancias: si no, una sesión iniciada en una instancia no vale en otra.
const secreto = entorno.SECRETO_SESION;
if (!secreto || secreto.length < 32) throw new Error('Falta SECRETO_SESION (mínimo 32 caracteres) en las variables de Vercel.');

const datos = crearDatos(join(entorno.CARPETA_DATOS, 'estudio.db'));
const servidor = crearApp({
  datos,
  google: crearGoogle({ urlPublica: `https://${entorno.VERCEL_URL}`, zona: entorno.TZ, datos }),
  carpetaSubidas,
  secreto,
  produccion: true,
  nombreNegocio: entorno.NOMBRE_NEGOCIO || 'Malva Estudio',
});

export default (req, res) => servidor.emit('request', req, res);
