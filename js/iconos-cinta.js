/* Iconos de la barra superior: los comparten el editor (js/editor.js) y el editor de detalles (js/informe/editor-detalle.js) */
export const icTrazo = (dash, gr) => `<svg width="30" height="12" viewBox="0 0 30 12" aria-hidden="true"><path d="M1 6h28" stroke="currentColor" stroke-width="${[1.2, 2.2, 3.8][(gr || 1) - 1]}" ${dash ? 'stroke-dasharray="6 4"' : ''}/></svg>`;
export const icRelleno = k => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" ${k === 'solido' ? 'fill="currentColor" fill-opacity=".55"' : ''}/>${{ diag: '<path d="M1.5 9.5l8-8M1.5 14.5l13-13M6.5 14.5l8-8"/>', cruz: '<path d="M1.5 9.5l8-8M1.5 14.5l13-13M6.5 14.5l8-8M1.5 6.5l8 8M1.5 1.5l13 13M6.5 1.5l8 8"/>', horiz: '<path d="M1.5 5h13M1.5 8h13M1.5 11h13"/>' }[k] || ''}</svg>`;
const ICONO_FORMA = {
  linea: '<path d="M3 13L15 3"/>', flecha: '<path d="M3 13L14 4M9 4h5v5"/>', rect: '<rect x="2.5" y="3.5" width="13" height="9"/>',
  circ: '<circle cx="9" cy="8" r="5.5"/>', poly: '<path d="M3 12L5 3l7 1.5 3.5 6-6 3.5z"/>'
};
export const icForma = k => `<svg width="18" height="16" viewBox="0 0 18 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">${ICONO_FORMA[k]}</svg>`;
export const svgI = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
