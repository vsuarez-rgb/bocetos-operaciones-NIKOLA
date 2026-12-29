/* ==========================================================================
   Pantalla del Muro de equipos (hojas «Zona de equipos», paso Equipos y canalización).
   Une el motor (motor.js) con el editor: foto, escala, emplazamientos, arrastre,
   canalización, foto real de un equipo y panel derecho. Dibuja en el mismo lienzo
   del editor, así las cotas, textos y figuras de la hoja quedan encima del muro.
   ========================================================================== */
import { $, esc, fmt, uid, ic, toast } from '../util.js';
import { crearMuro, MURO_NUEVO, MATERIALES } from './motor.js';
import { escala, inversorDe } from '../geom.js';
import { cargarImg, imgDe } from '../render.js';
import { topologia } from '../tramos.js';

export const HERR_MURO = /^(mcal|mtodo|mcan:)/;   // herramientas propias del muro (E.tool)

/* ---------- Datos de la hoja ---------- */
/* Una hoja es de muro si ya tiene equipos en el muro, o si es una «Zona de equipos» sin equipos ni líneas de los de antes.
   Las hojas de proyectos existentes se abren como siempre. */
export const esHojaMuro = (p, tipo) => !!p.muro?.items.length || (tipo === 'equipos' && !p.equipos.length && !p.rutas.length);
const mover = (m, dx, dy) => { m.items.forEach(i => { i.x += dx; i.y += dy; }); m.cond.forEach(c => [c.a, c.b].forEach(e => { if (e.x !== undefined) { e.x += dx; e.y += dy; } })); };
/* Deja el muro listo para usarse: lo crea con la foto y, si la escala es una línea, arma el rectángulo de la foto completa */
export function asegurarMuro(p) {
  if (!p.img || !p.w) return null;
  const m = p.muro ||= { ...MURO_NUEVO(), foto: uid('f'), modoEsc: escala(p) ? 'linea' : 'esquinas' };
  if (!m.quad) m.quad = esquinas(p);
  if (m.modoEsc === 'linea') {
    const s = escala(p); m.cal = !!s;
    if (s) {
      m.cw = p.w * s / 10; m.ch = p.h * s / 10; m.quad = [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]];
      if (m.org) { mover(m, m.org[0] * s / 10, m.org[1] * s / 10); delete m.org; }   // venía de 4 esquinas: los equipos siguen donde estaban
    }
  }
  return m;
}
const esquinas = p => [[p.w * .2, p.h * .2], [p.w * .8, p.h * .2], [p.w * .8, p.h * .8], [p.w * .2, p.h * .8]];
/* Foto nueva en la hoja: los equipos quedan, la escala se vuelve a ajustar */
export function fotoNuevaMuro(p) { const m = p.muro; if (m) Object.assign(m, { foto: uid('f'), quad: esquinas(p), cal: false }); }
export function cambiarEscala(p, modo) {
  const m = p.muro; if (!m || m.modoEsc === modo) return;
  if (modo === 'esquinas' && m.cal) {   // de la línea a las esquinas: el rectángulo parte con la misma escala
    const dx = m.cw * .2, dy = m.ch * .2; m.quad = esquinas(p); m.cw *= .6; m.ch *= .6; mover(m, -dx, -dy);
    m.cw = Math.round(m.cw * 10) / 10; m.ch = Math.round(m.ch * 10) / 10;
  } else if (modo === 'esquinas') { m.quad = esquinas(p); m.cw = 300; m.ch = 230; }
  else { if (m.cal && m.items.length) m.org = [...m.quad[0]]; m.cal = false; }
  m.modoEsc = modo; asegurarMuro(p);
}
/* Holgura del fabricante (mm) → [izq, der, arriba, abajo] en cm. LC0 y MAP0 no la traen: queda la del motor */
export const holgura = L => L && [L.lados, L.arriba, L.abajo].every(v => v != null) ? [L.lados / 10, L.lados / 10, L.arriba / 10, L.abajo / 10] : null;

/* Fotos reales de equipos: el historial no guarda imágenes, así que se reponen desde aquí al deshacer */
const FOTOS = new Map();
const cadaHoja = P => [P, ...(P.hojas || [])];
export function recordarFotos(P) { cadaHoja(P).forEach(h => Object.entries(h.fotosEq || {}).forEach(([id, f]) => { if (f.img) FOTOS.set(id, f.img); })); }
export function reponerFotos(P) { cadaHoja(P).forEach(h => Object.entries(h.fotosEq || {}).forEach(([id, f]) => { if (!f.img && FOTOS.has(id)) f.img = FOTOS.get(id); })); }
/* Al abrir el proyecto (todavía sin historial) se sacan las que ningún equipo usa */
export function limpiarFotos(P) { FOTOS.clear(); cadaHoja(P).forEach(h => { if (h.fotosEq) for (const id in h.fotosEq) if (!(h.muro?.items || []).some(i => i.fotoId === id)) delete h.fotosEq[id]; }); recordarFotos(P); }

/* ---------- Vista: una por editor ----------
   c = { E(): estado del editor, antes(), despues(panel), dibujarTodo(), render(), pista(), ajustar(q): punto de la foto en el centro de la pantalla } */
export function crearVistaMuro(c) {
  const E = c.E, p = () => E().p, dpr = () => window.devicePixelRatio || 1;
  const H = { get t() { const t = HERR_MURO.test(E().tool) ? E().tool : 'sel'; if (t !== H._t) { H._t = t; delete H.a; delete H.p; } return t; }, set t(v) { E().tool = H._t = v; } };
  const tri = () => /^t/i.test(inversorDe(p()).fase || '') || inversorDe(p()).fases === 3;
  const tiene = k => k === 'bat' ? topologia(E().proyecto).bat : k === 'dos' ? (p().cantInv || 1) > 1 : k === 'tri' ? tri() : k === 'esq' ? !!p().muro?.esq : false;
  const invSel = () => { const v = inversorDe(p()); return Array(Math.max(1, p().cantInv || 1)).fill({ modelo: 'Huawei ' + v.modelo, anchoCm: v.ancho / 10 || 0, altoCm: v.alto / 10 || 0, cl: holgura(v.libre) }); };
  const M = crearMuro({
    proyecto: p, herramienta: () => H, invSel, tiene, COND: { tri: { de: tri } }, aviso: t => toast(t),
    visor: { get d() { return dpr(); }, pintar: () => { if (E()) c.dibujarTodo(); } },
    img: id => id === p().muro.foto ? imgDe(p().img) : imgDe(p().fotosEq?.[id]?.img)
  });
  let verTodos = false, capa = null, clave = '', foto0 = null;

  /* Carga las fotos reales que falten; al llegar se vuelve a dibujar */
  const cargarFotos = () => Object.values(p().fotosEq || {}).forEach(f => { if (f.img && !imgDe(f.img)) cargarImg(f.img).then(() => { if (E()) { clave = ''; c.dibujarTodo(); } }); });

  /* Dibujo sobre la foto. Queda en una capa propia: mover el cursor no obliga a dibujar todo de nuevo */
  function pintar(g, edita) {
    const m = asegurarMuro(p()); if (!m || (!edita && !m.cal)) return;
    if (m.foto !== foto0) { foto0 = m.foto; M.limpiar(); }
    cargarFotos();
    const cv = g.canvas, V = E().V, d = dpr(), D = E().D, s = M.elegido(), t = H.t;
    const k = JSON.stringify([m, V, cv.width, cv.height, edita, t, H.p, s.i?.id, s.c?.id, !!imgDe(p().img), Object.values(p().fotosEq || {}).map(f => !!imgDe(f.img))]);
    if (k !== clave || D?.kind === 'muro' || !capa) {
      capa ||= document.createElement('canvas'); capa.width = cv.width; capa.height = cv.height;
      const x = capa.getContext('2d'); x.setTransform(d * V.k, 0, 0, d * V.k, -d * V.ox, -d * V.oy);
      M.dibujar(x, null, edita); clave = D?.kind === 'muro' ? '' : k;
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(capa, 0, 0); g.restore();
  }

  /* ---------- Puntero ---------- */
  const xy = q => ({ x: q[0], y: q[1] });
  const agarra = (q, r) => { asegurarMuro(p()); return M.agarra(xy(q), r); };
  const arrastra = q => M.arrastra(xy(q));
  const suelta = () => M.suelta();
  const toca = q => { const antesT = H.t, r = M.toca(xy(q)); if (antesT !== H.t) c.render(); return r; };

  /* ---------- Acciones del panel (data-act="muro-…") ---------- */
  const usarHerr = t => { M.limpiar(); E().sel = null; E().tool = E().tool === t ? 'sel' : t; c.render(); c.pista(); };
  function listoEsquinas() {
    const m = p().muro; if (!M.convex(m.quad)) return toast('Las esquinas se cruzan. Corrígelas antes de continuar.');
    c.antes(); m.cal = true; E().tool = 'sel'; c.despues(false); c.render(); c.pista();
  }
  function accion(a, b) {
    const m = p().muro, cambia = fn => { c.antes(); fn(); c.despues(); };
    if (a === 'muro-ver') { verTodos = !verTodos; c.panel(); return; }
    if (!m) return;
    switch (a) {
      case 'muro-esc': { if (m.modoEsc === b.dataset.k) return; M.limpiar(); c.antes(); cambiarEscala(p(), b.dataset.k); E().tool = m.cal ? 'sel' : b.dataset.k === 'linea' ? 'ref' : 'mcal'; c.despues(false); c.render(); c.pista(); return; }
      case 'muro-ref': M.limpiar(); E().temp = null; E().tool = 'ref'; c.render(); c.pista(); return;
      case 'muro-cal': E().tool === 'mcal' ? listoEsquinas() : usarHerr('mcal'); return;
      case 'muro-empl': cambia(() => { M.usar(+b.dataset.n); E().sel = null; E().tool = 'sel'; }); c.render(); return;
      case 'muro-mas': cambia(() => { M.agregar(b.dataset.k, xy(c.centro())); E().sel = null; E().tool = 'sel'; }); return;
      case 'muro-canal': usarHerr('mcan:' + b.dataset.k); return;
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
    if (k === 'cw' || k === 'ch') return medida(n) ? void (m[k] = n) : mala();
    if (k === 'tone') { m.tone = n; return; }
    if (k === 'esq') { if (v) m.esq = true; else delete m.esq; return; }
    if (k === 'mat') { m.mat = v; m.cond.forEach(x => { x.mat = v; }); m.lay.col = false; return; }
    if (k.startsWith('c.') && s.c) { s.c[k.slice(2)] = k === 'c.dia' ? +v : v; return; }
    if (!k.startsWith('i.') || !s.i) return;
    const q = k.slice(2);
    if (q === 'n') { const t = String(v).trim(); if (t) s.i.n = t; }
    else if (q === 'mod') M.modulos(s.i.id, +v);
    else if (q === 'rad') s.i.rad = n;
    else if (q.startsWith('cl')) { if (n === null || n >= 0) s.i.cl[+q[2]] = n || 0; else mala(); }
    else if (medida(n)) s.i[q] = n; else mala();
  }
  async function descargarPng() {
    const im = imgDe(p().img); if (!im) return;
    const cv = M.imagen(im, false); clave = '';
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
    if (k) return k.ty === 'cab' ? caja('Cables a la vista', `<div class="row">${btn('del', 'Eliminar', { c: 'del' })}</div>`, 'pp-prop')
      : caja('Canalización elegida', `<div class="row">${sel('c.ty', k.ty, 'Circuito', Object.entries(M.CIR).map(([a, v]) => [a, v[0]]))}${sel('c.dia', k.dia, 'Diámetro', [20, 25, 32, 40, 50, 63].map(d => [d, d + ' mm']))}</div>${mut('Arrastra un tramo o un extremo para acomodarla.')}<div class="row">${acc}</div>`, 'pp-prop');
    const z = i.k === 'zona';
    return caja('Equipo elegido', `<label class="f"><span>Nombre</span><input class="in" data-campo="muro:i.n" value="${esc(i.n)}"></label>
      <div class="row">${num('i.w', i.w, 'Ancho (cm)')}${num('i.h', i.h, 'Alto (cm)')}${z ? '' : num('i.d', i.d, 'Fondo (cm)')}</div>
      ${i.k === 'bat' ? sel('i.mod', i.mod, 'Módulos', [[1, '1'], [2, '2'], [3, '3']]) : ''}
      ${M.MAIN[i.k] || z ? `<div class="sub">Holguras (cm)</div><div class="row">${['Izq.', 'Der.', 'Arriba', 'Abajo'].map((n, q) => num('i.cl' + q, i.cl[q], n)).join('')}</div>` : ''}
      ${i.fotoId ? `<label class="f"><span>Esquinas redondeadas</span><input type="range" data-campo="muro:i.rad" min="0" max="${(i.w * .25).toFixed(1)}" step="0.1" value="${M.radOf(i)}"></label>` : ''}
      <div class="row wrap">${z ? '' : `<label class="btn sm">${ic('upload', 14)} ${i.fotoId ? 'Cambiar foto' : 'Usar foto real'}<input type="file" accept="image/*" data-act="muro-foto-eq" hidden></label>`}${i.fotoId ? btn('sinfoto', 'Quitar foto') : ''}${acc}</div>`, 'pp-prop');
  }
  function panel(formNum) {
    const P = p(), m = asegurarMuro(P);
    const subir = t => `<label class="btn sm">${ic('upload', 14)} ${t}<input type="file" accept="image/*" data-act="foto" hidden></label>`;
    if (!m) return caja('Foto del muro', `${mut('Que se vea completo el muro donde irán los equipos. Sirve también en ángulo.')}${subir('Subir foto')}`);
    const clv = [P.inversor, P.cantInv || 1].join(); if (m.inv !== clv) { m.inv = clv; M.nombrar(); }
    const cal = H.t === 'mcal', ok = m.cal && !cal, lin = m.modoEsc === 'linea', v = invSel()[0], cf = M.conflictos(m), B = M.cubicacion(), t = H.t;
    const E0 = M.emplazamientos(), va = E0.filter(e => e.va).length, L = va && !verTodos ? E0.filter(e => e.va) : E0;
    const sirve = k => verTodos || !((!tiene('bat') && ['s0', 's1', 'sgs', 'sgt'].includes(k)) || (tri() ? ['lc0', 'sgs'] : ['map0', 'sgt']).includes(k));
    return ficha() + caja('Muro y escala', `<div class="seg">${[['esquinas', '4 esquinas'], ['linea', 'Una línea']].map(([k, n]) => `<button data-act="muro-esc" data-k="${k}" aria-pressed="${m.modoEsc === k}">${n}</button>`).join('')}</div>
        ${lin ? `${mut('Sin perspectiva: para fotos tomadas de frente. Traza una línea sobre algo que mediste y escribe su largo.')}${P.ref ? formNum('ref.mm', P.ref.mm ? fmt(P.ref.mm / 1000, 2) : '', { l: 'Largo real de la línea', u: 'm' }) : ''}<div class="row wrap"><button type="button" class="btn sm ${P.ref ? '' : 'pri'}" data-act="muro-ref">${P.ref ? 'Trazar de nuevo' : 'Trazar la línea'}</button>${subir('Cambiar foto')}</div>`
        : `${cal ? mut('Lleva las cuatro esquinas a un rectángulo que conozcas: el muro, una puerta, una ventana o una hoja pegada. Luego escribe su medida real.') : ''}
          <div class="row">${num('cw', m.cw, 'Ancho real (cm)')}${num('ch', m.ch, 'Alto real (cm)')}</div><div class="row wrap">${btn('cal', cal ? 'Listo' : 'Ajustar 4 esquinas', { c: cal ? 'pri' : '' })}${subir('Cambiar foto')}</div>`}
        ${ok ? aviso('Escala lista.', true) : ''}`)
      + caja('Emplazamiento', `<div class="muro-cond">${[tiene('bat') ? 'Con batería' : 'Sin batería', tri() ? 'Trifásico' : 'Monofásico', (P.cantInv || 1) + (tiene('dos') ? ' inversores' : ' inversor')].map(x => `<span>${x}</span>`).join('')}</div>
        <label class="f"><span>Cantidad de inversores</span><input class="in" data-campo="cantInv" value="${P.cantInv || 1}" inputmode="numeric"></label>
        <label class="chk"><input type="checkbox" data-campo="muro:esq" ${m.esq ? 'checked' : ''}> Equipos en esquina, en dos muros (una hoja por muro)</label>
        ${!ok ? mut('Primero ajusta la escala.') : mut(va ? 'Elige cómo van los equipos. Reemplaza lo que haya en el muro, menos las zonas a evitar.' : 'Ningún emplazamiento tipo reúne todas las condiciones. Elige el más parecido y ajústalo.')}
        ${!M.tipoDe(v) ? aviso(`Los emplazamientos son para LC0 y MAP0. Para el ${esc(inversorDe(P).modelo)} usa «Inversor elegido» en Agregar equipo.`) : ''}
        <div class="muro-empl">${L.map(e => `<button type="button" data-act="muro-empl" data-n="${e.i}" class="${e.va ? 'va' : ''}" ${ok ? '' : 'disabled'}>${e.svg}<span>${esc(e.n)}</span></button>`).join('')}</div>
        ${va && va < E0.length ? btn('ver', verTodos ? 'Ver solo los que calzan' : `Ver los ${E0.length} emplazamientos`) : ''}`)
      + caja('Agregar equipo', `${cf.map(x => aviso(esc(M.textoConflicto(x)) + '.')).join('')}
        <div class="row wrap">${v.anchoCm ? btn('mas', 'Inversor elegido', { k: 'elegido', off: !ok }) : ''}${Object.entries(M.CAT).filter(([k]) => sirve(k)).map(([k, q]) => btn('mas', esc(q.n.replace(/(Inversor|Batería) \w+-/, '$1 ')), { k, off: !ok })).join('')}</div>
        ${m.items.length ? mut('Arrastra un equipo para moverlo. Con las flechas avanza 1 cm.') : ''}`)
      + caja('Canalización del muro', `${mut('Elige el circuito, haz clic en el origen y luego en el destino. Queda unida a los equipos y se reacomoda al moverlos.')}
        <div class="row wrap">${Object.entries(M.CIR).filter(([k]) => k !== 'bat' || tiene('bat') || verTodos).map(([k, q]) => btn('canal', color(q[1]) + q[0], { k, off: !ok, on: t === 'mcan:' + k })).join('')}</div>
        ${sel('mat', m.mat, 'Material', Object.entries(MATERIALES))}
        ${B.length ? `<div class="sub">Cubicación</div><dl class="dl">${B.map(o => `<dt>${color(M.CIR[o.ty][1])}${M.CIR[o.ty][0]}, ${o.dia} mm</dt><dd>${fmt(o.l / 100, 1)} m · ${o.b} curva${o.b === 1 ? '' : 's'}</dd>`).join('')}</dl>${mut('Estos metros van aparte: no entran en la caída de tensión.')}` : ''}`)
      + caja('Vista e imagen', `<div class="row wrap">${[['col', 'Color por circuito'], ['dim', 'Medidas'], ['clr', 'Holguras'], ['nom', 'Nombres']].map(([k, n]) => btn('capa', n, { k, on: m.lay[k] })).join('')}${btn('todo', 'Mover todo', { on: t === 'mtodo', off: !m.items.length || !ok })}</div>
        <label class="f"><span>Adaptar equipos a la luz de la foto</span><input type="range" data-campo="muro:tone" min="0" max="1" step="0.05" value="${m.tone}"></label>
        <div class="row">${btn('png', 'Descargar imagen', { off: !m.items.length || !ok })}</div>`)
      + caja('Normas', mut('Las normas de altura y espacio libre todavía no se revisan en el muro. Aquí solo se avisan las holguras entre equipos.'));
  }
  const pistaTxt = () => { const t = H.t, m = p().muro;
    return t === 'mcal' ? 'Arrastra las cuatro esquinas a un rectángulo de medida conocida · Enter = listo' : t === 'mtodo' ? 'Arrastra para mover todo el conjunto · Esc termina' : t.startsWith('mcan:') ? 'Clic en el origen y después en el destino · Esc termina'
      : !m?.cal ? 'Ajusta la escala del muro en el panel de la derecha' : 'Clic para elegir · arrastra un equipo, un tramo o un extremo · Supr borra'; };
  return { pintar, agarra, arrastra, suelta, toca, accion, aplicar, borrar, flecha, fotoEquipo, panel, pistaTxt, listoEsquinas, limpiar: () => { M.limpiar(); clave = ''; }, elegido: () => { const s = M.elegido(); return s.i || s.c; } };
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
