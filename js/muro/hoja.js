/* ==========================================================================
   Datos del muro de una hoja (p.muro y p.fotosEq): crearlo, escala, nivel de piso y
   fotos reales de equipos. Sin pantalla: lo usan el editor, las normas y el informe.
   ========================================================================== */
import { uid } from '../util.js';
import { MURO_NUEVO, proyMuro } from './motor.js';
import { escala } from '../geom.js';

/* ---------- Datos de la hoja ---------- */
/* Una hoja es de muro si ya tiene equipos en el muro, o si es una «Zona de equipos» sin equipos ni líneas de los de antes.
   Las hojas de proyectos existentes se abren como siempre. */
export const esHojaMuro = (p, tipo) => !!p.muro?.items.length || (tipo === 'equipos' && !p.equipos.length && !p.rutas.length);
const mover = (m, dx, dy) => { m.items.forEach(i => { i.x += dx; i.y += dy; }); m.cond.forEach(c => [c.a, c.b].forEach(e => { if (e.x !== undefined) { e.x += dx; e.y += dy; } })); m.cond.forEach(c => { if (c.w) c.w = c.w.map(q => [q[0] + dx, q[1] + dy]); }); };
/* Deja el muro listo para usarse: lo crea con la foto y, si la escala es una línea, arma el rectángulo de la foto completa */
export function asegurarMuro(p) {
  if (!p.img || !p.w) return null;
  const m = p.muro ||= { ...MURO_NUEVO(), foto: uid('f'), modoEsc: escala(p) ? 'linea' : 'esquinas', ...(p.suelo != null ? { piso: [p.w / 2, p.suelo] } : {}) };
  if (p.suelo != null) delete p.suelo;   // en el muro el piso va en m.piso
  /* Nombres y medidas eran dos botones de todo el muro; ahora van por equipo, en «Cotas, etiquetas y textos». Se conserva lo que se veía */
  if (m.lay && 'nom' in m.lay) {
    m.items.forEach(i => { const caja = i.k === 'caja'; if (!m.lay.nom || caja) i.etq = { ...i.etq, oculta: true }; i.verMed = !!m.lay.dim && !caja; });
    delete m.lay.nom; delete m.lay.dim;
  }
  if (!m.quad) m.quad = esquinas(p);
  if (m.modoEsc === 'linea') {
    const s = escala(p); m.cal = !!s;
    if (s) {
      m.cw = p.w * s / 10; m.ch = p.h * s / 10; m.quad = [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]];
      if (m.org) { mover(m, m.org[0] * s / 10, m.org[1] * s / 10); delete m.org; }   // venía de 4 esquinas: los equipos siguen donde estaban
    }
  }
  return m;
}
const esquinas = p => [[p.w * .2, p.h * .2], [p.w * .8, p.h * .2], [p.w * .8, p.h * .8], [p.w * .2, p.h * .8]];
/* Foto nueva en la hoja: los equipos quedan, la escala se vuelve a ajustar */
export function fotoNuevaMuro(p) { const m = p.muro; if (m) { Object.assign(m, { foto: uid('f'), quad: esquinas(p), cal: false }); delete m.piso; if (m.L) armarL(p, m.L.lado); } }
/* Segundo muro en L (ver motor.js): lado = 'der', 'izq' o '' para volver a uno. Hay que ajustar las esquinas en la foto antes de seguir */
function armarL(p, lado) {
  const m = p.muro, W = p.w, A = p.h, der = lado === 'der', arista = () => der ? [m.quad[1], m.quad[2]] : [m.quad[0], m.quad[3]];
  const libre = () => { const x = arista().map(q => q[0]); return der ? W - Math.max(...x) : Math.min(...x); };
  if (!m.cal || libre() < W * .12) m.quad = der ? [[W * .1, A * .15], [W * .5, A * .22], [W * .5, A * .78], [W * .1, A * .85]] : [[W * .5, A * .22], [W * .9, A * .15], [W * .9, A * .85], [W * .5, A * .78]];
  const dx = Math.min(W * .4, libre() * .8) * (der ? 1 : -1); m.L = { lado, cw: m.L?.cw || 200, q: arista().map(q => [q[0] + dx, q[1]]) }; m.cal = false;
}
export function cambiarMuros(p, lado) { const m = p.muro; if (!lado) delete m.L; else { armarL(p, lado); delete m.esq; } }
export function cambiarEscala(p, modo) {
  const m = p.muro; if (!m || m.modoEsc === modo) return;
  if (m.piso === 'base') { const h = proyMuro(m); if (h) m.piso = h.aFoto(m.cw / 2, m.ch); else delete m.piso; }   // el piso es un lugar de la foto: no cambia con el rectángulo
  if (modo === 'esquinas' && m.cal) {   // de la línea a las esquinas: el rectángulo parte con la misma escala
    const dx = m.cw * .2, dy = m.ch * .2; m.quad = esquinas(p); m.cw *= .6; m.ch *= .6; mover(m, -dx, -dy);
    m.cw = Math.round(m.cw * 10) / 10; m.ch = Math.round(m.ch * 10) / 10;
  } else if (modo === 'esquinas') { m.quad = esquinas(p); m.cw = 300; m.ch = 230; }
  else { delete m.L; if (m.cal && m.items.length) m.org = [...m.quad[0]]; m.cal = false; }
  m.modoEsc = modo; asegurarMuro(p);
}
/* Holgura del fabricante (mm) → [izq, der, arriba, abajo] en cm. LC0 y MAP0 no la traen: queda la del motor */
export const holgura = L => L && [L.lados, L.arriba, L.abajo].every(v => v != null) ? [L.lados / 10, L.lados / 10, L.arriba / 10, L.abajo / 10] : null;

/* Fotos reales de equipos: el historial no guarda imágenes, así que se reponen desde aquí al deshacer */
const FOTOS = new Map();
const cadaHoja = P => [P, ...(P.hojas || [])];
export function recordarFotos(P) { cadaHoja(P).forEach(h => Object.entries(h.fotosEq || {}).forEach(([id, f]) => { if (f.img) FOTOS.set(id, f.img); })); }
export function reponerFotos(P) { cadaHoja(P).forEach(h => Object.entries(h.fotosEq || {}).forEach(([id, f]) => { if (!f.img && FOTOS.has(id)) f.img = FOTOS.get(id); })); }
/* Al abrir el proyecto (todavía sin historial) se sacan las que ningún equipo usa */
export function limpiarFotos(P) { FOTOS.clear(); cadaHoja(P).forEach(h => { if (h.fotosEq) for (const id in h.fotosEq) if (!(h.muro?.items || []).some(i => i.fotoId === id)) delete h.fotosEq[id]; }); recordarFotos(P); }
