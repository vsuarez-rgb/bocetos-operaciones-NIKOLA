/* ==========================================================================
   Catálogo único de detalles constructivos del informe.

   Casi todos son dibujos sacados tal cual del DWG de Ops «Planos - Proyecto - LastUpdate.dwg» (espacio modelo)
   con scripts/dwg/detalles.mjs y guardados como SVG en assets/detalles/. Los «esquema:<cubierta>» son los cortes
   propios de js/anclajes.js (sin imágenes de fabricantes), para las cubiertas que el DWG no dibuja o como alternativa.

   Categorías:
     estructura · cómo va la estructura (inclinada con bases ajustables o coplanar)
     anclaje    · cómo se fija a la cubierta: UNA lista, agrupada por cubierta, con todas las opciones (dibujo del
                  DWG y corte esquemático); la misma lista sale en la imagen «Detalle del anclaje» y en el bloque
                  «Detalle de anclaje»
     tablero    · frente del tablero (monofásico / trifásico, con SAVE mono o tri, y los de 400 × 300 × 200)
     seguridad  · línea de vida y pasillo técnico (nunca automático: se eligen a mano)

   Una imagen del informe con `auto` muestra el dibujo que le toca al proyecto mientras no se le suba una propia:
     auto: 'estructura' · paneles con inclinación propia → corte A-A con bases ajustables; si no → estructura coplanar
     auto: 'tablero'    · fase y cargador EV (más de 7,4 kW = SAVE tri); monofásico de 400 × 300 → el chico
     auto: 'anclaje'    · según la cubierta del paso Techos: el dibujo del DWG si hay, si no el corte esquemático
   `b.detalle` elige uno a mano: '' = automático, una clave del catálogo o 'ninguno'.
   ========================================================================== */
import { datosTablero } from './lamina.js';
import { anclajeSVG, cubiertaDe } from './anclajes.js';
import { leerAjuste, guardarAjuste } from './ajustes.js';
import { esc } from './util.js';

/* ---------- Detalles propios (biblioteca del equipo) ----------
   Copias modificadas o dibujos nuevos: { id: 'dp-…', cat, nombre, svg (marcado SVG), base (clave de la que salió), creado }.
   Hoy se guardan en este navegador (ajuste 'detallesPropios') y se pasan al equipo con «Exportar» / «Importar»
   un archivo .json; cada uno lleva su id para poder llevarlos después a un guardado compartido sin rehacerlos. */
export const DETALLES_PROPIOS = [];
export const esPropio = k => typeof k === 'string' && k.startsWith('dp-');
export const propioPorId = k => DETALLES_PROPIOS.find(x => x.id === k);
export async function cargarDetallesPropios() { const x = await leerAjuste('detallesPropios'); DETALLES_PROPIOS.splice(0, DETALLES_PROPIOS.length, ...(Array.isArray(x) ? x : [])); return DETALLES_PROPIOS; }
export async function guardarDetallesPropios(lista = DETALLES_PROPIOS) { if (lista !== DETALLES_PROPIOS) DETALLES_PROPIOS.splice(0, DETALLES_PROPIOS.length, ...lista); await guardarAjuste('detallesPropios', JSON.parse(JSON.stringify(DETALLES_PROPIOS))); }
/* SVG que viene de un archivo de otra persona: sin scripts, sin eventos ni enlaces javascript:, sin foreignObject */
export function limpiarSVG(txt) {
  const doc = new DOMParser().parseFromString(String(txt || ''), 'image/svg+xml'), sv = doc.documentElement;
  if (!sv || sv.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return '';
  sv.querySelectorAll('script, foreignObject, iframe, object, embed').forEach(n => n.remove());
  [sv, ...sv.querySelectorAll('*')].forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || (/href$/i.test(a.name) && /^\s*(javascript|data:text\/html)/i.test(a.value))) n.removeAttribute(a.name); }));
  sv.setAttribute('width', '100%'); sv.setAttribute('height', '100%'); if (!sv.getAttribute('preserveAspectRatio')) sv.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  return new XMLSerializer().serializeToString(sv);
}
/* Marcado SVG de un dibujo incluido (para duplicarlo y modificarlo) */
export async function svgDeDetalle(k) {
  if (esPropio(k)) return propioPorId(k)?.svg || '';
  if (k.startsWith('esquema:')) return anclajeSVG(k.slice(8));
  if (!nombreDetalle(k)) return '';
  const r = await fetch(A(k)); return r.ok ? r.text() : '';
}
/* Categoría de una clave del catálogo (la primera en que sale) */
export const categoriaDe = k => esPropio(k) ? propioPorId(k)?.cat : Object.keys(CATEGORIAS).find(c => DETALLES[c] && DETALLES[c][k]);

const A = n => `assets/detalles/${n}.svg`;

/* Anclajes por cubierta: [título del grupo, cubiertas, [[clave, nombre], …]]. El primero de cada grupo es el automático. */
export const ANCLAJES = [
  ['Teja mediterránea, zinc o teja asfáltica', ['mediterranea', 'zinc', 'asfaltica'], [
    ['anclaje-l', 'Anclaje tipo L (plano de Ops)'],
    ['esquema:mediterranea', 'Corte esquemático · teja mediterránea'], ['esquema:zinc', 'Corte esquemático · zinc'], ['esquema:asfaltica', 'Corte esquemático · teja asfáltica']]],
  ['Teja chilena o teja de cemento', ['chilena', 'cemento'], [
    ['anclaje-perno', 'Perno doble hilo (plano de Ops)'],
    ['esquema:chilena', 'Corte esquemático · teja chilena'], ['esquema:cemento', 'Corte esquemático · teja de cemento']]],
  ['Emballetado', ['emballetado'], [
    ['anclaje-sfs', 'Abrazadera SFS (plano de Ops)'], ['esquema:emballetado', 'Corte esquemático · emballetado']]],
  ['Plancha PV-4 (trapezoidal)', ['pv4'], [
    ['anclaje-pv4', 'Soporte sobre la greca (plano de Ops)'], ['pv4-canto-mayor', 'Cubierta PV-4 · perfil de canto mayor'], ['pv4-canto-menor', 'Cubierta PV-4 · perfil de canto menor']]],
  ['Losa', ['losa'], [['esquema:losa', 'Placa con anclaje químico o lastre (corte esquemático)']]],
  ['Cualquier cubierta', [], [['coplanar-soporte-l', 'Soporte L sobre la estructura, con aislante y sellante (plano de Ops)']]]
];

/* Las demás categorías: [título del grupo, [[clave, nombre], …]] */
const GRUPOS = {
  estructura: [['Estructura', [
    ['estructura-inclinada', 'Estructura inclinada · corte A-A (bases ajustables)'],
    ['estructura-coplanar', 'Estructura coplanar · vista lateral y frontal (fijación tipo L)'],
    ['coplanar-soporte-l', 'Estructura coplanar · soporte L, aislante y sellante']]]],
  tablero: [['Tablero', [
    ['tablero-mono', 'Tablero monofásico (500 × 400 × 200)'], ['tablero-mono-chico', 'Tablero monofásico (400 × 300 × 200)'],
    ['tablero-mono-save-mono', 'Tablero monofásico con SAVE mono (500 × 400 × 200)'], ['tablero-mono-save-mono-chico', 'Tablero monofásico con SAVE mono (400 × 300 × 200)'],
    ['tablero-tri', 'Tablero trifásico'], ['tablero-tri-save-mono', 'Tablero trifásico con SAVE mono'], ['tablero-tri-save-tri', 'Tablero trifásico con SAVE tri']]]],
  seguridad: [['Línea de vida y pasillo técnico', [
    ['linea-vida-isometrica', 'Línea de vida · vista isométrica sobre el pasillo'],
    ['linea-vida-frontal', 'Línea de vida · vista frontal (perno ojo, guardacabo y abrazaderas)'],
    ['pasillo-tecnico', 'Pasillo técnico · perno ojo al perfil, tensor y cable']]]]
};
export const CATEGORIAS = { estructura: 'Estructura', anclaje: 'Anclajes según la cubierta', tablero: 'Tablero', seguridad: 'Línea de vida y pasillo técnico', otros: 'Otros' };
const grupos = cat => (cat === 'anclaje' ? ANCLAJES.map(([t, , ops]) => [t, ops]) : GRUPOS[cat] || []);
/* Los propios de una categoría, como grupo de opciones */
const propios = cat => { const xs = DETALLES_PROPIOS.filter(x => !cat || x.cat === cat).map(x => [x.id, x.nombre]); return xs.length ? [['Propios (del equipo)', xs]] : []; };

/* { categoría: { clave: nombre } } */
export const DETALLES = Object.fromEntries(Object.keys(CATEGORIAS).map(c => [c, Object.fromEntries(grupos(c).flatMap(([, ops]) => ops))]));
export const nombreDetalle = k => (esPropio(k) ? propioPorId(k)?.nombre : Object.values(DETALLES).map(d => d[k]).find(Boolean)) || '';
/* Opciones agrupadas para un <select>: [[título, [[clave, nombre], …]], …]. Sin categoría, todas; el soporte L va solo
   en Estructura, para no repetir la opción. */
export function opcionesDetalle(cat) {
  if (cat) return [...grupos(cat), ...propios(cat)];
  return [...Object.keys(CATEGORIAS).flatMap(c => grupos(c).filter(([t]) => t !== 'Cualquier cubierta').map(([t, ops]) => [c === 'anclaje' ? `Anclaje · ${t}` : t, ops])), ...propios()];
}
export const NOMBRE_AUTO = { estructura: 'Esquema de montaje', tablero: 'Frente del tablero', anclaje: 'Detalle del anclaje' };

/* ¿Hay paneles con inclinación propia (estructura) en algún techo o bloque? */
export const hayEstructura = p => (p.roofs || []).some(r => r.closed && (r.inclPan != null || (r.bloques || []).some(b => b.incl != null)));
/* Anclaje automático de una cubierta: el primero de su grupo ('' si la cubierta no está definida) */
export const anclajeDe = cub => ANCLAJES.find(([, cs]) => cs.includes(cub))?.[2][0][0] || '';

const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };
const chico = v => /\b400\s*[x×*]\s*300\b/i.test(String(v ?? ''));
/* Clave del dibujo que le toca al proyecto ('' = ninguno) */
export function detalleDe(p, R, SI, auto) {
  if (auto === 'estructura') return hayEstructura(p) ? 'estructura-inclinada' : 'estructura-coplanar';
  if (auto === 'anclaje') return anclajeDe(cubiertaDe(p, ''));
  if (auto === 'tablero') {
    const d = datosTablero(p, R, SI), tri = d.fase === 'Trifásico', ev = d.topo.ev, ch = chico(d.dimTG?.v) || chico(d.dimTFV?.v) ? '-chico' : '';
    if (!ev) return tri ? 'tablero-tri' : 'tablero-mono' + ch;
    return tri ? ((num(d.evKw?.v) || 0) > 7.4 ? 'tablero-tri-save-tri' : 'tablero-tri-save-mono') : 'tablero-mono-save-mono' + ch;
  }
  return '';
}
/* HTML de un dibujo del catálogo por su clave ('' si no existe) */
export function dibujoHTML(k) {
  if (k === 'anclaje-losa') k = 'esquema:losa';                     // clave antigua
  if (k.startsWith('esquema:')) return anclajeSVG(k.slice(8));
  if (esPropio(k)) { const x = propioPorId(k); return x ? `<div class="bq-svg" title="${esc(x.nombre)}">${x.svg}</div>` : ''; }
  return nombreDetalle(k) ? `<img class="bq-img" src="${A(k)}" alt="" style="object-fit:contain">` : '';
}
/* HTML del dibujo de un bloque imagen con `auto` (sin imagen subida), o '' si no le toca ninguno */
export function detalleHTML(p, R, SI, b) {
  const k = b.detalle === 'ninguno' ? '' : (b.detalle || detalleDe(p, R, SI, b.auto));
  return k ? dibujoHTML(k) : '';
}
/* Clave del dibujo del bloque «Detalle de anclaje»: el elegido; si no, el de su `cubierta` antigua (su corte
   esquemático, como se veía antes); si no, el automático de la cubierta del proyecto */
export const anclajeBloque = (p, b) => b.detalle
  || (b.cubierta ? (anclajeSVG(b.cubierta) ? 'esquema:' + b.cubierta : anclajeDe(b.cubierta)) : anclajeDe(cubiertaDe(p, '')));
