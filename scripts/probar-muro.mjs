// Pruebas de js/muro/motor.js: emplazamientos, medidas y perspectiva del muro (node scripts/probar-muro.mjs)
import { crearMuro, MURO_NUEVO, pisoDe, proyMuro } from '../js/muro/motor.js';
import { hojaNormas, hayEnMuro, puntosMuro, extensionMuro, frentesMuro, pasarAMuro, resumenPaso, sumarConjunto } from '../js/muro/puente.js';
import { conjuntosPara, CONJUNTOS_INCLUIDOS, conjuntoDeHoja } from '../js/conjuntos.js';
import { asegurarMuro, cambiarEscala, cambiarMuros } from '../js/muro/hoja.js';
import { revisarNormas, contextoProyecto, NORMAS_BASE } from '../js/normas.js';
import { INVERSORES } from '../js/catalogo.js';
import { largoTramo } from '../js/geom.js';
import { tocan } from '../js/uniones.js';
import { datosPlaca } from '../js/muro/placa.js';

let fallas = 0;
const casi = (a, b, t = 0.051) => Math.abs(a - b) <= t;   // la tabla del plan va con un decimal
const ok = (cond, nombre, extra = '') => { if (!cond) { fallas++; console.log('✗', nombre, extra); } else console.log('✓', nombre); };
const mide = (valor, esperado, nombre) => ok(casi(valor, esperado), `${nombre}: ${esperado} cm`, `→ dio ${valor}`);

// Lienzo mínimo: el motor solo lo usa aquí para medir el color del muro
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.ceil(w) * Math.ceil(h) * 4) }) }) }) };

const CW = 400, CH = 230;
const RECTO = [[100, 100], [900, 100], [900, 560], [100, 560]];
const P = {}, foto = { width: 1000, height: 700 };
let marcas = {}, inversores = [];
const M = crearMuro({
  proyecto: () => P, herramienta: () => ({ t: 'sel' }), img: id => (id === 'f' ? foto : undefined),
  invSel: () => inversores, aviso() {}, visor: { d: 1, pintar() {} },
  COND: { tri: { de: () => undefined } }, tiene: k => !!marcas[k],
});
const muro = quad => { M.limpiar(); P.muro = { ...MURO_NUEVO(), foto: 'f', cal: true, cw: CW, ch: CH, quad: quad.map(q => [...q]) }; return P.muro; };
const poner = n => { muro(RECTO); M.usar(n); return P.muro.items; };

const de = (I, k, n = 0) => I.filter(i => i.k === k)[n];
const lado = (a, b) => b.x - a.x - a.w;        // de borde a borde, hacia el lado
const abajo = (a, b) => b.y - a.y - a.h;       // de borde a borde, hacia abajo
const alPiso = i => CH - i.y - i.h;

// ---------- Catálogo ----------
const alto = (c, mod) => { const m = muro(RECTO); M.agregar(c, { x: 500, y: 330 }); const i = m.items[0]; M.modulos(i.id, mod); return i.h; };
[[1, 51], [2, 87], [3, 123]].forEach(([n, h]) => mide(alto('s1', n), h, `batería S1, ${n} módulo(s)`));
[[1, 60], [2, 96], [3, 132]].forEach(([n, h]) => mide(alto('s0', n), h, `batería S0, ${n} módulo(s)`));
const medidas = (c, w, h, d) => { const t = M.CAT[c]; ok(t.w === w && t.h === h && t.d === d, `${t.n}: ${w} × ${h} × ${d} cm`, `→ dio ${t.w} × ${t.h} × ${t.d}`); };
medidas('lc0', 42.5, 37.7, 15);
medidas('map0', 49, 46, 13);
medidas('sgs', 35.5, 48.5, 15);
medidas('sgt', 49, 60, 17);
medidas('tg', 40, 50, 20);
medidas('tfv', 20, 11.5, 9);
medidas('tfv8', 25.5, 19.8, 10);
medidas('bpc', 130, 15, 8);
medidas('cdc', 15, 15, 8);
ok(['lc0', 'map0'].every(c => M.CAT[c].cl.join() === '35,35,30,40'), 'holguras del inversor: 35 a los lados, 30 arriba, 40 abajo');

// ---------- Los 9 emplazamientos (tabla de docs/PLAN-MURO-EQUIPOS.md) ----------
const TABLA = [
  ['1 × LC0, tablero FV', 167, I => {
    mide(lado(de(I, 'inv'), de(I, 'tfv')), 35.1, '  inversor–TFV');
    mide(alPiso(de(I, 'inv')), 162.3, '  inversor al piso');
  }],
  ['2 × LC0, en línea', 300, I => {
    mide(lado(de(I, 'inv'), de(I, 'tfv')), 35.0, '  inversor–TFV');
    mide(lado(de(I, 'tfv'), de(I, 'inv', 1)), 35.1, '  TFV–2.º inversor');
  }],
  ['2 × LC0, triangular', 175, I => mide(alPiso(de(I, 'inv', 1)), 74.6, '  2.º inversor al piso')],
  ['LC0, batería, Smart Guard', 260, I => {
    mide(lado(de(I, 'inv'), de(I, 'tab')), 35.0, '  inversor–TG');
    mide(lado(de(I, 'tab'), de(I, 'sg')), 36.9, '  TG–SG');
    mide(abajo(de(I, 'inv'), de(I, 'bat')), 75.3, '  inversor–batería');
  }],
  ['2 × LC0, batería, Smart Guard', 335, I => {
    mide(lado(de(I, 'inv'), de(I, 'inv', 1)), 34.9, '  entre inversores');
    mide(lado(de(I, 'inv', 1), de(I, 'tab')), 35.0, '  inversor–TG');
    mide(lado(de(I, 'tab'), de(I, 'sg')), 35.0, '  TG–SG');
  }],
  ['MAP0, batería, Smart Guard', 293, I => {
    mide(lado(de(I, 'inv'), de(I, 'tab')), 34.9, '  inversor–TG');
    mide(lado(de(I, 'tab'), de(I, 'sg')), 50.0, '  TG–SG');
    mide(abajo(de(I, 'inv'), de(I, 'bat')), 67.0, '  inversor–batería');
  }],
  ['2 × MAP0, batería, Smart Guard', 377, I => {
    mide(lado(de(I, 'inv'), de(I, 'inv', 1)), 35.0, '  entre inversores');
    mide(lado(de(I, 'inv', 1), de(I, 'tab')), 35.0, '  inversor–TG');
    mide(lado(de(I, 'tab'), de(I, 'sg')), 49.9, '  TG–SG');
  }],
  ['Esquina, muro del inversor', 112.5, I => mide(abajo(de(I, 'inv'), de(I, 'bat')), 75.3, '  inversor–batería')],
  ['Esquina, muro del tablero', 147, I => mide(lado(de(I, 'tab'), de(I, 'sg')), 36.9, '  TG–SG')],
];
const E = M.emplazamientos().sort((a, b) => a.i - b.i);
ok(E.length === TABLA.length, 'hay 9 emplazamientos', `→ hay ${E.length}`);
TABLA.forEach(([nombre, ancho, revisa], n) => {
  ok(E[n]?.n === nombre && E[n].w === ancho, `${nombre}: ancho ${ancho} cm`, `→ dio ${E[n]?.n}, ${E[n]?.w}`);
  const I = poner(n);
  revisa(I);
  const bat = de(I, 'bat');
  if (bat) ok(casi(alPiso(bat), 0, 1e-9), '  la batería se apoya en el piso', `→ queda a ${alPiso(bat)}`);
  const cf = M.conflictos(P.muro);
  ok(!cf.length, '  sin conflictos de holgura', cf.map(M.textoConflicto).join(' · '));
  ok(M.cubicacion().every(q => q.l > 0 && Number.isFinite(q.l)), '  la canalización se puede medir');
});

// Con 3 módulos la batería no respeta los 40 cm bajo el inversor: el motor tiene que avisar
[[3, 39.3], [5, 31]].forEach(([n, libre]) => {
  const I = poner(n), bat = de(I, 'bat');
  M.modulos(bat.id, 3);
  mide(abajo(de(I, 'inv'), bat), libre, `${TABLA[n][0]}, S1 de 3 módulos: bajo el inversor quedan`);
  ok(casi(alPiso(bat), 0, 1e-9) && M.conflictos(P.muro).length === 1, '  sigue en el piso y avisa que invade la holgura');
});

// Emplazamientos que se ofrecen según las condiciones del proyecto
const ofrece = (m, inv = []) => { marcas = m; inversores = inv; const r = M.emplazamientos().filter(e => e.va).map(e => e.n).join(' | '); marcas = {}; inversores = []; return r; };
const LC0 = { modelo: 'Huawei SUN2000-10K-LC0', anchoCm: 42.5, altoCm: 37.7 };
let r = ofrece({ bat: true }, [LC0]);
ok(r === '10K-LC0, batería, Smart Guard', 'un LC0 con batería ofrece su emplazamiento', `→ ${r}`);
r = ofrece({}, [LC0, LC0]);
ok(r === '2 × 10K-LC0, en línea | 2 × 10K-LC0, triangular', 'dos LC0 sin batería ofrecen los dos emplazamientos', `→ ${r}`);

// ---------- Emplazamientos con el inversor del proyecto ----------
inversores = [LC0]; ok(new Set(M.emplazamientos().map(e => e.n)).size === 9, 'los 9 emplazamientos tienen nombres distintos'); inversores = [];
const deCat = re => { const v = INVERSORES.find(q => re.test(q.modelo)), L = v.libre; return { modelo: 'Huawei ' + v.modelo, anchoCm: v.ancho / 10, altoCm: v.alto / 10, profCm: v.prof / 10, cl: L ? [L.lados / 10, L.lados / 10, L.arriba / 10, L.abajo / 10] : null }; };
const L1 = deCat(/5KTL-L1/), M1 = deCat(/10KTL-M1/), MB0 = deCat(/15K-MB0/), M3 = deCat(/30KTL-M3/), MAP = deCat(/10K-MAP0/);
r = ofrece({}, [L1]); ok(r === '1 × 5KTL-L1, tablero FV', 'un 5KTL-L1 ofrece su emplazamiento, con su nombre', r);
r = ofrece({ bat: true }, [L1]); ok(r === '5KTL-L1, batería, Smart Guard', 'un 5KTL-L1 con batería, también', r);
r = ofrece({ bat: true, tri: true }, [M1]); ok(r === '10KTL-M1, batería, Smart Guard' && M.CAT.sgt, 'un M1 trifásico con batería usa el plano trifásico', r);
[['5KTL-L1', L1], ['10KTL-M1', M1], ['15K-MB0', MB0], ['30KTL-M3', M3]].forEach(([nom, v]) => TABLA.forEach(([, , ], n) => {
  if (n === 8) return; const G = poner(n).map(i => ({ ...i })); inversores = [v, v]; const I = poner(n), N = I.filter(i => i.k === 'inv'), g = [G, I].map(Q => { const a = de(Q, 'inv', Q.filter(i => i.k === 'inv').length - 1), b = de(Q, 'tab') || de(Q, 'tfv', n === 1 ? 1 : 0); return b ? lado(a, b) : 0; });
  const t = nom + ' en ' + TABLA[n][0], bat = de(I, 'bat'), corta = nom === '30KTL-M3' && bat;   // a un M3 le faltan cm para sus 60 bajo el inversor: tiene que avisar
  ok(N.every(i => i.w === v.anchoCm && i.h === v.altoCm && i.d === v.profCm && i.n.endsWith(nom)), t + ': medidas y nombre');
  ok(casi(g[0], g[1], 1e-6), '  misma distancia al tablero que en el plano', '→ ' + g);
  ok(N.every(i => { const K = I.filter(k => k.par === i.id), a = K.find(k => k.c === 'cac'); return K.every(k => k.y > i.y + i.h + 10 && k.y < i.y + i.h + 15) && casi(K[0].x, i.x, 1e-6) && (!a || casi(a.x + 15, i.x + i.w, 1e-6)); }), '  las cajas siguen bajo el inversor');
  ok(!bat || casi(alPiso(bat), 0, 1e-9) && casi(bat.x + bat.w / 2, N[0].x + N[0].w / 2, .1), '  batería en el piso y centrada');
  const cf = M.conflictos(P.muro); ok(corta ? cf.length === 1 : !cf.length, corta ? '  avisa el espacio libre' : '  sin conflictos de holgura', cf.map(M.textoConflicto).join(' · '));
  ok(M.cubicacion().every(q => q.l > 0 && Number.isFinite(q.l)), '  la canalización se puede medir'); inversores = [];
}));
{
  inversores = [LC0]; poner(3); const id = de(P.muro.items, 'sg').id, tubo = P.muro.cond.length; ok(de(P.muro.items, 'inv').w === 42.5, 'LC0: queda como en el plano');
  inversores = [L1]; M.actualizar(); let I = P.muro.items; ok(de(I, 'inv').w === 36.5 && casi(lado(de(I, 'inv'), de(I, 'tab')), 35) && de(I, 'sg').id === id && P.muro.cond.length === tubo, 'al cambiar el inversor del proyecto, el emplazamiento se rehace solo y conserva los ids');
  inversores = [MAP]; marcas = { tri: true }; M.actualizar(); I = P.muro.items; ok(de(I, 'inv').w === 49 && de(I, 'sg').c === 'sgt' && casi(lado(de(I, 'tab'), de(I, 'sg')), 50), 'de monofásico a trifásico cambia también el SmartGuard', de(I, 'sg').c);
  const t = de(I, 'tab'); t.x += 7; const x = t.x, sg = de(I, 'sg').x; inversores = [M1]; M.actualizar(); I = P.muro.items; const i = de(I, 'inv');
  ok(de(I, 'tab').x === x && de(I, 'sg').x === sg && i.w === 52.5 && casi(I.find(k => k.c === 'cac').x + 15, i.x + i.w, 1e-6), 'si ya se movió algo, solo cambia el inversor y sus cajas'); inversores = []; marcas = {};
}
// ---------- Escala con una línea: el rectángulo es la foto completa y su borde de abajo no es el piso ----------
{
  const m = muro([[0, 0], [1000, 0], [1000, 700], [0, 700]]); Object.assign(m, { modoEsc: 'linea', cw: 400, ch: 280 }); M.usar(3);
  const y = de(m.items, 'inv').y + 70;
  ok(casi(y, 140, 1e-6), 'una línea: el emplazamiento va al centro de la foto, no apoyado en su borde', `→ ${y}`);
  mide(lado(de(m.items, 'inv'), de(m.items, 'tab')), 35.0, 'una línea: inversor–TG');
}
// ---------- Inversor elegido: usa la holgura de su ficha si la tiene ----------
{
  const m = muro(RECTO); inversores = [{ modelo: 'Huawei SUN2000-30KTL-M3', anchoCm: 64, altoCm: 53, cl: [30, 30, 50, 60] }];
  M.agregar('elegido', { x: 500, y: 330 }); ok(m.items[0].cl.join() === '30,30,50,60' && m.items[0].w === 64, 'un M3 usa las holguras de su ficha (30 / 50 / 60)', `→ ${m.items[0].cl}`);
  inversores = [LC0]; M.agregar('elegido', { x: 500, y: 330 }); ok(m.items[1].cl.join() === '35,35,30,40', 'un LC0 conserva las del HTML', `→ ${m.items[1].cl}`); inversores = [];
}

// ---------- Perspectiva: cada esquina de la foto cae en su esquina del muro ----------
const TORCIDO = [[120, 90], [880, 160], [860, 600], [140, 660]];
const m = muro(TORCIDO);
[[0, 0], [CW, 0], [CW, CH], [0, CH]].forEach(([x, y], j) => {
  M.agregar('gen', { x: TORCIDO[j][0], y: TORCIDO[j][1] });
  const i = m.items[j];
  ok(casi(i.x + i.w / 2, x, 1e-6) && casi(i.y + i.h / 2, y, 1e-6), `perspectiva: esquina ${j + 1} en (${x}, ${y})`, `→ (${i.x + i.w / 2}, ${i.y + i.h / 2})`);
});
ok(M.convex(TORCIDO) && !M.convex([TORCIDO[0], TORCIDO[2], TORCIDO[1], TORCIDO[3]]), 'detecta esquinas cruzadas');

// ==================== Etapa 3: piso, normas, equipos nuevos y paso de hojas de antes ====================
medidas('ev', 18, 33.5, 14.5); medidas('tev', 30, 30, 15); medidas('med', 30, 40, 20);
const idInv = re => INVERSORES.find(v => re.test(v.modelo)).id;
const hoja = (o = {}) => ({ img: 'x', w: 1000, h: 700, ref: null, roofs: [], zonas: [], strings: [], equipos: [], rutas: [], cotas: [], textos: [], hojas: [], tipoHojaPrincipal: 'equipos', inversor: idInv(/LC0/), ...o });
const avisos = p => revisarNormas(p, NORMAS_BASE, contextoProyecto(p));
const textos = L => L.map(a => a.texto).join(' · ');

// ---------- Nivel de piso ----------
{
  const m = muro(TORCIDO); ok(pisoDe(m) === null, 'sin marcar no hay nivel de piso');
  m.piso = 'base'; ok(pisoDe(m) === CH, 'piso en el borde de abajo del rectángulo');
  m.piso = [140, 660]; mide(pisoDe(m), CH, 'piso marcado en la foto, en perspectiva'); m.piso = [120, 90]; mide(pisoDe(m), 0, 'piso marcado en la esquina de arriba');
  const l = muro([[0, 0], [1000, 0], [1000, 700], [0, 700]]); Object.assign(l, { modoEsc: 'linea', cw: 400, ch: 280, piso: [500, 650] }); M.usar(3);
  mide(pisoDe(l) - de(l.items, 'bat').y - de(l.items, 'bat').h, 0, 'una línea: el emplazamiento se apoya en el piso marcado');
  const h = hoja({ muro: { ...muro(TORCIDO), piso: 'base' } }); cambiarEscala(h, 'linea');
  ok(Array.isArray(h.muro.piso) && casi(h.muro.piso[1], 630, 6), 'al cambiar de escala el piso sigue en el mismo lugar de la foto', JSON.stringify(h.muro.piso));
  const v = hoja({ suelo: 500 }); asegurarMuro(v); ok(v.suelo === undefined && v.muro.piso[1] === 500, 'un piso marcado antes pasa al muro');
}
// ---------- Normas en los 9 emplazamientos ----------
TABLA.forEach(([nombre], n) => {
  poner(n); P.muro.piso = 'base'; const p = hoja({ muro: P.muro, inversor: idInv(/MAP0/.test(nombre) ? /MAP0/ : /LC0/) }), L = avisos(p);
  ok(!L.length, `normas, ${nombre}: cumple`, textos(L));
});
{
  poner(3); const p = hoja({ muro: P.muro }), inv = de(P.muro.items, 'inv'), bat = de(P.muro.items, 'bat');
  ok(contextoProyecto(p).equipos.has('bat') && contextoProyecto(p).canales.has('cc') && contextoProyecto(p).canales.has('ca'), 'el proyecto sabe qué hay en el muro (batería, CC, CA)');
  ok(hayEnMuro({ ...hoja(), hojas: [{ id: 'h', muro: P.muro }] }, 'inv') && !hayEnMuro(hoja(), 'inv'), 'encuentra el inversor en el muro de otra hoja');
  inv.y -= 1; ok(!avisos(p).length, 'sin piso no se revisan alturas'); P.muro.piso = 'base';
  let L = avisos(p); ok(L.length === 1 && L[0].norma.id === 'n-inv-alt' && /2,01 m/.test(L[0].texto) && L[0].id === 'm' + inv.id, 'inversor 1 cm más arriba: avisa que pasa de 2,00 m', textos(L));
  const Q = puntosMuro(p, L[0].id); ok(Q.length === 4 && casi(Q[0][0], 100 + inv.x * 2, 1e-6) && casi(Q[0][1], 100 + inv.y * 2, 1e-6), 'el aviso se marca sobre el equipo en la foto');
  p.normasOk = { [L[0].key]: true }; ok(avisos(p)[0].revisada, 'el aviso se puede marcar como revisado'); inv.y += 1.4; ok(!avisos(p).length, 'con menos de 0,5 cm no avisa');
  inv.y -= .4; const b = bat.y + bat.h; bat.h = 123; bat.y = b - 123; L = avisos(p); ok(L.length === 1 && L[0].norma.id === 'n-inv-libre', 'batería de 3 módulos: avisa el espacio libre', textos(L));
  bat.h = 87; bat.y = b - 87; const e = extensionMuro(p); ok(e.length > 20 && e.every(q => q.every(Number.isFinite)), 'el muro da su extensión para encuadrar el informe');
  const c = P.muro.cond.find(x => x.b.y === CH); c.b.y = CH - 10; L = avisos(p); ok(L.some(a => a.norma.id === 'n-canal' && a.id === 'm' + c.id), 'tubo que termina a 10 cm del piso: avisa los 15 cm', textos(L)); c.b.y = CH;
  M.agregar('tg', { x: 860, y: 480 }); const t = P.muro.items.at(-1); t.ubic = 'intemperie'; t.y = CH - 48 - t.h; L = avisos(p); ok(L.some(a => a.norma.id === 'n-tab-int' && a.id === 'm' + t.id), 'tablero a la intemperie a 48 cm: avisa', textos(L));
}
{
  const p = hoja({ muro: muro(RECTO) }); P.muro.piso = 'base'; M.agregar('ev', { x: 500, y: 330 }); const e = P.muro.items[0]; e.y = CH - 115 - e.h / 2; ok(!avisos(p).length, 'cargador EV con el centro a 1,15 m: cumple', textos(avisos(p)));
  e.y -= 30; ok(avisos(p)[0]?.norma.id === 'n-ev-con', 'cargador EV con el centro a 1,45 m: avisa'); ok(hojaNormas(hoja({ equipos: [{}] })).muro === undefined, 'una hoja sin muro pasa igual que antes');
}
// ---------- Hoja de antes → muro (1 px = 5 mm) ----------
{
  const p = hoja({ ref: { a: [0, 0], b: [200, 0], mm: 1000 }, suelo: 600, equipos: [{ id: 'a', k: 'inv', x: 300, y: 240, ang: 0 }, { id: 'b', k: 'tg', x: 500, y: 250, ang: 0, ubic: 'intemperie', rotulo: 'TGyFV' }, { id: 'c', k: 'bat', x: 300, y: 500, mods: 2 }],
    rutas: [{ id: 'r', k: 'ca', tramo: 'inv-tg', pts: [[342, 240], [460, 240]] }, { id: 's', k: 'cc', pts: [[280, 0], [280, 202]] }, { id: 't', k: 'sub', pts: [[500, 300], [500, 650]] }] });
  const R = resumenPaso(p); ok(R.equipos === 3 && R.lineas === 2 && R.conTramo === 1 && R.quedan === 1, 'resumen antes de pasar', JSON.stringify(R));
  const n = pasarAMuro(p), I = p.muro.items, i = de(I, 'inv'), t = de(I, 'tab'), b = de(I, 'bat');
  ok(n === 0 && I.length === 3 && !p.equipos.length && p.rutas.length === 1 && p.rutas[0].k === 'sub', 'pasan equipos, CC y CA; la subterránea queda', JSON.stringify([n, I.length, p.rutas.length]));
  mide(i.x + i.w / 2, 150, 'el inversor queda en su lugar'); ok(casi(i.w, 42.5) && t.ubic === 'intemperie' && t.n === 'TGyFV' && b.mod === 2, 'conserva medida, nombre, ubicación y módulos');
  const c = p.muro.cond.find(x => x.ty === 'ac'); ok(c.a.i === i.id && c.b.i === t.id, 'la canalización queda unida a los equipos'); mide(pisoDe(p.muro), 300, 'el nivel de piso se conserva');
  ok(largoTramo(p, () => true) === 1.75, 'los metros del muro no se suman a los tramos', '' + largoTramo(p, () => true)); ok(pasarAMuro(hoja({ equipos: [{ k: 'inv', x: 1, y: 1 }] })) === null, 'sin escala no se pasa');
}

// ==================== Etapa 4: conjuntos ====================
{
  const mio = { id: 'cjx', nombre: 'Mío', equipos: [], rutas: [] }, ids = t => conjuntosPara(t, [mio]).map(c => c.id).join();
  ok(ids('equipos') === 'cj-marca,cjx', 'zona de equipos: quedan la ubicación propuesta y los guardados', ids('equipos')); ok(ids('cargador').split(',').length === CONJUNTOS_INCLUIDOS.length + 1, 'en las demás hojas siguen todos');
  const p0 = hoja({ ref: { a: [0, 0], b: [200, 0], mm: 1000 }, equipos: [{ id: 'a', k: 'inv', x: 300, y: 240 }, { id: 'b', k: 'tg', x: 500, y: 240, modo: 'real' }], rutas: [{ id: 'r', k: 'ca', pts: [[342, 240], [460, 240]] }, { id: 't', k: 'tie', pts: [[500, 300], [500, 350]] }] });
  const cj = conjuntoDeHoja(p0, 'Mi muro'), p = hoja({ muro: muro(RECTO) }); M.agregar('gen', { x: 140, y: 500 });
  ok(sumarConjunto(p, cj, [500, 330]), 'un conjunto guardado entra al muro'); const I = p.muro.items, i = de(I, 'inv'), t = de(I, 'tab');
  ok(I.length === 3 && new Set([...I, ...p.muro.cond].map(x => x.id)).size === 4, '  se suma a lo que había, sin repetir números'); mide(t.x + t.w / 2 - i.x - i.w / 2, 100, '  distancia entre centros');
  mide((i.x + t.x + t.w) / 2, 200, '  queda centrado donde se pide'); const c = p.muro.cond[0]; ok(c.ty === 'ac' && c.a.i === i.id && c.b.i === t.id, '  su canalización queda unida a los equipos');
  ok(p.rutas.length === 1 && casi(p.rutas[0].pts[0][0], 100 + (t.x + t.w / 2) * 2, 1), '  la tierra queda como línea de la hoja', JSON.stringify(p.rutas[0]?.pts)); ok(!sumarConjunto(p, mio, [500, 330]), '  uno sin equipos no hace nada');
}

// ==================== Equipos uno por uno y cables a la vista ====================
{
  const m = muro(RECTO); m.piso = 'base'; Object.keys(M.CAT).forEach(k => M.agregar(k, { x: 500, y: 330 }));
  ok(m.items.length === Object.keys(M.CAT).length && m.items.every(i => i.w > 0 && i.h > 0 && Number.isFinite(i.y)), 'cualquier equipo del catálogo se puede poner solo');
  ok(m.items.filter(i => i.k === 'bat').every(i => casi(alPiso(i), 0, 1e-9)), 'una batería suelta se apoya en el piso marcado');
}
[['lc0', /LC0/], ['map0', /MAP0/]].forEach(([c, re]) => {
  const m = muro(RECTO); m.piso = 'base'; const i = M.agregar(c, { x: 500, y: 238 }); ok(M.conCajas(i.id) && m.items.length === 3 && m.cond.filter(x => x.ty === 'cab').length === 5, `${c}: cajas DC y AC con sus cables`, JSON.stringify([m.items.length, m.cond.length]));
  ok(m.items.slice(1).every(x => x.par === i.id) && !M.conCajas(i.id), '  siguen al inversor y no se repiten'); const p = hoja({ muro: m, inversor: idInv(re) }); ok(!avisos(p).some(a => a.norma.id === 'n-cola'), '  cables de 40 cm o menos', textos(avisos(p)));
  m.items.slice(1).forEach(x => { x.y += 35; }); const L = avisos(p).filter(a => a.norma.id === 'n-cola'); ok(L.length === 5 && /\d+ cm \(máx\. 40 cm\)/.test(L[0].texto) && puntosMuro(p, L[0].id).length > 2, '  cajas 35 cm más abajo: avisa y marca los cables', textos(L));
});
{
  const h = { t: 'mcan:cab-rk' }, p = { muro: { ...MURO_NUEVO(), foto: 'f', cal: true, cw: CW, ch: CH, quad: RECTO.map(q => [...q]) } }, N = crearMuro({ proyecto: () => p, herramienta: () => h, img: () => foto, invSel: () => [], aviso() {}, visor: { d: 1, pintar() {} }, COND: { tri: { de: () => undefined } }, tiene: () => false });
  const a = N.agregar('lc0', { x: 400, y: 200 }), b = N.agregar('cdc', { x: 380, y: 300 }); N.agarra({ x: 400, y: 190 }, 5); N.toca({ x: 400, y: 190 }); const r1 = N.toca({ x: 380, y: 300 }), c = p.muro.cond[0];
  ok(r1 && c?.ty === 'cab' && c.cols === 'rk' && c.a.i === a.id && c.a.s === 'b' && c.b.i === b.id && c.b.s === 't', 'cable con dos clics: sale por abajo del inversor y entra por arriba de la caja', JSON.stringify(c)); ok(!N.cubicacion().length, '  no suma metros de tubo');
}

// ==================== Nombres y medidas: van por equipo, en «Cotas, etiquetas y textos» ====================
{
  const m = muro(RECTO); M.agregar('zona', { x: 200, y: 200 }); const i = M.agregar('lc0', { x: 500, y: 330 }); M.conCajas(i.id); const p = hoja({ muro: m }), F = frentesMuro(p, () => foto), a = F[0].q;
  ok(F.length === 3 && F[0].i === i && F.every(f => f.q.flat().every(Number.isFinite)), 'cada equipo da su frente en la foto; las zonas no', JSON.stringify(F.map(f => f.i.k)));
  ok(a[1][0] > a[0][0] && casi(a[0][1], a[1][1], 1e-6) && a[2][1] > a[1][1], '  esquinas en el sentido del reloj, desde arriba a la izquierda', JSON.stringify(a));
  ok(!i.etq && F.slice(1).every(f => f.i.etq.oculta && f.i.verMed === false), '  las cajas parten sin nombre ni medidas'); ok(!frentesMuro({ ...p, muro: { ...m, cal: false } }, () => foto).length, '  sin escala no hay nombres ni medidas');
  const viejo = lay => { const q = hoja({ muro: { ...muro(RECTO), lay: { col: true, clr: false, ...lay } } }); M.agregar('lc0', { x: 500, y: 330 }); q.muro = P.muro = { ...P.muro, lay: q.muro.lay }; asegurarMuro(q); return q.muro; };
  const v0 = viejo({ dim: false, nom: false }), v1 = viejo({ dim: true, nom: true });
  ok(v0.items[0].etq.oculta && v0.items[0].verMed === false && !v1.items[0].etq?.oculta && v1.items[0].verMed === true && !('nom' in v1.lay) && !('dim' in v1.lay) && v1.lay.col, 'un muro de antes conserva lo que se veía', JSON.stringify([v0, v1]));
}

// ==================== Canalización con más esquinas ====================
const escuadra = L => L.every((q, j) => !j || Math.min(Math.abs(q[0] - L[j - 1][0]), Math.abs(q[1] - L[j - 1][1])) < .6);
const nuevoTrazo = (tool = 'mcan:ac') => { const h = { t: tool }, p = { muro: { ...MURO_NUEVO(), foto: 'f', cal: true, cw: CW, ch: CH, quad: RECTO.map(q => [...q]) } };
  const N = crearMuro({ proyecto: () => p, herramienta: () => h, img: () => foto, invSel: () => [], aviso() {}, visor: { d: 1, pintar() {} }, COND: { tri: { de: () => undefined } }, tiene: () => false });
  globalThis.requestAnimationFrame ||= () => 1; const px = (x, y) => ({ x: 100 + x * 2, y: 100 + y * 2 });
  return { h, p, N, clic: (x, y) => { N.agarra(px(x, y), 5); return N.toca(px(x, y)); }, arrastra: (a, b) => { N.agarra(px(...a), 5); N.arrastra(px(...b)); N.suelta(); }, pts: () => N.rutas()[0].pts, px }; };
{
  const T = nuevoTrazo(), a = T.N.agregar('lc0', T.px(60, 50)), b = T.N.agregar('tg', T.px(300, 60)); T.clic(60, a.y + a.h);
  [[62, 120], [150, 118], [148, 180], [240, 178], [243, 140]].forEach(q => ok(T.clic(...q) === false, '  cada clic en el muro pone una esquina')); ok(T.clic(300, b.y + b.h), 'canalización trazada con varios clics termina en el equipo');
  const c = T.p.muro.cond[0]; ok(T.pts().length === 8 && escuadra(T.pts()) && c.b.i === b.id && T.N.cubicacion()[0].b === 6, '  queda con 6 esquinas, a escuadra', JSON.stringify(T.pts()));
  a.x += 25; b.y -= 10; ok(T.pts().length === 8 && escuadra(T.pts()) && casi(T.pts()[0][0], T.pts()[1][0]), '  al mover los equipos sigue a escuadra y con las mismas esquinas', JSON.stringify(T.pts()));
  const s = T.pts(); T.arrastra([(s[2][0] + s[3][0]) / 2, (s[2][1] + s[3][1]) / 2], [(s[2][0] + s[3][0]) / 2 + 20, (s[2][1] + s[3][1]) / 2]); ok(casi(T.pts()[2][0], s[2][0] + 20) && T.pts().length === 8 && escuadra(T.pts()), '  un tramo del medio se arrastra', JSON.stringify(T.pts()));
  const e = T.pts(); T.arrastra(e[4], [e[4][0] + 10, e[4][1] + 15]); ok(casi(T.pts()[4][0], e[4][0] + 10) && casi(T.pts()[4][1], e[4][1] + 15) && escuadra(T.pts()), '  una esquina se arrastra', JSON.stringify(T.pts()));
  T.N.simple(); ok(!c.w && T.pts().length < 8, '  «Recorrido simple» vuelve al automático'); const n0 = T.pts().length; T.N.doblar(null); ok(T.pts().length === n0 + 2 && escuadra(T.pts()), '  «Agregar esquinas» suma dos', JSON.stringify(T.pts()));
  ok(T.h.t === 'sel' && !T.h.q, '  al terminar se suelta la herramienta');
}
{
  const T = nuevoTrazo(); T.clic(50, 50); T.clic(150, 52); T.clic(148, 120); T.clic(220, 121); ok(T.N.trazando() && T.N.terminar() && T.pts().length === 4 && escuadra(T.pts()), 'Enter termina en el muro, en la última esquina', JSON.stringify(T.pts()));
  T.p.muro.cond = []; T.h.t = 'mcan:ac'; const a = T.N.agregar('cdc', T.px(50, 50)), b = T.N.agregar('cac', T.px(200, 50)); T.clic(a.x + 15, 50); T.clic(b.x, 50); ok(T.pts().length === 2 && !T.p.muro.cond[0].w, 'origen y destino directo: igual que antes', JSON.stringify(T.pts()));
  T.N.doblar(null); ok(T.pts().length === 6 && escuadra(T.pts()), '  un tubo recto entre dos equipos hace un rodeo de 4 esquinas', JSON.stringify(T.pts()));
}
// ==================== Dos muros en L ====================
['der', 'izq'].forEach(l => {
  const der = l === 'der', Q = der ? [[80, 60], [500, 160], [500, 540], [80, 640]] : [[500, 160], [920, 60], [920, 640], [500, 540]], L = { lado: l, cw: 200, q: der ? [[920, 40], [920, 660]] : [[80, 40], [80, 660]] };
  const m = muro(Q); Object.assign(m, { cw: 180, L }); const h = proyMuro(m), k = der ? 180 : 0, fin = der ? 380 : -200;
  ok([[k, 0, [500, 160]], [k, CH, [500, 540]], [fin, 0, L.q[0]], [fin, CH, L.q[1]]].every(([x, y, q]) => Math.hypot(h.aFoto(x, y)[0] - q[0], h.aFoto(x, y)[1] - q[1]) < 1e-6), `L (${l}): cada punto cae en su lugar de la foto`);
  ok([[10, 40], [120, 200], [fin * .8, 60], [k + (der ? 5 : -5), 150]].every(([x, y]) => { const r = h.aMuro(...h.aFoto(x, y)); return casi(r[0], x, 1e-6) && casi(r[1], y, 1e-6); }), '  ida y vuelta entre foto y muro, en los dos');
  const p1 = h.aFoto(k + (der ? 100 : -100), 100), i = M.agregar('tg', { x: p1[0], y: p1[1] }); ok(casi(i.x + 20, k + (der ? 100 : -100)) && casi(i.y + 25, 100), '  un equipo se pone en el segundo muro', JSON.stringify(i));
  const e = h.aFoto(k - 5, 60), j = M.agregar('lc0', { x: e[0], y: e[1] }); ok(casi(j.x + j.w, k, 1e-6), '  ninguno queda montado en la esquina', '' + j.x);
  { const c = { id: 900, ty: 'ac', dia: 32, m: 0, a: { x: k - 60, y: 100 }, b: { x: k + 60, y: 100 } }; m.cond.push(c); const E = M.ejeTubo(c), pasos = E.slice(1).map((q, n) => [q.x - E[n].x, q.y - E[n].y]), giros = pasos.slice(1).map((v, n) => Math.abs(Math.atan2(v[1] * pasos[n][0] - v[0] * pasos[n][1], v[0] * pasos[n][0] + v[1] * pasos[n][1]))).filter(Number.isFinite);
    ok(Math.max(...giros) < .15 && pasos.every(v => v[0] > 0), '  el tubo dobla la arista sin quiebres', '' + Math.max(...giros)); m.cond = []; }
  M.usar(3); const I = m.items, t = de(I, 'tab'), inv = de(I, 'inv'); ok(casi(t.x, k, 1e-6) && inv.x + inv.w < k && I.every(i => i.k === 'bpc' || i.x >= k - 1e-6 || i.x + i.w <= k + 1e-6), '  el emplazamiento se dobla justo antes del tablero', JSON.stringify([inv.x, t.x]));
  mide(lado(inv, t), 35, '  inversor–TG, siguiendo el muro'); m.piso = L.q[1]; mide(pisoDe(m), CH, '  el piso se puede marcar en el segundo muro'); const F = frentesMuro(hoja({ muro: m }), () => foto); ok(F.length === I.length && F.every(f => f.q.flat().every(Number.isFinite)), '  todos los equipos dan su frente');
  if (der) { const x = t.x; M.ancho(200); ok(casi(t.x, x + 20) && casi(t.x, 200), '  al cambiar el ancho del muro 1, lo del muro 2 se corre con la esquina', '' + t.x); }
  const p = hoja({ muro: m }); cambiarMuros(p, l); ok(!m.cal && m.L.lado === l, '  hay que volver a ajustar los puntos'); cambiarMuros(p, ''); ok(!m.L, '  se puede volver a un solo muro');
});

{
  let malos = [], casos = 0; const F = 1120;
  for (const T of ['rincon', 'saliente']) for (const g of [20, 35, 50, 70]) for (const l of ['der', 'izq']) for (const err of [0, 6, 12]) {
    const t = g * Math.PI / 180, s = T === 'rincon' ? -1 : 1, px = (X, y, Z) => [500 + F * X / Z, 350 + F * (y / 100 - 1) / Z], Z0 = T === 'rincon' ? 4 : 3.2;
    const m1 = (c, y) => px(-Math.cos(t) * c / 100, y, Z0 + s * Math.sin(t) * c / 100), m2 = (c, y) => px(Math.sin(t) * c / 100, y, Z0 + s * Math.cos(t) * c / 100);
    const e = (q, i) => [q[0] + (i % 2 ? err : -err), q[1] + (i % 3 ? err : -err)], a = [m1(180, 0), m1(0, 0), m1(0, CH), m1(180, CH)].map(e), b = [m2(180, 0), m2(180, CH)].map((q, i) => e(q, i + 1)), der = l === 'der', k = der ? 180 : 0;
    const m = muro(der ? a : [a[1], b[0], b[1], a[2]]); Object.assign(m, { cw: 180, L: { lado: l, cw: 180, q: der ? b : [a[0], a[3]] } }); casos++;
    for (const y of [40, 120, 190]) { const E = M.ejeTubo({ id: 1, ty: 'ac', dia: 32, m: 0, a: { x: k - 70, y }, b: { x: k + 70, y } }), h = proyMuro(m), u = E.map(q => [q.x, q.y]);
      const D = u.slice(1).map((q, n) => Math.atan2(q[1] - u[n][1], q[0] - u[n][0])), p0 = h.aFoto(k - 70, y), p1 = h.aFoto(k, y), p2 = h.aFoto(k + 70, y), A = [Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), Math.atan2(p2[1] - p1[1], p2[0] - p1[0])];
      if (D.some(v => v < Math.min(...A) - .13 || v > Math.max(...A) + .13)) malos.push([T, g, l, err, y].join(' ')); }   // en ningún punto se tuerce más que los dos muros
  }
  ok(!malos.length, `tubo que cruza la arista: sin quiebres en ${casos} fotos, con los puntos hasta 12 px corridos`, malos.length + ': ' + malos.slice(0, 8).join(' · '));
}

// ==================== Tubos unidos entre sí ====================
{
  const T = nuevoTrazo(), C = T.p.muro.cond, traza = (...L) => { T.h.t = 'mcan:ac'; L.forEach(q => T.clic(...q)); }, R = j => T.N.rutas()[j].pts, tipos = () => T.N.uniones().map(u => u.tipo).join();
  traza([50, 100], [250, 100]); T.N.terminar(); traza([150, 101], [152, 180]); T.N.terminar();
  ok(C[1].a.c === C[0].id && !C[1].a.f && casi(R(1)[0][1], R(0)[0][1], 1e-6) && casi(R(1)[0][0], R(1)[1][0]) && tipos() === 'te', 'parte de la mitad de un tubo: sale perpendicular y queda en T', JSON.stringify([C[1], R(1)]));
  traza([251, 101], [250, 40]); T.N.terminar(); ok(C[2].a.f === 'b' && casi(R(2)[0][0], R(0).at(-1)[0]) && tipos() === 'te,codo', 'parte de un extremo suelto: queda en codo', JSON.stringify([C[2], tipos()]));
  traza([49, 100], [10, 100]); T.N.terminar(); ok(tipos() === 'te,codo,copla', '  y si sigue derecho, en copla', tipos()); const B = T.N.cubicacion()[0]; ok(B.t === 1 && B.b === 1, '  la cubicación cuenta 1 T y 1 curva', JSON.stringify(B));
  traza([200, 200], [201, 101]); ok(C.length === 5 && C[4].b.c === C[0].id && R(4).length === 2 && T.h.t === 'sel', 'también termina en un tubo, a escuadra', JSON.stringify([C[4], R(4)]));
  T.N.agarra(T.px(100, 100), 5); T.N.suelta(); const y0 = R(1)[0][1]; T.arrastra([100, 100], [100, 115]);
  ok(casi(R(0)[0][1], 115, 1) && casi(R(1)[0][1], R(0)[0][1]) && casi(R(2)[0][1], R(0)[0][1]) && casi(R(4).at(-1)[1], R(0)[0][1]), 'al mover el tubo lo siguen los que están unidos', JSON.stringify([y0, R(0), R(1)]));
  T.N.agarra(T.px(100, 115), 5); T.N.suelta(); T.N.circuito(C[0], 'dc'); ok(C.every(c => c.ty === 'dc'), 'al cambiar el circuito cambia toda la red unida');
  const antes = R(1)[0][1]; T.N.borrar(); ok(C.length === 5 && T.p.muro.cond.length === 4 && T.p.muro.cond.every(c => c.a.c === undefined && c.b.c === undefined) && casi(T.N.rutas()[0].pts[0][1], antes), 'al borrar el tubo, los otros quedan en su lugar');
}
{
  const T = nuevoTrazo(), C = T.p.muro.cond; T.clic(50, 100); T.clic(250, 100); T.N.terminar(); T.h.t = 'mcan:dc'; T.clic(150, 100); T.clic(150, 180); T.N.terminar();
  ok(C[1].a.c === undefined && !T.N.uniones().length, 'CC y CA no se unen'); T.h.t = 'mcan:ac'; T.clic(100, 100); T.clic(100, 180); T.N.terminar();
  T.arrastra([250, 100], [100, 150]); ok(C[0].b.c === undefined && T.N.rutas().length === 3, 'un tubo no se une a otro que cuelga de él');
}
{
  const t = (pts, g = 'ca') => ({ pts, R: 2, g }), J = tocan([t([[0, 0], [100, 0]]), t([[50, 1], [50, 60]]), t([[100, 0], [100, 60]]), t([[30, 0], [30, 60]], 'cc')]);
  ok(JSON.stringify(J) === JSON.stringify([{ b: 1, kb: 'a', h: 0 }, { b: 2, kb: 'a', h: 0, kh: 'b' }]), 'en las demás hojas se unen los tubos del mismo circuito que se tocan', JSON.stringify(J));
}
// ==================== Varios a la vez, copiar y pegar ====================
{
  const T = nuevoTrazo(), N = T.N, W = T.p.muro, a = N.agregar('tg', T.px(60, 60)), b = N.agregar('med', T.px(160, 60)); T.clic(60, a.y + a.h); T.clic(60, 130); T.clic(160, 130); T.clic(160, b.y + b.h);
  T.h.t = 'mcan:ac'; T.clic(110, 130); T.clic(110, 170); N.terminar(); const [c, d] = W.cond, y = a.y;
  N.moverVarios([a.id, b.id], T.px(0, 0), T.px(10, 5)); ok(casi(a.y, y + 5) && casi(d.a.y, c.w[0][1], .6) && N.contornos().length === 4, 'mover dos equipos lleva el tubo que los une y lo que cuelga de él', JSON.stringify([a.y, c.w, d.a]));
  const v = N.copiar([a.id, b.id, c.id, d.id], T.px(100, 100)), ids = N.pegar(v, T.px(200, 100)), [a2, b2] = W.items.slice(2), [c2, d2] = W.cond.slice(2);
  ok(ids.length === 4 && new Set([...W.items, ...W.cond].map(x => x.id)).size === 8 && casi(a2.x, a.x + 100) && c2.a.i === a2.id && c2.b.i === b2.id && d2.a.c === c2.id, 'la copia queda unida entre sí y no al original', JSON.stringify([c2, d2]));
  const antes = N.rutas()[0].pts, solo = N.pegar(N.copiar([c.id], T.px(0, 0)), T.px(0, 20)), R = N.rutas().find(x => x.c.id === solo[0]); ok(R.c.a.i === undefined && R.pts.length === antes.length && R.pts.every((q, j) => casi(q[0], antes[j][0], .6) && casi(q[1], antes[j][1] + 20, .6)), 'un tubo copiado solo conserva su forma, con los extremos sueltos', JSON.stringify([antes, R.pts]));
  N.quitar([a2.id, b2.id, ...solo]); ok(W.items.length === 2 && W.cond.length === 3 && d2.a.c === undefined, 'borrar varios se lleva los tubos que llegan a esos equipos', JSON.stringify(W.cond));
}
// ==================== Equipos como dibujo y equipo libre ====================
{
  const T = nuevoTrazo('sel'), N = T.N, W = T.p.muro, a = N.agregar('tg', T.px(60, 60)), i = N.agregar('lib', T.px(200, 100)); Object.assign(i, { txt: 'TERMO|ELÉCTRICO', col: '#FF8A00' });
  // Lienzo que anota los textos, los colores de línea y las sombras
  const pinta = () => { const r = { t: [], c: new Set(), s: 0 }, g = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === 'canvas' ? { width: 1000, height: 700 } : k === 'measureText' ? s => ({ width: String(s).length * 5 }) : k === 'fillText' ? s => r.t.push(s) : k === 'getTransform' ? () => ({ a: 1, d: 1 }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /Gradient|Pattern/.test(k) ? () => ({ addColorStop() {}, setTransform() {} }) : () => {},
    set: (o, k, v) => { o[k] = v; if (k === 'strokeStyle') r.c.add(v); if (k === 'shadowBlur' && v) r.s++; return true; } }); N.dibujar(g, null, false); return r; };
  const real = pinta(); W.lay.dib = true; const dib = pinta();
  ok(!real.t.includes('FOTOVOLTAICO') && dib.t.includes('FOTOVOLTAICO'), 'Dibujo escribe el nombre del tablero; Real no');
  ok([real, dib].every(r => r.t.includes('TERMO') && r.t.includes('ELÉCTRICO') && r.c.has('#FF8A00')), 'el equipo libre se dibuja igual en los dos, con su texto y color', JSON.stringify([real.t, dib.t]));
  const q = N.contornos().find(c => c.id === a.id).pts[0], z = T.px(a.x, a.y); ok(casi(q[0], z.x) && casi(q[1], z.y), 'en Dibujo el equipo va plano sobre el muro', JSON.stringify([q, z]));
  ok(casi(i.w, 40) && casi(i.h, 30) && N.en(T.px(200, 100), 5) === i.id, '  y se elige donde se ve');
}
// ==================== Placa del tablero FV ====================
{
  const d = datosPlaca(hoja({ cantInv: 2 })), v = INVERSORES.find(x => x.id === idInv(/LC0/)); ok(d.pmax === Math.round(v.kw * 2) && d.imax === Math.round(v.iac * 2) && d.fase === 'MONOFÁSICO' && d.vop === null, 'placa: datos del inversor, y en blanco lo que falta', JSON.stringify(d));
  ok(datosPlaca(hoja({ inversor: idInv(/MAP0/) })).fase === 'TRIFÁSICO', '  trifásico con MAP0');
}

// ---------- Mover un cable o una canalización completa ----------
{ const m = muro(RECTO); M.agregar('lc0', { x: 400, y: 200 }); M.agregar('cdc', { x: 400, y: 380 }); const [A, B] = m.items, c = { id: m.id++, ty: 'cab', cols: 'rk', a: { i: A.id, s: 'b', t: .5 }, b: { i: B.id, s: 't', t: .5 } }; m.cond.push(c);
  const pts = id => M.contornos().find(q => q.id === id).pts, medio = () => { const L = pts(c.id); return L[Math.floor(L.length / 2)]; };
  const va = (dx, dy) => { const q = medio(); M.agarra({ x: q[0], y: q[1] }, 11); for (let k = 1; k <= 10; k++) M.arrastra({ x: q[0] + dx * k / 10, y: q[1] + dy * k / 10 }); M.suelta(); return medio()[0] - q[0]; };
  ok(casi(va(6, 0), 6, .5) && c.a.i === A.id && c.b.i === B.id, 'el cable se corre arrastrándolo y sigue unido a sus equipos');
  ok(casi(va(200, 0), 200, 2) && c.a.i === undefined && c.b.i === undefined, 'lejos de los equipos el cable queda suelto donde se dejó', JSON.stringify([c.a, c.b]));
  const q = medio(); for (let k = 0; k < 20; k++) M.moverVarios([c.id], { x: q[0] - k * 10, y: q[1] }, { x: q[0] - (k + 1) * 10, y: q[1] }); M.acomoda();
  ok(casi(medio()[0], q[0] - 200, 2) && c.a.i === A.id && c.b.i === B.id, 'de vuelta en su lugar se une otra vez');
  const T = { id: m.id++, ty: 'ac', dia: 32, mat: 'emt', m: 0, a: { i: A.id, s: 'r', t: .5 }, b: { i: B.id, s: 'r', t: .5 } }; m.cond.push(T); const L0 = pts(T.id);
  M.moverVarios([T.id], { x: 400, y: 300 }, { x: 550, y: 330 }); M.acomoda(); const L1 = pts(T.id);
  ok(L0.length === L1.length && L1.every((v, i) => casi(v[0] - L0[i][0], 150, 2) && casi(v[1] - L0[i][1], 30, 2)), 'una canalización se lleva completa y conserva su forma', JSON.stringify([L0, L1]));
}

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien');
process.exit(fallas ? 1 : 0);
