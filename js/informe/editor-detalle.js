/* ==========================================================================
   Editor de un detalle propio (dentro de la biblioteca de detalles): dibujar y modificar frentes de tablero,
   anclajes u otros, como un AutoCAD reducido.

   Mismo formato de figuras que el unilineal editable (js/uni-dibujo.js):
     línea { t:'l', pts, c, w, dash } · rect { t:'r', x, y, w, h, c, sw, fill } · círculo { t:'c', x, y, r, c, sw, fill }
     texto { t:'x', x, y, s, size, a, b, it, c, ff } · trazo { t:'p', d, x, y, c, sw, fill } · pieza { t:'s', svg, x, y }
   Unidades: las del dibujo (viewBox vb = [ancho, alto]); los grosores y la letra nueva van en proporción a su ancho.
   Un dibujo copiado (SVG) se descompone en figuras sueltas la primera vez que se edita.

   Herramientas: Elegir (clic, Mayús suma, ventana arrastrando en vacío, arrastrar mueve) · Línea (clic en cada punto,
   doble clic o Enter termina, Mayús = orto) · Rectángulo y Círculo (dos clics) · Texto (clic y se escribe).
   Largo y ángulo escritos como en AutoCAD (js/entrada-dinamica.js): después del primer punto, un número va al largo en
   mm, Tab pasa al ángulo y Enter pone el punto; en el rectángulo, ancho y alto; en el círculo, el radio. El dibujo está en mm.
   Teclas: Supr borra · Ctrl+C / Ctrl+V (pega donde está el mouse) · Ctrl+Z / Ctrl+Y · Esc · rueda = zoom · botón del
   medio o espacio + arrastrar = mover la vista. Doble clic en un texto lo edita.
   ========================================================================== */
import { esc, toast, areaTexto, textoDe } from '../util.js';
import { svgElem, mover, clonar } from '../uni-dibujo.js';
import { entradaDinamica } from '../entrada-dinamica.js';

const COLORES = [['#111111', 'Negro'], ['#DD1111', 'Rojo'], ['#2E5BFF', 'Azul'], ['#00A000', 'Verde'], ['#C800C8', 'Magenta'], ['#D4B000', 'Amarillo'], ['#009CA8', 'Cian'], ['#FF7F00', 'Naranjo'], ['#808080', 'Gris']];
const GROSOR = [[.35, 'Fino'], [.6, 'Normal'], [1, 'Grueso'], [1.8, 'Muy grueso']];
const RELLENO = [['none', 'Sin relleno'], ['#fff', 'Blanco'], ['trazo', 'Del color']];
const HERR = [['sel', 'Elegir'], ['linea', 'Línea'], ['rect', 'Rectángulo'], ['circ', 'Círculo'], ['texto', 'Texto']];
const r2 = v => Math.round(v * 100) / 100;

/* ---------- SVG → figuras ---------- */
export function aFiguras(svgTxt) {
  const doc = new DOMParser().parseFromString(String(svgTxt || ''), 'image/svg+xml'), sv = doc.documentElement;
  const vbA = (sv.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  const vb = vbA.length === 4 && vbA[2] > 0 ? [vbA[2], vbA[3]] : [297, 210], ox = vbA.length === 4 ? vbA[0] : 0, oy = vbA.length === 4 ? vbA[1] : 0;
  const elems = [], defs = [...sv.querySelectorAll('defs')].map(d => new XMLSerializer().serializeToString(d)).join('');
  const at = (el, a) => { const v = el.getAttribute(a); return v == null ? null : v.replace(/["<>&`]/g, ''); };   // sin comillas ni < >: los valores van tal cual al marcado
  const n = (el, a) => parseFloat(at(el, a)) || 0;
  const ser = el => new XMLSerializer().serializeToString(el).replace(/ xmlns="[^"]*"/g, '');
  const pieza = (el, h) => elems.push({ t: 's', x: 0, y: 0, svg: `<g${h.stroke ? ` stroke="${h.stroke}"` : ''}${h.sw ? ` stroke-width="${h.sw}"` : ''}${h.fill ? ` fill="${h.fill}"` : ''}>${ser(el)}</g>` });
  function recorrer(nodo, h) {
    [...nodo.children].forEach(el => {
      const tag = el.tagName.toLowerCase(); if (['defs', 'title', 'desc', 'metadata', 'style'].includes(tag)) return;
      const hh = { stroke: at(el, 'stroke') || h.stroke, sw: at(el, 'stroke-width') || h.sw, fill: at(el, 'fill') || h.fill, dash: at(el, 'stroke-dasharray') || h.dash };
      if (at(el, 'transform')) { pieza(el, h); return; }
      const c = hh.stroke || 'none', sw = parseFloat(hh.sw) || 1, fill = hh.fill || '#111', dash = hh.dash || undefined;
      if (tag === 'g') recorrer(el, hh);
      else if (tag === 'path') elems.push({ t: 'p', d: at(el, 'd') || '', x: 0, y: 0, c, sw, fill, dash });
      else if (tag === 'line') elems.push({ t: 'l', pts: [[n(el, 'x1'), n(el, 'y1')], [n(el, 'x2'), n(el, 'y2')]], c: c === 'none' ? '#111' : c, w: sw, dash });
      else if (tag === 'polyline' || tag === 'polygon') {
        const nums = (at(el, 'points') || '').trim().split(/[\s,]+/).map(Number), pts = []; for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
        if (tag === 'polyline') elems.push({ t: 'l', pts, c: c === 'none' ? '#111' : c, w: sw, dash });
        else elems.push({ t: 'p', d: 'M' + pts.map(q => q.join(' ')).join(' L') + ' Z', x: 0, y: 0, c, sw, fill, dash });
      }
      else if (tag === 'rect') elems.push({ t: 'r', x: n(el, 'x'), y: n(el, 'y'), w: n(el, 'width'), h: n(el, 'height'), rx: n(el, 'rx') || undefined, c, sw, fill, dash });
      else if (tag === 'circle') elems.push({ t: 'c', x: n(el, 'cx'), y: n(el, 'cy'), r: n(el, 'r'), c, sw, fill, dash });
      else if (tag === 'text' && !el.querySelector('[transform]')) {
        const fw = at(el, 'font-weight') || ''; elems.push({ t: 'x', x: n(el, 'x'), y: n(el, 'y'), s: textoDe(el), size: n(el, 'font-size') || vb[0] / 60, a: at(el, 'text-anchor') || 'start',
          b: /bold|[6-9]00/.test(fw), it: at(el, 'font-style') === 'italic', c: at(el, 'fill') || h.fill || '#111', ff: at(el, 'font-family') || undefined });
      }
      else pieza(el, h);
    });
  }
  recorrer(sv, {});
  if (ox || oy) elems.forEach(e => e.t === 'p' || e.t === 's' ? (e.x = -ox, e.y = -oy) : mover(e, -ox, -oy));
  return { elems, vb, defs };
}
/* ---------- figuras → SVG (para la página, la miniatura y los planos) ---------- */
export const svgDeFiguras = (elems, vb, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb[0]} ${vb[1]}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">${defs}${elems.map(svgElem).join('')}</svg>`;

/* ---------- Editor ---------- */
/* el: contenedor; x: el detalle propio ({ id, nombre, svg, elems?, vb?, defs? }); cb = { guardar(x), volver() } */
export function editarDetalle(el, x, cb) {
  if (!x.elems) Object.assign(x, aFiguras(x.svg));
  const S = { tool: 'sel', sel: new Set(), hist: [], fut: [], temp: null, color: '#111111', grosor: .6, relleno: 'none', vista: [0, 0, x.vb[0], x.vb[1]], sucio: false, mouse: null };
  const U = x.vb[0] / 300;                                     // unidad de dibujo: los grosores y la letra nueva van en proporción
  const foto = () => JSON.stringify(x.elems);
  const antes = () => { S.hist.push(foto()); if (S.hist.length > 80) S.hist.shift(); S.fut = []; S.sucio = true; };
  el.innerHTML = `<div class="ed-det">
    <div class="ed-det-barra">
      <div class="row">${HERR.map(([k, n]) => `<button class="btn sm" data-h="${k}">${n}</button>`).join('')}</div>
      <div class="row ed-det-col">${COLORES.map(([c, n]) => `<button class="ed-det-sw" data-c="${c}" title="${n}" style="background:${c}"></button>`).join('')}</div>
      <select class="in" data-g title="Grosor de la línea">${GROSOR.map(([g, n]) => `<option value="${g}">${n}</option>`).join('')}</select>
      <select class="in" data-f title="Relleno de rectángulos y círculos">${RELLENO.map(([f, n]) => `<option value="${f}">${n}</option>`).join('')}</select>
      <div class="row"><button class="btn sm" data-a="deshacer" title="Ctrl+Z">↶</button><button class="btn sm" data-a="rehacer" title="Ctrl+Y">↷</button>
        <button class="btn sm" data-a="copiar" title="Ctrl+C">Copiar</button><button class="btn sm" data-a="pegar" title="Ctrl+V: donde está el mouse">Pegar</button><button class="btn sm" data-a="borrar" title="Supr">Borrar</button>
        <button class="btn sm" data-a="ajustar" title="Ver todo el dibujo">Ajustar</button></div>
      <div class="row ed-det-fin"><button class="btn sm" data-a="volver">Volver</button><button class="btn sm" data-a="como">Guardar como nuevo</button><button class="btn sm pri" data-a="guardar">Guardar</button></div>
    </div>
    <div class="ed-det-hoja"><svg class="ed-det-svg" xmlns="http://www.w3.org/2000/svg"><rect class="ed-det-papel"/><g class="ed-det-defs"></g><g class="ed-det-figs"></g><g class="ed-det-sel"></g><g class="ed-det-temp"></g></svg></div>
    <div class="ed-det-pie mut"></div></div>`;
  const svg = el.querySelector('.ed-det-svg'), gF = svg.querySelector('.ed-det-figs'), gS = svg.querySelector('.ed-det-sel'), gT = svg.querySelector('.ed-det-temp'), pie = el.querySelector('.ed-det-pie');
  svg.querySelector('.ed-det-defs').innerHTML = x.defs || '';
  /* Largo y ángulo escritos (las unidades del dibujo son mm) */
  const dyn = entradaDinamica({ host: () => el.querySelector('.ed-det'), unidad: 'mm',
    tipo: () => (S.temp && { linea: 'polar', rect: 'rect', circ: 'circ' }[S.temp.k]) || null, base: () => S.temp?.pts?.at(-1),
    cursor: () => S.cur, pantalla: () => S.sp, alCambiar: () => temporal(dyn.punto(S.cur)), alConfirmar: q => ponerPunto(q),
    alTerminar: () => { if (S.temp?.k === 'linea') terminarLinea(); }, alCancelar: () => { S.temp = null; temporal(); } });
  const papel = svg.querySelector('.ed-det-papel'); papel.setAttribute('width', x.vb[0]); papel.setAttribute('height', x.vb[1]);

  const PISTA = { sel: 'Clic elige (Mayús suma) · arrastra en vacío para elegir con ventana · arrastra lo elegido para moverlo · doble clic en un texto lo edita',
    linea: 'Clic en cada punto · escribe el largo en mm, Tab para el ángulo y Enter pone el punto · Enter sin nada o doble clic termina · Mayús = horizontal/vertical', rect: 'Clic en una esquina y luego en la opuesta · o escribe el ancho, Tab y el alto en mm', circ: 'Clic en el centro y luego en el borde · o escribe el radio en mm', texto: 'Clic donde va el texto' };
  function barra() {
    el.querySelectorAll('[data-h]').forEach(b => b.classList.toggle('pri', b.dataset.h === S.tool));
    el.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === S.color));
    el.querySelector('[data-g]').value = String(S.grosor); el.querySelector('[data-f]').value = S.relleno;
    pie.textContent = `${PISTA[S.tool]} · ${x.elems.length} figuras${S.sel.size ? ` · ${S.sel.size} elegidas` : ''}${S.sucio ? ' · sin guardar' : ''}`;
  }
  /* Figura con su «toque»: un trazo ancho invisible (en px de pantalla) para poder pincharla */
  function figura(e, i) {
    let toque = '';
    const T = 'fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke"';
    if (e.t === 'l') toque = `<polyline points="${e.pts.map(q => q.join(',')).join(' ')}" ${T}/>`;
    else if (e.t === 'p') toque = `<path d="${esc(e.d)}" ${e.x || e.y ? `transform="translate(${e.x || 0} ${e.y || 0})"` : ''} ${T}/>`;
    else if (e.t === 'r') toque = `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" ${T}/>`;
    else if (e.t === 'c') toque = `<circle cx="${e.x}" cy="${e.y}" r="${e.r}" ${T}/>`;
    return `<g data-i="${i}">${svgElem(e)}${toque}</g>`;
  }
  function dibujar() { gF.innerHTML = x.elems.map(figura).join(''); marcar(); barra(); }
  function marcar() {
    gS.innerHTML = [...S.sel].map(i => { const g = gF.querySelector(`[data-i="${i}"]`); if (!g) return ''; const b = g.getBBox(), m = 2 * pxU();
      return `<rect x="${b.x - m}" y="${b.y - m}" width="${b.width + 2 * m}" height="${b.height + 2 * m}" fill="rgba(250,183,4,.08)" stroke="#FAB704" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`; }).join('');
  }
  const vistaSVG = () => svg.setAttribute('viewBox', S.vista.join(' '));
  const pxU = () => S.vista[2] / (svg.clientWidth || 800);   // unidades de dibujo por px de pantalla
  function ajustar() { const m = x.vb[0] * .03; S.vista = [-m, -m, x.vb[0] + 2 * m, x.vb[1] + 2 * m]; vistaSVG(); marcar(); }
  const pt = ev => { const m = svg.getScreenCTM(); if (!m) return [0, 0]; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return [r2(p.x), r2(p.y)]; };
  /* Engancha a extremos de líneas, esquinas de rectángulos y centros de círculos cercanos (10 px) */
  function enganche(q) {
    const tol = 10 * pxU(); let best = null, bd = tol;
    const ver = v => { const d = Math.hypot(v[0] - q[0], v[1] - q[1]); if (d < bd) { bd = d; best = v; } };
    x.elems.forEach(e => { if (e.t === 'l') e.pts.forEach(ver); else if (e.t === 'r') [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]].forEach(ver); else if (e.t === 'c') ver([e.x, e.y]); });
    return best ? [...best] : q;
  }
  const orto = (a, q, ev) => ev.shiftKey && a ? (Math.abs(q[0] - a[0]) > Math.abs(q[1] - a[1]) ? [q[0], a[1]] : [a[0], q[1]]) : q;
  const estilo = () => ({ c: S.color, sw: r2(S.grosor * U) });
  function temporal(q) {
    const t = S.temp, st = `fill="none" stroke="${S.color}" stroke-width="${S.grosor * U}" stroke-dasharray="${2 * U} ${1.5 * U}"`;
    dyn.actualizar();
    if (!t) { gT.innerHTML = ''; return; }
    if (t.k === 'linea') gT.innerHTML = `<polyline points="${[...t.pts, q].map(v => v.join(',')).join(' ')}" ${st}/>`;
    if (t.k === 'rect') { const [a] = t.pts; gT.innerHTML = `<rect x="${Math.min(a[0], q[0])}" y="${Math.min(a[1], q[1])}" width="${Math.abs(q[0] - a[0])}" height="${Math.abs(q[1] - a[1])}" ${st}/>`; }
    if (t.k === 'circ') { const [a] = t.pts; gT.innerHTML = `<circle cx="${a[0]}" cy="${a[1]}" r="${Math.hypot(q[0] - a[0], q[1] - a[1])}" ${st}/>`; }
    if (t.k === 'ventana') { const [a] = t.pts; gT.innerHTML = `<rect x="${Math.min(a[0], q[0])}" y="${Math.min(a[1], q[1])}" width="${Math.abs(q[0] - a[0])}" height="${Math.abs(q[1] - a[1])}" fill="rgba(61,123,255,.1)" stroke="#3D7BFF" stroke-width="1" vector-effect="non-scaling-stroke"/>`; }
  }
  function terminarLinea() { const t = S.temp; if (t && t.k === 'linea' && t.pts.length > 1) { antes(); x.elems.push({ t: 'l', pts: t.pts, c: S.color, w: r2(S.grosor * U) }); } S.temp = null; temporal(); dibujar(); }
  /* Cajita encima del texto: Enter guarda, Shift + Enter baja de línea, Esc cancela */
  function escribirTexto(q, i) {
    const e = i != null ? x.elems[i] : null, m = svg.getScreenCTM(), size = (e ? e.size : 6 * U) * m.a, r = e && gF.querySelector(`[data-i="${i}"] text`)?.getBoundingClientRect();
    const p0 = r ? { x: r.left, y: r.top } : new DOMPoint(q[0], q[1]).matrixTransform(m), fs = Math.max(12, Math.min(40, size)), inp = areaTexto('uni-edit', e ? e.s : '');
    Object.assign(inp.style, { left: `${p0.x - 4}px`, top: `${p0.y - (r ? 4 : fs)}px`, width: `${Math.max(180, (r ? r.width : 0) + 40)}px`, fontSize: `${fs}px` });
    (el.closest('dialog') || document.body).appendChild(inp); setTimeout(() => { inp.focus(); inp.select(); inp.addEventListener('blur', () => fin(true)); }, 0);   // después del clic, que deja el foco en el dibujo
    let hecho = false;
    const fin = ok => { if (hecho) return; hecho = true; const s = inp.value; inp.remove(); if (ok && el.isConnected && s !== (e ? e.s : '')) ponerTexto(q, i, s); };
    inp.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); fin(true); } else if (ev.key === 'Escape') { ev.preventDefault(); fin(false); } });
  }
  function ponerTexto(q, i, s) {
    const e = i != null ? x.elems[i] : null; antes();
    if (e) { if (s.trim()) e.s = s; else x.elems.splice(i, 1); S.sel.clear(); }
    else if (s.trim()) x.elems.push({ t: 'x', x: q[0], y: q[1], s, size: r2(6 * U), a: 'start', b: false, it: true, c: S.color });
    dibujar();
  }
  function borrar() { if (!S.sel.size) return; antes(); x.elems = x.elems.filter((_, i) => !S.sel.has(i)); S.sel.clear(); dibujar(); }
  function cajaDe(is) { let b = null; is.forEach(i => { const g = gF.querySelector(`[data-i="${i}"]`); if (!g) return; const q = g.getBBox(); b = b ? { x0: Math.min(b.x0, q.x), y0: Math.min(b.y0, q.y), x1: Math.max(b.x1, q.x + q.width), y1: Math.max(b.y1, q.y + q.height) } : { x0: q.x, y0: q.y, x1: q.x + q.width, y1: q.y + q.height }; }); return b; }
  function copiar() { if (!S.sel.size) return; const is = [...S.sel].sort((a, b) => a - b), b = cajaDe(is); const clip = { elems: clonar(is.map(i => x.elems[i])), x0: b ? b.x0 : 0, y0: b ? b.y0 : 0, U };
    try { localStorage.setItem('nk-det-clip', JSON.stringify(clip)); } catch (e) { /* sin almacenamiento */ } S.clip = clip; toast(`${is.length} figura${is.length === 1 ? '' : 's'} copiada${is.length === 1 ? '' : 's'} · Ctrl+V pega donde está el mouse`); }
  function pegar() {
    let clip = S.clip; try { clip = JSON.parse(localStorage.getItem('nk-det-clip') || 'null') || clip; } catch (e) { /* sin almacenamiento */ }
    if (!clip || !clip.elems?.length) return;
    const q = S.mouse || [x.vb[0] / 2, x.vb[1] / 2], es = clonar(clip.elems);
    es.forEach(e => mover(e, q[0] - clip.x0, q[1] - clip.y0));
    antes(); const i0 = x.elems.length; x.elems.push(...es); S.sel = new Set(es.map((_, k) => i0 + k)); dibujar();
  }
  const hist = (de, a) => { if (!de.length) return; a.push(foto()); x.elems = JSON.parse(de.pop()); S.sel.clear(); S.sucio = true; dibujar(); };
  /* Aplica color, grosor o relleno a lo elegido */
  function aplicarSel(k, v) {
    if (!S.sel.size) return; antes();
    S.sel.forEach(i => { const e = x.elems[i]; if (!e) return;
      if (k === 'c') { if (e.t === 's') return; e.c = v; }
      if (k === 'g') { if (e.t === 'l') e.w = r2(v * U); else if (['r', 'c', 'p'].includes(e.t)) e.sw = r2(v * U); }
      if (k === 'f' && ['r', 'c'].includes(e.t)) e.fill = v; });
    dibujar();
  }

  /* ---------- Mouse ---------- */
  let D = null;
  svg.addEventListener('pointerdown', ev => {
    svg.setPointerCapture(ev.pointerId);
    const q = pt(ev);
    if (ev.button === 1 || (ev.button === 0 && S.espacio)) { ev.preventDefault(); D = { k: 'pan', sx: ev.clientX, sy: ev.clientY, v: [...S.vista] }; return; }
    if (ev.button !== 0) return;
    if (S.tool === 'sel') {
      const g = ev.target.closest('[data-i]'), i = g ? +g.dataset.i : null;
      if (i != null) {
        if (ev.shiftKey) { S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i); marcar(); barra(); return; }
        if (!S.sel.has(i)) { S.sel = new Set([i]); marcar(); barra(); }
        D = { k: 'mover', a: q, gs: [...S.sel].map(j => gF.querySelector(`[data-i="${j}"]`)).filter(Boolean) }; return;
      }
      if (!ev.shiftKey) S.sel.clear(); S.temp = { k: 'ventana', pts: [q] }; D = { k: 'ventana' }; marcar(); barra(); return;
    }
    const qs = enganche(q);
    if (S.tool === 'texto') { escribirTexto(qs); return; }
    if (S.tool === 'linea' || S.tool === 'rect' || S.tool === 'circ') { const a = S.temp?.pts?.at(-1), v = dyn.punto(S.tool === 'linea' ? orto(a, qs, ev) : qs); dyn.limpiar(); ponerPunto(v); }
  });
  /* Pone un punto de la línea, el rectángulo o el círculo en curso (con clic, o con Enter después de escribir el largo) */
  function ponerPunto(qs) {
    if (S.tool === 'linea') { if (!S.temp) S.temp = { k: 'linea', pts: [qs] }; else S.temp.pts.push(qs); S.cur = qs; temporal(qs); return; }
    if (S.tool === 'rect' || S.tool === 'circ') {
      if (!S.temp) { S.temp = { k: S.tool, pts: [qs] }; S.cur = qs; temporal(qs); return; }
      const [a] = S.temp.pts; antes();
      if (S.tool === 'rect') { const w = Math.abs(qs[0] - a[0]), h = Math.abs(qs[1] - a[1]); if (w > 0 && h > 0) x.elems.push({ t: 'r', x: Math.min(a[0], qs[0]), y: Math.min(a[1], qs[1]), w: r2(w), h: r2(h), ...estilo(), fill: S.relleno }); }
      else { const r = Math.hypot(qs[0] - a[0], qs[1] - a[1]); if (r > 0) x.elems.push({ t: 'c', x: a[0], y: a[1], r: r2(r), ...estilo(), fill: S.relleno }); }
      S.temp = null; temporal(); dibujar();
    }
  }
  svg.addEventListener('pointermove', ev => {
    const q = pt(ev); S.mouse = q; S.sp = [ev.clientX, ev.clientY];
    if (D && D.k === 'pan') { const k = pxU(); S.vista[0] = D.v[0] - (ev.clientX - D.sx) * k; S.vista[1] = D.v[1] - (ev.clientY - D.sy) * k; vistaSVG(); return; }
    if (D && D.k === 'mover') { const dx = q[0] - D.a[0], dy = q[1] - D.a[1]; D.d = [dx, dy]; D.gs.forEach(g => g.setAttribute('transform', `translate(${dx} ${dy})`)); gS.setAttribute('transform', `translate(${dx} ${dy})`); return; }
    if (S.temp) { const a = S.temp.pts.at(-1); if (S.temp.k === 'ventana') temporal(q); else { S.cur = orto(a, enganche(q), ev); temporal(dyn.punto(S.cur)); } }
  });
  svg.addEventListener('pointerup', ev => {
    if (!D) return; const d = D; D = null;
    if (d.k === 'mover') { gS.removeAttribute('transform'); if (d.d && (d.d[0] || d.d[1])) { antes(); S.sel.forEach(i => mover(x.elems[i], d.d[0], d.d[1])); } dibujar(); }
    if (d.k === 'ventana' && S.temp) {
      const a = S.temp.pts[0], q = pt(ev), x0 = Math.min(a[0], q[0]), x1 = Math.max(a[0], q[0]), y0 = Math.min(a[1], q[1]), y1 = Math.max(a[1], q[1]);
      if (x1 - x0 > 2 * pxU() || y1 - y0 > 2 * pxU()) gF.querySelectorAll('[data-i]').forEach(g => { const b = g.getBBox(); if (b.x >= x0 && b.y >= y0 && b.x + b.width <= x1 && b.y + b.height <= y1) S.sel.add(+g.dataset.i); });
      S.temp = null; temporal(); marcar(); barra();
    }
  });
  svg.addEventListener('dblclick', ev => {
    if (S.tool === 'linea') { if (S.temp && S.temp.pts.length > 2) S.temp.pts.pop(); terminarLinea(); return; }
    const g = ev.target.closest('[data-i]'); if (g && x.elems[+g.dataset.i]?.t === 'x') escribirTexto(null, +g.dataset.i);
  });
  svg.addEventListener('wheel', ev => {
    ev.preventDefault(); const q = pt(ev), f = ev.deltaY > 0 ? 1.15 : 1 / 1.15, v = S.vista;
    S.vista = [q[0] - (q[0] - v[0]) * f, q[1] - (q[1] - v[1]) * f, v[2] * f, v[3] * f]; vistaSVG(); marcar();
  }, { passive: false });

  /* ---------- Teclado (solo mientras el editor está abierto) ---------- */
  function teclas(ev) {
    if (!el.isConnected) { document.removeEventListener('keydown', teclas, true); document.removeEventListener('keyup', soltar, true); return; }
    if (ev.target.matches('input, textarea, select')) return;
    ev.stopPropagation();                                           // nada llega al informe de atrás
    const k = ev.key.toLowerCase(), c = ev.ctrlKey || ev.metaKey;
    if (dyn.tecla(ev)) { ev.preventDefault(); return; }             // largo / Tab / ángulo / Enter, como en AutoCAD
    if (ev.key === ' ') { S.espacio = true; ev.preventDefault(); return; }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (S.temp) { S.temp = null; temporal(); } else { S.sel.clear(); marcar(); barra(); } return; }   // Esc no cierra la ventana
    if (ev.key === 'Enter' && S.tool === 'linea') { ev.preventDefault(); terminarLinea(); return; }
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); borrar(); return; }
    if (c && k === 'z') { ev.preventDefault(); ev.stopPropagation(); hist(S.hist, S.fut); return; }
    if (c && k === 'y') { ev.preventDefault(); ev.stopPropagation(); hist(S.fut, S.hist); return; }
    if (c && k === 'c') { ev.preventDefault(); copiar(); return; }
    if (c && k === 'v') { ev.preventDefault(); pegar(); return; }
  }
  const soltar = ev => { if (ev.key === ' ') S.espacio = false; };
  document.addEventListener('keydown', teclas, true); document.addEventListener('keyup', soltar, true);

  /* ---------- Barra ---------- */
  el.addEventListener('click', ev => {
    const h = ev.target.closest('[data-h]'); if (h) { S.tool = h.dataset.h; S.temp = null; temporal(); if (S.tool !== 'sel') { S.sel.clear(); marcar(); } barra(); return; }
    const sw = ev.target.closest('[data-c]'); if (sw) { S.color = sw.dataset.c; aplicarSel('c', S.color); barra(); return; }
    const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'deshacer') hist(S.hist, S.fut); if (a === 'rehacer') hist(S.fut, S.hist);
    if (a === 'copiar') copiar(); if (a === 'pegar') pegar(); if (a === 'borrar') borrar(); if (a === 'ajustar') ajustar();
    if (a === 'guardar' || a === 'como') { if (S.temp) terminarLinea(); x.svg = svgDeFiguras(x.elems, x.vb, x.defs); S.sucio = false; barra(); cb.guardar(x, a === 'como'); }
    if (a === 'volver') { if (S.sucio && !confirm('Hay cambios sin guardar. ¿Volver igual a la biblioteca?')) return; cb.volver(); }
  });
  el.querySelector('[data-g]').addEventListener('change', ev => { S.grosor = +ev.target.value; aplicarSel('g', S.grosor); barra(); });
  el.querySelector('[data-f]').addEventListener('change', ev => { S.relleno = ev.target.value; aplicarSel('f', S.relleno); barra(); });

  requestAnimationFrame(() => { ajustar(); dibujar(); });
}
