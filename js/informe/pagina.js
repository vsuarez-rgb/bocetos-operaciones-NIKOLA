/* ==========================================================================
   Dibujo de una página del informe (en pantalla y para imprimir / PDF).
   Las páginas se arman en HTML con medidas en mm, así lo que se ve es lo que
   sale en el PDF.
   ========================================================================== */
import { esc } from '../util.js';
import { calcular, calcStrings, escala } from '../geom.js';
import { vistaNitida, cargarImg } from '../render.js';
import { vistaHoja, resolverHoja, TIPOS_HOJA } from '../hojas.js';
import { tableroSVG } from '../tablero.js';
import { textoNotasObra } from '../notas-obra.js';
import { detalleHTML, dibujoHTML, anclajeBloque, nombreDetalle } from '../detalles.js';
import { lamina01, lamina02, cajasL01, HOJA_A1, ventanaPlanta, unilinealSVG, cajetinSVG, simbologiaSVG, notasSVG, cuadroSVG, PARTES_CAJETIN } from '../lamina.js';
import { precargarFicha, valoresInforme, datosProyecto, tramosInforme, vacio, RAYA } from '../fuente-datos.js';
import { extensionMuro, imagenesHoja } from '../muro/puente.js';
import { medida, esFijo, bloqueado } from './modelo.js';

export const MM = 96 / 25.4;      // px por mm en pantalla (a escala 1)

/* ---------- Datos para los {Campos} ---------- */
export async function datosInforme(p) {
  /* Una sola regla para todo (js/fuente-datos.js): lo que se cuenta o mide en el dibujo (kWp, módulos, strings,
     largos) pisa a la ficha; equipos y datos de terreno salen de la ficha. */
  const d = await precargarFicha(), dic = d?.dic || null;
  const R = calcular(p), SI = calcStrings(p, R), L = p.lamina || {}, out = valoresInforme(p, R, SI), DP = datosProyecto(p, R, SI);
  const fmt = v => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : (v == null ? null : String(v));
  const extra = {
    codigo: p.codigo, cliente: p.cliente, direccion: p.direccion, comuna: p.comuna, region: p.region, distribuidora: p.distrib,
    kWp: fmt(DP.kwp), kW: out['POTENCIA Nominal'] ?? null, paneles: String(DP.nMod),
    proyectista: L.proyectista || out['PROYECTISTA'] || '', ingeniero: L.jefe || L.ingeniero || out['PROYECTISTA'] || '', instalador: L.instalador || out['INSTALADOR(A) Nombre'] || '',
    fecha: new Date().toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' }),
    'NOTAS DE OBRA': textoNotasObra(p)        // las notas de obra marcadas (js/notas-obra.js), una por línea
  };
  for (const [k, v] of Object.entries(extra)) if (!(k in out)) out[k] = v == null ? null : String(v);
  const conocidos = new Set([...Object.keys(out), ...(dic?.campos || []).filter(c => c.tipo === 'campo').flatMap(c => [c.id, ...(c.propiedadDWG || [])])]);
  return { valores: out, dic, extras: Object.keys(extra), conocidos, tramos: tramosInforme(p, R, SI) };
}

/* Texto con {Campos} y un formato mínimo: **negrita**, [rojo](texto), líneas que empiezan con "• " */
export function rellenar(texto, datos, { editor = false, mayusculas = false } = {}) {
  let html = '';
  const partes = String(texto ?? '').split(/(\{[^{}\n]+\})/);
  for (const t of partes) {
    const m = /^\{([^{}\n]+)\}$/.exec(t);
    if (!m) { html += esc(mayusculas ? t.toUpperCase().replace(/TGYFV/g, 'TGyFV') : t); continue; }
    const k = m[1].trim(), v = datos.valores[k];
    if (k === 'NOTAS DE OBRA' && !v) { if (editor) html += `<span class="ph-vacio" title="No hay notas de obra marcadas (panel «Notas de obra»); impreso no sale nada">${esc(t)}</span>`; continue; }
    if (v === undefined && !datos.conocidos?.has(k)) html += editor ? `<span class="ph-falta" title="No existe el campo «${esc(k)}»">${esc(t)}</span>` : RAYA;
    else if (vacio(v)) html += editor ? `<span class="ph-vacio" title="El campo «${esc(k)}» está vacío en la ficha (impreso sale «----»)">${esc(t)}</span>` : RAYA;   // vacío, 0 o #N/A: raya, como en AutoCAD
    else html += esc(mayusculas ? v.toUpperCase().replace(/TGYFV/g, 'TGyFV') : v);   // «TGyFV» se escribe así también en mayúsculas
  }
  return html.replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>').replace(/\[(rojo|azul|gris)\]\(([\s\S]+?)\)/g, '<span class="c-$1">$2</span>').replace(/\n/g, '<br>');
}

/* ---------- Vista de una hoja de diseño (foto + dibujos) como imagen ---------- */
const cacheVistas = new Map();
export const olvidarVistas = () => cacheVistas.clear();
/* Ventana de la foto que se muestra en la vista: { x0, y0, bw } en px de la foto (como una ventana
   gráfica de AutoCAD). Sin ventana propia se calcula: ajustada a lo dibujado o la foto completa. */
export function ventanaAuto(v, wmm, hmm, encuadre) {
  let x0 = 0, y0 = 0, x1 = v.w || 1000, y1 = v.h || 750;
  if (encuadre === 'dibujo') {
    const pts = [];
    (v.roofs || []).forEach(r => pts.push(...r.poly)); (v.equipos || []).forEach(e => pts.push([e.x, e.y])); (v.rutas || []).forEach(r => pts.push(...r.pts));
    (v.cotas || []).forEach(c => pts.push(c.a, c.b)); (v.textos || []).forEach(t => pts.push(t.p)); (v.detalles || []).forEach(d => pts.push(d.c, d.p)); (v.figuras || []).forEach(f => pts.push(...f.pts)); (v.figPaneles || []).forEach(f => pts.push(...f.pts)); if (v.norte) pts.push([v.norte.x, v.norte.y]); pts.push(...extensionMuro(v));
    if (pts.length > 1) { x0 = Math.min(...pts.map(q => q[0])); x1 = Math.max(...pts.map(q => q[0])); y0 = Math.min(...pts.map(q => q[1])); y1 = Math.max(...pts.map(q => q[1])); const m = Math.max(x1 - x0, y1 - y0) * .1; x0 -= m; x1 += m; y0 -= m; y1 += m; }
  }
  const asp = wmm / hmm; let bw = x1 - x0, bh = y1 - y0;
  if (bw / bh > asp) { const nh = bw / asp; y0 -= (nh - bh) / 2; } else { const nw = bh * asp; x0 -= (nw - bw) / 2; bw = nw; }
  return { x0, y0, bw };
}
export async function imagenHoja(p, id, wmm, hmm, { encuadre, foto, ventana, borrador, bn, textos, letra } = {}) {
  const v = id ? vistaHoja(p, id) : p;
  if (!v.img) return null;
  const W = ventana && ventana.bw > 0 ? ventana : ventanaAuto(v, wmm, hmm, encuadre);
  const clave = [id, Math.round(wmm), Math.round(hmm), foto, W.x0.toFixed(1), W.y0.toFixed(1), W.bw.toFixed(1), borrador ? 'b' : '', bn ? 'bn' : '', textos || '', letra || ''].join('|');
  if (cacheVistas.has(clave)) return cacheVistas.get(clave);
  await Promise.all(imagenesHoja(v).map(cargarImg));
  const R = calcular(v), SI = calcStrings(v, R);
  const PX = borrador ? 700 : Math.max(800, Math.min(4200, Math.round(wmm * 16)));    // ~400 ppp
  const im = vistaNitida(v, W, wmm, hmm, PX, { R, SI, fotoAlpha: (foto ?? 100) / 100, borrador, bn, textoBlanco: textos !== 'negro', letra });
  const res = { url: im.foto, capa: im.capa, ventana: { ...W }, escala: escala(v) };
  if (!borrador) cacheVistas.set(clave, res);
  return res;
}

/* ---------- Filas de tramos ----------
   Una fila con {TRAMO}, {TRAMO Calibre}, {TRAMO Ducto} o {TRAMO Distancia} se repite por cada tramo de la configuración
   del sistema (datos.tramos, de js/fuente-datos.js). Cada copia recuerda su fila (_de) para editarla con doble clic. */
const RE_TRAMO = /{TRAMO(?: (Calibre|Ducto|Distancia))?}/g;
export function filasTabla(b, datos) {
  const filas = b.filas || [], tr = datos?.tramos || [];
  return filas.flatMap((f, i) => {
    if (!f.some(c => RE_TRAMO.test(String(c ?? '')))) { RE_TRAMO.lastIndex = 0; return [f]; }
    RE_TRAMO.lastIndex = 0;
    const out = tr.map(t => { const g = f.map(c => String(c ?? '').replace(RE_TRAMO, (m, k) => { const v = k ? t[k.toLowerCase()] : t.n.toUpperCase().replace(/TGYFV/g, 'TGyFV'); return v == null || v === '' ? RAYA : String(v).replace(/[{}]/g, ''); })); g._de = i; return g; });
    return out.length ? out : [Object.assign([...f], { _de: i })];
  });
}

/* ---------- Bloques ---------- */
/* Ajuste de una imagen (o del unilineal) dentro de su recuadro (b.rec = { z: zoom, x, y: corrimiento en fracciones del recuadro}),
   hecho con doble clic sobre la imagen: rueda = zoom, arrastrar = mover. Lo que sale del recuadro no se ve. */
export const transformImg = b => b.rec ? `transform:translate(${(b.rec.x || 0) * 100}%,${(b.rec.y || 0) * 100}%) scale(${b.rec.z || 1});transform-origin:50% 50%` : '';
async function interior(b, ctx) {
  const { p, datos, editor } = ctx;
  switch (b.tipo) {
    case 'texto': {
      const est = `font-size:${b.tam || 10}pt;text-align:${b.justificar ? 'justify' : ({ izq: 'left', centro: 'center', der: 'right' }[b.alinear] || 'left')};${b.negrita ? 'font-weight:700;' : ''}${b.cursiva ? 'font-style:italic;' : ''}`;
      return `<div class="bq-tx c-${b.color || 'negro'}" style="${est}">${rellenar(b.texto, datos, { editor, mayusculas: b.mayusculas })}</div>`;
    }
    case 'imagen': {
      if (b.src) return `<div class="bq-imgw"><img class="bq-img" src="${esc(b.src)}" alt="" draggable="false" style="object-fit:${b.ajuste === 'cubrir' ? 'cover' : 'contain'};${transformImg(b)}"></div>`;
      // dibujo predeterminado según el proyecto (js/detalles.js), mientras no se suba una imagen propia
      if (b.auto) { const R = calcular(p), d = detalleHTML(p, R, calcStrings(p, R), b); if (d) return d; }
      return editor ? `<div class="bq-vacio">Imagen${b.ayuda ? `<b>${rellenar(b.ayuda, datos, {})}</b>` : ''}<span>Doble clic para subir</span></div>` : '';
    }
    case 'vista': {
      const h = resolverHoja(p, b.hoja);
      if (!h.existe) return editor ? `<div class="bq-vacio">Vista de hoja<b>Falta la hoja «${esc(h.falta)}»</b><span>Créala en el editor o elige otra hoja</span></div>` : '';
      const [iw, ih] = adentro(b), r = await imagenHoja(p, h.id, iw, ih, { encuadre: b.encuadre, foto: b.foto, ventana: b.ventana, bn: b.bn, textos: b.textos, letra: b.letra });
      if (!r) return editor ? `<div class="bq-vacio">Vista de hoja<b>La hoja no tiene foto</b><span>Súbela en el paso de la foto de esa hoja</span></div>` : '';
      if (ctx.ventanas) ctx.ventanas[b.id] = { ...r.ventana, escala: r.escala, hojaId: h.id };
      return `<div class="bq-vis"><img class="bq-img" src="${r.url}" alt="" draggable="false">${r.capa ? `<img class="bq-capa" src="${r.capa}" alt="" draggable="false">` : ''}</div>`;
    }
    case 'tabla': {
      const filas = filasTabla(b, datos), n = Math.max(1, ...filas.map(f => f.length));
      const anchos = String(b.anchos || '').split(',').map(x => parseFloat(x)).filter(x => x > 0);
      const resto = Math.max(0, 100 - anchos.reduce((t, x) => t + x, 0)), libres = n - anchos.length;
      const col = Array.from({ length: n }, (_, i) => anchos[i] ?? (libres > 0 ? resto / libres : 0));
      // En el editor cada celda lleva su posición (data-celda) para escribir en ella con doble clic
      const celda = (t, cab, i0, j) => { const i = filas[i0]?._de ?? i0; return `<${cab ? 'th' : 'td'}${editor ? ` data-celda="${i},${j}"${filas[i0]?._de != null ? ' title="Fila que se repite por cada tramo: lo que escribas aquí vale para todas"' : ''}` : ''}>${rellenar(t, datos, { editor, mayusculas: b.mayusculas && !cab })}</${cab ? 'th' : 'td'}>`; };
      return `<table class="bq-tb${b.cuerpo === 'normal' ? ' normal' : ''}" style="font-size:${b.tam || 8}pt"><colgroup>${col.map(w => `<col style="width:${w}%">`).join('')}</colgroup>
        ${b.titulo ? `<thead><tr><th colspan="${n}" class="tb-tit c-${b.tituloColor || 'negro'}"${editor ? ' data-celda="t"' : ''}>${rellenar(b.titulo, datos, { editor })}</th></tr></thead>` : ''}
        <tbody>${filas.map((f, i) => `<tr>${Array.from({ length: n }, (_, j) => celda(f[j] ?? '', b.cabecera && i === 0, i, j)).join('')}</tr>`).join('')}</tbody></table>`;
    }
    case 'anclaje': {
      // la misma lista de anclajes que la imagen «Detalle del anclaje» (js/detalles.js)
      const sv = dibujoHTML(anclajeBloque(p, b));
      return sv || (editor ? '<div class="bq-vacio">Detalle de anclaje<b>Falta el tipo de cubierta</b><span>Elígelo en el paso Techos o elige un anclaje en este bloque</span></div>' : '');
    }
    case 'detalle': {
      const sv = b.detalle ? dibujoHTML(b.detalle) : '';
      return sv || (editor ? `<div class="bq-vacio">Detalle constructivo<b>${b.detalle && !nombreDetalle(b.detalle) ? 'El dibujo elegido ya no existe' : 'Elige el dibujo'}</b><span>Anclajes, estructuras, tableros, línea de vida y pasillo técnico</span></div>` : '');
    }
    case 'importante':
      return `<div class="bq-imp" style="font-size:${b.tam || 11}pt;text-align:${{ izq: 'left', der: 'right' }[b.alinear] || 'center'}">${rellenar(b.texto ?? 'IMPORTANTE', datos, { editor })}</div>${flechaImportante(b, editor)}`;
    case 'tablero': { const R = calcular(p); return tableroSVG(p, R, calcStrings(p, R), { cual: b.cual || '', editor }).svg; }
    case 'unilineal': { const R = calcular(p); return `<div class="bq-imgw"><div class="bq-img" style="${transformImg(b)}">${unilinealSVG(p, R, calcStrings(p, R), b.parte || undefined, b.llenar ? adentro(b) : null)}</div></div>`; }
    case 'lamina': {
      const R = calcular(p), SI = calcStrings(p, R);
      const svg = (await (b.lamina === '02' ? lamina02(p, R, SI) : lamina01(p, R, SI, b.cajas, { letra: b.letra, textos: b.textos }))).replace(/width="841mm" height="594mm"/, 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"');
      if (!editor || b.lamina === '02') return svg;
      // En el editor: los recuadros del unilineal y de la planta se arrastran y se agrandan desde su esquina
      const C = cajasL01(b.cajas), [k, ox, oy] = encajeA1(b);
      if (ctx.ventanas && p.img) ctx.ventanas[b.id + ':planta'] = { ...(C.planta.ventana || ventanaPlanta(p, C.planta.w, C.planta.h)) };
      const caja = (id, c, t) => `<div class="bq-sub" data-sub="${id}" title="${t}: arrástralo para moverlo; la esquina cambia su tamaño${id === 'planta' ? '; doble clic para encuadrar la foto' : ''}" style="left:${ox + c.x * k}mm;top:${oy + c.y * k}mm;width:${c.w * k}mm;height:${c.h * k}mm"><i class="bq-h"></i></div>`;
      return svg + caja('uni', C.uni, 'Recuadro del unilineal') + caja('planta', C.planta, 'Recuadro de la planta');
    }
    case 'cajetin': {
      const R = calcular(p), SI = calcStrings(p, R), pg = ctx.pg || {}, lams = (ctx.paginas || [pg]).filter(x => (x.bloques || []).some(y => y.tipo === 'cajetin'));
      const dos = n => String(n).padStart(2, '0'), i = Math.max(0, lams.indexOf(pg)), tot = Math.max(1, lams.length);
      const titulo = b.titulo || [pg.nombre, p.codigo, p.cliente, p.comuna].filter(Boolean).join(' – ').toUpperCase();
      const cajas = editor && !bloqueado(b) ? {} : null;      // desbloqueado: cada recuadro se arrastra y se agranda desde su esquina
      const svg = cajetinSVG(p, R, SI, { partes: b.partes, txt: b.txt, cajas, titulo, n: dos(i + 1), total: dos(tot), lista: lams.map((x, j) => [`${dos(j + 1)} DE ${dos(tot)}`, (x.nombre || '').toUpperCase()]), int: !!b.int, escala: b.escala || (p.lamina && p.lamina.escala) || 'S/E', formato: pg.tamano || 'A1' });
      if (!cajas) return svg;
      if (ctx.ventanas) ctx.ventanas[b.id + ':cajas'] = cajas;
      const kx = b.w / HOJA_A1[0], ky = b.h / HOJA_A1[1];
      return svg + Object.entries(cajas).filter(([, c]) => !c.oculta).map(([k, c]) => `<div class="bq-sub${ctx.sel === b.id && ctx.parte === k ? ' sel' : ''}" data-sub="${k}" title="${PARTES_CAJETIN[k]}: arrástralo para moverlo; la esquina cambia su tamaño; doble clic en un texto para editarlo" style="left:${c.x * kx}mm;top:${c.y * ky}mm;width:${c.w * kx}mm;height:${c.h * ky}mm"><i class="bq-h"></i></div>`).join('');
    }
    case 'simbologia': return simbologiaSVG(b.w, b.h, (+b.letraPct || 100) / 100);
    case 'notas': { const R = calcular(p); return notasSVG(p, R, calcStrings(p, R), b.w, b.h, (+b.letraPct || 100) / 100); }
    case 'cuadro': { const R = calcular(p); return cuadroSVG(p, R, calcStrings(p, R), b.cuadro); }
    case 'recuadro': return '';
  }
  return '';
}

/* Flecha del bloque «IMPORTANTE»: de su borde a la punta (b.px, b.py: mm desde la esquina del bloque; se mueve con él).
   Si la punta queda dentro del bloque no se dibuja. En el editor, la punta es un punto rojo que se arrastra. */
export function flechaImportante(b, editor) {
  if (b.px == null) return '';
  const w = b.w, h = b.h, tx = b.px, ty = b.py, sx = Math.max(0, Math.min(w, tx)), sy = Math.max(0, Math.min(h, ty)), L = Math.hypot(tx - sx, ty - sy);
  const n2 = v => Math.round(v * 100) / 100;
  let f = '';
  if (L > 1) {
    const ux = (tx - sx) / L, uy = (ty - sy) / L, cab = Math.min(3, L * .5), bx = tx - ux * cab, by = ty - uy * cab;
    f = `<line x1="${n2(sx)}" y1="${n2(sy)}" x2="${n2(bx)}" y2="${n2(by)}" stroke="#D7262E" stroke-width=".45"/><polygon points="${n2(tx)},${n2(ty)} ${n2(bx - uy * 1.2)},${n2(by + ux * 1.2)} ${n2(bx + uy * 1.2)},${n2(by - ux * 1.2)}" fill="#D7262E"/>`;
  }
  const grip = editor ? `<circle class="bq-punta" cx="${n2(tx)}" cy="${n2(ty)}" r="1.6" fill="#D7262E" fill-opacity=".35" stroke="#D7262E" stroke-width=".3"><title>Arrastra para apuntar</title></circle>` : '';
  return `<svg class="bq-flecha" viewBox="0 0 ${n2(w)} ${n2(h)}" style="position:absolute;left:0;top:0;width:${w}mm;height:${h}mm;overflow:visible;pointer-events:none">${f}${grip}</svg>`;
}

/* La hoja A1 (841 × 594) dentro del bloque: escala y corrimiento (preserveAspectRatio meet) */
export function encajeA1(b) { const k = Math.min(b.w / HOJA_A1[0], b.h / HOJA_A1[1]); return [k, (b.w - HOJA_A1[0] * k) / 2, (b.h - HOJA_A1[1] * k) / 2]; }
/* Espacio de adentro de un bloque (sin el marco ni el margen) */
const adentro = b => { const m = (+b.margen || 0) + (b.borde ? +(b.bordeGrosor ?? .3) : 0); return [Math.max(3, b.w - 2 * m), Math.max(3, b.h - 2 * m)]; };
/* Marco de un bloque: color, grosor, título (como «LÍMITES DEL PROYECTO») y margen hacia adentro */
function estiloMarco(b) {
  let e = '';
  if (b.borde) e += `;border:${+(b.bordeGrosor ?? .3)}mm ${b.bordeLinea === 'punteada' ? 'dashed' : 'solid'} ${b.bordeColor || '#111'}`;
  if (+b.margen) e += `;padding:${+b.margen}mm`;
  return e;
}
const tituloMarco = b => b.borde && b.bordeTitulo ? `<span class="bq-tit" style="font-size:${+(b.bordeTam || 2.6)}mm;color:${b.bordeColor || '#111'}">${esc(b.bordeTitulo)}</span>` : '';
export async function htmlPagina(pg, ctx) {
  const [W, H] = medida(pg);
  const bloques = [];
  for (const b of pg.bloques || []) {
    let dentro; try { dentro = await interior(b, { ...ctx, pg }); } catch (e) { console.error(e); dentro = ctx.editor ? `<div class="bq-vacio">No se pudo dibujar<b>${esc(e.message)}</b></div>` : ''; }
    bloques.push(`<div class="bq bq-${b.tipo}${b.borde ? ' con-borde' : ''}${ctx.sel === b.id ? ' sel' : ''}${ctx.editor && esFijo(b) ? ' fijo' : ''}${ctx.editor && bloqueado(b) ? ' bq-bloq' : ''}" data-b="${b.id}" style="left:${b.x}mm;top:${b.y}mm;width:${b.w}mm;height:${b.h}mm${estiloMarco(b)}">${dentro}${tituloMarco(b)}${ctx.editor && !esFijo(b) ? '<i class="bq-h" title="Arrastra para cambiar el tamaño"></i>' : ''}</div>`);
  }
  return `<div class="pg" data-pg="${pg.id}" style="width:${W}mm;height:${H}mm">${bloques.join('')}</div>`;
}

/* Estilos de la página: los mismos en pantalla y al imprimir */
export const CSS_PAGINA = `
.pg { position: relative; background: #fff; color: #111; overflow: hidden; font-family: Arial, 'Helvetica Neue', sans-serif; }
.pg .bq { position: absolute; box-sizing: border-box; }
.pg .con-borde { border: .3mm solid #111; }
.pg .bq-bloq { pointer-events: none; }
.pg .bq-tit { position: absolute; left: 1.2mm; top: .8mm; font-style: italic; line-height: 1.1; white-space: nowrap; pointer-events: none; }
.pg .bq-tx { width: 100%; height: 100%; line-height: 1.35; overflow: hidden; overflow-wrap: anywhere; }
.pg .bq-img { width: 100%; height: 100%; display: block; }
.pg .bq-svg { width: 100%; height: 100%; } .pg .bq-svg > svg { display: block; width: 100%; height: 100%; }
.pg .bq-imgw { width: 100%; height: 100%; overflow: hidden; }
.pg .bq-vis { position: relative; width: 100%; height: 100%; }
.pg .bq-capa { position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: none; }
.pg .bq-unilineal svg, .pg .bq-tablero svg, .pg .bq-anclaje svg, .pg .bq-detalle svg, .pg .bq-lamina svg, .pg .bq-cajetin svg, .pg .bq-simbologia svg, .pg .bq-notas svg, .pg .bq-cuadro svg { display: block; width: 100%; height: 100%; }
.pg .bq-tb { width: 100%; height: 100%; border-collapse: collapse; table-layout: fixed; font-family: 'Archivo Narrow', 'Arial Narrow', Arial, sans-serif; font-style: italic; }
.pg .bq-tb th, .pg .bq-tb td { border: .25mm solid #111; padding: .6mm 1.4mm; text-align: left; vertical-align: middle; font-weight: 400; overflow-wrap: anywhere; }
.pg .bq-tb th { text-align: center; font-style: normal; font-family: Arial, sans-serif; }
.pg .bq-tb .tb-tit { font-size: 1.35em; font-style: italic; font-family: 'Archivo Narrow', 'Arial Narrow', Arial, sans-serif; letter-spacing: .04em; }
.pg .bq-tb.normal { font-style: normal; font-family: Arial, sans-serif; } .pg .bq-tb.normal td { vertical-align: top; padding: 1.5mm 2mm; }
.pg .bq-tb.normal .tb-tit { font-family: Arial, sans-serif; font-style: normal; font-weight: 700; font-size: 1.05em; letter-spacing: 0; }
.pg .bq-imp { width: 100%; height: 100%; color: #D7262E; font-weight: 700; line-height: 1.25; overflow: hidden; overflow-wrap: anywhere; }
.pg .bq-imp .c-rojo { color: #D7262E; } .pg .bq-punta { pointer-events: all; cursor: move; }
.pg .c-rojo { color: #D7262E; } .pg .c-azul { color: #082537; } .pg .c-gris { color: #5b6770; }
`;
