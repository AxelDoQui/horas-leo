import test from 'node:test';
import assert from 'node:assert/strict';
import {
  intervalo, calcularTurno, horasNocturnas, detallarTurnos,
  sumarDias, semanaDe, topeDeFecha, validarJornadas, diasEntre,
  estimarNomina, resumenDelPeriodo, mesDeNomina, validarCambiosPrecios, filtrarPeriodo, horasDelAnio, validarTurno, numero,
  cruzaMedianoche, tramosSolapan, periodosCierre, periodoCierreDe, validarCierres,
  precioDiaDe, salarioBase,
} from '../www/calculo.js';

const turno = (ae, as, re, rs, fecha = '2026-10-05') => ({
  fecha, asignadoEntrada: ae, asignadoSalida: as, realEntrada: re, realSalida: rs,
});
// Turno de 8 h cumplido tal cual, en la fecha dada.
const ocho = (fecha) => turno('10:00', '18:00', '10:00', '18:00', fecha);

test('intervalo: turno normal dura lo que dice', () => {
  const iv = intervalo('2026-10-05', '16:00', '20:00');
  assert.equal(iv.fin - iv.ini, 4 * 3600000);
});

test('intervalo: si la salida es anterior cruza la medianoche', () => {
  const iv = intervalo('2026-10-05', '22:00', '06:00');
  assert.equal(iv.fin - iv.ini, 8 * 3600000);
});

test('turno cumplido tal cual: sin diferencia ni nocturnas', () => {
  const c = calcularTurno(turno('16:00', '20:00', '16:00', '20:00'));
  assert.deepEqual(c, { asignadas: 4, trabajadas: 4, nocturnas: 0, madrugada: 0, diferencia: 0 });
});

test('se queda 1,5 h más de lo asignado: trabaja 5,5 h y la diferencia es +1,5', () => {
  const c = calcularTurno(turno('16:00', '20:00', '16:00', '21:30'));
  assert.equal(c.trabajadas, 5.5);
  assert.equal(c.diferencia, 1.5);
});

test('trabaja menos de lo asignado: la diferencia es negativa', () => {
  const c = calcularTurno(turno('16:00', '20:00', '17:00', '19:00'));
  assert.equal(c.trabajadas, 2);
  assert.equal(c.diferencia, -2);
});

test('turno de noche 22:00-06:00: 8 h, todas nocturnas', () => {
  const c = calcularTurno(turno('22:00', '06:00', '22:00', '06:00'));
  assert.equal(c.asignadas, 8);
  assert.equal(c.nocturnas, 8);
});

test('noche con más horas: real 21:00-06:30 → 9,5 trabajadas y 8 nocturnas', () => {
  const c = calcularTurno(turno('22:00', '06:00', '21:00', '06:30'));
  assert.equal(c.trabajadas, 9.5);
  assert.equal(c.nocturnas, 8);
});

test('nocturnas: 20:00-23:00 tiene 1 h nocturna', () => {
  const iv = intervalo('2026-10-05', '20:00', '23:00');
  assert.equal(horasNocturnas(iv), 1);
});

test('nocturnas: 05:00-09:00 tiene 1 h nocturna (hasta las 06:00)', () => {
  const iv = intervalo('2026-10-05', '05:00', '09:00');
  assert.equal(horasNocturnas(iv), 1);
});

test('nocturnas: turno de tarde 14:00-22:00 no tiene ninguna', () => {
  const iv = intervalo('2026-10-05', '14:00', '22:00');
  assert.equal(horasNocturnas(iv), 0);
});

// ---- Tope semanal (lunes a domingo) ----
// 2026-10-05 es lunes.

test('detallarTurnos: dentro del tope no hay extra', () => {
  const ts = [ocho('2026-10-05'), ocho('2026-10-06'), ocho('2026-10-07')]; // 24 h
  const d = detallarTurnos(ts, 25);
  for (const t of ts) {
    assert.equal(d.get(t).extra, 0);
    assert.equal(d.get(t).ordinarias, 8);
  }
});

test('detallarTurnos: el turno que cruza el tope cuenta como extra solo lo que pasa', () => {
  const ts = [ocho('2026-10-05'), ocho('2026-10-06'), ocho('2026-10-07'), ocho('2026-10-08')];
  const d = detallarTurnos(ts, 25); // acumulado 8, 16, 24, 32 → el jueves pasa 7 h
  assert.equal(d.get(ts[2]).extra, 0);
  assert.equal(d.get(ts[3]).extra, 7);
  assert.equal(d.get(ts[3]).ordinarias, 1);
});

test('detallarTurnos: lo posterior al tope es todo extra, aunque esté dentro del turno asignado', () => {
  const ts = [ocho('2026-10-05'), ocho('2026-10-06'), ocho('2026-10-07'), ocho('2026-10-08'), ocho('2026-10-09')];
  const d = detallarTurnos(ts, 25);
  assert.equal(d.get(ts[4]).extra, 8);
  assert.equal(d.get(ts[4]).ordinarias, 0);
});

test('detallarTurnos: el domingo cuenta en la semana que acaba y el lunes empieza otra', () => {
  const ts = [
    ocho('2026-10-05'), ocho('2026-10-06'), ocho('2026-10-07'), ocho('2026-10-08'),
    turno('10:00', '14:00', '10:00', '14:00', '2026-10-11'), // domingo, 4 h → acumulado 36
    ocho('2026-10-12'),                                     // lunes siguiente: semana nueva
  ];
  const d = detallarTurnos(ts, 25);
  assert.equal(d.get(ts[4]).extra, 4);
  assert.equal(d.get(ts[5]).extra, 0);
});

test('detallarTurnos: no depende del orden en que vengan los turnos', () => {
  const ts = [ocho('2026-10-05'), ocho('2026-10-06'), ocho('2026-10-07'), ocho('2026-10-08')];
  const d = detallarTurnos(ts.slice().reverse(), 25);
  assert.equal(d.get(ts[3]).extra, 7);
  assert.equal(d.get(ts[0]).extra, 0);
});

test('detallarTurnos: una semana que cruza de mes se cuenta entera', () => {
  // Lunes 28/09 a jueves 01/10: 8 h cada día.
  const ts = [ocho('2026-09-28'), ocho('2026-09-29'), ocho('2026-09-30'), ocho('2026-10-01')];
  const d = detallarTurnos(ts, 25);
  assert.equal(d.get(ts[3]).extra, 7);
});

// ---- Fechas, semana y calendario ----

test('sumarDias: cruza mes y año', () => {
  assert.equal(sumarDias('2026-10-31', 1), '2026-11-01');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2026-10-05', -7), '2026-09-28');
});

test('diasEntre: cuenta días de calendario, también entre meses y en negativo', () => {
  assert.equal(diasEntre('2026-10-01', '2026-10-15'), 14);
  assert.equal(diasEntre('2026-10-25', '2026-10-25'), 0);
  assert.equal(diasEntre('2026-10-30', '2026-11-02'), 3);
  assert.equal(diasEntre('2026-10-15', '2026-10-01'), -14);
});

test('semanaDe: de lunes a domingo, también si la fecha es domingo', () => {
  const sem = { desde: '2026-10-05', hasta: '2026-10-11' };
  assert.deepEqual(semanaDe('2026-10-05'), sem); // lunes
  assert.deepEqual(semanaDe('2026-10-08'), sem); // jueves
  assert.deepEqual(semanaDe('2026-10-11'), sem); // domingo
  assert.deepEqual(semanaDe('2026-10-12'), { desde: '2026-10-12', hasta: '2026-10-18' });
});

// ---- Cambio de jornada (20 h hasta el 18/10/2026, 25 h desde el 19/10/2026) ----

const JORNADAS = [
  { desde: '2026-10-02', horas: 20 },
  { desde: '2026-10-19', horas: 25 },
];

test('topeDeFecha: usa la jornada vigente en la fecha', () => {
  assert.equal(topeDeFecha('2026-10-18', JORNADAS), 20);
  assert.equal(topeDeFecha('2026-10-19', JORNADAS), 25);
  assert.equal(topeDeFecha('2026-11-30', JORNADAS), 25);
  assert.equal(topeDeFecha('2026-09-01', JORNADAS), 20); // antes del primero: vale el primero
  assert.equal(topeDeFecha('2026-10-19', 30), 30);       // número fijo
});

test('detallarTurnos: la semana del 12 al 18 de octubre usa 20 h y la del 19 al 25 usa 25 h', () => {
  const sem1 = [ocho('2026-10-12'), ocho('2026-10-13'), ocho('2026-10-14')]; // 24 h con tope 20
  const sem2 = [ocho('2026-10-19'), ocho('2026-10-20'), ocho('2026-10-21')]; // 24 h con tope 25
  const d = detallarTurnos([...sem1, ...sem2], JORNADAS);
  assert.equal(d.get(sem1[2]).extra, 4);
  assert.equal(d.get(sem2[2]).extra, 0);
});

test('estimarNomina usa la lista de jornadas de los ajustes', () => {
  const ts = [ocho('2026-10-12'), ocho('2026-10-13'), ocho('2026-10-14')];
  const e = estimarNomina(ts, { ...AJ, jornadas: JORNADAS });
  assert.equal(e.horasExtra, 4);
  assert.equal(e.horasOrdinarias, 20);
});

test('validarJornadas: acepta una lista correcta y rechaza las malas', () => {
  assert.equal(validarJornadas(JORNADAS), '');
  assert.match(validarJornadas([]), /al menos una/);
  assert.match(validarJornadas([{ desde: '', horas: 20 }]), /fecha/);
  assert.match(validarJornadas([{ desde: '2026-10-02', horas: 0 }]), /más de 0/);
  assert.match(validarJornadas([{ desde: '2026-10-02', horas: 20 }, { desde: '2026-10-02', horas: 25 }]), /misma fecha/);
});

// ---- Nómina ----

const AJ = {
  precioExtra: 9.54, precioNocturna: 0.48, precioNocturna2: 0.48,
  descuentosPct: 6.5, irpfPct: 0, limiteAnual: 896, jornadas: [{ desde: '2000-01-01', horas: 25 }],
};

test('estimarNomina: 7 h trabajadas con 1 h nocturna, dentro del tope', () => {
  // Real 16:00-23:00: 7 h, 1 h entre 22:00 y 23:00. Con tope 25 no hay extra.
  const e = estimarNomina([turno('16:00', '20:00', '16:00', '23:00')], AJ);
  assert.equal(e.horasAsignadas, 4);
  assert.equal(e.horasOrdinarias, 7);
  assert.equal(e.horasExtra, 0);
  assert.equal(e.horasNocturnas, 1);
  assert.equal(e.base, 0);            // sin periodo no hay días de salario base
  assert.equal(e.extra, 0);
  assert.equal(e.nocturnidad, 0.48);  // 1 × 0,48
  assert.equal(e.bruto, 0.48);
  assert.equal(e.descuentos, 0.03);   // 6,5 % de 0,48 = 0,0312
  assert.equal(e.irpf, 0);
  assert.equal(e.liquido, 0.45);
});

test('estimarNomina: con tope de 5 h, 2 de las 7 h son extra', () => {
  const e = estimarNomina([turno('16:00', '20:00', '16:00', '23:00')], { ...AJ, jornadas: [{ desde: '2000-01-01', horas: 5 }] });
  assert.equal(e.horasOrdinarias, 5);
  assert.equal(e.horasExtra, 2);
  assert.equal(e.extra, 19.08); // 2 × 9,54
  assert.equal(e.bruto, 19.56); // + 1 h nocturna
});

test('estimarNomina: la semana se cuenta con todos los turnos, no solo los del periodo', () => {
  // Semana lun 28/09 a jue 01/10. El periodo del mes de octubre solo incluye el jueves,
  // pero las 24 h anteriores ya gastaron el tope: ese día son 7 h extra.
  const todos = [ocho('2026-09-28'), ocho('2026-09-29'), ocho('2026-09-30'), ocho('2026-10-01')];
  const periodo = filtrarPeriodo(todos, '2026-10-01', '2026-10-31');
  const e = estimarNomina(periodo, AJ, todos);
  assert.equal(e.horasExtra, 7);
  assert.equal(e.horasOrdinarias, 1);
});

test('estimarNomina: sin turnos todo es cero', () => {
  const e = estimarNomina([], AJ);
  assert.equal(e.liquido, 0);
  assert.equal(e.horasAsignadas, 0);
});

test('estimarNomina: aplica el IRPF si se configura', () => {
  // Tope 0: las 4 h son extra (4 × 9,54 = 38,16).
  const e = estimarNomina([turno('16:00', '20:00', '16:00', '20:00')], { ...AJ, jornadas: [{ desde: '2000-01-01', horas: 0 }], irpfPct: 2 });
  assert.equal(e.bruto, 38.16);
  assert.equal(e.irpf, 0.76); // 2 % de 38,16 = 0,7632
});

test('mesDeNomina: el salario base es del mes natural en que acaba el cierre', () => {
  assert.deepEqual(mesDeNomina({ desde: '2026-09-21', hasta: '2026-10-25' }), { desde: '2026-10-01', hasta: '2026-10-31' });
  assert.deepEqual(mesDeNomina({ desde: '2026-12-21', hasta: '2027-01-17' }), { desde: '2027-01-01', hasta: '2027-01-31' });
  assert.equal(mesDeNomina({ hasta: '2027-02-14' }).hasta, '2027-02-28');
});

test('filtrarPeriodo: incluye los extremos', () => {
  const a = { ...turno('16:00', '20:00', '16:00', '20:00', '2026-10-01') };
  const b = { ...turno('16:00', '20:00', '16:00', '20:00', '2026-10-15') };
  const c = { ...turno('16:00', '20:00', '16:00', '20:00', '2026-10-16') };
  assert.deepEqual(filtrarPeriodo([a, b, c], '2026-10-01', '2026-10-15'), [a, b]);
});

test('horasDelAnio: solo cuenta las horas trabajadas de ese año', () => {
  const t26 = turno('16:00', '20:00', '16:00', '21:00', '2026-10-05');
  const t25 = turno('16:00', '20:00', '16:00', '20:00', '2025-12-31');
  assert.equal(horasDelAnio([t26, t25], 2026), 5);
});

test('validarTurno: faltan datos', () => {
  const v = validarTurno({ fecha: '', asignadoEntrada: '16:00' });
  assert.ok(v.errores.includes('Falta la fecha.'));
  assert.ok(v.errores.includes('Falta la salida asignada.'));
  assert.ok(v.errores.includes('Falta la entrada real.'));
});

test('validarTurno: entrada y salida iguales es un error', () => {
  const v = validarTurno(turno('16:00', '16:00', '16:00', '20:00'));
  assert.deepEqual(v.errores, ['La entrada y la salida asignadas son iguales.']);
});

test('validarTurno: un turno de más de 12 h da un aviso, no un error', () => {
  const v = validarTurno(turno('08:00', '16:00', '08:00', '07:00'));
  assert.equal(v.errores.length, 0);
  assert.equal(v.avisos.length, 1);
});

test('validarTurno: turno correcto no avisa de nada', () => {
  const v = validarTurno(turno('16:00', '20:00', '16:00', '20:00'));
  assert.deepEqual(v, { errores: [], avisos: [] });
});

test('cruzaMedianoche: salida igual o anterior a la entrada acaba al día siguiente', () => {
  assert.equal(cruzaMedianoche('22:00', '02:00'), true);
  assert.equal(cruzaMedianoche('14:00', '22:00'), false);
  assert.equal(cruzaMedianoche('22:00', '22:00'), true);
});

test('turno de noche que sale a las 2: 4 h trabajadas, todas nocturnas', () => {
  const c = calcularTurno({ fecha: '2026-10-09', asignadoEntrada: '22:00', asignadoSalida: '02:00', realEntrada: '22:00', realSalida: '02:00' });
  assert.equal(c.trabajadas, 4);
  assert.equal(c.nocturnas, 4);
});

test('tramosSolapan: turno partido correcto no solapa, el solapado sí', () => {
  const a = { fecha: '2026-10-09', realEntrada: '09:00', realSalida: '13:00', asignadoEntrada: '09:00', asignadoSalida: '13:00' };
  const b = { fecha: '2026-10-09', realEntrada: '17:00', realSalida: '21:00', asignadoEntrada: '17:00', asignadoSalida: '21:00' };
  assert.equal(tramosSolapan(a, b), false);
  assert.equal(tramosSolapan(a, { ...b, realEntrada: '12:00' }), true);
  assert.equal(tramosSolapan(a, { ...b, asignadoEntrada: '12:30' }), true);
});

const INICIOS = ['2026-11-23', '2026-09-21', '2026-10-26', '2026-10-26'];

test('periodosCierre ordena, quita repetidos y cada periodo acaba el domingo antes del siguiente', () => {
  const p = periodosCierre(INICIOS);
  assert.deepEqual(p, [
    { desde: '2026-09-21', hasta: '2026-10-25', semanas: 5 },
    { desde: '2026-10-26', hasta: '2026-11-22', semanas: 4 },
    { desde: '2026-11-23', hasta: '2026-12-20', semanas: 4 }, // el último se supone de 4 semanas
  ]);
});

test('periodoCierreDe encuentra el periodo de una fecha, incluidos los bordes', () => {
  const p = periodosCierre(INICIOS);
  assert.equal(periodoCierreDe('2026-11-22', p).desde, '2026-10-26');
  assert.equal(periodoCierreDe('2026-11-23', p).desde, '2026-11-23');
  assert.equal(periodoCierreDe('2026-10-26', p).desde, '2026-10-26');
  assert.equal(periodoCierreDe('2026-01-01', p), null);
  assert.equal(periodoCierreDe('2026-12-21', p), null);
});

test('un periodo de cierre nunca parte una semana: las extra de la semana quedan enteras', () => {
  const t = (fecha) => ({ fecha, asignadoEntrada: '09:00', asignadoSalida: '14:00', realEntrada: '09:00', realSalida: '14:00' });
  const todos = ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23']; // 25 h hasta el domingo
  const det = detallarTurnos(todos.map(t), 25);
  assert.equal([...det.values()].reduce((a, x) => a + x.extra, 0), 0);
  const p = periodosCierre(INICIOS);
  assert.equal(semanaDe(p[1].desde).desde, p[1].desde); // empieza en lunes
  assert.equal(semanaDe(p[1].hasta).hasta, p[1].hasta); // acaba en domingo
});

test('validarCierres pide fechas válidas y que sean lunes', () => {
  assert.equal(validarCierres(INICIOS), '');
  assert.match(validarCierres(['2026-10-27']), /lunes/);
  assert.match(validarCierres(['mañana']), /fecha/);
  assert.match(validarCierres([]), /al menos/);
});

test('precioDiaDe: precio del día según la jornada vigente, y 0 antes del contrato', () => {
  assert.equal(precioDiaDe('2026-10-01', JORNADAS), 0);
  assert.equal(precioDiaDe('2026-10-02', JORNADAS), 20.35); // 20 h × 1,0175, como la nómina
  assert.equal(precioDiaDe('2026-10-18', JORNADAS), 20.35);
  assert.equal(precioDiaDe('2026-10-19', JORNADAS), 25.4375);
  const propio = [{ desde: '2026-10-02', horas: 20, precioDia: 22 }];
  assert.equal(precioDiaDe('2026-11-01', propio), 22); // si se escribe el precio, manda ese
});

test('salarioBase de octubre = 17 días × 20,35 + 13 días × 25,4375, como la nómina real', () => {
  const b = salarioBase({ desde: '2026-10-01', hasta: '2026-10-31' }, JORNADAS);
  assert.deepEqual(b, { importe: 676.64, dias: 30 }); // el 1 de octubre aún no había contrato
});

test('estimarNomina: el salario base va por días del periodo, trabaje o no, no por horas', () => {
  const e = estimarNomina([], { ...AJ, jornadas: JORNADAS }, [], { desde: '2026-10-01', hasta: '2026-10-31' });
  assert.equal(e.base, 676.64);
  assert.equal(e.diasBase, 30);
  assert.equal(e.bruto, 789.42);
  assert.equal(e.descuentos, 51.31);
  assert.equal(e.liquido, 738.11);
});

test('estimarNomina: un periodo de cierre de 4 semanas con 25 h cuenta 28 días de 25,4375 €', () => {
  const e = estimarNomina([], { ...AJ, jornadas: JORNADAS }, [], { desde: '2026-10-26', hasta: '2026-11-22' });
  assert.equal(e.diasBase, 28);
  assert.equal(e.base, 712.25);
});

test('periodosCierre: pasado el último configurado sigue con periodos provisionales de 4 semanas', () => {
  const p = periodosCierre(['2026-11-23', '2026-12-21'], '2027-02-20');
  assert.deepEqual(p.slice(1), [
    { desde: '2026-12-21', hasta: '2027-01-17', semanas: 4 },
    { desde: '2027-01-18', hasta: '2027-02-14', semanas: 4, provisional: true },
    { desde: '2027-02-15', hasta: '2027-03-14', semanas: 4, provisional: true },
  ]);
  assert.equal(periodosCierre(['2026-12-21'], '2027-01-17').length, 1);
});

test('numero: un campo vacío no es un cero', () => {
  assert.ok(Number.isNaN(numero('')));
  assert.ok(Number.isNaN(numero('  ')));
  assert.equal(numero('0'), 0);
  assert.equal(numero('25.44'), 25.44);
});

test('nómina de un mes: base por mes natural y dos pagas extra prorrateadas (cifras de octubre)', () => {
  const ajustes = {
    precioExtra: 9.54, precioNocturna: 0.48, precioNocturna2: 0.48, descuentosPct: 6.5, irpfPct: 0,
    jornadas: [{ desde: '2026-10-02', horas: 20, precioDia: 20.35 }, { desde: '2026-10-19', horas: 25, precioDia: 25.4375 }],
  };
  const e = estimarNomina([], ajustes, [], mesDeNomina({ hasta: '2026-10-25' }));
  assert.equal(e.diasBase, 30);
  assert.equal(e.base, 676.64);
  assert.equal(e.pagas, 112.78);
  assert.equal(e.bruto, 789.42);
});

test('horasDelAnio: con fecha tope no cuenta los turnos que aún no han llegado', () => {
  const t = [turno('16:00', '20:00', '16:00', '20:00')];
  assert.equal(horasDelAnio(t, 2026, t[0].fecha), 4);
  assert.equal(horasDelAnio(t, 2026, '2026-01-01'), 0);
});

test('nocturnidad en dos tramos: 22–00 a 0,477 € y 00–06 a 2,385 €, como la nómina de noviembre', () => {
  const t = turno('22:00', '02:00', '22:00', '02:00');
  const c = calcularTurno(t);
  assert.deepEqual([c.nocturnas, c.madrugada], [4, 2]);
  assert.equal(calcularTurno(turno('05:00', '09:00', '05:00', '09:00')).madrugada, 1); // la noche acaba a las 06:00
  // 15,5 h del primer tramo y 3 h del segundo: 7,39 € y 7,16 €
  const noches = [...Array(3)].map((_, i) => ({ ...turno('22:00', '01:00', '22:00', '01:00'), fecha: `2026-11-0${i + 2}` }));
  const cortas = [...Array(4)].map((_, i) => ({ ...turno('21:00', '00:00', '21:00', '00:00'), fecha: `2026-11-1${i}` }));
  const media = { ...turno('21:00', '23:30', '21:00', '23:30'), fecha: '2026-11-20' };
  const ajustes = { ...AJ, precioNocturna: 0.477, precioNocturna2: 2.385, jornadas: [{ desde: '2000-01-01', horas: 100 }] };
  const e = estimarNomina([...noches, ...cortas, media], ajustes);
  assert.deepEqual([e.horasNocturnas, e.horasMadrugada], [18.5, 3]);
  assert.deepEqual([e.nocturnidad, e.nocturnidad2], [7.39, 7.16]);
});

test('seis turnos de 4 h 10 min son 25 h justas, sin extra por redondeo', () => {
  const turnos = [2, 3, 4, 5, 6, 7].map((d) => ({
    fecha: `2026-11-0${d}`, asignadoEntrada: '10:00', asignadoSalida: '14:10', realEntrada: '10:00', realSalida: '14:10',
  }));
  const e = estimarNomina(turnos, { ...AJ, jornadas: [{ desde: '2000-01-01', horas: 25 }] });
  assert.equal(e.horasExtra, 0);
  assert.equal(e.horasOrdinarias, 25);
});

test('un cambio de precios con fecha no toca los turnos anteriores', () => {
  const viejo = { ...turno('22:00', '23:00', '22:00', '23:00'), fecha: '2026-12-31' };
  const nuevo = { ...viejo, fecha: '2027-01-01' };
  const ajustes = {
    ...AJ, jornadas: [{ desde: '2000-01-01', horas: 0 }],
    cambiosPrecios: [{ desde: '2027-01-01', precioExtra: 10, precioNocturna: 0.5, precioNocturna2: 2.5 }],
  };
  assert.equal(estimarNomina([viejo], ajustes).extra, 9.54);
  const e = estimarNomina([viejo, nuevo], ajustes);
  assert.equal(e.extra, 19.54);
  assert.equal(e.nocturnidad, 0.98);
  assert.match(validarCambiosPrecios([{ desde: '', precioExtra: 1, precioNocturna: 1, precioNocturna2: 1 }]), /fecha/);
  assert.match(validarCambiosPrecios([{ desde: '2027-01-01', precioExtra: NaN, precioNocturna: 1, precioNocturna2: 1 }]), /precios/);
});

test('un mes completo se paga como 30 días (nómina de diciembre: 763,13 €)', () => {
  const jornadas = [{ desde: '2026-10-19', horas: 25, precioDia: 25.4375 }];
  for (const hasta of ['2026-11-22', '2026-12-20', '2027-02-14']) { // meses de 30, 31 y 28 días
    assert.deepEqual(salarioBase(mesDeNomina({ hasta }), jornadas), { importe: 763.13, dias: 30 });
  }
  assert.equal(salarioBase({ desde: '2026-12-21', hasta: '2026-12-27' }, jornadas).dias, 7); // la semana no cambia
});

test('resumenDelPeriodo: horas por semana y por día, con los totales de la nómina', () => {
  const turnos = [2, 3, 4, 5, 6, 7].map((d) => ({ // 6 × 4 h 30 = 27 h → 2 h extra
    ...turno('10:00', '14:30', '10:00', '14:30'), fecha: `2026-11-0${d}`,
  }));
  const ajustes = { ...AJ, jornadas: [{ desde: '2000-01-01', horas: 25 }] };
  const periodo = { desde: '2026-10-26', hasta: '2026-11-22' };
  const est = estimarNomina(turnos, ajustes, turnos, mesDeNomina(periodo));
  const texto = resumenDelPeriodo(periodo, turnos, detallarTurnos(turnos, ajustes.jornadas), est);
  assert.match(texto, /26\/10\/2026 a 22\/11\/2026/);
  assert.match(texto, /Semana del 02\/11: 27,00 h \(2,00 extra\)/);
  assert.match(texto, /02\/11 lun {2}real 10:00-14:30 {2}asignado 10:00-14:30 {2}4,50 h/);
  assert.match(texto, /Horas extra: 2,00 h = 19,08 €/);
  assert.ok(texto.includes(`Líquido aprox.: ${est.liquido.toFixed(2).replace('.', ',')} €`));
});
