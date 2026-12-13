// Cálculo de disponibilidad: funciones puras, sin base de datos, para poder probarlas solas.

export const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const aMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
export const aHora = (minutos) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

// Fecha y hora locales del servidor (la zona sale de TZ, ver main.js).
export function ahora(momento = new Date()) {
  return { fecha: momento.toLocaleDateString('sv-SE'), hora: momento.toTimeString().slice(0, 5) };
}

export const yaPaso = (fecha, hora, hoy) => fecha < hoy.fecha || (fecha === hoy.fecha && hora <= hoy.hora);

// Horarios publicados de un día que no pasaron y no tienen un turno activo.
// Un turno ocupa solo la hora elegida: la duración es aproximada y en el estudio atiende más de una persona.
export function horariosLibres({ fecha, horarios, ocupadas, bloqueado = false, hoy = ahora() }) {
  if (bloqueado) return [];
  return horarios.filter((hora) => !yaPaso(fecha, hora, hoy) && !ocupadas.includes(hora));
}

// Semanas del mes (lunes a domingo) con las fechas 'YYYY-MM-DD'; null en los huecos.
export function semanasDelMes(mes) {
  const [anio, numero] = mes.split('-').map(Number);
  const dias = new Date(Date.UTC(anio, numero, 0)).getUTCDate();
  const huecos = (new Date(Date.UTC(anio, numero - 1, 1)).getUTCDay() + 6) % 7;
  const celdas = [...Array(huecos).fill(null), ...Array.from({ length: dias }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)];
  while (celdas.length % 7) celdas.push(null);
  return Array.from({ length: celdas.length / 7 }, (_, i) => celdas.slice(i * 7, i * 7 + 7));
}

export function sumarDias(fecha, dias) {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

export const sumarMeses = (mes, n) => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);

// 0 = lunes … 6 = domingo
export const diaSemana = (fecha) => (new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7;
export const lunesDe = (fecha) => sumarDias(fecha, -diaSemana(fecha));
