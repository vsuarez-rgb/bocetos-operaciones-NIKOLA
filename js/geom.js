/* ==========================================================================
   Cálculos: escala, paneles por techo (automático y por bloques), strings,
   largos de canalización y caídas de tensión.
   Todas las coordenadas del proyecto están en px de la foto; la escala
   (mm por px) sale de la línea de referencia del paso 1.
   ========================================================================== */
import { PANELES, INVERSORES, ZONAS, GAP_FILA, GAP_COL, SOL_MIN, T_MIN, CANAL, EQUIPOS, OTROS_EMAT, modeloPorId } from './catalogo.js';
import { dist, rotP, centroid, polyArea, pointInPoly, convexOverlap, distSeg, lerp, polyLen } from './util.js';
import { muroAFoto, inv3, ap, proyMuro } from './muro/motor.js';
import { seccionFicha } from './fuente-datos.js';

export const escala = p => p.ref && p.ref.mm ? p.ref.mm / dist(p.ref.a, p.ref.b) : null;          // mm por px
/* Largo real (mm) entre dos puntos de la foto, o null si la hoja no tiene medida. En un muro calibrado por sus 4 esquinas
   se mide sobre el muro, corrigiendo la perspectiva; en las demás hojas, con la línea de referencia. */
export function largoReal(p, a, b) {
  const m = p.muro;
  if (m?.cal && m.L) { const h = proyMuro(m); if (!h) return null; const A = h.aMuro(...a), B = h.aMuro(...b), L = Math.hypot(A[0] - B[0], A[1] - B[1]) * 10; return Number.isFinite(L) ? L : null; }   // dos muros: se mide siguiendo la esquina
  if (m?.cal && m.quad && m.modoEsc !== 'linea') { const h = muroAFoto(m), i = h && inv3(h);
    if (i) { const A = ap(i, ...a), B = ap(i, ...b), L = Math.hypot(A[0] - B[0], A[1] - B[1]) * 10; return A[2] * B[2] > 0 && Number.isFinite(L) ? L : null; } }
  const s = escala(p); return s ? dist(a, b) * s : null;
}
export function droneGSD(p) { const d = p.drone; if (!d || !d.alt || !d.f35) return null; const H = (d.alt - (d.roofH || 0)) * 1000; if (H <= 0) return null; return H * 36 / (d.f35 * (d.fullW || p.w)); }
export const panelDe = (p, r) => PANELES.find(x => x.id === ((r && r.panel) || p.panel)) || PANELES[0];
export const inversorDe = p => INVERSORES.find(x => x.id === p.inversor) || INVERSORES[0];
/* Hacia dónde baja la pendiente del techo. r.bajaAng: ángulo de AutoCAD en el dibujo (0° = derecha, en contra del reloj),
   en cualquier dirección. Sin él, r.baja ('abajo' | 'arriba' | 'izq' | 'der') respecto de las filas de paneles (proyectos
   antiguos). Devuelve el vector unitario en el sistema de las filas (Y hacia abajo), su nombre más cercano y el ángulo. */
const VEC_BAJA = { abajo: [0, 1], arriba: [0, -1], izq: [-1, 0], der: [1, 0] };
export function dirBaja(r) {
  const a = (r.ang || 0) * Math.PI / 180;
  let lx, ly, ang;
  if (r.bajaAng != null) { const A = r.bajaAng * Math.PI / 180, vx = Math.cos(A), vy = -Math.sin(A); lx = vx * Math.cos(a) + vy * Math.sin(a); ly = -vx * Math.sin(a) + vy * Math.cos(a); ang = ((r.bajaAng % 360) + 360) % 360; }
  else { [lx, ly] = VEC_BAJA[r.baja] || VEC_BAJA.abajo; const vx = lx * Math.cos(a) - ly * Math.sin(a), vy = lx * Math.sin(a) + ly * Math.cos(a); ang = ((Math.atan2(-vy, vx) * 180 / Math.PI) % 360 + 360) % 360; }
  const nombre = Math.abs(ly) >= Math.abs(lx) ? (ly < 0 ? 'arriba' : 'abajo') : (lx < 0 ? 'izq' : 'der');
  return { lx, ly, nombre, ang, desfase: Math.asin(Math.min(1, Math.min(Math.abs(lx), Math.abs(ly)))) * 180 / Math.PI };
}
export const bajaDe = r => dirBaja(r).nombre;

/* Medida en planta (mm) de un equipo dibujado: la del modelo elegido o la del símbolo.
   El inversor usa el modelo del proyecto. En planta se ve ancho × prof (lo que sobresale del muro). */
/* Escala para dibujar los equipos: la real o, si la hoja no tiene referencia, una aproximada
   (la foto mide unos 6 m de ancho) para que los símbolos se vean de un tamaño razonable. */
export const escalaSimbolos = p => escala(p) || (p.w ? 6000 / p.w : 10);
/* Vista de los equipos en la hoja: 'planta' (desde arriba: ancho × profundidad) o 'elevacion' (de frente,
   como en la zona de equipos: ancho × alto). Las hojas "Zona de equipos" van de frente si no se eligió otra. */
export const vistaEq = p => p.vistaEquipos || (p.tipoHojaPrincipal === 'equipos' && !p._esHoja ? 'elevacion' : 'planta');
/* Modo del equipo: el elegido; si no tiene, los de hojas de frente (zona de equipos) son reales y el resto símbolos */
export const esReal = (p, e) => { const Q = EQUIPOS[e.k] || {}; return Q.soloReal ? true : Q.soloRef ? false : e.modo ? e.modo === 'real' : vistaEq(p) === 'elevacion'; };
export const simboloCuadrado = (p, e) => !esReal(p, e) && !['marca', 'libre'].includes(e.k);
export function medidaEquipo(p, e) {
  if (simboloCuadrado(p, e)) { const lado = e.mw > 0 ? e.mw : e.k === 'sm' ? 150 : 300; return { w: lado, h: lado, modelo: null, simbolo: true }; }
  if (e.mw > 0 && e.mh > 0) return { w: e.mw, h: e.mh, modelo: null, propia: true };      // medida escrita a mano (p. ej. la caja de derivación real)
  const frente = esReal(p, e) || vistaEq(p) === 'elevacion', Q = EQUIPOS[e.k] || EQUIPOS.inv;   // los reales van de frente: ancho × alto
  if (e.k === 'inv') { const I = inversorDe(p); return { w: I.ancho || Q.w, h: frente ? (I.alto || Q.a) : (I.prof || Q.h), modelo: I.modelo }; }
  /* Modelo: base EMAT o Mis equipos; si el equipo guardado no está en este navegador, se usa la copia
     de sus medidas que quedó en el proyecto (e.modeloDatos) */
  const M = e.modelo && (modeloPorId(e.modelo) || e.modeloDatos);
  /* Batería en torre: módulo de potencia arriba (S0 = 240 mm, S1 = 150 mm) + n módulos; la torre del modelo si está tabulada */
  if (e.k === 'bat') { const mods = Math.max(1, e.mods || 3), wB = (M && M.ancho) || Q.w, alto = (M && M.torre && M.torre[mods]) || ((M && M.potencia != null ? M.potencia : 240) + mods * ((M && M.alto) || Q.a));
    return { w: wB, h: frente ? alto : ((M && M.prof) || Q.h), modelo: M ? M.modelo : null, mods }; }
  if (e.k === 'bpc') { const L = (M && M.alto) || Q.w; return { w: L, h: frente ? ((M && M.prof) || Q.a) : ((M && M.ancho) || Q.h), modelo: M ? M.modelo : null }; }
  if (M && M.ancho) return { w: M.ancho, h: frente ? (M.alto || M.prof) : (M.prof || M.alto), modelo: M.modelo };
  return { w: Q.w, h: frente ? (Q.a || Q.h) : Q.h, modelo: null };
}
/* Tamaño de un equipo en px de la foto. Con escala es el real; sin escala es aproximado y se puede
   agrandar o achicar: el de toda la hoja (p.tamSimb) por el de cada equipo (e.f). */
export function tamEquipoPx(p, e) {
  const md = medidaEquipo(p, e), s = escala(p);
  if (s) return { w: md.w / s, h: md.h / s, md };
  const f = (p.tamSimb || 1) * (e.f || 1), sE = escalaSimbolos(p);
  return { w: md.w / sE * f, h: md.h / sE * f, md };
}
/* Alto de un texto en px de la foto: en mm reales si hay escala; si no, relativo al ancho de la foto */
export function altoTextoPx(p, t) {
  const s = escala(p);
  return s ? (t.h || 400) / s : (p.w || 1000) / 70 * (t.f || 1) * (p.tamSimb || 1);
}
/* Protección normalizada inmediatamente superior a una corriente. */
const STD = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400];
export const protStd = i => STD.find(x => x >= i - 1e-6) || Math.ceil(i);

/* Zona como polígono (rectángulo o elipse de 32 lados, girada en su centro). */
export function zonaPoly(e) {
  const c = [e.x + e.w / 2, e.y + e.h / 2], a = (e.ang || 0) * Math.PI / 180;
  const p = e.forma === 'circ'
    ? Array.from({ length: 32 }, (_, i) => { const t = i * Math.PI / 16; return [c[0] + Math.cos(t) * e.w / 2, c[1] + Math.sin(t) * e.h / 2]; })
    : [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]];
  return a ? p.map(q => rotP(q, c, a)) : p;
}

/* Medidas de un techo en su sistema girado (donde los paneles quedan derechos). La foto cenital
   "aplasta" el techo inclinado: en el sentido de la pendiente un panel se ve × cos(incl). */
/* El techo y los paneles pueden tener inclinaciones distintas:
     r.incl     · inclinación del techo (área real, retiro al borde)
     r.inclPan  · inclinación de los paneles (estructura); vacía = sobrepuestos al techo (misma inclinación)
   La foto cenital "aplasta" lo inclinado: un largo L en el sentido de la pendiente se ve L·cos(incl). */
/* Retiro al borde (mm): el general del proyecto (p.retiro) para todos los techos, salvo los que tienen uno propio
   (r.retiroPropio + r.setback). Proyectos antiguos sin general: el de cada techo, como antes. */
export const retiroGeneral = p => p.retiro ?? (p.roofs.find(r => !r.retiroPropio && r.setback != null) || {}).setback ?? 400;
export const retiroDe = (p, r) => r.retiroPropio ? (r.setback ?? 400) : (p.retiro ?? r.setback ?? 400);
export const inclPanelesDe = r => r.inclPan != null ? r.inclPan : (r.incl || 0);
/* Paneles en estructura (con inclinación propia), orientados al norte como en Chile: el lado bajo mira al norte y la
   sombra cae al sur. A = giro del bloque o del techo (rad). Devuelve el lado (en el sistema girado) que mira al norte,
   o null si el dibujo no tiene norte. El norte apunta a (sen n, −cos n) en la foto (ver dibujarNorte). */
export function bajaNorte(p, A) {
  if (!p.norte) return null;
  const n = (p.norte.ang || 0) * Math.PI / 180, nx = Math.sin(n), ny = -Math.cos(n);
  const lx = nx * Math.cos(A) + ny * Math.sin(A), ly = -nx * Math.sin(A) + ny * Math.cos(A);
  return Math.abs(ly) >= Math.abs(lx) ? (ly < 0 ? 'arriba' : 'abajo') : (lx < 0 ? 'izq' : 'der');
}
export function geomTecho(p, r, s) {
  const P = panelDe(p, r), a = (r.ang || 0) * Math.PI / 180, c = centroid(r.poly), rad = Math.PI / 180;
  const inclPan = r.inclPan ?? null, bajaP = (inclPan != null && (r.bajaPan || (r.alNorte !== false && bajaNorte(p, a)))) || bajaDe(r);
  const D = dirBaja(r), tb = Math.tan((r.incl || 0) * rad), vert = ['abajo', 'arriba'].includes(bajaP), csP = inclPan != null ? Math.cos(inclPan * rad) : 1;
  // en planta el techo se ve acortado a lo largo de su pendiente, vaya hacia donde vaya: largo real = largo en planta · √(1 + (tan β · cos θ)²)
  const fxT = s * Math.hypot(1, tb * D.lx), fyT = s * Math.hypot(1, tb * D.ly);
  const fx = inclPan != null ? (vert ? s : s / csP) : fxT, fy = inclPan != null ? (vert ? s / csP : s) : fyT;
  const o = r.orient || 'v', wmm = o === 'v' ? P.w : P.h, hmm = o === 'v' ? P.h : P.w;
  return { P, a, c, s, fx, fy, fxT, fyT, inclPan, vert, o, wmm, hmm, baja: bajaP, pw: wmm / fx, ph: hmm / fy, gx: GAP_COL / fx };
}
/* Sombra entre filas inclinadas: d = b·sen(γ+β)/sen γ − b·cos β (redondeado al cm). */
export function sombraMm(b, beta, gamma) { const B = beta * Math.PI / 180, G = gamma * Math.PI / 180; return Math.ceil((b * Math.sin(G + B) / Math.sin(G) - b * Math.cos(B)) / 10) * 10; }
export function geomBloque(p, G, b) {
  const o = b.orient || G.o, otra = o !== G.o, wB = otra ? G.hmm : G.wmm, hB = otra ? G.wmm : G.hmm;
  // inclinación del bloque: la suya, o la de los paneles del techo; sin ninguna, sobrepuesto al techo
  const inc = b.incl != null ? b.incl : G.inclPan, propia = inc != null, aB = b.ang != null ? b.ang * Math.PI / 180 : G.a;
  // con inclinación propia, la pendiente y la sombra salen del norte (salvo que se apague: b.alNorte === false)
  const baja = b.baja || (propia && inc > 0 && b.alNorte !== false && bajaNorte(p, aB)) || G.baja, vert = ['abajo', 'arriba'].includes(baja);
  let fx = G.fx, fy = G.fy;
  if (propia) { const cs = Math.cos(inc * Math.PI / 180); fx = vert ? G.s : G.s / cs; fy = vert ? G.s / cs : G.s; }
  const sombra = propia && inc > 0 && b.sombra !== false ? sombraMm(vert ? hB : wB, inc, p.solMin ?? SOL_MIN) : null;
  const pw = wB / fx, ph = hB / fy;
  const sep = (sombra != null && vert ? sombra : (b.sep ?? GAP_FILA)) / (propia ? G.s : fy);
  const gx = (sombra != null && !vert ? sombra : GAP_COL) / (propia ? G.s : fx);
  return { sep, pw, ph, o, gx, sombra, wB, hB, baja, a: aB, BW: b.c * pw + (b.c - 1) * gx, BH: b.f * ph + (b.f - 1) * sep };
}
export const girarV = (d, a) => [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)];

/* Paneles de todo el proyecto. Cada panel: {q (4 esquinas), key, rid, ri, bi?, off, bad} */
/* Paneles dibujados a mano que se suman al proyecto (fig.contar): grilla = filas × columnas, o la cantidad escrita.
   Del proyecto completo se cuentan los de todas las hojas; de una hoja, solo los suyos. */
export const nPanelesFig = f => f.n != null ? f.n : (f.tipo === 'grid' || f.pts.length === 4) && f.tipo !== 'poly' ? (f.f || 1) * (f.c || 1) : 0;
export function panelesDibujados(p) {
  const figs = p._esHoja ? (p.figPaneles || []) : [...(p.figPaneles || []), ...(p.hojas || []).flatMap(h => h.figPaneles || [])];
  let n = 0, wp = 0; figs.filter(f => f.contar).forEach(f => { const k = nPanelesFig(f), P = PANELES.find(x => x.id === (f.panel || p.panel)) || PANELES[0]; n += k; wp += k * P.wp; });
  return { n, kwp: wp / 1000 };
}
export function calcular(p) {
  const out = { panels: [], bloques: [], sombras: [], filas: {}, porTecho: p.roofs.map(() => ({ n: 0, area: 0, wp: 0 })), n: 0, kwp: 0, area: 0 };
  const PD = panelesDibujados(p); out.nDibujados = PD.n;
  const s = escala(p); if (!s) { out.validos = []; out.porKey = new Map(); out.rieles = { lineas: [], mm: 0, filas: 0, porTecho: [] }; out.n = PD.n; out.kwp = PD.kwp; return out; }   // sin escala (hojas que no la necesitan): listas vacías
  const bloquean = p.zonas.filter(z => (ZONAS[z.k] || ZONAS.obs).bloquea).map(zonaPoly);
  p.roofs.forEach((r, ri) => {
    if (!r.closed || r.poly.length < 3) return;
    const G = geomTecho(p, r, s), { a, c, fx, fy, pw, ph, gx, P } = G, ret = retiroDe(p, r), sx = ret / G.fxT, sy = ret / G.fyT;
    out.porTecho[ri].wp = P.wp;
    out.porTecho[ri].area = polyArea(r.poly) * s * s / Math.cos((r.incl || 0) * Math.PI / 180) / 1e6;   // área real: la de la planta / cos β
    const off = new Set(r.off || []);
    if (r.modo === 'manual') {
      const rpx = ret / s, nb = r.poly.length;
      const lejos = pt => r.poly.every((v0, e) => distSeg(pt, v0, r.poly[(e + 1) % nb]) >= rpx - .01);
      const cabe = q => [...q, ...q.map((v, k) => lerp(v, q[(k + 1) % 4], .5))].every(pt => pointInPoly(pt, r.poly) && lejos(pt)) && !bloquean.some(o => convexOverlap(q, o));
      (r.bloques || []).forEach((b, bi) => {
        const g = geomBloque(p, G, b), C = [b.x, b.y], x0 = C[0] - g.BW / 2, y0 = C[1] - g.BH / 2, gira = pts => pts.map(v => rotP(v, C, g.a));
        for (let i = 0; i < b.f; i++) for (let j = 0; j < b.c; j++) {
          const x = x0 + j * (g.pw + g.gx), y = y0 + i * (g.ph + g.sep), key = `${r.id}:b${b.id || bi}:${i}:${j}`;
          const q = gira([[x, y], [x + g.pw, y], [x + g.pw, y + g.ph], [x, y + g.ph]]);
          const sac = off.has(key);
          out.panels.push({ q, key, rid: r.id, ri, bi, i, j, off: sac, bad: !sac && !cabe(q), wmm: g.wB, hmm: g.hB, baja: g.baja });
        }
        out.bloques.push({ ri, bi, q: gira([[x0, y0], [x0 + g.BW, y0], [x0 + g.BW, y0 + g.BH], [x0, y0 + g.BH]]) });
        if (g.sombra != null) {
          const sp = g.sombra / G.s, x1 = x0 + g.BW, y1 = y0 + g.BH;
          const z = { abajo: [[x0, y0 - sp], [x1, y0 - sp], [x1, y0], [x0, y0]], arriba: [[x0, y1], [x1, y1], [x1, y1 + sp], [x0, y1 + sp]],
            izq: [[x1, y0], [x1 + sp, y0], [x1 + sp, y1], [x1, y1]], der: [[x0 - sp, y0], [x0, y0], [x0, y1], [x0 - sp, y1]] }[g.baja];
          out.sombras.push({ ri, bi, q: gira(z) });
        }
      });
      return;
    }
    // Automático: llena el techo por filas, respetando el retiro y las zonas que bloquean.
    const poly = r.poly.map(q => rotP(q, c, -a)), obs = bloquean.map(z => z.map(q => rotP(q, c, -a)));
    const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    // paneles en estructura (más inclinados que el techo): separación de filas por sombra, si no se escribió una mayor
    // la sombra separa en el sentido norte-sur: filas (pendiente ↑↓) o columnas (pendiente ←→)
    const sombraA = G.inclPan != null && G.inclPan > (r.incl || 0) && r.sombraAuto !== false ? sombraMm(G.vert ? G.hmm : G.wmm, G.inclPan, p.solMin ?? SOL_MIN) : null;
    const sep = (sombraA != null && G.vert ? Math.max(sombraA, r.sepFila ?? 0) : (r.sepFila ?? GAP_FILA)) / G.fyT;
    const gxA = sombraA != null && !G.vert ? sombraA / G.fxT : gx;
    out.porTecho[ri].sombra = sombraA;
    const valid = (x, y) => {
      const X0 = x - sx, Y0 = y - sy, X1 = x + pw + sx, Y1 = y + ph + sy, cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2;
      for (const pt of [[X0, Y0], [X1, Y0], [X0, Y1], [X1, Y1], [cx, Y0], [cx, Y1], [X0, cy], [X1, cy]]) if (!pointInPoly(pt, poly)) return false;
      const q = [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph]];
      return !obs.some(o => convexOverlap(q, o));
    };
    let y = minY + sy, row = 0;
    while (y + ph <= maxY - sy + .01 && row < 120) {
      let x = minX + sx;
      while (x + pw <= maxX - sx + .01) {
        if (valid(x, y)) {
          const key = `${r.id}:a:${row}:${Math.round((x - minX) * s / 10)}`;
          out.panels.push({ q: [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph]].map(q => rotP(q, c, a)), key, rid: r.id, ri, row, xcm: Math.round((x - minX) * s / 10), off: off.has(key), wmm: G.wmm, hmm: G.hmm, baja: G.baja });
          x += pw + gxA;
        } else x += 3;
      }
      y += ph + sep; row++;
    }
  });
  // Paneles en la sombra de otro bloque o encima de otros: en rojo y sin contar.
  const chica = q => { const m = centroid(q); return q.map(v => lerp(m, v, .97)); };
  if (out.sombras.length) out.panels.forEach(pn => { if (pn.off || pn.bad) return; const q = chica(pn.q); if (out.sombras.some(z => !(z.ri === pn.ri && z.bi === pn.bi) && convexOverlap(q, z.q))) pn.bad = true; });
  const ocupado = [];
  out.panels.forEach(pn => { if (pn.bi == null && !pn.off) ocupado.push(chica(pn.q)); });
  out.panels.forEach(pn => { if (pn.bi == null || pn.off || pn.bad) return; const q = chica(pn.q); if (ocupado.some(o => convexOverlap(q, o))) pn.bad = true; else ocupado.push(q); });
  const vale = pn => !pn.off && !pn.bad;
  out.panels.forEach(pn => { if (vale(pn)) out.porTecho[pn.ri].n++; });
  out.n = out.panels.filter(vale).length;
  out.kwp = out.porTecho.reduce((t, x) => t + x.n * x.wp, 0) / 1000 + PD.kwp; out.n += PD.n;
  out.area = out.porTecho.reduce((t, x) => t + x.area, 0);
  out.validos = out.panels.filter(vale);
  out.porKey = new Map(out.validos.map(pn => [pn.key, pn]));
  out.rieles = calcRieles(p, out);
  return out;
}

/* Rieles de los paneles (r.rieles = { modo, d } por techo; un bloque puede tener los suyos en b.rieles).
     modo 'perp' · perpendiculares a los paneles: 2 rieles a lo largo de cada fila (como el CONJUNTO 1 de los planos)
     modo 'paral' · paralelos a los paneles: 2 rieles por panel, en el sentido de su largo
   d = distancia entre los 2 rieles (mm). Metros de riel = suma de las 2 líneas de cada fila, en todas las filas.
   Perfiles de losa plana, aparte de los rieles (se pueden poner los dos): r.perfiles = { on, largo, sob, d }
   (b.perfiles lo reemplaza en un bloque). 2 perfiles rojos a lo largo de cada fila; sob = cuánto sobresalen (mm),
   largo 'techo' = hasta el borde del techo (cualquier otro valor = sobresalen). modo 'perp' (por defecto: a lo largo de la fila)
   o 'paral' (2 por panel, en el sentido de su largo), como los rieles y aparte de ellos. Los perfiles sueltos se dibujan a mano (ruta k 'perfil').
   Antes los perfiles eran rieles.modo 'perfil': esos proyectos se leen igual (perfilesDe). */
export const DEF_RIEL = (modo, pn) => modo === 'paral' ? Math.round(pn.wmm / 2) : Math.round(pn.hmm / 2);
const perfilViejo = x => x && x.rieles && x.rieles.modo === 'perfil' ? { on: true, largo: x.rieles.largo, sob: x.rieles.sob, d: x.rieles.d } : null;
export const perfilesDe = (r, b) => (b && (b.perfiles || perfilViejo(b))) || r.perfiles || perfilViejo(r) || { on: false };
export const rielesDe = (r, b) => { const c = (b && b.rieles && b.rieles.modo) ? b.rieles : (r.rieles || {}); return c.modo === 'perfil' ? {} : c; };
export function calcRieles(p, out) {
  const res = { lineas: [], mm: 0, filas: 0, porTecho: p.roofs.map(() => 0), perfiles: [], mmPerfil: 0 };
  const grupos = new Map();
  (out.validos || []).forEach(pn => {
    const r = p.roofs[pn.ri], b = pn.bi != null ? (r.bloques || [])[pn.bi] : null, k = pn.bi != null ? `${pn.ri}|b${pn.bi}|${pn.i}` : `${pn.ri}|a|${pn.row}`;
    const poner = (kk, conf) => { if (!grupos.has(kk)) grupos.set(kk, { conf, pans: [] }); grupos.get(kk).pans.push(pn); };
    const cr = rielesDe(r, b); if (cr.modo && cr.modo !== 'no') poner('r|' + k, cr);
    // perfiles por fila (los sueltos se dibujan a mano con la herramienta Perfil)
    const cp = perfilesDe(r, b); if (cp.on) poner('p|' + k, { ...cp, modo: 'perfil', dir: cp.modo === 'paral' ? 'paral' : 'perp' });
  });
  const fr = (d, largo) => { const t = Math.max(.04, Math.min(.46, .5 - d / 2 / largo)); return [t, 1 - t]; };
  const vistos = new Set();
  grupos.forEach(({ conf, pans }) => {
    const pn0 = pans[0], d = conf.d ?? DEF_RIEL(conf.dir || conf.modo, pn0);
    if (conf.modo === 'perfil' && conf.dir === 'paral') {
      // perfiles paralelos a los paneles: 2 por panel en el sentido de su largo; sobresalen conf.sob o llegan al borde del techo
      pans.forEach(pn => {
        const pxMm = dist(pn.q[0], pn.q[1]) / pn.wmm, sob = conf.sob ?? 150, poly = p.roofs[pn.ri].poly;
        fr(d, pn.wmm).forEach(t => {
          const a = lerp(pn.q[0], pn.q[1], t), b = lerp(pn.q[3], pn.q[2], t), L = dist(a, b) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
          let e0 = sob * pxMm, e1 = e0;
          if (conf.largo === 'techo') { e0 = rayoPoligono(a, [-u[0], -u[1]], poly) ?? e0; e1 = rayoPoligono(b, u, poly) ?? e1; }
          const A = [a[0] - u[0] * e0, a[1] - u[1] * e0], B = [b[0] + u[0] * e1, b[1] + u[1] * e1];
          // hasta el techo: los paneles de una misma columna dan el mismo perfil, que se cuenta una vez
          if (conf.largo === 'techo') { const c = `${pn.ri}|${Math.round(A[0])},${Math.round(A[1])}|${Math.round(B[0])},${Math.round(B[1])}`; if (vistos.has(c)) return; vistos.add(c); }
          res.perfiles.push([A, B]); res.mmPerfil += (L + e0 + e1) / pxMm;
        });
      });
      return;
    }
    if (conf.modo === 'paral') {
      pans.forEach(pn => { fr(d, pn.wmm).forEach(t => res.lineas.push([lerp(pn.q[0], pn.q[1], t), lerp(pn.q[3], pn.q[2], t)])); res.mm += 2 * pn.hmm; res.porTecho[pn.ri] += 2 * pn.hmm; });
      res.filas++; return;
    }
    // perpendiculares: tramos continuos de paneles vecinos en la fila (un hueco corta el riel)
    pans.sort((A, B) => pn0.bi != null ? A.j - B.j : A.xcm - B.xcm);
    const tramos = []; let act = [pans[0]];
    for (let i = 1; i < pans.length; i++) {
      const a = pans[i - 1], b = pans[i], seguido = pn0.bi != null ? b.j === a.j + 1 : b.xcm - a.xcm <= (a.wmm + GAP_COL) / 10 + 3;
      if (seguido) act.push(b); else { tramos.push(act); act = [b]; }
    }
    tramos.push(act);
    tramos.forEach(tr => {
      const A = tr[0], B = tr[tr.length - 1], largo = tr.length * A.wmm + (tr.length - 1) * GAP_COL;
      if (conf.modo === 'perfil') {
        // losa plana: 2 perfiles a lo largo de la fila; sobresalen conf.sob (largo 'bloque') o llegan al borde del techo (largo 'techo')
        const pxMm = dist(A.q[0], A.q[1]) / A.wmm, sob = conf.sob ?? 150, poly = p.roofs[A.ri].poly;
        fr(d, A.hmm).forEach(t => {
          const a = lerp(A.q[0], A.q[3], t), b = lerp(B.q[1], B.q[2], t), L = dist(a, b) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
          let e0 = sob * pxMm, e1 = e0;
          if (conf.largo === 'techo') { e0 = rayoPoligono(a, [-u[0], -u[1]], poly) ?? e0; e1 = rayoPoligono(b, u, poly) ?? e1; }
          res.perfiles.push([[a[0] - u[0] * e0, a[1] - u[1] * e0], [b[0] + u[0] * e1, b[1] + u[1] * e1]]);
          res.mmPerfil += (L + e0 + e1) / pxMm;
        });
        return;
      }
      fr(d, A.hmm).forEach(t => res.lineas.push([lerp(A.q[0], A.q[3], t), lerp(B.q[1], B.q[2], t)]));
      res.mm += 2 * largo; res.porTecho[A.ri] += 2 * largo; res.filas++;
    });
  });
  return res;
}
/* Distancia desde o (en la dirección unitaria v) hasta el primer borde del polígono; null si no lo cruza */
export function rayoPoligono(o, v, poly) {
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], den = v[0] * ey - v[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - o[0]) * ey - (a[1] - o[1]) * ex) / den, s = ((a[0] - o[0]) * v[1] - (a[1] - o[1]) * v[0]) / den;
    if (t > 1e-6 && s >= 0 && s <= 1 && (best == null || t < best)) best = t;
  }
  return best;
}

/* Largo real (m) de una polilínea de la foto */
export const largoM = (p, pts) => { const s = escala(p); return s ? polyLen(pts) * s / 1000 : 0; };
export function largoTramo(p, filtro) { return p.rutas.filter(filtro).reduce((t, r) => t + largoM(p, r.pts), 0); }

/* Resistividad del cobre (Ω·mm²/m) y caídas de tensión como en los cuadros de carga. */
/* Caída de tensión máxima: CA 3 % entre el empalme y la protección RI; CC 1,5 % (RGR N°02/2024, cap. 11, p.26) */
export const RHO_CC = 0.0181, RHO_CA = 0.0188, CAIDA_MAX = 3, CAIDA_MAX_CC = 1.5;

export const nombreString = st => `A.${st.mppt}.${st.num || 1}`;

/* Strings: datos eléctricos y validación contra el inversor. */
export function calcStrings(p, R = calcular(p)) {
  const inv = inversorDe(p), usados = new Set(), secF = p.strings.some(st => !st.seccion) ? seccionFicha(p) : null;
  const lista = p.strings.map((st, idx) => {
    const pans = st.panels.filter(k => R.porKey.has(k) && !usados.has(k)); pans.forEach(k => usados.add(k));
    const roof = pans.length ? p.roofs.find(r => r.id === R.porKey.get(pans[0]).rid) : null;
    const P = panelDe(p, roof), n = pans.length;
    const mezcla = new Set(pans.map(k => panelDe(p, p.roofs.find(r => r.id === R.porKey.get(k).rid)).id)).size > 1;
    const voc = n * P.voc, vmp = n * P.vmp, vocFrio = voc * (1 + (P.coefVoc / 100) * (T_MIN - 25)), pw = n * P.wp;
    const largoAuto = largoTramo(p, r => (r.k === 'cc' || r.k === 'subcc') && (r.tramo === st.id));
    const largo = st.largo != null ? st.largo : Math.round(largoAuto);
    const seccion = st.seccion || secF || 6;   // la de la ficha; st.seccion = escrita a mano
    const dv = RHO_CC * largo * P.imp / seccion, dvp = vmp ? dv / vmp * 100 : 0;
    const av = [];
    if (n && vmp < inv.vmin) av.push(`Vmp ${vmp.toFixed(0)} V bajo el rango MPPT (${inv.vmin} V)`);
    if (n && vmp > inv.vmax) av.push(`Vmp ${vmp.toFixed(0)} V sobre el rango MPPT (${inv.vmax} V)`);
    if (n && vocFrio > inv.vdcMax) av.push(`Voc en frío ${vocFrio.toFixed(0)} V supera ${inv.vdcMax} V`);
    if (n && P.isc * (st.paralelo || 1) > inv.isc) av.push(`Isc ${P.isc} A supera ${inv.isc} A de cortocircuito por MPPT`);
    if (mezcla) av.push('Mezcla paneles de distinto modelo');
    if (dvp > CAIDA_MAX_CC) av.push(`Caída de tensión CC ${dvp.toFixed(2)} % sobre ${CAIDA_MAX_CC} % (RGR N°02/2024)`);
    const mppts = p.strings.filter(x => x.mppt === st.mppt).length;
    if (st.mppt > inv.mppt) av.push(`El inversor tiene ${inv.mppt} MPPT`);
    if (mppts > (inv.strPorMppt || 1)) av.push(`MPPT ${st.mppt} tiene ${mppts} strings (máx. ${inv.strPorMppt || 1})`);
    if (!n) av.push('Sin paneles asignados');
    return { st, idx, n, P, voc, vmp, vocFrio, pw, largo, largoAuto, seccion, dv, dvp, av, ok: n > 0 && !av.length, nombre: nombreString(st), etq: `${st.mppt}.${st.num || 1}` };
  });
  const sinString = R.validos ? R.validos.filter(pn => !usados.has(pn.key)).length : 0;
  const pw = lista.reduce((t, x) => t + x.pw, 0);
  return { lista, sinString, pw, inv, ratio: pw / (inv.kw * 1000 * (p.cantInv || 1)) };
}

/* Tramos del alimentador (según la configuración del sistema): ver js/tramos.js */
export { calcCA } from './tramos.js';

/* Los paneles automáticos se nombran por techo, fila y posición en la fila (cm): «t…:a:fila:xcm». Si después se cambia la
   inclinación, el retiro o el contorno del techo, esas posiciones se corren y un string queda apuntando a paneles que ya
   no existen (no se cuentan ni se numeran). Aquí cada panel perdido se engancha al panel libre más cercano de la misma
   fila (o de la vecina), si está a no más de 1,5 paneles de distancia. Cambia p.strings; devuelve cuántos reparó. */
export function repararStrings(p, R) {
  const s = escala(p); if (!s || !R || !R.porKey) return 0;
  const usadas = new Set(p.strings.flatMap(st => st.panels.filter(k => R.porKey.has(k)))), libres = new Map();
  R.validos.forEach(pn => { if (pn.row == null || pn.xcm == null || usadas.has(pn.key)) return; const k = pn.rid + ':' + pn.row; if (!libres.has(k)) libres.set(k, []); libres.get(k).push(pn); });
  let n = 0;
  p.strings.forEach(st => {
    st.panels = st.panels.map(k => {
      if (R.porKey.has(k)) return k;
      const m = /^(.+):a:(\d+):(-?\d+)$/.exec(k); if (!m) return k;
      const rid = m[1], row = +m[2], xcm = +m[3]; let best = null, bd = Infinity, lista = null;
      for (const dr of [0, -1, 1]) (libres.get(rid + ':' + (row + dr)) || []).forEach(pn => {
        const w = dist(pn.q[0], pn.q[1]) * s / 10, dx = Math.abs(pn.xcm - xcm); if (dx > 1.5 * w) return;
        const d = dx + Math.abs(dr) * w; if (d < bd) { bd = d; best = pn; lista = libres.get(rid + ':' + (row + dr)); } });
      if (!best) return k;
      lista.splice(lista.indexOf(best), 1); n++; return best.key;
    });
  });
  return n;
}
