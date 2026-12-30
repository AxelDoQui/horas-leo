// Lógica de cálculo de horas. Sin pantalla ni navegador: se prueba con node --test.
// Las horas se tratan como «hora de reloj» (Date.UTC), así que el cambio de hora
// de verano no altera la duración de un turno.

const MIN = 60000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

const dos = (n) => String(n).padStart(2, '0');

export function redondear(n, dec = 2) {
  const f = 10 ** dec;
  return Math.round((n + Number.EPSILON) * f) / f;
}

function aMs(fecha, hora) {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  return Date.UTC(a, m - 1, d, h, mi);
}

// Si la salida no es posterior a la entrada, el turno acaba al día siguiente.
export function intervalo(fecha, entrada, salida) {
  const ini = aMs(fecha, entrada);
  let fin = aMs(fecha, salida);
  if (fin <= ini) fin += DIA;
  return { ini, fin };
}

function solape(a, b) {
  return Math.max(0, Math.min(a.fin, b.fin) - Math.max(a.ini, b.ini));
}

// Horas del intervalo que caen en la franja [desde, hasta), contada desde las 00:00 de cada día.
function horasEnFranja(iv, desde, hasta) {
  let total = 0;
  const medianoche = Math.floor(iv.ini / DIA) * DIA;
  for (let d = medianoche - DIA; d <= iv.fin; d += DIA) {
    total += solape(iv, { ini: d + desde * HORA, fin: d + hasta * HORA });
  }
  return total / HORA;
}

// Noche según el convenio: de 22:00 a 06:00. De 00:00 a 06:00 («madrugada») se paga más.
export const horasNocturnas = (iv) => horasEnFranja(iv, 22, 30);
export const horasMadrugada = (iv) => horasEnFranja(iv, 0, 6);

// Un turno por sí solo: asignadas, trabajadas, nocturnas y diferencia.
// Las horas extra NO se calculan aquí: dependen de la semana (ver detallarTurnos).
export function calcularTurno(t) {
  const asig = intervalo(t.fecha, t.asignadoEntrada, t.asignadoSalida);
  const real = intervalo(t.fecha, t.realEntrada, t.realSalida);
  const asignadas = (asig.fin - asig.ini) / HORA;
  const trabajadas = (real.fin - real.ini) / HORA;
  // Sin redondear: redondear cada turno inventa extra (6 × 4 h 10 min darían 25,02 h).
  return {
    asignadas,
    trabajadas,
    nocturnas: horasNocturnas(real),
    madrugada: horasMadrugada(real), // parte de las nocturnas
    diferencia: (real.fin - real.ini - (asig.fin - asig.ini)) / HORA,
  };
}

// ---- Fechas (todas 'AAAA-MM-DD') ----

export function sumarDias(fecha, n) {
  const [a, m, d] = fecha.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d) + n * DIA);
  return `${f.getUTCFullYear()}-${dos(f.getUTCMonth() + 1)}-${dos(f.getUTCDate())}`;
}

// Días de calendario entre dos fechas (negativo si `hasta` es anterior a `desde`).
export function diasEntre(desde, hasta) {
  const ms = (f) => {
    const [a, m, d] = f.split('-').map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((ms(hasta) - ms(desde)) / DIA);
}

// Semana de lunes a domingo que contiene la fecha.
export function semanaDe(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay(); // 0 = domingo
  const desde = sumarDias(fecha, -((dia + 6) % 7));
  return { desde, hasta: sumarDias(desde, 6) };
}

// ---- Jornada semanal (tope de horas ordinarias) ----

// `topes` es un número fijo, o una lista [{ desde: 'AAAA-MM-DD', horas }] con los cambios
// de jornada. Devuelve las horas semanales vigentes en esa fecha; si la fecha es anterior
// al primer cambio, vale el primero.
export function topeDeFecha(fecha, topes) {
  if (typeof topes === 'number') return topes;
  const orden = topes.slice().sort((a, b) => a.desde.localeCompare(b.desde));
  let horas = orden[0].horas;
  for (const j of orden) if (j.desde <= fecha) horas = j.horas;
  return horas;
}

// Devuelve un texto de error, o '' si la lista de jornadas es correcta.
export function validarJornadas(lista) {
  if (!Array.isArray(lista) || lista.length === 0) return 'Pon al menos una jornada.';
  const vistas = new Set();
  for (const j of lista) {
    if (!RE_FECHA.test(j.desde || '')) return 'Falta la fecha de una jornada.';
    if (!Number.isFinite(j.horas) || j.horas <= 0) return 'Las horas de cada jornada tienen que ser más de 0.';
    if (j.precioDia !== undefined && (!Number.isFinite(j.precioDia) || j.precioDia < 0)) return 'El precio por día de cada jornada tiene que ser cero o más.';
    if (vistas.has(j.desde)) return 'Hay dos jornadas con la misma fecha.';
    vistas.add(j.desde);
  }
  return '';
}

// ---- Precios ----

// Precios vigentes en una fecha: los de Ajustes, o el último cambio con fecha ya en vigor.
function preciosDe(fecha, ajustes) {
  return (ajustes.cambiosPrecios ?? []).filter((c) => c.desde <= fecha)
    .sort((a, b) => a.desde.localeCompare(b.desde)).pop() ?? ajustes;
}

export function validarCambiosPrecios(lista) {
  if (!Array.isArray(lista)) return 'Los cambios de precios están dañados.';
  const vistas = new Set();
  for (const c of lista) {
    if (!RE_FECHA.test(c?.desde || '')) return 'Falta la fecha de un cambio de precios.';
    if (![c.precioExtra, c.precioNocturna, c.precioNocturna2].every((n) => Number.isFinite(n) && n >= 0)) {
      return 'Revisa los precios del cambio: no pueden quedar vacíos y tienen que ser cero o más.';
    }
    if (vistas.has(c.desde)) return 'Hay dos cambios de precios con la misma fecha.';
    vistas.add(c.desde);
  }
  return '';
}

// ---- Tope semanal ----

// Reparte las horas de cada turno en ordinarias y extra (complementarias).
// Las extra son las horas trabajadas de la semana (lunes a domingo) que pasan del tope
// semanal (el vigente el lunes de esa semana, ver topeDeFecha), estén o no dentro del
// turno asignado. Hay que pasar TODOS los turnos
// (no solo los de un mes) para que una semana que cruza de mes se cuente entera.
// Devuelve un Map: turno (el mismo objeto) → { asignadas, trabajadas, nocturnas,
// diferencia, extra, ordinarias }.
export function detallarTurnos(turnos, topes) {
  const detalle = new Map();
  const acumulado = new Map(); // lunes de la semana → minutos ya trabajados (enteros: suman exacto)
  const orden = turnos.slice().sort((a, b) => (a.fecha + a.realEntrada).localeCompare(b.fecha + b.realEntrada));
  for (const t of orden) {
    const c = calcularTurno(t);
    const semana = semanaDe(t.fecha).desde;
    const minutos = Math.round(c.trabajadas * 60);
    const despues = (acumulado.get(semana) || 0) + minutos;
    acumulado.set(semana, despues);
    const extra = Math.min(minutos, Math.max(0, despues - topeDeFecha(semana, topes) * 60));
    detalle.set(t, { ...c, extra: extra / 60, ordinarias: (minutos - extra) / 60 });
  }
  return detalle;
}

// ---- Estimación de nómina ----

// `turnos` son los del periodo a estimar; `todos` son todos los que hay (para que el
// tope semanal cuente también las horas de otras semanas o meses). Si no se pasa
// `todos`, se usan solo `turnos`.
// Salario base: se paga por DÍAS, no por horas (nómina de octubre: 17 d × 20,35 € y 13 d × 25,44 €).
// El precio diario es el de la jornada vigente ese día; si la jornada no lo trae escrito, sale de
// sus horas × 1,0175 (20 h → 20,35 €; 25 h → 25,4375 €, la nómina lo enseña como 25,44). Antes del primer contrato un día no suma.
const EURO_DIA_POR_HORA_SEMANAL = 1.0175;
export function precioDiaDe(fecha, jornadas) {
  if (!Array.isArray(jornadas)) return 0;
  const vigente = jornadas.filter((j) => j.desde <= fecha).sort((a, b) => a.desde.localeCompare(b.desde)).pop();
  if (!vigente) return 0;
  return vigente.precioDia ?? redondear(vigente.horas * EURO_DIA_POR_HORA_SEMANAL, 4);
}

// Suma el precio diario de cada día del periodo (trabaje o no ese día).
// Un mes natural completo se paga como 30 días («30M»; nómina de diciembre: 31 días → 30).
// shortcut: febrero completo se supone también 30; confirmarlo con su nómina.
export function salarioBase(periodo, jornadas) {
  let importe = 0;
  let dias = 0;
  const n = diasEntre(periodo.desde, periodo.hasta) + 1;
  for (let i = 0; i < n; i++) {
    const precio = precioDiaDe(sumarDias(periodo.desde, i), jornadas);
    if (precio > 0) { importe += precio; dias += 1; }
  }
  const { desde, hasta } = mesDeNomina(periodo);
  if (dias === n && periodo.desde === desde && periodo.hasta === hasta) {
    importe += (30 - n) * precioDiaDe(hasta, jornadas);
    dias = 30;
  }
  return { importe: redondear(importe), dias };
}

export function estimarNomina(turnos, ajustes, todos = turnos, periodo = null) {
  const detalle = detallarTurnos(todos, ajustes.jornadas);
  const porPrecio = new Map(); // precios vigentes → horas que se pagan con ellos
  let asignadas = 0;
  let ordinarias = 0;
  let extra = 0;
  let nocturnas = 0;
  let madrugada = 0;
  for (const t of turnos) {
    const c = detalle.get(t) || detallarTurnos([t], ajustes.jornadas).get(t);
    asignadas += c.asignadas;
    ordinarias += c.ordinarias;
    extra += c.extra;
    nocturnas += c.nocturnas;
    madrugada += c.madrugada;
    const precios = preciosDe(t.fecha, ajustes);
    const g = porPrecio.get(precios) || { extra: 0, noche: 0, madrugada: 0 };
    g.extra += c.extra;
    g.noche += c.nocturnas - c.madrugada;
    g.madrugada += c.madrugada;
    porPrecio.set(precios, g);
  }
  const { importe: base, dias: diasBase } = periodo ? salarioBase(periodo, ajustes.jornadas) : { importe: 0, dias: 0 };
  // Pagas de verano y diciembre, prorrateadas cada mes: cada una es 1/12 del salario base.
  const pagas = 2 * redondear(base / 12);
  // Cada línea se redondea por separado, como en la nómina (antes a 4 decimales: 3 × 2,385 da 7,1549999…).
  const linea = (n) => redondear(redondear(n, 4));
  let pExtra = 0;
  let pNocturna = 0;
  let pMadrugada = 0;
  for (const [precios, g] of porPrecio) {
    pExtra += linea(redondear(g.extra) * precios.precioExtra);
    pNocturna += linea(redondear(g.noche) * precios.precioNocturna);
    pMadrugada += linea(redondear(g.madrugada) * precios.precioNocturna2);
  }
  const bruto = base + pagas + pExtra + pNocturna + pMadrugada;
  const descuentos = (bruto * ajustes.descuentosPct) / 100;
  const irpf = (bruto * ajustes.irpfPct) / 100;
  return {
    horasAsignadas: redondear(asignadas),
    horasOrdinarias: redondear(ordinarias),
    horasExtra: redondear(extra),
    horasNocturnas: redondear(nocturnas),
    horasMadrugada: redondear(madrugada),
    diasBase,
    base: redondear(base),
    pagas: redondear(pagas),
    extra: redondear(pExtra),
    nocturnidad: redondear(pNocturna),
    nocturnidad2: redondear(pMadrugada),
    bruto: redondear(bruto),
    descuentos: redondear(descuentos),
    irpf: redondear(irpf),
    liquido: redondear(bruto - descuentos - irpf),
  };
}

// ---- Periodos ----

// Como en la nómina: el salario base es del mes natural en que acaba el cierre.
export function mesDeNomina({ hasta }) {
  const [anio, mes] = hasta.split('-').map(Number);
  const p = `${anio}-${dos(mes)}`;
  return { desde: `${p}-01`, hasta: `${p}-${dos(new Date(Date.UTC(anio, mes, 0)).getUTCDate())}` };
}

export function filtrarPeriodo(turnos, desde, hasta) {
  return turnos.filter((t) => t.fecha >= desde && t.fecha <= hasta);
}

// `hasta` deja fuera los turnos apuntados que todavía no han llegado.
export function horasDelAnio(turnos, anio, hasta = '9999-12-31') {
  let total = 0;
  for (const t of turnos) {
    if (t.fecha.startsWith(`${anio}-`) && t.fecha <= hasta) total += calcularTurno(t).trabajadas;
  }
  return redondear(total);
}

// ---- Resumen para comparar con la nómina ----

// Texto plano de un periodo de cierre: cada semana y cada turno, y los totales de `est`.
export function resumenDelPeriodo({ desde, hasta }, turnos, detalle, est) {
  const n = (x) => x.toFixed(2).replace('.', ',');
  const dm = (f) => `${f.slice(8)}/${f.slice(5, 7)}`;
  const dia = (f) => ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][new Date(`${f}T00:00:00Z`).getUTCDay()];
  const lineas = [`Horas Leo · cierre del ${dm(desde)}/${desde.slice(0, 4)} a ${dm(hasta)}/${hasta.slice(0, 4)}`];
  for (let lunes = desde; lunes <= hasta; lunes = sumarDias(lunes, 7)) {
    const semana = turnos.filter((t) => semanaDe(t.fecha).desde === lunes);
    const suma = (k) => semana.reduce((a, t) => a + detalle.get(t)[k], 0);
    lineas.push('', `Semana del ${dm(lunes)}: ${n(suma('trabajadas'))} h (${n(suma('extra'))} extra)`);
    for (const t of semana) {
      const c = detalle.get(t);
      lineas.push(`  ${dm(t.fecha)} ${dia(t.fecha)}  real ${t.realEntrada}-${t.realSalida}  asignado ${t.asignadoEntrada}-${t.asignadoSalida}  ${n(c.trabajadas)} h`
        + (c.nocturnas > 0 ? `  noche ${n(c.nocturnas)} h` : '') + (t.nota ? `  (${t.nota})` : ''));
    }
  }
  lineas.push('', 'TOTALES',
    `Horas ordinarias: ${n(est.horasOrdinarias)} h`,
    `Salario base (${est.diasBase} días): ${n(est.base)} €`,
    `Pagas extra: ${n(est.pagas)} €`,
    `Horas extra: ${n(est.horasExtra)} h = ${n(est.extra)} €`,
    `Nocturnidad 22-00: ${n(est.horasNocturnas - est.horasMadrugada)} h = ${n(est.nocturnidad)} €`,
    `Nocturnidad 00-06: ${n(est.horasMadrugada)} h = ${n(est.nocturnidad2)} €`,
    `Bruto: ${n(est.bruto)} €`,
    `Descuentos: ${n(est.descuentos)} €`,
    `IRPF: ${n(est.irpf)} €`,
    `Líquido aprox.: ${n(est.liquido)} €`);
  return lineas.join('\n');
}

// ---- Validación ----

const RE_HORA = /^\d{2}:\d{2}$/;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function validarTurno(t) {
  const errores = [];
  const avisos = [];
  if (!RE_FECHA.test(t.fecha || '')) errores.push('Falta la fecha.');
  const campos = [
    ['asignadoEntrada', 'la entrada asignada'],
    ['asignadoSalida', 'la salida asignada'],
    ['realEntrada', 'la entrada real'],
    ['realSalida', 'la salida real'],
  ];
  for (const [clave, nombre] of campos) {
    if (!RE_HORA.test(t[clave] || '')) errores.push(`Falta ${nombre}.`);
  }
  if (errores.length) return { errores, avisos };

  if (t.asignadoEntrada === t.asignadoSalida) {
    errores.push('La entrada y la salida asignadas son iguales.');
  }
  if (t.realEntrada === t.realSalida) {
    errores.push('La entrada y la salida reales son iguales.');
  }
  if (errores.length) return { errores, avisos };

  const c = calcularTurno(t);
  if (c.asignadas > 12) {
    avisos.push(`El turno asignado dura ${redondear(c.asignadas)} h. Si la salida es al día siguiente está bien; si no, revisa la hora.`);
  }
  if (c.trabajadas > 12) {
    avisos.push(`El turno real dura ${redondear(c.trabajadas)} h. Si la salida es al día siguiente está bien; si no, revisa la hora.`);
  }
  return { errores, avisos };
}

// Número escrito en un formulario: vacío no es 0 (Number('') sí lo sería).
export function numero(texto) {
  return String(texto).trim() === '' ? NaN : Number(texto);
}

// ¿La salida cae al día siguiente? (turnos de noche, p. ej. 22:00 → 02:00)
export function cruzaMedianoche(entrada, salida) {
  return salida <= entrada;
}

// Turno partido: ¿el segundo tramo empieza antes de que acabe el primero?
// Se comprueba tanto en lo real como en lo asignado.
export function tramosSolapan(a, b) {
  const pares = [['asignadoEntrada', 'asignadoSalida'], ['realEntrada', 'realSalida']];
  return pares.some(([e, s]) => {
    const x = intervalo(a.fecha, a[e], a[s]);
    const y = intervalo(b.fecha, b[e], b[s]);
    return y.ini < x.fin && x.ini < y.fin;
  });
}

// ---- Periodos de cierre de nómina (calendario de la empresa) ----
// Se guardan solo las fechas de inicio (lunes). Cada periodo va hasta el domingo antes del
// siguiente inicio, así que siempre son semanas enteras. El último no tiene siguiente: se
// supone de 4 semanas (el calendario de la empresa solo da el año en curso). Si `cubrir` cae
// más allá, se siguen generando periodos de 4 semanas marcados como provisionales.
export function periodosCierre(inicios, cubrir = '') {
  const orden = [...new Set(inicios)].filter((f) => RE_FECHA.test(f)).sort();
  const ultimo = orden.at(-1);
  for (let f = ultimo; f && sumarDias(f, 27) < cubrir;) {
    f = sumarDias(f, 28);
    orden.push(f);
  }
  return orden.map((desde, i) => {
    const hasta = i + 1 < orden.length ? sumarDias(orden[i + 1], -1) : sumarDias(desde, 27);
    const semanas = (diasEntre(desde, hasta) + 1) / 7;
    return { desde, hasta, semanas, ...(desde > ultimo && { provisional: true }) };
  });
}

export function periodoCierreDe(fecha, periodos) {
  return periodos.find((p) => fecha >= p.desde && fecha <= p.hasta) || null;
}

export function validarCierres(inicios) {
  if (!inicios.length) return 'Tiene que haber al menos un periodo de cierre.';
  for (const f of inicios) {
    if (!RE_FECHA.test(f || '')) return `Hay una fecha de cierre que no es válida (${f || 'vacía'}).`;
    if (semanaDe(f).desde !== f) return `El periodo que empieza el ${f} no empieza en lunes.`;
  }
  return '';
}
