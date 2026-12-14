import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearApp } from '../src/app.js';
import { crearDatos } from '../src/datos.js';
import { crearGoogle } from '../src/google.js';
import { hashClave } from '../src/sesion.js';
import { ahora, sumarDias } from '../src/turnos.js';

const CLAVE = 'clave-de-prueba';
const manana = sumarDias(ahora().fecha, 1);
const ayer = sumarDias(ahora().fecha, -1);

describe('aplicación', () => {
  let servidor, base, carpeta, datos, cookie = '', clienta = '', manos, facial;
  const llamadasGoogle = [];

  const pedir = (ruta, opciones = {}) =>
    fetch(base + ruta, { redirect: 'manual', ...opciones, headers: { cookie: [cookie, clienta].filter(Boolean).join('; '), ...opciones.headers } });
  const enviar = (ruta, campos) => {
    const form = new URLSearchParams();
    for (const [nombre, valor] of Object.entries(campos)) for (const v of [valor].flat()) form.append(nombre, v);
    return pedir(ruta, { method: 'POST', body: form });
  };
  const reservar = (campos) => enviar('/reservar', { fecha: manana, hora: '10:00', s: [manos], ...campos });
  // Entra como clienta (nombre y teléfono) y devuelve la cookie.
  const entrar = async (nombre, telefono) => {
    clienta = '';
    const respuesta = await enviar('/entrar', { nombre, telefono, volver: '/reservar/fecha?s=1' });
    assert.equal(respuesta.headers.get('location'), '/reservar/fecha?s=1');
    clienta = respuesta.headers.get('set-cookie').split(';')[0];
  };

  before(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'estudio-test-'));
    datos = crearDatos(':memory:');
    datos.crearUsuario({ email: 'admin@test.com', nombre: 'Admin', claveHash: hashClave(CLAVE) });
    const categoria = Number(datos.guardarCategoria({ nombre: 'Manos', descripcion: '', orden: 1 }));
    manos = Number(datos.guardarServicio({ categoria_id: categoria, nombre: 'Capping', descripcion: '', duracion: 90, precio: 1000, imagen: null, destacado: true, activo: true }));
    facial = Number(datos.guardarServicio({ categoria_id: categoria, nombre: 'Manicura', descripcion: '', duracion: 30, precio: null, imagen: null, destacado: false, activo: true }));
    datos.agregarHorarios([manana, ayer], ['10:00', '11:00', '12:00', '14:00']);
    // Google "conectado" con un fetch falso: se verifica que cada cambio llegue al calendario.
    datos.guardarAjustes({ google_refresh: 'r', whatsapp: '5491100000000' });
    const pedirFalso = async (url, { method }) => {
      llamadasGoogle.push(`${method} ${url.split('/').at(-1)}`);
      return Response.json(url.includes('token') ? { access_token: 't', expires_in: 3600 } : { id: 'evento1' });
    };
    const google = crearGoogle({ clienteId: 'c', clienteSecreto: 's', urlPublica: 'http://x', zona: 'UTC', datos, pedir: pedirFalso });
    servidor = crearApp({ datos, google, carpetaSubidas: carpeta, secreto: 'x'.repeat(32), nombreNegocio: 'Prueba' }).listen(0);
    await new Promise((listo) => servidor.once('listening', listo));
    base = `http://localhost:${servidor.address().port}`;
  });

  after(() => {
    servidor.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('para reservar pide entrar con nombre y teléfono, y vuelve al mismo paso', async () => {
    const ruta = `/reservar/horario?s=${manos}&fecha=${manana}`;
    assert.equal((await pedir(ruta)).headers.get('location'), `/entrar?volver=${encodeURIComponent(ruta)}`);
    assert.equal((await reservar({})).headers.get('location'), '/entrar?volver=%2Freservar');
    assert.equal((await enviar('/entrar', { nombre: 'Ana', telefono: 'abc' })).status, 400);
    // ?volver= solo acepta pasos de la reserva: no puede mandar a otro sitio.
    assert.equal((await enviar('/entrar', { nombre: 'Ana Pérez', telefono: '1145678901', volver: '//malo.com' })).headers.get('location'), '/reservar');
    await entrar('Ana Pérez', '11 4567-8901');
  });

  it('la sesión de la clienta vale en otra instancia con su propia base (Vercel)', async () => {
    const otra = crearApp({ datos: crearDatos(':memory:'), google: crearGoogle({ datos }), carpetaSubidas: carpeta, secreto: 'x'.repeat(32), nombreNegocio: 'Prueba' }).listen(0);
    await new Promise((listo) => otra.once('listening', listo));
    try {
      const respuesta = await fetch(`http://localhost:${otra.address().port}/reservar/datos?s=${manos}&fecha=${manana}&hora=10:00`, { redirect: 'manual', headers: { cookie: clienta } });
      assert.equal(respuesta.status, 303); // la otra base no tiene el servicio: vuelve a elegir, pero no pide entrar
      assert.doesNotMatch(respuesta.headers.get('location'), /entrar/);
    } finally {
      otra.close();
    }
  });

  it('muestra las páginas públicas', async () => {
    for (const ruta of ['/', '/servicios', `/servicios/${manos}`, '/reservar', `/reservar/fecha?s=${manos}`, `/reservar/horario?s=${manos}&fecha=${manana}`, `/reservar/datos?s=${manos}&fecha=${manana}&hora=10:00`]) {
      assert.equal((await pedir(ruta)).status, 200, ruta);
    }
  });

  it('reserva un turno, bloquea el horario y no deja reservarlo dos veces', async () => {
    const respuesta = await reservar({ s: [manos, facial], observaciones: 'Hola' });
    assert.equal(respuesta.status, 303);
    const confirmacion = await (await pedir(respuesta.headers.get('location'))).text();
    assert.match(confirmacion, /Ana Pérez/);
    assert.match(confirmacion, /2 h/); // 90 + 30 minutos, estimado
    assert.match(confirmacion, /Casi listo/);
    assert.match(confirmacion, /href="https:\/\/wa\.me\/5491100000000\?text=[^"]*Capping/);

    // Queda pendiente y ya bloquea la hora elegida (solo esa, aunque el turno dure 2 h).
    assert.equal(datos.reservas(manana, manana)[0].estado, 'pendiente');
    assert.deepEqual(datos.libres(manana), ['11:00', '12:00', '14:00']);
    await entrar('Otra Clienta', '1199998888');
    assert.equal((await reservar({ hora: '10:00' })).status, 409);
    assert.equal(llamadasGoogle.filter((l) => l.startsWith('POST events')).length, 1);
  });

  it('rechaza fechas pasadas, horarios no publicados y datos inválidos', async () => {
    assert.equal((await reservar({ fecha: ayer, hora: '14:00' })).status, 409);
    assert.equal((await reservar({ hora: '13:00' })).status, 409);
    assert.equal((await reservar({ hora: '14:00', s: [] })).headers.get('location'), '/reservar?falta');
  });

  it('el panel pide sesión', async () => {
    assert.equal((await pedir('/admin')).headers.get('location'), '/ingresar');
    assert.equal((await enviar('/ingresar', { email: 'admin@test.com', clave: 'mal' })).status, 401);
    const respuesta = await enviar('/ingresar', { email: 'admin@test.com', clave: CLAVE });
    cookie = respuesta.headers.get('set-cookie').split(';')[0];
    for (const ruta of ['/admin', '/admin/agenda?vista=semana', '/admin/agenda?vista=mes', '/admin/disponibilidad', '/admin/servicios', '/admin/categorias', '/admin/ajustes']) {
      assert.equal((await pedir(ruta)).status, 200, ruta);
    }
  });

  it('la administradora confirma un pendiente o libera su horario', async () => {
    assert.match(await (await pedir('/admin')).text(), /Por confirmar/);
    await entrar('Clienta Pendiente', '1177776666');
    await reservar({ hora: '14:00' });
    const [confirmar, liberar] = datos.pendientes();
    const respuesta = await enviar(`/admin/reservas/${confirmar.id}/estado`, { estado: 'confirmado', volver: '/admin/agenda' });
    assert.equal(respuesta.headers.get('location'), '/admin/agenda');
    assert.equal(datos.reserva(confirmar.id).estado, 'confirmado');
    // Liberar = cancelar: el horario vuelve a estar disponible. Un volver externo se ignora.
    const liberado = await enviar(`/admin/reservas/${liberar.id}/estado`, { estado: 'cancelado', volver: 'https://malo.com' });
    assert.equal(liberado.headers.get('location'), `/admin/reservas/${liberar.id}?guardado`);
    assert.ok(datos.libres(manana).includes('14:00'));
    assert.deepEqual(datos.pendientes(), []);
  });

  it('no deja borrar un horario reservado ni bloquear un día con turnos; cancelar libera el horario', async () => {
    assert.equal((await enviar('/admin/horarios/borrar', { fecha: manana, hora: '10:00' })).status, 409);
    assert.equal((await enviar('/admin/horarios/borrar', { fecha: manana, hora: '11:00' })).status, 303);
    assert.equal((await enviar('/admin/bloqueos', { desde: manana })).status, 409);
    const [turno] = datos.reservas(manana, manana);
    assert.equal((await enviar(`/admin/reservas/${turno.id}/estado`, { estado: 'cancelado' })).status, 303);
    assert.deepEqual(datos.libres(manana), ['10:00', '12:00', '14:00']);
    assert.ok(llamadasGoogle.includes('DELETE evento1'));
  });

  it('modifica un turno solo a un horario libre y publicado', async () => {
    await reservar({ hora: '12:00', s: [facial] });
    const [turno] = datos.reservas(manana, manana, { conCanceladas: false });
    const cambio = { nombre: 'Ana Pérez', telefono: '1145678901', fecha: manana, estado: 'confirmado', s: [facial] };
    assert.equal((await enviar(`/admin/reservas/${turno.id}`, { ...cambio, hora: '13:00' })).status, 409);
    await reservar({ hora: '10:00', s: [facial] });
    assert.equal((await enviar(`/admin/reservas/${turno.id}`, { ...cambio, hora: '10:00' })).status, 409);
    assert.equal((await enviar(`/admin/reservas/${turno.id}`, { ...cambio, hora: '14:00' })).status, 303);
    assert.equal(datos.reserva(turno.id).hora, '14:00');
    assert.ok(llamadasGoogle.includes('PATCH evento1'));
  });

  it('publica horarios en un día y bloquea fechas', async () => {
    const desde = sumarDias(manana, 7);
    const respuesta = await enviar('/admin/horarios', { fecha: desde, horas: '10:00, 15' });
    assert.match(await respuesta.text(), /Se publicaron 2 horarios/);
    assert.deepEqual(datos.horariosDe(desde), ['10:00', '15:00']);
    await enviar('/admin/bloqueos', { desde, hasta: sumarDias(desde, 3), motivo: 'Vacaciones' });
    assert.deepEqual(datos.libres(desde), []);
  });

  it('gestiona servicios y categorías', async () => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ nombre: 'Nuevo', categoria_id: '1', duracion: '45', precio: '', activo: 'on' })) form.append(k, v);
    assert.equal((await pedir('/admin/servicios', { method: 'POST', body: form })).status, 303);
    assert.ok(datos.servicios().some((s) => s.nombre === 'Nuevo' && s.precio === null));
    assert.equal((await enviar('/admin/categorias/1/borrar', {})).status, 409);
  });
});
