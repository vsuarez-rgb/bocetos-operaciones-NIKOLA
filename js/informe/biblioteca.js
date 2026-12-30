/* ==========================================================================
   Biblioteca de detalles: ventana que se abre con doble clic en un bloque de detalle del informe
   (frente del tablero, anclaje, esquema de montaje, detalle suelto).

   Los dibujos van separados por sección (Tablero, Anclajes, Estructura, Línea de vida y pasillo, Otros).
   Un clic en un dibujo lo pone en el bloque. «Duplicar» guarda una copia propia en la misma sección para
   modificarla o usarla como base de otro frente de tablero o anclaje; los propios se renombran, se borran
   y se pasan al equipo con «Exportar» / «Importar» (archivo .json).
   ========================================================================== */
import { esc, toast, uid, descargar } from '../util.js';
import { CATEGORIAS, DETALLES, ANCLAJES, NOMBRE_AUTO, DETALLES_PROPIOS, esPropio, propioPorId, guardarDetallesPropios, limpiarSVG, svgDeDetalle, categoriaDe, dibujoHTML, nombreDetalle, detalleDe } from '../detalles.js';
import { calcular, calcStrings } from '../geom.js';
import { editarDetalle } from './editor-detalle.js';

const ORDEN = ['tablero', 'anclaje', 'estructura', 'seguridad', 'otros'];
const CORTO = { tablero: 'Tablero', anclaje: 'Anclajes', estructura: 'Estructura', seguridad: 'Línea de vida y pasillo', otros: 'Otros' };

/* ¿El bloque es de los que eligen un dibujo de la biblioteca? */
export const usaBiblioteca = b => b && ((b.tipo === 'imagen' && b.auto && DETALLES[b.auto] && !b.src) || b.tipo === 'anclaje' || b.tipo === 'detalle');

/* Grupos de una sección: [[título, [clave…]]] (incluidos y propios) */
function gruposDe(cat) {
  const inc = cat === 'anclaje' ? ANCLAJES.map(([t, , ops]) => [t, ops.map(o => o[0])])
    : cat === 'otros' ? [] : [[CATEGORIAS[cat], Object.keys(DETALLES[cat] || {})]];
  const pro = DETALLES_PROPIOS.filter(x => (x.cat || 'otros') === cat).map(x => x.id);
  return [...(pro.length ? [['Propios (del equipo)', pro]] : []), ...inc.filter(([, ks]) => ks.length)];
}
const cuenta = cat => gruposDe(cat).reduce((t, [, ks]) => t + ks.length, 0);

/* Abre la ventana para el bloque b. ctx = { p, cambio, repintar, panel } */
export function abrirBiblioteca(b, ctx) {
  const S = { cat: (b.tipo === 'imagen' && b.auto) || (b.detalle && categoriaDe(b.detalle)) || (b.tipo === 'anclaje' ? 'anclaje' : 'tablero') };
  if (!ORDEN.includes(S.cat)) S.cat = 'otros';
  const d = document.createElement('dialog'); d.className = 'dlg dlg-bib';
  const actual = () => b.detalle || '';
  const tile = k => {
    const pro = esPropio(k), x = pro ? propioPorId(k) : null, nom = pro ? x?.nombre : nombreDetalle(k);
    return `<div class="bib-t${actual() === k ? ' on' : ''}" data-k="${esc(k)}" title="Clic para usarlo en este bloque">
      <div class="bib-img">${dibujoHTML(k)}</div>
      <div class="bib-n"><b>${esc(nom || k)}</b>${pro ? '<em>propio</em>' : ''}</div>
      <div class="bib-a"><button class="lnk" data-dup="${esc(k)}" title="Guardar una copia propia para modificarla">Duplicar</button>${pro ? `<button class="lnk" data-edit="${esc(k)}">Editar</button><button class="lnk" data-ren="${esc(k)}">Renombrar</button><button class="lnk rojo" data-del="${esc(k)}">Borrar</button>` : ''}</div></div>`;
  };
  const autoTile = () => {
    if (!(b.tipo === 'imagen' && b.auto) && b.tipo !== 'anclaje') return '';
    const R = calcular(ctx.p), cat = b.tipo === 'anclaje' ? 'anclaje' : b.auto;
    if (cat !== S.cat) return '';
    const k = detalleDe(ctx.p, R, calcStrings(ctx.p, R), cat);
    return `<div class="bib-grupo"><h3>Automático</h3><div class="bib-grid"><div class="bib-t${!actual() ? ' on' : ''}" data-k="" title="Clic para volver al automático">
      <div class="bib-img">${k ? dibujoHTML(k) : '<span class="mut">Ninguno: queda para subir una imagen</span>'}</div>
      <div class="bib-n"><b>Según el proyecto</b><em>${esc(k ? nombreDetalle(k) : 'sin dibujo')}</em></div></div></div></div>`;
  };
  const pintar = () => {
    d.innerHTML = `<div class="bib">
      <div class="bib-cab"><div><h2>Detalles</h2><p class="mut">Clic en un dibujo para ponerlo en este bloque${b.tipo === 'imagen' && b.auto ? ` (${esc(NOMBRE_AUTO[b.auto].toLowerCase())})` : ''}. «Duplicar» guarda una copia propia para armar otro frente de tablero, anclaje u otro detalle.</p></div>
        <div class="row"><button class="btn sm" data-exp ${DETALLES_PROPIOS.length ? '' : 'disabled'} title="Guardar los detalles propios en un archivo para pasárselos al equipo">Exportar</button>
        <label class="btn sm" title="Traer detalles propios de un archivo .json exportado">Importar<input type="file" accept=".json,application/json" data-imp hidden></label>
        <button class="btn sm" data-cerrar>Cerrar</button></div></div>
      <div class="bib-cuerpo">
        <nav class="bib-nav">${ORDEN.map(c => `<button class="${S.cat === c ? 'on' : ''}" data-cat="${c}">${CORTO[c]}<span>${cuenta(c)}</span></button>`).join('')}</nav>
        <div class="bib-main"><div class="row bib-nuevo"><button class="btn sm" data-blanco>+ Nuevo dibujo en blanco</button><span class="mut">o «Duplicar» uno de abajo para modificarlo</span></div>${autoTile()}${gruposDe(S.cat).map(([t, ks]) => `<div class="bib-grupo"><h3>${esc(t)}</h3><div class="bib-grid">${ks.map(tile).join('')}</div></div>`).join('')
          || '<p class="mut">Todavía no hay dibujos en esta sección. Duplica uno de otra sección o importa un archivo.</p>'}</div>
      </div></div>`;
  };
  const usar = k => { b.detalle = k; ctx.cambio(); ctx.repintar(); ctx.panel(); d.close(); };
  async function duplicar(k) {
    const svg = limpiarSVG(await svgDeDetalle(k)); if (!svg) { toast('No se pudo copiar ese dibujo'); return; }
    const nombre = (prompt('Nombre de la copia:', `${nombreDetalle(k)} (copia)`) || '').trim(); if (!nombre) return;
    const x = { id: 'dp-' + uid(''), cat: S.cat, nombre, svg, base: k, creado: new Date().toISOString() };
    const o = propioPorId(k); if (o?.elems) Object.assign(x, JSON.parse(JSON.stringify({ elems: o.elems, vb: o.vb, defs: o.defs })));   // conserva los bloques y achurados
    DETALLES_PROPIOS.push(x); await guardarDetallesPropios(); toast(`«${nombre}» guardado en Propios`); editar(x.id);
  }
  /* Editor dentro de la misma ventana: trabaja sobre una copia; «Guardar» la deja en la biblioteca y en los bloques que la usan */
  function editar(id) {
    const orig = propioPorId(id); if (!orig) return;
    const x = JSON.parse(JSON.stringify(orig));
    d.innerHTML = `<div class="bib bib-ed"><div class="bib-cab"><div><h2>${esc(x.nombre)}</h2><p class="mut">${esc(CORTO[x.cat] || 'Otros')} · se guarda en Propios (del equipo)</p></div></div><div class="bib-ed-cuerpo"></div></div>`;
    editarDetalle(d.querySelector('.bib-ed-cuerpo'), x, {
      async guardar(y, comoNuevo) {
        if (comoNuevo) { const n = (prompt('Nombre del dibujo nuevo:', `${y.nombre} (2)`) || '').trim(); if (!n) return;
          const z = { ...JSON.parse(JSON.stringify(y)), id: 'dp-' + uid(''), nombre: n, base: y.id, creado: new Date().toISOString() }; DETALLES_PROPIOS.push(z); await guardarDetallesPropios(); toast(`«${n}» guardado`); editar(z.id); return; }
        const i = DETALLES_PROPIOS.findIndex(w => w.id === y.id); if (i < 0) return;
        DETALLES_PROPIOS[i] = { ...JSON.parse(JSON.stringify(y)), editado: new Date().toISOString() }; await guardarDetallesPropios(); ctx.repintar(); toast('Guardado');
      },
      volver() { pintar(); }
    });
  }
  async function nuevoBlanco() {
    const nombre = (prompt('Nombre del dibujo nuevo:', `${CORTO[S.cat]} nuevo`) || '').trim(); if (!nombre) return;
    const x = { id: 'dp-' + uid(''), cat: S.cat, nombre, vb: [297, 210], elems: [], defs: '', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210" width="100%" height="100%"></svg>', base: '', creado: new Date().toISOString() };
    DETALLES_PROPIOS.push(x); await guardarDetallesPropios(); editar(x.id);
  }
  async function importar(f) {
    let j; try { j = JSON.parse(await f.text()); } catch (e) { toast('El archivo no es un .json válido'); return; }
    const lista = Array.isArray(j) ? j : j && Array.isArray(j.detalles) ? j.detalles : null;
    if (!lista) { toast('El archivo no trae detalles'); return; }
    let n = 0;
    lista.forEach(x => {
      const svg = limpiarSVG(x && x.svg); if (!svg || !x.nombre) return;
      const id = esPropio(x.id) ? x.id : 'dp-' + uid(''), cat = ORDEN.includes(x.cat) ? x.cat : 'otros';
      const nuevo = { id, cat, nombre: String(x.nombre).slice(0, 120), svg, base: x.base || '', creado: x.creado || new Date().toISOString() };   // las figuras se rearman desde el SVG limpio al editar
      const i = DETALLES_PROPIOS.findIndex(y => y.id === id); if (i >= 0) DETALLES_PROPIOS[i] = nuevo; else DETALLES_PROPIOS.push(nuevo); n++;
    });
    await guardarDetallesPropios(); toast(n ? `${n} detalle${n === 1 ? '' : 's'} importado${n === 1 ? '' : 's'}` : 'No había detalles válidos en el archivo'); pintar();
  }
  d.addEventListener('click', async ev => {
    const t = ev.target;
    if (t.closest('[data-cerrar]')) { d.close(); return; }
    const cat = t.closest('[data-cat]'); if (cat) { S.cat = cat.dataset.cat; pintar(); return; }
    if (t.closest('[data-exp]')) { descargar('detalles-nikola.json', JSON.stringify({ tipo: 'nikola-detalles', version: 1, detalles: DETALLES_PROPIOS }, null, 1), 'application/json'); return; }
    if (t.closest('[data-blanco]')) { await nuevoBlanco(); return; }
    const ed = t.closest('[data-edit]'); if (ed) { editar(ed.dataset.edit); return; }
    const dup = t.closest('[data-dup]'); if (dup) { await duplicar(dup.dataset.dup); return; }
    const ren = t.closest('[data-ren]'); if (ren) { const x = propioPorId(ren.dataset.ren); const n = x && (prompt('Nuevo nombre:', x.nombre) || '').trim(); if (n) { x.nombre = n; await guardarDetallesPropios(); pintar(); ctx.repintar(); ctx.panel(); } return; }
    const del = t.closest('[data-del]'); if (del) { const x = propioPorId(del.dataset.del); if (x && confirm(`¿Borrar «${x.nombre}»? Los bloques que lo usan quedan con el dibujo automático o vacíos.`)) { DETALLES_PROPIOS.splice(DETALLES_PROPIOS.indexOf(x), 1); await guardarDetallesPropios(); if (b.detalle === x.id) { b.detalle = ''; ctx.cambio(); } pintar(); ctx.repintar(); ctx.panel(); } return; }
    const tl = t.closest('.bib-t'); if (tl) usar(tl.dataset.k);
  });
  d.addEventListener('change', ev => { const f = ev.target.matches('[data-imp]') && ev.target.files[0]; if (f) importar(f); });
  d.addEventListener('keydown', ev => ev.stopPropagation());   // las teclas no llegan a la página de atrás (Supr no borra el bloque)
  d.addEventListener('close', () => d.remove());
  pintar(); document.body.appendChild(d); d.showModal();
}
