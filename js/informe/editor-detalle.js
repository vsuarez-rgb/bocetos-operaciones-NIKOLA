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
   Barra de una fila, igual a la del editor (js/iconos-cinta.js): herramientas, Bloques, y Color / Línea / Relleno, que cambian lo elegido o
   lo próximo que se dibuje. Un bloque entra como grupo (e.gp): se elige entero hasta que se separa. Una línea que vuelve a su inicio se puede rellenar.
   Teclas: Supr borra · Ctrl+C / Ctrl+V (pega donde está el mouse) · Ctrl+Z / Ctrl+Y · Esc · rueda = zoom · botón del
   medio o espacio + arrastrar = mover la vista. Doble clic en un texto lo edita.
   ========================================================================== */
import { esc, toast, areaTexto, textoDe, ic, uid, parseNum } from '../util.js';
import { svgElem, mover, clonar, escalar, contorno, transf, SIMBOLOS } from '../uni-dibujo.js';
import { icTrazo, icRelleno, icForma, svgI } from '../iconos-cinta.js';
import { paletaHTML } from '../paleta.js';
import { bloquesReales, bloqueSimbolo, bloquePorId, cargarBloques, guardarBloque, borrarBloque, MIOS } from './bloques-detalle.js';
import { entradaDinamica } from '../entrada-dinamica.js';

const COLORES = [['#111111', 'Negro'], ['#DD1111', 'Rojo'], ['#2E5BFF', 'Azul'], ['#00A000', 'Verde'], ['#C800C8', 'Magenta'], ['#D4B000', 'Amarillo'], ['#009CA8', 'Cian'], ['#FF7F00', 'Naranjo'], ['#808080', 'Gris']];
const GROSOR = [[.35, 'Fino'], [.6, 'Normal'], [1, 'Grueso'], [1.8, 'Muy grueso']];
const RELLENO = [['none', 'Sin relleno', ''], ['#fff', 'Blanco (tapa lo de atrás)', 'blanco'], ['trazo', 'Pintado del color', 'solido'], ['diag', 'Achurado diagonal', 'diag'], ['cruz', 'Achurado cruzado', 'cruz'], ['horiz', 'Achurado horizontal', 'horiz']];
const HERR = [['sel', 'Elegir', ic('cursor')], ['linea', 'Línea', icForma('linea')], ['rect', 'Rectángulo', icForma('rect')], ['circ', 'Círculo', icForma('circ')], ['texto', 'Texto', ic('text')]];
const IC_PEGAR = svgI('<path d="M8 5H5v16h14V5h-3"/><rect x="8" y="3" width="8" height="4"/>'), IC_GRUPO = svgI('<path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4"/><rect x="7" y="7" width="6" height="6"/><rect x="11" y="11" width="6" height="6"/>');
const icRel = k => k === 'blanco' ? '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" fill="#fff" stroke="currentColor"/></svg>' : icRelleno(k);
const r2 = v => Math.round(v * 100) / 100;

/* ---------- SVG → figuras ---------- */
/* Texto de un <text>. En los dibujos del DWG cada renglón es un tspan con su propio x y dy: se juntan con salto de línea, desde el primero que no está vacío */
function renglonesDe(el) {
  const ts = [...el.children].filter(t => t.tagName.toLowerCase() === 'tspan' && t.getAttribute('x') != null && t.getAttribute('dy') != null && !t.hasAttribute('data-l')); if (!ts.length) return { s: textoDe(el), dy: 0 };
  let dy = 0, i = 0; while (i < ts.length && (dy += parseFloat(ts[i].getAttribute('dy')) || 0, !ts[i].textContent.trim() && i < ts.length - 1)) i++;
  return { s: ts.slice(i).map(t => t.textContent).join('\n').trimEnd(), dy };
}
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
        const fw = at(el, 'font-weight') || '', R = renglonesDe(el); elems.push({ t: 'x', x: n(el, 'x'), y: r2(n(el, 'y') + R.dy), s: R.s, size: n(el, 'font-size') || vb[0] / 60, a: at(el, 'text-anchor') || 'start',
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
  const S = { tool: 'sel', sel: new Set(), hist: [], fut: [], temp: null, color: '#111111', grosor: .6, dash: false, relleno: 'none', vista: [0, 0, x.vb[0], x.vb[1]], sucio: false, mouse: null };
  let U = x.vb[0] / 300;                                       // unidad de dibujo: los grosores y la letra nueva van en proporción
  const foto = () => JSON.stringify([x.elems, x.vb]);
  const antes = () => { S.hist.push(foto()); if (S.hist.length > 80) S.hist.shift(); S.fut = []; S.sucio = true; };
  el.innerHTML = `<div class="ed-det">
    <div class="opciones op-cinta ed-det-barra"></div>
    <div class="ed-det-hoja"><svg class="ed-det-svg" xmlns="http://www.w3.org/2000/svg"><rect class="ed-det-papel"/><g class="ed-det-defs"></g><g class="ed-det-figs"></g><g class="ed-det-sel"></g><g class="ed-det-temp"></g></svg></div>
    <div class="ed-det-pie mut"></div></div>`;
  const svg = el.querySelector('.ed-det-svg'), gF = svg.querySelector('.ed-det-figs'), gS = svg.querySelector('.ed-det-sel'), gT = svg.querySelector('.ed-det-temp'), pie = el.querySelector('.ed-det-pie');
  svg.querySelector('.ed-det-defs').innerHTML = x.defs || '';
  /* Largo y ángulo escritos (las unidades del dibujo son mm) */
  const dyn = entradaDinamica({ host: () => el.querySelector('.ed-det'), unidad: 'mm',
    tipo: () => (S.temp && { linea: 'polar', rect: 'rect', circ: 'circ' }[S.temp.k]) || null, base: () => S.temp?.pts?.at(-1),
    cursor: () => S.cur, pantalla: () => S.sp, alCambiar: () => temporal(dyn.punto(S.cur)), alConfirmar: q => ponerPunto(q),
    alTerminar: () => { if (S.temp?.k === 'linea') terminarLinea(); }, alCancelar: () => { S.temp = null; temporal(); } });
  const papel = svg.querySelector('.ed-det-papel'), hoja = () => { U = x.vb[0] / 300; papel.setAttribute('width', x.vb[0]); papel.setAttribute('height', x.vb[1]); };
  hoja(); cargarBloques().then(() => barra());

  const PISTA = { sel: 'Clic elige (Mayús suma) · arrastra en vacío para elegir con ventana · arrastra lo elegido para moverlo · doble clic en un texto lo edita',
    linea: 'Clic en cada punto · escribe el largo en mm, Tab para el ángulo y Enter pone el punto · Enter sin nada o doble clic termina · Mayús = horizontal/vertical', rect: 'Clic en una esquina y luego en la opuesta · o escribe el ancho, Tab y el alto en mm', circ: 'Clic en el centro y luego en el borde · o escribe el radio en mm', texto: 'Clic donde va el texto', bloque: 'Clic donde va la esquina de arriba a la izquierda del bloque · Esc cancela' };
  /* ---------- Barra ---------- */
  const TRAZO = e => ['l', 'r', 'c', 'p', 'm'].includes(e.t);
  const PROP = {   // qué figuras tienen cada propiedad, y cómo se lee y se cambia
    c: { de: e => e.t !== 's', lee: e => e.c, pon: (e, v) => { e.c = v; } },
    d: { de: TRAZO, lee: e => !!e.dash, pon: (e, v) => { if (v) e.dash = `${r2(3 * U)} ${r2(2 * U)}`; else delete e.dash; } },
    g: { de: TRAZO, lee: e => grosorDe(e), pon: (e, v) => { e[e.t === 'l' ? 'w' : 'sw'] = r2(v * U); } },
    f: { de: e => !!contorno(e), lee: e => e.fill || 'none', pon: (e, v) => { e.fill = v; if (v in { diag: 1, cruz: 1, horiz: 1 }) e.paso = r2(3 * U); else delete e.paso; } } };
  const EST = { c: 'color', d: 'dash', g: 'grosor', f: 'relleno' };
  const grosorDe = e => { const w = (e.t === 'l' ? e.w : e.sw) / U; return GROSOR.reduce((a, [g]) => Math.abs(g - w) < Math.abs(a - w) ? g : a, GROSOR[0][0]); };
  const elegidas = () => [...S.sel].map(i => x.elems[i]).filter(Boolean);
  function valor(k) { const es = elegidas(); if (!es.length) return { ok: S.tool !== 'bloque' && !(S.tool === 'texto' && k !== 'c'), v: S[EST[k]] }; const e = es.find(PROP[k].de); return { ok: !!e, v: e ? PROP[k].lee(e) : null }; }
  const b1 = (a, n, ico, off, tit = n) => `<button class="tool" data-a="${a}" title="${tit}" aria-label="${n}" ${off ? 'disabled' : ''}>${ico}</button>`;
  const mini = b => { const m = Math.max(b.w, b.h) * .08; return `<svg viewBox="${-m} ${-m} ${b.w + 2 * m} ${b.h + 2 * m}">${b.elems.map(svgElem).join('')}</svg>`; };
  const boton = (id, n, dib) => `<button class="ed-bl" data-bl="${id}" title="${esc(n)}">${dib}<span>${esc(n)}</span></button>`;
  function menuBloques() {
    return `<div class="sb-dd-t">Mis bloques</div>${MIOS.length ? `<div class="ed-bls">${MIOS.map(b => `<span class="ed-bl-w">${boton(b.id, b.nombre, mini(b))}<button class="ed-bl-x" data-blx="${b.id}" title="Borrar este bloque" aria-label="Borrar ${esc(b.nombre)}">${ic('close', 12)}</button></span>`).join('')}</div>` : ''}
      <button class="fly-i ed-bl-n" data-a="bloque" ${S.sel.size ? '' : 'disabled'}>${ic('plus', 14)}<span class="fly-n">${S.sel.size ? 'Guardar lo elegido como bloque' : 'Elige figuras para guardarlas como bloque'}</span></button>
      ${bloquesReales().map(([t, bs]) => `<div class="sb-dd-t">${t}</div><div class="ed-bls">${bs.map(b => boton(b.id, b.nombre, mini(b))).join('')}</div>`).join('')}
      <div class="sb-dd-t">Símbolos del unilineal</div><div class="ed-bls">${Object.entries(SIMBOLOS).filter(([, q]) => !q.rect).map(([k, q]) => boton('s-' + k, q.n, `<svg viewBox="-9 -9 18 18">${q.svg}</svg>`)).join('')}</div>`;
  }
  function barra() {
    const el0 = el.querySelector('.ed-det-barra'), abierto = el0.querySelector('details[open]')?.dataset.dd, C = valor('c'), Dh = valor('d'), G = valor('g'), F = valor('f'), n = S.sel.size, cj = n ? cajaDe([...S.sel]) : null;
    const donde = n ? 'de lo elegido' : 'de lo próximo que dibujes', nomF = RELLENO.find(q => q[0] === F.v);
    const dd = (k, nom, ico, cuerpo, ok, ancho = 'sb-dd-chico') => ok ? `<details class="sb-dd" data-dd="${k}" ${abierto === k ? 'open' : ''}><summary class="op-p" title="${nom}${k === 'bl' ? '' : ' ' + donde}" aria-label="${nom}">${ico}<i class="op-v"></i></summary><div class="sb-dd-p ${ancho}">${cuerpo()}</div></details>` : `<span class="op-p" aria-disabled="true" title="${nom}: lo elegido no tiene esta propiedad">${ico}<i class="op-v"></i></span>`;
    const it = (k, v, on, ico, nom) => `<button class="fly-i" data-p="${k}" data-v="${v}" aria-checked="${on}"><span class="fly-ic">${ico}</span><span class="fly-n">${nom}</span></button>`;
    const gr = g => GROSOR.findIndex(q => q[0] === g) + 1 || 2, icG = (d, g) => icTrazo(d, g).replace(/stroke-width="[^"]*"/, `stroke-width="${[1, 1.8, 2.8, 4.4][g - 1]}"`);
    el0.innerHTML = `<span class="op-hs">${HERR.map(([k, nom, ico]) => `<button class="tool" data-h="${k}" aria-pressed="${k === S.tool}" title="${nom}" aria-label="${nom}">${ico}</button>`).join('')}${dd('bl', 'Bloques', `${ic('block')} <span class="ed-det-n">Bloques</span>`, menuBloques, true, 'ed-bl-m')}</span><span class="sb-sep"></span>
      <span class="op-props">${dd('c', 'Color', `<i class="sb-color" style="background:${C.ok ? C.v : 'transparent'}"></i>`, () => `<span class="colores sb-cols">${COLORES.map(([c, nom]) => `<button data-p="c" data-v="${c}" aria-pressed="${C.v === c}" style="--c:${c}" title="${nom}"></button>`).join('')}</span>${paletaHTML(C.v)}`, C.ok, 'sb-ley')}${
        dd('l', 'Línea', icG(Dh.v, gr(G.v)), () => `<div class="sb-dd-t">Tipo</div>${it('d', '', !Dh.v, icG(false, 1), 'Continua')}${it('d', '1', !!Dh.v, icG(true, 1), 'Segmentada')}<div class="sb-dd-t">Grosor</div>${GROSOR.map(([g, nom], i) => it('g', g, G.v === g, icG(false, i + 1), nom)).join('')}`, G.ok)}${
        dd('f', 'Relleno', icRel(nomF ? nomF[2] : ''), () => RELLENO.map(([k, nom, i]) => it('f', k, F.v === k, icRel(i), nom)).join(''), F.ok)}</span><span class="sb-sep"></span>
      <span class="op-hs">${b1('deshacer', 'Deshacer', ic('undo'), !S.hist.length, 'Deshacer (Ctrl+Z)')}${b1('rehacer', 'Rehacer', ic('redo'), !S.fut.length, 'Rehacer (Ctrl+Y)')}${b1('copiar', 'Copiar', ic('copy'), !n, 'Copiar (Ctrl+C)')}${b1('pegar', 'Pegar', IC_PEGAR, false, 'Pegar donde está el mouse (Ctrl+V)')}${b1('borrar', 'Borrar', ic('trash'), !n, 'Borrar (Supr)')}${
        elegidas().some(e => e.gp) ? b1('separar', 'Separar', IC_GRUPO, false, 'Separar el bloque en figuras sueltas').replace('class="tool"', 'class="tool" aria-pressed="true"') : b1('agrupar', 'Agrupar', IC_GRUPO, n < 2, 'Agrupar lo elegido: se elige y se mueve junto')}</span><span class="sb-sep"></span>
      <span class="op-hs">${b1('ajustar', 'Ver todo', ic('ext'), false, 'Ver todo el dibujo')}${b1('hoja', 'Hoja al dibujo', ic('crop'), !x.elems.length, 'Dejar la hoja del tamaño del dibujo')}</span>
      ${cj && cj.x1 > cj.x0 ? `<label class="op-num" title="Escribe el ancho de lo elegido: se agranda o achica en proporción">Ancho <input class="in" data-ancho value="${String(r2(cj.x1 - cj.x0)).replace('.', ',')}" inputmode="decimal"> mm</label>` : ''}
      <span class="op-sp"></span><span class="op-hs ed-det-fin"><button class="sb-b" data-a="volver">Volver</button><button class="sb-b" data-a="como" title="Guardar como un dibujo nuevo">Guardar como…</button><button class="sb-b ed-det-ok" data-a="guardar">${ic('save', 13)} Guardar</button></span>`;
    pie.textContent = `${PISTA[S.tool]} · ${x.elems.length} figuras${n ? ` · ${n} elegidas` : ''}${S.sucio ? ' · sin guardar' : ''} · hoja ${Math.round(x.vb[0])} × ${Math.round(x.vb[1])} mm`;
  }
  /* Figura con su «toque»: un trazo ancho invisible (en px de pantalla) para poder pincharla */
  function figura(e, i) {
    let toque = '';
    const T = 'fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke"';
    if (e.t === 'l') toque = `<polyline points="${e.pts.map(q => q.join(',')).join(' ')}" ${T}/>`;
    else if (e.t === 'p') toque = `<path d="${esc(e.d)}" transform="${transf(e)}" ${T}/>`;
    else if (e.t === 'r') toque = `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" ${T}/>`;
    else if (e.t === 'c') toque = `<circle cx="${e.x}" cy="${e.y}" r="${e.r}" ${T}/>`;
    return `<g data-i="${i}">${svgElem(e)}${toque}</g>`;
  }
  function dibujar() { gF.innerHTML = x.elems.map(figura).join(''); marcar(); barra(); }
  function marcar() {
    const m = 2 * pxU(), cajas = new Map(); S.sel.forEach(i => { const k = x.elems[i]?.gp || i; cajas.set(k, [...(cajas.get(k) || []), i]); });   // un marco por figura o por bloque
    gS.innerHTML = [...cajas.values()].map(cajaDe).filter(Boolean).map(b => `<rect x="${b.x0 - m}" y="${b.y0 - m}" width="${b.x1 - b.x0 + 2 * m}" height="${b.y1 - b.y0 + 2 * m}" fill="rgba(250,183,4,.08)" stroke="#FAB704" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`).join('');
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
    if (S.temp?.k === 'linea' && S.temp.pts.length > 2) ver(S.temp.pts[0]);   // para cerrar la figura justo en su inicio
    return best ? [...best] : q;
  }
  const orto = (a, q, ev) => ev.shiftKey && a ? (Math.abs(q[0] - a[0]) > Math.abs(q[1] - a[1]) ? [q[0], a[1]] : [a[0], q[1]]) : q;
  /* Color, línea y relleno de lo que se está dibujando */
  const conEstilo = e => { e.c = S.color; Object.entries(EST).forEach(([k, n]) => { if (k !== 'c' && PROP[k].de(e)) PROP[k].pon(e, S[n]); }); return e; };
  function temporal(q) {
    const t = S.temp, st = `fill="none" stroke="${S.color}" stroke-width="${S.grosor * U}" stroke-dasharray="${2 * U} ${1.5 * U}"`;
    dyn.actualizar();
    if (!t) { gT.innerHTML = ''; return; }
    if (t.k === 'linea') gT.innerHTML = `<polyline points="${[...t.pts, q].map(v => v.join(',')).join(' ')}" ${st}/>`;
    if (t.k === 'rect') { const [a] = t.pts; gT.innerHTML = `<rect x="${Math.min(a[0], q[0])}" y="${Math.min(a[1], q[1])}" width="${Math.abs(q[0] - a[0])}" height="${Math.abs(q[1] - a[1])}" ${st}/>`; }
    if (t.k === 'circ') { const [a] = t.pts; gT.innerHTML = `<circle cx="${a[0]}" cy="${a[1]}" r="${Math.hypot(q[0] - a[0], q[1] - a[1])}" ${st}/>`; }
    if (t.k === 'bloque') gT.innerHTML = `<g transform="translate(${q[0]} ${q[1]})" opacity=".6">${t.b.elems.map(svgElem).join('')}</g>`;
    if (t.k === 'ventana') { const [a] = t.pts; gT.innerHTML = `<rect x="${Math.min(a[0], q[0])}" y="${Math.min(a[1], q[1])}" width="${Math.abs(q[0] - a[0])}" height="${Math.abs(q[1] - a[1])}" fill="rgba(61,123,255,.1)" stroke="#3D7BFF" stroke-width="1" vector-effect="non-scaling-stroke"/>`; }
  }
  function terminarLinea() { const t = S.temp; if (t && t.k === 'linea' && t.pts.length > 1) { antes(); x.elems.push(conEstilo({ t: 'l', pts: t.pts })); } S.temp = null; temporal(); dibujar(); }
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
    agregar(es);
  }
  /* Suma figuras (pegadas o de un bloque) y las deja elegidas; los grupos copiados pasan a ser grupos nuevos */
  function agregar(es, gp, atras) {
    const nuevo = {}; es.forEach(e => { if (gp) e.gp = gp; else if (e.gp) e.gp = nuevo[e.gp] ||= uid('g'); });
    antes(); const i0 = atras ? 0 : x.elems.length; x.elems.splice(i0, 0, ...es); S.sel = new Set(es.map((_, k) => i0 + k)); dibujar();
  }
  const hist = (de, a) => { if (!de.length) return; a.push(foto()); const [es, vb] = JSON.parse(de.pop()), otra = vb.join() !== x.vb.join(); x.elems = es; x.vb = vb; S.sel.clear(); S.sucio = true; if (otra) { hoja(); ajustar(); } dibujar(); };
  /* Color, línea o relleno: a lo elegido o, si no hay nada elegido, a lo próximo que se dibuje */
  function poner(k, v) {
    const es = elegidas().filter(PROP[k].de);
    if (S.sel.size) { if (!es.length) return; antes(); es.forEach(e => PROP[k].pon(e, v)); dibujar(); } else { S[EST[k]] = v; barra(); }
  }
  /* Un bloque se elige entero: con una de sus figuras van todas */
  const conGrupo = is => { const gs = new Set(is.map(i => x.elems[i]?.gp).filter(Boolean)); return gs.size ? x.elems.map((e, i) => gs.has(e.gp) || is.includes(i) ? i : -1).filter(i => i >= 0) : is; };
  function agrupar(si) { if (!S.sel.size) return; antes(); const g = uid('g'); elegidas().forEach(e => { if (si) e.gp = g; else delete e.gp; }); dibujar(); toast(si ? 'Agrupado' : 'Separado en figuras sueltas'); }
  function anchoSel(t) {
    const w = parseNum(t), b = cajaDe([...S.sel]); if (!(w > 0) || !b || !(b.x1 > b.x0)) { barra(); return; }
    const k = w / (b.x1 - b.x0); if (Math.abs(k - 1) < 1e-4) return; antes(); elegidas().forEach(e => escalar(e, k, b.x0, b.y0)); dibujar();
  }
  /* La hoja queda del tamaño de lo dibujado, con un margen */
  function hojaAlDibujo(guardar = true) {
    const b = cajaDe(x.elems.map((_, i) => i)); if (!b) return; const m = Math.max(5, r2(Math.max(b.x1 - b.x0, b.y1 - b.y0) * .03));
    if (guardar) antes(); x.elems.forEach(e => mover(e, m - b.x0, m - b.y0)); x.vb = [r2(b.x1 - b.x0 + 2 * m), r2(b.y1 - b.y0 + 2 * m)]; hoja(); ajustar(); dibujar();
  }
  const kSim = () => r2(2.5 * U);
  function elegirBloque(id) { const b = bloquePorId(id, kSim()); if (!b) return; S.tool = 'bloque'; S.sel.clear(); S.temp = { k: 'bloque', b, pts: [[0, 0]] }; gT.innerHTML = ''; cerrarMenus(); marcar(); barra(); }
  function insertar(q) {
    const b = S.temp?.b; if (!b) return; const es = clonar(b.elems); es.forEach(e => mover(e, q[0], q[1]));
    S.temp = null; S.tool = 'sel'; temporal(); agregar(es, es.length > 1 ? uid('g') : null, b.id.startsWith('t-'));   // un tablero vacío va detrás de los aparatos
    if (b.w > x.vb[0] || b.h > x.vb[1]) { const s0 = S.sel; hojaAlDibujo(false); S.sel = s0; dibujar(); toast('La hoja creció para que quepa el bloque, que está en su medida real'); }
  }
  async function crearBloque() {
    if (!S.sel.size) return; const nombre = (prompt('Nombre del bloque (queda guardado en este navegador, para cualquier detalle):', 'Mi bloque') || '').trim(); if (!nombre) return;
    const is = [...S.sel].sort((a, b) => a - b); await guardarBloque(nombre, is.map(i => x.elems[i]), cajaDe(is)); cerrarMenus(); barra(); toast(`Bloque «${nombre}» guardado`);
  }
  const cerrarMenus = () => el.querySelectorAll('.ed-det-barra details[open]').forEach(d => { d.open = false; });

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
        const is = conGrupo([i]);
        if (ev.shiftKey) { const quita = S.sel.has(i); is.forEach(j => quita ? S.sel.delete(j) : S.sel.add(j)); marcar(); barra(); return; }
        if (!S.sel.has(i)) { S.sel = new Set(is); marcar(); barra(); }
        D = { k: 'mover', a: q, gs: [...S.sel].map(j => gF.querySelector(`[data-i="${j}"]`)).filter(Boolean) }; return;
      }
      if (!ev.shiftKey) S.sel.clear(); S.temp = { k: 'ventana', pts: [q] }; D = { k: 'ventana' }; marcar(); barra(); return;
    }
    const qs = enganche(q);
    if (S.tool === 'bloque') { insertar(qs); return; }
    if (S.tool === 'texto') { escribirTexto(qs); return; }
    if (S.tool === 'linea' || S.tool === 'rect' || S.tool === 'circ') { const a = S.temp?.pts?.at(-1), v = dyn.punto(S.tool === 'linea' ? orto(a, qs, ev) : qs); dyn.limpiar(); ponerPunto(v); }
  });
  /* Pone un punto de la línea, el rectángulo o el círculo en curso (con clic, o con Enter después de escribir el largo) */
  function ponerPunto(qs) {
    if (S.tool === 'linea') { if (!S.temp) S.temp = { k: 'linea', pts: [qs] }; else S.temp.pts.push(qs); S.cur = qs; temporal(qs); return; }
    if (S.tool === 'rect' || S.tool === 'circ') {
      if (!S.temp) { S.temp = { k: S.tool, pts: [qs] }; S.cur = qs; temporal(qs); return; }
      const [a] = S.temp.pts; antes();
      if (S.tool === 'rect') { const w = Math.abs(qs[0] - a[0]), h = Math.abs(qs[1] - a[1]); if (w > 0 && h > 0) x.elems.push(conEstilo({ t: 'r', x: Math.min(a[0], qs[0]), y: Math.min(a[1], qs[1]), w: r2(w), h: r2(h) })); }
      else { const r = Math.hypot(qs[0] - a[0], qs[1] - a[1]); if (r > 0) x.elems.push(conEstilo({ t: 'c', x: a[0], y: a[1], r: r2(r) })); }
      S.temp = null; temporal(); dibujar();
    }
  }
  svg.addEventListener('pointermove', ev => {
    const q = pt(ev); S.mouse = q; S.sp = [ev.clientX, ev.clientY];
    if (D && D.k === 'pan') { const k = pxU(); S.vista[0] = D.v[0] - (ev.clientX - D.sx) * k; S.vista[1] = D.v[1] - (ev.clientY - D.sy) * k; vistaSVG(); return; }
    if (D && D.k === 'mover') { const dx = q[0] - D.a[0], dy = q[1] - D.a[1]; D.d = [dx, dy]; D.gs.forEach(g => g.setAttribute('transform', `translate(${dx} ${dy})`)); gS.setAttribute('transform', `translate(${dx} ${dy})`); return; }
    if (S.temp) { const a = S.temp.pts.at(-1); if (S.temp.k === 'ventana') temporal(q); else if (S.temp.k === 'bloque') temporal(enganche(q)); else { S.cur = orto(a, enganche(q), ev); temporal(dyn.punto(S.cur)); } }
  });
  svg.addEventListener('pointerup', ev => {
    if (!D) return; const d = D; D = null;
    if (d.k === 'mover') { gS.removeAttribute('transform'); if (d.d && (d.d[0] || d.d[1])) { antes(); S.sel.forEach(i => mover(x.elems[i], d.d[0], d.d[1])); } dibujar(); }
    if (d.k === 'ventana' && S.temp) {
      const a = S.temp.pts[0], q = pt(ev), x0 = Math.min(a[0], q[0]), x1 = Math.max(a[0], q[0]), y0 = Math.min(a[1], q[1]), y1 = Math.max(a[1], q[1]);
      if (x1 - x0 > 2 * pxU() || y1 - y0 > 2 * pxU()) {
        const den = new Set(); gF.querySelectorAll('[data-i]').forEach(g => { const b = g.getBBox(); if (b.x >= x0 && b.y >= y0 && b.x + b.width <= x1 && b.y + b.height <= y1) den.add(+g.dataset.i); });
        den.forEach(i => { if (conGrupo([i]).every(j => den.has(j))) S.sel.add(i); });          // un bloque entra solo si está completo dentro de la ventana
      }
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
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (el.querySelector('.ed-det-barra details[open]')) cerrarMenus(); else if (S.temp) { S.temp = null; if (S.tool === 'bloque') S.tool = 'sel'; temporal(); barra(); } else if (S.sel.size) { S.sel.clear(); marcar(); barra(); } else { S.tool = 'sel'; barra(); } return; }   // Esc no cierra la ventana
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
    const p = ev.target.closest('[data-p]'); if (p) { const { p: k, v } = p.dataset; poner(k, k === 'g' ? +v : k === 'd' ? !!v : v); return; }
    const bx = ev.target.closest('[data-blx]'); if (bx) { const b = MIOS.find(q => q.id === bx.dataset.blx); if (b && confirm(`¿Borrar el bloque «${b.nombre}»? Los dibujos que ya lo usan no cambian.`)) borrarBloque(b.id).then(barra); return; }
    const bl = ev.target.closest('[data-bl]'); if (bl) { elegirBloque(bl.dataset.bl); return; }
    const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'agrupar') agrupar(true); if (a === 'separar') agrupar(false); if (a === 'bloque') crearBloque(); if (a === 'hoja') hojaAlDibujo();
    if (a === 'deshacer') hist(S.hist, S.fut); if (a === 'rehacer') hist(S.fut, S.hist);
    if (a === 'copiar') copiar(); if (a === 'pegar') pegar(); if (a === 'borrar') borrar(); if (a === 'ajustar') ajustar();
    if (a === 'guardar' || a === 'como') { if (S.temp) terminarLinea(); x.svg = svgDeFiguras(x.elems, x.vb, x.defs); S.sucio = false; barra(); cb.guardar(x, a === 'como'); }
    if (a === 'volver') { if (S.sucio && !confirm('Hay cambios sin guardar. ¿Volver igual a la biblioteca?')) return; cb.volver(); }
  });
  el.addEventListener('paleta', ev => poner('c', ev.detail));
  el.addEventListener('change', ev => { if (ev.target.matches('[data-ancho]')) anchoSel(ev.target.value); });
  el.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('[data-ancho]')) { ev.preventDefault(); ev.target.blur(); } });
  el.addEventListener('pointerdown', ev => el.querySelectorAll('.ed-det-barra details[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; }));   // un clic fuera cierra el menú

  requestAnimationFrame(() => { ajustar(); dibujar(); });
}
