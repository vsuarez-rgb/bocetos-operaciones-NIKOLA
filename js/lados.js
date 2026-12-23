/* Largo y ángulo de los lados de una figura, como en AutoCAD.
   Coordenadas de la hoja en px con la Y hacia abajo. El ángulo es el de AutoCAD: 0° hacia la derecha,
   positivo en contra del reloj (tal como se ve en pantalla), de 0 a 360.

   Dos maneras de cambiar un lado (del punto inicial «a» al final «b»; «a» queda siempre fijo):
   · 'estirar'  figura cerrada: como ESTIRAR (STRETCH) de AutoCAD. Todo lo que queda más allá de la mitad del lado,
                medido en su dirección, se corre lo que cambia el largo. Un rectángulo sigue siendo rectángulo y los lados
                paralelos se alargan lo mismo. Cambiar el ángulo gira la figura entera en torno a «a».
                línea abierta: el resto de la línea (desde «b») se mueve y gira con el lado, sin cambiar su forma.
   · 'esquina'  solo se mueve «b»; el lado siguiente se ajusta. */
const R = Math.PI / 180;
const EPS = 1e-9;

/** Ángulo AutoCAD (0–360) de la dirección a → b. */
export const anguloDe = (a, b) => { const g = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) / R; return Math.abs(g) < EPS ? 0 : ((g % 360) + 360) % 360; };
/** Vector unitario (en px, Y hacia abajo) para un ángulo AutoCAD. */
export const dirDe = ang => [Math.cos(ang * R), -Math.sin(ang * R)];
/** Punto a una distancia y ángulo (AutoCAD) de «a». */
export const puntoPolar = (a, L, ang) => { const d = dirDe(ang); return [a[0] + d[0] * L, a[1] + d[1] * L]; };
/** Gira «p» en torno a «c» t grados en contra del reloj (en pantalla). */
export function girarPunto(p, c, t) {
  const cs = Math.cos(t * R), sn = Math.sin(t * R), x = p[0] - c[0], y = -(p[1] - c[1]);
  return [c[0] + x * cs - y * sn, c[1] - (x * sn + y * cs)];
}
/** Diferencia de ángulos llevada a (-180, 180]. */
export const difAng = (a, b) => { let d = ((a - b) % 360 + 360) % 360; if (d > 180) d -= 360; return d; };

/** Cambia el lado i (de pts[i] a pts[i+1]) al largo y/o ángulo pedidos. Devuelve { pts, giro } (giro en grados,
    en contra del reloj, que se aplicó a lo que gira; 0 si no giró nada). No modifica la lista recibida. */
export function cambiarLado(pts, i, cerrada, { largo, ang, modo = 'estirar' } = {}) {
  const n = pts.length, j = (i + 1) % n, a = pts[i], b = pts[j];
  const L0 = Math.hypot(b[0] - a[0], b[1] - a[1]), A0 = anguloDe(a, b);
  const L = largo != null ? largo : L0, A = ang != null ? ang : A0, giro = ang != null ? difAng(A, A0) : 0;
  if (!(L > EPS)) return { pts: pts.map(p => [...p]), giro: 0 };
  if (modo === 'esquina' || L0 < EPS) { const out = pts.map(p => [...p]); out[j] = puntoPolar(a, L, A); return { pts: out, giro: 0 }; }
  const u = [(b[0] - a[0]) / L0, (b[1] - a[1]) / L0], k = L - L0;
  if (!cerrada) {   // línea abierta: lo que viene después de «a» se mueve y gira como un solo cuerpo
    const v = dirDe(A);
    return { pts: pts.map((p, q) => { if (q <= i) return [...p]; const g = girarPunto(p, a, giro); return [g[0] + v[0] * k, g[1] + v[1] * k]; }), giro };
  }
  const corte = ((a[0] + b[0]) * u[0] + (a[1] + b[1]) * u[1]) / 2, tolC = Math.max(1e-6, L0 * 1e-9);
  let out = pts.map(p => (p[0] * u[0] + p[1] * u[1] > corte + tolC ? [p[0] + u[0] * k, p[1] + u[1] * k] : [...p]));
  if (giro) out = out.map(p => girarPunto(p, a, giro));
  return { pts: out, giro };
}

/* ¿Se cruzan los segmentos p1p2 y p3p4 (sin contar que se toquen en un extremo)? */
function cruzan(p1, p2, p3, p4) {
  const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = o(p3, p4, p1), d2 = o(p3, p4, p2), d3 = o(p1, p2, p3), d4 = o(p1, p2, p4);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}
/** Una figura cerrada que se cruza a sí misma (después de achicar demasiado un lado, por ejemplo). */
export function seCruza(pts) {
  const n = pts.length; if (n < 4) return false;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;   // lados vecinos (el último con el primero)
    if (cruzan(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
  }
  return false;
}
