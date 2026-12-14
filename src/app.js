import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ErrorReserva } from './datos.js';
import { claveCorrecta, crearSesion, DURACION_SESION_MS } from './sesion.js';
import { ahora, FECHA, HORA, lunesDe, semanasDelMes, sumarDias, yaPaso } from './turnos.js';
import { crearVistas } from './vistas.js';

const TIPOS_IMAGEN = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TIPOS_SERVIDOS = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  css: 'text/css; charset=utf-8',
  woff2: 'font/woff2',
  js: 'text/javascript; charset=utf-8',
};
const MAX_CUERPO = 6 * 1024 * 1024;
const MAX_IMAGEN = 5 * 1024 * 1024;
const SEGURIDAD = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'",
  'Referrer-Policy': 'same-origin',
};
const CARPETA_PUBLICA = new URL('../publico/', import.meta.url).pathname;
const MES = /^\d{4}-\d{2}$/;
const DURACION_CLIENTA_MS = 180 * 24 * 60 * 60 * 1000;

class ErrorPedido extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const texto = (form, campo) => String(form.get(campo) ?? '').trim();
const ids = (valores) => [...new Set(valores.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);

async function leerFormulario(req) {
  const largo = Number(req.headers['content-length']);
  if (!largo || largo > MAX_CUERPO) throw new ErrorPedido(413, 'El envío está vacío o supera el límite de 6 MB.');
  const cabeceras = new Headers();
  for (const [nombre, valor] of Object.entries(req.headers)) if (typeof valor === 'string') cabeceras.set(nombre, valor);
  return new Request('http://local', { method: 'POST', headers: cabeceras, body: Readable.toWeb(req), duplex: 'half' }).formData();
}

const pagina = (cuerpo, estado = 200) => ({ estado, tipo: 'text/html; charset=utf-8', cuerpo });
const redirigir = (ubicacion, cabeceras = {}) => ({ estado: 303, cabeceras: { Location: ubicacion, ...cabeceras } });

// Nombre y teléfono guardados en la cookie de la clienta; null si es una cookie vieja (con id) o rota.
function leerClientaCookie(id) {
  try {
    const { nombre, telefono } = JSON.parse(Buffer.from(id ?? '', 'base64url').toString());
    return typeof nombre === 'string' && typeof telefono === 'string' ? { nombre, telefono } : null;
  } catch {
    return null;
  }
}

// Datos de una clienta: se validan acá porque vienen de un formulario público.
export function leerClienta(form) {
  const valores = { nombre: texto(form, 'nombre').replace(/\s+/g, ' '), telefono: texto(form, 'telefono'), observaciones: texto(form, 'observaciones') };
  const digitos = valores.telefono.replace(/\D/g, '');
  let error = null;
  if (valores.nombre.length < 3 || valores.nombre.length > 80) error = 'Ingresá tu nombre y apellido.';
  else if (digitos.length < 8 || digitos.length > 15 || /[^\d\s()+-]/.test(valores.telefono)) error = 'Ingresá un teléfono válido (solo números, con código de área).';
  else if (valores.observaciones.length > 500) error = 'Las observaciones admiten hasta 500 caracteres.';
  return { valores, telefono: digitos, error };
}

// "10:00, 11:30 15" → ['10:00', '11:30', '15:00'], o null si alguno no es una hora válida.
export function leerHoras(textoHoras) {
  const horas = textoHoras
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((h) => (/^\d{1,2}$/.test(h) ? `${h}:00` : h).padStart(5, '0'));
  return horas.length && horas.every((h) => HORA.test(h)) ? [...new Set(horas)].sort() : null;
}

export function crearApp({ datos, google, carpetaSubidas, secreto, produccion = false, ...base }) {
  const sesion = crearSesion(secreto);
  // Las clientas entran con nombre y teléfono (sin clave) y quedan recordadas en este navegador.
  const sesionClienta = crearSesion(secreto, 'clienta', DURACION_CLIENTA_MS);
  // Lo guardado en el panel pisa lo del .env; las vistas leen este objeto en cada página.
  const negocio = { ...base, ...datos.ajustes() };
  const vistas = crearVistas(negocio);
  const noEncontrado = () => pagina(vistas.noEncontrado(), 404);
  const cookieSesion = (valor, segundos) =>
    // Lax (no Strict): la vuelta desde Google es una navegación desde otro sitio y tiene que llegar con la sesión.
    `sesion=${valor}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${segundos}${produccion ? '; Secure' : ''}`;
  const cookieClienta = (valor, segundos) => `clienta=${valor}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${segundos}${produccion ? '; Secure' : ''}`;
  // Solo rutas internas de la reserva: evita que ?volver= mande a otro sitio.
  const volverA = (valor) => (/^\/reservar(\/|\?|$)/.test(valor ?? '') ? valor : '/reservar');
  let estadoGoogle = null;

  async function servirArchivo(carpeta, archivo, extension, cabeceras = {}) {
    try {
      return { estado: 200, tipo: TIPOS_SERVIDOS[extension], cuerpo: await readFile(join(carpeta, archivo)), cabeceras };
    } catch (e) {
      if (e.code === 'ENOENT') return noEncontrado();
      throw e;
    }
  }

  // Servicios elegidos desde ?s=1&s=2; null si falta alguno o ninguno está disponible.
  function elegidosDe(url) {
    try {
      return datos.serviciosElegidos(ids(url.searchParams.getAll('s')));
    } catch (e) {
      if (e instanceof ErrorReserva) return null;
      throw e;
    }
  }
  const volverAServicios = (url) => redirigir(`/reservar?${url.searchParams.getAll('s').map((s) => `s=${encodeURIComponent(s)}`).join('&')}&falta`);

  // ——— Panel ———
  function disponibilidad(url, { error, ok } = {}, estado = 200) {
    const hoy = ahora();
    const fecha = FECHA.test(url.searchParams.get('fecha') ?? '') ? url.searchParams.get('fecha') : hoy.fecha;
    const mes = MES.test(url.searchParams.get('mes') ?? '') ? url.searchParams.get('mes') : fecha.slice(0, 7);
    const semanas = semanasDelMes(mes).flat().filter(Boolean);
    const turnos = datos.reservas(fecha, fecha, { conCanceladas: false });
    const horarios = datos.horariosDe(fecha).map((hora) => ({
      hora,
      pasado: yaPaso(fecha, hora, hoy),
      turno: turnos.find((t) => t.hora === hora),
    }));
    return pagina(
      vistas.adminDisponibilidad({ mes, fecha, hoy: hoy.fecha, resumen: datos.resumenDias(semanas[0], semanas.at(-1)), horarios, bloqueo: datos.bloqueo(fecha), error, ok }),
      estado,
    );
  }

  // Fechas desde/hasta (inclusive) para bloquear; máximo un año.
  function fechasDe(form) {
    const desde = texto(form, 'desde');
    const hasta = texto(form, 'hasta') || desde;
    if (!FECHA.test(desde) || !FECHA.test(hasta) || hasta < desde) return { error: 'Revisá las fechas.' };
    if (desde < ahora().fecha) return { error: 'No se pueden modificar fechas pasadas.' };
    const fechas = [];
    for (let f = desde; f <= hasta && fechas.length < 366; f = sumarDias(f, 1)) fechas.push(f);
    return { desde, fechas };
  }

  const verReserva = (reserva, extra = {}, estado = 200) =>
    pagina(
      vistas.adminReserva({
        reserva,
        categorias: datos.categorias(),
        servicios: datos.servicios({ soloActivos: true }),
        horarios: datos.horariosDe(extra.valores?.fecha ?? reserva.fecha),
        ...extra,
      }),
      estado,
    );

  async function guardarServicio(req, id = null) {
    const actual = id ? datos.servicio(id) : null;
    if (id && !actual) return noEncontrado();
    const form = await leerFormulario(req);
    const precioTexto = texto(form, 'precio');
    const servicio = {
      id,
      nombre: texto(form, 'nombre'),
      categoria_id: Number(texto(form, 'categoria_id')),
      descripcion: texto(form, 'descripcion'),
      duracion: Number(texto(form, 'duracion')),
      precio: precioTexto === '' ? null : Number(precioTexto),
      imagen: form.has('quitar_imagen') ? null : (actual?.imagen ?? null),
      destacado: form.has('destacado'),
      activo: form.has('activo'),
    };
    const imagen = form.get('imagen');
    const hayImagen = imagen && typeof imagen === 'object' && imagen.size > 0;
    let error = null;
    if (!servicio.nombre || servicio.nombre.length > 80) error = 'El nombre es obligatorio (hasta 80 caracteres).';
    else if (!datos.categoria(servicio.categoria_id)) error = 'Elegí una categoría.';
    else if (!Number.isInteger(servicio.duracion) || servicio.duracion < 5 || servicio.duracion > 600) error = 'La duración tiene que ser un número de minutos entre 5 y 600.';
    else if (servicio.precio !== null && !(Number.isFinite(servicio.precio) && servicio.precio >= 0)) error = 'El precio tiene que ser un número positivo o quedar vacío.';
    else if (servicio.descripcion.length > 600) error = 'La descripción admite hasta 600 caracteres.';
    else if (hayImagen && (!TIPOS_IMAGEN[imagen.type] || imagen.size > MAX_IMAGEN)) error = 'La imagen tiene que ser JPG, PNG o WebP de hasta 5 MB.';
    if (error) return pagina(vistas.formularioServicio({ servicio: { ...servicio, imagen: actual?.imagen }, categorias: datos.categorias(), error }), 400);
    if (hayImagen) {
      // El nombre lo genera el servidor: el del archivo subido nunca toca el disco.
      servicio.imagen = `${randomUUID()}.${TIPOS_IMAGEN[imagen.type]}`;
      await writeFile(join(carpetaSubidas, servicio.imagen), Buffer.from(await imagen.arrayBuffer()));
    }
    datos.guardarServicio(servicio);
    if (actual?.imagen && actual.imagen !== servicio.imagen) await unlink(join(carpetaSubidas, actual.imagen)).catch(() => {});
    return redirigir('/admin/servicios');
  }

  async function guardarCategoria(req, id = null) {
    const form = await leerFormulario(req);
    const categoria = { id, nombre: texto(form, 'nombre'), descripcion: texto(form, 'descripcion'), orden: Number(texto(form, 'orden')) || 0 };
    let error = null;
    if (!categoria.nombre || categoria.nombre.length > 40) error = 'El nombre de la categoría es obligatorio (hasta 40 caracteres).';
    else if (categoria.descripcion.length > 140) error = 'La descripción admite hasta 140 caracteres.';
    else if (datos.categorias().some((c) => c.nombre.toLowerCase() === categoria.nombre.toLowerCase() && c.id !== id)) error = 'Ya existe una categoría con ese nombre.';
    if (error) return pagina(vistas.adminCategorias({ categorias: datos.categorias(), error }), 400);
    datos.guardarCategoria(categoria);
    return redirigir('/admin/categorias');
  }

  async function cambiarReserva(id, cambios, volver = `/admin/reservas/${id}?guardado`) {
    const actual = datos.reserva(id);
    if (!actual) return noEncontrado();
    const valores = {
      nombre: actual.nombre,
      telefono: actual.telefono,
      fecha: actual.fecha,
      hora: actual.hora,
      observaciones: actual.observaciones,
      estado: actual.estado,
      servicioIds: actual.servicios.map((s) => s.servicio_id),
      ...cambios,
    };
    try {
      const reserva = datos.modificarReserva(id, valores);
      await google.sincronizar(reserva);
      return redirigir(volver);
    } catch (e) {
      if (!(e instanceof ErrorReserva)) throw e;
      return verReserva(actual, { valores, error: e.message }, 409);
    }
  }

  const rutas = [
    // ——— Clientas ———
    ['GET', /^\/$/, () => pagina(vistas.inicio({ categorias: datos.categorias(), destacados: datos.servicios({ soloActivos: true, destacados: true }) }))],
    [
      'GET',
      /^\/servicios$/,
      ({ url }) => {
        const actual = datos.categoria(Number(url.searchParams.get('categoria'))) ?? null;
        return pagina(vistas.servicios({ categorias: datos.categorias(), actual, servicios: datos.servicios({ soloActivos: true, categoriaId: actual?.id ?? null }) }));
      },
    ],
    [
      'GET',
      /^\/servicios\/(\d+)$/,
      ({ params: [id] }) => {
        const servicio = datos.servicio(Number(id));
        return servicio?.activo ? pagina(vistas.servicio(servicio)) : noEncontrado();
      },
    ],
    [
      'GET',
      /^\/reservar$/,
      ({ url }) =>
        pagina(
          vistas.reservarServicios({
            categorias: datos.categorias(),
            servicios: datos.servicios({ soloActivos: true }),
            elegidos: ids(url.searchParams.getAll('s')),
            error: url.searchParams.has('falta') ? 'Elegí al menos un servicio disponible.' : null,
          }),
        ),
    ],
    [
      'GET',
      /^\/reservar\/fecha$/,
      ({ url }) => {
        const elegidos = elegidosDe(url);
        if (!elegidos) return volverAServicios(url);
        const hoy = ahora().fecha;
        const pedido = url.searchParams.get('mes') ?? '';
        const mes = MES.test(pedido) && pedido >= hoy.slice(0, 7) ? pedido : hoy.slice(0, 7);
        const dias = datos.diasConLugar(`${mes}-01`, `${mes}-31`);
        return pagina(vistas.reservarFecha({ elegidos, mes, dias, hoy }));
      },
    ],
    [
      'GET',
      /^\/reservar\/horario$/,
      ({ url }) => {
        const elegidos = elegidosDe(url);
        if (!elegidos) return volverAServicios(url);
        const fecha = url.searchParams.get('fecha') ?? '';
        if (!FECHA.test(fecha)) return redirigir(`/reservar/fecha?${url.searchParams}`);
        return pagina(vistas.reservarHorario({ elegidos, fecha, libres: datos.libres(fecha) }));
      },
    ],
    [
      'GET',
      /^\/reservar\/datos$/,
      ({ url, clienta }) => {
        const elegidos = elegidosDe(url);
        if (!elegidos) return volverAServicios(url);
        const fecha = url.searchParams.get('fecha') ?? '';
        const hora = url.searchParams.get('hora') ?? '';
        if (!FECHA.test(fecha) || !HORA.test(hora)) return redirigir(`/reservar/fecha?${url.searchParams}`);
        const error = datos.libres(fecha).includes(hora) ? null : 'Ese horario ya no está disponible. Elegí otro, por favor.';
        return pagina(vistas.reservarDatos({ clienta, elegidos, fecha, hora, error, volver: url.pathname + url.search }));
      },
    ],
    [
      'POST',
      /^\/reservar$/,
      async ({ req, clienta }) => {
        const form = await leerFormulario(req);
        const servicioIds = ids(form.getAll('s'));
        const fecha = texto(form, 'fecha');
        const hora = texto(form, 'hora');
        const observaciones = texto(form, 'observaciones').slice(0, 500);
        let elegidos;
        try {
          elegidos = datos.serviciosElegidos(servicioIds);
          const reserva = datos.crearReserva({ nombre: clienta.nombre, telefono: clienta.telefono, servicioIds, fecha, hora, observaciones });
          await google.sincronizar(reserva);
          return redirigir(`/turno/${reserva.codigo}`);
        } catch (e) {
          if (!(e instanceof ErrorReserva)) throw e;
          if (!elegidos || !FECHA.test(fecha) || !HORA.test(hora)) return redirigir('/reservar?falta');
          const volver = `/reservar/datos?${servicioIds.map((s) => `s=${s}`).join('&')}&fecha=${fecha}&hora=${hora}`;
          return pagina(vistas.reservarDatos({ clienta, elegidos, fecha, hora, observaciones, volver, error: e.message }), 409);
        }
      },
    ],
    [
      'GET',
      /^\/turno\/([\w-]{12})$/,
      ({ params: [codigo] }) => {
        const reserva = datos.reservaPorCodigo(codigo);
        return reserva ? pagina(vistas.confirmacion(reserva)) : noEncontrado();
      },
    ],
    ['GET', /^\/([\w-]+\.(css|js|woff2|svg))$/, ({ params: [archivo, ext] }) => servirArchivo(CARPETA_PUBLICA, archivo, ext, { 'Cache-Control': 'no-cache' })],
    [
      'GET',
      /^\/ilustraciones\/([\w-]+\.svg)$/,
      ({ params: [archivo] }) => servirArchivo(join(CARPETA_PUBLICA, 'ilustraciones'), archivo, 'svg', { 'Cache-Control': 'no-cache' }),
    ],
    [
      'GET',
      /^\/subidas\/([\w-]+\.(jpg|png|webp))$/,
      ({ params: [archivo, ext] }) => servirArchivo(carpetaSubidas, archivo, ext, { 'Cache-Control': 'public, max-age=31536000, immutable' }),
    ],

    // ——— Ingreso de clientas: nombre y teléfono, sin clave ———
    ['GET', /^\/entrar$/, ({ url }) => pagina(vistas.entrar({ volver: volverA(url.searchParams.get('volver')) }))],
    [
      'POST',
      /^\/entrar$/,
      async ({ req }) => {
        const form = await leerFormulario(req);
        const volver = volverA(texto(form, 'volver'));
        const { valores, telefono, error } = leerClienta(form);
        if (error) return pagina(vistas.entrar({ volver, valores, error }), 400);
        datos.guardarClienta(valores.nombre, telefono);
        // La cookie lleva nombre y teléfono (firmados), no el id: en Vercel cada instancia tiene su propia base.
        const id = Buffer.from(JSON.stringify({ nombre: valores.nombre, telefono })).toString('base64url');
        return redirigir(volver, { 'Set-Cookie': cookieClienta(sesionClienta.crearToken(id), DURACION_CLIENTA_MS / 1000) });
      },
    ],
    [
      'POST',
      /^\/salir-clienta$/,
      async ({ req }) => redirigir(`/entrar?volver=${encodeURIComponent(volverA(texto(await leerFormulario(req), 'volver')))}`, { 'Set-Cookie': cookieClienta('', 0) }),
    ],

    // ——— Ingreso ———
    ['GET', /^\/ingresar$/, ({ usuario }) => (usuario ? redirigir('/admin') : pagina(vistas.ingresar()))],
    [
      'POST',
      /^\/ingresar$/,
      async ({ req }) => {
        const form = await leerFormulario(req);
        const usuario = datos.usuarioPorEmail(texto(form, 'email'));
        // Se compara siempre (con un hash de relleno si el email no existe) para no delatar qué cuentas existen.
        if (!claveCorrecta(form.get('clave'), usuario?.clave) || !usuario) return pagina(vistas.ingresar('Email o clave incorrectos.'), 401);
        return redirigir('/admin', { 'Set-Cookie': cookieSesion(sesion.crearToken(usuario.id), DURACION_SESION_MS / 1000) });
      },
    ],
    ['POST', /^\/salir$/, () => redirigir('/', { 'Set-Cookie': cookieSesion('', 0) })],

    // ——— Panel: todo lo que empieza con /admin pide sesión de administradora (ver atender) ———
    [
      'GET',
      /^\/admin$/,
      ({ usuario }) => {
        const hoy = ahora();
        return pagina(
          vistas.adminInicio({
            nombre: usuario.nombre,
            hoy: hoy.fecha,
            turnosHoy: datos.reservas(hoy.fecha, hoy.fecha),
            proximo: datos.proximas(hoy, 1)[0],
            pendientes: datos.pendientes(),
            libresHoy: datos.libres(hoy.fecha),
            google: { configurado: google.configurado, conectado: google.conectado() },
          }),
        );
      },
    ],
    [
      'GET',
      /^\/admin\/agenda$/,
      ({ url }) => {
        const hoy = ahora().fecha;
        const vista = ['dia', 'semana', 'mes'].includes(url.searchParams.get('vista')) ? url.searchParams.get('vista') : 'dia';
        const fecha = FECHA.test(url.searchParams.get('fecha') ?? '') ? url.searchParams.get('fecha') : hoy;
        const semanasMes = semanasDelMes(fecha.slice(0, 7)).flat().filter(Boolean);
        const [desde, hasta] = { dia: [fecha, fecha], semana: [lunesDe(fecha), sumarDias(lunesDe(fecha), 6)], mes: [semanasMes[0], semanasMes.at(-1)] }[vista];
        return pagina(vistas.adminAgenda({ vista, fecha, hoy, pendientes: datos.pendientes(), volver: url.pathname + url.search, reservas: datos.reservas(desde, hasta), resumen: vista === 'mes' ? datos.resumenDias(desde, hasta) : {} }));
      },
    ],
    [
      'GET',
      /^\/admin\/reservas\/(\d+)$/,
      ({ url, params: [id] }) => {
        const reserva = datos.reserva(Number(id));
        return reserva ? verReserva(reserva, { ok: url.searchParams.has('guardado') ? 'Cambios guardados.' : null }) : noEncontrado();
      },
    ],
    [
      'POST',
      /^\/admin\/reservas\/(\d+)$/,
      async ({ req, params: [id] }) => {
        const form = await leerFormulario(req);
        const { valores, telefono, error } = leerClienta(form);
        const cambios = {
          ...valores,
          telefono,
          fecha: texto(form, 'fecha'),
          hora: texto(form, 'hora'),
          estado: texto(form, 'estado'),
          servicioIds: ids(form.getAll('s')),
        };
        if (error) {
          const reserva = datos.reserva(Number(id));
          return reserva ? verReserva(reserva, { valores: { ...cambios, telefono: valores.telefono }, error }, 400) : noEncontrado();
        }
        return cambiarReserva(Number(id), cambios);
      },
    ],
    [
      'POST',
      /^\/admin\/reservas\/(\d+)\/estado$/,
      async ({ req, params: [id] }) => {
        const form = await leerFormulario(req);
        // Desde las listas de pendientes se vuelve a la misma pantalla; solo rutas internas del panel.
        const volver = /^\/admin(\/|\?|$)/.test(texto(form, 'volver')) ? texto(form, 'volver') : undefined;
        return cambiarReserva(Number(id), { estado: texto(form, 'estado') }, volver);
      },
    ],
    ['GET', /^\/admin\/disponibilidad$/, ({ url }) => disponibilidad(url)],
    [
      'POST',
      /^\/admin\/horarios$/,
      async ({ req }) => {
        const form = await leerFormulario(req);
        const fecha = texto(form, 'fecha');
        const horas = leerHoras(texto(form, 'horas'));
        const url = new URL(`http://local/?fecha=${encodeURIComponent(fecha)}`);
        if (!FECHA.test(fecha) || fecha < ahora().fecha) return disponibilidad(url, { error: 'Elegí un día de hoy en adelante.' }, 400);
        if (!horas) return disponibilidad(url, { error: 'Escribí los horarios como 10:00, 11:30, 15:00.' }, 400);
        const agregados = datos.agregarHorarios([fecha], horas);
        return disponibilidad(url, { ok: agregados === 1 ? 'Se publicó 1 horario.' : `Se publicaron ${agregados} horarios.` });
      },
    ],
    [
      'POST',
      /^\/admin\/horarios\/borrar$/,
      async ({ req }) => {
        const form = await leerFormulario(req);
        const fecha = texto(form, 'fecha');
        const url = new URL(`http://local/?fecha=${encodeURIComponent(fecha)}`);
        try {
          datos.borrarHorario(fecha, texto(form, 'hora'));
          return redirigir(`/admin/disponibilidad${url.search}`);
        } catch (e) {
          if (!(e instanceof ErrorReserva)) throw e;
          return disponibilidad(url, { error: e.message }, 409);
        }
      },
    ],
    [
      'POST',
      /^\/admin\/bloqueos$/,
      async ({ req }) => {
        const form = await leerFormulario(req);
        const { desde, fechas, error } = fechasDe(form);
        const url = new URL(`http://local/?fecha=${desde ?? ''}`);
        const motivo = texto(form, 'motivo').slice(0, 80);
        try {
          if (error) throw new ErrorReserva(error);
          datos.bloquear(fechas, motivo);
          return disponibilidad(url, { ok: `${fechas.length === 1 ? 'Día bloqueado' : `${fechas.length} días bloqueados`}.` });
        } catch (e) {
          if (!(e instanceof ErrorReserva)) throw e;
          return disponibilidad(url, { error: e.message }, 409);
        }
      },
    ],
    [
      'POST',
      /^\/admin\/bloqueos\/borrar$/,
      async ({ req }) => {
        const fecha = texto(await leerFormulario(req), 'fecha');
        datos.desbloquear(fecha);
        return redirigir(`/admin/disponibilidad?fecha=${encodeURIComponent(fecha)}`);
      },
    ],
    ['GET', /^\/admin\/servicios$/, () => pagina(vistas.adminServicios({ categorias: datos.categorias(), servicios: datos.servicios() }))],
    [
      'GET',
      /^\/admin\/servicios\/nuevo$/,
      () => {
        const categorias = datos.categorias();
        if (!categorias.length) return redirigir('/admin/categorias');
        const nuevo = { nombre: '', descripcion: '', duracion: 60, precio: null, imagen: null, destacado: false, activo: true, categoria_id: categorias[0].id };
        return pagina(vistas.formularioServicio({ servicio: nuevo, categorias }));
      },
    ],
    ['POST', /^\/admin\/servicios$/, ({ req }) => guardarServicio(req)],
    [
      'GET',
      /^\/admin\/servicios\/(\d+)$/,
      ({ params: [id] }) => {
        const servicio = datos.servicio(Number(id));
        return servicio ? pagina(vistas.formularioServicio({ servicio, categorias: datos.categorias() })) : noEncontrado();
      },
    ],
    ['POST', /^\/admin\/servicios\/(\d+)$/, ({ req, params: [id] }) => guardarServicio(req, Number(id))],
    [
      'POST',
      /^\/admin\/servicios\/(\d+)\/borrar$/,
      async ({ params: [id] }) => {
        const servicio = datos.servicio(Number(id));
        datos.borrarServicio(Number(id));
        if (servicio?.imagen) await unlink(join(carpetaSubidas, servicio.imagen)).catch(() => {});
        return redirigir('/admin/servicios');
      },
    ],
    ['GET', /^\/admin\/categorias$/, () => pagina(vistas.adminCategorias({ categorias: datos.categorias() }))],
    ['POST', /^\/admin\/categorias$/, ({ req }) => guardarCategoria(req)],
    ['POST', /^\/admin\/categorias\/(\d+)$/, ({ req, params: [id] }) => guardarCategoria(req, Number(id))],
    [
      'POST',
      /^\/admin\/categorias\/(\d+)\/borrar$/,
      ({ params: [id] }) => {
        if (datos.servicios({ categoriaId: Number(id) }).length)
          return pagina(vistas.adminCategorias({ categorias: datos.categorias(), error: 'La categoría tiene servicios: movelos a otra o borralos primero.' }), 409);
        datos.borrarCategoria(Number(id));
        return redirigir('/admin/categorias');
      },
    ],
    [
      'GET',
      /^\/admin\/ajustes$/,
      ({ url }) =>
        pagina(
          vistas.adminAjustes({
            valores: negocio,
            google: { configurado: google.configurado, conectado: google.conectado() },
            ok: url.searchParams.has('guardado') ? 'Cambios guardados.' : url.searchParams.has('google') ? 'Google Calendar conectado.' : null,
            error: url.searchParams.has('google-error') ? 'No se pudo conectar con Google. Probá de nuevo.' : null,
          }),
        ),
    ],
    [
      'POST',
      /^\/admin\/ajustes$/,
      async ({ req }) => {
        const form = await leerFormulario(req);
        const ajustes = {
          whatsapp: texto(form, 'whatsapp').replace(/\D/g, ''),
          instagram: texto(form, 'instagram'),
          email: texto(form, 'email'),
          direccion: texto(form, 'direccion').slice(0, 120),
        };
        let error = null;
        // Terminan en enlaces del sitio: se validan para que no se pueda inyectar un javascript: ni similar.
        if (ajustes.whatsapp && (ajustes.whatsapp.length < 8 || ajustes.whatsapp.length > 15)) error = 'El WhatsApp tiene que tener entre 8 y 15 dígitos, con código de país.';
        else if (ajustes.instagram && !/^https:\/\/[^\s"<>]+$/.test(ajustes.instagram)) error = 'Instagram tiene que ser una dirección que empiece con https://';
        else if (ajustes.email && !/^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/.test(ajustes.email)) error = 'El email no es válido.';
        const google_ = { configurado: google.configurado, conectado: google.conectado() };
        if (error) return pagina(vistas.adminAjustes({ valores: ajustes, google: google_, error }), 400);
        datos.guardarAjustes(ajustes);
        Object.assign(negocio, ajustes);
        return redirigir('/admin/ajustes?guardado');
      },
    ],
    [
      'POST',
      /^\/admin\/google\/conectar$/,
      () => {
        if (!google.configurado) return redirigir('/admin/ajustes');
        estadoGoogle = randomBytes(16).toString('hex');
        return redirigir(google.urlAutorizar(estadoGoogle));
      },
    ],
    [
      'GET',
      /^\/admin\/google\/vuelta$/,
      async ({ url }) => {
        const valido = estadoGoogle && url.searchParams.get('state') === estadoGoogle && url.searchParams.get('code');
        estadoGoogle = null;
        if (!valido) return redirigir('/admin/ajustes?google-error');
        try {
          await google.conectar(url.searchParams.get('code'));
        } catch (e) {
          console.error('Google Calendar:', e.message);
          return redirigir('/admin/ajustes?google-error');
        }
        // Los turnos futuros que ya existían también pasan al calendario.
        for (const reserva of datos.proximas()) await google.sincronizar(reserva);
        return redirigir('/admin/ajustes?google');
      },
    ],
    [
      'POST',
      /^\/admin\/google\/desconectar$/,
      () => {
        google.desconectar();
        return redirigir('/admin/ajustes');
      },
    ],
  ];

  async function atender(req) {
    const url = new URL(req.url, 'http://local');
    const usuario = datos.usuario(sesion.usuarioId(req.headers.cookie));
    if (url.pathname.startsWith('/admin') && !usuario) return redirigir('/ingresar');
    // Para reservar hay que entrar con nombre y teléfono; después se vuelve al mismo paso.
    const clienta = leerClientaCookie(sesionClienta.valor(req.headers.cookie));
    if (/^\/reservar(\/|$)/.test(url.pathname) && !clienta)
      return redirigir(`/entrar?volver=${encodeURIComponent(req.method === 'GET' ? url.pathname + url.search : '/reservar')}`);
    for (const [metodo, patron, manejar] of rutas) {
      const coincidencia = req.method === metodo && url.pathname.match(patron);
      if (coincidencia) return manejar({ req, url, usuario, clienta, params: coincidencia.slice(1) });
    }
    return noEncontrado();
  }

  return createServer(async (req, res) => {
    let respuesta;
    try {
      respuesta = await atender(req);
    } catch (error) {
      if (!(error instanceof ErrorPedido)) console.error(error);
      const estado = error instanceof ErrorPedido ? error.estado : 500;
      respuesta = { estado, tipo: 'text/plain; charset=utf-8', cuerpo: error instanceof ErrorPedido ? error.message : 'Error interno del servidor.' };
    }
    res.writeHead(respuesta.estado, { ...SEGURIDAD, ...(respuesta.tipo && { 'Content-Type': respuesta.tipo }), ...respuesta.cabeceras });
    res.end(respuesta.cuerpo);
  });
}
