/* ==========================================================================
   Importar un "Campos Autocad" de otra versión (sin hoja Autocad y con las
   filas corridas) — node scripts/probar-otra-version.mjs
   Usa un libro ficticio armado desde la plantilla: sin datos de clientes.
   ========================================================================== */
import { readFileSync } from 'node:fs';
import { importarCamposAutocad } from '../js/ficha/importar.js';
import { calcularFicha } from '../js/ficha/motor.js';

const json = n => JSON.parse(readFileSync(new URL(`../data/${n}`, import.meta.url), 'utf8'));
const dic = json('campos.json'), plantilla = json('plantilla/plantilla.json'), H = plantilla.hojas['Información proyecto'];
let fallas = 0;
const prueba = (n, ok, d = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  ' + d}`); if (!ok) fallas++; };

/* Libro ficticio: etiquetas de la plantilla, corridas `n` filas desde la 6 */
function libro(n, { autocad = false } = {}) {
  const celdas = new Map(), fila = r => r >= 6 ? r + n : r;
  const pon = (col, r, v, f = null) => celdas.set(col + fila(r), { v, f, t: typeof v });
  for (const [ref, v] of Object.entries(H.constantes)) if (/^A\d+$/.test(ref)) pon('A', +ref.slice(1), v);
  for (const c of dic.campos) if (c.tipo === 'campo' && /^B/.test(c.celdaInfo) && !celdas.has('A' + fila(+c.celdaInfo.slice(1)))) {
    const r = +c.celdaInfo.slice(1);
    if (!/string A\.\d\.2|string A\.4/.test(c.id) && !(r > 231 && r < 333) && !(r >= 87 && r <= 96)) pon('A', r, c.id);
  }
  for (const r of [197, 231, 265, 299]) pon('A', r, 'CORRIENTE ALTERNA (Tramo)');
  pon('B', 3, 'ON 000 - Prueba'); pon('B', 9, 'Comuna de prueba', 'Z4'); pon('B', 47, 'Panel X'); pon('B', 77, 'SUN2000-8K-LC0');
  pon('B', 100, 7); pon('B', 102, 7); pon('B', 137, 'NL1-63 2P 40A 100mA');
  pon('B', 198, 'Inversor - TGFV'); pon('B', 217, 5);
  pon('B', 232, 'TGFV - Empalme'); pon('B', 251, 2); pon('B', 237, 'B1', 'IF(1,"B1")');   // empalme en el segundo tramo
  celdas.set('S4', { v: 'ON 000', f: null, t: 'string' });
  const hojas = { 'Información proyecto': celdas, ...(autocad ? { Autocad: new Map() } : {}) };
  const arma = c => ({ celdas: c, valor: r => c.get(r)?.v ?? null, formula: r => c.get(r)?.f ?? null, maxFila: () => 400 });
  return { tieneHoja: h => h in hojas, hoja: h => arma(hojas[h]) };
}

for (const [nombre, l] of [['sin hoja Autocad, 7 filas más abajo', libro(7)], ['con hoja Autocad, 4 filas más abajo', libro(4, { autocad: true })]]) {
  console.log(nombre);
  const { ficha, resumen } = importarCamposAutocad(l, dic, { plantilla }), E = { ...ficha.entradas, ...Object.fromEntries(Object.entries(ficha.sobrescritos).map(([k, s]) => [k, s.valor])) };
  prueba('  módulo e inversor en su celda', E.B47 === 'Panel X' && E.B77 === 'SUN2000-8K-LC0', JSON.stringify([E.B47, E.B77]));
  prueba('  strings A.1.1 y A.2.1 en su posición; los que no existen, en 0', E.B100 === 7 && E.B102 === 7 && E.B101 === 0 && E.B107 === 0, JSON.stringify([E.B100, E.B101, E.B102, E.B107]));
  prueba('  tramo del inversor en el primero', E.B198 === 'Inversor - TGFV' && E.B217 === 5);
  prueba('  tramo al empalme en la posición del empalme', E.B266 === 'TGFV - Empalme' && E.B285 === 2 && !E.B232, JSON.stringify([E.B266, E.B285, E.B232]));
  prueba('  lo que esa versión calculaba y hoy se elige conserva su valor', E.B271 === 'B1', String(E.B271));
  prueba('  diferencial con el nombre del catálogo vigente', E.B137 === '2P 40A 100mA', String(E.B137));
  prueba('  la app cuenta 2 cadenas', calcularFicha(plantilla, ficha).valor('Información proyecto', 'B99') === 2);
  prueba('  avisa que es otra versión', resumen.avisos.some(a => /otra versión/.test(a)));
}
{ let m = ''; try { const c = new Map([['A1', { v: 'x', f: null }]]); importarCamposAutocad({ tieneHoja: h => h === 'Información proyecto', hoja: () => ({ celdas: c, valor: r => c.get(r)?.v ?? null, formula: () => null, maxFila: () => 1 }) }, dic, { plantilla }); } catch (e) { m = e.message; }
  prueba('un Excel cualquiera se rechaza con un mensaje claro', /no es un "Campos Autocad"/.test(m), m); }
if (fallas) { console.error(`${fallas} fallas`); process.exit(1); }
console.log('Todo bien');
