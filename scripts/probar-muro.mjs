// Pruebas de js/muro/motor.js: emplazamientos, medidas y perspectiva del muro (node scripts/probar-muro.mjs)
import { crearMuro, MURO_NUEVO } from '../js/muro/motor.js';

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
ok(r === 'LC0, batería, Smart Guard', 'un LC0 con batería ofrece su emplazamiento', `→ ${r}`);
r = ofrece({}, [LC0, LC0]);
ok(r === '2 × LC0, en línea | 2 × LC0, triangular', 'dos LC0 sin batería ofrecen los dos emplazamientos', `→ ${r}`);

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

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien');
process.exit(fallas ? 1 : 0);
