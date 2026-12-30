/* ==========================================================================
   Revisión de los datos del unilineal: contradicciones que no se ven a simple
   vista (dentro de la ficha, entre la ficha y el inversor, y entre los datos y
   el dibujo). Solo avisa: nunca cambia un dato.

   inconsistencias(p, R, SI) → [{ t: texto, celda, paso }]
     celda · campo de Campos Autocad donde se arregla;  paso · paso del editor
   Los datos que están a la vez en la ficha y en el dibujo con otro valor los
   da datosProyecto().diferencias (js/fuente-datos.js).
   ========================================================================== */
import { calcular, calcStrings, calcCA } from './geom.js';
import { datosProyecto, campoFicha, textoDato, vacio } from './fuente-datos.js';
import { TRAMOS } from './tramos.js';

const n1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
/* Número suelto o con unidad: 40 · «40 A» · «2x40» → 40 */
export const amperes = v => { if (typeof v === 'number') return v; const s = String(v ?? '').trim(), m = /(\d+(?:[.,]\d+)?)\s*A\b/i.exec(s) || /[xX×]\s*(\d+(?:[.,]\d+)?)/.exec(s) || /^(\d+(?:[.,]\d+)?)$/.exec(s); return m ? Number(m[1].replace(',', '.')) : NaN; };
const miliamperes = v => { const m = /(\d+(?:[.,]\d+)?)\s*mA\b/i.exec(String(v ?? '')); return m ? Number(m[1].replace(',', '.')) : NaN; };

export function inconsistencias(p, R = calcular(p), SI = calcStrings(p, R)) {
  const out = [], DP = datosProyecto(p, R, SI), f = DP.f, ca = calcCA(p), T = ca.T, inv = SI.inv, cant = p.cantInv || 1, L = p.lamina || {};
  const av = (t, id = null, paso = null) => out.push({ t, celda: id ? campoFicha(id).celda || null : null, paso });

  /* --- El dibujo --- */
  if (SI.sinString) av(`${SI.sinString} ${SI.sinString === 1 ? 'panel dibujado no está en ningún string' : 'paneles dibujados no están en ningún string'}: el unilineal no los cuenta en los strings.`, null, 'strings');
  const vacios = SI.lista.filter(x => !x.n).map(x => x.nombre);
  if (vacios.length && R.n) av(`${vacios.length === 1 ? 'El string' : 'Los strings'} ${vacios.join(', ')} ${vacios.length === 1 ? 'no tiene' : 'no tienen'} paneles.`, null, 'strings');
  const base = p._base || p, cuentas = [base, ...(base.hojas || [])].map(h => (h.equipos || []).filter(e => e.k === 'inv').length + (h.muro?.items || []).filter(i => i.k === 'inv').length);
  const maxHoja = Math.max(0, ...cuentas), total = cuentas.reduce((a, b) => a + b, 0);
  if (maxHoja > cant || (total > 0 && total < cant)) av(`El proyecto tiene ${cant} ${cant === 1 ? 'inversor' : 'inversores'}, pero en el dibujo hay ${maxHoja > cant ? maxHoja : total}.`, null, 'equipos');
  if (!DP.hayFicha) return out;

  /* --- Dentro de la ficha: el modelo de la protección dice una cosa y su capacidad otra --- */
  const prots = [['PROT GRAL', 'interruptor general'], ['PROT AUT FV', 'interruptor FV'], ['PROT DIF FV', 'diferencial FV'], ...(T.ev ? [['PROT AUT SAVE', 'interruptor del cargador'], ['PROT DIF SAVE', 'diferencial del cargador']] : [])];
  for (const [pre, n] of prots) {
    const mod = f(`${pre} Modelo`), cap = amperes(f(`${pre} Capacidad`)), am = typeof mod === 'string' ? amperes(/\d\s*A\b/i.test(mod) ? mod : '') : NaN;
    if (am > 0 && cap > 0 && am !== cap) av(`El ${n} dice modelo «${mod}», pero capacidad ${n1(cap)} A. En el plano sale ${n1(cap)} A.`, `${pre} Capacidad`);
    const mm = miliamperes(mod), fu = Number(f(`${pre} Corriente máxima de fuga`));
    if (mm > 0 && fu > 0 && mm !== fu) av(`El ${n} dice modelo «${mod}», pero fuga ${n1(fu)} mA.`, `${pre} Corriente máxima de fuga`);
  }

  /* --- Protecciones, conductores y empalme contra el inversor --- */
  if (!T.soloEV) {
    const iac = inv.iac || ca.I / cant, iTot = iac * cant, kw = inv.kw * cant, modelo = `${cant > 1 ? cant + ' × ' : ''}${inv.modelo}`;
    const fv = amperes(vacio(L.disyuntor) ? f('PROT AUT FV Capacidad') : L.disyuntor), dif = amperes(vacio(L.diferencial) ? f('PROT DIF FV Capacidad') : L.diferencial), gral = amperes(f('PROT GRAL Capacidad'));
    if (fv > 0 && fv < iac) av(`El interruptor FV (${n1(fv)} A) es menor que la corriente máxima del inversor ${inv.modelo} (${n1(iac)} A).`, 'PROT AUT FV Capacidad');
    if (dif > 0 && fv > 0 && dif < fv) av(`El diferencial FV (${n1(dif)} A) es menor que el interruptor FV (${n1(fv)} A).`, 'PROT DIF FV Capacidad');
    if (!T.offgrid) {
      if (gral > 0 && gral < iTot) av(`El interruptor general (${n1(gral)} A) es menor que la corriente máxima de ${modelo} (${n1(iTot)} A).`, 'PROT GRAL Capacidad');
      const emp = amperes(vacio(L.empProt) ? f('EMPALME Protección') : L.empProt), kE = amperes(vacio(L.empPot) ? f('EMPALME Potencia nominal') : L.empPot);
      if ((emp > 0 && emp < iTot) || (kE > 0 && kE < kw)) av(`El empalme (${[kE > 0 ? n1(kE) + ' kW' : '', emp > 0 ? n1(emp) + ' A' : ''].filter(Boolean).join(', ')}) es menor que ${modelo} (${n1(kw)} kW, ${n1(iTot)} A): confirma si hubo aumento de potencia o si la inyección está limitada.`, 'EMPALME Protección');
    }
    for (const t of ca.tramos.filter(x => x.fuente === 'inv')) {
      const D = TRAMOS[t.id], tr = D.ficha || D.cond; if (!tr) continue;
      const im = amperes(f(`Conductor ${tr} Capacidad`)), alEmpalme = /^(tg|sg)-/.test(t.id), pr = alEmpalme ? gral : fv;
      if (im > 0 && pr > 0 && pr > im) av(`${t.nombre}: el conductor aguanta ${n1(im)} A y su interruptor es de ${n1(pr)} A.`, `Conductor ${tr} Calibre fase`);
    }
  }

  /* --- Datos que nadie escribió: el plano sale con un valor supuesto --- */
  for (const t of ca.tramos) {
    const D = TRAMOS[t.id], tr = D.ficha || D.cond; if (!tr) continue;
    const sinCal = D.dwg && D.S && !DP.v(`${D.dwg} Calibre fase`), sinDuc = !f(`Ducto ${tr} Subtramo A (exterior)`);
    if (sinCal || sinDuc) av(`${t.nombre}: la ficha no trae ${[sinCal && 'el conductor', sinDuc && 'los ductos'].filter(Boolean).join(' ni ')}; en el plano sale ${[sinCal && textoDato(D.S) + ' mm²', sinDuc && 'Ø32'].filter(Boolean).join(' y ')} supuesto.`, sinCal ? `Conductor ${tr} Calibre fase` : `Ducto ${tr} Subtramo A (exterior)`);
  }
  if (!T.soloEV) for (const [pre, k, n] of [['PROT AUT FV', 'disyuntor', 'el interruptor FV'], ['PROT DIF FV', 'diferencial', 'el diferencial FV'], ['PROT GRAL', null, 'el interruptor general']])
    if (vacio(f(`${pre} Capacidad`)) && (!k || vacio(L[k]))) av(`La ficha no trae ${n}; en el plano sale uno calculado.`, `${pre} Capacidad`);

  const nT = Object.keys(p.uni?.textos || {}).length;
  if (nT) av(`${nT} ${nT === 1 ? 'texto del unilineal está escrito a mano y no cambia' : 'textos del unilineal están escritos a mano y no cambian'} con los datos (lista abajo, «Textos cambiados a mano»).`);
  return out;
}
