# Malva Estudio

Reserva de turnos para un estudio de belleza (manos, pies y rostro) con panel de administración.
Node 22 sin dependencias: servidor `node:http`, base SQLite (`node:sqlite`), páginas generadas en el servidor.

## Uso

```bash
npm run demo     # carga servicios, horarios, turnos de ejemplo y la administradora admin@malva.com / malva2026
npm start        # http://localhost:3000  ·  panel en /admin
npm test
```

Otra administradora: `npm run usuario -- <email> "<nombre>"`. Configuración: copiar `.env.example` a `.env`.
Todo lo que hay que respaldar está en `datos/` (base `estudio.db` e imágenes subidas).

## Cómo funciona

- **Clientas**: para reservar entran con nombre y teléfono (sin clave; el navegador las recuerda). Pasos: servicios → fecha → horario → confirmar. Cada reserva queda asociada a la clienta y tiene un enlace privado `/turno/<código>`.
- **Turnos pendientes**: la reserva nace **pendiente** y bloquea el horario. La clienta la confirma por WhatsApp (botón con mensaje armado al número de Ajustes) y la administradora, desde el panel, la **confirma** o **libera el horario**.
- **Disponibilidad**: solo existen los horarios que publica la administradora, día por día. Un turno ocupa solo la hora elegida (la duración es estimada). Los días bloqueados ocultan sus horarios sin borrarlos.
- **Reglas**: no se reservan fechas u horas pasadas ni una hora que ya tiene un turno activo (pendiente, confirmado o finalizado); la verificación y el alta van en una misma transacción. No se puede borrar un horario ni bloquear un día que tenga turnos activos.
- **Pagos**: no hay cobro; se abona en el estudio (ver deuda técnica: seña).

## Google Calendar (opcional)

1. En Google Cloud Console: crear un proyecto, habilitar **Google Calendar API**, configurar la pantalla de consentimiento (agregar tu cuenta como usuaria de prueba) y crear credenciales **OAuth, aplicación web**.
2. URI de redireccionamiento autorizado: `<URL_PUBLICA>/admin/google/vuelta` (en tu compu: `http://localhost:3000/admin/google/vuelta`).
3. Completar `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `URL_PUBLICA` en `.env`, reiniciar y entrar a **Panel → Ajustes → Conectar con Google**.

Cada turno nuevo crea un evento en el calendario principal (clienta, servicios, teléfono); al modificarlo se actualiza y al cancelarlo se borra. Al conectar se suben los turnos futuros. Si Google falla o no está conectado, la app sigue funcionando y el error queda en el log.

## Deuda técnica

Mejoras que no afectan el funcionamiento principal. En el código, buscar los comentarios `shortcut:`.

- **Vencimiento de pendientes**: hoy un turno pendiente bloquea su horario hasta que la administradora lo confirma o lo libera. Mejora: liberarlo solo si no se confirma en ~2 horas (por ejemplo, al calcular la disponibilidad, tratar como cancelados los pendientes con `creado` de más de 2 h).
- **Confirmación dentro de la app**: hoy la clienta confirma por WhatsApp y la administradora lo marca en el panel. Mejora: resolver todo en la aplicación (que la reserva quede confirmada desde la app, o que la clienta vea en su enlace cuándo la administradora la confirmó, con aviso por notificación o email), sin pasar por WhatsApp.
- **Ingreso de clientas sin verificación**: alcanza con nombre y teléfono; alguien que sepa un teléfono puede reservar a nombre de otra. Si hiciera falta, verificar el teléfono con un código.
- **Seguridad del panel**: sin límite de intentos de ingreso y sin cambio de clave desde el panel (hoy se crea otra usuaria con `npm run usuario`).
- **Hora de cierre**: no se controla que un servicio largo termine antes de que cierre el estudio.
- **Elegir profesional**: en el estudio atiende más de una persona. Mejora: cargar las profesionales (y qué servicios hace cada una), que la clienta elija con quién quiere el turno y que cada profesional tenga sus propios horarios y su agenda. La disponibilidad pasaría a ser por profesional en lugar de una sola para todo el estudio.
- **Pago de la seña**: hoy la reserva no cobra nada. Mejora: pedir una seña al reservar (por ejemplo con Mercado Pago) y confirmar el turno cuando se acredita el pago. La tabla `reservas` ya tiene las columnas `pago_estado` (hoy siempre `sin_pago`) y `sena` para esto.
