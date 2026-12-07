/* ==========================================================================
   Detalle de anclaje (F8b): corte esquemático propio, en SVG, de cómo se fija
   la estructura según la cubierta del techo (r.tipoTecho, paso Techos).
   No usa imágenes de fabricantes. Sin escala.

     Teja mediterránea, zinc, teja asfáltica · anclaje tipo L atornillado a la costanera
     Teja chilena, teja de cemento           · perno doble hilo a la viga, con sello
     Emballetado                             · abrazadera SFS sobre la junta (sin perforar)
     Losa                                    · placa con anclaje químico (o lastre)

   Dibujo en mm, viewBox 120 × 90; los rótulos van a la derecha con su guía.
   ========================================================================== */
import { esc } from './util.js';
import { CUBIERTAS, ANCLAJE } from './notas-obra.js';

const LW = .45, FINO = .25, F = 'Arial, Helvetica, sans-serif';
const ln = (x1, y1, x2, y2, w = LW, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="${w}"${extra}/>`;
const rc = (x, y, w, h, fill = '#fff', sw = LW, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#111" stroke-width="${sw}"${extra}/>`;
const pa = (d, fill = 'none', sw = LW) => `<path d="${d}" fill="${fill}" stroke="#111" stroke-width="${sw}" stroke-linejoin="round"/>`;
const tx = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 3}" font-family="${F}"${o.b ? ' font-weight="700"' : ''} text-anchor="${o.a || 'start'}" fill="#111">${esc(s)}</text>`;
/* Rótulo con guía: punto en la pieza (px, py) → texto a la derecha en (96, ty) */
const rot = (px, py, ty, s) => `<circle cx="${px}" cy="${py}" r=".55" fill="#111"/>${ln(px, py, 93, ty - 1, FINO)}${ln(93, ty - 1, 95, ty - 1, FINO)}${tx(96, ty, s, { size: 2.7 })}`;
/* Rosca: zigzag sobre un tramo vertical */
const rosca = (x, y1, y2, a = 1.1) => { let d = `M${x - a} ${y1}`; for (let y = y1, i = 0; y < y2; y += 1.2, i++) d += ` L${i % 2 ? x - a : x + a} ${y + 1.2}`; return pa(d, 'none', FINO); };

/* Arriba, igual en todos: dos módulos con su marco, la grapa central y el riel de aluminio */
function modulosYRiel() {
  return rc(6, 10, 50, 6, '#fff') + ln(6, 12, 56, 12, FINO) + rc(64, 10, 26, 6, '#fff') + ln(64, 12, 90, 12, FINO)
    + rc(57, 7, 6, 3, '#fff') + ln(60, 7, 60, 19, FINO)                                        // grapa central y su perno
    + pa('M53 16 H67 V25 H63 V22 H57 V25 H53 Z', '#e9e9e9')                                     // riel (corte)
    + rot(80, 13, 9, 'Módulo fotovoltaico') + rot(60, 8.5, 14, 'Grapa central') + rot(66, 21, 19, 'Riel de aluminio');
}
/* Costanera o viga bajo la cubierta, con achurado de madera */
const viga = (y, h, nombre, ty) => rc(40, y, 40, h, 'url(#anc-madera)') + rot(78, y + h / 2, ty, nombre);

const DIBUJOS = {
  /* Anclaje L: pata vertical del riel a la cubierta, pie atornillado a la costanera */
  L(k) {
    const yC = 52;
    let cub;
    if (k === 'zinc') { let d = `M4 ${yC}`; for (let x = 4; x < 88; x += 14) d += ` H${x + 5} L${x + 7} ${yC - 4} H${x + 11} L${x + 13} ${yC} H${x + 14}`; cub = pa(d, 'none', LW) + `<g transform="translate(0 .9)">${pa(d, 'none', FINO)}</g>`; }
    else if (k === 'asfaltica') { cub = rc(4, yC, 84, 2.4, '#d9d9d9') + [0, 1, 2, 3, 4, 5].map(i => rc(4 + i * 14, yC - 2.2, 14, 2.2, '#fff', FINO)).join(''); }
    else { let d = `M4 ${yC}`; for (let x = 4; x < 88; x += 12) d += ` Q${x + 3} ${yC - 5} ${x + 6} ${yC} Q${x + 9} ${yC + 1.5} ${x + 12} ${yC}`; cub = pa(d, 'none', LW) + pa(`M4 ${yC + 1.6} H88`, 'none', FINO); }
    return modulosYRiel() + cub + viga(yC + 4, 10, 'Costanera', 58)
      + pa(`M58 25 V${yC - 2} H72 V${yC - 4} H60 V25 Z`, '#cfcfcf')                            // anclaje L
      + ln(55, 23, 63, 23, FINO) + rc(66.5, yC - 6, 3, 2, '#fff', FINO)                       // perno al riel, golilla
      + ln(68, yC - 6, 68, yC + 13, .6) + rosca(68, yC + 2, yC + 13)                          // tornillo a la costanera
      + rc(64, yC - 1.2, 8, 1.2, '#555', FINO)                                                 // sello EPDM
      + rot(59, 38, 26, `Anclaje tipo L`) + rot(68, yC + 9, 33, 'Tornillo autoperforante') + rot(70, yC - .6, 40, 'Sello EPDM')
      + rot(k === 'zinc' ? 86 : 84, yC - (k === 'asfaltica' ? 1 : 0), 48, CUBIERTAS.find(c => c[0] === k)?.[1].replace(/ \/.*$/, '') || 'Cubierta');
  },
  /* Perno doble hilo: atraviesa la teja hasta la viga; placa adaptadora y tuercas bajo el riel */
  perno(k) {
    const yC = 50, viga0 = yC + 8;
    let d = `M4 ${yC}`;
    if (k === 'cemento') for (let x = 4; x < 88; x += 16) d += ` Q${x + 4} ${yC - 6} ${x + 8} ${yC - 1} Q${x + 12} ${yC + 3} ${x + 16} ${yC}`;
    else for (let x = 4; x < 88; x += 12) d += ` A6 6 0 0 1 ${x + 12} ${yC}`;
    return modulosYRiel() + pa(d, '#f3e1d6') + viga(viga0, 14, 'Viga de techumbre', 58)
      + rc(54, 25, 12, 2, '#cfcfcf') + rc(57, 27, 6, 2, '#fff', FINO) + rc(57, 37, 6, 2, '#fff', FINO)   // placa adaptadora y tuercas
      + ln(60, 23, 60, viga0 + 12, .7) + rosca(60, viga0, viga0 + 12) + rosca(60, 27, 40, .8)          // perno doble hilo
      + pa(`M56 ${yC - 3} Q60 ${yC - 6} 64 ${yC - 3}`, '#555', FINO)                                      // sello en la perforación
      + rot(66, 26, 26, 'Placa adaptadora') + rot(60.8, 33, 33, 'Perno doble hilo') + rot(63, yC - 4, 40, 'Sello EPDM')
      + rot(k === 'cemento' ? 86 : 82, k === 'cemento' ? yC + 1.4 : yC - 6, 48, CUBIERTAS.find(c => c[0] === k)?.[1].replace(/ \(.*\)$/, '') || 'Teja');
  },
  /* SFS: abrazadera apretada a la junta emballetada; no se perfora la cubierta */
  sfs() {
    const yC = 54;
    let d = `M4 ${yC}`; [36, 60, 84].forEach(x => { d += ` H${x - 2} V${yC - 12} H${x + 2} V${yC}`; }); d += ' H88';
    return modulosYRiel() + pa(d, 'none') + pa(`M4 ${yC + 1} H88`, 'none', FINO) + rc(4, yC + 4, 84, 8, 'url(#anc-madera)', FINO)
      + rc(55, yC - 17, 10, 9, '#cfcfcf') + ln(55, yC - 12.5, 65, yC - 12.5, FINO) + ln(52, yC - 12.5, 68, yC - 12.5, .6)   // abrazadera y su perno pasante
      + ln(60, 25, 60, yC - 17, .6) + rc(56, 25, 8, 2, '#cfcfcf', FINO)
      + rot(64, yC - 15, 28, 'Abrazadera SFS') + rot(67, yC - 12.5, 35, 'Perno de apriete') + rot(85, yC - 8, 42, 'Junta emballetada') + rot(80, yC + 8, 49, 'Entablado') + tx(96, 56, 'Sin perforar la cubierta', { size: 2.5 });
  },
  /* Losa: placa base con anclaje químico (o lastre de hormigón según cálculo) */
  losa() {
    const yL = 56;
    return modulosYRiel() + rc(4, yL, 86, 18, 'url(#anc-hormigon)')
      + pa(`M54 25 H66 V${yL - 1.5} H54 Z`, '#e9e9e9') + rc(48, yL - 1.5, 24, 1.5, '#cfcfcf')                // pilar y placa base
      + ln(51, yL - 3, 51, yL + 11, .6) + ln(69, yL - 3, 69, yL + 11, .6) + rc(49.6, yL, 2.8, 11, 'url(#anc-resina)', FINO) + rc(67.6, yL, 2.8, 11, 'url(#anc-resina)', FINO)
      + rot(66, 36, 26, 'Soporte de acero') + rot(71, yL - .8, 33, 'Placa base') + rot(70, yL + 6, 40, 'Anclaje químico') + rot(84, yL + 10, 48, 'Losa de hormigón') + tx(96, 55, 'o lastre de hormigón', { size: 2.5 }) + tx(96, 58.4, 'según cálculo', { size: 2.5 });
  }
};
const DE = { mediterranea: 'L', zinc: 'L', asfaltica: 'L', chilena: 'perno', cemento: 'perno', emballetado: 'sfs', losa: 'losa' };

/* Cubierta que se dibuja: la elegida en el bloque o la del primer techo que la tenga */
export const cubiertaDe = (p, elegida) => elegida || (p.roofs || []).find(r => r.closed && r.tipoTecho)?.tipoTecho || '';
export function anclajeSVG(k) {
  const f = DIBUJOS[DE[k]]; if (!f) return '';
  const nombre = (CUBIERTAS.find(c => c[0] === k)?.[1] || k).toUpperCase();
  const defs = `<defs><pattern id="anc-madera" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="3" stroke="#8a6d4b" stroke-width=".3"/></pattern>
    <pattern id="anc-hormigon" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r=".35" fill="#777"/><circle cx="4.5" cy="4" r=".5" fill="#999"/><path d="M3 5.5 l1 -1" stroke="#777" stroke-width=".25"/></pattern>
    <pattern id="anc-resina" width="1.5" height="1.5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="1.5" stroke="#B3121A" stroke-width=".3"/></pattern></defs>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 92" preserveAspectRatio="xMidYMid meet" width="100%" height="100%">${defs}<rect width="132" height="92" fill="#fff"/>
    ${f(k)}${tx(66, 84, `DETALLE DE ANCLAJE · ${nombre}`, { size: 3.6, b: true, a: 'middle' })}${tx(66, 88.5, `${ANCLAJE[k] ? ANCLAJE[k][0].toUpperCase() + ANCLAJE[k].slice(1) : ''} · esquema sin escala`, { size: 2.6, a: 'middle' })}</svg>`;
}
