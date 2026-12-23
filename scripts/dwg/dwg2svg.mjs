/* Recorta una zona del espacio modelo de un DWG y la escribe como SVG (fondo transparente, colores ACI;
   el blanco/negro de AutoCAD sale negro). Lo usa scripts/dwg/detalles.mjs. */
export function prepararDWG(db) {

/* ---------- colores ACI ---------- */
const ACI = (() => {
  const t = [[0,0,0],[255,0,0],[255,255,0],[0,255,0],[0,255,255],[0,0,255],[255,0,255],[255,255,255],[128,128,128],[192,192,192]];
  const hsv = (h, s, v) => { const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r, g, b; [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [r + m, g + m, b + m].map(q => Math.round(q * 255)); };
  for (let i = 10; i < 250; i++) { const h = Math.floor((i - 10) / 10) * 15, k = (i - 10) % 10; const v = [1, 1, .8, .8, .6, .6, .5, .5, .3, .3][k / 2 | 0 ? (k >> 1) * 2 : 0] ; const vv = [1, .8, .6, .5, .3][k >> 1]; const s = k % 2 ? .5 : 1; t[i] = hsv(h, s, vv); }
  [51, 91, 132, 173, 214, 255].forEach((g, j) => t[250 + j] = [g, g, g]);
  return t;
})();
const layers = Object.fromEntries(db.tables.LAYER.entries.map(l => [l.name, l]));
const blocks = Object.fromEntries(db.tables.BLOCK_RECORD.entries.map(b => [b.name, b]));
const MONO = false;
function color(e, parentColor) {
  let ci = e.colorIndex, rgb = null;
  if (e.color != null && e.colorIndex !== 256 && e.colorIndex !== 0 && e.color !== 16777215 && e.color > 0 && e.colorName === '' && e.type !== 'IMAGE' && e.color !== undefined && false) rgb = e.color;
  if (ci === 0) return parentColor || '#111';
  if (ci === 256 || ci == null) { const l = layers[e.layer]; ci = l ? Math.abs(l.colorIndex) : 7; }
  if (ci === 7 || ci === 255) return '#111';
  if (MONO) return '#111';
  const OSC = { 2: '#C9A400', 3: '#1E9E3A', 4: '#0096B4', 1: '#E01B1B', 6: '#C21BC2' }; if (OSC[ci]) return OSC[ci]; const c = ACI[ci] || [0, 0, 0];
  // amarillos y cian muy claros se oscurecen un poco para fondo blanco
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
const visible = e => { const l = layers[e.layer]; return e.isVisible !== false && !(l && (l.off || l.frozen || l.colorIndex < 0)); };

/* ---------- transformaciones ---------- */
const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
const ap = (m, p) => ({ x: m[0]*p.x + m[2]*p.y + m[4], y: m[1]*p.x + m[3]*p.y + m[5] });
const scl = m => Math.sqrt(Math.abs(m[0]*m[3] - m[1]*m[2]));
const ID = [1, 0, 0, 1, 0, 0];

/* ---------- geometría a primitivas { pts[], closed, color, fill?, text? } ---------- */
const arcPts = (c, r, a0, a1, n) => { if (a1 < a0) a1 += Math.PI * 2; n = n || Math.max(8, Math.ceil((a1 - a0) / (Math.PI / 36))); const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }); } return o; };
function bulgePts(v, closed) {
  const o = []; const n = v.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = v[i], b = v[(i + 1) % n]; o.push({ x: a.x, y: a.y });
    if (a.bulge) { const th = 4 * Math.atan(a.bulge), d = Math.hypot(b.x - a.x, b.y - a.y); if (d < 1e-9) continue; const r = d / (2 * Math.sin(th / 2)); const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; const h = r * Math.cos(th / 2); const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d; const cx = mx - uy * h, cy = my + ux * h; let a0 = Math.atan2(a.y - cy, a.x - cx); const steps = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 36))); for (let k = 1; k < steps; k++) { const ang = a0 + th * k / steps; o.push({ x: cx + Math.abs(r) * Math.cos(ang) * Math.sign(r) * Math.sign(r), y: cy + Math.abs(r) * Math.sin(ang) }); } }
  }
  if (!closed && n) o.push({ x: v[n - 1].x, y: v[n - 1].y });
  return o;
}
function bulgePts2(v, closed) { // versión correcta con centro calculado por ángulos
  const o = []; const n = v.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = v[i], b = v[(i + 1) % n]; o.push({ x: a.x, y: a.y });
    const bu = a.bulge || 0; if (!bu) continue;
    const th = 4 * Math.atan(bu); const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < 1e-9) continue;
    const r = d / (2 * Math.sin(Math.abs(th) / 2));
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
    const h = Math.sqrt(Math.max(0, r * r - d * d / 4)) * (Math.abs(th) > Math.PI ? -1 : 1) * Math.sign(bu);
    const cx = mx - uy * h, cy = my + ux * h;
    const a0 = Math.atan2(a.y - cy, a.x - cx); const steps = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 36)));
    for (let k = 1; k < steps; k++) { const ang = a0 + th * k / steps; o.push({ x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) }); }
  }
  if (!closed && n) o.push({ x: v[n - 1].x, y: v[n - 1].y });
  return o;
}
function deBoor(deg, knots, cps, wts) {
  const n = cps.length; if (n < 2) return cps;
  if (!knots || knots.length !== n + deg + 1) return cps;
  const lo = knots[deg], hi = knots[n]; const out = []; const N = Math.max(16, n * 8);
  for (let s = 0; s <= N; s++) {
    let t = lo + (hi - lo) * s / N; if (s === N) t = hi - 1e-9;
    let k = deg; while (k < n - 1 && t >= knots[k + 1]) k++;
    const d = []; for (let j = 0; j <= deg; j++) { const p = cps[k - deg + j], w = wts ? wts[k - deg + j] || 1 : 1; d.push([p.x * w, p.y * w, w]); }
    for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) { const i = k - deg + j; const den = knots[i + deg - r + 1] - knots[i]; const al = den ? (t - knots[i]) / den : 0; d[j] = d[j].map((v, q) => (1 - al) * d[j - 1][q] + al * v); }
    out.push({ x: d[deg][0] / d[deg][2], y: d[deg][1] / d[deg][2] });
  }
  return out;
}
function mtextPlano(s) {
  return String(s || '').replace(/\\P/g, '\n').replace(/\\[ACcFfHhQqTtWwpL][^;\\{}]*;?/g, m => /^\\[Ll]$/.test(m) ? '' : '').replace(/\\[LlOoKk]/g, '').replace(/\\S([^;]*)\^([^;]*);/g, '$1/$2').replace(/\\S([^;]*);/g, (m, x) => x.replace(/[#^]/, '/')).replace(/[{}]/g, '').replace(/\\\\/g, '\\').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/\\~/g, ' ');
}

const NL = String.fromCharCode(10);
const prims = [];
function emit(e, m, parentColor, depth) {
  if (!visible(e) && e.layer !== '0') return;
  const col = color(e, parentColor);
  const P = pts => pts.map(p => ap(m, p));
  switch (e.type) {
    case 'LINE': prims.push({ pts: P([e.startPoint, e.endPoint]), col }); break;
    case 'LWPOLYLINE': { const cl = !!(e.flag & 1); prims.push({ pts: P(bulgePts2(e.vertices || [], cl)), closed: cl, col, w: e.constantWidth ? e.constantWidth * scl(m) : 0 }); break; }
    case 'POLYLINE2D': case 'POLYLINE': { const v = (e.vertices || []).map(q => q.point ? { ...q.point, bulge: q.bulge } : q); const cl = !!(e.flag & 1); prims.push({ pts: P(bulgePts2(v, cl)), closed: cl, col }); break; }
    case 'CIRCLE': prims.push({ pts: P(arcPts(e.center, e.radius, 0, Math.PI * 2, 72)), closed: true, col }); break;
    case 'ARC': prims.push({ pts: P(arcPts(e.center, e.radius, e.startAngle, e.endAngle)), col }); break;
    case 'ELLIPSE': { const c = e.center, M = e.majorAxisEndPoint, R = Math.hypot(M.x, M.y), r = R * e.axisRatio, rot = Math.atan2(M.y, M.x); let a0 = e.startAngle, a1 = e.endAngle; if (a1 <= a0) a1 += Math.PI * 2; const o = []; const n = 72; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; const x = R * Math.cos(a), y = r * Math.sin(a); o.push({ x: c.x + x * Math.cos(rot) - y * Math.sin(rot), y: c.y + x * Math.sin(rot) + y * Math.cos(rot) }); } prims.push({ pts: P(o), col }); break; }
    case 'SPLINE': { let pts = e.fitPoints && e.fitPoints.length > 1 ? e.fitPoints : deBoor(e.degree, e.knots, e.controlPoints || [], e.weights && e.weights.length ? e.weights : null); prims.push({ pts: P(pts), col }); break; }
    case 'SOLID': case 'TRACE': { const c = [e.corner1 || e.points?.[0], e.corner2 || e.points?.[1], e.corner4 || e.points?.[3], e.corner3 || e.points?.[2]].filter(Boolean); prims.push({ pts: P(c), closed: true, col, fill: col }); break; }
    case 'HATCH': {
      const loops = [];
      for (const bp of e.boundaryPaths || []) {
        let pts = [];
        if (bp.vertices) pts = bulgePts2(bp.vertices, true);
        else for (const ed of bp.edges || []) {
          if (ed.type === 1) pts.push(ed.start, ed.end);
          else if (ed.type === 2) { let a0 = ed.startAngle, a1 = ed.endAngle; if (ed.isCCW === false || ed.counterClockWiseFlag === 0) { const q = arcPts(ed.center, ed.radius, Math.PI * 2 - a1, Math.PI * 2 - a0).reverse(); pts.push(...q.map(p => ({ x: p.x, y: 2 * ed.center.y - p.y }))); } else pts.push(...arcPts(ed.center, ed.radius, a0, a1)); }
          else if (ed.type === 3) { const c = ed.center, M = ed.end || ed.majorAxisEndPoint, R = Math.hypot(M.x, M.y), r = R * (ed.lengthOfMinorAxis ?? ed.axisRatio), rot = Math.atan2(M.y, M.x); let a0 = ed.startAngle, a1 = ed.endAngle; if (a1 <= a0) a1 += Math.PI * 2; for (let i = 0; i <= 36; i++) { const a = a0 + (a1 - a0) * i / 36; const x = R * Math.cos(a), y = r * Math.sin(a); pts.push({ x: c.x + x * Math.cos(rot) - y * Math.sin(rot), y: c.y + x * Math.sin(rot) + y * Math.cos(rot) }); } }
          else if (ed.type === 4) pts.push(...deBoor(ed.degree, ed.knots, ed.controlPoints || [], null));
        }
        if (pts.length > 2) loops.push(P(pts));
      }
      if (loops.length) prims.push({ loops, col, hatch: e.solidFill ? 'solid' : (e.patternName || 'ANSI31'), ang: (e.patternAngle || 0), sc: (e.patternScale || 1) * scl(m) });
      break;
    }
    case 'TEXT': case 'ATTRIB': { const t = e.type === 'ATTRIB' ? (e.text?.text ?? e.text) : e.text; const src = e.type === 'ATTRIB' ? e.text : e; if (!t || typeof t !== 'string') break; const pt = (src.halign || src.valign) && src.endPoint && (src.endPoint.x || src.endPoint.y) ? src.endPoint : src.startPoint; const anch = [, 'middle', 'end', , 'middle', 'start'][src.halign] || 'start'; const p0 = ap(m, pt); const rot = Math.atan2(m[1], m[0]) + (src.rotation || 0); prims.push({ text: mtextPlano(t), at: p0, h: src.textHeight * scl(m), rot, anch, vb: src.valign === 2 ? 'middle' : src.valign === 3 ? 'hanging' : 'auto', col, wf: src.xScale || 1 }); break; }
    case 'MTEXT': { const t = mtextPlano(e.text); if (!t.trim()) break; const ap0 = ap(m, e.insertionPoint); const ang = Math.atan2(m[1], m[0]) + (e.direction ? Math.atan2(e.direction.y, e.direction.x) : e.rotation || 0); const att = e.attachmentPoint || 1; const anch = ['start', 'middle', 'end'][(att - 1) % 3]; const hscale = (/\\H([\d.]+)x;/.exec(e.text) ? +/\\H([\d.]+)x;/.exec(e.text)[1] : 1); const hh = e.textHeight * hscale; const wrapW = e.rectWidth > hh * 2 ? e.rectWidth : 0; const tw = wrapW ? t.split(NL).flatMap(l => { const o = []; let cur = ''; for (const w of l.split(' ')) { const nx = cur ? cur + ' ' + w : w; if (nx.length * hh * .5 > wrapW && cur) { o.push(cur); cur = w; } else cur = nx; } o.push(cur); return o; }).join(NL) : t; prims.push({ text: tw, at: ap0, h: hh * scl(m), rot: ang, anch, vrow: Math.floor((att - 1) / 3), col, wf: /\\W([\d.]+);/.exec(e.text) ? +/\\W([\d.]+);/.exec(e.text)[1] : 1, ls: (e.lineSpacing || 1) }); break; }
    case 'INSERT': case 'DIMENSION': {
      if (depth > 12) break;
      const b = blocks[e.name]; if (!b) break;
      let M = ID;
      if (e.type === 'INSERT') {
        const bp = b.basePoint || { x: 0, y: 0 }; const c = Math.cos(e.rotation || 0), s = Math.sin(e.rotation || 0);
        const sx = e.xScale ?? 1, sy = e.yScale ?? 1;
        const nc = Math.max(1, e.columnCount || 1), nr = Math.max(1, e.rowCount || 1);
        for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) {
          const ox = i * (e.columnSpacing || 0), oy = j * (e.rowSpacing || 0);
          M = mul(m, [c * sx, s * sx, -s * sy, c * sy, e.insertionPoint.x + c * ox - s * oy, e.insertionPoint.y + s * ox + c * oy]);
          M = mul(M, [1, 0, 0, 1, -bp.x, -bp.y]);
          for (const ch of b.entities || []) emit(ch, M, col, depth + 1);
        }
        for (const at of e.attribs || []) emit({ ...at, type: 'ATTRIB' }, m, col, depth + 1);
      } else for (const ch of b.entities || []) emit(ch, m, col, depth + 1);
      break;
    }
  }
}
for (const e of db.entities) if (e.ownerBlockRecordSoftId === '1F') emit(e, ID, null, 0);
globalThis.__PRIMS = prims;
}

export function recortar(x1, y1, x2, y2, { mono = false, margen = 0, fondo = '#fff', grosor = null } = {}) {
  const W = x2 - x1, H = y2 - y1; const lw = grosor || Math.max(W, H) / 700;
  const inBox = pts => pts.some(p => p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2) || (() => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return a < x2 && c > x1 && b < y2 && d > y1 && (c - a) < 3 * W && (d - b) < 3 * H; })();
  const fx = x => (x - x1).toFixed(2), fy = y => (y2 - y).toFixed(2);
  const C = c => mono ? '#111' : c;
  const out = []; const pats = new Map();
  for (const p of globalThis.__PRIMS) {
    if (p.text != null) {
      if (!(p.at.x >= x1 - W * .05 && p.at.x <= x2 && p.at.y >= y1 && p.at.y <= y2 + W * .05)) continue;
      const lines = p.text.split('\n'); const lh = p.h * 1.45 * (p.ls || 1); const rot = -p.rot * 180 / Math.PI;
      const off = p.vrow != null ? (p.vrow === 0 ? p.h : p.vrow === 1 ? p.h / 2 - (lines.length - 1) * lh / 2 + p.h / 2 : -(lines.length - 1) * lh) : 0;
      const tsp = lines.map((l, i) => `<tspan x="${fx(p.at.x)}" dy="${i ? lh.toFixed(2) : off.toFixed(2)}">${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</tspan>`).join('');
      out.push(`<text x="${fx(p.at.x)}" y="${fy(p.at.y)}" font-size="${(p.h * 1.0).toFixed(2)}" font-family="Arial, Helvetica, sans-serif" text-anchor="${p.anch}"${p.vb && p.vb !== 'auto' ? ` dominant-baseline="${p.vb}"` : ''} fill="${C(p.col)}"${rot ? ` transform="rotate(${rot.toFixed(2)} ${fx(p.at.x)} ${fy(p.at.y)})"` : ''}${p.wf && p.wf !== 1 ? ` textLength="" lengthAdjust="spacingAndGlyphs"`.replace(' textLength="" lengthAdjust="spacingAndGlyphs"', '') : ''}>${tsp}</text>`);
      continue;
    }
    if (p.loops) {
      if (!p.loops.some(inBox)) continue;
      const d = p.loops.map(l => 'M' + l.map(q => fx(q.x) + ' ' + fy(q.y)).join('L') + 'Z').join('');
      if (p.hatch === 'solid') out.push(`<path d="${d}" fill="${C(p.col)}" fill-rule="evenodd"/>`);
      else { const key = C(p.col) + p.hatch; if (!pats.has(key)) pats.set(key, { id: 'h' + pats.size, col: C(p.col), name: p.hatch }); const id = pats.get(key).id; out.push(`<path d="${d}" fill="url(#${id})" fill-rule="evenodd" stroke="none"/>`); }
      continue;
    }
    if (p.pts.length < 2 || !inBox(p.pts)) continue;
    const d = 'M' + p.pts.map(q => fx(q.x) + ' ' + fy(q.y)).join('L') + (p.closed ? 'Z' : '');
    out.push(`<path d="${d}" fill="${p.fill ? C(p.fill) : 'none'}" stroke="${C(p.col)}"${p.w ? ` stroke-width="${Math.max(p.w, lw).toFixed(2)}"` : ''}/>`);
  }
  const ps = Math.max(W, H) / 90;
  const defs = [...pats.values()].map(q => `<pattern id="${q.id}" width="${ps.toFixed(2)}" height="${ps.toFixed(2)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${ps.toFixed(2)}" stroke="${q.col}" stroke-width="${(lw * .8).toFixed(2)}"/></pattern>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-margen} ${-margen} ${(W + 2 * margen).toFixed(1)} ${(H + 2 * margen).toFixed(1)}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%"><defs>${defs}</defs>${fondo ? `<rect x="${-margen}" y="${-margen}" width="${(W + 2 * margen).toFixed(1)}" height="${(H + 2 * margen).toFixed(1)}" fill="${fondo}"/>` : ''}<g stroke-width="${lw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${out.join('')}</g></svg>`;
}


export function ajustar(x1, y1, x2, y2, pad = 0.04) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of globalThis.__PRIMS) { const pts = p.pts || (p.loops ? p.loops.flat() : [p.at]); if (!pts.every(q => q.x >= x1 && q.x <= x2 && q.y >= y1 && q.y <= y2)) continue;
    for (const q of pts) { a = Math.min(a, q.x); b = Math.min(b, q.y); c = Math.max(c, q.x); d = Math.max(d, q.y); }
    if (p.text != null) { const w = Math.max(...p.text.split(String.fromCharCode(10)).map(l => l.length)) * p.h * .55 * (p.wf || 1), n = p.text.split(String.fromCharCode(10)).length; const x0 = p.anch === 'middle' ? p.at.x - w / 2 : p.anch === 'end' ? p.at.x - w : p.at.x; a = Math.min(a, x0); c = Math.max(c, x0 + w); b = Math.min(b, p.at.y - n * p.h * 1.5); d = Math.max(d, p.at.y + p.h); } }
  const m = Math.max(c - a, d - b) * pad; return [a - m, b - m, c + m, d + m];
}