import { aHora, aMinutos, lunesDe, semanasDelMes, sumarDias, sumarMeses } from './turnos.js';

class Seguro {
  constructor(texto) {
    this.texto = texto;
  }
  toString() {
    return this.texto;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapar(valor) {
  if (valor instanceof Seguro) return valor.texto;
  if (Array.isArray(valor)) return valor.map(escapar).join('');
  if (valor === null || valor === undefined || valor === false) return '';
  return String(valor).replace(/[&<>"']/g, (caracter) => ESCAPES[caracter]);
}

// Plantilla que escapa todo lo interpolado salvo otras plantillas html``: lo que escribe una clienta nunca se ejecuta.
export function html(partes, ...valores) {
  return new Seguro(partes.reduce((acumulado, parte, i) => acumulado + escapar(valores[i - 1]) + parte));
}

// ——— Formatos ———
const PESOS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
export const formatoPrecio = (precio) => (precio === null || precio === undefined ? 'Consultar' : PESOS.format(precio));
export const duracionLegible = (minutos) => {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return [horas && `${horas} h`, resto && `${resto} min`].filter(Boolean).join(' ');
};
const enUTC = (fecha) => new Date(`${fecha}T12:00:00Z`);
const formato = (opciones) => new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', ...opciones });
const LARGA = formato({ weekday: 'long', day: 'numeric', month: 'long' });
const CORTA = formato({ weekday: 'short', day: 'numeric', month: 'short' });
const MES = formato({ month: 'long', year: 'numeric' });
export const fechaLarga = (fecha) => LARGA.format(enUTC(fecha));
const fechaCorta = (fecha) => CORTA.format(enUTC(fecha));
const nombreMes = (mes) => MES.format(enUTC(`${mes}-01`));
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const finTurno = (t) => aHora(aMinutos(t.hora) + t.duracion);

// Total de precios: suma lo que tiene precio y avisa si algún servicio es "a consultar".
const totalPrecio = (servicios) => {
  const conPrecio = servicios.filter((s) => s.precio !== null && s.precio !== undefined);
  if (!conPrecio.length) return 'A consultar';
  const total = PESOS.format(conPrecio.reduce((suma, s) => suma + s.precio, 0));
  return conPrecio.length === servicios.length ? total : `${total} + a consultar`;
};

const ILUSTRACIONES = { manos: 'manos', pies: 'pies', rostro: 'rostro' };
const imagenDe = (s) =>
  s.imagen ? `/subidas/${s.imagen}` : `/ilustraciones/${ILUSTRACIONES[String(s.categoria).toLowerCase()] ?? 'flor'}.svg`;

const parametrosServicios = (ids) => ids.map((id) => `s=${id}`).join('&');
const mensaje = (texto, tipo = 'error') => (texto ? html`<p class="aviso ${tipo}" role="${tipo === 'error' ? 'alert' : 'status'}">${texto}</p>` : '');

// ——— Íconos de trazo fino ———
const icono = (trazo) =>
  html`<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${trazo}</svg>`;
const ICONOS = {
  inicio: icono(html`<path d="M4 11.5 12 5l8 6.5"/><path d="M6 10v9h12v-9"/>`),
  servicios: icono(html`<path d="M12 3c1 3.5 2.5 5 6 6-3.5 1-5 2.5-6 6-1-3.5-2.5-5-6-6 3.5-1 5-2.5 6-6Z"/><path d="M18.5 15.5c.4 1.3 1 1.9 2.3 2.3-1.3.4-1.9 1-2.3 2.3-.4-1.3-1-1.9-2.3-2.3 1.3-.4 1.9-1 2.3-2.3Z"/>`),
  calendario: icono(html`<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>`),
  contacto: icono(html`<path d="M5 17.5V7a2.5 2.5 0 0 1 2.5-2.5h9A2.5 2.5 0 0 1 19 7v6.5a2.5 2.5 0 0 1-2.5 2.5H9l-4 3.5Z"/>`),
  reloj: icono(html`<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.5"/>`),
  flecha: icono(html`<path d="M5 12h14M13 6l6 6-6 6"/>`),
  volver: icono(html`<path d="M19 12H5M11 6l-6 6 6 6"/>`),
  check: icono(html`<path d="m5 12.5 4.5 4.5L19 7.5"/>`),
  instagram: icono(html`<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7" r=".6" fill="currentColor"/>`),
  telefono: icono(html`<path d="M6.5 4h3l1.5 4-2 1.3a10 10 0 0 0 5.7 5.7L16 13l4 1.5v3a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4Z"/>`),
  mail: icono(html`<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="m4.5 7 7.5 6 7.5-6"/>`),
  ubicacion: icono(html`<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>`),
  panel: icono(html`<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>`),
  agenda: icono(html`<path d="M7 4.5h10a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z"/><path d="M9 9h6M9 12.5h6M9 16h3.5"/>`),
  categorias: icono(html`<path d="M4 7h16M4 12h16M4 17h10"/>`),
  ajustes: icono(html`<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"/>`),
  salir: icono(html`<path d="M14 5h3.5A1.5 1.5 0 0 1 19 6.5v11a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h9"/>`),
};

// Ramita floral fina para adornar títulos y separadores.
const RAMITA = html`<svg class="ramita" viewBox="0 0 120 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round">
  <path d="M8 12h104"/><path d="M60 12c-4-7-11-8-15-6 3 4 9 6 15 6Zm0 0c4-7 11-8 15-6-3 4-9 6-15 6Z"/><circle cx="60" cy="12" r="2.2"/>
  <path d="M30 12c-2-4-6-5-8-4 2 2.5 5 4 8 4Zm60 0c2-4 6-5 8-4-2 2.5-5 4-8 4Z"/></svg>`;

const LOGO = html`<svg class="logo-marca" viewBox="0 0 32 32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.2">
  <path d="M16 6c3 3 3 7 0 10-3-3-3-7 0-10Z"/><path d="M16 16c4.2-.4 7.6 1.6 8.8 5.6-4.2.4-7.6-1.6-8.8-5.6Z"/><path d="M16 16c-4.2-.4-7.6 1.6-8.8 5.6 4.2.4 7.6-1.6 8.8-5.6Z"/><path d="M16 16v11"/></svg>`;

const ESTADOS = { pendiente: 'Pendiente', confirmado: 'Confirmado', cancelado: 'Cancelado', finalizado: 'Finalizado' };
const etiquetaEstado = (estado) => html`<span class="estado estado-${estado}">${ESTADOS[estado]}</span>`;

const PASOS = ['Servicios', 'Fecha', 'Horario', 'Tus datos'];
const pasos = (actual) => html`<ol class="pasos" aria-label="Pasos de la reserva">
  ${PASOS.map((nombre, i) => html`<li class="${i < actual ? 'hecho' : i === actual ? 'actual' : ''}" ${i === actual ? html`aria-current="step"` : ''}><span>${i + 1}</span>${nombre}</li>`)}
</ol>`;

// Resumen fijo de lo elegido, arriba de cada paso.
const resumenEleccion = (servicios, { fecha, hora, editar = '' } = {}) => html`<aside class="eleccion">
  <ul>${servicios.map((s) => html`<li>${s.nombre}</li>`)}</ul>
  <p class="eleccion-datos">${ICONOS.reloj} ${duracionLegible(servicios.reduce((t, s) => t + s.duracion, 0))} · ${totalPrecio(servicios)}</p>
  ${fecha ? html`<p class="eleccion-datos">${ICONOS.calendario} <span class="capital">${fechaLarga(fecha)}</span>${hora ? ` · ${hora} h` : ''}</p>` : ''}
  ${editar ? html`<a class="enlace" href="${editar}">Cambiar servicios</a>` : ''}
</aside>`;

// negocio: { nombreNegocio, whatsapp, instagram, email, direccion }. Se lee en cada página: el panel lo puede cambiar.
export function crearVistas(negocio) {
  const contacto = () => html`<ul class="lista-contacto">
    ${negocio.whatsapp ? html`<li><a href="https://wa.me/${negocio.whatsapp}">${ICONOS.telefono} WhatsApp +${negocio.whatsapp}</a></li>` : ''}
    ${negocio.instagram ? html`<li><a href="${negocio.instagram}" rel="noopener">${ICONOS.instagram} ${negocio.instagram.replace(/^https:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, '')}</a></li>` : ''}
    ${negocio.email ? html`<li><a href="mailto:${negocio.email}">${ICONOS.mail} ${negocio.email}</a></li>` : ''}
    ${negocio.direccion ? html`<li><span>${ICONOS.ubicacion} ${negocio.direccion}</span></li>` : ''}
  </ul>`;

  const documento = (titulo, cuerpo, clase = '') =>
    String(html`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#fbf6f3">
  <title>${titulo ? `${titulo} · ${negocio.nombreNegocio}` : `${negocio.nombreNegocio} · Estudio de belleza`}</title>
  <link rel="icon" href="/icono.svg" type="image/svg+xml">
  <link rel="preload" href="/playfair.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/estilos.css">
  <script type="module" src="/app.js"></script>
</head>
<body class="${clase}">
  <a class="saltar" href="#contenido">Saltar al contenido</a>
  ${cuerpo}
</body>
</html>`);

  // Sitio de las clientas: cabecera simple, navegación inferior en el celular.
  const pagina = (titulo, contenido, activa = '') =>
    documento(
      titulo,
      html`<header class="cabecera">
      <a class="logo" href="/">${LOGO}<span>${negocio.nombreNegocio}</span></a>
      <nav class="nav-superior" aria-label="Principal">
        <a href="/servicios" ${activa === 'servicios' ? html`aria-current="page"` : ''}>Servicios</a>
        <a href="/#contacto">Contacto</a>
        <a class="boton chico" href="/reservar">Reservar turno</a>
      </nav>
    </header>
    <main id="contenido">${contenido}</main>
    <footer class="pie">
      ${RAMITA}
      <p class="logo">${negocio.nombreNegocio}</p>
      <p>Un momento para vos.</p>
      <p class="pie-chico">© ${new Date().getFullYear()} ${negocio.nombreNegocio} · <a href="/ingresar">Administración</a></p>
    </footer>
    <nav class="nav-inferior" aria-label="Principal">
      <a href="/" ${activa === 'inicio' ? html`aria-current="page"` : ''}>${ICONOS.inicio}<span>Inicio</span></a>
      <a href="/servicios" ${activa === 'servicios' ? html`aria-current="page"` : ''}>${ICONOS.servicios}<span>Servicios</span></a>
      <a href="/reservar" class="destacado" ${activa === 'reservar' ? html`aria-current="page"` : ''}>${ICONOS.calendario}<span>Reservar</span></a>
      <a href="/#contacto">${ICONOS.contacto}<span>Contacto</span></a>
    </nav>`,
      'sitio',
    );

  const tarjetaServicio = (s) => html`<a class="tarjeta-servicio" href="/servicios/${s.id}">
    <img src="${imagenDe(s)}" alt="" width="320" height="240" loading="lazy">
    <span class="tarjeta-cuerpo">
      <span class="tarjeta-categoria">${s.categoria}</span>
      <strong>${s.nombre}</strong>
      <span class="tarjeta-datos">${duracionLegible(s.duracion)} · ${formatoPrecio(s.precio)}</span>
    </span>
  </a>`;

  const chipsCategorias = (categorias, actual = null) => html`<nav class="chips" aria-label="Categorías">
    <a href="/servicios" ${actual === null ? html`aria-current="page"` : ''}>Todos</a>
    ${categorias.map((c) => html`<a href="/servicios?categoria=${c.id}" ${actual === c.id ? html`aria-current="page"` : ''}>${c.nombre}</a>`)}
  </nav>`;

  // Calendario mensual compartido: `celda(fecha)` devuelve el contenido de cada día.
  const calendario = ({ mes, anterior, siguiente, celda }) => html`<div class="calendario">
    <div class="calendario-cabecera">
      ${anterior ? html`<a class="boton-icono" href="${anterior}" aria-label="Mes anterior">${ICONOS.volver}</a>` : html`<span class="boton-icono" aria-hidden="true"></span>`}
      <h2 class="capital">${nombreMes(mes)}</h2>
      <a class="boton-icono" href="${siguiente}" aria-label="Mes siguiente">${ICONOS.flecha}</a>
    </div>
    <table>
      <thead><tr>${DIAS.map((d, i) => html`<th scope="col"><abbr title="${DIAS_LARGOS[i]}">${d}</abbr></th>`)}</tr></thead>
      <tbody>${semanasDelMes(mes).map((semana) => html`<tr>${semana.map((fecha) => html`<td>${fecha ? celda(fecha) : ''}</td>`)}</tr>`)}</tbody>
    </table>
  </div>`;

  // ——— Panel ———
  const SECCIONES_PANEL = [
    ['/admin', 'Resumen', ICONOS.panel],
    ['/admin/agenda', 'Agenda', ICONOS.agenda],
    ['/admin/disponibilidad', 'Disponibilidad', ICONOS.calendario],
    ['/admin/servicios', 'Servicios', ICONOS.servicios],
    ['/admin/categorias', 'Categorías', ICONOS.categorias],
    ['/admin/ajustes', 'Ajustes', ICONOS.ajustes],
  ];
  const panel = (titulo, contenido, ruta) =>
    documento(
      titulo,
      html`<div class="panel">
      <aside class="lateral">
        <a class="logo" href="/admin">${LOGO}<span>${negocio.nombreNegocio}</span></a>
        <nav aria-label="Panel">
          ${SECCIONES_PANEL.map(([href, nombre, ico]) => html`<a href="${href}" ${ruta === href ? html`aria-current="page"` : ''}>${ico}<span>${nombre}</span></a>`)}
        </nav>
        <div class="lateral-pie">
          <a href="/" target="_blank" rel="noopener">Ver el sitio</a>
          <form method="post" action="/salir"><button class="enlace">${ICONOS.salir} Salir</button></form>
        </div>
      </aside>
      <main id="contenido" class="panel-contenido">${contenido}</main>
    </div>`,
      'admin',
    );

  const tarjetaTurno = (t, { conFecha = false } = {}) => html`<a class="turno turno-${t.estado}" href="/admin/reservas/${t.id}">
    <span class="turno-hora">${conFecha ? html`<small class="capital">${fechaCorta(t.fecha)}</small>` : ''}${t.hora}<small>a ${finTurno(t)}</small></span>
    <span class="turno-cuerpo">
      <strong>${t.nombre}</strong>
      <span>${t.servicios.map((s) => s.nombre).join(' · ')}</span>
      <span class="turno-datos">${duracionLegible(t.duracion)} · ${t.telefono}</span>
    </span>
    ${etiquetaEstado(t.estado)}
  </a>`;

  const listaTurnos = (turnos, opciones) =>
    turnos.length ? html`<div class="turnos">${turnos.map((t) => tarjetaTurno(t, opciones))}</div>` : html`<p class="vacio">No hay turnos.</p>`;

  // Botones para resolver un turno pendiente después de hablar con la clienta por WhatsApp.
  const accionesPendiente = (t, volver) => html`<div class="acciones">
    <form method="post" action="/admin/reservas/${t.id}/estado"><input type="hidden" name="estado" value="confirmado"><input type="hidden" name="volver" value="${volver}">
      <button class="boton chico">${ICONOS.check} Confirmar</button></form>
    <form method="post" action="/admin/reservas/${t.id}/estado" data-confirmar="¿Liberar el horario de ${t.nombre}? El turno se cancela y el horario vuelve a estar disponible.">
      <input type="hidden" name="estado" value="cancelado"><input type="hidden" name="volver" value="${volver}">
      <button class="boton peligro chico">Liberar horario</button></form>
  </div>`;

  const listaPendientes = (pendientes, volver) =>
    pendientes.length
      ? html`<section class="tarjeta pendientes">
        <h2>Por confirmar <span class="estado estado-pendiente">${pendientes.length}</span></h2>
        <p class="ayuda">Turnos reservados desde la web. El horario queda bloqueado hasta que lo confirmes o lo liberes.</p>
        ${pendientes.map((t) => html`<div class="pendiente">${tarjetaTurno(t, { conFecha: true })}${accionesPendiente(t, volver)}</div>`)}
      </section>`
      : '';

  const campoServicios = (categorias, servicios, elegidos) =>
    categorias
      .map((c) => ({ ...c, servicios: servicios.filter((s) => s.categoria_id === c.id) }))
      .filter((c) => c.servicios.length)
      .map(
        (c) => html`<fieldset class="grupo-servicios">
        <legend>${c.nombre}</legend>
        ${c.servicios.map(
          (s) => html`<label class="opcion-servicio">
            <input type="checkbox" name="s" value="${s.id}" data-duracion="${s.duracion}" data-precio="${s.precio ?? ''}" ${elegidos.includes(s.id) ? 'checked' : ''}>
            <img src="${imagenDe(s)}" alt="" width="64" height="64" loading="lazy">
            <span><strong>${s.nombre}</strong><small>${duracionLegible(s.duracion)} · ${formatoPrecio(s.precio)}</small></span>
            <span class="tilde" aria-hidden="true">${ICONOS.check}</span>
          </label>`,
        )}
      </fieldset>`,
      );

  return {
    // ——— Clientas ———
    inicio: ({ categorias, destacados }) =>
      pagina(
        '',
        html`<section class="portada">
        <div class="portada-texto">
          <p class="sobretitulo">Estudio de belleza</p>
          <h1>Un momento <em>para vos</em></h1>
          <p>Manos, pies y rostro con dedicación y calma. Elegí tu servicio y reservá tu turno en un minuto.</p>
          <a class="boton" href="/reservar">Reservar turno ${ICONOS.flecha}</a>
        </div>
        <img class="portada-imagen" src="/portada.svg" alt="Ilustración de flores, esmalte y una mano con uñas pintadas" width="520" height="520">
      </section>
      <section class="seccion">
        <h2 class="titulo">Nuestros servicios</h2>
        ${RAMITA}
        <div class="categorias">
          ${categorias.map(
            (c) => html`<a class="categoria" href="/servicios?categoria=${c.id}">
              <img src="${imagenDe({ categoria: c.nombre })}" alt="" width="96" height="96">
              <strong>${c.nombre}</strong>
              <span>${c.descripcion}</span>
            </a>`,
          )}
        </div>
      </section>
      ${destacados.length
        ? html`<section class="seccion">
          <h2 class="titulo">Los más elegidos</h2>
          ${RAMITA}
          <div class="grilla-servicios">${destacados.map(tarjetaServicio)}</div>
          <p class="centrado"><a class="boton secundario" href="/servicios">Ver todos los servicios</a></p>
        </section>`
        : ''}
      <section class="seccion contacto" id="contacto">
        <h2 class="titulo">Contacto</h2>
        ${RAMITA}
        ${contacto()}
        <a class="boton" href="/reservar">Reservar turno</a>
      </section>`,
        'inicio',
      ),

    servicios: ({ categorias, actual, servicios }) =>
      pagina(
        'Servicios',
        html`<section class="seccion">
        <h1 class="titulo">${actual ? actual.nombre : 'Servicios'}</h1>
        ${actual?.descripcion ? html`<p class="bajada">${actual.descripcion}</p>` : ''}
        ${chipsCategorias(categorias, actual?.id ?? null)}
        ${servicios.length ? html`<div class="grilla-servicios">${servicios.map(tarjetaServicio)}</div>` : html`<p class="vacio">Pronto vamos a sumar servicios acá.</p>`}
      </section>`,
        'servicios',
      ),

    servicio: (s) =>
      pagina(
        s.nombre,
        html`<article class="ficha">
        <img src="${imagenDe(s)}" alt="" width="640" height="480">
        <div class="ficha-texto">
          <a class="enlace" href="/servicios?categoria=${s.categoria_id}">${ICONOS.volver} ${s.categoria}</a>
          <h1>${s.nombre}</h1>
          <p class="ficha-datos"><span>${ICONOS.reloj} ${duracionLegible(s.duracion)}</span><span>${formatoPrecio(s.precio)}</span></p>
          <p>${s.descripcion}</p>
          <a class="boton ancho" href="/reservar?s=${s.id}">Reservar este servicio</a>
          <a class="boton secundario ancho" href="/reservar">Combinar con otros servicios</a>
        </div>
      </article>`,
        'servicios',
      ),

    reservarServicios: ({ categorias, servicios, elegidos, error }) =>
      pagina(
        'Reservar',
        html`<section class="reserva">
        ${pasos(0)}
        <h1 class="titulo">¿Qué te querés hacer?</h1>
        <p class="bajada">Podés elegir uno o varios servicios.</p>
        ${mensaje(error)}
        <form method="get" action="/reservar/fecha" class="form-servicios" data-total>
          ${campoServicios(categorias, servicios, elegidos)}
          <div class="barra-accion">
            <p data-total-texto aria-live="polite">Elegí al menos un servicio</p>
            <button class="boton">Elegir fecha ${ICONOS.flecha}</button>
          </div>
        </form>
      </section>`,
        'reservar',
      ),

    reservarFecha: ({ elegidos, mes, dias, hoy }) => {
      const s = parametrosServicios(elegidos.map((e) => e.id));
      const mesHoy = hoy.slice(0, 7);
      return pagina(
        'Elegí la fecha',
        html`<section class="reserva">
        ${pasos(1)}
        <h1 class="titulo">Elegí el día</h1>
        ${resumenEleccion(elegidos, { editar: `/reservar?${s}` })}
        ${calendario({
          mes,
          anterior: mes > mesHoy ? `/reservar/fecha?${s}&mes=${sumarMeses(mes, -1)}` : null,
          siguiente: `/reservar/fecha?${s}&mes=${sumarMeses(mes, 1)}`,
          celda: (fecha) =>
            dias.includes(fecha)
              ? html`<a class="dia disponible" href="/reservar/horario?${s}&fecha=${fecha}" aria-label="${fechaLarga(fecha)}">${Number(fecha.slice(8))}</a>`
              : html`<span class="dia ${fecha === hoy ? 'hoy' : ''}" aria-disabled="true">${Number(fecha.slice(8))}</span>`,
        })}
        ${dias.length
          ? html`<p class="ayuda"><span class="punto"></span> Días con turnos disponibles</p>`
          : html`<p class="vacio">No quedan turnos este mes. Probá con el mes siguiente.</p>`}
      </section>`,
        'reservar',
      );
    },

    reservarHorario: ({ elegidos, fecha, libres }) => {
      const s = parametrosServicios(elegidos.map((e) => e.id));
      return pagina(
        'Elegí el horario',
        html`<section class="reserva">
        ${pasos(2)}
        <h1 class="titulo">Elegí el horario</h1>
        ${resumenEleccion(elegidos, { fecha })}
        ${libres.length
          ? html`<div class="horarios">${libres.map((hora) => html`<a class="horario" href="/reservar/datos?${s}&fecha=${fecha}&hora=${hora}">${hora}</a>`)}</div>`
          : html`<p class="vacio">Ya no quedan horarios este día.</p>`}
        <a class="enlace" href="/reservar/fecha?${s}&mes=${fecha.slice(0, 7)}">${ICONOS.volver} Elegir otro día</a>
      </section>`,
        'reservar',
      );
    },

    reservarDatos: ({ clienta, elegidos, fecha, hora, observaciones = '', volver, error }) => {
      const s = parametrosServicios(elegidos.map((e) => e.id));
      return pagina(
        'Confirmá tu turno',
        html`<section class="reserva">
        ${pasos(3)}
        <h1 class="titulo">Confirmá tu turno</h1>
        ${resumenEleccion(elegidos, { fecha, hora })}
        <div class="quien">
          <p>Reservás como <strong>${clienta.nombre}</strong><small>${clienta.telefono}</small></p>
          <form method="post" action="/salir-clienta"><input type="hidden" name="volver" value="${volver}"><button class="enlace">¿No sos vos?</button></form>
        </div>
        ${mensaje(error)}
        <form method="post" action="/reservar" class="formulario">
          ${elegidos.map((e) => html`<input type="hidden" name="s" value="${e.id}">`)}
          <input type="hidden" name="fecha" value="${fecha}">
          <input type="hidden" name="hora" value="${hora}">
          <label>Observaciones <small>(opcional)</small><textarea name="observaciones" maxlength="500" rows="3" placeholder="Algo que debamos saber: diseño, alergias…">${observaciones}</textarea></label>
          <button class="boton ancho">Confirmar turno</button>
        </form>
        <a class="enlace" href="/reservar/horario?${s}&fecha=${fecha}">${ICONOS.volver} Elegir otro horario</a>
      </section>`,
        'reservar',
      );
    },

    confirmacion: (r) => {
      // Mensaje armado para el WhatsApp del estudio (el número se configura en Panel → Ajustes).
      // shortcut: la confirmación pasa por WhatsApp; llevarla dentro de la app (ver README, deuda técnica).
      const textoWhatsapp = [
        `¡Hola! Soy ${r.nombre} y quiero confirmar mi turno:`,
        `• Servicios: ${r.servicios.map((x) => x.nombre).join(', ')}`,
        `• Día: ${fechaLarga(r.fecha)}`,
        `• Horario: ${r.hora} h`,
        `Código de reserva: ${r.codigo}`,
      ].join('\n');
      return pagina(
        'Turno reservado',
        html`<section class="reserva confirmacion">
        <span class="sello">${ICONOS.check}</span>
        <h1 class="titulo">${
          { cancelado: 'Turno cancelado', pendiente: `¡Casi listo, ${r.nombre.split(' ')[0]}!` }[r.estado] ?? `¡Te esperamos, ${r.nombre.split(' ')[0]}!`
        }</h1>
        ${RAMITA}
        <dl class="detalle">
          <div><dt>Nombre</dt><dd>${r.nombre}</dd></div>
          <div><dt>Servicios</dt><dd>${r.servicios.map((x) => x.nombre).join(', ')}</dd></div>
          <div><dt>Fecha</dt><dd class="capital">${fechaLarga(r.fecha)}</dd></div>
          <div><dt>Horario</dt><dd>${r.hora} h</dd></div>
          <div><dt>Duración estimada</dt><dd>${duracionLegible(r.duracion)}</dd></div>
        </dl>
        ${r.estado !== 'pendiente'
          ? html`<p class="bajada">${r.estado === 'cancelado' ? 'Este turno fue cancelado.' : 'Tu turno está confirmado.'}</p>`
          : negocio.whatsapp
            ? html`<p class="bajada">Tu horario quedó reservado. Último paso: confirmalo por WhatsApp y te respondemos para dejarlo confirmado.</p>
              <a class="boton ancho whatsapp" href="https://wa.me/${negocio.whatsapp}?text=${encodeURIComponent(textoWhatsapp)}" target="_blank" rel="noopener">${ICONOS.contacto} Confirmar por WhatsApp</a>`
            : html`<p class="bajada">Para confirmar tu turno, escribinos.</p>${contacto()}`}
        <a class="boton secundario ancho" href="/">Volver al inicio</a>
      </section>`,
      );
    },

    entrar: ({ volver, valores = {}, error }) =>
      pagina(
        'Ingresá',
        html`<section class="reserva">
        <h1 class="titulo">Antes de reservar</h1>
        ${RAMITA}
        <p class="bajada">Dejanos tu nombre y teléfono para asociar el turno a vos. Este navegador te va a recordar.</p>
        ${mensaje(error)}
        <form method="post" action="/entrar" class="formulario tarjeta">
          <input type="hidden" name="volver" value="${volver}">
          <label>Nombre y apellido<input name="nombre" required maxlength="80" autocomplete="name" value="${valores.nombre ?? ''}"></label>
          <label>Teléfono<input name="telefono" type="tel" required inputmode="tel" autocomplete="tel" placeholder="Ej: 11 2345 6789" value="${valores.telefono ?? ''}"></label>
          <button class="boton ancho">Continuar ${ICONOS.flecha}</button>
        </form>
      </section>`,
        'reservar',
      ),

    noEncontrado: () =>
      pagina('No encontrado', html`<section class="seccion centrado"><h1 class="titulo">No encontramos esta página</h1>${RAMITA}<a class="boton" href="/">Volver al inicio</a></section>`),

    ingresar: (error) =>
      documento(
        'Ingresar',
        html`<main id="contenido" class="ingreso">
        <form method="post" action="/ingresar" class="formulario tarjeta">
          <a class="logo" href="/">${LOGO}<span>${negocio.nombreNegocio}</span></a>
          <h1>Administración</h1>
          ${mensaje(error)}
          <label>Email<input name="email" type="email" required autocomplete="username"></label>
          <label>Clave<input name="clave" type="password" required autocomplete="current-password"></label>
          <button class="boton ancho">Ingresar</button>
        </form>
      </main>`,
        'sitio',
      ),

    // ——— Panel ———
    adminInicio: ({ nombre, hoy, turnosHoy, proximo, libresHoy, pendientes, google }) => {
      const serviciosHoy = Object.entries(
        turnosHoy.filter((t) => t.estado !== 'cancelado').flatMap((t) => t.servicios).reduce((cuenta, s) => ({ ...cuenta, [s.nombre]: (cuenta[s.nombre] ?? 0) + 1 }), {}),
      );
      const activos = turnosHoy.filter((t) => t.estado !== 'cancelado');
      return panel(
        'Resumen',
        html`<h1 class="titulo-panel">Hola, ${nombre.split(" ")[0]} <small class="capital">${fechaLarga(hoy)}</small></h1>
        ${google.configurado && !google.conectado ? html`<p class="aviso">Google Calendar no está conectado. <a href="/admin/ajustes">Conectarlo</a></p>` : ''}
        <div class="indicadores">
          <a class="indicador" href="/admin/agenda?vista=dia&fecha=${hoy}"><strong>${activos.length}</strong><span>Turnos de hoy</span></a>
          <a class="indicador" href="/admin/agenda"><strong>${pendientes.length}</strong><span>Por confirmar</span></a>
          <a class="indicador" href="/admin/disponibilidad?fecha=${hoy}"><strong>${libresHoy.length}</strong><span>Horarios libres hoy</span></a>
        </div>
        ${listaPendientes(pendientes, '/admin')}
        <div class="columnas">
          <section class="tarjeta">
            <h2>Próximo turno</h2>
            ${proximo ? tarjetaTurno(proximo, { conFecha: proximo.fecha !== hoy }) : html`<p class="vacio">No hay turnos próximos.</p>`}
            <h2>Horarios libres hoy</h2>
            ${libresHoy.length ? html`<div class="horarios chicos">${libresHoy.map((h) => html`<span class="horario">${h}</span>`)}</div>` : html`<p class="vacio">No quedan horarios libres hoy.</p>`}
          </section>
          <section class="tarjeta">
            <h2>Servicios de hoy</h2>
            ${serviciosHoy.length
              ? html`<ul class="conteo">${serviciosHoy.map(([nombre, n]) => html`<li><span>${nombre}</span><strong>${n}</strong></li>`)}</ul>`
              : html`<p class="vacio">Sin servicios para hoy.</p>`}
          </section>
        </div>
        <section class="tarjeta">
          <h2>Turnos de hoy</h2>
          ${listaTurnos(turnosHoy)}
        </section>`,
        '/admin',
      );
    },

    adminAgenda: ({ vista, fecha, reservas, resumen, hoy, pendientes, volver }) => {
      const mes = fecha.slice(0, 7);
      const lunes = lunesDe(fecha);
      const salto = { dia: [sumarDias(fecha, -1), sumarDias(fecha, 1)], semana: [sumarDias(fecha, -7), sumarDias(fecha, 7)], mes: [`${sumarMeses(mes, -1)}-01`, `${sumarMeses(mes, 1)}-01`] }[vista];
      const titulo = { dia: fechaLarga(fecha), semana: `Semana del ${fechaCorta(lunes)}`, mes: nombreMes(mes) }[vista];
      const enlace = (v, f) => `/admin/agenda?vista=${v}&fecha=${f}`;
      return panel(
        'Agenda',
        html`<h1 class="titulo-panel">Agenda</h1>
        <div class="barra-agenda">
          <nav class="segmentos" aria-label="Vista">
            ${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']].map(([v, n]) => html`<a href="${enlace(v, fecha)}" ${v === vista ? html`aria-current="page"` : ''}>${n}</a>`)}
          </nav>
          <div class="navegar">
            <a class="boton-icono" href="${enlace(vista, salto[0])}" aria-label="Anterior">${ICONOS.volver}</a>
            <h2 class="capital">${titulo}</h2>
            <a class="boton-icono" href="${enlace(vista, salto[1])}" aria-label="Siguiente">${ICONOS.flecha}</a>
            <a class="boton secundario chico" href="${enlace(vista, hoy)}">Hoy</a>
          </div>
        </div>
        ${listaPendientes(pendientes, volver)}
        ${vista === 'dia'
          ? html`<section class="tarjeta">${listaTurnos(reservas)}<p><a class="enlace" href="/admin/disponibilidad?fecha=${fecha}">Ver horarios de este día</a></p></section>`
          : vista === 'semana'
            ? html`<div class="semana">${Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i)).map(
                (dia) => html`<section class="tarjeta dia-semana ${dia === hoy ? 'hoy' : ''}">
                  <h3><a class="capital" href="${enlace('dia', dia)}">${fechaCorta(dia)}</a></h3>
                  ${listaTurnos(reservas.filter((r) => r.fecha === dia))}
                </section>`,
              )}</div>`
            : calendario({
                mes,
                anterior: enlace('mes', salto[0]),
                siguiente: enlace('mes', salto[1]),
                celda: (dia) => {
                  const info = resumen[dia];
                  return html`<a class="dia ${dia === hoy ? 'hoy' : ''} ${info?.bloqueo ? 'bloqueado' : ''}" href="${enlace('dia', dia)}">
                    ${Number(dia.slice(8))}${info?.turnos ? html`<small class="cantidad">${info.turnos}</small>` : ''}</a>`;
                },
              })}`,
        '/admin/agenda',
      );
    },

    adminReserva: ({ reserva: r, categorias, servicios, horarios, valores = r, error, ok }) =>
      panel(
        `Turno de ${r.nombre}`,
        html`<a class="enlace" href="/admin/agenda?vista=dia&fecha=${r.fecha}">${ICONOS.volver} Agenda del día</a>
        <h1 class="titulo-panel">${r.nombre} ${etiquetaEstado(r.estado)}</h1>
        ${mensaje(error)}${mensaje(ok, 'ok')}
        <div class="columnas">
          <section class="tarjeta">
            <h2>Detalle</h2>
            <dl class="detalle">
              <div><dt>Teléfono</dt><dd><a href="tel:${r.telefono}">${r.telefono}</a></dd></div>
              <div><dt>Fecha</dt><dd class="capital">${fechaLarga(r.fecha)}</dd></div>
              <div><dt>Horario</dt><dd>${r.hora} a ${finTurno(r)} h</dd></div>
              <div><dt>Duración</dt><dd>${duracionLegible(r.duracion)}</dd></div>
              <div><dt>Servicios</dt><dd>${r.servicios.map((s) => s.nombre).join(', ')}</dd></div>
              <div><dt>Total estimado</dt><dd>${totalPrecio(r.servicios)}</dd></div>
              ${r.observaciones ? html`<div><dt>Observaciones</dt><dd>${r.observaciones}</dd></div>` : ''}
              <div><dt>Pago</dt><dd>Sin seña (se abona en el estudio)</dd></div>
              <div><dt>Enlace de la clienta</dt><dd><a href="/turno/${r.codigo}" target="_blank">Ver confirmación</a></dd></div>
            </dl>
            ${r.estado === 'pendiente' ? accionesPendiente(r, `/admin/reservas/${r.id}?guardado`) : ''}
            ${r.estado === 'confirmado'
              ? html`<div class="acciones">
                <form method="post" action="/admin/reservas/${r.id}/estado"><input type="hidden" name="estado" value="finalizado"><button class="boton secundario">Marcar finalizado</button></form>
                <form method="post" action="/admin/reservas/${r.id}/estado" data-confirmar="¿Cancelar el turno de ${r.nombre}? El horario vuelve a quedar libre.">
                  <input type="hidden" name="estado" value="cancelado"><button class="boton peligro">Cancelar turno</button></form>
              </div>`
              : ''}
          </section>
          <section class="tarjeta">
            <h2>Modificar</h2>
            <form method="post" action="/admin/reservas/${r.id}" class="formulario">
              <label>Nombre y apellido<input name="nombre" required maxlength="80" value="${valores.nombre}"></label>
              <label>Teléfono<input name="telefono" type="tel" required value="${valores.telefono}"></label>
              <div class="fila">
                <label>Fecha<input name="fecha" type="date" required value="${valores.fecha}"></label>
                <label>Horario<input name="hora" type="time" required value="${valores.hora}" list="horarios-dia"></label>
              </div>
              <datalist id="horarios-dia">${horarios.map((h) => html`<option value="${h}">`)}</datalist>
              <p class="ayuda">Horarios publicados ese día: ${horarios.join(', ') || 'ninguno'}</p>
              <label>Estado<select name="estado">${Object.entries(ESTADOS).map(([v, n]) => html`<option value="${v}" ${valores.estado === v ? 'selected' : ''}>${n}</option>`)}</select></label>
              <label>Observaciones<textarea name="observaciones" maxlength="500" rows="2">${valores.observaciones}</textarea></label>
              <details>
                <summary>Servicios (${r.servicios.length})</summary>
                ${campoServicios(categorias, servicios, valores.servicioIds ?? r.servicios.map((s) => s.servicio_id))}
              </details>
              <button class="boton">Guardar cambios</button>
            </form>
          </section>
        </div>`,
        '/admin/agenda',
      ),

    adminDisponibilidad: ({ mes, fecha, hoy, resumen, horarios, bloqueo, error, ok }) => {
      const enlace = (m, f = '') => `/admin/disponibilidad?mes=${m}${f ? `&fecha=${f}` : ''}`;
      return panel(
        'Disponibilidad',
        html`<h1 class="titulo-panel">Disponibilidad</h1>
        <p class="bajada">Elegí un día del calendario para publicar horarios, borrarlos o bloquear la fecha.</p>
        ${mensaje(error)}${mensaje(ok, 'ok')}
        <div class="columnas">
          <section class="tarjeta">
            ${calendario({
              mes,
              anterior: enlace(sumarMeses(mes, -1)),
              siguiente: enlace(sumarMeses(mes, 1)),
              celda: (dia) => {
                const info = resumen[dia];
                const clases = [dia === fecha && 'elegido', dia === hoy && 'hoy', dia < hoy && 'pasado', info?.bloqueo && 'bloqueado', info?.horarios && 'con-horarios'];
                return html`<a class="dia ${clases.filter(Boolean).join(' ')}" href="${enlace(mes, dia)}" ${dia === fecha ? html`aria-current="date"` : ''}>
                  ${Number(dia.slice(8))}${info?.horarios ? html`<small class="cantidad">${info.turnos}/${info.horarios}</small>` : ''}</a>`;
              },
            })}
            <p class="ayuda leyenda"><span class="punto"></span> Con horarios (turnos/horarios) <span class="punto bloqueado"></span> Bloqueado</p>
          </section>
          <section class="tarjeta">
            <h2 class="capital">${fechaLarga(fecha)}</h2>
            ${bloqueo
              ? html`<p class="aviso">Día bloqueado${bloqueo.motivo ? `: ${bloqueo.motivo}` : ''}. Las clientas no ven sus horarios.</p>
                <form method="post" action="/admin/bloqueos/borrar"><input type="hidden" name="fecha" value="${fecha}"><button class="boton secundario">Desbloquear el día</button></form>`
              : ''}
            ${horarios.length
              ? html`<ul class="lista-horarios">${horarios.map(
                  (h) => html`<li class="${h.turno ? 'ocupado' : h.pasado ? 'pasado' : 'libre'}">
                    <strong>${h.hora}</strong>
                    ${h.turno
                      ? html`<a href="/admin/reservas/${h.turno.id}">${h.turno.nombre} · ${h.turno.servicios.map((s) => s.nombre).join(', ')}</a>`
                      : html`<span>${h.pasado ? 'Pasado' : 'Libre'}</span>
                        <form method="post" action="/admin/horarios/borrar" data-confirmar="¿Borrar el horario de las ${h.hora}?">
                          <input type="hidden" name="fecha" value="${fecha}"><input type="hidden" name="hora" value="${h.hora}">
                          <button class="enlace peligro" aria-label="Borrar el horario de las ${h.hora}">Borrar</button></form>`}
                  </li>`,
                )}</ul>`
              : html`<p class="vacio">Este día no tiene horarios publicados.</p>`}
            ${fecha >= hoy
              ? html`<form method="post" action="/admin/horarios" class="formulario">
                <h3>Agregar horarios</h3>
                <input type="hidden" name="fecha" value="${fecha}">
                <label>Horarios <small>(separados por coma)</small><input name="horas" required placeholder="10:00, 11:00, 12:00, 15:00" pattern="[0-9:,\\s]+"></label>
                <button class="boton">Publicar horarios</button>
              </form>
              ${bloqueo
                ? ''
                : html`<form method="post" action="/admin/bloqueos" class="formulario">
                <h3>Bloquear fechas</h3>
                <input type="hidden" name="desde" value="${fecha}">
                <div class="fila">
                  <label>Hasta el <small>(opcional)</small><input name="hasta" type="date" min="${fecha}"></label>
                  <label>Motivo<input name="motivo" maxlength="80" placeholder="Vacaciones, feriado…"></label>
                </div>
                <button class="boton secundario">Marcar como no disponible</button>
              </form>`}`
              : ''}
          </section>
        </div>`,
        '/admin/disponibilidad',
      );
    },

    adminServicios: ({ categorias, servicios }) =>
      panel(
        'Servicios',
        html`<div class="encabezado"><h1 class="titulo-panel">Servicios</h1><a class="boton" href="/admin/servicios/nuevo">Nuevo servicio</a></div>
        ${categorias.map(
          (c) => html`<section class="tarjeta">
            <h2>${c.nombre}</h2>
            ${servicios
              .filter((s) => s.categoria_id === c.id)
              .map(
                (s) => html`<a class="fila-servicio" href="/admin/servicios/${s.id}">
                <img src="${imagenDe(s)}" alt="" width="48" height="48">
                <span><strong>${s.nombre}</strong><small>${duracionLegible(s.duracion)} · ${formatoPrecio(s.precio)}</small></span>
                ${s.destacado ? html`<span class="estado">Destacado</span>` : ''}${s.activo ? '' : html`<span class="estado estado-cancelado">Oculto</span>`}
              </a>`,
              )}
          </section>`,
        )}`,
        '/admin/servicios',
      ),

    formularioServicio: ({ servicio: s, categorias, error }) =>
      panel(
        s.id ? s.nombre : 'Nuevo servicio',
        html`<a class="enlace" href="/admin/servicios">${ICONOS.volver} Servicios</a>
        <h1 class="titulo-panel">${s.id ? 'Editar servicio' : 'Nuevo servicio'}</h1>
        ${mensaje(error)}
        <form method="post" action="/admin/servicios${s.id ? `/${s.id}` : ''}" enctype="multipart/form-data" class="formulario tarjeta">
          <label>Nombre<input name="nombre" required maxlength="80" value="${s.nombre}"></label>
          <label>Categoría<select name="categoria_id" required>${categorias.map((c) => html`<option value="${c.id}" ${c.id === s.categoria_id ? 'selected' : ''}>${c.nombre}</option>`)}</select></label>
          <label>Descripción<textarea name="descripcion" rows="3" maxlength="600">${s.descripcion}</textarea></label>
          <div class="fila">
            <label>Duración (minutos)<input name="duracion" type="number" min="5" max="600" step="5" required value="${s.duracion}"></label>
            <label>Precio <small>(vacío = consultar)</small><input name="precio" type="number" min="0" step="1" value="${s.precio ?? ''}"></label>
          </div>
          <div class="imagen-actual">
            <img src="${imagenDe(s.categoria ? s : { ...s, categoria: categorias.find((c) => c.id === s.categoria_id)?.nombre })}" alt="" width="96" height="96">
            <label>Imagen <small>(JPG, PNG o WebP, hasta 5 MB; sin imagen se usa una ilustración)</small><input name="imagen" type="file" accept="image/jpeg,image/png,image/webp"></label>
          </div>
          ${s.imagen ? html`<label class="check"><input type="checkbox" name="quitar_imagen"> Quitar la imagen y usar la ilustración</label>` : ''}
          <label class="check"><input type="checkbox" name="destacado" ${s.destacado ? 'checked' : ''}> Destacado en el inicio</label>
          <label class="check"><input type="checkbox" name="activo" ${s.activo ? 'checked' : ''}> Visible para reservar</label>
          <button class="boton">Guardar</button>
        </form>
        ${s.id
          ? html`<form method="post" action="/admin/servicios/${s.id}/borrar" data-confirmar="¿Borrar ${s.nombre}? Los turnos ya reservados lo conservan.">
            <button class="enlace peligro">Borrar este servicio</button></form>`
          : ''}`,
        '/admin/servicios',
      ),

    adminCategorias: ({ categorias, error }) =>
      panel(
        'Categorías',
        html`<h1 class="titulo-panel">Categorías</h1>
        ${mensaje(error)}
        ${categorias.map(
          (c) => html`<section class="tarjeta">
            <form method="post" action="/admin/categorias/${c.id}" class="formulario">
              <div class="fila">
                <label>Nombre<input name="nombre" required maxlength="40" value="${c.nombre}"></label>
                <label>Orden<input name="orden" type="number" value="${c.orden}"></label>
              </div>
              <label>Descripción<input name="descripcion" maxlength="140" value="${c.descripcion}"></label>
              <div class="acciones"><button class="boton secundario">Guardar</button><span class="ayuda">${c.cantidad} servicios</span></div>
            </form>
            <form method="post" action="/admin/categorias/${c.id}/borrar" data-confirmar="¿Borrar la categoría ${c.nombre}?"><button class="enlace peligro">Borrar</button></form>
          </section>`,
        )}
        <section class="tarjeta">
          <h2>Nueva categoría</h2>
          <form method="post" action="/admin/categorias" class="formulario">
            <div class="fila">
              <label>Nombre<input name="nombre" required maxlength="40"></label>
              <label>Orden<input name="orden" type="number" value="${categorias.length + 1}"></label>
            </div>
            <label>Descripción<input name="descripcion" maxlength="140"></label>
            <button class="boton">Crear categoría</button>
          </form>
        </section>`,
        '/admin/categorias',
      ),

    adminAjustes: ({ valores, google, error, ok }) =>
      panel(
        'Ajustes',
        html`<h1 class="titulo-panel">Ajustes</h1>
        ${mensaje(error)}${mensaje(ok, 'ok')}
        <section class="tarjeta">
          <h2>Contacto y redes</h2>
          <form method="post" action="/admin/ajustes" class="formulario">
            <label>WhatsApp <small>(con código de país, ej: 5491123456789)</small><input name="whatsapp" inputmode="tel" value="${valores.whatsapp}"></label>
            <label>Instagram <small>(dirección completa)</small><input name="instagram" type="url" placeholder="https://instagram.com/…" value="${valores.instagram}"></label>
            <label>Email<input name="email" type="email" value="${valores.email}"></label>
            <label>Dirección<input name="direccion" maxlength="120" value="${valores.direccion}"></label>
            <button class="boton">Guardar</button>
          </form>
        </section>
        <section class="tarjeta">
          <h2>Google Calendar</h2>
          ${!google.configurado
            ? html`<p>Para sincronizar los turnos falta configurar GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y URL_PUBLICA en el archivo .env (ver README). Mientras tanto la app funciona igual.</p>`
            : google.conectado
              ? html`<p>${ICONOS.check} Conectado. Cada turno nuevo, modificado o cancelado se refleja en tu calendario.</p>
                <form method="post" action="/admin/google/desconectar"><button class="boton secundario">Desconectar</button></form>`
              : html`<p>Conectá tu cuenta para ver los turnos en Google Calendar desde el celular.</p>
                <form method="post" action="/admin/google/conectar"><button class="boton">Conectar con Google</button></form>`}
        </section>`,
        '/admin/ajustes',
      ),
  };
}
