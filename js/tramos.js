/* ==========================================================================
   Configuración del sistema (topología) y tramos del alimentador.

   topologia(p) dice qué tableros y equipos tiene el proyecto:
     tfv  · TFV separado del TG (false = TGyFV, un solo tablero)
     sg   · SmartGuard entre el empalme y el TG
     bat  · batería (DC/DC al puerto del inversor)
     ev   · cargador eléctrico;  tev · con su propio tablero de electromovilidad
     bc   · bomba de calor (se reconoce sola: bombaCalor; p.uni.extras.bc la fuerza)
     gen  · generador de respaldo con conmutador en el circuito de consumo (se prende a mano: p.uni.extras.gen)
   Sale de la base del unilineal (BASES_UNI) y de p.uni.extras; p.uni.topo.tfv
   fuerza el TFV en las bases que no tienen su par con / sin TFV.

   tramosDe(T) da los tramos que existen con esa configuración, en orden, y
   calcCA(p) calcula largo, corriente y caída de cada uno (el dibujo manda en el
   largo; sin ruta, lo escrito a mano; la ficha la completa lamina.js).

   Los proyectos de antes usaban 'inv-tg' y 'tg-emp'. Los ids de un mismo grupo
   son el mismo tramo con otro nombre según la configuración (p. ej. inv-tfv con
   TFV separado, inv-tgyfv sin él): idTramo() los lleva al que corresponde, así
   al cambiar un chip las rutas y los largos escritos siguen en su tramo.
   ========================================================================== */
import { inversorDe, largoM, protStd, RHO_CA, RHO_CC, CAIDA_MAX, CAIDA_MAX_CC } from './geom.js';
import { CANAL } from './catalogo.js';
import { valoresFicha, vacio } from './fuente-datos.js';

/* ---------- Unilineales base: los mismos del DWG de planos de Ops (monofásicos, trifásicos, cargadores) ---------- */
const EV_BASE = (marca, kw, prot) => ({ marca, kw, prot });
export const BASES_UNI = [
  { id: 'mono-2a6-tfv', g: 'Monofásicos', n: '2ktl a 6ktl con TFV', fase: 'Monofásico', tfv: true, inv: /-(L1|LB0)$/ },
  { id: 'mono-8-tfv', g: 'Monofásicos', n: '8ktl con TFV', fase: 'Monofásico', tfv: true, inv: /-LC0$/ },
  { id: 'mono-2a6', g: 'Monofásicos', n: '2ktl a 6ktl sin TFV', fase: 'Monofásico', inv: /-(L1|LB0)$/ },
  { id: 'mono-8', g: 'Monofásicos', n: '8ktl sin TFV', fase: 'Monofásico', inv: /-LC0$/ },
  { id: 'mono-offgrid', g: 'Monofásicos', n: 'Off grid', fase: 'Monofásico', offgrid: true, bat: true },
  { id: 'mono-bess', g: 'Monofásicos', n: 'BESS', fase: 'Monofásico', bat: true, sg: true },
  { id: 'tri-m1-tfv', g: 'Trifásicos', n: 'M1/MAP0 con TFV', fase: 'Trifásico', tfv: true, inv: /-(M1|MAP0)$/ },
  { id: 'tri-m5-tfv', g: 'Trifásicos', n: 'M5/M2/MB0 con TFV', fase: 'Trifásico', tfv: true, inv: /-(M5|MB0)$/ },
  { id: 'tri-m3-tfv', g: 'Trifásicos', n: 'M3 con TFV', fase: 'Trifásico', tfv: true, inv: /-M3$/ },
  { id: 'tri-100', g: 'Trifásicos', n: '100kW M2', fase: 'Trifásico', inv: /100KTL-M2$/ },
  { id: 'tri-m1', g: 'Trifásicos', n: 'M1 sin TFV', fase: 'Trifásico', inv: /-(M1|MAP0)$/ },
  { id: 'tri-m5', g: 'Trifásicos', n: 'M5 sin TFV', fase: 'Trifásico', inv: /-(M5|MB0)$/ },
  { id: 'tri-m3', g: 'Trifásicos', n: 'M3 sin TFV', fase: 'Trifásico', inv: /-M3$/ },
  { id: 'tri-150', g: 'Trifásicos', n: '150kW MG0', fase: 'Trifásico', inv: /-MG0$/ },
  { id: 'ev-huawei', g: 'Cargadores', n: 'Huawei monofásico 7.4kW sin TS', fase: 'Monofásico', soloEV: EV_BASE('HUAWEI', '7,4', '2x40 A Curva C') },
  { id: 'ev-tesla', g: 'Cargadores', n: 'Tesla monofásico 7.4kW sin TS', fase: 'Monofásico', soloEV: EV_BASE('TESLA WALL CONNECTOR', '7,4', '2x40 A Curva C') },
  { id: 'ev-beny-fv', g: 'Cargadores', n: 'Beny monofásico 7kW sin TS en FV', fase: 'Monofásico', soloEV: EV_BASE('BENY', '7', '2x32 A Curva C'), enFV: true },
  { id: 'ev-beny-esp', g: 'Cargadores', n: 'Beny monofásico 7kW sin TS solo ESP', fase: 'Monofásico', soloEV: EV_BASE('BENY', '7', '2x32 A Curva C') },
  { id: 'sg-ev-bat', g: 'Especiales', n: 'SmartGuard + electromovilidad + batería', sg: true, bat: true, evTablero: true }
];
/* El sugerido según el inversor del proyecto (sin TFV, como el unilineal de siempre) */
export function baseSugerida(p) {
  const I = inversorDe(p);
  return BASES_UNI.find(b => !b.tfv && b.inv && b.inv.test(I.modelo)) || BASES_UNI.find(b => b.id === (I.fase === 'Trifásico' ? 'tri-m1' : 'mono-2a6'));
}
export const baseUni = p => BASES_UNI.find(b => b.id === p.uni?.base) || baseSugerida(p);
/* La misma base con / sin TFV (null si no tiene par: BESS, off grid, 100 kW, especiales…) */
export function basePar(b) {
  const id = b.tfv ? b.id.replace(/-tfv$/, '') : b.id + '-tfv';
  return BASES_UNI.find(x => x.id === id && !x.soloEV) || null;
}

/* ¿El proyecto lleva bomba de calor? null, o de dónde se supo: 'dibujo' (hay una en alguna hoja) o 'zonos' (la nombran los
   comentarios de ZonOS). Las bombas de agua, de pozo o solares no cuentan. */
export function bombaCalor(p) {
  const hojas = [p._base || p, ...(p.hojas || [])];
  if (hojas.some(h => (h.equipos || []).some(e => e.k === 'bc') || (h.muro?.items || []).some(i => i.k === 'bc'))) return 'dibujo';
  return /\bbombas?\b(?!\s+(solar|sumergible|de\s+(agua|pozo|riego|piscina)))/i.test(String(p.ficha?.zonos?.AW || '')) ? 'zonos' : null;
}

/* ---------- Configuración del sistema ---------- */
export function topologia(p) {
  const B = baseUni(p), X = p.uni?.extras || {}, o = p.uni?.topo || {};
  if (B.soloEV) return { tfv: false, sg: false, bat: false, ev: true, tev: false, bc: false, gen: false, soloEV: true, offgrid: false, base: B };
  const tev = !!(B.evTablero || X.tev);
  return { tfv: o.tfv ?? !!B.tfv, sg: !!(B.sg || X.sg) && !B.offgrid, bat: !!(B.bat || X.bat), ev: tev || !!X.ev, tev, bc: X.bc ?? !!bombaCalor(p), gen: !!X.gen, soloEV: false, offgrid: !!B.offgrid, base: B };
}

/* ---------- Tramos ----------
   ext   · los dos equipos que une (para asignar solo el tramo a una ruta): 'tg' es el TG o el TGyFV, 'emp' el medidor
   ficha · nombre del tramo en la ficha (conductor, ductos y distancia); cond · solo conductor y ductos (no hay distancia)
   dwg   · prefijo de la propiedad del DWG con el calibre ya en mm² (lo que escribe la macro)
   fuente· de quién es la corriente: inversor, cargador o batería;  S · sección por defecto (mm²; null = «----») */
export const TRAMOS = {
  'inv-tfv': { n: 'Inversor – TFV', ext: ['inv', 'tfv'], ficha: 'Inversor - TFV', dwg: 'Conductor a TFV', fuente: 'inv', S: 8.37 },
  'inv-tgyfv': { n: 'Inversor – TGyFV', ext: ['inv', 'tg'], ficha: 'Inversor - TFV', dwg: 'Conductor a TFV', fuente: 'inv', S: 8.37 },
  'tfv-tg': { n: 'TFV – TG', ext: ['tfv', 'tg'], ficha: 'TFV - TG', dwg: 'Conductor a TG (o TGFV)', fuente: 'inv', S: 8.37 },
  'tg-sg': { n: 'TG – SmartGuard', ext: ['tg', 'sg'], cond: 'TG - Empalme', dwg: 'Conductor a EMPALME', fuente: 'inv', S: 8.37 },
  'sg-emp': { n: 'SmartGuard – Empalme', ext: ['sg', 'emp'], ficha: 'TG - Empalme', dwg: 'Conductor a EMPALME', fuente: 'inv', S: 8.37 },
  'tg-emp': { n: 'TG – Empalme', ext: ['tg', 'emp'], ficha: 'TG - Empalme', dwg: 'Conductor a EMPALME', fuente: 'inv', S: 8.37 },
  'bat-inv': { n: 'Batería – Inversor', ext: ['bat', 'inv'], fuente: 'bat', S: null, dc: true },
  'tg-tev': { n: 'TG – TEV', ext: ['tg', 'tev'], ficha: 'TG - SAVE', dwg: 'Conductor Tramo extra', fuente: 'ev', S: 6 },
  'tev-ev': { n: 'TEV – Cargador', ext: ['tev', 'ev'], cond: 'TG - SAVE', fuente: 'ev', S: 6 },
  'tg-ev': { n: 'TG – Cargador', ext: ['tg', 'ev'], ficha: 'TG - SAVE', dwg: 'Conductor Tramo extra', fuente: 'ev', S: 6 }
};
/* Mismo tramo con otro nombre según la configuración (y los ids de los proyectos de antes) */
const GRUPOS = [['inv-tg', 'inv-tfv', 'inv-tgyfv'], ['tg-emp', 'sg-emp'], ['tg-tev', 'tg-ev']];
/* Tramos de CA/batería que existen, en el orden de las tablas (del inversor al empalme, luego batería y cargador) */
export function tramosDe(T) {
  if (T.soloEV) return ['tg-emp', 'tg-ev'];
  return [T.tfv ? 'inv-tfv' : 'inv-tgyfv', ...(T.tfv ? ['tfv-tg'] : []), ...(T.offgrid ? [] : T.sg ? ['tg-sg', 'sg-emp'] : ['tg-emp']),
    ...(T.bat ? ['bat-inv'] : []), ...(T.ev ? (T.tev ? ['tg-tev', 'tev-ev'] : ['tg-ev']) : [])];
}
/* El id que corresponde con esta configuración (o el mismo si no es de un grupo; '' si no hay) */
export function idTramo(id, T) {
  if (!id) return '';
  const g = GRUPOS.find(x => x.includes(id)); if (!g) return id;
  const hay = tramosDe(T); return g.find(x => hay.includes(x)) || (id === 'inv-tg' ? (T.tfv ? 'inv-tfv' : 'inv-tgyfv') : id);
}
export const nombreTramo = id => TRAMOS[id]?.n || (id === 'inv-tg' ? 'Inversor – TGFV' : '');
/* Fila «Distancia» de la ficha de cada tramo (los que no tienen fila no están) */
export const distanciaFicha = id => TRAMOS[id]?.ficha ? `Conductor ${TRAMOS[id].ficha} Distancia` : null;

/* Largo escrito a mano en el panel (p.lamina.largo_<id>), también con el id de antes */
export function largoManual(L, id, T) {
  if (L['largo_' + id] != null) return L['largo_' + id];
  const k = Object.keys(L).find(k => k.startsWith('largo_') && idTramo(k.slice(6), T) === id);
  return k ? L[k] : null;
}

/* Proyectos de antes: las rutas y los largos escritos pasan al id de esta configuración. Devuelve cuántos cambió. */
export function migrarTramos(p) {
  const T = topologia(p); let n = 0;
  const rutas = [...(p.rutas || []), ...(p.hojas || []).flatMap(h => h.rutas || [])];
  rutas.forEach(r => { if (!r.tramo || TRAMOS[r.tramo] && tramosDe(T).includes(r.tramo)) return; const id = idTramo(r.tramo, T); if (id !== r.tramo) { r.tramo = id; n++; } });
  const L = p.lamina || {};
  Object.keys(L).filter(k => k.startsWith('largo_')).forEach(k => { const id = idTramo(k.slice(6), T); if (id !== k.slice(6) && L['largo_' + id] == null) { L['largo_' + id] = L[k]; delete L[k]; n++; } });
  return n;
}

/* ---------- Asignar solo el tramo de una ruta: sus dos extremos tocan dos equipos ---------- */
export function rolEquipo(k, T) {
  if (k === 'tfv') return T.tfv ? 'tfv' : 'tg';          // en un TGyFV, el «TFV» del dibujo es el tablero general y FV
  if (k === 'dcdc') return 'bat';
  if (k === 'med') return 'emp';
  return ['inv', 'tg', 'sg', 'bat', 'ev', 'tev'].includes(k) ? k : null;
}
/* rolA / rolB = rol del equipo en cada extremo; devuelve el id del tramo o '' */
export function tramoEntre(rolA, rolB, T) {
  if (!rolA || !rolB || rolA === rolB) return '';
  return tramosDe(T).find(id => { const [a, b] = TRAMOS[id].ext; return (a === rolA && b === rolB) || (a === rolB && b === rolA); }) || '';
}

/* ---------- Cálculo ---------- */
const num = v => typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(',', '.')) : NaN;
const esCA = r => r.k === 'ca' || r.k === 'sub';

/* Tramos del alimentador: largo (dibujo → escrito a mano), corriente, caída y protección.
   La caída en CA se suma del inversor al empalme (≤ 3 %); la rama del cargador se revisa aparte. */
export function calcCA(p) {
  const T = topologia(p), inv = inversorDe(p), I = inv.kw * 1000 * (p.cantInv || 1) / inv.vac, L = p.lamina || {};
  const F = valoresFicha(p), f = id => { const c = F?.crudo.get(id); return c && !c.error && !vacio(c.valor) ? c.valor : null; };
  const corriente = { inv: { I, V: inv.vac, prot: protStd(inv.iac || I) } };
  { const Ic = num(f('SAVE Corriente máxima')), Vc = num(f('SAVE Tensión')); const i = Ic > 0 ? Ic : 32; corriente.ev = { I: i, V: Vc > 0 ? Vc : inv.vac, prot: protStd(i) }; }
  { let P = num(f('BATERÍA Potencia máxima')); const V = num(f('BATERÍA Tensión de operación')); if (P > 0 && P < 100) P *= 1000; corriente.bat = { I: P > 0 && V > 0 ? P / V : null, V: V > 0 ? V : null, prot: null }; }
  const tramo = id => {
    const D = TRAMOS[id], c = corriente[D.fuente];
    const rutas = (p.rutas || []).filter(r => (D.dc ? !CANAL[r.k]?.libre && !CANAL[r.k]?.riel : esCA(r)) && r.tramo && idTramo(r.tramo, T) === id);
    const auto = rutas.reduce((t, r) => t + largoM(p, r.pts), 0), man = largoManual(L, id, T);
    const largo = man != null ? man : Math.round(auto);
    const ducto = [...new Set(rutas.map(r => CANAL[r.k]?.ducto).filter(Boolean))].join(' / ') || CANAL.ca.ducto;
    const Sf = D.dwg ? num(F?.valores[`${D.dwg} Calibre fase`]) : NaN, S = Sf > 0 ? Sf : D.S;
    const dv = S && c.I && largo > 0 ? 2 * largo * c.I * (D.dc ? RHO_CC : RHO_CA) / S : 0, dvp = dv && c.V ? dv / c.V * 100 : 0;
    return { id, nombre: D.n, largo, auto, rutas: rutas.length, S, I: c.I, tension: c.V, dv, dvp, ducto, prot: c.prot, fuente: D.fuente, dc: !!D.dc };
  };
  const t = tramosDe(T).map(tramo), cadena = t.filter(x => x.fuente === 'inv'), rama = t.filter(x => x.fuente === 'ev');
  const total = cadena.reduce((a, x) => a + x.dv, 0), totalP = cadena.reduce((a, x) => a + x.dvp, 0), ramaP = rama.reduce((a, x) => a + x.dvp, 0);
  const avisos = [];
  if (totalP > CAIDA_MAX) avisos.push({ ids: cadena.map(x => x.id), t: `Caída de tensión CA del inversor al empalme: ${totalP.toFixed(2).replace('.', ',')} % (máx. ${CAIDA_MAX} %)` });
  if (ramaP > CAIDA_MAX) avisos.push({ ids: rama.map(x => x.id), t: `Caída de tensión hasta el cargador: ${ramaP.toFixed(2).replace('.', ',')} % (máx. ${CAIDA_MAX} %)` });
  t.filter(x => x.dc && x.dvp > CAIDA_MAX_CC).forEach(x => avisos.push({ ids: [x.id], t: `Caída de tensión ${x.nombre}: ${x.dvp.toFixed(2).replace('.', ',')} % (máx. ${CAIDA_MAX_CC} %)` }));
  const de = rol => rol === 'inv' ? t[0] : rol === 'emp' ? t.find(x => x.id === 'tg-emp' || x.id === 'sg-emp') : t.find(x => x.id === rol);
  return { T, tramos: t, de, I, prot: protStd(inv.iac || I), total, totalP, ramaP, excede: new Set(avisos.flatMap(a => a.ids)), avisos };
}
