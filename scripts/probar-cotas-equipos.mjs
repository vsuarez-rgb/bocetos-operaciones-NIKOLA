/* Medida real de las cotas, bomba de calor e inversor de ZonOS — node scripts/probar-cotas-equipos.mjs (datos ficticios) */
import { largoReal } from '../js/geom.js';
import { bombaCalor, topologia } from '../js/tramos.js';
import { inversorZonos } from '../js/fuente-datos.js';
let fallas = 0;
const prueba = (n, ok, d = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  ' + d}`); if (!ok) fallas++; };
const casi = (a, b) => a != null && Math.abs(a - b) < .5;

const linea = { ref: { a: [0, 0], b: [100, 0], mm: 1000 } };
prueba('cota con línea de referencia', casi(largoReal(linea, [0, 0], [30, 40]), 500));
prueba('sin escala no inventa una medida', largoReal({}, [0, 0], [10, 0]) === null);
const quad = [[200, 150], [800, 100], [800, 600], [200, 550]], muro = { quad, cal: true, cw: 300, ch: 200, modoEsc: 'esquinas' };
prueba('muro en perspectiva: ancho y alto reales', casi(largoReal({ muro }, quad[0], quad[1]), 3000) && casi(largoReal({ muro }, quad[1], quad[2]), 2000) && casi(largoReal({ muro }, quad[0], quad[3]), 2000));
prueba('muro sin calibrar: sin medida', largoReal({ muro: { ...muro, cal: false } }, quad[0], quad[1]) === null);

const con = AW => ({ equipos: [], ficha: { zonos: { AW } } });
prueba('bomba nombrada en ZonOS', bombaCalor(con('ver bomba con el cliente')) === 'zonos' && bombaCalor(con('Tiene bomba de calor')) === 'zonos');
prueba('bomba de agua o solar no cuenta', !bombaCalor(con('bomba de agua')) && !bombaCalor(con('Bomba solar')) && !bombaCalor(con('')));
prueba('bomba dibujada en otra hoja', bombaCalor({ equipos: [], hojas: [{ equipos: [{ k: 'bc' }] }] }) === 'dibujo');
prueba('se puede apagar a mano', topologia({ ...con('bomba'), uni: { extras: { bc: false } } }).bc === false && topologia(con('bomba')).bc === true);

prueba('generador: solo si se prende a mano', topologia(con('')).gen === false && topologia({ ...con(''), uni: { extras: { gen: true } } }).gen === true);

const z = (AB, AG) => inversorZonos({ AB, AG })?.modelo;
prueba('inversor de ZonOS: familia + potencia', z('5 kW', 'Huawei SUN2000-(2-6KTL)-L1') === 'SUN2000-5KTL-L1' && z('8 kW', 'Huawei SUN2000-(8-10KTL)-LC0') === 'SUN2000-8K-LC0' && z('12 kW', 'Huawei SUN2000 MAP0 12kW') === 'SUN2000-12K-MAP0', z('5 kW', 'Huawei SUN2000-(2-6KTL)-L1'));
prueba('sin datos de ZonOS no propone nada', !z(null, null) && !z('5 kW', 'Otra marca'));
if (fallas) { console.error(`${fallas} fallas`); process.exit(1); }
console.log('Todo bien');
