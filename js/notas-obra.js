/* ==========================================================================
   Notas de obra sugeridas (F8): salen solas de los datos del proyecto y se
   marcan con casillas en el panel del informe. Solo las marcadas se imprimen,
   con el campo {NOTAS DE OBRA} en cualquier texto del informe (la plantilla
   «Canalización y detalles» lo trae en su recuadro «INFORMACIÓN IMPORTANTE»).

   · Espacios libres del inversor (los del fabricante, de equipos-emat.js /
     catálogo) y la distancia inversor–tablero (ON 978).
   · Anclaje según la cubierta de cada techo (r.tipoTecho, paso Techos).
   · SmartGuard: grabar la prueba de conmutación.
   · Batería: dejar espacio para otra (sin marcar al principio).

   p.notasObra = { [id]: true | false } guarda lo que el usuario marcó o
   desmarcó; si no lo tocó, vale la marca de defecto de cada nota.
   ========================================================================== */
import { inversorDe } from './geom.js';
import { topologia } from './tramos.js';
import { hayEnMuro } from './muro/puente.js';

/* Tipos de cubierta (selector de cada techo) y el anclaje que lleva cada una */
export const CUBIERTAS = [
  ['mediterranea', 'Teja mediterránea'], ['zinc', 'Zinc / planchas metálicas'], ['asfaltica', 'Teja asfáltica'],
  ['chilena', 'Teja chilena (arcilla)'], ['cemento', 'Teja de cemento'], ['emballetado', 'Emballetado'], ['pv4', 'Plancha PV-4 (trapezoidal)'], ['losa', 'Losa']
];
export const ANCLAJE = {
  mediterranea: 'anclaje tipo L', zinc: 'anclaje tipo L', asfaltica: 'anclaje tipo L',
  chilena: 'perno doble hilo', cemento: 'perno doble hilo', emballetado: 'abrazadera SFS', pv4: 'soporte sobre la greca de la plancha', losa: 'lastre o anclaje químico'
};
const nombreCubierta = k => (CUBIERTAS.find(c => c[0] === k)?.[1] || k).replace(/ \(.*\)$/, '').toLowerCase();
const cm = mm => Math.round(mm / 10);

/* Notas sugeridas: [{ id, texto, def (marcada al principio), por (de dónde sale) }]
   y avisos del panel (lo que falta para sugerir otras): { notas, avisos } */
export function notasSugeridas(p) {
  const notas = [], avisos = [], T = topologia(p);
  const hayInv = (p.equipos || []).some(e => e.k === 'inv') || hayEnMuro(p, 'inv') || !!p.inversor;
  if (hayInv) {
    const I = inversorDe(p), L = I.libre || {};
    const lados = L.lados ? cm(L.lados) : 35, abajo = L.abajo ? cm(L.abajo) : null, arriba = L.arriba ? cm(L.arriba) : null;
    notas.push({ id: 'libre-muro', texto: `Mínimo ${lados} cm de distancia muro–inversor.`, def: true, por: L.lados ? `Espacio libre a los lados del ${I.modelo} (fabricante)` : 'Distancia de los emplazamientos de Ops (el inversor no tiene sus espacios en el catálogo)' });
    notas.push({ id: 'libre-tab', texto: `Mínimo ${lados} cm de distancia inversor–tablero.`, def: true, por: 'La misma holgura lateral del inversor, como en los emplazamientos del muro' });
    if (arriba || abajo) notas.push({ id: 'libre-vert', texto: `Dejar libres ${[arriba && `${arriba} cm sobre el inversor`, abajo && `${abajo} cm bajo el inversor`].filter(Boolean).join(' y ')}.`, def: true, por: `Espacio libre del ${I.modelo} (fabricante)` });
  }
  const techos = (p.roofs || []).filter(r => r.closed);
  const tipos = [...new Set(techos.map(r => r.tipoTecho).filter(Boolean))];
  tipos.forEach(k => notas.push({ id: 'anclaje-' + k, texto: `${tipos.length > 1 ? `Techo de ${nombreCubierta(k)}: f` : 'F'}ijar la estructura con ${ANCLAJE[k] || 'el anclaje que corresponda'}.`, def: true, por: `Cubierta: ${nombreCubierta(k)} (paso Techos)` }));
  const sinTipo = techos.filter(r => !r.tipoTecho).length;
  if (sinTipo) avisos.push(`${sinTipo === techos.length ? 'Los techos no tienen' : `${sinTipo} techo${sinTipo > 1 ? 's' : ''} sin`} tipo de cubierta: elígelo en el paso Techos para sugerir el anclaje.`);
  if (T.sg) notas.push({ id: 'sg', texto: 'Grabar la prueba de conmutación del SmartGuard y subirla al registro fotográfico de Nikola.', def: true, por: 'Configuración del sistema con SmartGuard' });
  if (T.bat) notas.push({ id: 'reserva', texto: 'Considerar espacio para otra batería.', def: false, por: 'Configuración del sistema con batería (marcar si se deja la reserva)' });
  return { notas, avisos };
}
export const marcada = (p, n) => (p.notasObra && p.notasObra[n.id] != null) ? !!p.notasObra[n.id] : n.def;
/* Texto del campo {NOTAS DE OBRA}: las marcadas, una por línea con viñeta (vacío si no hay ninguna) */
export const textoNotasObra = p => notasSugeridas(p).notas.filter(n => marcada(p, n)).map(n => '• ' + n.texto).join('\n');
