/* ==========================================================================
   Paneles en perspectiva: los de la hoja del techo (foto de dron) puestos en
   otra foto del mismo techo. Se marcan los mismos 4 puntos en las dos fotos.
   hoja.persp = { de: id de la hoja del techo (null = principal),
                  planos: [{ techo: id o null (todos), a: 4 puntos allá, b: los mismos 4 acá }] }
   No se copian paneles: se calculan cada vez desde la hoja del techo.
   ========================================================================== */
import { calcular, escala, dirBaja, panelDe } from './geom.js';
import { vistaHoja } from './hojas.js';
import { homog } from './muro/motor.js';
import { dist, hull } from './util.js';

const cruz = (a, b, c) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
const giro = q => { const s = q.map((a, i) => Math.sign(cruz(a, q[(i + 1) % 4], q[(i + 2) % 4]))); return s.every(x => x === s[0]) ? s[0] : 0; };   // 0 = cruzado o con tres puntos en línea
/* Qué está mal en los puntos, o '' si sirven */
export function errorPuntos(pl) {
  if (!pl || pl.a.length < 4 || pl.b.length < 4) return 'faltan';
  const x = giro(pl.a), y = giro(pl.b);
  if (!x || !y) return 'Los 4 puntos tienen que formar un cuadrilátero: márcalos en orden, dando la vuelta al techo.';
  if (x !== y) return 'Los puntos están en distinto orden en las dos fotos: el 1, 2, 3 y 4 tienen que ser los mismos lugares.';
  return matriz(pl) ? '' : 'Con estos puntos no se puede calcular la perspectiva. Sepáralos más.';
}
function matriz(pl) {
  let h = homog(pl.a, pl.b); if (!h || !h.every(isFinite)) return null;
  const w = q => h[6] * q[0] + h[7] * q[1] + h[8]; if (w(pl.a[0]) < 0) h = h.map(v => -v);
  return pl.a.every(q => w(q) > 0) ? h : null;
}
/* De la planta (px de la foto del techo) a la otra foto, con altura sobre el techo. La altura sale de una focal típica
   (0,8 × el lado mayor de la foto): alcanza para levantar una estructura; los puntos sobre el techo son exactos. */
function proyector(pl, w, h, g) {
  const m = matriz(pl); if (!m) return null;
  const f = .8 * Math.max(w, h), cx = w / 2, cy = h / 2, col = j => [(m[j] - cx * m[6 + j]) / f, (m[3 + j] - cy * m[6 + j]) / f, m[6 + j]], a = col(0), b = col(1);
  const l = (Math.hypot(...a) / Math.hypot(1, g[0]) + Math.hypot(...b) / Math.hypot(1, g[1])) / 2, n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const r = [0, 1, 2].map(i => (n[i] / l + g[0] * a[i] + g[1] * b[i]) / (1 + g[0] ** 2 + g[1] ** 2)), Z = [f * r[0] + cx * r[2], f * r[1] + cy * r[2], r[2]];   // vertical hacia abajo
  return (q, alto = 0) => { const k = m[6] * q[0] + m[7] * q[1] + m[8] - Z[2] * alto; return k > 1e-9 ? [(m[0] * q[0] + m[1] * q[1] + m[2] - Z[0] * alto) / k, (m[3] * q[0] + m[4] * q[1] + m[5] - Z[1] * alto) / k, k / l] : null; };
}
/* Hoja del techo de la que salen los paneles, o null */
export function hojaTecho(p) {
  const P = p._base || p, de = p.persp?.de || null; if (de && !(P.hojas || []).some(h => h.id === de)) return null;
  return vistaHoja(P, de);
}
const memo = { k: '', v: null };
function calculo(src) {   // el dibujo se repinta mucho: el techo se recalcula solo si cambió
  const k = JSON.stringify([src.roofs, src.zonas, src.ref, src.panel, src.retiro, src.solMin, src.norte, src.drone]); if (memo.k !== k) { memo.k = k; memo.v = calcular(src); } return memo.v;
}
const ALTO = { abajo: [0, 1], arriba: [3, 2], izq: [1, 2], der: [0, 3] }, BAJO = { abajo: [3, 2], arriba: [0, 1], izq: [0, 3], der: [1, 2] };
/* Paneles listos para dibujar en la foto de p, del más lejano al más cercano:
   { q: cara de arriba, canto: contorno con el espesor, sombra, patas: [[a, b]…], corto, rel } */
export function panelesPersp(p, celdasFigura) {
  const planos = (p.persp?.planos || []).filter(x => !errorPuntos(x)), src = planos.length ? hojaTecho(p) : null; if (!src || !p.w) return [];
  const s = escala(src), R = calculo(src), out = [], mm = s ? 1 / s : 0;
  const norte = src.norte ? (src.norte.ang || 0) * Math.PI / 180 : null, sur = norte == null ? null : [-Math.sin(norte), Math.cos(norte)];
  const poner = (F, q, { sube = 0, alto = [0, 1], bajo = [3, 2], corto, rel }) => {
    const h = [0, 0, 0, 0], base = 90 * mm, esp = 35 * mm; alto.forEach(i => { h[i] = sube; });
    const cara = q.map((x, i) => F(x, base + esp + h[i])), abajo = q.map((x, i) => F(x, base + h[i])); if ([...cara, ...abajo].some(x => !x)) return;
    const d = sur || [(q[alto[0]][0] - q[bajo[0]][0]) / (dist(q[alto[0]], q[bajo[0]]) || 1), (q[alto[0]][1] - q[bajo[0]][1]) / (dist(q[alto[0]], q[bajo[0]]) || 1)];
    const sombra = q.map((x, i) => F([x[0] + d[0] * (base + h[i]) * .7, x[1] + d[1] * (base + h[i]) * .7])), xy = z => [z[0], z[1]]; if (sombra.some(x => !x)) return;
    const patas = sube > 120 * mm ? alto.map((i, n) => [F(q[i]), abajo[i], F(q[bajo[n]])]).filter(x => x.every(Boolean)).map(x => x.map(xy)) : [];
    out.push({ q: cara.map(xy), canto: hull([...cara, ...abajo].map(xy)), sombra: sombra.map(xy), patas, corto, rel, w: cara.reduce((t, x) => t + x[2], 0) });
  };
  const de = id => planos.find(x => x.techo && x.techo === id) || planos.find(x => !x.techo), proy = new Map();
  const F = (id, g) => { const pl = de(id), k = id || ''; if (!pl) return null; if (!proy.has(k)) proy.set(k, proyector(pl, p.w, p.h, g)); return proy.get(k); };
  R.panels.forEach(pn => {
    if (pn.off || pn.bad) return; const r = src.roofs[pn.ri]; if (!r) return;
    const A = dirBaja(r).ang * Math.PI / 180, tr = Math.tan((r.incl || 0) * Math.PI / 180), g = [Math.cos(A) * tr, -Math.sin(A) * tr], f = F(r.id, g); if (!f) return;
    const bl = pn.bi != null ? (r.bloques || [])[pn.bi] : null, ip = bl?.incl ?? r.inclPan, alto = ALTO[pn.baja] || ALTO.abajo, bajo = BAJO[pn.baja] || BAJO.abajo;
    const v = [pn.q[bajo[0]][0] - pn.q[alto[0]][0], pn.q[bajo[0]][1] - pn.q[alto[0]][1]];
    const sube = ip == null ? 0 : Math.max(0, Math.hypot(...v) * Math.tan(ip * Math.PI / 180) - (v[0] * g[0] + v[1] * g[1]));   // lo que se levanta el lado alto sobre el techo
    const P = panelDe(src, r);
    poner(f, pn.q, { sube, alto, bajo, corto: (bl?.orient || r.orient || 'v') === 'v', rel: P.h / P.w });
  });
  const f0 = F(null, [0, 0]); if (f0) (src.figPaneles || []).filter(f => f.tipo !== 'poly' && f.pts.length === 4).forEach(f => celdasFigura(f).forEach(q => poner(f0, q, { rel: 2 })));
  return out.sort((a, b) => b.w - a.w);
}
