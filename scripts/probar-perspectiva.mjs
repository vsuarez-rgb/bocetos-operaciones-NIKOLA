/* Paneles en perspectiva: una cámara inventada mira un techo conocido; los paneles deben caer donde los vería. */
globalThis.document ??= undefined;
const { nuevoProyecto, nuevoTecho } = await import('../js/store.js');
const { panelesPersp, errorPuntos } = await import('../js/perspectiva.js');
const { calcular, dirBaja, escala } = await import('../js/geom.js');
const { nuevaHoja, vistaHoja } = await import('../js/hojas.js');
let mal = 0; const ok = (n, c, x = '') => { if (!c) mal++; console.log(c ? 'ok ' : 'MAL', n, x); };
const W = 1600, H = 1200, f = .8 * W, resta = (a, b) => a.map((v, i) => v - b[i]), pp = (a, b) => a.reduce((t, v, i) => t + v * b[i], 0), cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], un = v => v.map(x => x / Math.hypot(...v));
/* cámara en px de la planta: x derecha, y abajo, z hacia el suelo */
const camara = (ojo, a) => { const z = un(resta(a, ojo)), x = un(cr([0, 0, 1], z)), y = cr(z, x); return q => { const v = resta(q, ojo), k = pp(v, z); return [f * pp(v, x) / k + W / 2, f * pp(v, y) / k + H / 2]; }; };
for (const [nombre, incl, inclPan] of [['sobrepuesto, techo plano', 0, null], ['sobrepuesto, techo a 20°', 20, null], ['estructura a 15° en techo plano', 0, 15], ['estructura a 25° en techo a 5°', 5, 25]]) {
  const p = nuevoProyecto({ w: 1400, h: 1050, ref: { a: [0, 0], b: [100, 0], mm: 2000 } }), r = nuevoTecho(p);
  Object.assign(r, { poly: [[300, 300], [900, 300], [900, 750], [300, 750]], closed: true, incl, inclPan }); p.roofs = [r];
  const h = nuevaHoja('perspectiva'); Object.assign(h, { w: W, h: H }); p.hojas = [h];
  const A = dirBaja(r).ang * Math.PI / 180, t = Math.tan(incl * Math.PI / 180), g = [Math.cos(A) * t, -Math.sin(A) * t], z = q => g[0] * q[0] + g[1] * q[1], C = camara([1000, 1700, -900], [600, 520, 0]);
  const a = [[300, 300], [900, 300], [900, 750], [300, 750]], pl = { techo: null, a, b: a.map(q => C([...q, z(q)])) }; h.persp = { de: null, planos: [pl] };
  const s = escala(p), R = calcular(p), L = panelesPersp(vistaHoja(p, h.id), () => []);
  ok(`${nombre}: cantidad`, L.length === R.panels.length && L.length > 3, L.length);
  // cara de arriba real de cada panel: techo + 125 mm + lo que sube la estructura
  let peor = 0; R.panels.forEach(pn => { const alto = { abajo: [0, 1], arriba: [3, 2], izq: [1, 2], der: [0, 3] }[pn.baja], bajo = [0, 1, 2, 3].filter(i => !alto.includes(i));
    const largo = Math.abs(['abajo', 'arriba'].includes(pn.baja) ? pn.q[3][1] - pn.q[0][1] : pn.q[1][0] - pn.q[0][0]), zB = Math.max(...bajo.map(i => z(pn.q[i])));
    const real = pn.q.map((q, i) => C([...q, (inclPan == null || bajo.includes(i) ? z(q) : zB - largo * Math.tan(inclPan * Math.PI / 180)) - 125 / s]));
    peor = Math.max(peor, Math.min(...L.map(x => Math.max(...x.q.map((q, i) => Math.hypot(q[0] - real[i][0], q[1] - real[i][1])))))); });
  ok(`${nombre}: posición`, peor < .5, `peor diferencia ${peor.toFixed(3)} px`);
  ok(`${nombre}: no se suman dos veces`, calcular(p).n === R.n);
  if (!incl && inclPan == null) {
    ok('puntos en otro orden se avisan', !!errorPuntos({ a, b: [pl.b[1], pl.b[0], pl.b[3], pl.b[2]] }) && errorPuntos({ a, b: [pl.b[1], pl.b[0], pl.b[3], pl.b[2]] }) !== 'faltan');
    ok('puntos cruzados se avisan', !!errorPuntos({ a, b: [pl.b[0], pl.b[2], pl.b[1], pl.b[3]] }));
    ok('tres puntos en línea se avisan', !!errorPuntos({ a: [[0, 0], [100, 0], [200, 0], [0, 100]], b: pl.b }));
    ok('faltan puntos', errorPuntos({ a, b: pl.b.slice(0, 3) }) === 'faltan'); h.persp.de = 'borrada'; ok('hoja del techo borrada: sin paneles', panelesPersp(vistaHoja(p, h.id), () => []).length === 0);
  }
}
console.log(mal ? `${mal} mal` : 'Todo bien'); process.exit(mal ? 1 : 0);
