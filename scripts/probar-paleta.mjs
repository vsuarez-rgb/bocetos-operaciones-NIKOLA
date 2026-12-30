// Paleta de colores: ida y vuelta entre código y tono (node scripts/probar-paleta.mjs)
import { hsvAHex, hexAHsv, leerHex } from '../js/paleta.js';
let fallas = 0; const ok = (c, n, x = '') => { if (!c) { fallas++; console.log('✗', n, x); } else console.log('✓', n); };
let malos = 0; for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) { const h = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(); if (hsvAHex(...hexAHsv(h)) !== h) malos++; }
ok(!malos, 'cada color vuelve a su mismo código', malos);
ok(hsvAHex(30, 1, 1) === '#FF8000' && hsvAHex(240, 1, 1) === '#0000FF', 'los tonos corresponden');
ok(leerHex('f80') === '#FF8800' && leerHex(' #a1b2c3 ') === '#A1B2C3' && leerHex('rojo') === null && leerHex('"><b') === null, 'lee códigos escritos y descarta lo que no es un color');
console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien'); process.exit(fallas ? 1 : 0);
