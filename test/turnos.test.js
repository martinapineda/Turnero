import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { horariosLibres, semanasDelMes, sumarMeses, lunesDe } from '../src/turnos.js';
import { leerHoras } from '../src/app.js';

const hoy = { fecha: '2026-12-10', hora: '12:30' };
const horarios = ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00'];

describe('disponibilidad', () => {
  it('un turno ocupa solo la hora elegida', () => {
    assert.deepEqual(horariosLibres({ fecha: '2026-12-14', horarios, ocupadas: ['11:00'], hoy }), ['10:00', '12:00', '14:00', '15:00', '16:00']);
  });

  it('no ofrece días pasados, horarios que ya pasaron ni días bloqueados', () => {
    assert.deepEqual(horariosLibres({ fecha: '2026-12-09', horarios, ocupadas: [], hoy }), []);
    assert.deepEqual(horariosLibres({ fecha: '2026-12-10', horarios, ocupadas: [], hoy }), ['14:00', '15:00', '16:00']);
    assert.deepEqual(horariosLibres({ fecha: '2026-12-14', horarios, ocupadas: [], bloqueado: true, hoy }), []);
  });

  it('arma el calendario y navega meses y semanas', () => {
    const semanas = semanasDelMes('2026-12');
    assert.equal(semanas[0][1], '2026-12-01'); // el 1/12/2026 es martes
    assert.equal(semanas.flat().filter(Boolean).length, 31);
    assert.equal(sumarMeses('2026-12', 1), '2027-01');
    assert.equal(sumarMeses('2026-01', -1), '2025-12');
    assert.equal(lunesDe('2026-12-13'), '2026-12-07');
  });

  it('lee horarios escritos a mano', () => {
    assert.deepEqual(leerHoras('15:00, 10, 9:30 10:00'), ['09:30', '10:00', '15:00']);
    assert.equal(leerHoras('10:00, 25:00'), null);
    assert.equal(leerHoras(''), null);
  });
});
