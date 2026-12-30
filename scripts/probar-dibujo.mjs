// Dibuja una hoja con cada texto propio de varios renglones: ninguno puede botar la vista del informe (node scripts/probar-dibujo.mjs)
let fallas = 0; const ok = (c, n, x = '') => { if (!c) { fallas++; console.log('✗', n, x); } else console.log('✓', n); };
globalThis.document ||= { createElement: () => ({ getContext: () => lienzo([]) }) }; globalThis.Image ||= class {}; globalThis.localStorage ||= { getItem: () => null, setItem() {} };
function lienzo(t) { const o = { canvas: { width: 1000, height: 700 } }; return new Proxy(o, { get: (_, k) => k in o ? o[k] : k === 'measureText' ? s => ({ width: String(s).length * 6 }) : k === 'fillText' ? s => t.push(s) : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : /create.*(Gradient|Pattern)/.test(k) ? () => ({ addColorStop() {}, setTransform() {} }) : () => {}, set: (_, k, v) => { o[k] = v; return true; } }); }
const { dibujar } = await import('../js/render.js'), { nuevoProyecto } = await import('../js/store.js'), { calcular, calcStrings } = await import('../js/geom.js');
const hoja = () => nuevoProyecto({ w: 1000, h: 700, ref: { a: [0, 0], b: [100, 0], mm: 1000 },
  roofs: [{ id: 't1', poly: [[100, 100], [700, 100], [700, 500], [100, 500]], closed: true, ang: 0, incl: 15, baja: 'abajo', modo: 'auto', orient: 'v', setback: 400, sepFila: 20, bloques: [], off: [], etqTxt: 'Uno\nDos' }] });
const casos = {
  'cota': p => p.cotas.push({ id: 'c', a: [100, 50], b: [700, 50], txt: 'Uno\nDos' }),
  'texto suelto': p => p.textos.push({ id: 'x', p: [200, 200], s: 'Uno\nDos', h: 400 }),
  'etiqueta de equipo': p => p.equipos.push({ id: 'e', k: 'inv', x: 800, y: 300, ang: 0, rotulo: 'Uno\nDos' }),
  'medida de equipo': p => p.equipos.push({ id: 'e', k: 'tg', x: 800, y: 300, ang: 0, modo: 'real', verMed: true, medW: 'Uno\nDos' }),
  'etiqueta de canalización': p => p.rutas.push({ id: 'r', k: 'ca', pts: [[50, 600], [700, 600]], etqTxt: 'Uno\nDos' }),
  'burbuja de detalle': p => p.detalles = [{ id: 'd', c: [300, 300], p: [800, 500], R: 80, z: 3, rot: 'Uno\nDos' }],
  'nivel de piso': p => { p.suelo = 600; p.pisoTxt = 'Uno\nDos'; p.vistaEquipos = 'elevacion'; }
};
for (const [n, pon] of Object.entries(casos)) for (const plot of [false, true]) {
  const p = hoja(), t = []; pon(p); let e = null;
  try { const R = calcular(p); dibujar(lienzo(t), p, { k: 1, ox: 0, oy: 0 }, { plot, R, SI: calcStrings(p, R), step: plot ? 'lamina' : 'etiquetas', textoBlanco: true, hits: plot ? undefined : [] }); } catch (x) { e = x; }
  ok(!e && t.some(s => /uno$/i.test(s)) && t.some(s => /dos$/i.test(s)), `${n} en dos renglones, ${plot ? 'impreso' : 'en el editor'}`, e?.message || JSON.stringify(t).slice(0, 200));
}
console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien'); process.exit(fallas ? 1 : 0);
