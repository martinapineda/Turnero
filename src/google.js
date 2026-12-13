// Sincronización opcional con Google Calendar (API REST con fetch, sin dependencias).
// Si faltan las credenciales o la cuenta no está conectada, todo sigue funcionando y no se sincroniza nada.
import { aHora } from './turnos.js';
import { finDe } from './datos.js';

const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const EVENTOS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export function crearGoogle({ clienteId, clienteSecreto, urlPublica, zona, datos, pedir = fetch }) {
  const configurado = Boolean(clienteId && clienteSecreto && urlPublica);
  const redireccion = `${urlPublica}/admin/google/vuelta`;
  let acceso = null;

  async function pedirToken(campos) {
    const respuesta = await pedir(TOKEN, {
      method: 'POST',
      body: new URLSearchParams({ client_id: clienteId, client_secret: clienteSecreto, ...campos }),
    });
    if (!respuesta.ok) throw new Error(`Google respondió ${respuesta.status} al pedir el token`);
    return respuesta.json();
  }

  async function token() {
    const renovar = datos.ajustes().google_refresh;
    if (!configurado || !renovar) return null;
    if (acceso && acceso.vence > Date.now() + 60_000) return acceso.token;
    const { access_token, expires_in } = await pedirToken({ refresh_token: renovar, grant_type: 'refresh_token' });
    acceso = { token: access_token, vence: Date.now() + expires_in * 1000 };
    return access_token;
  }

  const evento = (r) => {
    const servicios = r.servicios.map((s) => s.nombre).join(', ');
    const momento = (hora) => ({ dateTime: `${r.fecha}T${hora}:00`, timeZone: zona });
    return {
      summary: `${r.estado === 'pendiente' ? '[Por confirmar] ' : ''}${r.nombre} · ${servicios}`,
      description: [`Clienta: ${r.nombre}`, `Teléfono: ${r.telefono}`, `Servicios: ${servicios}`, `Estado: ${r.estado}`, r.observaciones && `Observaciones: ${r.observaciones}`]
        .filter(Boolean)
        .join('\n'),
      start: momento(r.hora),
      end: momento(aHora(finDe(r))),
    };
  };

  return {
    configurado,
    conectado: () => configurado && Boolean(datos.ajustes().google_refresh),
    urlAutorizar: (estado) =>
      `${AUTORIZAR}?${new URLSearchParams({
        client_id: clienteId,
        redirect_uri: redireccion,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/calendar.events',
        access_type: 'offline',
        prompt: 'consent',
        state: estado,
      })}`,
    async conectar(codigo) {
      const { refresh_token } = await pedirToken({ code: codigo, redirect_uri: redireccion, grant_type: 'authorization_code' });
      if (!refresh_token) throw new Error('Google no devolvió un token de actualización');
      datos.guardarAjustes({ google_refresh: refresh_token });
      acceso = null;
    },
    desconectar() {
      datos.borrarAjuste('google_refresh');
      acceso = null;
    },

    // Crea, actualiza o borra el evento del turno. Nunca lanza: un error de Google no puede frenar una reserva.
    async sincronizar(reserva) {
      try {
        const clave = await token();
        if (!clave || !reserva) return;
        const cabeceras = { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' };
        if (reserva.estado === 'cancelado') {
          if (!reserva.google_evento) return;
          const respuesta = await pedir(`${EVENTOS}/${encodeURIComponent(reserva.google_evento)}`, { method: 'DELETE', headers: cabeceras });
          if (!respuesta.ok && respuesta.status !== 404 && respuesta.status !== 410) throw new Error(`borrar evento: ${respuesta.status}`);
          datos.guardarEventoGoogle(reserva.id, null);
          return;
        }
        const cuerpo = JSON.stringify(evento(reserva));
        let respuesta = reserva.google_evento
          ? await pedir(`${EVENTOS}/${encodeURIComponent(reserva.google_evento)}`, { method: 'PATCH', headers: cabeceras, body: cuerpo })
          : null;
        // Sin evento previo, o si lo borraron a mano en Google: se crea de nuevo.
        const crear = !respuesta || respuesta.status === 404 || respuesta.status === 410;
        if (crear) respuesta = await pedir(EVENTOS, { method: 'POST', headers: cabeceras, body: cuerpo });
        if (!respuesta.ok) throw new Error(`guardar evento: ${respuesta.status}`);
        if (crear) datos.guardarEventoGoogle(reserva.id, (await respuesta.json()).id);
      } catch (error) {
        console.error(`Google Calendar (turno ${reserva?.id}):`, error.message);
      }
    },
  };
}
