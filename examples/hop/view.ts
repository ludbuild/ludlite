import { randomStream } from "../../src/core/index.js";
import type { ReadonlyState } from "../../src/core/index.js";
import { flagpole, glow, height, line, oval, pine, scenery, shape, width } from "../paint.js";
import type { Brush } from "../paint.js";
import { floor, goal, islands } from "./rules.js";
import type { Hop } from "./rules.js";

function coast(c: Brush) {
  const rand = randomStream(44);
  const sky = c.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#355a87"); sky.addColorStop(0.36, "#eb957d");
  sky.addColorStop(0.61, "#ffdd99"); sky.addColorStop(0.611, "#678795"); sky.addColorStop(1, "#162a47");
  c.fillStyle = sky; c.fillRect(0, 0, width, height);
  glow(c, 606, 209, 195, "#ffc575dc");
  oval(c, 606, 209, 77, 77, "#ffedb6");
  for (let i = 0; i < 60; i++) {
    const x = rand() * width, y = rand() * 190 + 15, w = 7 + rand() * 65;
    oval(c, x, y, w, w * 0.07, "#ffe4ba3a");
  }
  for (let i = 0; i < 4; i++) {
    const bottom = 288 + i * 17;
    const points = [0, bottom];
    for (let x = 0; x <= width; x += 12) {
      const mountain = Math.sin(x / 76 + i) * 0.45 + Math.cos(x / 124 - 2.7 * i) * 0.35;
      points.push(x, bottom - Math.max(0, (0.88 + mountain) * (78 - i * 12)) + rand() * 11);
    }
    shape(c, ["#cd7271", "#a46773", "#6e5876", "#3c4b66"][i]!, ...points, width, bottom);
  }
  for (let i = 0; i < 180; i++) {
    const x = rand() * width, y = 341 + rand() * 193;
    line(c, Math.abs(x - 612) < 54 ? "#ffd68979" : "#eee3ca29", 2, x, y, x + 6 + rand() * 22, y);
  }
  for (const [a, b] of islands) {
    for (let x = a + 25; x < b - 18; x += 24) {
      const h = rand() * 1.9 + 0.9;
      if (x > 721 || x < 45 || (x > 365 && x < 432)) pine(c, x, floor - 3, h);
    }
    shape(c, "#192e43", a, floor, a + 18, 445, a + 9, 540, b - 18, 540, b - 11, 435, b, floor);
    for (let x = a + 22; x < b - 23; x += 22) {
      const h = rand() * 95 + 25;
      shape(c, "#334052", x, floor + 8, x + 22, floor + 12, x + 16, floor + h, x + 3, floor + h + 20);
      shape(c, "#2c374a", x, floor + 25, x + 8, floor + 27, x + 3, floor + h);
    }
    c.fillStyle = "#316255"; c.fillRect(a, floor, b - a, 14);
    c.fillStyle = "#dfb657"; c.fillRect(a, floor, b - a, 6);
    for (let x = a + 5; x < b - 6; x += 5) {
      line(c, "#e9bf64", 2, x, floor + 1, x + 4, floor - rand() * 7);
      if (rand() > 0.6) line(c, "#67935b", 4, x, floor + 10, x - 2, floor + 14 + rand() * 17);
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = 396 + i * 17, y = 118 - Math.sin(i * 0.7) * 18;
    line(c, "#5b4255", 2, x - 6, y - 3, x, y, x + 6, y - 4);
  }
}

export function hopArt(c: Brush) {
  const sky = scenery(c, coast);
  return (s: ReadonlyState<Hop>, tick: number, inspect: boolean) => {
    c.drawImage(sky, 0, 0, width, height);
    flagpole(c, goal, floor, tick);
    c.save();
    c.translate(s.x, s.y);
    if (s.left && !s.right) c.scale(-1, 1);
    const stride = s.y === floor && (s.left || s.right) ? Math.sin(tick * 0.52) * 5 : 0;
    if (s.y <= floor && islands.some(([a, b]) => s.x >= a && s.x <= b))
      oval(c, 1, floor - s.y, 18 / (1 + (floor - s.y) / 130), 4, "#19283480");
    const scarf = Math.sin(tick * 0.2) * 4;
    shape(c, "#c44438", -4, -30, -34, -32 + scarf, -26, -26, -32, -23 + scarf, -4, -22);
    line(c, "#1e2535", 7, -5, -14, -6 - stride, -3, -1 - stride, -3);
    line(c, "#1e2535", 7, 4, -14, 5 + stride, -3, 10 + stride, -3);
    oval(c, 0, -20, 12, 13, "#f6b338");
    shape(c, "#b65b27", -15, -26, -7, -26, -7, -12, -15, -13);
    oval(c, 0, -37, 16, 15, "#fff2c0");
    oval(c, 5, -36, 12, 9, "#17283d");
    oval(c, 5, -38, 2, 3, "#95f7d5"); oval(c, 13, -38, 2, 3, "#95f7d5");
    line(c, "#ed6436", 6, -12, -25, 8, -25);
    c.restore();
    if (inspect) {
      c.strokeStyle = "#f7ffe3"; c.lineWidth = 1;
      c.strokeRect(s.x - 16, s.y - 52, 32, 52);
      line(c, "#95f7d5", 2, 0, s.apex, width, s.apex);
      for (const [a, b] of islands) line(c, "#95f7d5", 3, a, floor, b, floor);
    }
  };
}
