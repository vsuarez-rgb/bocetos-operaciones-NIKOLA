/* Bloques del editor de detalles: aparatos y cajas de frente en mm reales (los mismos trazos del frente de tablero, js/tablero.js),
   los símbolos del unilineal y los que guarda la persona (quedan en este navegador).
   Un bloque es { id, nombre, elems, w, h } con su esquina de arriba a la izquierda en 0,0. */
import { piezasEquipo, piezasCaja } from '../tablero.js';
import { SIMBOLOS, elemsSimbolo, clonar, mover, escalar } from '../uni-dibujo.js';
import { leerAjuste, guardarAjuste } from '../ajustes.js';
import { esc, uid } from '../util.js';

const FONT = 'Arial, Helvetica, sans-serif', NEGRO = '#111111';
function aFigura(q) {
  const sw = q.fino ? .35 : .6, fill = q.fill || 'none';
  if (q.t === 'rect') return { t: 'r', x: q.x, y: q.y, w: q.w, h: q.h, ...(q.rx ? { rx: q.rx } : {}), c: NEGRO, sw, fill };
  if (q.t === 'line') return { t: 'l', pts: [[q.x1, q.y1], [q.x2, q.y2]], c: NEGRO, w: sw };
  if (q.t === 'circ') return { t: 'c', x: q.cx, y: q.cy, r: q.r, c: NEGRO, sw, fill };
  if (q.rot) return { t: 's', x: q.x, y: q.y, svg: `<text transform="rotate(${q.rot})" dominant-baseline="middle" font-size="${q.size}" font-family="${FONT}" text-anchor="${q.a || 'start'}">${esc(q.s)}</text>` };
  return { t: 'x', x: q.x, y: q.y, s: q.s, size: q.size, a: q.a || 'start', b: !!q.b, it: false, c: NEGRO, ff: FONT };
}
const DE_RIEL = [
  ['aut1', 'Automático 1P', { k: 'prot', mod: 1 }], ['aut2', 'Automático 2P', { k: 'prot', mod: 2 }], ['aut3', 'Automático 3P', { k: 'prot', mod: 3 }], ['aut4', 'Automático 4P', { k: 'prot', mod: 4 }],
  ['dif2', 'Diferencial 2P', { k: 'dif', mod: 2 }], ['dif4', 'Diferencial 4P', { k: 'dif', mod: 4 }],
  ['ddsu', 'Medidor DDSU666 (mono)', { k: 'ddsu', mod: 2, modelo: 'DDSU666' }], ['dtsu', 'Medidor DTSU666 (tri)', { k: 'dtsu', mod: 4, modelo: 'DTSU666' }],
  ['fus', 'Portafusible', { k: 'fusible', mod: 1 }], ['bor', 'Barra de bornes', { k: 'bornera', mod: 1 }]];
const TABLEROS = [[400, 300, 200, 2], [500, 400, 200, 3], [600, 400, 200, 4]];

/* La caja que ocupan las figuras, sin medir en pantalla (los textos, aproximados) */
export function cajaFiguras(es) {
  let b = null; const ver = (x, y) => { b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y]; };
  es.forEach(e => { if (e.t === 'l') e.pts.forEach(q => ver(...q)); else if (e.t === 'r') { ver(e.x, e.y); ver(e.x + e.w, e.y + e.h); } else if (e.t === 'c') { ver(e.x - e.r, e.y - e.r); ver(e.x + e.r, e.y + e.r); }
    else if (e.t === 'x') { const w = e.size * .55 * Math.max(...String(e.s).split('\n').map(l => l.length)), x0 = e.x - (e.a === 'middle' ? w / 2 : e.a === 'end' ? w : 0); ver(x0, e.y - e.size * .8); ver(x0 + w, e.y); } else ver(e.x || 0, e.y || 0); });
  return b;
}
function bloque(id, nombre, elems) { const b = cajaFiguras(elems); elems.forEach(e => mover(e, -b[0], -b[1])); return { id, nombre, elems, w: b[2] - b[0], h: b[3] - b[1] }; }
let riel = null;
export const bloquesReales = () => riel ||= [
  ['Aparatos de riel (medida real)', DE_RIEL.map(([id, n, it]) => bloque('r-' + id, n, piezasEquipo(it).map(aFigura)))],
  ['Tableros vacíos con rieles (medida real)', TABLEROS.map(([h, w, p, r]) => bloque(`t-${h}x${w}`, `Tablero ${h} × ${w} × ${p}`, piezasCaja(h, w, p, r).map(aFigura)))]];
/* Los símbolos del unilineal miden unos 10 mm de una hoja: se agrandan k veces para que se vean en el dibujo */
export function bloqueSimbolo(id, k) {
  const es = elemsSimbolo(id, 0, 0); if (!es.length) return null;
  const R = SIMBOLOS[id].rect, m = R ? [R.w / 2, R.h / 2] : [0, 0]; es.forEach(e => { mover(e, ...m); escalar(e, k, 0, 0); });
  return { id: 's-' + id, nombre: SIMBOLOS[id].n, elems: es, w: R ? R.w * k : 0, h: R ? R.h * k : 0 };
}
/* ---------- Guardados ---------- */
export const MIOS = [];
export const cargarBloques = async () => { const x = await leerAjuste('bloquesDetalle'); MIOS.splice(0, MIOS.length, ...(Array.isArray(x) ? x : [])); return MIOS; };
const grabar = () => guardarAjuste('bloquesDetalle', clonar(MIOS));
export async function guardarBloque(nombre, elems, caja) {
  const es = clonar(elems); es.forEach(e => { delete e.gp; mover(e, -caja.x0, -caja.y0); });
  const b = { id: 'm-' + uid(''), nombre, elems: es, w: caja.x1 - caja.x0, h: caja.y1 - caja.y0 }; MIOS.push(b); await grabar(); return b;
}
export async function borrarBloque(id) { const i = MIOS.findIndex(b => b.id === id); if (i >= 0) { MIOS.splice(i, 1); await grabar(); } }
export const bloquePorId = (id, k) => id.startsWith('s-') ? bloqueSimbolo(id.slice(2), k) : MIOS.find(b => b.id === id) || bloquesReales().flatMap(([, bs]) => bs).find(b => b.id === id) || null;
