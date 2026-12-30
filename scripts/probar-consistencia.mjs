/* ==========================================================================
   Una sola fuente de datos y avisos de inconsistencias del unilineal
   node scripts/probar-consistencia.mjs — datos ficticios, sin clientes.
   ========================================================================== */
import { readFileSync } from 'node:fs';
globalThis.fetch = async u => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL('../' + u, import.meta.url), 'utf8')) });
globalThis.document ||= { addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }), querySelector: () => null };
globalThis.window ||= globalThis; globalThis.addEventListener ||= () => {};
const fd = await import('../js/fuente-datos.js'), { inconsistencias, amperes } = await import('../js/consistencia.js');
const { nuevoProyecto } = await import('../js/store.js'), { calcular, calcStrings, inversorDe } = await import('../js/geom.js'), L = await import('../js/lamina.js');
let fallas = 0;
const prueba = (n, ok, d = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  ' + d}`); if (!ok) fallas++; };
const D = await fd.precargarFicha(); prueba('carga la plantilla', !!D);
const celda = id => D.dic.campos.find(c => c.tipo === 'campo' && c.id === id).celdaInfo;
const F = D.plantilla.hojas['Información proyecto'].formulas;
const pon = (p, id, v) => { const c = celda(id); if (c in F) p.ficha.sobrescritos[c] = { valor: v, campo: id }; else p.ficha.entradas[c] = v; };
const nuevo = datos => { const p = nuevoProyecto({ codigo: 'ON 000' }); p.ficha = { version: 1, origen: { tipo: 'app' }, ajustes: {}, zonos: {}, entradas: {}, sobrescritos: {} };
  for (const [k, v] of Object.entries({ 'PROT GRAL Modelo': 'X 2P 40A curva C', 'PROT GRAL Capacidad': 40, 'PROT AUT FV Modelo': 'X 2P 40A curva C', 'PROT AUT FV Capacidad': 40, 'PROT DIF FV Modelo': '2P 40A 100mA', 'PROT DIF FV Capacidad': 40, 'PROT DIF FV Corriente máxima de fuga': 100,
    'EMPALME Protección': 40, 'EMPALME Potencia nominal': 8.8, 'Conductor Inversor - TFV Capacidad': 59, 'Conductor TG - Empalme Capacidad': 59, ...datos })) pon(p, k, v);
  fd.usarInversor(p, 'hw8k'); return p; };
const av = p => inconsistencias(p).map(x => x.t).join('\n'), val = (p, id) => fd.valoresFicha(p).crudo.get(id)?.valor;

prueba('lee amperes de varias formas', [40, '40', '40 A', '2x40', '2x40 A Curva C'].every(x => amperes(x) === 40) && isNaN(amperes('')));
{ const p = nuevo({}); const t = av(p); prueba('datos coherentes: sin avisos de protecciones ni empalme', !/interruptor|diferencial|empalme \(|aguanta/i.test(t), t); }
{ const t = av(nuevo({ 'PROT GRAL Capacidad': 25 })); prueba('modelo 40 A con capacidad 25 A', /general dice modelo .*capacidad 25 A/.test(t) && /general \(25 A\) es menor/.test(t), t); }
{ const t = av(nuevo({ 'PROT AUT FV Modelo': 'X 2P 25A curva C', 'PROT AUT FV Capacidad': 25 })); prueba('interruptor FV menor que el inversor', /interruptor FV \(25 A\) es menor/.test(t), t); }
{ const t = av(nuevo({ 'PROT DIF FV Corriente máxima de fuga': 30 })); prueba('fuga del diferencial distinta a su modelo', /fuga 30 mA/.test(t), t); }
{ const t = av(nuevo({ 'EMPALME Protección': 25, 'EMPALME Potencia nominal': 5 })); prueba('empalme menor que el inversor', /empalme \(5 kW, 25 A\)/.test(t), t); }
{ const t = av(nuevo({ 'Conductor Inversor - TFV Capacidad': 30 })); prueba('conductor que no aguanta su interruptor', /aguanta 30 A/.test(t), t); }

{ const p = nuevo({}), I = (await import('../js/catalogo.js')).INVERSORES.find(x => /5KTL-L1/.test(x.modelo));
  fd.usarInversor(p, I.id); fd.usarCantInv(p, 2);
  prueba('el inversor y su cantidad quedan iguales en el proyecto y en la ficha', inversorDe(p).id === I.id && fd.inversorPorNombre(val(p, 'INVERSOR A Modelo'))?.id === I.id && +val(p, 'INVERSOR Cantidad') === 2 && p.cantInv === 2); }
{ const p = nuevo({ 'Conductor UG - Inversor Calibre': 4 }); p.strings = [{ id: 'a', mppt: 1, num: 1, panels: [] }, { id: 'b', mppt: 2, num: 1, panels: [], seccion: 10 }];
  prueba('sección de los strings: la de la ficha, salvo la escrita a mano', calcStrings(p).lista.map(x => x.seccion).join() === '4,10', calcStrings(p).lista.map(x => x.seccion).join()); }
{ const p = nuevo({ 'PROT GRAL Marca': 'Marca G', 'PROT AUT FV Marca': 'Marca F' }); p.lamina.marcaDisy = 'Marca vieja'; const R = calcular(p), svg = L.unilinealSVG(p, R, calcStrings(p, R));
  prueba('la marca escrita para el interruptor FV no pisa la del general', svg.includes('Marca G') && svg.includes('Marca vieja'), '');
  L.usarFicha(p, 'L.marcaDisy'); prueba('«Usar la ficha» quita lo escrito a mano', !('marcaDisy' in p.lamina) && L.unilinealSVG(p, R, calcStrings(p, R)).includes('Marca F')); }
{ const p = nuevo({ 'EMPALME Protección': '2x40' }), R = calcular(p), svg = L.unilinealSVG(p, R, calcStrings(p, R)); prueba('protección del empalme «2x40» sale 2x40A', svg.includes('2x40A') && !svg.includes('1x2x40')); }
{ const p = nuevo({ 'PROT AUT FV Capacidad': 32, 'PROT GRAL Capacidad': 50 }), R = calcular(p), svg = L.cuadroSVG(p, R, calcStrings(p, R), 'caida'); prueba('el cuadro de caída usa las mismas protecciones que el dibujo', svg.includes('>32<') && svg.includes('>50<')); }
{ const p = nuevo({}); p.lamina.tierraR = '10'; p.distrib = 'Vieja'; const m = (a, b) => id => ({ 'Puesta a tierra Medición de resistencia': a, 'EMPRESA DISTRIBUIDORA': 'Vieja' })[id] ?? b;
  fd.seguirFicha(p, m(10), m(5)); prueba('al cambiar la ficha se actualiza la copia del proyecto y lo demás no se toca', p.lamina.tierraR === '5' && p.distrib === 'Vieja'); }
{ const p = nuevo({}); p.ficha = null; prueba('proyecto sin ficha: se sigue escribiendo en el panel', !Object.keys(L.celdasPanel(p)).length && !/ficha/.test(av(p))); }
if (fallas) { console.error(`${fallas} fallas`); process.exit(1); }
console.log('Todo bien');
