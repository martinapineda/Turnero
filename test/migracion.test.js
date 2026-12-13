import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { crearDatos } from '../src/datos.js';
import { ahora, sumarDias } from '../src/turnos.js';

it('una base anterior al estado "pendiente" se migra sin perder turnos y sigue aceptando reservas', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'migracion-'));
  const ruta = join(carpeta, 'vieja.db');
  const vieja = new DatabaseSync(ruta);
  vieja.exec(`
    CREATE TABLE clientas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, telefono TEXT NOT NULL UNIQUE, creado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE reservas (id INTEGER PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, clienta_id INTEGER NOT NULL REFERENCES clientas(id), fecha TEXT NOT NULL, hora TEXT NOT NULL,
      duracion INTEGER NOT NULL, observaciones TEXT NOT NULL DEFAULT '',
      estado TEXT NOT NULL DEFAULT 'confirmado' CHECK (estado IN ('confirmado', 'cancelado', 'finalizado')),
      pago_estado TEXT NOT NULL DEFAULT 'sin_pago', sena REAL, google_evento TEXT, creado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE reserva_servicios (reserva_id INTEGER NOT NULL REFERENCES reservas(id) ON DELETE CASCADE, servicio_id INTEGER, nombre TEXT NOT NULL, duracion INTEGER NOT NULL, precio REAL);
    INSERT INTO clientas (nombre, telefono) VALUES ('Vieja', '1100000000');
    INSERT INTO reservas (codigo, clienta_id, fecha, hora, duracion) VALUES ('abcdefghijkl', 1, '2026-01-01', '10:00', 60);
    INSERT INTO reserva_servicios VALUES (1, NULL, 'Capping', 60, NULL);`);
  vieja.close();

  const datos = crearDatos(ruta);
  assert.equal(datos.reservaPorCodigo('abcdefghijkl').servicios[0].nombre, 'Capping');
  const categoria = Number(datos.guardarCategoria({ nombre: 'Manos', descripcion: '', orden: 1 }));
  const servicio = Number(datos.guardarServicio({ categoria_id: categoria, nombre: 'Manicura', descripcion: '', duracion: 30, precio: null, imagen: null, destacado: false, activo: true }));
  const fecha = sumarDias(ahora().fecha, 1);
  datos.agregarHorarios([fecha], ['10:00']);
  const nueva = datos.crearReserva({ nombre: 'Nueva', telefono: '1122222222', servicioIds: [servicio], fecha, hora: '10:00' });
  assert.equal(nueva.estado, 'pendiente');
  assert.equal(nueva.servicios[0].nombre, 'Manicura');
  rmSync(carpeta, { recursive: true, force: true });
});
