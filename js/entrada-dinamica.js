/* ==========================================================================
   Entrada dinámica para los editores de dibujo en mm (editor de detalles y unilineal), igual que la de la planta
   (js/editor.js) y la de AutoCAD:
   mientras se dibuja, junto al cursor hay dos casillas, Largo y Ángulo. Escribir un número va al largo; Tab pasa al
   ángulo y Mayús+Tab vuelve. Lo escrito queda fijo (candado amarillo) y el cursor solo elige lo que falta: con el largo
   fijo, la dirección; con el ángulo fijo, hasta dónde llega. Enter pone el punto; Enter sin nada escrito termina la
   línea; Esc suelta lo escrito (y si no hay nada, cancela). En el rectángulo son Ancho y Alto; en el círculo, Radio.
   El ángulo es el de AutoCAD: 0° a la derecha y positivo en contra del reloj (con la Y del dibujo hacia abajo).

   Uso:
     const dyn = entradaDinamica({
       host: () => elemento donde va la casilla (dentro del <dialog> si el editor está en uno),
       tipo: () => 'polar' | 'rect' | 'circ' | null (null: no se está dibujando),
       base: () => punto anterior [x, y] en unidades del dibujo,
       cursor: () => punto del cursor (ya enganchado / con orto), pantalla: () => [clientX, clientY],
       unidad: 'mm', f: unidades del dibujo por unidad escrita (1 si el dibujo está en mm),
       alCambiar(), alConfirmar(q), alTerminar(), alCancelar(), foco()
     });
     dyn.punto(q)   → el punto con lo escrito aplicado (usarlo en el clic y en la vista previa)
     dyn.actualizar() → muestra/esconde y mueve la casilla (llamarlo al mover el mouse y al cambiar de herramienta)
     dyn.tecla(ev)  → true si la tecla era para la casilla (número, Tab, Enter o Esc con algo escrito)
     dyn.limpiar()  → suelta lo escrito (después de poner cada punto)
   ========================================================================== */
import { parseNum } from './util.js';
import { anguloDe, dirDe, puntoPolar } from './lados.js';

const CAMPOS = { polar: [['Largo', 'u'], ['Ángulo', '°']], rect: [['Ancho', 'u'], ['Alto', 'u']], circ: [['Radio', 'u']] };
const NUM = /^-?[\d.,]+$/;
const txtNum = (v, d) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');

export function entradaDinamica(o) {
  const unidad = o.unidad || 'mm', f = o.f || 1;
  const D = { v: [null, null], act: 0, el: null, k: null };
  const fijo = () => D.v[0] != null || D.v[1] != null;

  function punto(q) {
    const k = o.tipo(), b = k && o.base();
    if (!k || !b || !q || !fijo()) return q;
    const [v0, v1] = D.v;
    if (k === 'rect') { const sx = Math.sign(q[0] - b[0]) || 1, sy = Math.sign(q[1] - b[1]) || 1;
      return [v0 != null ? b[0] + sx * v0 * f : q[0], v1 != null ? b[1] + sy * v1 * f : q[1]]; }
    if (v0 == null && (k === 'circ' || v1 == null)) return q;
    const ang = k === 'polar' && v1 != null ? v1 : Math.hypot(q[0] - b[0], q[1] - b[1]) > 1e-9 ? anguloDe(b, q) : 0, u = dirDe(ang);
    const L = v0 != null ? v0 * f : Math.max(0, (q[0] - b[0]) * u[0] + (q[1] - b[1]) * u[1]);   // ángulo fijo: hasta la proyección del cursor
    return puntoPolar(b, L, ang);
  }

  function crear(k) {
    D.el?.remove();
    const el = document.createElement('div'); el.className = 'dyn-in'; el.dataset.k = k; D.k = k;
    el.innerHTML = CAMPOS[k].map(([n, u], i) => `<label class="dyn-f"><span>${n}</span><input data-i="${i}" inputmode="decimal" autocomplete="off" spellcheck="false"><em>${u === 'u' ? unidad : u}</em></label>`).join('');
    (o.host() || document.body).appendChild(el);
    el.addEventListener('input', ev => {
      const inp = ev.target, i = +inp.dataset.i, txt = inp.value.trim(), n = parseNum(txt), esAng = i === 1 && D.k === 'polar';
      inp._tipeado = true;
      const vale = n != null && NUM.test(txt) && (esAng || n > 0);
      D.v[i] = vale ? (esAng ? ((n % 360) + 360) % 360 : n) : null;   // vacío o a medio escribir: sin candado
      o.alCambiar?.(); actualizar();
    });
    el.addEventListener('focusout', ev => { ev.target._tipeado = false; });
    el.addEventListener('keydown', ev => {
      ev.stopPropagation();
      const inp = ev.target, i = +inp.dataset.i, n = CAMPOS[D.k].length;
      if (ev.key === 'Tab') { ev.preventDefault(); enfocar((i + (ev.shiftKey ? -1 : 1) + n) % n); }
      else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (fijo()) confirmar(); else { volver(); o.alTerminar?.(); } }
      else if (ev.key === 'Escape') { ev.preventDefault(); if (fijo()) { limpiar(); volver(); o.alCambiar?.(); actualizar(); } else { volver(); o.alCancelar?.(); } }
    });
    D.el = el; return el;
  }
  const volver = () => { if (D.el?.contains(document.activeElement)) document.activeElement.blur(); o.foco?.(); };

  function actualizar() {
    const k = o.tipo(), b = k && o.base(), q = o.cursor(), sp = o.pantalla();
    if (!k || !b) { D.v = [null, null]; D.act = 0; if (D.el) D.el.hidden = true; return; }
    if (!q || !sp) { if (D.el) D.el.hidden = true; return; }
    let el = D.el; if (!el || !el.isConnected || D.k !== k) el = crear(k);
    const vivo = k === 'rect' ? [Math.abs(q[0] - b[0]) / f, Math.abs(q[1] - b[1]) / f].map(v => txtNum(v, 1))
      : [txtNum(Math.hypot(q[0] - b[0], q[1] - b[1]) / f, 1), txtNum(Math.hypot(q[0] - b[0], q[1] - b[1]) > 1e-9 ? anguloDe(b, q) : 0, 1)];
    el.querySelectorAll('input').forEach(inp => {
      const i = +inp.dataset.i, lock = D.v[i] != null, foco = document.activeElement === inp, fl = inp.closest('.dyn-f');
      fl.classList.toggle('lock', lock); fl.classList.toggle('act', foco || (D.act === i && !el.contains(document.activeElement)));
      if (foco && inp._tipeado) return;
      inp.value = lock ? txtNum(D.v[i], 2) : vivo[i];
      if (foco) inp.select();
    });
    el.hidden = false;
    el.style.left = Math.min(sp[0] + 20, innerWidth - el.offsetWidth - 6) + 'px';
    el.style.top = Math.min(sp[1] + 20, innerHeight - el.offsetHeight - 6) + 'px';
  }

  /* Foco en una casilla; con «ch» empieza a escribir ahí (la tecla que se apretó en el dibujo) */
  function enfocar(i, ch) {
    actualizar(); const inp = D.el?.querySelector(`input[data-i="${i}"]`) || D.el?.querySelector('input'); if (!inp) return;
    D.act = +inp.dataset.i; inp.focus();
    if (ch != null) { inp.value = ch; inp._tipeado = true; inp.dispatchEvent(new Event('input', { bubbles: true })); }
    else { inp._tipeado = false; inp.select(); }
    actualizar();
  }
  function confirmar() {
    const q = punto(o.cursor()); limpiar(); volver();
    if (q) o.alConfirmar(q);
    actualizar();
  }
  function limpiar() { D.v = [null, null]; D.act = 0; }

  /* Teclas que llegan con el foco en el dibujo */
  function tecla(ev) {
    if (!o.tipo() || !o.base() || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    if (ev.key === 'Tab') { enfocar(ev.shiftKey ? 0 : (D.act === 0 ? 1 : 0)); return true; }
    if (/^[\d.,-]$/.test(ev.key)) { enfocar(D.act, ev.key); return true; }
    if (ev.key === 'Enter' && fijo()) { confirmar(); return true; }
    if (ev.key === 'Escape' && fijo()) { limpiar(); o.alCambiar?.(); actualizar(); return true; }
    return false;
  }

  return { punto, actualizar, tecla, limpiar, fijo };
}
