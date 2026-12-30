/* ==========================================================================
   Editor de un proyecto: pasos, herramientas, línea de comandos y capas.
   Pensado como un AutoCAD reducido: rueda = zoom, botón del medio o espacio
   = mover la vista, F3 refent., F7 rejilla, F8 orto, Esc cancela, Enter termina.
   ========================================================================== */
import { $, $$, esc, fmt, parseNum, uid, clone, dist, lerp, rotP, centroid, pointInPoly, distSeg, edgeAngle, anguloBordeCercano, ic, toast, descargar } from './util.js';
import { PANELES, INVERSORES, ZONAS, EQUIPOS, CANAL, DIAMETROS, DIA_DUCTO, CAPAS, ESTADOS, COLORES_STRING, COLORES_DEFINIDOS, COLORES_LIBRES, COLORES_USUARIO, cargarColoresUsuario, guardarColoresUsuario, GAP_FILA, MODELOS_EQUIPO, idModelo, modeloPorId, cargarEquiposUsuario } from './catalogo.js';
import { esReal, simboloCuadrado, nPanelesFig, inclPanelesDe, vistaEq, escala, largoReal, droneGSD, calcular, calcStrings, calcCA, repararStrings, dirBaja, panelDe, inversorDe, zonaPoly, geomTecho, geomBloque, girarV, largoM, nombreString, medidaEquipo, tamEquipoPx, altoTextoPx, perfilesDe, rielesDe, retiroDe, retiroGeneral } from './geom.js';
import { dibujar, cargarImg, imgDe, colorString, dibujarNorte, textoCota, lineaDoble, mediaPerfil, radioBurbuja, NOMBRE_FORMA, esCerrada, rectDe, esquinasMed, idEtq, medidaVisible, CON_TUBO, celdasFigura } from './render.js';
import { vistaUnilineal, panelUnilineal, accionUnilineal } from './unilineal.js';
import { CONJUNTOS_INCLUIDOS, conjuntosPara, insertarConjunto, conjuntoDeHoja } from './conjuntos.js';
import { leerAjuste, guardarAjuste } from './ajustes.js';
import { icTrazo, icRelleno, icForma, svgI } from './iconos-cinta.js';
import { paletaHTML } from './paleta.js';
import { cargarNormas, revisarNormas, contextoProyecto, checklist, textoFuente } from './normas.js';
import { paginaConfig, dialogoEquipo } from './config.js';
import { nuevoTecho, guardar } from './store.js';
import { vistaLamina, panelLamina, accionLamina, faltantesUni, usarFicha, fichaDelPanel } from './lamina.js';
import { vistaFicha, panelFicha, accionFicha, irCampoFicha } from './ficha/ficha.js';
import { TIPOS_HOJA, TIPOS_PRINCIPAL, CLAVES_HOJA, tipoPrincipal, nombrePrincipal, nuevaHoja, vistaHoja } from './hojas.js';
import { CUBIERTAS, ANCLAJE } from './notas-obra.js';
import { anguloDe, dirDe, puntoPolar, girarPunto, cambiarLado, seCruza } from './lados.js';
import { vistaInforme, panelInforme, accionInforme, repintarInforme, gruposInforme, barraInforme, botonLetras } from './informe/informe.js';
import { datosProyecto, precargarFicha, fichaCargada, revisarInversor, usarInversor, usarCantInv, seccionFicha, campoFicha } from './fuente-datos.js';
import { pisoDe } from './muro/motor.js';
import { puntosMuro, frentesMuro, pasarAMuro, resumenPaso, tieneMuro, tubosMuro } from './muro/puente.js';
import { crearVistaMuro, esHojaMuro, fotoNuevaMuro, HERR_MURO, limpiarFotos, recordarFotos, reponerFotos } from './muro/vista.js';
import { dialogoPerspectiva, fuentes } from './persp-dialogo.js';
import { panelesPersp } from './perspectiva.js';
import { TIPOS_DUCTO, COL_MEDIDA, largoTrazo, largoMedida, totalMedidas, traerMedidas, tubosHoja } from './medidas.js';
import { topologia, tramosDe, nombreTramo, migrarTramos, rolEquipo, tramoEntre } from './tramos.js';

export const PASOS = [
  ['ficha', 'Ficha', 'folder'], ['escala', 'Escala', 'ruler'], ['techos', 'Techos', 'roof'], ['elementos', 'Elementos', 'block'], ['paneles', 'Paneles', 'grid'],
  ['strings', 'Strings', 'string'], ['equipos', 'Equipos y canalización', 'plug'], ['etiquetas', 'Cotas, etiquetas y textos', 'text'], ['unilineal', 'Unilineal', 'sheet'], ['informe', 'Informe y planos', 'print']
];
const HERR_DEF = { ficha: 'sel', escala: 'ref', techos: 'roof', elementos: 'zona', paneles: 'sel', strings: 'str', equipos: 'sel', etiquetas: 'sel', unilineal: 'sel', lamina: 'sel', informe: 'sel' };

let E = null;          // estado del editor

/* ---------- Hojas de diseño: una por imagen ----------
   La hoja principal (techo, foto de dron) son los datos de siempre del proyecto.
   Las demás (canalización, zona de equipos, cargador…) viven en p.hojas, cada una con
   su foto, escala y dibujos. El editor trabaja con E.p = "la hoja activa vista como
   proyecto": las herramientas no cambian; lo que es de la hoja va a la hoja. */
const ICONO_HOJA = { principal: 'drone', canalizacion: 'pline', equipos: 'inverter', cargador: 'plug', empalme: 'block', perspectiva: 'grid', otra: 'crop' };
const hojaActiva = () => E.hojaId ? (E.proyecto.hojas || []).find(h => h.id === E.hojaId) : null;
const hojaCorta = () => !!E.hojaId || tipoPrincipal(E.proyecto) !== 'techo';      // sin techos ni paneles: foto, dibujo e informe
/* El menú es el mismo en todas las hojas; Techos y Strings solo en la hoja del dron (Paneles funciona distinto en cada una) */
const pasosVisibles = () => hojaCorta() ? PASOS.filter(([k]) => !['techos', 'strings'].includes(k)) : PASOS;
const nombrePaso = (k, n) => n;
let alSalir = null;
/* ---------- Muro de equipos (js/muro/): reemplaza a los equipos y rutas en las hojas «Zona de equipos» ---------- */
let MV = null;
const hojaMuro = () => !!E && esHojaMuro(E.p, E.hojaId ? hojaActiva()?.tipo : tipoPrincipal(E.proyecto));
const enMuro = () => hojaMuro() && E.step === 'equipos';
/* Hoja de muro: el paso Escala parte con la herramienta que falta; el de Equipos no toca la escala */
/* Paso Escala de una hoja de muro: 4 esquinas o una línea */
const escMuro = () => hojaMuro() && E.step === 'escala';
const modoEscMuro = () => E.p.muro?.modoEsc || (escala(E.p) ? 'linea' : 'esquinas');
const herrMuro = () => { if (escMuro()) E.tool = !E.p.img ? 'sel' : modoEscMuro() === 'linea' ? (escala(E.p) ? 'sel' : 'ref') : E.p.muro?.cal ? 'sel' : 'mcal'; };

export function abrirEditor(p, volver) {
  alSalir = volver;
  migrarTramos(p);   // proyectos de antes: 'inv-tg' / 'tg-emp' pasan al tramo de su configuración (js/tramos.js)
  const hojaId = p._hoja && (p.hojas || []).some(h => h.id === p._hoja) ? p._hoja : null;
  E = { proyecto: p, hojaId, p: vistaHoja(p, hojaId), step: (p._paso === 'lamina' ? 'informe' : p._paso) || (p.ref ? (p.roofs.some(r => r.closed) ? 'paneles' : 'techos') : 'escala'), tool: null, sel: null, V: null, temp: null, D: null,
    orto: false, refent: true, rejilla: false, capas: new Set(CAPAS.map(c => c.id)), medTipo: 'emt', medDia: DIA_DUCTO, bloqueadas: new Set(), hist: [], fut: [], cmdLog: [],
    zonaK: 'obs', zonaForma: 'rect', figK: 'linea', figCol: '#FFFFFF', figDash: false, figGr: 1, figRel: '', figForma: 'grid', figFC: { f: 2, c: 5 }, eqK: 'inv', rutaK: 'cc', blk: { f: 2, c: 4 }, strAct: p.strings[0]?.id || null, selPanels: new Set(), mouse: null, snap: null,
    fotoAlpha: .85, guardado: true, R: null, SI: null, abiertas: new Map() };
  E.tool = HERR_DEF[E.step];
  limpiarFotos(p);
  MV = crearVistaMuro({ normas: cajaNormas, conjuntos: () => E.conjuntos || [], E: () => E, antes, despues, render, panel, pista, dibujarTodo, centro: () => { const [W, H] = tam(); return aFoto(W / 2, H / 2); } });
  herrMuro();
  cargarNormas().then(n => { if (E) { E.normas = n; refrescarRiel(); if (E.step === 'equipos') { panel(); dibujarTodo(); } } });
  // la ficha (Campos Autocad) se carga una vez: al llegar, el unilineal, la barra y los avisos se vuelven a armar con sus datos
  if (!fichaCargada()) precargarFicha().then(d => { if (E && d) { E.DP = null; render(); } });
  cargarColoresUsuario().then(x => { if (E && x.length) render(); });
  cargarEquiposUsuario().then(() => { if (E && E.step === 'equipos') { panel(); dibujarTodo(); } });
  leerAjuste('conjuntosEquipos').then(x => { if (E) { E.conjuntos = x || []; if (E.step === 'equipos') panel(); } });
  render();
  cargarImg(E.p.img).then(() => { ajustarVista(); dibujarTodo(); });
  window.addEventListener('keydown', teclas);
  window.addEventListener('resize', onResize);
}
export function cerrarEditor() { window.removeEventListener('keydown', teclas); window.removeEventListener('resize', onResize); E = null; }
const esPagina = () => E && (E.step === 'lamina' || E.step === 'ficha' || E.step === 'informe' || E.step === 'unilineal');   // pasos sin canvas
const conTools = () => E && (!esPagina() || E.step === 'informe');   // la barra izquierda: los pasos con canvas y el informe (herramientas de inserción)
const onResize = () => { if (E && !esPagina()) { dibujarTodo(); } };
/* Ancho del panel derecho: se arrastra su borde izquierdo (queda guardado en este navegador; doble clic vuelve al normal) */
const PW_MIN = 260, PW_MAX = 820;
function anchoPanel() {
  const body = $('.ed-body'), tira = $('#propsTira'); if (!body || !tira) return;
  let pw = 0; try { pw = +localStorage.getItem('nk-props-w') || 0; } catch (e) { /* sin almacenamiento */ }
  if (pw) body.style.setProperty('--pw', Math.min(PW_MAX, Math.max(PW_MIN, pw)) + 'px');
  tira.addEventListener('pointerdown', ev => {
    ev.preventDefault(); tira.setPointerCapture(ev.pointerId); tira.classList.add('on'); let w = 0, raf = 0;
    const mover = e2 => { const r = body.getBoundingClientRect(); w = Math.round(Math.min(PW_MAX, r.width * .6, Math.max(PW_MIN, r.right - e2.clientX))); body.style.setProperty('--pw', w + 'px');
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; onResize(); }); };
    const soltar = () => { tira.classList.remove('on'); tira.removeEventListener('pointermove', mover); tira.removeEventListener('pointerup', soltar); tira.removeEventListener('pointercancel', soltar);
      if (w) { try { localStorage.setItem('nk-props-w', String(w)); } catch (e) { /* sin almacenamiento */ } } onResize(); };
    tira.addEventListener('pointermove', mover); tira.addEventListener('pointerup', soltar); tira.addEventListener('pointercancel', soltar);
  });
  tira.addEventListener('dblclick', () => { body.style.removeProperty('--pw'); try { localStorage.removeItem('nk-props-w'); } catch (e) { /* sin almacenamiento */ } onResize(); });
}

/* ---------- Cambios, deshacer y guardado automático ---------- */
const snap = () => JSON.stringify(E.proyecto, (k, v) => k === 'img' ? undefined : v);
function antes() { E.hist.push(snap()); if (E.hist.length > 80) E.hist.shift(); E.fut = []; }
function despues(redibujarPanel = true) { E.guardado = false; recalcular(); if (redibujarPanel) panel(); refrescarRiel(); dibujarTodo(); estadoGuardado(); programarGuardado(); }
function restaurarDatos(json) {
  const P = E.proyecto, imgs = { _: P.img }; recordarFotos(P); (P.hojas || []).forEach(h => { imgs[h.id] = h.img; });
  Object.keys(P).forEach(k => delete P[k]); Object.assign(P, JSON.parse(json), { img: imgs._ });
  (P.hojas || []).forEach(h => { if (h.id in imgs) h.img = imgs[h.id]; });
  reponerFotos(P);
  if (E.hojaId && !(P.hojas || []).some(h => h.id === E.hojaId)) E.hojaId = null;
  E.p = vistaHoja(P, E.hojaId); E.sel = null; E.selPanels.clear(); MV?.limpiar(); }
function restaurar(json) {
  restaurarDatos(json);
  if (conDeshacerPagina()) { E.ultimo = snap(); E.guardado = false; recalcular(); estadoGuardado(); programarGuardado(); if (E.step === 'informe') { repintarInforme(); panel(); } else render(); return; }
  despues(); render(); }
/* Informe y láminas: cada cambio guarda el estado anterior para Ctrl+Z. Los cambios seguidos (arrastrar,
   escribir) se juntan en un solo paso, como en AutoCAD. */
const conDeshacerPagina = () => E && (E.step === 'informe' || E.step === 'lamina');
function cambioPagina() {
  const ahora = Date.now();
  if (E.ultimo && ahora - (E.tUlt || 0) > 700) { E.hist.push(E.ultimo); if (E.hist.length > 80) E.hist.shift(); E.fut = []; }
  E.ultimo = snap(); E.tUlt = ahora;
  E.guardado = false; estadoGuardado(); programarGuardado();
}
function deshacer() { if (!E.hist.length) return toast('Nada que deshacer'); E.fut.push(snap()); restaurar(E.hist.pop()); log('DESHACER'); }
function rehacer() { if (!E.fut.length) return toast('Nada que rehacer'); E.hist.push(snap()); restaurar(E.fut.pop()); log('REHACER'); }
let tGuardar = null;
function programarGuardado() { clearTimeout(tGuardar); tGuardar = setTimeout(guardarYa, 1200); }
async function guardarYa() {
  clearTimeout(tGuardar); if (!E) return;
  try { E.proyecto._paso = E.step; E.proyecto._hoja = E.hojaId; await guardar(E.proyecto); E.guardado = true; } catch (e) { toast('No se pudo guardar en este navegador: ' + e.message); }
  estadoGuardado();
}
function estadoGuardado() { const el = $('#guardEstado'); if (el) { el.textContent = E.guardado ? 'Guardado' : 'Guardando…'; el.classList.toggle('pend', !E.guardado); } }
/* Totales del proyecto con la misma regla que el unilineal y el informe (js/fuente-datos.js); se recalculan con recalcular() */
function totales() { if (!E.DP) { const RP = E.RP || E.R || calcular(E.proyecto); E.DP = datosProyecto(E.proyecto, RP, !E.hojaId && E.SI && RP === E.R ? E.SI : calcStrings(E.proyecto, RP)); } return E.DP; }
function recalcular() { const base = esPagina() ? E.proyecto : E.p; E.R = calcular(base); repararStrings(base, E.R); /* strings que apuntaban a paneles corridos al cambiar el techo */ E.SI = calcStrings(base, E.R); E.RP = E.hojaId ? calcular(E.proyecto) : E.R; E.DP = null; }   // RP: totales del proyecto (hoja principal)

/* ---------- Estructura de la pantalla ---------- */
function render() {
  recalcular();
  const p = E.p, R = E.RP || E.R;
  document.body.className = 'modo-editor';
  $('#app').innerHTML = `
  <header class="ed-top">
    <button class="tb-btn" data-act="salir" title="Volver a proyectos">${ic('back')}</button>
    <img src="assets/nikola-logo-blanco.svg" alt="NIKOLA" class="ed-logo">
    <div class="ed-title"><b>${esc(p.codigo || 'Sin código')}</b><span>${esc(p.cliente || 'Proyecto sin nombre')}</span></div>
    <select class="tb-sel" data-campo="estado" aria-label="Estado">${Object.entries(ESTADOS).map(([k, n]) => `<option value="${k}" ${p.estado === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <div class="tb-sp"></div>
    <div class="ed-kpi"><span><b id="kN">${R.n}</b> paneles</span><span><b id="kK">${fmt(totales().kwp, 2)}</b> kWp</span><span><b id="kS">${totales().nStr}</b> strings</span></div>
    <button class="tb-btn" data-act="undo" title="Deshacer (Ctrl+Z)">${ic('undo')}</button>
    <button class="tb-btn" data-act="redo" title="Rehacer (Ctrl+Y)">${ic('redo')}</button>
    <span id="guardEstado" class="guard">Guardado</span>
    <button class="tb-btn" data-act="exportar" title="Exportar proyecto (.json)">${ic('download')}</button>
  </header>
  <div class="ribbon-wrap">${riel()}${barraPaso()}</div>
  <div class="ed-body ${conTools() ? '' : 'es-lamina'}">
    ${conTools() ? `<aside class="tools" id="tools" aria-label="Herramientas">${herramientas()}</aside>` : ''}
    <main class="model" id="model">
      ${E.step === 'lamina' ? `<div id="laminaWrap" class="lamina-wrap"></div>` : E.step === 'ficha' ? `<div id="fichaWrap" class="ficha-wrap"></div>` : E.step === 'informe' ? `<div id="informeWrap" class="informe-wrap"></div>` : E.step === 'unilineal' ? `<div id="uniWrap" class="informe-wrap"></div>` : `<canvas id="cv" tabindex="0" aria-label="Espacio modelo"></canvas>
      <div class="ucs">${ic('move', 14)}<span>X</span></div>
      <div class="vctl"><button data-act="zin" title="Acercar">${ic('zoomin', 16)}</button><button data-act="zout" title="Alejar">${ic('zoomout', 16)}</button><button data-act="zext" title="Zoom extensión (Z)">${ic('ext', 16)}</button></div>
      <div class="hint" id="hint"></div>`}
    </main>
    ${esPagina() ? '' : `<aside class="pop-bl" id="popBloque" hidden></aside><div class="foto-op" id="fotoPop" role="dialog" aria-label="Opacidad de la foto" ${E.verFoto ? '' : 'hidden'}><span>Foto</span><input type="range" min="0" max="100" value="${Math.round(fotoOp() * 100)}" data-campo="_fotoAlpha" aria-label="Opacidad de la foto"><b>${Math.round(fotoOp() * 100)}%</b></div>`}
    <aside class="props" id="props"></aside>
    <div class="props-tira" id="propsTira" title="Arrastra para cambiar el ancho del panel · doble clic vuelve al ancho normal"></div>
  </div>
  ${esPagina() ? '' : barraHojas()}
  ${esPagina() ? '' : `<footer class="cmd">
    <div class="cmd-log" id="cmdLog">${E.cmdLog.slice(-3).map(l => `<div>${esc(l)}</div>`).join('')}</div>
    <label class="cmd-in"><span id="cmdPrompt">Comando:</span><input id="cmdIn" autocomplete="off" spellcheck="false" placeholder="Escribe un comando (AYUDA) · al dibujar: el largo en metros y Tab para el ángulo"></label>
  </footer>
  <div class="status">
    <span id="coords">X 0,00  Y 0,00 m</span>
    <button data-act="tog" data-k="rejilla" aria-pressed="${E.rejilla}" title="Rejilla de 1 m (F7)">REJILLA</button>
    <button data-act="tog" data-k="orto" aria-pressed="${E.orto}" title="Modo orto (F8)">ORTO</button>
    <button data-act="tog" data-k="refent" aria-pressed="${E.refent}" title="Referencia a objetos (F3)">REFENT</button>
    <span class="st-capas"><button data-act="capas-ver" aria-pressed="${!!E.verCapas}" title="Capas: mostrar u ocultar">CAPAS</button><div class="capas-pop" id="capasPop" ${E.verCapas ? '' : 'hidden'}>${capasHtml()}</div></span>
    <span class="st-pista" id="pista"></span>
    <span>${escala(p) ? `1 px = ${fmt(escala(p), 1)} mm` : 'Sin escala'}</span>

  </div>`}`;
  anchoPanel();
  panel();
  if (conDeshacerPagina()) E.ultimo = snap();   // punto de partida para Ctrl+Z en informe y láminas
  if (E.step === 'lamina') { vistaLamina($('#laminaWrap'), E.proyecto, E.R, E.SI); return; }
  if (E.step === 'informe') { vistaInforme($('#informeWrap'), E.proyecto, { cambio: cambioPagina, panel: () => panel() }); return; }
  if (E.step === 'unilineal') { vistaUnilineal($('#uniWrap'), E.proyecto, { cambio: () => { E.guardado = false; estadoGuardado(); programarGuardado(); }, panel: () => panel() }); return; }
  if (E.step === 'ficha') { vistaFicha($('#fichaWrap'), E.proyecto, { cambio: () => { recalcular(); E.guardado = false; estadoGuardado(); programarGuardado(); }, panel: () => panel() }); return; }
  if (E.verFoto) junto($('#fotoPop'), $('[data-act="foto-ver"]'));
  if (E.verCapas && E.capasLat) junto($('#capasPop'), $('[data-act="capas-lat"]'));
  const cv = $('#cv');
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up);
  cv.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('dblclick', dbl);
  cv.addEventListener('contextmenu', ev => { ev.preventDefault(); terminar(); });
  cv.addEventListener('pointerleave', () => { E.mouse = null; dibujarTodo(); });
  $('#cmdIn').addEventListener('keydown', cmdKey);
  if (!E.V) ajustarVista(); dibujarTodo(); pista();
}
/* ---------- Barras: como en AutoCAD ----------
   Arriba lo que dibuja o cambia, a la izquierda elegir y navegar, a la derecha los datos de lo elegido. Ninguna función se repite. */
/* «Otra línea» y figuras: solo colores libres (los definidos son de la canalización, la estructura y los paneles) */
/* … más los colores que agregó el usuario con su significado (COLORES_USUARIO) */
const coloresLibres = () => [...COLORES_LIBRES, ...COLORES_USUARIO.map(x => x.c)];
const NOMBRE_LIBRE = { '#FFFFFF': 'Blanco (negro al imprimir)', '#111111': 'Negro', '#B57BFF': 'Violeta', '#FF6B9A': 'Rosado', '#A0703C': 'Café', '#00E5FF': 'Cian (caja de paso)',
  '#FF3DFF': 'Magenta (inversor, caja de derivación)', '#FFE14D': 'Amarillo (tableros)', '#35D0FF': 'Celeste (medidor)', '#52C892': 'Verde (cargador EV)', '#2BB3A3': 'Turquesa (bomba de calor)',
  '#FF2B2B': 'Rojo', '#3D6BFF': 'Azul', '#FF9E3D': 'Naranjo', '#7CFF4D': 'Verde claro', '#8C8782': 'Gris' };
const nombreColor = c => NOMBRE_LIBRE[c] || COLORES_USUARIO.find(x => x.c === c)?.que || c;
/* Leyenda de colores: qué es cada color, los agregados por el usuario (con su significado) y cuáles están libres */
const leyendaColores = () => `<div class="sb-dd-t">Con significado fijo</div>${COLORES_DEFINIDOS.map(x => `<div class="sb-ley-i"><i style="background:${x.c}"></i><b>${x.n}</b><span>${esc(x.que)}</span></div>`).join('')}
    ${COLORES_USUARIO.length ? `<div class="sb-dd-t">Agregados</div>${COLORES_USUARIO.map(x => `<div class="sb-ley-i"><i style="background:${x.c}"></i><span>${esc(x.que)}</span><button class="sb-ley-x" data-act="color-quitar" data-v="${x.c}" title="Quitar este color">×</button></div>`).join('')}` : ''}
    <div class="sb-ley-n"><input type="color" id="colNuevo" value="#7CFFB2" title="Color"><input class="in" id="colNuevoQue" placeholder="Qué significa (p. ej. Bandeja portaconductores)"><button class="btn sm" data-act="color-agregar">Agregar</button></div>`;
const sbT = t => `<span class="subbar-t">${t}</span>`, sbSep = '<span class="sb-sep"></span>';
/* ---------- Barra superior (bajo el riel), una sola fila ----------
   Todo lo que dibuja o cambia: herramientas del paso, figuras, modificar y medir; después Color, Línea y Relleno; los ajustes de la
   herramienta activa y, a la derecha, las acciones del paso. La barra lateral solo elige y navega; la ayuda va en la barra de estado. */
const NOMBRE_HERR = { sel: 'Seleccionar', mover: 'Mover', pan: 'Encuadre', ref: 'Referencia', roof: 'Techo', zona: 'Zona', figpan: 'Paneles a mano', ruta: 'Línea', norte: 'Norte', str: 'Asignar paneles', equipo: 'Equipo', conjunto: 'Conjunto', piso: 'Nivel de piso', cota: 'Cota', medcan: 'Medir canalización', texto: 'Texto', guia: 'Texto con línea', mcal: 'Ajustar 4 esquinas', mtodo: 'Mover todo', mpon: 'Poner equipo', 'mcan:cab-rk': 'Cable CC', 'mcan:cab-cag': 'Cable CA', 'mcan:cab-g': 'Cable de tierra', 'mcan:dc': 'Canalización DC', 'mcan:ac': 'Canalización AC', 'mcan:int': 'Interconexión', 'mcan:bat': 'Canalización de batería', 'mcan:com': 'Comunicación', detalle: 'Detalle', medir: 'Medir', figura: 'Figura', cortar: 'Cortar', pendiente: 'Pendiente del techo' };
function herrActiva() { return todosGrupos().flatMap(g => g.vs).find(esActiva) || { n: NOMBRE_HERR[E.tool.split(':')[0] === 'mpon' ? 'mpon' : E.tool] || E.tool, ico: ic('cursor', 20) }; }
function barraPaso() {
  if (E.step === 'informe') return barraInforme();
  if (esPagina()) return '<div id="subbar" hidden></div>';
  const x = herrActiva(), op = opcionesHerr(), ac = accionesPaso(), paso = gruposPaso(), z = gs => gs.map(btnGrupo).join('');
  return `<div class="opciones op-cinta" id="subbar" role="toolbar" aria-label="Dibujar y modificar"><span class="op-hs">${z(paso)}${paso.length ? sbSep : ''}${z(grEdit())}</span>${sbSep}${propsBarra()}${op ? `${sbSep}<span class="op-ctl"><b class="op-n">${esc(x.n)}</b>${op}</span>` : ''}<span class="op-sp"></span>${ac ? `<span class="op-ctl op-ac">${ac}</span>` : ''}</div>`;
}
/* Ajustes de la herramienta activa */
function opcionesHerr() {
  const t = E.tool, { seg } = formu(), r = techoAct();
  if (t === 'roof') return E.temp ? `<button class="sb-b" data-act="cerrar-techo" title="Cerrar el techo (Enter)">Cerrar techo</button>` : '';
  if (t === 'zona') return `<span class="sb-seg">${seg('_zonaForma', E.zonaForma, [['rect', 'Rectángulo'], ['circ', 'Círculo']])}</span>`;
  if (t === 'figpan' && E.figForma === 'grid') return `<span class="sb-stp">${stepper('fig.nf', E.figFC.f)} × ${stepper('fig.nc', E.figFC.c)}</span><span class="subbar-h">filas × col.</span>`;
  if (t === 'sel' && E.step === 'paneles' && r && r.modo === 'manual') return `${sbT('Bloque nuevo')}<span class="sb-stp">${stepper('blk.f', E.blk.f)} × ${stepper('blk.c', E.blk.c)}</span><span class="subbar-h">filas × col. · clic en el techo</span>`;
  if (t === 'medcan') { const sel = (c, val, ops) => `<select class="sb-b" data-campo="${c}">${ops.map(([k, n]) => `<option value="${k}" ${String(val) === String(k) ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    return `${sel('_medTipo', E.medTipo, Object.entries(TIPOS_DUCTO))}${sel('_medDia', E.medDia, DIAMETROS.map(d => [d, `${d} mm`]))}<span class="subbar-h">Clic en cada punto · Enter termina · no se imprime</span>`; }
  if (t === 'equipo') {
    const Q = EQUIPOS[E.eqK] || {}; if (Q.soloReal || Q.soloRef) return `<span class="subbar-h">${Q.soloReal ? 'Con medida real (de frente)' : 'Símbolo de referencia'}</span>`;
    const m = E.eqModo || 'ref'; return `<span class="sb-seg"><span class="seg">${[['real', 'Medida real'], ['ref', 'Símbolo de referencia']].map(([k, n]) => `<button data-act="eq-modo" data-k="${k}" aria-pressed="${m === k}">${n}</button>`).join('')}</span></span>`;
  }
  if (t === 'conjunto') { const cj = (E.conjuntos || []).find(x => x.id === E.conjunto); return cj ? `<button class="sb-b" data-act="conj-del" data-k="${cj.id}" title="Borrar este conjunto">${ic('trash', 13)} Borrar conjunto</button>` : ''; }
  return '';
}
/* ---------- Color, Línea y Relleno ----------
   Como Propiedades en AutoCAD: cambian lo elegido (también varios a la vez) o, si no hay nada elegido o se está dibujando, lo próximo que se dibuje */
const COL_EQ = ['#FFFFFF', '#FFE14D', '#FF3DFF', '#00E5FF', '#52C892', '#FF2B2B', '#3D6BFF', '#FF8A00'];
const NOM_RELLENO = { '': 'Sin relleno', solido: 'Pintado', diag: 'Achurado diagonal', cruz: 'Achurado cruzado', horiz: 'Achurado horizontal' };
/* Qué se puede cambiar de un objeto: { lee, pon } por propiedad (col, dash, gr, rel) */
function propsDe(o) {
  const p = E.p, q = (lista, x) => (lista || []).find(y => y.id === x.id), campo = (ob, k, def) => ({ lee: () => ob[k] ?? def, pon: v => { if (v === def || v === '' || v === false) delete ob[k]; else ob[k] = v; } });
  if (o.t === 'forma') { const f = q(p.figuras, o); return f ? { col: campo(f, 'col'), dash: campo(f, 'dash', false), gr: campo(f, 'gr', 1), ...(esCerrada(f) ? { rel: campo(f, 'rel', '') } : {}) } : {}; }
  if (o.t === 'ruta') { const r = q(p.rutas, o); return r && CANAL[r.k]?.libre ? { col: campo(r, 'color', '#FFFFFF'), dash: campo(r, 'dash', false) } : {}; }
  if (o.t === 'equipo') { const e = q(p.equipos, o); return e ? { ...(e.k === 'libre' ? { col: campo(e, 'color', '#FFFFFF') } : {}), rel: campo(e, 'relleno', '') } : {}; }
  if (o.t === 'muro') { const i = p.muro?.items.find(y => y.id === o.id); return i?.k === 'lib' ? { col: campo(i, 'col', '#FFFFFF') } : {}; }
  return {};
}
const POR_DIBUJAR = { col: 'figCol', dash: 'figDash', gr: 'figGr', rel: 'figRel' };
const dibujando = () => ['figura', 'ruta'].includes(E.tool);
const elegidos = () => dibujando() ? [] : itemsDe(selActual());
function estadoProps() {
  const its = elegidos(), k0 = Object.keys(POR_DIBUJAR);
  if (!its.length) { const libre = E.tool === 'ruta' ? (CANAL[E.rutaK]?.libre ? ['col', 'dash'] : []) : E.tool === 'figura' && !['rect', 'circ', 'poly'].includes(E.figK) ? ['col', 'dash', 'gr'] : k0;
    return Object.fromEntries(k0.map(k => [k, { ok: libre.includes(k), v: E[POR_DIBUJAR[k]] }])); }
  const P = its.map(propsDe); return Object.fromEntries(k0.map(k => { const c = P.find(x => x[k]); return [k, { ok: !!c, v: c ? c[k].lee() : null }]; }));
}
function propsBarra() {
  const S = estadoProps(), its = elegidos(), eq = its.length && its.every(o => o.t === 'equipo' || o.t === 'muro'), v = S.col.v || '#FFFFFF';
  const no = its.length ? 'Lo elegido no tiene esta propiedad' : 'Lo que estás dibujando no usa esta propiedad', donde = its.length ? 'de lo elegido' : 'de lo próximo que dibujes';
  const dd = (k, n, ico, cuerpo, ok) => ok ? `<details class="sb-dd" data-prop="${k}"><summary class="op-p" title="${n} ${donde}" aria-label="${n}">${ico}<i class="op-v"></i></summary><div class="sb-dd-p ${k === 'col' ? 'sb-ley' : 'sb-dd-chico'}">${cuerpo()}</div></details>` : `<span class="op-p" aria-disabled="true" title="${n}: ${no.toLowerCase()}">${ico}<i class="op-v"></i></span>`;
  const it = (k, val, on, ico, n) => `<button class="fly-i" data-act="prop" data-k="${k}" data-v="${val}" aria-checked="${on}"><span class="fly-ic">${ico}</span><span class="fly-n">${n}</span></button>`;
  return `<span class="op-props">${dd('col', 'Color', `<i class="sb-color" style="background:${S.col.ok ? v : 'transparent'}"></i>`, () => `<span class="colores sb-cols">${(eq ? COL_EQ : coloresLibres()).map(c => `<button data-act="prop" data-k="col" data-v="${c}" aria-pressed="${v === c}" style="--c:${c}" title="${esc(nombreColor(c))}"></button>`).join('')}</span>${paletaHTML(v)}<details class="op-ley"><summary>Qué significa cada color</summary>${leyendaColores()}</details>`, S.col.ok)}${
    dd('lin', 'Línea', icTrazo(S.dash.v, S.gr.v), () => `<div class="sb-dd-t">Tipo</div>${it('dash', '', !S.dash.v, icTrazo(false, 1), 'Continua')}${it('dash', '1', !!S.dash.v, icTrazo(true, 1), 'Segmentada')}${S.gr.ok ? `<div class="sb-dd-t">Grosor</div>${[[1, 'Fino'], [2, 'Medio'], [3, 'Grueso']].map(([g, n]) => it('gr', g, (S.gr.v || 1) === g, icTrazo(false, g), n)).join('')}` : ''}`, S.dash.ok)}${
    dd('rel', 'Relleno', icRelleno(S.rel.v), () => Object.entries(NOM_RELLENO).map(([k, n]) => it('rel', k, (S.rel.v || '') === k, icRelleno(k), n)).join(''), S.rel.ok)}</span>`;
}
/* Desde la paleta el menú queda abierto, para seguir afinando el color */
document.addEventListener('paleta', ev => { if (!ev.target.closest('#subbar')) return; cambiarProp('col', ev.detail); const d = $('#subbar [data-prop="col"]'); if (d) d.open = true; });
function cambiarProp(k, v) {
  const val = k === 'dash' ? !!v : k === 'gr' ? +v : v, its = elegidos();
  if (its.length) { const P = its.map(o => propsDe(o)[k]).filter(Boolean); if (!P.length) return; antes(); P.forEach(x => x.pon(val)); despues(); return; }
  E[POR_DIBUJAR[k]] = val;
  if (E.temp && E.temp.tipo === 'poly' && dibujando()) { E.temp.col = E.figCol; E.temp.dash = E.figDash ? [10, 6] : []; }
  refrescarBarra(); dibujarTodo(); $('#cv')?.focus({ preventScroll: true });
}
/* Cómo se ve algo en esta hoja: dibujo de siempre o aspecto real */
const VER_CANAL = [['', 'Líneas'], ['tubo', 'Tubos'], ['color', 'Tubos de color']];
const segVer = (t, campo, val, ops) => `${sbT(t)}<span class="sb-seg">${formu().seg(campo, val, ops)}</span>`;
/* Acciones y ajustes del paso (no son herramientas): van a la derecha, con cualquier herramienta */
function accionesPaso() {
  const p = E.p, s = escala(p);
  switch (E.step) {
    case 'escala': { const gsd = droneGSD(p); if (escMuro()) return `<label class="sb-b">${ic('upload', 14)} ${p.img ? 'Cambiar foto' : 'Subir foto'}<input type="file" accept="image/*" data-act="foto" hidden></label>`;
      return `${!s && gsd ? `<button class="sb-b" data-act="usar-dron" title="Usa la altura de vuelo de la foto">Usar la escala del dron</button>` : ''}
        ${!s ? `<label class="sb-b sb-chk" title="Hojas de canalización, equipos o cargador que no necesitan medidas"><input type="checkbox" data-campo="_sinEscala" ${p.sinEscala ? 'checked' : ''}> Sin escala</label>` : ''}
        <label class="sb-b">${ic('upload', 14)} ${p.img ? 'Cambiar foto' : 'Subir foto'}<input type="file" accept="image/*" data-act="foto" hidden></label>`; }
    case 'techos': return '';   /* mostrar contornos: en «Cotas, etiquetas y textos» */
    case 'elementos': return !p.zonas.length ? `<label class="sb-b sb-chk"><input type="checkbox" data-campo="sinElementos" ${p.sinElementos ? 'checked' : ''}> El techo no tiene obstáculos</label>` : '';
    case 'paneles': return `${hojaCorta() && E.hojaId && p.img ? `<button class="sb-b" data-act="persp" title="Marcar los mismos 4 puntos en la foto del techo y en esta">${ic('grid', 14)} ${p.persp ? 'Ajustar perspectiva' : 'Paneles en perspectiva'}</button>${sbSep}` : ''}${segVer('Paneles', 'hoja.panelReal', p.panelReal ? '1' : '', [['', 'Dibujo'], ['1', 'Real']])}`;
    case 'strings': return `<button class="sb-b" data-act="str-new">${ic('plus', 14)} Nuevo</button><button class="sb-b" data-act="str-auto" title="Arma los strings solo">Armar automático</button>
      ${p.strings.length ? `${sbSep}<span class="op-strs">${p.strings.map((st, i) => `<button class="sb-b" data-act="str-act" data-id="${st.id}" aria-pressed="${E.strAct === st.id}" title="String ${i + 1} · ${nombreString(st)}"><i class="sb-sw" style="background:${colorString(p, st)};border-color:${colorString(p, st)}"></i>${i + 1}</button>`).join('')}</span>` : ''}`;
    case 'equipos': if (enMuro()) { const L = p.muro?.lay; return L ? segVer('Equipos', 'muro:equipos', L.dib ? 'dib' : 'real', [['dib', 'Dibujo'], ['real', 'Real']]) + sbSep + segVer('Canalización', 'muro:canal', L.lin ? 'lin' : L.col ? 'color' : 'tubo', VER_CANAL.map(([k, n]) => [k || 'lin', n])) : ''; }
      return `${segVer('Canalización', 'hoja.canalVer', p.canalVer || '', VER_CANAL)}${sbSep}<button class="sb-b" data-act="conj-guardar" ${p.equipos.length ? '' : 'disabled'} title="Guardar los equipos de esta hoja como conjunto (queda en este navegador)">${ic('save', 13)} Guardar conjunto</button>`;
    case 'etiquetas': return `${sbT('Etiquetas')}<button class="sb-b" data-act="etq-todas" data-k="ver">Mostrar todas</button><button class="sb-b" data-act="etq-todas" data-k="quitar">Quitar todas</button><button class="sb-b" data-act="etq-todas" data-k="lugar" title="Las etiquetas movidas vuelven a su lugar">A su lugar</button>
      ${sbSep}${sbT('Medidas')}<button class="sb-b" data-act="medidas-todas" data-k="1" title="Mostrar las medidas de todos los equipos con medida real">Mostrar</button><button class="sb-b" data-act="medidas-todas" data-k="0" title="Ocultar las medidas de todos los equipos">Ocultar</button>`;
  }
  return '';
}
/* Figura: colores libres, formas para la barra lateral */
/* El panel y las herramientas cambian sin volver a dibujar toda la pantalla: la barra se refresca con el panel */
document.addEventListener('pointerdown', ev => $$('#subbar .op-props details.sb-dd[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; }));   // un clic fuera cierra el menú
function refrescarBarra() { const sb = $('#subbar'); if (sb) sb.outerHTML = barraPaso(); refrescarTools(); }
/* Capas (como el administrador de capas): lista flotante sobre la barra de estado */
const capasHtml = () => `<div class="capas">${CAPAS.map(c => `<div class="capa"><button data-act="capa" data-k="${c.id}" aria-pressed="${E.capas.has(c.id)}" title="${E.capas.has(c.id) ? 'Ocultar' : 'Mostrar'}">${ic(E.capas.has(c.id) ? 'eye' : 'eyeoff', 15)}</button><i style="background:${c.c}"></i><span>${c.n}</span></div>`).join('')}</div>`;
/* ---------- Barra lateral (como Photoshop) ----------
   Solo iconos, en cuatro zonas: navegación, herramientas del paso, edición y vista. Cada botón es un grupo con una o más
   variantes; una variante es una herramienta (E.tool) más los ajustes que fija ({ rutaK: 'cc' }) o una acción (act).
   Clic usa la última variante elegida; clic sostenido (350 ms) o clic derecho abre el flyout con todas. */
const icSw = c => svgI(`<rect x="4" y="5" width="16" height="14" rx="2" stroke="${c}" fill="${c}" fill-opacity=".25" stroke-width="2"/>`);
const icLinea = (c, dash) => svgI(`<path d="M3 19L21 5" stroke="${c}" stroke-width="2.6"${dash ? ' stroke-dasharray="4 3"' : ''}/>`);
const icEq = (c, t) => svgI(`<rect x="2.5" y="5" width="19" height="14" rx="2" stroke="${c}" stroke-width="1.8"/><text x="12" y="14.6" fill="currentColor" stroke="none" font-size="${t.length > 2 ? 6.6 : 8}" font-weight="700" text-anchor="middle" font-family="Arial">${t}</text>`);
const ICO_REF = svgI('<path d="M4 17L20 7"/><path d="M2.6 14.6l2.8 4.8M18.6 4.6l2.8 4.8"/>');
const ICO_PISO = svgI('<path d="M3 19h18"/><path d="M6 19l-2 2.5M10 19l-2 2.5M14 19l-2 2.5M18 19l-2 2.5"/><path d="M12 3v11M8.5 10.5L12 14l3.5-3.5"/>');
const ICO_CONJ = svgI('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><path d="M17 14v6M14 17h6"/>');
const ICO_FOTO = svgI('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>');
const ICO_GUIA = '<svg width="20" height="20" viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="2.5" cy="11.5" r="1.6" fill="currentColor"/><path d="M2.5 11.5L8 4h9"/></svg>';
const ICO_DET = '<svg width="20" height="20" viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="3" cy="10" r="2"/><circle cx="12.5" cy="6.5" r="5"/><path d="M4.6 8.9L8 7.6"/></svg>';
const ICO_MEDCAN = svgI('<path d="M4 19V9h9V5h7" stroke-dasharray="3 2.4"/><circle cx="4" cy="19" r="1.6" fill="currentColor"/><circle cx="20" cy="5" r="1.6" fill="currentColor"/>');
const ALIAS_RUTA = { cc: 'CC', ca: 'CA', sub: 'SUB' };
/* Variante: herramienta + ajustes que fija; act = acción en vez de herramienta */
const vr = (tool, n, ico, cmd, ayuda, set) => ({ id: tool + (set ? ':' + Object.values(set).join(':') : ''), tool, n, ico, cmd, ayuda, set });
const va = (act, n, ico, cmd, ayuda) => ({ id: act, act, n, ico, cmd, ayuda });
const grNav = () => [
  { id: 'sel', tecla: 'S', vs: [vr('sel', 'Seleccionar', ic('cursor', 20), 'Esc', 'Clic para elegir · arrastra en vacío para elegir con una ventana (Shift suma)')] },
  { id: 'pan', tecla: 'H', vs: [vr('pan', 'Encuadre', ic('hand', 20), 'Espacio', 'Arrastra para mover la vista (también la rueda del mouse o la barra espaciadora)')] }];
const grEdit = () => [
  { id: 'mover', tecla: 'D', vs: [vr('mover', 'Mover', ic('move', 20), 'M', 'Mueve completo lo elegido, o lo que toques: arrástralo, o un clic para tomarlo y otro donde va · Esc cancela')] },
  { id: 'medir', tecla: 'M', vs: [vr('medir', 'Medir', ic('ruler', 20), 'DI', 'Medir distancia: clic en dos puntos (no deja nada dibujado)'), vr('medcan', 'Medir canalización', ICO_MEDCAN, 'MC', 'Línea gris para saber cuántos metros pedir: clic en cada punto, Enter termina. No se imprime')] },
  { id: 'figura', tecla: 'F', vs: Object.keys(NOMBRE_FORMA).map(k => vr('figura', NOMBRE_FORMA[k], icForma(k), '', 'Figura libre de dibujo, en cualquier paso', { figK: k })) },
  { id: 'cortar', tecla: 'X', vs: [vr('cortar', 'Cortar', ic('cut', 20), 'CORTA', 'Clic en un tramo de una línea quita solo ese tramo · Shift+clic la parte en dos en ese punto')] },
  { id: 'borrar', vs: [va('borrar', 'Borrar', ic('trash', 20), 'Supr', 'Borra lo elegido')] }];
/* Avisos de norma (no revisados) de la hoja activa: van como punto rojo en Equipo y Ruta */
const normasHoja = () => E.normas ? revisarNormas(E.p, E.normas, contextoProyecto(E.proyecto)).filter(a => !a.revisada) : [];
function gruposPaso() {
  const p = E.p, norte = vr('norte', 'Norte', ic('north', 20), 'NORTE', p.norte ? 'Clic donde va el norte (clic en el norte del dibujo para girarlo o cambiar su tamaño)' : 'Clic donde va el norte: de él salen la pendiente y la sombra de los paneles inclinados');
  switch (E.step) {
    case 'escala': if (escMuro()) return p.img ? [{ id: 'escala', tecla: 'K', vs: [modoEscMuro() === 'linea' ? vr('ref', 'Línea de medida conocida', ICO_REF, '', 'Clic en los dos extremos de algo que mediste en terreno') : vr('mcal', '4 esquinas', svgI('<path d="M5 6l14-1v14L5 18z"/>'), '', 'Arrastra las cuatro esquinas a un rectángulo de medida conocida · Enter = listo')] }] : [];
      return [{ id: 'escala', tecla: 'K', vs: [vr('ref', 'Referencia', ICO_REF, '', 'Clic en los dos extremos de algo que mediste en terreno'), norte] }];
    case 'techos': return [{ id: 'techo', vs: [vr('roof', 'Techo', ic('roof', 20), 'TE', 'Clic en cada esquina · Enter o clic en la primera cierra · escribe metros para un largo exacto')] }];
    case 'elementos': return [{ id: 'zona', tecla: 'Z', vs: Object.entries(ZONAS).map(([k, Z]) => vr('zona', Z.n, icSw(Z.c), 'Z0', Z.d, { zonaK: k })) }];
    case 'paneles': return [
      { id: 'figpan', tecla: 'P', vs: [vr('figpan', 'Paneles a mano · cuadrícula', ic('grid', 20), '', 'Paneles dibujados a mano en 4 esquinas (hojas sin escala o en perspectiva)', { figForma: 'grid' }), vr('figpan', 'Paneles a mano · figura libre', svgI('<path d="M4 18L6 5l9 2 5 8-8 5z"/><path d="M5 11.5l12 1.5M10.5 6l-1 13"/>'), '', 'Paneles en una figura de varias esquinas', { figForma: 'poly' })] },
      { id: 'estr', tecla: 'U', vs: ['riel', 'perfil'].map(k => vr('ruta', CANAL[k].n, icLinea(CANAL[k].c), '', `${CANAL[k].corto} a mano: clic en cada punto, Enter o doble clic termina`, { rutaK: k })) },
      { id: 'norte', vs: [norte] }];
    case 'strings': return [{ id: 'str', vs: [vr('str', 'Asignar paneles', ic('string', 20), 'ST', 'Clic en un panel lo agrega o quita del string activo · ventana para varios')] }];
    case 'equipos': { if (enMuro()) { if (!p.img) return []; const H = MV.herramientas(), arma = (L, ayuda) => L.map(x => ({ ...(x.act ? va(x.act, x.n, ICO_CONJ, '', ayuda) : vr(x.tool, x.n, x.linea ? icLinea(x.linea, 0) : icEq(x.col, x.t), '', ayuda)), sec: x.sec }));
      return [{ id: 'mcanal', tecla: 'R', vs: arma(H.canal, 'Clic en el origen, en cada esquina y en el destino. Queda unida a los equipos y se reacomoda al moverlos') },
        { id: 'mequipo', tecla: 'E', vs: arma(H.equipos, 'Clic en el muro donde va. Después puedes cambiar su modelo y sus medidas') },
        { id: 'mconj', vs: arma(H.conjuntos, 'Pone el conjunto guardado al centro de la vista') }].filter(g => g.vs.length); }
      const pend = normasHoja();
      return [
        { id: 'ruta', tecla: 'R', normaT: 'ruta', alerta: pend.filter(a => a.t === 'ruta').length, vs: Object.entries(CANAL).filter(([, C]) => !C.riel).map(([k, C]) => vr('ruta', C.n, icLinea(k === 'otra' ? E.figCol : C.c, k === 'otra' ? E.figDash : C.dash.length), ALIAS_RUTA[k] || 'RUTA', 'Clic en cada punto del recorrido · Enter o doble clic termina', { rutaK: k })) },
        { id: 'equipo', tecla: 'E', normaT: 'equipo', alerta: pend.filter(a => a.t === 'equipo').length, vs: Object.entries(EQUIPOS).map(([k, Q]) => vr('equipo', Q.n, icEq(Q.c, k.slice(0, 3).toUpperCase()), 'EQ', ['cp', 'cdj'].includes(k) ? 'Medida real: clic donde va; se estira desde sus esquinas' : `Clic donde va ${Q.n.toLowerCase()} · real o referencia en la barra de opciones`, ['cp', 'cdj'].includes(k) ? { eqK: k, eqModo: 'real' } : { eqK: k })) },
        { id: 'conj', vs: conjuntosPara(tipoHojaAct(), E.conjuntos).map(cj => vr('conjunto', `Conjunto · ${cj.nombre}`, ICO_CONJ, '', cj.detalle || 'Clic donde va la esquina superior izquierda del conjunto', { conjunto: cj.id })) },
        { id: 'piso', vs: [vr('piso', 'Nivel de piso', ICO_PISO, '', 'Clic a la altura del piso terminado (±0,00): desde ahí se miden las alturas de las normas')] }].filter(g => g.vs.length); }
    case 'etiquetas': return [
      { id: 'cota', vs: [vr('cota', 'Cota', ic('dim', 20), 'CO', 'Cota: clic en dos puntos')] },
      { id: 'texto', tecla: 'T', vs: [vr('texto', 'Texto', ic('text', 20), 'T', 'Texto suelto: clic donde va'), vr('guia', 'Texto con línea', ICO_GUIA, '', 'Clic en el elemento (una línea, un equipo…) y después donde va el texto'), vr('detalle', 'Detalle', ICO_DET, '', 'Burbuja de detalle: clic en lo que quieres ampliar y después donde va el círculo')] }];
  }
  return [];
}
const todosGrupos = () => E.step === 'informe' ? gruposInforme() : [...grNav(), ...gruposPaso(), ...grEdit()];
const grupoPorId = id => todosGrupos().find(g => g.id === id);
const esActiva = x => !x.act && E.tool === x.tool && Object.entries(x.set || {}).every(([k, v]) => E[k] === v);
function ultimas() { if (!E.grupoUlt) { let u = {}; try { u = JSON.parse(localStorage.getItem('nk-grupo-ult') || '{}') || {}; } catch (e) { /* sin almacenamiento */ } E.grupoUlt = u; } return E.grupoUlt; }
function recordar(g, x) { ultimas()[g.id] = x.id; try { localStorage.setItem('nk-grupo-ult', JSON.stringify(E.grupoUlt)); } catch (e) { /* sin almacenamiento */ } }
const varianteDe = g => g.vs.find(esActiva) || g.vs.find(x => x.id === ultimas()[g.id]) || g.vs[0];
const atajoDe = (g, x) => [x.cmd, g.tecla ? `Shift+${g.tecla}` : ''].filter(Boolean).join(' · ');
function btnGrupo(g) {
  const x = varianteDe(g), on = g.on ?? g.vs.some(esActiva), varias = g.vs.length > 1;
  return `<div class="tool-w"><button class="tool${varias ? ' tool-g' : ''}" data-act="grp" data-k="${g.id}" aria-pressed="${on}" aria-label="${esc(x.n)}${varias ? ' · más opciones con clic sostenido o clic derecho' : ''}"${varias ? ' aria-haspopup="menu"' : ''} data-tip-n="${esc(x.n)}" data-tip-a="${esc(atajoDe(g, x))}" data-tip-h="${esc(x.ayuda || '')}">${x.ico}</button>${g.alerta ? `<button class="tool-al" data-act="ir-norma" data-k="${g.id}" aria-label="${g.alerta} elemento(s) no cumplen una norma: centrar la vista" data-tip-n="${g.alerta} no cumple${g.alerta > 1 ? 'n' : ''} una norma" data-tip-h="Clic: centra la vista en el siguiente"></button>` : ''}</div>`;
}
function herramientas() {
  if (E.step === 'informe') return `${gruposInforme().map((g, i) => (i === 1 ? '<hr>' : '') + btnGrupo(g)).join('')}<hr>${botonLetras()}`;
  return `${grNav().map(btnGrupo).join('')}
    <div class="tools-vista"><hr>
      <div class="tool-w"><button class="tool" data-act="capas-lat" aria-pressed="${!!E.verCapas}" aria-label="Capas" data-tip-n="Capas" data-tip-a="" data-tip-h="Mostrar u ocultar las capas del dibujo">${ic('layers', 20)}</button></div>
      <div class="tool-w"><button class="tool" data-act="foto-ver" aria-pressed="${!!E.verFoto}" aria-label="Opacidad de la foto" data-tip-n="Foto" data-tip-a="" data-tip-h="Transparencia de la foto mientras dibujas (no cambia la del informe)">${ICO_FOTO}</button></div></div>`;
}
function refrescarTools() { const t = $('#tools'); if (t) t.innerHTML = herramientas(); }
/* Activa una variante: herramienta con sus ajustes, o la acción */
function usarVariante(x) {
  if (x.act && x.act.startsWith('in-')) { accionInforme(x.act, { dataset: { k: x.k } }); refrescarTools(); return; }   // paso Informe: insertar bloques
  if (x.act === 'zext') { ajustarVista(); dibujarTodo(); return; }
  if (x.act === 'borrar') { borrarSel(); return; }
  if (/^m(pon|can|conj):/.test(x.tool || x.act || '')) {   // muro de equipos
    if (!E.p.muro?.cal) return toast('Primero define la escala del muro, en el paso Escala');
    if (x.act) { MV.accion('muro-conj', { dataset: { k: x.act.slice(6) } }); render(); return; }
    MV.limpiar(); E.sel = null;
  }
  Object.assign(E, x.set || {}); E.tool = x.tool; E.temp = null; E.D = null;
  render(); pista();
  const PR = { mover: 'MOVER  Clic en lo que se mueve (o desde dónde, si ya está elegido):', cota: 'COTA  Precise el primer punto:', medir: 'DIST  Precise el primer punto:', cortar: 'CORTA  Clic en el tramo que se quita (Shift+clic parte la línea):', figura: `${(NOMBRE_FORMA[E.figK] || '').toUpperCase()}  Precise el primer punto:` };
  prompt(PR[x.tool] || 'Comando:');
}
/* Shift+tecla del grupo: si el grupo ya está activo pasa a la siguiente variante; si no, activa la última usada */
function siguienteVariante(g) {
  const i = g.vs.findIndex(esActiva), x = i < 0 ? varianteDe(g) : g.vs[(i + 1) % g.vs.length];
  recordar(g, x); usarVariante(x); log(x.n.toUpperCase());
}
/* Flyout con las variantes de un grupo, a la derecha del botón; flechas y Enter, Esc o clic fuera lo cierra */
function cerrarFlyout() { const f = $('#flyout'); if (f) f.remove(); }
function abrirFlyout(b) {
  cerrarFlyout(); quitarTip(); const g = grupoPorId(b.dataset.k); if (!g || g.vs.length < 2) return;
  const r = b.getBoundingClientRect(), cur = varianteDe(g), d = document.createElement('div');
  d.className = 'flyout'; d.id = 'flyout'; d.setAttribute('role', 'menu'); d.setAttribute('aria-label', varianteDe(g).n);
  d.innerHTML = g.vs.map((x, i) => `${x.sec && x.sec !== g.vs[i - 1]?.sec ? `<div class="fly-t">${esc(x.sec)}</div>` : ''}<button class="fly-i" role="menuitemradio" data-act="grp-var" data-g="${g.id}" data-k="${esc(x.id)}" aria-checked="${x === cur}"><span class="fly-ic">${x.ico}</span><span class="fly-n">${esc(x.n)}</span><kbd>${esc(x.cmd || '')}</kbd></button>`).join('');
  $('#app').appendChild(d);
  ubicar(d, b, r);
  d.addEventListener('keydown', ev => {
    const its = [...d.querySelectorAll('.fly-i')], i = its.indexOf(document.activeElement);
    const ir = n => { ev.preventDefault(); ev.stopPropagation(); its[(n + its.length) % its.length].focus(); };
    if (ev.key === 'ArrowDown') ir(i + 1); else if (ev.key === 'ArrowUp') ir(i - 1); else if (ev.key === 'Home') ir(0); else if (ev.key === 'End') ir(its.length - 1);
    else if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); ev.stopPropagation(); cerrarFlyout(); b.focus(); }
  });
  (d.querySelector('[aria-checked="true"]') || d.querySelector('.fly-i')).focus();
}
/* Tooltip propio (400 ms): nombre, atajo y una línea de ayuda */
let tTip = null, tipDe = null;
function quitarTip() { clearTimeout(tTip); const t = $('#tip'); if (t) t.remove(); }
function mostrarTip(b) {
  if (!E || !document.body.contains(b) || $('#flyout')) return; quitarTip();
  const r = b.getBoundingClientRect(), d = document.createElement('div'), a = b.dataset.tipA, h = b.dataset.tipH;
  d.className = 'tip'; d.id = 'tip'; d.setAttribute('role', 'tooltip');
  d.innerHTML = `<b>${esc(b.dataset.tipN)}</b>${a ? ` <kbd>${esc(a)}</kbd>` : ''}${h ? `<span>${esc(h)}</span>` : ''}`;
  $('#app').appendChild(d); ubicar(d, b, r);
}
/* Junto al botón: debajo si está en la barra de arriba, a la derecha si está en la lateral */
function ubicar(d, b, r) {
  const abajo = b.closest('#subbar'); if (abajo) d.style.maxHeight = innerHeight - r.bottom - 14 + 'px';
  d.style.left = (abajo ? Math.max(6, Math.min(r.left, innerWidth - d.offsetWidth - 6)) : r.right + 7) + 'px'; d.style.top = (abajo ? r.bottom + 5 : Math.max(6, Math.min(r.top, innerHeight - d.offsetHeight - 6))) + 'px';
}
document.addEventListener('pointerover', ev => {
  const b = (E && ev.target.closest && ev.target.closest('[data-tip-n]')) || null; if (b === tipDe) return;
  tipDe = b; quitarTip(); if (b) tTip = setTimeout(() => mostrarTip(b), 400);
});
/* Clic sostenido (350 ms) o clic derecho en un grupo con variantes: flyout. El clic que sigue a un clic sostenido no activa nada. */
let tPres = null, saltarClic = false;
document.addEventListener('pointerdown', ev => {
  quitarTip(); if (!E) return;
  const f = $('#flyout'); if (f && !f.contains(ev.target) && !ev.target.closest('.tool-g')) cerrarFlyout();
  const b = ev.target.closest && ev.target.closest('.tool-g'); if (!b || ev.button !== 0) return;
  clearTimeout(tPres); tPres = setTimeout(() => { saltarClic = true; abrirFlyout(b); }, 350);
});
document.addEventListener('pointerup', () => clearTimeout(tPres));
document.addEventListener('pointercancel', () => clearTimeout(tPres));
document.addEventListener('contextmenu', ev => { const b = E && ev.target.closest && ev.target.closest('.tool-g'); if (!b) return; ev.preventDefault(); clearTimeout(tPres); abrirFlyout(b); });
/* Punto rojo: centra la vista en el siguiente elemento que no cumple la norma y lo elige */
function centrarNorma(gid) {
  const g = grupoPorId(gid); if (!g || !g.normaT) return;
  const pend = normasHoja().filter(a => a.t === g.normaT); if (!pend.length) return;
  E.normaIdx = ((E.normaIdx ?? -1) + 1) % pend.length; const a = pend[E.normaIdx];
  const o = a.t === 'equipo' ? E.p.equipos.find(x => x.id === a.id) : E.p.rutas.find(x => x.id === a.id); if (!o) return;
  const q = a.t === 'equipo' ? [[o.x, o.y]] : o.pts, xs = q.map(v => v[0]), ys = q.map(v => v[1]), c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const [W, H] = tam(); E.V.ox = c[0] * E.V.k - W / 2; E.V.oy = c[1] * E.V.k - H / 2;
  E.sel = { t: a.t, id: a.id }; panel(); dibujarTodo(); log(`NORMA  ${a.texto}`);
}
/* Capas y foto: ventanas flotantes junto a su botón de la barra */
function junto(el, b) { const r = b.getBoundingClientRect(); el.style.left = r.right + 6 + 'px'; el.style.top = ''; el.style.bottom = Math.max(8, innerHeight - r.bottom) + 'px'; }
/* ---------- Riel de pasos (arriba) ----------
   Punto de estado + número; el paso activo muestra además su nombre. El nombre de los demás va en su title. */
const ICO_CFG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const ESTADO_TXT = { ok: 'completo', warn: 'con avisos o datos por completar', crit: 'hay algo que no cumple la norma', vacio: 'sin empezar' };
function riel() {
  return `<nav class="riel" id="riel" aria-label="Pasos">${pasosVisibles().map(([k, n], i) => { const st = estadoPaso(k), act = E.step === k;
    return `<button class="paso st-${st}" data-act="paso" data-k="${k}" aria-pressed="${act}" aria-label="Paso ${i + 1}: ${esc(n)} (${ESTADO_TXT[st]})" title="${i + 1} · ${esc(n)} — ${ESTADO_TXT[st]}"><i class="paso-pt" aria-hidden="true"></i><b>${i + 1}</b>${act ? `<span>· ${esc(nombrePaso(k, n))}</span>` : ''}</button>`; }).join('')}<button class="paso cfg" data-act="config" aria-label="Configuración" title="Configuración: normas y medidas de los equipos">${ICO_CFG}</button></nav>`;
}
/* Los estados cambian con cada edición: el riel se vuelve a armar sin redibujar toda la pantalla */
function refrescarRiel() { const r = $('#riel'); if (r) r.outerHTML = riel(); }
/* Avisos de norma no revisados de todas las hojas (la activa con sus datos en edición) */
function normasPendientes() {
  if (!E.normas) return []; const P = E.proyecto, ctx = contextoProyecto(P);
  return [null, ...(P.hojas || []).map(h => h.id)].flatMap(id => revisarNormas(id === E.hojaId ? E.p : vistaHoja(P, id), E.normas, ctx).filter(a => !a.revisada).map(a => ({ ...a, hoja: id })));
}
/* Estado de un paso: 'ok' completo · 'warn' avisos o datos faltantes · 'crit' algo no cumple norma · 'vacio' sin empezar.
   Parte de pasoOk(). TODO: ficha, elementos, paneles, etiquetas e informe todavía no tienen una regla clara para 'warn' (solo ok/vacío). */
function estadoPaso(k) {
  const p = E.p, ok = !!pasoOk(k);
  if (k === 'equipos') {
    if (normasPendientes().length) return 'crit';
    if (hojaMuro()) return !ok ? 'vacio' : E.normas && pisoDe(p.muro) === null ? 'warn' : 'ok';
    if (ok && E.normas && p.suelo == null && (vistaEq(p) === 'elevacion' || p.equipos.some(x => esReal(p, x)))) return 'warn';   // sin nivel de piso no se revisan las alturas
  }
  if (k === 'escala' && p.ref && !p.ref.mm && !p.sinEscala) return 'warn';              // referencia trazada sin su medida
  if (k === 'techos' && p.roofs.some(r => !r.closed && r.poly.length)) return 'warn';   // techo sin cerrar
  if (k === 'strings' && !ok && p.strings.length) return 'warn';                         // paneles sin string o string fuera de rango
  if (k === 'unilineal' && ok) {
    try { const P = E.proyecto, R = E.RP || calcular(P), f = faltantesUni(P, R, !E.hojaId && E.SI ? E.SI : calcStrings(P, R)); if (f.length || (f.avisos || []).length) return 'warn'; } catch (e) { /* sin datos suficientes */ }
  }
  return ok ? 'ok' : 'vacio';
}
function pasoOk(k) {
  const p = E.p, R = E.R || calcular(p);
  if (k === 'informe') return !!(p.informe && p.informe.paginas && p.informe.paginas.length);
  if (k === 'etiquetas') return !!E.proyecto.etqVisto;
  if (k === 'unilineal') return !!(E.proyecto.uni && Object.keys(E.proyecto.uni).length);
  if (k === 'ficha') return !!(p.ficha && (Object.keys(p.ficha.entradas || {}).length || Object.keys(p.ficha.zonos || {}).length));
  if (k === 'escala' && hojaMuro() && p.muro) return !!p.muro.cal;
  if (k === 'escala') return !!escala(p) || (!!p.img && !!p.sinEscala);
  if (k === 'techos') return p.roofs.some(r => r.closed);
  if (k === 'elementos') return p.zonas.length > 0 || !!p.sinElementos;
  if (k === 'paneles') return hojaCorta() ? (p.persp ? 1 : 0) + ((p.figPaneles || []).length + p.rutas.filter(r => r.k === 'riel').length) > 0 : R.n > 0;
  if (k === 'strings') { const S = E.SI || calcStrings(p, R); return p.strings.length > 0 && !S.sinString && S.lista.every(x => x.ok); }
  if (k === 'equipos' && hojaMuro()) return !!p.muro?.items.length;
  if (k === 'equipos') return E.hojaId ? (p.rutas.length + p.equipos.length + p.cotas.length + p.textos.length + (p.figPaneles || []).length) > 0 : p.equipos.some(e => e.k === 'inv') && p.rutas.length > 0;
  if (k === 'lamina') return !!(p.lamina.jefe && p.lamina.ingeniero && p.codigo);
}
function log(t) { E.cmdLog.push(t); const el = $('#cmdLog'); if (el) el.innerHTML = E.cmdLog.slice(-3).map(l => `<div>${esc(l)}</div>`).join(''); }
function prompt(t) { const el = $('#cmdPrompt'); if (el) el.textContent = t; }

/* ---------- Vista ---------- */
function tam() { const m = $('#model'); return m ? [m.clientWidth, m.clientHeight] : [800, 600]; }
function ajustarVista() {
  const [W, H] = tam(), p = E.p; if (!p.w) { E.V = { k: 1, ox: 0, oy: 0 }; return; }
  const k = Math.min(W / p.w, H / p.h) * .94; E.V = { k, ox: -(W - p.w * k) / 2, oy: -(H - p.h * k) / 2 };
}
function zoom(f, sx, sy) { const V = E.V, k = Math.max(.05, Math.min(40, V.k * f)); f = k / V.k; V.ox = (sx + V.ox) * f - sx; V.oy = (sy + V.oy) * f - sy; V.k = k; dibujarTodo(); }
const aFoto = (sx, sy) => [(sx + E.V.ox) / E.V.k, (sy + E.V.oy) / E.V.k];
const aPant = q => [q[0] * E.V.k - E.V.ox, q[1] * E.V.k - E.V.oy];
function ptEv(ev) { const rc = $('#cv').getBoundingClientRect(); return [ev.clientX - rc.left, ev.clientY - rc.top]; }

/* ---------- Dibujo ---------- */
/* Clave de una sección del panel: su título sin HTML, sin números ni el detalle variable ("Techo 2" = "Techo") */
const claveSec = t => String(t).replace(/<[^>]+>/g, '').replace(/·.*$/, '').replace(/\d+/g, '').trim().toLowerCase();
document.addEventListener('toggle', ev => { const d = ev.target; if (!E || !d.matches?.('#props details.pp[data-sec]')) return; E.abiertas.set(d.dataset.sec, d.open); }, true);
/* Opacidad de la foto en el editor: la de cada hoja (se guarda), 85 % si no se ha cambiado */
const fotoOp = () => E.p.fotoOpac ?? .85;
/* Marca en rojo lo que no cumple una norma (y no fue marcado como revisado) */
function avisosNormas(g) {
  revisarNormas(E.p, E.normas, contextoProyecto(E.proyecto)).filter(a => !a.revisada).forEach(a => {
    let q = tieneMuro(E.p) ? puntosMuro(E.p, a.id) : [];
    if (q.length) { /* equipo o canalización del muro */ }
    else if (a.t === 'equipo') { const e = E.p.equipos.find(x => x.id === a.id); if (!e) return; const Q = tamEquipoPx(E.p, e); q = [[e.x - Q.w / 2, e.y - Q.h / 2], [e.x + Q.w / 2, e.y + Q.h / 2]]; }
    else { const r = E.p.rutas.find(x => x.id === a.id); if (!r) return; q = r.pts; }
    const S = q.map(aPant), x0 = Math.min(...S.map(v => v[0])) - 6, x1 = Math.max(...S.map(v => v[0])) + 6, y0 = Math.min(...S.map(v => v[1])) - 6, y1 = Math.max(...S.map(v => v[1])) + 6;
    g.setLineDash([5, 3]); g.lineWidth = 1.6; g.strokeStyle = '#FF4D4D'; g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]);
    g.beginPath(); g.moveTo(x1, y0 - 15); g.lineTo(x1 + 9, y0 + 1); g.lineTo(x1 - 9, y0 + 1); g.closePath(); g.fillStyle = '#FF4D4D'; g.fill();
    g.fillStyle = '#fff'; g.font = "700 11px Arial"; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('!', x1, y0 - 2);
  });
}
/* Contorno (4 esquinas, px de la foto) de cada equipo de la hoja, girado como se ve, y de los del muro de equipos */
function contornosEquipos() {
  const p = E.p, out = p.equipos.map(e => { const Q = tamEquipoPx(p, e), a = (e.ang || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return (e.k === 'med' && esReal(p, e) ? esquinasMed(e, Q.w, Q.h) : [[-Q.w / 2, -Q.h / 2], [Q.w / 2, -Q.h / 2], [Q.w / 2, Q.h / 2], [-Q.w / 2, Q.h / 2]]).map(([x, y]) => [e.x + x * c - y * s, e.y + x * s + y * c]); });
  return [...out, ...frentesMuro(p, imgDe).map(f => f.q)];
}
/* Punto sobre el elemento más cercano (canalización, cota, borde de equipo, figura o techo). soloEq: solo bordes de equipos */
function puntoSobreElemento(q, soloEq) {
  const p = E.p, tolP = 10 / E.V.k; let best = tolP, bq = null;
  const proy = (a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / L2)); return [a[0] + vx * t, a[1] + vy * t]; };
  const prueba = (a, b) => { const r = proy(a, b), d = dist(r, q); if (d < best) { best = d; bq = r; } };
  contornosEquipos().forEach(C => C.forEach((v, i) => prueba(C[(i + 3) % 4], v)));
  if (soloEq) return bq;
  p.rutas.forEach(r => r.pts.forEach((v, i) => { if (i) prueba(r.pts[i - 1], v); }));
  p.cotas.forEach(c => prueba(c.a, c.b));
  (p.figuras || []).filter(f => f.f !== 'circ').forEach(f => { const P = f.f === 'rect' ? rectDe(f.pts[0], f.pts[1]) : f.pts; P.forEach((v, i) => { if (i || esCerrada(f)) prueba(P[(i + P.length - 1) % P.length], v); }); });
  (p.figPaneles || []).forEach(f => f.pts.forEach((v, i) => prueba(f.pts[(i + f.pts.length - 1) % f.pts.length], v)));
  p.roofs.forEach(r => r.poly.forEach((v, i) => prueba(r.poly[(i + r.poly.length - 1) % r.poly.length], v)));
  return bq;
}
function formu() {
  const num = (campo, val, unidad, extra = '') => `<label class="f"><span>${unidad.l}</span><span class="fi"><input class="in" data-campo="${campo}" value="${val ?? ''}" inputmode="decimal" ${extra}><em>${unidad.u}</em></span></label>`;
  const rango = (campo, val, min, max, l, u = '°') => `<label class="f"><span>${l}</span><span class="fr"><input type="range" min="${min}" max="${max}" step="1" value="${val}" data-campo="${campo}" data-u="${u}"><output>${val}${u}</output></span></label>`;
  const seg = (campo, val, ops) => `<div class="seg">${ops.map(([k, n]) => `<button data-act="set" data-campo="${campo}" data-v="${k}" aria-pressed="${String(val) === String(k)}">${n}</button>`).join('')}</div>`;
  return { num, rango, seg };
}
/* ---------- Ventana del bloque de paneles: columna fija junto al panel derecho (se cierra con ✕ o Esc) ---------- */
function ventanaBloque() {
  const pop = $('#popBloque'), body = $('.ed-body'); if (!pop || !body) return;
  const ver = E.step === 'paneles' && E.sel && E.sel.t === 'bloque' && bloqueSel(), antes = body.classList.contains('con-bloque');
  pop.hidden = !ver; body.classList.toggle('con-bloque', !!ver);
  if (ver) pop.innerHTML = `<div class="pop-bl-t"><b>Bloque ${E.sel.bi + 1}</b><span>Techo ${E.sel.ri + 1}</span><button data-act="pop-cerrar" title="Cerrar (Esc)">${ic('close', 14)}</button></div><div class="pop-bl-b">${propsSel(E.sel, formu())}</div>`;
  if (antes !== !!ver) requestAnimationFrame(() => dibujarTodo());   // el dibujo cambia de ancho
}
function dibujarTodo() {
  const cv = $('#cv'); if (!cv || !E) return;
  const [W, H] = tam(), dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = getComputedStyle(document.body).getPropertyValue('--modelo') || '#1E242B'; g.fillRect(0, 0, W, H);
  const p = E.p, s = escala(p);
  const selBloque = E.sel && E.sel.t === 'bloque' ? E.sel : null;
  E.hits = [];
  dibujar(g, p, E.V, { hits: E.hits, rotulos: E.step === 'etiquetas', capas: E.capas, sel: E.sel, step: E.step, R: E.R, SI: E.SI, fotoAlpha: fotoOp(), selBloque, selPanels: E.step === 'strings' ? panelesDelActivo() : null, verRef: E.step === 'escala' && (!escMuro() || modoEscMuro() === 'linea'),
    fondo: hojaMuro() ? g2 => MV.pintar(g2, enMuro() || (escMuro() && E.tool === 'mcal')) : null,
    temp: (g2, T) => temporal(g2, T) });
  if (E.rejilla && s) rejilla(g, W, H, s);
  medidasUI(g);
  flechasPendiente(g);
  ladosUI(g);
  cursor(g, W, H);
  dynUI();
  if (['equipos', 'etiquetas'].includes(E.step) && E.normas) avisosNormas(g);
  const n = $('#kN'); if (n) { const RP = E.RP || E.R, T = totales(); n.textContent = RP.n; $('#kK').textContent = fmt(T.kwp, 2); $('#kS').textContent = T.nStr; }   // totales del proyecto, en cualquier hoja
}
/* Líneas de medir canalización: solo en el editor, encima de todo. Nunca pasan a render.js, así no salen en el informe ni en los planos */
function medidasUI(g) {
  if (!E.capas.has('medidas')) return; const p = E.p;
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.font = "12px 'Archivo Narrow', Arial"; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  (p.medidas || []).forEach(x => {
    const P = x.pts.map(aPant), sel = enMulti({ t: 'medida', id: x.id }), traza = (w, c, d = []) => { g.beginPath(); P.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.setLineDash(d); g.lineWidth = w; g.strokeStyle = c; g.stroke(); g.setLineDash([]); };
    traza(sel ? 7 : 4, sel ? 'rgba(250,183,4,.45)' : 'rgba(0,0,0,.45)'); traza(2, COL_MEDIDA, [7, 5]);
    const L = largoMedida(p, x), txt = `${L == null ? '? m' : fmt(L, 2) + ' m'}${x.vert ? ' ↕' : ''}`; let k = 1, mx = -1; P.forEach((q, i) => { if (i && dist(P[i - 1], q) > mx) { mx = dist(P[i - 1], q); k = i; } });   // el largo va en el tramo más largo
    const c = lerp(P[k - 1], P[k], .5), w = g.measureText(txt).width; if (mx > 24 || sel) { g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(c[0] - w / 2 - 4, c[1] - 8, w + 8, 16); g.fillStyle = sel ? '#FAB704' : COL_MEDIDA; g.fillText(txt, c[0] - w / 2, c[1] + 4); }
    if (sel && E.sel.t === 'medida') P.forEach(q => { g.fillStyle = '#3D7BFF'; g.strokeStyle = '#fff'; g.lineWidth = 1; g.fillRect(q[0] - 4, q[1] - 4, 8, 8); g.strokeRect(q[0] - 4, q[1] - 4, 8, 8); });
  });
  g.restore();
}
function panelesDelActivo() { const st = E.p.strings.find(x => x.id === E.strAct); return new Set(st ? st.panels : []); }
function rejilla(g, W, H, s) {
  const paso = 1000 / s, k = E.V.k; if (paso * k < 6) return;
  g.strokeStyle = 'rgba(160,190,210,.13)'; g.lineWidth = 1;
  const x0 = Math.floor(E.V.ox / k / paso) * paso, y0 = Math.floor(E.V.oy / k / paso) * paso;
  for (let x = x0; x * k - E.V.ox < W; x += paso) { const X = Math.round(x * k - E.V.ox) + .5; g.beginPath(); g.moveTo(X, 0); g.lineTo(X, H); g.stroke(); }
  for (let y = y0; y * k - E.V.oy < H; y += paso) { const Y = Math.round(y * k - E.V.oy) + .5; g.beginPath(); g.moveTo(0, Y); g.lineTo(W, Y); g.stroke(); }
}
function cursor(g, W, H) {
  const m = E.mouse; if (!m || E.tool === 'pan') return;
  const q = E.snap ? aPant(E.snap) : m;
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, q[1] + .5); g.lineTo(q[0] - 6, q[1] + .5); g.moveTo(q[0] + 6, q[1] + .5); g.lineTo(W, q[1] + .5);
  g.moveTo(q[0] + .5, 0); g.lineTo(q[0] + .5, q[1] - 6); g.moveTo(q[0] + .5, q[1] + 6); g.lineTo(q[0] + .5, H); g.stroke();
  g.strokeRect(q[0] - 5.5, q[1] - 5.5, 11, 11);
  if (E.snap) { g.strokeStyle = '#FAB704'; g.lineWidth = 2; g.strokeRect(q[0] - 7, q[1] - 7, 14, 14); }
}
function temporal(g, T) {
  const t = E.temp, m = E.mouse ? cursorFoto() : null;
  const linea = (pts, col, dash = []) => { g.beginPath(); pts.forEach((q, i) => { const a = T(q); i ? g.lineTo(a[0], a[1]) : g.moveTo(a[0], a[1]); }); g.setLineDash(dash); g.strokeStyle = col; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); };
  const etiqueta = (a, b) => { const L = largoReal(E.p, a, b); if (L == null) return; const q = T(lerp(a, b, .5)), txt = `${fmt(L / 1000, 2)} m`; g.font = "12px 'Archivo Narrow', Arial"; g.fillStyle = 'rgba(0,0,0,.75)'; const w = g.measureText(txt).width; g.fillRect(q[0] + 6, q[1] - 16, w + 8, 16); g.fillStyle = '#FAB704'; g.fillText(txt, q[0] + 10, q[1] - 4); };
  if (t && t.tipo === 'poly' && m && E.tool === 'ruta' && E.rutaK === 'perfil') { lineaDoble(g, [...t.pts, m].map(T), CANAL.perfil.c, 1, mediaPerfil(E.p, E.V.k)); etiqueta(t.pts[t.pts.length - 1], m); }   // el perfil se ve como rectángulo mientras se dibuja
  else if (t && t.tipo === 'poly' && m) { const pts = [...t.pts, m]; linea(pts, t.col || '#FAB704', t.dash || [6, 4]); if (t.pts.length) etiqueta(t.pts[t.pts.length - 1], m);
    if (E.tool === 'medcan' && t.pts.length > 1) { const L = largoTrazo(E.p, pts), q = T(m); if (L != null) { const txt = `Total ${fmt(L, 2)} m`; g.font = "12px 'Archivo Narrow', Arial"; const w = g.measureText(txt).width; g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(q[0] - w - 22, q[1] - 24, w + 8, 16); g.fillStyle = '#fff'; g.fillText(txt, q[0] - w - 18, q[1] - 12); } } }
  if (t && t.tipo === 'linea' && m && E.tool === 'figura') { g.beginPath(); if (E.figK === 'circ') { const a = T(t.a); g.arc(a[0], a[1], dist(a, T(m)), 0, Math.PI * 2); } else rectDe(T(t.a), T(m)).forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.setLineDash([6, 4]); g.strokeStyle = E.figCol; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); }
  if (t && t.tipo === 'linea' && m) { linea([t.a, m], '#FAB704', [6, 4]); etiqueta(t.a, m); }
  // ángulo del tramo, medido como en AutoCAD: desde la horizontal hacia la derecha, en contra del reloj
  const dt = m && dynTipo();
  if (dt && dt.k === 'polar' && dist(dt.base, m) * E.V.k > 24) { const b = T(dt.base), ang = anguloDe(dt.base, m), r = Math.min(34, dist(b, T(m)) * .6);
    g.save(); g.strokeStyle = 'rgba(250,183,4,.55)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] + r + 12, b[1]); g.stroke();
    g.setLineDash([]); g.beginPath(); g.arc(b[0], b[1], r, 0, -ang * Math.PI / 180, true); g.stroke(); g.restore(); }
  if (E.D && (E.D.kind === 'ventana' || E.D.kind === 'ventanaSel')) { const a = T(E.D.a), b = T(E.D.b), izq = E.D.b[0] >= E.D.a[0]; g.fillStyle = izq ? 'rgba(61,123,255,.15)' : 'rgba(47,208,107,.15)'; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); g.setLineDash(izq ? [] : [6, 4]); g.strokeStyle = izq ? '#3D7BFF' : '#2FD06B'; g.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); g.setLineDash([]); }
  if (E.D && E.D.kind === 'nuevaZona') { const z = zonaDeArrastre(E.D.a, E.D.b), pts = zonaPoly(z).map(T); g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.strokeStyle = ZONAS[E.zonaK].c; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); }
  // fantasma del bloque o equipo por poner
  if (m && E.step === 'paneles' && E.tool === 'sel' && !E.D) { const r = techoAct(); if (r && r.modo === 'manual' && pointInPoly(m, r.poly) && !bloqueEn(m) && !(E.sel && E.sel.t === 'bloque')) { const s = escala(E.p); if (s) { const G = geomTecho(E.p, r, s), b = { f: E.blk.f, c: E.blk.c }, gb = geomBloque(E.p, G, b); const q = [[-gb.BW / 2, -gb.BH / 2], [gb.BW / 2, -gb.BH / 2], [gb.BW / 2, gb.BH / 2], [-gb.BW / 2, gb.BH / 2]].map(v => { const w = girarV(v, gb.a); return [m[0] + w[0], m[1] + w[1]]; }); linea([...q, q[0]], 'rgba(47,208,107,.9)', [4, 4]); } } }
}

/* ---------- Refent / orto ---------- */
/* Esquinas y mitad de cada lado de los equipos */
const puntosEquipos = () => contornosEquipos().flatMap(C => C.flatMap((v, i) => [v, lerp(v, C[(i + 1) % 4], .5)]));
function puntosRef() {
  const p = E.p, pts = [];
  p.roofs.forEach(r => r.poly.forEach(q => pts.push(q)));
  p.rutas.forEach(r => r.pts.forEach(q => pts.push(q)));
  pts.push(...puntosEquipos());
  p.cotas.forEach(c => { pts.push(c.a); pts.push(c.b); });
  if (E.tool === 'medcan') { (p.medidas || []).forEach(x => pts.push(...x.pts)); if (hojaMuro()) tubosMuro(p).forEach(t => pts.push(...t.pts)); }
  (p.figPaneles || []).forEach(f => f.pts.forEach(q => pts.push(q)));
  (p.figuras || []).forEach(f => f.pts.forEach(q => pts.push(q)));
  if (E.step === 'equipos' && E.R) E.R.validos.forEach(pn => pn.q.forEach(q => pts.push(q)));
  if (E.temp && E.temp.pts) E.temp.pts.forEach(q => pts.push(q));
  return pts;
}
function cursorFoto() {
  if (!E.mouse) return null;
  if (E.forzado) { E.snap = null; return [...E.forzado]; }   // punto exacto confirmado en la entrada dinámica
  return aplicarDyn(cursorLibre());
}
function cursorLibre() {
  let q = aFoto(...E.mouse); E.snap = null;
  // al arrastrar la punta de una línea o cota que ya existe, se engancha a los equipos (no a sí misma)
  const gr = E.D && E.D.kind === 'grip' ? E.D.gr : null, punta = !!gr && (!!gr.arr || (!!gr.obj && ['a', 'b'].includes(gr.k)));
  if (gr?.k === 'guia') { const b = E.refent && puntoSobreElemento(q); if (b) { E.snap = b; return [...b]; } return q; }   // igual que al crearlo: se engancha al borde de lo que indica
  if (E.refent && (punta || (!gr && ['ref', 'roof', 'ruta', 'cota', 'medir', 'medcan', 'equipo', 'figpan', 'figura'].includes(E.tool)))) {
    let best = 10 / E.V.k, bq = null; const cerca = (v, r) => { const d = dist(v, q); if (d < Math.min(best, r)) { best = d; bq = v; } };
    (punta ? puntosEquipos() : puntosRef()).forEach(v => cerca(v, Infinity));
    E.p.equipos.forEach(e => cerca([e.x, e.y], 4 / E.V.k));      // el centro, solo apuntándole justo: lo normal es tomar el borde
    // sin esquina ni mitad cerca, cualquier punto del borde; al acotar o medir sirven también líneas, figuras y techos
    if (!bq && (punta || ['ruta', 'cota', 'medir', 'medcan', 'figura'].includes(E.tool))) bq = puntoSobreElemento(q, punta || !['cota', 'medir', 'medcan'].includes(E.tool));
    if (bq) { E.snap = bq; return [...bq]; }
  }
  const base = E.temp && (E.temp.pts ? E.temp.pts[E.temp.pts.length - 1] : E.temp.a);
  if (E.orto && base) q = Math.abs(q[0] - base[0]) > Math.abs(q[1] - base[1]) ? [q[0], base[1]] : [base[0], q[1]];
  return q;
}

/* ---------- Entrada dinámica (como la de AutoCAD) ----------
   Mientras se dibuja, junto al cursor hay dos casillas: largo (m) y ángulo (°). Escribir un número va al largo; Tab pasa
   al ángulo (y de vuelta). Lo escrito queda fijo (candado) y el cursor solo elige lo que falta: con el largo fijo, la
   dirección; con el ángulo fijo, hasta dónde llega. Enter o espacio ponen el punto. En el rectángulo son ancho y alto;
   en el círculo, el radio. El ángulo es el de AutoCAD: 0° a la derecha y positivo en contra del reloj. */
const DYN_HERR = ['ruta', 'medcan', 'roof', 'figura', 'figpan', 'cota', 'medir', 'ref', 'pendiente'];
function dynTipo() {
  const t = E && E.temp; if (!t || !DYN_HERR.includes(E.tool)) return null;
  const base = t.pts ? t.pts[t.pts.length - 1] : t.a; if (!base) return null;
  const k = E.tool === 'figura' && t.tipo === 'linea' ? (E.figK === 'circ' ? 'circ' : 'rect') : 'polar';
  return { base, k, campos: k === 'rect' ? [['Ancho', 'm'], ['Alto', 'm']] : k === 'circ' ? [['Radio', 'm']] : [['Largo', 'm'], ['Ángulo', '°']] };
}
const dynFijo = () => !!(E.dyn && (E.dyn.v[0] != null || E.dyn.v[1] != null));
const numTxt = (v, d) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');   // sin separador de miles: se puede volver a leer
function aplicarDyn(q) {
  const t = dynTipo(), D = E.dyn; if (!t || !q || !dynFijo()) return q;
  const s = escala(E.p), b = t.base, px = m => m * 1000 / s, v0 = s ? D.v[0] : null, v1 = D.v[1];
  if (t.k === 'rect') { const sx = Math.sign(q[0] - b[0]) || 1, sy = Math.sign(q[1] - b[1]) || 1; E.snap = null;
    return [v0 != null ? b[0] + sx * px(v0) : q[0], v1 != null && s ? b[1] + sy * px(v1) : q[1]]; }
  if (v0 == null && (t.k === 'circ' || v1 == null)) return q;
  E.snap = null;
  const ang = t.k === 'polar' && v1 != null ? v1 : dist(b, q) > 1e-9 ? anguloDe(b, q) : 0, u = dirDe(ang);
  const L = v0 != null ? px(v0) : Math.max(0, (q[0] - b[0]) * u[0] + (q[1] - b[1]) * u[1]);   // ángulo fijo: hasta la proyección del cursor
  return puntoPolar(b, L, ang);
}
function dynUI() {
  const t = dynTipo(); let el = $('#dynIn');
  if (!t) { E.dyn = null; if (el) el.hidden = true; return; }
  E.dyn ||= { v: [null, null], act: 0 };
  if (!E.mouse || E.tool === 'pan') { if (el) el.hidden = true; return; }
  if (!el || el.dataset.k !== t.k) { el?.remove(); el = crearDynUI(t); }
  const s = escala(E.p), m = cursorFoto(), b = t.base, D = E.dyn;
  const vivo = t.k === 'rect' ? [Math.abs(m[0] - b[0]), Math.abs(m[1] - b[1])].map(v => s ? numTxt(v * s / 1000, 2) : '') : [s ? numTxt(dist(b, m) * s / 1000, 2) : '', numTxt(dist(b, m) > 1e-9 ? anguloDe(b, m) : 0, 1)];
  el.querySelectorAll('input').forEach(inp => { const i = +inp.dataset.i, fijo = D.v[i] != null, foco = document.activeElement === inp;
    inp.closest('.dyn-f').classList.toggle('lock', fijo); inp.closest('.dyn-f').classList.toggle('act', foco || (D.act === i && !el.contains(document.activeElement)));
    if (foco && inp._tipeado) return;
    inp.value = fijo ? numTxt(D.v[i], i === 1 && t.k === 'polar' ? 2 : 3) : vivo[i];
    if (foco) inp.select(); });
  el.hidden = false;
  const rc = $('#cv').getBoundingClientRect(), x = rc.left + E.mouse[0] + 20, y = rc.top + E.mouse[1] + 20;
  el.style.left = Math.min(x, innerWidth - el.offsetWidth - 6) + 'px'; el.style.top = Math.min(y, innerHeight - el.offsetHeight - 6) + 'px';
}
function crearDynUI(t) {
  const el = document.createElement('div'), s = escala(E.p); el.id = 'dynIn'; el.className = 'dyn-in'; el.dataset.k = t.k;
  el.innerHTML = t.campos.map(([n, u], i) => { const sinEsc = u === 'm' && !s;
    return `<label class="dyn-f"><span>${n}</span><input data-i="${i}" inputmode="decimal" autocomplete="off" spellcheck="false" ${sinEsc ? 'disabled placeholder="sin escala"' : ''}><em>${u}</em></label>`; }).join('');
  document.body.appendChild(el);
  el.addEventListener('input', ev => { const inp = ev.target, i = +inp.dataset.i, txt = inp.value.trim(), n = parseNum(txt), D = E.dyn; if (!D) return;
    inp._tipeado = true;
    const esAng = i === 1 && t.k === 'polar', vale = n != null && /^-?[\d.,]+$/.test(txt) && (esAng || n > 0);
    D.v[i] = vale ? (esAng ? ((n % 360) + 360) % 360 : n) : null;   // vacío, a medio escribir o una letra: sin candado
    dibujarTodo(); });
  el.addEventListener('focusout', ev => { ev.target._tipeado = false; });
  el.addEventListener('keydown', ev => { if (/^F\d+$/.test(ev.key)) return;   // F3 / F7 / F8 siguen funcionando
    ev.stopPropagation(); const inp = ev.target, txt = inp.value.trim();
    if (ev.key === 'Tab') { ev.preventDefault(); dynFoco(((+inp.dataset.i) + (ev.shiftKey ? -1 : 1) + t.campos.length) % t.campos.length); }
    else if (ev.key === 'Enter' || (ev.key === ' ' && !/[a-z]/i.test(txt))) { ev.preventDefault();
      if (txt && !/^-?[\d.,]+$/.test(txt)) { inp.value = ''; E.dyn.v[+inp.dataset.i] = null; $('#cv')?.focus(); ejecutar(txt); return; }   // una letra: es un comando (C cierra el techo…)
      if (dynFijo()) dynConfirmar(); else { $('#cv')?.focus(); terminar(); } }
    else if (ev.key === 'Escape') { ev.preventDefault(); if (dynFijo()) { E.dyn.v = [null, null]; inp._tipeado = false; $('#cv')?.focus(); dibujarTodo(); } else { $('#cv')?.focus(); cancelar(); } }
    else if ((ev.ctrlKey || ev.metaKey) && ['z', 'y'].includes(ev.key.toLowerCase()) && !txt) { ev.preventDefault(); $('#cv')?.focus(); ev.key.toLowerCase() === 'z' ? deshacer() : rehacer(); } });
  return el;
}
/* Lleva el foco a una casilla; con «ch» empieza a escribir ahí (la tecla que se apretó en el dibujo) */
function dynFoco(i, ch) {
  const t = dynTipo(); if (!t) return; E.dyn ||= { v: [null, null], act: 0 }; dynUI();
  let inp = $(`#dynIn input[data-i="${i}"]`);
  if (!inp || inp.disabled) { const otro = $(`#dynIn input:not([disabled])`); if (!otro) return; if (inp && inp.disabled) toast('La hoja no tiene escala: solo se puede fijar el ángulo'); inp = otro; }
  E.dyn.act = +inp.dataset.i; inp.focus();
  if (ch != null) { inp.value = ch; inp._tipeado = true; inp.dispatchEvent(new Event('input', { bubbles: true })); } else { inp._tipeado = false; inp.select(); }
  dibujarTodo();
}
/* Pone el punto con lo escrito, como si se hubiera hecho clic justo ahí */
function dynConfirmar() {
  if (!dynTipo() || !E.mouse) return;
  const q = cursorFoto(), m0 = E.mouse, rc = $('#cv').getBoundingClientRect(), sp = aPant(q);
  E.forzado = q;
  try { down({ pointerId: -1, button: 0, clientX: rc.left + sp[0], clientY: rc.top + sp[1] }); } finally { E.forzado = null; E.dyn = null; }
  E.mouse = m0; dibujarTodo();
}

/* ---------- Búsqueda de objetos bajo el cursor ---------- */
const tol = () => 7 / E.V.k;
const techoAct = () => { const s = E.sel; const id = s && (s.t === 'roof' ? s.id : s.rid); return E.p.roofs.find(r => r.id === id) || null; };
const techoEn = q => [...E.p.roofs].reverse().find(r => r.closed && pointInPoly(q, r.poly));
const panelEn = q => E.R.panels.find(pn => pointInPoly(q, pn.q));
const zonaEn = q => [...E.p.zonas].reverse().find(z => pointInPoly(q, zonaPoly(z)));
/* Tramo de una ruta según los equipos que tocan sus dos extremos (inversor y TFV → «Inversor – TFV»); '' si no se deduce.
   En CC solo se deduce el de la batería (los strings se eligen a mano). */
function tramoDeRuta(p, pts, dc) {
  if (!pts || pts.length < 2) return '';
  const T = topologia(E.proyecto), t = E.V ? tol() : 0;
  const rol = q => { const e = [...(p.equipos || [])].reverse().find(e => { const Q = tamEquipoPx(p, e), m = Math.max(Q.w, Q.h) * .2 + t; return Math.abs(q[0] - e.x) <= Q.w / 2 + m && Math.abs(q[1] - e.y) <= Q.h / 2 + m; }); return e ? rolEquipo(e.k, T) : null; };
  const id = tramoEntre(rol(pts[0]), rol(pts[pts.length - 1]), T);
  return dc ? (id === 'bat-inv' ? id : '') : (id === 'bat-inv' ? '' : id);
}
function equipoEn(q) { return [...E.p.equipos].reverse().find(e => { const Q = tamEquipoPx(E.p, e); const w = Math.max(Q.w, 14 / E.V.k), h = Math.max(Q.h, 14 / E.V.k); return Math.abs(q[0] - e.x) <= w / 2 + tol() && Math.abs(q[1] - e.y) <= h / 2 + tol(); }); }
const rutaEn = q => [...E.p.rutas].reverse().find(r => r.pts.some((v, i) => i && distSeg(q, r.pts[i - 1], v) < tol()));
const medidaEn = q => [...(E.p.medidas || [])].reverse().find(x => x.pts.some((v, i) => i && distSeg(q, x.pts[i - 1], v) < tol()));
const cotaEn = q => E.p.cotas.find(c => distSeg(q, c.a, c.b) < tol());
/* Cortar por tramos (como CORTA / PARTE de AutoCAD), para no borrar la línea entera:
   clic en un tramo de una canalización, riel, perfil u otra línea (o de una figura línea / flecha) quita solo ese tramo
   y lo que queda a cada lado sigue como dos líneas con el mismo tipo, color y tramo eléctrico; con Shift (partir) la línea
   se divide en dos en el punto del clic, sin quitar nada. La primera parte conserva el id (etiquetas, textos con guía). */
function cortarEn(q, partir) {
  const p = E.p, t = tol();
  const tramoDe = pts => { let i0 = -1, d = t; pts.forEach((v, i) => { if (!i) return; const x = distSeg(q, pts[i - 1], v); if (x < d) { d = x; i0 = i; } }); return i0; };
  let lista = null, el = null;
  const r = [...p.rutas].reverse().find(x => tramoDe(x.pts) > 0);
  if (r) { lista = p.rutas; el = r; }
  else { const f = [...(p.figuras || [])].reverse().find(x => !esCerrada(x) && x.pts.length >= 2 && tramoDe(x.pts) > 0); if (f) { lista = p.figuras; el = f; } }
  if (!el) { toast('Haz clic sobre un tramo de una línea (canalización, riel, perfil, otra línea o figura línea / flecha)'); return; }
  const i = tramoDe(el.pts), a = el.pts[i - 1], b = el.pts[i];
  let A, B;
  if (partir) {   // punto del clic proyectado sobre el tramo
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, s = L ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) : 0, c = [a[0] + s * dx, a[1] + s * dy];
    A = [...el.pts.slice(0, i), c]; B = [c, ...el.pts.slice(i)];
  } else { A = el.pts.slice(0, i); B = el.pts.slice(i); }
  antes();
  const nuevos = [];
  if (A.length >= 2 && dist(A[0], A[A.length - 1]) > 0) { const x = clone(el); x.pts = A; if (x.f === 'flecha' && B.length >= 2) x.f = 'linea'; nuevos.push(x); }   // la punta de la flecha queda en la parte final
  if (B.length >= 2 && dist(B[0], B[B.length - 1]) > 0) { const x = clone(el); x.pts = B; x.id = uid(lista === p.rutas ? 'r' : 'f'); delete x.etq; delete x.etqTxt; nuevos.push(x); }
  lista.splice(lista.indexOf(el), 1, ...nuevos);
  E.sel = null; despues();
  log(partir ? 'PARTE  la línea quedó en dos' : nuevos.length ? 'CORTA  se quitó un tramo' : 'CORTA  era el único tramo: se quitó la línea');
}
/* Un texto nuevo sale del mismo tamaño que las etiquetas de los equipos (mm reales con escala; si no, relativo a la foto) */
function altoNuevo() { const p = E.p, s = escala(p), px = (p.w || 1000) / 110 * (p.tamEtq || 1); return s ? { h: Math.max(10, Math.round(px * s)) } : { h: 400, f: Math.round(px / altoTextoPx(p, {}) * 100) / 100 }; }
function textoEn(q) { return E.p.textos.find(t => { const h = Math.max(altoTextoPx(E.p, t), 7 / E.V.k), L = String(t.s).split('\n'), a = t.guia ? 0 : (t.ang || 0) * Math.PI / 180, m = 3 / E.V.k;
  const dx = q[0] - t.p[0], dy = q[1] - t.p[1], x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a);
  return x >= -m && x <= Math.max(...L.map(l => l.length)) * h * .55 && y >= -h && y <= (L.length - 1) * h * 1.45 + m; }); }
/* Texto con línea: su punta (donde indica) y su línea, también sin elegirlo antes */
const guiaEn = q => E.capas.has('textos') && E.p.textos.find(t => t.guia && dist(t.guia, q) < 6 / E.V.k);
const lineaGuiaEn = q => E.p.textos.find(t => t.guia && distSeg(q, t.guia, t.p) < 4 / E.V.k);
const detEn = q => [...(E.p.detalles || [])].reverse().find(d => dist(q, d.p) < radioBurbuja(d));
const rectLibreE = e => !esReal(E.p, e) || ['bpc', 'tg', 'tfv', 'cp', 'cdj'].includes(e.k);   // de referencia, bandeja, tableros y cajas: se estiran desde sus esquinas
const figEn = q => [...(E.p.figPaneles || [])].reverse().find(f => f.pts.length >= 3 && pointInPoly(q, f.pts));
function formaEn(q) {
  const t = tol();
  return [...(E.p.figuras || [])].reverse().find(f => { const P = f.pts; if (P.length < 2) return false;
    if (f.f === 'circ') { const r = dist(P[0], P[1]), d = dist(q, P[0]); return Math.abs(d - r) < t || (!!f.rel && d < r); }
    const L = f.f === 'rect' ? rectDe(P[0], P[1]) : P, seg = esCerrada(f) ? [...L, L[0]] : L;
    return seg.some((v, i) => i && distSeg(q, seg[i - 1], v) < t) || (esCerrada(f) && !!f.rel && pointInPoly(q, L)); });
}
const norteEn = q => E.p.norte && dist(q, [E.p.norte.x, E.p.norte.y]) < Math.max(36 / E.V.k, (E.p.w || 1000) / 1210 * 38 * (E.p.norte.tam || 1));   // su tamaño es parte del dibujo
function bloqueEn(q) { const B = E.R.bloques.find(b => pointInPoly(q, b.q)); return B ? { ...B, rid: E.p.roofs[B.ri].id } : null; }
function gripEn(q) {
  const s = E.sel; if (!s) return null; const d = 8 / E.V.k;
  if (s.t === 'roof') { const r = E.p.roofs.find(x => x.id === s.id); const i = r ? r.poly.findIndex(v => dist(v, q) < d) : -1; if (i >= 0) return { arr: r.poly, i }; }
  if (s.t === 'ruta') { const r = E.p.rutas.find(x => x.id === s.id); const i = r ? r.pts.findIndex(v => dist(v, q) < d) : -1; if (i >= 0) return { arr: r.pts, i }; }
  if (s.t === 'medida') { const x = (E.p.medidas || []).find(y => y.id === s.id); const i = x ? x.pts.findIndex(v => dist(v, q) < d) : -1; if (i >= 0) return { arr: x.pts, i }; }
  if (s.t === 'fig') { const f = (E.p.figPaneles || []).find(x => x.id === s.id); const i = f ? f.pts.findIndex(v => dist(v, q) < d) : -1; if (i >= 0) return { arr: f.pts, i }; }
  if (s.t === 'forma') { const f = (E.p.figuras || []).find(x => x.id === s.id); const i = f ? f.pts.findIndex(v => dist(v, q) < d) : -1; if (i >= 0) return { arr: f.pts, i }; }
  if (s.t === 'texto') { const t = E.p.textos.find(x => x.id === s.id); if (t && t.guia && dist(t.guia, q) < d) return { obj: t, k: 'guia' }; }
  // punta de la línea guía de una etiqueta: se arrastra para cambiar a qué apunta
  if (s.t === 'etq') { const ow = duenoEtq(s), h = (E.hits || []).find(x => x.t === 'etq' && x.of === s.of && x.id === s.id); if (ow && h && h.punta && !(ow.etq && ow.etq.fijo) && dist(h.punta, q) < d) return { etqPunta: (ow.etq ||= {}), ancla: h.anchor }; }
  if (s.t === 'det') { const b = (E.p.detalles || []).find(x => x.id === s.id); if (b && dist(b.c, q) < Math.max(d, radioBurbuja(b) / (b.z || 3))) return { obj: b, k: 'c' }; }
  if (s.t === 'cota') { const c = E.p.cotas.find(x => x.id === s.id); if (c) { if (dist(c.a, q) < d) return { obj: c, k: 'a' }; if (dist(c.b, q) < d) return { obj: c, k: 'b' }; } }
  // medidor de medida real: cada esquina se mueve suelta (no tiene que ser un rectángulo)
  if (s.t === 'equipo') { const e = E.p.equipos.find(x => x.id === s.id); if (e && e.k === 'med' && esReal(E.p, e)) { const Q = tamEquipoPx(E.p, e), a = (e.ang || 0) * Math.PI / 180;
    const i = esquinasMed(e, Q.w, Q.h).findIndex(v => dist([e.x + v[0] * Math.cos(a) - v[1] * Math.sin(a), e.y + v[0] * Math.sin(a) + v[1] * Math.cos(a)], q) < d);
    if (i >= 0) return { esqMed: e, i, w: Q.w, h: Q.h, a }; } }
  // ubicación propuesta y bandeja: cada esquina estira el rectángulo (la esquina opuesta queda fija)
  if (s.t === 'equipo') { const e = E.p.equipos.find(x => x.id === s.id); if (e && rectLibreE(e)) { const Q = tamEquipoPx(E.p, e), w = Q.w / 2, h = Q.h / 2;
    const i = [[-1, -1], [1, -1], [1, 1], [-1, 1]].findIndex(([sx, sy]) => dist([e.x + sx * w, e.y + sy * h], q) < d);
    if (i >= 0) { const [sx, sy] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i], a = (e.ang || 0) * Math.PI / 180, R = v => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
      const o = R([-sx * w, -sy * h]); return { rect: e, fijo: [e.x + o[0], e.y + o[1]], a, mmPx: Q.md.w / Q.w }; } } }
  // sin escala, las esquinas de un equipo lo agrandan o achican
  if (s.t === 'equipo' && !escala(E.p)) { const e = E.p.equipos.find(x => x.id === s.id); if (e && !rectLibreE(e)) { const Q = tamEquipoPx(E.p, e), w = Math.max(Q.w, 12 / E.V.k) / 2, h = Math.max(Q.h, 12 / E.V.k) / 2;
    if ([[-w, -h], [w, -h], [w, h], [-w, h]].some(v => dist([e.x + v[0], e.y + v[1]], q) < d)) return { eq: e, d0: Math.max(dist([e.x, e.y], q), 1e-6), f0: e.f || 1 }; } }
  if (s.t === 'ref' && E.p.ref) { if (dist(E.p.ref.a, q) < d) return { obj: E.p.ref, k: 'a' }; if (dist(E.p.ref.b, q) < d) return { obj: E.p.ref, k: 'b' }; }
  return null;
}
const listaEtq = of => of === 'equipo' ? E.p.equipos : of === 'string' ? E.p.strings : of === 'incl' ? E.p.roofs : of === 'inclb' ? E.p.roofs.flatMap(r => r.bloques || []) : of === 'zona' ? E.p.zonas : of === 'muro' ? itemsMuro(E.p) : E.p.rutas;
const itemsMuro = p => (p.muro?.items || []).filter(i => i.k !== 'zona');
const duenoEtq = s => s && s.t === 'etq' ? listaEtq(s.of).find(x => idEtq(s.of, x) === s.id) : null;
function etqEn(q) { const sq = aPant(q); return [...(E.hits || [])].reverse().find(h => h.t === 'etq' && sq[0] >= h.caja[0] && sq[0] <= h.caja[2] && sq[1] >= h.caja[1] && sq[1] <= h.caja[3]); }
function objetoEn(q) {
  if (E.step === 'etiquetas') { const et = etqEn(q); if (et) return { t: 'etq', of: et.of, id: et.id };
    if (norteEn(q)) return { t: 'norte' }; const dt = detEn(q); if (dt) return { t: 'det', id: dt.id }; const tx = textoEn(q) || lineaGuiaEn(q); if (tx) return { t: 'texto', id: tx.id }; const ct = cotaEn(q); if (ct) return { t: 'cota', id: ct.id }; const fm = E.capas.has('figuras') && formaEn(q); if (fm) return { t: 'forma', id: fm.id }; const me = E.capas.has('medidas') && medidaEn(q); return me ? { t: 'medida', id: me.id } : null; }
  const et = etqEn(q); if (et && ((et.of === 'equipo' && E.capas.has('equipos')) || (et.of === 'ruta'))) return { t: 'etq', of: et.of, id: et.id };
  if (E.capas.has('textos') && norteEn(q)) return { t: 'norte' };
  const dt = E.capas.has('textos') && detEn(q); if (dt) return { t: 'det', id: dt.id };
  const tx = E.capas.has('textos') && (textoEn(q) || lineaGuiaEn(q)); if (tx) return { t: 'texto', id: tx.id };
  const ct = E.capas.has('cotas') && cotaEn(q); if (ct) return { t: 'cota', id: ct.id };
  const fm = E.capas.has('figuras') && formaEn(q); if (fm) return { t: 'forma', id: fm.id };
  const eq = E.capas.has('equipos') && equipoEn(q); if (eq) return { t: 'equipo', id: eq.id };
  const rt = E.capas.has('canal') && rutaEn(q); if (rt) return { t: 'ruta', id: rt.id };
  const me = E.capas.has('medidas') && medidaEn(q); if (me) return { t: 'medida', id: me.id };   // al final: si va sobre un tubo, el clic toma el tubo
  if (E.step === 'elementos' || E.step === 'techos') { const z = E.capas.has('zonas') && zonaEn(q); if (z) return { t: 'zona', id: z.id }; }
  if (E.step === 'escala' && !(escMuro() && modoEscMuro() === 'esquinas') && E.p.ref && distSeg(q, E.p.ref.a, E.p.ref.b) < tol()) return { t: 'ref' };
  const fg = E.capas.has('paneles') && figEn(q); if (fg) return { t: 'fig', id: fg.id };
  const r = E.capas.has('techos') && techoEn(q); if (r && E.step !== 'equipos') return { t: 'roof', id: r.id };
  return null;
}

/* ---------- Puntero ---------- */
function down(ev) {
  cerrarRapido();
  const cv = $('#cv'); try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* evento sintético */ } cv.focus({ preventScroll: true });
  const sp = ptEv(ev); E.mouse = sp;
  if (ev.button === 1 || E.tool === 'pan' || E.espacio) { E.D = { kind: 'pan', s: sp, o: [E.V.ox, E.V.oy], tras: E.D?.sigue ? E.D : null }; return; }
  if (ev.button !== 0) return;
  if (E.D?.sigue) { E.D.sigue = false; return; }   // segundo clic de Mover: queda ahí al soltar
  if (Date.now() - (E.tSalto || 0) < 450) return;   // segundo clic de un doble clic que ya cambió de pestaña: no debe editar nada ahí
  const q = cursorFoto(), raw = aFoto(...sp), p = E.p;
  E.clic = (E.tool === 'sel' || E.tool === 'zona') && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey ? { s: sp, q: raw, r: (ev.pointerType === 'touch' ? 22 : 11) / E.V.k, step: E.step, hist: E.hist.at(-1) } : null;
  if (E.tool === 'sel' && !suma(ev)) {   // la punta de un texto con línea y las esquinas de lo elegido, antes que lo que esté debajo
    const t = guiaEn(raw), g = t ? { obj: t, k: 'guia' } : enMuro() ? gripEn(raw) : null;
    if (g) { if (t) { ponerSel({ t: 'texto', id: t.id }); panel(); } antes(); E.D = { kind: 'grip', gr: g, first: false }; dibujarTodo(); return; }
  }
  if ((enMuro() && (E.tool === 'sel' || HERR_MURO.test(E.tool))) || (escMuro() && E.tool === 'mcal')) {   // muro: primero textos, cotas y figuras de la hoja; después los equipos
    const o = E.tool === 'sel' ? objetoEn(raw) : null, r = (ev.pointerType === 'touch' ? 22 : 11) / E.V.k;
    if (E.tool === 'sel' && enMuro()) {   // varios a la vez: equipos y tubos del muro junto con textos, cotas y figuras
      const idM = !o || ['forma', 'medida'].includes(o.t) ? MV.grupo.en(raw, r) : null, x = idM != null ? { t: 'muro', id: idM } : o;
      if (suma(ev)) { if (x && x.t !== 'norte' && x.t !== 'det') ponerSel(alternarSel(selActual(), x)); else if (!x) E.D = { kind: 'ventanaSel', a: raw, b: raw, sumar: true }; panel(); dibujarTodo(); return; }
      if (x && E.sel?.t === 'multi' && enMulti(x)) { E.D = { kind: 'mover', a: raw, last: raw, first: true }; return; }
      if (!x && !MV.agarra(raw, r)) { ponerSel(null); E.D = { kind: 'ventanaSel', a: raw, b: raw }; panel(); dibujarTodo(); return; }   // vacío: recuadro (para correr la vista: botón del medio, espacio o la mano)
    }
    if (o && !(['forma', 'medida'].includes(o.t) && MV.agarra(raw, r))) MV.limpiar();
    else { E.sel = null; const prev = snap(); E.D = { kind: 'muro', s: sp, q: raw, prev, arr: MV.agarra(raw, r), o: [E.V.ox, E.V.oy], mov: false }; panel(); dibujarTodo(); return; }
  }
  E.dyn = null;   // el punto ya se tomó con lo que estaba fijo; el tramo siguiente parte libre
  // Herramientas de dibujo
  if (E.tool === 'ref') { if (!E.temp) { E.temp = { tipo: 'linea', a: q }; prompt('Precise el segundo punto de la referencia:'); } else { antes(); p.ref = { a: E.temp.a, b: q, mm: p.ref && !p.ref.dron && p.ref.mm || null }; E.temp = null; E.tool = 'sel'; E.sel = { t: 'ref' }; despues(); render(); pedirMedidaRef(); } return; }
  // Medir distancia (DIST): dos clics, no deja nada dibujado
  if (E.tool === 'medir') {
    if (!E.temp) { E.temp = { tipo: 'linea', a: q }; prompt('DIST  Precise el segundo punto:'); }
    else { const L = largoReal(p, E.temp.a, q); E.temp = null;
      const txt = L != null ? `Distancia = ${fmt(L / 1000, 3)} m` : 'Esta hoja no tiene escala: no se puede medir'; log(`DIST  ${txt}`); toast(txt); prompt('DIST  Precise el primer punto (Esc para terminar):'); }
    dibujarTodo(); return; }
  if (E.tool === 'medcan') {
    if (!E.temp) { E.capas.add('medidas'); E.temp = { tipo: 'poly', pts: [q], col: '#FFFFFF' }; prompt('MEDIR CANALIZACIÓN  Precise el siguiente punto (Enter o doble clic termina):'); } else E.temp.pts.push(q);
    dibujarTodo(); return; }
  if (E.tool === 'mover') { downMover(raw, ev); return; }
  if (E.tool === 'cortar') { cortarEn(raw, ev.shiftKey); dibujarTodo(); return; }
  if (E.tool === 'cota') { if (!E.temp) { E.temp = { tipo: 'linea', a: q }; prompt('COTA  Precise el segundo punto:'); } else { antes(); const c = { id: uid('c'), a: E.temp.a, b: q }; p.cotas.push(c); E.temp = null; E.sel = { t: 'cota', id: c.id }; despues();
      if (largoReal(p, c.a, c.b) != null) { log(`COTA  ${fmt(largoReal(p, c.a, c.b) / 1000, 2)} m`); prompt('COTA  Precise el primer punto (Esc para terminar):'); }
      else { E.esperando = 'cota'; prompt('COTA  Medida en metros (o un texto; Enter la deja con «?»):'); setTimeout(() => $('#cmdIn')?.focus(), 0); } } dibujarTodo(); return; }
  if (E.tool === 'guia') {
    const ancla = puntoSobreElemento(raw) || q;
    if (!E.temp) { E.temp = { tipo: 'linea', a: ancla }; prompt('REFERENCIA  Clic donde va el texto:'); dibujarTodo(); return; }
    const s = window.prompt('Texto de la referencia:'); const a = E.temp.a; E.temp = null; prompt('Comando:');
    if (s) { antes(); const t = { id: uid('x'), p: q, s, ...altoNuevo(), guia: a }; p.textos.push(t); E.sel = { t: 'texto', id: t.id }; E.tool = 'sel'; despues(); render(); } else dibujarTodo();
    return;
  }
  if (E.tool === 'texto') { const s = window.prompt('Texto:'); if (s) { antes(); const t = { id: uid('x'), p: q, s, ...altoNuevo() }; p.textos.push(t); E.sel = { t: 'texto', id: t.id }; E.tool = 'sel'; despues(); render(); } return; }
  if (E.tool === 'detalle') {
    if (!E.temp) { E.temp = { tipo: 'linea', a: q }; prompt('DETALLE  Clic donde va la burbuja:'); dibujarTodo(); return; }
    antes(); const d = { id: uid('d'), c: E.temp.a, p: q, R: Math.round((p.w || 1000) * .1), z: 3 }; (p.detalles ||= []).push(d); p.detalles = p.detalles;
    E.temp = null; E.sel = { t: 'det', id: d.id }; E.tool = 'sel'; prompt('Comando:'); despues(); render(); return; }
  if (E.tool === 'pendiente') {
    const r = p.roofs.find(x => x.id === E.pendRoof);
    if (!r) { E.tool = 'sel'; render(); return; }
    if (!E.temp) { E.temp = { tipo: 'linea', a: q }; prompt('PENDIENTE  Clic en lo bajo del techo (o escribe el ángulo con Tab):'); dibujarTodo(); return; }
    if (dist(E.temp.a, q) * E.V.k < 3) return;
    antes(); r.bajaAng = Math.round(anguloDe(E.temp.a, q) * 100) / 100; delete r.baja; E.temp = null; E.tool = 'sel'; E.sel = { t: 'roof', id: r.id };
    log(`PENDIENTE  baja hacia ${fmt(r.bajaAng, 2)}°`); prompt('Comando:'); despues(); render(); return;
  }
  if (E.tool === 'norte') { antes(); p.norte = { x: q[0], y: q[1], ang: p.norte ? p.norte.ang : 0 }; E.sel = { t: 'norte' }; E.tool = 'sel'; despues(); render(); return; }
  if (E.tool === 'figura') {
    const N = NOMBRE_FORMA[E.figK].toUpperCase();
    if (['rect', 'circ'].includes(E.figK)) { if (!E.temp) { E.temp = { tipo: 'linea', a: q }; prompt(E.figK === 'circ' ? `${N}  Clic en el borde (o escribe el radio en metros):` : `${N}  Precise la esquina opuesta:`); } else nuevaForma([E.temp.a, q]); dibujarTodo(); return; }
    if (!E.temp) { E.temp = { tipo: 'poly', pts: [q], col: E.figCol, dash: E.figDash ? [10, 6] : [] }; prompt(`${N}  Precise el siguiente punto (Enter o doble clic termina):`); }
    else if (E.figK === 'poly' && E.temp.pts.length >= 3 && dist(aPant(E.temp.pts[0]), sp) < 10) terminar();
    else E.temp.pts.push(q);
    dibujarTodo(); return;
  }
  if (E.tool === 'roof') {
    if (!E.temp) { if (!q) return; E.temp = { tipo: 'poly', pts: [q], col: '#FFFFFF' }; prompt('TECHO  Precise el siguiente punto o [Cerrar] (Enter cierra):'); }
    else if (E.temp.pts.length >= 3 && dist(aPant(E.temp.pts[0]), sp) < 10) cerrarTecho();
    else E.temp.pts.push(q);
    dibujarTodo(); return;
  }
  if (E.tool === 'figpan') {
    if (!E.temp) { E.temp = { tipo: 'poly', pts: [q], col: '#2FD06B' }; prompt(E.figForma === 'poly' ? 'PANELES  Precise el siguiente punto (Enter cierra):' : 'PANELES  Esquinas en orden: arriba-izq, arriba-der, abajo-der, abajo-izq'); }
    else if (E.figForma === 'poly' && E.temp.pts.length >= 3 && dist(aPant(E.temp.pts[0]), sp) < 10) cerrarFigura();
    else { E.temp.pts.push(q); if (E.figForma !== 'poly' && E.temp.pts.length === 4) cerrarFigura(); }
    dibujarTodo(); return;
  }
  if (E.tool === 'ruta') {
    if (!E.temp) { E.temp = { tipo: 'poly', pts: [q], col: CANAL[E.rutaK].libre ? E.figCol : CANAL[E.rutaK].c, dash: CANAL[E.rutaK].libre ? (E.figDash ? [10, 6] : []) : CANAL[E.rutaK].dash }; prompt(`${CANAL[E.rutaK].corto}  Precise el siguiente punto (Enter o doble clic termina):`); }
    else E.temp.pts.push(q);   // riel y perfil a mano: clic en cada punto, Enter o doble clic termina
    dibujarTodo(); return;
  }
  if (E.tool === 'piso') { antes(); if (enMuro()) p.muro.piso = [...q]; else p.suelo = q[1]; E.tool = 'sel'; log('NIVEL DE PISO marcado'); despues(); render(); return; }
  if (E.tool === 'conjunto') { const cj = [...CONJUNTOS_INCLUIDOS, ...(E.conjuntos || [])].find(x => x.id === E.conjunto); if (!cj) return; antes();
    if (cj.vista && !p.equipos.length) p.vistaEquipos = cj.vista;
    const r = insertarConjunto(p, cj, q); E.sel = r.equipos[0] ? { t: 'equipo', id: r.equipos[0].id } : null; E.tool = 'sel'; log(`CONJUNTO  ${cj.nombre}`); despues(); render(); return; }
  if (E.tool === 'equipo') { antes(); const e = { id: uid('e'), k: E.eqK, x: q[0], y: q[1], ang: 0, modo: EQUIPOS[E.eqK]?.soloReal ? 'real' : EQUIPOS[E.eqK]?.soloRef ? 'ref' : E.eqModo || 'ref' }; if (E.eqK === 'cp' || E.eqK === 'libre') e.etq = { oculta: true }; if (E.eqK === 'libre') e.txt = 'EQUIPO'; p.equipos.push(e); E.sel = { t: 'equipo', id: e.id }; log(`EQUIPO  ${EQUIPOS[E.eqK].n}`); despues(); return; }
  if (E.tool === 'zona') { const z = zonaEn(raw); if (z) { E.sel = { t: 'zona', id: z.id }; E.D = { kind: 'mover', a: raw, last: raw, first: true }; panel(); dibujarTodo(); return; } E.D = { kind: 'nuevaZona', a: raw, b: raw }; return; }
  if (E.tool === 'str') {
    const pn = panelEn(raw);
    if (pn && !pn.off && !pn.bad) { E.D = { kind: 'clicPanel', pn, a: raw, b: raw }; }
    else E.D = { kind: 'ventana', a: raw, b: raw };
    return;
  }
  // Seleccionar · clic en la medida de un lado de lo elegido: escribir su largo y su ángulo
  const li = E.tool === 'sel' ? ladoEnPant(sp) : null; if (li != null) { editarLado(li); return; }
  const gr = gripEn(raw); if (gr) { antes(); E.D = { kind: 'grip', gr, first: false }; return; }
  // clic justo sobre el borde del techo o de los paneles elegidos: siguen elegidos (el doble clic edita ese lado)
  if (E.tool === 'sel' && E.sel && ['roof', 'fig'].includes(E.sel.t) && ladoCerca(raw) != null) { panel(); dibujarTodo(); return; }
  if (E.step === 'paneles') return downPaneles(raw, ev);
  let o = objetoEn(raw); if (o && o.t === 'roof' && E.step === 'equipos') o = null;
  const MOVIBLES = ['equipo', 'zona', 'texto', 'det', 'norte', 'ruta', 'cota', 'fig', 'etq', 'forma', 'medida'];
  if (o && E.sel && E.sel.t === 'multi' && enMulti(o) && !suma(ev)) { E.D = { kind: 'mover', a: raw, last: raw, first: true }; return; }   // mover el grupo
  if (o && suma(ev) && E.sel && MOVIBLES.includes(o.t)) { E.sel = alternarSel(E.sel, o); panel(); dibujarTodo(); return; }
  E.sel = o;
  if (o && MOVIBLES.includes(o.t)) E.D = { kind: 'mover', a: raw, last: raw, first: true };
  if (!o && E.tool === 'sel') E.D = { kind: 'ventanaSel', a: raw, b: raw, sumar: suma(ev) };
  panel(); dibujarTodo();
}
/* ---------- Mover ----------
   Lleva completo lo elegido (se toma desde cualquier punto) o, si no hay nada elegido, lo que se toca. Sirve arrastrando o con dos clics. */
function movibleEn(q, r) {
  const p = E.p, ve = c => E.capas.has(c), o = objetoEn(q), chico = o && ['forma', 'medida'].includes(o.t);
  if (o && !chico && !['zona', 'fig', 'roof'].includes(o.t)) return o;
  const m = hojaMuro() && p.muro?.cal && ve('equipos') ? MV.grupo.en(q, r) : null; if (m != null) return { t: 'muro', id: m };
  if (chico) return o;
  const eq = ve('equipos') && equipoEn(q); if (eq) return { t: 'equipo', id: eq.id };
  const rt = rutaEn(q); if (rt && ve(CANAL[rt.k]?.riel ? 'rieles' : 'canal')) return { t: 'ruta', id: rt.id };
  const z = ve('zonas') && !hojaCorta() && zonaEn(q); if (z && !z.oculta) return { t: 'zona', id: z.id };
  const f = ve('paneles') && figEn(q); if (f) return { t: 'fig', id: f.id };
  const B = E.step !== 'techos' && ve('paneles') && !hojaCorta() && bloqueEn(q); if (B && p.roofs[B.ri].modo === 'manual') return { t: 'bloque', ri: B.ri, bi: B.bi, rid: B.rid };
  const t = ve('techos') && !hojaCorta() && techoEn(q); return t ? { t: 'roof', id: t.id } : null;
}
function downMover(raw, ev) {
  const r = (ev.pointerType === 'touch' ? 22 : 11) / E.V.k; let s = selActual();
  if (suma(ev) || !s) { const o = movibleEn(raw, r);
    if (!o) { E.D = { kind: 'ventanaSel', a: raw, b: raw, sumar: suma(ev) }; return; }
    if (suma(ev) && s) { ponerSel(['roof', 'bloque', 'ref', 'norte'].includes(o.t) ? s : alternarSel(s, o)); panel(); dibujarTodo(); return; }
    ponerSel(o); s = o; panel(); }
  E.D = { kind: 'mover', a: raw, last: raw, s0: ptEv(ev), first: true, herr: true, its: s.t === 'multi' ? s.items : [s] };
  prompt('MOVER  Clic donde va (Esc cancela):'); dibujarTodo();
}
function downPaneles(raw, ev) {
  const p = E.p, act = techoAct(), B = bloqueEn(raw);
  { const o = objetoEn(raw), G = ['equipo', 'texto', 'ruta', 'cota', 'fig', 'etq', 'forma', 'medida'];   // Ctrl o Mayús + clic, y mover el grupo
    if (o && G.includes(o.t) && ev) { if (suma(ev)) { E.sel = alternarSel(E.sel, o); panel(); dibujarTodo(); return; } if (E.sel?.t === 'multi' && enMulti(o)) { E.D = { kind: 'mover', a: raw, last: raw, first: true }; return; } } }
  if (E.capas.has('textos') && norteEn(raw)) { E.sel = { t: 'norte' }; E.D = { kind: 'mover', a: raw, last: raw, first: true }; panel(); dibujarTodo(); return; }
  if (act && act.modo === 'manual') {
    if (B && E.sel && E.sel.t === 'bloque' && E.sel.ri === B.ri && E.sel.bi === B.bi) { E.D = { kind: 'moverBloque', a: raw, last: raw, first: true, B }; return; }
    if (B && p.roofs[B.ri].id === act.id) { E.sel = { t: 'bloque', ri: B.ri, bi: B.bi, rid: act.id }; E.D = { kind: 'moverBloque', a: raw, last: raw, first: true, B }; panel(); dibujarTodo(); return; }
    if (pointInPoly(raw, act.poly) && !['elementos', 'equipos'].includes(destinoDe(raw, 11 / E.V.k)?.paso)) { const s = escala(p); if (!s) return; antes(); const ang = anguloBordeCercano(act.poly, raw); act.bloques.push({ id: uid('b'), x: raw[0], y: raw[1], f: E.blk.f, c: E.blk.c, ang }); E.sel = { t: 'bloque', ri: p.roofs.indexOf(act), bi: act.bloques.length - 1, rid: act.id }; log(`BLOQUE ${E.blk.f}×${E.blk.c}`); despues(); return; }
  }
  if (act && act.modo !== 'manual' && pointInPoly(raw, act.poly)) { const pn = panelEn(raw); if (pn && pn.rid === act.id) { antes(); act.off = act.off || []; const i = act.off.indexOf(pn.key); i >= 0 ? act.off.splice(i, 1) : act.off.push(pn.key); despues(); return; } }
  const et0 = etqEn(raw), r = techoEn(raw); E.sel = et0 ? { t: 'etq', of: et0.of, id: et0.id } : r ? { t: 'roof', id: r.id } : objetoEn(raw);
  if (E.sel && ['equipo', 'texto', 'det', 'norte', 'cota', 'ruta', 'etq', 'fig', 'forma', 'medida'].includes(E.sel.t)) E.D = { kind: 'mover', a: raw, last: raw, first: true };
  if (!E.sel && E.tool === 'sel') E.D = { kind: 'ventanaSel', a: raw, b: raw, sumar: ev && suma(ev) };
  panel(); dibujarTodo();
}
function move(ev) {
  const sp = ptEv(ev); E.mouse = sp;
  const q = aFoto(...sp), s = escala(E.p), c = $('#coords');
  if (c) c.textContent = s ? `X ${fmt(q[0] * s / 1000, 2)}  Y ${fmt((E.p.h - q[1]) * s / 1000, 2)} m` : `X ${fmt(q[0], 0)}  Y ${fmt(q[1], 0)} px`;
  const D = E.D;
  if (D) {
    if (D.kind === 'muro') {
      if (!D.mov && dist(D.s, sp) > 6) { D.mov = true; if (D.arr) { E.hist.push(D.prev); if (E.hist.length > 80) E.hist.shift(); E.fut = []; } }
      if (D.mov && D.arr) MV.arrastra(q); else if (D.mov) { E.V.ox = D.o[0] - (sp[0] - D.s[0]); E.V.oy = D.o[1] - (sp[1] - D.s[1]); }
    }
    else if (D.kind === 'pan') { E.V.ox = D.o[0] - (sp[0] - D.s[0]); E.V.oy = D.o[1] - (sp[1] - D.s[1]); }
    else if (D.kind === 'grip' && D.gr.rect) {             // estirar el rectángulo: medidas nuevas en mm y centro entre las dos esquinas
      const g2 = D.gr, e = g2.rect, v = [q[0] - g2.fijo[0], q[1] - g2.fijo[1]], ca = Math.cos(-g2.a), sa = Math.sin(-g2.a), l = [v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca];
      if (simboloCuadrado(E.p, e)) {                          // símbolo: cuadrado, el lado mayor manda
        const lado = Math.max(Math.abs(l[0]), Math.abs(l[1])), l2 = [Math.sign(l[0] || 1) * lado, Math.sign(l[1] || 1) * lado], c2 = Math.cos(g2.a), s2 = Math.sin(g2.a), w2 = [l2[0] * c2 - l2[1] * s2, l2[0] * s2 + l2[1] * c2];
        e.mw = e.mh = Math.max(40, Math.round(lado * g2.mmPx)); e.x = g2.fijo[0] + w2[0] / 2; e.y = g2.fijo[1] + w2[1] / 2;
      } else { e.mw = Math.max(20, Math.round(Math.abs(l[0]) * g2.mmPx)); e.mh = Math.max(20, Math.round(Math.abs(l[1]) * g2.mmPx)); e.x = g2.fijo[0] + v[0] / 2; e.y = g2.fijo[1] + v[1] / 2; } }
    else if (D.kind === 'grip' && D.gr.esqMed) {            // esquina suelta del medidor: corrimiento en fracción del ancho / alto
      const g2 = D.gr, e = g2.esqMed, v = [q[0] - e.x, q[1] - e.y], ca = Math.cos(-g2.a), sa = Math.sin(-g2.a), l = [v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca];
      const [sx, sy] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][g2.i], esq = e.esq || [[0, 0], [0, 0], [0, 0], [0, 0]];
      esq[g2.i] = [Math.round((l[0] - sx * g2.w / 2) / g2.w * 1000) / 1000, Math.round((l[1] - sy * g2.h / 2) / g2.h * 1000) / 1000]; e.esq = esq; }
    else if (D.kind === 'grip' && D.gr.etqPunta) { const qq = cursorFoto(); D.gr.etqPunta.ax = qq[0] - D.gr.ancla[0]; D.gr.etqPunta.ay = qq[1] - D.gr.ancla[1]; }
    else if (D.kind === 'grip' && D.gr.eq) { const e = D.gr.eq; e.f = Math.max(.1, Math.min(20, Math.round(D.gr.f0 * dist([e.x, e.y], q) / D.gr.d0 * 100) / 100)); }
    else if (D.kind === 'grip') { const qq = cursorFoto(); if (D.gr.arr) D.gr.arr[D.gr.i] = qq; else D.gr.obj[D.gr.k] = qq; recalcular(); }
    else if (D.kind === 'mover' || D.kind === 'moverBloque') {
      if (D.herr && D.first && dist(D.s0, sp) < 4) { dibujarTodo(); return; }   // el pulso del clic todavía no mueve
      const h = D.herr && E.orto ? (Math.abs(q[0] - D.a[0]) > Math.abs(q[1] - D.a[1]) ? [q[0], D.a[1]] : [D.a[0], q[1]]) : q;   // ORTO: solo horizontal o vertical
      const dx = h[0] - D.last[0], dy = h[1] - D.last[1]; if (!dx && !dy) { dibujarTodo(); return; }
      if (D.first) { antes(); D.first = false; } D.last = h; moverSel(dx, dy, D); recalcular();
    }
    else if (D.kind === 'nuevaZona' || D.kind === 'ventana' || D.kind === 'ventanaSel' || D.kind === 'clicPanel') { D.b = q; if (D.kind === 'clicPanel' && dist(aPant(D.a), sp) > 6) D.kind = 'ventana'; }
  }
  // cursor del sistema según lo que hay debajo
  const cv = $('#cv'); cv.style.cursor = E.tool === 'pan' || (D && D.kind === 'pan') ? 'grab' : 'none';
  dibujarTodo();
}
function up(ev) { const c = E.clic; E.clic = null; soltar(ev); if (E && c && ev.type === 'pointerup' && dist(c.s, ptEv(ev)) < 5 && c.step === E.step && c.hist === E.hist.at(-1)) saltarA(c); }
/* ---------- Clic en algo del dibujo → su pestaña ----------
   Un clic sin arrastrar lleva al paso donde se edita: elementos, paneles, o equipos y canalización, y lo deja elegido.
   Textos, cotas y etiquetas no cambian de pestaña. En Techos los paneles tampoco (tapan el techo que se quiere elegir) y en Strings se asignan. */
function destinoDe(q, r) {
  const p = E.p, ve = c => E.capas.has(c), o = objetoEn(q); if (o && ['etq', 'norte', 'det', 'texto', 'cota', 'forma', 'medida', 'ref'].includes(o.t)) return null;
  const tx = textoRapido(aPant(q)); if (tx && !tx.strAct) return null;   // un texto o medida: se edita con doble clic
  const eq = ve('equipos') && equipoEn(q); if (eq) return { paso: 'equipos', sel: { t: 'equipo', id: eq.id } };
  if (hojaMuro() && p.muro?.cal && ve('equipos') && MV.hay(q, r)) return { paso: 'equipos', muro: true };
  const rt = rutaEn(q), riel = rt && CANAL[rt.k]?.riel; if (rt && ve(riel ? 'rieles' : 'canal')) return { paso: riel ? 'paneles' : 'equipos', sel: { t: 'ruta', id: rt.id } };
  if (!['techos', 'strings'].includes(E.step)) {
    const fg = ve('paneles') && figEn(q); if (fg) return { paso: 'paneles', sel: { t: 'fig', id: fg.id } };
    const pn = ve('paneles') && !hojaCorta() && panelEn(q); if (pn && !pn.off && !pn.bad) { const B = bloqueEn(q); return { paso: 'paneles', sel: B && p.roofs[B.ri].modo === 'manual' ? { t: 'bloque', ri: B.ri, bi: B.bi, rid: B.rid } : { t: 'roof', id: pn.rid } }; }
  }
  const z = ve('zonas') && !hojaCorta() && zonaEn(q); if (z && !z.oculta) return { paso: 'elementos', sel: { t: 'zona', id: z.id } };
  return null;
}
function saltarA(c) {
  if (esPagina() || (E.tool !== 'sel' && E.tool !== 'zona')) return;
  const d = destinoDe(c.q, c.r); if (!d || d.paso === E.step || !pasosVisibles().some(([k]) => k === d.paso)) return;
  irPaso(d.paso); E.tool = 'sel'; E.tSalto = Date.now(); E.sel = d.muro ? null : d.sel;
  if (d.muro) { MV.agarra(c.q, c.r); MV.suelta(); }
  render(); pista();
}
function soltar(ev) {
  const D = E.D; E.D = null; if (!D) return;
  if (D.kind === 'pan' && D.tras) { E.D = D.tras; return; }   // se corrió la vista a medio mover: sigue moviendo
  if (D.herr) { if (D.first && !D.soltado) { D.sigue = D.soltado = true; E.D = D; return; } finMover(D); return; }
  const p = E.p;
  if (D.kind === 'muro') {
    if (D.mov) { MV.suelta(); if (D.arr) despues(); else dibujarTodo(); return; }
    if (MV.toca(D.q)) { E.hist.push(D.prev); if (E.hist.length > 80) E.hist.shift(); E.fut = []; despues(); } else { panel(); dibujarTodo(); } pista(); return; }
  if (D.kind === 'nuevaZona') {
    const z = zonaDeArrastre(D.a, D.b);
    if (z.w * E.V.k > 6 && z.h * E.V.k > 6) { antes(); z.id = uid('z'); p.zonas.push(z); E.sel = { t: 'zona', id: z.id }; log(`ZONA  ${ZONAS[z.k].n}`); despues(); }
    else { E.sel = null; panel(); dibujarTodo(); }
    return;
  }
  if (D.kind === 'clicPanel') { asignarPaneles([D.pn.key], ev.shiftKey); return; }
  if (D.kind === 'ventanaSel') { seleccionarVentana(D); return; }
  if (D.kind === 'ventana') {
    const x0 = Math.min(D.a[0], D.b[0]), x1 = Math.max(D.a[0], D.b[0]), y0 = Math.min(D.a[1], D.b[1]), y1 = Math.max(D.a[1], D.b[1]), cruce = D.b[0] < D.a[0];
    const dentro = pn => cruce ? pn.q.some(v => v[0] >= x0 && v[0] <= x1 && v[1] >= y0 && v[1] <= y1) || pointInPoly([x0, y0], pn.q) : pn.q.every(v => v[0] >= x0 && v[0] <= x1 && v[1] >= y0 && v[1] <= y1);
    const keys = E.R.validos.filter(dentro).map(pn => pn.key);
    if (keys.length) asignarPaneles(keys, ev.shiftKey, true); else dibujarTodo();
    return;
  }
  if (D.kind === 'grip' || D.kind === 'mover' || D.kind === 'moverBloque') { if (D.kind !== 'grip' && D.first) { panel(); dibujarTodo(); return; } if (D.kind === 'mover' && idsMuro().length) MV.grupo.acomoda(); despues(); }
  dibujarTodo();
}
/* Queda ahí; la herramienta sigue activa para mover otra cosa */
function finMover(D) {
  if (!D.first && D.its.some(x => x.t === 'muro')) MV.grupo.acomoda();
  ponerSel(null); prompt('MOVER  Clic en lo que se mueve (Esc para terminar):'); if (D.first) { panel(); dibujarTodo(); return; }
  log(`MOVER  ${D.its.length} objeto${D.its.length === 1 ? '' : 's'}`); despues();
}
function wheel(ev) { ev.preventDefault(); const sp = ptEv(ev); zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15, sp[0], sp[1]); }
function dbl(ev) { if (Date.now() - (E.tSalto || 0) < 700) return; if (['ruta', 'figura', 'medcan'].includes(E.tool) && E.temp && E.temp.pts) { E.temp.pts.pop(); terminar(); return; } if (E.temp) return;
  if (enMuro()) { if (E.tool.startsWith('mcan:')) { MV.terminaTrazo(); return; } const s0 = ptEv(ev); if (E.tool === 'sel' && !E.sel && !textoRapido(s0) && MV.doblar(aFoto(...s0), 11 / E.V.k)) return; }
  const sp = ptEv(ev), li = E.tool === 'sel' && !textoRapido(sp) ? ladoCerca(aFoto(...sp)) : null;
  if (li != null) editarLado(li); else editarRapido(sp); }
/* ---------- Edición rápida: doble clic sobre cualquier texto o número del dibujo ----------
   Abre un cuadrito junto al texto con el texto y su tamaño. Enter guarda · Esc cancela · vacío = valor automático.
   Reutiliza los campos del panel (aplicar), así queda igual que editarlo desde la derecha. */
function textoRapido(sp) {
  const p = E.p, h = [...(E.hits || [])].reverse().find(x => (x.t === 'etq' || x.t === 'txt') && sp[0] >= x.caja[0] && sp[0] <= x.caja[2] && sp[1] >= x.caja[1] && sp[1] <= x.caja[3]);
  const pc = (campo, val, min, max) => ({ campo, val: Math.round((val || 1) * 100), min, max, u: ' %' });
  if (h && h.t === 'etq') { const ow = duenoEtq({ t: 'etq', of: h.of, id: h.id }); if (!ow) return null;
    return { sel: { t: 'etq', of: h.of, id: h.id }, titulo: 'Etiqueta', txt: h.txt, propio: h.of === 'equipo' ? ow.rotulo : ow.etqTxt, campo: 'etq.txt', fijo: !!(ow.etq && ow.etq.fijo), movida: !!ow.etq && (ow.etq.dx != null || ow.etq.ax != null), tam: pc('etq.tam', ow.etq && ow.etq.tam, 20, 1000) }; }
  if (h && h.k === 'cota') { const c = p.cotas.find(x => x.id === h.id); if (!c) return null;
    return { sel: { t: 'cota', id: c.id }, titulo: 'Cota', txt: h.txt, propio: c.txt, campo: 'cota.txt', tam: pc('cota.tam', c.tam, 20, 500), nota: largoReal(p, c.a, c.b) != null ? 'Vacío = la medida real.' : 'En metros (o un texto).' }; }
  if (h && (h.k === 'medW' || h.k === 'medH')) { const e = p.equipos.find(x => x.id === h.id); if (!e) return null;
    return { sel: { t: 'equipo', id: e.id }, titulo: h.k === 'medW' ? 'Medida del ancho' : 'Medida del alto', txt: h.txt, propio: e[h.k], campo: 'eq.' + h.k, tam: pc('eq.tamMed', e.tamMed, 30, 400), nota: 'Solo cambia lo escrito; vacío = la medida del equipo. «Quitar cota» saca solo esta cota, no el equipo.', quitaMed: h.k === 'medW' ? 'w' : 'h' }; }
  if (h && h.k === 'strnum') { const st = p.strings.find(x => x.id === h.id); if (!st) return null;
    return { sel: null, strAct: st.id, titulo: 'Número del string', txt: h.txt, propio: st.numTxt, campo: 'str.numTxt', tam: pc('str.tamNum', st.tamNum, 40, 250), nota: 'Se aplica a todos los paneles del string.' }; }
  if (h && h.k === 'det') { const d = (p.detalles || []).find(x => x.id === h.id); if (!d) return null;
    return { sel: { t: 'det', id: d.id }, titulo: 'Rótulo de la burbuja', txt: h.txt, propio: d.rot, campo: 'det.rot', tam: pc('det.tamRot', d.tamRot, 30, 400), nota: 'Vacío = el aumento o la escala automática.' }; }
  if (h && h.k === 'piso') return { sel: null, titulo: 'Nivel de piso', txt: h.txt, propio: p.pisoTxt, campo: 'hoja.pisoTxt', tam: pc('hoja.pisoTam', p.pisoTam, 30, 400) };
  const t = textoEn(aFoto(...sp)); if (t) return { sel: { t: 'texto', id: t.id }, titulo: 'Texto', txt: t.s, propio: t.s, multi: true, campo: 'tx.s', color: t.c || '', giro: t.guia ? null : Math.round(t.ang || 0), guia: !!t.guia,
    tam: escala(p) ? { campo: 'tx.h', val: fmt((t.h || 400) / 1000, 2), num: true, u: 'm' } : pc('tx.f', t.f, 20, 600) };
  return null;
}
function cerrarRapido() { const d = $('#editRap'); if (d) { const f = d._alCerrar; d._alCerrar = null; d.remove(); if (f) f(); } }

/* ---------- Largo y ángulo de cada lado de una figura ya dibujada ----------
   Con una figura, línea, canalización, techo o paneles a mano elegidos, cada lado muestra su largo. Clic en esa medida
   (o doble clic sobre el lado) abre un cuadrito con el largo y el ángulo: Tab pasa de uno al otro, Enter aplica.
   El inicio del lado queda fijo. La manera de cambiarlo (estirar o solo la esquina) está en js/lados.js. */
function ladosDe(s) {
  const p = E.p; if (!s) return null;
  if (s.t === 'forma') { const f = (p.figuras || []).find(x => x.id === s.id); if (!f || f.f === 'circ' || f.pts.length < 2) return null;
    return { obj: f, pts: f.f === 'rect' ? rectDe(f.pts[0], f.pts[1]) : f.pts, cerrada: esCerrada(f), nombre: NOMBRE_FORMA[f.f] }; }
  if (s.t === 'ruta') { const r = p.rutas.find(x => x.id === s.id); return r && r.pts.length >= 2 ? { obj: r, pts: r.pts, cerrada: false, nombre: 'Línea' } : null; }
  if (s.t === 'roof') { const r = p.roofs.find(x => x.id === s.id); return r && r.closed && r.poly.length >= 3 ? { obj: r, pts: r.poly, cerrada: true, techo: true, nombre: 'Techo' } : null; }
  if (s.t === 'fig') { const f = (p.figPaneles || []).find(x => x.id === s.id); return f && f.pts.length >= 3 ? { obj: f, pts: f.pts, cerrada: true, nombre: 'Paneles' } : null; }
  return null;
}
const nLados = L => L.cerrada ? L.pts.length : L.pts.length - 1;
function ladosUI(g) {
  E.ladosHit = [];
  if (E.tool !== 'sel' || E.D || E.temp || !E.capas) return;
  const L = ladosDe(E.sel); if (!L) return;
  const s = escala(E.p), P = L.pts, n = P.length, c = L.cerrada ? aPant(centroid(P)) : null, ed = E.ladoEd;
  g.save(); g.font = "11px 'Archivo Narrow', Arial"; g.textBaseline = 'middle'; g.textAlign = 'left';   // sin esto hereda la alineación del último texto dibujado y la medida se sale de su recuadro
  for (let i = 0; i < nLados(L); i++) {
    const A = aPant(P[i]), B = aPant(P[(i + 1) % n]), lp = dist(A, B), editando = ed && ed.i === i;
    if (editando) { g.strokeStyle = '#FAB704'; g.lineWidth = 3; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); g.fillStyle = '#FAB704'; g.beginPath(); g.arc(A[0], A[1], 4, 0, Math.PI * 2); g.fill(); }
    if (lp < 28 && !editando) continue;
    const txt = s ? `${fmt(dist(P[i], P[(i + 1) % n]) * s / 1000, 2)} m` : `${fmt(anguloDe(P[i], P[(i + 1) % n]), 1)}°`;
    let nx = -(B[1] - A[1]) / (lp || 1), ny = (B[0] - A[0]) / (lp || 1);   // normal del lado; en una figura cerrada, hacia afuera
    const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; if (c && (M[0] - c[0]) * nx + (M[1] - c[1]) * ny < 0) { nx = -nx; ny = -ny; }
    const w = g.measureText(txt).width + 8, h = 15, x = M[0] + nx * 13 - w / 2, y = M[1] + ny * 13 - h / 2;
    g.fillStyle = editando ? '#FAB704' : 'rgba(61,123,255,.92)'; g.fillRect(x, y, w, h);
    g.fillStyle = editando ? '#111' : '#fff'; g.fillText(txt, x + 4, y + h / 2 + .5);
    E.ladosHit.push({ i, caja: [x, y, x + w, y + h] });
  }
  g.restore();
}
/* En el paso Techos, una flecha sobre cada techo inclinado: hacia dónde baja (solo en pantalla) */
function flechasPendiente(g) {
  if (E.step !== 'techos' || !E.capas.has('techos')) return;
  E.p.roofs.forEach(r => { if (!r.closed || !r.incl || r.poly.length < 3) return;
    const A = dirBaja(r).ang * Math.PI / 180, c = aPant(centroid(r.poly)), sel = E.sel && E.sel.t === 'roof' && E.sel.id === r.id, L = 26;
    const u = [Math.cos(A), -Math.sin(A)], a = [c[0] - u[0] * L, c[1] - u[1] * L + 16], b = [c[0] + u[0] * L, c[1] + u[1] * L + 16], n = [-u[1], u[0]];
    g.save(); g.strokeStyle = sel ? '#FAB704' : 'rgba(255,255,255,.85)'; g.fillStyle = g.strokeStyle; g.lineWidth = 2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0] - u[0] * 6, b[1] - u[1] * 6); g.stroke();
    g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - u[0] * 10 + n[0] * 5, b[1] - u[1] * 10 + n[1] * 5); g.lineTo(b[0] - u[0] * 10 - n[0] * 5, b[1] - u[1] * 10 - n[1] * 5); g.closePath(); g.fill(); g.restore(); });
}
const ladoEnPant = sp => { const h = (E.ladosHit || []).find(x => sp[0] >= x.caja[0] && sp[0] <= x.caja[2] && sp[1] >= x.caja[1] && sp[1] <= x.caja[3]); return h ? h.i : null; };
function ladoCerca(q) {
  const L = ladosDe(E.sel); if (!L) return null; const n = L.pts.length; let best = tol(), bi = null;
  for (let i = 0; i < nLados(L); i++) { const d = distSeg(q, L.pts[i], L.pts[(i + 1) % n]); if (d < best) { best = d; bi = i; } }
  return bi;
}
/* Aplica el cambio al objeto: rectángulo que se gira o pierde una esquina pasa a figura libre; el techo gira sus paneles */
function aplicarLado(L, i, largoPx, ang, modo) {
  const o = L.obj, r = cambiarLado(L.pts, i, L.cerrada, { largo: largoPx, ang, modo }), P = r.pts;
  if (L.cerrada && seCruza(P)) return 'La figura quedaría cruzada sobre sí misma: usa un largo distinto o «Solo la esquina».';
  if (o.f === 'rect') { const recto = Math.abs(P[0][1] - P[1][1]) < 1e-6 && Math.abs(P[1][0] - P[2][0]) < 1e-6 && Math.abs(P[2][1] - P[3][1]) < 1e-6 && Math.abs(P[3][0] - P[0][0]) < 1e-6;
    if (recto) o.pts = [P[0], P[2]]; else { o.f = 'poly'; o.pts = P; } }
  else if (L.techo) {
    o.poly = P;
    if (r.giro) { const a = L.pts[i], n180 = v => { let x = ((v + 90) % 180 + 180) % 180 - 90; return Math.round(x * 100) / 100; };
      o.ang = n180((o.ang || 0) - r.giro);   // r.ang y b.ang van en grados de la hoja (Y hacia abajo): el giro en pantalla es al revés
      (o.bloques || []).forEach(b => { const q = girarPunto([b.x, b.y], a, r.giro); b.x = q[0]; b.y = q[1]; if (b.ang != null) b.ang = n180(b.ang - r.giro); }); }
  }
  else o.pts = P;
  return '';
}
function editarLado(i) {
  const L = ladosDe(E.sel); if (!L || i == null || i >= nLados(L)) return;
  cerrarRapido();
  const p = E.p, sc = escala(p), o = L.obj, o0 = clone(o), n = L.pts.length, a = L.pts[i], b = L.pts[(i + 1) % n];
  const L0 = dist(a, b), A0 = anguloDe(a, b), reponer = () => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, clone(o0)); };
  E.ladoModo ||= 'estirar'; E.ladoEd = { i };
  const notaModo = m => L.cerrada ? (m === 'estirar' ? `Se estira toda la figura en la dirección del lado (como ESTIRAR de AutoCAD)${o.f === 'rect' ? ': sigue siendo rectángulo' : ''}. El ángulo gira la figura entera desde el inicio del lado (punto amarillo).` : 'Solo se mueve la esquina final del lado; el lado siguiente se ajusta.')
    : (m === 'estirar' ? 'El resto de la línea se mueve y gira con este tramo, sin cambiar su forma.' : 'Solo se mueve el punto final del tramo; el tramo siguiente se ajusta.');
  const div = document.createElement('div'); div.id = 'editRap'; div.className = 'edit-rap edit-lado';
  div.innerHTML = `<b>${esc(L.nombre)} · lado ${i + 1} de ${nLados(L)}</b>
    <div class="row er-lado"><label class="f"><span>Largo</span><span class="fi"><input class="in" data-k="L" inputmode="decimal" autocomplete="off" value="${sc ? numTxt(L0 * sc / 1000, 3) : ''}" ${sc ? '' : 'disabled placeholder="sin escala"'}><em>m</em></span></label>
      <label class="f"><span>Ángulo</span><span class="fi"><input class="in" data-k="A" inputmode="decimal" autocomplete="off" value="${numTxt(A0, 2)}"><em>°</em></span></label></div>
    <div class="seg er-modo" role="group">${[['estirar', L.cerrada ? 'Estirar la figura' : 'Mover el resto'], ['esquina', 'Solo la esquina']].map(([k, t]) => `<button type="button" data-modo="${k}" aria-pressed="${E.ladoModo === k}">${t}</button>`).join('')}</div>
    <p class="mut er-nota">${notaModo(E.ladoModo)}</p><p class="mut er-err" hidden></p>
    <p class="mut">Tab cambia entre largo y ángulo · Enter aplica · Esc cancela. Ángulo como en AutoCAD: 0° a la derecha, en contra del reloj.</p>
    <div class="row"><button class="btn sm pri" data-er="ok">Aplicar (Enter)</button><button class="btn sm" data-er="no">Cancelar</button></div>`;
  document.body.appendChild(div);
  const rc = $('#cv').getBoundingClientRect(), M = aPant(lerp(a, b, .5)), x = Math.min(rc.left + M[0] + 16, innerWidth - div.offsetWidth - 8), y = Math.min(rc.top + M[1] + 16, innerHeight - div.offsetHeight - 8);
  div.style.left = Math.max(8, x) + 'px'; div.style.top = Math.max(8, y) + 'px';
  const inL = div.querySelector('[data-k="L"]'), inA = div.querySelector('[data-k="A"]'), err = div.querySelector('.er-err');
  // lo escrito: null = sin cambio; error en texto si no se puede. Una casilla con el mismo texto que mostraba al abrir
  // no cambia nada: así el valor redondeado que se ve (5,1° de un lado a 5,1022°) no gira ni estira la figura.
  const txt0L = inL.value.trim(), txt0A = inA.value.trim();
  const leer = () => {
    const tl = inL.value.trim(), ta = inA.value.trim(), nl = parseNum(tl), na = parseNum(ta);
    if (sc && tl && !(nl > 0)) return { error: 'El largo tiene que ser un número mayor que cero (en metros).' };
    if (ta && na == null) return { error: 'El ángulo tiene que ser un número (en grados).' };
    const largo = sc && tl && tl !== txt0L ? nl * 1000 / sc : null;
    const ang = ta && ta !== txt0A ? ((na % 360) + 360) % 360 : null;
    return { largo, ang };
  };
  let hecho = false;
  const vista = () => { reponer(); const v = leer(); err.hidden = !v.error; err.textContent = v.error || '';
    if (!v.error && (v.largo != null || v.ang != null)) { const m = aplicarLado(L, i, v.largo, v.ang, E.ladoModo); if (m) { reponer(); err.hidden = false; err.textContent = m; } }
    recalcular(); dibujarTodo(); };
  const salir = () => { E.ladoEd = null; $('#cv')?.focus(); };
  const cancelarL = () => { if (!hecho) { reponer(); recalcular(); } salir(); dibujarTodo(); };
  const aplicarL = () => {
    const v = leer(); if (v.error) { err.hidden = false; err.textContent = v.error; return; }
    reponer(); if (v.largo == null && v.ang == null) { div._alCerrar = null; cerrarRapido(); cancelarL(); return; }
    const m = aplicarLado(L, i, v.largo, v.ang, E.ladoModo); reponer();   // primero se prueba; si no se puede, no se toca el historial
    if (m) { err.hidden = false; err.textContent = m; recalcular(); dibujarTodo(); return; }
    antes(); aplicarLado(L, i, v.largo, v.ang, E.ladoModo);
    hecho = true; div._alCerrar = null; cerrarRapido(); salir();
    const Ln = ladosDe(E.sel), P = Ln ? Ln.pts : null;
    log(`LADO ${i + 1}  ${P && sc ? fmt(dist(P[i], P[(i + 1) % P.length]) * sc / 1000, 3) + ' m  ' : ''}${P ? fmt(anguloDe(P[i], P[(i + 1) % P.length]), 2) + '°' : ''}`);
    despues();
  };
  div._alCerrar = cancelarL;   // cerrar el cuadrito de cualquier otra forma (clic en el dibujo…) deja la figura como estaba
  const primero = sc ? inL : inA; setTimeout(() => { if (div.isConnected) { primero.focus(); primero.select(); } }, 0);   // después del clic, que deja el foco en el dibujo
  div.addEventListener('input', vista);
  div.addEventListener('keydown', ev => { ev.stopPropagation();
    if (ev.key === 'Tab' && ev.target.matches('input')) { ev.preventDefault(); const otro = ev.target === inL ? inA : (sc ? inL : inA); otro.focus(); otro.select(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); aplicarL(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); cerrarRapido(); } });
  div.addEventListener('click', ev => { const bm = ev.target.closest('[data-modo]');
    if (bm) { E.ladoModo = bm.dataset.modo; div.querySelectorAll('[data-modo]').forEach(x => x.setAttribute('aria-pressed', x === bm)); div.querySelector('.er-nota').textContent = notaModo(E.ladoModo); vista(); return; }
    const bt = ev.target.closest('[data-er]'); if (!bt) return; if (bt.dataset.er === 'ok') aplicarL(); else cerrarRapido(); });
  dibujarTodo();
}
/* Quitar una de las dos cotas de un equipo (ancho «w» o alto «h») sin borrar el equipo. Si ya faltaba la otra,
   se apagan sus medidas (verMed = false); al volver a mostrarlas aparecen las dos. */
function quitarMedida(id, lado) {
  const e = E.p.equipos.find(x => x.id === id); if (!e) return;
  antes(); if (e.sinMed && e.sinMed !== lado) { delete e.sinMed; e.verMed = false; } else e.sinMed = lado;
  log(`COTA del equipo quitada (${lado === 'w' ? 'ancho' : 'alto'})`); despues();
}
/* Botón «borrar» del cuadrito: la etiqueta se oculta (se vuelve a mostrar desde el panel); la cota y el texto se borran enteros */
const BORRA_RAP = { etq: ['Quitar', 'Quitar esta etiqueta'], cota: ['Borrar cota', 'Borrar la cota entera'], texto: ['Borrar', 'Borrar este texto'] };
const COLORES_TX = [['', 'Automático (negro)'], ['#FFFFFF', 'Blanco'], ['#FFE14D', 'Amarillo'], ['#111111', 'Negro'], ['#FF3B3B', 'Rojo'], ['#00E5FF', 'Cian'], ['#FF3DFF', 'Magenta'], ['#2FD06B', 'Verde'], ['#FF9E3D', 'Naranjo'], ['#3D6BFF', 'Azul']];
function editarRapido(sp) {
  cerrarRapido(); const D = textoRapido(sp); if (!D) return;
  E.sel = D.sel; if (D.strAct) E.strAct = D.strAct; panel(); dibujarTodo();
  const rc = $('#cv').getBoundingClientRect(), div = document.createElement('div'); div.id = 'editRap'; div.className = 'edit-rap';
  const T = D.tam, val = D.propio != null && D.propio !== '' ? D.propio : D.txt;
  div.innerHTML = `<b>${esc(D.titulo)}</b><textarea class="in" rows="${Math.min(6, String(val).split('\n').length + (D.multi ? 1 : 0))}">${esc(val)}</textarea>
    ${T.num ? `<label class="f"><span>Altura</span><span class="fi"><input class="in er-tam" value="${T.val}" inputmode="decimal"><em>${T.u}</em></span></label>`
      : `<label class="f"><span>Tamaño</span><span class="fr"><input type="range" class="er-tam" min="${T.min}" max="${T.max}" step="1" value="${T.val}"><output>${T.val}${T.u}</output></span></label>`}
    ${D.color != null ? `<div class="f"><span>Color</span><div class="colores">${COLORES_TX.map(([c, n]) => `<button type="button" data-er="col" data-v="${c}" aria-pressed="${D.color === c}" style="--c:${c || 'linear-gradient(135deg,#fff 50%,#111 50%)'}" title="${n}"></button>`).join('')}</div></div>` : ''}
    ${D.giro != null ? `<label class="f"><span>Giro</span><span class="fr"><input type="range" class="er-giro" min="-180" max="180" step="1" value="${D.giro}"><output>${D.giro}°</output></span></label>` : ''}
    ${D.fijo != null ? `<label class="chk"><input type="checkbox" class="er-fijo" ${D.fijo ? 'checked' : ''}> Fija (no se mueve con el mouse)</label>` : ''}
    ${D.nota ? `<p class="mut">${D.nota}</p>` : ''}<p class="mut">Shift + Enter = otra línea</p><div class="row"><button class="btn sm pri" data-er="ok">Guardar (Enter)</button>${D.propio && !D.multi ? '<button class="btn sm" data-er="auto">Automático</button>' : ''}<button class="btn sm" data-er="no">Cancelar</button>${D.quitaMed ? `<button class="btn sm del" data-er="med" title="Quitar esta cota del equipo (el equipo queda)">${ic('trash', 13)} Quitar cota</button>` : ''}${D.guia ? '<button class="btn sm" data-er="guia" title="Deja el texto suelto, sin la línea que indica">Quitar línea</button>' : ''}${D.movida ? '<button class="btn sm" data-er="lugar" title="Devolver la etiqueta a su posición automática">Volver a su lugar</button>' : ''}${BORRA_RAP[D.sel?.t] ? `<button class="btn sm del" data-er="del" title="${BORRA_RAP[D.sel.t][1]}">${ic('trash', 13)} ${BORRA_RAP[D.sel.t][0]}</button>` : ''}</div>`;
  document.body.appendChild(div);
  const x = Math.min(rc.left + sp[0] + 14, innerWidth - div.offsetWidth - 8), y = Math.min(rc.top + sp[1] + 14, innerHeight - div.offsetHeight - 8);
  div.style.left = Math.max(8, x) + 'px'; div.style.top = Math.max(8, y) + 'px';
  const inp = div.querySelector('textarea, input:not(.er-tam)'), tam = div.querySelector('.er-tam'), chFijo = div.querySelector('.er-fijo'), giro = div.querySelector('.er-giro'); let cambioTam = false;
  const tope = E.hist[E.hist.length - 1], volver = () => { if (cambioTam) while (E.hist.length && E.hist[E.hist.length - 1] !== tope) deshacer(); };   // Cancelar deshace todo lo probado (tamaño, color, giro)
  inp.focus(); inp.select();
  inp.addEventListener('input', () => { inp.rows = Math.max(inp.rows, Math.min(6, inp.value.split('\n').length)); });
  const guardar = v => { const t = String(v).trim(); if (chFijo && chFijo.checked !== D.fijo) aplicar('etq.fijo', chFijo.checked); if (D.multi ? t && t !== D.propio : t !== D.txt || D.propio) aplicar(D.campo, D.multi ? v : (!D.propio && t === D.txt ? '' : t)); cerrarRapido(); $('#cv')?.focus(); };
  const cancelar = () => { volver(); cerrarRapido(); $('#cv')?.focus(); };
  if (giro) { const pon = () => { cambioTam = true; giro.nextElementSibling.textContent = giro.value + '°'; }; giro.addEventListener('input', () => { pon(); aplicar('tx.ang', giro.value, false, true); }); giro.addEventListener('change', () => { pon(); aplicar('tx.ang', giro.value); }); }
  tam.addEventListener('input', () => { if (T.num) return; cambioTam = true; tam.parentElement.querySelector('output').textContent = tam.value + T.u; aplicar(T.campo, tam.value, false, true); });
  tam.addEventListener('change', () => { cambioTam = true; aplicar(T.campo, tam.value); });
  div.addEventListener('keydown', ev => { ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); cancelar(); }
    else if (ev.key === 'Enter' && !(ev.shiftKey && ev.target === inp) && ev.target !== tam) { ev.preventDefault(); guardar(inp.value); }
    else if (ev.key === 'Enter' && ev.target === tam) { ev.preventDefault(); aplicar(T.campo, tam.value); cambioTam = true; } });
  div.addEventListener('click', ev => { const b = ev.target.closest('[data-er]'); if (!b) return; const k = b.dataset.er;
    if (k === 'ok') { if (T.num && tam.value !== String(T.val)) aplicar(T.campo, tam.value); guardar(inp.value); } else if (k === 'auto') { aplicar(D.campo, ''); cerrarRapido(); }
    else if (k === 'col') { cambioTam = true; aplicar('tx.c', b.dataset.v); div.querySelectorAll('[data-er="col"]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
    else if (k === 'guia') { const t = E.p.textos.find(x => x.id === D.sel.id); guardar(inp.value); if (t) { antes(); delete t.guia; despues(); } }
    else if (k === 'med') { volver(); cerrarRapido(); quitarMedida(D.sel.id, D.quitaMed); $('#cv')?.focus(); }
    else if (k === 'lugar') { cerrarRapido(); const ow = duenoEtq(D.sel); if (ow && ow.etq) { antes(); ['dx', 'dy', 'ax', 'ay'].forEach(c => delete ow.etq[c]); despues(); } $('#cv')?.focus(); }
    else if (k === 'del') { volver(); cerrarRapido(); E.sel = D.sel; borrarSel(); $('#cv')?.focus(); } else cancelar(); });
}
function zonaDeArrastre(a, b) {
  const z = { k: E.zonaK, forma: E.zonaForma, ang: 0 };
  if (E.zonaForma === 'circ') { const r = dist(a, b); return { ...z, x: a[0] - r, y: a[1] - r, w: 2 * r, h: 2 * r }; }
  return { ...z, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}
function moverSel(dx, dy, D) {
  const s = E.sel, L = D.its || (!s ? [] : s.t === 'multi' ? s.items : [s]);
  const ids = L.filter(x => x.t === 'muro').map(x => x.id); if (ids.length) MV.grupo.mover(ids, [D.last[0] - dx, D.last[1] - dy], D.last);
  L.forEach(it => moverObj(it, dx, dy, D));
}
/* ---------- Selección con ventana (arrastrar en vacío) ----------
   De izquierda a derecha: lo que queda completo adentro. De derecha a izquierda: lo que toca. */
function puntosObj(t, x) {
  if (t === 'equipo') { const Q = tamEquipoPx(E.p, x); return [[x.x - Q.w / 2, x.y - Q.h / 2], [x.x + Q.w / 2, x.y + Q.h / 2]]; }
  if (t === 'ruta' || t === 'medida') return x.pts; if (t === 'cota') return [x.a, x.b]; if (t === 'texto') return [x.p]; if (t === 'fig' || t === 'forma') return x.pts; if (t === 'zona') return zonaPoly(x);
  return [];
}
/* ¿El tramo a–b toca el recuadro? */
function tocaCaja(a, b, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) { if (!p) { if (q < 0) return false; continue; } const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; }
  return true;
}
const suma = ev => ev.shiftKey || ev.ctrlKey || ev.metaKey;
/* Lo elegido, también si es uno solo del muro (ese lo guarda el muro, con su propio panel) */
const selActual = () => { const m = !E.sel && enMuro() && MV.elegido(); return m ? { t: 'muro', id: m.id } : E.sel; };
function ponerSel(s) { MV.limpiar(); if (s?.t === 'muro') { E.sel = null; MV.grupo.elegir(s.id); } else E.sel = s; }
const idsMuro = () => E.sel?.t === 'multi' ? E.sel.items.filter(x => x.t === 'muro').map(x => x.id) : [];
function seleccionarVentana(D) {
  const x0 = Math.min(D.a[0], D.b[0]), x1 = Math.max(D.a[0], D.b[0]), y0 = Math.min(D.a[1], D.b[1]), y1 = Math.max(D.a[1], D.b[1]), cruce = D.b[0] < D.a[0];
  if ((x1 - x0) * E.V.k < 4 && (y1 - y0) * E.V.k < 4) { if (!D.sumar) ponerSel(null); panel(); dibujarTodo(); return; }   // fue un clic, no una ventana
  const p = E.p, dentro = q => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1, items = [];
  const formas = ['forma', E.capas.has('figuras') ? (p.figuras || []) : []];
  const meds = ['medida', E.capas.has('medidas') ? (p.medidas || []) : []];
  const tipos = E.step === 'etiquetas' ? [['cota', p.cotas], ['texto', p.textos], formas, meds]
    : [['equipo', E.capas.has('equipos') ? p.equipos : []], ['ruta', p.rutas.filter(r => E.capas.has(CANAL[r.k]?.riel ? 'rieles' : 'canal'))], ['cota', E.capas.has('cotas') ? p.cotas : []], ['texto', E.capas.has('textos') ? p.textos : []],
       ['fig', E.capas.has('paneles') ? (p.figPaneles || []) : []], ['zona', ['elementos', 'techos'].includes(E.step) && E.capas.has('zonas') ? p.zonas : []], formas, meds];
  tipos.forEach(([t, lista]) => lista.forEach(x => { const pts = puntosObj(t, x); if (pts.length && (cruce ? pts.some((v, i) => dentro(v) || (i && tocaCaja(pts[i - 1], v, x0, y0, x1, y1))) : pts.every(dentro))) items.push({ t, id: x.id }); }));
  if (enMuro() && E.capas.has('equipos')) MV.grupo.contornos().forEach(m => { const L = m.cierra ? [...m.pts, m.pts[0]] : m.pts; if (cruce ? L.some((v, i) => dentro(v) || (i && tocaCaja(L[i - 1], v, x0, y0, x1, y1))) : L.every(dentro)) items.push({ t: 'muro', id: m.id }); });
  let sel = D.sumar ? selActual() : null;
  items.forEach(it => { sel = sel ? (enMultiDe(sel, it) ? sel : alternarSel(sel, it)) : it; });
  ponerSel(sel); if (items.length) log(`SELECCIONAR  ${items.length} objeto(s)`);
  panel(); dibujarTodo();
}
/* ---------- Copiar y pegar (Ctrl+C, Ctrl+V) ----------
   Sirve para cualquier cosa del dibujo y entre hojas o proyectos. Pega centrado donde está el mouse; lo pegado queda elegido. */
let CLIP = null;
const LISTAS = { equipo: 'equipos', ruta: 'rutas', cota: 'cotas', texto: 'textos', fig: 'figPaneles', forma: 'figuras', zona: 'zonas', det: 'detalles', roof: 'roofs', medida: 'medidas' };
const PRE_ID = { equipo: 'e', ruta: 'r', cota: 'c', texto: 'x', fig: 'f', forma: 'g', zona: 'z', det: 'd', roof: 't', medida: 'm' };
/* Puntos de un objeto; fn los cambia en su lugar */
function cadaPunto(t, x, fn) {
  const par = (o, k) => { if (Array.isArray(o[k])) o[k] = fn(o[k]); };
  if (t === 'equipo' || t === 'zona') [x.x, x.y] = fn([x.x, x.y]);
  else if (t === 'cota') { par(x, 'a'); par(x, 'b'); } else if (t === 'texto') { par(x, 'p'); par(x, 'guia'); } else if (t === 'det') { par(x, 'c'); par(x, 'p'); }
  else if (t === 'roof') { x.poly = x.poly.map(fn); (x.bloques || []).forEach(b => { [b.x, b.y] = fn([b.x, b.y]); }); }
  else x.pts = x.pts.map(fn);
}
function copiarSel() {
  const L = itemsDe(selActual()), p = E.p, objs = L.filter(s => LISTAS[s.t]).map(s => ({ t: s.t, o: (p[LISTAS[s.t]] || []).find(x => x.id === s.id) })).filter(x => x.o).map(x => ({ t: x.t, o: clone(x.o) })), ids = L.filter(s => s.t === 'muro').map(s => s.id);
  if (!objs.length && !ids.length) return false;
  const pts = MV && ids.length ? MV.grupo.contornos().filter(m => ids.includes(m.id)).flatMap(m => m.pts) : []; objs.forEach(({ t, o }) => cadaPunto(t, clone(o), q => { pts.push(q); return q; }));
  const X = pts.map(q => q[0]), Y = pts.map(q => q[1]), c = [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2];
  CLIP = { objs, muro: ids.length ? MV.grupo.copiar(ids, c) : null, c, s: escala(p), hoja: E.hojaId, proy: E.proyecto.id, n: 0 }; E.clipBloque = null;
  const n = objs.length + ids.length; log(`COPIAR  ${n} objeto(s)`); toast(`${n === 1 ? 'Copiado' : `${n} objetos copiados`} · Ctrl+V pega donde está el mouse`); return true;
}
function pegarClip() {
  if (!CLIP || E.temp || E.D) return false;
  const p = E.p, misma = CLIP.hoja === E.hojaId && CLIP.proy === E.proyecto.id, muro = hojaMuro(); let q = E.mouse ? aFoto(...E.mouse) : aFoto(...tam().map(v => v / 2));
  if (misma && dist(q, CLIP.c) * E.V.k < 14) { CLIP.n++; const d = 22 * CLIP.n / E.V.k; q = [CLIP.c[0] + d, CLIP.c[1] + d]; }   // para que no quede justo encima del original
  const sirve = x => muro ? !['equipo', 'ruta'].includes(x.t) || (x.t === 'ruta' && !!p.muro?.items.length) : !(['roof', 'zona'].includes(x.t) && hojaCorta());
  const objs = CLIP.objs.filter(sirve), conMuro = CLIP.muro && enMuro() && p.muro?.cal ? CLIP.muro : null, fuera = CLIP.objs.length - objs.length + (CLIP.muro && !conMuro ? CLIP.muro.items.length + CLIP.muro.cond.length : 0);
  const aviso = !fuera ? '' : CLIP.muro && !conMuro ? 'Los equipos y tubos del muro se pegan en una hoja «Zona de equipos» con escala, en el paso Equipos y canalización' : muro ? 'Los equipos de otras hojas no se pegan en el muro: ponlos desde la barra de arriba' : 'Los techos y zonas solo van en la hoja del dron';
  if (!objs.length && !conMuro) { toast(aviso); return true; }
  antes(); const s = escala(p), f = CLIP.s && s ? CLIP.s / s : 1, sel = [];
  objs.forEach(({ t, o }) => {
    const id = uid(PRE_ID[t]); let x = clone(o);
    if (t === 'roof') { x = JSON.parse(JSON.stringify(x).replaceAll(o.id, id)); (x.bloques || []).forEach(b => { b.id = uid('b'); }); }   // sus paneles se nombran con el id del techo
    x.id = id; cadaPunto(t, x, v => [q[0] + (v[0] - CLIP.c[0]) * f, q[1] + (v[1] - CLIP.c[1]) * f]);
    if (t === 'zona') { x.w *= f; x.h *= f; }
    delete x.de;   // la copia de una línea de medir ya no sigue a la canalización
    if (t === 'ruta' && x.tramo) x.tramo = '';   // la copia no suma metros al tramo del original
    const k = LISTAS[t]; p[k] = [...(p[k] || []), x]; sel.push({ t, id });
  });
  if (conMuro) MV.grupo.pegar(conMuro, q).forEach(id => sel.push({ t: 'muro', id }));
  if (E.tool !== 'sel') E.tool = 'sel'; ponerSel(sel.length === 1 ? sel[0] : { t: 'multi', items: sel }); log(`PEGAR  ${sel.length} objeto(s)`); despues(); render(); if (aviso) toast(aviso); return true;
}
const itemsDe = s => !s ? [] : s.t === 'multi' ? s.items : [{ t: s.t, id: s.id }];
const enMultiDe = (s, o) => itemsDe(s).some(x => x.t === o.t && x.id === o.id);
const enMulti = o => enMultiDe(E.sel, o);
function alternarSel(s, o) {
  const its = itemsDe(s).filter(x => !['roof', 'bloque', 'ref', 'norte'].includes(x.t)), ya = its.some(x => x.t === o.t && x.id === o.id);
  const n = ya ? its.filter(x => !(x.t === o.t && x.id === o.id)) : [...its, { t: o.t, id: o.id, ...(o.of ? { of: o.of } : {}) }];
  return !n.length ? null : n.length === 1 ? n[0] : { t: 'multi', items: n };
}
function moverObj(s, dx, dy, D) {
  const p = E.p; if (!s) return;
  if (s.t === 'equipo') { const e = p.equipos.find(x => x.id === s.id); e.x += dx; e.y += dy; }
  if (s.t === 'zona') { const z = p.zonas.find(x => x.id === s.id); z.x += dx; z.y += dy; }
  if (s.t === 'texto') { const t = p.textos.find(x => x.id === s.id); t.p = [t.p[0] + dx, t.p[1] + dy]; }
  if (s.t === 'roof') { const r = p.roofs.find(x => x.id === s.id); if (r) cadaPunto('roof', r, v => [v[0] + dx, v[1] + dy]); }
  if (s.t === 'ref' && p.ref) { p.ref.a = [p.ref.a[0] + dx, p.ref.a[1] + dy]; p.ref.b = [p.ref.b[0] + dx, p.ref.b[1] + dy]; }
  if (s.t === 'norte') { p.norte.x += dx; p.norte.y += dy; }
  if (s.t === 'det') { const d = (p.detalles || []).find(x => x.id === s.id); if (d) d.p = [d.p[0] + dx, d.p[1] + dy]; }
  if (s.t === 'cota') { const c = p.cotas.find(x => x.id === s.id); c.a = [c.a[0] + dx, c.a[1] + dy]; c.b = [c.b[0] + dx, c.b[1] + dy]; }
  if (s.t === 'ruta') { const r = p.rutas.find(x => x.id === s.id); r.pts = r.pts.map(v => [v[0] + dx, v[1] + dy]); }
  if (s.t === 'medida') { const x = (p.medidas || []).find(y => y.id === s.id); if (x) x.pts = x.pts.map(v => [v[0] + dx, v[1] + dy]); }
  if (s.t === 'etq') { const ow = duenoEtq(s); if (!ow) return; const et = (ow.etq ||= {}); if (et.fijo) return;
    if (et.dx == null) { const h = (E.hits || []).find(x => x.of === s.of && x.id === s.id); if (!h) return; et.dx = h.pos[0] - h.anchor[0]; et.dy = h.pos[1] - h.anchor[1]; }
    et.dx += dx; et.dy += dy; }
  if (s.t === 'fig') { const f = (p.figPaneles || []).find(x => x.id === s.id); if (f) f.pts = f.pts.map(v => [v[0] + dx, v[1] + dy]); }
  if (s.t === 'forma') { const f = (p.figuras || []).find(x => x.id === s.id); if (f) f.pts = f.pts.map(v => [v[0] + dx, v[1] + dy]); }
  if (s.t === 'bloque') { const b = p.roofs[s.ri].bloques[s.bi]; b.x += dx; b.y += dy; }
}

/* ---------- Acciones de dibujo ---------- */
function cerrarTecho() {
  const t = E.temp; if (!t || t.pts.length < 3) return toast('Un techo necesita al menos 3 esquinas');
  antes(); const p = E.p, r = nuevoTecho(p, p.roofs[p.roofs.length - 1]); r.poly = t.pts; r.closed = true; r.ang = edgeAngle(r.poly);
  p.roofs.push(r); E.temp = null; E.sel = { t: 'roof', id: r.id };
  prompt('TECHO  Precise el primer punto del siguiente techo:'); despues();
  log(`TECHO ${p.roofs.length} cerrado · ${fmt(E.R.porTecho[p.roofs.length - 1].area, 1)} m²`);
}
/* Paneles dibujados (cualquier hoja, con o sin escala, también en perspectiva) */
function cerrarFigura() {
  const t = E.temp; if (!t || t.pts.length < 3) return;
  antes(); const f = { id: uid('f'), tipo: E.figForma === 'poly' || t.pts.length !== 4 ? 'poly' : 'grid', pts: t.pts, f: E.figFC.f, c: E.figFC.c };
  (E.p.figPaneles ||= []).push(f); E.p.figPaneles = E.p.figPaneles; E.temp = null; E.sel = { t: 'fig', id: f.id };
  log(`PANELES dibujados ${f.tipo === 'grid' ? `${f.f} × ${f.c}` : '(figura)'}`); prompt('Comando:'); despues();
}
/* Figura nueva con las opciones de la barra; la herramienta sigue activa para dibujar otra */
function nuevaForma(pts) {
  antes(); const k = E.figK, f = { id: uid('g'), f: k, pts, col: E.figCol, ...(E.figDash ? { dash: true } : {}), ...(E.figGr > 1 ? { gr: E.figGr } : {}), ...(E.figRel && ['rect', 'circ', 'poly'].includes(k) ? { rel: E.figRel } : {}) };
  (E.p.figuras ||= []).push(f); E.temp = null; E.sel = { t: 'forma', id: f.id };
  log(`FIGURA  ${NOMBRE_FORMA[k]}`); prompt(`${NOMBRE_FORMA[k].toUpperCase()}  Precise el primer punto (Esc para terminar):`); despues();
}
function terminar() {
  if (E.tool === 'mover') { const D = E.D; if (D?.sigue) { E.D = null; finMover(D); } else if (!D) cancelar(); return; }   // Enter o clic derecho
  if (HERR_MURO.test(E.tool)) { if (E.tool === 'mcal') MV.listoEsquinas(); else if (!MV.terminaTrazo()) cancelar(); return; }
  const t = E.temp;
  if (E.tool === 'figura' && t) { if (t.pts && t.pts.length >= (E.figK === 'poly' ? 3 : 2)) nuevaForma(t.pts); else { E.temp = null; dibujarTodo(); } return; }
  if (E.tool === 'medcan' && t) {
    if (t.pts.length >= 2) { antes(); const x = { id: uid('m'), pts: t.pts, tipo: E.medTipo, dia: E.medDia }; E.p.medidas = [...(E.p.medidas || []), x]; E.temp = null; E.sel = { t: 'medida', id: x.id }; MV.limpiar(); const L = largoMedida(E.p, x); log(`MEDIR CANALIZACIÓN  ${L == null ? 'sin escala: escribe sus metros a la derecha' : fmt(L, 2) + ' m'}`); despues(); }
    else { E.temp = null; dibujarTodo(); }
    prompt('MEDIR CANALIZACIÓN  Precise el primer punto (Esc para terminar):'); return; }
  if (E.tool === 'figpan' && t) { if (t.pts.length >= 3) cerrarFigura(); else { E.temp = null; dibujarTodo(); } return; }
  if (E.tool === 'roof' && t) { if (t.pts.length >= 3) cerrarTecho(); else { E.temp = null; dibujarTodo(); } return; }
  if (E.tool === 'ruta' && t) {
    if (t.pts.length >= 2) { antes(); const st = E.p.strings[0]; const r = { id: uid('r'), k: E.rutaK, pts: t.pts, ...(CANAL[E.rutaK].libre ? { color: E.figCol, ...(E.figDash ? { dash: true } : {}), etq: { oculta: true } } : {}), ...(E.rutaK === 'perfil' ? { etq: { oculta: true } } : {}), tramo: ['tie', 'riel', 'otra', 'perfil'].includes(E.rutaK) ? '' : tramoDeRuta(E.p, t.pts, CANAL[E.rutaK]?.dc) || (CANAL[E.rutaK]?.dc ? (E.strAct || (st && st.id) || '') : '') }; E.p.rutas.push(r); E.sel = { t: 'ruta', id: r.id }; log(`CANALIZACIÓN ${CANAL[r.k].corto}  ${fmt(largoM(E.p, r.pts), 1)} m`); E.temp = null; despues(); }
    else { E.temp = null; dibujarTodo(); }
    prompt('Comando:'); return;
  }
  if (t) { E.temp = null; dibujarTodo(); }
  prompt('Comando:');
}
function cancelar() { const D = E.D; if (D?.herr && !D.first) restaurarDatos(E.hist.pop());   // a medio mover: vuelve a su lugar
  MV.limpiar(); E.temp = null; E.D = null; E.esperando = null; if (enMuro() || escMuro() || !['ref', 'roof', 'zona', 'str'].includes(E.tool)) E.tool = 'sel'; prompt('Comando:'); log('*Cancelar*'); render(); }
function asignarPaneles(keys, quitar, ventana) {
  const p = E.p; let st = p.strings.find(x => x.id === E.strAct);
  if (!st) { st = nuevoString(); }
  antes();
  const enOtro = k => p.strings.find(x => x !== st && x.panels.includes(k));
  if (!ventana && keys.length === 1 && st.panels.includes(keys[0])) quitar = true;
  keys.forEach(k => {
    if (quitar) { st.panels = st.panels.filter(x => x !== k); return; }
    const o = enOtro(k); if (o) o.panels = o.panels.filter(x => x !== k);
    if (!st.panels.includes(k)) st.panels.push(k);
  });
  despues();
}
function nuevoString() {
  const p = E.p, usados = new Set(p.strings.map(x => x.mppt)); let m = 1; while (usados.has(m)) m++;
  const inv = inversorDe(p); if (m > inv.mppt) m = 1;
  const st = { id: uid('s'), mppt: m, num: p.strings.filter(x => x.mppt === m).length + 1, panels: [], color: COLORES_STRING[p.strings.length % COLORES_STRING.length] };
  p.strings.push(st); E.strAct = st.id; return st;
}
/* Reparte los paneles sin string: por techo, en strings de igual tamaño dentro del rango MPPT. */
function autoStrings() {
  const p = E.p, R = E.R, inv = inversorDe(p), usados = new Set(p.strings.flatMap(s => s.panels));
  const libres = R.validos.filter(pn => !usados.has(pn.key)); if (!libres.length) return toast('Todos los paneles ya tienen string');
  antes();
  const P = panelDe(p), maxN = Math.floor(inv.vdcMax / (P.voc * (1 + (P.coefVoc / 100) * (-30)))), minN = Math.ceil(inv.vmin / P.vmp) || 1;
  const porTecho = new Map(); libres.forEach(pn => { if (!porTecho.has(pn.rid)) porTecho.set(pn.rid, []); porTecho.get(pn.rid).push(pn); });
  porTecho.forEach(lista => {
    // ordenar como se leen: por filas (y) y luego x, en el sistema del techo
    const r = p.roofs.find(x => x.id === lista[0].rid), a = (r.ang || 0) * Math.PI / 180, c = centroid(r.poly);
    lista.sort((A, B) => { const ca = rotP(centroid(A.q), c, -a), cb = rotP(centroid(B.q), c, -a); return Math.abs(ca[1] - cb[1]) > 5 ? ca[1] - cb[1] : ca[0] - cb[0]; });
    const nStr = Math.max(1, Math.ceil(lista.length / maxN)), tam = Math.ceil(lista.length / nStr);
    for (let i = 0; i < lista.length; i += tam) { const st = nuevoString(); st.panels = lista.slice(i, i + tam).map(pn => pn.key); }
  });
  log(`STRINGS automáticos: ${p.strings.length} (máx. ${maxN} paneles por string, mín. ${minN})`);
  despues(); render();
}
function pedirMedidaRef() { prompt('Largo real de la referencia en metros:'); const i = $('#cmdIn'); if (i) { E.esperando = 'ref'; i.focus(); } }

/* ---------- Teclado y línea de comandos ---------- */
function teclas(ev) {
  if (E && E.step === 'ficha' && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); guardarYa().then(() => toast('Proyecto guardado')); return; }
  if (conDeshacerPagina() && (ev.ctrlKey || ev.metaKey) && ['z', 'y'].includes(ev.key.toLowerCase()) && !ev.target.matches('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]')) { ev.preventDefault(); ev.key.toLowerCase() === 'z' ? deshacer() : rehacer(); return; }
  if (!E || esPagina()) return;
  const enInput = ev.target.matches('input, textarea, select') && ev.target.id !== 'cmdIn';
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { if (enInput) return; ev.preventDefault(); deshacer(); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') { if (enInput) return; ev.preventDefault(); rehacer(); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); guardarYa().then(() => toast('Proyecto guardado')); return; }
  if (ev.key === 'F3') { ev.preventDefault(); toggle('refent'); return; }
  if (ev.key === 'F7') { ev.preventDefault(); toggle('rejilla'); return; }
  if (ev.key === 'F8') { ev.preventDefault(); toggle('orto'); return; }
  if (enInput) return;
  /* Copiar y pegar bloques de paneles (paso Paneles): Ctrl+C copia el bloque elegido; Ctrl+V pone una copia independiente
     en el mismo techo, centrada donde está el mouse (con el mouse fuera de ese techo, solo avisa) */
  if ((ev.ctrlKey || ev.metaKey) && ['c', 'v'].includes(ev.key.toLowerCase()) && E.step === 'paneles') { if (copiarPegarBloque(ev.key.toLowerCase())) { ev.preventDefault(); return; } }
  if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ['c', 'v'].includes(ev.key.toLowerCase()) && !ev.target.value && !String(window.getSelection())) { if (ev.key.toLowerCase() === 'c' ? copiarSel() : pegarClip()) { ev.preventDefault(); return; } }
  // entrada dinámica mientras se dibuja: un número va al largo, Tab pasa al ángulo (como en AutoCAD)
  if (ev.target.id !== 'cmdIn' && dynTipo() && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    if (ev.key === 'Tab') { ev.preventDefault(); dynFoco(ev.shiftKey ? 0 : (E.dyn && E.dyn.act === 0 ? 1 : 0)); return; }
    if (/^[\d.,-]$/.test(ev.key)) { ev.preventDefault(); dynFoco(E.dyn ? E.dyn.act : 0, ev.key); return; }
    if (ev.key === 'Enter' && dynFijo()) { ev.preventDefault(); dynConfirmar(); return; }
    if (ev.key === 'Escape' && dynFijo()) { ev.preventDefault(); E.dyn.v = [null, null]; dibujarTodo(); return; }
  }
  if (ev.key === 'Escape' && $('#flyout')) { ev.preventDefault(); cerrarFlyout(); return; }
  if (ev.key === 'Escape') { ev.preventDefault(); if (E.temp || E.D || E.tool === 'mover' || HERR_MURO.test(E.tool)) cancelar(); else { MV.limpiar(); E.sel = null; E.esperando = null; panel(); dibujarTodo(); prompt('Comando:'); } return; }
  if (ev.key === ' ' && ev.target.id !== 'cmdIn') { ev.preventDefault(); if (!E.espacio) { E.espacio = true; } return; }
  if (enMuro() && ev.key.startsWith('Arrow') && ev.target.id !== 'cmdIn' && !E.sel && MV.flecha(ev.key)) { ev.preventDefault(); return; }
  if ((ev.key === 'Delete' || ev.key === 'Supr') && ev.target.id !== 'cmdIn') { borrarSel(); return; }
  if (ev.key === 'Enter' && ev.target.id !== 'cmdIn') { terminar(); return; }
  // Shift+letra: herramienta del grupo (y la siguiente variante si ya está activo); sin Shift la letra va a la línea de comandos
  if (ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.target.id !== 'cmdIn' && /^[a-z]$/i.test(ev.key)) { const g = todosGrupos().find(x => x.tecla === ev.key.toUpperCase()); if (g) { ev.preventDefault(); siguienteVariante(g); return; } }
  // como en AutoCAD: escribir con el foco en el dibujo va a la línea de comandos
  if (ev.target.id !== 'cmdIn' && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { const i = $('#cmdIn'); if (i) { i.focus(); } }
}
window.addEventListener('keyup', ev => { if (E && ev.key === ' ') E.espacio = false; });
function toggle(k) { E[k] = !E[k]; $$(`[data-act="tog"][data-k="${k}"]`).forEach(b => b.setAttribute('aria-pressed', E[k])); log(`<${k.toUpperCase()} ${E[k] ? 'activado' : 'desactivado'}>`); dibujarTodo(); }
const COMANDOS = {
  AYUDA: 'Comandos: TECHO (TE), ZONA (Z0), COTA (CO), DIST (DI), MEDCANAL (MC), TEXTO (T), MOVER (M), NORTE, RUTA/CC/CA/SUB, EQUIPO (EQ), MEDIDAS (MED), BORRAR (B), ZOOM (Z), DESHACER (U), ORTO, REJILLA, REFENT, STRING (ST), AUTOSTRING, PASO 1-7. Escribe una distancia en metros para el siguiente punto.',
};
function cmdKey(ev) {
  if (ev.key === 'Escape') { ev.target.value = ''; ev.target.blur(); cancelar(); return; }
  if (ev.key !== 'Enter' && ev.key !== ' ') return;
  const v = ev.target.value.trim(); if (ev.key === ' ' && !v) { ev.preventDefault(); terminar(); return; }
  if (ev.key === ' ' && E.esperando) return; // permitir espacios en respuestas
  ev.preventDefault(); ev.target.value = '';
  if (!v && E.esperando === 'cota') { E.esperando = null; prompt('COTA  Precise el primer punto (Esc para terminar):'); $('#cv')?.focus(); return; }
  if (!v) { terminar(); return; }
  ejecutar(v);
}
function ejecutar(v) {
  const p = E.p, n = parseNum(v);
  log(`Comando: ${v}`);
  if (E.esperando === 'cota') { const c = E.sel && E.sel.t === 'cota' && p.cotas.find(x => x.id === E.sel.id); E.esperando = null; if (c) { antes(); c.txt = n != null ? String(v).replace('.', ',') : v; log(`COTA  ${textoCota(p, c)}`); despues(); } prompt('COTA  Precise el primer punto (Esc para terminar):'); $('#cv')?.focus(); return; }
  if (E.esperando === 'ref') { if (n && n > 0) { antes(); p.ref.mm = n * 1000; delete p.ref.dron; E.esperando = null; log(`Referencia = ${fmt(n, 2)} m · 1 px = ${fmt(escala(p), 1)} mm`); prompt('Comando:'); despues(); render(); } else log('Escribe el largo en metros, por ejemplo 9,37'); return; }
  // distancia directa: siguiente punto en la dirección del cursor
  // (respeta el ángulo si se fijó en la entrada dinámica)
  if (n != null && E.temp && E.mouse && dynTipo()) {
    if (!escala(p)) return log('Primero define la escala');
    if (!(n > 0)) return log('El largo tiene que ser mayor que cero');
    (E.dyn ||= { v: [null, null], act: 0 }).v[0] = n; dynConfirmar(); return;
  }
  const c = v.toUpperCase().split(/\s+/), k = c[0];
  const herr = (t, paso) => { if (paso && E.step !== paso) irPaso(paso); E.tool = t; E.temp = null; render(); pista(); };
  if (k === 'AYUDA' || k === '?') return log(COMANDOS.AYUDA);
  if (['TECHO', 'TE', 'PL'].includes(k)) return herr('roof', 'techos');
  if (['ZONA', 'Z0', 'REC'].includes(k)) return herr('zona', 'elementos');
  if (['COTA', 'CO', 'DIM', 'ACOTAR'].includes(k)) return herr('cota');
  if (['DIST', 'DI', 'MEDIR'].includes(k)) { E.tool = 'medir'; E.temp = null; render(); pista(); prompt('DIST  Precise el primer punto:'); return; }
  if (['MEDCANAL', 'MC'].includes(k)) return herr('medcan');
  if (['TEXTO', 'T', 'TX'].includes(k)) return herr('texto');
  if (k === 'NORTE') return herr('norte');
  if (hojaMuro() && ['RUTA', 'L', 'LINEA', 'CC', 'CA', 'SUB', 'EQUIPO', 'EQ', 'INV'].includes(k)) { if (E.step !== 'equipos') irPaso('equipos'); return log('En el muro, los equipos y la canalización se agregan desde la barra de arriba (clic sostenido muestra la lista).'); }
  if (['RUTA', 'L', 'LINEA', 'CC', 'CA', 'SUB'].includes(k)) { if (['CC', 'CA', 'SUB'].includes(k)) E.rutaK = k.toLowerCase(); return herr('ruta', 'equipos'); }
  if (['EQUIPO', 'EQ', 'INV'].includes(k)) return herr('equipo', 'equipos');
  if (['BORRAR', 'B', 'E', 'SUPR'].includes(k)) return borrarSel();
  if (['MOVER', 'M', 'D', 'DESPLAZA'].includes(k)) { herr('mover'); prompt('MOVER  Clic en lo que se mueve (o desde dónde, si ya está elegido):'); return; }
  if (['CORTA', 'CORTAR', 'TRIM', 'PARTE', 'BREAK'].includes(k)) { E.tool = 'cortar'; E.temp = null; render(); pista(); prompt('CORTA  Clic en el tramo que se quita (Shift+clic parte la línea):'); return; }
  if (['ZOOM', 'Z', 'ZE'].includes(k)) { ajustarVista(); dibujarTodo(); return; }
  if (['DESHACER', 'U', 'H'].includes(k)) return deshacer();
  if (['REHACER', 'RH'].includes(k)) return rehacer();
  if (['MEDIDAS', 'MED'].includes(k)) { antes(); p.verMedidas = !p.verMedidas; log(`MEDIDAS de equipos ${p.verMedidas ? 'visibles' : 'ocultas'}`); despues(); return; }
  if (k === 'ORTO') return toggle('orto');
  if (k === 'REJILLA') return toggle('rejilla');
  if (k === 'REFENT') return toggle('refent');
  if (['STRING', 'ST'].includes(k)) { if (E.step !== 'strings') irPaso('strings'); nuevoString(); despues(); render(); return; }
  if (k === 'AUTOSTRING') { if (E.step !== 'strings') irPaso('strings'); return autoStrings(); }
  if (k === 'PASO' && c[1]) { const P = PASOS[+c[1] - 1]; if (P) return irPaso(P[0]); }
  if (k === 'C' && E.tool === 'roof') return terminar();
  log(`Comando desconocido "${v}". Escribe AYUDA.`);
}
function borrarSel() {
  if (enMuro() && !E.sel && MV.borrar()) { log('BORRAR  1 objeto'); return; }
  if (E.sel && E.sel.t === 'multi') { const its = E.sel.items, p = E.p; antes(); const deMuro = idsMuro(); if (deMuro.length) MV.grupo.quitar(deMuro);
    const quita = (arr, id) => { const i = arr.findIndex(x => x.id === id); if (i >= 0) arr.splice(i, 1); };
    its.forEach(it => quita({ equipo: p.equipos, ruta: p.rutas, cota: p.cotas, texto: p.textos, fig: p.figPaneles || [], zona: p.zonas, det: p.detalles || [], forma: p.figuras || [], medida: p.medidas || [] }[it.t] || [], it.id));
    log(`BORRAR  ${its.length} objetos`); E.sel = null; despues(); return; }
  const s = E.sel, p = E.p; if (!s) return toast('No hay nada seleccionado');
  if (s.t === 'etq') { const ow = duenoEtq(s); if (ow) { antes(); if (s.of === 'zona') delete (ow.etq ||= {}).ver; else (ow.etq ||= {}).oculta = true; E.sel = null; log('ETIQUETA quitada'); despues(); } return; }
  antes();
  const quitar = (arr, id) => { const i = arr.findIndex(x => x.id === id); if (i >= 0) arr.splice(i, 1); };
  if (s.t === 'roof') { quitar(p.roofs, s.id); }
  else if (s.t === 'zona') quitar(p.zonas, s.id);
  else if (s.t === 'equipo') quitar(p.equipos, s.id);
  else if (s.t === 'ruta') quitar(p.rutas, s.id);
  else if (s.t === 'cota') quitar(p.cotas, s.id);
  else if (s.t === 'fig') quitar(p.figPaneles || [], s.id);
  else if (s.t === 'forma') quitar(p.figuras || [], s.id);
  else if (s.t === 'medida') quitar(p.medidas || [], s.id);
  else if (s.t === 'texto') quitar(p.textos, s.id);
  else if (s.t === 'norte') p.norte = null;
  else if (s.t === 'det') quitar(p.detalles || [], s.id);
  else if (s.t === 'ref') p.ref = null;
  else if (s.t === 'bloque') p.roofs[s.ri].bloques.splice(s.bi, 1);
  log('BORRAR  1 objeto'); E.sel = null; despues();
}

/* ---------- Pasos ---------- */
function irPaso(k) { cerrarRapido(); E.tSalto = 0; MV.limpiar(); E.step = k; E.tool = HERR_DEF[k]; herrMuro(); E.temp = null; E.D = null; if (k !== 'paneles' && E.sel && E.sel.t === 'bloque') E.sel = null; if (!['techos', 'paneles'].includes(k) && E.sel && E.sel.t === 'roof') E.sel = null; if (k !== 'etiquetas' && E.sel && E.sel.t === 'etq' && E.sel.of === 'muro') E.sel = null; /* ahí no se ve */ render(); pista(); programarGuardado(); }
function textoPista() {
  const p = E.p, t = E.tool;
  if (enMuro() && (t === 'sel' || HERR_MURO.test(t))) return MV.pistaTxt();
  if (escMuro() && (t === 'sel' || t === 'mcal')) return t === 'mcal' ? MV.pistaTxt() : p.muro?.cal ? 'Escala lista · para cambiarla, usa el panel de la derecha' : 'Ajusta la escala del muro en el panel de la derecha';
  return {
    ref: p.ref ? 'Clic en dos puntos para trazar otra referencia' : 'Clic en los dos extremos de algo que mediste (un borde del techo)',
    mover: 'Clic en lo que quieres mover y clic donde va, o arrástralo · en vacío, un recuadro elige varios · ORTO lo mueve derecho · Esc termina',
    roof: 'Clic en cada esquina · Enter o clic en la primera esquina cierra · escribe el largo en metros y Tab para el ángulo',
    zona: E.zonaForma === 'circ' ? 'Arrastra desde el centro para un círculo · clic en una zona para editarla' : 'Arrastra para marcar la zona · clic en una zona para editarla',
    str: 'Clic en un panel lo agrega o quita del string activo · arrastra una ventana para varios (Shift quita)',
    equipo: `Clic donde va ${EQUIPOS[E.eqK].n.toLowerCase()}`, ruta: 'Clic en cada punto del recorrido · Enter o doble clic termina · escribe el largo en metros y Tab para el ángulo',
    cortar: 'Clic en un tramo de una línea: se quita solo ese tramo · Shift+clic la parte en dos en ese punto · Esc termina',
    pendiente: 'Clic en lo alto del techo y después en lo bajo: la flecha marca hacia dónde baja el agua · Tab para escribir el ángulo', cota: 'Clic en dos puntos para acotar', medcan: 'Clic en cada punto del recorrido · Enter o doble clic termina', detalle: 'Clic en el centro de lo que quieres ampliar y después donde va la burbuja', medir: 'Clic en dos puntos para medir la distancia (no deja nada dibujado) · Esc termina', guia: 'Clic sobre el elemento al que se refiere (se engancha a la línea más cercana) y después donde va el texto', relleno: 'Clic en un equipo para rellenarlo (si tienes varios elegidos con la ventana, se aplica a todos) · Esc termina', piso: 'Clic a la altura del piso terminado (nivel ±0,00): desde ahí se miden las alturas de las normas', conjunto: 'Clic donde va la esquina superior izquierda del conjunto', figpan: E.figForma === 'poly' ? 'Clic en cada esquina de la figura · Enter o clic en la primera cierra' : 'Clic en las 4 esquinas (arriba-izq, arriba-der, abajo-der, abajo-izq): sirve en perspectiva', figura: E.figK === 'poly' ? 'Clic en cada esquina · Enter, doble clic o clic en la primera esquina cierra' : ['rect', 'circ'].includes(E.figK) ? (E.figK === 'circ' ? 'Clic en el centro y después en el borde · o escribe el radio en metros' : 'Clic en una esquina y después en la opuesta · o escribe el ancho, Tab y el alto en metros') : 'Clic en cada punto · Enter o doble clic termina · escribe el largo en metros y Tab para el ángulo', texto: 'Clic donde va el texto', norte: 'Clic donde va el norte', pan: 'Arrastra para mover la vista',
    sel: E.step === 'etiquetas' ? 'Doble clic en una etiqueta, cota o texto para editarla · arrástrala para moverla · Supr la quita' : E.step === 'paneles' ? (techoAct() && techoAct().modo === 'manual' ? 'Clic en un lugar vacío del techo para poner un bloque · clic en un bloque para editarlo' : 'Clic en un techo para elegirlo · clic en un panel lo saca o devuelve') : 'Clic para seleccionar · arrastra para mover · Supr borra'
  }[t] || '';
}
function pista() {
  const h = $('#hint'), txt = textoPista(), op = $('#pista'); if (op) { op.textContent = txt; op.title = txt; } if (!h) return;
  h.textContent = txt; h.hidden = !txt || enMuro() || escMuro();   // en el muro ese lugar es de los avisos de holgura; la ayuda queda en la barra de estado
}

/* ---------- Hojas de diseño: pestañas, cambiar, crear, editar ---------- */
function barraHojas() {
  const P = E.proyecto, hs = P.hojas || [];
  const tab = (id, nombre, tipo, foto) => `<button class="hoja-tab" data-act="hoja" data-id="${id || ''}" aria-pressed="${(id || null) === E.hojaId}" title="${esc(nombre)}${foto ? '' : ' · sin foto'}">${ic(ICONO_HOJA[tipo] || 'crop', 14)}<span>${esc(nombre)}</span>${foto ? '' : '<em class="sin-foto" aria-hidden="true"></em>'}</button>`;
  return `<nav class="hojas-bar" aria-label="Hojas de diseño"><span class="hojas-t">Hojas</span>
    ${tab(null, nombrePrincipal(P), tipoPrincipal(P) === 'techo' ? 'principal' : tipoPrincipal(P), !!P.img)}${hs.map(h => tab(h.id, h.nombre, h.tipo, !!h.img)).join('')}
    <button class="hoja-mas" data-act="hoja-nueva" title="Agregar una hoja de diseño: otra foto con su escala y sus dibujos">${ic('plus', 14)}<span>Nueva hoja</span></button>
    <span class="tb-sp"></span><button class="hoja-ed" data-act="hoja-renombrar" title="Cambiar el nombre de la hoja activa (también: doble clic en la pestaña)">Cambiar nombre</button><button class="hoja-ed" data-act="hoja-duplicar" title="Hacer una copia de la hoja activa con su foto y sus dibujos">Duplicar hoja</button><button class="hoja-ed" data-act="hoja-editar" title="Tipo, nombre o borrar la hoja activa">Editar hoja</button></nav>`;
}
/* ---------- Guardar un equipo del dibujo en Mis equipos, con su medida real ---------- */
/* Copia de las medidas del modelo que queda en el proyecto (sirve si se abre en otro navegador) */
const datosModelo = M => JSON.parse(JSON.stringify({ item: M.item, modelo: M.modelo, ancho: M.ancho, alto: M.alto, prof: M.prof, potencia: M.potencia, torre: M.torre, libre: M.libre }));
async function guardarComoEquipo() {
  const p = E.p, e = E.sel && p.equipos.find(x => x.id === E.sel.id); if (!e) return;
  const M = e.modelo && (modeloPorId(e.modelo) || e.modeloDatos), s = escala(p), md = medidaEquipo(p, e), real = esReal(p, e);
  /* medida propuesta: la escrita o la del modelo; si es un símbolo en una hoja con escala, la que tiene dibujada */
  let ancho = e.mw || (M && M.ancho) || null, alto = e.mh || (M && M.alto) || null, prof = (M && M.prof) || (!['libre', 'marca'].includes(e.k) && EQUIPOS[e.k] ? EQUIPOS[e.k].h : null);
  if (!M && real && !e.mw) { ancho = md.w; alto = md.h; }
  if (!real && s && !md.simbolo) { ancho = Math.round(md.w); }
  if (!real && s && md.simbolo && (e.mw || e.f)) { const Q = tamEquipoPx(p, e); ancho = Math.round(Q.w * s); alto = Math.round(Q.h * s); }
  const r = await dialogoEquipo({ k: ['libre', 'marca'].includes(e.k) ? 'otro' : e.k, item: e.rotulo || (e.txt || '').replace(/\n/g, ' ') || (M && M.item) || '', ancho, alto, prof, libre: M && M.libre });
  if (!r || !E) return;
  antes();
  if (e.k === 'libre') { delete e.modo; delete e.txt; delete e.color; }
  e.k = r.k; e.modelo = r.id; e.modeloDatos = datosModelo(r); delete e.mw; delete e.mh; delete e.f;
  if (!e.rotulo) e.rotulo = r.item;
  despues(); render();
}
/* ---------- Configuración: normas y equipos (página aparte; se vuelve al mismo proyecto) ---------- */
function abrirConfig(tab) {
  const P = E.proyecto, volver = alSalir;
  guardarYa().then(() => { cerrarEditor(); paginaConfig(() => { history.replaceState(null, '', '#p=' + P.id); abrirEditor(P, volver); }, tab); });
}
function renombrarHoja() {
  const h = hojaActiva(), P = E.proyecto, actual = h ? h.nombre : nombrePrincipal(P);
  const n = (window.prompt('Nombre de la hoja:', actual) || '').trim(); if (!n || n === actual) return;
  antes(); if (h) h.nombre = n; else P.nombreHojaPrincipal = n; despues(); render();
}
function duplicarHoja() {
  const P = E.proyecto, h = hojaActiva(), src = h || P, tipo = h ? h.tipo : (tipoPrincipal(P) === 'techo' ? 'otra' : tipoPrincipal(P));
  const copia = nuevaHoja(tipo, `${h ? h.nombre : nombrePrincipal(P)} (copia)`);
  CLAVES_HOJA.forEach(k => { if (src[k] !== undefined) copia[k] = k === 'img' ? src[k] : clone(src[k]); });
  delete copia.medidas;   // si no, los metros por pedir se contarían dos veces
  antes(); const hs = (P.hojas ||= []), i = h ? hs.indexOf(h) + 1 : 0; hs.splice(i, 0, copia); despues(false);
  cambiarHoja(copia.id); toast('Hoja duplicada');
}
function cambiarHoja(id) {
  id = id || null; if (id === E.hojaId) return;
  E.hojaId = id; E.p = vistaHoja(E.proyecto, id);
  E.sel = null; E.temp = null; E.D = null; E.selPanels.clear(); E.V = null; E.strAct = E.p.strings[0]?.id || null;
  if (!pasosVisibles().some(([k]) => k === E.step)) E.step = E.p.img ? 'equipos' : 'escala';
  if (id && !['ficha', 'lamina'].includes(E.step) && !E.p.img) E.step = 'escala';
  MV.limpiar(); E.tool = HERR_DEF[E.step]; herrMuro();
  render(); pista(); programarGuardado();
  cargarImg(E.p.img).then(() => { if (!E) return; ajustarVista(); dibujarTodo(); });
}
/* La hoja principal es la del dron (techo con paneles y strings). Si se borra, la siguiente hoja pasa a ser la principal;
   si no queda hoja de dron, «Nueva hoja» permite crear otra, y la principal de ese momento pasa a ser una hoja más. */
const vaciarPrincipal = P => { const v = nuevaHoja('otra'); CLAVES_HOJA.forEach(k => { if (k in v && k !== 'id') P[k] = clone(v[k]); else delete P[k]; }); };
function principalAHoja(P) {
  const h = nuevaHoja(tipoPrincipal(P) === 'techo' ? 'otra' : tipoPrincipal(P), nombrePrincipal(P));
  CLAVES_HOJA.forEach(k => { if (P[k] !== undefined) h[k] = k === 'img' ? P[k] : clone(P[k]); });
  return h;
}
function hojaAPrincipal(P, h) {
  vaciarPrincipal(P); CLAVES_HOJA.forEach(k => { if (h[k] !== undefined) P[k] = k === 'img' ? h[k] : clone(h[k]); });
  P.tipoHojaPrincipal = h.tipo; P.nombreHojaPrincipal = h.nombre; P.hojas = P.hojas.filter(x => x !== h);
}
function dialogoHoja(h) {
  const nueva = !h, principal = h === 'principal', P = E.proyecto;
  const hayDron = tipoPrincipal(P) === 'techo', otras = (P.hojas || []).length > 0;
  const tipoAct = nueva ? 'canalizacion' : principal ? tipoPrincipal(P) : h.tipo;
  const nombre = nueva ? TIPOS_HOJA.canalizacion : principal ? nombrePrincipal(P) : h.nombre;
  const TIPOS = principal || (nueva && !hayDron) ? TIPOS_PRINCIPAL : TIPOS_HOJA;
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form method="dialog"><h2>${nueva ? 'Nueva hoja de diseño' : 'Hoja de diseño'}</h2>
    <p class="mut">${nueva ? 'Cada hoja tiene su propia foto, escala y dibujos: el recorrido de la canalización, la zona de equipos, el cargador… Después eliges en el informe cuáles mostrar.' : principal ? `La hoja principal es la primera foto del proyecto: el techo con paneles (foto de dron) en un proyecto fotovoltaico, o por ejemplo el cargador en un proyecto EXT. Solo ella lleva techos y strings.${otras ? ' Si la borras, la siguiente hoja pasa a ser la principal.' : ''}` : ''}${nueva && !hayDron ? ' No hay hoja de dron: puedes crear una (la hoja principal actual pasa a ser una hoja más).' : ''}</p>
    ${`<div class="f"><span>Tipo</span><div class="hoja-tipos">${Object.entries(TIPOS).map(([k, n]) => `<label><input type="radio" name="tipo" value="${k}" ${k === tipoAct ? 'checked' : ''}><span>${ic(ICONO_HOJA[k], 15)} ${n}</span></label>`).join('')}</div></div>`}
    <label class="f"><span>Nombre</span><input class="in" name="nombre" value="${esc(nombre)}" required maxlength="60"></label>
    <div class="row end">${!nueva && (!principal || otras) ? '<button class="btn del" value="borrar" formnovalidate>Borrar hoja</button><span class="tb-sp"></span>' : ''}<button class="btn" value="cancel" formnovalidate>Cancelar</button><button class="btn pri" value="ok">${nueva ? 'Crear hoja' : 'Guardar'}</button></div></form>`;
  document.body.appendChild(d); d.showModal();
  const nom = d.querySelector('[name=nombre]'); let tocado = false; nom.addEventListener('input', () => { tocado = true; });
  d.querySelectorAll('[name=tipo]').forEach(r => r.addEventListener('change', () => { if ((nueva || principal) && !tocado) nom.value = r.value === 'techo' ? 'Techo (dron)' : TIPOS[r.value]; }));
  d.addEventListener('close', () => {
    const v = d.returnValue, fd = new FormData(d.querySelector('form')), n = String(fd.get('nombre') || '').trim();
    if (v === 'ok' && n) {
      antes();
      if (nueva && fd.get('tipo') === 'techo') {     // nueva hoja de dron: pasa a ser la principal
        if (P.img || P.equipos.length || P.rutas.length || P.textos.length) (P.hojas ||= []).unshift(principalAHoja(P));
        vaciarPrincipal(P); P.tipoHojaPrincipal = 'techo'; P.nombreHojaPrincipal = n; despues(false); E.hojaId = '__nueva__'; cambiarHoja(null); toast('Sube la foto de dron y traza su escala');
      }
      else if (nueva) { const hh = nuevaHoja(fd.get('tipo') || 'otra', n); const enPersp = hh.tipo === 'perspectiva'; if (enPersp) hh.sinEscala = true; (P.hojas ||= []).push(hh); despues(false); cambiarHoja(hh.id); toast(enPersp ? 'Sube la foto y después, en Paneles, marca los 4 puntos' : 'Sube la foto de esta hoja y traza su escala'); }
      else if (principal) { P.nombreHojaPrincipal = n; P.tipoHojaPrincipal = fd.get('tipo') || 'techo'; if (!pasosVisibles().some(([k]) => k === E.step)) { E.step = 'escala'; E.tool = HERR_DEF.escala; } despues(); render(); }
      else { h.nombre = n; h.tipo = fd.get('tipo') || h.tipo; despues(); render(); }
    }
    if (v === 'borrar' && principal && confirm(`¿Borrar la hoja "${nombrePrincipal(P)}" con su foto, techos, paneles y strings? La hoja «${P.hojas[0].nombre}» pasa a ser la principal.`)) { antes(); hojaAPrincipal(P, P.hojas[0]); E.hojaId = '__borrada__'; cambiarHoja(null); despues(); }
    else if (v === 'borrar' && !principal && confirm(`¿Borrar la hoja "${h.nombre}" con su foto y sus dibujos?`)) { antes(); P.hojas = P.hojas.filter(x => x.id !== h.id); E.hojaId = '__borrada__'; cambiarHoja(null); despues(); }
    d.remove();
  });
}

/* ---------- Panel derecho ---------- */
function panel() {
  const el = $('#props'); if (!el || !E) return;
  if (E.step === 'ficha') { el.innerHTML = panelFicha(E.proyecto); return; }
  if (E.step === 'informe') { el.innerHTML = panelInforme(E.proyecto); refrescarBarra(); return; }
  if (E.step === 'unilineal') { el.innerHTML = panelUnilineal(E.proyecto); return; }
  if (E.step === 'lamina') { el.innerHTML = panelLamina(E.proyecto, E.R, E.SI, { cambio: cambioPagina, rerender: () => panel() }); return; }
  const p = E.p, R = E.R, s = escala(p);
  let h = '';
  // Secciones fijas (sin desplegar): arriba el resumen del paso, después las propiedades de lo elegido
  const caja = cajaP;
  const { num, rango, seg } = formu();
  const sl = E.sel;
  // Propiedades de lo elegido (paleta Propiedades). Techo y bloque tienen la suya en Techos y Paneles; la etiqueta y el texto se editan con doble clic (editarRapido).
  const propiedades = () => sl && sl.t !== 'etq' && sl.t !== 'texto' && !(sl.t === 'roof' && ['techos', 'paneles'].includes(E.step)) && !(sl.t === 'bloque' && E.step === 'paneles') ? caja(`Propiedades · ${nombreSel(sl)}`, propsSel(sl, { num, rango, seg }), 'pp-prop') : '';

  if (escMuro()) h += MV.panelEscala(num) + propiedades();
  else if (E.step === 'escala') {
    const gsd = droneGSD(p), dif = s && gsd ? Math.abs(gsd - s) / s * 100 : null;
    h += caja(hojaCorta() ? 'Foto y escala' : 'Escala de la foto', `
      ${!p.ref ? `<p class="mut">Traza una línea sobre algo que mediste en terreno (barra de arriba) y escribe su largo. ${hojaCorta() ? 'Es opcional: sin escala igual puedes dibujar equipos, canalización y textos.' : ''}</p>` : ''}
      <dl class="dl"><dt>Referencia</dt><dd>${p.ref && p.ref.mm ? fmt(p.ref.mm / 1000, 2) + ' m' : p.ref ? 'Falta el largo' : 'Sin trazar'}</dd><dt>Escala</dt><dd>${s ? `1 px = ${fmt(s, 1)} mm` : '—'}</dd></dl>
      ${p.ref ? num('ref.mm', p.ref.mm ? fmt(p.ref.mm / 1000, 2) : '', { l: 'Largo real', u: 'm' }) : ''}
      <div class="sub">${ic('drone')} Datos del dron ${p.drone && p.drone.ejemplo ? '<span class="tag">ejemplo</span>' : ''}</div>
      ${p.drone && p.drone.alt ? `<dl class="dl"><dt>Altura de vuelo</dt><dd>${fmt(p.drone.alt, 1)} m</dd><dt>Focal 35 mm</dt><dd>${p.drone.f35} mm</dd><dt>Escala según dron</dt><dd>${gsd ? `1 px = ${fmt(gsd, 1)} mm` : '—'}</dd></dl>
        ${num('drone.roofH', fmt(p.drone.roofH || 0, 1), { l: 'Altura del techo', u: 'm' })}
        <p class="mut">Altura del techo sobre el punto desde donde despegó el dron (la altura de vuelo se mide desde ahí). Si despegó desde el mismo techo, deja 0.</p>
        ${p.ref && p.ref.dron ? `<div class="aviso ok">${ic('drone', 16)}<span>La escala sale del dron: cambia sola con la altura del techo.</span></div>`
          : gsd ? `<button class="btn sm" data-act="usar-dron">${ic('drone', 14)} ${s ? 'Cambiar a la escala del dron' : 'Usar la escala del dron'}</button>` : ''}
        ${dif != null && !(p.ref && p.ref.dron) ?`<div class="aviso ${dif <= 8 ? 'ok' : 'warn'}">${ic(dif <= 8 ? 'check' : 'alert', 16)}<span>${dif <= 8 ? `Referencia y dron coinciden (diferencia ${fmt(dif, 0)} %).` : `Referencia y dron difieren ${fmt(dif, 0)} %. Revisa la medida o la altura del techo.`}</span></div>` : ''}`
      : `<p class="mut">Sube la foto original del dron (sin pasar por WhatsApp) para leer la altura de vuelo y validar la escala.</p>`}`);
    h += propiedades();
  }
  if (E.step === 'techos') {
    h += caja('Techos', `<div class="lista">${p.roofs.map((r, i) => `<button class="li" data-act="sel-roof" data-id="${r.id}" aria-pressed="${E.sel && E.sel.id === r.id}"><b>Techo ${i + 1}</b><span>${r.closed ? `${fmt(R.porTecho[i].area, 1)} m² · incl. ${r.incl}°` : 'sin cerrar'}</span></button>`).join('') || '<p class="mut">Sin techos todavía: usa «Techo» en la barra de arriba. Puedes escribir el largo de cada lado en metros y activar ORTO (F8).</p>'}</div>
      <dl class="dl"><dt>Área total</dt><dd>${R.area ? fmt(R.area, 1) + ' m²' : '—'}</dd></dl>
      ${p.roofs.length ? num('hoja.retiro', fmt(retiroGeneral(p) / 1000, 2), { l: 'Retiro al borde (todos los techos)', u: 'm' }) : ''}`);
    const r = techoAct(), ri = r ? p.roofs.indexOf(r) : -1, T = ri >= 0 ? R.porTecho[ri] : null;
    if (r) h += caja(`Techo ${ri + 1}`, `${r.closed ? `${rango('roof.incl', r.incl || 0, 0, 60, 'Inclinación del techo')}
        ${r.incl ? pendienteHtml(r) : ''}
        <label class="f"><span>Tipo de cubierta (para el anclaje de las notas de obra)</span><select class="in" data-campo="roof.tipoTecho"><option value="">Sin definir</option>${CUBIERTAS.map(([k, n]) => `<option value="${k}" ${r.tipoTecho === k ? 'selected' : ''}>${n} · ${ANCLAJE[k]}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" data-campo="roof.retiroPropio" ${r.retiroPropio ? 'checked' : ''}> Retiro al borde distinto en este techo</label>
        ${r.retiroPropio ? num('roof.setback', fmt((r.setback ?? 400) / 1000, 2), { l: 'Retiro al borde de este techo', u: 'm' }) : `<p class="mut">Usa el retiro general: ${fmt(retiroGeneral(p) / 1000, 2)} m.</p>`}` : ''}
        ${propsSel({ t: 'roof', id: r.id }, { num, rango, seg })}`, 'pp-prop');
    h += propiedades();
  }
  if (E.step === 'elementos') {
    const usados = Object.entries(ZONAS).map(([k, Z]) => [Z, p.zonas.filter(z => z.k === k).length]).filter(x => x[1]);
    h += caja('Elementos', usados.length ? `<dl class="dl">${usados.map(([Z, n]) => `<dt><i class="sw-mini" style="background:${Z.c}"></i>${Z.n}</dt><dd>${n}</dd>`).join('')}</dl>`
      : `<p class="mut">Marca lo que no puede llevar paneles: elige el tipo en la barra de arriba y arrastra sobre la foto.</p>`);
    h += propiedades();
  }
  if (E.step === 'paneles' && hojaCorta()) {
    if (E.hojaId) { const hay = fuentes(E.proyecto, E.hojaId).length, n = p.persp ? panelesPersp(p, celdasFigura).length : 0;
      h += caja('Paneles en perspectiva', !p.img ? '<p class="mut">Sube primero la foto de esta hoja (paso Escala).</p>' : !hay ? '<p class="mut">Primero pon los paneles en la hoja del techo; después se pueden mostrar en esta foto.</p>'
        : `<p class="mut">${p.persp ? (n ? `${n} paneles traídos de la foto del techo. Si los cambias allá, aquí se actualizan solos. No se suman al proyecto otra vez.` : 'No hay paneles que mostrar: revisa la hoja del techo o vuelve a marcar los puntos.') : 'Marca los mismos 4 puntos del techo en la foto de dron y en esta, y los paneles aparecen aquí con su perspectiva.'}</p>
        <div class="row"><button class="btn sm${p.persp ? '' : ' pri'}" data-act="persp">${ic('grid', 14)} ${p.persp ? 'Ajustar los 4 puntos' : 'Marcar los 4 puntos'}</button>${p.persp ? `<button class="btn sm del" data-act="persp-quitar">Quitar</button>` : ''}</div>`); }
    h += caja('Paneles en esta hoja', `<p class="mut">Esta hoja no tiene techos con paneles calculados. Con la barra de arriba puedes dibujar paneles, rieles y perfiles a mano (también en perspectiva).</p>`);
  }
  if (E.step === 'paneles' && !hojaCorta()) {
    const r = techoAct(), ri = r ? p.roofs.indexOf(r) : -1, T = ri >= 0 ? R.porTecho[ri] : null;
    const figs = p.figPaneles || [], nFig = figs.filter(x => x.contar).reduce((t, x) => t + nPanelesFig(x), 0);
    h += caja('Paneles del proyecto', `<div class="kpis"><div><b>${R.n}</b><span>paneles</span></div><div><b>${fmt(R.kwp, 2)}</b><span>kWp</span></div><div><b>${R.area ? fmt(R.area, 0) : '—'}</b><span>m² de techo</span></div></div>
      ${R.rieles && (R.rieles.mm || R.rieles.mmPerfil || p.rutas.some(x => x.k === 'riel' || x.k === 'perfil')) ? `<dl class="dl">${R.rieles.mm || p.rutas.some(x => x.k === 'riel') ? `<dt>Riel</dt><dd>${fmt((R.rieles.mm / 1000) + p.rutas.filter(x => x.k === 'riel').reduce((t, x) => t + largoRuta(p, x), 0), 1)} m</dd>` : ''}${R.rieles.mmPerfil || p.rutas.some(x => x.k === 'perfil') ? `<dt>Perfil</dt><dd>${fmt((R.rieles.mmPerfil / 1000) + p.rutas.filter(x => x.k === 'perfil').reduce((t, x) => t + largoRuta(p, x), 0), 1)} m</dd>` : ''}${nFig ? `<dt>Paneles dibujados que se suman</dt><dd>${nFig}</dd>` : ''}</dl>` : nFig ? `<dl class="dl"><dt>Paneles dibujados que se suman</dt><dd>${nFig}</dd></dl>` : ''}
      <div class="lista">${p.roofs.filter(t => t.closed).map(t => { const i = p.roofs.indexOf(t); return `<button class="li" data-act="sel-roof" data-id="${t.id}" aria-pressed="${r && r.id === t.id}"><b>Techo ${i + 1}</b><span>${R.porTecho[i].n} paneles · ${t.modo === 'manual' ? `bloques (${(t.bloques || []).length})` : `automático, ${inclPanelesDe(t)}°`}</span></button>`; }).join('') || '<p class="mut">Dibuja un techo primero (paso Techos).</p>'}</div>
      ${!r && p.roofs.some(t => t.closed) ? '<p class="mut">Elige un techo (en la lista o con un clic en el dibujo) para poner sus paneles.</p>' : ''}`);
    // El bloque elegido se edita en su ventana, junto a este panel (ventanaBloque)
    if (r) {
      const bajaTxt = `${fmt(dirBaja(r).ang, 0)}°`, sobre = r.inclPan == null;
      const rl = rielesDe(r), rm = rl.modo || 'no', pf = perfilesDe(r), pl = pf.largo === 'techo' ? 'techo' : 'bloque';
      h += caja(`Techo ${ri + 1}`, `<p class="mut">${r.incl || 0}°, baja ${bajaTxt}, retiro ${fmt(retiroDe(p, r) / 1000, 2)} m (se cambia en Techos)</p>
        <div class="sub">Paneles</div>
        ${seg('roof.modo', r.modo || 'auto', [['auto', 'Automático'], ['manual', 'Bloques']])}
        <label class="f"><span>Panel</span><select class="in" data-campo="roof.panel">${PANELES.map(x => `<option value="${x.id}" ${panelDe(p, r).id === x.id ? 'selected' : ''}>${x.n}</option>`).join('')}</select></label>
        ${r.modo === 'manual' ? `
          <p class="mut">Clic en un lugar vacío del techo pone un bloque (filas × col. en la barra de arriba). Clic en un bloque muestra sus propiedades aquí.</p>
          <div class="lista">${(r.bloques || []).map((b, bi) => { const n = R.panels.filter(pn => pn.ri === ri && pn.bi === bi && !pn.off && !pn.bad).length;
            return `<button class="li" data-act="sel-bloque" data-ri="${ri}" data-bi="${bi}" aria-pressed="${E.sel && E.sel.t === 'bloque' && E.sel.ri === ri && E.sel.bi === bi}"><b>Bloque ${bi + 1}</b><span>${b.f}×${b.c} · ${n} paneles</span><em>${b.incl != null ? b.incl : inclPanelesDe(r)}°</em></button>`; }).join('') || '<p class="mut">Sin bloques todavía.</p>'}</div>
          ${R.panels.some(pn => pn.rid === r.id && pn.bad) ? `<div class="aviso warn">${ic('alert', 16)}<span>Hay paneles en rojo (fuera del techo, en el retiro, sobre una zona o en sombra). No se cuentan.</span></div>` : ''}` : `
          <label class="chk"><input type="checkbox" data-campo="roof.inclSobre" ${sobre ? 'checked' : ''}> Sobrepuestos al techo (${r.incl || 0}°)</label>
          ${sobre ? '' : rango('roof.inclPan', r.inclPan, 0, 60, 'Inclinación de los paneles (estructura)') + flechasPan('roof.bajaSel', r.bajaPan || (r.alNorte !== false && p.norte ? 'norte' : ''), escala(p) ? geomTecho(p, r, escala(p)).baja : null)}
          ${T && T.sombra ? `<dl class="dl"><dt>Separación por sombra</dt><dd>${fmt(T.sombra / 10, 0)} cm entre filas</dd></dl>` : ''}
          ${seg('roof.orient', r.orient || 'v', [['v', 'Vertical'], ['h', 'Horizontal']])}
          ${rango('roof.ang', r.ang || 0, -90, 90, 'Giro de los paneles')}
          <button class="btn sm" data-act="alinear">${ic('rot', 15)} Alinear con el borde más largo</button>
          ${num('roof.sepFila', fmt((r.sepFila ?? GAP_FILA) / 10, 0), { l: sobre ? 'Espacio entre filas' : 'Espacio mínimo entre filas', u: 'cm' })}
          ${(r.off || []).length ? `<button class="btn sm" data-act="devolver">Devolver ${r.off.length} panel(es) sacados</button>` : ''}`}
        <div class="sub">Rieles</div>
        ${seg('riel.modo', rm, [['no', 'Sin'], ['perp', 'Perpendiculares'], ['paral', 'Paralelos']])}
        ${rm !== 'no' ? num('riel.d', rl.d ? fmt(rl.d / 10, 0) : '', { l: 'Distancia entre los 2 rieles', u: 'cm' }, `placeholder="${fmt((rm === 'paral' ? panelDe(p, r).w : panelDe(p, r).h) / 20, 0)} (la mitad del panel)"`) : ''}
        ${R.rieles && R.rieles.porTecho[ri] ? `<dl class="dl"><dt>Metros de riel (techo)</dt><dd>${fmt(R.rieles.porTecho[ri] / 1000, 1)} m</dd></dl>` : ''}
        <div class="sub">Perfiles</div>
        ${seg('perf.modo', pf.on ? (pf.modo === 'paral' ? 'paral' : 'perp') : 'no', [['no', 'Sin'], ['perp', 'Perpendiculares'], ['paral', 'Paralelos']])}
        ${pf.on ? `<label class="f"><span>Largo</span>${seg('perf.largo', pl, [['bloque', 'Sobresalen'], ['techo', 'Hasta el techo']])}</label>
          ${pl === 'bloque' ? num('perf.sob', pf.sob != null ? fmt(pf.sob / 10, 0) : '', { l: 'Cuánto sobresalen del bloque', u: 'cm' }, 'placeholder="15"') : ''}
          ${num('perf.d', pf.d ? fmt(pf.d / 10, 0) : '', { l: 'Distancia entre los 2 perfiles', u: 'cm' }, `placeholder="${fmt((pf.modo === 'paral' ? panelDe(p, r).w : panelDe(p, r).h) / 20, 0)} (la mitad del panel)"`)}` : '<p class="mut">Van aparte de los rieles: se pueden poner los dos, en el mismo sentido o cruzados.</p>'}`, 'pp-prop');
    }
  }
  if (E.step === 'paneles') h += propiedades();
  if (E.step === 'strings') {
    const S = E.SI, inv = S.inv, secF = seccionFicha(p), celSec = campoFicha('Conductor UG - Inversor Calibre').celda;
    h += caja('Inversor', `<dl class="dl"><dt>Modelo</dt><dd>${esc(inv.modelo)}${(p.cantInv || 1) > 1 ? ' × ' + p.cantInv : ''}</dd><dt>MPPT</dt><dd>${inv.mppt} · ${inv.vmin}–${inv.vmax} V</dd><dt>Potencia DC/AC</dt><dd>${fmt(S.pw / 1000, 2)} kWp / ${inv.kw} kW (${fmt(S.ratio * 100, 0)} %)</dd><dt>Sin string</dt><dd class="${S.sinString ? 'neg' : ''}">${S.sinString} paneles</dd></dl><button class="btn sm" data-act="paso" data-k="equipos">Cambiar en Equipos</button>`);
    h += caja('Strings', `<div class="lista">${S.lista.map(x => `<div class="str ${E.strAct === x.st.id ? 'on' : ''}">
        <button class="str-h" data-act="str-act" data-id="${x.st.id}"><i class="sw" style="background:${colorString(p, x.st)}"></i><b>String ${x.idx + 1}</b><span>${x.nombre} · ${x.n} mód.</span>${x.ok ? ic('check', 15) : ic('alert', 15)}</button>
        ${E.strAct === x.st.id ? `<div class="str-b">
          <div class="row"><label class="f mini"><span>MPPT</span><select class="in" data-campo="str.mppt">${Array.from({ length: inv.mppt }, (_, i) => `<option ${x.st.mppt === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
          <label class="f mini"><span>Largo CC</span><span class="fi"><input class="in" data-campo="str.largo" value="${x.largo}" inputmode="decimal"><em>m</em></span></label>
          ${secF ? '' : `<label class="f mini"><span>Sección</span><span class="fi"><input class="in" data-campo="str.seccion" value="${x.seccion}" inputmode="decimal"><em>mm²</em></span></label>`}</div>
          ${secF ? `<div class="f dato-fijo"><span>Sección del conductor</span><div class="df-v"><b>${fmt(x.seccion, x.seccion % 1 ? 2 : 0)} mm²</b><button type="button" class="lnk" data-act="ir-ficha" data-celda="${celSec}" title="Se cambia en Campos Autocad">Cambiar</button></div>${x.st.seccion && x.st.seccion !== secF ? `<div class="df-m">Escrita a mano. La ficha dice ${fmt(secF, secF % 1 ? 2 : 0)} mm². <button type="button" class="lnk" data-act="str-sec-ficha" data-id="${x.st.id}">Usar la ficha</button></div>` : ''}</div>` : ''}
          <dl class="dl"><dt>Voc / Voc a ${-5}°C</dt><dd>${fmt(x.voc, 1)} / ${fmt(x.vocFrio, 1)} V</dd><dt>Vmp</dt><dd>${fmt(x.vmp, 1)} V</dd><dt>Potencia</dt><dd>${fmt(x.pw, 0)} W</dd><dt>Caída de tensión</dt><dd>${fmt(x.dv, 2)} V · ${fmt(x.dvp, 2)} %</dd></dl>
          ${x.av.map(a => `<div class="aviso warn">${ic('alert', 14)}<span>${a}</span></div>`).join('')}
          <div class="row"><button class="btn sm" data-act="str-vaciar">Quitar paneles</button><button class="btn sm del" data-act="str-del">${ic('trash', 14)} Borrar</button></div></div>` : ''}</div>`).join('') || '<p class="mut">Sin strings. Crea uno con «Nuevo» en la barra de arriba y haz clic en sus paneles, o usa «Armar automático».</p>'}</div>
      ${p.strings.length ? rango('hoja.tamNumStr', Math.round((p.tamNumStr || 1) * 100), 30, 300, 'Tamaño de los números en los paneles (todos)', ' %') + '<p class="mut">Sale igual en el dibujo, el informe y los planos. El de un solo string: doble clic en su número.</p>' : ''}`);
    h += propiedades();
  }
  if (E.step === 'etiquetas') {
    h += propiedades();
    // los elementos (zonas) no llevan nombre salvo que se pida: su etiqueta se enciende con etq.ver
    const ocultaEtq = (of, x) => of === 'zona' ? !(x.etq && x.etq.ver) : !!(x.etq && x.etq.oculta);
    const grupo = (of, titulo, xs, nombre) => xs.length ? `<div class="sub sub-ojo"><button class="etq-ojo" data-act="etq-ojo-grupo" data-of="${of}" title="${xs.every(x => ocultaEtq(of, x)) ? 'Mostrar todas' : 'Quitar todas'}">${ic(xs.every(x => ocultaEtq(of, x)) ? 'eyeoff' : 'eye', 14)}</button>${titulo}</div><div class="lista etq-lista">${xs.map((x, i) => { const oc = of === 'zona' ? !(x.etq && x.etq.ver) : x.etq && x.etq.oculta;
      return `<div class="etq-f${E.sel && E.sel.t === 'etq' && E.sel.id === idEtq(of, x) ? ' on' : ''}"><button class="etq-ojo" data-act="etq-ojo" data-of="${of}" data-id="${idEtq(of, x)}" title="${oc ? 'Mostrar' : 'Quitar'}">${ic(oc ? 'eyeoff' : 'eye', 14)}</button><button class="etq-n" data-act="etq-sel" data-of="${of}" data-id="${idEtq(of, x)}" ${oc ? 'disabled' : ''}>${esc(nombre(x, i))}</button></div>`; }).join('')}</div>` : '';
    const nEq = x => x.rotulo || EQUIPOS[x.k]?.n || 'Equipo', nMu = x => x.etqTxt || x.n, muro = itemsMuro(p), nRt = x => x.etqTxt || CANAL[x.k]?.corto || 'Canalización', nSt = (x, i) => x.etqTxt || `String ${i + 1}`;
    E.proyecto.etqVisto = true;
    h += caja('Etiquetas', `${rango('hoja.tamEtq', Math.round((p.tamEtq || 1) * 100), 20, 800, 'Tamaño de todas las etiquetas', ' %')}
      ${p.strings.length ? rango('hoja.tamNumStr', Math.round((p.tamNumStr || 1) * 100), 30, 300, 'Tamaño de los números de string en los paneles', ' %') : ''}
      ${p.strings.length ? `<label class="chk"><input type="checkbox" data-campo="hoja.encerrar" ${p.encerrarStrings === true ? 'checked' : ''}> Encerrar los strings (contorno de color)</label>` : ''}
      ${p.roofs.some(r => r.closed) ? `<label class="chk"><input type="checkbox" data-campo="hoja.contornos" ${p.mostrarContornos ? 'checked' : ''}> Mostrar el contorno de los techos</label>` : ''}
      ${grupo('equipo', 'Equipos', p.equipos, nEq)}${grupo('muro', 'Equipos del muro', muro, nMu)}${grupo('ruta', 'Canalizaciones', p.rutas, nRt)}${grupo('string', 'Strings', p.strings, nSt)}
      ${p.zonas.length ? `<div class="sub sub-ojo"><button class="etq-ojo" data-act="zona-ojo-todas" title="${p.zonas.every(z => z.oculta) ? 'Mostrar todas' : 'Ocultar todas'}">${ic(p.zonas.every(z => z.oculta) ? 'eyeoff' : 'eye', 14)}</button>Zonas en el dibujo</div><div class="lista etq-lista">${p.zonas.map(z => `<div class="etq-f"><button class="etq-ojo" data-act="zona-ojo" data-id="${z.id}" title="${z.oculta ? 'Mostrar la zona' : 'Ocultar la zona (sigue sin dejar poner paneles)'}">${ic(z.oculta ? 'eyeoff' : 'eye', 14)}</button><span class="etq-n" style="cursor:default${z.oculta ? ';text-decoration:line-through;opacity:.6' : ''}">${esc(z.txt || z.etqTxt || (ZONAS[z.k] || ZONAS.obs).n)}</span></div>`).join('')}</div><p class="mut">Una zona oculta no sale en el dibujo ni en los planos, pero igual no deja poner paneles. En el paso Elementos se ve tenue para editarla.</p>` : ''}
      ${grupo('zona', 'Elementos (su nombre, si quieres ponerlo)', p.zonas.filter(z => !z.oculta), x => x.etqTxt || (ZONAS[x.k] || ZONAS.obs).n)}
      ${p.zonas.length ? `<label class="chk"><input type="checkbox" data-campo="hoja.nombreDentro" ${p.nombreDentro ? 'checked' : ''}> Nombre dentro del área, en su color (si cabe; si no, va como etiqueta)</label>` : ''}
      ${grupo('incl', 'Inclinación de los paneles (techos automáticos)', p.roofs.filter(r => r.closed && r.modo !== 'manual' && inclPanelesDe(r)), x => x.etqTxt || `Techo ${p.roofs.indexOf(x) + 1} · ${inclPanelesDe(x)}º`)}
      ${grupo('inclb', 'Inclinación de cada bloque', p.roofs.flatMap(r => (r.bloques || []).filter(b => b.id && (b.incl != null ? b.incl : inclPanelesDe(r))).map(b => ({ id: b.id, etq: b.etq, etqTxt: b.etqTxt, incl: b.incl, _r: r }))), x => x.etqTxt || `Bloque · ${x.incl != null ? x.incl : inclPanelesDe(x._r)}º`)}
      ${!p.equipos.length && !muro.length && !p.rutas.length && !p.strings.length ? '<p class="mut">Esta hoja no tiene equipos, canalizaciones ni strings.</p>' : ''}`);
    const conMed = [...p.equipos.filter(x => esReal(p, x)).map(x => ({ x, of: 'equipo', n: nEq(x) })), ...muro.map(x => ({ x, of: 'muro', n: x.n }))], algMed = conMed.some(q => medidaVisible(p, q.x));
    if (conMed.length) h += caja('Medidas de los equipos', `<div class="sub sub-ojo"><button class="etq-ojo" data-act="medidas-todas" data-k="${algMed ? 0 : 1}" title="${algMed ? 'Quitar todas' : 'Mostrar todas'}">${ic(algMed ? 'eye' : 'eyeoff', 14)}</button>Ancho y alto, en mm</div><div class="lista etq-lista">${conMed.map(({ x, of, n }) => `<div class="etq-f"><button class="etq-ojo" data-act="med-ojo" data-of="${of}" data-id="${idEtq(of, x)}" title="${medidaVisible(p, x) ? 'Ocultar' : 'Mostrar'} sus medidas">${ic(medidaVisible(p, x) ? 'eye' : 'eyeoff', 14)}</button><span class="etq-n" style="cursor:default">${esc(n)}</span></div>`).join('')}</div>`);
    h += caja('Cotas y textos', `${rango('hoja.tamCotas', Math.round((p.tamCotas || 1) * 100), 30, 300, 'Tamaño del texto de las cotas', ' %')}
      ${p.cotas.length ? `<div class="lista">${p.cotas.map(c => `<button class="li" data-act="sel-obj" data-t="cota" data-id="${c.id}" aria-pressed="${E.sel && E.sel.id === c.id}"><b>Cota</b><span>${esc(textoCota(p, c))}</span></button>`).join('')}</div>` : ''}
      ${p.textos.length ? `<div class="lista">${p.textos.map(t => `<button class="li" data-act="sel-obj" data-t="texto" data-id="${t.id}" aria-pressed="${E.sel && E.sel.id === t.id}"><b>Texto</b><span>${esc(t.s)}</span></button>`).join('')}</div>` : ''}`);
  }
  if (enMuro()) h += propiedades() + cajaInversor() + MV.panel(num);
  else if (E.step === 'equipos') {
    h += propiedades();
    h += cajaInversor();
    h += cajaNormas(p.suelo != null) + cajaPasar();
    h += caja('Equipos', `${p.equipos.length ? '' : '<p class="mut">Usa «Equipo» en la barra de arriba para ponerlos o un conjunto ya armado.</p>'}
      <label class="chk"><input type="checkbox" data-campo="hoja.verMedidas" ${p.verMedidas ? 'checked' : ''}> Mostrar las medidas de los equipos con medida real (mm)</label>
      ${s ? '' : `${rango('hoja.tamSimb', Math.round((p.tamSimb || 1) * 100), 20, 400, 'Tamaño de los equipos y textos', ' %')}<p class="mut">Esta hoja no tiene escala: los equipos salen con un tamaño aproximado.</p>`}`);
    const canales = p.rutas.filter(r => !['riel', 'otra', 'perfil'].includes(r.k));
    h += caja('Canalización', canales.length ? `<div class="lista">${canales.map(r => { const C = CANAL[r.k] || CANAL.ca, tr = CANAL[r.k]?.dc ? (p.strings.findIndex(st => st.id === r.tramo) + 1 ? `String ${p.strings.findIndex(st => st.id === r.tramo) + 1}` : '') : nombreTramo(r.tramo);
        return `<button class="li" data-act="sel-ruta" data-id="${r.id}" aria-pressed="${E.sel && E.sel.id === r.id}"><i class="ln" style="border-top:3px ${C.dash.length ? 'dashed' : 'solid'} ${C.c}"></i><b>${C.corto}${tr ? ' · ' + esc(tr) : ''}</b><em>${s ? fmt(largoM(p, r.pts), 1) + ' m' : '—'}</em></button>`; }).join('')}</div>
      <p class="mut">El largo de cada tramo pasa a los cuadros de la lámina.</p>` : '<p class="mut">Elige un tipo en la barra de arriba y haz clic en cada punto del recorrido. Enter o doble clic termina.</p>');
  }
  if (E.step === 'equipos' && E.normas) { const chk = checklist(E.proyecto, E.normas), chkOk = chk.filter(c => c.ok).length;
    if (chk.length) h += caja(`Checklist de normas · ${chkOk} de ${chk.length}`, `<details class="chk-d" ${E.chkAbierto ? 'open' : ''}><summary>${chkOk === chk.length ? 'Todo revisado' : `Faltan ${chk.length - chkOk} por revisar`}</summary><div class="normas chk-l">${chk.map(c => `<label class="norma${c.ok ? ' ok' : ''}"><input type="checkbox" data-act="chk-ok" data-k="${esc(c.key)}" ${c.ok ? 'checked' : ''}><span>${esc(c.norma.nombre)}<em>${esc(textoFuente(c.norma))}</em></span></label>`).join('')}</div>
      <p class="mut">Lo que no se puede medir en el dibujo. Es del proyecto completo (todas las hojas) y queda como respaldo de la revisión.</p></details>`); }
  if (E.tool === 'medcan' || sl?.t === 'medida') { const P = propiedades(); h = P + cajaMedidas() + (P ? h.replace(P, () => '') : h); }   // midiendo: el total queda a la vista
  else if (E.step === 'equipos') h += cajaMedidas();
  h += `<div class="pp-pie"><button class="btn pri" data-act="siguiente">Siguiente paso →</button></div>`;
  el.innerHTML = h;
  refrescarBarra();
  ventanaBloque();
}
const cajaP = (titulo, cuerpo, cls = '') => cuerpo ? `<section class="pp pp-fijo ${cls}"><div class="pp-h">${titulo}</div><div class="pp-b">${cuerpo}</div></section>` : '';
/* Metros de canalización por pedir: total del proyecto (todas las hojas) y las líneas de esta hoja */
function cajaMedidas() {
  const p = E.p, T = totalMedidas(E.proyecto), L = p.medidas || [], tr = L.filter(x => x.de), hay = tubosDeHoja().length, m = v => `${fmt(v, 1)} m`;
  return cajaP('Canalización a pedir', `${T.grupos.length ? `<dl class="dl">${T.grupos.map(g => `<dt>${TIPOS_DUCTO[g.tipo] || g.tipo} ${g.dia} mm</dt><dd>${m(g.m)}</dd>`).join('')}</dl>` : '<p class="mut">Traza con «Medir canalización» (clic derecho en la regla, o MC) o trae la canalización ya dibujada.</p>'}
    ${T.sin ? `<div class="aviso warn">${ic('alert', 15)}<span>${T.sin} línea(s) sin largo: su hoja no tiene escala.</span></div>` : ''}
    ${T.hojas.length > 1 ? `<p class="mut">${T.hojas.map(h => `${esc(h.nombre)}: ${m(h.m)}`).join(' · ')}</p>` : ''}
    ${L.length ? `<div class="sub">En esta hoja</div>${tr.length ? `<p class="mut">De lo dibujado: ${tr.length} tramo(s), ${m(tr.reduce((t, x) => t + (largoMedida(p, x) || 0), 0))}</p>` : ''}<div class="lista">${L.filter(x => !x.de).map(x => { const v = largoMedida(p, x); return `<button class="li" data-act="sel-obj" data-t="medida" data-id="${x.id}" aria-pressed="${E.sel?.t === 'medida' && E.sel.id === x.id}"><b>${esc(x.nota || TIPOS_DUCTO[x.tipo] || x.tipo)}</b><span>${x.dia} mm</span><em>${v == null ? '—' : fmt(v, 2) + ' m'}</em></button>`; }).join('')}</div>` : ''}
    <div class="row wrap"><button class="btn sm" data-act="tool" data-k="medcan" aria-pressed="${E.tool === 'medcan'}">Medir</button>${hay || L.some(x => x.de) ? `<button class="btn sm" data-act="med-traer" title="Copia como líneas de medir la canalización dibujada en esta hoja. Al repetirlo se ponen al día">${L.some(x => x.de) ? 'Poner al día con lo dibujado' : 'Traer lo dibujado'}</button>` : ''}${L.length ? `<button class="btn sm" data-act="capa" data-k="medidas">${E.capas.has('medidas') ? 'Ocultar' : 'Mostrar'}</button>` : ''}</div>`);
}
const tubosDeHoja = () => [...tubosHoja(E.p), ...(hojaMuro() ? tubosMuro(E.p) : [])];
/* Inversor del proyecto: se cambia aquí o en Campos Autocad, y los dos quedan iguales. Strings, Unilineal y láminas solo lo muestran */
function cajaInversor() {
  const p = E.proyecto, inv = inversorDe(p);
  return cajaP('Inversor del proyecto', `<label class="f"><span>Modelo</span><select class="in" data-campo="inversor">${['Monofásico', 'Trifásico'].map(fa => `<optgroup label="${fa}s">${INVERSORES.filter(x => x.fase === fa).map(x => `<option value="${x.id}" ${inv.id === x.id ? 'selected' : ''}>${esc(x.modelo)} · ${x.kw} kW</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label class="f"><span>Cantidad de inversores</span><input class="in" data-campo="cantInv" value="${p.cantInv || 1}" inputmode="numeric"></label>
    ${revisarInversor(p).map(a => `<div class="aviso warn">${ic('alert', 15)}<span>${esc(a.t)}</span></div>`).join('')}
    ${p.ficha ? '<p class="mut">Es el mismo de Campos Autocad: al cambiarlo aquí, cambia allá.</p>' : ''}`);
}
/* Normas de la hoja activa. piso = hay nivel de piso; extra = otro botón para marcarlo (muro) */
function cajaNormas(piso, extra = '') {
  const p = E.p, muro = hojaMuro(), avisos = E.normas ? revisarNormas(p, E.normas, contextoProyecto(E.proyecto)) : [], pend = avisos.filter(a => !a.revisada);
  const pide = !piso && (muro || vistaEq(p) === 'elevacion' || p.equipos.some(x => esReal(p, x))), marcar = t => `<button class="btn sm" data-act="tool" data-k="piso" aria-pressed="${E.tool === 'piso'}">${t}</button>`;
  return cajaP(`Normas en el dibujo${pend.length ? ` · ${pend.length} advertencia(s)` : ''}`, `${pide ? `<p class="mut">${muro ? 'Sin nivel de piso no se revisan las alturas. Márcalo en la foto' + (extra ? ' o, si el rectángulo llega hasta el suelo, usa su borde de abajo.' : '.') : 'Para revisar alturas y espacios libres marca el nivel de piso en la foto (vista de frente).'}</p><div class="row wrap">${marcar('Marcar nivel de piso')}${extra}</div>` : ''}
    ${avisos.length ? `<div class="normas">${avisos.map(a => `<label class="norma${a.revisada ? ' ok' : ''}"><input type="checkbox" data-act="norma-ok" data-k="${esc(a.key)}" ${a.revisada ? 'checked' : ''}><span>${esc(a.texto)}<em title="${esc(textoFuente(a.norma))}">${esc(a.norma.nombre)} · ${esc(textoFuente(a.norma))}</em></span></label>`).join('')}</div>
      <p class="mut">Si ya lo revisaste y está bien, marca la casilla y desaparece del dibujo.</p>` : (muro ? piso && tieneMuro(p) : piso || escala(p)) ? `<div class="aviso ok">${ic('check', 16)}<span>Todo cumple las normas activas.</span></div>` : ''}
    <div class="row wrap">${piso ? `${marcar('Marcar el piso de nuevo')}<button class="btn sm" data-act="piso-quitar">Quitar nivel de piso</button>` : ''}<button class="btn sm" data-act="config" data-k="normas">Normas…</button></div>`);
}
/* Hoja «Zona de equipos» de antes, vista de frente: se puede pasar al muro, solo si el usuario lo pide */
const tipoHojaAct = () => E.hojaId ? hojaActiva()?.tipo : tipoPrincipal(E.proyecto);
function cajaPasar() {
  const p = E.p; if (tipoHojaAct() !== 'equipos' || vistaEq(p) !== 'elevacion' || !p.img || !(p.equipos.length + p.rutas.length)) return '';
  return cajaP('Muro de equipos', `<p class="mut">Pasa esta hoja al muro: equipos con su aspecto real, holguras, canalización unida a los equipos y cubicación.${escala(p) ? '' : ' Primero pon la escala de la hoja.'}</p><button class="btn sm" data-act="pasar-muro" ${escala(p) ? '' : 'disabled'}>Pasar a Muro de equipos</button>`);
}
function alMuro() {
  const p = E.p, r = resumenPaso(p);
  if (!confirm(`¿Pasar esta hoja a Muro de equipos?\n\n${r.equipos} equipo(s) y ${r.lineas} canalización(es) se convierten.${r.quedan ? `\n${r.quedan} línea(s) subterráneas, de tierra o libres quedan como están.` : ''}${r.conTramo ? `\n\nOjo: ${r.conTramo} canalización(es) tienen tramo asignado. Los metros del muro no pasan a las tablas ni a la caída de tensión.` : ''}\n\nSe puede deshacer.`)) return;
  antes(); const n = pasarAMuro(p); E.sel = null; E.tool = 'sel'; MV.limpiar(); log('PASAR A MURO'); despues(); render(); pista();
  toast(n ? `Hoja pasada al muro. Revisa ${n} canalización(es): cambiaron de recorrido` : 'Hoja pasada al muro');
}
const largoRuta = (p, r) => escala(p) ? largoM(p, r.pts) : (r.mManual || 0);
const stepper = (campo, val) => `<span class="stp"><button data-act="stp" data-campo="${campo}" data-d="-1">−</button><b>${val}</b><button data-act="stp" data-campo="${campo}" data-d="1">+</button></span>`;
function nombreSel(s) {
  const p = E.p;
  return { roof: () => `Techo ${p.roofs.findIndex(r => r.id === s.id) + 1}`, zona: () => 'Zona', equipo: () => EQUIPOS[(p.equipos.find(e => e.id === s.id) || {}).k]?.n || 'Equipo', ruta: () => { const k = (p.rutas.find(x => x.id === s.id) || {}).k; return k === 'perfil' ? 'Perfil' : k === 'riel' ? 'Riel' : CANAL[k]?.libre ? 'Línea' : 'Canalización'; },
    fig: () => 'Paneles dibujados', forma: () => NOMBRE_FORMA[((p.figuras || []).find(x => x.id === s.id) || {}).f] || 'Figura', etq: () => 'Etiqueta', multi: () => `${s.items.length} objetos`, cota: () => 'Cota', medida: () => 'Medir canalización', texto: () => 'Texto', norte: () => 'Norte', det: () => 'Burbuja de detalle', ref: () => 'Referencia', bloque: () => 'Bloque de paneles' }[s.t]?.() || '';
}
function propsSel(s, { num, rango, seg }) {
  const p = E.p, del = `<button class="btn sm del" data-act="borrar">${ic('trash', 14)} Borrar</button>`;
  if (s.t === 'zona') { const z = p.zonas.find(x => x.id === s.id); if (!z) return '';
    return `<label class="f"><span>Tipo</span><select class="in" data-campo="zona.k">${Object.entries(ZONAS).map(([k, Z]) => `<option value="${k}" ${z.k === k ? 'selected' : ''}>${Z.n}</option>`).join('')}</select></label>
      ${seg('zona.forma', z.forma || 'rect', [['rect', 'Rectángulo'], ['circ', 'Círculo']])}<label class="chk"><input type="checkbox" data-campo="zona.oculta" ${z.oculta ? 'checked' : ''}> Ocultarla en el dibujo y los planos (igual no deja poner paneles)</label>${rango('zona.ang', Math.round(z.ang || 0), -90, 90, 'Giro')}
      <dl class="dl"><dt>Tamaño</dt><dd>${escala(p) ? `${fmt(z.w * escala(p) / 1000, 2)} × ${fmt(z.h * escala(p) / 1000, 2)} m` : '—'}</dd></dl>
      <input class="in" data-campo="zona.det" placeholder="Detalle (opcional)" value="${esc(z.det || '')}">
      <label class="f"><span>Texto dentro de la zona</span><textarea class="in" rows="2" data-campo="zona.txt" placeholder="Se escribe adentro, del tamaño que quepa">${esc(z.txt || '')}</textarea></label>${del}`; }
  if (s.t === 'equipo') { const e = p.equipos.find(x => x.id === s.id); if (!e) return '';
    return `<label class="f"><span>Tipo</span><select class="in" data-campo="eq.k">${Object.entries(EQUIPOS).map(([k, Q]) => `<option value="${k}" ${e.k === k ? 'selected' : ''}>${Q.n}</option>`).join('')}</select></label>
      ${e.k === 'inv' ? `<dl class="dl"><dt>Modelo</dt><dd>${esc(inversorDe(p).modelo)}</dd></dl><p class="mut">El modelo se elige en el paso Strings.</p>` : MODELOS_EQUIPO(e.k).length ? `<label class="f"><span>Modelo</span><select class="in" data-campo="eq.modelo"><option value="">Genérico</option>${MODELOS_EQUIPO(e.k).map(x => `<option value="${esc(idModelo(x))}" ${e.modelo === idModelo(x) ? 'selected' : ''}>${esc(x.item)}${x.id && x.id.startsWith('mq') ? ' (Mis equipos)' : ''}</option>`).join('')}${e.modelo && !modeloPorId(e.modelo) && e.modeloDatos ? `<option value="${esc(e.modelo)}" selected>${esc(e.modeloDatos.item || e.modelo)} (guardado en el proyecto)</option>` : ''}</select></label>` : ''}
      ${e.k === 'libre' ? `<label class="f"><span>Texto adentro</span><textarea class="in" rows="2" data-campo="eq.txt" placeholder="Escribe lo que es (Enter = otra línea)">${esc(e.txt || '')}</textarea></label>` : ''}
      ${!EQUIPOS[e.k]?.soloReal && !EQUIPOS[e.k]?.soloRef ? seg('eq.modo', esReal(p, e) ? 'real' : 'ref', [['ref', 'Símbolo de referencia'], ['real', 'Medida real (de frente)']]) : ''}
      ${!esReal(p, e) ? `<p class="mut">Equipo de referencia: arrastra sus esquinas para agrandarlo o achicarlo.</p>${e.mw || e.f ? '<button class="btn sm" data-act="eq-tam0">Volver a su tamaño inicial</button>' : ''}` : (() => { const base = medidaEquipo(p, { ...e, mw: 0, mh: 0 }); return `<div class="row"><label class="f mini"><span>Ancho</span><span class="fi"><input class="in" data-campo="eq.mw" value="${e.mw || ''}" placeholder="${fmt(base.w, 0)}" inputmode="numeric"><em>mm</em></span></label>
        <label class="f mini"><span>Alto</span><span class="fi"><input class="in" data-campo="eq.mh" value="${e.mh || ''}" placeholder="${fmt(base.h, 0)}" inputmode="numeric"><em>mm</em></span></label></div>
        <p class="mut">Medida real de frente${rectLibreE(e) ? ' (también arrastrando sus esquinas)' : ''}. Vacío = la del ${e.modelo ? 'modelo' : 'símbolo'} (${fmt(base.w, 0)} × ${fmt(base.h, 0)} mm).</p>
        <label class="chk"><input type="checkbox" data-campo="eq.verMed" ${e.verMed === true || (e.verMed !== false && p.verMedidas) ? 'checked' : ''}> Mostrar sus medidas en el dibujo</label>
        ${escala(p) ? '' : rango('eq.f', Math.round((e.f || 1) * 100), 10, 500, 'Tamaño en el dibujo (sin escala)', ' %')}`; })()}
      ${e.k === 'med' && esReal(p, e) ? `<p class="mut">Arrastra cada esquina para darle la forma que tiene en la foto (no tiene que ser rectángulo).</p>${e.esq ? '<button class="btn sm" data-act="eq-esq0">Volver a rectángulo</button>' : ''}` : ''}
      ${e.k === 'inv' ? `<div class="f"><span>Cables de continua (CC)</span><span class="row">${stepper('eq.cc', e.cc || 0)} pares + / −</span></div>
        ${e.cc ? `${seg('eq.ccLado', e.ccLado || 'abajo', [['abajo', 'Salen por abajo'], ['arriba', 'Por arriba']])}<label class="f mini"><span>Largo</span><span class="fi"><input class="in" data-campo="eq.ccL" value="${e.ccL || ''}" placeholder="300" inputmode="numeric"><em>mm</em></span></label>` : ''}` : ''}
      ${e.k === 'bat' ? `<div class="f"><span>Módulos de batería</span><span class="row">${stepper('eq.mods', e.mods || 3)} módulos (de frente se apilan)</span></div>` : ''}
      ${['tg', 'tfv', 'tev'].includes(e.k) ? `<div class="f"><span>Ubicación del tablero</span>${seg('eq.ubic', e.ubic || 'armario', [['armario', 'En armario'], ['intemperie', 'A la intemperie']])}</div>` : ''}

      ${!['inv', 'marca', 'bpc'].includes(e.k) ? `<button class="btn sm" data-act="eq-guardar" title="Guardarlo en Mis equipos con su medida real, para usarlo en otros proyectos">${ic('save', 14)} Guardar como equipo…</button>` : ''}
      <label class="f"><span>Rótulo</span><input class="in" data-campo="eq.rotulo" value="${esc(e.rotulo || '')}" placeholder="${esc(EQUIPOS[e.k].n)}"></label>${rango('eq.ang', Math.round(e.ang || 0), -180, 180, 'Giro')}${del}`; }
  if (s.t === 'ruta') { const r = p.rutas.find(x => x.id === s.id); if (!r) return '';
    const TP = topologia(E.proyecto), sug = tramoDeRuta(p, r.pts, CANAL[r.k]?.dc);
    const tramos = CANAL[r.k]?.dc ? [...p.strings.map((st, i) => [st.id, `String ${i + 1} (${nombreString(st)})`]), ...(TP.bat ? [['bat-inv', nombreTramo('bat-inv')]] : [])] : ['tie', 'riel', 'otra', 'perfil'].includes(r.k) ? [] : tramosDe(TP).filter(id => id !== 'bat-inv').map(id => [id, nombreTramo(id)]);
    const colR = CANAL[r.k]?.libre ? (r.color || '#FFFFFF') : CANAL[r.k]?.c;
    return `<label class="f"><span>Capa de la línea</span><span class="capa-l"><i style="background:${colR}"></i><select class="in" data-campo="ruta.k">${Object.entries(CANAL).map(([k, C]) => `<option value="${k}" ${r.k === k ? 'selected' : ''}>${C.n}</option>`).join('')}</select></span></label>
      <p class="mut">Al cambiar la capa, la línea toma el color y el tipo de esa capa (qué significa cada uno: en Color, barra de arriba).</p>
      ${tramos.length ? `<label class="f"><span>Tramo</span><select class="in" data-campo="ruta.tramo"><option value="">—</option>${tramos.map(([k, n]) => `<option value="${k}" ${r.tramo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${sug && sug !== r.tramo ? `<button class="btn sm" data-act="set" data-campo="ruta.tramo" data-v="${sug}">Usar «${esc(nombreTramo(sug))}» (según los equipos que toca)</button>` : ''}${!r.tramo && !CANAL[r.k]?.dc ? '<p class="mut">Sin tramo, su largo no pasa a las tablas. Se asigna solo si sus extremos tocan dos equipos.</p>' : ''}` : ''}
      ${CON_TUBO.has(r.k) ? `<label class="f"><span>Diámetro del tubo</span><select class="in" data-campo="ruta.dia">${DIAMETROS.map(d => `<option value="${d}" ${(r.dia || DIA_DUCTO) === d ? 'selected' : ''}>${d} mm</option>`).join('')}</select></label>
        <p class="mut">${p.canalVer ? (escala(p) ? 'Se dibuja a escala.' : 'La hoja no tiene escala: el grosor es aproximado.') : 'Se nota al elegir «Tubos» o «Tubos de color» en la barra de arriba.'} No cambia el ducto de las tablas.</p>` : ''}
      ${!CANAL[r.k]?.riel && !CANAL[r.k]?.libre && !['sub', 'subcc'].includes(r.k) ? `<label class="chk"><input type="checkbox" data-campo="ruta.aSuelo" ${r.aSuelo ? 'checked' : ''}> Va a suelo (no aplica la altura mínima)</label>` : ''}
      ${['riel', 'perfil'].includes(r.k) && !escala(p) ? num('ruta.mManual', r.mManual ?? '', { l: r.k === 'perfil' ? 'Largo real del perfil' : 'Largo real del riel', u: 'm' }) : ''}
      <dl class="dl"><dt>Largo</dt><dd>${escala(p) ? fmt(largoM(p, r.pts), 2) + ' m' : r.mManual ? fmt(r.mManual, 2) + ' m (escrito)' : '— (sin escala)'}</dd><dt>Vértices</dt><dd>${r.pts.length}</dd></dl><p class="mut">Arrastra los cuadros azules para mover vértices. Clic en la medida de un tramo para escribir su largo o su ángulo (Tab cambia).</p>${del}`; }
  if (s.t === 'medida') { const x = (p.medidas || []).find(y => y.id === s.id); if (!x) return ''; const base = largoTrazo(p, x.pts), L = largoMedida(p, x);
    return `<div class="row"><label class="f"><span>Tipo</span><select class="in" data-campo="med.tipo">${Object.entries(TIPOS_DUCTO).map(([k, n]) => `<option value="${k}" ${x.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f"><span>Diámetro</span><select class="in" data-campo="med.dia">${DIAMETROS.map(d => `<option value="${d}" ${+x.dia === d ? 'selected' : ''}>${d} mm</option>`).join('')}</select></label></div>
      ${base == null ? num('med.m', x.m ? fmt(x.m, 2) : '', { l: 'Largo (la hoja no tiene escala)', u: 'm' }) : ''}
      ${num('med.vert', x.vert ? fmt(x.vert, 2) : '', { l: 'Sube o baja (no se ve en la foto)', u: 'm' }, 'placeholder="0"')}
      <label class="f"><span>Nota</span><input class="in" data-campo="med.nota" value="${esc(x.nota || '')}" placeholder="Ej.: bajada al tablero"></label>
      <dl class="dl"><dt>En el dibujo</dt><dd>${base == null ? '—' : fmt(base, 2) + ' m'}</dd><dt>Total</dt><dd>${L == null ? 'Falta el largo' : fmt(L, 2) + ' m'}</dd></dl>
      ${x.de ? '<p class="mut">Viene de la canalización dibujada.</p>' : ''}${del}`; }
  if (s.t === 'multi') { const N = { muro: 'del muro (equipos o canalización)', equipo: 'equipo(s)', ruta: 'línea(s) o canalización(es)', cota: 'cota(s)', texto: 'texto(s)', fig: 'figura(s) de paneles', zona: 'zona(s)', forma: 'figura(s)', medida: 'línea(s) de medir' }, c = {};
    s.items.forEach(x => { c[x.t] = (c[x.t] || 0) + 1; });
    return `<p class="mut">${Object.entries(c).map(([t, n]) => `${n} ${N[t] || t}`).join(' · ')}</p><p class="mut">Arrastra cualquiera para mover todo junto. Ctrl + clic suma o quita uno. Ctrl+C y Ctrl+V copian y pegan. Supr borra todo lo elegido.</p>${del}`; }
  if (s.t === 'fig') { const f = (p.figPaneles || []).find(x => x.id === s.id); if (!f) return '';
    return `${f.pts.length === 4 ? seg('fig.tipo', f.tipo, [['grid', 'Cuadrícula'], ['poly', 'Figura entera']]) : ''}
      ${f.tipo === 'grid' ? `<div class="f"><span>Paneles</span><span class="row">${stepper('fig.f', f.f)} filas × ${stepper('fig.c', f.c)} col.</span></div>` : ''}
      <label class="chk"><input type="checkbox" data-campo="fig.contar" ${f.contar ? 'checked' : ''}> Sumar estos paneles al proyecto</label>
      ${f.contar ? `${num('fig.n', f.n ?? '', { l: 'Cantidad de paneles', u: 'pan.' }, `placeholder="${f.tipo === 'grid' ? (f.f || 1) * (f.c || 1) + ' (filas × columnas)' : 'escríbela'}"`)}
        <label class="f"><span>Panel</span><select class="in" data-campo="fig.panel">${PANELES.map(x => `<option value="${x.id}" ${(f.panel || p.panel) === x.id ? 'selected' : ''}>${x.n}</option>`).join('')}</select></label>
        <dl class="dl"><dt>Se suman</dt><dd>${nPanelesFig(f)} paneles</dd></dl>` : ''}
      <p class="mut">Arrastra los cuadros azules para ajustar las esquinas (en perspectiva también). Clic en la medida de un lado para escribir su largo o su ángulo (Tab cambia).</p>${del}`; }
  if (s.t === 'forma') { const f = (p.figuras || []).find(x => x.id === s.id); if (!f) return ''; const sc = escala(p), m = v => `${fmt(v * sc / 1000, 2)} m`;
    const tipos = f.pts.length === 2 ? ['linea', 'flecha', 'rect', 'circ'] : ['linea', 'flecha', 'poly'];
    const med = !sc ? '' : f.f === 'circ' ? `<dt>Radio</dt><dd>${m(dist(f.pts[0], f.pts[1]))}</dd>` : f.f === 'rect' ? `<dt>Tamaño</dt><dd>${m(Math.abs(f.pts[1][0] - f.pts[0][0]))} × ${m(Math.abs(f.pts[1][1] - f.pts[0][1]))}</dd>` : `<dt>Largo</dt><dd>${fmt(largoM(p, esCerrada(f) ? [...f.pts, f.pts[0]] : f.pts), 2)} m</dd>`;
    return `<div class="f"><span>Forma</span>${seg('forma.f', f.f, tipos.map(k => [k, NOMBRE_FORMA[k]]))}</div>
      ${med ? `<dl class="dl">${med}</dl>` : ''}<p class="mut">Arrástrala para moverla; los cuadros azules mueven sus puntos.${f.f !== 'circ' ? ' Clic en la medida de un lado para escribir su largo o su ángulo (Tab cambia): un rectángulo sigue siendo rectángulo.' : ''}</p>${del}`; }
  if (s.t === 'texto') return '';   // el texto se edita con doble clic (editarRapido)
  if (s.t === 'det') { const d = (p.detalles || []).find(x => x.id === s.id); if (!d) return '';
    return `<p class="mut">Arrastra el círculo para moverlo; el punto azul marca lo que se amplía (arrástralo para cambiarlo).</p>${rango('det.R', Math.max(2, Math.round(radioBurbuja(d) / (p.w || 1000) * 100)), 2, 60, 'Tamaño de la burbuja', ' %')}${num('det.z', fmt(d.z || 3, (d.z || 3) % 1 ? 2 : 0), { l: 'Aumento exacto (no cambia el tamaño de la burbuja)', u: '×' })}
      <label class="chk"><input type="checkbox" data-campo="det.ver" ${d.ver !== false ? 'checked' : ''}> Escribir el aumento bajo la burbuja</label>
      <p class="mut">${escala(p) ? 'En el informe y los planos se escribe la escala real del detalle (por ejemplo ESC. 1:50), según la escala de cada vista.' : 'Se escribe como «DETALLE ×3».'}</p>${del}`; }
  if (s.t === 'norte') return `<div class="f"><span>Color</span>${formu().seg('norte.color', p.norte.color || '', [['', 'Automático'], ['negro', 'Negro'], ['blanco', 'Blanco']])}</div><p class="mut">Automático = blanco sobre la foto y negro sin foto.</p>${rango('norte.ang', Math.round(p.norte.ang), 0, 359, 'Giro del norte')}${rango('norte.tam', Math.round((p.norte.tam || 1) * 100), 20, 500, 'Tamaño del norte', ' %')}${del}`;
  if (s.t === 'cota') { const c = p.cotas.find(x => x.id === s.id); if (!c) return ''; const sc = largoReal(p, c.a, c.b), med = sc != null ? fmt(sc / 1000, 2) : '';
    return `${sc ? `<dl class="dl"><dt>Largo medido</dt><dd>${fmt(sc / 1000, 3)} m</dd></dl>` : ''}
      <label class="f"><span>Medida que se muestra</span><textarea class="in" rows="${String(c.txt || '').split('\n').length}" data-campo="cota.txt" placeholder="${sc ? med + ' (medida automática)' : 'Ej: 2,35 (en metros) o un texto'}">${esc(c.txt || '')}</textarea></label>
      <p class="mut">${sc ? 'Vacío = la medida automática según la escala.' : 'La hoja no tiene escala: escribe la medida real en metros.'}</p>
      ${rango('cota.tam', Math.round((c.tam || 1) * 100), 20, 500, 'Tamaño de esta cota', ' %')}<p class="mut">Doble clic sobre cualquier texto o número del dibujo lo edita ahí mismo.</p>
      ${!sc && parseNum(c.txt) > 0 ? `<button class="btn sm" data-act="cota-escala">${ic('ruler', 14)} Usar esta cota como escala de la hoja</button>` : ''}${del}`; }
  if (s.t === 'ref') return `<p class="mut">Arrastra los extremos para ajustar la línea.</p>${del}`;
  if (s.t === 'roof') { const r = p.roofs.find(x => x.id === s.id); if (!r) return ''; const i = p.roofs.indexOf(r);
    return `<dl class="dl"><dt>Área real</dt><dd>${fmt(E.R.porTecho[i].area, 1)} m²</dd><dt>Vértices</dt><dd>${r.poly.length}</dd><dt>Paneles</dt><dd>${E.R.porTecho[i].n}</dd></dl>${E.step !== 'paneles' ? '<p class="mut">Arrastra los vértices para corregir el contorno. Clic en la medida de un lado para escribir su largo o su ángulo (Tab cambia): el techo se estira y sigue con su forma.</p>' : ''}${del}`; }
  if (s.t === 'bloque') { const r = p.roofs[s.ri], b = r && r.bloques[s.bi]; if (!b) return '';
    return `<div class="f"><span>Tamaño</span><span class="row">${stepper('b.f', b.f)} filas × ${stepper('b.c', b.c)} col.</span></div>
      ${rango('b.ang', Math.round(b.ang ?? r.ang ?? 0), -90, 90, 'Giro')}<button class="btn sm" data-act="blk-paralelo">Paralelo al borde más cercano</button><p class="mut">Ctrl+C copia este bloque · Ctrl+V pega una copia independiente donde está el mouse, en el mismo techo.</p>
      ${seg('b.orient', b.orient || r.orient || 'v', [['v', 'Vertical'], ['h', 'Horizontal']])}
      <div class="sub">Rieles</div>
      ${seg('riel.bModo', (b.rieles && b.rieles.modo !== 'perfil' && b.rieles.modo) || 'hereda', [['hereda', 'Del techo'], ['no', 'Sin'], ['perp', 'Perp.'], ['paral', 'Paral.']])}
      ${b.rieles && ['perp', 'paral'].includes(b.rieles.modo) ? num('riel.bD', b.rieles.d ? fmt(b.rieles.d / 10, 0) : '', { l: 'Distancia entre rieles', u: 'cm' }) : ''}
      <div class="sub">Perfiles</div>
      ${(() => { const bp = b.perfiles || (b.rieles && b.rieles.modo === 'perfil' ? { on: true, largo: b.rieles.largo, sob: b.rieles.sob, d: b.rieles.d } : null), est = bp ? (bp.on ? (bp.modo === 'paral' ? 'paral' : 'perp') : 'no') : 'hereda', bl = bp && bp.largo === 'techo' ? 'techo' : 'bloque', pt = perfilesDe(r);
        return `${seg('perf.bEstado', est, [['hereda', `Del techo (${pt.on ? (pt.modo === 'paral' ? 'paral.' : 'perp.') : 'sin'})`], ['no', 'Sin'], ['perp', 'Perp.'], ['paral', 'Paral.']])}
        ${bp && bp.on ? `${seg('perf.bLargo', bl, [['bloque', 'Sobresalen'], ['techo', 'Hasta el techo']])}
          ${bl === 'bloque' ? num('perf.bSob', bp.sob != null ? fmt(bp.sob / 10, 0) : '', { l: 'Cuánto sobresalen', u: 'cm' }, 'placeholder="15"') : ''}
          ${num('perf.bD', bp.d ? fmt(bp.d / 10, 0) : '', { l: 'Distancia entre perfiles', u: 'cm' })}` : ''}`; })()}
      <label class="chk"><input type="checkbox" data-campo="b.inclHereda" ${b.incl == null ? 'checked' : ''}> Inclinación de los paneles del techo (${inclPanelesDe(r)}°)</label>
      ${b.incl != null ? rango('b.incl', b.incl, 0, 60, 'Inclinación de este bloque') : ''}
      ${(() => { const s = escala(p); if (!s) return ''; const gb = geomBloque(p, geomTecho(p, r, s), b), inc = b.incl != null ? b.incl : (r.inclPan ?? null); if (!(inc > 0)) return '';
        return flechasPan('b.bajaSel', b.baja || (b.alNorte !== false && p.norte ? 'norte' : ''), gb.baja) + (gb.sombra ? `<dl class="dl"><dt>Separación por sombra</dt><dd>${fmt(gb.sombra / 10, 0)} cm ${['abajo', 'arriba'].includes(gb.baja) ? 'entre filas' : 'entre columnas'}</dd></dl><p class="mut">Los paneles de otros bloques que caigan en su sombra quedan en rojo y no se cuentan.</p>` : ''); })()}
      ${num('b.sep', fmt((b.sep ?? GAP_FILA) / 10, 0), { l: 'Entre filas', u: 'cm' })}
      <div class="row"><button class="btn sm" data-act="blk-rep" data-k="der">Repetir →</button><button class="btn sm" data-act="blk-rep" data-k="abajo">Repetir ↓</button></div>${del}`; }
  return '';
}

/* Hacia dónde se inclinan (bajan) los paneles en estructura: «Norte» = solos según el norte del dibujo (el lado bajo
   mira al norte y la sombra cae al sur, separando filas o columnas), o una de las 4 flechas (en el sistema del bloque o techo) */
/* Hacia dónde baja la pendiente del techo, en cualquier dirección: ángulo de AutoCAD (0° = derecha, en contra del reloj),
   girando la flecha del círculo con el mouse (Mayús = de a 15°), escribiéndolo, o «Marcar en el dibujo» (clic en lo alto y después en lo bajo). Avisa si las filas de paneles no la siguen. */
function pendienteHtml(r) {
  const D = dirBaja(r), A = D.ang, rot = -A;   // la flecha del dibujo: 0° = hacia la derecha
  const flecha = `<svg class="pend-dial" viewBox="-12 -12 24 24" role="slider" aria-label="Hacia dónde baja la pendiente" aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(A)}"><title>Arrastra la flecha para girarla (Mayús = de a 15°)</title><circle r="10.5" fill="none" stroke="currentColor" stroke-opacity=".35"/><g transform="rotate(${rot})"><path d="M-7 0H6M2.5 -3.5L7 0L2.5 3.5" fill="none" stroke="#FAB704" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
  return `<div class="f"><span>La pendiente baja hacia</span><div class="pend-fila">${flecha}<span class="fi"><input class="in" data-campo="roof.bajaAng" value="${String(Math.round(A * 100) / 100).replace('.', ',')}" inputmode="decimal"><em>°</em></span></div>
    <button class="btn sm" data-act="pend-marcar">${ic('ext', 14)} Marcar en el dibujo</button>
    <p class="mut">Arrastra la flecha dentro del círculo para girarla (Mayús = de a 15°) o escribe el ángulo: como en AutoCAD, 0° a la derecha y en contra del reloj. «Marcar en el dibujo»: clic en lo alto del techo y después en lo bajo.</p>
    ${D.desfase > .5 ? `<p class="mut aviso-pend">Las filas de paneles están ${fmt(D.desfase, 1)}° desviadas de la pendiente: el largo real se calcula igual, pero lo normal es alinearlas.</p><button class="btn sm" data-act="pend-alinear">Alinear los paneles con la pendiente</button>` : ''}</div>`;
}
/* Girar la flecha de la pendiente con el mouse: el ángulo sale de la posición del cursor respecto del centro del círculo */
let dialPend = null;
const anguloDial = (ev, el) => { const r = el.getBoundingClientRect(), a = Math.atan2(-(ev.clientY - (r.top + r.height / 2)), ev.clientX - (r.left + r.width / 2)) * 180 / Math.PI, paso = ev.shiftKey ? 15 : 1;
  return ((Math.round(a / paso) * paso) % 360 + 360) % 360; };
function moverDial(ev, final) {
  const el = dialPend; if (!el) return; const a = anguloDial(ev, el);
  el.querySelector('g')?.setAttribute('transform', `rotate(${-a})`); el.setAttribute('aria-valuenow', a);
  const inp = el.parentElement?.querySelector('[data-campo="roof.bajaAng"]'); if (inp) inp.value = String(a);
  aplicar('roof.bajaAng', String(a), false, !final);
}
document.addEventListener('pointerdown', ev => { const el = ev.target.closest?.('.pend-dial'); if (!el || !E) return; ev.preventDefault(); dialPend = el; try { el.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ } moverDial(ev, false); });
document.addEventListener('pointermove', ev => { if (dialPend) moverDial(ev, false); });
document.addEventListener('pointerup', ev => { if (!dialPend) return; moverDial(ev, true); dialPend = null; });
function flechasPan(campo, val, baja) {
  const { seg } = formu(), F = { abajo: '↓', arriba: '↑', izq: '←', der: '→' };
  return `<div class="f"><span>Los paneles bajan hacia</span>${seg(campo, val || baja || 'abajo', [['norte', 'Norte'], ['arriba', '↑'], ['abajo', '↓'], ['izq', '←'], ['der', '→']])}</div>
    ${val === 'norte' ? `<p class="mut">Según el norte: bajan hacia ${F[baja] || '—'} y la sombra cae al lado contrario.</p>` : !E.p.norte ? '<p class="mut">Con el norte en el dibujo (botón «Norte» de la barra de arriba) se orientan solos y se separan por su sombra.</p>' : ''}`;
}
/* ---------- Eventos del panel (delegados) ---------- */
document.addEventListener('click', ev => {
  if (!E) return; const b = ev.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT') return;
  const a = b.dataset.act, k = b.dataset.k, p = E.p;
  if (E.step === 'ficha' && accionFicha(a, b)) return;
  if (E.step === 'informe' && accionInforme(a, b)) return;
  if (E.step === 'unilineal' && accionUnilineal(a, b)) return;
  if (E.step === 'informe' && a.startsWith('lam-') && accionLamina(a, b, E.proyecto, cambioPagina, () => panel())) return;   // cajetín de las láminas A1, dentro de Informe
  if (E.step === 'lamina' && accionLamina(a, b, E.proyecto, cambioPagina, () => panel())) return;
  if (a.startsWith('muro-')) { if (enMuro() || escMuro()) MV.accion(a, b); return; }
  switch (a) {
    case 'salir': guardarYa().then(() => { cerrarEditor(); alSalir && alSalir(); }); break;
    case 'paso': irPaso(k); break;
    case 'eq-modo': E.eqModo = k; refrescarBarra(); break;
    case 'grp': { if (saltarClic) { saltarClic = false; break; } const g = grupoPorId(k); if (g) usarVariante(varianteDe(g)); break; }
    case 'grp-var': { const g = grupoPorId(b.dataset.g), x = g && g.vs.find(v => v.id === k); cerrarFlyout(); if (x) { recordar(g, x); usarVariante(x); } break; }
    case 'ir-norma': centrarNorma(k); break;
    case 'capas-lat': { E.verCapas = !E.verCapas; E.capasLat = E.verCapas; const cp = $('#capasPop'); if (cp) { cp.hidden = !E.verCapas; if (E.verCapas) junto(cp, b); } $$('[data-act="capas-lat"], [data-act="capas-ver"]').forEach(x => x.setAttribute('aria-pressed', E.verCapas)); break; }
    case 'foto-ver': { E.verFoto = !E.verFoto; const fp = $('#fotoPop'); if (fp) { fp.hidden = !E.verFoto; if (E.verFoto) junto(fp, b); } b.setAttribute('aria-pressed', E.verFoto); break; }
    case 'usar-ficha': usarFicha(E.proyecto, k, fichaDelPanel(E.proyecto, E.R, E.SI)[k]); if (E.step === 'unilineal') render(); else despues(); break;
    case 'str-sec-ficha': { const st = E.proyecto.strings.find(x => x.id === b.dataset.id); if (st) { delete st.seccion; despues(); } break; }
    case 'color-agregar': {   // color nuevo con su significado (queda en este navegador, para todos los proyectos)
      const c = ($('#colNuevo')?.value || '').toUpperCase(), que = ($('#colNuevoQue')?.value || '').trim();
      if (!que) { toast('Escribe qué significa el color'); break; }
      if ([...COLORES_DEFINIDOS.map(x => x.c), ...coloresLibres()].some(x => x.toUpperCase() === c)) { toast('Ese color ya está en uso: elige otro'); break; }
      guardarColoresUsuario([...COLORES_USUARIO, { c, que }]).then(() => { toast('Color agregado'); render(); }); break;
    }
    case 'color-quitar': guardarColoresUsuario(COLORES_USUARIO.filter(x => x.c !== b.dataset.v)).then(() => render()); break;
    case 'uni-foco':          // dato que falta y no tiene input en el panel del Unilineal
      if (/^s\./.test(k || '')) { irPaso('strings'); break; }
    // sigue: abre la ficha en ese campo
    case 'ir-ficha': irCampoFicha(b.dataset.celda); irPaso('ficha'); break;   // desde los avisos del Unilineal: abre la ficha en ese campo
    case 'siguiente': { const V = pasosVisibles(), i = V.findIndex(x => x[0] === E.step); if (V[i + 1]) irPaso(V[i + 1][0]); break; }
    case 'hoja': cambiarHoja(b.dataset.id || null); break;
    case 'hoja-nueva': dialogoHoja(); break;
    case 'hoja-editar': dialogoHoja(hojaActiva() || 'principal'); break;
    case 'undo': deshacer(); break; case 'redo': rehacer(); break;
    case 'exportar': descargar(`${(p.codigo || 'proyecto').replace(/\s+/g, '_')}.nikola.json`, JSON.stringify(E.proyecto), 'application/json'); break;
    case 'tool': E.tool = k; E.temp = null; E.D = null; if (k === 'cota') prompt('COTA  Precise el primer punto:'); else prompt('Comando:'); render(); pista(); break;
    case 'zin': { const [W, H] = tam(); zoom(1.25, W / 2, H / 2); break; }
    case 'zout': { const [W, H] = tam(); zoom(.8, W / 2, H / 2); break; }
    case 'zext': ajustarVista(); dibujarTodo(); break;
    case 'tog': toggle(k); break;
    case 'capa': E.capas.has(k) ? E.capas.delete(k) : E.capas.add(k); { const cp = $('#capasPop'); if (cp) cp.innerHTML = capasHtml(); } if (k === 'medidas') panel(); dibujarTodo(); break;
    case 'med-traer': { antes(); const r = traerMedidas(p, tubosDeHoja()); E.capas.add('medidas'); E.sel = null; despues(); toast([r.nuevas && `${r.nuevas} nueva(s)`, r.aldia && `${r.aldia} al día`, r.quitadas && `${r.quitadas} quitada(s)`].filter(Boolean).join(' · ') || 'No hay canalización dibujada en esta hoja'); break; }
    case 'capas-ver': { E.verCapas = !E.verCapas; const cp = $('#capasPop'); E.capasLat = false; if (cp) { cp.hidden = !E.verCapas; cp.style.left = Math.max(8, b.getBoundingClientRect().left - 10) + 'px'; cp.style.bottom = ''; } $$('[data-act="capas-lat"]').forEach(x => x.setAttribute('aria-pressed', E.verCapas)); b.setAttribute('aria-pressed', E.verCapas); break; }
    case 'sel-bloque': { const ri = +b.dataset.ri, bi = +b.dataset.bi, r2 = p.roofs[ri]; if (r2) { E.sel = { t: 'bloque', ri, bi, rid: r2.id }; panel(); dibujarTodo(); } break; }
    case 'sel-ruta': E.sel = { t: 'ruta', id: b.dataset.id }; panel(); dibujarTodo(); break;
    case 'sel-roof': E.sel = { t: 'roof', id: b.dataset.id }; panel(); dibujarTodo(); pista(); break;
    case 'pend-marcar': { const r = techoAct(); if (!r) break; E.pendRoof = r.id; E.tool = 'pendiente'; E.temp = null; render(); pista(); prompt('PENDIENTE  Clic en lo alto del techo:'); break; }
    case 'pend-alinear': { const r = techoAct(); if (!r) break; const D = dirBaja(r), A = D.ang * Math.PI / 180;
      // las filas giran para que la pendiente quede a lo largo de ellas (el eje Y de la cuadrícula apunta hacia donde baja)
      let g = Math.atan2(-Math.sin(A), Math.cos(A)) * 180 / Math.PI - 90; while (g > 90) g -= 180; while (g <= -90) g += 180;
      antes(); r.ang = Math.round(g * 100) / 100; log(`TECHO  paneles alineados con la pendiente (giro ${fmt(r.ang, 2)}°)`); despues(); break; }
    case 'cerrar-techo': cerrarTecho(); break;
    case 'zonaK': E.zonaK = k; E.tool = 'zona'; panel(); pista(); render(); break;
    case 'eqK': E.eqModo = b.dataset.m || E.eqModo; E.eqK = k; E.tool = 'equipo'; render(); pista(); break;
    case 'rutaK': E.rutaK = k; E.tool = 'ruta'; E.temp = null; render(); pista(); break;
    case 'usar-dron': { const g = droneGSD(p); if (!g) break; antes(); const L = 300; p.ref = { a: [p.w / 2 - L / 2, p.h - 40], b: [p.w / 2 + L / 2, p.h - 40], mm: g * L, dron: true }; despues(); render(); break; }
    case 'alinear': { const r = techoAct(); if (r) { antes(); r.ang = edgeAngle(r.poly); despues(); } break; }
    case 'devolver': { const r = techoAct(); if (r) { antes(); r.off = []; despues(); } break; }
    case 'set': aplicar(b.dataset.campo, b.dataset.v); break;
    case 'stp': { const c = b.dataset.campo, d = +b.dataset.d;
      if (c === 'eq.cc') { const e2 = p.equipos.find(x => E.sel && x.id === E.sel.id); if (e2) { antes(); e2.cc = Math.max(0, Math.min(8, (e2.cc || 0) + d)); if (!e2.cc) delete e2.cc; despues(); } break; }
      if (c === 'eq.mods') { const e2 = p.equipos.find(x => E.sel && x.id === E.sel.id); if (e2) { antes(); e2.mods = Math.max(1, Math.min(6, (e2.mods || 3) + d)); despues(); } break; }
      if (c === 'fig.nf' || c === 'fig.nc') { const k2 = c === 'fig.nf' ? 'f' : 'c'; E.figFC[k2] = Math.max(1, E.figFC[k2] + d); panel(); break; }
      if (c === 'fig.f' || c === 'fig.c') { const f = (p.figPaneles || []).find(x => E.sel && x.id === E.sel.id); if (f) aplicar(c, Math.max(1, (f[c.slice(4)] || 1) + d)); break; }
      if (c.startsWith('blk.')) { E.blk[c.slice(4)] = Math.max(1, E.blk[c.slice(4)] + d); panel(); dibujarTodo(); } else { const bl = bloqueSel(); if (bl) { aplicar(c, Math.max(1, bl[c.slice(2)] + d)); } } break; }
    case 'blk-paralelo': { const bl = bloqueSel(), r = techoAct(); if (bl && r) { antes(); bl.ang = anguloBordeCercano(r.poly, [bl.x, bl.y]); despues(); } break; }
    case 'blk-rep': { const r = p.roofs[E.sel.ri], bl = bloqueSel(), s = escala(p); if (!bl || !s) break; antes(); const G = geomTecho(p, r, s), g = geomBloque(p, G, bl); const d = girarV(k === 'der' ? [g.BW + g.gx, 0] : [0, g.BH + g.sep], g.a); r.bloques.push({ ...clone(bl), id: uid('b'), x: bl.x + d[0], y: bl.y + d[1] }); E.sel = { ...E.sel, bi: r.bloques.length - 1 }; despues(); break; }
    case 'borrar': borrarSel(); break;
    case 'pop-cerrar': E.sel = null; panel(); dibujarTodo(); break;
    case 'conj': E.conjunto = k; E.tool = 'conjunto'; E.temp = null; render(); pista(); break;
    case 'conj-del': { const cj = (E.conjuntos || []).find(x => x.id === k); if (cj && confirm(`¿Borrar el conjunto «${cj.nombre}»?`)) { E.conjuntos = E.conjuntos.filter(x => x !== cj); guardarAjuste('conjuntosEquipos', E.conjuntos); if (E.tool === 'conjunto' && E.conjunto === k) E.tool = 'sel'; render(); } break; }
    case 'persp': if (!fuentes(E.proyecto, E.hojaId).length) { toast('Primero pon los paneles en la hoja del techo'); break; }
      dialogoPerspectiva(p, E.hojaId, v => { antes(); if (v) { if (!p.persp) p.panelReal = true; p.persp = v; } else delete p.persp; despues(); refrescarBarra(); }); break;
    case 'persp-quitar': antes(); delete p.persp; despues(); refrescarBarra(); break;
    case 'conj-guardar': { const n = (window.prompt('Nombre del conjunto (queda guardado en este navegador para otros proyectos):', 'Mi zona de equipos') || '').trim(); if (!n) break; const cj = conjuntoDeHoja(p, n); if (!cj) break; E.conjuntos = [...(E.conjuntos || []), cj]; guardarAjuste('conjuntosEquipos', E.conjuntos); toast(`Conjunto «${n}» guardado`); panel(); break; }

    case 'piso-quitar': antes(); if (enMuro()) delete p.muro.piso; else delete p.suelo; despues(); break;
    case 'pasar-muro': alMuro(); break;
    case 'config': abrirConfig(b.dataset.k || 'normas'); break;
    case 'prop': cambiarProp(k, b.dataset.v); break;
    case 'medidas-todas': { antes(); const on = b.dataset.k === '1'; p.verMedidas = on; [...p.equipos, ...itemsMuro(p)].forEach(x => { delete x.verMed; delete x.sinMed; }); despues(); break; }
    case 'med-ojo': { const e2 = b.dataset.of === 'muro' ? duenoEtq({ t: 'etq', of: 'muro', id: b.dataset.id }) : p.equipos.find(x => x.id === b.dataset.id); if (!e2) break; antes(); const visible = medidaVisible(p, e2); e2.verMed = !visible; if (!visible) delete e2.sinMed; despues(); break; }
    case 'etq-sel': E.sel = { t: 'etq', of: b.dataset.of, id: b.dataset.id }; panel(); dibujarTodo(); break;
    case 'sel-obj': E.sel = { t: b.dataset.t, id: b.dataset.id }; panel(); dibujarTodo(); break;
    case 'etq-ojo': { const ow = duenoEtq({ t: 'etq', of: b.dataset.of, id: b.dataset.id }); if (!ow) break; antes(); const et = (ow.etq ||= {});
      if (b.dataset.of === 'zona') { if (et.ver) { delete et.ver; if (E.sel && E.sel.id === ow.id) E.sel = null; } else et.ver = true; }
      else { et.oculta = !et.oculta; if (et.oculta && E.sel && E.sel.id === b.dataset.id) E.sel = null; } despues(); break; }
    case 'zona-ojo': { const z = p.zonas.find(x => x.id === b.dataset.id); if (!z) break; antes(); if (z.oculta) delete z.oculta; else { z.oculta = true; if (E.sel && E.sel.id === z.id) E.sel = null; } despues(); break; }
    case 'zona-ojo-todas': { if (!p.zonas.length) break; antes(); const mostrar = p.zonas.every(z => z.oculta); p.zonas.forEach(z => { if (mostrar) delete z.oculta; else z.oculta = true; }); despues(); break; }
    case 'etq-ojo-grupo': { const of = b.dataset.of, xs = of === 'inclb' ? p.roofs.flatMap(r => (r.bloques || []).filter(x => x.id)) : of === 'incl' ? p.roofs.filter(r => r.closed && r.modo !== 'manual') : listaEtq(of); if (!xs.length) break; antes();
      const oc = x => of === 'zona' ? !(x.etq && x.etq.ver) : !!(x.etq && x.etq.oculta), mostrar = xs.every(oc);
      xs.forEach(x => { const et = (x.etq ||= {}); if (of === 'zona') { if (mostrar) et.ver = true; else delete et.ver; } else if (mostrar) delete et.oculta; else et.oculta = true; });
      if (!mostrar && E.sel && E.sel.t === 'etq' && E.sel.of === of) E.sel = null; despues(); break; }
    case 'etq-todas': { antes(); const k2 = b.dataset.k; [...p.equipos, ...itemsMuro(p), ...p.rutas, ...p.strings, ...p.roofs, ...p.roofs.flatMap(r => r.bloques || [])].forEach(x => { const et = (x.etq ||= {}); if (k2 === 'ver') delete et.oculta; if (k2 === 'quitar') et.oculta = true; if (k2 === 'lugar') { delete et.dx; delete et.dy; } });
      p.zonas.forEach(z => { if (k2 === 'quitar' && z.etq) delete z.etq.ver; if (k2 === 'lugar' && z.etq) { delete z.etq.dx; delete z.etq.dy; } }); E.sel = null; despues(); break; }
    case 'hoja-renombrar': renombrarHoja(); break;
    case 'hoja-duplicar': duplicarHoja(); break;
    case 'eq-guardar': guardarComoEquipo(); break;
    case 'eq-esq0': { const e = E.sel && p.equipos.find(x => x.id === E.sel.id); if (e) { antes(); delete e.esq; despues(); } break; }
    case 'eq-tam0': { const e = E.sel && p.equipos.find(x => x.id === E.sel.id); if (e) { antes(); delete e.mw; delete e.mh; delete e.f; despues(); } break; }
    case 'cota-escala': { const c = E.sel && p.cotas.find(x => x.id === E.sel.id), m = c && parseNum(c.txt); if (!(m > 0)) break; antes(); p.ref = { a: [...c.a], b: [...c.b], mm: m * 1000 }; p.sinEscala = false; delete c.txt; log(`Escala desde la cota: 1 px = ${fmt(escala(p), 1)} mm`); despues(); render(); toast('La hoja ya tiene escala: ahora los equipos salen a su tamaño real'); break; }
    case 'str-new': antes(); nuevoString(); E.tool = 'str'; despues(); render(); break;
    case 'str-act': E.strAct = b.dataset.id; E.tool = 'str'; panel(); dibujarTodo(); break;
    case 'str-auto': autoStrings(); break;
    case 'str-vaciar': { const st = p.strings.find(x => x.id === E.strAct); if (st) { antes(); st.panels = []; despues(); } break; }
    case 'str-del': { antes(); p.strings = p.strings.filter(x => x.id !== E.strAct); E.strAct = p.strings[0]?.id || null; despues(); render(); break; }
  }
});
document.addEventListener('change', ev => {
  if (!E) return; const t = ev.target;
  if (t.dataset.act === 'foto' && t.files[0]) { subirFoto(t.files[0]); return; }
  if (t.dataset.act === 'muro-foto-eq' && t.files[0]) { MV.fotoEquipo(t.files[0]); return; }
  if (t.dataset.act === 'chk-ok') { E.chkAbierto = true; const P = E.proyecto, key = t.dataset.k; P.normasOk = { ...(P.normasOk || {}) }; if (t.checked) P.normasOk[key] = true; else delete P.normasOk[key]; E.guardado = false; estadoGuardado(); programarGuardado(); panel(); return; }
  if (t.dataset.act === 'norma-ok') { const p = E.p, key = t.dataset.k; p.normasOk = { ...(p.normasOk || {}) }; if (t.checked) p.normasOk[key] = true; else delete p.normasOk[key]; E.guardado = false; estadoGuardado(); programarGuardado(); panel(); dibujarTodo(); return; }
  if (esPagina()) return;
  if (t.dataset.campo) aplicar(t.dataset.campo, t.type === 'checkbox' ? t.checked : t.value, true);
});
document.addEventListener('input', ev => {
  if (!E) return; const t = ev.target; if (t.type !== 'range' || !t.dataset.campo) return;
  const o = t.parentElement.querySelector('output'); if (o) o.textContent = t.value + (t.dataset.u ?? (o.textContent.endsWith('°') ? '°' : ''));
  if (t.dataset.campo === '_fotoAlpha') { E.p.fotoOpac = t.value / 100; const b = t.parentElement.querySelector('b'); if (b) b.textContent = t.value + '%'; E.guardado = false; estadoGuardado(); programarGuardado(); dibujarTodo(); return; }
  aplicar(t.dataset.campo, t.value, false, true);
});
/* Perfiles de antes (rieles.modo 'perfil') pasan a su propio campo al editar rieles o perfiles */
function migrarPerfiles(x) { if (x.rieles && x.rieles.modo === 'perfil') { const o = x.rieles; x.perfiles ||= { on: true, ...(o.largo ? { largo: o.largo } : {}), ...(o.sob != null ? { sob: o.sob } : {}), ...(o.d ? { d: o.d } : {}) }; delete x.rieles; } }
function copiarPegarBloque(k) {
  const p = E.p;
  if (k === 'c') { const bl = bloqueSel(); if (!bl) return false; CLIP = null; E.clipBloque = { rid: p.roofs[E.sel.ri].id, b: clone(bl) }; toast('Bloque copiado · Ctrl+V lo pega donde está el mouse'); return true; }
  const cb = E.clipBloque; if (!cb) return false;
  const ri = p.roofs.findIndex(r => r.id === cb.rid), r = p.roofs[ri]; if (!r) { toast('El techo del bloque copiado ya no existe'); return true; }
  if (r.modo !== 'manual') { toast('Ese techo ya no está en paneles a mano'); return true; }
  const m = E.mouse && aFoto(...E.mouse);
  if (!(m && pointInPoly(m, r.poly))) { toast(`Pon el mouse sobre el techo ${ri + 1} (el del bloque copiado) y vuelve a pegar`); return true; }
  antes(); r.bloques.push({ ...clone(cb.b), id: uid('b'), x: m[0], y: m[1] });
  E.sel = { t: 'bloque', ri, bi: r.bloques.length - 1 }; despues();
  return true;
}
function bloqueSel() { const s = E.sel; return s && s.t === 'bloque' ? (E.p.roofs[s.ri] || {}).bloques?.[s.bi] : null; }
let enVivo = false;
function aplicar(campo, v, desdeChange, vivo) {
  const p = E.p, n = parseNum(v), r = techoAct(), s = E.sel;
  if (campo === '_zonaForma') { E.zonaForma = v; panel(); pista(); return; }
  if (campo === '_figForma') { E.figForma = v; E.tool = 'figpan'; E.temp = null; render(); pista(); return; }
  if (campo === '_figK') { E.figK = v; E.tool = 'figura'; E.temp = null; refrescarBarra(); pista(); prompt(`${NOMBRE_FORMA[v].toUpperCase()}  Precise el primer punto:`); dibujarTodo(); return; }
  if (campo === '_medTipo' || campo === '_medDia') { if (campo === '_medTipo') E.medTipo = v; else E.medDia = +v; $('#cv')?.focus({ preventScroll: true }); return; }
  if (campo === '_sinEscala') { antes(); p.sinEscala = !!v; despues(); render(); return; }
  if (campo === '_fotoAlpha') return;
  if (vivo) { if (!enVivo) { antes(); enVivo = true; } } else { if (!enVivo) antes(); enVivo = false; }
  if (campo.startsWith('muro:')) { MV.aplicar(campo, v); despues(!vivo); return; }
  const obj = { zona: () => p.zonas.find(x => x.id === s.id), eq: () => p.equipos.find(x => x.id === s.id), ruta: () => p.rutas.find(x => x.id === s.id), tx: () => p.textos.find(x => x.id === s.id), det: () => (p.detalles || []).find(x => x.id === s.id), str: () => p.strings.find(x => x.id === E.strAct), roof: () => r, b: () => bloqueSel(), norte: () => p.norte };
  const [pre, k] = campo.includes('.') ? campo.split('.') : [null, campo];
  if (pre === 'ref') { if (n > 0 && p.ref) { p.ref.mm = n * 1000; delete p.ref.dron; } }
  else if (pre === 'drone') { if (n != null) { p.drone.roofH = n; const g = droneGSD(p); if (g && p.ref && p.ref.dron) p.ref.mm = g * dist(p.ref.a, p.ref.b); } }   // escala del dron: sigue a la altura del techo
  else if (pre === 'roof' && k === 'inclSobre') { if (!r) return; if (v) delete r.inclPan; else r.inclPan = Math.max(r.incl || 0, 15); }
  else if (pre === 'roof' && k === 'inclPan') { if (!r) return; r.inclPan = n ?? 0; }
  else if (pre === 'roof' && k === 'retiroPropio') { if (!r) return; if (v) { r.retiroPropio = true; if (r.setback == null) r.setback = retiroGeneral(p); } else delete r.retiroPropio; }
  else if (pre === 'roof' && k === 'bajaSel') { if (!r) return; if (v === 'norte') { delete r.bajaPan; delete r.alNorte; } else { r.bajaPan = v; } }   /* antes quedaba detrás de la regla general y no hacía nada */
  else if (pre === 'roof' && (k === 'bajaAng' || k === 'bajaPre')) { if (!r) return; const a = k === 'bajaPre' ? +v : n; if (a == null || !isFinite(a)) return; r.bajaAng = Math.round((((a % 360) + 360) % 360) * 100) / 100; delete r.baja; }
  else if (pre === 'roof') { if (!r) return; if (k === 'setback') r.setback = (n ?? .4) * 1000; else if (k === 'sepFila') r.sepFila = (n ?? 2) * 10; else if (['ang', 'incl'].includes(k)) r[k] = n ?? 0; else { r[k] = v; if (k === 'modo' && v === 'manual' && !(r.bloques || []).length) r.bloques = []; } }
  else if (pre === 'b' && k === 'bajaSel') { const bl = bloqueSel(); if (!bl) return; if (v === 'norte') { delete bl.baja; delete bl.alNorte; } else { bl.baja = v; } }
  else if (pre === 'b' && k === 'inclHereda') { const bl = bloqueSel(); if (!bl) return; if (v) delete bl.incl; else bl.incl = inclPanelesDe(r); }
  else if (pre === 'b') { const bl = bloqueSel(); if (!bl) return; if (k === 'sep') bl.sep = (n ?? 2) * 10; else if (['f', 'c', 'ang', 'incl'].includes(k)) bl[k] = +v; else bl[k] = v; }
  else if (pre === 'zona') { const z = obj.zona(); if (!z) return; z[k] = k === 'ang' ? +v : v; }
  else if (pre === 'eq') { const e = obj.eq(); if (!e) return;
    if (k === 'etqVer') { (e.etq ||= {}).oculta = !v; }
    else if (k === 'txt') { const t = String(v).trim(); if (t) e.txt = t; else delete e.txt; }
    else if (k === 'color') e.color = v;
    else if (k === 'ccLado') e.ccLado = v;
    else if (k === 'ccL') { if (n > 0) e.ccL = Math.round(n); else delete e.ccL; }
    else if (k === 'relleno') { if (v) e.relleno = v; else delete e.relleno; }
    else if (k === 'modo') { e.modo = v; delete e.mw; delete e.mh; delete e.f; }
    else if (k === 'mw' || k === 'mh') { if (n > 0) e[k] = Math.round(n); else delete e[k]; }
    else if (k === 'f') e.f = Math.max(.1, +v / 100);
    else if (k === 'verMed') { e.verMed = !!v; if (v) delete e.sinMed; }
    else if (k === 'medW' || k === 'medH') { const t = String(v).trim(); if (t) e[k] = t; else delete e[k]; }
    else if (k === 'tamMed') { const t = +v / 100; if (Math.abs(t - 1) < .001) delete e.tamMed; else e.tamMed = Math.max(.2, t); }
    else if (k === 'modelo') { if (v) e.modelo = v; else delete e.modelo; const M = modeloPorId(v); if (M) e.modeloDatos = datosModelo(M); else if (!v) delete e.modeloDatos; }
    else e[k] = k === 'ang' ? +v : v; }
  else if (pre === 'cota') { const c = s && p.cotas.find(x => x.id === s.id); if (!c) return; if (k === 'tam') { const t = +v / 100; if (Math.abs(t - 1) < .001) delete c.tam; else c.tam = Math.max(.2, t); } else { const t = String(v).trim(); if (t) c.txt = t; else delete c.txt; } }
  else if (pre === 'hoja' && ['verMedidas', 'tamSimb'].includes(k)) { if (k === 'verMedidas') { p.verMedidas = !!v; if (v) p.equipos.forEach(x => delete x.verMed); } else if (k === 'tamSimb') p.tamSimb = Math.max(.2, +v / 100); }
  else if (pre === 'etq') { const ow = duenoEtq(s); if (!ow) return; const et = (ow.etq ||= {});
    if (k === 'txt') { const t = String(v).trim(); if (s.of === 'equipo') { if (t) ow.rotulo = t; else delete ow.rotulo; } else { if (t) ow.etqTxt = t; else delete ow.etqTxt; } }
    else if (k === 'tam') et.tam = Math.max(.2, +v / 100); else if (k === 'fijo') et.fijo = !!v; else if (k === 'escala') { if (v) delete et.escala; else et.escala = false; } }
  else if (pre === 'hoja' && ['tamEtq', 'tamCotas'].includes(k)) { p[k] = Math.max(.2, +v / 100); }
  else if (pre === 'hoja' && k === 'retiro') { if (n == null || n < 0) return; p.retiro = n * 1000; }
  else if (pre === 'hoja' && k === 'tamNumStr') { const t = +v / 100; if (Math.abs(t - 1) < .001) delete p.tamNumStr; else p.tamNumStr = Math.max(.3, t); }
  else if (pre === 'hoja' && k === 'vista') { p.vistaEquipos = v; }
  else if (pre === 'hoja' && k === 'pisoTxt') { const t = String(v).trim(); if (t) p.pisoTxt = t; else delete p.pisoTxt; }
  else if (pre === 'hoja' && k === 'pisoTam') { const t = +v / 100; if (Math.abs(t - 1) < .001) delete p.pisoTam; else p.pisoTam = Math.max(.2, t); }
  else if (pre === 'hoja' && ['panelReal', 'canalVer'].includes(k)) { if (v) p[k] = k === 'panelReal' ? true : v; else delete p[k]; }
  else if (pre === 'hoja' && k === 'encerrar') { if (v) p.encerrarStrings = true; else delete p.encerrarStrings; }
  else if (pre === 'hoja' && k === 'nombreDentro') { if (v) p.nombreDentro = true; else delete p.nombreDentro; }
  else if (pre === 'hoja' && k === 'contornos') { delete p.ocultarContornos; if (v) p.mostrarContornos = true; else delete p.mostrarContornos; }
  else if (pre === 'ruta' && k === 'etqVer') { const rt = obj.ruta(); if (!rt) return; (rt.etq ||= {}).oculta = !v; }
  else if (pre === 'eq' && k === 'etqVer') { const e = obj.eq(); if (!e) return; (e.etq ||= {}).oculta = !v; }
  else if (pre === 'ruta' && k === 'dash') { const rt = obj.ruta(); if (!rt) return; if (v) rt.dash = true; else delete rt.dash; }
  else if (pre === 'ruta') { const rt = obj.ruta(); if (!rt) return; if (k === 'mManual') { if (n > 0) rt.mManual = n; else delete rt.mManual; } else if (k === 'dia') { if (+v && +v !== DIA_DUCTO) rt.dia = +v; else delete rt.dia; } else rt[k] = v; }
  else if (pre === 'med') { const x = (p.medidas || []).find(y => s && y.id === s.id); if (!x) return;
    if (k === 'tipo') x.tipo = v; else if (k === 'dia') x.dia = +v; else if (k === 'nota') { const t = String(v).trim(); if (t) x.nota = t; else delete x.nota; } else if (n > 0) x[k] = n; else delete x[k]; }
  else if (pre === 'forma') { const f = (p.figuras || []).find(x => s && x.id === s.id); if (!f) return;
    if (k === 'col') f.col = v; else if (k === 'dash') { if (v) f.dash = true; else delete f.dash; } else if (k === 'gr') { if (+v > 1) f.gr = +v; else delete f.gr; }
    else if (k === 'rel') { if (v) f.rel = v; else delete f.rel; } else if (k === 'f' && NOMBRE_FORMA[v]) { f.f = v; if (!esCerrada(f)) delete f.rel; } }
  else if (pre === 'fig') { const f = (p.figPaneles || []).find(x => s && x.id === s.id); if (!f) return;
    if (k === 'tipo') f.tipo = v; else if (k === 'contar') { if (v) f.contar = true; else delete f.contar; } else if (k === 'panel') f.panel = v;
    else if (k === 'n') { if (n != null && n >= 0) f.n = Math.round(n); else delete f.n; } else f[k] = Math.max(1, Math.round(+v || 1)); }
  else if (pre === 'perf') { const tgt = k.startsWith('b') ? bloqueSel() : r; if (!tgt) return; migrarPerfiles(tgt); const kk = k.replace(/^b/, '').toLowerCase();
    if (kk === 'estado' || kk === 'modo') {   // Sin / Perpendiculares / Paralelos (en un bloque, además «Del techo»)
      if (v === 'hereda') delete tgt.perfiles;
      else { const pf = (tgt.perfiles = { ...(tgt.perfiles || {}), on: v !== 'no' }); if (v === 'perp' || v === 'paral' || v === 'si') { if (v === 'paral') pf.modo = 'paral'; else delete pf.modo; } } }
    else { const pf = (tgt.perfiles ||= { on: true }); if (kk === 'on') pf.on = !!v; else if (kk === 'largo') { if (v === 'bloque') delete pf.largo; else pf.largo = v; } else if (kk === 'sob') { if (n != null && n >= 0) pf.sob = n * 10; else delete pf.sob; } else if (kk === 'd') { if (n > 0) pf.d = n * 10; else delete pf.d; } } }
  else if (pre === 'riel') { const tgt = k.startsWith('b') ? bloqueSel() : r; if (!tgt) return; migrarPerfiles(tgt); const kk = k.replace(/^b/, '').toLowerCase(); tgt.rieles ||= {}; if (kk === 'modo') { if (v === 'hereda') delete tgt.rieles; else tgt.rieles.modo = v; } else if (kk === 'largo') { if (v === 'bloque') delete tgt.rieles.largo; else tgt.rieles.largo = v; } else if (kk === 'sob') { if (n != null && n >= 0) tgt.rieles.sob = n * 10; else delete tgt.rieles.sob; } else { if (n > 0) tgt.rieles.d = n * 10; else delete tgt.rieles.d; } }
  else if (pre === 'tx') { const t = obj.tx(); if (!t) return; if (k === 'h') t.h = (n || .4) * 1000; else if (k === 'f') t.f = Math.max(.1, +v / 100); else if (k === 'ang') { if (+v) t.ang = +v; else delete t.ang; } else if (k === 'c') { if (v) t.c = v; else delete t.c; } else t.s = v; }
  else if (pre === 'det') { const d = obj.det(); if (!d) return; if (d.R == null) { d.R = radioBurbuja(d); delete d.r; }   // burbuja antigua: pasa a radio propio
    if (k === 'R') d.R = Math.max(1, (p.w || 1000) * +v / 100); else if (k === 'z') { if (n >= 1) d.z = Math.min(50, n); } else if (k === 'ver') { if (v) delete d.ver; else d.ver = false; }
    else if (k === 'rot') { const t = String(v).trim(); if (t) d.rot = t; else delete d.rot; } else if (k === 'tamRot') { const t = +v / 100; if (Math.abs(t - 1) < .001) delete d.tamRot; else d.tamRot = Math.max(.2, t); } }
  else if (pre === 'norte' && k === 'color') { if (v) p.norte.color = v; else delete p.norte.color; }
  else if (pre === 'norte') { if (k === 'tam') { const t = Math.max(.2, +v / 100); if (Math.abs(t - 1) < .001) delete p.norte.tam; else p.norte.tam = t; } else p.norte.ang = +v; }
  else if (pre === 'str') { const st = obj.str(); if (!st) return; if (k === 'mppt') { st.mppt = +v; st.num = p.strings.filter(x => x !== st && x.mppt === +v).length + 1; } else if (k === 'largo') st.largo = n; else if (k === 'seccion') st.seccion = n || 6;
    else if (k === 'numTxt') { const t = String(v).trim(); if (t) st.numTxt = t; else delete st.numTxt; } else if (k === 'tamNum') { const t = +v / 100; if (Math.abs(t - 1) < .001) delete st.tamNum; else st.tamNum = Math.max(.3, t); } }
  else if (k === 'estado') p.estado = v;
  else if (k === 'inversor') usarInversor(E.proyecto, v);
  else if (k === 'cantInv') usarCantInv(E.proyecto, n);
  else if (k === 'sinElementos') p.sinElementos = !!v;
  despues(!vivo);
  if (desdeChange && ['roof.modo', 'estado'].includes(campo)) render();
}

/* ---------- Foto de dron ---------- */
async function subirFoto(file) {
  const p = E.p;
  let meta = null; try { if (window.exifr) meta = await window.exifr.parse(file, { xmp: true, tiff: true, exif: true }); } catch (e) { meta = null; }
  const url = URL.createObjectURL(file), im = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });
  if (!im) return toast('No se pudo leer la imagen');
  const max = 4096, f = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * f), h = Math.round(im.naturalHeight * f);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
  const src = c.toDataURL('image/jpeg', .92); URL.revokeObjectURL(url);
  antes();
  const habia = !!p.img;
  p.img = src; p.w = w; p.h = h; MV.limpiar(); fotoNuevaMuro(p);
  const alt = meta && (meta.RelativeAltitude != null ? parseFloat(meta.RelativeAltitude) : null), f35 = meta && meta.FocalLengthIn35mmFormat;
  p.drone = alt && f35 ? { alt, f35, fullW: w, roofH: 0 } : null;
  if (habia) { p.ref = null; toast(hojaMuro() ? 'Foto cambiada: vuelve a ajustar la escala' : 'Foto cambiada: vuelve a trazar la referencia'); }
  herrMuro();
  await cargarImg(src); ajustarVista(); despues(); render(); ajustarVista(); dibujarTodo();
  if (p.drone) log(`Foto de dron: altura ${fmt(alt, 1)} m · focal ${f35} mm`); else log('La foto no trae altura de vuelo del dron (usa la referencia).');
}
/* Doble clic en la pestaña de la hoja activa: cambiarle el nombre */
document.addEventListener('dblclick', ev => { if (!E) return; const t = ev.target.closest?.('.hoja-tab'); if (!t) return; if ((t.dataset.id || null) === E.hojaId) renombrarHoja(); });
