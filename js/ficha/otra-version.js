/* ==========================================================================
   Excel "Campos Autocad" hechos con otra versión de la plantilla.

   Hay versiones donde "Información proyecto" tiene los mismos campos en otras
   filas (p. ej. ON 907: sin hoja Autocad y corrida unas 7 filas). La app lee
   por celda, así que aquí se arma una hoja equivalente con cada fila puesta
   donde la tiene la plantilla vigente:
     · campos y strings: por el nombre que muestra la columna A
     · instalador, baterías y tramos: por bloque completo (sus nombres cambian
       o quedan en blanco según lo elegido)
     · tramos de corriente alterna: por destino (inversor, empalme, SAVE), que
       es la posición fija que usan los campos de la plantilla
   ========================================================================== */
import { partirRef, colANum } from '../xlsx/libro.js';

const HOJA_INFO = 'Información proyecto';
const clave = s => String(s ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
const ALIAS = { 'LATITUD': 'COORD LATITUD', 'LONGITUD': 'COORD LONGITUD' };
const ES_CA = /^CORRIENTE ALTERNA \(/;
const BLOQUES = ['DATOS DE EMPRESA INSTALADORA', 'DATOS DE BATERÍAS', 'CORRIENTE CONTINUA (UG - INV)'];

/* Filas de título de una hoja: "DATOS DE …" y los tramos. Un bloque va de su título al siguiente. */
function titulos(etiquetas) {
  const t = [...etiquetas].filter(([, k]) => /^(DATOS |UBICACIÓN$|CORRIENTE (CONTINUA|ALTERNA) \()/.test(k)).sort((a, b) => a[0] - b[0]);
  return t.map(([fila, k], i) => ({ fila, k, largo: (t[i + 1]?.[0] ?? fila + 1) - fila }));
}

function etiquetasPlantilla(plantilla) {
  const H = plantilla.hojas[HOJA_INFO], out = new Map();
  for (const [ref, v] of Object.entries(H.constantes)) if (/^A\d+$/.test(ref) && typeof v === 'string' && v.trim()) out.set(+ref.slice(1), clave(v));
  for (const [ref, f] of Object.entries(H.formulas)) if (/^A\d+$/.test(ref) && /^"CORRIENTE ALTERNA \(/.test(f)) out.set(+ref.slice(1), 'CORRIENTE ALTERNA (');
  return out;
}

/** ¿Las etiquetas fijas de la columna A están en las mismas filas que en la plantilla? */
export function mismaDistribucion(IP, plantilla) {
  const fijas = [...etiquetasPlantilla(plantilla)].filter(([, k]) => !ES_CA.test(k));
  return fijas.filter(([r, k]) => clave(IP.valor('A' + r)) === k).length >= fijas.length * 0.95;
}

/** @returns {{ hoja, faltan: string[], avisos: string[] }} hoja con la misma forma que libro.hoja(), en las filas de la plantilla */
export function adaptarInfo(IP, dic, plantilla) {
  const avisos = [], mapa = new Map();                       // fila del Excel → fila de la plantilla
  const etP = etiquetasPlantilla(plantilla), etX = new Map();
  for (const [ref, c] of IP.celdas) if (/^A\d+$/.test(ref) && typeof c.v === 'string' && c.v.trim()) etX.set(+ref.slice(1), clave(c.v));
  const titP = titulos(etP), titX = titulos(etX);

  const enBloque = new Set();                                // filas del Excel ya resueltas por bloque
  const bloque = (x, p) => {
    for (let i = 0; i < x.largo; i++) enBloque.add(x.fila + i);
    if (x.largo !== p.largo) { avisos.push(`La sección "${x.k}" tiene otra cantidad de filas que en la plantilla vigente: no se importó.`); return; }
    for (let i = 0; i < x.largo; i++) mapa.set(x.fila + i, p.fila + i);
  };
  for (const k of BLOQUES) { const x = titX.find(t => t.k === k), p = titP.find(t => t.k === k); if (x && p) bloque(x, p); }

  /* Tramos CA: la fila siguiente al título tiene en B el tramo elegido ("Inversor - TGFV", "TGFV - Empalme"…) */
  const caP = titP.filter(t => ES_CA.test(t.k)), libres = new Set(caP.keys());
  const caX = titX.filter(t => ES_CA.test(t.k)).map(t => ({ ...t, tramo: clave(IP.valor('B' + (t.fila + 1))) }));
  const ideal = t => /SAVE/.test(t) ? 3 : /EMPALME$/.test(t) ? 2 : /^INVERSOR/.test(t) ? 0 : 1;
  for (const x of caX.filter(x => x.tramo)) {
    const i = libres.has(ideal(x.tramo)) ? ideal(x.tramo) : [...libres][0];
    if (i == null) { avisos.push(`No hay lugar en la plantilla para el tramo "${x.tramo}".`); continue; }
    if (i !== ideal(x.tramo)) avisos.push(`El tramo "${IP.valor('B' + (x.fila + 1))}" quedó en otra posición que la habitual: revísalo.`);
    libres.delete(i); bloque(x, caP[i]);
  }
  for (const x of caX.filter(x => !x.tramo)) { const i = [...libres][0]; if (i != null) { libres.delete(i); bloque(x, caP[i]); } }

  /* Lo demás, por nombre: etiquetas fijas de la plantilla y nombres del diccionario (strings) */
  const filaDe = new Map(), repetidas = new Set();
  const agregar = (k, r) => { if (filaDe.has(k) && filaDe.get(k) !== r) repetidas.add(k); else filaDe.set(k, r); };
  for (const [r, k] of etP) agregar(k, r);
  for (const c of dic.campos) if (c.tipo === 'campo' && /^B\d+$/.test(c.celdaInfo) && !etP.has(+c.celdaInfo.slice(1))) agregar(clave(c.id), +c.celdaInfo.slice(1));
  const usadas = new Set(mapa.values());
  for (const [r, k] of [...etX].sort((a, b) => a[0] - b[0])) {
    if (enBloque.has(r)) continue;
    const kk = ALIAS[k] || k, p = filaDe.get(kk);
    if (p == null || repetidas.has(kk) || usadas.has(p)) continue;
    mapa.set(r, p); usadas.add(p);
  }

  /* SAVE y sus protecciones: columnas F y G, bloque completo */
  const buscarF = (entradas) => entradas.find(([ref, v]) => /^F\d+$/.test(ref) && clave(v) === 'DATOS DE SAVE')?.[0].slice(1);
  const sP = +buscarF(Object.entries(plantilla.hojas[HOJA_INFO].constantes)) || null;
  const sX = +buscarF([...IP.celdas].map(([ref, c]) => [ref, c.v])) || null;

  const celdas = new Map();
  for (const [ref, c] of IP.celdas) {
    const { col, fila } = partirRef(ref);
    if (col <= 4) { const p = mapa.get(fila); if (p != null) celdas.set(ref.replace(/\d+$/, p), c); }
    else if (col >= colANum('R')) celdas.set(ref, c);       // fila de ZonOS: misma posición en ambas versiones
    else if ((col === 6 || col === 7) && sX && sP && fila >= sX) celdas.set(ref.replace(/\d+$/, fila - sX + sP), c);
  }
  const puestas = new Set(mapa.values());

  /* Strings que este Excel no tiene (A.1.2, A.4.1…): en 0, como en la plantilla. Vacíos, "Cantidad de cadenas" los contaría. */
  const H = plantilla.hojas[HOJA_INFO];
  for (const c of dic.campos) if (c.tipo === 'campo' && /string [A-Z]\.\d/.test(c.id) && !celdas.has(c.celdaInfo) && H.constantes[c.celdaInfo] === 0) celdas.set(c.celdaInfo, { v: 0, f: null, t: 'number' });

  /* Diferencial: antes el modelo llevaba la serie adelante ("NL1-63 2P 40A 100mA"); hoy el catálogo parte en los polos */
  const dif = dic.campos.find(c => c.id === 'PROT DIF FV Modelo')?.celdaInfo, md = celdas.get(dif);
  if (typeof md?.v === 'string') {
    const modelos = Object.entries(plantilla.tablas.Equipos?.valores || {}).filter(([r, v]) => /^E\d+$/.test(r) && typeof v === 'string' && /^\dP /.test(v)).map(([, v]) => v.trim());
    const hoy = !modelos.includes(md.v.trim()) && modelos.find(m => md.v.trim().endsWith(' ' + m));
    if (hoy) { celdas.set(dif, { ...md, v: hoy }); avisos.push(`El diferencial "${md.v.trim()}" se llama "${hoy}" en el catálogo vigente.`); }
  }

  const hoja = {
    nombre: HOJA_INFO, celdas,
    valor: ref => celdas.get(ref)?.v ?? null,
    formula: ref => celdas.get(ref)?.f ?? null,
    maxFila: () => Math.max(0, ...[...celdas.keys()].map(r => partirRef(r).fila))
  };
  const faltan = dic.campos.filter(c => c.tipo === 'campo' && (c.celdaInfo[0] === 'G' ? !sX : !puestas.has(+c.celdaInfo.replace(/^\D+/, '')))
    && !/string [A-Z]\.\d/.test(c.id)).map(c => c.id);      // un string que este inversor no usa no es un dato faltante
  return { hoja, faltan, avisos };
}
