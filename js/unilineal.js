/* ==========================================================================
   Paso "Unilineal": el diagrama unilineal del proyecto, editable.
   Va entre "Dibujo" (equipos y canalización) e "Informe y planos".
     · Los datos (inversor, protecciones, largos, strings) se cambian en el panel.
     · Cualquier texto del diagrama se reescribe con un clic sobre él; queda
       guardado en p.uni.textos y se puede volver al texto calculado.
     · Partes opcionales: consumo, tierra de servicio, DC switch, batería,
       SmartGuard y circuito del cargador EV.
     · La hoja (alargada, A4…A1, personalizada) se elige en la barra y los límites
       del proyecto se cambian arrastrando sus esquinas o sus lados.
   Es el mismo unilineal de la lámina A1 y del bloque "Unilineal" del informe:
   lo que se cambia aquí sale en todos lados.
   ========================================================================== */
import { esc, fmt, ic, toast, parseNum, areaTexto, renglones, textoDe } from './util.js';
import { INVERSORES } from './catalogo.js';
import { calcular, calcStrings, calcCA, inversorDe } from './geom.js';
import { unilinealSVG, opcUni, BASES_UNI, baseUni, baseSugerida, unilinealEnDos, esGrande, faltantesUni, fichaDelPanel, celdasPanel, datoFijo, conductoresPanel, CAMPOS_UNI } from './lamina.js';
import { leerAjuste, guardarAjuste } from './ajustes.js';
import { datosProyecto, revisarInversor, usarInversor } from './fuente-datos.js';
import { inconsistencias } from './consistencia.js';
import { topologia, basePar, migrarTramos, TRAMOS, bombaCalor } from './tramos.js';
import { COLORES_LINEA, SIMBOLOS, BLOQUES_INCLUIDOS, dibujoLibreEditor, descomponer, mover, clonar, normalizar, elemsSimbolo, svgElem, vbLibre, LW_UNI, GROSORES, RELLENOS_UNI, HOJAS_UNI, hojaUni, vbHoja, LADOS_LIM, tiradoresLim, arrastrarLim, migrarLimites } from './uni-dibujo.js';
import { entradaDinamica } from './entrada-dinamica.js';

/* En proyectos grandes el unilineal va en dos láminas (AC y DC): S.parte dice cuál se está viendo */
const parteAct = () => !libre() && unilinealEnDos(S.p) ? (S.parte || 'ac') : undefined;
const vbAct = () => libre() ? vbLibre(libre()) : S.vb || vbHoja(S.p);   // hoja del unilineal en unidades del dibujo (S.vb = la del último dibujo generado)
const vbDe = svg => /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);
/* Editor: tool = sel | linea | texto | sim | bloque | fig; sel = índices elegidos; temp = línea o figura en curso.
   w = grosor de lo que se dibuja; cLibre = color elegido con el selector (manda sobre la paleta);
   fig = circ | rect | punto | puntoB; relleno de las figuras = none | #fff | #111 | trazo */
const FIGURAS = { circ: 'Círculo', rect: 'Rectángulo', punto: 'Punto de unión (negro)', puntoB: 'Punto blanco (conductor)' };
const S = { p: null, el: null, cb: {}, zoom: null, z: 1, tool: 'sel', color: 'ca', w: LW_UNI, cLibre: null, fig: 'circ', relleno: 'none', sim: 'interruptor', bloque: null, sel: new Set(), temp: null, hist: [], fut: [], orto: true, menu: null, bloques: [], ocultos: [], mouse: null, D: null };
const uni = () => (S.p.uni ||= {});
const colAct = () => S.cLibre ? { c: S.cLibre } : (COLORES_LINEA.find(c => c.k === S.color) || COLORES_LINEA[0]);
const libre = () => S.p.uni?.libre || null;
const activo = () => !!S.el?.isConnected;
const cambio = () => { S.cb.cambio && S.cb.cambio(); };

/* Dibujos editables hechos con la versión que pegaba el tooltip de las rayas al texto («TARIFA ----Falta: Tarifa (ficha fila 123)»):
   se les quita esa cola al abrir el paso, para que los textos no se monten */
const COLA_FALTA = new RegExp(`Falta: (?:${Object.values(CAMPOS_UNI).map(c => c.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|Largo del (?:tramo|string) .+?)(?: \\(ficha fila \\d+\\))?$`);
function limpiarColasFalta(p) {
  let n = 0; (p.uni?.libre?.elems || []).forEach(e => { if (e.t === 'x' && typeof e.s === 'string' && COLA_FALTA.test(e.s)) { e.s = e.s.replace(COLA_FALTA, ''); n++; } });
  return n;
}
export function vistaUnilineal(el, p, cb = {}) {
  if (S.p !== p) { S.hist = []; S.fut = []; S.sel = new Set(); S.temp = null; }
  const nCambios = limpiarColasFalta(p) + migrarLimites(p.uni?.libre);
  if (nCambios) cb.cambio && cb.cambio();
  S.el = el; S.p = p; S.cb = cb; S.menu = null;
  el.innerHTML = `<div class="uni">
    <div class="inf-bar"><span class="inf-bar-t">Unilineal · <span id="uniBase"></span></span><button class="inf-btn" data-act="uni-bases" style="margin-left:10px">Unilineales base…</button><label class="uni-hoja" title="Tamaño y forma de la hoja del unilineal">Hoja <select id="uniHoja" class="uh-sel"></select></label><span class="uni-ayuda" id="uniAyuda"></span><span class="tb-sp"></span>
      <span class="inf-zoom"><button data-act="uni-z" data-k="-1" title="Alejar">−</button><button data-act="uni-z" data-k="0" title="Ajustar a la pantalla" id="uniZ">Ajustar</button><button data-act="uni-z" data-k="1" title="Acercar">+</button></span></div>
    <div class="uni-herr" id="uniHerr"></div>
    <div class="inf-scroll uni-scroll"><div class="uni-papel"></div></div></div>`;
  barra(); dibujarSVG();
  Promise.all([leerAjuste('bloquesUni'), leerAjuste('bloquesUniOcultos')]).then(([b, o]) => { S.bloques = b || []; S.ocultos = o || []; });
}
function dibujarSVG() {
  const pap = S.el?.querySelector('.uni-papel'); if (!pap) return;
  const L = libre();
  if (L) { const VB = vbAct(); pap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VB[0]} ${VB[1]}" width="100%" height="100%" class="uni-ed"><rect width="${VB[0]}" height="${VB[1]}" fill="#fff"/>${dibujoLibreEditor(L, S.sel)}<g id="uniTir"></g><g id="uniTemp"></g></svg>`; }
  else { const R = calcular(S.p), SI = calcStrings(S.p, R), svg = unilinealSVG(S.p, R, SI, parteAct()); S.vb = vbDe(svg); pap.innerHTML = svg.replace(/<\/svg>$/, '<g id="uniTir"></g><g id="uniTemp"></g></svg>'); }
  const sh = S.el.querySelector('#uniHoja'); if (sh) sh.innerHTML = opcHoja();
  const nb = S.el.querySelector('#uniBase'); if (nb) nb.textContent = baseUni(S.p).n + (L ? ' (editado a mano)' : '') + (parteAct() ? ` · lámina ${parteAct().toUpperCase()}` : '');
  const ay = S.el.querySelector('#uniAyuda'); if (ay) ay.textContent = ayuda();
  temporal();
  ajustar();
}
function ayuda() {
  return { sel: libre() ? 'Clic o ventana para elegir · arrastra para mover · doble clic en un texto para escribirlo · Supr borra · Ctrl+C / Ctrl+V' : 'Clic en un texto para cambiarlo (Shift + Enter = otra línea) · arrastra las esquinas o los lados de los límites · usa la barra de arriba para dibujar, elegir y mover partes',
    linea: 'Clic en cada punto · escribe el largo en mm, Tab para el ángulo y Enter pone el punto · Enter sin nada o doble clic termina · Esc cancela', texto: 'Clic donde va el texto', sim: `Clic donde va: ${SIMBOLOS[S.sim]?.n || ''} · Esc para terminar`, fig: S.fig === 'circ' ? 'Clic en el centro y otro clic en el borde (o escribe el radio en mm) · Esc para terminar' : S.fig === 'rect' ? 'Clic en una esquina y otro en la esquina opuesta (o escribe el ancho, Tab y el alto en mm) · Esc para terminar' : 'Clic donde va el punto · Esc para terminar', bloque: 'Clic donde va el bloque (esquina superior izquierda)' }[S.tool] || '';
}

/* ---------- Barra de herramientas del dibujo ---------- */
function barra() {
  const el = S.el?.querySelector('#uniHerr'); if (!el) return;
  const b = (act, k, txt, on, tit = '', dis = false) => `<button class="uh-b" data-act="${act}" ${k != null ? `data-k="${k}"` : ''} aria-pressed="${!!on}" title="${esc(tit)}" ${dis ? 'disabled' : ''}>${txt}</button>`;
  const col = colAct();
  const visibles = [...BLOQUES_INCLUIDOS.filter(x => !S.ocultos.includes(x.id)), ...S.bloques];
  el.innerHTML = `
    ${b('uni-tool', 'sel', `${ic('cursor', 15)} Seleccionar`, S.tool === 'sel', 'Elegir, mover, copiar y borrar partes')}
    <span class="uh-g">${b('uni-tool', 'linea', `${ic('pline', 15)} Línea`, S.tool === 'linea', 'Dibujar una línea (clic en cada punto)')}<span class="uh-cols">${COLORES_LINEA.map(c => `<button class="uh-col" data-act="uni-color" data-k="${c.k}" aria-pressed="${S.color === c.k}" title="${esc(c.n)}" style="--c:${c.c}${c.dash ? ';--d:dashed' : ''}"></button>`).join('')}<input type="color" class="uh-pick" data-uh="c" value="${S.cLibre || col.c}" title="Otro color" aria-pressed="${!!S.cLibre}"></span>
      <select class="uh-sel" data-uh="w" title="Grosor de lo que dibujas (y de lo elegido)">${GROSORES.map(([g, n]) => `<option value="${g}" ${S.w === g ? 'selected' : ''}>${n}</option>`).join('')}${GROSORES.some(([g]) => g === S.w) ? '' : `<option value="${S.w}" selected>${S.w}</option>`}<option value="otro">Otro…</option></select></span>
    ${b('uni-tool', 'texto', `${ic('text', 15)} Texto`, S.tool === 'texto')}
    <span class="uh-dd">${b('uni-menu', 'sim', `${ic('inverter', 15)} Símbolo ▾`, S.tool === 'sim' || S.menu === 'sim', 'Interruptor, diferencial, inversor, MPPT, módulo, tierra…')}
      ${S.menu === 'sim' ? `<div class="uh-menu">${Object.entries(SIMBOLOS).map(([k, s]) => `<button data-act="uni-sim" data-k="${k}"><svg viewBox="-8 -8 16 16" width="22" height="22">${s.svg || '<rect x="-7" y="-5" width="14" height="10" fill="none" stroke="' + s.rect.c + '" stroke-width=".8"/>'}</svg>${esc(s.n)}</button>`).join('')}</div>` : ''}</span>
    <span class="uh-dd">${b('uni-menu', 'fig', `${ic('shape', 15)} Figuras ▾`, S.tool === 'fig' || S.menu === 'fig', 'Círculo, rectángulo y puntos, con relleno')}
      ${S.menu === 'fig' ? `<div class="uh-menu">${Object.entries(FIGURAS).map(([k, n]) => `<button data-act="uni-fig" data-k="${k}"><svg viewBox="-8 -8 16 16" width="22" height="22">${k === 'rect' ? '<rect x="-6" y="-4.5" width="12" height="9" fill="none" stroke="#111" stroke-width=".8"/>' : k === 'circ' ? '<circle r="5.5" fill="none" stroke="#111" stroke-width=".8"/>' : `<circle r="2.6" fill="${k === 'punto' ? '#111' : '#fff'}" stroke="#111" stroke-width=".8"/>`}</svg>${n}</button>`).join('')}</div>` : ''}</span>
    ${S.tool === 'fig' && ['circ', 'rect'].includes(S.fig) ? `<select class="uh-sel" data-uh="rel" title="Relleno de la figura">${RELLENOS_UNI.map(([k, n]) => `<option value="${k}" ${S.relleno === k ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}
    <span class="uh-dd">${b('uni-menu', 'bloques', `${ic('block', 15)} Bloques ▾`, S.tool === 'bloque' || S.menu === 'bloques', 'Conjuntos guardados para insertar')}
      ${S.menu === 'bloques' ? `<div class="uh-menu uh-bloques">${visibles.map(x => `<div class="uh-bl"><button data-act="uni-bloque" data-k="${x.id}">${esc(x.nombre)}${x.id.startsWith('inc-') ? ' <em>incluido</em>' : ''}</button><button class="uh-del" data-act="uni-bloque-del" data-k="${x.id}" title="${x.id.startsWith('inc-') ? 'Quitar de la lista' : 'Borrar el bloque'}">${ic('trash', 13)}</button></div>`).join('') || '<p>Sin bloques.</p>'}
        <hr><button data-act="uni-bloque-crear" ${S.sel.size ? '' : 'disabled'}>${ic('plus', 13)} Crear bloque con lo seleccionado</button>${S.ocultos.length ? `<button data-act="uni-bloque-ver">Volver a mostrar los incluidos (${S.ocultos.length})</button>` : ''}</div>` : ''}</span>
    <span class="uh-sep"></span>
    ${b('uni-copiar', null, `${ic('copy', 15)}`, false, 'Copiar (Ctrl+C)', !S.sel.size)}${b('uni-pegar', null, 'Pegar', false, 'Pegar (Ctrl+V)', !leerClip())}
    ${b('uni-borrar', null, `${ic('trash', 15)}`, false, 'Borrar lo seleccionado (Supr)', !S.sel.size)}
    ${b('uni-undo', null, ic('undo', 15), false, 'Deshacer (Ctrl+Z)', !S.hist.length)}${b('uni-redo', null, ic('redo', 15), false, 'Rehacer (Ctrl+Y)', !S.fut.length)}
    <span class="uh-sep"></span>${b('uni-orto', null, 'ORTO', S.orto, 'Líneas solo horizontales y verticales')}
    <span class="tb-sp"></span>${b('uni-blanco', null, 'Hoja en blanco', false, 'Empezar un unilineal desde cero, sin la base')}${libre() ? b('uni-regenerar', null, 'Volver a la base', false, 'Descarta el dibujo a mano y vuelve a armarlo con los datos') : `<span class="uh-nota" title="${esc(col ? col.n : '')}">Al dibujar o elegir partes, el unilineal pasa a dibujo editable</span>`}`;
}

/* ---------- Pasar a dibujo editable, historial, portapapeles ---------- */
function asegurarLibre() {
  if (libre()) return libre();
  const q = { ...S.p, uni: { ...(S.p.uni || {}) } }; delete q.uni.libre;
  const R = calcular(S.p), svg = unilinealSVG(q, R, calcStrings(S.p, R));
  antes(); uni().libre = { elems: descomponer(svg), desde: baseUni(S.p).id, vb: vbDe(svg), inv: inversorDe(S.p).id };
  toast('El unilineal pasó a dibujo editable. «Volver a la base» lo arma de nuevo con los datos.');
  S.cb.panel && S.cb.panel();
  return libre();
}
const FOTO = ['libre', 'hoja', 'limites'];   // lo que deshace Ctrl+Z
const foto = () => JSON.stringify(Object.fromEntries(FOTO.map(k => [k, S.p.uni?.[k] || null])));
function antes() { S.hist.push(foto()); if (S.hist.length > 100) S.hist.shift(); S.fut = []; }
function restaurar(j) { const v = JSON.parse(j); FOTO.forEach(k => { if (v[k]) uni()[k] = v[k]; else delete uni()[k]; }); S.sel.clear(); listo(); barra(); }
function deshacer() { if (!S.hist.length) return; S.fut.push(foto()); restaurar(S.hist.pop()); }
function rehacer() { if (!S.fut.length) return; S.hist.push(foto()); restaurar(S.fut.pop()); }
function leerClip() { try { return JSON.parse(localStorage.getItem('nk-uni-clip') || 'null'); } catch (e) { return S.clip || null; } }
function copiar() {
  const L = libre(); if (!L || !S.sel.size) return;
  S.clip = clonar([...S.sel].sort((a, b) => a - b).map(i => L.elems[i]));
  try { localStorage.setItem('nk-uni-clip', JSON.stringify(S.clip)); } catch (e) { /* sin almacenamiento */ }
  toast(`${S.clip.length} parte(s) copiadas`); barra();
}
function pegar(en) {
  const c = leerClip() || S.clip; if (!c || !c.length) return;
  const L = asegurarLibre(); antes();
  const nuevos = clonar(c), cj = cajaElems(nuevos), dx = en ? en[0] - cj.x : 5, dy = en ? en[1] - cj.y : 5;
  nuevos.forEach(e => mover(e, dx, dy));
  const i0 = L.elems.length; L.elems.push(...nuevos);
  S.sel = new Set(nuevos.map((_, k) => i0 + k));
  try { localStorage.setItem('nk-uni-clip', JSON.stringify(nuevos)); } catch (e) { S.clip = nuevos; }
  listo(); barra();
}
function borrarSel() {
  const L = libre(); if (!L || !S.sel.size) return;
  antes(); L.elems = L.elems.filter((_, i) => !S.sel.has(i)); S.sel.clear(); listo(); barra();
}
/* Caja de unos elementos (sin dibujarlos en pantalla: se miden en un SVG oculto) */
let svgMedir = null;
function cajaElems(es) {
  if (!svgMedir) { svgMedir = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svgMedir.setAttribute('style', 'position:absolute;left:-9999px;top:0;width:10px;height:10px'); document.body.appendChild(svgMedir); }
  svgMedir.innerHTML = `<g>${es.map(svgElem).join('')}</g>`;
  const b = svgMedir.firstChild.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height };
}

/* ---------- Hoja: tamaño y forma ---------- */
const mmTxt = mm => mm.map(v => fmt(v, 0)).join(' × ');
function opcHoja() {
  const H = hojaUni(S.p);
  return HOJAS_UNI.map(x => `<option value="${x.id}" ${x.id === H.tipo ? 'selected' : ''}>${esc(x.n)}${x.mm ? ` · ${mmTxt(H.vertical ? [x.mm[1], x.mm[0]] : x.mm)}` : x.id === H.tipo ? ` ${mmTxt(H.mm)}` : ''}</option>`).join('');
}
function cambiarHoja(campo, v) {
  const H0 = hojaUni(S.p), h = { ...(S.p.uni?.hoja || {}) }, L = libre(), vb0 = L && vbLibre(L);
  if (campo === 'tipo') { h.tipo = v; if (v === 'otra') { h.w = H0.mm[0]; h.h = H0.mm[1]; } }
  else if (campo === 'vertical') h.vertical = !!v;
  else { const n = parseNum(v); if (!(n > 0)) { listo(); return; } h[campo] = n; }
  antes(); uni().hoja = h; S.zoom = null;
  if (L) {   // dibujo a mano: nada se mueve; la hoja crece si hace falta para que no quede nada afuera y los límites siguen su borde
    let vb = vbHoja(S.p); const otros = L.elems.filter(e => e.t !== 'm');
    if (otros.length) { const c = cajaElems(otros), f = Math.max(1, (c.x + c.w + 3) / vb[0], (c.y + c.h + 3) / vb[1]); vb = vb.map(x => Math.round(x * f * 100) / 100); }
    L.elems.forEach(e => { if (e.t !== 'm') return;
      [['xb', 'xa', 0], ['yb', 'yc', 1]].forEach(([k, m, i]) => { const b = vb0[i] - e[k]; if (b < 6 || e[k] > vb[i] - .5) e[k] = Math.round(Math.max(e[m] + 10, vb[i] - Math.max(.5, Math.min(b, 6))) * 100) / 100; }); });
    L.vb = vb;
  }
  listo(); barra();
}
document.addEventListener('change', ev => { if (activo() && ev.target.id === 'uniHoja') cambiarHoja('tipo', ev.target.value); });
function secHoja(sec) {
  const H = hojaUni(S.p), UL = S.p.uni?.limites || {}, num = (k, l, v, u) => `<label class="f"><span>${l}</span><span class="fi"><input class="in" data-uni="h.${k}" value="${v}" inputmode="decimal"><em>${u}</em></span></label>`;
  return sec('Hoja y límites', `<label class="f"><span>Tipo de hoja (mm)</span><select class="in" data-uni="h.tipo">${opcHoja()}</select></label>
    ${H.tipo === 'otra' ? `<div class="row">${num('w', 'Ancho', H.mm[0], 'mm')}${num('h', 'Alto', H.mm[1], 'mm')}</div>` : `<label class="chk"><input type="checkbox" data-uni="h.vertical" ${H.vertical ? 'checked' : ''}> Vertical</label>`}
    ${num('esc', 'Tamaño del dibujo en la hoja', H.esc, '%')}
    <p class="mut">El dibujo se ajusta a la hoja. Con menos de 100 % queda más espacio libre para agregar cosas.</p>
    <div class="sub">Límites del proyecto</div>
    ${libre() ? '' : `<label class="chk"><input type="checkbox" data-uni="u.limRect" ${UL.rect ? 'checked' : ''}> Rectángulo simple (sin dejar fuera el empalme)</label>`}
    <p class="mut">Arrastra los cuadritos de las esquinas o de los lados.${libre() ? ' Si hay otra parte elegida, haz clic en el borde de los límites.' : ''}</p>
    ${!libre() && Object.keys(UL.d || {}).length ? '<button class="btn sm" data-act="uni-lim-auto">Volver a los límites automáticos</button>' : ''}`);
}

/* ---------- Tiradores: límites del proyecto y recuadros ----------
   En el unilineal generado se corre cada lado respecto del automático (p.uni.limites.d); en el dibujo a mano se cambia el elemento. */
function objetoTir() {
  if (S.tool !== 'sel') return null;
  const L = libre(), svg = S.el?.querySelector('.uni-papel svg'); if (!svg) return null;
  if (!L) { const p = svg.querySelector('[data-lim]'); if (!p) return null;
    const nums = a => p.getAttribute(a).split(',').map(Number), lados = a => Object.fromEntries(nums(a).map((v, i) => [LADOS_LIM[i], v])), g = p.closest('g[transform]');
    return { v: lados('data-lim'), auto: lados('data-auto'), cota: nums('data-cota'), min: 10, tr: g ? g.getAttribute('transform') : '' }; }
  const i = S.sel.size === 1 ? [...S.sel][0] : S.sel.size ? -1 : L.elems.findIndex(e => e.t === 'm'), e = L.elems[i]; if (!e) return null;
  const VB = vbAct(), cota = [.5, VB[0] - .5, .5, VB[1] - .5];
  if (e.t === 'm') return { i, v: Object.fromEntries(LADOS_LIM.map(k => [k, e[k]])), cota, min: 10, tr: '' };
  if (e.t === 'r') return { i, v: { xl: e.x, xa: e.x, xb: e.x + e.w, ya: e.y, yc: e.y, yb: e.y + e.h }, cota, min: 1, tr: '' };
  return null;
}
function tiradores() {
  const g = S.el?.querySelector('#uniTir'); if (!g) return;
  const O = S.tir = objetoTir(); if (!O) { g.innerHTML = ''; return; }
  const k = /scale\(([\d.]+)/.exec(O.tr), px = 1 / (S.z * (k ? +k[1] : 1)), t = 9 * px;   // tamaño fijo en pantalla
  O.ts = tiradoresLim(O.v); g.setAttribute('transform', O.tr);
  // los lados completos solo en el generado: en el dibujo a mano, arrastrar el borde mueve el recuadro entero
  g.innerHTML = (libre() ? '' : O.ts.map((h, i) => h.seg ? `<path data-tir="${i}" d="M${h.seg[0]} ${h.seg[1]}L${h.seg[2]} ${h.seg[3]}" stroke="transparent" stroke-width="${8 * px}" style="cursor:${h.cur}"/>` : '').join('')) +
    O.ts.map((h, i) => `<rect data-tir="${i}" x="${h.x - t / 2}" y="${h.y - t / 2}" width="${t}" height="${t}" fill="#fff" stroke="#1F6FEB" stroke-width="${1.5 * px}" style="cursor:${h.cur}"/>`).join('');
}
function moverTirador(D, q) {
  const { O, h } = D, n = arrastrarLim(O.v, h, [red(q[0]), red(q[1])], O.cota, O.min);
  if (D.primero) { if (LADOS_LIM.every(k => n[k] === O.v[k])) return; antes(); D.primero = false; }
  if (O.auto) { const U = uni(), d = { ...(U.limites?.d || {}) };
    [...h.kx, ...h.ky].filter(k => !U.limites?.rect || (k !== 'xa' && k !== 'yc')).forEach(k => { d[k] = Math.round((n[k] - O.auto[k]) * 100) / 100; }); U.limites = { ...(U.limites || {}), d }; }
  else { const L = libre(), e = L.elems[O.i];
    if (e.t === 'r') Object.assign(e, { x: n.xl, y: n.ya, w: Math.round((n.xb - n.xl) * 100) / 100, h: Math.round((n.yb - n.ya) * 100) / 100 });
    else { const esq = m => [m.yc > m.ya ? m.xa : m.xl, m.ya], a = esq(e); Object.assign(e, n); const b = esq(e);   // el rótulo sigue a su esquina
      if (a[0] !== b[0] || a[1] !== b[1]) L.elems.forEach(x => { if (x.t === 'x' && /^L[IÍ]MITES DEL PROYECTO$/i.test(x.s.trim()) && Math.abs(x.x - a[0]) < 12 && Math.abs(x.y - a[1]) < 12) mover(x, b[0] - a[0], b[1] - a[1]); }); } }
  dibujarSVG();
}

/* ---------- Ratón sobre el dibujo ---------- */
function ptSVG(ev, en) {   // en = grupo cuyas unidades se usan (por defecto, la hoja)
  const svg = S.el.querySelector('.uni-papel svg'); if (!svg) return null;
  const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const q = pt.matrixTransform((en || svg).getScreenCTM().inverse()); return [q.x, q.y];
}
const red = v => Math.round(v * 2) / 2;                      // de a 0,5 mm
function ajustarPunto(q) {
  // engancha a extremos y vértices de líneas cercanas; si no, a la grilla de 0,5 mm; con ORTO, recto desde el punto anterior
  const L = libre(); let best = 1.6, bq = null;
  (L?.elems || []).forEach(e => { if (e.t === 'l') e.pts.forEach(v => { const d = Math.hypot(v[0] - q[0], v[1] - q[1]); if (d < best) { best = d; bq = v; } }); });
  let r = bq ? [...bq] : [red(q[0]), red(q[1])];
  const base = S.temp && S.temp[S.temp.length - 1];
  if (S.orto && base && !bq) r = Math.abs(r[0] - base[0]) > Math.abs(r[1] - base[1]) ? [r[0], base[1]] : [base[0], r[1]];
  return r;
}
/* Largo y ángulo escritos como en AutoCAD (mm de la hoja): Línea, y Círculo/Rectángulo de Figuras */
const dyn = entradaDinamica({ host: () => S.el, unidad: 'mm',
  tipo: () => !S.temp ? null : S.tool === 'linea' ? 'polar' : S.tool === 'fig' && ['circ', 'rect'].includes(S.fig) ? S.fig : null,
  base: () => S.temp?.at(-1), cursor: () => S.mouse && ajustarPunto(S.mouse), pantalla: () => S.sp,
  alCambiar: () => temporal(), alConfirmar: q => ponerPunto(q),
  alTerminar: () => { if (S.tool === 'linea') terminarLinea(); }, alCancelar: () => { S.temp = null; temporal(); } });
const cursorUni = () => dyn.punto(ajustarPunto(S.mouse));
function temporal() {
  dyn.actualizar();
  const g = S.el?.querySelector('#uniTemp'); if (!g) return;
  let s = '';
  const col = colAct();
  if (S.tool === 'fig' && S.mouse) { const q = cursorUni(), n = S.temp && figuraDe(S.temp[0], q); s += n ? `<g opacity=".7">${svgElem(n)}</g>` : ''; if (!S.temp && !['circ', 'rect'].includes(S.fig)) s += `<g opacity=".6">${svgElem(figuraDe(q, q))}</g>`; s += `<path d="M${q[0] - 1.5} ${q[1]}h3M${q[0]} ${q[1] - 1.5}v3" stroke="#FAB704" stroke-width=".3"/>`; }
  if (S.tool === 'linea' && S.temp) { const pts = S.mouse ? [...S.temp, cursorUni()] : S.temp; s += `<polyline points="${pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="${col.c}" stroke-width="${S.w}" ${col.dash ? `stroke-dasharray="${col.dash}"` : ''} opacity=".8"/>`; }
  if (S.mouse && S.tool === 'sim') s += `<g opacity=".55">${elemsSimbolo(S.sim, red(S.mouse[0]), red(S.mouse[1])).map(svgElem).join('')}</g>`;
  if (S.mouse && S.tool === 'bloque') { const B = bloquePorId(S.bloque); if (B) s += `<g opacity=".5" transform="translate(${red(S.mouse[0])} ${red(S.mouse[1])})">${B.elems.map(svgElem).join('')}</g>`; }
  if (S.D && S.D.modo === 'caja') { const a = S.D.a, b = S.D.b, izq = b[0] >= a[0]; s += `<rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.abs(b[0] - a[0])}" height="${Math.abs(b[1] - a[1])}" fill="${izq ? 'rgba(61,123,255,.12)' : 'rgba(47,208,107,.12)'}" stroke="${izq ? '#3D7BFF' : '#2FD06B'}" stroke-width=".3" ${izq ? '' : 'stroke-dasharray="1.5 1"'}/>`; }
  if (S.mouse && S.tool === 'linea') { const q = cursorUni(); s += `<path d="M${q[0] - 1.5} ${q[1]}h3M${q[0]} ${q[1] - 1.5}v3" stroke="#FAB704" stroke-width=".3"/>`; }
  g.innerHTML = s;
}
/* Figura nueva entre dos puntos (círculo: centro y borde; rectángulo: esquinas opuestas; puntos: solo el primero) */
function figuraDe(a, b) {
  const c = colAct().c, base = { c, sw: S.w, ...(S.relleno !== 'none' ? { fill: S.relleno } : {}) };
  if (S.fig === 'punto') return { t: 'c', x: a[0], y: a[1], r: .55, c: '#111', sw: LW_UNI, fill: '#111' };
  if (S.fig === 'puntoB') return { t: 'c', x: a[0], y: a[1], r: .6, c, sw: S.w, fill: '#fff' };
  if (S.fig === 'circ') { const r = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 100) / 100; return r > 0 ? { t: 'c', x: a[0], y: a[1], r, ...base } : null; }
  const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
  return w > 0 && h > 0 ? { t: 'r', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w, h, ...base, sw: S.w } : null;
}
const bloquePorId = id => BLOQUES_INCLUIDOS.find(x => x.id === id) || S.bloques.find(x => x.id === id);

document.addEventListener('pointerdown', ev => {
  if (!activo() || ev.button !== 0) return;
  if (!ev.target.closest('#uniHerr')) { if (S.menu && !ev.target.closest('.uh-menu')) { S.menu = null; barra(); } }
  const svg = ev.target.closest?.('.uni-papel svg'); if (!svg) return;
  const q = ptSVG(ev); if (!q) return;
  const ti = S.tool === 'sel' && ev.target.closest('[data-tir]');
  if (ti && S.tir) { ev.preventDefault(); S.D = { modo: 'tir', O: S.tir, h: S.tir.ts[+ti.dataset.tir], primero: true }; return; }
  if (S.tool === 'sel' && !libre() && ev.target.closest('text[data-u]')) return;          // clic en un texto del unilineal generado: se escribe (ver 'click')
  ev.preventDefault();
  if (S.tool === 'linea' || S.tool === 'fig') { const r = dyn.punto(ajustarPunto(q)); dyn.limpiar(); ponerPunto(r); return; }
  if (S.tool === 'texto') { const L = asegurarLibre(); antes(); L.elems.push({ t: 'x', x: red(q[0]), y: red(q[1]), s: 'Texto', size: 1.6, a: 'start', b: false, it: true, c: '#111' }); const i = L.elems.length - 1; S.sel = new Set([i]); S.tool = 'sel'; listo(); barra(); editarTextoLibre(i, true); return; }
  if (S.tool === 'sim') { const L = asegurarLibre(); antes(); const es = elemsSimbolo(S.sim, red(q[0]), red(q[1])), i0 = L.elems.length; L.elems.push(...es); S.sel = new Set(es.map((_, k) => i0 + k)); listo(false); barra(); return; }
  if (S.tool === 'bloque') { const B = bloquePorId(S.bloque); if (!B) return; const L = asegurarLibre(); antes(); const es = clonar(B.elems); es.forEach(e => mover(e, red(q[0]), red(q[1]))); const i0 = L.elems.length; L.elems.push(...es); S.sel = new Set(es.map((_, k) => i0 + k)); S.tool = 'sel'; listo(); barra(); return; }
  // Seleccionar
  const eraLibre = !!libre();
  if (!eraLibre) { asegurarLibre(); dibujarSVG(); }           // el primer clic de selección descompone el unilineal generado
  const gEl = eraLibre ? ev.target.closest('[data-i]') : document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-i]');
  const gi = gEl ? +gEl.dataset.i : null;
  if (gi != null) {
    if (ev.shiftKey) { S.sel.has(gi) ? S.sel.delete(gi) : S.sel.add(gi); }
    else if (!S.sel.has(gi)) S.sel = new Set([gi]);
    S.D = { modo: 'mover', a: q, last: [0, 0], primero: true };
  } else { if (!ev.shiftKey) S.sel.clear(); S.D = { modo: 'caja', a: q, b: q }; }
  dibujarSVG(); barra(); S.cb.panel && S.cb.panel();
});
/* Pone un punto de la línea o de la figura en curso (con clic, o con Enter después de escribir el largo) */
function ponerPunto(r) {
  if (S.tool === 'linea') {
    if (!S.temp) S.temp = [r]; else if (!(r[0] === S.temp[S.temp.length - 1][0] && r[1] === S.temp[S.temp.length - 1][1])) S.temp.push(r);
    temporal(); return;
  }
  if (S.tool === 'fig') {
    if (['circ', 'rect'].includes(S.fig) && !S.temp) { S.temp = [r]; temporal(); return; }
    const n = figuraDe(S.temp ? S.temp[0] : r, r); S.temp = null; if (!n) { temporal(); return; }
    const L = asegurarLibre(); antes(); L.elems.push(n); S.sel = new Set([L.elems.length - 1]); listo(false); barra();
  }
}
document.addEventListener('pointermove', ev => {
  if (!activo()) return;
  S.sp = [ev.clientX, ev.clientY];
  const enSvg = ev.target.closest?.('.uni-papel svg');
  if (!enSvg && !S.D) { if (S.mouse) { S.mouse = null; temporal(); } return; }
  const q = ptSVG(ev); if (!q) return; S.mouse = q;
  const D = S.D;
  if (D && D.modo === 'mover') {
    const d = [red(q[0] - D.a[0]), red(q[1] - D.a[1])], dx = d[0] - D.last[0], dy = d[1] - D.last[1];
    if (dx || dy) { if (D.primero) { antes(); D.primero = false; } const L = libre(); S.sel.forEach(i => mover(L.elems[i], dx, dy)); D.last = d; dibujarSVG(); }
    return;
  }
  if (D && D.modo === 'tir') { moverTirador(D, ptSVG(ev, S.el.querySelector('#uniTir'))); return; }
  if (D && D.modo === 'caja') D.b = q;
  temporal();
});
document.addEventListener('pointerup', ev => {
  const D = S.D; if (!D || !activo()) return; S.D = null;
  if (D.modo === 'mover' || D.modo === 'tir') { if (!D.primero) listo(false); barra(); S.cb.panel && S.cb.panel(); return; }
  if (D.modo === 'caja') {
    const x0 = Math.min(D.a[0], D.b[0]), x1 = Math.max(D.a[0], D.b[0]), y0 = Math.min(D.a[1], D.b[1]), y1 = Math.max(D.a[1], D.b[1]), cruce = D.b[0] < D.a[0];
    if (x1 - x0 > .8 || y1 - y0 > .8) S.el.querySelectorAll('.uni-papel [data-i]').forEach(g => {
      const b = g.getBBox(), dentro = b.x >= x0 && b.y >= y0 && b.x + b.width <= x1 && b.y + b.height <= y1, toca = b.x <= x1 && b.x + b.width >= x0 && b.y <= y1 && b.y + b.height >= y0;
      if (cruce ? toca : dentro) S.sel.add(+g.dataset.i);
    });
    dibujarSVG(); barra(); S.cb.panel && S.cb.panel();
  }
});
document.addEventListener('dblclick', ev => {
  if (!activo()) return;
  if (S.tool === 'linea' && S.temp) { terminarLinea(); return; }
  if (!libre()) { const t = ev.target.closest?.('.uni-papel text[data-u]') || document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.uni-papel text[data-u]'); if (t && S.tool === 'sel') editarTexto(t); return; }
  const g = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.uni-papel [data-i]') || ev.target.closest?.('.uni-papel [data-i]'); if (!g) return;
  const i = +g.dataset.i; if (libre().elems[i]?.t === 'x') editarTextoLibre(i);
});
function terminarLinea() {
  const pts = S.temp; S.temp = null;
  if (pts && pts.length >= 2) {
    const L = asegurarLibre(), c = colAct(); antes();
    L.elems.push({ t: 'l', pts, c: c.c, w: S.w, ...(c.dash ? { dash: c.dash } : {}) }); S.sel = new Set([L.elems.length - 1]); listo(false); barra();
  } else temporal();
}
function editarTextoLibre(i, nuevo) {
  const L = libre(), e = L?.elems[i], t = S.el.querySelector(`.uni-papel [data-i="${i}"] text`); if (!e || !t) return;
  document.querySelector('.uni-edit')?.remove();
  const r = t.getBoundingClientRect(), inp = areaTexto('uni-edit', nuevo ? '' : e.s);
  const alto = r.height / renglones(e.s).length, fs = Math.max(12, alto * .95);
  Object.assign(inp.style, { left: `${r.left - 4}px`, top: `${r.top + alto / 2 - fs * .8}px`, width: `${Math.max(160, r.width + 40)}px`, fontSize: `${fs}px` });
  document.body.appendChild(inp); inp.focus(); inp.select();
  let hecho = false;
  const fin = ok => {
    if (hecho) return; hecho = true; inp.remove();
    const v = inp.value;
    if (nuevo && (!ok || !v.trim())) { L.elems.splice(i, 1); S.hist.pop(); S.sel.clear(); listo(false); barra(); return; }
    if (!ok || v === e.s) return;
    if (!nuevo) antes(); e.s = v; listo();
  };
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); fin(true); } else if (ev.key === 'Escape') { ev.preventDefault(); fin(false); } ev.stopPropagation(); });
  inp.addEventListener('blur', () => fin(true));
}
document.addEventListener('keydown', ev => {
  if (!activo() || ev.target.matches?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
  const k = ev.key.toLowerCase(), ctrl = ev.ctrlKey || ev.metaKey;
  if (dyn.tecla(ev)) { ev.preventDefault(); ev.stopPropagation(); return; }   // largo / Tab / ángulo / Enter, como en AutoCAD
  if (ctrl && k === 'z') { ev.preventDefault(); deshacer(); return; }
  if (ctrl && k === 'y') { ev.preventDefault(); rehacer(); return; }
  if (ctrl && k === 'c') { ev.preventDefault(); copiar(); return; }
  if (ctrl && k === 'x') { ev.preventDefault(); copiar(); borrarSel(); return; }
  if (ctrl && k === 'v') { ev.preventDefault(); pegar(); return; }
  if (ctrl && k === 'a') { const L = libre(); if (!L) return; ev.preventDefault(); S.sel = new Set(L.elems.map((_, i) => i)); dibujarSVG(); barra(); S.cb.panel && S.cb.panel(); return; }
  if (k === 'delete' || k === 'backspace') { ev.preventDefault(); borrarSel(); return; }
  if (k === 'enter' && S.temp) { ev.preventDefault(); terminarLinea(); return; }
  if (k === 'escape') { ev.preventDefault(); if (S.temp) { S.temp = null; temporal(); } else if (S.tool !== 'sel') { S.tool = 'sel'; barra(); dibujarSVG(); } else if (S.sel.size) { S.sel.clear(); dibujarSVG(); barra(); S.cb.panel && S.cb.panel(); } S.menu = null; return; }
  const fl = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (fl && S.sel.size && libre()) { ev.preventDefault(); const p = ev.shiftKey ? 5 : .5; antes(); S.sel.forEach(i => mover(libre().elems[i], fl[0] * p, fl[1] * p)); listo(false); }
});
function ajustar() {
  const sc = S.el?.querySelector('.uni-scroll'), pap = S.el?.querySelector('.uni-papel'); if (!sc || !pap) return;
  const VB = vbAct(), fit = Math.max(.5, Math.min((sc.clientWidth - 48) / VB[0], (sc.clientHeight - 48) / VB[1]));
  S.z = S.zoom || fit;
  pap.style.width = `${VB[0] * S.z}px`; pap.style.height = `${VB[1] * S.z}px`;
  const b = S.el.querySelector('#uniZ'); if (b) b.textContent = S.zoom ? `${Math.round(S.zoom / fit * 100)} %` : 'Ajustar';
  tiradores();
}
window.addEventListener('resize', () => { if (activo() && !S.zoom) ajustar(); });

/* ---------- Configuración del sistema: 4 chips (js/tramos.js) ----------
   TFV separado cambia la base por su par con / sin TFV (o, si no tiene, lo fuerza en p.uni.topo.tfv);
   SmartGuard y Batería son los mismos «Agregar» de abajo; Cargador EV agrega el circuito (TEV aparte, abajo).
   Lo que ya trae la base queda marcado y no se puede quitar desde aquí. */
function chipsTopo(p, B) {
  const T = topologia(p);
  const chip = (k, n, on, fija) => `<button class="chip" data-act="uni-topo" data-k="${k}" aria-pressed="${!!on}" ${fija ? 'disabled title="Lo trae el unilineal base elegido"' : ''}>${n}</button>`;
  if (T.soloEV) return '<p class="mut">El unilineal base es solo de cargador: no lleva tramos fotovoltaicos.</p>';
  return `<div class="chips">${chip('tfv', 'TFV separado', T.tfv)}${chip('sg', 'SmartGuard', T.sg, B.sg)}${chip('bat', 'Batería', T.bat, B.bat)}${chip('ev', 'Cargador EV', T.ev, B.evTablero)}${chip('bc', 'Bomba de calor', T.bc)}${chip('gen', 'Generador', T.gen)}</div>
    <p class="mut">${T.tfv ? 'TG y TFV separados' : 'Un solo tablero (TGyFV)'}${T.sg ? ' · SmartGuard' : ''}${T.bat ? ' · batería' : ''}${T.ev ? (T.tev ? ' · cargador con su tablero (TEV)' : ' · cargador en el TG') : ''}${T.bc ? ' · bomba de calor' : ''}${T.gen ? ' · generador con conmutador' : ''}. Define los tramos de las tablas, de la Lámina 02 y de las canalizaciones.</p>${T.bc && p.uni?.extras?.bc == null && bombaCalor(p) === 'zonos' ? '<p class="mut">La bomba de calor se agregó porque los comentarios de ZonOS nombran una bomba. Si no corresponde, apágala aquí.</p>' : ''}`;
}
function cambiarTopo(p, k) {
  const U = uni(), T = topologia(p), B = baseUni(p);
  if (k === 'tfv') { const par = basePar(B);
    if (par && !!par.tfv !== T.tfv) { U.base = par.id; if (U.topo) delete U.topo.tfv; }
    else { U.topo = { ...(U.topo || {}), tfv: !T.tfv }; if (!!B.tfv === U.topo.tfv) delete U.topo.tfv; } }
  else if (k === 'bc') { U.extras ||= {}; const v = !T.bc; if (v === !!bombaCalor(p)) delete U.extras.bc; else U.extras.bc = v; }   // se guarda solo si contradice lo que se reconoce solo
  else { U.extras ||= {}; if (U.extras[k]) { delete U.extras[k]; if (k === 'ev') delete U.extras.tev; } else U.extras[k] = true; }
  if (U.topo && !Object.keys(U.topo).length) delete U.topo;
}
/* Arreglo de paso 1: los datos de la ficha que no coinciden con el dibujo toman el valor del dibujo (solo en p.ficha) */
function fichaConDibujo(p) {
  const F = p.ficha, R = calcular(p), DP = datosProyecto(p, R, calcStrings(p, R)); if (!F) return 0;
  F.entradas ||= {}; F.sobrescritos ||= {};
  DP.diferencias.filter(d => d.celda).forEach(d => { const v = Number(String(d.dibujo).replace(',', '.'));
    if (d.celda in F.entradas) F.entradas[d.celda] = v; else F.sobrescritos[d.celda] = { valor: v, campo: d.id, editado: new Date().toISOString(), desde: 'dibujo' }; });
  return DP.diferencias.filter(d => d.celda).length;
}

/* ---------- Panel ---------- */
export function panelUnilineal(p) {
  if (!S.p) S.p = p;
  const U = opcUni(p), L = p.lamina || {}, inv = inversorDe(p), R = calcular(p), SI = calcStrings(p, R), ca = calcCA(p);
  const sec = (t, c, abierto = true) => `<details class="pp" ${abierto ? 'open' : ''}><summary>${t}</summary><div class="pp-b">${c}</div></details>`;
  /* Con ficha, el placeholder es lo que trae la ficha (data-ficha) y el input solo guarda si se escribe algo distinto */
  const FP = fichaDelPanel(p, R, SI), CE = celdasPanel(p);
  const inp = (k, l, v, ph = '', u = '') => { const fv = FP[k]; if (CE[k]) return datoFijo({ k, l, u, ficha: fv, celda: CE[k], mano: v }); return `<label class="f"><span>${l}</span>${u ? `<span class="fi">` : ''}<input class="in" data-uni="${k}" value="${esc(v ?? '')}" placeholder="${esc(fv ?? ph)}"${fv != null ? ` data-ficha="${esc(fv)}" title="De la ficha: ${esc(fv)}"` : ''}>${u ? `<em>${u}</em></span>` : ''}</label>`; };
  const chk = (k, l, on) => `<label class="chk"><input type="checkbox" data-uni="${k}" ${on ? 'checked' : ''}> ${l}</label>`;
  const disyDef = `${inv.fase === 'Trifásico' ? '4' : '2'}x${ca.prot} A Curva C`, difDef = inv.dif || `${inv.fase === 'Trifásico' ? '4' : '2'}x63 A 300 mA Tipo A`;
  const mods = Object.entries(U.textos || {});
  const B = baseUni(p), sug = baseSugerida(p), grupos = [...new Set(BASES_UNI.map(b => b.g))];
  if (p.uni?.libre) return panelLibre(p, sec);
  const DP = datosProyecto(p, R, SI);
  /* De dónde sale cada dato (regla única, js/fuente-datos.js) y avisos cuando ficha y dibujo no cuadran */
  let h = `<div class="uni-cab"><details class="uni-fuente"><summary>De dónde salen los datos</summary><p>Medidas, strings y kWp salen del dibujo. El inversor se cambia en Campos Autocad o en Equipos. Protecciones, conductores, ductos, empalme, tableros y tierra se cambian en Campos Autocad. Un texto escrito en el diagrama gana sobre todos.</p></details>`;
  /* Arreglo de paso 1: un solo aviso plegable con el detalle (antes salía uno por dato) */
  const nD = DP.diferencias.length;
  if (nD) h += `<details class="aviso warn uni-dif"><summary>${ic('alert', 15)}<span>La ficha y el dibujo no coinciden en ${nD} ${nD === 1 ? 'dato' : 'datos'} · se usa el dibujo</span></summary><div class="uni-dif-l">${DP.diferencias.map(d => `<div class="uni-dif-i"><span>${esc(d.n)}: ficha ${esc(d.ficha)} ${esc(d.u)}, dibujo ${esc(d.dibujo)} ${esc(d.u)}</span>${d.celda ? `<button class="lnk mut" data-act="ir-ficha" data-celda="${esc(d.celda)}">${d.fila ? 'fila ' + d.fila : 'Ir a la ficha'}</button>` : ''}</div>`).join('')}</div>${p.ficha ? `<button class="btn sm" data-act="uni-ficha-dibujo">Actualizar la ficha con el dibujo</button><p class="mut">Cambia solo estos ${nD} valores en la ficha del proyecto (no el Excel original).</p>` : ''}</details>`;
  h += revisarInversor(p).map(a => `<div class="aviso warn">${ic('alert', 15)}<span>${esc(a.t)}</span></div><button class="btn sm" data-act="uni-inv-ficha" data-id="${a.id}">Usar ${esc(a.modelo)}</button>${a.mantener ? `<button class="btn sm" data-act="uni-inv-ok" data-id="${a.mantener}">Mantener ${esc(a.actual)}</button>` : ''}`).join('');
  const inc = inconsistencias(p, R, SI);
  if (inc.length) h += `<details class="aviso warn uni-dif uni-inc" open><summary>${ic('alert', 15)}<span>Datos por revisar (${inc.length})</span></summary><div class="uni-dif-l">${inc.map(x => `<div class="uni-dif-i"><span>${esc(x.t)}</span>${x.celda ? `<button class="lnk mut" data-act="ir-ficha" data-celda="${esc(x.celda)}">Ir a la ficha</button>` : x.paso ? `<button class="lnk mut" data-act="paso" data-k="${x.paso}">Ir a ${{ strings: 'Strings', equipos: 'Equipos' }[x.paso]}</button>` : ''}</div>`).join('')}</div></details>`;
  /* Avisos de caída de tensión de los tramos (js/tramos.js) */
  h += ca.avisos.map(a => `<div class="aviso warn">${ic('alert', 15)}<span>${esc(a.t)}</span></div>`).join('');
  /* Campos por completar: los que salen «----» en el unilineal; clic lleva al dato del panel (o a la ficha) */
  const faltan = faltantesUni(p, R, SI);
  h += (faltan.avisos || []).map(t => `<div class="aviso warn">${ic('alert', 15)}<span>${esc(t)}</span></div>`).join('');
  if (faltan.length) h += `<details class="uni-falta"><summary>Campos por completar (${faltan.length})</summary><div class="uni-falta-l">${faltan.map(fa => `<div class="uni-falta-i"><button class="lnk" data-act="uni-foco" data-k="${esc(fa.panel || '')}" data-celda="${esc(fa.celda || '')}">${esc(fa.n)}</button>${fa.fila ? `<button class="lnk mut" data-act="ir-ficha" data-celda="${esc(fa.celda)}" title="Abrir la ficha en este campo">ficha fila ${fa.fila}</button>` : ''}</div>`).join('')}</div></details>`;
  h += '</div>';
  h += sec('Configuración del sistema', chipsTopo(p, B), true);
  h += secHoja(sec);
  h += sec('Unilineal base', `<label class="f"><span>Base</span><select class="in" data-uni="u.base"><option value="" ${!p.uni?.base ? 'selected' : ''}>Sugerido por el inversor: ${esc(sug.n)}</option>${grupos.map(g => `<optgroup label="${esc(g)}">${BASES_UNI.filter(b => b.g === g).map(b => `<option value="${b.id}" ${p.uni?.base === b.id ? 'selected' : ''}>${esc(b.n)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <button class="btn sm" data-act="uni-bases">Ver todos los unilineales base</button>
    ${(o => o ? `<div class="aviso warn">${ic('alert', 15)}<span>Esta base no calza con el inversor del proyecto (${esc(inv.modelo)}).</span></div><button class="btn sm" data-act="paso" data-k="equipos">Cambiar el inversor en Equipos</button>` : '')(invDeBase(B, p))}`);
  const dos = unilinealEnDos(p), pa = dos ? (S.parte || 'ac') : null;
  h += sec('Láminas del unilineal', `<label class="f"><span>En cuántas láminas</span><select class="in" data-uni="u.laminas"><option value="" ${!U.laminas ? 'selected' : ''}>Automático: ${esGrande(p) ? 'dos (AC y DC), proyecto grande' : 'una, proyecto chico'}</option><option value="una" ${U.laminas === 'una' ? 'selected' : ''}>Una lámina</option><option value="dos" ${U.laminas === 'dos' ? 'selected' : ''}>Dos láminas: AC y DC</option></select></label>
    ${dos ? `<div class="row"><button class="btn sm${pa === 'ac' ? ' pri' : ''}" data-act="uni-parte" data-k="ac">Ver lámina AC</button><button class="btn sm${pa === 'dc' ? ' pri' : ''}" data-act="uni-parte" data-k="dc">Ver lámina DC</button></div>` : ''}
    <p class="mut">Grande = trifásico, algún MPPT con más de un string o más de 4 MPPT. Con dos láminas, el juego de láminas A1 trae «Unilineal AC» y «Unilineal DC».</p>`, dos);
  h += sec('Unilineal', `<p class="mut">Se arma solo con los datos del proyecto. Haz clic en cualquier texto del diagrama para escribirlo a mano. Es el mismo unilineal de las láminas A1 y del bloque «Unilineal» del informe.</p>
    <div class="kpis"><div><b>${SI.lista.length}</b><span>strings</span></div><div><b>${inv.mppt}</b><span>MPPT</span></div><div><b>${fmt(inv.kw * (p.cantInv || 1), 1)}</b><span>kW nom.</span></div></div>`);
  h += sec('Inversor', `<dl class="dl"><dt>Modelo</dt><dd>${esc(inv.modelo)}</dd><dt>Cantidad</dt><dd>${p.cantInv || 1}</dd><dt>Potencia</dt><dd>${fmt(inv.kw * (p.cantInv || 1), 1)} kW</dd></dl>
    <div class="row wrap"><button class="btn sm" data-act="paso" data-k="equipos">Cambiar en Equipos</button></div>`);
  h += sec('Protecciones y tablero', `${CE.gral ? datoFijo({ k: 'gral', l: 'Interruptor general', ficha: FP.gral, celda: CE.gral }) : ''}${inp('L.disyuntor', 'Interruptor FV', L.disyuntor, disyDef)}<div class="row">${inp('L.marcaDisy', 'Marca del interruptor FV', L.marcaDisy, 'Schneider…')}${inp('L.kA', 'Poder de corte', L.kA, '6', 'kA')}</div>
    ${inp('L.diferencial', 'Diferencial', L.diferencial, difDef)}${inp('L.marcaDif', 'Marca del diferencial', L.marcaDif, 'CHINT…')}${inp('L.dimTablero', 'Medidas del tablero general', L.dimTablero, '400 x 300 x 200 mm')}${inp('L.dimTFV', 'Medidas del tablero fotovoltaico', L.dimTFV, '400 x 300 x 200 mm')}
    <div class="row">${inp('L.matTG', 'Material TG', L.matTG, 'Metálico')}${inp('L.ipTG', 'Grado IP TG', L.ipTG, 'IP65')}</div>
    <div class="row">${inp('L.matTFV', 'Material TFV', L.matTFV, 'Metálico')}${inp('L.ipTFV', 'Grado IP TFV', L.ipTFV, 'IP65')}</div>
    ${inp('L.barra', 'Barra repartidora (texto completo)', L.barra, 'Barra repartidora de cobre bipolar 7 puntos 125A (F+N)')}
    <p class="mut">Lo que quede vacío (aquí y en la ficha) sale «----» en el unilineal.</p>`);
  h += sec('Empalme', `${inp('L.empalme', 'Tipo de empalme', L.empalme, 'S-9-40')}<div class="row">${inp('L.tarifa', 'Tarifa', L.tarifa, 'BT1')}${inp('L.nCliente', 'N° de cliente', L.nCliente, '')}</div>
    <div class="row">${inp('L.empPot', 'Potencia', L.empPot, '8', 'kW')}${inp('L.empV', 'Tensión', L.empV, '220', 'V')}${inp('L.empProt', 'Protección', L.empProt, '40', 'A')}</div>
    <div class="row">${inp('L.marcaEmp', 'Marca protección', L.marcaEmp, '')}${inp('L.kAEmp', 'Poder de corte', L.kAEmp, '10', 'kA')}</div>${inp('p.distrib', 'Distribuidora (bajo el medidor)', p.distrib, 'ENEL, CGE…')}`, false);
  h += sec('Tierra de servicio y protección', `${inp('L.tierraTipo', 'Tipo', L.tierraTipo, 'Barra Cooper')}${inp('L.tierraCond', 'Conductor', L.tierraCond, 'Evaflex 2x6mm² (N+T)')}<div class="row">${inp('L.tierraL', 'Largo', L.tierraL, '', 'm')}${inp('L.tierraR', 'Resistencia', L.tierraR, '18,3', 'Ω')}</div>
    ${inp('L.tierraMet', 'Método de medición', L.tierraMet, 'Método de pinza ETCR 2000A+')}
    <div class="sub">Tierra de los strings (T.P.)</div><div class="row">${inp('L.tierraStrCond', 'Conductor', L.tierraStrCond, 'Evaflex 1x6 mm²')}${inp('L.tierraRstr', 'Resistencia', L.tierraRstr, '', 'Ω')}</div>`, false);
  h += sec('Conductores y ductos', `${conductoresPanel(p, R, SI).map(t => `<div class="f dato-fijo"><span>${esc(t.n)}</span><div class="df-v"><b>${esc(t.cond)}</b>${p.ficha && t.celda ? `<button type="button" class="lnk" data-act="ir-ficha" data-celda="${esc(t.celda)}" title="Se cambia en Campos Autocad">Cambiar</button>` : ''}</div>${t.ductos.length ? `<div class="df-m">${t.ductos.map(esc).join(' · ')}</div>` : ''}</div>`).join('')}`, false);
  h += sec('Largos de los tramos', `${ca.tramos.map(t => inp('L.largo_' + t.id, 'Largo ' + t.nombre, L['largo_' + t.id], `${fmt(t.auto, 0)} según el dibujo`, 'm')).join('')}
    <dl class="dl"><dt>Caída inversor → empalme</dt><dd>${fmt(ca.totalP, 2)} %</dd>${ca.T.ev ? `<dt>Caída hasta el cargador</dt><dd>${fmt(ca.ramaP, 2)} %</dd>` : ''}</dl>
    <p class="mut">Vacío = el largo de las canalizaciones dibujadas con ese tramo; sin ruta, el de la ficha.</p>`, false);
  h += sec('Strings', SI.lista.length ? `<div class="uni-str">${SI.lista.map(x => `<div class="uni-str-f"><b>${esc(x.nombre)}</b><span>${x.n} mód.</span>
      <span class="mut">MPPT ${x.st.mppt} · ${fmt(x.largo, 0)} m · ${fmt(x.seccion, x.seccion % 1 ? 2 : 0)} mm²</span></div>`).join('')}</div><button class="btn sm" data-act="paso" data-k="strings">Cambiar en Strings</button>` : '<p class="mut">Sin strings: se arman en el paso Strings.</p>', false);
  h += sec('Qué se muestra', `${chk('u.consumo', 'Circuito de consumo', U.consumo !== false)}${chk('u.tierra', 'Tierra de servicio', U.tierra !== false)}${chk('u.dcSwitch', 'DC switch del inversor', U.dcSwitch !== false)}
    <div class="sub">Agregar</div>
    ${chk('x.bat', 'Batería', U.extras.bat)}${U.extras.bat || B.bat ? `<div class="row">${inp('x.batModulo', 'Módulo DC/DC', U.extras.batModulo, 'Huawei LUNA2000-10KW-C1')}${inp('x.batModelo', 'Baterías', U.extras.batModelo, 'Huawei LUNA2000-7-S1')}</div><div class="row">${inp('x.batQuim', 'Tecnología', U.extras.batQuim, 'Litio-ferrofosfato LiFePO4')}${inp('x.batCap', 'Energía total', U.extras.batCap, '6,9', 'kWh')}</div><div class="row">${inp('x.batPmax', 'Potencia máx.', U.extras.batPmax, '3,5', 'kW')}${inp('x.batPeak', 'Potencia peak', U.extras.batPeak, '5,1', 'kW / s')}</div><div class="row">${inp('x.batV', 'Tensión de operación', U.extras.batV, '350 – 560', 'V')}</div>` : ''}
    ${chk('x.sg', 'SmartGuard (respaldo)', U.extras.sg)}${U.extras.sg || B.sg ? inp('x.sgModelo', 'Modelo del SmartGuard', U.extras.sgModelo, '') : ''}
    ${chk('x.ev', 'Circuito del cargador EV', U.extras.ev)}${U.extras.ev ? chk('x.tev', 'Con tablero de electromovilidad propio (TEV)', U.extras.tev) : ''}${U.extras.ev ? `<div class="row">${inp('x.evProt', 'Protección', U.extras.evProt, '2x32 A Curva C')}${inp('x.evDif', 'Diferencial', U.extras.evDif, '2x40 A 30 mA Tipo A-SI')}</div><div class="row">${inp('x.evMarca', 'Marca y modelo del cargador', U.extras.evMarca, '')}${inp('x.evKw', 'Potencia', U.extras.evKw, '7,4', 'kW')}</div><div class="row">${inp('x.evI', 'Corriente máx.', U.extras.evI, '32', 'A')}</div>` : ''}
    ${topologia(p).bc ? `<div class="sub">Bomba de calor</div>${inp('x.bcProt', 'Protección', U.extras.bcProt, '2x16 A Curva C')}<div class="row">${inp('x.bcMarca', 'Marca', U.extras.bcMarca, 'CHINT…')}${inp('x.bcKA', 'Poder de corte', U.extras.bcKA, '6', 'kA')}</div>` : ''}
    ${topologia(p).gen ? `<div class="sub">Generador</div>${inp('x.genProt', 'Protección (vacío = sin interruptor)', U.extras.genProt, 'ej. 2x25 A Curva C')}<div class="row">${inp('x.genMarca', 'Marca', U.extras.genMarca, 'Schneider…')}${inp('x.genKA', 'Poder de corte', U.extras.genKA, '6', 'kA')}</div>` : ''}`);
  h += sec(`Textos cambiados a mano${mods.length ? ` (${mods.length})` : ''}`, mods.length ? `<div class="uni-mods">${mods.map(([k, v]) => `<div class="row uni-mod"><span title="${esc(k)}">${esc(v.trim() ? v : '(oculto)')}</span><button class="btn sm" data-act="uni-reset" data-k="${esc(k)}" title="Volver al texto calculado">↺</button></div>`).join('')}</div>
    <button class="btn sm" data-act="uni-reset-all">Volver todos al texto calculado</button>` : '<p class="mut">Ninguno. Haz clic en un texto del diagrama para escribirlo (los cambiados se ven en azul aquí, no en el PDF). Déjalo vacío para volver al calculado; escribe un espacio para ocultarlo.</p>', mods.length > 0);
  return h;
}

/* ---------- Acciones y cambios ---------- */
export function accionUnilineal(a, b) {
  if (!a.startsWith('uni-')) return false;
  const cerrarMenu = () => { S.menu = null; };
  if (a === 'uni-tool') { S.tool = b.dataset.k; S.temp = null; cerrarMenu(); barra(); dibujarSVG(); }
  if (a === 'uni-color') { S.color = b.dataset.k; S.cLibre = null; const conSel = libre() && [...S.sel].some(i => TRAZO.has(libre().elems[i]?.t));
    if (!conSel && S.tool !== 'fig') S.tool = 'linea'; barra(); dibujarSVG();
    if (conSel) { const L = libre(), c = colAct(); antes(); S.sel.forEach(i => { const e = L.elems[i]; if (!TRAZO.has(e?.t)) return; e.c = c.c; if (e.t === 'l') { if (c.dash) e.dash = c.dash; else delete e.dash; } }); listo(); barra(); } }   // con partes elegidas: les cambia el color
  if (a === 'uni-fig') { S.fig = b.dataset.k; S.tool = 'fig'; S.temp = null; cerrarMenu(); barra(); dibujarSVG(); }
  if (a === 'uni-blanco') {
    if (!confirm(libre() ? '¿Borrar todo el dibujo y empezar el unilineal en una hoja en blanco? (se puede deshacer con Ctrl+Z)' : '¿Empezar el unilineal desde cero, en una hoja en blanco? (con «Volver a la base» se arma de nuevo con los datos; también se puede deshacer con Ctrl+Z)')) return true;
    antes(); uni().libre = { elems: [], desde: 'blanco', vb: vbHoja(S.p) }; S.sel.clear(); S.tool = 'linea'; listo(); barra(); toast('Hoja en blanco: dibuja con Línea, Figuras, Símbolo, Texto y Bloques');
  }
  if (a === 'uni-menu') { S.menu = S.menu === b.dataset.k ? null : b.dataset.k; barra(); }
  if (a === 'uni-sim') { S.sim = b.dataset.k; S.tool = 'sim'; cerrarMenu(); barra(); dibujarSVG(); }
  if (a === 'uni-bloque') { S.bloque = b.dataset.k; S.tool = 'bloque'; cerrarMenu(); barra(); dibujarSVG(); }
  if (a === 'uni-bloque-del') {
    const id = b.dataset.k, x = bloquePorId(id); if (!x) return true;
    if (id.startsWith('inc-')) { S.ocultos = [...S.ocultos, id]; guardarAjuste('bloquesUniOcultos', S.ocultos); }
    else if (confirm(`¿Borrar el bloque «${x.nombre}»?`)) { S.bloques = S.bloques.filter(y => y.id !== id); guardarAjuste('bloquesUni', S.bloques); }
    barra();
  }
  if (a === 'uni-bloque-ver') { S.ocultos = []; guardarAjuste('bloquesUniOcultos', []); barra(); }
  if (a === 'uni-bloque-crear') {
    const L = libre(); if (!L || !S.sel.size) return true;
    const nombre = prompt('Nombre del bloque (queda guardado en este navegador para usarlo en otros proyectos):', 'Mi bloque'); if (!nombre) return true;
    const es = [...S.sel].sort((x, y) => x - y).map(i => L.elems[i]), cj = cajaElems(es);
    S.bloques = [...S.bloques, { id: 'bl' + Date.now().toString(36), nombre: nombre.trim(), elems: normalizar(es, cj) }];
    guardarAjuste('bloquesUni', S.bloques); cerrarMenu(); barra(); toast(`Bloque «${nombre.trim()}» guardado`);
  }
  if (a === 'uni-copiar') copiar();
  if (a === 'uni-pegar') pegar();
  if (a === 'uni-borrar') borrarSel();
  if (a === 'uni-undo') deshacer();
  if (a === 'uni-redo') rehacer();
  if (a === 'uni-orto') { S.orto = !S.orto; barra(); }
  if (a === 'uni-regenerar') { if (confirm('¿Volver a armar el unilineal desde la base con los datos del proyecto? Se pierde lo dibujado a mano (se puede deshacer con Ctrl+Z).')) { antes(); delete uni().libre; S.sel.clear(); S.tool = 'sel'; listo(); barra(); } }
  if (a === 'uni-bases') galeria();
  if (a === 'uni-parte') { S.parte = b.dataset.k; S.zoom = null; dibujarSVG(); S.cb.panel && S.cb.panel(); }
  if (a === 'uni-inv-ficha') { usarInversor(S.p, b.dataset.id); listo(); toast('Inversor cambiado en el proyecto y en la ficha; revisa los strings'); }
  if (a === 'uni-inv-ok') { S.p.invOk = b.dataset.id; listo(); }
  if (a === 'uni-z') { const k = +b.dataset.k, fit = S.zoom ? null : S.z; S.zoom = k === 0 ? null : Math.max(.3, Math.min(12, (S.zoom || fit || 1) * (k > 0 ? 1.25 : .8))); ajustar(); }
  if (a === 'uni-foco') {   // ir al dato que falta: el input del panel; si no hay, la ficha
    const x = b.dataset.k && document.querySelector(`#props [data-uni="${b.dataset.k}"]`);
    if (x) { const d = x.closest('details'); if (d) d.open = true; x.scrollIntoView({ block: 'center', behavior: 'smooth' }); x.focus({ preventScroll: true }); x.classList.add('uni-foco'); setTimeout(() => x.classList.remove('uni-foco'), 1600); }
    else if (b.dataset.celda || /^s\./.test(b.dataset.k || '')) return false;   // lo resuelve el editor: abre la ficha en ese campo
  }
  if (a === 'uni-reset') { delete uni().textos?.[b.dataset.k]; listo(); }
  if (a === 'uni-lim-auto') { antes(); delete uni().limites.d; listo(); barra(); }
  if (a === 'uni-topo') { cambiarTopo(S.p, b.dataset.k); listo(); }
  if (a === 'uni-ficha-dibujo') { const n = fichaConDibujo(S.p); listo(); toast(n ? `Ficha actualizada con el dibujo (${n} ${n === 1 ? 'dato' : 'datos'})` : 'No había datos para actualizar'); }
  if (a === 'uni-reset-all') { if (confirm('¿Volver todos los textos del unilineal al texto calculado?')) { uni().textos = {}; listo(); } }
  return true;
}
const TRAZO = new Set(['l', 'r', 'c', 'p', 'm']);   // partes con trazo (color, grosor y, las cerradas, relleno)
function listo(panel = true) { if (S.p) migrarTramos(S.p); cambio(); dibujarSVG(); if (panel) S.cb.panel && S.cb.panel(); }

document.addEventListener('change', ev => {
  const t = ev.target; if (!activo() || !t.matches?.('#props [data-uni]')) return;
  const k = t.dataset.uni, v = t.type === 'checkbox' ? t.checked : t.value, p = S.p, U = uni(), L = (p.lamina ||= {});
  const [pre, ...resto] = k.split('.'), campo = resto.join('.');
  // igual a lo que trae la ficha (o vacío) = no se guarda: sigue mandando la ficha
  if (typeof v === 'string' && t.dataset.ficha != null && v.trim() === t.dataset.ficha.trim()) { if (pre === 'L') delete L[campo]; else if (pre === 'x') delete U.extras?.[campo]; else if (pre === 'p') delete p[campo]; t.value = ''; listo(true); return; }
  if (pre === 'h') { cambiarHoja(campo, v); return; }
  if (k === 'u.limRect') { antes(); U.limites = { ...(U.limites || {}), rect: v }; if (!v) delete U.limites.rect; listo(); barra(); return; }
  if (pre === 'p') p[campo] = v;
  else if (pre === 'L') { if (campo.startsWith('largo_')) { const n = parseNum(v); if (n != null && isFinite(n)) L[campo] = n; else delete L[campo]; } else if (String(v).trim()) L[campo] = v; else delete L[campo]; }
  else if (pre === 'u' && campo === 'base') { if (v) U.base = v; else delete U.base; }
  else if (pre === 'u' && campo === 'laminas') { if (v) U.laminas = v; else delete U.laminas; S.zoom = null; }
  else if (pre === 'u') { if (v) delete U[campo]; else U[campo] = false; }
  else if (pre === 'x') { U.extras ||= {}; if (typeof v === 'boolean') { if (v) U.extras[campo] = true; else { delete U.extras[campo]; if (campo === 'ev') delete U.extras.tev; } } else if (String(v).trim()) U.extras[campo] = String(v).trim(); else delete U.extras[campo]; }
  listo(typeof v === 'boolean' || k === 'u.base' || k === 'u.laminas' || pre === 'L');
});

/* Barra: grosor, otro color y relleno. Si hay partes elegidas, también se les aplica */
document.addEventListener('change', ev => {
  const t = ev.target; if (!activo() || !t.matches?.('#uniHerr [data-uh]')) return;
  const k = t.dataset.uh, L = libre(), el = L ? [...S.sel].map(i => L.elems[i]).filter(e => TRAZO.has(e?.t)) : [];
  if (k === 'w') { let v = t.value; if (v === 'otro') { const n = parseNum(prompt('Grosor de la línea (mm de la hoja; el unilineal usa 0,13):', String(S.w).replace('.', ','))); if (!(n > 0)) { barra(); return; } v = n; } S.w = +v; if (el.length) { antes(); el.forEach(e => { if (e.t === 'l') e.w = S.w; else e.sw = S.w; }); listo(); } }
  if (k === 'c') { S.cLibre = t.value; if (el.length) { antes(); el.forEach(e => { e.c = S.cLibre; }); listo(); } else if (S.tool !== 'fig') S.tool = 'linea'; }
  if (k === 'rel') { S.relleno = t.value; if (el.length) { antes(); el.forEach(e => { if (e.t !== 'l') { if (S.relleno === 'none') delete e.fill; else e.fill = S.relleno; } }); listo(); } }
  barra(); dibujarSVG();
});

/* ---------- Clic en un texto del diagrama: escribirlo ahí mismo ---------- */
document.addEventListener('click', ev => {
  if (!activo()) return;
  if (S.tool !== 'sel' || libre()) return;
  const t = ev.target.closest?.('.uni-papel text[data-u]'); if (!t) return;
  editarTexto(t);
});
function editarTexto(t) {
  document.querySelector('.uni-edit')?.remove();
  const k = t.dataset.u, r = t.getBoundingClientRect(), original = textoDe(t), modificado = t.hasAttribute('data-mod');
  const inp = areaTexto('uni-edit', original);
  const alto = r.height / renglones(original).length, fs = Math.max(12, alto * .95);
  Object.assign(inp.style, { left: `${r.left - 4}px`, top: `${r.top + alto / 2 - fs * .8}px`, width: `${Math.max(140, r.width + 40)}px`, fontSize: `${fs}px` });
  document.body.appendChild(inp); inp.focus(); inp.select();
  let hecho = false;
  const fin = guardar => {
    if (hecho) return; hecho = true; inp.remove();
    if (!guardar) return;
    const v = inp.value, U = uni(); U.textos ||= {};
    if (v === '') { if (!modificado) return; delete U.textos[k]; toast('Texto devuelto al calculado'); }
    else if (v === original) return;
    else U.textos[k] = v;
    listo();
  };
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); fin(true); } else if (ev.key === 'Escape') { ev.preventDefault(); fin(false); } ev.stopPropagation(); });
  inp.addEventListener('blur', () => fin(true));
}

/* Ctrl + rueda: zoom del diagrama (la rueda sola desplaza) */
document.addEventListener('wheel', ev => {
  if (!activo() || !(ev.ctrlKey || ev.metaKey)) return;
  const sc = ev.target.closest?.('.uni-scroll'); if (!sc) return;
  ev.preventDefault();
  const r = sc.getBoundingClientRect(), mx = ev.clientX - r.left + sc.scrollLeft, my = ev.clientY - r.top + sc.scrollTop, z0 = S.z;
  S.zoom = Math.max(.3, Math.min(12, z0 * (ev.deltaY < 0 ? 1.15 : 1 / 1.15))); ajustar();
  const f = S.z / z0; sc.scrollLeft = mx * f - (ev.clientX - r.left); sc.scrollTop = my * f - (ev.clientY - r.top);
}, { passive: false });

/* Inversor que corresponde a una base cuando el del proyecto no calza (null si calza o no aplica) */
function invDeBase(b, p) {
  const I = inversorDe(p);
  if (b.soloEV || (b.inv ? b.inv.test(I.modelo) : (!b.fase || b.fase === I.fase))) return null;
  return INVERSORES.find(x => (b.inv ? b.inv.test(x.modelo) : true) && (!b.fase || x.fase === b.fase)) || null;
}
/* ---------- Galería de los unilineales base: todos a la vista, armados con este proyecto ---------- */
function galeria() {
  const p = S.p, R = calcular(p), SI = calcStrings(p, R), act = baseUni(p).id, sug = baseSugerida(p).id, grupos = [...new Set(BASES_UNI.map(b => b.g))];
  // cada base se muestra con un inversor que le calce (si el del proyecto no calza, con strings de muestra)
  const vista = b => {
    const otro = invDeBase(b, p), q = { ...p, inversor: otro ? otro.id : p.inversor, uni: { ...(p.uni || {}), base: b.id, textos: {}, libre: null } };
    return unilinealSVG(q, R, otro ? { ...calcStrings(q, R), lista: [] } : SI);
  };
  const tarjeta = b => `<button class="uni-gal-b${b.id === act ? ' on' : ''}" data-base="${b.id}"><div class="uni-gal-v">${vista(b)}</div><b>${esc(b.n)}</b>${b.id === sug ? '<em>Sugerido</em>' : ''}${b.id === act ? '<em class="act">En uso</em>' : ''}</button>`;
  const d = document.createElement('dialog'); d.className = 'dlg dlg-uni';
  d.innerHTML = `<form method="dialog"><h2>Unilineales base</h2><p class="mut">Los unilineales base de Ops, armados con los datos de este proyecto. Elige uno; después ajusta los datos y escribe cualquier texto con un clic.</p>
    ${grupos.map(g => `<div class="dl-sec"><h3>${esc(g)}</h3><div class="uni-gal">${BASES_UNI.filter(b => b.g === g).map(tarjeta).join('')}</div></div>`).join('')}
    <div class="row end"><button class="btn" value="cancel">Cerrar</button></div></form>`;
  document.body.appendChild(d); d.showModal();
  d.addEventListener('click', ev => {
    const t = ev.target.closest('[data-base]'); if (!t) return; ev.preventDefault();
    if (libre() && !confirm('El unilineal está editado a mano. ¿Cambiarlo por esta base? (se puede deshacer con Ctrl+Z)')) return;
    antes(); delete uni().libre; S.sel.clear();
    uni().base = t.dataset.base; d.close(); listo(); barra(); toast('Unilineal base: ' + BASES_UNI.find(b => b.id === t.dataset.base).n);
  });
  d.addEventListener('close', () => d.remove());
}

/* ---------- Panel cuando el unilineal es un dibujo editable ---------- */
function panelLibre(p, sec) {
  const L = p.uni.libre, el = [...S.sel].map(i => L.elems[i]).filter(Boolean), tipos = new Set(el.map(e => e.t));
  const N = { l: 'línea', r: 'recuadro', x: 'texto', s: 'símbolo', c: 'círculo', p: 'trazo', m: 'límites del proyecto' };
  let h = sec('Dibujo editable', `<p class="mut">${L.desde === 'blanco' ? 'El unilineal se dibuja desde cero (hoja en blanco):' : `El unilineal «${esc(BASES_UNI.find(b => b.id === L.desde)?.n || baseUni(p).n)}» está como dibujo:`} elige partes con clic o ventana, muévelas, cópialas (Ctrl+C / Ctrl+V, también entre proyectos), bórralas (Supr) o agrega líneas, textos, símbolos y bloques con la barra de arriba. Doble clic en un texto para escribirlo (Shift + Enter baja de línea).</p>
    <p class="mut">Los datos del proyecto (inversor, strings, largos) ya no cambian este dibujo solos.</p>
    ${L.inv && L.inv !== inversorDe(p).id ? `<div class="aviso warn">${ic('alert', 15)}<span>Este dibujo se hizo con otro inversor. El proyecto usa ${esc(inversorDe(p).modelo)}: «Volver a la base» lo arma de nuevo.</span></div>` : ''}
    <div class="row wrap"><button class="btn sm" data-act="uni-bases">Elegir otra base</button><button class="btn sm" data-act="uni-regenerar">Volver a la base</button></div>`);
  h += secHoja(sec);
  if (!el.length) return h + sec('Selección', '<p class="mut">Nada elegido. Clic en una parte, o arrastra una ventana: de izquierda a derecha toma lo que queda adentro; de derecha a izquierda, lo que toca.</p>');
  const v = (k, def) => { const xs = [...new Set(el.map(e => e[k]))]; return xs.length === 1 ? (xs[0] ?? def) : def; };
  let c = `<p class="mut">${el.length} parte(s): ${[...tipos].map(t => N[t]).join(', ')}.</p>`;
  if ([...tipos].some(t => TRAZO.has(t))) {
    const cc = v('c'), gw = el.filter(e => TRAZO.has(e.t)).map(e => e.t === 'l' ? e.w : e.sw), g1 = new Set(gw).size === 1 ? gw[0] : null, cerradas = el.filter(e => ['r', 'c', 'p'].includes(e.t));
    c += `<div class="row"><label class="f"><span>Color del trazo</span><select class="in" data-ued="c"><option value="">—</option>${COLORES_LINEA.map(x => `<option value="${x.c}" ${cc === x.c ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}${cc && cc !== 'none' && !COLORES_LINEA.some(x => x.c === cc) ? `<option value="${esc(cc)}" selected>${esc(cc)}</option>` : ''}</select></label>
      <label class="f" style="flex:0 0 auto"><span>Otro</span><input type="color" class="in uh-pick" data-ued="c" value="${/^#[0-9a-f]{6}$/i.test(cc || '') ? cc : '#111111'}"></label></div>
      <div class="row"><label class="f"><span>Grosor</span><input class="in" data-ued="w" list="uniGros" value="${g1 != null ? String(g1).replace('.', ',') : ''}" placeholder="0,13 = como el unilineal" inputmode="decimal"><datalist id="uniGros">${GROSORES.map(([g, n]) => `<option value="${String(g).replace('.', ',')}">${n}</option>`).join('')}</datalist></label>
      <label class="chk"><input type="checkbox" data-ued="dash" ${v('dash') ? 'checked' : ''}> Punteada</label></div>
      ${cerradas.length ? `<label class="f"><span>Relleno (interior)</span><select class="in" data-ued="fill">${(() => { const fs = [...new Set(cerradas.map(e => !e.fill || e.fill === 'none' ? 'none' : e.fill))], f1 = fs.length === 1 ? fs[0] : ''; return `${f1 ? '' : '<option value="">—</option>'}${RELLENOS_UNI.map(([k, n]) => `<option value="${k}" ${f1 === k ? 'selected' : ''}>${n}</option>`).join('')}${f1 && !RELLENOS_UNI.some(([k]) => k === f1) ? `<option value="${esc(f1)}" selected>${esc(f1)}</option>` : ''}`; })()}</select></label>` : ''}
      ${el.length === 1 && el[0].t === 'c' ? `<label class="f"><span>Radio (mm de la hoja)</span><input class="in" data-ued="r" value="${String(el[0].r).replace('.', ',')}" inputmode="decimal"></label>` : ''}`;
  }
  if (tipos.has('x')) {
    c += `${el.length === 1 ? `<label class="f"><span>Texto (Enter = otra línea)</span><textarea class="in" data-ued="s" rows="${Math.min(6, renglones(el[0].s).length + 1)}">${esc(el[0].s)}</textarea></label>` : ''}
      <div class="row"><label class="f"><span>Tamaño</span><input class="in" data-ued="size" value="${v('size', '')}" inputmode="decimal"></label>
      <label class="f"><span>Alinear</span><select class="in" data-ued="a">${[['start', 'Izquierda'], ['middle', 'Centro'], ['end', 'Derecha']].map(([k, n]) => `<option value="${k}" ${v('a') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="row wrap"><label class="chk"><input type="checkbox" data-ued="b" ${v('b') ? 'checked' : ''}> Negrita</label><label class="chk"><input type="checkbox" data-ued="it" ${v('it') !== false ? 'checked' : ''}> Cursiva</label></div>
      <label class="f"><span>Color del texto</span><select class="in" data-ued="tc">${[['#111', 'Negro'], ['#DD1111', 'Rojo'], ['#2222BB', 'Azul'], ['#CC00CC', 'Magenta'], ['#1A8F3C', 'Verde']].map(([k, n]) => `<option value="${k}" ${v('c') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  }
  c += `<div class="row wrap"><button class="btn sm" data-act="uni-copiar">${ic('copy', 14)} Copiar</button><button class="btn sm" data-act="uni-bloque-crear">${ic('save', 14)} Guardar como bloque</button><button class="btn sm del" data-act="uni-borrar">${ic('trash', 14)} Borrar</button></div>`;
  return h + sec('Selección', c);
}
document.addEventListener('change', ev => {
  const t = ev.target; if (!activo() || !t.matches?.('#props [data-ued]')) return;
  const L = libre(); if (!L || !S.sel.size) return;
  const k = t.dataset.ued, v = t.type === 'checkbox' ? t.checked : t.value; antes();
  S.sel.forEach(i => {
    const e = L.elems[i]; if (!e) return;
    if (TRAZO.has(e.t) && k === 'c' && v) e.c = v;
    if (TRAZO.has(e.t) && k === 'w') { const n = parseNum(v); if (n > 0) { if (e.t === 'l') e.w = n; else e.sw = n; } }
    if (TRAZO.has(e.t) && k === 'dash') { if (v) e.dash = e.t === 'l' ? '1.5 1' : '2 1'; else delete e.dash; }
    if (['r', 'c', 'p'].includes(e.t) && k === 'fill' && v) { if (v === 'none') delete e.fill; else e.fill = v; }
    if (e.t === 'c' && k === 'r') { const n = parseNum(v); if (n > 0) e.r = n; }
    if (e.t === 'x') {
      if (k === 's') e.s = v;
      if (k === 'size') { const n = parseNum(v); if (n > 0) e.size = n; }
      if (k === 'a') e.a = v;
      if (k === 'b') e.b = v;
      if (k === 'it') e.it = v;
      if (k === 'tc') e.c = v;
    }
  });
  listo();
});
