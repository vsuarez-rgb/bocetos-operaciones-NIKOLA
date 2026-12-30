/* ==========================================================================
   Puente entre el Muro de equipos y el resto de la app.
   · Normas: hojaNormas() entrega la hoja como la espera revisarNormas(), con los
     equipos y la canalización del muro en `equipos` y `rutas` (1 px = 1 cm).
   · Informe, láminas y miniaturas: pintarMuro() dibuja el muro sin el editor.
   · Hojas de antes: pasarAMuro() convierte sus equipos y líneas, solo si se pide.
   Los metros del muro no entran en la caída de tensión: aquí no se suman a nada.
   ========================================================================== */
import { uid } from '../util.js';
import { EQUIPOS, INVERSORES, modeloPorId } from '../catalogo.js';
import { escala, inversorDe, medidaEquipo, largoM } from '../geom.js';
import { crearMuro, MURO_NUEVO, proyMuro, pisoDe } from './motor.js';
import { asegurarMuro, holgura } from './hoja.js';
import { insertarConjunto } from '../conjuntos.js';
import { datosPlaca, lienzoPlaca } from './placa.js';

/* Tipos del muro → tipos de EQUIPOS y CANAL. Batería y comunicación no existen en CANAL: solo se ven en el muro */
const A_EQUIPO = { inv: 'inv', bat: 'bat', sg: 'sg', tab: 'tg', tfv: 'tfv', tev: 'tev', ev: 'ev', med: 'med', dcdc: 'dcdc', sm: 'sm', bc: 'bc', caja: 'cdj', bpc: 'bpc', gen: 'otro' };
/* Color de un equipo del muro en los planos */
export const colorEq = i => EQUIPOS[i.c === 'cp' ? 'cp' : A_EQUIPO[i.k]]?.c || '#FFFFFF';
const A_CANAL = { dc: 'cc', ac: 'ca', int: 'ca' };
const TOL = 5;        // mm: los emplazamientos dejan los equipos justo a 2,00 m del piso
const AL_PISO = 2;    // cm: una canalización que termina a menos de esto del piso va a suelo

/* Motor sin pantalla: trabaja con la hoja que se le ponga en H */
let H = null, FOTO = () => undefined;
const visor = { d: 1, pintar() {}, k: 0, leyenda: true };
const M = crearMuro({ proyecto: () => H, herramienta: () => ({ t: 'sel' }), invSel: () => [], aviso() {}, tiene: () => false, COND: { tri: { de: () => undefined } }, visor, colorEq, placa: (t, px) => lienzoPlaca(datosPlaca(H), t, px),
  img: id => id === H.muro.foto ? FOTO(H.img) : FOTO(H.fotosEq?.[id]?.img) });
const con = (p, fn) => { H = p; try { return fn(); } finally { H = null; } };

export const tieneMuro = p => !!p.muro?.items.length;
const hojas = P => [P, ...(P.hojas || [])];
/* Tipos de equipo y de canalización que hay en el muro de una hoja */
export const equiposMuro = h => tieneMuro(h) ? h.muro.items.map(i => A_EQUIPO[i.k]).filter(Boolean) : [];
export const canalesMuro = h => tieneMuro(h) ? h.muro.cond.map(c => A_CANAL[c.ty]).filter(Boolean) : [];
/* ¿Hay un equipo de ese tipo en el muro de alguna hoja del proyecto? */
export const hayEnMuro = (P, k) => hojas(P).some(h => equiposMuro(h).includes(k));

/* ---------- Normas ---------- */
/* Holgura que pide el fabricante (mm). Si el inversor del muro es otro que el del proyecto, la de su catálogo */
function libreDe(p, i) {
  const v = inversorDe(p); if (i.modelo) return INVERSORES.find(x => x.id === i.modelo)?.libre || null;
  if (i.elegido || M.tipoDe({ anchoCm: v.ancho / 10 }) === i.c) return v.libre || null;
  const cl = M.CAT[i.c]?.cl; return cl ? { lados: cl[0] * 10, arriba: cl[2] * 10, abajo: cl[3] * 10 } : null;
}
export function hojaNormas(p) {
  if (!tieneMuro(p) || !p.muro.cal) return p;
  const m = p.muro, piso = pisoDe(m), h = proyMuro(m), v = {
    equipos: m.items.filter(i => A_EQUIPO[i.k]).map(i => ({ id: 'm' + i.id, k: A_EQUIPO[i.k], x: i.x + i.w / 2, y: i.y + i.h / 2, mw: i.w * 10, mh: i.h * 10, modo: 'real', rotulo: i.n, ...(i.ubic ? { ubic: i.ubic } : {}), ...(i.k === 'inv' ? { libre: libreDe(p, i) } : {}) })),
    rutas: [...con(p, M.rutas).filter(r => A_CANAL[r.c.ty]).map(r => ({ id: 'm' + r.c.id, k: A_CANAL[r.c.ty], pts: r.pts, aSuelo: piso !== null && Math.max(...r.pts.map(q => q[1])) >= piso - AL_PISO })),
      ...con(p, M.colas).map(r => ({ id: 'm' + r.c.id, k: 'cab', pts: r.pts })),
      ...(h ? (p.rutas || []).map(r => ({ ...r, pts: r.pts.map(q => h.aMuro(...q)) })) : [])],
    ref: { a: [0, 0], b: [100, 0], mm: 1000 }, suelo: piso, tolNorma: TOL
  };
  return Object.create(p, Object.fromEntries(Object.entries(v).map(([k, value]) => [k, { value, enumerable: true }])));
}
/* Puntos (px de la foto) del equipo o la canalización de un aviso, para marcarlo en el dibujo */
export function puntosMuro(p, id) {
  const h = tieneMuro(p) && proyMuro(p.muro); if (!h) return [];
  const a = q => h.aFoto(...q), i = p.muro.items.find(x => 'm' + x.id === id);
  if (i) return [[i.x, i.y], [i.x + i.w, i.y], [i.x + i.w, i.y + i.h], [i.x, i.y + i.h]].map(a);
  return (con(p, () => [...M.rutas(), ...M.colas()]).find(r => 'm' + r.c.id === id)?.pts || []).map(a);
}
/* Tubos del muro en px de la foto, para medir la canalización (medidas.js) */
export const tubosMuro = p => { if (!tieneMuro(p) || !p.muro.cal) return []; asegurarMuro(p); return con(p, M.rutas).map(r => ({ id: 'm' + r.c.id, pts: puntosMuro(p, 'm' + r.c.id), tipo: r.c.mat || 'emt', dia: +r.c.dia })); };
/* Todo lo que ocupa el muro en la foto, para encuadrar la vista del informe o la lámina */
export function extensionMuro(p) {
  if (!tieneMuro(p) || !p.muro.cal) return [];
  asegurarMuro(p); return [...p.muro.items.filter(i => i.k !== 'zona').flatMap(i => puntosMuro(p, 'm' + i.id)), ...con(p, M.rutas).flatMap(r => puntosMuro(p, 'm' + r.c.id))];
}

/* ---------- Informe, láminas y miniaturas ---------- */
/* Imágenes que hay que tener cargadas antes de dibujar la hoja */
export const imagenesHoja = p => [p.img, ...(tieneMuro(p) ? Object.values(p.fotosEq || {}).map(f => f.img) : [])].filter(Boolean);
/* V = { k, ox, oy } como en dibujar(); foto(src) = imagen ya cargada; mmPx = mm de papel por píxel (textos legibles al imprimir) */
export function pintarMuro(g, p, V, foto, { mmPx, leyenda = true, plot = false } = {}) {
  if (!tieneMuro(p) || !foto(p.img)) return;
  asegurarMuro(p); if (!p.muro.cal) return;
  FOTO = src => src ? foto(src) || undefined : undefined; visor.k = mmPx ? Math.min(2.2 / mmPx, g.canvas.width * .022) / 12 : 0;   // letra de 2,2 mm, menos en recuadros chicos
  visor.leyenda = leyenda; visor.plot = plot;
  g.save(); g.transform(V.k, 0, 0, V.k, -V.ox, -V.oy);
  try { con(p, () => M.dibujar(g, null, false)); } finally { g.restore(); }
}

/* Frente de cada equipo del muro en px de la foto, [{ i, q: 4 esquinas }]: render.js pone ahí nombres y medidas */
export function frentesMuro(p, foto) {
  if (!tieneMuro(p) || !foto(p.img)) return [];
  asegurarMuro(p); if (!p.muro.cal) return [];
  FOTO = src => src ? foto(src) || undefined : undefined; return con(p, M.frentes);
}

/* ---------- Pasar una hoja de antes al muro ---------- */
const DE_CANAL = { cc: 'dc', ca: 'ac' };
/* Lo que cambia al convertir, para avisar antes: líneas que pasan y cuántas suman hoy a las tablas y a la caída de tensión */
export const resumenPaso = p => { const L = (p.rutas || []).filter(r => DE_CANAL[r.k]); return { equipos: p.equipos.length, lineas: L.length, conTramo: L.filter(r => r.tramo).length, quedan: p.rutas.length - L.length }; };
function itemDe(p, e, s) {
  const real = { ...e, modo: 'real' }, md = medidaEquipo(p, real), D = e.modelo && (modeloPorId(e.modelo) || e.modeloDatos), Q = EQUIPOS[e.k] || {}, inv = inversorDe(p);
  const gira = Math.abs(Math.sin((e.ang || 0) * Math.PI / 180)) > .7, w = (gira ? md.h : md.w) / 10, h = (gira ? md.w : md.h) / 10;
  const c = { inv: M.tipoDe({ anchoCm: inv.ancho / 10 }) || 'map0', bat: /S1/.test(D?.modelo || '') || Math.abs(w - 59) < 1 ? 's1' : 's0', sg: w > 42 ? 'sgt' : 'sgs', tg: 'tg', tfv: 'tfv', tev: 'tev', ev: 'ev', med: 'med', bpc: 'bpc', cdj: 'cdc', cp: 'cp', dcdc: 'dcdc', sm: 'sm', bc: 'bc', libre: 'lib' }[e.k] || 'gen', T = M.CAT[c];
  const i = { id: p.muro.id++, c, k: T.k, n: e.rotulo || e.txt || (e.k === 'inv' ? 'Inversor ' + inv.modelo : ['bat', 'sg'].includes(e.k) ? T.n : Q.n || T.n), x: e.x * s / 10 - w / 2, y: e.y * s / 10 - h / 2, w, h,
    d: (e.k === 'inv' ? inv.prof : D?.prof) / 10 || T.d, cl: [...((e.k === 'inv' && holgura(inv.libre)) || T.cl || [0, 0, 0, 0])] };
  if (e.k === 'inv') i.elegido = true;
  if (e.k === 'bat') i.mod = Math.max(1, Math.min(3, e.mods || 3));
  if (e.ubic) i.ubic = e.ubic;
  if (T.k === 'lib') { i.txt = e.txt || ''; if (e.color) i.col = e.color; }
  if (['caja', 'lib'].includes(T.k) || e.etq?.oculta) i.etq = { oculta: true };
  if (['caja', 'lib'].includes(T.k)) i.verMed = false; else if (e.verMed != null) i.verMed = e.verMed;
  return i;
}
/* Pone en el muro un conjunto guardado por el usuario, centrado en el punto q de la foto. false si no trae equipos */
export function sumarConjunto(p, cj, q) {
  const m = p.muro, h = m?.cal && proyMuro(m); if (!h || !cj.equipos.length) return false;
  const v = { ref: { a: [0, 0], b: [100, 0], mm: 1000 }, equipos: [], rutas: [], vistaEquipos: 'elevacion' }, t = Object.create(p, Object.fromEntries(Object.entries(v).map(([k, value]) => [k, { value }])));   // hoja de paso: 1 px = 1 cm
  insertarConjunto(t, cj, [0, 0]);
  const I = t.equipos.map(e => itemDe(t, e, 10)), c = h.aMuro(...q), medio = (a, b) => (Math.min(...a) + Math.max(...b)) / 2;
  const dx = c[0] - medio(I.map(i => i.x), I.map(i => i.x + i.w)), dy = c[1] - medio(I.map(i => i.y), I.map(i => i.y + i.h)), corre = L => L.map(([x, y]) => [x + dx, y + dy]);
  I.forEach(i => { i.x += dx; i.y += dy; }); m.items.push(...I); con(p, M.encajarTodo);
  con(p, () => t.rutas.filter(r => DE_CANAL[r.k] && r.pts.length > 1).forEach(r => M.tender(DE_CANAL[r.k], corre(r.pts), r.dia ? { dia: r.dia } : {})));
  p.rutas.push(...t.rutas.filter(r => !DE_CANAL[r.k]).map(r => ({ ...r, pts: corre(r.pts).map(z => h.aFoto(...z)) })));
  return true;
}
/* Convierte la hoja. Necesita la escala de una línea. Las líneas CC y CA quedan unidas a los equipos que tocan; las
   subterráneas, la tierra y las líneas libres siguen como están. Devuelve cuántas cambiaron de recorrido, o null si no se pudo. */
export function pasarAMuro(p) {
  const s = escala(p); if (!s || !p.w || tieneMuro(p)) return null;
  p.muro = { ...MURO_NUEVO(), foto: uid('f'), modoEsc: 'linea', ...(p.suelo != null ? { piso: [p.w / 2, p.suelo] } : {}) }; delete p.suelo;
  p.muro.items = p.equipos.map(e => itemDe(p, e, s)); asegurarMuro(p);
  let cambiadas = 0; const largo = L => L.reduce((t, q, j) => j ? t + Math.hypot(q[0] - L[j - 1][0], q[1] - L[j - 1][1]) : 0, 0);
  con(p, () => p.rutas.filter(r => DE_CANAL[r.k] && r.pts.length > 1).forEach(r => { const t = M.tender(DE_CANAL[r.k], r.pts.map(q => q.map(v => v * s / 10)), r.dia ? { dia: r.dia } : {}), L = largoM(p, r.pts) * 100; if (Math.abs(largo(t.pts) - L) > Math.max(10, L * .1)) cambiadas++; }));
  p.equipos = []; p.rutas = p.rutas.filter(r => !DE_CANAL[r.k]); return cambiadas;
}
