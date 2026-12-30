/* ==========================================================================
   Frente del tablero (F7): un dibujo por tablero de la configuración del sistema
   (TG o TGyFV, TFV y TEV), como los frentes de AutoCAD de los traspasos.

   · Caja con doble línea y su medida arriba a la derecha («500X400X200mm», de la
     ficha: alto × ancho × prof.; si falta, «----» y se dibuja de 500 × 400).
   · Rieles DIN con perforaciones y los equipos de frente encima, en el orden del
     unilineal. Bajo cada protección, su rótulo («DISY. (G)», «DIF. (FV)»…).
   · Ancho de cada equipo en módulos DIN de 18 mm (MODULOS). Si no caben en el riel,
     queda un aviso con la caja estándar siguiente.

   El dibujo se arma como una lista de piezas en mm ({ t: 'rect' | 'line' | 'circ' |
   'text', … }), así sale igual en SVG (informe, PDF) y en DXF (capa TABLERO).
   Las protecciones son las mismas del unilineal: datosTablero() en js/lamina.js.

   Cada texto lleva una clave (k) y se puede cambiar a mano: p.tablero.textos[k]
   («tg.titulo», «tg.medida», «tg.rot.DISY. (G)», «tg.g.CONSUMOS», «tg.aviso»…).
   La medida escrita a mano también cambia el tamaño de la caja.
   ========================================================================== */
import { esc, lineasSVG, renglones, ALTO_RENGLON } from './util.js';
import { datosTablero } from './lamina.js';
import { RAYA } from './fuente-datos.js';

export const DIN = 18;                                   // mm por módulo DIN
/* Módulos DIN de cada equipo (confirmar con las fichas EMAT; DDSU666 = SmartPS-100A-S0, DTSU666 = SmartPS-250A-T0, equipos-emat.js) */
export const MODULOS = { prot: { 1: 1, 2: 2, 3: 3, 4: 4 }, dif: { 2: 2, 4: 4 }, fusible: 1, ddsu: 2, dtsu: 4 };
/* Cajas estándar (alto × ancho, mm) para sugerir la siguiente si los equipos no caben */
export const CAJAS = [[300, 200], [400, 300], [500, 400], [600, 400], [750, 500], [800, 600], [1000, 800]];
const CAJA_DEF = { h: 500, w: 400, p: 200 };
const ALTO_EQ = 86;                                      // alto de un interruptor de riel (mm)

/* «500X400X200», «500 x 400 x 200 mm», «500mm x 400mm x 200mm» → { h, w, p } (alto × ancho × prof.) */
export function medidaCaja(txt) {
  const m = /(\d+(?:[.,]\d+)?)\D+?(\d+(?:[.,]\d+)?)(?:\D+?(\d+(?:[.,]\d+)?))?/.exec(String(txt || ''));
  if (!m) return null;
  const n = x => x == null ? null : Number(String(x).replace(',', '.'));
  return { h: n(m[1]), w: n(m[2]), p: n(m[3]) };
}
const polosDe = def => { const m = /(\d)\s*[xX×]/.exec(def || ''); return m ? +m[1] : 2; };

/* Tableros de la configuración y sus rieles. Cada riel: { items: [{ k, mod, rotulo, grupo }], titulo? (rótulo sobre un grupo) }
   k: 'prot' | 'dif' | 'ddsu' | 'dtsu' | 'fusible' | 'aviso' (rótulo «EN ESTA BARRA…») | 'bornera' */
export function tablerosDe(p, R, SI) {
  const d = datosTablero(p, R, SI), T = d.topo, tri = d.fase === 'Trifásico', out = [], TX = textosTablero(p);
  const prot = (def, rot, grupo) => ({ k: 'prot', def, mod: MODULOS.prot[polosDe(def)] || polosDe(def), rotulo: rot, grupo });
  const difr = (def, rot, grupo) => ({ k: 'dif', def, mod: MODULOS.dif[polosDe(def)] || polosDe(def), rotulo: rot, grupo });
  const medidor = () => T.offgrid ? [] : [{ k: tri ? 'dtsu' : 'ddsu', mod: tri ? MODULOS.dtsu : MODULOS.ddsu, rotulo: null, modelo: d.huawei ? (tri ? 'DTSU666-H' : 'DDSU666-H') : 'MEDIDOR' }];
  const fusible = { k: 'fusible', mod: MODULOS.fusible };
  const aviso = { k: 'aviso', mod: 4 };
  const bornera = [{ k: 'bornera', mod: 1, derecha: true }];
  const consumo = d.consumo ? [prot(`${d.polos}x`, 'DISY. (C)', 'CONSUMOS')] : [];
  const ev = T.ev && !T.tev && !T.soloEV ? [prot(d.pSave, 'DISY. (EV)', 'CARGADOR'), difr(d.dSave, 'DIF. (EV)', 'CARGADOR')] : [];
  const dimTG = d.dimTG, dimTFV = d.dimTFV;
  if (T.soloEV) {
    out.push({ k: 'tg', titulo: 'TABLERO GENERAL (TG)', dim: dimTG, rieles: [
      { items: [prot(d.pGral, 'DISY. (G)'), aviso] },
      { items: [prot(T.soloEV.prot || d.pSave, 'DISY. (EV)', 'CARGADOR'), difr(d.dSave, 'DIF. (EV)', 'CARGADOR'), ...consumo] },
      { items: bornera }] });
  } else if (!T.tfv) {
    out.push({ k: 'tg', titulo: T.offgrid ? 'TABLERO GENERAL (TG)' : 'TABLERO GENERAL y FOTOVOLTAICO (TGyFV)', dim: dimTG, rieles: [
      { items: [prot(d.pGral, 'DISY. (G)'), ...medidor(), ...(T.offgrid ? [] : [aviso, fusible])] },
      { items: [prot(d.pFV, 'DISY. (FV)', 'PLANTA FOTOVOLTAICA'), difr(d.dFV, 'DIF. (FV)', 'PLANTA FOTOVOLTAICA'), ...consumo, ...ev] },
      { items: bornera }] });
  } else {
    out.push({ k: 'tg', titulo: 'TABLERO GENERAL (TG)', dim: dimTG, rieles: [
      { items: [prot(d.pGral, 'DISY. (G)'), ...medidor(), aviso, fusible] },
      { items: [prot(d.pFV, 'DISY. (TFV)', 'PLANTA FOTOVOLTAICA'), ...consumo, ...ev] },
      { items: bornera }] });
    out.push({ k: 'tfv', titulo: 'TABLERO FOTOVOLTAICO (TFV)', dim: dimTFV, rieles: [
      { items: [prot(d.pFV, 'DISY. (FV)', 'PLANTA FOTOVOLTAICA'), difr(d.dFV, 'DIF. (FV)', 'PLANTA FOTOVOLTAICA')] },
      { items: bornera }] });
  }
  if (T.tev) out.push({ k: 'tev', titulo: 'TABLERO ELECTROMOVILIDAD (TEV)', dim: { v: RAYA }, rieles: [
    { items: [prot(d.pSave, 'DISY. (EV)', 'CARGADOR'), difr(d.dSave, 'DIF. (EV)', 'CARGADOR')] },
    { items: bornera }] });
  // medida de la caja y si caben los equipos
  out.forEach(t => {
    t.textos = TX; t.titulo = TX[t.k + '.titulo'] ?? t.titulo;
    const aMano = TX[t.k + '.medida'], m = aMano != null ? medidaCaja(aMano) : t.dim && t.dim.v !== RAYA ? medidaCaja(t.dim.v) : null;
    t.caja = m && m.h > 100 && m.w > 100 ? { h: m.h, w: m.w, p: m.p } : { ...CAJA_DEF, def: true };
    t.medida = m ? `${m.h}X${m.w}${m.p ? 'X' + m.p : ''}mm` : RAYA;
    t.falta = aMano != null ? null : t.dim?.falta || null;
    const util = utilRiel(t.caja.w), ancho = Math.max(...t.rieles.map(r => anchoRiel(r)));
    t.avisos = [];
    if (ancho > util) { const sig = CAJAS.find(([h, w]) => utilRiel(w) >= ancho && h >= t.caja.h);
      t.avisos.push(`${t.titulo}: los equipos (${Math.round(ancho)} mm) no caben en el riel de la caja ${t.medida === RAYA ? 'de 500×400' : t.medida} (${Math.round(util)} mm útiles)${sig ? `; usar una de ${sig[0]}×${sig[1]} mm` : ''}.`); }
  });
  return out;
}
/* Textos cambiados a mano: { clave: texto } (vacío = vuelve al automático) */
export const textosTablero = p => (p && p.tablero && p.tablero.textos) || {};
/* Largo útil del riel: el ancho de la caja menos la doble pared y un margen a cada lado */
const utilRiel = w => w - 2 * 30;
const GAP = 12;                                           // separación entre grupos de equipos en el riel
function anchoRiel(r) { let w = 0, g; r.items.filter(x => !x.derecha).forEach((x, i) => { if (i && x.grupo !== g) w += GAP; w += x.mod * DIN; g = x.grupo; }); return w + (r.items.some(x => x.derecha) ? GAP + DIN : 0); }

/* ---------- Piezas del dibujo (mm, origen arriba a la izquierda de la caja) ---------- */
function lapiz(P, t) {
  const R = (x, y, w, h, o = {}) => P.push({ t: 'rect', x, y, w, h, ...o }), L = (x1, y1, x2, y2, o = {}) => P.push({ t: 'line', x1, y1, x2, y2, ...o });
  const C = (cx, cy, r, o = {}) => P.push({ t: 'circ', cx, cy, r, ...o }), X = (x, y, s, size, o = {}) => P.push({ t: 'text', x, y, s, size, ...o });
  const TX = t.textos || {}, tx = (k, def) => { const v = TX[t.k + '.' + k]; return v != null ? v : def; };
  return { R, L, C, X, tx, TX, equipo };

  function borne(cx, cy) { C(cx, cy, 4.6); L(cx - 3.2, cy, cx + 3.2, cy, { fino: true }); L(cx, cy - 3.2, cx, cy + 3.2, { fino: true }); }
  function equipo(it, x, yc, h) {
    const w = it.mod * DIN, y = yc - h / 2;
    if (it.k === 'prot' || it.k === 'dif') {
      R(x, y, w, h, { fill: '#fff' });
      for (let i = 0; i < it.mod; i++) { const cx = x + DIN * (i + .5); borne(cx, y + 9); borne(cx, y + h - 9);
        R(cx - 3, y - 3, 6, 3, { fino: true }); R(cx - 3, y + h, 6, 3, { fino: true }); }
      L(x, y + 19, x + w, y + 19); L(x, y + h - 19, x + w, y + h - 19);
      R(x + 2, yc - 9, w - 4, 18, { fino: true });                                     // frente con la palanca
      R(x + w / 2 - Math.min(w / 2 - 3, 6), yc - 6, Math.min(w - 6, 12), 7, { fill: '#fff' });
      if (it.k === 'dif') { R(x + w - 7, yc + 3, 4, 4, { fino: true }); X(x + w - 5, yc + 6.2, 'T', 3, { a: 'middle' }); }
      if (it.rotulo) { const k = t.k + '.rot.' + it.rotulo, v = tx('rot.' + it.rotulo, it.rotulo), i = v.search(/\n/) < 0 ? v.indexOf(' ') : v.indexOf('\n'), a = i < 0 ? v : v.slice(0, i), b = i < 0 ? '' : v.slice(i + 1), o = { a: 'middle', k, v };
        R(x + w / 2 - 7, y + h + 8, 14, 10); if (b) { X(x + w / 2, y + h + 12, a, 3.2, o); X(x + w / 2, y + h + 16.4, b, 3.2, o); } else X(x + w / 2, y + h + 14.2, a, 3.2, o); }
      return;
    }
    if (it.k === 'ddsu' || it.k === 'dtsu') {
      R(x, y, w, h, { fill: '#fff' }); R(x + 3, y + 22, w - 6, 13, { fino: true }); R(x + 5, y + 4, w - 10, 6, { fino: true }); R(x + 5, y + h - 10, w - 10, 6, { fino: true });
      const mo = tx('medidor', it.modelo); X(x + w / 2, y + 44, mo, 3, { a: 'middle', k: t.k + '.medidor', v: mo }); X(x + w / 2, y + 30.5, '0.00 kWh', 3, { a: 'middle' });
      return;
    }
    if (it.k === 'fusible') { R(x, y, w, h, { fill: '#fff' }); borne(x + w / 2, y + 9); borne(x + w / 2, y + h - 9); L(x, y + 19, x + w, y + 19); L(x, y + h - 19, x + w, y + h - 19); const fu = tx('fusible', 'FUSIBLE'); X(x + w / 2 + 2.4, yc, fu, 6.5, { a: 'middle', rot: -90, k: t.k + '.fusible', v: fu }); return; }
    if (it.k === 'aviso') { const ah = Math.min(40, h * .5); R(x, yc - ah / 2, w, ah, { fill: '#fff' }); R(x + 4, yc - ah / 2 + 6, w - 8, ah - 12, { fino: true });
      const av = tx('aviso', 'EN ESTA BARRA / SE CONECTA UNA / PLANTA FOTOVOLTAICA'), ls = av.split(/[/\n]/).map(l => l.trim()).filter(Boolean);
      ls.forEach((l, i) => X(x + w / 2, yc + (i - (ls.length - 1) / 2) * 4.4 + 1.2, l, 3.4, { a: 'middle', k: t.k + '.aviso', v: av })); return; }
    if (it.k === 'bornera') { const bh = Math.min(70, h); R(x + w / 2 - 5, yc - bh / 2, 10, bh, { fill: '#fff' }); C(x + w / 2, yc - bh / 2 + 5, 2.6, { fino: true }); C(x + w / 2, yc + bh / 2 - 5, 2.6, { fino: true });
      for (let k = 0; k < 8; k++) { const cy = yc - bh / 2 + 13 + k * (bh - 26) / 7; C(x + w / 2, cy, 2.6); L(x + w / 2 - 1.8, cy, x + w / 2 + 1.8, cy, { fino: true }); L(x + w / 2, cy - 1.8, x + w / 2, cy + 1.8, { fino: true }); }
    }
  }
}
function piezas(t) {
  const P = [], { w: W, h: H } = t.caja, { R, L, X, tx, TX, equipo } = lapiz(P, t);
  // caja: contorno, doble línea y placa de montaje
  R(0, 0, W, H); R(10, 10, W - 20, H - 20); R(18, 18, W - 36, H - 36, { fino: true });
  X(W - 12, -4, t.medida, 11, { a: 'end', falta: t.falta, k: t.k + '.medida', v: TX[t.k + '.medida'] ?? (t.medida === RAYA ? '' : t.medida) });
  const n = t.rieles.length, x0 = 30, xr = W - 30, paso = (H - 36) / (n + .2), alto = Math.min(ALTO_EQ, paso * .62);
  t.rieles.forEach((r, i) => {
    const yc = 18 + paso * (i + .6);
    // riel DIN de 35 mm con perforaciones alargadas
    R(x0, yc - 17.5, xr - x0, 35); L(x0, yc - 12.5, xr, yc - 12.5, { fino: true }); L(x0, yc + 12.5, xr, yc + 12.5, { fino: true });
    for (let x = x0 + 12; x + 14 < xr; x += 25) R(x, yc - 2.6, 14, 5.2, { rx: 2.6, fino: true });
    let x = x0 + 14, g, gx = null;
    const grupos = [];
    r.items.forEach((it, j) => {
      if (it.derecha) return;
      if (j && it.grupo !== g) x += GAP;
      if (it.grupo && it.grupo !== g) grupos.push({ n: it.grupo, x0: x, x1: x + it.mod * DIN }); else if (it.grupo && grupos.length) grupos[grupos.length - 1].x1 = x + it.mod * DIN;
      g = it.grupo; equipo(it, x, yc, alto); x += it.mod * DIN;
    });
    r.items.filter(it => it.derecha).forEach(it => equipo(it, xr - 16 - DIN, yc, alto));
    // rótulo sobre cada grupo («PLANTA FOTOVOLTAICA», «CONSUMOS»…)
    // el rótulo ocupa el ancho de su grupo (más la mitad de la separación a cada lado); la letra se achica para caber
    grupos.forEach(gr => { const n = tx('g.' + gr.n, gr.n), nl = renglones(n), cx = (gr.x0 + gr.x1) / 2, tw = gr.x1 - gr.x0 + GAP * .8, fs = Math.min(4.6, 8.6 / (nl.length * ALTO_RENGLON) , (tw - 2) / (Math.max(1, ...nl.map(l => l.length)) * .64)); R(cx - tw / 2, yc - alto / 2 - 15, tw, 9); X(cx, yc - alto / 2 - 10.5 + fs * (.38 - (nl.length - 1) * ALTO_RENGLON / 2), n, fs, { a: 'middle', b: true, k: t.k + '.g.' + gr.n, v: n }); });
  });
  return P;
}
/* Un equipo de riel suelto ({ k, mod, modelo? }) y una caja vacía con sus rieles, para los bloques del editor de detalles */
export function piezasEquipo(it) { const P = []; lapiz(P, { k: 'b' }).equipo(it, 0, ALTO_EQ / 2, ALTO_EQ); return P; }
export const piezasCaja = (h, w, p, rieles) => piezas({ k: 'b', caja: { h, w }, medida: `${h}X${w}X${p}mm`, rieles: Array.from({ length: rieles }, () => ({ items: [] })) });

/* ---------- SVG ---------- */
const LW = .6, LWF = .35, FONT = 'Arial, Helvetica, sans-serif';
const n2 = v => Math.round(v * 100) / 100;
function piezasSVG(P, dx, dy, editor) {
  return P.map(q => {
    const sw = q.fino ? LWF : LW, f = q.fill || 'none';
    if (q.t === 'rect') return `<rect x="${n2(q.x + dx)}" y="${n2(q.y + dy)}" width="${n2(q.w)}" height="${n2(q.h)}"${q.rx ? ` rx="${q.rx}"` : ''} fill="${f}" stroke="#111" stroke-width="${sw}"/>`;
    if (q.t === 'line') return `<line x1="${n2(q.x1 + dx)}" y1="${n2(q.y1 + dy)}" x2="${n2(q.x2 + dx)}" y2="${n2(q.y2 + dy)}" stroke="#111" stroke-width="${sw}"/>`;
    if (q.t === 'circ') return `<circle cx="${n2(q.cx + dx)}" cy="${n2(q.cy + dy)}" r="${q.r}" fill="${f}" stroke="#111" stroke-width="${sw}"/>`;
    const x = n2(q.x + dx), y = n2(q.y + dy), falta = editor && q.falta, ed = editor && q.k ? ` data-t="${esc(q.k)}" data-v="${esc(q.v ?? q.s)}"` : '';
    return `<text${ed} x="${x}" y="${y}" font-size="${q.size}" font-family="${FONT}" text-anchor="${q.a || 'start'}"${q.b ? ' font-weight="700"' : ''}${q.rot ? ` transform="rotate(${q.rot} ${x} ${y})" dominant-baseline="middle"` : ''}${falta ? ' data-falta="1"' : ''}>${lineasSVG(q.s, x, q.size)}${falta ? `<title>Falta: ${esc(q.falta.n)}</title>` : ''}</text>`;
  }).join('');
}
/* Frente(s) del tablero en SVG. cual: 'tg' | 'tfv' | 'tev' | '' (todos, uno al lado del otro). Devuelve { svg, avisos, tableros } */
export function tableroSVG(p, R, SI, { cual = '', editor = false } = {}) {
  const ts = tablerosDe(p, R, SI), sel = cual ? ts.filter(t => t.k === cual) : ts, lista = sel.length ? sel : ts.slice(0, 1);
  const SEP = 40, TIT = 34;
  let x = 0, s = '';
  const H = Math.max(...lista.map(t => t.caja.h)) + TIT + 12;
  lista.forEach(t => {
    if (lista.length > 1 || !cual) s += `<text${editor ? ` data-t="${t.k}.titulo" data-v="${esc(t.titulo)}"` : ''} x="${n2(x + t.caja.w / 2)}" y="11" font-size="9" font-family="${FONT}" font-weight="700" font-style="italic" text-anchor="middle">${lineasSVG(t.titulo, n2(x + t.caja.w / 2), 9)}</text>`;
    s += piezasSVG(piezas(t), x, TIT, editor); x += t.caja.w + SEP;
  });
  const W = x - SEP;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 0 ${n2(W + 8)} ${n2(H)}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%"><rect x="-4" width="${n2(W + 8)}" height="${n2(H)}" fill="#fff"/>${s}</svg>`,
    avisos: lista.flatMap(t => t.avisos), faltas: lista.filter(t => t.falta).map(t => ({ titulo: t.titulo, ...t.falta })), tableros: ts.map(t => ({ k: t.k, titulo: t.titulo })) };
}
/* Piezas en mm de cada frente (para el DXF, capa TABLERO): [{ titulo, caja, piezas }] */
export const piezasTableros = (p, R, SI) => tablerosDe(p, R, SI).map(t => ({ k: t.k, titulo: t.titulo, caja: t.caja, piezas: piezas(t) }));
