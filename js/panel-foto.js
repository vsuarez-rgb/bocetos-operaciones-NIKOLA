/* ==========================================================================
   Aspecto de foto de un panel: una textura de módulo (celdas, marco, líneas de
   plata finas) que se ajusta a las 4 esquinas, también en perspectiva.
   ========================================================================== */
import { dist } from './util.js';
import { homog, ap } from './muro/motor.js';

const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const texturas = new Map();
/* Textura por número de filas de celdas, en tamaños cada vez más chicos: de lejos se usa una chica y no titila ni sale moteada */
function textura(filas) {
  if (texturas.has(filas)) return texturas.get(filas);
  const W = 512, H = Math.round(W * filas / 12 * 1.004), c = lienzo(W, H), g = c.getContext('2d');
  let semilla = 7; const azar = () => (semilla = semilla * 16807 % 2147483647) / 2147483647;
  g.fillStyle = '#B9BEC2'; g.fillRect(0, 0, W, H);                                   // marco de aluminio
  g.fillStyle = '#E3E7EA'; g.fillRect(0, 0, W, 2); g.fillRect(0, 0, 2, H); g.fillStyle = '#70787F'; g.fillRect(0, H - 2, W, 2); g.fillRect(W - 2, 0, 2, H);
  const m = 12, b = 4; g.fillStyle = '#434B55'; g.fillRect(m, m, W - 2 * m, H - 2 * m);   // fondo que se asoma entre celdas
  const x0 = m + b, cw = (W - 2 * x0) / 6, medio = 7, ch = (H - 2 * x0 - medio) / filas;
  for (let i = 0; i < filas; i++) for (let j = 0; j < 6; j++) {
    const x = x0 + j * cw + .8, y = x0 + i * ch + (i >= filas / 2 ? medio : 0) + .7, w = cw - 1.6, h = ch - 1.4, t = (azar() - .5) * 5, n = 3.5, arriba = i % 2 === 0;
    const l = g.createLinearGradient(x, y, x + w, y + h); [[0, [32, 38, 49]], [.5, [26, 32, 42]], [1, [29, 35, 46]]].forEach(([k, q]) => l.addColorStop(k, `rgb(${q.map(v => Math.round(v + t)).join()})`));
    g.beginPath();   // esquinas cortadas solo por fuera de cada par de medias celdas
    if (arriba) { g.moveTo(x + n, y); g.lineTo(x + w - n, y); g.lineTo(x + w, y + n); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.lineTo(x, y + n); }
    else { g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - n); g.lineTo(x + w - n, y + h); g.lineTo(x + n, y + h); g.lineTo(x, y + h - n); }
    g.closePath(); g.fillStyle = l; g.fill();
    g.fillStyle = 'rgba(150,168,190,.20)'; for (let k = 1; k <= 9; k++) g.fillRect(x + w * k / 10 - .35, y, .7, h);
  }
  const niveles = [c]; while (niveles[niveles.length - 1].width > 16) { const a = niveles[niveles.length - 1], d = lienzo(a.width / 2, a.height / 2), q = d.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(a, 0, 0, d.width, d.height); niveles.push(d); }
  texturas.set(filas, niveles); return niveles;
}
/* Un triángulo de la textura (s) puesto en tres puntos del dibujo (d) */
function triangulo(g, im, s, d) {
  const [[u0, v0], [u1, v1], [u2, v2]] = s, [[x0, y0], [x1, y1], [x2, y2]] = d, D = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (!D) return;
  const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / D, c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / D;
  const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / D, e = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / D;
  g.transform(a, b, c, e, x0 - a * u0 - c * v0, y0 - b * u0 - e * v0); g.drawImage(im, 0, 0);
}
/**
 * pts: 4 esquinas en el dibujo. corto: true si A–B es el lado corto del módulo (sin dato, se mide).
 * rel: largo / ancho del módulo. luz: degradado del cielo, común a todo el dibujo (así el reflejo sigue de un panel a otro).
 * lugar: punto fijo del panel en la foto; da el tono propio, que así no cambia al mover la vista.
 */
export function panelFoto(g, pts, { corto, rel = 2, luz, lugar = [0, 0] } = {}) {
  const [A, B, C, D] = pts, ab = (dist(A, B) + dist(D, C)) / 2, ad = (dist(A, D) + dist(B, C)) / 2;
  const v = corto ?? ab <= ad, q = v ? pts : [B, C, D, A], an = v ? ab : ad, la = v ? ad : ab;   // q: A–B siempre el lado corto
  if (!(an > 0 && la > 0)) return;
  const niv = textura(Math.max(12, Math.min(28, 2 * Math.round(rel * 6)))), M = g.getTransform ? g.getTransform() : { a: 1, b: 0 }, zoom = Math.hypot(M.a, M.b) || 1;
  const nec = Math.max(an, la / rel) * zoom, im = [...niv].reverse().find(c => c.width >= nec) || niv[0], W = im.width, H = im.height;
  const trazo = (p, abre) => { g.beginPath(); const c = [p.reduce((t, x) => t + x[0], 0) / p.length, p.reduce((t, x) => t + x[1], 0) / p.length];
    p.forEach((x, i) => { const L = dist(x, c) || 1, k = 1 + abre / L, z = [c[0] + (x[0] - c[0]) * k, c[1] + (x[1] - c[1]) * k]; i ? g.lineTo(z[0], z[1]) : g.moveTo(z[0], z[1]); }); g.closePath(); };
  // cuánto se aparta de un paralelogramo: sin perspectiva basta una pieza; con perspectiva, una malla
  const e = Math.hypot(q[0][0] + q[2][0] - q[1][0] - q[3][0], q[0][1] + q[2][1] - q[1][1] - q[3][1]) / 2 * zoom, n = e < .5 ? 0 : Math.min(6, Math.ceil(Math.sqrt(e / .5)));
  g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; trazo(q, 0); g.fillStyle = '#20262F'; g.fill(); g.clip();
  const h = n && homog([[0, 0], [1, 0], [1, 1], [0, 1]], q);
  if (!h) triangulo(g, im, [[0, 0], [W, 0], [0, H]], [q[0], q[1], q[3]]);
  else for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const S = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i + 1]].map(([x, y]) => [x / n, y / n]), P = S.map(([x, y]) => ap(h, x, y));
    [[0, 1, 2], [0, 2, 3]].forEach(t => { const d = t.map(k => P[k]); g.save(); trazo(d, 1.2 / zoom); g.clip(); triangulo(g, im, t.map(k => [S[k][0] * W, S[k][1] * H]), d); g.restore(); });
  }
  g.restore();
  // vidrio: reflejo del cielo, y un tono apenas distinto en cada panel
  trazo(q, 0); if (luz) { g.fillStyle = luz; g.fill(); }
  const t = Math.abs(Math.sin(Math.round(lugar[0]) * 12.9898 + Math.round(lugar[1]) * 78.233)); g.fillStyle = `rgba(${t > .5 ? '185,205,230' : '0,4,12'},${(Math.abs(t - .5) * .06).toFixed(3)})`; g.fill();
}
/* Reflejo del cielo para todo el dibujo (x, y, ancho y alto de la foto en pantalla) */
export function luzCielo(g, x, y, w, h) {
  const l = g.createLinearGradient(x, y, x + w * .7, y + h);
  [[0, .26], [.3, .14], [.5, .22], [.75, .10], [1, .18]].forEach(([k, a]) => l.addColorStop(k, `rgba(172,188,208,${a})`)); return l;
}
