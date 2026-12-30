/* ==========================================================================
   Dibujo del "espacio modelo": foto + techos + paneles + strings + equipos…
   Se usa en el editor (fondo oscuro, como AutoCAD) y para la lámina
   (modo plot: fondo blanco, colores de impresión).
   ========================================================================== */
import { ZONAS, EQUIPOS, CANAL, DIA_DUCTO, COLORES_STRING, CAPAS } from './catalogo.js';
import { zonaPoly, escala, largoReal, largoM, tamEquipoPx, altoTextoPx, esReal, inclPanelesDe, bajaDe } from './geom.js';
import { hull, centroid, lerp, dist, fmt, ALTO_RENGLON } from './util.js';
import { frentesMuro, pintarMuro, tieneMuro } from './muro/puente.js';
import { panelFoto, luzCielo } from './panel-foto.js';
import { panelesPersp } from './perspectiva.js';
import { tocan, unir } from './uniones.js';

const imgs = new Map();
export function cargarImg(src) {
  return new Promise(res => {
    if (!src) return res(null); if (imgs.has(src)) return res(imgs.get(src));
    const im = new Image(); im.onload = () => { imgs.set(src, im); res(im); }; im.onerror = () => res(null); im.src = src;
  });
}
export const imgDe = src => imgs.get(src);
export const colorString = (p, st) => st.color || COLORES_STRING[p.strings.indexOf(st) % COLORES_STRING.length];

/* Polígono agrandado hacia afuera (para el contorno de cada string). */
function inflar(poly, d) {
  const n = poly.length; if (n < 3) return poly;
  return poly.map((p, i) => {
    const a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n];
    const n1 = norm([p[1] - a[1], a[0] - p[0]]), n2 = norm([b[1] - p[1], p[0] - b[0]]);
    const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), cos = m[0] * n1[0] + m[1] * n1[1] || 1;
    return [p[0] + m[0] * d / cos, p[1] + m[1] * d / cos];
  });
}
const norm = v => { const L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; };
function orientCW(poly) { let s = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; s += (q[0] - p[0]) * (q[1] + p[1]); }); return s > 0 ? poly.slice().reverse() : poly; }

/* Letra del dibujo. Por defecto, Arial en todo, como los planos de AutoCAD de Ops; los textos que se agregan van en la misma
   letra que las etiquetas de los equipos (Arial cursiva). Sin borde en los planos. 'fina' = la letra anterior (Roboto
   Condensed fina con borde). La elige cada vista del informe (b.letra) o el menú «Letras» de los planos. */
export const FUENTE_CAD = "'Roboto Condensed', 'Archivo Narrow', 'Arial Narrow', Arial, sans-serif";
export const FUENTE_ARIAL = "Arial, 'Liberation Sans', Arimo, Helvetica, sans-serif";
export const FUENTE_MONO = "'Lucida Console', Cousine, 'DejaVu Sans Mono', 'Courier New', monospace";
export const LETRAS = { cad: 'Arial (como AutoCAD)', mono: 'Toda monoespaciada', fina: 'Fina con borde (anterior)' };
// el canvas no pide la fuente solo: se cargan las que usa
if (typeof document !== 'undefined' && document.fonts?.load) { ['200', '300', '400'].forEach(w => document.fonts.load(`${w} 16px 'Roboto Condensed'`).catch(() => {})); ['Cousine', 'Arimo'].forEach(x => document.fonts.load(`400 16px ${x}`).catch(() => {})); }
let LETRA = 'cad';
const famLetra = () => LETRA === 'fina' ? FUENTE_CAD : LETRA === 'mono' ? FUENTE_MONO : FUENTE_ARIAL;
const pesoLetra = () => LETRA === 'fina' ? (PLOT ? 200 : 300) : 400;
const fuente = size => `${pesoLetra()} ${size}px ${famLetra()}`;
/* Unidad de dibujo (px de pantalla): proporcional a la foto, como el espacio modelo de AutoCAD. Textos, cotas,
   símbolos y marcas se miden con ella: crecen con el zoom y salen del mismo tamaño en el informe y las láminas.
   Los grosores de línea siguen en u (como las plumas de AutoCAD: iguales en pantalla). */
let UD = 1, LUZ = null;   // LUZ: reflejo del cielo de los paneles con aspecto real
/* Tinta de los textos del dibujo, como en AutoCAD: blanca sobre la foto (pantalla, y planos con foto), negra sin foto
   o en blanco y negro. NEGRO = textos negros; PLOT = se dibuja para imprimir. Las fija dibujar(). */
let NEGRO = false, PLOT = false;
/* Trazo de los planos: las líneas salen más gruesas al imprimir (como los planos de AutoCAD); en el editor, 1 */
let TRAZO = 1;
const TRAZO_PLOT = 1.6;
const VERDE_PLOT = '#1F7A34',   // verde de los módulos en los planos de AutoCAD (ni fosforescente ni casi negro)
  RELLENO_PANEL_PLOT = 'rgba(31,122,52,.20)', SERIF = "'Times New Roman',Times,serif";
const tc = (n = '#111') => NEGRO ? n : '#fff';
/* Borde de los textos: en los planos, fino y marcado como en AutoCAD (negro bajo el texto blanco, blanco bajo el negro) */
const hl = a => NEGRO ? 'rgba(255,255,255,.9)' : PLOT ? 'rgba(0,0,0,.9)' : a;
/* Ancho de los perfiles: 40 mm (representación; PENDIENTE de confirmar con la ficha del perfil) */
export const ANCHO_PERFIL = 40;
export const mediaPerfil = (p, k) => { const s = escala(p); return s ? ANCHO_PERFIL / 2 / s * k : 2.2 * (p.w || 1000) / 1210 * k; };
const subeTexto = (n, base) => (n - 1) * ALTO_RENGLON * (base === 'bottom' ? 1 : base === 'middle' ? .5 : 0);
const anchoTexto = (g, txt) => Math.max(...String(txt).split('\n').map(l => g.measureText(l).width));
function texto(g, txt, x, y, { size = 12, color = '#fff', halo = null, align = 'left', base = 'alphabetic', bold = false, italic = false, font = null, peso = null } = {}) {
  g.font = `${italic ? 'italic ' : ''}${peso || (bold ? (LETRA === 'fina' ? 600 : 700) : pesoLetra())} ${size}px ${font || famLetra()}`;
  g.textAlign = align; g.textBaseline = base;
  // varios renglones (Shift + Enter): hacia abajo; los apoyados por abajo, hacia arriba; los centrados, a ambos lados
  const ls = String(txt).split('\n');
  if (ls.length > 1) { const y0 = y - subeTexto(ls.length, base) * size; ls.forEach((l, i) => texto(g, l, x, y0 + i * size * ALTO_RENGLON, { size, color, halo, align, base, bold, italic, font, peso, nota })); return; }
  // letra fina: borde delgado y nítido en los planos (~5 % del alto a cada lado)
  if (halo && LETRA === 'fina') { g.lineWidth = PLOT ? Math.max(1, size * .1) : Math.max(1.5, size / 7); g.strokeStyle = halo; g.lineJoin = 'round'; g.strokeText(txt, x, y); }
  // letra de AutoCAD: sin borde en los planos (como sus planos); en la pantalla del editor, un borde tenue para leerla sobre la foto
  else if (halo && !PLOT) { g.save(); g.globalAlpha = .45; g.lineWidth = Math.max(1, size / 9); g.strokeStyle = halo; g.lineJoin = 'round'; g.strokeText(txt, x, y); g.restore(); }
  g.fillStyle = color; g.fillText(txt, x, y);
}
/* Caja de un texto ya dibujado (px de pantalla, aunque esté girado) para editarlo con doble clic en el editor.
   info = { k: qué texto es, id }. Solo en el editor (o.hits). */
function hitTexto(g, o, info, txt, x, y, size, align = 'left', base = 'alphabetic') {
  if (!o.hits || !txt) return;
  g.font = fuente(size); const n = String(txt).split('\n').length, al = size * (1 + (n - 1) * ALTO_RENGLON), w = anchoTexto(g, txt), x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const y0 = base === 'middle' ? y - size / 2 : base === 'top' ? y : base === 'bottom' ? y - size : y - size * .8, yA = y0 - subeTexto(n, base) * size;
  const M = g.getTransform(), d = globalThis.devicePixelRatio || 1;
  const pts = [[x0, yA], [x0 + w, yA], [x0 + w, yA + al], [x0, yA + al]].map(([a, b]) => [(M.a * a + M.c * b + M.e) / d, (M.b * a + M.d * b + M.f) / d]);
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
  o.hits.push({ t: 'txt', ...info, txt, caja: [Math.min(...xs) - 3, Math.min(...ys) - 3, Math.max(...xs) + 3, Math.max(...ys) + 3] });
}
/* Color de un texto libre (nota): sin color propio es negro, en pantalla y al imprimir (con un borde claro sobre la foto);
   con color elegido sale de ese color. Los textos propios del dibujo (etiquetas, cotas…) van blancos sobre la foto. */
export const INTERLINEA = 1.45;
/* Burbuja de detalle: R = radio del círculo (px de la foto), z = aumento exacto. La zona ampliada mide R / z.
   Las burbujas antiguas guardaban r (radio de la zona): su círculo era r × z. */
export const radioBurbuja = d => d.R ?? (d.r || 30) * (d.z || 3);
/* Rótulo bajo la burbuja: en informes y planos, si la hoja tiene escala, la escala real del detalle (1:N);
   si no, el aumento (×3). o.mmPx = mm de hoja por px del dibujo (lo pone vistaNitida). */
function rotuloBurbuja(p, d, k, o) {
  const z = d.z || 3, s = escala(p);
  if (o.plot && s && o.mmPx) { const n = s / (k * o.mmPx) / z, paso = n > 200 ? 10 : n > 20 ? 5 : 1; return `DETALLE  ESC. 1:${Math.max(1, Math.round(n / paso) * paso)}`; }
  return `DETALLE  ×${fmt(z, z % 1 ? 1 : 0)}`;
}
export const colorTexto = c => c || '#111';
const haloDe = c => { const h = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!h) return 'rgba(0,0,0,.7)'; const n = parseInt(h[1], 16), l = .3 * (n >> 16) + .59 * ((n >> 8) & 255) + .11 * (n & 255); return l < 90 ? 'rgba(255,255,255,.65)' : 'rgba(0,0,0,.7)'; };
const path = (g, pts, close) => { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); if (close) g.closePath(); };

/**
 * g: contexto 2D ya transformado de forma que 1 unidad = 1 px de pantalla, con origen en la vista.
 * V = {k, ox, oy}: pantalla = foto·k − (ox, oy). u = multiplicador de grosores/textos.
 * o = {plot, capas:Set de visibles, sel:{t,id}, step, R (resultado de calcular), strings info, temp(g,T)}
 */
export function dibujar(g, p, V, o) {
  const k = V.k, T = q => [q[0] * k - V.ox, q[1] * k - V.oy], u = o.u || 1, plot = !!o.plot, R = o.R, vis = id => !o.capas || o.capas.has(id);
  const s = escala(p);
  UD = (p.w || 1000) / 1210 * k; PLOT = plot; TRAZO = plot ? TRAZO_PLOT : 1; NEGRO = plot && !o.textoBlanco; LETRA = LETRAS[o.letra] ? o.letra : 'cad';
  /* Unidad de las etiquetas: si cambian de tamaño con el zoom (lo normal), su lugar por defecto también es parte del
     dibujo (proporcional a la foto), así salen en el mismo lugar en el editor, el informe y las láminas */
  const uE = () => UD;
  LUZ = p.panelReal && !o.bn ? luzCielo(g, -V.ox, -V.oy, (p.w || 1000) * k, (p.h || 750) * k) : null;
  // Foto
  const im = imgDe(p.img);
  if (im && vis('foto')) { g.save(); g.globalAlpha = o.fotoAlpha ?? (plot ? .55 : .85); g.drawImage(im, -V.ox, -V.oy, p.w * k, p.h * k); g.restore(); }
  else if (!im && !plot) { g.strokeStyle = '#3a4652'; g.setLineDash([6, 6]); g.strokeRect(-V.ox, -V.oy, p.w * k, p.h * k); g.setLineDash([]); }
  if (plot && im && vis('foto')) { g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(-V.ox, -V.oy, p.w * k, p.h * k); }
  if (o.soloFoto) return;
  // Muro de equipos: entre la foto y el resto del dibujo. El editor pone el suyo en o.fondo (null = sin muro)
  if (o.fondo) o.fondo(g); else if (o.fondo !== null && vis('equipos')) pintarMuro(g, p, V, imgDe, { mmPx: o.mmPx, leyenda: !o.sinDetalles });

  // Techos
  if (vis('techos')) p.roofs.forEach((r, i) => {
    if (!r.poly.length) return;
    const pts = r.poly.map(T), act = esSel(o, 'roof', r.id);
    // Contorno delgado: no se dibuja salvo que se pida (p.mostrarContornos, en Cotas, etiquetas y textos), mientras se dibuja el techo o si está elegido
    const oculto = !p.mostrarContornos && r.closed && !act && o.step !== 'techos';
    path(g, pts, r.closed);
    if (r.closed && !plot && !oculto) { g.fillStyle = act ? 'rgba(250,183,4,.10)' : 'rgba(255,255,255,.04)'; g.fill(); }
    if (!oculto) { g.lineWidth = (act ? 1.6 : .8) * TRAZO * u; g.strokeStyle = plot ? '#2b2b2b' : act ? '#FAB704' : '#FFFFFF'; g.stroke(); }
    if (!r.closed && !plot) pts.forEach((q, j) => { g.fillStyle = j ? '#FFFFFF' : '#FAB704'; g.fillRect(q[0] - 3, q[1] - 3, 6, 6); });
    if (r.closed && (o.step === 'techos' || o.step === 'paneles') && !plot) {
      const c = T(centroid(r.poly)); texto(g, `TECHO ${i + 1}`, c[0], c[1], { size: Math.max(9, 5 * UD), color: act ? '#FAB704' : '#fff', halo: 'rgba(0,0,0,.7)', align: 'center', base: 'middle', peso: 600 });
    }
    // Inclinación (como "15º" en los planos), junto al vértice de más a la izquierda
    // Inclinación junto al vértice de más a la izquierda: la del techo mientras se dibuja; después, la de los paneles
    // (en manual, cada bloque muestra la suya junto a él)
    const iv = ['techos', 'elementos'].includes(o.step) ? (r.incl || 0) : r.modo === 'manual' ? null : inclPanelesDe(r);
    const vI = r.poly.length ? r.poly.reduce((m, q) => q[0] < m[0] ? q : m, r.poly[0]) : null;
    if (r.closed && iv && (plot || o.rotulos)) { const q = T(vI); etiqueta(g, o, { p, of: 'incl', id: r.id, et: r.etq, txt: r.etqTxt || `${iv}º`, anchorF: vI, attach: () => q, def: [q[0] - 6 * uE(r.etq), q[1] - 4 * uE(r.etq)], izqDef: true, k, V, u, plot, color: tc() }); }
    else if (r.closed && iv && ['techos', 'elementos', 'paneles'].includes(o.step)) {
      const q = T(vI);
      texto(g, `${iv}º`, q[0] - 3 * UD, q[1] - 2 * UD, { size: Math.max(9, 5 * UD), color: tc(), halo: hl('rgba(0,0,0,.7)'), align: 'right' });
    }
  });

  // Zonas
  if (vis('zonas')) p.zonas.forEach(z => {
    const Z = ZONAS[z.k] || ZONAS.obs, pts = zonaPoly(z).map(T), sel = esSel(o, 'zona', z.id);
    // zona oculta (z.oculta): no sale en el dibujo ni en los planos, pero sigue bloqueando paneles; en Elementos se ve tenue para editarla
    if (z.oculta) { if (!plot && (o.step === 'elementos' || sel)) { path(g, pts, true); g.setLineDash([3 * UD, 4 * UD]); g.lineWidth = (sel ? 2 : 1) * u; g.strokeStyle = sel ? '#FAB704' : Z.c + '88'; g.stroke(); g.setLineDash([]); } return; }
    /* Texto dentro de la zona (z.txt): en el color de la zona, letra delgada, y las letras abren un hueco en el relleno
       y el achurado (como el Hatch de AutoCAD alrededor de un texto) para que se lea */
    const zt = z.txt && String(z.txt).trim() ? textoZona(g, String(z.txt).trim(), z, T([z.x + z.w / 2, z.y + z.h / 2]), k, p) : null;
    g.save(); path(g, pts, true);
    if (zt) { zt.cajas.forEach(q => { g.moveTo(q[0][0], q[0][1]); q.slice(1).forEach(v => g.lineTo(v[0], v[1])); g.closePath(); }); g.clip('evenodd'); path(g, pts, true); zt.cajas.forEach(q => { g.moveTo(q[0][0], q[0][1]); q.slice(1).forEach(v => g.lineTo(v[0], v[1])); g.closePath(); }); g.fillStyle = Z.c + (plot ? '22' : '33'); g.fill('evenodd'); }
    else { g.fillStyle = Z.c + (plot ? '38' : '33'); g.fill(); g.clip(); }
    const bb = pts.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [1e9, 1e9, -1e9, -1e9]);
    g.strokeStyle = Z.c + 'AA'; g.lineWidth = 1 * u; const H = bb[3] - bb[1];
    for (let d = -H; d < bb[2] - bb[0]; d += 7 * UD) { g.beginPath(); g.moveTo(bb[0] + d, bb[3]); g.lineTo(bb[0] + d + H, bb[1]); g.stroke(); }
    g.restore(); path(g, pts, true); g.setLineDash([5 * UD, 4 * UD]); g.lineWidth = (sel ? 2.4 : 1.4) * u; g.strokeStyle = sel ? '#FAB704' : Z.c; g.stroke(); g.setLineDash([]);
    // Texto escrito dentro de la zona (z.txt): en el hueco que dejó en el achurado, del color de la zona y delgado
    if (zt) { g.save(); g.translate(zt.c[0], zt.c[1]); g.rotate((z.ang || 0) * Math.PI / 180);
      zt.lineas.forEach((x, i) => texto(g, x, 0, (i - (zt.lineas.length - 1) / 2) * zt.size * 1.15, { size: zt.size, color: plot ? oscurecer(Z.c) : Z.c, align: 'center', base: 'middle', peso: 300 }));
      g.restore(); }
    // Nombre del elemento: solo si se pidió en el paso Cotas, etiquetas y textos (z.etq.ver)
    if (z.etq && z.etq.ver && (plot || o.rotulos !== false)) { const cF = [z.x + z.w / 2, z.y + z.h / 2], cP = T(cF);
      if (!(p.nombreDentro && nombreDentro(g, z.etqTxt || Z.n, z, cP, k, Z.c, p, plot))) etiqueta(g, o, { p, of: 'zona', id: z.id, et: z.etq, txt: z.etqTxt || Z.n, anchorF: cF, attach: () => cP, def: [cP[0] + 10 * uE(z.etq), cP[1] - 12 * uE(z.etq)], k, V, u, plot, color: tc() }); }
  });

  // Paneles (achurados verdes como en los planos)
  const stringDe = new Map(); (o.SI ? o.SI.lista : []).forEach(x => x.st.panels.forEach(k2 => { if (!stringDe.has(k2)) stringDe.set(k2, x); }));
  if (vis('paneles') && R) {
    if (!plot) R.sombras.forEach(z => { path(g, z.q.map(T), true); g.fillStyle = 'rgba(120,140,160,.18)'; g.fill(); });
    /* Aspecto real (p.panelReal, opcional): módulo negro con celdas y marco. En blanco y negro sale siempre el dibujo: el negro sería una mancha */
    const real = !!p.panelReal && !o.bn;
    if (real) R.panels.forEach(pn => { if (!pn.off) sombraPanel(g, pn.q.map(T)); });
    R.panels.forEach(pn => {
      const pts = pn.q.map(T), sel = o.selPanels && o.selPanels.has(pn.key);
      if (pn.off) { if (plot) return; path(g, pts, true); g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.stroke(); g.setLineDash([]); return; }
      /* Módulo como en los planos de AutoCAD: borde verde fino, achurado diagonal fino del mismo verde, relleno verde suave,
         círculo con el número del string en serif y, solo en estructura, una V que marca la pendiente (apunta hacia donde baja) */
      const bad = pn.bad, verde = real ? '#E8EEF2' : plot ? VERDE_PLOT : '#2FD06B', tinta = bad ? 'rgba(255,90,90,.7)' : real ? 'rgba(255,255,255,.6)' : (plot ? VERDE_PLOT : 'rgba(47,208,107,.7)');
      if (real) panelReal(g, pts, { u, sel, bad, lugar: pn.q[0], ...(pn.wmm && pn.hmm ? { rel: Math.max(pn.wmm, pn.hmm) / Math.min(pn.wmm, pn.hmm) } : {}) });
      else { path(g, pts, true); g.fillStyle = bad ? 'rgba(255,70,70,.30)' : plot ? RELLENO_PANEL_PLOT : 'rgba(47,208,107,.16)'; g.fill(); }
      // achurado (sin achurar dentro del triángulo de la pendiente ni dentro del círculo del número del string)
      const c = centroid(pts), L = Math.max(dist(pts[0], pts[2]), 4);
      const si = stringDe.get(pn.key), lado = Math.min(dist(pts[0], pts[1]), dist(pts[0], pts[3])), conNum = !!(si && vis('strings') && lado > (plot ? 4 * UD : 16));   /* en pantalla, si el panel se ve de al menos 16 px (antes dependía del ancho de la foto y se perdían en fotos grandes); en los planos, casi siempre */
      const rNum = conNum ? lado * .22 * (si.st.tamNum || 1) * (p.tamNumStr || 1) : 0;   /* proporcional al panel: mismo tamaño en el dibujo, el informe y la lámina */
      const fueraNum = () => { if (!conNum) return; g.beginPath(); g.rect(-1e6, -1e6, 2e6, 2e6); g.moveTo(c[0] + rNum, c[1]); g.arc(c[0], c[1], rNum, 0, Math.PI * 2); g.clip('evenodd'); };
      const rrP = p.roofs[pn.ri], bajaP = pn.baja || (rrP ? bajaDe(rrP) : 'abajo');
      const [i1, i2] = { abajo: [0, 1], arriba: [3, 2], izq: [1, 2], der: [0, 3] }[bajaP] || [0, 1];   // patas en el lado alto: la punta apunta hacia donde baja
      /* la V marca la pendiente de la estructura: solo en paneles con inclinación propia (bloque o techo en estructura).
         Los sobrepuestos al techo van sin V, como en los planos de AutoCAD */
      const blP = rrP && pn.bi != null ? (rrP.bloques || [])[pn.bi] : null, conV = ((blP && blP.incl != null ? blP.incl : rrP && rrP.inclPan != null ? rrP.inclPan : 0) || 0) > 0;
      if (!real) { g.save(); fueraNum(); path(g, pts, true); if (conV) { g.moveTo(pts[i1][0], pts[i1][1]); g.lineTo(c[0], c[1]); g.lineTo(pts[i2][0], pts[i2][1]); g.closePath(); } g.clip('evenodd'); g.strokeStyle = tinta; g.lineWidth = (plot ? .4 : .7) * TRAZO * u;
      const ax = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]), ay = norm([pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]]), dd = norm([ax[0] + ay[0], ax[1] + ay[1]]), pp = [-dd[1], dd[0]];
      const paso = Math.max((plot ? 2.5 : 4) * UD, L / 8);
      for (let t = -L; t <= L; t += paso) { g.beginPath(); g.moveTo(c[0] + pp[0] * t - dd[0] * L, c[1] + pp[1] * t - dd[1] * L); g.lineTo(c[0] + pp[0] * t + dd[0] * L, c[1] + pp[1] * t + dd[1] * L); g.stroke(); }
      g.restore(); }
      // flecha de la pendiente (V): de las esquinas del lado alto al centro, apuntando hacia donde baja el panel
      if (conV && !real) { g.save(); fueraNum(); g.beginPath(); g.moveTo(pts[i1][0], pts[i1][1]); g.lineTo(c[0], c[1]); g.lineTo(pts[i2][0], pts[i2][1]); g.strokeStyle = tinta; g.lineWidth = (plot ? .45 : .8) * TRAZO * u; g.stroke(); g.restore(); }
      if (!real) { path(g, pts, true); g.lineWidth = (sel ? 2.4 : (plot ? .95 : 1.6) * TRAZO) * u; g.lineJoin = 'miter'; g.strokeStyle = sel ? '#FAB704' : bad ? '#FF5A5A' : verde; g.stroke(); }
      // etiqueta del string dentro del panel ("1.1")
      if (conNum) {
        /* Círculo sin relleno propio: detrás del número se ve solo el verde transparente del panel (el achurado y la V no
           entran), con borde del verde del panel, y el número girado a lo largo del lado corto del módulo, leyendo de abajo
           hacia arriba o de izquierda a derecha */
        const r = rNum, tn = si.st.numTxt || si.etq;
        g.beginPath(); g.arc(c[0], c[1], r, 0, 7); if (real) { g.fillStyle = 'rgba(10,18,30,.8)'; g.fill(); }
        g.lineWidth = (plot ? .45 : 1.1) * TRAZO * u; g.strokeStyle = bad ? '#FF5A5A' : verde; g.stroke();
        const corto = dist(pts[0], pts[1]) <= dist(pts[0], pts[3]) ? [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]] : [pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]];
        let aT = Math.atan2(corto[1], corto[0]); if (aT >= Math.PI / 2 - 1e-6) aT -= Math.PI; else if (aT < -Math.PI / 2 - 1e-6) aT += Math.PI;
        g.save(); g.translate(c[0], c[1]); g.rotate(aT);
        texto(g, tn, 0, .5, { size: r * 1.05, color: real ? '#fff' : '#111', halo: null, align: 'center', base: 'middle', font: SERIF, peso: 400 }); g.restore();
        hitTexto(g, o, { k: 'strnum', id: si.st.id }, tn, c[0], c[1], r * 1.05, 'center', 'middle');
      }
    });
    if (R.bloques && (plot || o.rotulos || o.step === 'paneles')) R.bloques.forEach(B => {
      const r = p.roofs[B.ri], bl = r && (r.bloques || [])[B.bi]; if (!bl) return; const iv = bl.incl != null ? bl.incl : inclPanelesDe(r); if (!iv) return;
      const q = B.q.map(T), v = q.reduce((m, x) => x[0] + x[1] < m[0] + m[1] ? x : m, q[0]), vf = B.q.reduce((m, x) => x[0] + x[1] < m[0] + m[1] ? x : m, B.q[0]);
      if ((plot || o.rotulos) && bl.id) etiqueta(g, o, { p, of: 'inclb', id: bl.id, et: bl.etq, txt: bl.etqTxt || `${iv}º`, anchorF: vf, attach: () => v, def: [v[0] - 4 * uE(bl.etq), v[1] - 4 * uE(bl.etq)], izqDef: true, k, V, u, plot, color: tc() });
      else if (!plot && o.step === 'paneles') texto(g, `${iv}º`, v[0] - 2 * UD, v[1] - 2 * UD, { size: Math.max(9, 5 * UD), color: '#fff', halo: 'rgba(0,0,0,.75)', align: 'right' });
    });
    if (!plot && o.step === 'paneles' && o.selBloque) { const B = R.bloques.find(b => b.ri === o.selBloque.ri && b.bi === o.selBloque.bi); if (B) { path(g, B.q.map(T), true); g.setLineDash([6, 4]); g.lineWidth = 1.6; g.strokeStyle = '#FAB704'; g.stroke(); g.setLineDash([]); grips(g, B.q.map(T)); } }
  }

  // Paneles dibujados a mano (sin escala o en perspectiva): misma apariencia que los paneles
  if (vis('paneles')) (p.figPaneles || []).forEach(f => {
    const sel = esSel(o, 'fig', f.id), pts = f.pts.map(T), real = !!p.panelReal && !o.bn;
    if (f.tipo === 'poly' || f.pts.length !== 4) { panelDibujo(g, pts, { plot, u, sel }); }
    else celdasFigura(f).forEach(c => { const q = c.map(T); if (real) { sombraPanel(g, q); panelReal(g, q, { u, sel, lugar: c[0] }); } else panelDibujo(g, q, { plot, u, sel }); });
    if (sel) { path(g, pts, true); g.setLineDash([5, 4]); g.lineWidth = 1.4; g.strokeStyle = '#FAB704'; g.stroke(); g.setLineDash([]); grips(g, pts); }
  });

  // Paneles de la hoja del techo, en la perspectiva de esta foto
  if (vis('paneles') && p.persp) dibujarPersp(g, p, T, { real: !!p.panelReal && !o.bn, plot, u });

  // Rieles (naranjos): los calculados sobre los paneles
  if (vis('rieles') && R && R.rieles) (R.rieles.perfiles || []).forEach(([a, b]) => lineaDoble(g, [T(a), T(b)], plot ? CANAL.perfil.cPlot : CANAL.perfil.c, u, mediaPerfil(p, k)));
  if (vis('rieles') && R && R.rieles) R.rieles.lineas.forEach(([a, b]) => { const A = T(a), B = T(b); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineWidth = TRAZO * u; g.strokeStyle = plot ? CANAL.riel.cPlot : CANAL.riel.c; g.stroke(); });

  // Strings: contorno de color alrededor de sus paneles + rótulo "String N"
  if (vis('strings') && R && o.SI) o.SI.lista.forEach((x, i) => {
    const pans = x.st.panels.map(k2 => R.porKey.get(k2)).filter(Boolean); if (!pans.length) return;
    const col = colorString(p, x.st), pad = s ? 180 / s : 6;
    // un contorno por techo, para que no cruce entre techos
    const porTecho = new Map(); pans.forEach(pn => { if (!porTecho.has(pn.rid)) porTecho.set(pn.rid, []); porTecho.get(pn.rid).push(...pn.q); });
    let top = null;
    porTecho.forEach(pts => {
      const h = orientCW(hull(pts)), poly = inflar(h, pad).map(T);
      if (p.encerrarStrings === true || (!plot && o.step === 'strings')) { /* encerrados solo si se pide (en Cotas, etiquetas y textos); en el paso Strings, siempre en pantalla */ path(g, poly, true); g.lineJoin = 'round'; g.lineWidth = 1.1 * u; g.strokeStyle = plot ? (col === '#FFE14D' ? '#C9A800' : col) : col; g.stroke(); }
      const tp = poly.reduce((m, q) => q[1] < m[1] ? q : m, poly[0]); if (!top || tp[1] < top[1]) top = tp;
    });
    if (top && o.rotulos !== false) {
      const tf = [(top[0] + V.ox) / k, (top[1] + V.oy) / k];
      etiqueta(g, o, { p, of: 'string', id: x.st.id, et: x.st.etq, txt: x.st.etqTxt || `String ${i + 1}`, anchorF: tf, attach: () => top, def: [top[0] - 20 * uE(x.st.etq), top[1] - 23 * uE(x.st.etq)], izqDef: true, k, V, u, plot, color: tc() });
    }
  });

  // Canalización. Como tubo, los extremos que tocan otro tubo del mismo circuito se ven unidos (T, codo o copla)
  const tubos = !p.canalVer || o.bn || !vis('canal') ? [] : p.rutas.filter(r => CON_TUBO.has(r.k) && r.pts.length > 1).map(rt => ({ rt, pts: rt.pts.map(T), R: radioTubo(rt, s, k, (plot ? .6 : 1.1) * TRAZO * u), g: rt.k === 'sub' ? 'ca' : rt.k === 'subcc' ? 'cc' : rt.k }));
  const union = unir(tubos, tocan(tubos));
  p.rutas.forEach(rt => {
    const C = CANAL[rt.k] || CANAL.ca, pts = rt.pts.map(T), sel = esSel(o, 'ruta', rt.id); if (pts.length < 2) return;
    if (!vis(C.riel ? 'rieles' : 'canal')) return;
    const comoTubo = p.canalVer && !o.bn && CON_TUBO.has(rt.k), rT = comoTubo ? radioTubo(rt, s, k, (plot ? .6 : 1.1) * TRAZO * u) : 0;
    if (sel) { path(g, pts); g.lineWidth = 6 + 2 * rT; g.strokeStyle = 'rgba(250,183,4,.35)'; g.stroke(); }
    const colR = C.libre ? (rt.color || C.c) : C.c, dashR = C.libre ? (rt.dash ? [10, 6] : []) : C.dash;
    if (C.doble) { lineaDoble(g, pts, plot ? (C.cPlot || colR) : colR, u, mediaPerfil(p, k)); if (sel) grips(g, pts); return; }
    if (comoTubo) {
      const pvc = DE_PVC.has(rt.k), color = p.canalVer === 'color';
      const corte = union.pts[tubos.findIndex(q => q.rt === rt)]; tubo(g, corte, rT, color ? C.c : pvc ? PVC : ACERO);
      // lo subterráneo lleva su línea al centro: roja en el tubo gris; en el tubo rojo, solo la segmentada de CC
      if (pvc && (!color || C.dash.length)) { path(g, corte); g.setLineDash(C.dash.map(d => d * u)); g.lineWidth = Math.max(rT * .5, .5 * u); g.strokeStyle = color ? '#fff' : C.c; g.lineJoin = 'round'; g.stroke(); g.setLineDash([]); }
    }
    else { path(g, pts); g.setLineDash(dashR.map(d => d * u)); g.lineWidth = (plot ? .6 : 1.1) * TRAZO * u; g.strokeStyle = plot && C.libre && colR === '#FFFFFF' ? '#222' : plot && C.cPlot ? C.cPlot : colR; g.lineJoin = 'round'; g.stroke(); g.setLineDash([]); }
    if (sel) grips(g, pts);
    // etiqueta propia (se mueve, cambia de tamaño, se fija o se quita)
    if (o.rotulos !== false) { const m = Math.floor((rt.pts.length - 1) / 2), mid = lerp(rt.pts[m], rt.pts[m + 1], .5), a = T(mid);
      etiqueta(g, o, { p, of: 'ruta', id: rt.id, et: rt.etq, txt: rt.etqTxt || C.corto, anchorF: mid, attach: () => a, def: [a[0] + 8 * uE(rt.etq), a[1] - 10 * uE(rt.etq)], k, V, u, plot, color: plot ? (C.cPlot || C.c) : C.c }); }
  });

  union.piezas.forEach(q => { const { rt } = tubos[q.b]; q.tubos.forEach(z => tubo(g, z.pts, z.R, p.canalVer === 'color' ? CANAL[rt.k].c : DE_PVC.has(rt.k) ? PVC : ACERO)); });

  // Equipos (a escala, con rótulo al costado como en los planos)
  if (vis('equipos')) p.equipos.forEach(e => {
    const E = EQUIPOS[e.k] || EQUIPOS.inv, c = T([e.x, e.y]), sel = esSel(o, 'equipo', e.id);
    const tp = tamEquipoPx(p, e), md = tp.md; let w = tp.w * k, h = tp.h * k; w = Math.max(w, 2); h = Math.max(h, 2);   // a su tamaño, igual en el editor que en informes y planos
    g.save(); g.translate(c[0], c[1]); g.rotate((e.ang || 0) * Math.PI / 180);
    // Medidas del equipo (ancho × profundidad en mm), como cotas pegadas al símbolo
    const real = esReal(p, e);
    if (real && medidaVisible(p, e)) {
      const col = NEGRO ? '#111' : plot ? '#fff' : '#FAB704', off = 9 * UD, tk = 3 * UD, fs = 9.5 * UD * (e.tamMed || 1), tW = e.medW || fmt(md.w, 0), tH = e.medH || fmt(md.h, 0);
      const verW = e.sinMed !== 'w', verH = e.sinMed !== 'h';   // e.sinMed: una de las dos cotas quitada a mano
      g.strokeStyle = col; g.lineWidth = .8 * u; g.beginPath();
      if (verW) { g.moveTo(-w / 2, -h / 2 - off); g.lineTo(w / 2, -h / 2 - off); g.moveTo(-w / 2, -h / 2 - off - tk); g.lineTo(-w / 2, -h / 2 - 2 * UD); g.moveTo(w / 2, -h / 2 - off - tk); g.lineTo(w / 2, -h / 2 - 2 * UD); }
      if (verH) { g.moveTo(w / 2 + off, -h / 2); g.lineTo(w / 2 + off, h / 2); g.moveTo(w / 2 + 2 * UD, -h / 2); g.lineTo(w / 2 + off + tk, -h / 2); g.moveTo(w / 2 + 2 * UD, h / 2); g.lineTo(w / 2 + off + tk, h / 2); }
      g.stroke();
      [...(verW ? [[-w / 2, -h / 2 - off], [w / 2, -h / 2 - off]] : []), ...(verH ? [[w / 2 + off, -h / 2], [w / 2 + off, h / 2]] : [])].forEach(q => { g.beginPath(); g.moveTo(q[0] - 2 * UD, q[1] + 2 * UD); g.lineTo(q[0] + 2 * UD, q[1] - 2 * UD); g.stroke(); });
      if (verW) { texto(g, tW, 0, -h / 2 - off - 2 * UD, { size: fs, color: col, halo: hl('rgba(0,0,0,.8)'), align: 'center', base: 'bottom' }); hitTexto(g, o, { k: 'medW', id: e.id }, tW, 0, -h / 2 - off - 2 * UD, fs, 'center', 'bottom'); }
      if (verH) { g.save(); g.translate(w / 2 + off + 2 * UD, 0); g.rotate(Math.PI / 2); texto(g, tH, 0, 0, { size: fs, color: col, halo: hl('rgba(0,0,0,.8)'), align: 'center', base: 'bottom' }); hitTexto(g, o, { k: 'medH', id: e.id }, tH, 0, 0, fs, 'center', 'bottom'); g.restore(); }
    }
    const frente = real;
    if (frente) equipoFrente(g, e, E, md, w, h, plot, u);
    else equipoPlanta(g, e, E, w, h, plot, u, w / (md.w || 1));
    if (e.relleno) { const sq = !frente && !['marca', 'libre'].includes(e.k), aw = sq ? Math.min(w, h) : w, ah = sq ? Math.min(w, h) : h;
      let col = e.k === 'libre' ? (e.color || '#FFFFFF') : e.k === 'marca' ? '#FF2B2B' : E.c; if (plot && col === '#FFFFFF') col = '#222'; if (plot && col === '#FFE14D') col = '#C9A800';
      rellenoArea(g, e.relleno, aw, ah, col, u); }
    g.restore();
    // marco de color y rótulo
    if (o.rotulos !== false) {
      // por defecto: inversor, batería y cargadores rotulan a la izquierda; tableros y medidor a la derecha (así no se tapan)
      const ue = uE(e.etq), der = ['tg', 'tfv', 'med', 'cdj'].includes(e.k), sg = der ? 1 : -1, ex = c[0] + sg * (w / 2 + 5 * ue), ey = c[1] - h / 2 - 5 * ue;
      const caja = [c[0] - w / 2 - 5 * ue, c[1] - h / 2 - 5 * ue, c[0] + w / 2 + 5 * ue, c[1] + h / 2 + 5 * ue];
      const abajo = e.k === 'bpc' || e.k === 'marca';
      etiqueta(g, o, { p, of: 'equipo', id: e.id, et: e.etq, txt: e.rotulo || E.n.toUpperCase(), cursiva: LETRA === 'cad', anchorF: [e.x, e.y], def: abajo ? [c[0] - 30 * ue, c[1] + h / 2 + 22 * ue] : [ex + sg * 4 * ue, ey - 12 * ue], izqDef: abajo ? false : !der, k, V, u, plot, color: tc(),
        attach: L => [L[0] < c[0] ? caja[0] : caja[2], L[1] < c[1] ? caja[1] : caja[3]] });
    }
    if (sel && e.k === 'med' && real) { const a = (e.ang || 0) * Math.PI / 180; grips(g, [...esquinasMed(e, w, h).map(q => [c[0] + q[0] * Math.cos(a) - q[1] * Math.sin(a), c[1] + q[0] * Math.sin(a) + q[1] * Math.cos(a)]), c]); }
    else if (sel) grips(g, [[c[0] - w / 2, c[1] - h / 2], [c[0] + w / 2, c[1] - h / 2], [c[0] + w / 2, c[1] + h / 2], [c[0] - w / 2, c[1] + h / 2], c]);
  });

  if (vis('equipos') && o.rotulos !== false) rotulosMuro(g, p, T, o, { k, V, u, plot });

  if (vis('figuras')) figuras(g, p, T, o, u, plot);

  // Nivel de piso (para medir alturas en la vista de frente)
  if (p.suelo != null) { const y = p.suelo * k - V.oy, x0 = -V.ox, x1 = (p.w || 1000) * k - V.ox;
    g.setLineDash([10 * u, 5 * u]); g.lineWidth = 1.2 * u; g.strokeStyle = plot ? '#555' : 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.setLineDash([]);
    const tp = p.pisoTxt || 'NIVEL DE PISO ±0,00', fp = 10 * UD * (p.pisoTam || 1);
    texto(g, tp, x0 + 6 * UD, y - 4 * UD, { size: fp, color: tc('#333'), halo: hl('rgba(0,0,0,.75)') }); hitTexto(g, o, { k: 'piso' }, tp, x0 + 6 * UD, y - 4 * UD, fp); }

  // Cotas
  if (vis('cotas')) {
    const cota = (A, B, txt, col, ref, ct) => {
      const a = T(A), b = T(B), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = -Math.sin(ang) * 6 * UD, ny = Math.cos(ang) * 6 * UD;
      g.strokeStyle = col; g.lineWidth = 1.2 * u; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
      g.moveTo(a[0] - nx, a[1] - ny); g.lineTo(a[0] + nx, a[1] + ny); g.moveTo(b[0] - nx, b[1] - ny); g.lineTo(b[0] + nx, b[1] + ny); g.stroke();
      // tics oblicuos estilo arquitectura
      [a, b].forEach(q => { g.beginPath(); g.moveTo(q[0] - 4 * UD, q[1] + 4 * UD); g.lineTo(q[0] + 4 * UD, q[1] - 4 * UD); g.stroke(); });
      const m = lerp(a, b, .5); let rot = ang; if (rot > Math.PI / 2 || rot < -Math.PI / 2) rot += Math.PI;
      g.save(); g.translate(m[0] - nx * 1.2, m[1] - ny * 1.2); g.rotate(rot); const fs = 11 * UD * (p.tamCotas || 1) * ((ct && ct.tam) || 1); texto(g, txt, 0, -2 * UD, { size: fs, color: NEGRO ? '#111' : col, halo: hl('rgba(0,0,0,.8)'), align: 'center', base: 'bottom' });
      if (ct) hitTexto(g, o, { k: 'cota', id: ct.id }, txt, 0, -2 * UD, fs, 'center', 'bottom'); g.restore();
    };
    if (p.ref && !plot && (o.step === 'escala' || o.verRef)) cota(p.ref.a, p.ref.b, p.ref.mm ? `${fmt(p.ref.mm / 1000, 2)} m · REF` : '? m', '#FAB704', true);
    p.cotas.forEach(ct => { const sel = esSel(o, 'cota', ct.id); cota(ct.a, ct.b, textoCota(p, ct), sel ? '#FAB704' : (NEGRO ? '#111' : '#FFFFFF'), false, ct); if (sel) grips(g, [T(ct.a), T(ct.b)]); });
  }

  // Textos (alto en mm reales, como TEXT de AutoCAD)
  if (vis('textos')) p.textos.forEach(tx => {
    const q = T(tx.p), size = Math.max(1, altoTextoPx(p, tx) * k), sel = esSel(o, 'texto', tx.id);
    const col = colorTexto(tx.c), lineas = String(tx.s).split('\n'), ih = size * INTERLINEA;
    const cursiva = LETRA === 'cad';                     // la misma letra de las etiquetas de los equipos
    g.font = (cursiva ? 'italic ' : '') + fuente(size); const wt = Math.max(...lineas.map(l => g.measureText(l).width));
    if (tx.guia) {                                         // línea de referencia igual a la de las etiquetas: del elemento al texto, subrayando la primera línea
      const A = T(tx.guia), izq = A[0] > q[0] + wt / 2;
      const xb = izq ? q[0] + wt + 2 * UD : q[0] - 2 * UD, yb = q[1] + 3 * UD;
      g.strokeStyle = col; g.lineWidth = .55 * u; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(xb, yb); g.lineTo(izq ? q[0] - 2 * UD : q[0] + wt + 2 * UD, yb); g.stroke();
      g.beginPath(); g.arc(A[0], A[1], Math.max(1.2, 1.4 * u), 0, Math.PI * 2); g.fillStyle = col; g.fill();
    }
    g.save(); g.translate(q[0], q[1]); if (!tx.guia && tx.ang) g.rotate(-tx.ang * Math.PI / 180);   // giro como en AutoCAD (antihorario)
    lineas.forEach((l, i) => texto(g, l, 0, i * ih, { size, color: col, italic: cursiva, halo: NEGRO ? null : plot ? haloDe(col).replace(/[\d.]+\)$/, '.5)') : haloDe(col) }));
    if (sel) { g.strokeStyle = '#FAB704'; g.lineWidth = 1; g.setLineDash([4, 3]); g.strokeRect(-3, -size, wt + 6, size + 5 + (lineas.length - 1) * ih); g.setLineDash([]); }
    g.restore(); if (sel) grips(g, [q]);
  });

  // Burbujas de detalle: un círculo que muestra ampliada una parte del dibujo, con línea hasta el lugar
  if (!o.sinDetalles && vis('textos')) (p.detalles || []).forEach(d => {
    const z = d.z || 3, C = T(d.p), S = T(d.c), Rb = radioBurbuja(d) * k, rs = Rb / z, sel = esSel(o, 'det', d.id), ud = UD;
    const col = sel ? '#FAB704' : tc(), dd = Math.hypot(C[0] - S[0], C[1] - S[1]) || 1, ux = (C[0] - S[0]) / dd, uy = (C[1] - S[1]) / dd;
    g.strokeStyle = col; g.lineWidth = .9 * u;
    if (dd > rs + Rb) { g.beginPath(); g.moveTo(S[0] + ux * rs, S[1] + uy * rs); g.lineTo(C[0] - ux * Rb, C[1] - uy * Rb); g.stroke(); }
    g.beginPath(); g.arc(S[0], S[1], rs, 0, 7); g.stroke();
    g.save(); g.beginPath(); g.arc(C[0], C[1], Rb, 0, 7); g.clip(); g.fillStyle = plot ? '#fff' : '#1b232b'; g.fill();
    const k2 = k * z, capas = new Set(o.capas || CAPAS.map(x => x.id));
    if (o.bn) capas.delete('foto'); else capas.add('foto');      // la burbuja lleva su foto (en blanco y negro, solo el dibujo)
    dibujar(g, p, { k: k2, ox: d.c[0] * k2 - C[0], oy: d.c[1] * k2 - C[1] }, { ...o, sinDetalles: true, soloFoto: false, fondo: o.bn ? null : undefined, sel: null, hits: null, temp: null, capas });
    g.restore(); UD = ud;
    g.beginPath(); g.arc(C[0], C[1], Rb, 0, 7); g.strokeStyle = col; g.lineWidth = 1.3 * u; g.stroke();
    if (d.ver !== false) { const tr = d.rot || rotuloBurbuja(p, d, k, o), fr = 10 * UD * (d.tamRot || 1); texto(g, tr, C[0], C[1] + Rb + 4 * UD, { size: fr, color: tc(), halo: hl('rgba(0,0,0,.7)'), align: 'center', base: 'top' }); hitTexto(g, o, { k: 'det', id: d.id }, tr, C[0], C[1] + Rb + 4 * UD, fr, 'center', 'top'); }
    if (sel) grips(g, [S]);
  });

  // Norte
  if (p.norte && (vis('textos') || plot)) dibujarNorte(g, T([p.norte.x, p.norte.y]), p.norte.ang, 34 * UD * (p.norte.tam || 1), p.norte.color === 'negro' ? true : p.norte.color === 'blanco' ? false : NEGRO, o.sel && o.sel.t === 'norte');

  if (o.temp) o.temp(g, T);
}

/* ¿Se muestran las medidas de este equipo? Lo suyo manda; si no dice nada, lo de la hoja */
export const medidaVisible = (p, e) => e.verMed === true || (e.verMed !== false && !!p.verMedidas);
/* Id de una etiqueta. Los equipos del muro usan números: se les antepone «m» */
export const idEtq = (of, x) => of === 'muro' ? 'm' + x.id : x.id;
/* Nombres y medidas de los equipos del muro: la misma etiqueta con línea guía y las mismas cotas (mm) que los demás equipos.
   Las cotas siguen el frente del equipo, también en perspectiva: ancho arriba y alto a la derecha */
function rotulosMuro(g, p, T, o, { k, V, u, plot }) {
  const col = tc(), fs = 9.5 * UD * (p.tamCotas || 1);
  const F = frentesMuro(p, imgDe).map(({ i, q }) => ({ i, q, Q: q.map(T), med: medidaVisible(p, i) }));
  F.filter(f => f.med).forEach(({ i, Q }) => { cotaLado(g, Q[0], Q[1], fmt(i.w * 10, 0), col, fs, u); cotaLado(g, Q[1], Q[2], fmt(i.h * 10, 0), col, fs, u); });
  F.forEach(({ i, q, Q, med }) => {
    const abajo = i.k === 'bpc', A = abajo ? Q[3] : Q[0], sube = med ? 15 * UD + fs : 12 * UD;   // la bandeja rotula por debajo: arriba tiene los tableros
    etiqueta(g, o, { p, of: 'muro', id: idEtq('muro', i), et: i.etq, txt: i.etqTxt || i.n.toUpperCase(), cursiva: LETRA === 'cad', anchorF: q[abajo ? 3 : 0], attach: () => A, def: [A[0] + 6 * UD, A[1] + (abajo ? 20 * UD : -sube)], izqDef: false, k, V, u, plot, color: tc() });
  });
}
/* Cota pegada a un lado a→b de un equipo (px de pantalla), por fuera si el contorno va en el sentido del reloj */
function cotaLado(g, a, b, txt, col, fs, u) {
  const d = norm([b[0] - a[0], b[1] - a[1]]), n = [d[1], -d[0]], P = (q, m) => [q[0] + n[0] * m * UD, q[1] + n[1] * m * UD], A = P(a, 9), B = P(b, 9), c = P(lerp(a, b, .5), 11);
  g.strokeStyle = col; g.lineWidth = .8 * u; g.beginPath();
  [[A, B], [P(a, 2), P(a, 12)], [P(b, 2), P(b, 12)], ...[A, B].map(q => [[q[0] - 2 * UD, q[1] + 2 * UD], [q[0] + 2 * UD, q[1] - 2 * UD]])].forEach(([x, y]) => { g.moveTo(...x); g.lineTo(...y); }); g.stroke();
  g.save(); g.translate(...c); g.rotate(Math.atan2(n[0], -n[1])); texto(g, txt, 0, 0, { size: fs, color: col, halo: hl('rgba(0,0,0,.8)'), align: 'center', base: 'bottom' }); g.restore();
}

/* Figuras libres (barra izquierda, en cualquier paso): p.figuras = [{ id, f, pts, col, dash, gr, rel }]
   f: 'linea' | 'flecha' (puntos abiertos) · 'poly' (cerrada) · 'rect' (2 esquinas opuestas) · 'circ' (centro y un punto del borde).
   gr: grosor 1 fino, 2 medio, 3 grueso · rel: relleno ('solido', 'diag', 'cruz', 'horiz') en las cerradas. El blanco sale negro al imprimir. */
export const NOMBRE_FORMA = { linea: 'Línea', flecha: 'Flecha', rect: 'Rectángulo', circ: 'Círculo', poly: 'Figura libre' };
export const esCerrada = f => ['rect', 'circ', 'poly'].includes(f.f);
export const rectDe = (a, b) => [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
const GROSOR_FORMA = { 1: 1.2, 2: 2.2, 3: 3.6 };
function figuras(g, p, T, o, u, plot) {
  (p.figuras || []).forEach(f => {
    const P = f.pts.map(T); if (P.length < 2) return;
    const sel = esSel(o, 'forma', f.id), col = plot && (!f.col || f.col === '#FFFFFF') ? '#111' : (f.col || '#FFFFFF');
    const trazar = () => { g.beginPath(); if (f.f === 'circ') g.arc(P[0][0], P[0][1], dist(P[0], P[1]), 0, Math.PI * 2); else path(g, f.f === 'rect' ? rectDe(P[0], P[1]) : P, esCerrada(f)); };
    if (esCerrada(f) && f.rel) {                       // relleno: recortado a la figura
      const L = f.f === 'circ' ? [[P[0][0] - dist(P[0], P[1]), P[0][1] - dist(P[0], P[1])], [P[0][0] + dist(P[0], P[1]), P[0][1] + dist(P[0], P[1])]] : P;
      const xs = L.map(q => q[0]), ys = L.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      g.save(); trazar(); g.clip(); g.translate((x0 + x1) / 2, (y0 + y1) / 2); rellenoArea(g, f.rel, x1 - x0, y1 - y0, col, u); g.restore();
    }
    const lw = (GROSOR_FORMA[f.gr] || GROSOR_FORMA[1]) * u;
    if (sel) { trazar(); g.lineWidth = lw + 5; g.strokeStyle = 'rgba(250,183,4,.35)'; g.stroke(); }
    trazar(); g.setLineDash(f.dash ? [10 * u, 6 * u] : []); g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = col; g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
    if (f.f === 'flecha') {                            // punta en el último punto
      const a = P[P.length - 2], b = P[P.length - 1], L = dist(a, b) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, s = Math.max(7 * UD, lw * 4);
      g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - ux * s - uy * s * .4, b[1] - uy * s + ux * s * .4); g.lineTo(b[0] - ux * s + uy * s * .4, b[1] - uy * s - ux * s * .4); g.closePath(); g.fillStyle = col; g.fill();
    }
    if (sel) grips(g, P);
  });
}

/* Perfil de estructura: rectángulo angosto por tramo (se lee como un riel; es un solo perfil) */
export function lineaDoble(g, pts, col, u = 1, media = 2.2 * u) {
  const sep = media; g.strokeStyle = col; g.lineWidth = .8 * TRAZO * u; g.setLineDash([]);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L * sep, ny = (b[0] - a[0]) / L * sep;
    g.beginPath(); g.moveTo(a[0] + nx, a[1] + ny); g.lineTo(b[0] + nx, b[1] + ny); g.lineTo(b[0] - nx, b[1] - ny); g.lineTo(a[0] - nx, a[1] - ny); g.closePath(); g.stroke();
  }
}
/* Relleno de un área (centrada en 0,0): 'solido' = pintada con su color más transparente;
   'diag' / 'cruz' / 'horiz' = achurado (sombreado, como el Hatch de AutoCAD) */
export const RELLENOS = { solido: 'Pintar (tarro)', diag: 'Achurado diagonal', cruz: 'Achurado cruzado', horiz: 'Achurado horizontal' };
export function rellenoArea(g, tipo, w, h, col, u = 1) {
  g.save(); g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip();
  if (tipo === 'solido') { g.globalAlpha = .3; g.fillStyle = col; g.fillRect(-w / 2, -h / 2, w, h); g.restore(); return; }
  g.strokeStyle = col; g.globalAlpha = .75; g.lineWidth = .8 * u;
  const paso = Math.max(4 * UD, Math.min(w, h) / 8, 2), L = w + h;
  g.beginPath();
  if (tipo === 'diag' || tipo === 'cruz') for (let t = -L; t <= L; t += paso) { g.moveTo(-w / 2 + t, h / 2); g.lineTo(-w / 2 + t + h, -h / 2); }
  if (tipo === 'cruz') for (let t = -L; t <= L; t += paso) { g.moveTo(-w / 2 + t, -h / 2); g.lineTo(-w / 2 + t + h, h / 2); }
  if (tipo === 'horiz') for (let y = -h / 2 + paso / 2; y < h / 2; y += paso) { g.moveTo(-w / 2, y); g.lineTo(w / 2, y); }
  g.stroke(); g.restore();
}
/* Etiqueta de un equipo o una canalización: texto subrayado con línea guía hasta su dueño.
   et = { dx, dy (posición propia, px de la foto, desde el ancla), ax, ay (adónde apunta la línea guía, px de la foto desde el ancla),
   tam, fijo, oculta }. Sin dx/dy va en su lugar por defecto; sin ax/ay la guía apunta a su dueño.
   En el editor deja su caja en o.hits para poder elegirla y arrastrarla. */
const TAM_ETQ = { incl: .45, inclb: .45 };   // la inclinación de techos y bloques, más chica que las demás etiquetas
function etiqueta(g, o, { p, of, id, et = {}, txt, anchorF, def, izqDef, attach, k, V, u, plot, color, cursiva = false }) {
  et = et || {}; if (et.oculta || !txt) return;
  const gen = (p && p.tamEtq) || 1, Tp = q => [q[0] * k - V.ox, q[1] * k - V.oy];
  const size = Math.max(2, ((p && p.w) || 1000) / 110 * k * (et.tam || 1) * gen * (TAM_ETQ[of] || 1));   // siempre parte del dibujo
  const L = et.dx != null ? Tp([anchorF[0] + et.dx, anchorF[1] + et.dy]) : def;
  g.font = (cursiva ? 'italic ' : '') + fuente(size);
  const ue = UD;   // márgenes del texto, en la misma unidad que el texto
  const wt = anchoTexto(g, txt) + 4 * ue, A = et.ax != null ? Tp([anchorF[0] + et.ax, anchorF[1] + et.ay]) : attach(L), izq = et.dx != null ? L[0] < A[0] : !!izqDef;
  const x0 = izq ? L[0] - wt : L[0], x1 = izq ? L[0] : L[0] + wt;
  g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(L[0], L[1]); g.lineTo(izq ? x0 : x1, L[1]); g.strokeStyle = tc('#222'); g.lineWidth = .55 * u; g.stroke();
  if (et.ax != null) { g.beginPath(); g.arc(A[0], A[1], Math.max(1.2, 1.4 * u), 0, 7); g.fillStyle = tc('#222'); g.fill(); }   // punto donde indica
  texto(g, txt, izq ? x1 - 2 * ue : x0 + 2 * ue, L[1] - 3 * ue, { size, color, halo: hl('rgba(0,0,0,.75)'), align: izq ? 'right' : 'left', italic: cursiva });
  const caja = [x0 - 2, L[1] - size - 4 * ue, x1 + 2, L[1] + 3 + (String(txt).split('\n').length - 1) * size * ALTO_RENGLON];
  if (o.hits) o.hits.push({ t: 'etq', of, id, caja, txt, anchor: anchorF, pos: [(L[0] + V.ox) / k, (L[1] + V.oy) / k], punta: [(A[0] + V.ox) / k, (A[1] + V.oy) / k] });
  if (!plot && o.sel && o.sel.t === 'etq' && o.sel.of === of && o.sel.id === id) { g.setLineDash([4, 3]); g.strokeStyle = et.fijo ? '#9DB0BD' : '#FAB704'; g.lineWidth = 1; g.strokeRect(caja[0], caja[1], caja[2] - caja[0], caja[3] - caja[1]); g.setLineDash([]); if (!et.fijo) grips(g, [A]); }
}
/* Nombre de un elemento (zona) escrito dentro de su área, en su color, en hasta 3 líneas. Busca el tamaño más
   grande que quepa (desde el de las etiquetas hasta menos de la mitad); si no cabe, devuelve false (va como etiqueta). */
/* Parte un texto en renglones que quepan en W, respetando los saltos escritos a mano */
function partir(g, txt, W) {
  const lineas = [];
  String(txt).split('\n').forEach(r => { let l = ''; r.split(/\s+/).filter(Boolean).forEach(w => { const t = l ? l + ' ' + w : w; if (l && g.measureText(t).width > W) { lineas.push(l); l = w; } else l = t; }); if (l) lineas.push(l); });
  return lineas;
}
function nombreDentro(g, txt, z, c, k, color, p, plot) {
  const fc = z.forma === 'circ' ? .7 : .9, W = z.w * k * fc, H = z.h * k * fc;
  const base = Math.max(3, (p.w || 1000) / 110 * k * (p.tamEtq || 1) * ((z.etq && z.etq.tam) || 1)), maxL = Math.max(3, String(txt).split('\n').length);
  for (let size = base; size >= Math.max(3, base * .45); size *= .9) {
    g.font = fuente(size); const lineas = partir(g, txt, W);
    if (lineas.length > maxL || lineas.length * size * 1.15 > H || lineas.some(x => g.measureText(x).width > W)) continue;
    g.save(); g.translate(c[0], c[1]); g.rotate((z.ang || 0) * Math.PI / 180);
    lineas.forEach((x, i) => texto(g, x, 0, (i - (lineas.length - 1) / 2) * size * 1.15, { size, color, halo: hl('rgba(0,0,0,.55)'), align: 'center', base: 'middle', bold: true }));
    g.restore(); return true;
  }
  return false;
}
/* Texto dentro de una zona: el tamaño más grande que quepa en hasta 3 líneas (si no, letra chica en una línea) y
   las cajas de cada línea en px (giradas con la zona), para abrir el hueco en el achurado */
function textoZona(g, txt, z, c, k, p) {
  const fc = z.forma === 'circ' ? .7 : .9, W = z.w * k * fc, H = z.h * k * fc, maxL = Math.max(3, txt.split('\n').length);
  const base = Math.max(3, (p.w || 1000) / 110 * k * (p.tamEtq || 1) * ((z.etq && z.etq.tam) || 1));
  let res = null;
  for (let size = base; size >= Math.max(3, base * .45); size *= .9) {
    g.font = fuente(size, { peso: 300 }); const lineas = partir(g, txt, W);
    if (lineas.length > maxL || lineas.length * size * 1.15 > H || lineas.some(x => g.measureText(x).width > W)) continue;
    res = { size, lineas }; break;
  }
  if (!res) res = { size: Math.max(3, base * .45), lineas: txt.split('\n') };
  g.font = fuente(res.size, { peso: 300 });
  const a = (z.ang || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), m = res.size * .25, n = res.lineas.length;
  const cajas = res.lineas.map((x, i) => { const w = g.measureText(x).width / 2 + m, y = (i - (n - 1) / 2) * res.size * 1.15, h = res.size * .6 + m * .4;
    return [[-w, y - h], [w, y - h], [w, y + h], [-w, y + h]].map(([X, Y]) => [c[0] + X * co - Y * si, c[1] + X * si + Y * co]); });
  return { ...res, cajas, c };
}
/* Color más oscuro para imprimir sobre blanco (los colores de zona son claros) */
const oscurecer = c => { const n = parseInt(c.slice(1, 7), 16), f = v => Math.round(v * .7).toString(16).padStart(2, '0'); return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255); };
/* Panel con aspecto real: marco de aluminio, celdas (6 a lo ancho, 24 medias celdas a lo largo) y brillo. pts: 4 esquinas en px de pantalla */
function sombraPanel(g, pts) { const d = Math.min(dist(pts[0], pts[1]), dist(pts[0], pts[3])) * .045; path(g, pts.map(q => [q[0] + d, q[1] + d * 1.4]), true); g.fillStyle = 'rgba(0,0,0,.38)'; g.fill(); }
function panelReal(g, pts, { u = 1, sel, bad, corto, rel, lugar } = {}) {
  panelFoto(g, pts, { corto, rel, lugar, luz: LUZ });
  if (bad) { path(g, pts, true); g.fillStyle = 'rgba(255,60,60,.45)'; g.fill(); }
  if (sel || bad) { path(g, pts, true); g.lineWidth = (sel ? 2.4 : 1.6) * u; g.strokeStyle = sel ? '#FAB704' : '#FF5A5A'; g.stroke(); }
}
/* Paneles de la hoja del techo puestos en esta foto (js/perspectiva.js): sombra, patas, canto y cara, de atrás hacia adelante */
function dibujarPersp(g, p, T, { real, plot, u }) {
  const L = panelesPersp(p, celdasFigura); if (!L.length) return;
  if (real) { g.save(); g.fillStyle = 'rgba(12,16,22,.46)'; g.filter = `blur(${Math.max(.5, dist(T(L[0].q[0]), T(L[0].q[1])) * .02).toFixed(1)}px)`; g.beginPath(); L.forEach(x => { x.sombra.map(T).forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); }); g.fill(); g.restore(); }
  L.forEach(x => {
    const q = x.q.map(T); if (!real) { panelDibujo(g, q, { plot, u }); return; }
    const w = Math.max(.6 * u, Math.min(dist(q[0], q[1]), dist(q[0], q[3])) * .03);
    x.patas.forEach(z => { const [a, b, c] = z.map(T); path(g, [a, b, c], true); g.lineJoin = 'round'; g.lineWidth = w * 1.5; g.strokeStyle = 'rgba(40,46,52,.8)'; g.stroke(); g.lineWidth = w; g.strokeStyle = '#BFC6CB'; g.stroke(); });
    path(g, x.canto.map(T), true); g.fillStyle = '#7E868D'; g.fill();
    panelReal(g, q, { u, corto: x.corto, rel: x.rel, lugar: x.q[0] });
  });
}
/* Canalización como tubo (p.canalVer: 'tubo' = del material, 'color' = del color del circuito). A la vista es EMT (acero);
   lo subterráneo es PVC, como en los planos de traspaso. La tierra y las líneas libres siguen como líneas */
export const CON_TUBO = new Set(['cc', 'ca', 'sub', 'subcc']);
const DE_PVC = new Set(['sub', 'subcc']), ACERO = '#B9C0C4', PVC = '#9BA3A8';
/* Radio en pantalla: el diámetro del ducto (rt.dia) a la escala de la foto, nunca más delgado que la línea normal.
   Sin escala no hay medida real: un grosor parecido, en proporción al diámetro */
const radioTubo = (rt, s, k, linea) => { const d = rt.dia || DIA_DUCTO; return Math.max(linea / 2, s ? d / 2 / s * k : d / DIA_DUCTO * .8 * UD); };
function tubo(g, pts, r, base) {
  const n = parseInt(base.slice(1), 16), tono = f => `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map(x => Math.min(255, Math.round(x * f))).join()})`;
  const traza = (w, d, col) => { g.beginPath(); pts.forEach((q, i) => { const x = q[0] + d, y = q[1] + d, z = pts[i + 1];
      if (!i) g.moveTo(x, y); else if (!z) g.lineTo(x, y); else g.arcTo(x, y, z[0] + d, z[1] + d, Math.min(r * 4.2, dist(pts[i - 1], q) / 2, dist(q, z) / 2)); });
    g.lineWidth = w * 2 * r; g.strokeStyle = col; g.stroke(); };
  g.save(); g.setLineDash([]); g.lineJoin = 'round'; g.lineCap = 'butt';
  traza(1.1, r * .7, 'rgba(0,0,0,.32)'); [[1, 0, .55], [.84, .06, .78], [.6, .17, .98], [.34, .3, 1.14], [.12, .38, 1.34]].forEach(([w, d, f]) => traza(w, -d * r, tono(f)));
  g.restore();
}
/* Un panel (o una figura) con el relleno y achurado verde de los paneles */
export function panelDibujo(g, pts, { plot, u = 1, sel } = {}) {
  if (pts.length < 3) return;
  path(g, pts, true); g.fillStyle = plot ? RELLENO_PANEL_PLOT : 'rgba(47,208,107,.16)'; g.fill();
  g.save(); path(g, pts, true); g.clip(); g.strokeStyle = plot ? VERDE_PLOT : 'rgba(47,208,107,.55)'; g.lineWidth = (plot ? .4 : .7) * TRAZO * u;
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const L = Math.max(x1 - x0, y1 - y0), paso = plot ? Math.max(2.5 * UD, Math.min(L / 14, 9 * UD)) : Math.max(4 * UD, Math.min(L / 9, 14 * UD));
  for (let t = -L; t <= L * 2; t += paso) { g.beginPath(); g.moveTo(x0 + t, y1); g.lineTo(x0 + t + (y1 - y0), y0); g.stroke(); }
  g.restore();
  path(g, pts, true); g.lineWidth = (plot ? .95 : 1.3) * TRAZO * u; g.strokeStyle = sel ? '#FAB704' : plot ? VERDE_PLOT : '#2FD06B'; g.stroke();
}

/* Vista para informes y planos, nítida: la foto va en JPEG (liviana) y el dibujo en una capa PNG
   transparente encima, así las líneas finas y los textos no se ven borrosos.
   W = ventana { x0, y0, bw } en px de la foto; wmm × hmm = tamaño en la hoja; PX = ancho en px.
   GROSOR: grosor de línea por mm de hoja (líneas finas, como un plot de AutoCAD). */
export const GROSOR = .22;
/* Vistas grandes (láminas A1): el trazo crece con el ancho de la vista desde 300 mm (×2,3 a 430 mm, tope ×2,5), para que el dibujo
   se vea tan marcado como en una hoja A4; las vistas de las hojas A4 quedan igual */
const grosorVista = wmm => GROSOR * Math.min(2.5, Math.max(1, 1 + (wmm - 300) / 100));
/* Blanco y negro: todo lo dibujado pasa a negro (lo blanco queda blanco), sin tocar la transparencia */
function monocromo(c) {
  const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const blanco = d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235; const v = blanco ? 255 : 17; d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(im, 0, 0);
}
export function vistaNitida(p, W, wmm, hmm, PX, { R, SI, fotoAlpha = 1, borrador, bn, textoBlanco, letra } = {}) {
  const asp = wmm / hmm, k = PX / W.bw, V = { k, ox: W.x0 * k, oy: W.y0 * k }, H = Math.round(PX / asp);
  const o = { plot: true, R, SI, u: PX / wmm * grosorVista(wmm), step: 'lamina', fotoAlpha, bn: !!bn, textoBlanco: !!textoBlanco && !bn && !!imgDe(p.img) && fotoAlpha >= .3, letra, mmPx: wmm / PX };
  const c = document.createElement('canvas'); c.width = PX; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, PX, H);
  if (borrador) { dibujar(g, p, V, o); return { foto: c.toDataURL('image/jpeg', .75), capa: null }; }
  dibujar(g, p, V, { ...o, soloFoto: true });
  const foto = c.toDataURL('image/jpeg', .9);
  const c2 = document.createElement('canvas'); c2.width = PX; c2.height = H;
  const g2 = c2.getContext('2d'), aparte = bn && tieneMuro(p);   // en blanco y negro el muro va en grises: en negro puro sería una mancha
  dibujar(g2, p, V, { ...o, ...(aparte ? { fondo: null } : {}), capas: new Set(CAPAS.map(x => x.id).filter(id => id !== 'foto')) });
  if (bn) monocromo(c2);
  if (aparte) {
    const c3 = document.createElement('canvas'); c3.width = PX; c3.height = H; pintarMuro(c3.getContext('2d'), p, V, imgDe, { mmPx: o.mmPx, leyenda: false });   // la leyenda es de colores
    g2.save(); g2.globalCompositeOperation = 'destination-over'; g2.filter = 'grayscale(1)'; g2.drawImage(c3, 0, 0); g2.restore();
  }
  return { foto, capa: c2.toDataURL('image/png') };
}
/* Celdas de una figura de 4 esquinas (filas × columnas), repartidas en perspectiva */
export function celdasFigura(f) {
  const [A, B, C, D] = f.pts, nf = Math.max(1, f.f || 1), nc = Math.max(1, f.c || 1), sep = f.sep ?? .04;
  const P = (s, t) => { const top = lerp(A, B, s), bot = lerp(D, C, s); return lerp(top, bot, t); };
  const out = [];
  for (let i = 0; i < nf; i++) for (let j = 0; j < nc; j++) {
    const s0 = (j + sep / 2) / nc, s1 = (j + 1 - sep / 2) / nc, t0 = (i + sep / 2) / nf, t1 = (i + 1 - sep / 2) / nf;
    out.push([P(s0, t0), P(s1, t0), P(s1, t1), P(s0, t1)]);
  }
  return out;
}
/* Texto de una cota: el escrito a mano (sirve en hojas sin escala) o el largo medido */
export function textoCota(p, ct) {
  if (ct.txt) return /^[\d.,]+$/.test(ct.txt.trim()) ? `${ct.txt.trim()} m` : ct.txt;
  const L = largoReal(p, ct.a, ct.b); return L != null ? `${fmt(L / 1000, 2)} m` : '?';
}
/* ¿Está elegido? (uno solo, o dentro de una selección múltiple) */
const esSel = (o, t, id) => !!o.sel && ((o.sel.t === t && o.sel.id === id) || (o.sel.t === 'multi' && o.sel.items.some(x => x.t === t && x.id === id)));
export function grips(g, pts) { pts.forEach(q => { g.fillStyle = '#3D7BFF'; g.fillRect(q[0] - 4, q[1] - 4, 8, 8); g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(q[0] - 4, q[1] - 4, 8, 8); }); }

/* Norte como el de los planos: rosa de 8 puntas (cardinales largas, diagonales cortas), cada punta partida en
   mitad roja y mitad negra, aro fino y una línea delgada desde la punta norte hasta la «N».
   negro = sin foto o elegido «Negro» (aro, línea y letra negros); si no, blancos sobre la foto (elegido «Blanco» o automático).
   Los grosores van con su tamaño, así se ve igual en pantalla, en el informe y en las láminas. */
export function dibujarNorte(g, c, angDeg, L, negro, sel) {
  const a = angDeg * Math.PI / 180, tinta = sel ? '#FAB704' : negro ? '#111' : '#fff', borde = negro ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.8)';
  const fino = Math.max(.6, L * .016), r = L * .36, RC = L * .62, RD = L * .34, base = L * .075;
  const ROJO = '#B3121A', NEGRO_P = '#151515';
  g.save(); g.translate(c[0], c[1]); g.rotate(a); g.lineJoin = 'miter';
  // aro
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.strokeStyle = tinta; g.lineWidth = fino; g.stroke();
  // puntas: primero las diagonales (quedan debajo), después las cardinales
  const punta = (t, R) => {
    const tip = [Math.cos(t) * R, Math.sin(t) * R], l = [Math.cos(t - Math.PI / 2) * base, Math.sin(t - Math.PI / 2) * base], d = [Math.cos(t + Math.PI / 2) * base, Math.sin(t + Math.PI / 2) * base];
    g.beginPath(); g.moveTo(0, 0); g.lineTo(tip[0], tip[1]); g.lineTo(l[0], l[1]); g.closePath(); g.fillStyle = ROJO; g.fill();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(tip[0], tip[1]); g.lineTo(d[0], d[1]); g.closePath(); g.fillStyle = NEGRO_P; g.fill();
    g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(tip[0], tip[1]); g.lineTo(d[0], d[1]); g.strokeStyle = borde; g.lineWidth = fino * .6; g.stroke();
  };
  for (let i = 0; i < 4; i++) punta(i * Math.PI / 2 - Math.PI / 4, RD);
  for (let i = 0; i < 4; i++) punta(i * Math.PI / 2 - Math.PI / 2, RC);
  // línea hasta la N
  g.beginPath(); g.moveTo(0, -RC); g.lineTo(0, -L); g.strokeStyle = tinta; g.lineWidth = fino; g.stroke();
  g.restore();
  const tl = [c[0] + Math.sin(a) * L * 1.2, c[1] - Math.cos(a) * L * 1.2];
  texto(g, 'N', tl[0], tl[1], { size: L * .3, color: tinta, halo: negro ? null : 'rgba(0,0,0,.55)', align: 'center', base: 'middle', font: '"Times New Roman", Georgia, serif', peso: 700 });
  return { c, tip: [c[0] + Math.sin(a) * L, c[1] - Math.cos(a) * L], r, L };
}

/* ---------- Equipos dibujados (en el sistema del equipo: centro en 0,0, ya girado) ---------- */
const SIN_MARCO = new Set(['bpc', 'marca', 'cp']);
const rrect = (g, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
/* Logo tipo Huawei: pétalos en abanico (contorno, como en los bloques de AutoCAD) */
function logoHuawei(g, cx, cy, r, col, lw) {
  g.save(); g.strokeStyle = col; g.lineWidth = lw;
  for (let i = 0; i < 8; i++) {
    const a = (-168 + i * 22.3) * Math.PI / 180;
    g.save(); g.translate(cx, cy + r * .45); g.rotate(a + Math.PI / 2); g.beginPath(); g.ellipse(0, -r * .5, r * .13, r * .5, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  }
  g.restore();
}
/* Pastilla del frente (donde va el logo y las luces) */
function pastilla(g, w, h, y, col, lw, u) {
  const pw = Math.min(w * .42, h * 2.6), ph = Math.max(pw * .3, 3 * UD);
  rrect(g, -pw / 2, y - ph / 2, pw, ph, ph / 2); g.strokeStyle = col; g.lineWidth = lw; g.stroke();
  logoHuawei(g, 0, y - ph * .12, ph * .42, col, lw * .7);
}
function equipoLibre(g, e, w, h, plot, u, relleno) {
  let col = e.color || '#FFFFFF'; if (plot && col === '#FFFFFF') col = '#222';
  g.fillStyle = relleno; g.fillRect(-w / 2, -h / 2, w, h); g.strokeStyle = col; g.lineWidth = 1 * u; g.strokeRect(-w / 2, -h / 2, w, h);
  if (e.txt) textoMultilinea(g, e.txt, w * .9, h * .9, col, u);
}
function textoMultilinea(g, txt, w, h, col, u) {
  const lineas = String(txt).split(/\||\n/);
  let size = Math.min(h / (lineas.length + 1.5), 13 * UD);
  /* medido de verdad: la línea más larga («FOTOVOLTAICO») cabe en el ancho de la caja */
  g.font = `italic ${pesoLetra()} ${size}px ${famLetra(false)}`;
  const ancho = Math.max(...lineas.map(l => g.measureText(l).width)); if (ancho > w) size *= w / ancho;
  if (size < .8) return;
  lineas.forEach((l, i) => texto(g, l, 0, (i - (lineas.length - 1) / 2) * size * 1.2, { size, color: col, align: 'center', base: 'middle', italic: true }));
}
export function equipoFrente(g, e, E, md, w, h, plot, u) {
  const col = plot ? (E.c === '#FFE14D' ? '#C9A800' : E.c === '#FF3DFF' ? '#C000C0' : E.c === '#00E5FF' ? '#0097A7' : E.c === '#FFFFFF' ? '#222' : E.c) : E.c;
  const lw = (plot ? TRAZO_PLOT : 1) * u, relleno = plot ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.08)';
  g.strokeStyle = col; g.lineWidth = lw;
  const caja = (r = 0) => { rrect(g, -w / 2, -h / 2, w, h, r); g.fillStyle = relleno; g.fill(); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
  switch (e.k) {
    case 'inv': caja(Math.min(w, h) * .12); pastilla(g, w, h, -h * .12, col, lw, u);
      g.strokeRect(-w * .09, h / 2, w * .18, Math.max(2, h * .035)); cablesCC(g, e, w, h, w / (md.w || 1), plot, u); break;   // conectores abajo
    case 'sg': caja(Math.min(w, h) * .14); logoHuawei(g, 0, -h * .1, Math.min(w, h) * .07, col, lw * .7); break;
    case 'bat': {
      const mods = md.mods || 3;
      const top = -h / 2, hTop = h * 240 / (240 + mods * 360), hMod = (h - hTop) / mods;
      g.fillStyle = relleno; g.fillRect(-w / 2, top, w, h); g.strokeRect(-w / 2, top, w, h);
      g.beginPath(); for (let i = 0; i < mods; i++) { const y = top + hTop + i * hMod; g.moveTo(-w / 2, y); g.lineTo(w / 2, y); } g.stroke();
      // rieles laterales (bracket) y patas
      g.beginPath(); [-1, 1].forEach(sg => { const x = sg * (w / 2 - w * .03); g.moveTo(x, top); g.lineTo(x, top + h); }); g.stroke();
      g.beginPath(); g.moveTo(-w * .45, top + h); g.lineTo(-w * .42, top + h + h * .02); g.lineTo(w * .42, top + h + h * .02); g.lineTo(w * .45, top + h); g.stroke();
      pastilla(g, w, hTop, top + hTop * .5, col, lw, u); break; }
    case 'dcdc': caja(); pastilla(g, w, h, 0, col, lw, u); break;
    case 'tg': case 'tfv': caja(); textoMultilinea(g, E.frente || E.n, w * .9, h * .9, col, u); break;
    case 'med': {                                                     // caja gris con una M delineada; sus 4 esquinas se mueven sueltas (e.esq)
      const P = esquinasMed(e, w, h); g.beginPath(); P.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
      g.fillStyle = plot ? 'rgba(150,145,140,.35)' : 'rgba(140,135,130,.78)'; g.fill(); g.strokeStyle = col; g.lineWidth = lw; g.stroke();
      const cx = P.reduce((a, q) => a + q[0], 0) / 4, cy = P.reduce((a, q) => a + q[1], 0) / 4, fs = Math.min(w, h) * .62;
      g.font = `400 ${fs}px "Times New Roman", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = Math.max(.6 * u, fs * .012); g.strokeStyle = '#111'; g.strokeText('M', cx, cy); break; }
    case 'ev': caja(Math.min(w, h) * .25); g.beginPath(); g.arc(0, -h * .15, w * .28, 0, Math.PI * 2); g.stroke(); texto(g, 'EV', 0, -h * .15, { size: Math.min(w * .25, 11 * UD), color: col, align: 'center', base: 'middle', bold: true }); break;
    case 'bc': caja(); g.beginPath(); g.arc(w * .15, 0, h * .35, 0, Math.PI * 2); g.stroke(); g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.moveTo(w * .15, 0); g.lineTo(w * .15 + Math.cos(a) * h * .3, Math.sin(a) * h * .3); } g.stroke(); break;
    case 'libre': equipoLibre(g, e, w, h, plot, u, relleno); break;
    case 'marca': g.lineWidth = 1.7 * u; g.strokeStyle = plot ? '#E00000' : '#FF2B2B'; g.strokeRect(-w / 2, -h / 2, w, h); break;
    case 'bpc': g.fillStyle = relleno; g.fillRect(-w / 2, -h / 2, w, h); g.strokeRect(-w / 2, -h / 2, w, h); break;
    case 'cp': g.fillStyle = plot ? 'rgba(0,183,212,.22)' : 'rgba(0,229,255,.32)'; g.fillRect(-w / 2, -h / 2, w, h); g.strokeRect(-w / 2, -h / 2, w, h); break;   // caja de paso: área celeste
    case 'cdj': g.fillStyle = plot ? 'rgba(192,0,192,.18)' : 'rgba(255,61,255,.28)'; g.fillRect(-w / 2, -h / 2, w, h); g.strokeRect(-w / 2, -h / 2, w, h); break;
    default: caja(); if (E.l) texto(g, E.l, 0, 0, { size: Math.min(h * .4, 11 * UD), color: col, align: 'center', base: 'middle', bold: true });
  }
}
/* Medidor de medida real: sus 4 esquinas (px, centradas en 0,0). e.esq = corrimiento de cada esquina en fracción del
   ancho / alto (así no tiene que ser un rectángulo: se arrastran sueltas, como la caja vista en la foto). */
export function esquinasMed(e, w, h) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy], i) => { const d = (e.esq && e.esq[i]) || [0, 0]; return [sx * w / 2 + d[0] * w, sy * h / 2 + d[1] * h]; });
}
/* Cables de la conexión de continua del inversor: e.cc pares (rojo + y negro −), cada uno con su vuelta,
   que salen por abajo o por arriba (e.ccLado) un largo e.ccL en mm. pxMm = px del dibujo por mm. */
export function cablesCC(g, e, w, h, pxMm, plot, u) {
  const n = Math.max(0, Math.min(8, e.cc || 0)); if (!n) return;
  const sg = e.ccLado === 'arriba' ? -1 : 1, y0 = sg * h / 2, L = Math.max(6 * u, (e.ccL || 300) * pxMm), r = Math.max(1.5 * u, Math.min(L * .12, w * .05)), sep = Math.min(w * .8 / n * .3, r * 1.4);
  g.save(); g.lineWidth = Math.max(.9 * u, r * .1); g.setLineDash([]);
  for (let i = 0; i < n; i++) {
    const xc = -w * .4 + w * .8 * (i + .5) / n;
    [[xc - sep / 2, plot ? '#DD1111' : '#FF2B2B', -1], [xc + sep / 2, '#111', 1]].forEach(([x, c, lado]) => {
      const ym = y0 + sg * L * .45; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, ym);
      const a0 = lado > 0 ? Math.PI : 0; g.arc(x + lado * r, ym, r, a0, a0 + Math.PI * 2 * lado, lado < 0);   // la vuelta (coca)
      g.lineTo(x, y0 + sg * L); g.strokeStyle = c; g.stroke();
    });
  }
  g.restore();
}
/* Símbolo de un equipo de referencia en planta: un cuadrado de lado a con su dibujo, sin rectángulo alrededor.
   En los planos va como en AutoCAD: trazo fino del color del equipo, sin fondo (se ve la foto detrás) */
function simboloPlanta(g, e, E, a, col, plot, u) {
  const x = -a / 2, y = -a / 2, lw = (plot ? .9 : 1.3) * u;
  if (!plot) { g.fillStyle = 'rgba(10,20,28,.55)'; g.fillRect(x, y, a, a); }
  g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(x, y, a, a);
  if (e.k === 'inv') {
    g.beginPath(); g.moveTo(x, y + a); g.lineTo(x + a, y); g.stroke();
    g.beginPath(); g.moveTo(x + a * .12, y + a * .3); g.quadraticCurveTo(x + a * .22, y + a * .08, x + a * .32, y + a * .3); g.quadraticCurveTo(x + a * .42, y + a * .52, x + a * .52, y + a * .3); g.stroke();
    g.beginPath(); g.moveTo(x + a * .55, y + a * .72); g.lineTo(x + a * .88, y + a * .72); g.moveTo(x + a * .55, y + a * .84); g.lineTo(x + a * .88, y + a * .84); g.stroke();
  } else if (e.k === 'bat' || e.k === 'dcdc') {
    const bw = a * .62, bh = a * .34; g.strokeRect(-bw / 2, -bh / 2, bw, bh); g.fillStyle = col; g.fillRect(bw / 2, -bh * .2, bw * .07, bh * .4);
    g.beginPath(); for (let i = 1; i < 4; i++) { const xx = -bw / 2 + bw * i / 4; g.moveTo(xx, -bh * .3); g.lineTo(xx, bh * .3); } g.stroke();
    if (e.k === 'dcdc') texto(g, 'DC/DC', 0, a * .33, { size: a * .14, color: col, align: 'center', base: 'middle', bold: true });
  } else if (e.k === 'sg') logoHuawei(g, 0, -a * .06, a * .3, col, lw * .8);
  else if (e.k === 'ev') { g.beginPath(); g.arc(0, 0, a * .3, 0, Math.PI * 2); g.stroke(); texto(g, 'EV', 0, 0, { size: a * .26, color: col, align: 'center', base: 'middle', bold: true }); }
  else if (e.k === 'med') texto(g, 'M', 0, a * .04, { size: a * .72, color: plot ? '#111' : '#fff', align: 'center', base: 'middle', font: SERIF, peso: 400 });   // «M» en serif, como en los planos
  else if (e.k === 'tg' || e.k === 'tfv') { g.fillStyle = col; g.fillRect(x + a * .7, y + a * .38, a * .1, a * .24); }   // tablero: cuadrado con su marca, como en los planos
  else texto(g, E.l || '', 0, .5, { size: a * (String(E.l || '').length > 2 ? .26 : .34), color: col, align: 'center', base: 'middle', bold: true });
}
export function equipoPlanta(g, e, E, w, h, plot, u, pxMm = 0) {
  const col = plot && E.c === '#FFFFFF' ? '#222' : plot && E.c === '#FFE14D' ? '#C9A800' : E.c;
  if (e.k === 'marca') { g.lineWidth = 1.7 * u; g.strokeStyle = plot ? '#E00000' : '#FF2B2B'; g.strokeRect(-w / 2, -h / 2, w, h); return; }
  if (e.k === 'libre') { equipoLibre(g, e, w, h, plot, u, plot ? '#fff' : 'rgba(10,20,28,.6)'); return; }
  if (e.k === 'inv') { const a = Math.min(w, h); simboloPlanta(g, e, E, a, col, plot, u); cablesCC(g, e, a, a, pxMm || a / 425, plot, u); return; }
  return simboloPlanta(g, e, E, Math.min(w, h), col, plot, u);   // de referencia: solo el símbolo
  g.fillStyle = plot ? '#fff' : 'rgba(10,20,28,.8)'; g.fillRect(-w / 2, -h / 2, w, h);
  g.lineWidth = 1.1 * u; g.strokeStyle = col; g.strokeRect(-w / 2, -h / 2, w, h);
  if (e.k === 'inv') {                                             // símbolo del inversor (~ / =) en un cuadrado al centro, sin estirarlo
    const a = Math.min(w, h) * .82, x = -a / 2, y = -a / 2; g.lineWidth = 1 * u; g.strokeRect(x, y, a, a); g.beginPath(); g.moveTo(x, y + a); g.lineTo(x + a, y); g.stroke();
    g.beginPath(); g.moveTo(x + a * .12, y + a * .3); g.quadraticCurveTo(x + a * .22, y + a * .08, x + a * .32, y + a * .3); g.quadraticCurveTo(x + a * .42, y + a * .52, x + a * .52, y + a * .3); g.stroke();
    g.beginPath(); g.moveTo(x + a * .55, y + a * .72); g.lineTo(x + a * .88, y + a * .72); g.moveTo(x + a * .55, y + a * .84); g.lineTo(x + a * .88, y + a * .84); g.stroke(); }
  else if (e.k === 'bat' || e.k === 'dcdc') {                                       // símbolo de batería: celdas + borne
    const bw = w * .5, bh = Math.min(h * .55, bw * .5); g.lineWidth = 1 * u; g.strokeRect(-bw / 2, -bh / 2, bw, bh); g.fillStyle = col; g.fillRect(bw / 2, -bh * .2, bw * .07, bh * .4);
    g.beginPath(); for (let i = 1; i < 4; i++) { const x = -bw / 2 + bw * i / 4; g.moveTo(x, -bh * .3); g.lineTo(x, bh * .3); } g.stroke();
    if (e.k === 'dcdc') texto(g, 'DC', -w * .38, 0, { size: Math.min(h * .4, 9 * UD), color: col, align: 'center', base: 'middle', bold: true });
  }
  else if (e.k === 'sg') { logoHuawei(g, 0, -h * .08, Math.min(w, h) * .28, col, .8 * u); }
  else if (E.l) texto(g, E.l, 0, .5, { size: Math.min(h * .55, 11 * UD), color: plot ? '#111' : col, align: 'center', base: 'middle', bold: true });
}
