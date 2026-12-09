/* ==========================================================================
   Saca del DWG de Ops los dibujos predeterminados de la propuesta (js/detalles.js)
   y los escribe en assets/detalles/*.svg.

     npm i --no-save @mlightcad/libredwg-web       (lector de DWG, solo para esto)
     node scripts/dwg/detalles.mjs "../Planos - Proyecto - LastUpdate.dwg"

   Cada zona es un rectángulo aproximado del espacio modelo (unidades del DWG);
   el recorte se ajusta solo a lo que queda entero dentro. Si los dibujos se
   mueven en el DWG, hay que corregir las coordenadas de ZONAS.
   No sacar de aquí nada con datos de clientes (el repo es público).
   ========================================================================== */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prepararDWG, recortar, ajustar } from './dwg2svg.mjs';

const ZONAS = {
  'anclaje-l': [129300, 108900, 130300, 110600],
  'anclaje-sfs': [130550, 108900, 131900, 110600],
  'anclaje-perno': [132000, 108900, 133550, 110600],
  'tablero-tri': [121230, 110400, 121720, 111080],
  'tablero-mono': [122260, 110470, 122740, 111070],            // el de 3 rieles (al medio); hay otro de 2 rieles arriba a la derecha
  'tablero-tri-save-mono': [121230, 109650, 121720, 110320],
  'tablero-mono-save-mono': [122250, 109700, 122730, 110310],
  'tablero-tri-save-tri': [121230, 108850, 121720, 109530],
  'estructura-inclinada': [52300, 94700, 63500, 100300]          // «Detalles de estructuras» · corte A-A con bases ajustables
};

const dwg = process.argv[2];
if (!dwg) { console.error('Uso: node scripts/dwg/detalles.mjs <archivo.dwg>'); process.exit(1); }
const { Dwg_File_Type, LibreDwg } = await import('@mlightcad/libredwg-web');
const lib = await LibreDwg.create(fileURLToPath(new URL('../../node_modules/@mlightcad/libredwg-web/wasm/', import.meta.url)) + '/');
prepararDWG(lib.convert(lib.dwg_read_data(fs.readFileSync(dwg), Dwg_File_Type.DWG)));

const OUT = new URL('../../assets/detalles/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true });
for (const [n, r] of Object.entries(ZONAS)) {
  const [x1, y1, x2, y2] = ajustar(...r, .03), L = Math.max(x2 - x1, y2 - y1);
  const svg = recortar(x1, y1, x2, y2, { grosor: L / (n.startsWith('tablero') ? 1100 : n.startsWith('estructura') ? 450 : 800), fondo: '' })
    .replace('<svg ', '<svg data-origen="Planos - Proyecto - LastUpdate.dwg" ');
  fs.writeFileSync(new URL(n + '.svg', OUT), svg);
  console.log(n, (svg.length / 1024).toFixed(0) + ' KB');
}
