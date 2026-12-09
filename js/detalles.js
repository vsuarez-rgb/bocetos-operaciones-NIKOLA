/* ==========================================================================
   Dibujos predeterminados de la propuesta (página «Montaje y tipo de anclaje»),
   sacados tal cual del DWG de Ops «Planos - Proyecto - LastUpdate.dwg» (espacio
   modelo) y guardados como SVG en assets/detalles/.

   Una imagen del informe con `auto` muestra solo el dibujo que corresponde al
   proyecto mientras no se le suba una imagen propia:
     auto: 'estructura' · paneles con inclinación propia (estructura) → corte A-A con bases ajustables;
                          paneles sobrepuestos al techo → nada (queda para subir una foto)
     auto: 'tablero'    · monofásico / trifásico, con SAVE mono o tri (cargador EV de más de 7,4 kW = tri)
     auto: 'anclaje'    · según la cubierta del paso Techos: tipo L, perno doble hilo o abrazadera SFS;
                          la losa no tiene dibujo en el DWG: se usa el corte propio de js/anclajes.js
   `b.detalle` elige uno a mano: '' = automático, una clave de DETALLES o 'ninguno'.
   ========================================================================== */
import { datosTablero } from './lamina.js';
import { anclajeSVG, cubiertaDe } from './anclajes.js';

const A = n => `assets/detalles/${n}.svg`;
export const DETALLES = {
  estructura: { 'estructura-inclinada': 'Estructura inclinada · corte A-A (bases ajustables)' },
  tablero: {
    'tablero-mono': 'Tablero monofásico', 'tablero-mono-save-mono': 'Tablero monofásico con SAVE mono',
    'tablero-tri': 'Tablero trifásico', 'tablero-tri-save-mono': 'Tablero trifásico con SAVE mono', 'tablero-tri-save-tri': 'Tablero trifásico con SAVE tri'
  },
  anclaje: { 'anclaje-l': 'Anclaje tipo L (mediterránea, zinc, asfáltica)', 'anclaje-perno': 'Perno doble hilo (teja chilena, de cemento)', 'anclaje-sfs': 'Abrazadera SFS (emballetado)', 'anclaje-losa': 'Losa · placa con anclaje químico (esquema propio)' }
};
export const NOMBRE_AUTO = { estructura: 'Esquema de montaje', tablero: 'Frente del tablero', anclaje: 'Detalle del anclaje' };
const ANCLAJE_DE = { mediterranea: 'anclaje-l', zinc: 'anclaje-l', asfaltica: 'anclaje-l', chilena: 'anclaje-perno', cemento: 'anclaje-perno', emballetado: 'anclaje-sfs', losa: 'anclaje-losa' };

/* ¿Hay paneles con inclinación propia (estructura) en algún techo o bloque? */
export const hayEstructura = p => (p.roofs || []).some(r => r.closed && (r.inclPan != null || (r.bloques || []).some(b => b.incl != null)));

const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };
/* Clave del dibujo que le toca al proyecto ('' = ninguno) */
export function detalleDe(p, R, SI, auto) {
  if (auto === 'estructura') return hayEstructura(p) ? 'estructura-inclinada' : '';
  if (auto === 'anclaje') return ANCLAJE_DE[cubiertaDe(p, '')] || '';
  if (auto === 'tablero') {
    const d = datosTablero(p, R, SI), tri = d.fase === 'Trifásico', ev = d.topo.ev;
    if (!ev) return tri ? 'tablero-tri' : 'tablero-mono';
    return tri ? ((num(d.evKw?.v) || 0) > 7.4 ? 'tablero-tri-save-tri' : 'tablero-tri-save-mono') : 'tablero-mono-save-mono';
  }
  return '';
}
/* HTML del dibujo de un bloque imagen con `auto` (sin imagen subida), o '' si no le toca ninguno */
export function detalleHTML(p, R, SI, b) {
  const k = b.detalle === 'ninguno' ? '' : (b.detalle || detalleDe(p, R, SI, b.auto));
  if (!k) return '';
  if (k === 'anclaje-losa') return anclajeSVG('losa');
  return `<img class="bq-img" src="${A(k)}" alt="" style="object-fit:contain">`;
}
