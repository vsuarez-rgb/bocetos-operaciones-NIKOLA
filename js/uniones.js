/* ==========================================================================
   Uniones entre tubos: T cuando uno parte de la mitad de otro, codo o copla cuando
   sigue desde un extremo suelto. Solo geometría: lo usan el muro (motor.js, en cm)
   y las demás hojas (render.js, en px de pantalla).
   ========================================================================== */
const largo = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const hacia = (a, b) => { const l = largo(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const mas = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s];

/* Punto de la línea más cercano a w: { p, j: tramo, d: distancia } */
export function enLinea(pts, w) {
  let r = null;
  for (let j = 0; j < pts.length - 1; j++) {
    const a = pts[j], b = pts[j + 1], vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((w[0] - a[0]) * vx + (w[1] - a[1]) * vy) / L)) : 0;
    const p = [a[0] + vx * t, a[1] + vy * t], d = largo(p, w); if (!r || d < r.d - 1e-9) r = { p, j, d };
  }
  return r;
}

/* Piezas que tapan cada unión.
   T: tubos { pts, R }.  J: uniones { b, kb, h, kh }: el extremo kb ('a' o 'b') del tubo b parte del tubo h; kh = extremo de h, o nada si es a mitad de camino.
   Devuelve { pts: recorridos ya recortados donde va un codo, piezas: [{ tipo: 'te' | 'codo' | 'copla', b, h, p, tubos: [{ pts, R }] }] } */
export function unir(T, J, curva = 4.2) {
  const pts = T.map(t => t.pts.map(q => [...q])), piezas = [], fin = (P, k) => k === 'a' ? [P[0], P[1]] : [P[P.length - 1], P[P.length - 2]];
  const enPunta = u => J.filter(v => v.h === u.h && v.kh === u.kh).length;
  J.forEach(u => {
    const B = T[u.b], H = T[u.h]; if (B.pts.length < 2 || H.pts.length < 2) return;
    const [p, b1] = fin(B.pts, u.kb), bd = hacia(p, b1), lb = largo(p, b1); let ini, d, atras, adelante;
    if (u.kh) {
      const [e, h1] = fin(H.pts, u.kh), lh = largo(e, h1), c = (d = hacia(e, h1))[0] * bd[0] + d[1] * bd[1]; ini = e;
      if (enPunta(u) === 1) {
        const R = Math.max(B.R, H.R);
        if (c < -.97) { const s = Math.min(R * 1.8, lh, lb); piezas.push({ ...u, tipo: 'copla', p: e, tubos: [{ pts: [mas(e, d, s), mas(e, bd, s)], R: R * 1.16 }] }); return; }
        if (c < .8) {
          const s = Math.min(R * curva * 2, lh * .45, lb * .45), x = mas(e, d, s), y = mas(e, bd, s), g = Math.min(R * 1.4, s * .3);
          const corta = (P, k, q) => { P[k === 'a' ? 0 : P.length - 1] = q; }; corta(pts[u.h], u.kh, x); corta(pts[u.b], u.kb, y);
          piezas.push({ ...u, tipo: 'codo', p: e, tubos: [{ pts: [x, e, y], R }, { pts: [mas(x, d, g), mas(x, d, -g)], R: R * 1.16 }, { pts: [mas(y, bd, g), mas(y, bd, -g)], R: R * 1.16 }] }); return;
        }
      }
      atras = lh; adelante = B.R * 1.16;   // varios tubos en el mismo extremo: T, sin nada más allá
    } else {
      const q = enLinea(H.pts, p), a = H.pts[q.j], z = H.pts[q.j + 1]; ini = q.p; d = hacia(a, z); atras = largo(q.p, z); adelante = largo(q.p, a);
    }
    const s = B.R * 1.16 + H.R * 1.6;
    piezas.push({ ...u, tipo: 'te', p: ini, tubos: [{ pts: [ini, mas(ini, bd, Math.min(H.R * 1.16 + B.R * 1.8, lb))], R: B.R * 1.16 }, { pts: [mas(ini, d, Math.min(s, atras)), mas(ini, d, -Math.min(s, adelante))], R: H.R * 1.16 }] });
  });
  return { pts, piezas };
}

/* Uniones de líneas sueltas, por cercanía: un extremo que toca otro tubo del mismo circuito. T: { pts, R, g: circuito } */
export function tocan(T) {
  const J = [];
  T.forEach((t, b) => ['a', 'b'].forEach(kb => {
    const p = kb === 'a' ? t.pts[0] : t.pts[t.pts.length - 1]; let r = null;
    T.forEach((o, h) => {
      if (h === b || o.g !== t.g) return; const tol = Math.max(o.R, t.R, 1);
      const kh = ['a', 'b'].find(k => largo(k === 'a' ? o.pts[0] : o.pts[o.pts.length - 1], p) <= tol);
      if (kh) { if (h < b && !r?.kh) r = { b, kb, h, kh }; return; }   // entre dos extremos, la unión es una sola
      if (!r && enLinea(o.pts, p).d <= tol) r = { b, kb, h };
    });
    if (r) J.push(r);
  }));
  return J;
}
