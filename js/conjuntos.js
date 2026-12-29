/* ==========================================================================
   Conjuntos de equipos para empezar una zona de equipos (o cualquier hoja):
   equipos y canalizaciones ya ubicados, que después se mueven y editan uno a
   uno. Medidas en mm desde la esquina superior izquierda del conjunto.
   Equipo: { k, x, y (centro, mm), mods?, rotulo? }   Ruta: { k, pts: [[x,y]…] (mm) }
   Los de cada persona se guardan en el navegador (ajuste 'conjuntosEquipos').
   ========================================================================== */
import { escala, escalaSimbolos, medidaEquipo } from './geom.js';
import { uid } from './util.js';

/* En los conjuntos parten sin etiqueta las cajas y los tableros (ya rotulados por dentro); las canalizaciones también */
const SIN_ETQ = new Set(['cp', 'cdj', 'tfv', 'tg']);
/* Las canalizaciones de los conjuntos incluidos se enganchan al borde real de cada equipo, así siguen
   llegando aunque cambie el modelo del inversor o la cantidad de módulos de la batería.
   Punto de una ruta: [x, y] en mm, o { e: n del equipo, s: 't' | 'b' | 'l' | 'r' (arriba, abajo, izquierda, derecha),
   d: corrimiento en mm a lo largo de ese lado desde su centro }. Entre dos puntos que no están alineados se pone
   un quiebre en ángulo recto (sale derecho del lado del equipo, como se instala la canalización). */
const P = (e, s, d = 0) => ({ e, s, d });
export const CONJUNTOS_INCLUIDOS = [
  { id: 'cj-sg-frente', nombre: 'Instalación con SmartGuard (de frente)', vista: 'elevacion', detalle: 'Baterías, inversor, tablero FV y SmartGuard, con cajas de paso y de derivación',
    equipos: [
      { n: 'bat', k: 'bat', x: 400, y: 1140, mods: 3, rotulo: 'BATERÍAS' }, { n: 'inv', k: 'inv', x: 1250, y: 700, rotulo: 'INVERSOR' },
      { n: 'tfv', k: 'tfv', x: 2050, y: 700, rotulo: 'TABLERO GENERAL FOTOVOLTAICO' }, { n: 'sg', k: 'sg', x: 2750, y: 700, rotulo: 'SMART GUARD' },
      { n: 'cp', k: 'cp', x: 1250, y: 1250 }, { n: 'd1', k: 'cdj', x: 1650, y: 1250 }, { n: 'd2', k: 'cdj', x: 2050, y: 1250 }, { n: 'd3', k: 'cdj', x: 2750, y: 1250 }],
    rutas: [
      { k: 'cc', pts: [[950, -300], [950, 1250], P('cp', 'l')] },                       // CC que baja del techo
      { k: 'cc', pts: [P('cp', 't'), P('inv', 'b', 0)] },
      { k: 'cc', pts: [P('bat', 'r', 300), P('cp', 'b')] },                            // baterías al inversor
      { k: 'ca', pts: [P('inv', 'b', 140), P('d1', 'l')] },
      { k: 'ca', pts: [P('d1', 'r'), P('d2', 'l')] }, { k: 'ca', pts: [P('d2', 't'), P('tfv', 'b')] },
      { k: 'ca', pts: [P('d2', 'r'), P('d3', 'l')] }, { k: 'ca', pts: [P('d3', 't'), P('sg', 'b')] },
      { k: 'ca', pts: [P('d3', 'r'), [3300, 1250], [3300, -300]] }] },                 // CA hacia el TG / empalme
  { id: 'cj-sg-esquema', nombre: 'Instalación con SmartGuard (esquema)', vista: 'elevacion', detalle: 'Inversor, TFV, SmartGuard y TG unidos en CA, con baterías bajo el inversor',
    equipos: [
      { n: 'inv', k: 'inv', x: 500, y: 500, rotulo: 'INVERSOR' }, { n: 'tfv', k: 'tfv', x: 1300, y: 500, rotulo: 'TFV' },
      { n: 'sg', k: 'sg', x: 2050, y: 500, rotulo: 'SMART GUARD' }, { n: 'tg', k: 'tg', x: 2850, y: 500, rotulo: 'TG' },
      { n: 'cp', k: 'cp', x: 380, y: 1050 }, { n: 'd1', k: 'cdj', x: 650, y: 1050 }, { n: 'd2', k: 'cdj', x: 1300, y: 1050 },
      { n: 'd3', k: 'cdj', x: 2050, y: 1050 }, { n: 'd4', k: 'cdj', x: 2850, y: 1050 }, { n: 'bat', k: 'bat', x: 500, y: 2000, mods: 2, rotulo: 'BATERÍAS' }],
    rutas: [
      { k: 'cc', pts: [[150, -300], [150, 1050], P('cp', 'l')] }, { k: 'cc', pts: [P('cp', 't'), P('inv', 'b', -120)] },
      { k: 'cc', pts: [P('cp', 'b'), P('bat', 't', -120)] },
      { k: 'ca', pts: [P('inv', 'b', 150), P('d1', 't')] }, { k: 'ca', pts: [P('d1', 'r'), P('d2', 'l')] }, { k: 'ca', pts: [P('d2', 't'), P('tfv', 'b')] },
      { k: 'ca', pts: [P('d2', 'r'), P('d3', 'l')] }, { k: 'ca', pts: [P('d3', 't'), P('sg', 'b')] },
      { k: 'ca', pts: [P('d3', 'r'), P('d4', 'l')] }, { k: 'ca', pts: [P('d4', 't'), P('tg', 'b')] },
      { k: 'ca', pts: [P('d4', 'r'), [3450, 1050]] }] },
  { id: 'cj-inv-bat', nombre: 'Inversor + baterías', vista: 'elevacion', detalle: 'Inversor con su torre de baterías y caja de paso',
    equipos: [{ n: 'bat', k: 'bat', x: 335, y: 1140, mods: 3, rotulo: 'BATERÍAS' }, { n: 'inv', k: 'inv', x: 1150, y: 600, rotulo: 'INVERSOR' }, { n: 'cp', k: 'cp', x: 1150, y: 1150 }],
    rutas: [{ k: 'cc', pts: [[820, -300], [820, 1150], P('cp', 'l')] }, { k: 'cc', pts: [P('cp', 't'), P('inv', 'b')] }, { k: 'cc', pts: [P('bat', 'r', 260), P('cp', 'b')] }] },
  { id: 'cj-inv-tfv', nombre: 'Inversor + tablero FV + medidor', vista: 'elevacion', detalle: 'Lo básico de una instalación sin baterías',
    equipos: [{ n: 'inv', k: 'inv', x: 300, y: 500, rotulo: 'INVERSOR' }, { n: 'tfv', k: 'tfv', x: 1000, y: 500, rotulo: 'TFV' }, { n: 'med', k: 'med', x: 1650, y: 500, rotulo: 'MEDIDOR' },
      { n: 'cp', k: 'cp', x: 220, y: 1050 }, { n: 'd1', k: 'cdj', x: 440, y: 1050 }, { n: 'd2', k: 'cdj', x: 1000, y: 1050 }, { n: 'd3', k: 'cdj', x: 1650, y: 1050 }],
    rutas: [{ k: 'cc', pts: [[20, -300], [20, 1050], P('cp', 'l')] }, { k: 'cc', pts: [P('cp', 't'), P('inv', 'b', -80)] },
      { k: 'ca', pts: [P('inv', 'b', 140), P('d1', 't')] }, { k: 'ca', pts: [P('d1', 'r'), P('d2', 'l')] }, { k: 'ca', pts: [P('d2', 't'), P('tfv', 'b')] },
      { k: 'ca', pts: [P('d2', 'r'), P('d3', 'l')] }, { k: 'ca', pts: [P('d3', 't'), P('med', 'b')] }] },
  { id: 'cj-marca', nombre: 'Ubicación propuesta (marca roja)', vista: null, detalle: 'Rectángulo rojo para señalar dónde van los equipos en la foto del muro',
    equipos: [{ k: 'marca', x: 400, y: 400, rotulo: 'Ubicación propuesta' }], rutas: [] }
];

/* Los que se ofrecen en una hoja: en «Zona de equipos» los 4 de instalaciones los reemplazan los emplazamientos del muro
   (js/muro/); quedan la ubicación propuesta y los guardados por cada persona. Los proyectos que ya los usaron no cambian. */
export const conjuntosPara = (tipoHoja, propios) => [...CONJUNTOS_INCLUIDOS.filter(c => tipoHoja !== 'equipos' || c.id === 'cj-marca'), ...(propios || [])];

/* Punto de anclaje en mm: el borde del equipo n del conjunto, con su medida real en esta hoja */
function anclaje(q, eqMm) {
  const E = eqMm[q.e]; if (!E) return null;
  const { x, y, w, h } = E, d = q.d || 0;
  return { pt: q.s === 't' ? [x + d, y - h / 2] : q.s === 'b' ? [x + d, y + h / 2] : q.s === 'l' ? [x - w / 2, y + d] : [x + w / 2, y + d], vert: q.s === 't' || q.s === 'b' };
}
/* Ruta en mm: anclajes resueltos y quiebres en ángulo recto (sale derecho del lado del equipo y entra derecho al otro) */
export function rutaMm(pts, eqMm) {
  const R = pts.map(v => Array.isArray(v) ? { pt: v, vert: null } : anclaje(v, eqMm)).filter(Boolean), out = [];
  R.forEach((b, i) => {
    if (i) { const a = R[i - 1], [ax, ay] = a.pt, [bx, by] = b.pt;
      if (Math.abs(ax - bx) > .5 && Math.abs(ay - by) > .5) out.push(a.vert === true || (a.vert === null && b.vert === false) ? [ax, by] : [bx, ay]); }
    out.push(b.pt);
  });
  return out;
}

/* Pone un conjunto en la hoja p con su esquina superior izquierda en q (px de la foto) */
export function insertarConjunto(p, cj, q) {
  const kpx = 1 / escalaSimbolos(p) * (escala(p) ? 1 : (p.tamSimb || 1));
  const P = v => [q[0] + v[0] * kpx, q[1] + v[1] * kpx], eqMm = {};
  const eqs = cj.equipos.map(e => { const [x, y] = P([e.x, e.y]); const n = { id: uid('e'), k: e.k, x, y, ang: e.ang || 0, modo: e.modo || 'real' }; if (e.mods) n.mods = e.mods; if (e.rotulo) n.rotulo = e.rotulo; if (e.modelo) n.modelo = e.modelo; if (e.mw) { n.mw = e.mw; n.mh = e.mh; } if (SIN_ETQ.has(e.k)) n.etq = { oculta: true };
    if (e.n) { const md = medidaEquipo(p, n); eqMm[e.n] = { x: e.x, y: e.y, w: md.w, h: md.h }; } return n; });
  const rts = (cj.rutas || []).map(r => ({ id: uid('r'), k: r.k, pts: rutaMm(r.pts, eqMm).map(P), tramo: r.k === 'cc' || r.k === 'subcc' ? '' : ['tie', 'riel'].includes(r.k) ? '' : 'inv-tg', etq: { oculta: true } }));
  p.equipos.push(...eqs); p.rutas.push(...rts);
  return { equipos: eqs, rutas: rts };
}
/* Guarda los equipos y canalizaciones de la hoja como un conjunto propio (en mm, desde su esquina) */
export function conjuntoDeHoja(p, nombre) {
  const mm = escalaSimbolos(p) / (escala(p) ? 1 : (p.tamSimb || 1));
  const pts = [...p.equipos.map(e => [e.x, e.y]), ...p.rutas.flatMap(r => r.pts)]; if (!pts.length) return null;
  const x0 = Math.min(...pts.map(v => v[0])) - 300 / mm, y0 = Math.min(...pts.map(v => v[1])) - 300 / mm;
  const M = v => [Math.round((v[0] - x0) * mm), Math.round((v[1] - y0) * mm)];
  return { id: 'cj' + Date.now().toString(36), nombre, vista: p.vistaEquipos || null, detalle: `${p.equipos.length} equipos · ${p.rutas.length} canalizaciones`,
    equipos: p.equipos.map(e => { const [x, y] = M([e.x, e.y]); const o = { k: e.k, x, y }; ['mods', 'rotulo', 'modelo', 'mw', 'mh', 'ang'].forEach(k => { if (e[k] != null) o[k] = e[k]; }); return o; }),
    rutas: p.rutas.map(r => ({ k: r.k, pts: r.pts.map(M) })) };
}
