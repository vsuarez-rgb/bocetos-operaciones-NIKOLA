// Pruebas de js/lados.js: largo y ángulo de los lados como en AutoCAD (node scripts/probar-lados.mjs)
import { anguloDe, puntoPolar, cambiarLado, seCruza } from '../js/lados.js';

let fallas = 0;
const casi = (a, b, t = 1e-6) => Math.abs(a - b) < t;
const igualPts = (P, Q) => P.length === Q.length && P.every((p, i) => casi(p[0], Q[i][0]) && casi(p[1], Q[i][1]));
const ok = (cond, nombre, extra = '') => { if (!cond) { fallas++; console.log('✗', nombre, extra); } else console.log('✓', nombre); };
const largo = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Ángulos como en AutoCAD (Y de la hoja hacia abajo)
ok(casi(anguloDe([0, 0], [10, 0]), 0), 'derecha = 0°');
ok(casi(anguloDe([0, 0], [0, -10]), 90), 'arriba en pantalla = 90°');
ok(casi(anguloDe([0, 0], [-10, 0]), 180), 'izquierda = 180°');
ok(casi(anguloDe([0, 0], [0, 10]), 270), 'abajo en pantalla = 270°');
ok(igualPts([puntoPolar([5, 5], 10, 90)], [[5, -5]]), 'punto polar a 90°');

// Rectángulo 100 × 50 (orden de rectDe: arriba-izq, arriba-der, abajo-der, abajo-izq)
const rect = [[0, 0], [100, 0], [100, 50], [0, 50]];
let r = cambiarLado(rect, 0, true, { largo: 160 });
ok(igualPts(r.pts, [[0, 0], [160, 0], [160, 50], [0, 50]]), 'estirar el lado de arriba: sigue rectángulo de 160 × 50');
r = cambiarLado(rect, 1, true, { largo: 80 });
ok(igualPts(r.pts, [[0, 0], [100, 0], [100, 80], [0, 80]]), 'estirar el lado derecho: alto 80, el lado de enfrente también');
r = cambiarLado(rect, 2, true, { largo: 40 });
ok(igualPts(r.pts, [[60, 0], [100, 0], [100, 50], [60, 50]]), 'achicar el lado de abajo (va hacia la izquierda): queda fijo su inicio');
r = cambiarLado(rect, 0, true, { ang: 90 });
ok(casi(largo(r.pts[0], r.pts[1]), 100) && casi(largo(r.pts[1], r.pts[2]), 50) && casi(anguloDe(r.pts[0], r.pts[1]), 90) && casi(r.giro, 90), 'ángulo 90°: gira la figura entera sin deformarla');
r = cambiarLado(rect, 0, true, { largo: 120, modo: 'esquina' });
ok(igualPts(r.pts, [[0, 0], [120, 0], [100, 50], [0, 50]]), 'solo la esquina: se mueve un vértice');

// Polígono en L: estirar el lado de abajo corre todo lo que queda más allá de su mitad (hacia donde apunta el lado)
const L = [[0, 0], [40, 0], [40, 40], [100, 40], [100, 80], [0, 80]];
r = cambiarLado(L, 4, true, { largo: 150 });   // lado de abajo: de (100,80) a (0,80), hacia la izquierda
ok(igualPts(r.pts, [[-50, 0], [-10, 0], [-10, 40], [100, 40], [100, 80], [-50, 80]]), 'L: estirar el lado de abajo corre la parte izquierda (el ala conserva su ancho)');
ok(casi(largo(r.pts[4], r.pts[5]), 150), 'L: el lado queda del largo pedido');

// Línea abierta: el resto se mueve con el lado
const lin = [[0, 0], [100, 0], [100, 100]];
r = cambiarLado(lin, 0, false, { largo: 150 });
ok(igualPts(r.pts, [[0, 0], [150, 0], [150, 100]]), 'línea: alargar el primer tramo corre el resto');
r = cambiarLado(lin, 0, false, { ang: 90 });
ok(igualPts(r.pts, [[0, 0], [0, -100], [100, -100]]), 'línea: girar el primer tramo gira el resto con él');
r = cambiarLado(lin, 0, false, { largo: 150, modo: 'esquina' });
ok(igualPts(r.pts, [[0, 0], [150, 0], [100, 100]]), 'línea: solo la esquina');

// Que el original no cambie
ok(igualPts(rect, [[0, 0], [100, 0], [100, 50], [0, 50]]), 'no modifica la lista original');

// Cruces
ok(!seCruza(rect), 'rectángulo no se cruza');
ok(seCruza([[0, 0], [100, 100], [100, 0], [0, 100]]), 'moño se cruza');
ok(!seCruza(L), 'L no se cruza');

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodas las pruebas de lados pasaron');
process.exit(fallas ? 1 : 0);
