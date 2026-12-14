import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const DURACION_SESION_MS = 12 * 60 * 60 * 1000;

// Claves guardadas como "sal:hash" con scrypt.
export function hashClave(clave) {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${scryptSync(String(clave), sal, 64).toString('hex')}`;
}

// Hash de relleno: si el email no existe se calcula igual, para no delatar qué cuentas existen por el tiempo de respuesta.
const HASH_RELLENO = hashClave(randomBytes(16).toString('hex'));

export function claveCorrecta(clave, guardado = HASH_RELLENO) {
  const [sal, hash] = guardado.split(':');
  const intento = scryptSync(String(clave ?? ''), Buffer.from(sal, 'hex'), 64);
  return timingSafeEqual(intento, Buffer.from(hash, 'hex'));
}

// La cookie lleva "id.expira.firma"; id es cualquier texto sin puntos. El nombre de la cookie entra en la firma: un token de clienta
// no sirve como sesión de administradora aunque los ids coincidan.
// shortcut: sin límite de intentos de ingreso; agregarlo si el sitio queda expuesto a mucho tráfico.
export function crearSesion(secreto, nombre = 'sesion', duracion = DURACION_SESION_MS) {
  const firmar = (texto) => createHmac('sha256', secreto).update(`${nombre}:${texto}`).digest();

  return {
    crearToken(usuarioId, ahora = Date.now()) {
      const datos = `${usuarioId}.${ahora + duracion}`;
      return `${datos}.${firmar(datos).toString('hex')}`;
    },

    // Devuelve el id de la cookie (texto), o null si falta, está vencida o la firma no coincide.
    valor(cookies = '', ahora = Date.now()) {
      const token = cookies
        .split(';')
        .map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith(`${nombre}=`))
        ?.slice(nombre.length + 1);
      const [id, expira, firma] = (token ?? '').split('.');
      if (!id || !expira || !/^[0-9a-f]{64}$/.test(firma ?? '')) return null;
      const valida = timingSafeEqual(firmar(`${id}.${expira}`), Buffer.from(firma, 'hex')) && Number(expira) > ahora;
      return valida ? id : null;
    },

    usuarioId(cookies, ahora) {
      const id = this.valor(cookies, ahora);
      return id === null ? null : Number(id);
    },
  };
}
