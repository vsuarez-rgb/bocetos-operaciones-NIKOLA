/* ==========================================================================
   Placa de datos que va pegada en el tablero fotovoltaico: 130 × 80 mm con su tira de
   título de 9 mm, como en el «Kit Señaléticas Proyecto Fotovoltaico Base».
   Los números salen del proyecto; las casillas sin dato quedan en blanco.
   ========================================================================== */
import { calcular, calcStrings, inversorDe } from '../geom.js';
import { topologia } from '../tramos.js';

export const PLACA = { w: 13, h: 8 };   // cm
let guardado = { k: null, v: null };
/* { pmax kVA, imax A ca, iop A cc, vop V cc, vmax V cc, fase, isla } */
export function datosPlaca(hoja) {
  const p = hoja._base || hoja, k = JSON.stringify([p.inversor, p.cantInv, p.panel, p.roofs, p.strings, p.figPaneles, p.uni, p.retiro, p.zonas]);
  if (k === guardado.k) return guardado.v;
  const inv = inversorDe(p), n = Math.max(1, p.cantInv || 1), T = topologia(p), L = (p.strings || []).length ? calcStrings(p, calcular(p)).lista.filter(x => x.n) : [];
  const mayor = f => L.length ? Math.round(Math.max(...L.map(f))) : null, v = {
    pmax: Math.round(inv.kw * n) || null, imax: Math.round(inv.iac * n) || null,
    iop: mayor(x => x.P.imp * (x.st.paralelo || 1)), vop: mayor(x => x.vmp), vmax: mayor(x => x.vocFrio),
    fase: /^t/i.test(inv.fase || '') || inv.fases === 3 ? 'TRIFÁSICO' : 'MONOFÁSICO', isla: T.sg || T.offgrid ? 'SI' : 'NO'
  };
  guardado = { k, v }; return v;
}

/* Logo (assets/nikola-logo-oscuro.svg), pedido una sola vez */
let logo = null, alLlegar = new Set();
const pedirLogo = () => { if (logo || typeof Image === 'undefined') return; logo = new Image(); logo.onload = () => { hechas.clear(); alLlegar.forEach(f => f()); }; logo.src = new URL('../../assets/nikola-logo-oscuro.svg', import.meta.url).href; };
export const logoListo = () => !!logo?.naturalWidth;
export const alCargarLogo = f => { alLlegar.clear(); alLlegar.add(f); pedirLogo(); };

/* Lienzo con la placa, de un ancho cercano al que se va a ver (px): achicar mucho una imagen grande la deja con ruido */
const hechas = new Map();
export function lienzoPlaca(d, titulo, px) {
  pedirLogo();
  const W = [130, 260, 520, 1040, 1560].find(x => x >= px) || 1560, letra = !document.fonts || document.fonts.check('600 12px Montserrat'), k = JSON.stringify([d, titulo, W, letra]);
  if (hechas.has(k)) return hechas.get(k);
  if (hechas.size > 24) hechas.clear();
  const c = document.createElement('canvas'), s = W / 130; c.width = W; c.height = Math.round(80 * s);
  const g = c.getContext('2d'), F = 'Montserrat,Arial,sans-serif'; g.scale(s, s);
  const t = (txt, x, y, mm, al = 'center', peso = 500) => { g.font = `${peso} ${mm}px ${F}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(txt, x, y); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, 130, 80); g.fillStyle = g.strokeStyle = '#111'; g.lineWidth = .35;
  g.strokeRect(.2, .2, 129.6, 79.6); g.beginPath(); g.moveTo(0, 9); g.lineTo(130, 9); g.stroke();
  t(titulo, 65, 4.8, 5.4, 'center', 700);
  const X = 74.6, Y = 12.4, A = 7;
  [['POTENCIA MÁXIMA', 'Pmáx', d.pmax, '[kVA]ca'], ['CORRIENTE MÁXIMA', 'Imáx', d.imax, '[A]ca'], ['CORRIENTE DE OPERACIÓN', 'Iop', d.iop, '[A]cc'], ['TENSIÓN DE OPERACIÓN', 'Vop', d.vop, '[V]cc'], ['TENSIÓN MÁXIMA DEL SISTEMA', 'Vmáx', d.vmax, '[V]cc'],
    ['TIPO DE INSTALACIÓN:', '', d.fase], ['OPERACIÓN EN MODO ISLA:', '', d.isla]].forEach(([n, sim, v, u], j) => {
    const y = Y + A * j, m = y + A / 2 + .2; t(n, 60.5, m, 3.1, 'right'); if (sim) t(sim, 67.6, m, 3.7); g.strokeRect(X, y, 30, A);
    if (!u) { t(v, X + 15, m, 3.6); return; }
    t(u, 108, m, 3.7, 'left'); const q = v == null ? '' : String(v);
    if (q.length > 3) { t(q, X + 15, m, 5, 'center', 600); return; }   // no cabe en tres fichas
    g.beginPath(); [10, 20].forEach(x => { g.moveTo(X + x, y); g.lineTo(X + x, y + A); }); g.stroke();
    [...q.padStart(3)].forEach((z, i) => z !== ' ' && t(z, X + 5 + 10 * i, m, 5, 'center', 600));
  });
  if (logoListo()) g.drawImage(logo, 46.5, 64.6, 37, 37 * logo.naturalHeight / logo.naturalWidth);
  hechas.set(k, c); return c;
}
