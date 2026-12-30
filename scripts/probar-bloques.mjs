// Editor de detalles: bloques en medida real, achurados y escala (node scripts/probar-bloques.mjs)
let fallas = 0; const ok = (c, n, x = '') => { if (!c) { fallas++; console.log('✗', n, x); } else console.log('✓', n); };
globalThis.document ||= { createElement: () => ({ getContext: () => null }), addEventListener() {} }; globalThis.Image ||= class {}; globalThis.localStorage ||= { getItem: () => null, setItem() {} };
const { bloquesReales, bloqueSimbolo, bloquePorId, cajaFiguras } = await import('../js/informe/bloques-detalle.js');
const { svgElem, achurado, contorno, escalar, SIMBOLOS } = await import('../js/uni-dibujo.js');
const cerca = (a, b, t = .05) => Math.abs(a - b) < t, tramos = s => [...s.matchAll(/M(\S+) (\S+)L(\S+) (\S+?)(?=M|")/g)].map(m => m.slice(1).map(Number));

const todos = bloquesReales().flatMap(([, b]) => b);
ok(todos.length === 13, 'aparatos de riel y tableros', todos.length);
for (const [id, w] of [['r-aut1', 18], ['r-aut2', 36], ['r-dif2', 36], ['r-dif4', 72]]) ok(cerca(bloquePorId(id).w, w), `${id} mide ${w} mm de ancho`, bloquePorId(id).w);
ok(cerca(bloquePorId('t-500x400').w, 400, 1), 'el tablero de 500 × 400 mide 400 mm de ancho', bloquePorId('t-500x400').w);
ok(todos.every(b => { const c = cajaFiguras(b.elems); return cerca(c[0], 0) && cerca(c[1], 0); }), 'todos parten en 0,0');
ok(todos.every(b => !/NaN|undefined/.test(b.elems.map(svgElem).join(''))), 'ningún bloque dibuja NaN ni undefined');
ok(Object.keys(SIMBOLOS).every(k => bloqueSimbolo(k, 3) && !/NaN|undefined/.test(bloqueSimbolo(k, 3).elems.map(svgElem).join(''))), 'los símbolos del unilineal salen como bloques');

const r = { t: 'r', x: 10, y: 20, w: 40, h: 30, c: '#111', sw: .5, fill: 'horiz', paso: 3 }, T = tramos(achurado(r));
ok(T.length === 10 && T.every(([a, b, c, d]) => cerca(a, 10) && cerca(c, 50) && b === d && b > 20 && b < 50), 'achurado horizontal: 10 rayas de lado a lado', T.length);
ok(tramos(achurado({ ...r, fill: 'diag' })).every(([a, b, c, d]) => [a, c].every(v => v > 9.98 && v < 50.02) && [b, d].every(v => v > 19.98 && v < 50.02)), 'el diagonal no se sale del rectángulo');
ok(tramos(achurado({ t: 'c', x: 0, y: 0, r: 10, c: '#111', sw: .5, fill: 'cruz', paso: 2 })).every(([a, b, c, d]) => Math.hypot(a, b) < 10.02 && Math.hypot(c, d) < 10.02), 'el cruzado no se sale del círculo');
const L = { t: 'l', pts: [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30], [0, 0]], c: '#111', w: .5, fill: 'horiz', paso: 2 };
ok(tramos(achurado(L)).every(([a, b, c]) => a >= 0 && c <= (b < 10 ? 30.01 : 10.01)), 'una línea cerrada en L se achura solo por dentro');
ok(!contorno({ ...L, pts: L.pts.slice(0, -1) }) && !achurado({ ...L, pts: L.pts.slice(0, -1) }) && /fill="none"/.test(svgElem({ ...L, pts: L.pts.slice(0, -1) })), 'una línea abierta no se rellena');
ok(contorno({ t: 'p', d: 'M0 0L10 0L10 5L0 5L0 0', x: 2, y: 3, k: 2 })?.[2].join() === '22,13', 'un trazo copiado de AutoCAD también se puede rellenar (movido y agrandado)');
ok(!contorno({ t: 'p', d: 'M0 0C1 1 2 2 3 3Z', x: 0, y: 0 }), 'un trazo con curvas no');
const e = { ...r }; escalar(e, 2, 10, 20); ok(e.x === 10 && e.y === 20 && e.w === 80 && e.h === 60 && e.sw === .5, 'agrandar al doble mantiene la esquina y el grosor');
const s = { t: 's', x: 5, y: 5, svg: '' }; escalar(s, 2, 0, 0); escalar(s, .5, 0, 0); ok(s.x === 5 && s.k === 1, 'agrandar y achicar vuelve a lo mismo');
console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien'); process.exit(fallas ? 1 : 0);
