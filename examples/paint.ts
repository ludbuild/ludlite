import { layer } from "../src/browser/index.js";

export type Brush = CanvasRenderingContext2D;
export type Ink = string | CanvasGradient;
export const width = 960, height = 540;
export const font = 'ui-monospace, "SF Mono", Consolas, "PingFang SC", sans-serif';

export function scenery(c: Brush, paint: (ctx: Brush) => void) {
  return layer(c.canvas.width, c.canvas.height, ctx => {
    ctx.scale(c.canvas.width / width, c.canvas.height / height);
    paint(ctx);
  });
}

export function oval(c: Brush, x: number, y: number, rx: number, ry: number, color: Ink) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

export function line(c: Brush, color: Ink, weight: number, ...points: number[]) {
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.stroke();
}

export function shape(c: Brush, color: Ink, ...points: number[]) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.closePath();
  c.fill();
}

export function glow(c: Brush, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  oval(c, x, y, r, r, g);
}

export function pine(c: Brush, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  oval(c, 1, 0, 10, 4, "#14394366");
  line(c, "#403f39", 3, 0, 0, 0, -13);
  for (let i = 0; i < 3; i++) {
    const d = -4 - i * 8, w = 10 - i * 2;
    shape(c, ["#103e43", "#155049", "#196158"][i]!, -w, d, 0, d - 19, w, d, 0, d + 3);
    shape(c, ["#348163", "#449b6b", "#7abd70"][i]!, -w, d, 0, d - 19, -1, d - 2);
  }
  c.restore();
}

export function flagpole(c: Brush, x: number, y: number, time: number) {
  line(c, "#17324b", 5, x, y, x, y - 78);
  line(c, "#fff1b0", 2, x, y, x, y - 78);
  oval(c, x, y - 78, 4, 4, "#ffd77b");
  const wave = Math.sin(time * 0.09) * 4;
  shape(c, "#ff7853", x, y - 75, x + 34, y - 63 + wave, x, y - 53);
  shape(c, "#fff6bb", x + 4, y - 70, x + 17, y - 64 + wave * 0.4, x + 4, y - 59);
}
