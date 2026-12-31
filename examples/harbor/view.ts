import { randomStream } from "../../src/core/index.js";
import type { ReadonlyState } from "../../src/core/index.js";
import { font, glow, height, line, oval, pine, scenery, shape, width } from "../paint.js";
import type { Brush } from "../paint.js";
import { pads, path, range } from "./rules.js";
import type { Harbor } from "./rules.js";

function island(c: Brush, x: number, y: number, size: number, forest: boolean) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  const rand = randomStream(Math.abs(x) + y * 99);
  const coast: number[] = [];
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, r = 46 + rand() * 9;
    coast.push(Math.sin(a) * r, Math.cos(a) * r * 0.79);
  }
  function terrace(scale: number, dy: number, color: string) {
    c.save(); c.translate(0, dy); c.scale(scale, scale); shape(c, color, ...coast); c.restore();
  }
  terrace(1.52, 10, "#25b8bd20");
  terrace(1.32, 10, "#1fb2b875");
  terrace(1.19, 10, "#7ce0cfa8");
  terrace(1.15, 10, "#29adac");
  terrace(1.04, 12, "#0a495b");
  terrace(1, 9, "#936749");
  terrace(1, 5, "#c08c55");
  terrace(1, 1, "#e6b66c");
  terrace(0.98, -2, "#ffdf91");
  terrace(0.87, -2, "#b3b557");
  terrace(0.85, -5, "#88b75b");
  terrace(0.79, -6, "#63a65e");
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2;
    const u = Math.sin(a) * (30 + 11 * rand()), v = Math.cos(a) * 27;
    oval(c, u, v - 5, 1.5 + rand(), 1.1, rand() > 0.65 ? "#f5dd75" : "#396f54");
  }
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const u = Math.sin(a) * 57, v = Math.cos(a) * 45 + 10;
    oval(c, u, v + 2, 7, 3, "#84dfc7");
    oval(c, u, v, 6, 3, "#265162");
    oval(c, u - 1, v - 2, 4, 2, "#6c9191");
  }
  pine(c, -29, -15, 0.81);
  pine(c, -19, -23, 1.05);
  pine(c, 31, 5, 0.68);
  if (forest) {
    for (let i = 0; i < 9; i++) pine(c, (rand() - 0.5) * 48, i * 5 - 27, 0.8 + rand() * 0.7);
  }
  c.restore();
}

function lighthouse(c: Brush) {
  c.save();
  c.translate(892, 307);
  oval(c, 2, 1, 24, 10, "#08374173");
  shape(c, "#132f40", -21, 0, -11, -66, 12, -66, 22, 0, 0, 8);
  shape(c, "#fff1c2", -18, -1, -10, -66, 10, -66, 19, 0, 0, 5);
  shape(c, "#ed5942", -16, -19, -14, -35, 14, -35, 17, -19, 0, -14);
  shape(c, "#ec6340", -12, -48, -10, -64, 10, -64, 12, -48, 0, -44);
  shape(c, "#3f325750", 4, -66, 10, -66, 19, 0, 0, 5);
  c.fillStyle = "#103044";
  c.fillRect(-4, -10, 8, 14);
  c.fillRect(-15, -80, 30, 18);
  c.fillStyle = "#ffdc67"; c.fillRect(-11, -78, 22, 14);
  line(c, "#213441", 5, -18, -62, 18, -62);
  shape(c, "#902d29", -19, -81, 0, -99, 19, -81);
  shape(c, "#ff8154", -19, -81, 0, -99, 3, -81);
  line(c, "#ffe285", 2, 0, -97, 0, -107);
  glow(c, 0, -70, 38, "#ffe17bbf");
  c.restore();
}

function map(c: Brush) {
  const sea = c.createLinearGradient(0, 0, 360, height);
  sea.addColorStop(0, "#11687a"); sea.addColorStop(0.52, "#124d68"); sea.addColorStop(1, "#0a364e");
  c.fillStyle = sea; c.fillRect(0, 0, width, height);
  const rand = randomStream(803);
  c.lineCap = "round";
  for (let i = 0; i < 620; i++) {
    const x = rand() * width, y = rand() * height;
    line(c, i % 4 ? "#68c4cb25" : "#64bacc55", 1 + rand(), x, y, x + 3 + rand() * 13, y);
  }
  for (let i = 0; i < 16; i++) {
    c.beginPath();
    for (let x = 0; x <= width; x += 6) c.lineTo(x, 37 * i + 17 * Math.sin(x * 0.013 + i * 0.3));
    c.lineWidth = 1.1; c.strokeStyle = "#88e4db0c"; c.stroke();
  }
  for (const [x, y, size] of [[18, 35, 2.55], [174, 38, 0.72], [516, -32, 2.25],
    [635, 45, 0.71], [977, 8, 1.84], [60, 573, 2.62], [160, 514, 0.66],
    [351, 536, 0.92], [823, 569, 2.4], [960, 468, 1.02]] as const) island(c, x, y, size, true);
  c.beginPath();
  for (const p of path) c.lineTo(p.x, p.y);
  c.lineWidth = 42; c.strokeStyle = "#03294051"; c.stroke();
  c.setLineDash([3, 12]); c.lineWidth = 3; c.strokeStyle = "#9ee6daaa"; c.stroke(); c.setLineDash([]);
  for (let i = 8; i < path.length; i += 27) {
    const p = path[i]!, next = path[i + 1]!;
    c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(next.y - p.y, next.x - p.x));
    line(c, "#bdf4df", 3, -4, -6, 3, 0, -4, 6); c.restore();
  }
  island(c, 906, 317, 1.35, false);
  lighthouse(c);
  for (const [x, y] of pads) island(c, x, y + 6, 1, false);
  for (const [x, y] of [[234, 112], [248, 99], [268, 114], [592, 374], [611, 357], [705, 78]] as const)
    line(c, "#f3f4d7dc", 2, x - 6, y - 3, x, y, x + 5, y - 4);
  c.save(); c.translate(62, 125);
  shape(c, "#073142ba", -62, -14, 38, -14, 47, 0, 38, 14, -62, 14);
  c.fillStyle = "#bcecdc"; c.font = "bold 12px " + font; c.fillText("01   N ↗", -37, 5); c.restore();
}

function boat(c: Brush, ship: ReadonlyState<Harbor["boats"][number]>) {
  c.save(); c.translate(ship.x, ship.y);
  c.rotate(ship.direction);
  if (ship.max >= 14) c.scale(1.25, 1.25);
  line(c, "#d1faffad", 2, -29, 11, -9, 6, -9, -6, -29, -11);
  oval(c, 1, 4, 19, 9, "#03273899");
  shape(c, "#391f2b", -15, -10, 9, -9, 21, 0, 9, 9, -15, 10);
  shape(c, "#aa523c", -13, -7, 9, -7, 17, 0, 8, 7, -13, 7);
  line(c, "#ffefa4", 2, -2, -9, -2, 9);
  shape(c, ship.hit ? "#fffff0" : "#ff694d", -3, -10, 6, -7, 8, 0, 5, 8, -3, 10, 0, 0);
  shape(c, "#ffca77", -11, 0, -5, -6, -5, 6);
  c.restore();
  c.fillStyle = "#16334d"; c.fillRect(ship.x - 14, ship.y - 20, 28, 4);
  c.fillStyle = "#ff946a"; c.fillRect(ship.x - 14, ship.y - 20, 28 * ship.hp / ship.max, 4);
}

export function harborArt(c: Brush) {
  const backdrop = scenery(c, map);
  return (s: ReadonlyState<Harbor>, hover: number, inspect: boolean) => {
    c.drawImage(backdrop, 0, 0, width, height);
    c.lineCap = "round";
    for (let i = 0; i < pads.length; i++) {
      const [x, y] = pads[i]!, t = s.towers[i]!;
      if (i === hover || (inspect && t.level)) {
        const radius = range(t.level || 1);
        oval(c, x, y, radius, radius, "#a8ffcf13");
        c.lineWidth = 1.5; c.strokeStyle = "#b6ffe994"; c.stroke();
      }
      oval(c, x, y + 5, 23, 21, "#123949ad");
      oval(c, x, y, 22, 21, i === hover ? "#fff6cc" : "#edcf90");
      oval(c, x, y, 19, 18, "#22404d");
      if (!t.level) {
        line(c, "#a3f4cb", 3, x - 6, y, x + 6, y);
        line(c, "#a3f4cb", 3, x, y - 6, x, y + 6);
      } else {
        const color = ["", "#88dabb", "#ffd67c", "#ff9874"][t.level]!;
        oval(c, x, y - 5, 15, 15, "#062335");
        oval(c, x, y - 8, 13, 12, color);
        c.save(); c.translate(x, y - 8); c.rotate(t.angle);
        line(c, "#113344", 12, 0, 0, 25, 0);
        line(c, color, 7, 0, 0, 24, 0);
        line(c, "#1d5360", 3, 21, -5, 21, 5);
        c.restore();
        if (t.wait >= 34 - 4 * t.level) {
          line(c, "#fff8b1aa", 3, x, y - 8, t.hit.x, t.hit.y);
          glow(c, t.hit.x, t.hit.y, 24, "#ffe474cc");
        }
        for (let k = 0; k < t.level; k++) oval(c, x + (k - (t.level - 1) / 2) * 7, y + 11, 2, 2, color);
      }
      oval(c, x - 25, y + 17, 10, 10, "#143444");
      c.fillStyle = "#f9eac8"; c.font = "bold 12px " + font; c.textAlign = "center";
      c.fillText(String(i + 1), x - 25, y + 21);
    }
    for (const ship of s.boats) {
      boat(c, ship);
      if (inspect) { c.strokeStyle = "#ffb6a4"; c.lineWidth = 1; c.strokeRect(ship.x - 14, ship.y - 10, 28, 20); }
    }
  };
}
