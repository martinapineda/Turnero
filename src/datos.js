import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { aMinutos, ahora, FECHA, HORA, horariosLibres, yaPaso } from './turnos.js';

const ESQUEMA = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre TEXT NOT NULL,
    clave TEXT NOT NULL,
    rol TEXT NOT NULL DEFAULT 'admin' CHECK (rol IN ('admin'))
  );
  CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
    descripcion TEXT NOT NULL DEFAULT '',
    orden INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS servicios (
    id INTEGER PRIMARY KEY,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id) ON DELETE RESTRICT,
    nombre TEXT NOT NULL,
    descripcion TEXT NOT NULL DEFAULT '',
    duracion INTEGER NOT NULL CHECK (duracion > 0),
    precio REAL,
    imagen TEXT,
    destacado INTEGER NOT NULL DEFAULT 0,
    activo INTEGER NOT NULL DEFAULT 1
  );
  -- Horarios que publica la administradora: solo existen los que ella carga, nada se genera solo.
  CREATE TABLE IF NOT EXISTS horarios (
    fecha TEXT NOT NULL,
    hora TEXT NOT NULL,
    PRIMARY KEY (fecha, hora)
  );
  -- Un día bloqueado oculta sus horarios sin borrarlos: al desbloquearlo vuelven.
  CREATE TABLE IF NOT EXISTS bloqueos (
    fecha TEXT PRIMARY KEY,
    motivo TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS clientas (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT NOT NULL UNIQUE,
    creado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS reservas (
    id INTEGER PRIMARY KEY,
    codigo TEXT NOT NULL UNIQUE,
    clienta_id INTEGER NOT NULL REFERENCES clientas(id),
    fecha TEXT NOT NULL,
    hora TEXT NOT NULL,
    duracion INTEGER NOT NULL,
    observaciones TEXT NOT NULL DEFAULT '',
    -- Toda reserva nace pendiente (bloquea el horario) hasta que la administradora la confirma tras el WhatsApp.
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmado', 'cancelado', 'finalizado')),
    -- Para señas o pagos futuros: hoy toda reserva queda 'sin_pago' y se confirma sin cobrar.
    pago_estado TEXT NOT NULL DEFAULT 'sin_pago',
    sena REAL,
    google_evento TEXT,
    creado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS reservas_fecha ON reservas (fecha);
  -- Copia nombre, duración y precio al reservar: si después cambia o se borra el servicio, el turno no cambia.
  CREATE TABLE IF NOT EXISTS reserva_servicios (
    reserva_id INTEGER NOT NULL REFERENCES reservas(id) ON DELETE CASCADE,
    servicio_id INTEGER REFERENCES servicios(id) ON DELETE SET NULL,
    nombre TEXT NOT NULL,
    duracion INTEGER NOT NULL,
    precio REAL
  );
  CREATE TABLE IF NOT EXISTS ajustes (
    clave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );
`;

export const ESTADOS = ['pendiente', 'confirmado', 'cancelado', 'finalizado'];

export class ErrorReserva extends Error {}

const SERVICIOS = `SELECT s.*, c.nombre AS categoria FROM servicios s JOIN categorias c ON c.id = s.categoria_id`;
const RESERVAS = `SELECT r.*, c.nombre, c.telefono FROM reservas r JOIN clientas c ON c.id = r.clienta_id`;

export function crearDatos(ruta) {
  const bd = new DatabaseSync(ruta);
  bd.exec(ESQUEMA);
  migrarEstadoPendiente(bd);

  function transaccion(fn) {
    bd.exec('BEGIN IMMEDIATE');
    try {
      const resultado = fn();
      bd.exec('COMMIT');
      return resultado;
    } catch (error) {
      bd.exec('ROLLBACK');
      throw error;
    }
  }

  const conServicios = (reserva) =>
    reserva && { ...reserva, servicios: bd.prepare('SELECT * FROM reserva_servicios WHERE reserva_id = ?').all(reserva.id) };

  const horariosDe = (fecha) => bd.prepare('SELECT hora FROM horarios WHERE fecha = ? ORDER BY hora').all(fecha).map((f) => f.hora);
  const bloqueo = (fecha) => bd.prepare('SELECT * FROM bloqueos WHERE fecha = ?').get(fecha);
  // Horas con un turno activo ese día.
  const ocupadas = (fecha, excluir = 0) =>
    bd.prepare("SELECT hora FROM reservas WHERE fecha = ? AND estado != 'cancelado' AND id != ?").all(fecha, excluir).map((f) => f.hora);

  const libres = (fecha, excluir = 0, hoy = ahora()) =>
    horariosLibres({ fecha, horarios: horariosDe(fecha), ocupadas: ocupadas(fecha, excluir), bloqueado: Boolean(bloqueo(fecha)), hoy });

  // Servicios activos pedidos, en el orden del catálogo; error si falta alguno.
  function serviciosElegidos(ids) {
    const unicos = [...new Set(ids)];
    const servicios = unicos.map((id) => bd.prepare(`${SERVICIOS} WHERE s.id = ? AND s.activo = 1`).get(id)).filter(Boolean);
    if (!unicos.length || servicios.length !== unicos.length) throw new ErrorReserva('Elegí al menos un servicio disponible.');
    return servicios;
  }

  function guardarClienta(nombre, telefono) {
    bd.prepare('INSERT INTO clientas (nombre, telefono) VALUES (?, ?) ON CONFLICT (telefono) DO UPDATE SET nombre = excluded.nombre').run(nombre, telefono);
    return bd.prepare('SELECT id FROM clientas WHERE telefono = ?').get(telefono).id;
  }

  function guardarServiciosDeReserva(reservaId, servicios) {
    bd.prepare('DELETE FROM reserva_servicios WHERE reserva_id = ?').run(reservaId);
    const insertar = bd.prepare('INSERT INTO reserva_servicios (reserva_id, servicio_id, nombre, duracion, precio) VALUES (?, ?, ?, ?, ?)');
    for (const s of servicios) insertar.run(reservaId, s.id, s.nombre, s.duracion, s.precio);
  }

  const reserva = (id) => conServicios(bd.prepare(`${RESERVAS} WHERE r.id = ?`).get(id));

  return {
    transaccion,

    // Usuarios (administradoras)
    hayAdmin: () => Boolean(bd.prepare('SELECT 1 FROM usuarios LIMIT 1').get()),
    usuario: (id) => (id ? bd.prepare('SELECT id, email, nombre, rol FROM usuarios WHERE id = ?').get(id) : undefined),
    usuarioPorEmail: (email) => bd.prepare('SELECT * FROM usuarios WHERE email = ?').get(String(email ?? '').trim()),
    crearUsuario: ({ email, nombre, claveHash }) =>
      bd.prepare('INSERT INTO usuarios (email, nombre, clave) VALUES (?, ?, ?)').run(email, nombre, claveHash).lastInsertRowid,

    // Ajustes del negocio (contacto, conexión con Google)
    ajustes: () => Object.fromEntries(bd.prepare('SELECT clave, valor FROM ajustes').all().map((f) => [f.clave, f.valor])),
    guardarAjustes(valores) {
      const guardar = bd.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor');
      for (const [clave, valor] of Object.entries(valores)) guardar.run(clave, valor);
    },
    borrarAjuste: (clave) => bd.prepare('DELETE FROM ajustes WHERE clave = ?').run(clave),

    // Categorías
    categorias: () =>
      bd.prepare('SELECT c.*, (SELECT COUNT(*) FROM servicios s WHERE s.categoria_id = c.id) AS cantidad FROM categorias c ORDER BY orden, nombre').all(),
    categoria: (id) => bd.prepare('SELECT * FROM categorias WHERE id = ?').get(id),
    guardarCategoria({ id, nombre, descripcion, orden }) {
      if (id) bd.prepare('UPDATE categorias SET nombre = ?, descripcion = ?, orden = ? WHERE id = ?').run(nombre, descripcion, orden, id);
      else return bd.prepare('INSERT INTO categorias (nombre, descripcion, orden) VALUES (?, ?, ?)').run(nombre, descripcion, orden).lastInsertRowid;
      return id;
    },
    borrarCategoria: (id) => bd.prepare('DELETE FROM categorias WHERE id = ?').run(id),

    // Servicios
    servicios: ({ soloActivos = false, categoriaId = null, destacados = false } = {}) =>
      bd
        .prepare(
          `${SERVICIOS} WHERE (? = 0 OR s.activo = 1) AND (? IS NULL OR s.categoria_id = ?) AND (? = 0 OR s.destacado = 1)
           ORDER BY c.orden, c.nombre, s.nombre`,
        )
        .all(Number(soloActivos), categoriaId, categoriaId, Number(destacados)),
    servicio: (id) => bd.prepare(`${SERVICIOS} WHERE s.id = ?`).get(id),
    guardarServicio({ id, categoria_id, nombre, descripcion, duracion, precio, imagen, destacado, activo }) {
      const valores = [categoria_id, nombre, descripcion, duracion, precio, imagen, Number(destacado), Number(activo)];
      if (id) {
        bd.prepare('UPDATE servicios SET categoria_id = ?, nombre = ?, descripcion = ?, duracion = ?, precio = ?, imagen = ?, destacado = ?, activo = ? WHERE id = ?').run(...valores, id);
        return id;
      }
      return bd
        .prepare('INSERT INTO servicios (categoria_id, nombre, descripcion, duracion, precio, imagen, destacado, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(...valores).lastInsertRowid;
    },
    borrarServicio: (id) => bd.prepare('DELETE FROM servicios WHERE id = ?').run(id),
    serviciosElegidos,

    // Disponibilidad
    horariosDe,
    bloqueo,
    libres,
    // Días del rango con al menos un horario libre.
    diasConLugar(desde, hasta) {
      const hoy = ahora();
      return bd
        .prepare('SELECT DISTINCT fecha FROM horarios WHERE fecha BETWEEN ? AND ? AND fecha >= ? ORDER BY fecha')
        .all(desde, hasta, hoy.fecha)
        .map((f) => f.fecha)
        .filter((fecha) => libres(fecha, 0, hoy).length);
    },
    // Resumen por día del rango para los calendarios del panel.
    resumenDias(desde, hasta) {
      const dias = {};
      const dia = (fecha) => (dias[fecha] ??= { horarios: 0, turnos: 0, bloqueo: null });
      for (const f of bd.prepare('SELECT fecha, COUNT(*) AS n FROM horarios WHERE fecha BETWEEN ? AND ? GROUP BY fecha').all(desde, hasta)) dia(f.fecha).horarios = f.n;
      for (const f of bd.prepare("SELECT fecha, COUNT(*) AS n FROM reservas WHERE estado != 'cancelado' AND fecha BETWEEN ? AND ? GROUP BY fecha").all(desde, hasta))
        dia(f.fecha).turnos = f.n;
      for (const f of bd.prepare('SELECT * FROM bloqueos WHERE fecha BETWEEN ? AND ?').all(desde, hasta)) dia(f.fecha).bloqueo = f.motivo || 'No disponible';
      return dias;
    },
    agregarHorarios(fechas, horas) {
      const insertar = bd.prepare('INSERT OR IGNORE INTO horarios (fecha, hora) VALUES (?, ?)');
      return transaccion(() => fechas.reduce((total, fecha) => total + horas.reduce((n, hora) => n + Number(insertar.run(fecha, hora).changes), 0), 0));
    },
    // No deja borrar un horario con un turno activo: primero hay que mover o cancelar el turno.
    borrarHorario(fecha, hora) {
      if (ocupadas(fecha).includes(hora)) throw new ErrorReserva(`El horario ${hora} tiene un turno reservado: cancelalo o movelo antes de borrarlo.`);
      bd.prepare('DELETE FROM horarios WHERE fecha = ? AND hora = ?').run(fecha, hora);
    },
    bloquear(fechas, motivo) {
      const conTurnos = fechas.filter((fecha) => ocupadas(fecha).length);
      if (conTurnos.length) throw new ErrorReserva(`Hay turnos activos el ${conTurnos.join(', ')}: cancelalos o movelos antes de bloquear.`);
      const insertar = bd.prepare('INSERT INTO bloqueos (fecha, motivo) VALUES (?, ?) ON CONFLICT (fecha) DO UPDATE SET motivo = excluded.motivo');
      transaccion(() => fechas.forEach((fecha) => insertar.run(fecha, motivo)));
    },
    desbloquear: (fecha) => bd.prepare('DELETE FROM bloqueos WHERE fecha = ?').run(fecha),

    // Reservas
    clienta: (id) => (id ? bd.prepare('SELECT * FROM clientas WHERE id = ?').get(id) : undefined),
    guardarClienta,
    reserva,
    reservaPorCodigo: (codigo) => conServicios(bd.prepare(`${RESERVAS} WHERE r.codigo = ?`).get(codigo)),
    reservas: (desde, hasta, { conCanceladas = true } = {}) =>
      bd
        .prepare(`${RESERVAS} WHERE r.fecha BETWEEN ? AND ? AND (? = 1 OR r.estado != 'cancelado') ORDER BY r.fecha, r.hora`)
        .all(desde, hasta, Number(conCanceladas))
        .map(conServicios),
    // Turnos por confirmar, de cualquier fecha: la administradora los resuelve desde el panel.
    // shortcut: un pendiente no vence solo; liberarlo pasadas ~2 h sin confirmar (ver README, deuda técnica).
    pendientes: () => bd.prepare(`${RESERVAS} WHERE r.estado = 'pendiente' ORDER BY r.fecha, r.hora`).all().map(conServicios),
    proximas: (hoy = ahora(), limite = 1000) =>
      bd
        .prepare(`${RESERVAS} WHERE r.estado IN ('pendiente', 'confirmado') AND (r.fecha > ? OR (r.fecha = ? AND r.hora > ?)) ORDER BY r.fecha, r.hora LIMIT ?`)
        .all(hoy.fecha, hoy.fecha, hoy.hora, limite)
        .map(conServicios),
    guardarEventoGoogle: (id, evento) => bd.prepare('UPDATE reservas SET google_evento = ? WHERE id = ?').run(evento, id),

    // Todo dentro de una transacción: la verificación del horario y el alta no pueden separarse,
    // así dos clientas no se quedan con el mismo turno.
    crearReserva({ nombre, telefono, servicioIds, fecha, hora, observaciones = '' }, hoy = ahora()) {
      return transaccion(() => {
        const servicios = serviciosElegidos(servicioIds);
        const duracion = servicios.reduce((total, s) => total + s.duracion, 0);
        if (!FECHA.test(fecha) || !HORA.test(hora)) throw new ErrorReserva('Fecha u horario inválidos.');
        if (yaPaso(fecha, hora, hoy)) throw new ErrorReserva('Ese horario ya pasó. Elegí otro.');
        if (!libres(fecha, 0, hoy).includes(hora)) throw new ErrorReserva('Ese horario ya no está disponible. Elegí otro, por favor.');
        const codigo = randomBytes(9).toString('base64url');
        const id = bd
          .prepare('INSERT INTO reservas (codigo, clienta_id, fecha, hora, duracion, observaciones) VALUES (?, ?, ?, ?, ?, ?)')
          .run(codigo, guardarClienta(nombre, telefono), fecha, hora, duracion, observaciones).lastInsertRowid;
        guardarServiciosDeReserva(id, servicios);
        return reserva(id);
      });
    },

    // Desde el panel: cambia datos, servicios, día, horario o estado. Si el turno queda activo en otro horario
    // (o se reactiva uno cancelado), se vuelve a verificar que esté libre.
    modificarReserva(id, { nombre, telefono, servicioIds, fecha, hora, observaciones, estado }, hoy = ahora()) {
      return transaccion(() => {
        const actual = reserva(id);
        if (!actual) throw new ErrorReserva('El turno no existe.');
        if (!ESTADOS.includes(estado)) throw new ErrorReserva('Estado inválido.');
        if (!FECHA.test(fecha) || !HORA.test(hora)) throw new ErrorReserva('Fecha u horario inválidos.');
        const mismosServicios = servicioIds.join() === actual.servicios.map((s) => s.servicio_id).join();
        const servicios = mismosServicios ? null : serviciosElegidos(servicioIds);
        const duracion = servicios ? servicios.reduce((total, s) => total + s.duracion, 0) : actual.duracion;
        const cambiaLugar = fecha !== actual.fecha || hora !== actual.hora || actual.estado === 'cancelado';
        if (estado !== 'cancelado' && cambiaLugar) {
          if (yaPaso(fecha, hora, hoy) && (estado === 'confirmado' || estado === 'pendiente')) throw new ErrorReserva('No se puede mover un turno a un horario que ya pasó.');
          if (!horariosDe(fecha).includes(hora)) throw new ErrorReserva(`El ${fecha} no tiene publicado el horario ${hora}. Agregalo en Disponibilidad primero.`);
          if (bloqueo(fecha)) throw new ErrorReserva('Ese día está bloqueado.');
          if (ocupadas(fecha, id).includes(hora)) throw new ErrorReserva('Ese horario ya tiene otro turno.');
        }
        bd.prepare('UPDATE reservas SET clienta_id = ?, fecha = ?, hora = ?, duracion = ?, observaciones = ?, estado = ? WHERE id = ?').run(
          guardarClienta(nombre, telefono),
          fecha,
          hora,
          duracion,
          observaciones,
          estado,
          id,
        );
        if (servicios) guardarServiciosDeReserva(id, servicios);
        return reserva(id);
      });
    },
  };
}

// Bases creadas antes del estado "pendiente": SQLite no deja cambiar un CHECK, así que se rehace la tabla con los mismos datos.
function migrarEstadoPendiente(bd) {
  const { sql } = bd.prepare("SELECT sql FROM sqlite_master WHERE name = 'reservas'").get();
  if (sql.includes("'pendiente'")) return;
  bd.exec('PRAGMA foreign_keys = OFF; BEGIN');
  try {
    // Se crea la nueva y se renombra esa: renombrar la vieja haría que reserva_servicios apunte a la tabla borrada.
    bd.exec(`${ESQUEMA.match(/CREATE TABLE IF NOT EXISTS reservas \([\s\S]*?\n  \);/)[0].replace('reservas (', 'reservas_nueva (')}
      INSERT INTO reservas_nueva SELECT * FROM reservas;
      DROP TABLE reservas;
      ALTER TABLE reservas_nueva RENAME TO reservas;
      CREATE INDEX IF NOT EXISTS reservas_fecha ON reservas (fecha);
      COMMIT;`);
  } catch (error) {
    bd.exec('ROLLBACK');
    throw error;
  } finally {
    bd.exec('PRAGMA foreign_keys = ON');
  }
}

// Minutos desde la medianoche en que termina un turno.
export const finDe = (turno) => aMinutos(turno.hora) + turno.duracion;
