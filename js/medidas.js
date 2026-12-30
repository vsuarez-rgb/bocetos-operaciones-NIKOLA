/* ==========================================================================
   Medir canalización: líneas grises para saber cuántos metros hay que pedir.
   Se dibujan en cualquier hoja con escala (planta, muro o foto) y viven en p.medidas, aparte de la canalización:
   no entran en las tablas, la caída de tensión, las normas, el DXF ni la impresión.
     { id, pts, tipo, dia, vert?, m?, nota?, de? }
     vert = metros que suben o bajan y no se ven en la foto · m = largo escrito, si la hoja no tiene escala
     de   = canalización dibujada de la que viene (ver traerMedidas)
   ========================================================================== */
import { largoReal } from './geom.js';
import { DIA_DUCTO } from './catalogo.js';
import { listaHojas, vistaHoja } from './hojas.js';
import { uid } from './util.js';

export const TIPOS_DUCTO = { emt: 'EMT galvanizado', flex: 'Flexible metálico', pvc: 'PVC gris', bco: 'PVC blanco' };
export const COL_MEDIDA = '#C3CCD3';

/* Metros sobre la foto, sin lo que sube o baja; null si la hoja no tiene escala */
export function largoTrazo(p, pts) {
  let t = 0;
  for (let i = 1; i < pts.length; i++) { const L = largoReal(p, pts[i - 1], pts[i]); if (L == null) return null; t += L / 1000; }
  return t;
}
/* Metros de una línea, con lo que sube o baja; null si falta su medida */
export function largoMedida(p, x) { const L = largoTrazo(p, x.pts) ?? (x.m > 0 ? x.m : null); return L == null ? null : L + (x.vert || 0); }

/* Total del proyecto por tipo y diámetro, sumando todas las hojas */
export function totalMedidas(P) {
  const grupos = new Map(), hojas = []; let sin = 0, total = 0;
  listaHojas(P).forEach(h => {
    const p = vistaHoja(P, h.id), L = p.medidas || []; if (!L.length) return;
    let m = 0;
    L.forEach(x => {
      const v = largoMedida(p, x); if (v == null) { sin++; return; }
      const k = `${x.tipo}|${x.dia}`, g = grupos.get(k) || { tipo: x.tipo, dia: x.dia, m: 0, n: 0 }; g.m += v; g.n++; grupos.set(k, g); m += v; total += v;
    });
    hojas.push({ id: h.id, nombre: h.nombre, m, n: L.length });
  });
  const orden = Object.keys(TIPOS_DUCTO);
  return { grupos: [...grupos.values()].sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || a.dia - b.dia), hojas, sin, total };
}

/* Trae la canalización dibujada de la hoja: tubos = [{ id, pts, tipo, dia }]. Si ya se trajo, la pone al día sin tocar el
   tipo ni lo que sube o baja; la que ya no está dibujada se quita. Las líneas hechas a mano no cambian */
export function traerMedidas(p, tubos) {
  const L = p.medidas || [], viejas = new Map(L.filter(x => x.de).map(x => [x.de, x])), r = { nuevas: 0, aldia: 0, quitadas: 0 };
  const traidas = tubos.map(t => {
    const v = viejas.get(t.id), pts = t.pts.map(q => [...q]); viejas.delete(t.id);
    if (v) { r.aldia++; return { ...v, pts, dia: t.dia }; }
    r.nuevas++; return { id: uid('m'), pts, tipo: t.tipo, dia: t.dia, de: t.id };
  });
  r.quitadas = viejas.size; p.medidas = [...L.filter(x => !x.de), ...traidas]; return r;
}
/* Canalización con ducto dibujada como línea en una hoja (la del muro: tubosMuro en muro/puente.js) */
const DUCTO_DE = { cc: 'emt', ca: 'emt', sub: 'pvc', subcc: 'pvc' };
export const tubosHoja = p => (p.rutas || []).filter(r => DUCTO_DE[r.k] && r.pts.length > 1).map(r => ({ id: r.id, pts: r.pts, tipo: DUCTO_DE[r.k], dia: r.dia || DIA_DUCTO }));
