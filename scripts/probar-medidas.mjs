// Pruebas de js/medidas.js: metros de canalización por pedir (node scripts/probar-medidas.mjs)
import { largoMedida, totalMedidas, traerMedidas, tubosHoja } from '../js/medidas.js';
import { tubosMuro } from '../js/muro/puente.js';
import { crearMuro, MURO_NUEVO, proyMuro } from '../js/muro/motor.js';
import { largoReal } from '../js/geom.js';
import { nuevaHoja, vistaHoja } from '../js/hojas.js';

let fallas = 0;
const casi = (a, b, t = .005) => Math.abs(a - b) <= t;
const ok = (c, n, x = '') => { if (!c) { fallas++; console.log('✗', n, x); } else console.log('✓', n); };
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.ceil(w) * Math.ceil(h) * 4) }) }) }) };

// Planta: 1 px = 10 mm
const P = { ...nuevaHoja('techo'), id: 'p', ref: { a: [0, 0], b: [100, 0], mm: 1000 }, hojas: [] };
P.medidas = [{ id: 'a', pts: [[0, 0], [300, 0], [300, 400]], tipo: 'emt', dia: 32, vert: 2.5 }];
ok(casi(largoMedida(P, P.medidas[0]), 9.5), 'planta: 3 m + 4 m, más 2,5 m que suben');

// Muro en ángulo: mide sobre el muro, no sobre la foto
const muro = (q, extra = {}) => { const h = nuevaHoja('equipos', 'Muro'); Object.assign(h, { img: 'x', w: 1000, h: 700, muro: { ...MURO_NUEVO(), foto: 'f', cal: true, modoEsc: 'esquinas', cw: 400, ch: 230, quad: q, ...extra } }); return h; };
const H = muro([[100, 60], [900, 160], [900, 500], [100, 640]]); P.hojas.push(H);
const p = vistaHoja(P, H.id), f = proyMuro(H.muro), px = (x, y) => f.aFoto(x, y);
H.medidas = [{ id: 'b', pts: [px(20, 200), px(320, 200), px(320, 50)], tipo: 'emt', dia: 32 }];
ok(casi(largoMedida(p, H.medidas[0]), 4.5), 'muro en perspectiva: 3 m + 1,5 m', largoMedida(p, H.medidas[0]));

// Dos muros en L: el tramo que pasa por la esquina se mide siguiendo los muros
const L = muro([[80, 60], [500, 160], [500, 540], [80, 640]], { cw: 180, L: { lado: 'der', cw: 200, q: [[920, 40], [920, 660]] } }), fl = proyMuro(L.muro);
ok(casi(largoReal(L, fl.aFoto(100, 100), fl.aFoto(300, 100)), 2000, 1), 'muros en L: 80 cm en uno y 120 en el otro son 2 m', largoReal(L, fl.aFoto(100, 100), fl.aFoto(300, 100)));

// Traer lo dibujado
const M = crearMuro({ proyecto: () => p, herramienta: () => ({ t: 'sel' }), img: () => ({ width: 1000, height: 700 }), invSel: () => [], aviso() {}, visor: { d: 1, pintar() {} }, COND: { tri: { de: () => undefined } }, tiene: () => false });
M.agregar('tg', { x: 400, y: 300 }); M.tender('ac', [[30, 30], [30, 190], [350, 190]]); M.tender('dc', [[60, 20], [60, 150]], { dia: 25 });
const cub = M.cubicacion().reduce((t, c) => t + c.l, 0) / 100, T = tubosMuro(p); let r = traerMedidas(p, T);
const de = () => H.medidas.filter(x => x.de);
ok(r.nuevas === 2 && H.medidas.length === 3 && casi(de().reduce((t, x) => t + largoMedida(p, x), 0), cub), 'trae los tubos del muro con los mismos metros de su cubicación', JSON.stringify([r, cub]));
de()[0].tipo = 'flex'; de()[0].vert = 1; const id = de()[0].id; H.muro.cond.pop(); r = traerMedidas(p, tubosMuro(p));
ok(r.aldia === 1 && r.quitadas === 1 && de().length === 1 && de()[0].id === id && de()[0].tipo === 'flex' && de()[0].vert === 1 && H.medidas.some(x => x.id === 'b'), 'al ponerlo al día no duplica, quita lo que ya no está y respeta lo cambiado a mano', JSON.stringify(r));
P.rutas = [{ id: 'r1', k: 'ca', pts: [[0, 0], [100, 0]] }, { id: 'r2', k: 'sub', pts: [[0, 0], [200, 0]], dia: 40 }, { id: 'r3', k: 'tie', pts: [[0, 0], [9, 9]] }];
ok(JSON.stringify(tubosHoja(P).map(t => [t.id, t.tipo, t.dia])) === '[["r1","emt",32],["r2","pvc",40]]', 'de las otras hojas trae lo que lleva ducto, no la tierra');

// Total y hoja sin escala
const S = nuevaHoja('otra', 'Sin escala'); S.medidas = [{ id: 'c', pts: [[0, 0], [9, 0]], tipo: 'emt', dia: 32 }, { id: 'd', pts: [[0, 0], [9, 0]], tipo: 'pvc', dia: 25, m: 6 }]; P.hojas.push(S);
const Q = totalMedidas(P), emt = Q.grupos.find(g => g.tipo === 'emt' && g.dia === 32);
ok(casi(emt.m, 14) && Q.sin === 1 && Q.hojas.length === 3 && casi(Q.grupos.find(g => g.tipo === 'pvc').m, 6), 'el total suma todas las hojas por tipo y diámetro, y avisa lo que no tiene largo', JSON.stringify(Q));
ok(casi(Q.total, Q.hojas.reduce((t, h) => t + h.m, 0)), '  el total calza con la suma por hoja');

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien');
process.exit(fallas ? 1 : 0);
