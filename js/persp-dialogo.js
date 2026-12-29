/* Ventana para marcar los mismos 4 puntos en la foto del techo y en la otra foto, con los paneles a la vista */
import { esc, ic, dist } from './util.js';
import { calcular } from './geom.js';
import { cargarImg, dibujar } from './render.js';
import { errorPuntos, hojaTecho } from './perspectiva.js';
import { listaHojas, vistaHoja } from './hojas.js';

const conPaneles = v => v.img && (v.roofs.some(r => r.closed) || (v.figPaneles || []).length);
/* Hojas de las que se pueden traer paneles a la hoja abierta */
export const fuentes = (P, hojaId) => listaHojas(P).filter(h => h.id !== hojaId && conPaneles(vistaHoja(P, h.id)));

/* p = hoja abierta (vista). Devuelve en onListo el nuevo persp, o null si se quitaron todos los puntos */
export async function dialogoPerspectiva(p, hojaId, onListo) {
  const P = p._base || p, fs = fuentes(P, hojaId); if (!fs.length || !p.img) return;
  const X = { de: fs.some(f => f.id === (p.persp?.de || null)) && p.persp ? p.persp.de || null : fs[0].id, planos: JSON.parse(JSON.stringify(p.persp?.planos || [])), techo: null };
  X.techo = X.planos[0]?.techo || null;
  const d = document.createElement('dialog'); d.className = 'dlg dlg-persp';
  d.innerHTML = `<header><h2>Paneles en perspectiva</h2><p class="mut" data-guia></p></header>
    <div class="persp-ops">${fs.length > 1 ? `<label class="f"><span>Paneles de</span><select class="in" data-de>${fs.map(f => `<option value="${f.id || ''}" ${f.id === X.de ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select></label>` : ''}<label class="f" data-lt><span>Puntos para</span><select class="in" data-techo></select></label></div>
    <div class="persp-2"><figure><figcaption>Foto del techo</figcaption><canvas data-l="a"></canvas></figure><figure><figcaption>Foto en perspectiva</figcaption><canvas data-l="b"></canvas></figure></div>
    <footer class="row end"><span class="mut persp-ay">Rueda: acercar · arrastrar la foto: moverla · arrastrar un punto: corregirlo</span><span class="tb-sp"></span><button class="btn" data-a="borrar">${ic('trash', 14)} Borrar puntos</button><button class="btn" data-a="no">Cancelar</button><button class="btn pri" data-a="ok">Guardar</button></footer>`;
  document.body.appendChild(d); d.showModal();
  const $ = q => d.querySelector(q), L = { a: { c: $('[data-l=a]') }, b: { c: $('[data-l=b]') } };
  const src = () => vistaHoja(P, X.de), foto = l => l === 'a' ? src() : p;
  const plano = () => { let x = X.planos.find(z => (z.techo || null) === X.techo); if (!x) X.planos.push(x = { techo: X.techo, a: [], b: [] }); return x; };
  const buenos = () => X.planos.filter(x => !errorPuntos(x)).map(x => ({ techo: x.techo || null, a: x.a, b: x.b }));
  const prueba = new Proxy(p, { get: (t, k) => k === 'persp' ? { de: X.de, planos: buenos() } : k === 'panelReal' ? true : t[k] });
  let R = calcular(src());

  const caber = l => { const S = L[l], v = foto(l), W = S.c.clientWidth, H = S.c.clientHeight, k = Math.min(W / v.w, H / v.h); S.k0 = k; S.V = { k, ox: (v.w * k - W) / 2, oy: (v.h * k - H) / 2 }; };
  function pintar(l) {
    const S = L[l], c = S.c, dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; if (!W || !S.V) return;
    c.width = W * dpr; c.height = H * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (l === 'a') dibujar(g, src(), S.V, { R, capas: new Set(['foto', 'techos', 'paneles']), rotulos: false });
    else dibujar(g, prueba, S.V, { capas: new Set(['foto', 'paneles']), rotulos: false });
    const pts = plano()[l].map(q => [q[0] * S.V.k - S.V.ox, q[1] * S.V.k - S.V.oy]);
    if (pts.length > 1) { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); if (pts.length === 4) g.closePath(); g.lineWidth = 1.5; g.setLineDash([6, 4]); g.strokeStyle = '#FAB704'; g.stroke(); g.setLineDash([]); }
    pts.forEach((q, i) => {
      g.beginPath(); g.moveTo(q[0] - 7, q[1]); g.lineTo(q[0] + 7, q[1]); g.moveTo(q[0], q[1] - 7); g.lineTo(q[0], q[1] + 7); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.stroke(); g.lineWidth = 1.4; g.strokeStyle = '#FAB704'; g.stroke();
      g.beginPath(); g.arc(q[0] + 14, q[1] - 14, 10, 0, 7); g.fillStyle = '#FAB704'; g.fill(); g.fillStyle = '#082537'; g.font = '600 12px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, q[0] + 14, q[1] - 13.5);
    });
  }
  function guia() {
    const x = plano(), na = x.a.length, nb = x.b.length, e = errorPuntos(x), t = $('[data-guia]');
    t.classList.toggle('mal', !!e && e !== 'faltan');
    t.textContent = e === 'faltan' ? (na <= nb ? `Marca el punto ${na + 1} en la foto del techo (izquierda)${na ? '' : '. Sirven las esquinas, cumbreras o claraboyas que se vean en las dos fotos'}.` : `Marca el mismo punto ${nb + 1} en la foto en perspectiva (derecha).`)
      : e || 'Listo. Si los paneles no calzan, arrastra los puntos; mientras más separados estén, más exacto queda.';
    $('[data-a=ok]').disabled = !buenos().length && !p.persp;
  }
  const todo = () => { pintar('a'); pintar('b'); guia(); };
  function techos() {
    const v = src(), rs = v.roofs.filter(r => r.closed); if (X.techo && !rs.some(r => r.id === X.techo)) X.techo = null;
    $('[data-lt]').hidden = rs.length < 2;
    $('[data-techo]').innerHTML = `<option value="">Todos los techos (mismo plano)</option>${rs.map(r => `<option value="${r.id}" ${r.id === X.techo ? 'selected' : ''}>Solo Techo ${v.roofs.indexOf(r) + 1}</option>`).join('')}`;
  }
  $('[data-techo]').addEventListener('change', e => { X.techo = e.target.value || null; todo(); });
  $('[data-de]')?.addEventListener('change', async e => { X.de = e.target.value || null; X.planos = []; X.techo = null; R = calcular(src()); await cargarImg(src().img); techos(); caber('a'); todo(); });

  ['a', 'b'].forEach(l => {
    const S = L[l], c = S.c; let D = null;
    const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, aFoto = q => [(q[0] + S.V.ox) / S.V.k, (q[1] + S.V.oy) / S.V.k];
    const dentro = q => { const v = foto(l); return [Math.max(0, Math.min(v.w, q[0])), Math.max(0, Math.min(v.h, q[1]))]; };
    const iman = q => { if (l !== 'a') return q; const vs = src().roofs.filter(r => r.closed).flatMap(r => r.poly), m = vs.reduce((m, v) => dist(v, q) < dist(m, q) ? v : m, vs[0] || [1e9, 1e9]); return dist(m, q) * S.V.k < 9 ? [...m] : q; };   // se pega a las esquinas dibujadas del techo
    c.addEventListener('pointerdown', e => { if (e.button > 1 || !S.V) return; e.preventDefault(); const q = pos(e), ps = plano()[l], i = ps.findIndex(z => dist([z[0] * S.V.k - S.V.ox, z[1] * S.V.k - S.V.oy], q) < 13); D = { q, i: e.button ? -1 : i, ox: S.V.ox, oy: S.V.oy, movio: false, boton: e.button }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', e => { if (!D) return; const q = pos(e); if (!D.movio && dist(q, D.q) < 4) return; D.movio = true;
      if (D.i >= 0) { plano()[l][D.i] = iman(dentro(aFoto(q))); todo(); } else { S.V.ox = D.ox - (q[0] - D.q[0]); S.V.oy = D.oy - (q[1] - D.q[1]); pintar(l); } });
    c.addEventListener('pointerup', e => { if (D && !D.movio && D.i < 0 && !D.boton && plano()[l].length < 4) { const v = foto(l), z = aFoto(pos(e)); if (z[0] >= 0 && z[1] >= 0 && z[0] <= v.w && z[1] <= v.h) { plano()[l].push(iman(z)); todo(); } } D = null; });
    c.addEventListener('pointercancel', () => { D = null; });
    c.addEventListener('wheel', e => { e.preventDefault(); const q = pos(e), f = aFoto(q), k = Math.max(S.k0 * .7, Math.min(S.k0 * 25, S.V.k * Math.exp(-e.deltaY * .0015))); S.V = { k, ox: f[0] * k - q[0], oy: f[1] * k - q[1] }; pintar(l); }, { passive: false });
  });
  d.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'borrar') { X.planos = X.planos.filter(x => (x.techo || null) !== X.techo); todo(); return; }
    if (a === 'ok') { const b = buenos(); onListo(b.length ? { de: X.de, planos: b } : null); }
    d.close(); });
  const ro = new ResizeObserver(() => { caber('a'); caber('b'); todo(); });
  d.addEventListener('close', () => { ro.disconnect(); d.remove(); });
  await Promise.all([cargarImg(src().img), cargarImg(p.img)]);
  techos(); ro.observe($('.persp-2'));
}
