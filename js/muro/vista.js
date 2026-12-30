/* ==========================================================================
   Pantalla del Muro de equipos (hojas «Zona de equipos», paso Equipos y canalización).
   Une el motor (motor.js) con el editor: foto, escala, emplazamientos, arrastre,
   canalización, foto real de un equipo y panel derecho. Dibuja en el mismo lienzo
   del editor, así las cotas, textos y figuras de la hoja quedan encima del muro.
   ========================================================================== */
import { $, esc, fmt, uid, ic, toast } from '../util.js';
import { crearMuro, MATERIALES, pisoDe, proyMuro } from './motor.js';
import { EQUIPOS, INVERSORES, EQUIPOS_USUARIO, MODELOS_EQUIPO, idModelo } from '../catalogo.js';
import { asegurarMuro, cambiarEscala, cambiarMuros, holgura, recordarFotos } from './hoja.js';
import { colorEq, sumarConjunto } from './puente.js';
import { alCargarLogo, datosPlaca, lienzoPlaca, logoListo } from './placa.js';
import { inversorDe } from '../geom.js';
import { cargarImg, dibujar, imgDe } from '../render.js';
import { topologia } from '../tramos.js';

export const HERR_MURO = /^(mcal|mtodo|mcan:|mpon:)/;   // herramientas propias del muro (E.tool)

export * from './hoja.js';

/* ---------- Equipos que se pueden poner uno por uno ---------- */
const GRUPOS_EQ = [['Inversor y batería', ['elegido', 'elegido+', 'lc0', 'map0', 's0', 's1', 'dcdc', 'sgs', 'sgt']], ['Tableros y medidores', ['tg', 'tfv', 'tfv8', 'tev', 'med', 'sm']], ['Cajas y bandeja', ['cdc', 'cac', 'cp', 'bpc']], ['Otros', ['ev', 'bc', 'gen', 'lib', 'zona']]];
/* Cables a la vista: r rojo, k negro, c fase, a neutro, g tierra (colores de los planos) */
/* Sigla y color del ícono en la barra de arriba (los colores son los de EQUIPOS) */
const SIGLA = { elegido: 'INV', 'elegido+': 'INV+', lc0: 'LC0', map0: 'MAP', s0: 'S0', s1: 'S1', dcdc: 'DC', sgs: 'SG1', sgt: 'SG3', tg: 'TG', tfv: 'FV', tfv8: 'FV+', tev: 'TEV', med: 'M', sm: 'SPS', cdc: 'CDC', cac: 'CAC', cp: 'CP', bpc: 'BPC', ev: 'EV', bc: 'BC', gen: '+', lib: 'T', zona: 'NO' };
const CABLES = [['rk', 'CC (+ y −)'], ['cag', 'CA (fase, neutro y tierra)'], ['g', 'Tierra']];
const K_APP = { inv: 'inv', bat: 'bat', sg: 'sg', tab: 'tg', tfv: 'tfv', tev: 'tev', ev: 'ev', med: 'med', dcdc: 'dcdc', sm: 'sm', bc: 'bc', gen: 'otro' };
const MOTOR_DE = { bat: 's0', sg: 'sgs', tg: 'tg', tfv: 'tfv', tev: 'tev', ev: 'ev', med: 'med', dcdc: 'dcdc', sm: 'sm', bc: 'bc', cdj: 'cdc', cp: 'cp' };
const modelosDe = i => i.k === 'inv' ? INVERSORES.filter(v => v.ancho).map(v => ({ id: v.id, n: v.modelo, w: v.ancho, h: v.alto, d: v.prof, cl: holgura(v.libre) }))
  : K_APP[i.k] ? MODELOS_EQUIPO(K_APP[i.k]).filter(x => !/Bracket/.test(x.item)).map(x => ({ id: idModelo(x), n: x.item.replace(/^Huawei, /, ''), w: x.ancho, h: x.alto, d: x.prof })) : [];

/* ---------- Vista: una por editor ----------
   c = { E(): estado del editor, antes(), despues(panel), dibujarTodo(), render(), pista(), ajustar(q): punto de la foto en el centro de la pantalla } */
export function crearVistaMuro(c) {
  const E = c.E, p = () => E().p, dpr = () => window.devicePixelRatio || 1;
  const H = { get t() { const t = HERR_MURO.test(E().tool) ? E().tool : 'sel'; if (t !== H._t) { H._t = t; delete H.a; delete H.p; delete H.q; } return t; }, set t(v) { E().tool = H._t = v; } };
  const tri = () => /^t/i.test(inversorDe(p()).fase || '') || inversorDe(p()).fases === 3;
  const tiene = k => k === 'bat' ? topologia(E().proyecto).bat : k === 'dos' ? (p().cantInv || 1) > 1 : k === 'tri' ? tri() : k === 'esq' ? !!p().muro?.esq : false;
  const invSel = () => { const v = inversorDe(p()); return Array(Math.max(1, p().cantInv || 1)).fill({ modelo: 'Huawei ' + v.modelo, anchoCm: v.ancho / 10 || 0, altoCm: v.alto / 10 || 0, profCm: v.prof / 10 || 0, cl: holgura(v.libre) }); };
  const marcados = () => E()?.sel?.t === 'multi' ? E().sel.items.filter(x => x.t === 'muro').map(x => x.id) : [];
  const M = crearMuro({ marcados, colorEq,
    proyecto: p, herramienta: () => H, invSel, tiene, placa: (t, px) => lienzoPlaca(datosPlaca(p()), t, px), COND: { tri: { de: tri } }, aviso: t => toast(t),
    visor: { get d() { return dpr(); }, pintar: () => { if (E()) c.dibujarTodo(); } },
    img: id => id === p().muro.foto ? imgDe(p().img) : imgDe(p().fotosEq?.[id]?.img)
  });
  alCargarLogo(() => { if (E()) c.dibujarTodo(); });
  /* Clave del botón → qué crea el motor. 'mq:<id>' es de Mis equipos */
  function receta(k) {
    if (k.startsWith('mq:')) { const x = EQUIPOS_USUARIO.find(q => idModelo(q) === k.slice(3)); return x && { c: MOTOR_DE[x.k] || 'gen', o: { n: x.item, w: x.ancho / 10, h: (x.alto || x.ancho) / 10, ...(x.prof ? { d: x.prof / 10 } : {}), modelo: idModelo(x) } }; }
    return { c: k === 'elegido+' ? 'elegido' : k, o: {} };
  }
  function medidaDe(k) {
    const r = receta(k), T = r && (r.c === 'elegido' ? { w: invSel()[0].anchoCm, h: invSel()[0].altoCm } : M.CAT[r.c]); if (!T) return null;
    return { w: r.o.w || T.w, h: T.mh ? T.hd + T.mh * T.mod : r.o.h || T.h, bat: T.k === 'bat' };
  }
  function poner(k, q) { const r = receta(k), i = r && M.agregar(r.c, xy(q), r.o); if (i && k === 'elegido+') M.conCajas(i.id); return !!i; }
  /* Equipos, canalización y conjuntos para la barra de arriba: { tool o act, n, sec: título del grupo en el menú, y t + col o linea: su ícono } */
  function herramientas() {
    const v = invSel()[0], nEq = { elegido: `Inversor del proyecto (${v.modelo.replace(/^Huawei (SUN2000-)?/, '')})`, 'elegido+': 'Inversor con cajas y cables' };
    const col = k => { const t = M.CAT[k.startsWith('elegido') ? 'lc0' : k].k; return t === 'zona' ? '#E5484D' : EQUIPOS[t === 'caja' ? (k === 'cp' ? 'cp' : 'cdj') : t === 'bpc' ? 'bpc' : K_APP[t]]?.c || '#FFFFFF'; };
    return {
      equipos: [...GRUPOS_EQ.flatMap(([sec, L]) => L.filter(k => v.anchoCm || !k.startsWith('elegido')).map(k => ({ tool: 'mpon:' + k, n: nEq[k] || M.CAT[k].n.replace(/(Inversor|Batería) \w+-/, '$1 '), sec, t: SIGLA[k], col: col(k) }))),
        ...EQUIPOS_USUARIO.filter(x => x.ancho).map(x => ({ tool: 'mpon:mq:' + idModelo(x), n: x.item, sec: 'Mis equipos', t: String(x.k || '').slice(0, 3).toUpperCase(), col: EQUIPOS[x.k]?.c || '#FFFFFF' }))],
      canal: [...Object.entries(M.CIR).map(([k, q]) => ({ tool: 'mcan:' + k, n: q[0], sec: 'Canalización', linea: q[1] })), ...CABLES.map(([k, n]) => ({ tool: 'mcan:cab-' + k, n, sec: 'Cables a la vista', linea: { rk: '#E5484D', cag: '#8FA3B1', g: '#4FA83D' }[k] }))],
      conjuntos: c.conjuntos().map(x => ({ act: 'mconj:' + x.id, n: 'Conjunto · ' + x.nombre }))
    };
  }
  /* Silueta del equipo bajo el cursor, antes del clic que lo pone */
  function silueta(g) {
    const t = E().tool, m = p().muro, s = E().mouse, h = m && proyMuro(m), T = t.startsWith('mpon:') && medidaDe(t.slice(5)); if (!T || !s || !h) return;
    const V = E().V, w = h.aMuro((s[0] + V.ox) / V.k, (s[1] + V.oy) / V.k), piso = pisoDe(m), x = w[0] - T.w / 2, y = T.bat && piso !== null ? piso - T.h : w[1] - T.h / 2;
    g.save(); g.beginPath(); [[x, y], [x + T.w, y], [x + T.w, y + T.h], [x, y + T.h]].forEach((q, n) => { const f = h.aFoto(...q), X = f[0] * V.k - V.ox, Y = f[1] * V.k - V.oy; n ? g.lineTo(X, Y) : g.moveTo(X, Y); });
    g.closePath(); g.fillStyle = 'rgba(250,183,4,.18)'; g.fill(); g.strokeStyle = '#FAB704'; g.lineWidth = 1.6; g.setLineDash([6, 4]); g.stroke(); g.restore();
  }
  /* Canalización a medio trazar: las esquinas puestas y el tramo que sigue al cursor */
  function trazo(g) {
    const s = E().mouse, V = E().V; if (!E().tool.startsWith('mcan:') || !s) return; const t = M.previa(xy([(s[0] + V.ox) / V.k, (s[1] + V.oy) / V.k])); if (!t) return;
    const a = q => [q[0] * V.k - V.ox, q[1] * V.k - V.oy]; g.save(); g.lineJoin = 'round'; g.beginPath(); t.pts.forEach((q, n) => n ? g.lineTo(...a(q)) : g.moveTo(...a(q)));
    g.strokeStyle = 'rgba(8,37,55,.6)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = t.color; g.lineWidth = 2.6; g.stroke(); g.fillStyle = '#FAB704'; t.esq.forEach(q => { const [x, y] = a(q); g.fillRect(x - 4, y - 4, 8, 8); });
    if (t.un) { const [x, y] = a(t.un); g.beginPath(); g.arc(x, y, 8, 0, 7); g.strokeStyle = 'rgba(8,37,55,.6)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#FAB704'; g.lineWidth = 2.6; g.stroke(); }   // ahí queda unida a otra canalización
    g.restore();
  }
  let verTodos = false, capa = null, clave = '', foto0 = null;

  /* Carga las fotos reales que falten; al llegar se vuelve a dibujar */
  const cargarFotos = () => Object.values(p().fotosEq || {}).forEach(f => { if (f.img && !imgDe(f.img)) cargarImg(f.img).then(() => { if (E()) { clave = ''; c.dibujarTodo(); } }); });

  /* Dibujo sobre la foto. Queda en una capa propia: mover el cursor no obliga a dibujar todo de nuevo */
  function pintar(g, edita) {
    const m = asegurarMuro(p()); if (!m || (!edita && !m.cal)) return;
    if (m.foto !== foto0) { foto0 = m.foto; M.limpiar(); }
    cargarFotos();
    const cv = g.canvas, V = E().V, d = dpr(), D = E().D, s = M.elegido(), t = H.t;
    const k = JSON.stringify([m, V, cv.width, cv.height, edita, t, H.p, s.i?.id, s.c?.id, marcados(), datosPlaca(p()), logoListo(), !!imgDe(p().img), Object.values(p().fotosEq || {}).map(f => !!imgDe(f.img))], (q, v) => q === 'etq' || q === 'verMed' ? undefined : v);   // nombres y medidas van aparte, en render.js
    if (k !== clave || D?.kind === 'muro' || !capa) {
      capa ||= document.createElement('canvas'); capa.width = cv.width; capa.height = cv.height;
      const x = capa.getContext('2d'); x.setTransform(d * V.k, 0, 0, d * V.k, -d * V.ox, -d * V.oy);
      M.dibujar(x, null, edita); clave = D?.kind === 'muro' ? '' : k;
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(capa, 0, 0); g.restore();
    if (edita) { silueta(g); trazo(g); }
  }

  /* ---------- Puntero ---------- */
  const xy = q => ({ x: q[0], y: q[1] });
  const agarra = (q, r) => { asegurarMuro(p()); return M.agarra(xy(q), r); };
  const arrastra = q => M.arrastra(xy(q));
  const suelta = () => M.suelta();
  const toca = q => { if (H.t.startsWith('mpon:')) { const r = poner(H.t.slice(5), q); E().tool = 'sel'; c.render(); return r; }
    const antesT = H.t, r = M.toca(xy(q)); if (antesT !== H.t) c.render(); return r; };

  /* Enter o doble clic: la canalización termina en su última esquina */
  function terminaTrazo() { if (!M.trazando()) return false; c.antes(); M.terminar(); c.despues(); c.render(); return true; }
  /* Doble clic en un tramo le agrega esquinas. true si lo hizo */
  function doblar(q, r) { const fut = E().fut; c.antes(); if (!M.doblar(q && xy(q), r)) { E().hist.pop(); E().fut = fut; return false; } c.despues(); return true; }

  /* ---------- Selección en grupo, copiar y pegar: el editor guarda { t: 'muro', id } junto con lo demás ---------- */
  const grupo = {
    en: (q, r) => M.en(xy(q), r), contornos: () => M.contornos(), elegir: id => M.elegir(id), quitar: ids => M.quitar(ids),
    mover: (ids, a, b) => M.moverVarios(ids, xy(a), xy(b)), acomoda: () => M.acomoda(),
    copiar(ids, q) { const v = M.copiar(ids, xy(q)); if (v) v.fotos = Object.fromEntries(v.items.filter(i => i.fotoId && p().fotosEq?.[i.fotoId]).map(i => [i.fotoId, { ...p().fotosEq[i.fotoId] }])); return v; },
    pegar(v, q) { const { fotos, ...d } = v, ids = M.pegar(d, xy(q)); if (Object.keys(fotos || {}).length) { p().fotosEq = { ...fotos, ...(p().fotosEq || {}) }; recordarFotos(E().proyecto); } return ids; }
  };

  /* ---------- Acciones del panel (data-act="muro-…") ---------- */
  const usarHerr = t => { M.limpiar(); E().sel = null; E().tool = E().tool === t ? 'sel' : t; c.render(); c.pista(); };
  function listoEsquinas() {
    const m = p().muro; if (!M.esquinasOk()) return toast('Las esquinas se cruzan. Corrígelas antes de continuar.');
    c.antes(); m.cal = true; E().tool = 'sel'; c.despues(false); c.render(); c.pista();
  }
  function accion(a, b) {
    const m = p().muro, cambia = fn => { c.antes(); fn(); c.despues(); };
    if (a === 'muro-ver') { verTodos = !verTodos; c.panel(); return; }
    if (!m) return;
    switch (a) {
      case 'muro-esc': { if (m.modoEsc === b.dataset.k) return; M.limpiar(); c.antes(); cambiarEscala(p(), b.dataset.k); E().tool = m.cal ? 'sel' : b.dataset.k === 'linea' ? 'ref' : 'mcal'; c.despues(false); c.render(); c.pista(); return; }
      case 'muro-L': if ((m.L?.lado || '') === b.dataset.k) return; M.limpiar(); c.antes(); cambiarMuros(p(), b.dataset.k); M.encajarTodo(); E().sel = null; E().tool = m.cal ? 'sel' : 'mcal'; c.despues(false); c.render(); c.pista(); return;
      case 'muro-doblar': doblar(null); return;
      case 'muro-simple': cambia(() => M.simple()); return;
      case 'muro-ref': M.limpiar(); E().temp = null; E().tool = 'ref'; c.render(); c.pista(); return;
      case 'muro-cal': E().tool === 'mcal' ? listoEsquinas() : usarHerr('mcal'); return;
      case 'muro-empl': cambia(() => { M.usar(+b.dataset.n); E().sel = null; E().tool = 'sel'; }); c.render(); return;
      case 'muro-cajas': cambia(() => { const i = M.elegido().i; if (i && !M.conCajas(i.id)) toast('Este inversor ya tiene sus cajas.'); }); return;
      case 'muro-conj': { const cj = c.conjuntos().find(x => x.id === b.dataset.k); if (!cj) return; cambia(() => { if (!sumarConjunto(p(), cj, c.centro())) toast('Ese conjunto no tiene equipos.'); E().sel = null; E().tool = 'sel'; }); return; }
      case 'muro-piso': cambia(() => { m.piso = 'base'; }); return;
      case 'muro-todo': usarHerr('mtodo'); return;
      case 'muro-capa': cambia(() => { m.lay[b.dataset.k] = !m.lay[b.dataset.k]; }); return;
      case 'muro-dup': cambia(() => M.duplicar()); return;
      case 'muro-del': borrar(); return;
      case 'muro-sinfoto': cambia(() => { const i = M.elegido().i; if (i) { delete i.fotoId; delete i.rad; } }); return;
      case 'muro-png': descargarPng(); return;
    }
  }
  const borrar = () => { const s = M.elegido(); if (!s.i && !s.c) return false; c.antes(); M.borrar(); c.despues(); return true; };
  /* Flechas: 1 cm. Los toques seguidos se deshacen juntos */
  let tFlecha = 0;
  function flecha(k) {
    const f = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k]; if (!f || !M.elegido().i || E().tool !== 'sel') return false;
    const t = Date.now(); if (t - tFlecha > 700) c.antes(); tFlecha = t; M.mover(...f); c.despues(); return true;
  }
  /* Campos del panel (data-campo="muro:…"); true si hay que volver a dibujar */
  function aplicar(campo, v) {
    const m = p().muro, k = campo.slice(5), n = v === '' ? null : +String(v).replace(',', '.'), medida = x => x > 0 && x < 2000, s = M.elegido();
    const mala = () => toast('Escribe una medida en centímetros.');
    if (k === 'cw') return medida(n) ? M.ancho(n) : mala();
    if (k === 'ch') return medida(n) ? void (m.ch = n) : mala();
    if (k === 'L.cw') return medida(n) ? void (m.L && (m.L.cw = n)) : mala();
    if (k === 'tone') { m.tone = n; return; }
    if (k === 'esq') { if (v) m.esq = true; else delete m.esq; return; }
    if (k === 'mat') { m.mat = v; m.cond.forEach(x => { x.mat = v; }); m.lay.col = m.lay.lin = false; return; }
    if (k === 'equipos') { if (v === 'dib') m.lay.dib = true; else delete m.lay.dib; return; }   // equipos como dibujo o con su aspecto real
    if (k === 'canal') { m.lay.col = v === 'color'; m.lay.lin = v === 'lin'; return; }   // tubos, tubos de color o líneas
    if (k === 'c.cols' && s.c) { s.c.cols = v; return; }
    if (k === 'c.ty' && s.c) return M.circuito(s.c, v);
    if (k.startsWith('c.') && s.c) { s.c[k.slice(2)] = k === 'c.dia' ? +v : v; return; }
    if (!k.startsWith('i.') || !s.i) return;
    const q = k.slice(2);
    if (q === 'txt') { s.i.txt = v; return; }
    if (q === 'n') { const t = String(v).trim(); if (t) s.i.n = t; }
    else if (q === 'modelo') ponerModelo(s.i, v);
    else if (q === 'ubic') s.i.ubic = v;
    else if (q === 'mod') M.modulos(s.i.id, +v);
    else if (q === 'rad') s.i.rad = n;
    else if (q.startsWith('cl')) { if (n === null || n >= 0) s.i.cl[+q[2]] = n || 0; else mala(); }
    else if (medida(n)) s.i[q] = n; else mala();
    M.encajarTodo();
  }
  /* Cambia el equipo por un modelo del catálogo: medidas, nombre y holgura. Queda centrado donde estaba */
  function ponerModelo(i, id) {
    const x = modelosDe(i).find(q => q.id === id); if (!x) { delete i.modelo; return; }
    const cx = i.x + i.w / 2, cy = i.y + i.h / 2, base = i.y + i.h;
    i.modelo = id; delete i.elegido; i.n = (i.k === 'inv' ? 'Inversor ' : '') + x.n; i.w = x.w / 10; if (x.d) i.d = x.d / 10;
    if (i.k === 'bat') { i.c = Math.abs(i.w - 59) < 1 ? 's1' : 's0'; M.modulos(i.id, i.mod); i.y = base - i.h; }
    else { i.h = x.h / 10; i.y = cy - i.h / 2; }
    if (i.k === 'inv') { i.c = M.tipoDe({ anchoCm: i.w }) || 'map0'; i.cl = x.cl || [15, 15, 0, 0]; }   // sin dato del fabricante: 15 cm a cada lado (RGR N°02)
    i.x = cx - i.w / 2;
  }
  async function descargarPng() {
    const im = imgDe(p().img); if (!im) return;
    const cv = M.imagen(im), k = cv.width / p().w; clave = '';
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0);
    dibujar(x, p(), { k, ox: 0, oy: 0 }, { plot: true, textoBlanco: true, u: cv.width / 820, fondo: null, capas: new Set(['equipos']) });   // nombres y medidas que estén a la vista
    cv.toBlob(b => { const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = `${(E().proyecto.codigo || 'proyecto').replace(/\s+/g, '_')}_muro.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); }, 'image/png');
  }

  /* ---------- Foto real de un equipo ---------- */
  async function fotoEquipo(file) {
    const i = M.elegido().i; if (!i) return;
    const url = URL.createObjectURL(file), im = await new Promise(r => { const x = new Image(); x.onload = () => r(x); x.onerror = () => r(null); x.src = url; });
    if (!im || !im.naturalWidth) { URL.revokeObjectURL(url); return toast('No se pudo leer la imagen'); }
    const f = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.round(im.naturalWidth * f); cv.height = Math.round(im.naturalHeight * f); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    if (M.tieneAlfa(cv)) {   // imagen ya recortada, con fondo transparente
      const g = Math.min(1, 1100 / Math.max(cv.width, cv.height)), o = document.createElement('canvas'); o.width = Math.round(cv.width * g); o.height = Math.round(cv.height * g); o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height);
      return guardarFoto(i.id, o.toDataURL('image/png'));
    }
    const q = await recortar(cv, i); if (q) guardarFoto(i.id, M.enderezar(cv, q, i).c.toDataURL('image/jpeg', .92));
  }
  async function guardarFoto(idItem, src) {
    await cargarImg(src); const i = E() && p().muro?.items.find(x => x.id === idItem); if (!i) return;
    c.antes(); const id = uid('fe'); p().fotosEq = { ...(p().fotosEq || {}), [id]: { img: src } }; i.fotoId = id; recordarFotos(E().proyecto); c.despues();
  }
  /* Se marcan las cuatro esquinas del frente del equipo; devuelve los puntos o null si se cancela */
  function recortar(im, i) {
    return new Promise(res => {
      const W = im.width, A = im.height, q = [[W * .12, A * .12], [W * .88, A * .12], [W * .88, A * .88], [W * .12, A * .88]]; let j = -1, o, usar = false;
      const d = document.createElement('dialog'); d.className = 'dlg muro-rec';
      d.innerHTML = `<div class="muro-lz"><canvas></canvas></div><aside><h2>Recorta el frente del equipo</h2><p class="mut">Lleva cada punto a una esquina del frente de ${esc(i.n)}. La imagen se endereza sola.</p><button type="button" class="btn pri" data-r="ok">Usar foto</button><button type="button" class="btn" data-r="no">Cancelar</button></aside>`;
      document.body.appendChild(d); d.showModal();
      const vm = new Visor(d.querySelector('canvas'), {
        dibuja(x, k) { x.drawImage(im, 0, 0); const tr = () => { q.forEach((s, n) => n ? x.lineTo(...s) : x.moveTo(...s)); x.closePath(); };
          x.beginPath(); x.rect(0, 0, W, A); tr(); x.fillStyle = 'rgba(4,24,34,.5)'; x.fill('evenodd'); x.beginPath(); tr(); x.strokeStyle = '#FAB704'; x.lineWidth = 2.5 * k; x.stroke();
          q.forEach(s => { x.beginPath(); x.arc(s[0], s[1], 9 * k, 0, 7); x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#082537'; x.lineWidth = 2 * k; x.stroke(); }); },
        agarra(a, r) { j = q.reduce((m, s, n) => Math.hypot(s[0] - a.x, s[1] - a.y) < Math.hypot(q[m][0] - a.x, q[m][1] - a.y) ? n : m, 0); o = [q[j][0] - a.x, q[j][1] - a.y]; return Math.hypot(...o) < r * 4; },
        arrastra(a) { q[j] = [Math.max(0, Math.min(W, a.x + o[0])), Math.max(0, Math.min(A, a.y + o[1]))]; vm.pintar(); }
      });
      vm.tamano(W, A, 'r'); vm.medir();
      d.addEventListener('click', e => { const r = e.target.closest('[data-r]')?.dataset.r; if (!r) return; if (r === 'ok') { if (!M.convex(q)) return toast('Las esquinas se cruzan.'); usar = true; } d.close(); });
      d.addEventListener('keydown', e => e.stopPropagation());
      d.addEventListener('close', () => { vm.ro.disconnect(); d.remove(); res(usar ? q : null); });
    });
  }

  /* ---------- Panel derecho ---------- */
  const caja = (t, h, cls = '') => `<section class="pp pp-fijo ${cls}"><div class="pp-h">${t}</div><div class="pp-b">${h}</div></section>`;
  const mut = t => `<p class="mut">${t}</p>`, aviso = (t, ok) => `<div class="aviso ${ok ? 'ok' : 'warn'}">${ic(ok ? 'check' : 'alert', 16)}<span>${t}</span></div>`;
  const n1 = v => v == null ? '' : String(Math.round(v * 10) / 10).replace('.', ',');
  const num = (k, v, l) => `<label class="f"><span>${l}</span><input class="in" data-campo="muro:${k}" value="${n1(v)}" inputmode="decimal"></label>`;
  const sel = (k, v, l, ops) => `<label class="f"><span>${l}</span><select class="in" data-campo="muro:${k}">${ops.map(([a, n]) => `<option value="${a}" ${String(a) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  const btn = (a, t, o = {}) => `<button type="button" class="btn sm ${o.c || ''}" data-act="muro-${a}" ${o.k != null ? `data-k="${o.k}"` : ''} ${o.on != null ? `aria-pressed="${!!o.on}"` : ''} ${o.off ? 'disabled' : ''}>${t}</button>`;
  const color = v => `<i class="muro-col" style="background:${v}"></i>`;

  function ficha() {   // equipo o canalización elegida en la foto
    const { i, c: k } = M.elegido(); if (H.t === 'mcal' || (!i && !k)) return '';
    const acc = btn('dup', 'Duplicar') + btn('del', 'Eliminar', { c: 'del' });
    if (k) return k.ty === 'cab' ? caja('Cables a la vista', `${sel('c.cols', k.cols, 'Cables', [...CABLES, ...(CABLES.some(q => q[0] === k.cols) ? [] : [[k.cols, { c: 'Fase', a: 'Neutro' }[k.cols] || 'Otro']])])}${mut('Arrástralos para moverlos completos, o de un extremo para llevarlo a otro lado o a otro equipo.')}<div class="row">${acc}</div>`, 'pp-prop')
      : caja('Canalización elegida', `<div class="row">${sel('c.ty', k.ty, 'Circuito', Object.entries(M.CIR).map(([a, v]) => [a, v[0]]))}${sel('c.dia', k.dia, 'Diámetro', [20, 25, 32, 40, 50, 63].map(d => [d, d + ' mm']))}</div>${mut(`Tiene ${M.nEsquinas(k)} esquina${M.nEsquinas(k) === 1 ? '' : 's'}. Arrastra un tramo, una esquina o un extremo para acomodarla; doble clic en un tramo le agrega esquinas. Un extremo soltado sobre otra canalización del mismo circuito queda unido.`)}
        <div class="row wrap">${btn('doblar', 'Agregar esquinas')}${k.w ? btn('simple', 'Recorrido simple') : ''}${acc}</div>`, 'pp-prop');
    const z = i.k === 'zona', lib = i.k === 'lib', mods = modelosDe(i);
    return caja('Equipo elegido', `<label class="f"><span>Nombre</span><input class="in" data-campo="muro:i.n" value="${esc(i.n)}"></label>
      ${mods.length ? sel('i.modelo', i.modelo || '', 'Modelo', [['', i.elegido ? 'El del proyecto' : 'Genérico'], ...mods.map(x => [x.id, x.n])]) : ''}
      ${lib ? `<label class="f"><span>Texto adentro</span><textarea class="in" rows="2" data-campo="muro:i.txt" placeholder="Escribe lo que es (Enter = otra línea)">${esc(i.txt || '')}</textarea></label>` : ''}
      <div class="row">${num('i.w', i.w, 'Ancho (cm)')}${num('i.h', i.h, 'Alto (cm)')}${z || lib ? '' : num('i.d', i.d, 'Fondo (cm)')}</div>
      ${i.k === 'bat' ? sel('i.mod', i.mod, 'Módulos', [[1, '1'], [2, '2'], [3, '3']]) : ''}
      ${['tab', 'tfv', 'tev'].includes(i.k) ? sel('i.ubic', i.ubic || 'armario', 'Ubicación del tablero', [['armario', 'En armario'], ['intemperie', 'A la intemperie']]) : ''}
      ${M.MAIN[i.k] || z ? `<div class="sub">Holguras (cm)</div><div class="row">${['Izq.', 'Der.', 'Arriba', 'Abajo'].map((n, q) => num('i.cl' + q, i.cl[q], n)).join('')}</div>` : ''}
      ${i.fotoId ? `<label class="f"><span>Esquinas redondeadas</span><input type="range" data-campo="muro:i.rad" min="0" max="${(i.w * .25).toFixed(1)}" step="0.1" value="${M.radOf(i)}"></label>` : ''}
      <div class="row wrap">${z || lib ? '' : `<label class="btn sm">${ic('upload', 14)} ${i.fotoId ? 'Cambiar foto' : 'Usar foto real'}<input type="file" accept="image/*" data-act="muro-foto-eq" hidden></label>`}${i.fotoId ? btn('sinfoto', 'Quitar foto') : ''}${i.k === 'inv' ? btn('cajas', 'Poner cajas y cables', { off: p().muro.items.some(q => q.par === i.id && q.k === 'caja') }) : ''}${acc}</div>`, 'pp-prop');
  }
  const subir = t => `<label class="btn sm">${ic('upload', 14)} ${t}<input type="file" accept="image/*" data-act="foto" hidden></label>`;
  const sinFoto = () => caja('Foto del muro', `${mut('Que se vea completo el muro donde irán los equipos. Sirve también en ángulo.')}${subir('Subir foto')}`);
  /* Paso Escala de la hoja */
  function panelEscala(formNum) {
    const P = p(), m = asegurarMuro(P); if (!m) return sinFoto();
    const cal = H.t === 'mcal', ok = m.cal && !cal, lin = m.modoEsc === 'linea';
    return caja('Muro y escala', `<div class="seg">${[['esquinas', '4 esquinas'], ['linea', 'Una línea']].map(([k, n]) => `<button data-act="muro-esc" data-k="${k}" aria-pressed="${m.modoEsc === k}">${n}</button>`).join('')}</div>
        ${lin ? `${mut('Sin perspectiva: para fotos tomadas de frente. Traza una línea sobre algo que mediste y escribe su largo.')}${P.ref ? formNum('ref.mm', P.ref.mm ? fmt(P.ref.mm / 1000, 2) : '', { l: 'Largo real de la línea', u: 'm' }) : ''}<div class="row wrap"><button type="button" class="btn sm ${P.ref ? '' : 'pri'}" data-act="muro-ref">${P.ref ? 'Trazar de nuevo' : 'Trazar la línea'}</button>${subir('Cambiar foto')}</div>`
        : `<div class="sub">Muros en la foto</div><div class="seg">${[['', 'Uno'], ['izq', 'L a la izquierda'], ['der', 'L a la derecha']].map(([k, n]) => `<button data-act="muro-L" data-k="${k}" aria-pressed="${(m.L?.lado || '') === k}">${n}</button>`).join('')}</div>
          ${!cal ? '' : m.L ? mut('Pon los dos puntos del medio en la arista donde se juntan los muros y los demás en el otro extremo de cada uno, a la misma altura real (por ejemplo, piso y cielo). Luego escribe las medidas.') : mut('Lleva las cuatro esquinas a un rectángulo que conozcas: el muro, una puerta, una ventana o una hoja pegada. Luego escribe su medida real.')}
          <div class="row">${num('cw', m.cw, m.L ? 'Ancho muro 1 (cm)' : 'Ancho real (cm)')}${m.L ? num('L.cw', m.L.cw, 'Ancho muro 2 (cm)') : ''}${num('ch', m.ch, 'Alto real (cm)')}</div>${m.L ? mut(`El muro 2 es el de la ${m.L.lado === 'izq' ? 'izquierda' : 'derecha'}.`) : ''}<div class="row wrap">${btn('cal', cal ? 'Listo' : m.L ? 'Ajustar 6 puntos' : 'Ajustar 4 esquinas', { c: cal ? 'pri' : '' })}${subir('Cambiar foto')}</div>`}
        ${ok ? aviso('Escala lista.', true) : ''}`);
  }
  function panel() {
    const P = p(), m = asegurarMuro(P); if (!m) return sinFoto();
    const clv = [P.inversor, P.cantInv || 1].join(); const otro = m.inv && m.inv.split(',')[0] !== P.inversor;
    if (m.inv !== clv && otro && m.empl && !imgDe(P.img)) cargarImg(P.img).then(() => { if (E() && p() === P) c.panel(); }, () => {});   // rehacer el emplazamiento necesita la foto
    else if (m.inv !== clv) { m.inv = clv; otro ? M.actualizar() : M.nombrar(); if (otro) requestAnimationFrame(() => { if (E()) c.dibujarTodo(); }); }
    const ok = m.cal, lin = m.modoEsc === 'linea', v = invSel()[0], cf = M.conflictos(m), B = M.cubicacion(), t = H.t;
    // los equipos y la canalización se eligen en la barra de arriba (herramientas())
    const E0 = M.emplazamientos(), va = E0.filter(e => e.va).length, L = va && !verTodos ? E0.filter(e => e.va) : E0;
    return ficha() + (ok ? '' : caja('Escala del muro', `${mut('Primero define la escala: cuatro esquinas de medida conocida o una línea. Se hace en el paso Escala.')}<button type="button" class="btn sm pri" data-act="paso" data-k="escala">Ir al paso Escala</button>`))
      + caja('Emplazamiento', `<div class="muro-cond">${[tiene('bat') ? 'Con batería' : 'Sin batería', tri() ? 'Trifásico' : 'Monofásico', (P.cantInv || 1) + (tiene('dos') ? ' inversores' : ' inversor')].map(x => `<span>${x}</span>`).join('')}</div>
        ${m.L ? mut('Dos muros en L: el emplazamiento se dobla en la esquina, con el tablero en el muro de la derecha.') : `<label class="chk"><input type="checkbox" data-campo="muro:esq" ${m.esq ? 'checked' : ''}> Equipos en esquina, en dos muros (una hoja por muro)</label>
        ${lin ? '' : mut('Si los dos muros salen en la misma foto, elige «L» en el paso Escala.')}`}
        ${!ok ? mut('Primero define la escala, en el paso Escala.') : mut(va ? 'Elige cómo van los equipos. Reemplaza lo que haya en el muro, menos las zonas a evitar.' : 'Ningún emplazamiento tipo reúne todas las condiciones. Elige el más parecido y ajústalo.')}
        ${v.anchoCm ? mut(`Van con el inversor del proyecto: ${esc(inversorDe(P).modelo)}, de ${n1(v.anchoCm)} × ${n1(v.altoCm)} cm.${v.cl ? '' : ' Su ficha no trae espacio libre: se usan las distancias de los planos de Ops (35 cm a los lados, 30 arriba y 40 abajo).'}`) : ''}
        <div class="muro-empl">${L.map(e => `<button type="button" data-act="muro-empl" data-n="${e.i}" class="${e.va ? 'va' : ''}" ${ok ? '' : 'disabled'}>${e.svg}<span>${esc(e.n)}</span></button>`).join('')}</div>
        ${va && va < E0.length ? btn('ver', verTodos ? 'Ver solo los que calzan' : `Ver los ${E0.length} emplazamientos`) : ''}`)
      + (cf.length ? caja('Holguras', cf.map(x => aviso(esc(M.textoConflicto(x)) + '.')).join('')) : '')
      + caja('Canalización del muro', `${sel('mat', m.mat, 'Material', Object.entries(MATERIALES))}
        ${B.length ? `<div class="sub">Cubicación</div><dl class="dl">${B.map(o => `<dt>${color(M.CIR[o.ty][1])}${M.CIR[o.ty][0]}, ${o.dia} mm</dt><dd>${fmt(o.l / 100, 1)} m · ${o.b} curva${o.b === 1 ? '' : 's'}${o.t ? ` · ${o.t} T` : ''}</dd>`).join('')}</dl>${mut('Estos metros van aparte: no entran en la caída de tensión.')}` : ''}`)
      + caja('Vista e imagen', `<div class="row wrap">${[['clr', 'Holguras']].map(([k, n]) => btn('capa', n, { k, on: m.lay[k] })).join('')}${btn('capa', 'Señaléticas', { k: 'sinSen', on: !m.lay.sinSen })}${btn('todo', 'Mover todo', { on: t === 'mtodo', off: !m.items.length || !ok })}</div>
        ${mut('«Señaléticas» muestra o quita las placas de datos y los triángulos de todos los equipos de esta hoja.')}
        ${mut('Los nombres y las medidas se ven y se editan en el paso Cotas, etiquetas y textos.')}
        <label class="f"><span>Adaptar equipos a la luz de la foto</span><input type="range" data-campo="muro:tone" min="0" max="1" step="0.05" value="${m.tone}"></label>
        <div class="row">${btn('png', 'Descargar imagen', { off: !m.items.length || !ok })}</div>`)
      + (ok ? c.normas(pisoDe(m) !== null, lin ? '' : btn('piso', 'El borde de abajo es el piso')) : '');
  }
  const pistaTxt = () => { const t = H.t, m = p().muro;
    return t === 'mcal' ? (m?.L ? 'Lleva los dos puntos del medio a la arista y los otros cuatro a los extremos de cada muro · Enter = listo' : 'Arrastra las cuatro esquinas a un rectángulo de medida conocida · Enter = listo') : t === 'mtodo' ? 'Arrastra para mover todo el conjunto · Esc termina' : t.startsWith('mpon:') ? 'Clic en el muro donde va el equipo · Esc cancela' : t.startsWith('mcan:cab') ? 'Clic en el origen y después en el destino · Esc termina' : t.startsWith('mcan:') ? 'Clic en el origen, en cada esquina y en el destino (un equipo u otra canalización) · Enter o doble clic termina en el muro · Esc cancela'
      : !m?.cal ? 'Falta la escala del muro: se define en el paso Escala' : 'Clic para elegir · arrastra en vacío para elegir varios con un recuadro · Ctrl + clic suma o quita · Ctrl+C y Ctrl+V copian y pegan · doble clic en un tubo le agrega esquinas · Supr borra'; };
  return { grupo, herramientas, pintar, terminaTrazo, doblar, hay: (q, r) => M.hay(xy(q), r), agarra, arrastra, suelta, toca, accion, aplicar, borrar, flecha, fotoEquipo, panel, panelEscala, pistaTxt, listoEsquinas, limpiar: () => { M.limpiar(); clave = ''; }, elegido: () => { const s = M.elegido(); return s.i || s.c; } };
}

/* ---------- Lienzo con zoom y desplazamiento (ventana de recorte) ----------
   Un toque solo cuenta si no hubo arrastre. */
class Visor {
  constructor(cv, op) {
    Object.assign(this, { cv, op, z: 1, ox: 0, oy: 0, W: 0, H: 0, ptr: new Map() }); this.ctx = cv.getContext('2d');
    cv.addEventListener('pointerdown', e => this.baja(e)); cv.addEventListener('pointermove', e => this.mueve(e));
    cv.addEventListener('pointerup', e => this.sube(e)); cv.addEventListener('pointercancel', e => this.sube(e));
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(this.local(e), e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    this.ro = new ResizeObserver(() => this.medir()); this.ro.observe(cv.parentElement);
  }
  medir() { const r = this.cv.parentElement.getBoundingClientRect(), d = window.devicePixelRatio || 1; if (!r.width || !r.height) return; this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d); this.d = d; this.r = r; if (!this.tocado) this.ajustar(); this.pintar(); }
  tamano(w, h) { this.W = w; this.H = h; this.tocado = false; this.ajustar(); }
  ajustar() { if (!this.r || !this.W) return; this.z = Math.min(this.r.width / this.W, this.r.height / this.H) * .98; this.min = this.z * .5; this.ox = (this.r.width - this.W * this.z) / 2; this.oy = (this.r.height - this.H * this.z) / 2; }
  local(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  img(q) { return { x: (q.x - this.ox) / this.z, y: (q.y - this.oy) / this.z }; }
  zoom(q, f) { const a = this.img(q); this.z = Math.min(this.min * 40, Math.max(this.min, this.z * f)); this.ox = q.x - a.x * this.z; this.oy = q.y - a.y * this.z; this.tocado = true; this.pintar(); }
  get k() { return 1 / this.z; }
  baja(e) {
    this.cv.setPointerCapture(e.pointerId); const q = this.local(e); this.ptr.set(e.pointerId, q);
    if (this.ptr.size === 2) { this.arr = false; const [a, b] = [...this.ptr.values()]; this.pz = { d: Math.hypot(a.x - b.x, a.y - b.y), c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; this.toque = null; return; }
    this.toque = { q, mov: false }; this.pan = { q, ox: this.ox, oy: this.oy }; this.arr = !!this.op.agarra?.(this.img(q), (e.pointerType === 'touch' ? 22 : 11) * this.k);
  }
  mueve(e) {
    const q = this.local(e); if (!this.ptr.has(e.pointerId)) return; this.ptr.set(e.pointerId, q);
    if (this.ptr.size === 2 && this.pz) { const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; this.ox += c.x - this.pz.c.x; this.oy += c.y - this.pz.c.y; this.zoom(c, d / this.pz.d); this.pz = { d, c }; return; }
    if (!this.toque) return; if (!this.toque.mov && Math.hypot(q.x - this.toque.q.x, q.y - this.toque.q.y) > 6) this.toque.mov = true; if (!this.toque.mov) return;
    if (this.arr) this.op.arrastra?.(this.img(q)); else { this.ox = this.pan.ox + q.x - this.pan.q.x; this.oy = this.pan.oy + q.y - this.pan.q.y; this.tocado = true; this.pintar(); }
  }
  sube(e) { this.ptr.delete(e.pointerId); if (!this.ptr.size) this.arr = false; this.toque = null; this.pz = null; }
  pintar() { if (!this.r) return; const c = this.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height); c.setTransform(this.d * this.z, 0, 0, this.d * this.z, this.d * this.ox, this.d * this.oy); this.op.dibuja(c, this.k); }
}
