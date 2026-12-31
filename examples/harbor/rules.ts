import { actionsFor, integer, numberIn, randomStream } from "../../src/core/index.js";
import type { Game } from "../../src/core/index.js";

export const pads = [[122, 241], [261, 341], [404, 202], [523, 435], [662, 324], [784, 132]] as const;
export const cost = 60;
export const waves = [
  { count: 7, interval: 67, hull: 4, speed: 85 },
  { count: 10, interval: 50, hull: 7, speed: 102 },
  { count: 14, interval: 43, hull: 9, speed: 120 },
] as const;
export const defaults = { damage: 1, speed: 1 };
export const price = (level: number) => level === 0 ? cost : 35 + 15 * level;
export const range = (level: number) => 146 + 12 * level;

export type Point = { x: number; y: number };
const knots: Point[] = [
  { x: -35, y: 370 }, { x: 110, y: 370 }, { x: 234, y: 206 }, { x: 310, y: 212 },
  { x: 407, y: 346 }, { x: 492, y: 338 }, { x: 605, y: 194 }, { x: 709, y: 194 },
  { x: 805, y: 308 }, { x: 876, y: 308 },
];

function route() {
  const points = [{ ...knots[0]!, distance: 0 }];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[Math.max(0, i - 1)]!, b = knots[i]!, c = knots[i + 1]!, d = knots[Math.min(knots.length - 1, i + 2)]!;
    for (let j = 1; j <= 16; j++) {
      const t = j / 16;
      const sample = (k: keyof Point) => {
        const m = (c[k] - a[k]) * 0.5, n = (d[k] - b[k]) * 0.5;
        return b[k] + m * t + (3 * (c[k] - b[k]) - 2 * m - n + (2 * (b[k] - c[k]) + m + n) * t) * t * t;
      };
      const x = sample("x"), y = sample("y"), p = points.at(-1)!;
      points.push({ x, y, distance: p.distance + Math.hypot(x - p.x, y - p.y) });
    }
  }
  return points;
}

export const path = route();
interface Boat extends Point {
  hp: number; max: number; distance: number; index: number; direction: number; speed: number; hit: number;
}
interface Tower { level: number; wait: number; angle: number; hit: Point }
export interface Harbor {
  phase: "plan" | "wave" | "lost" | "won";
  wave: number; due: number; remaining: number; destroyed: number; gold: number; hp: number;
  boats: Boat[]; towers: Tower[]; tuning: typeof defaults; speeds: number[];
}

const act = actionsFor<Harbor>();
const pad = { slot: integer(0, pads.length - 1) };
const actions = {
  build: act("Build on empty slot 0..5", pad,
    (s, { slot }) => s.phase !== "lost" && s.phase !== "won" && s.gold >= cost && !s.towers[slot]!.level,
    (s, { slot }) => { s.towers[slot]!.level = 1; s.gold -= cost; }),
  upgrade: act("Upgrade an occupied slot 0..5", pad, (s, { slot }) => {
    const level = s.towers[slot]!.level;
    return (s.phase === "plan" || s.phase === "wave") && level > 0 && level < 3 && s.gold >= price(level);
  }, (s, { slot }) => {
    const tower = s.towers[slot]!;
    s.gold -= price(tower.level);
    tower.level++;
  }),
  wave: act("Start the next wave", {}, s => s.phase === "plan", s => {
    s.remaining = waves[s.wave]!.count;
    s.due = 1;
    s.wave++;
    s.phase = "wave";
  }),
  tune: act("Set damage and speed multipliers, 0.5..2 step 0.1",
    { damage: numberIn(0.5, 2, 0.1), speed: numberIn(0.5, 2, 0.1) },
    () => true, (s, args) => { s.tuning = { ...args }; }),
};

function move(b: Boat, dt: number) {
  if (b.hit > 0) b.hit--;
  b.distance += b.speed * dt;
  if (b.distance >= path.at(-1)!.distance) return false;
  while (path[b.index + 1]!.distance < b.distance) b.index++;
  const a = path[b.index]!, c = path[b.index + 1]!;
  const f = (b.distance - a.distance) / (c.distance - a.distance);
  b.x = a.x + f * (c.x - a.x);
  b.y = a.y + f * (c.y - a.y);
  b.direction = Math.atan2(c.y - a.y, c.x - a.x);
  return true;
}

function step(s: Harbor, dt: number) {
  const wave = waves[s.wave - 1]!;
  if (s.remaining && --s.due === 0) {
    const hp = wave.hull * (s.remaining === 1 ? 2 : 1);
    s.boats.push({ x: path[0]!.x, y: path[0]!.y, distance: 0, index: 0, hp, max: hp,
      speed: wave.speed * s.speeds[s.remaining - 1]!, direction: 0, hit: 0 });
    s.remaining--;
    s.due = wave.interval;
  }
  for (let i = s.boats.length - 1; i >= 0; i--) {
    if (!move(s.boats[i]!, dt * s.tuning.speed)) {
      s.boats.splice(i, 1);
      if (--s.hp === 0) { s.phase = "lost"; return; }
    }
  }
  for (let i = 0; i < pads.length; i++) {
    const tower = s.towers[i]!;
    if (!tower.level) continue;
    if (tower.wait > 0) tower.wait--;
    if (tower.wait > 0) continue;
    const [x, y] = pads[i]!;
    let target = -1, farthest = -1;
    for (let j = 0; j < s.boats.length; j++) {
      const b = s.boats[j]!;
      if ((b.x - x) ** 2 + (b.y - y) ** 2 <= range(tower.level) ** 2 && b.distance > farthest) {
        target = j;
        farthest = b.distance;
      }
    }
    if (target < 0) continue;
    const b = s.boats[target]!;
    tower.wait = 38 - 4 * tower.level;
    tower.angle = Math.atan2(b.y - y, b.x - x);
    tower.hit.x = b.x;
    tower.hit.y = b.y;
    b.hp -= tower.level * s.tuning.damage;
    b.hit = 5;
    if (b.hp <= 1e-7) {
      s.boats.splice(target, 1);
      s.gold += 9;
      s.destroyed++;
    }
  }
  if (!s.remaining && !s.boats.length) {
    s.phase = s.wave === waves.length ? "won" : "plan";
    for (const t of s.towers) t.wait = 0;
    s.gold += 30;
  }
}

export const harbor: Game<Harbor, typeof actions> = {
  id: "harbor/1",
  initial(seed) {
    const random = randomStream(seed);
    return {
      phase: "plan", wave: 0, remaining: 0, due: 0, gold: 150, hp: 5, destroyed: 0,
      tuning: { ...defaults }, speeds: Array.from({ length: Math.max(...waves.map(w => w.count)) }, () => 0.94 + random() * 0.12),
      boats: [], towers: pads.map(() => ({ level: 0, wait: 0, angle: -Math.PI / 4, hit: { x: 0, y: 0 } })),
    };
  },
  actions, step, active: s => s.phase === "wave",
  observe: s => ({
    state: s.phase, wave: s.wave, gold: s.gold, hp: s.hp, score: s.destroyed,
    complete: s.phase === "won", ships: s.boats.length, remaining: s.remaining,
    lead: s.boats[0] ? { x: s.boats[0].x, y: s.boats[0].y } : null,
    towers: s.towers.map((t, slot) => ({ slot, level: t.level, cost: t.level < 3 ? price(t.level) : null })),
    tuning: { ...s.tuning },
  }),
};
