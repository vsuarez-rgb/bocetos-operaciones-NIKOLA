/* ==========================================================================
   Lámina A1 (841 × 594 mm) como en los planos de Ops:
   01 · Planta de techumbre + diagrama unilineal + simbología + notas + cajetín
   02 · Cuadros de carga (string CC, inversor CA, caída de tensión)
   Se dibuja en SVG (unidades = mm). "Imprimir / PDF" abre las dos láminas en
   tamaño A1 y "DXF" exporta la geometría en mm para abrirla en AutoCAD.
   ========================================================================== */
import { esc, fmt, ic, toast, descargar, dist, centroid, hull, lineasSVG, renglones, ALTO_RENGLON } from './util.js';
import { CANAL, EQUIPOS, PANELES } from './catalogo.js';
import { escala, panelDe, inversorDe, calcCA, zonaPoly, CAIDA_MAX, medidaEquipo } from './geom.js';
import { dibujar, cargarImg, colorString, vistaNitida, rectDe, esCerrada, textoCota } from './render.js';
import { hoy } from './store.js';
import { dibujoLibre, VB_UNI, vbLibre, vbHoja, pathLim, LADOS_LIM } from './uni-dibujo.js';
import { datosProyecto, vacio, textoDato, campoFicha, RAYA, COPIAS, direccionFicha } from './fuente-datos.js';
import { piezasTableros } from './tablero.js';
import { hayEnMuro, extensionMuro, imagenesHoja } from './muro/puente.js';
import { BASES_UNI, baseSugerida, baseUni, topologia, TRAMOS, distanciaFicha } from './tramos.js';
export { RAYA };

const W = 841, H = 594, M = 10;                // hoja y margen
const FONT = "'Archivo Narrow','Arial Narrow',Arial,sans-serif";
let cur = { p: null, R: null, SI: null, cambio: null, rerender: null, hoja: 1, zoom: 1 };

/* ---------- Helpers SVG ---------- */
const T = (x, y, s, size = 2.2, o = {}) => `<text x="${x}" y="${y}" font-size="${size}" font-family="${o.ff || FONT}" ${o.it !== false ? 'font-style="italic"' : ''} ${o.b ? 'font-weight="700"' : ''} text-anchor="${o.a || 'start'}" ${o.fill ? `fill="${o.fill}"` : ''} ${o.base ? `dominant-baseline="${o.base}"` : ''} ${o.attr || ''}>${lineasSVG(s, x, size)}</text>`;
const Rc = (x, y, w, h, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || 'none'}" stroke="${o.st || '#111'}" stroke-width="${o.sw || .25}" ${o.dash ? `stroke-dasharray="${o.dash}"` : ''}/>`;
const Ln = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.st || '#111'}" stroke-width="${o.sw || .25}" ${o.dash ? `stroke-dasharray="${o.dash}"` : ''}/>`;
/* Tabla: cols = [{h:'Título', w}], filas = [[...]]; cab = alto cabecera */
function tabla(x, y, titulo, cols, filas, { cab = 7, fila = 5, fs = 1.7, tit = 3.2 } = {}) {
  const ancho = cols.reduce((t, c) => t + c.w, 0); let s = '', yy = y;
  if (titulo) { s += Rc(x, yy, ancho, tit + 3) + T(x + ancho / 2, yy + tit + .6, titulo, tit, { a: 'middle', it: false }); yy += tit + 3; }
  let xx = x; cols.forEach(c => { s += Rc(xx, yy, c.w, cab); String(c.h).split('\n').forEach((l, i, arr) => { s += T(xx + c.w / 2, yy + cab / 2 + (i - (arr.length - 1) / 2) * fs * 1.15 + fs * .35, l, fs, { a: 'middle', it: false }); }); xx += c.w; });
  yy += cab;
  filas.forEach(f => { xx = x; cols.forEach((c, i) => { s += Rc(xx, yy, c.w, fila); const v0 = f[i] ?? '', ex = v0 && typeof v0 === 'object', v = ex ? v0.v : v0; String(v).split('\n').forEach((l, j, arr) => { s += T(xx + c.w / 2, yy + fila / 2 + (j - (arr.length - 1) / 2) * fs * 1.15 + fs * .35, l, fs, { a: 'middle', it: false, ...(ex && v0.excede ? { attr: 'data-excede="1"' } : {}) }); }); xx += c.w; }); yy += fila; });
  return { svg: s, h: yy - y, w: ancho };
}

/* ---------- Datos que muestra la lámina ---------- */
/* kWp, módulos y strings salen de datosProyecto (js/fuente-datos.js): la misma regla que el informe y la barra superior */
function datos(p, R, SI) {
  const inv = inversorDe(p), P = panelDe(p, p.roofs.find(r => r.closed)), L = p.lamina || {}, ca = calcCA(p), DP = datosProyecto(p, R, SI);
  const kwn = inv.kw * (p.cantInv || 1);
  const D = { inv, P, L, ca, kwp: DP.kwp, kwn, nMod: DP.nMod, nStr: DP.nStr, X: p.uni?.extras || {}, DP, faltan: [], avisos: [] };
  D.dato = k => datoUni(p, D, k); D.tramo = t => tramoUni(D, t);
  return D;
}
/* Protecciones y datos de los tableros con la misma regla que el unilineal (panel → ficha → cálculo), para el frente
   del tablero (js/tablero.js). Devuelve { fase, polos, topo, pGral, pFV, dFV, pSave, dSave, dimTG, dimTFV, evKw, consumo, huawei } */
export function datosTablero(p, R, SI) {
  const D = datos(p, R, SI), I = D.inv, L = D.L, U = opcUni(p), B = baseUni(p), TP = D.ca.T || topologia(p);
  const fase = B.fase || I.fase, polos = fase === 'Trifásico' ? '4' : '2';
  const pGral = protFicha(D, 'PROT GRAL', polos) || disyDef(D), pFV = L.disyuntor || protFicha(D, 'PROT AUT FV', polos) || disyDef(D), dFV = L.diferencial || difFicha(D, 'PROT DIF FV', polos) || difDef(D);
  const pSave = U.extras.evProt || protFicha(D, 'PROT AUT SAVE', polos) || `${polos}x32 A Curva C`, dSave = U.extras.evDif || difFicha(D, 'PROT DIF SAVE', polos) || `${polos}x40 A 30 mA Tipo A-SI`;
  return { fase, polos, topo: { ...TP, soloEV: B.soloEV || TP.soloEV, offgrid: B.offgrid || TP.offgrid }, pGral: B.soloEV ? (L.disyuntor || pGral) : pGral, pFV, dFV, pSave, dSave,
    dimTG: D.dato('dimTG'), dimTFV: D.dato('dimTFV'), evKw: D.dato('evKw'), consumo: U.consumo !== false, huawei: /huawei/i.test(I.marca || '') };
}

/* ---------- Datos que pueden faltar: un dato vacío se imprime «----» (como en AutoCAD) ----------
   Orden: lo escrito en el panel del Unilineal (p.lamina, p, extras) → la ficha (Campos Autocad) → RAYA.
   Lo que falta queda en D.faltan ({ k, n, panel, ficha, fila, celda }) para la lista «Campos por completar». */
export const CAMPOS_UNI = {
  empTipo: { n: 'Tipo de empalme', panel: 'L.empalme', ficha: 'EMPALME Nomenclatura' },
  tarifa: { n: 'Tarifa', panel: 'L.tarifa', ficha: 'EMPALME Tarifa' },
  nCliente: { n: 'N° de cliente', panel: 'L.nCliente', ficha: 'NÚMERO DE CLIENTA/E' },
  distrib: { n: 'Distribuidora', panel: 'p.distrib', ficha: 'EMPRESA DISTRIBUIDORA' },
  marcaEmp: { n: 'Marca de la protección del empalme', panel: 'L.marcaEmp' },
  kAEmp: { n: 'Poder de corte del empalme', panel: 'L.kAEmp' },
  marcaDisy: { n: 'Marca de los interruptores', panel: 'L.marcaDisy', ficha: 'PROT AUT FV Marca' },
  kA: { n: 'Poder de corte de los interruptores', panel: 'L.kA', ficha: 'PROT AUT FV Corriente cortocircuito' },
  marcaDif: { n: 'Marca del diferencial', panel: 'L.marcaDif', ficha: 'PROT DIF FV Marca' },
  dimTG: { n: 'Medidas del tablero general', panel: 'L.dimTablero', ficha: 'TG Dimensiones' },
  dimTFV: { n: 'Medidas del tablero fotovoltaico', panel: 'L.dimTFV', ficha: 'TFV Dimensiones' },
  tierraL: { n: 'Largo del conductor de tierra', panel: 'L.tierraL', ficha: 'Conductor Puesta a tierra Largo' },
  tierraR: { n: 'Resistencia de la puesta a tierra', panel: 'L.tierraR', ficha: 'Puesta a tierra Medición de resistencia' },
  tierraRstr: { n: 'Resistencia de tierra de los strings', panel: 'L.tierraRstr' },
  evMarca: { n: 'Marca y modelo del cargador', panel: 'x.evMarca', calc: D => junta(D, 'SAVE Marca', 'SAVE Modelo') },
  evKw: { n: 'Potencia del cargador', panel: 'x.evKw', ficha: 'SAVE Capacidad' },
  evI: { n: 'Corriente máxima del cargador', panel: 'x.evI', ficha: 'SAVE Corriente máxima' },
  evTipo: { n: 'Conector del cargador', ficha: 'SAVE tipo', def: 'Tipo 2' },
  batModulo: { n: 'Módulo DC/DC de la batería', panel: 'x.batModulo', calc: D => junta(D, 'BATERÍA Marca', 'BATERÍA Módulo de potencia') },
  batModelo: { n: 'Modelo de la batería', panel: 'x.batModelo', calc: D => junta(D, 'BATERÍA Marca', 'BATERÍA Modelo') },
  batQuim: { n: 'Tecnología de la batería', panel: 'x.batQuim', ficha: 'BATERÍA Química' },
  batCap: { n: 'Energía total de la batería', panel: 'x.batCap', ficha: 'BATERÍA Energía' },
  batPmax: { n: 'Potencia máxima de la batería', panel: 'x.batPmax', ficha: 'BATERÍA Potencia máxima' },
  batPeak: { n: 'Potencia peak de la batería', panel: 'x.batPeak', ficha: 'BATERÍA Potencia peak' },
  batV: { n: 'Tensión de operación de la batería', panel: 'x.batV', ficha: 'BATERÍA Tensión de operación' },
  bcMarca: { n: 'Marca de los interruptores de la bomba de calor', panel: 'x.bcMarca' },
  bcKA: { n: 'Poder de corte de los interruptores de la bomba de calor', panel: 'x.bcKA' },
  genMarca: { n: 'Marca del interruptor del generador', panel: 'x.genMarca' },
  genKA: { n: 'Poder de corte del interruptor del generador', panel: 'x.genKA' },
  // F3 · empalme, tableros, barra, protecciones por tablero y tierra desde la ficha
  empFase: { n: 'Tipo de empalme (mono/trifásico)', ficha: 'EMPALME Tipo' },
  empPot: { n: 'Potencia nominal del empalme', panel: 'L.empPot', ficha: 'EMPALME Potencia nominal' },
  empV: { n: 'Tensión del empalme', panel: 'L.empV', ficha: 'EMPALME Tensión' },
  empProt: { n: 'Protección del empalme', panel: 'L.empProt', ficha: 'EMPALME Protección' },
  empCurva: { n: 'Curva de la protección del empalme', ficha: 'EMPALME Curva protección' },
  matTG: { n: 'Material del tablero general', panel: 'L.matTG', ficha: 'TG Material' },
  ipTG: { n: 'Grado IP del tablero general', panel: 'L.ipTG', ficha: 'TG Grado IP' },
  matTFV: { n: 'Material del tablero fotovoltaico', panel: 'L.matTFV', ficha: 'TFV Material' },
  ipTFV: { n: 'Grado IP del tablero fotovoltaico', panel: 'L.ipTFV', ficha: 'TFV Grado IP' },
  barraTipo: { n: 'Tipo de barra repartidora', ficha: 'BARRA Tipo' },
  barraPuntos: { n: 'Puntos de la barra repartidora', ficha: 'BARRA Puntos' },
  barraCap: { n: 'Capacidad de la barra repartidora', ficha: 'BARRA Capacidad' },
  marcaGral: { n: 'Marca del interruptor general', panel: 'L.marcaDisy', ficha: 'PROT GRAL Marca', fichaManda: true },
  kAGral: { n: 'Poder de corte del interruptor general', panel: 'L.kA', ficha: 'PROT GRAL Corriente de cortocircuito', fichaManda: true },
  marcaSave: { n: 'Marca de la protección del cargador', panel: 'L.marcaDisy', ficha: 'PROT AUT SAVE Marca', fichaManda: true },
  kASave: { n: 'Poder de corte de la protección del cargador', panel: 'L.kA', ficha: 'PROT AUT SAVE Corriente cortocircuito', fichaManda: true },
  marcaDifSave: { n: 'Marca del diferencial del cargador', panel: 'L.marcaDif', ficha: 'PROT DIF SAVE Marca', fichaManda: true },
  tierraTipo: { n: 'Tipo de puesta a tierra', panel: 'L.tierraTipo', ficha: 'Puesta a tierra Tipo', def: 'Barra Cooper' },
  tierraCond: { n: 'Conductor de la puesta a tierra', panel: 'L.tierraCond', calc: D => { const t = D.DP.f('Conductor Puesta a tierra Tipo'), c = D.DP.f('Conductor Puesta a tierra Calibre'); if (!t || !c) return null; const cc = textoDato(c); return /[x(]/i.test(cc) ? `${textoDato(t)} ${cc}${/mm/.test(cc) ? '' : 'mm²'}` : `${textoDato(t)} 2x${cc}mm² (N+T)`; }, def: 'Evaflex 2x6mm² (N+T)' }
};
/* Marca + modelo de la ficha en un solo texto (null si no hay ninguno) */
function junta(D, ...ids) { const xs = ids.map(id => D.DP.f(id)).filter(v => !vacio(v)).map(textoDato); return xs.length ? xs.join(' ') : null; }
/* Agrega la unidad si el dato es solo un número («6,9» → «6,9 kWh»; «350 – 560 V» queda igual) */
const conU = (v, u) => v === RAYA || /[a-zA-Z]/.test(v) ? v : `${v} ${u}`;
const leerPanel = (p, k) => { const c = k.slice(2); return k[0] === 'L' ? p.lamina?.[c] : k[0] === 'x' ? p.uni?.extras?.[c] : p[c]; };
/* Valor que da la ficha para un dato del unilineal (campo directo o armado con calc) */
export function fichaDe(D, k) { const c = CAMPOS_UNI[k]; const v = c.calc ? c.calc(D) : c.ficha ? D.DP.f(c.ficha) : null; return vacio(v) ? null : textoDato(v); }
function datoUni(p, D, k) {
  const c = CAMPOS_UNI[k], man = c.panel ? leerPanel(p, c.panel) : null, fv = fichaDe(D, k);
  // fichaManda: L.marcaDisy, L.kA y L.marcaDif son del tablero FV; al interruptor general y al del cargador no les pisan su propio dato
  if (!vacio(man) && !(c.fichaManda && fv != null)) return { v: textoDato(man) };
  if (fv != null) return { v: fv, ficha: true };
  if (c.def) return { v: c.def };
  return { v: RAYA, falta: { k, n: c.n, panel: c.panel, ...campoFicha(c.ficha) } };
}
/* Protección o diferencial de la ficha como texto «2x40 A Curva C» / «2x40 A 30 mA Tipo A» (pre = 'PROT GRAL', 'PROT AUT FV', 'PROT AUT SAVE', 'PROT DIF FV'…) */
function protFicha(D, pre, polos) {
  const f = id => D.DP.f(`${pre} ${id}`), cap = f('Capacidad'); if (vacio(cap)) return null;
  return `${textoDato(f('Polos') ?? polos)}x${textoDato(cap)} A Curva ${textoDato(f('Curva') ?? 'C')}`;
}
function difFicha(D, pre, polos) {
  const f = id => D.DP.f(`${pre} ${id}`), cap = f('Capacidad'); if (vacio(cap)) return null;
  const ma = f('Corriente máxima de fuga'), tipo = f('Tipo');
  return `${textoDato(f('Polos') ?? polos)}x${textoDato(cap)} A${ma != null ? ` ${textoDato(ma)} mA` : ''}${tipo != null ? ` ${textoDato(tipo)}` : ''}`;
}
/* Conductor y ductos de un tramo de CA desde la ficha (como en el plano AutoCAD: un ducto por subtramo A / B / C).
   tr = nombre del tramo en la ficha ('TG - Empalme', 'Inversor - TFV', 'TFV - TG'); dwg = el de la propiedad del DWG (calibres ya en mm²) */
const TRAMO_DWG = { 'TG - Empalme': 'Conductor a EMPALME', 'Inversor - TFV': 'Conductor a TFV', 'TFV - TG': 'Conductor a TG (o TGFV)', 'TG - SAVE': 'Conductor Tramo extra' };
const DUCTOS_DEF = [['Tub. EMT', 32], ['Tub. Metálica Flex. Reforzada Heavy Duty', 32], [null, null]];
function ductosDe(D, tr) {
  const f = id => tr ? D.DP.f(`Ducto ${tr} ${id}`) : null, hay = !vacio(f('Subtramo A (exterior)'));
  return ['A', 'B', 'C'].map((x, i) => { const t = hay ? f(`Subtramo ${x} (exterior)`) : DUCTOS_DEF[i][0], d = hay ? f(`Diámetro ${x} (exterior)`) : DUCTOS_DEF[i][1];
    return `${vacio(t) ? '-----' : textoDato(t)} Ø${vacio(d) ? RAYA : textoDato(d)}mm`; });
}
/* def = sección por defecto del tramo cuando la ficha no la trae (mm²; null = «----») */
function conductorDe(D, tr, fase, def = 8.37) {
  const pre = TRAMO_DWG[tr], tipo = tr && D.DP.f(`Conductor ${tr} Tipo`), cf = pre && D.DP.v(`${pre} Calibre fase`), cn = pre && D.DP.v(`${pre} Calibre neutro`);
  const T = vacio(tipo) ? (def ? 'RVK Reviflex Monopolar' : RAYA) : textoDato(tipo), n = fase === 'Trifásico' ? '3' : '1', d = def ? textoDato(def) : RAYA;
  return { tipo: T, fase: `${n}x${cf || d}`, neutro: `1x${cn || cf || d}`, imax: tr && D.DP.f(`Conductor ${tr} Capacidad`) };
}
/* Nombre del tramo en la ficha para el conductor y los ductos (null si la ficha no lo tiene) */
const fichaTramo = id => TRAMOS[id] ? (TRAMOS[id].ficha || TRAMOS[id].cond || null) : null;
/* Perfil de red del inversor: todos los Huawei van con EN50549-LV «modificado» (reportes de Fusion Solar: L1, LC0, MAP0, M3) */
const perfilRed = I => /huawei/i.test(I.marca) ? 'EN50549-LV' : RAYA;
/* Ductos de un tramo para los cuadros (tipo abreviado y Ø, uno por línea): «EMT / Flex. Met. HD» · «32 / 32» */
function ductosCuadro(D, tr) {
  const f = id => tr ? D.DP.f(`Ducto ${tr} ${id}`) : null, hay = !vacio(f('Subtramo A (exterior)'));
  const xs = ['A', 'B', 'C'].map((x, i) => [hay ? f(`Subtramo ${x} (exterior)`) : DUCTOS_DEF[i][0], hay ? f(`Diámetro ${x} (exterior)`) : DUCTOS_DEF[i][1]]).filter(([t]) => !vacio(t));
  const corto = t => textoDato(t).replace(/^Tub\.\s*/i, '').replace(/Met[aá]lica Flex\.?( Reforzada)?( Heavy Duty)?/i, (m, r, h) => `Flex. Met.${h ? ' HD' : ''}`);
  return { tipo: xs.map(([t]) => corto(t)).join('\n') || RAYA, diam: xs.map(([, d]) => vacio(d) ? RAYA : textoDato(d)).join('\n') || RAYA };
}
/* Largo y caída de un tramo de CA: del dibujo; sin ruta dibujada (largo 0), de la ficha; si tampoco, RAYA (no se calcula Vp con 0) */
/* La caída se calcula solo con sección y corriente conocidas (batería sin datos: «----») */
function tramoUni(D, t0) {
  const tf = fichaTramo(t0.id), fase = t0.dc ? 'Monofásico' : D.inv.fase;
  const t = { ...t0, cond: conductorDe(D, tf, fase, TRAMOS[t0.id]?.S), ductos: ductosDe(D, tf), excede: D.ca.excede?.has(t0.id) };
  const calc = t.S && t.I;
  if (t.largo > 0) return { ...t, L: fmt(t.largo, 0), V: calc ? fmt(t.dv, 2) : RAYA, P: calc ? fmt(t.dvp, 2) : RAYA };
  const b = distanciaFicha(t.id)?.replace(/ Distancia$/, ''), f = id => b ? D.DP.f(b + ' ' + id) : null, n = v => vacio(v) ? RAYA : fmt(+v, 2);
  if (!vacio(f('Distancia'))) return { ...t, L: textoDato(f('Distancia')), V: n(f('Vp-V')), P: n(f('Vp-%')) };
  return { ...t, L: RAYA, V: RAYA, P: RAYA, falta: { k: 'tramo:' + t.id, n: 'Largo del tramo ' + t.nombre, panel: 'L.largo_' + t.id, ...campoFicha(b && b + ' Distancia') } };
}
/* Capacidad (A) de la protección de un tramo: la que se dibuja en el unilineal (interruptor general hacia el empalme, el FV en el
   resto, el del cargador en su rama); sin ella, la calculada */
function protTramo(D, t) {
  if (t.dc) return t.prot;
  const po = D.inv.fase === 'Trifásico' ? '4' : '2', x = t.fuente === 'ev' ? D.X.evProt || protFicha(D, 'PROT AUT SAVE', po) : /^(tg|sg)-/.test(t.id) ? protFicha(D, 'PROT GRAL', po) : D.L.disyuntor || protFicha(D, 'PROT AUT FV', po);
  const m = /(\d+(?:[.,]\d+)?)\s*A\b/i.exec(x || ''); return m ? m[1] : t.prot;
}
/* Anota un dato que falta (una vez por dato) */
const anotar = (D, fa) => { if (fa && !D.faltan.some(x => x.k === fa.k)) D.faltan.push(fa); };
const tipFalta = fa => 'Falta: ' + fa.n + (fa.fila ? ' (ficha fila ' + fa.fila + ')' : '');

const disyDef = D => `${D.inv.fase === 'Trifásico' ? '4' : '2'}x${D.ca.prot} A Curva C`;
const difDef = D => D.inv.dif || `${D.inv.fase === 'Trifásico' ? '4' : '2'}x63 A 300 mA Tipo A`;

/* ---------- Cajetín y franja inferior (igual en las dos láminas) ----------
   La franja son recuadros independientes. Con la plantilla desbloqueada (paso Informe) cada uno se mueve, cambia de tamaño y de
   letra: o.partes = { panel: { x, y, w, h, letra, oculta } } (mm de la hoja A1, letra en %) y o.txt = { 'panel.3': { t, s } }
   (texto escrito a mano y su tamaño en %; la clave es el recuadro y el orden del texto en él). Sin cambios sale igual que siempre.
   o.cajas (si viene) recibe dónde quedó cada recuadro, para los tiradores del editor. */
export const PARTES_CAJETIN = { titulo: 'Título de la lámina', versiones: 'Versiones', logo: 'Logo', firmas: 'Firmas', panel: 'Parámetros del panel', inversor: 'Parámetros del inversor', interruptores: 'Parámetros de interruptores', laminas: 'Cuadro resumen de láminas', croquis: 'Croquis de ubicación', inscripcion: 'Inscripción', proyecto: 'Datos del proyecto' };
const T0 = T, Rc0 = Rc, Ln0 = Ln, r3 = v => Math.round(v * 1000) / 1000;
function franja(p, D, o) {
  if (typeof o === 'string') o = { n: o, total: '02', lista: [['01 DE 02', 'PLANTA DE TECHUMBRE Y DIAGRAMA UNILINEAL'], ['02 DE 02', 'CUADROS DE CARGA']], escala: o === '01' ? (D.L.escala || 'S/E') : 'NO A ESCALA' };
  const y0 = 476, h = H - M - y0, L = D.L; let s = '';
  /* F = recuadro que se está dibujando: lleva las coordenadas de siempre a donde quedó. Las líneas se estiran con el recuadro; las letras
     y los dibujos crecen parejo (sin deformarse), con el lado que menos creció */
  let F = null;
  const fx = x => F.igual ? x : r3(F.X + (x - F.x) * F.sx), fy = y => F.igual ? y : r3(F.Y + (y - F.y) * F.sy);
  const T = (x, y, t, size, q = {}) => { const k = `${F.k}.${F.n++}`, m = o.txt?.[k], z = F.e * (m?.s > 0 ? m.s / 100 : 1);
    return T0(fx(x), fy(y), m?.t ?? t, z === 1 ? size : r3(size * z), o.cajas ? { ...q, attr: `${q.attr || ''} data-cj="${k}" data-v="${esc(t)}"` } : q); };
  const Rc = (x, y, w, h, q) => F.igual ? Rc0(x, y, w, h, q) : Rc0(fx(x), fy(y), r3(w * F.sx), r3(h * F.sy), q);
  const Ln = (x1, y1, x2, y2, q) => Ln0(fx(x1), fy(y1), fx(x2), fy(y2), q);
  const dib = (cx, cy, g) => F.igual ? g : `<g transform="translate(${fx(cx)} ${fy(cy)}) scale(${r3(F.u)}) translate(${r3(-cx)} ${r3(-cy)})">${g}</g>`;   // imagen o dibujo, alrededor de su centro
  const parte = (k, x, y, w, h, hacer) => { const q = o.partes?.[k] || {}, X = q.x ?? x, Y = q.y ?? y, w1 = q.w ?? w, h1 = q.h ?? h, sx = w1 / w, sy = h1 / h, u = Math.min(sx, sy);
    if (o.cajas) o.cajas[k] = { x: X, y: Y, w: w1, h: h1, oculta: !!q.oculta };
    if (q.oculta) return;
    F = { k, n: 0, x, y, X, Y, sx, sy, u, e: u * ((q.letra > 0 ? q.letra : 100) / 100), igual: X === x && Y === y && sx === 1 && sy === 1 };
    hacer(); F = null; };
  if (o.titulo) parte('titulo', W / 2 - 300, M + 4, 600, 14, () => { s += T(W / 2, M + 14, o.titulo, 8, { a: 'middle', attr: 'letter-spacing=".6"' }); });
  // Revisiones + logo + firmas
  const revs = (L.revs || []).slice(-3);
  const cRev = [{ h: 'VERSIÓN', w: 14 }, { h: 'FECHA', w: 22 }, { h: 'DESCRIPCIÓN', w: 64 }];
  let ry = y0; const filas = [...Array(3 - revs.length).fill(['', '', '']), ...revs.map(r => [r.v, r.fecha, r.desc])].reverse();
  parte('versiones', M + 2, y0, 100, 20, () => {
  filas.reverse().forEach((f, i) => { let x = M + 2; cRev.forEach((c, j) => { s += Rc(x, ry, c.w, 5) + T(x + c.w / 2, ry + 3.5, f[j], 1.9, { a: 'middle' }); x += c.w; }); ry += 5; });
  let x = M + 2; cRev.forEach(c => { s += Rc(x, ry, c.w, 5) + T(x + c.w / 2, ry + 3.5, c.h, 1.9, { a: 'middle' }); x += c.w; }); ry += 5; });
  ry = y0 + 20; parte('logo', M + 2, ry, 100, 22, () => { s += Rc(M + 2, ry, 100, 22) + dib(M + 52, ry + 11, `<image href="assets/nikola-logo-oscuro.svg" x="${M + 20}" y="${ry + 1.5}" width="64" height="19"/>`); }); ry += 22;
  parte('firmas', M + 2, ry, 100, 25, () => {
  s += Rc(M + 2, ry, 50, 25) + Rc(M + 52, ry, 50, 25) + T(M + 4, ry + 3.4, 'JEFE DE PROYECTO', 1.8) + T(M + 54, ry + 3.4, 'INGENIERO EN TERRENO', 1.8);
  s += Ln(M + 8, ry + 17, M + 46, ry + 17) + T(M + 27, ry + 20.5, L.jefe || '', 1.9, { a: 'middle' }) + Ln(M + 58, ry + 17, M + 96, ry + 17) + T(M + 77, ry + 20.5, L.ingeniero || '', 1.9, { a: 'middle' }); });
  // Parámetros panel
  const P = D.P, pp = [['Pmáx.', `${P.wp} [Wp]`], ['Imp', `${P.imp} [A]`], ['Vmp', `${P.vmp} [V]`], ['Isc', `${P.isc} [A]`], ['Voc', `${P.voc} [V]`], ['MARCA', P.marca], ['MODELO', P.modelo]];
  const xp = M + 108; parte('panel', xp, y0, 72, 57, () => { s += Rc(xp, y0, 72, 8) + T(xp + 36, y0 + 5.3, 'PARÁMETROS PANEL FOTOVOLTAICO', 2.3, { a: 'middle' });
  pp.forEach(([a, b], i) => { const yy = y0 + 8 + i * 7; s += Rc(xp, yy, 20, 7) + Rc(xp + 20, yy, 52, 7) + T(xp + 2, yy + 4.6, a, 2) + T(xp + 22, yy + 4.6, b, 2); }); });
  // Parámetros inversor
  const I = D.inv, pi = [['RANGO DE TENSIÓN MPP', `${I.vmin} – ${I.vmax} [V]`], ['CORRIENTE MÁXIMA\nENTRADA POR MPP', I.imax ? `${I.imax} [A]` : RAYA], ['CORRIENTE\nCORTOCIRCUITO', `${I.isc} [A]`], ['POTENCIA NOMINAL', `${I.kw} [kW]`], ['MARCA', I.marca.toUpperCase()], ['MODELO', I.modelo]];
  const xi = xp + 78; parte('inversor', xi, y0, 82, 57.02, () => { s += Rc(xi, y0, 82, 8) + T(xi + 41, y0 + 5.3, 'PARÁMETROS INVERSOR', 2.3, { a: 'middle' });
  pi.forEach(([a, b], i) => { const yy = y0 + 8 + i * 8.17; s += Rc(xi, yy, 38, 8.17) + Rc(xi + 38, yy, 44, 8.17); a.split('\n').forEach((l, j, arr) => { s += T(xi + 2, yy + 4.6 + (j - (arr.length - 1) / 2) * 2.3 * Math.max(1, F.e / F.sy), l, 1.8); }); s += T(xi + 40, yy + 4.9, b, 2); }); });
  // Parámetros de los interruptores (lámina del unilineal)
  if (o.int) {
    const po = D.inv.fase === 'Trifásico' ? '4' : '2', disy = L.disyuntor || protFicha(D, 'PROT AUT FV', po) || disyDef(D), dif = L.diferencial || difFicha(D, 'PROT DIF FV', po) || difDef(D), num = (re, t, u) => { const m = re.exec(t); return m ? `${m[1]} [${u}]` : RAYA; };
    const xq = xi + 92, wq = 62, bloque = (y, t1, t2, filas) => { s += Rc(xq, y, wq, 8) + T(xq + wq / 2, y + 3.4, t1, 1.9, { a: 'middle' }) + T(xq + wq / 2, y + 6.8, t2, 1.9, { a: 'middle' });
      filas.forEach(([a, b], i) => { const yy = y + 8 + i * 6; s += Rc(xq, yy, 20, 6) + Rc(xq + 20, yy, wq - 20, 6) + T(xq + 1.5, yy + 4, a, 1.8) + T(xq + 21.5, yy + 4, b, 1.6); }); };
    parte('interruptores', xq, y0, wq, 56, () => {
    bloque(y0, 'PARÁMETROS INT.', 'TERMOMAGNÉTICO', [['Marca', D.dato('marcaDisy').v], ['Modelo', disy], ['Capacidad', num(/(\d+)\s*A\b/i, disy, 'A')]]);
    bloque(y0 + 30, 'PARÁMETROS INT.', 'DIFERENCIAL', [['Marca', D.dato('marcaDif').v], ['I máx. fuga', num(/(\d+)\s*mA/i, dif, 'mA')], ['Capacidad', num(/(\d+)\s*A\b/i, dif, 'A')]]); });
  }
  // Cuadro resumen de láminas
  const xl = xi + 92 + (o.int ? 68 : 0), yl = y0 + 30, rh = Math.min(9, (h - 46) / Math.max(1, o.lista.length));
  parte('laminas', xl, yl, 120, 14 + rh * o.lista.length, () => { s += Rc(xl, yl, 120, 8) + T(xl + 60, yl + 5.3, 'CUADRO RESUMEN DE LÁMINAS', 2.3, { a: 'middle' });
  s += Rc(xl, yl + 8, 25, 6) + Rc(xl + 25, yl + 8, 95, 6) + T(xl + 12.5, yl + 12, 'N° DE LÁMINA', 1.8, { a: 'middle' }) + T(xl + 72, yl + 12, 'DESCRIPCIÓN', 1.8, { a: 'middle' });
  o.lista.forEach(([a, b], i) => { const yy = yl + 14 + i * rh; s += Rc(xl, yy, 25, rh) + Rc(xl + 25, yy, 95, rh) + T(xl + 12.5, yy + rh / 2 + .7, a, 1.9, { a: 'middle' }) + T(xl + 30, yy + rh / 2 + .7, b, 1.9); }); });
  // Croquis ubicación + inscripción
  const xc = 585; parte('croquis', xc, y0, 70, h, () => { let g = ''; s += Rc(xc, y0, 70, h) + Rc(xc, y0, 70, 8) + T(xc + 35, y0 + 5.3, 'CROQUIS UBICACIÓN', 2.3, { a: 'middle' });
  if (L.croquis) { const id = `crq${o.n || ''}`; g += `<clipPath id="${id}"><circle cx="${xc + 35}" cy="${y0 + 52}" r="27"/></clipPath><image href="${L.croquis}" x="${xc + 8}" y="${y0 + 25}" width="54" height="54" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/><circle cx="${xc + 35}" cy="${y0 + 52}" r="27" fill="none" stroke="#555" stroke-width=".25"/>`; }
  else g += `<circle cx="${xc + 35}" cy="${y0 + 52}" r="27" fill="#EEF2F4" stroke="#999" stroke-width=".25"/>` + Ln0(xc + 10, y0 + 45, xc + 60, y0 + 60, { st: '#bbb', sw: 1.2 }) + Ln0(xc + 22, y0 + 28, xc + 44, y0 + 78, { st: '#bbb', sw: 1.2 });
  g += `<path d="M${xc + 37} ${y0 + 46}c-2.4 0-4 1.8-4 4 0 3 4 7 4 7s4-4 4-7c0-2.2-1.6-4-4-4z" fill="#E5484D"/>`;
  s += dib(xc + 35, y0 + 52, g);
  s += T(xc + 4, y0 + h - 7, `LATITUD Y LONGITUD: ${L.latlon || RAYA}`, 1.6) + T(xc + 4, y0 + h - 3.5, 'DATUM: WGS84', 1.6);
  s += dib(xc + 8, y0 + 19, `<g transform="translate(${xc + 8} ${y0 + 19})">${rosaSVG(6.5)}</g>`); });
  const xn = xc + 70; parte('inscripcion', xn, y0, 60, h, () => { s += Rc(xn, y0, 60, h) + Rc(xn, y0, 60, 8) + T(xn + 30, y0 + 5.3, 'INSCRIPCIÓN', 2.3, { a: 'middle' }) + T(xn + 3, y0 + h - 9, 'N°:', 1.9) + T(xn + 3, y0 + h - 4, 'FECHA:', 1.9); });
  // Título
  const xt = xn + 60, wt = W - M - 2 - xt; parte('proyecto', xt, y0, wt, h, () => { s += Rc(xt, y0, wt, h);
  s += T(xt + wt / 2, y0 + 8, `PROYECTO FOTOVOLTAICO ${fmt(D.kwn, D.kwn % 1 ? 1 : 0)} kW`, 3.4, { a: 'middle' }) + T(xt + wt / 2, y0 + 13.5, `${p.codigo || 'ON ---'} — ${p.cliente || ''}`, 3.2, { a: 'middle' });
  s += Ln(xt, y0 + 17, xt + wt, y0 + 17);
  const yd = y0 + 21; [`DIRECCIÓN: ${p.direccion || ''}`, `COMUNA: ${p.comuna || ''}`, `REGIÓN: ${p.region || ''}`, `PROPIETARIO: ${L.propietario || ''}`, `RUT: ${L.rutProp || ''}`].forEach((l, i) => s += T(xt + 2, yd + i * 3, l.toUpperCase(), 1.7));
  const xr = xt + wt * .55; s += Rc(xr, y0 + 17, wt * .45, 7) + T(xr + wt * .225, y0 + 21.8, `LÁMINA ${o.n} DE ${o.total}`, 2, { a: 'middle' });
  s += Rc(xr, y0 + 24, wt * .2, 6) + T(xr + wt * .1, y0 + 28, `ESCALA ${o.escala || 'S/E'}`, 1.7, { a: 'middle' }) + Rc(xr + wt * .2, y0 + 24, wt * .25, 6) + T(xr + wt * .21, y0 + 26.5, (L.fechaLamina || hoy()).toUpperCase(), 1.6) + T(xr + wt * .21, y0 + 29.3, `FORMATO ${o.formato || 'A1'}`, 1.6);
  s += T(xr + 1, y0 + 33, `PROYECTISTA: ${(L.proyectista || '').toUpperCase()}`, 1.7);
  s += Ln(xt, y0 + 37, xt + wt, y0 + 37) + T(xr + 1, y0 + 40.5, `INSTALADOR: ${(L.instalador || '').toUpperCase()}`, 1.7) + T(xr + 1, y0 + 43.5, `RUT: ${L.rutInst || ''}`, 1.7);
  s += Ln(xt + 6, y0 + h - 12, xt + wt * .45 - 6, y0 + h - 12) + T(xt + wt * .225, y0 + h - 9, 'FIRMA PROPIETARIO', 1.8, { a: 'middle' });
  s += Ln(xr + 6, y0 + h - 12, xt + wt - 6, y0 + h - 12) + T(xr + wt * .225, y0 + h - 9, 'FIRMA INSTALADOR', 1.8, { a: 'middle' }); });
  return s;
}
function rosaSVG(r) {   // mismo dibujo que el norte del plano (render.js · dibujarNorte): puntas mitad roja y mitad negra, aro fino
  const L = r, RC = L * .62, RD = L * .34, b = L * .075, ln = Math.max(.08, L * .016);
  const punta = (t, R) => { const c = Math.cos, s2 = Math.sin, tip = [c(t) * R, s2(t) * R], l = [c(t - Math.PI / 2) * b, s2(t - Math.PI / 2) * b], d = [c(t + Math.PI / 2) * b, s2(t + Math.PI / 2) * b], f = v => v.map(x => x.toFixed(3)).join(' ');
    return `<path d="M0 0L${f(tip)}L${f(l)}z" fill="#B3121A"/><path d="M0 0L${f(tip)}L${f(d)}z" fill="#151515"/>`; };
  let s = `<circle r="${L * .36}" fill="none" stroke="#111" stroke-width="${ln}"/>`;
  for (let i = 0; i < 4; i++) s += punta(i * Math.PI / 2 - Math.PI / 4, RD);
  for (let i = 0; i < 4; i++) s += punta(i * Math.PI / 2 - Math.PI / 2, RC);
  s += `<line x1="0" y1="${-RC}" x2="0" y2="${-L}" stroke="#111" stroke-width="${ln}"/>`;
  return s + `<text x="0" y="${-L - .4}" font-family="Times New Roman, Georgia, serif" font-weight="700" font-size="${L * .3}" text-anchor="middle" fill="#111">N</text>`; }

/* ---------- Unilineal (generado desde los datos) ----------
   Se edita en el paso "Unilineal" (js/unilineal.js), guardado en p.uni:
     base     · cuál de los unilineales base de Ops se usa (BASES_UNI); sin elegir = el sugerido por el inversor
     textos   · { clave: texto } reemplaza el texto generado (clic en el texto para escribirlo)
     consumo, tierra, dcSwitch · mostrar u ocultar esas partes (por defecto se muestran)
     hoja     · { tipo, vertical, w, h, esc } tamaño de la hoja (js/uni-dibujo.js)
     limites  · { rect, d: { xl, xa, xb, ya, yc, yb } } recuadro de límites: cuánto se corrió cada lado respecto del automático (mm)
     extras   · { bat, sg, ev } agrega batería, SmartGuard y circuito del cargador EV
   Cada texto lleva data-u="clave" para poder editarlo con clic en el paso Unilineal. */
export const opcUni = p => ({ textos: {}, extras: {}, ...(p.uni || {}) });

/* Unilineales base (BASES_UNI) y configuración del sistema: js/tramos.js */
export { BASES_UNI, baseSugerida, baseUni };

/* Estilo de los unilineales de Ops (ON 909 y «unilineal AC/DC nuevo»): flujo de arriba hacia abajo por un solo eje,
   sin rellenos, líneas finas y color por tipo (rojo conductores, azul barras, verde protecciones y módulos,
   magenta equipos, cian medidor, amarillo trazo-punto tableros, gris guías). Unidades: mm de la hoja del unilineal. */
const UC = { cond: '#E00000', barra: '#0000D0', prot: '#00A000', equipo: '#C800C8', med: '#009CA8', tab: '#D4B000', guia: '#808080', bat: '#FF7F00' };
/* F5 · legibilidad como AutoCAD: KT agranda todos los textos del unilineal ~35 % (FU 1,7 → 2,3; títulos 2,8 → 3,8) y
   también el espacio entre renglones; los conductores van en rojo puro con trazo LWC, algo más grueso que las guías (LW) */
const LW = .13, LWC = .2, KT = 1.35, FU = 1.7, FT = 2.8, FSERIF = "'Times New Roman',Times,serif";
const anchoT = (s, f) => Math.max(...renglones(s).map(l => l.length)) * f * .47;     // ancho aproximado de un texto (para las guías)
const codo = (x1, y1, x2, y2, c = UC.cond) => { const r = 2, sx = Math.sign(x2 - x1) || 1; return `<path d="M${x1} ${y1}H${x2 - sx * r}Q${x2} ${y1} ${x2} ${y1 + r}V${y2}" fill="none" stroke="${c}" stroke-width="${c === UC.cond ? LWC : LW}"/>`; };

/* E4 · Unilineal en dos láminas (AC y DC) solo en proyectos grandes, como el estándar «unilineal AC / DC nuevo».
   Grande = trifásico, algún MPPT con más de un string o más de 4 MPPT. p.uni.laminas: 'una' | 'dos' fuerza la elección. */
export function esGrande(p) {
  const I = inversorDe(p), porMppt = {};
  (p.strings || []).forEach(st => { porMppt[st.mppt || 1] = (porMppt[st.mppt || 1] || 0) + 1; });
  return I.fase === 'Trifásico' || Math.max(0, ...Object.values(porMppt)) > 1 || (I.mppt || 1) > 4;
}
export const unilinealEnDos = p => !p.uni?.libre && !baseUni(p).soloEV && (p.uni?.laminas === 'dos' || (p.uni?.laminas !== 'una' && esGrande(p)));

/* parte: undefined = todo en una lámina · 'ac' = empalme, tableros e inversor (lado AC) · 'dc' = inversor, strings y batería */
function unilineal(p, D, SI, x0, y0, w, h, parte) {
  if (p.uni?.libre) { const vb = vbLibre(p.uni.libre); return `<svg x="${x0}" y="${y0}" width="${w}" height="${h}" viewBox="0 0 ${vb[0]} ${vb[1]}" preserveAspectRatio="xMidYMid meet">${dibujoLibre(p.uni.libre)}</svg>`; }   // editado a mano: tal cual quedó
  const I = D.inv, ca = D.ca, L = D.L, C = UC, U = opcUni(p), B = baseUni(p), soloAC = parte === 'ac', soloDC = parte === 'dc';
  const TP = ca.T || topologia(p), X = { bat: TP.bat, sg: TP.sg, ev: TP.ev && !TP.tev && !TP.soloEV, tev: TP.tev, bc: TP.bc, gen: TP.gen && !soloDC }, conCons = U.consumo !== false || X.gen;   // configuración del sistema (js/tramos.js)
  /* o.falta = dato que falta en ese texto: en pantalla se resalta en ámbar con «Falta: …»; impreso sale solo la raya.
     Tamaño mínimo 1,45 × KT (~1,96): impreso en la página A4 «Unilineal y tablero» queda ≥ 1,2 mm */
  let pila = null;   // renglones agregados a mano (Shift + Enter): los textos que siguen en la misma columna bajan lo mismo para no montarse
  const TU = (k, x, y, def, size, o = {}) => { const mod = U.textos[k] != null, v = mod ? U.textos[k] : def, fa = !mod && o.falta, alto = Math.max(size, 1.45) * KT;
    if (fa) anotar(D, fa);
    const n = renglones(v).length - 1, sigue = pila && pila.x === x && pila.a === o.a && y > pila.y && y - pila.y < alto * 2.2, baja = sigue ? pila.baja : 0;
    pila = n || baja ? { x, a: o.a, y, baja: baja + n * alto * ALTO_RENGLON } : null; y += baja;
    const t = T(x, y, v, alto, { ...o, attr: `data-u="${esc(k)}"${mod ? ' data-mod="1"' : ''}${fa ? ` data-falta="${esc(fa.k)}"` : ''}` });
    return fa ? t.replace('</text>', `<title>${esc(tipFalta(fa))}</title></text>`) : t; };
  const dt = k => D.dato(k);
  const trm = id => { const t = ca.tramos.find(x => x.id === id); return t ? D.tramo(t) : null; };   // tramo de la configuración (null si no existe)
  const fase = B.fase || I.fase, polos = fase === 'Trifásico' ? '4' : '2';
  /* Protecciones por tablero (F3): el panel (L.disyuntor, L.diferencial) → la ficha → el cálculo de siempre */
  const pGral = protFicha(D, 'PROT GRAL', polos) || disyDef(D), pFV = L.disyuntor || protFicha(D, 'PROT AUT FV', polos) || disyDef(D), dFV = L.diferencial || difFicha(D, 'PROT DIF FV', polos) || difDef(D);
  const pSave = U.extras.evProt || protFicha(D, 'PROT AUT SAVE', polos), dSave = U.extras.evDif || difFicha(D, 'PROT DIF SAVE', polos);
  const ln = (x1, y1, x2, y2, c = C.cond, o = {}) => Ln(x1, y1, x2, y2, { st: c, sw: c === C.cond ? LWC : LW, ...o });
  const cx = x0 + w * .46, xg = !X.sg && !B.soloEV && !soloDC ? cx - 12 : cx;   // xg: eje de la acometida y del interruptor general
  let s = '', yMax = 0;   // yMax: lo más bajo dibujado fuera del eje (cargador del TEV)
  /* Si con todos los tramos el dibujo no cabe en el alto de la hoja, se achica entero (centrado arriba) y los límites del proyecto lo encierran */
  const fin = (t, yB) => { yB = Math.max(yB, yMax); const yl = Math.max(y0 + h - 1, yB + 1); const k = Math.min(1, h / (yl + 1 - y0)); D.kUni = k; t = t.replace('__LIM__', () => limites(yl, k));
    return k < .999 ? `<g transform="translate(${((x0 + w / 2) * (1 - k)).toFixed(3)} ${(y0 * (1 - k)).toFixed(3)}) scale(${k.toFixed(4)})">${t}</g>` : t; };

  /* Límites del proyecto: los automáticos (todo menos el empalme) más lo que se corrió cada lado a mano, sin salirse de la hoja.
     data-lim y data-auto (en el orden de LADOS_LIM) y data-cota (la hoja) los usa el paso Unilineal para los tiradores */
  let limAuto = null;
  const limites = (yl, k) => {
    const n2 = v => Math.round(v * 100) / 100, a = { ...limAuto, yb: yl }, UL = U.limites || {}, tx = (x0 + w / 2) * (1 - k), ty = y0 * (1 - k);
    const cota = [(x0 + .5 - tx) / k, (x0 + w - .5 - tx) / k, (.5 - ty) / k, (y0 + h - .5 - ty) / k].map(n2), v = {};
    LADOS_LIM.forEach(kk => { const e = kk[0] === 'x' ? 0 : 2; v[kk] = n2(Math.max(cota[e], Math.min(cota[e + 1], a[kk] + (+UL.d?.[kk] || 0)))); });
    if (UL.rect) { v.xa = v.xl; v.yc = v.ya; }
    v.xb = Math.max(v.xb, v.xl + 10); v.yb = Math.max(v.yb, v.ya + 10); v.xa = Math.max(v.xl, Math.min(v.xa, v.xb - 10)); v.yc = Math.max(v.ya, Math.min(v.yc, v.yb - 10));
    const l = o => LADOS_LIM.map(kk => n2(o[kk])).join(',');
    return `<path d="${pathLim(v)}" fill="none" stroke="${C.guia}" stroke-width="${LW}" data-lim="${l(v)}" data-auto="${l(a)}" data-cota="${cota.join(',')}"/>` + TU('limites', (v.yc > v.ya ? v.xa : Math.max(v.xl, Math.min(a.xa, v.xb - 45))) + 3, v.ya + 5, 'LÍMITES DEL PROYECTO', 2.4);
  };

  /* Barra de tierra de protección (azul, dos puntos) y lazo de tierra/neutro punteado por arriba y por abajo del tablero */
  const barraT = (x, y, tw, th, k) => { const bx = x + 4, by = y + Math.min(th * .32, 9), d = `fill="none" stroke="#111" stroke-width="${LW}" stroke-dasharray="2.4 1.2"`;
    const rx = x + tw - 4, pt = (cx2) => `<circle cx="${cx2}" cy="${by}" r=".35" fill="${C.barra}"/>`;
    return TU(k + '.bt1', bx - 1, by - 2.4, 'Barra tierra de', .95) + TU(k + '.bt2', bx - 1, by - 1.2, 'protección', .95) + Ln(bx - 1, by, bx + 7, by, { st: C.barra, sw: LW }) + pt(bx + 1) + pt(bx + 5) +
      TU(k + '.bs1', rx + 1, by - 2.4, 'Barra tierra de', .95, { a: 'end' }) + TU(k + '.bs2', rx + 1, by - 1.2, 'servicio', .95, { a: 'end' }) + Ln(rx - 7, by, rx + 1, by, { st: C.barra, sw: LW }) + pt(rx - 5) + pt(rx - 1) +
      `<path d="M${bx + 5} ${by}V${y + 3.5}Q${bx + 5} ${y + 2} ${bx + 6.5} ${y + 2}H${rx - 6.5}Q${rx - 5} ${y + 2} ${rx - 5} ${y + 3.5}V${by}" ${d}/><path d="M${bx + 1} ${by}V${y + th - 3.5}Q${bx + 1} ${y + th - 2} ${bx + 2.5} ${y + th - 2}H${rx - 2.5}Q${rx - 1} ${y + th - 2} ${rx - 1} ${y + th - 3.5}V${by}" ${d}/>`; };
  /* Tablero: contorno amarillo trazo-punto, título serif negrita cursiva, barra de tierra y nota de 3 líneas con guía */
  const tablero = (x, y, tw, th, k, titulo, nota = true) => {
    let t = Rc(x, y, tw, th, { st: C.tab, sw: LW }) + TU(k + '.titulo', x + tw / 2, y - 2, titulo, FT, { a: 'middle', b: true, ff: FSERIF }) + barraT(x, y, tw, th, k);
    if (nota) { const sg = nota === 'izq' ? -1 : 1, nx = sg < 0 ? x : x + tw, ny = y + th * .4, o = sg < 0 ? { it: false, a: 'end' } : { it: false };   // la del tablero general va a la izquierda, como en los planos
      // material, grado IP y medidas del tablero, de la ficha (TG … / TFV …): «Tablero metálico / Grado protección IP65 / 500mm x 400mm x 200mm»
      const sf = k === 'tg' ? 'TG' : 'TFV', mat = dt('mat' + sf), ip = dt('ip' + sf);
      const ls = [['nota1', { v: `Tablero ${mat.v === RAYA ? RAYA : mat.v.toLowerCase()}`, falta: mat.falta }], ['nota2', { v: `Grado protección ${ip.v}`, falta: ip.falta }], ['nota3', dt('dim' + sf)]].map(([kk, d]) => [kk, d.v, d.falta]), largo = Math.max(...ls.map(([kk, d]) => anchoT(U.textos[k + '.' + kk] ?? d, 1.9 * KT)));
      t += `<circle cx="${nx}" cy="${ny}" r=".6" fill="#fff" stroke="${C.guia}" stroke-width="${LW}"/>` + `<path d="M${nx + sg * .4} ${ny - .4}l${sg * 5} -5h${sg * (largo + 1)}" fill="none" stroke="${C.guia}" stroke-width="${LW}"/>`;
      t += ls.map(([kk, d, fa], i) => TU(`${k}.${kk}`, nx + sg * 6, ny - 6 + i * 2.6 * KT, d, 1.9, { ...o, falta: fa })).join(''); }
    return t;
  };
  /* Rótulo de varias líneas como en los planos (marca / polos×In / kA / curva). Si el texto ya se cambió a mano
     con la clave antigua (una sola línea), se respeta. */
  const rotulo = (x, y, k, lineas, o = {}, claves = lineas.map((_, i) => `${k}.${i + 1}`)) => { const ls = lineas.map(l => typeof l === 'object' ? l : { t: l });
    return U.textos[k] != null ? TU(k, x, y + 2, ls.map(l => l.t).join(' '), FU, o) : ls.map((l, i) => TU(claves[i], x, y + i * 2.1 * KT, l.t, FU, { ...o, falta: l.falta })).join(''); };
  // q = de qué protección de la ficha salen marca y kA: 'gral' (PROT GRAL), 'fv' (PROT AUT FV) o 'save' (cargador)
  const MK = { gral: ['marcaGral', 'kAGral'], fv: ['marcaDisy', 'kA'], save: ['marcaSave', 'kASave'], bc: ['bcMarca', 'bcKA'], gen: ['genMarca', 'genKA'] };
  const prot = (x, y, k, def, q = 'fv') => breaker(x, y) + rotulo(x + 3, y - 2.6, k, lineasProt(def, dt(MK[q][0]), dt(MK[q][1])));   // interruptor + rótulo
  const difer = (x, y, k, def, q = 'fv') => dif(x, y) + rotulo(x + 3, y + .9, k, lineasDif(def, dt(q === 'save' ? 'marcaDifSave' : 'marcaDif')));          // diferencial (y = borde superior)
  // Barra repartidora con tipo, puntos y capacidad de la ficha: «Barra repartidora de cobre bipolar 7 puntos 125A (F+N)»
  const barraTxt = () => { if (!vacio(L.barra)) return { v: L.barra }; const t = dt('barraTipo'), n = dt('barraPuntos'), c = dt('barraCap');
    return { v: `Barra repartidora de cobre ${t.v === RAYA ? RAYA : t.v.toLowerCase()} ${n.v} puntos ${c.v}A (${/tetra|tri/i.test(t.v) || polos === '4' ? '3F+N' : 'F+N'})`, falta: t.falta || n.falta || c.falta }; };
  // en dos renglones sobre la barra, a la derecha (así no se cruza con el rótulo del interruptor general)
  const barra = (y, yt) => { const b = barraTxt(), m = /^(.*?\bde cobre(?: \S+)?) (.+)$/.exec(b.v), l1 = m ? m[1] : b.v, l2 = m ? m[2] : '';
    return ln(tx + 8, y, tx + tw - 8, y, C.barra) + TU('tg.barra', tx + tw - 16, yt - (l2 ? 1.45 * KT * 1.15 : 0), l1, 1.3, { a: 'end', falta: b.falta }) + (l2 ? TU('tg.barra2', tx + tw - 16, yt, l2, 1.3, { a: 'end', falta: b.falta }) : ''); };
  const circuito = (Xc, yb, yfin, k, def, izq, num, pDef) => ln(Xc, yb, Xc, yb + 2) + (pDef ? prot(Xc, yb + 6, k + '.p', pDef, 'gral') : breaker(Xc, yb + 6)) + ln(Xc, yb + 10, Xc, yfin) +
    `<circle cx="${Xc}" cy="${yfin + 1.6}" r="1.6" fill="none" stroke="#111" stroke-width="${LW}"/>` + (num ? T(Xc, yfin + 2.25, num, 1.95, { a: 'middle', it: false, ff: FSERIF }) : TU(k, Xc + (izq ? -2.6 : 2.6), yfin + 2.2, def, FU, izq ? { a: 'end' } : {}));
  /* Circuito del cargador EV dentro del tablero general: interruptor + diferencial 30 mA Tipo A-SI y el cargador bajo el tablero */
  // solo con la casilla «Circuito del cargador EV» (no se dibuja por traer la ficha marca/modelo por defecto); protecciones de PROT AUT / DIF SAVE
  const circuitoEV = (Xc, yb, yBase) => ln(Xc, yb, Xc, yb + 2) + prot(Xc, yb + 6, 'ev.prot', pSave || `${polos}x32 A Curva C`, 'save') + ln(Xc, yb + 10, Xc, yb + 12.5) +
    difer(Xc, yb + 12.5, 'ev.dif', dSave || `${polos}x40 A 30 mA Tipo A-SI`, 'save') + ln(Xc, yb + 15.5, Xc, yBase + 4) + (trm('tg-ev') ? cond(tx - 4, yBase + 7, trm('tg-ev'), I, 'cev', TU, -1, [Xc, yBase + 2]) : '') + cargador(Xc, yBase + 4, 'ev.cg');
  /* Bomba de calor, como en los planos de Ops: interruptor propio en el tablero general y otro junto a la bomba, en su tablero.
     Va a la derecha; con tablero de electromovilidad, que ocupa ese lado, a la izquierda. yH = altura a la que sale del tablero */
  const xCons = () => cx + tw * ((X.bc && !X.tev) || X.gen ? .16 : .32);
  const bomba = (yb, yH) => { const der = !X.tev, Xc = cx + (der ? 1 : -1) * tw * .34, bw = 30, bh = 27, bc = der ? Math.min(tx + tw + 49, x0 + w - bw / 2 - 4) : Math.max(tx - 36, x0 + bw / 2 + 4), by = yH + 12, def = U.extras.bcProt || `${polos}x16 A Curva C`;
    yMax = Math.max(yMax, by + bh + 12);
    return ln(Xc, yb, Xc, yb + 2) + prot(Xc, yb + 6, 'bc.p1', def, 'bc') + ln(Xc, yb + 10, Xc, yH) + codo(Xc, yH, bc, by + 4) + Rc(bc - bw / 2, by, bw, bh, { st: C.tab, sw: LW }) + prot(bc, by + 8, 'bc.p2', def, 'bc') + ln(bc, by + 12, bc, by + 15) +
      `<circle cx="${bc}" cy="${by + 20}" r="5" fill="none" stroke="#111" stroke-width="${LW}" stroke-dasharray="3 1.2"/>` +
      [['bc.t1', 'Bomba de calor'], ['bc.t2', 'Diferencial a instalar'], ['bc.t3', 'con la bomba de calor']].map(([k, d], i) => TU(k, bc, by + bh + 3.6 + i * 2.1 * KT, d, FU, { a: 'middle' })).join(''); };
  /* Generador, como en los planos de Ops: el circuito de consumo ① sale de un conmutador; un contacto viene del tablero y el otro
     del generador, que va en su recuadro a la derecha, bajo el tablero. El interruptor del generador solo se dibuja si se escribe. */
  const hGen = U.extras.genProt ? 25 : 11.5, bajoGen = 14.5 + hGen + 4;   // alto del recuadro y espacio que ocupa bajo el tablero
  const generador = (yb, yT, yfin) => { const Xc = xCons(), yA = yb + 14, xP = Xc + 3.2, xB = Xc + 6.4, xV = Xc + 10, bc = tx + tw + 13, by = yT + 14.5, bw = 21;
    const punto = (x, y) => `<circle cx="${x}" cy="${y}" r=".4" fill="#fff" stroke="${C.prot}" stroke-width="${LW}"/>`;
    let t = ln(Xc, yb, Xc, yb + 2) + prot(Xc, yb + 6, 'tg.consumo.p', pGral, 'gral') + ln(Xc, yb + 10, Xc, yA) + Ln(xP, yA + 3.6, Xc, yA, { st: C.prot, sw: LW }) + punto(Xc, yA) + punto(xP, yA + 3.6) + punto(xB, yA) +
      ln(xP, yA + 4, xP, yfin) + `<circle cx="${xP}" cy="${yfin + 1.6}" r="1.6" fill="none" stroke="#111" stroke-width="${LW}"/>` + T(xP, yfin + 2.25, '1', 1.95, { a: 'middle', it: false, ff: FSERIF });
    t += codo(xB + .4, yA, xV, yT + 9.5) + `<path d="M${xV} ${yT + 9.5}Q${xV} ${yT + 11.5} ${xV + 2} ${yT + 11.5}" fill="none" stroke="${C.cond}" stroke-width="${LWC}"/>` + codo(xV + 2, yT + 11.5, bc, by) + Rc(bc - bw / 2, by, bw, hGen, { st: C.tab, sw: LW });
    if (U.extras.genProt) t += ln(bc, by, bc, by + 4) + prot(bc, by + 8, 'gen.p', U.extras.genProt, 'gen') + ln(bc, by + 12, bc, by + 18.5);
    return t + TU('gen.t', bc, by + hGen - (U.extras.genProt ? 2.8 : 4.8), 'Generador', 1.9, { a: 'middle' }); };
  /* Leyenda «① Consumo» a la izquierda del tablero general */
  const leyenda = (x, y, k, n, def) => Rc(x, y, 26, 7, { st: '#111', sw: LW }) + `<circle cx="${x + 3.4}" cy="${y + 3.5}" r="1.5" fill="none" stroke="#111" stroke-width="${LW}"/>` +
    T(x + 3.4, y + 4.15, n, 1.95, { a: 'middle', it: false, ff: FSERIF }) + TU(k, x + 6.2, y + 4.4, def, 2.4, { it: false, ff: FSERIF });
  const cargador = (Xc, yc, k, marca = dt('evMarca'), kw = dt('evKw'), detalle = true) => { const ev = dt('evI'), tp = dt('evTipo');
    const ls = [['.1', `Cargador Eléctrico ${fase === 'Trifásico' ? '3ø' : '1ø'}`], ['.2', marca], ...(detalle ? [['.5', tp], ['.6', { v: `Corriente máx. ${conU(ev.v, 'A')}`, falta: ev.falta }]] : []), ['.3', { v: `Potencia de Carga ${(kw.v ?? kw).replace(/\s*kW$/i, '')} kW`, falta: kw.falta }]];
    return `<g fill="none" stroke="#111" stroke-width="${LW}"><rect x="${Xc - 4}" y="${yc + 2}" width="8" height="10" rx="2"/><rect x="${Xc - 4}" y="${yc}" width="8" height="10" rx="2" fill="#fff"/><circle cx="${Xc}" cy="${yc + 3}" r="1.3"/></g>` +
      ls.map(([kk, d], i) => TU(k + kk, Xc + 6, yc + 2.5 + i * 2.15 * KT, d.v ?? d, FU, { falta: d.falta })).join('') + TU(k + '.4', Xc, yc + 15, fase, 1.4, { a: 'middle' }); };

  /* ---- Empalme (arriba a la izquierda) y límites del proyecto ---- */
  const ew = 32, eh = 34, ex = x0 + 30, ey = y0 + 3, yE = ey + 16;
  if (!B.offgrid && !soloDC) {
    s += Rc(ex, ey, ew, eh, { st: C.equipo, sw: LW }) + Ln(ex, ey + 8, ex + ew, ey + 8, { st: C.equipo, sw: LW });
    const efa = dt('empFase'), eFase = efa.falta ? fase : efa.v;   // la fase del empalme sale de la ficha (EMPALME Tipo)
    s += TU('emp.titulo', ex + ew / 2, ey + 3.4, `EMPALME ${eFase.toUpperCase()}`, 1.5, { a: 'middle', b: true, it: false, ff: FSERIF }) + TU('emp.tipo', ex + ew / 2, ey + 6.4, dt('empTipo').v, 1.4, { a: 'middle', b: true, it: false, ff: FSERIF, falta: dt('empTipo').falta });
    s += Rc(ex + 4, yE - 4, 7, 8, { st: C.med, sw: LW }) + T(ex + 7.5, yE + 1.5, 'M', 4.2, { a: 'middle', it: false, b: true, fill: C.med, ff: FSERIF });
    s += TU('emp.med1', ex + 7.5, yE + 7, 'MEDIDOR', 1.15, { a: 'middle', it: false }) + TU('emp.med2', ex + 7.5, yE + 9.2, B.soloEV ? '' : 'BIDIRECCIONAL', 1.15, { a: 'middle', it: false }) + (() => { const di = dt('distrib'), v = di.v.toUpperCase(); if (U.textos['emp.dist'] != null || di.falta) return TU('emp.dist', ex + 7.5, yE + 11.4, v, 1.15, { a: 'middle', it: false, falta: di.falta });
      const ls = []; v.split(/\s+/).forEach(p => { if (ls.length && (ls[ls.length - 1] + ' ' + p).length <= 13) ls[ls.length - 1] += ' ' + p; else ls.push(p); });
      return ls.slice(0, 3).map((l, i) => T(ex + 7.5, yE + 11.4 + i * 1.6 * KT, l, 1.15 * KT, { a: 'middle', it: false })).join(''); })();
    s += ln(ex - 10, yE, ex + 4, yE) + ln(ex + 11, yE, ex + 17, yE) + `<g transform="rotate(-90 ${ex + 21} ${yE})">${breaker(ex + 21, yE)}</g>` + ln(ex + 25, yE, ex + ew, yE);
    const kE = dt('kAEmp');
    const eP = dt('empProt'), eC = dt('empCurva'), eTri = /tri/i.test(eFase);
    s += [['emp.int1', dt('marcaEmp')], ['emp.int2', (() => { // si la ficha trae los polos («2x40») se respetan; monofásico con 2 polos queda con aviso para verificar
      const m = !eP.falta && /^\s*(\d)\s*[xX×]\s*(\d+(?:[.,]\d+)?)/.exec(eP.v); if (m && !eTri && m[1] === '2' && !D.avisos.includes(AV_EMP2)) D.avisos.push(AV_EMP2);
      return m ? `${m[1]}x${m[2]}A` : `${eTri ? '3' : '1'}x${eP.falta ? D.ca.prot : String(eP.v).replace(/\s*A$/i, '')}A`; })()], ['emp.int4', { v: `${kE.v.replace(/\s*kA$/i, '')} kA`, falta: kE.falta }], ['emp.int3', `Curva ${eC.falta ? 'B' : eC.v}`]]
      .map(([k, d], i) => TU(k, ex + 21, yE + 4.6 + i * 1.75 * KT, d.v ?? d, 1.3, { a: 'middle', falta: d.falta })).join('');
    // tarifa y N° de cliente, a la izquierda de la acometida (como en los planos)
    const tar = dt('tarifa');
    s += [['emp.tarifa', { v: `TARIFA ${tar.v}`, falta: tar.falta }], ['emp.exist', 'EXISTENTE'], ['emp.cli1', 'N° CLIENTE'], ['emp.cli2', dt('nCliente')]]
      .map(([k, d], i) => TU(k, ex - 11, yE - 2.9 + i * 1.9 * KT, d.v ?? d, 1.4, { a: 'end', falta: d.falta })).join('');
    // potencia y tensión del EMPALME (ficha), no del inversor
    if (!B.soloEV) { const eK = dt('empPot'), eV = dt('empV'); s += TU('emp.pot', ex + ew + 3, yE - 1.2, `${eK.v} kW / ${eV.v} V`, FU, { falta: eK.falta || eV.falta }); }
    // límites: todo menos el empalme (con un escalón); se dibujan al final, cuando se sabe hasta dónde llega el dibujo (fin)
    limAuto = { xa: ex + ew + 6, xb: x0 + w - 2, ya: y0 + 1, yc: ey + eh + 4, xl: x0 + 2 }; s += '__LIM__';
  } else if (!soloDC) s += TU('og.titulo', cx, ey + 4, 'SISTEMA AISLADO (OFF GRID) · SIN CONEXIÓN A LA RED', 2.4, { a: 'middle', b: true, ff: FSERIF });

  /* ---- Alturas: bloques fijos y huecos repartidos (el dibujo llena la hoja) ---- */
  const conTFV = !!TP.tfv;
  const hTG = B.soloEV ? 40 : conTFV ? (X.ev || X.gen ? 38 : 30) : 44, hTFV = 28, hInv = soloAC ? 20 : conTFV ? 40 : 44, hStr = soloAC ? 0 : conTFV ? 46 : 50, hArr = B.offgrid ? 12 : ey + eh - y0 + 2;
  const nGap = B.soloEV ? 2 : conTFV ? 3 : 2;
  const gap = Math.max(22, Math.min(40, ((D.hUni || h) - hArr - hTG - (conTFV ? hTFV : 0) - (B.soloEV ? 30 : hInv + hStr)) / nGap));
  const tw = Math.min(w * .42, 120), tx = cx - tw / 2;
  const ty = y0 + hArr + gap;
  /* Tierra de servicio y protección (estándar común): sale a la IZQUIERDA, justo sobre el tablero; punto en la acometida,
     guía segmentada hasta los símbolos y texto a su izquierda. «existente» solo con Smart Guard (allí suele serlo). */
  if (U.tierra !== false && !B.offgrid && !soloDC && X.sg) { const tx0 = cx, ty0 = yE + 7, gx = cx + 28;   // con Smart Guard (como el ON 909): a la derecha, junto a la acometida
    s += `<circle cx="${tx0}" cy="${ty0}" r=".55" fill="#111"/>` + Ln(tx0, ty0, gx + 7, ty0, { st: '#111', sw: LW, dash: '3 1.2' }) + tierraP(gx, ty0) + tierra(gx + 7, ty0);
    const lt = [['tierra.1', 'Tierra de servicio y protección'], ['tierra.2', 'existente'], ['tierra.2b', dt('tierraTipo')], ['tierra.3', dt('tierraCond')], ['tierra.4', { v: `L = ${dt('tierraL').v} m`, falta: dt('tierraL').falta }], ['tierra.5', { v: `R = ${dt('tierraR').v} Ω`, falta: dt('tierraR').falta }], ['tierra.6', L.tierraMet || 'Método de pinza ETCR 2000A+']];
    s += lt.map(([k, d], i) => TU(k, gx + 9, ty0 + 9 + i * 2.1 * KT, d.v ?? d, FU, { a: 'end', falta: d.falta })).join(''); }
  else if (U.tierra !== false && !B.offgrid && !soloDC) { const xT = xg, yT = ty - 10, yL = ty - 14, gx = Math.min(tx - 10, xT - 30);
    s += `<circle cx="${xT}" cy="${yT}" r=".55" fill="#111"/>` + `<path d="M${xT} ${yT}L${xT - 4} ${yL}H${gx - 7}" fill="none" stroke="#111" stroke-width="${LW}" stroke-dasharray="3 1.2"/>` + tierraP(gx - 7, yL) + tierra(gx, yL);
    const lt = [['tierra.1', 'Tierra de servicio y protección'], ...(X.bat ? [['tierra.2', 'existente']] : []), ['tierra.2b', dt('tierraTipo')], ['tierra.3', dt('tierraCond')], ['tierra.4', { v: `L = ${dt('tierraL').v} m`, falta: dt('tierraL').falta }], ['tierra.5', { v: `R = ${dt('tierraR').v} Ω`, falta: dt('tierraR').falta }], ['tierra.6', L.tierraMet || 'Método de pinza ETCR 2000A+']];
    s += lt.map(([k, d], i) => TU(k, gx - 11, yL - 1 + i * 2.1 * KT, d.v ?? d, FU, { a: 'end', falta: d.falta })).join(''); }
  if (!B.offgrid && !soloDC && !X.sg) { const xr = Math.min(xg - 8, Math.max(xg - 26, ex + ew + 50)), arriba = xr - 2.6 - 46 > ex + ew + 2;
    s += codo(ex + ew, yE, xg, ty) + cond(xr, arriba ? yE + 9 : ey + eh + 4, D.tramo(ca.de('emp')), I, 'c2', TU, -1, [Math.min(xg - 4, xr + 6), yE]); }
  if (!B.offgrid && !soloDC && X.sg) { const tSE = trm('sg-emp'), tTS = trm('tg-sg');
    if (tSE) s += cond(ex + ew + 4, ey + eh + 8, tSE, I, 'c2', TU, -1, [ex + ew + 6, yE]);
    if (tTS) s += cond(cx, ty - Math.max(24, gap * .72), tTS, I, 'csg', TU, -1); }

  /* ---- Solo cargador (electromovilidad, sin fotovoltaico) ---- */
  if (B.soloEV) {
    const E = B.soloEV;
    s += tablero(tx, ty, tw, hTG, 'tg', B.enFV ? 'TABLERO GENERAL y FOTOVOLTAICO (TGyFV)' : 'TABLERO GENERAL (TG)');
    s += ln(cx, ty, cx, ty + 4) + prot(cx, ty + 8, 'tg.disy', `${L.disyuntor || pGral}`, 'gral') + ln(cx, ty + 12, cx, ty + 16);
    s += barra(ty + 16, ty + 15.2);
    s += ln(cx, ty + 16, cx, ty + 18) + prot(cx, ty + 22, 'ev.prot', `${pSave || E.prot}`, 'save') + ln(cx, ty + 26, cx, ty + 31) + difer(cx, ty + 31, 'tg.dif', `${L.diferencial || dSave || '2x40 A 30 mA Tipo A'}`, 'save');
    if (U.consumo !== false) s += circuito(cx + tw * .3, ty + 16, ty + hTG + 6, 'tg.consumo', 'Consumo', false, '1') + leyenda(tx + tw + 6, ty + hTG + 3, 'tg.consumo', '1', 'Consumo');
    if (B.enFV) s += circuito(cx - tw * .3, ty + 16, ty + hTG + 6, 'tg.fv', 'Circuito FV existente', true);
    const cy = ty + hTG + gap; s += ln(cx, ty + 34, cx, cy) + TU('evc.0', cx - 2.6, ty + hTG + 8, `Conductor ${polos}x6 mm² + T`, FU, { a: 'end' }) + TU('evc.1', cx - 2.6, ty + hTG + 11, 'Tub. EMT Ø25mm', FU, { a: 'end' });
    return fin(s + cargador(cx, cy, 'ev.cg', E.marca, E.kw, false), cy + 17);
  }

  /* ---- Tablero(s): TGyFV (sin TFV) o TG + TFV separados ---- */
  let yFin, yTab = 0;                                         // yTab: borde inferior del último tablero (el rótulo del conductor va bajo él)                                                   // donde baja la línea al inversor
  if (soloDC) {                                               // lámina DC: arriba solo la llegada desde el tablero (ver lámina AC)
    yFin = y0 + 13;
    s += Rc(cx - 24, y0 + 3, 48, 10, { st: C.cond, sw: LW }) + TU('dc.hacia1', cx, y0 + 7.2, conTFV ? 'HACIA TABLERO FOTOVOLTAICO' : 'HACIA TABLERO GENERAL Y FV', FU, { a: 'middle', it: false }) + TU('dc.hacia2', cx, y0 + 10.4, '(ver unilineal AC)', 1.4, { a: 'middle' });
  } else if (!conTFV) {
    s += tablero(tx, ty, tw, hTG, 'tg', B.offgrid ? 'TABLERO GENERAL (TG)' : 'TABLERO GENERAL y FOTOVOLTAICO (TGyFV)');
    s += ln(xg, ty, xg, ty + 4) + prot(xg, ty + 8, 'tg.disy', pGral, 'gral') + ln(xg, ty + 12, xg, ty + 16);
    s += barra(ty + 16, ty + 15.2);
    s += ln(cx, ty + 16, cx, ty + 18) + prot(cx, ty + 22, 'tg.fvp', pFV) + ln(cx, ty + 26, cx, ty + 31) + difer(cx, ty + 31, 'tg.dif', dFV);
    if (conCons) s += (X.gen ? generador(ty + 16, ty + hTG, ty + hTG + 6) : circuito(xCons(), ty + 16, ty + hTG + 6, 'tg.consumo', 'Consumo', false, '1', pGral)) + leyenda(tx + tw + 6, ty + hTG + 3, 'tg.consumo', '1', 'Consumo');
    if (X.ev) s += circuitoEV(cx - tw * .32, ty + 16, ty + hTG);
    if (X.tev) s += tableroEV(ty + 16, ty);
    if (X.bc) s += bomba(ty + 16, ty + 36);
    yFin = ty + 34; yTab = ty + hTG;
  } else {
    s += tablero(tx, ty, tw, hTG, 'tg', 'TABLERO GENERAL (TG)');
    s += ln(xg, ty, xg, ty + 3) + prot(xg, ty + 7, 'tg.gral', pGral, 'gral') + ln(xg, ty + 11, xg, ty + 14);
    s += barra(ty + 14, ty + 13.2);
    s += ln(cx, ty + 14, cx, ty + 16) + prot(cx, ty + 20, 'tg.alim', pFV);
    if (conCons) s += (X.gen ? generador(ty + 14, ty + hTG, ty + hTG + 4) : circuito(xCons(), ty + 14, ty + hTG + 4, 'tg.consumo', 'Consumo', false, '1', pGral)) + leyenda(tx + tw + 6, ty + hTG + 3, 'tg.consumo', '1', 'Consumo');
    if (X.ev) s += circuitoEV(cx - tw * .32, ty + 14, ty + hTG);
    if (X.tev) s += tableroEV(ty + 14, ty);
    if (X.bc) s += bomba(ty + 14, ty + 26.5);
    const t2 = ty + hTG + Math.max(gap, 28, X.gen ? bajoGen + 4 : 0, X.gen && X.ev ? 46 : 0), tw2 = Math.min(tw * .6, 70), tTG = trm('tfv-tg');
    s += ln(cx, ty + 24, cx, t2) + (tTG ? cond(cx, ty + hTG + (X.gen && X.ev ? 18 : 3), tTG, I, 'ctg', TU, X.ev ? 1 : -1) : '');
    s += tablero(cx - tw2 / 2, t2, tw2, hTFV, 'tfv', 'TABLERO FOTOVOLTAICO (TFV)');
    s += ln(cx, t2, cx, t2 + 4) + prot(cx, t2 + 8, 'tg.disy', pFV) + ln(cx, t2 + 12, cx, t2 + 16) + difer(cx, t2 + 16, 'tg.dif', dFV);
    yFin = t2 + 19; yTab = t2 + hTFV;
  }
  if (X.sg && !B.offgrid && !soloDC) s += smartGuard(conTFV ? ty + 14 : ty + 16);
  /* Smart Guard: tablero magenta propio arriba a la derecha (como en el ON 909). GRID desde la acometida,
     BACKUP → ② consumos con respaldo, NON BACKUP → ③ consumos sin respaldo, FV ↔ barra del tablero general. */
  function smartGuard(yB) {
    const sw = 72, sh = 26, gx = cx + 40, gy = yE + 8, xs = [gx + 6, gx + 24, gx + 42, gx + 62], yb = gy + 15, yJ = gy - 5, p63 = `${polos}x63 A Curva C`;
    const carga = (x, y, n, k, def) => `<circle cx="${x}" cy="${y}" r="1.6" fill="none" stroke="#111" stroke-width="${LW}"/>` + T(x, y + .65, n, 1.95, { a: 'middle', it: false, ff: FSERIF }) + TU(k, x + 2.6, y + .6, def, FU);
    let t = Rc(gx, gy, sw, sh, { st: C.equipo, sw: LW }) + TU('sg.titulo', gx + sw + 2, gy + 4, 'Smart Guard', FT, { b: true, ff: FSERIF }) + TU('sg.modelo', gx + sw + 2, gy + 7, U.extras.sgModelo || '', FU);
    t += ln(gx + 2, yb, gx + sw - 2, yb, C.barra);
    t += TU('sg.grid', xs[0] + .8, gy + 2.3, 'GRID', 1.3) + TU('sg.bk', xs[2] + .8, gy + 2.3, 'BACKUP', 1.3) + TU('sg.fv', xs[1] - .8, gy + sh - .8, 'FV', 1.3, { a: 'end' }) + TU('sg.nbk', xs[3] - .8, gy + sh - .8, 'NON BACKUP', 1.3, { a: 'end' });
    t += ln(xs[0], gy, xs[0], gy + 4) + prot(xs[0], gy + 8, 'sg.p1', p63) + ln(xs[0], gy + 12, xs[0], yb);              // GRID
    t += ln(xs[2], gy, xs[2], gy + 4) + prot(xs[2], gy + 8, 'sg.p2', p63) + ln(xs[2], gy + 12, xs[2], yb);              // BACKUP
    t += ln(xs[1], yb, xs[1], gy + 16) + prot(xs[1], gy + 20, 'sg.p3', p63) + ln(xs[1], gy + 24, xs[1], gy + sh);       // FV
    t += ln(xs[3], yb, xs[3], gy + sh);                                                                               // NON BACKUP
    t += codo(ex + ew, yE, xs[0], gy);                                                                                 // GRID: desde el empalme
    t += `<path d="M${xs[2]} ${gy}V${yJ + 2}Q${xs[2]} ${yJ} ${xs[2] - 2} ${yJ}H${cx + 2}Q${cx} ${yJ} ${cx} ${yJ + 2}V${ty}" fill="none" stroke="${C.cond}" stroke-width="${LWC}"/>`;   // BACKUP → tablero general
    t += ln(xs[3], gy + sh, xs[3], gy + sh + 3) + carga(xs[3], gy + sh + 4.6, '3', 'sg.c3', 'Consumos sin respaldo');
    const xb = tx + tw - 8;                                                                                          // FV baja a la barra del tablero general
    t += `<path d="M${xs[1]} ${gy + sh}V${yB - 2}Q${xs[1]} ${yB} ${xs[1] - 2} ${yB}H${xb}" fill="none" stroke="${C.cond}" stroke-width="${LW}"/><circle cx="${xb}" cy="${yB}" r=".55" fill="#111"/>`;
    return t;
  }
  // Tablero de electromovilidad (a la derecha, alimentado bajando desde la barra del tablero general)
  function tableroEV(yBarra, tyy) {
    const bw = 44, bx = Math.min(x0 + w - bw - 30, tx + tw + 40), bc = bx + bw / 2, by = yBarra + 31, bh = 30, tTE = trm('tg-tev'), tEC = trm('tev-ev');
    let t = codo(tx + tw - 8, yBarra, bc, by) + (tTE ? cond(bc, yBarra + 5, tTE, I, 'ctev', TU, 1) : '');
    t += tablero(bx, by, bw, bh, 'tev', 'TABLERO ELECTROMOVILIDAD', false);
    const ny = by + bh * .4, ls = [['tev.nota1', 'Tablero plástico'], ['tev.nota2', 'Grado protección IP65'], ['tev.nota3', `${RAYA} circuitos`]], largo = Math.max(...ls.map(([kk, d]) => anchoT(U.textos[kk] ?? d, 1.9 * KT)));
    t += `<circle cx="${bx}" cy="${ny}" r=".6" fill="#fff" stroke="${C.guia}" stroke-width="${LW}"/><path d="M${bx - .4} ${ny - .4}l-5 -5h${-(largo + 1)}" fill="none" stroke="${C.guia}" stroke-width="${LW}"/>` + ls.map(([kk, d], i) => TU(kk, bx - 6, ny - 6 + i * 2.6 * KT, d, 1.9, { it: false, a: 'end' })).join('');
    const yc = by + bh + 24;
    t += ln(bc, by, bc, by + 4) + prot(bc, by + 8, 'ev.prot', pSave || '2x32 A Curva C', 'save') + ln(bc, by + 12, bc, by + 16) + difer(bc, by + 16, 'tev.dif', dSave || '2x40 A 30 mA Tipo A-SI', 'save') + ln(bc, by + 19, bc, yc);
    if (tEC) t += cond(bc, by + bh + 2, tEC, I, 'cevc', TU, 1);
    yMax = Math.max(yMax, yc + 17);
    return t + cargador(bc, yc, 'ev.cg');
  }

  /* ---- Inversor: marco magenta, símbolo en el eje, MPPT y DC SWITCH ---- */
  const nIn = Math.max(1, I.strPorMppt || 1), nM = I.mppt;
  const bajaC1 = X.ev && !conTFV && !soloDC && conCons;   // con el cargador en el TGyFV la etiqueta del inversor va a la derecha, bajo el circuito ①
  // F5: con la letra más grande el rótulo del conductor (7 renglones) necesita ~24 mm entre el tablero y el inversor
  const iy = soloDC ? y0 + 30 : Math.max(yFin + gap + (conTFV ? hTFV - 19 : hTG - 34), yTab + Math.max(bajaC1 ? (X.gen ? 44 : 36) : 27, X.gen && !conTFV ? bajoGen : 0)), iw = soloDC ? Math.min(w * (X.bat ? .6 : .86), Math.max(110, nM * nIn * 26)) : Math.min(w * .62, Math.max(96, nM * 32)), ix = cx - iw / 2, ih = soloDC ? 44 : hInv;
  s += ln(cx, yFin, cx, iy + 4) + (soloDC ? '' : cond(cx, Math.max(yFin, yTab) + (bajaC1 ? (X.gen ? 18 : 12) : 3), D.tramo(ca.de('inv')), I, 'c1', TU, X.ev || !conCons ? 1 : -1));   // al lado contrario del circuito de consumo ①
  s += Rc(ix, iy, iw, ih, { st: C.equipo, sw: LW });
  s += TU('inv.1', ix + 2.5, iy + 3.6, B.offgrid ? 'INVERSOR HÍBRIDO (OFF GRID)' : 'INVERSOR', FU) + TU('inv.2', ix + 2.5, iy + 6.6, `${I.marca} ${I.modelo}${(p.cantInv || 1) > 1 ? ` (x${p.cantInv})` : ''}`, FU) + TU('inv.3', ix + 2.5, iy + 9.6, `POT. NOMINAL ${I.kw} kW`, FU) + TU('inv.4', ix + 2.5, iy + 12.6, `Parámetros RED: ${perfilRed(I)}`, FU) + TU('inv.5', ix + 2.5, iy + 15.6, /huawei/i.test(I.marca) ? 'modificado' : '', FU);
  s += Rc(cx - 3.5, iy + 4, 7, 7, { st: C.equipo, sw: LW }) + Ln(cx - 3.5, iy + 11, cx + 3.5, iy + 4, { st: C.equipo, sw: LW }) + T(cx - 2.7, iy + 6.6, '~', 2.2, { it: false, fill: C.equipo }) + T(cx + .6, iy + 10.4, '=', 2, { it: false, fill: C.equipo });
  if (soloAC) return fin(s + TU('inv.verDC', cx + 6, iy + 9, 'Entradas DC, strings y batería: ver unilineal DC', FU), iy + ih + 2);
  const paso = (iw - 14) / nM, sx = i => ix + 10 + paso * (i + .5), yBus = iy + 16;
  s += ln(cx, iy + 11, cx, yBus) + ln(sx(0) - 4, yBus, sx(nM - 1) + 4, yBus, C.barra);
  /* Entradas: cada MPPT con su sub-barra y una entrada por string (interruptor verde en el DC SWITCH);
     las que no tienen string salen como «VACANTE», como en el unilineal DC nuevo */
  const off = Math.min(14, paso / (nIn + .5)), xIn = (i, j) => sx(i) + j * off, yIn = nIn > 1 ? iy + 26.5 : iy + 24.4;
  const sy = iy + ih + 4, fs = nM > 5 ? 1.35 : FU, dcsw = U.dcSwitch !== false;
  const lista = SI.lista.length ? SI.lista : Array.from({ length: nM }, (_, i) => ({ st: { id: 'v' + i, mppt: i + 1, num: 1 }, vacio: true, nombre: `A.${i + 1}.1` }));
  const usadas = new Set(lista.map(x => `${Math.min(nM - 1, (x.st.mppt || 1) - 1)}:${(x.st.num || 1) - 1}`));
  for (let i = 0; i < nM; i++) { s += ln(sx(i), yBus, sx(i), iy + 19, C.equipo) + Rc(sx(i) - 3, iy + 19, 6, 5.4, { st: C.equipo, sw: LW }) + T(sx(i), iy + 21.1, 'MPPT', 1.95, { a: 'middle' }) + T(sx(i), iy + 23.7, String(i + 1), 1.95, { a: 'middle' });
    if (nIn > 1) s += ln(sx(i), iy + 24.4, sx(i), yIn) + ln(sx(i) - 2, yIn, xIn(i, nIn - 1) + 2, yIn, C.barra); }
  const yDC = iy + 31;
  if (dcsw) s += Rc(sx(0) - 6, yDC, xIn(nM - 1, nIn - 1) - sx(0) + 12, 5.6, { st: C.equipo, sw: LW }) + TU('inv.dcsw', sx(0) - 7.5, yDC + 2.3, 'DC SWITCH', FU, { a: 'end' }) + T(sx(0) - 7.5, yDC + 5.2, '1', FU * KT, { a: 'end' });
  for (let i = 0; i < nM; i++) for (let j = 0; j < nIn; j++) { const x = xIn(i, j);
    s += ln(x, yIn, x, dcsw ? yDC + 1 : yIn) + (dcsw ? swDC(x, yDC + 1) : '');
    if (!usadas.has(`${i}:${j}`)) s += ln(x, dcsw ? yDC + 4.6 : yIn, x, sy - .5) + `<path d="M${x - .9} ${sy - 1.2}l1.8 -1M${x - .9} ${sy - .5}l1.8 -1" stroke="${C.cond}" stroke-width="${LW}"/>` + T(x, sy + 1.6, 'VACANTE', 1.95, { a: 'middle' }); }
  // Batería: a la derecha del inversor, desde el bus de CC, con su DC SWITCH arriba
  if (X.bat) { const bx = Math.min(ix + iw + 12, x0 + w - 40), by = iy + 22, E = U.extras;
    s += codo(sx(nM - 1) + 4, yBus, bx + 3, by) + Ln(cx + 3.5, iy + 7.5, bx + 7, iy + 7.5, { st: C.bat, sw: LW }) + Ln(bx + 7, iy + 7.5, bx + 7, by, { st: C.bat, sw: LW });
    s += Rc(bx, by, 9, 18, { st: C.equipo, sw: LW }) + Ln(bx, by + 5.6, bx + 9, by + 5.6, { st: C.equipo, sw: LW }) + swDC(bx + 3, by + 1) + TU('bat.dcsw', bx - 1.5, by + 3.4, 'DC SWITCH', 1.3, { a: 'end' });
    s += T(bx + 2.2, by + 10, '+', 2, { it: false }) + T(bx + 5.6, by + 10, '–', 2, { it: false });
    const bd = (t, k, u) => { const d = dt(k); return { v: `${t}${u ? conU(d.v, u) : d.v}`, falta: d.falta }; };
    s += [['bat.titulo', bd('Módulo DC / DC ', 'batModulo')], ['bat.modelo', bd('Baterías ', 'batModelo')], ['bat.tec', bd('Tecnología ', 'batQuim')], ['bat.cap', bd('E total = ', 'batCap', 'kWh')], ['bat.pmax', bd('P máx = ', 'batPmax', 'kW')], ['bat.peak', bd('P peak = ', 'batPeak', 'kW / s')], ['bat.vop', bd('V op = ', 'batV', 'V')]]
      .map(([k, d], i) => TU(k, bx + 11, by + 2 + i * 2.2 * KT, d.v ?? d, FU, { falta: d.falta })).join(''); }

  /* ---- Strings: rojo continuo, canalización común con un círculo en cada cruce, módulo vertical ---- */
  const xsDe = x => xIn(Math.min(nM - 1, (x.st.mppt || 1) - 1), Math.min(nIn - 1, (x.st.num || 1) - 1));
  const xs = lista.map(xsDe), xMin = Math.min(...xs), xMax = Math.max(...xs);
  s += Ln(xMin - 8, sy + 3, xMax + 8, sy + 3, { st: '#111', sw: LW }) + ductosDe(D, 'UG - Inversor').map((t, i) => TU(`str.ducto${i + 1}`, xMin - 10, sy + .4 + i * 2.2 * KT, t, fs, { a: 'end' })).join('');   // un ducto por subtramo A / B / C (ficha)
  lista.forEach(x => {
    const Xs = xsDe(x), k = `s.${x.st.id}.`, ym = sy + 15;
    s += ln(Xs, dcsw ? yDC + 4.6 : yIn, Xs, ym) + `<circle cx="${Xs}" cy="${sy + 3}" r=".6" fill="#fff" stroke="#111" stroke-width="${LW}"/>`;
    s += Rc(Xs - 1.9, ym, 3.8, 5.4, { st: C.prot, sw: LW }) + `<path d="M${Xs - 1.9} ${ym}L${Xs} ${ym + 2.7}L${Xs + 1.9} ${ym}" fill="none" stroke="${C.prot}" stroke-width="${LW}"/>`;
    if (x.vacio) { s += T(Xs - 3, ym + 8, `Str.${x.nombre}`, Math.max(fs, 1.45) * KT, { a: 'end' }); return; }
    const lf = D.DP.f('LARGO string ' + x.nombre), lg = x.largo > 0 ? fmt(x.largo, 0) : !vacio(lf) ? textoDato(lf) : RAYA;
    s += TU(k + 'largo', Xs + 1.2, sy + 9.6, `L=${lg} m`, fs, { falta: lg === RAYA && { k: 'largo:' + x.st.id, n: `Largo del string ${x.nombre}`, panel: `s.${x.st.id}.largo`, ...campoFicha('LARGO string ' + x.nombre) } }) + TU(k + 'cond', Xs + 1.2, sy + 12.6, `PV1-F 2x${x.seccion} mm²`, fs);
    s += TU(k + 'pmax', Xs + 3, ym + 2.2, `Ptotal=${fmt(x.pw / 1000, 2)} kWp`, fs) + TU(k + 'pmod', Xs + 3, ym + 5.2, `Pmód=${x.P.wp} Wp`, fs);
    s += TU(k + 'nombre', Xs - 3, ym + 8, `Str.${x.nombre}`, fs, { a: 'end' }) + TU(k + 'mods', Xs - 3, ym + 11, `${x.n} módulos`, fs, { a: 'end' });
    s += `<circle cx="${Xs + 1.9}" cy="${ym + 5.4}" r=".45" fill="#111"/>` + Ln(Xs + 1.9, ym + 5.4, Xs + 3.2, ym + 5.4, { st: '#111', sw: LW }) + Ln(Xs + 3.2, ym + 5.4, Xs + 3.2, ym + 10, { st: '#111', sw: LW }) + tierraP(Xs + 3.2, ym + 10) + TU(k + 'tp', Xs + 3.2, ym + 15.6, 'T.P.', 1.3, { a: 'middle' });
    // bloque de tierra del string: conductor y resistencia medida, separados por una raya
    const ct = U.textos[k + 'tp2'] ?? (L.tierraStrCond || 'Evaflex 1x6 mm²'), an = anchoT(ct, 1.3 * KT) + 2;
    s += TU(k + 'tp2', Xs + 3.2, ym + 18.2, ct, 1.3, { a: 'middle' }) + Ln(Xs + 3.2 - an / 2, ym + 18.8, Xs + 3.2 + an / 2, ym + 18.8, { st: '#111', sw: LW }) + TU(k + 'tpR', Xs + 3.2, ym + 21, `R = ${dt('tierraRstr').v} Ω`, 1.3, { a: 'middle', falta: dt('tierraRstr').falta });
  });
  return fin(s, sy + 38);
}
/* Líneas del rótulo de una protección a partir del texto «2x40 A Curva C» / «2x63 A 300 mA Tipo A».
   Marca y kA vienen del panel o de la ficha ({ v, falta } de D.dato); si faltan salen «----» (no se inventan datos de fabricante). */
const IN_RE = /(\d+)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*A(?![a-z])/i;
const dObj = d => d && typeof d === 'object' ? d : { v: vacio(d) ? RAYA : String(d), falta: null };
const MARCA = m => { const d = dObj(m); return { t: d.v, falta: d.falta }; };
export function lineasProt(def, marca, kA) {
  const dk = dObj(kA), ka = { t: `${dk.v.replace(/\s*kA$/i, '')} kA`, falta: dk.falta }, m = IN_RE.exec(def);
  if (!m) return [MARCA(marca), def, ka];
  const curva = /curva\s*([A-DK])(?![a-z])/i.exec(def), resto = (def.slice(0, m.index) + ' ' + def.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  return [MARCA(marca), `${m[1]}x${m[2]}A`, ka, ...(curva ? ['Curva ' + curva[1].toUpperCase()] : resto ? [resto] : [])];
}
export function lineasDif(def, marca) {
  const m = IN_RE.exec(def); if (!m) return [MARCA(marca), def];
  const ma = /(\d+)\s*mA/i.exec(def), tipo = /(tipo|clase)\s+[\w-]+/i.exec(def);
  return [MARCA(marca), `${m[1]}x${m[2]}A`, ...(ma ? [`${ma[1]}mA`] : []), ...(tipo ? [tipo[0]] : [])];
}
/* Interruptor termomagnético (vertical, centrado en x,y; el conductor llega a y−4 e y+4): un círculo en cada borne,
   arco hacia la derecha y la marca «=» como en los planos de Ops */
const breaker = (x, y, c = UC.prot) => { const a = 1.85; return `<g fill="none" stroke-width="${LW}"><path d="M${x} ${y - 4}V${y - a - .35}M${x} ${y + a + .35}V${y + 4}" stroke="${UC.cond}" stroke-width="${LWC}"/><circle cx="${x}" cy="${y - a}" r=".35" stroke="${c}"/><circle cx="${x}" cy="${y + a}" r=".35" stroke="${c}"/><path d="M${x + .3} ${y - a + .2}Q${x + 2.5} ${y} ${x + .3} ${y + a - .2}" stroke="${c}"/><path d="M${x + 1.25} ${y - .38}h.9M${x + 1.25} ${y + .38}h.9" stroke="${c}"/></g>`; };
/* Diferencial: cuadrado de 3 × 3 con diagonal y «P» / «D» (y = borde superior) */
const dif = (x, y) => `<g fill="none" stroke="#111" stroke-width="${LW}"><rect x="${x - 1.5}" y="${y}" width="3" height="3"/><path d="M${x - 1.5} ${y + 3}l3 -3"/></g>` + T(x - 1.25, y + 1.15, 'P', .95, { it: false, b: true, ff: FSERIF }) + T(x + .45, y + 2.85, 'D', .95, { it: false, b: true, ff: FSERIF });
/* Interruptor del DC SWITCH (verde): borne arriba en y, borne abajo en y + 3,6 y la cuchilla en diagonal */
const swDC = (x, y) => `<g fill="none" stroke="${UC.prot}" stroke-width="${LW}"><circle cx="${x}" cy="${y}" r=".3"/><circle cx="${x}" cy="${y + 3.6}" r=".3"/><path d="M${x} ${y + 3.3}l1.5 -2.7"/></g>`;
const tierra = (x, y) => `<path d="M${x} ${y}v2.4M${x - 2.4} ${y + 2.4}h4.8M${x - 1.6} ${y + 3.4}h3.2M${x - .8} ${y + 4.4}h1.6" stroke="#111" stroke-width="${LW}" stroke-dasharray=".6 .3"/>`;
const tierraP = (x, y) => '<g>' + `<path d="M${x} ${y}v1.4M${x - 2.6} ${y + 1.4}h5.2" stroke="#111" stroke-width="${LW}"/>` + Array.from({ length: 6 }, (_, i) => `<path d="M${x - 2.4 + i * 1} ${y + 1.4}l-.8 1.1" stroke="#111" stroke-width="${LW}"/>`).join('') + '</g>';
/* Etiqueta de un conductor: círculo sobre el cable y guía gris que subraya la primera línea; lado −1 = a la izquierda */
/* t = D.tramo(…): largo y Vp ya resueltos (dibujo → ficha → «----»), t.cond = conductor y t.ductos = 3 subtramos de la ficha.
   Claves estables para lo escrito a mano: .0 fase, .1 neutro, .2/.2b/.2c ductos, .3 distancia, .4 Vp */
function cond(x, y, t, I, k = 'c', TU = (kk, ...a) => T(...a), lado = 1, desde = null) {
  const c = t.cond || { tipo: 'RVK Reviflex Monopolar', fase: `${I.fase === 'Trifásico' ? '3' : '1'}x8,37`, neutro: '1x8,37' }, du = t.ductos || [`Tub. ${t.ducto}`];
  const L = [['0', `${c.tipo} ${c.fase} mm² (F)`], ['1', `${c.tipo} ${c.neutro} mm² (N)`], ...du.map((d, i) => [['2', '2b', '2c'][i], d]), ['3', `DISTANCIA = ${t.L ?? fmt(t.largo, 0)} m`, 1], ['4', `Vp = ${t.V ?? fmt(t.dv, 2)} V / ${t.P ?? fmt(t.dvp, 2)} %`, 1]];
  const x1 = x + lado * 2.6, largo = anchoT(L[0][1], FU * KT) + 1;
  const s = (desde ? `<circle cx="${desde[0]}" cy="${desde[1]}" r=".6" fill="#fff" stroke="${UC.guia}" stroke-width="${LW}"/>` + Ln(desde[0], desde[1], x, y, { st: UC.guia, sw: LW }) + Ln(x, y, x1 + lado * largo, y, { st: UC.guia, sw: LW })
    : `<circle cx="${x}" cy="${y}" r=".6" fill="#fff" stroke="${UC.guia}" stroke-width="${LW}"/>` + Ln(x + lado * .6, y, x1 + lado * largo, y, { st: UC.guia, sw: LW }));
  return s + L.map(([kk, l, conFalta], i) => TU(`${k}.${kk}`, x1, i ? y + .4 + i * 2.2 * KT : y - .5, l, FU, { ...(lado < 0 ? { a: 'end' } : {}), falta: conFalta ? t.falta : null })).join('');
}

/* ---------- Simbología y notas ---------- */
/* Módulo de la simbología, igual que en el dibujo: borde y achurado finos del verde de AutoCAD, verde suave de fondo
   (#D2E4D6 = el verde transparente de los paneles sobre blanco) y el círculo del número sin achurado */
const SIMBOLO_MODULO = (() => { let h = '';
  for (let c = -4.8; c <= 4.8 + 1e-9; c += 1.2) { const x0 = Math.max(-2.4, -3 - c), x1 = Math.min(2.4, 3 - c); if (x1 > x0) h += `M${x0.toFixed(2)} ${(x0 + c).toFixed(2)}L${x1.toFixed(2)} ${(x1 + c).toFixed(2)}`; }
  return `<rect x="-2.4" y="-3" width="4.8" height="6" fill="#D2E4D6" stroke="none"/><path d="${h}" fill="none" stroke="#1F7A34" stroke-width=".1"/><circle r="1.1" fill="#D2E4D6" stroke="#1F7A34" stroke-width=".12"/><rect x="-2.4" y="-3" width="4.8" height="6" fill="none" stroke="#1F7A34" stroke-width=".25"/>`; })();
function simbologia(x, y, w, h) {
  let s = Rc(x, y, w, h) + T(x + w / 2, y + 4, 'SIMBOLOGÍA', 2.2, { a: 'middle', b: true }) + Ln(x + w / 2 - 10, y + 5, x + w / 2 + 10, y + 5);
  const it = [
    [SIMBOLO_MODULO, 'MÓDULO FOTOVOLTAICO'],
    [`<rect x="-3" y="-3" width="6" height="6" fill="none" stroke="#C800C8" stroke-width=".3"/><path d="M-3 3l6-6" stroke="#C0C" stroke-width=".3"/>`, 'INVERSOR'],
    [`<path d="M-4 0h8" stroke="#22B" stroke-width=".5"/>`, 'BARRA'],
    [tierraP(0, -2), 'TIERRA DE PROTECCIÓN'],
    [tierra(0, -3), 'TIERRA DE SERVICIO'],
    [`<path d="M-4 0h8" stroke="#3D6BFF" stroke-width=".5"/>`, 'LÍNEA CORRIENTE CONTINUA'],
    [`<path d="M-4 0h8" stroke="#D9A800" stroke-width=".5"/>`, 'LÍNEA CORRIENTE ALTERNA'],
    [`<path d="M-4 0h8" stroke="#E02020" stroke-width=".5" stroke-dasharray="1.6 1"/>`, 'SUBTERRÁNEA EN CC'],
    [`<path d="M-4 0h8" stroke="#E02020" stroke-width=".5"/>`, 'SUBTERRÁNEA EN CA'],
    [`<path d="M-4 0h8" stroke="#E07B00" stroke-width=".5"/>`, 'RIEL DE MONTAJE'],
    [`<path d="M-4 -.6h8M-4 .6h8" stroke="#DD1111" stroke-width=".3"/>`, 'PERFIL DE ESTRUCTURA'],
    [`<rect x="-3" y="-3" width="6" height="6" fill="none" stroke="#009CA8" stroke-width=".3"/><text x="0" y="1.6" text-anchor="middle" font-family="'Times New Roman',Times,serif" font-size="4.4" fill="#111">M</text>`, 'MEDIDOR'],
    [`<rect x="-3" y="-3" width="6" height="6" fill="none" stroke="#C9A800" stroke-width=".3"/><rect x="1.2" y="-.7" width=".6" height="1.4" fill="#C9A800"/>`, 'TABLERO'],
    [`<g transform="scale(.55)">${breaker(0, 0)}</g>`, 'INTERRUPTOR AUTOMÁTICO'], [dif(0, -1.5), 'DIFERENCIAL']
  ];
  it.forEach(([g, n], i) => { const col = i % 2, fila = Math.floor(i / 2), X = x + 8 + col * w / 2, Y = y + 12 + fila * ((h - 14) / Math.ceil(it.length / 2)); s += `<g transform="translate(${X} ${Y})">${g}</g>` + T(X + 7, Y + .8, n, 1.7); });
  return s;
}
function notas(p, D, x, y, w) {
  const extra = [`TIPO DE MÓDULO: ${D.P.tipo.toUpperCase()}.`, `CANTIDAD TOTAL DE MÓDULOS: ${D.nMod || RAYA}.`, `CANTIDAD TOTAL DE STRINGS: ${D.nStr || RAYA}.`, `POTENCIA DE CADA MÓDULO: ${D.P.wp} Wp.`, `POTENCIA PEAK DE LA PLANTA: ${D.kwp ? fmt(D.kwp, 2) : RAYA} kWp.`, `POTENCIA NOMINAL DE LA PLANTA: ${fmt(D.kwn, D.kwn % 1 ? 1 : 0)} kW.`];
  const lista = [...(D.L.notas || []), ...extra]; let s = T(x, y, 'NOTAS:', 2.4), yy = y + 5;
  const maxC = Math.floor(w / 1.12);
  lista.forEach((n, i) => { const pal = n.split(' '), lineas = []; let l = ''; pal.forEach(pp => { if ((l + ' ' + pp).length > maxC) { lineas.push(l); l = pp; } else l = l ? l + ' ' + pp : pp; }); lineas.push(l);
    s += T(x, yy, `${i + 1}.`, 1.9); lineas.forEach((ln, j) => { s += T(x + 5, yy + j * 2.6, ln, 1.9); }); yy += lineas.length * 2.6 + .9; });
  return s;
}

/* ---------- Imagen de la planta (render en modo plot) ---------- */
/* Ventana automática de la planta (px de la foto): ajustada a lo dibujado, con la proporción del recuadro */
export function ventanaPlanta(p, vw, vh) {
  const pts = [];
  p.roofs.forEach(r => pts.push(...r.poly)); p.equipos.forEach(e => pts.push([e.x, e.y])); p.rutas.forEach(r => pts.push(...r.pts)); (p.figuras || []).forEach(f => pts.push(...f.pts)); if (p.norte) pts.push([p.norte.x, p.norte.y]); pts.push(...extensionMuro(p));
  let x0 = 0, y0 = 0, x1 = p.w || 1000, y1 = p.h || 750;
  if (pts.length > 1) { x0 = Math.min(...pts.map(q => q[0])); x1 = Math.max(...pts.map(q => q[0])); y0 = Math.min(...pts.map(q => q[1])); y1 = Math.max(...pts.map(q => q[1])); const m = Math.max(x1 - x0, y1 - y0) * .12; x0 -= m; x1 += m; y0 -= m; y1 += m; }
  // misma proporción que el viewport de la lámina
  const asp = vw / vh; let bw = x1 - x0, bh = y1 - y0; if (bw / bh > asp) { const nh = bw / asp; y0 -= (nh - bh) / 2; bh = nh; } else { const nw = bh * asp; x0 -= (nw - bw) / 2; bw = nw; }
  return { x0, y0, bw };
}
/* ventana = { x0, y0, bw } propia (encuadrada con el mouse en el informe); sin ella, la automática */
async function imagenPlanta(p, R, SI, vw, vh, ventana, { letra, textos } = {}) {
  await Promise.all(imagenesHoja(p).map(cargarImg));
  const V = ventana && ventana.bw > 0 ? ventana : ventanaPlanta(p, vw, vh);
  const im = vistaNitida(p, V, vw, vh, Math.min(6000, Math.round(vw * 12)), { R, SI, fotoAlpha: .75, textoBlanco: textos !== 'negro', letra });
  const s = escala(p), mmPorMmHoja = s ? V.bw * s / vw : null;   // escala real del viewport
  return { url: im.foto, capa: im.capa, escalaReal: mmPorMmHoja };
}

/* ---------- Lámina 01 y 02 ---------- */
/* Solo el diagrama unilineal, como SVG independiente (bloque "Unilineal" del informe) */
/* parte: 'ac' | 'dc' para el unilineal en dos láminas (ver unilinealEnDos). La hoja DC es más chica
   (260 × 182, misma proporción) para que el inversor y los strings se vean más grandes. */
/* recuadro = [ancho, alto] en mm: el unilineal completo se arma con la forma de su recuadro y llena todo (como en la Lámina 01 de siempre) */
export function unilinealSVG(p, R, SI, parte, recuadro) {
  const ku = recuadro && !parte && !p.uni?.libre ? Math.max(.4, Math.min(4, 1.45 * Math.min(recuadro[0] / 380, recuadro[1] / 456))) : 0;
  const D = datos(p, R, SI), dc = parte === 'dc' && !p.uni?.libre; let [w, h] = p.uni?.libre ? vbLibre(p.uni.libre) : ku ? [recuadro[0] / ku, recuadro[1] / ku] : vbHoja(p, dc ? VB_DC : VB_UNI);
  const y0 = dc ? 24 : 4, armar = () => unilineal(p, D, SI, 0, y0, w, h - y0, dc ? 'dc' : parte === 'ac' ? 'ac' : undefined);
  let dib = p.uni?.libre ? unilineal(p, D, SI, 0, 0, w, h) : armar();
  // Si no cabe a lo alto, en vez de achicar el dibujo (fin) se agranda la hoja en la misma proporción: se ve igual y cada parte queda suelta para editarla
  if (!ku && !p.uni?.libre && D.kUni < .999) { D.hUni = h - y0; const f = ((h - y0) / D.kUni + y0 + .01) / h; w *= f; h *= f; dib = armar(); }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%"><rect width="${w}" height="${h}" fill="#fff"/>${dib}</svg>`;
}
export const VB_DC = [260, 182];
const AV_EMP2 = 'Empalme monofásico con protección de 2 polos: verificar';
/* Datos que faltan en el unilineal (los que salen «----»), para la lista «Campos por completar» del panel; .avisos = datos raros a verificar */
export function faltantesUni(p, R, SI) {
  const D = datos(p, R, SI);
  if (p.uni?.libre) return [];
  if (unilinealEnDos(p)) { unilineal(p, D, SI, 0, 4, VB_UNI[0], VB_UNI[1] - 4, 'ac'); unilineal(p, D, SI, 0, 24, VB_DC[0], VB_DC[1] - 24, 'dc'); }
  else unilineal(p, D, SI, 0, 4, VB_UNI[0], VB_UNI[1] - 4);
  // canalizaciones CA sin tramo (no se pudo deducir de los equipos que toca): su largo no llega a ninguna tabla
  const sinTramo = (p.rutas || []).filter(r => (r.k === 'ca' || r.k === 'sub') && !r.tramo).length;
  D.faltan.avisos = D.avisos;
  if (sinTramo) D.faltan.push({ k: 'rutas-sin-tramo', n: `Tramo de ${sinTramo} ${sinTramo === 1 ? 'canalización CA' : 'canalizaciones CA'} (paso Equipos)` });
  return D.faltan;
}
/* Recuadros de la Lámina 01 (mm de la hoja A1): el del unilineal y el de la planta. Se pueden mover y
   cambiar de tamaño desde el bloque (b.cajas = { uni, planta }); sin eso van en su lugar de siempre. */
export const HOJA_A1 = [W, H];
export const cajasL01 = (c = {}) => ({
  uni: { x: M + 4, y: M + 4, w: 400 - M - 10, h: 456, titulo: 'LÍMITES DEL PROYECTO', ...(c.uni || {}) },
  planta: { x: 400, y: M + 2, w: W - M - 2 - 400, h: 340, ...(c.planta || {}) },
});
export async function lamina01(p, R, SI, cajas, letras = {}) {
  const C = cajasL01(cajas), U = C.uni, P = C.planta;
  const D = datos(p, R, SI), vx = P.x, vy = P.y, vw = P.w, vh = P.h;
  const img = await imagenPlanta(p, R, SI, vw, vh, P.ventana, letras);
  let s = marco();
  // el unilineal se agranda o achica con su recuadro (1,45 es la escala en el recuadro de siempre)
  const ku = Math.max(.4, Math.min(4, 1.45 * Math.min(U.w / 380, U.h / 456))), uw = U.w, uh = U.h;
  s += Rc(U.x, U.y, uw, uh, { st: '#666', sw: .2 }) + (U.titulo ? T(U.x + 3, U.y + 5, U.titulo, 1.8) : '');
  s += `<g transform="translate(${U.x} ${U.y}) scale(${ku})">${unilineal(p, D, SI, 0, 4, uw / ku, uh / ku - 4)}</g>`;
  s += `<image href="${img.url}" x="${vx}" y="${vy}" width="${vw}" height="${vh}" preserveAspectRatio="none"/>` + (img.capa ? `<image href="${img.capa}" x="${vx}" y="${vy}" width="${vw}" height="${vh}" preserveAspectRatio="none"/>` : '') + Rc(vx, vy, vw, vh, { sw: .35 });
  if (img.escalaReal) { const e = Math.round(img.escalaReal / 10) * 10; s += T(vx + 3, vy + vh - 3, `PLANTA DE TECHUMBRE · ESCALA APROX. 1:${e}`, 2.2, { fill: '#111' }); }
  s += simbologia(vx, vy + vh + 6, 160, 62);
  s += notas(p, D, vx + 172, vy + vh + 12, W - M - 4 - (vx + 172));
  s += franja(p, D, '01');
  return svgHoja(s);
}
/* Cuadros de carga: t1 = generación CC (strings), t2 = generación CA (inversor), t3 = caída de tensión del alimentador.
   solo = cada tabla desde 0,0 (para los bloques «Cuadro» del informe). */
function cuadros(D, SI, solo = false) {
  const I = D.inv;
  // sin largo (no hay ruta dibujada ni dato en la ficha) no se calcula ΔV: «----»
  const n0 = v => v > 0 ? fmt(v, 0) : RAYA, sl = x => x.largo > 0 ? [fmt(x.largo, 0), fmt(x.dv, 2), fmt(x.dvp, 2)] : [RAYA, RAYA, RAYA];
  const num = t => +String(t).replace(',', '.'), suma = (xs, k, d) => xs.every(t => t[k] !== RAYA) ? fmt(xs.reduce((a, t) => a + num(t[k]), 0), d) : RAYA;
  // I máx. de transporte de cada conductor: de la ficha (Conductor … Capacidad); sin ficha, «----» (ya no 48 / 59 fijos)
  const im = v => vacio(v) ? RAYA : textoDato(v), imCC = im(D.DP.f('Conductor UG - Inversor Capacidad')), sec = c => `${c.fase} (F)\n${c.neutro} (N)`;
  const dCC = ductosCuadro(D, 'UG - Inversor'), dCA = ductosCuadro(D, fichaTramo(D.ca.de('inv').id));   // ductos de la ficha (o los de siempre)
  const filasCC = SI.lista.map(x => ['A', x.nombre, x.P.tipo, x.P.wp, x.P.imp, x.P.voc, x.P.vmp, x.P.isc, '-', x.n, fmt(x.voc, 2), fmt(x.P.imp, 2), fmt(x.pw, 0), '-', '-', `${I.vmin} - ${I.vmax}`, I.isc, x.st.mppt, fmt(x.pw, 0), dCC.tipo, dCC.diam, 'PV1-F', x.seccion, imCC, ...sl(x)]);
  while (filasCC.length < 4) filasCC.push(['', `A.${filasCC.length + 1}.1`, 'Libre', ...Array(24).fill('-')]);
  filasCC.push(['TOTAL', SI.lista.filter(x => x.n).length || RAYA, '-', '-', '-', '-', '-', '-', '-', D.nMod || RAYA, '-', '-', n0(SI.pw), '-', '-', '-', '-', '-', '-', '-', '-', '-', '-', '-', '-', ...(SI.lista.some(x => x.largo > 0) ? [fmt(Math.max(0, ...SI.lista.map(x => x.dv)), 2), fmt(Math.max(0, ...SI.lista.map(x => x.dvp)), 2)] : [RAYA, RAYA])]);
  const cc = [['UG\nN°', 12], ['N°\nString', 14], ['Tipo\nmódulo', 36], ['Pot. máx.\n[W]', 15], ['I oper.\n[A]', 15], ['Voc\n[V]', 15], ['V oper.\n[V]', 15], ['Icc\n[A]', 15], ['I máx.\ninversa', 15], ['Cant.\nmódulos', 15], ['Voc string\n[V]', 17], ['I máx.\n[A]', 15], ['P máx.\n[W]', 16], ['Fusible\n[A]', 14], ['Diodo\nbloqueo', 14], ['Tensión\nMPPT [V]', 18], ['Icc entrada\n[A]', 17], ['N° Tracker\n(MPPT)', 17], ['P entrada\n[W]', 16], ['Ducto\ntipo', 17], ['Ducto\nØ [mm]', 14], ['Aislación', 15], ['Sección\n[mm²]', 14], ['I máx.\n[A]', 13], ['Largo\n[m]', 13], ['ΔV\n[V]', 13], ['ΔV\n[%]', 13]].map(([h, w]) => ({ h, w }));
  const t1 = tabla(0, 0, 'CUADRO DE UNIDAD DE GENERACIÓN FOTOVOLTAICA / STRING - CC', cc, filasCC, { cab: 9, fila: 9, fs: 1.75, tit: 4 });
  const ca = D.ca, TT = ca.tramos.map(t => D.tramo(t)), T0 = TT[0];
  const filasCA = SI.lista.map((x, i) => ['A', x.nombre, fmt(x.pw, 0), i ? '' : I.vac, i ? '' : (/huawei/i.test(I.marca) ? 'EN50549-LV modificado' : RAYA), i ? '' : `${I.marca}\n${I.modelo}`, i ? '' : (D.L.disyuntor || protFicha(D, 'PROT AUT FV', I.fase === 'Trifásico' ? '4' : '2') || disyDef(D)), i ? '' : (D.L.diferencial || difFicha(D, 'PROT DIF FV', I.fase === 'Trifásico' ? '4' : '2') || difDef(D)), i ? '' : dCA.tipo, i ? '' : dCA.diam, i ? '' : T0.cond.tipo.replace(/\s*Monopolar$/i, ''), i ? '' : sec(T0.cond), i ? '' : im(T0.cond.imax), i ? '' : T0.L, i ? '' : T0.V, i ? '' : T0.P]);
  filasCA.push(['TOTAL', SI.lista.filter(x => x.n).length || RAYA, n0(SI.pw), I.vac, '-', '-', '-', '-', '-', '-', '-', '-', '-', T0.L, T0.V, T0.P]);
  const cca = [['UG\nN°', 14], ['N°\nString', 16], ['Potencia\nmáx. [W]', 20], ['Tensión\nalterna [V]', 20], ['Perfil de red', 60], ['Modelo y marca', 40], ['Disyuntor', 32], ['Diferencial', 36], ['Ducto tipo', 22], ['Ducto Ø\n[mm]', 16], ['Aislación', 26], ['Sección\n[mm²]', 26], ['I máx.\n[A]', 16], ['Largo\n[m]', 16], ['ΔV\n[V]', 16], ['ΔV\n[%]', 16]].map(([h, w]) => ({ h, w }));
  const t2 = tabla(solo ? 0 : (t1.w - 388) / 2, solo ? 0 : 12 + t1.h, 'CUADRO DE UNIDAD DE GENERACIÓN FOTOVOLTAICA / INVERSOR - CA', cca, filasCA, { cab: 9, fila: 9, fs: 1.8, tit: 4 });
  const peor = SI.lista.filter(x => x.largo > 0).reduce((m, x) => x.dv > (m ? m.dv : -1) ? x : m, null);
  const fCaida = [
    ['UG - Inversor A', '-', peor ? fmt(peor.vmp, 2) : '-', '-', 'PV1-F', peor ? `2x${peor.seccion} (P) 2x${peor.seccion} (N)` : '-', imCC, peor ? fmt(peor.largo, 0) : RAYA, dCC.tipo.replace(/\n/g, ' / '), dCC.diam.replace(/\n/g, ' / '), peor ? fmt(peor.dv, 2) : RAYA, peor ? fmt(peor.dvp, 2) : RAYA],
    // un renglón por cada tramo de la configuración (js/tramos.js); la caída sobre el máximo sale en rojo en pantalla
    ...TT.map(t => { const ex = v => t.excede ? { v, excede: true } : v, u = t.tension ? fmt(t.tension, 0) : RAYA;
      return [t.nombre, protTramo(D, t) ?? '-', t.dc ? u : '-', t.dc ? '-' : u, t.cond.tipo, t.dc && !t.S ? RAYA : sec(t.cond).replace('\n', ' '), im(t.cond.imax), t.L, ...(d => [d.tipo.replace(/\n/g, ' / '), d.diam.replace(/\n/g, ' / ')])(ductosCuadro(D, fichaTramo(t.id))), ex(t.V), ex(t.P)]; }),
    // TOTAL: la cadena del inversor al empalme más el peor string (la rama del cargador se revisa aparte)
    (TI => { const ex = v => TI.some(t => t.excede) ? { v, excede: true } : v, P = peor && TI.every(t => t.P !== RAYA) ? fmt(TI.reduce((a, t) => a + num(t.P), 0) + peor.dvp, 2) : RAYA;
      return ['TOTAL', '-', peor ? fmt(peor.vmp, 2) : '-', I.vac, '-', '-', '-', suma(TI, 'L', 0), '-', '-', ex(suma(TI, 'V', 2)), ex(P)]; })(TT.filter(t => t.fuente === 'inv')),
    ['MÁXIMO POR NORMATIVA', '-', '-', '-', '-', '-', '-', '-', '-', '-', fmt(I.vac * CAIDA_MAX / 100, 1), CAIDA_MAX]
  ];
  const cc3 = [['Tramos del alimentador', 46], ['Capacidad de\nprotección [A]', 26], ['Tensión UG\nen CC [V]', 24], ['Tensión UG\nen CA [V]', 24], ['Tipo de aislación', 36], ['Sección [mm²]', 40], ['I máx. de\ntransporte [A]', 26], ['Largo\n[m]', 16], ['Canalización', 36], ['Ø [mm]', 14], ['ΔV [V]', 16], ['ΔV [%]', 16]].map(([h, w]) => ({ h, w }));
  const t3 = tabla(solo ? 0 : (t1.w - 336) / 2, solo ? 0 : 24 + t1.h + t2.h, 'CUADRO DE CAÍDA DE TENSIÓN DEL ALIMENTADOR UG EN CA', cc3, fCaida, { cab: 9, fila: 8, fs: 1.8, tit: 4 });
  return { t1, t2, t3 };
}
export async function lamina02(p, R, SI) {
  const D = datos(p, R, SI); let s = marco();
  const { t1, t2, t3 } = cuadros(D, SI), tb = t1.svg + t2.svg + t3.svg;
  const kt = Math.min((W - 2 * M - 30) / t1.w, (440 - 20) / (24 + t1.h + t2.h + t3.h));
  s += `<g transform="translate(${(W - t1.w * kt) / 2} ${M + 14}) scale(${kt})">${tb}</g>`;
  const yN = M + 14 + (24 + t1.h + t2.h + t3.h) * kt + 10;
  if (yN < 440) s += notas(p, D, M + 20, yN, 420);
  s += franja(p, D, '02');
  return svgHoja(s);
}
const marco = () => `<rect width="${W}" height="${H}" fill="#fff"/>` + Rc(M, M, W - 2 * M, H - 2 * M, { sw: .5 });
const svgHoja = s => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="hoja">${s}</svg>`;

/* ---------- Piezas de lámina para los bloques del informe (unidades: mm de una hoja A1) ---------- */
const svgPieza = (vb, s, ajuste = 'xMidYMid meet') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="100%" height="100%" preserveAspectRatio="${ajuste}">${s}</svg>`;
/* Marco, título y cajetín de una lámina. o = { titulo, n, total, lista: [[n°, descripción]], int, escala, formato } */
export function cajetinSVG(p, R, SI, o) {
  const D = datos(p, R, SI);
  return svgPieza(`0 0 ${W} ${H}`, Rc(M, M, W - 2 * M, H - 2 * M, { sw: .5 }) + franja(p, D, o), 'none');
}
/* z = tamaño de la letra (1 = la de siempre): se dibuja en una hoja z veces más chica y se agranda hasta llenar el bloque */
export const simbologiaSVG = (w, h, z = 1) => { w /= z; h /= z; return svgPieza(`0 0 ${w} ${h}`, simbologia(.2, .2, w - .4, h - .4)); };
export function notasSVG(p, R, SI, w, h, z = 1) { const D = datos(p, R, SI); w /= z; h /= z; return svgPieza(`0 0 ${w} ${h}`, notas(p, D, 1, 4, w - 2), 'xMinYMin meet'); }
export function cuadroSVG(p, R, SI, k = 'cc') {
  const t = cuadros(datos(p, R, SI), SI, true)[{ cc: 't1', ca: 't2', caida: 't3' }[k] || 't1'];
  return svgPieza(`-.5 -.5 ${t.w + 1} ${t.h + 1}`, t.svg, 'xMidYMin meet');
}

/* Croquis de ubicación desde las coordenadas (latitud ; longitud): mapa de OpenStreetMap con el punto
   del proyecto, como imagen guardada en el proyecto (después no necesita internet). */
export async function generarCroquis(latlon, z = 16) {
  const t = String(latlon || '').trim(), partes = t.includes(';') ? t.split(';') : t.split(/,\s+|\s+/);
  const [lat, lon] = partes.map(x => parseFloat(String(x).trim().replace(',', '.')));
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Error('Las coordenadas no se entienden. Escríbelas como «-33,41 ; -70,57».');
  const n = 2 ** z, px = (lon + 180) / 360 * n * 256, r = lat * Math.PI / 180, py = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n * 256;
  const S = 600, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#eee'; g.fillRect(0, 0, S, S);
  const x0 = px - S / 2, y0 = py - S / 2, tiles = [];
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + S) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + S) / 256); ty++) tiles.push([tx, ty]);
  const carga = ([tx, ty]) => new Promise((ok, mal) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { g.drawImage(im, tx * 256 - x0, ty * 256 - y0); ok(); }; im.onerror = () => mal(new Error('No se pudo descargar el mapa (¿hay internet?)')); im.src = `https://tile.openstreetmap.org/${z}/${((tx % n) + n) % n}/${ty}.png`; });
  await Promise.all(tiles.map(carga));
  g.fillStyle = '#E5484D'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(S / 2, S / 2, 11, 0, 7); g.fill(); g.stroke();
  g.font = '15px Arial'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(S - 150, S - 22, 150, 22); g.fillStyle = '#333'; g.fillText('© OpenStreetMap', S - 140, S - 6);
  return c.toDataURL('image/jpeg', .85);
}

/* ---------- Vista y panel del paso Lámina ---------- */
export async function vistaLamina(el, p, R, SI) {
  cur = { ...cur, p, R, SI };
  el.innerHTML = `<div class="lam-bar"><div class="seg"><button data-act="lam-hoja" data-k="1" aria-pressed="${cur.hoja === 1}">Lámina 01 · Planta y unilineal</button><button data-act="lam-hoja" data-k="2" aria-pressed="${cur.hoja === 2}">Lámina 02 · Cuadros de carga</button></div>
    <div class="lam-z"><button data-act="lam-z" data-k="-1">−</button><span>${Math.round(cur.zoom * 100)} %</span><button data-act="lam-z" data-k="1">+</button></div></div>
    <div class="lam-scroll"><div class="lam-papel" style="width:${cur.zoom * 100}%">Generando lámina…</div></div>`;
  const svg = cur.hoja === 1 ? await lamina01(p, R, SI) : await lamina02(p, R, SI);
  const pap = el.querySelector('.lam-papel'); if (pap) pap.innerHTML = svg;
}
/* Avisos del diseño para las láminas (también los muestra el menú Exportar del paso Informe) */
export function avisosLamina(p, R, SI) {
  const av = [];
  if (!escala(p)) av.push('Falta la escala (paso 1).'); if (!R.n) av.push('No hay paneles (paso 4).');
  if (SI.sinString) av.push(`${SI.sinString} paneles sin string (paso 5).`); SI.lista.filter(x => !x.ok).forEach(x => av.push(`String ${x.idx + 1}: ${x.av.join('; ')}`));
  if (!p.equipos.some(e => e.k === 'inv') && !hayEnMuro(p, 'inv')) av.push('No se ubicó el inversor (paso 6).');
  return av;
}
/* Proyecto con el que trabajan lam-dxf, lam-svg y lam-pdf cuando se exporta sin haber pintado este panel */
export function usarProyectoLamina(p, R, SI) { cur = { ...cur, p, R, SI }; }
/* cb.informe: dentro del paso Informe (pestaña «Datos lámina»): resumen arriba sin los botones de exportar (están en
   Exportar ▾) y secciones con data-isec, abiertas según cb.abierta(clave, porDefecto) */
export function panelLamina(p, R, SI, cb = {}) {
  cur = { ...cur, p, R, SI, cambio: cb.cambio || cur.cambio, rerender: cb.rerender || cur.rerender, repintar: cb.repintar || null }; const L = p.lamina, D = datos(p, R, SI);
  /* Lo que está en Campos Autocad se muestra y se cambia allá. Los datos del cliente e instalador que la ficha no trae se escriben aquí */
  const FP = p.ficha ? fichaDelPanel(p, R, SI) : {}, CE = celdasPanel(p);
  const fijo = (k, l, siempre) => CE[k] && (siempre || FP[k] != null) ? datoFijo({ k, l, ficha: FP[k], celda: CE[k], mano: leerPanel(p, k) }) : null;
  const f = (k, l, ph = '', siempre = false) => fijo('L.' + k, l, siempre) ?? `<label class="f"><span>${l}</span><input class="in" data-lam="${k}" value="${esc(L[k] ?? '')}" placeholder="${esc(ph)}"></label>`;
  const fp = (k, l, ph = '') => fijo('p.' + k, l) ?? `<label class="f"><span>${l}</span><input class="in" data-pro="${k}" value="${esc(p[k] ?? '')}" placeholder="${esc(ph)}"></label>`;
  const av = avisosLamina(p, R, SI);
  const sec = (k, t, def) => `<details class="pp"${cb.informe ? ` data-isec="${k}"` : ''}${(cb.abierta ? cb.abierta(k, def) : def) ? ' open' : ''}><summary>${t}</summary><div class="pp-b">`;
  const resumen = `<div class="kpis"><div><b>${D.nMod}</b><span>módulos</span></div><div><b>${fmt(D.kwp, 2)}</b><span>kWp</span></div><div><b>${fmt(D.kwn, 0)}</b><span>kW nom.</span></div></div>
    ${av.length ? `<div class="aviso warn">${ic('alert', 16)}<span>${av.map(esc).join('<br>')}</span></div>` : `<div class="aviso ok">${ic('check', 16)}<span>Diseño completo y sin observaciones.</span></div>`}`;
  return `${cb.informe ? `<div class="pp-b in-lam-res">${resumen}</div>` : `${sec('lamina', 'Lámina', false)}
    ${resumen}
    <button class="btn pri" data-act="lam-pdf">${ic('print')} Imprimir / guardar PDF (A1)</button>
    <button class="btn" data-act="lam-dxf">${ic('download')} Exportar DXF para AutoCAD</button>
    <button class="btn" data-act="lam-svg">${ic('download')} Descargar lámina (SVG)</button>
  </div></details>`}
  ${sec('proyecto', 'Proyecto', true)}
    ${fp('codigo', 'Código', 'ON 921')}${fp('cliente', 'Cliente', 'Nombre del cliente')}${fp('direccion', 'Dirección')}${fp('comuna', 'Comuna')}${fp('region', 'Región')}${fp('distrib', 'Distribuidora', 'ENEL, CGE…')}
    ${f('propietario', 'Propietario')}${f('rutProp', 'RUT propietario')}${f('latlon', 'Latitud y longitud', '-35.82 ; -71.57')}
    <div class="f"><span>Croquis de ubicación</span><div class="row wrap"><button class="btn sm" data-act="lam-croquis">${L.croquis ? 'Volver a generar' : 'Generar con las coordenadas'}</button><label class="btn sm">Subir imagen<input type="file" accept="image/*" data-lam-croquis hidden></label>${L.croquis ? '<button class="btn sm" data-act="lam-croquis-del">Quitar</button>' : ''}</div>
      ${L.croquis ? `<img src="${L.croquis}" alt="" style="width:110px;height:110px;object-fit:cover;border-radius:50%;margin-top:6px">` : ''}<p class="mut">Se genera con el mapa de OpenStreetMap (necesita internet; al servicio de mapas solo se le piden las calles de esa zona). Queda guardado en el proyecto.</p></div>
  </div></details>
  ${sec('cajetin', 'Cajetín y firmas', false)}
    ${f('jefe', 'Jefe de proyecto')}${f('ingeniero', 'Ingeniero en terreno')}${f('proyectista', 'Proyectista')}${f('instalador', 'Instalador')}${f('rutInst', 'RUT instalador')}
    ${f('escala', 'Escala de la lámina 01', '1:100')}${f('fechaLamina', 'Fecha', hoy())}
    <div class="sub">Revisiones</div>
    ${(L.revs || []).map((r, i) => `<div class="row rev"><input class="in" data-rev="${i}" data-k="v" value="${esc(r.v)}" style="width:44px"><input class="in" data-rev="${i}" data-k="fecha" value="${esc(r.fecha)}" style="width:96px"><input class="in" data-rev="${i}" data-k="desc" value="${esc(r.desc)}"><button class="btn sm del" data-act="lam-rev-del" data-i="${i}" title="Quitar">${ic('trash', 14)}</button></div>`).join('')}
    <button class="btn sm" data-act="lam-rev-add">${ic('plus', 14)} Nueva revisión</button>
  </div></details>
  ${sec('prot', 'Protecciones y tierra', false)}
    ${f('disyuntor', 'Interruptor FV', disyDef(D), true)}${f('marcaDisy', 'Marca del interruptor FV', 'Schneider', true)}${f('diferencial', 'Diferencial', difDef(D), true)}${f('marcaDif', 'Marca del diferencial', 'CHINT', true)}${f('tierraR', 'Resistencia de tierra (Ω)', '18,3', true)}
    <dl class="dl">${D.ca.tramos.map(t => `<dt>Largo ${t.nombre}</dt><dd>${D.tramo(t).L}${D.tramo(t).L === RAYA ? '' : ' m'}</dd>`).join('')}</dl>
    <button type="button" class="btn sm" data-act="paso" data-k="unilineal">Cambiar los largos en Unilineal</button>
  </div></details>
  ${sec('notas', 'Notas', false)}
    <textarea class="in" rows="9" data-lam="notas">${esc((L.notas || []).join('\n'))}</textarea>
    <p class="mut">Una nota por línea. Las de cantidad de módulos, strings y potencias se agregan solas.</p>
  </div></details>`;
}
let tVista = null;
/* Después de editar el cajetín: redibujar la lámina (paso antiguo) o la página del informe donde está */
function refrescarHoja() { clearTimeout(tVista); tVista = setTimeout(() => { const el = document.getElementById('laminaWrap'); if (el && cur.p) vistaLamina(el, cur.p, cur.R, cur.SI); else if (cur.repintar) cur.repintar(); }, 450); }
document.addEventListener('input', ev => {
  const t = ev.target; if (!cur.p || !(document.getElementById('laminaWrap') || document.getElementById('informeWrap'))) return;
  const p = cur.p, L = p.lamina;
  if (t.dataset.lam) { const k = t.dataset.lam; if (k === 'notas') L.notas = t.value.split('\n').map(x => x.trim()).filter(Boolean); else if (k.startsWith('largo_')) { const n = parseFloat(t.value.replace(',', '.')); if (isFinite(n)) L[k] = n; else delete L[k]; } else L[k] = t.value; }
  else if (t.dataset.pro) p[t.dataset.pro] = t.value;
  else if (t.dataset.rev != null) L.revs[+t.dataset.rev][t.dataset.k] = t.value;
  else return;
  cur.cambio && cur.cambio(); refrescarHoja();
});
/* Croquis subido como imagen (se achica a 600 px) */
document.addEventListener('change', async ev => {
  const t = ev.target; if (!t.matches?.('[data-lam-croquis]') || !t.files[0] || !cur.p) return;
  const url = URL.createObjectURL(t.files[0]), im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; });
  URL.revokeObjectURL(url); if (!im) return toast('No se pudo leer la imagen');
  const f = Math.min(1, 600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * f); c.height = Math.round(im.naturalHeight * f);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cur.p.lamina.croquis = c.toDataURL('image/jpeg', .85);
  cur.cambio && cur.cambio(); cur.rerender && cur.rerender(); refrescarHoja();
});
export function accionLamina(a, b, p, cambio, rerender) {
  cur.cambio = cambio; cur.rerender = rerender;
  if (a === 'lam-hoja') { cur.hoja = +b.dataset.k; refrescarHoja(); clearTimeout(tVista); vistaLamina(document.getElementById('laminaWrap'), cur.p, cur.R, cur.SI); return true; }
  if (a === 'lam-z') { cur.zoom = Math.max(.5, Math.min(4, cur.zoom * (+b.dataset.k > 0 ? 1.25 : .8))); vistaLamina(document.getElementById('laminaWrap'), cur.p, cur.R, cur.SI); return true; }
  if (a === 'lam-rev-add') { const L = p.lamina, ult = L.revs[L.revs.length - 1]; const sig = ult ? (isNaN(ult.v) ? (ult.v === 'A' ? 'B' : String.fromCharCode(ult.v.charCodeAt(0) + 1)) : String(+ult.v + 1)) : 'A'; L.revs.push({ v: sig, fecha: hoy(), desc: 'EMITIDO PARA REVISIÓN' }); cambio(); rerender(); return true; }
  if (a === 'lam-rev-del') { p.lamina.revs.splice(+b.dataset.i, 1); cambio(); rerender(); return true; }
  if (a === 'lam-pdf') { imprimir(p); return true; }
  if (a === 'lam-croquis') { toast('Generando el croquis…'); generarCroquis(p.lamina.latlon).then(u => { p.lamina.croquis = u; cambio(); rerender(); refrescarHoja(); toast('Croquis listo'); }).catch(e => toast(e.message)); return true; }
  if (a === 'lam-croquis-del') { delete p.lamina.croquis; cambio(); rerender(); refrescarHoja(); return true; }
  if (a === 'lam-svg') { (cur.hoja === 1 ? lamina01 : lamina02)(p, cur.R, cur.SI).then(s => descargar(`${nombreArch(p)}_lamina_0${cur.hoja}.svg`, s.replace('href="assets/nikola-logo-oscuro.svg"', `href="${location.origin}${location.pathname.replace(/[^/]*$/, '')}assets/nikola-logo-oscuro.svg"`), 'image/svg+xml')); return true; }
  if (a === 'lam-dxf') { descargar(`${nombreArch(p)}.dxf`, dxf(p, cur.R, cur.SI), 'application/dxf'); toast('DXF descargado: unidades en milímetros'); return true; }
  return false;
}
const nombreArch = p => (p.codigo || 'proyecto').replace(/\s+/g, '_') + (p.cliente ? '_' + p.cliente.replace(/\s+/g, '_') : '');

async function imprimir(p) {
  toast('Preparando las láminas…');
  const [a, b] = [await lamina01(p, cur.R, cur.SI), await lamina02(p, cur.R, cur.SI)];
  const w = window.open('', '_blank'); if (!w) return toast('El navegador bloqueó la ventana: permite ventanas emergentes');
  const base = location.href.replace(/[^/]*$/, '');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><title>${esc(nombreArch(p))} — Láminas</title>
    <link href="https://fonts.googleapis.com/css2?family=Archivo+Narrow:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet">
    <style>@page{size:841mm 594mm;margin:0}html,body{margin:0;background:#666}svg{display:block;width:841mm;height:594mm;margin:0 auto 10mm;background:#fff}
    @media print{body{background:none}svg{margin:0;page-break-after:always}}.aviso{font:14px sans-serif;color:#fff;text-align:center;padding:10px}@media print{.aviso{display:none}}</style></head>
    <body><div class="aviso">En el diálogo de impresión elige “Guardar como PDF” y tamaño A1 (o “Tamaño real”).</div>${a}${b}<script>document.fonts.ready.then(()=>setTimeout(()=>print(),600))<\/script></body></html>`);
  w.document.close();
}

/* ---------- DXF (AutoCAD R12, unidades mm, Y hacia arriba) ----------
   Los frentes de los tableros (js/tablero.js) van en la capa TABLERO, a escala real (1:1 en mm), a la derecha de la planta. */
function dxf(p, R, SI) {
  const s = escala(p) || 1; let mx = -Infinity, my = -Infinity;
  const X = q => { const v = q[0] * s; if (v > mx) mx = v; return v.toFixed(1); }, Y = q => { const v = (p.h - q[1]) * s; if (v > my) my = v; return v.toFixed(1); };
  const capas = [['TECHOS', 7], ['ZONAS', 1], ['PANELES', 3], ['STRINGS', 4], ['CANAL-CC', 5], ['CANAL-CA', 1], ['CANAL-SUB', 30], ['TIERRA', 8], ['EQUIPOS', 6], ['COTAS', 2], ['TEXTOS', 7], ['FIGURAS', 2], ['TABLERO', 7]];
  let e = '';
  const poly = (pts, capa, cerrar = true, color) => { e += `0\nPOLYLINE\n8\n${capa}\n${color ? `62\n${color}\n` : ''}66\n1\n70\n${cerrar ? 1 : 0}\n`; pts.forEach(q => { e += `0\nVERTEX\n8\n${capa}\n10\n${X(q)}\n20\n${Y(q)}\n30\n0\n`; }); e += '0\nSEQEND\n'; };
  const txt = (q, h, t, capa, c = false, ang = 0) => { const ls = renglones(t);   // TEXT es de un renglón: uno por línea
    if (ls.length > 1) { const a = ang * Math.PI / 180, d = h / s * 1.45; ls.forEach((l, i) => txt([q[0] + i * d * Math.sin(a), q[1] + i * d * Math.cos(a)], h, l, capa, c, ang)); return; }
    e += `0\nTEXT\n8\n${capa}\n10\n${X(q)}\n20\n${Y(q)}\n30\n0\n40\n${h}\n1\n${t}\n${ang ? `50\n${ang}\n` : ''}${c ? `72\n1\n11\n${X(q)}\n21\n${Y(q)}\n31\n0\n` : ''}`; };
  p.roofs.filter(r => r.closed).forEach(r => poly(r.poly, 'TECHOS'));
  p.zonas.forEach(z => poly(zonaPoly(z), 'ZONAS'));
  const strDe = new Map(); SI.lista.forEach(x => x.st.panels.forEach(k => strDe.set(k, x)));
  R.validos.forEach(pn => { poly(pn.q, 'PANELES'); const x = strDe.get(pn.key); if (x) txt(centroid(pn.q), 180, x.st.numTxt || x.etq, 'STRINGS', true); });
  const cols = [4, 6, 3, 2, 30, 5, 210, 130];
  SI.lista.forEach((x, i) => { const pts = x.st.panels.map(k => R.porKey.get(k)).filter(Boolean).flatMap(pn => pn.q); if (pts.length > 2) { const h = hull(pts); poly(h, 'STRINGS', true, cols[i % cols.length]); const top = h.reduce((m, q) => q[1] < m[1] ? q : m, h[0]); txt([top[0], top[1] - 400 / s], 300, `String ${i + 1}`, 'STRINGS'); } });
  p.rutas.forEach(r => poly(r.pts, { cc: 'CANAL-CC', ca: 'CANAL-CA', sub: 'CANAL-SUB', tie: 'TIERRA' }[r.k] || 'CANAL-CA', false));
  p.equipos.forEach(q => { const Q = EQUIPOS[q.k] || EQUIPOS.inv, md = medidaEquipo(p, q), w = md.w / s, h = md.h / s, a = (q.ang || 0) * Math.PI / 180; const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(v => [q.x + v[0] * Math.cos(a) - v[1] * Math.sin(a), q.y + v[0] * Math.sin(a) + v[1] * Math.cos(a)]); poly(pts, 'EQUIPOS'); txt([q.x + w / 2 + 100 / s, q.y], 200, q.rotulo || Q.n, 'EQUIPOS'); });
  (p.figuras || []).forEach(f => { if (f.pts.length < 2) return;
    if (f.f === 'circ') e += `0\nCIRCLE\n8\nFIGURAS\n10\n${X(f.pts[0])}\n20\n${Y(f.pts[0])}\n30\n0\n40\n${(dist(f.pts[0], f.pts[1]) * s).toFixed(1)}\n`;
    else poly(f.f === 'rect' ? rectDe(f.pts[0], f.pts[1]) : f.pts, 'FIGURAS', esCerrada(f)); });
  p.cotas.forEach(c => { poly([c.a, c.b], 'COTAS', false); txt([(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], 200, textoCota(p, c), 'COTAS', true); });
  p.textos.forEach(t => { const h = t.h || 400, ang = t.guia ? 0 : (t.ang || 0), a = ang * Math.PI / 180, d = h / s * 1.45;   // un TEXT por renglón, con su giro
    String(t.s).split('\n').forEach((l, i) => txt([t.p[0] + i * d * Math.sin(a), t.p[1] + i * d * Math.cos(a)], h, l, 'TEXTOS', false, ang)); });
  e += dxfTableros(p, R, SI, isFinite(mx) ? mx + 3000 : 0, isFinite(my) ? my : 0);
  const tabla = capas.map(([n, c]) => `0\nLAYER\n2\n${n}\n70\n0\n62\n${c}\n6\nCONTINUOUS\n`).join('');
  return `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${capas.length}\n${tabla}0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${e}0\nENDSEC\n0\nEOF\n`;
}

/* Frentes de los tableros en DXF (capa TABLERO): piezas en mm, origen arriba a la izquierda de cada caja → (ox + x, oy − y).
   Uno al lado del otro con 300 mm entre cajas; el título 26 mm sobre cada caja (como en el informe). Texto: alto de mayúscula ≈ 0,72 × el tamaño de letra. */
export function dxfTableros(p, R, SI, ox = 0, oy = 0) {
  const n = v => (Math.round(v * 10) / 10).toFixed(1), C = 'TABLERO';
  const out = [], g = (...pares) => { for (let i = 0; i < pares.length; i += 2) out.push(pares[i], pares[i + 1]); };
  const poly = (pts, cerrar) => { g(0, 'POLYLINE', 8, C, 66, 1, 70, cerrar ? 1 : 0); pts.forEach(([x, y]) => g(0, 'VERTEX', 8, C, 10, n(x), 20, n(y), 30, 0)); g(0, 'SEQEND'); };
  /* al: 0 izquierda · 1 centro · 2 derecha · 4 centro y al medio (texto girado) */
  const txt = (x, y, h, t, al = 0, ang = 0) => {
    const ls = renglones(t), a = ang * Math.PI / 180, d = h * 1.65;
    if (ls.length > 1) { ls.forEach((l, i) => txt(x + i * d * Math.sin(a), y - i * d * Math.cos(a), h, l, al, ang)); return; }
    g(0, 'TEXT', 8, C, 10, n(x), 20, n(y), 30, 0, 40, n(h), 1, String(t));
    if (ang) g(50, ang);
    if (al) { g(72, al === 4 ? 1 : al); if (al === 4) g(73, 2); g(11, n(x), 21, n(y), 31, 0); }
  };
  let x0 = ox;
  for (const t of piezasTableros(p, R, SI)) {
    const P = ([x, y]) => [x0 + x, oy - y];
    txt(x0 + t.caja.w / 2, oy + 26, 9, t.titulo, 1);
    for (const q of t.piezas) {
      if (q.t === 'rect') poly([[q.x, q.y], [q.x + q.w, q.y], [q.x + q.w, q.y + q.h], [q.x, q.y + q.h]].map(P), true);
      else if (q.t === 'line') { const a = P([q.x1, q.y1]), b = P([q.x2, q.y2]); g(0, 'LINE', 8, C, 10, n(a[0]), 20, n(a[1]), 30, 0, 11, n(b[0]), 21, n(b[1]), 31, 0); }
      else if (q.t === 'circ') { const [cx, cy] = P([q.cx, q.cy]); g(0, 'CIRCLE', 8, C, 10, n(cx), 20, n(cy), 30, 0, 40, n(q.r)); }
      else if (q.t === 'text' && q.s) { const [x, y] = P([q.x, q.y]); txt(x, y, q.size * .72, q.s, q.rot ? 4 : q.a === 'middle' ? 1 : q.a === 'end' ? 2 : 0, q.rot ? -q.rot : 0); }
    }
    x0 += t.caja.w + 300;
  }
  return out.length ? out.join('\n') + '\n' : '';
}

/* Lo que trae la ficha para cada input del panel del Unilineal ({ 'L.tarifa': 'BT1', … }): se muestra como placeholder
   y el input solo guarda si se escribe algo distinto */
export function fichaDelPanel(p, R, SI) {
  const D = datos(p, R, SI), out = {}, po = D.inv.fase === 'Trifásico' ? '4' : '2';
  for (const [k, c] of Object.entries(CAMPOS_UNI)) if (c.panel && !(c.panel in out)) { const v = fichaDe(D, k); if (v != null) out[c.panel] = v; }
  const pf = protFicha(D, 'PROT AUT FV', po), df = difFicha(D, 'PROT DIF FV', po), ps = protFicha(D, 'PROT AUT SAVE', po), ds = difFicha(D, 'PROT DIF SAVE', po);
  const b = ['Tipo', 'Puntos', 'Capacidad'].map(x => D.DP.f('BARRA ' + x)); if (b.every(x => x != null)) out['L.barra'] = `${textoDato(b[0])}, ${textoDato(b[1])} puntos, ${textoDato(b[2])} A`;
  for (const [k, id] of Object.entries(COPIAS)) { const v = D.DP.f(id); if (v != null) out[k] = textoDato(v); }
  const dir = direccionFicha(D.DP.f); if (dir) out['p.direccion'] = dir;
  const pg = protFicha(D, 'PROT GRAL', po); if (pg) out.gral = [fichaDe(D, 'marcaGral'), pg, fichaDe(D, 'kAGral') && conU(fichaDe(D, 'kAGral'), 'kA')].filter(Boolean).join(' · ');
  if (pf) out['L.disyuntor'] = pf; if (df) out['L.diferencial'] = df; if (ps) out['x.evProt'] = ps; if (ds) out['x.evDif'] = ds;
  return out;
}
/* Dónde se cambia en Campos Autocad cada dato del panel ({ 'L.tarifa': 'B116', … }); vacío si el proyecto no tiene ficha */
const CELDA_PANEL = { gral: 'PROT GRAL Modelo', 'L.disyuntor': 'PROT AUT FV Modelo', 'L.diferencial': 'PROT DIF FV Modelo', 'L.barra': 'BARRA Tipo', 'x.evProt': 'PROT AUT SAVE Modelo', 'x.evDif': 'PROT DIF SAVE Modelo', 'x.evMarca': 'SAVE Modelo', 'x.batModulo': 'BATERÍA Módulo de potencia', 'x.batModelo': 'BATERÍA Modelo', 'L.tierraCond': 'Conductor Puesta a tierra Calibre', 'p.direccion': 'DIRECCIÓN Calle', ...COPIAS };
export function celdasPanel(p) {
  const out = {}; if (!p.ficha) return out;
  for (const c of Object.values(CAMPOS_UNI)) if (c.panel && c.ficha && !(c.panel in out)) out[c.panel] = campoFicha(c.ficha).celda;
  for (const [k, id] of Object.entries(CELDA_PANEL)) out[k] = campoFicha(id).celda;
  return out;
}
/* Conductor y ductos de cada tramo tal como salen en el plano, con su campo de la ficha: [{ n, cond, ductos, celda }] */
export function conductoresPanel(p, R, SI) {
  const D = datos(p, R, SI), dc = ductosDe(D, 'UG - Inversor').filter(x => !x.startsWith('-----')), sec = [...new Set(SI.lista.map(x => x.seccion))].map(textoDato).join(' / ');
  return [...(sec ? [{ n: 'Paneles – Inversor', cond: `PV1-F ${sec} mm²`, ductos: dc, celda: campoFicha('Conductor UG - Inversor Calibre').celda }] : []),
    ...D.ca.tramos.filter(t => fichaTramo(t.id)).map(t0 => { const t = D.tramo(t0); return { n: t.nombre, cond: `${t.cond.tipo} ${t.cond.fase} (F) / ${t.cond.neutro} (N) mm²`, ductos: t.ductos.filter(x => !x.startsWith('-----')), celda: campoFicha(`Conductor ${fichaTramo(t.id)} Calibre fase`).celda }; })];
}
/* Dato que se cambia solo en Campos Autocad: se ve su valor y un acceso a su campo. Si un proyecto de antes lo tenía escrito
   en el panel con otro valor, ese sigue saliendo en el plano hasta que se elige «Usar la ficha». */
export function datoFijo({ k, l, u = '', ficha, celda, mano }) {
  const hay = !vacio(mano), otro = hay && ficha != null && textoDato(mano) !== textoDato(ficha), v = hay ? mano : ficha, un = u && v != null && !/[a-zA-Z]/.test(String(v)) ? ' ' + u : '';
  return `<div class="f dato-fijo"><span>${l}</span><div class="df-v"><b${v == null ? ' class="mut"' : ''}>${v == null ? 'Falta en la ficha' : esc(textoDato(v)) + un}</b><button type="button" class="lnk" data-act="ir-ficha" data-celda="${esc(celda)}" title="Se cambia en Campos Autocad">${v == null ? 'Completar' : 'Cambiar'}</button></div>${
    otro ? `<div class="df-m">Escrito a mano. La ficha dice ${esc(textoDato(ficha))}${u && !/[a-zA-Z]/.test(String(ficha)) ? ' ' + u : ''}. <button type="button" class="lnk" data-act="usar-ficha" data-k="${esc(k)}">Usar la ficha</button></div>` : ''}</div>`;
}
/* Quita lo escrito a mano en un dato del panel, para que mande la ficha (los datos copiados vuelven a copiarse de ella) */
export function usarFicha(p, k, valor) {
  const c = k.slice(2), o = k[0] === 'L' ? p.lamina : k[0] === 'x' ? p.uni?.extras : p; if (!o) return;
  if (k in COPIAS || k === 'p.direccion') o[c] = valor; else delete o[c];
}
