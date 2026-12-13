// Mejoras chicas: sin este archivo todo sigue funcionando.

// Formularios peligrosos (borrar, cancelar) piden confirmación.
document.addEventListener('submit', (evento) => {
  const mensaje = evento.target.dataset.confirmar;
  if (mensaje && !confirm(mensaje)) evento.preventDefault();
});

// Paso 1 de la reserva: duración y precio total a medida que se eligen servicios.
const formulario = document.querySelector('[data-total]');
if (formulario) {
  const salida = formulario.querySelector('[data-total-texto]');
  const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
  const duracion = (min) => [Math.floor(min / 60) && `${Math.floor(min / 60)} h`, min % 60 && `${min % 60} min`].filter(Boolean).join(' ');
  const actualizar = () => {
    const elegidos = [...formulario.querySelectorAll('input[name="s"]:checked')];
    const boton = formulario.querySelector('button');
    boton.disabled = !elegidos.length;
    if (!elegidos.length) return (salida.textContent = 'Elegí al menos un servicio');
    const minutos = elegidos.reduce((t, e) => t + Number(e.dataset.duracion), 0);
    const precios = elegidos.filter((e) => e.dataset.precio !== '');
    const total = precios.length ? pesos.format(precios.reduce((t, e) => t + Number(e.dataset.precio), 0)) : 'A consultar';
    salida.textContent = `${elegidos.length} ${elegidos.length === 1 ? 'servicio' : 'servicios'} · ${duracion(minutos)} · ${total}${precios.length && precios.length < elegidos.length ? ' + a consultar' : ''}`;
  };
  formulario.addEventListener('change', actualizar);
  actualizar();
}
