// Crea una administradora: npm run usuario -- <email> "<nombre>". La clave se pide por consola para que no quede en el historial.
import { createInterface } from 'node:readline/promises';
import { join } from 'node:path';
import { crearDatos } from './datos.js';
import { hashClave } from './sesion.js';

const [email, nombre] = process.argv.slice(2);
if (!email?.includes('@') || !nombre) {
  console.error('Uso: npm run usuario -- <email> "<nombre>"');
  process.exit(1);
}
const consola = createInterface({ input: process.stdin, output: process.stdout });
const clave = await consola.question('Clave (mínimo 8 caracteres): ');
consola.close();
if (clave.length < 8) {
  console.error('La clave tiene que tener al menos 8 caracteres.');
  process.exit(1);
}
const datos = crearDatos(join(process.env.CARPETA_DATOS || 'datos', 'estudio.db'));
if (datos.usuarioPorEmail(email)) {
  console.error(`Ya existe un usuario con el email ${email}.`);
  process.exit(1);
}
datos.crearUsuario({ email, nombre, claveHash: hashClave(clave) });
console.log(`Administradora creada: ${email}`);
