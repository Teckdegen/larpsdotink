/** An ink trace as an SVG path: flat when `shake` is 0, wild at 1. The same shape every time, so it never flickers. */
export function traceLine(shake: number, w: number, h: number, step = 3): string {
  let d = "";
  for (let x = 0; x <= w; x += step) {
    const near = Math.exp(-(((x - w * 0.3) / (w * 0.1)) ** 2)) + 0.85 * Math.exp(-(((x - w * 0.7) / (w * 0.12)) ** 2));
    const wild = Math.sin(x * 0.31) * 0.62 + Math.sin(x * 0.47 + 1.3) * 0.38;
    const y = h / 2 + Math.sin(x * 0.045) * h * 0.04 + near * wild * shake * h * 0.46;
    d += `${x ? "L" : "M"}${x} ${y.toFixed(1)}`;
  }
  return d;
}
