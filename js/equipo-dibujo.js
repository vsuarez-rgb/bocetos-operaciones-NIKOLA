/* Partes comunes de los equipos dibujados como en los planos de AutoCAD: las usan render.js (hojas de siempre) y muro/motor.js (muro en «Dibujo») */

/* Colores que casi no se ven sobre papel blanco, más oscuros al imprimir */
export const colorPlot = c => ({ '#FFE14D': '#C9A800', '#FF3DFF': '#C000C0', '#00E5FF': '#0097A7', '#FFFFFF': '#222222', '#C9D3DB': '#6B7480' })[c] || c;

/* Logo de Huawei en líneas: 8 pétalos con centro en (cx, cy) y radio r */
export function logoHuawei(g, cx, cy, r, col, lw) {
  g.save(); g.strokeStyle = col; g.lineWidth = lw;
  for (let i = 0; i < 8; i++) {
    const a = (-168 + i * 22.3) * Math.PI / 180;
    g.save(); g.translate(cx, cy + r * .45); g.rotate(a + Math.PI / 2); g.beginPath(); g.ellipse(0, -r * .5, r * .13, r * .5, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  }
  g.restore();
}
