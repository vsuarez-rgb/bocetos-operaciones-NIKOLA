/* Paleta en degradé para elegir cualquier color: cuadro (intensidad y brillo), barra de tono, código y los últimos usados.
   La comparten la barra del editor y la del editor de detalles. Al soltar avisa con el evento «paleta» (detail = '#RRGGBB'). */
const CLAVE = 'nk-colores-ult', ES_HEX = /^#[0-9a-f]{6}$/i;
const lim = v => Math.max(0, Math.min(1, v));
export function hsvAHex(h, s, v) { const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }; return ('#' + f(5) + f(3) + f(1)).toUpperCase(); }
export function hexAHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  return [!d ? 0 : ((v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360, v ? d / v : 0, v];
}
/* «f80», «#ff8800»… → '#FF8800', o null */
export function leerHex(t) { let s = String(t || '').trim().replace(/^#/, ''); if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map(c => c + c).join(''); return ES_HEX.test('#' + s) ? ('#' + s).toUpperCase() : null; }
const ultimos = () => { try { const x = JSON.parse(localStorage.getItem(CLAVE) || '[]'); return Array.isArray(x) ? x.filter(c => ES_HEX.test(c)) : []; } catch (e) { return []; } };
function recordar(c) { try { localStorage.setItem(CLAVE, JSON.stringify([c, ...ultimos().filter(x => x !== c)].slice(0, 9))); } catch (e) { /* sin almacenamiento */ } }

let ult = null;   // { hex, hsv }: en grises y negro el código no guarda el tono, así no se pierde al volver a dibujar la barra
export function paletaHTML(color) {
  const hex = leerHex(color) || '#FFFFFF', [h, s, v] = ult?.hex === hex ? ult.hsv : hexAHsv(hex), U = ultimos();
  return `<div class="pal" data-hsv="${h},${s},${v}" style="--h:${h}"><div class="sb-dd-t">Otro color</div>
    <div class="pal-sv" title="Arrastra para elegir el color"><i style="left:${s * 100}%;top:${(1 - v) * 100}%;background:${hex}"></i></div>
    <input class="pal-h" type="range" min="0" max="359" value="${Math.round(h)}" aria-label="Tono">
    <div class="pal-c"><i class="pal-m" style="background:${hex}"></i><input class="in" data-hex value="${hex}" maxlength="7" spellcheck="false" aria-label="Código del color"></div>
    ${U.length ? `<div class="sb-dd-t">Últimos usados</div><span class="colores sb-cols">${U.map(c => `<button type="button" data-ult="${c}" aria-pressed="${c === hex}" style="--c:${c}" title="${c}"></button>`).join('')}</span>` : ''}</div>`;
}
const hsvDe = p => p.dataset.hsv.split(',').map(Number);
function mostrar(p, [h, s, v]) {
  const hex = hsvAHex(h, s, v), i = p.querySelector('.pal-sv i'); p.dataset.hsv = [h, s, v].join(); p.style.setProperty('--h', h);
  i.style.left = s * 100 + '%'; i.style.top = (1 - v) * 100 + '%'; i.style.background = p.querySelector('.pal-m').style.background = hex; p.querySelector('.pal-h').value = Math.round(h); p.querySelector('[data-hex]').value = hex;
}
function avisar(p) { const hsv = hsvDe(p), hex = hsvAHex(...hsv); ult = { hex, hsv }; recordar(hex); p.dispatchEvent(new CustomEvent('paleta', { bubbles: true, detail: hex })); }
if (typeof document !== 'undefined') {
  let D = null;
  const mover = ev => { const r = D.getBoundingClientRect(), p = D.closest('.pal'); mostrar(p, [hsvDe(p)[0], lim((ev.clientX - r.left) / r.width), 1 - lim((ev.clientY - r.top) / r.height)]); };
  document.addEventListener('pointerdown', ev => { const c = ev.button === 0 && ev.target.closest?.('.pal-sv'); if (!c) return; ev.preventDefault(); D = c; c.setPointerCapture(ev.pointerId); mover(ev); });
  document.addEventListener('pointermove', ev => { if (D) mover(ev); });
  document.addEventListener('pointerup', () => { if (!D) return; const p = D.closest('.pal'); D = null; avisar(p); });
  document.addEventListener('pointercancel', () => { D = null; });
  /* Desde blanco, gris o negro el tono solo no cambia nada: pasa al color vivo */
  document.addEventListener('input', ev => { if (!ev.target.matches('.pal-h')) return; const p = ev.target.closest('.pal'), [, s, v] = hsvDe(p), gris = s < .05 || v < .05; mostrar(p, [+ev.target.value, gris ? 1 : s, gris ? 1 : v]); });
  document.addEventListener('change', ev => {
    const p = ev.target.closest?.('.pal'); if (!p) return;
    if (ev.target.matches('[data-hex]')) { const c = leerHex(ev.target.value); if (!c) { mostrar(p, hsvDe(p)); return; } mostrar(p, hexAHsv(c)); }
    avisar(p);
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches?.('.pal [data-hex]')) { ev.preventDefault(); ev.target.blur(); } });
  document.addEventListener('click', ev => { const b = ev.target.closest?.('[data-ult]'); if (!b) return; const p = b.closest('.pal'); mostrar(p, hexAHsv(b.dataset.ult)); avisar(p); });
}
