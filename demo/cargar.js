// Carga datos ficticios para probar: npm run demo. Solo corre sobre una base vacía.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crearDatos } from '../src/datos.js';
import { hashClave } from '../src/sesion.js';
import { ahora, diaSemana, sumarDias } from '../src/turnos.js';

process.env.TZ ||= 'America/Argentina/Buenos_Aires';
const carpeta = process.env.CARPETA_DATOS || 'datos';
mkdirSync(join(carpeta, 'subidas'), { recursive: true });
const datos = crearDatos(join(carpeta, 'estudio.db'));
if (datos.categorias().length) {
  console.error(`La base ${carpeta}/estudio.db ya tiene datos. Borrala para volver a cargar la demo.`);
  process.exit(1);
}

const CATALOGO = {
  Manos: ['Uñas prolijas y brillantes, con el acabado que más te guste.', [
    ['Capping', 'Capa de gel sobre la uña natural que la fortalece y le da un brillo duradero.', 75, 16000, true],
    ['Manicura', 'Limado, cutículas, hidratación y masaje de manos.', 45, 9000, false],
    ['Esmaltado semipermanente', 'Color impecable hasta tres semanas, con secado inmediato.', 60, 12000, true],
    ['Uñas esculpidas', 'Extensión con acrílico o gel a medida, con la forma y largo que elijas.', 120, 24000, false],
    ['Soft gel', 'Tips de gel suave: uñas largas y livianas en poco tiempo.', 90, 20000, false],
  ]],
  Pies: ['Pies suaves y cuidados, de la planta a la punta.', [
    ['Belleza de pies', 'Limado, cutículas, exfoliación y esmaltado tradicional.', 60, 12000, false],
    ['Pedicura', 'Tratamiento completo de durezas, hidratación profunda y masaje.', 75, 15000, true],
    ['Esmaltado semipermanente en pies', 'Color duradero y brillante para tus pies.', 45, 10000, false],
  ]],
  Rostro: ['Cejas, pestañas y piel, con productos suaves.', [
    ['Limpieza facial', 'Limpieza profunda, extracción, máscara y humectación según tu tipo de piel.', 60, 18000, true],
    ['Perfilado de cejas', 'Diseño de cejas con pinza y cera según la forma de tu rostro.', 30, 7000, false],
    ['Laminado de cejas', 'Cejas peinadas, prolijas y con volumen por semanas.', 50, 14000, false],
    ['Lifting de pestañas', 'Curvatura natural desde la raíz, sin extensiones.', 60, 15000, true],
    ['Pestañas pelo a pelo', 'Extensiones una a una para una mirada natural y definida.', 120, null, false],
  ]],
};

const servicios = {};
Object.entries(CATALOGO).forEach(([nombre, [descripcion, lista]], i) => {
  const categoria_id = datos.guardarCategoria({ nombre, descripcion, orden: i + 1 });
  for (const [n, d, duracion, precio, destacado] of lista)
    servicios[n] = Number(datos.guardarServicio({ categoria_id: Number(categoria_id), nombre: n, descripcion: d, duracion, precio, imagen: null, destacado, activo: true }));
});

// La administradora decide sus días: en la demo, martes a sábado de las próximas 3 semanas y algunos días pasados.
const hoy = ahora().fecha;
for (let i = -7; i <= 21; i++) {
  const fecha = sumarDias(hoy, i);
  const dia = diaSemana(fecha);
  if (dia === 0 || dia === 6) continue;
  datos.agregarHorarios([fecha], dia === 5 ? ['09:00', '10:00', '11:00', '12:00'] : ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00']);
}
const feriado = sumarDias(hoy, 10);
datos.bloquear([feriado], 'Feriado');

const PASADO = { fecha: '2000-01-01', hora: '00:00' }; // permite cargar turnos de días anteriores
const proximoDia = (desde) => {
  let f = desde;
  while (!datos.horariosDe(f).length || f === feriado) f = sumarDias(f, 1);
  return f;
};
const reservar = (nombre, telefono, nombresServicios, fecha, hora, extra = {}) => {
  try {
    const r = datos.crearReserva({ nombre, telefono, servicioIds: nombresServicios.map((n) => servicios[n]), fecha, hora, observaciones: extra.obs ?? '' }, extra.pasado ? PASADO : undefined);
    if (extra.estado) datos.modificarReserva(r.id, { ...r, servicioIds: r.servicios.map((s) => s.servicio_id), estado: extra.estado });
  } catch (e) {
    console.warn(`No se cargó el turno de ${nombre} (${fecha} ${hora}): ${e.message}`);
  }
};

const ayer = proximoDia(sumarDias(hoy, -6));
reservar('Lucía Fernández', '1145678901', ['Capping'], ayer, '10:00', { pasado: true, estado: 'finalizado' });
reservar('Camila Rodríguez', '1156789012', ['Limpieza facial', 'Perfilado de cejas'], ayer, '14:00', { pasado: true, estado: 'finalizado' });
const d1 = proximoDia(sumarDias(hoy, 1));
reservar('Valentina Gómez', '1167890123', ['Esmaltado semipermanente'], d1, '10:00', { estado: 'confirmado' });
reservar('Martina López', '1178901234', ['Lifting de pestañas', 'Laminado de cejas'], d1, '14:00', { obs: 'Primera vez que me hago lifting.' });
reservar('Sofía Martínez', '1189012345', ['Pedicura'], d1, '17:00', { estado: 'cancelado' });
const d2 = proximoDia(sumarDias(d1, 1));
reservar('Julieta Pérez', '1190123456', ['Uñas esculpidas'], d2, '11:00', { obs: 'Diseño francesita, forma almendra.', estado: 'confirmado' });
reservar('Agustina Díaz', '1101234567', ['Belleza de pies', 'Manicura'], d2, '15:00');
const d3 = proximoDia(sumarDias(d2, 2));
reservar('Lucía Fernández', '1145678901', ['Capping'], d3, '10:00', { estado: 'confirmado' });

datos.guardarAjustes({ whatsapp: '5491123456789', instagram: 'https://instagram.com/malva.estudio', email: 'hola@malvaestudio.com', direccion: 'Av. Siempreviva 742, Buenos Aires' });
if (!datos.hayAdmin()) datos.crearUsuario({ email: 'admin@malva.com', nombre: 'Sofía', claveHash: hashClave('malva2026') });
console.log('Demo cargada. Panel: /ingresar con admin@malva.com / malva2026 (cambiala antes de publicar).');
