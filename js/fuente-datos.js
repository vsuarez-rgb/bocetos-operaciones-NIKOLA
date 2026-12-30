/* ==========================================================================
   Una sola fuente de datos del proyecto (dibujo + ficha + lo escrito a mano)

   Regla de qué dato manda (decidida con Operaciones):
     · El DIBUJO manda en lo que se mide o cuenta en el dibujo: largos de cada
       tramo, módulos por string, cantidad de strings, módulos totales, kWp y
       MPPT usados.
     · La FICHA (Campos Autocad) manda en equipos y datos eléctricos de terreno:
       empalme, protecciones, diferencial, barra, tableros, puesta a tierra,
       conductores y ductos por tramo. Se editan solo ahí: el Unilineal y los
       «Datos lámina» los muestran, con un acceso a su campo.
     · El INVERSOR (modelo y cantidad) se cambia en Campos Autocad o en el paso
       Equipos; los dos lugares quedan iguales (usarInversor, usarCantInv).
     · Un texto escrito en el diagrama (p.uni.textos), y lo que proyectos de
       antes tenían escrito en p.lamina.*, gana sobre los dos y se avisa.
   Si ficha y dibujo tienen el mismo dato con valor distinto no se elige en
   silencio: datosProyecto() devuelve la lista «diferencias» para avisar.

   La ficha se calcula con la plantilla (data/), que se carga una vez con
   precargarFicha(). Mientras no esté cargada, todo sale del dibujo.
   ========================================================================== */
import { cargarDatosFicha } from './ficha/datos.js';
import { calcularFicha } from './ficha/motor.js';
import { calcular, calcStrings, calcCA } from './geom.js';
import { distanciaFicha, TRAMOS } from './tramos.js';
import { INVERSORES } from './catalogo.js';

let DF = null;                     // datos de la ficha ya cargados (diccionario, plantilla, personas)
const alCargar = new Set();
let memo = new WeakMap();          // proyecto → { clave, res }

/* Carga la plantilla y el diccionario; al terminar la primera vez avisa para volver a dibujar */
export function precargarFicha() {
  return cargarDatosFicha().then(d => {
    const primera = DF !== d; DF = d; if (primera) { memo = new WeakMap(); alCargar.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }
    return d;
  }).catch(e => { console.warn('Sin datos de la ficha:', e.message); return null; });
}
export const alCargarFicha = f => { alCargar.add(f); return () => alCargar.delete(f); };
export const fichaCargada = () => !!DF;

/* Valores de la ficha de un proyecto (sincrónico si la plantilla ya está cargada):
     valores · { campo o propiedad del DWG: texto } (para los {Campos} del informe)
     crudo   · Map id → { valor, fila, origen, error } (para el unilineal) */
export function valoresFicha(p, d = DF) {
  if (!d || !p?.ficha) return null;
  const clave = JSON.stringify(p.ficha), m = memo.get(p);
  if (m && m.clave === clave && m.d === d) return m.res;
  const sep = p.ficha.ajustes?.separadorDecimal || ',';
  const fmt = v => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', sep) : (v == null ? null : String(v));
  const r = calcularFicha(d.plantilla, p.ficha, { personas: d.personas }), campos = r.campos(d.dic), porFila = new Map(campos.map(c => [c.fila, c]));
  const valores = {}, crudo = new Map();
  for (const c of campos) { valores[c.id] = c.error ? null : fmt(c.valor); crudo.set(c.id, c); }
  /* Los nombres de las propiedades del DWG también sirven como {Campo}, con el mismo valor que escribe la macro
     de AutoCAD: si el tramo es AWG, la macro usa la sección en mm² (columna D) en vez del calibre. */
  for (const c of d.dic.campos) {
    if (c.tipo !== 'campo' || !c.macro) continue;
    for (const mc of c.macro) {
      if (mc.condicion) {
        const q = /^(NO \()?B(\d+) = "([^"]+)"\)?$/.exec(mc.condicion); if (!q) continue;
        const cumple = String(porFila.get(+q[2])?.valor ?? '') === q[3]; if (q[1] ? cumple : !cumple) continue;
      }
      const v = mc.celda.startsWith('D') && c.celdaMm2 ? r.valor('Información proyecto', c.celdaMm2) : porFila.get(c.fila)?.valor;
      valores[mc.propiedad] = v && typeof v === 'object' && v.codigo ? null : fmt(v);
    }
  }
  const res = { valores, crudo, dic: d.dic };
  memo.set(p, { clave, d, res });
  return res;
}

/* Un dato «vacío»: nada, texto en blanco, 0 / 0,00, una raya o un error de Excel (#N/A, #REF!…). Se imprime como RAYA. */
export const RAYA = '----';
export const vacio = v => v == null || v === 0 || (typeof v === 'number' && isNaN(v)) || (typeof v === 'object' && !!v.codigo)
  || (typeof v === 'string' && (!v.trim() || /^(#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)|0+([.,]0+)?|[-—–]+)$/i.test(v.trim())));
/* Número o texto de la ficha listo para el plano (coma decimal) */
export const textoDato = v => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : String(v).trim();
/* Fila y celda de un campo de la ficha (para «Falta: … (ficha fila N)» y para ir al campo) */
export function campoFicha(id) { const c = id && DF?.dic.campos.find(x => x.tipo === 'campo' && x.id === id); return c ? { ficha: id, fila: c.fila, celda: c.celdaInfo } : {}; }
const num = v => typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(',', '.')) : NaN;
const f2 = v => String(Math.round(v * 100) / 100).replace('.', ',');

/* ---------- Inversor: el del proyecto, el de Campos Autocad y el que vendió ZonOS ---------- */
const normInv = s => String(s || '').toUpperCase().replace(/[\s_\-]+/g, '').replace(/KTL/g, 'K');
export const inversorPorNombre = m => normInv(m) && INVERSORES.find(x => normInv(x.modelo) === normInv(m)) || null;
/* ZonOS trae la familia («Huawei SUN2000-(2-6KTL)-L1») y la potencia nominal («5 kW»): juntas dan el modelo */
export function inversorZonos(z) {
  const kw = num(String(z?.AB ?? '').replace(/\s*kW.*$/i, '')), fam = [...String(z?.AG || '').toUpperCase().matchAll(/\b(LC0|LB0|L1|MAP0|MB0|MG0|M1|M2|M3|M5)\b/g)].pop()?.[1];
  return kw > 0 && fam ? INVERSORES.find(x => x.kw === kw && x.modelo.toUpperCase().endsWith('-' + fam)) || null : null;
}
/* Avisos cuando no calzan: [{ t, id, modelo }] (id = el inversor que se propone usar) */
export function revisarInversor(p) {
  const F = valoresFicha(p); if (!F) return [];
  const act = INVERSORES.find(x => x.id === p.inversor), deF = inversorPorNombre(F.crudo.get('INVERSOR A Modelo')?.valor), deZ = inversorZonos(p.ficha.zonos), out = [];
  if (deF && act && deF.id !== act.id) out.push({ t: `Campos Autocad dice ${deF.modelo}, pero el proyecto usa ${act.modelo}.`, id: deF.id, modelo: deF.modelo });
  // el inversor puede haberse cambiado después de la venta: con «Mantener» (p.invOk) no se vuelve a avisar de ese mismo cambio
  if (deZ && act && deZ.id !== act.id && deZ.id !== deF?.id && (p.cantInv || 1) === 1 && p.invOk !== act.id) out.push({ t: `ZonOS vendió ${deZ.modelo} (${deZ.kw} kW), pero el proyecto usa ${act.modelo}.`, id: deZ.id, modelo: deZ.modelo, mantener: act.id, actual: act.modelo });
  return out;
}
/* Cambia el inversor del proyecto y el de la ficha a la vez, para que protecciones y conductores se calculen con el mismo */
export function usarInversor(p, id) {
  const I = INVERSORES.find(x => x.id === id); if (!I) return;
  p.inversor = id;
  const c = DF?.dic.campos.find(x => x.id === 'INVERSOR A Modelo')?.celdaInfo, m = DF?.catalogos.inversores.inversores.find(x => normInv(x.modelo) === normInv(I.modelo));
  if (p.ficha && c && m) { (p.ficha.entradas ||= {})[c] = m.modelo; if (p.ficha.sobrescritos) delete p.ficha.sobrescritos[c]; }
}

/* Escribe un valor en su celda de la ficha (si es una fórmula, queda como «reemplazado»: vuelve con ↺) */
function ponerEnFicha(p, id, v) {
  const c = DF?.dic.campos.find(x => x.tipo === 'campo' && x.id === id)?.celdaInfo; if (!p.ficha || !c) return;
  if (c in (DF.plantilla.hojas['Información proyecto'].formulas || {})) (p.ficha.sobrescritos ||= {})[c] = { valor: v, campo: id, editado: new Date().toISOString() };
  else (p.ficha.entradas ||= {})[c] = v;
}
export function usarCantInv(p, n) { p.cantInv = Math.max(1, Math.round(n || 1)); ponerEnFicha(p, 'INVERSOR Cantidad', p.cantInv); }

/* Sección (mm²) de los strings: la de «Conductor UG - Inversor» de la ficha (null si no está o va en AWG) */
export function seccionFicha(p) {
  const F = valoresFicha(p), v = id => F?.crudo.get(id)?.valor; if (!F || /AWG/i.test(String(v('Conductor UG - Inversor Sistema de medida') ?? ''))) return null;
  const n = num(v('Conductor UG - Inversor Calibre')); return n > 0 ? n : null;
}

/* Datos que al importar se copian de la ficha al proyecto (cajetín, distribuidora, tierra). Al cambiar la ficha se copian de
   nuevo, para que no quede el valor viejo en el plano: seguirFicha(p, antes, ahora) con los valores de antes y después. */
export const COPIAS = { 'p.comuna': 'COMUNA', 'p.region': 'REGIÓN', 'p.distrib': 'EMPRESA DISTRIBUIDORA', 'L.propietario': 'PROPIETARIA/O Nombre', 'L.rutProp': 'PROPIETARIA/O RUT', 'L.proyectista': 'PROYECTISTA', 'L.instalador': 'INSTALADOR(A) Nombre', 'L.rutInst': 'INSTALADOR(A) RUT', 'L.tierraR': 'Puesta a tierra Medición de resistencia' };
export const direccionFicha = v => [v('DIRECCIÓN Calle'), v('DIRECCIÓN Número')].filter(x => !vacio(x)).map(textoDato).join(' ');
export function seguirFicha(p, antes, ahora) {
  let n = 0; const L = (p.lamina ||= {}), t = x => vacio(x) ? '' : textoDato(x);
  const poner = (k, a, b) => { if (a === b || !b) return; const o = k[0] === 'L' ? L : p, c = k.slice(2); if (o[c] !== b) { o[c] = b; n++; } };
  for (const [k, id] of Object.entries(COPIAS)) poner(k, t(antes(id)), t(ahora(id)));
  poner('p.direccion', direccionFicha(antes), direccionFicha(ahora));
  return n;
}

/* Tramos del dibujo ↔ filas de la ficha (Distancia): ver distanciaFicha en js/tramos.js. En TGyFV el tramo «Inversor - TFV»
   de la ficha es el del inversor al TGyFV; con SmartGuard, «TG - Empalme» es el del SmartGuard al empalme. */

/* Datos del proyecto con la prioridad de arriba.
     f(id)       · valor de la ficha ya limpio (null si está vacío); fila(id) · su fila en la ficha
     kwp, nMod, nStr · del dibujo (o de la ficha si todavía no hay paneles dibujados)
     diferencias · [{ k, n, ficha, dibujo, u, fila }] mismo dato con valor distinto en ficha y dibujo */
export function datosProyecto(p, R = calcular(p), SI = calcStrings(p, R)) {
  const F = valoresFicha(p);
  const f = id => { const c = F?.crudo.get(id); return c && !c.error && !vacio(c.valor) ? c.valor : null; };
  const fila = id => F?.crudo.get(id)?.fila ?? null;
  const celda = id => F?.dic.campos.find(c => c.id === id)?.celdaInfo || null;
  const hayDibujo = R.n > 0;
  const strs = SI.lista.filter(x => x.n);
  const dib = { kwp: R.kwp, nMod: R.n, nStr: strs.length };
  const fFicha = { kwp: num(f('POTENCIA Peak')), nMod: num(f('Módulos totales')), nStr: F ? [...F.crudo.values()].filter(c => /^MÓDULOS string /.test(c.id) && num(c.valor) > 0).length : 0 };
  const diferencias = [];
  if (F && hayDibujo) {
    const dif = (k, n, a, b, u, id, dec = 2) => { if (!isNaN(a) && a > 0 && Math.abs(a - b) > (dec ? .005 : .5)) diferencias.push({ k, n, ficha: dec ? f2(a) : String(a), dibujo: dec ? f2(b) : String(b), u, fila: fila(id), celda: celda(id), id }); };
    dif('kwp', 'potencia peak', fFicha.kwp, dib.kwp, 'kWp', 'POTENCIA Peak');
    dif('nMod', 'módulos totales', fFicha.nMod, dib.nMod, 'módulos', 'Módulos totales', 0);
    if (fFicha.nStr && strs.length) dif('nStr', 'cantidad de strings', fFicha.nStr, dib.nStr, 'strings', 'MÓDULOS string A.1.1', 0);
    strs.forEach(x => {
      dif('mod:' + x.nombre, `módulos del string ${x.nombre}`, num(f('MÓDULOS string ' + x.nombre)), x.n, 'módulos', 'MÓDULOS string ' + x.nombre, 0);
      if (x.largo > 0) dif('largo:' + x.nombre, `largo del string ${x.nombre}`, num(f('LARGO string ' + x.nombre)), x.largo, 'm', 'LARGO string ' + x.nombre, 0);
    });
    calcCA(p).tramos.forEach(t => { const id = distanciaFicha(t.id); if (id && t.largo > 0) dif('tramo:' + t.id, `distancia ${t.nombre}`, num(f(id)), Math.round(t.largo), 'm', id, 0); });
  }
  return {
    hayFicha: !!F, hayDibujo, f, fila, celda, dib, diferencias,
    /* valor de una propiedad del DWG tal como la escribe la macro (p. ej. calibres AWG ya en mm²: «8,37») */
    v: k => { const x = F?.valores[k]; return vacio(x) ? null : x; },
    kwp: hayDibujo || isNaN(fFicha.kwp) ? dib.kwp : fFicha.kwp,
    nMod: hayDibujo || isNaN(fFicha.nMod) ? dib.nMod : fFicha.nMod,
    nStr: hayDibujo ? dib.nStr : (fFicha.nStr || dib.nStr)
  };
}

/* Tramos para las filas {TRAMO …} de las tablas del informe (RESUMEN CANALIZACIÓN, DISTANCIAS): primero Paneles – Inversor
   (el string más largo), luego los de la configuración del sistema. Cada uno: { id, n, calibre, ducto, distancia } (null = «----»).
   Calibre: el de la ficha (ya en mm² si es AWG) o el de defecto del tramo; ducto: diámetro A de la ficha o 32 (EMT, como en los planos). */
export function tramosInforme(p, R = calcular(p), SI = calcStrings(p, R)) {
  const F = valoresFicha(p), v = k => { const x = F?.valores[k]; return vacio(x) ? null : String(x); };
  const ca = calcCA(p), d2 = x => x == null ? null : String(Math.round(x * 100) / 100).replace('.', ',');
  const largoStr = Math.max(0, ...SI.lista.map(x => x.largo || 0));
  const out = [{ id: 'str', n: 'Paneles – Inversor', calibre: v('Conductor UG - Inversor Calibre') ?? (SI.lista.length ? String(Math.max(...SI.lista.map(x => x.seccion || 6))).replace('.', ',') : '6'), ducto: v('Ducto UG - Inversor Diámetro A (exterior)') ?? '32',
    distancia: largoStr > 0 ? String(Math.round(largoStr)) : v('Conductor UG - Inversor A Distancia') }];
  for (const t of ca.tramos) {
    const D = TRAMOS[t.id], fr = D.ficha || D.cond, dist = distanciaFicha(t.id);
    out.push({ id: t.id, n: t.nombre, calibre: (D.dwg && v(`${D.dwg} Calibre fase`)) || d2(D.S), ducto: (fr && v(`Ducto ${fr} Diámetro A (exterior)`)) ?? '32',
      distancia: t.largo > 0 ? String(Math.round(t.largo)) : dist ? v(dist) : null });
  }
  return out;
}

/* Valores de los {Campos} del informe con la misma regla: lo que se cuenta en el dibujo pisa a la ficha */
export function valoresInforme(p, R = calcular(p), SI = calcStrings(p, R)) {
  const F = valoresFicha(p), out = { ...(F?.valores || {}) };
  // el campo y sus nombres de propiedad del DWG (los que escribe la macro) llevan el mismo valor
  const poner = (id, v) => { out[id] = v; (F?.dic.campos.find(c => c.id === id)?.macro || []).forEach(m => { if (!m.condicion) out[m.propiedad] = v; }); };
  if (R.n > 0) {
    poner('POTENCIA Peak', f2(R.kwp)); poner('Módulos totales', String(R.n));
    SI.lista.filter(x => x.n).forEach(x => {
      poner('MÓDULOS string ' + x.nombre, String(x.n)); poner('POTENCIA string ' + x.nombre, f2(x.pw / 1000));
      if (x.largo > 0) poner('LARGO string ' + x.nombre, String(Math.round(x.largo)));
    });
    calcCA(p).tramos.forEach(t => { const id = distanciaFicha(t.id); if (id && t.largo > 0) poner(id, String(Math.round(t.largo))); });
  }
  return out;
}
