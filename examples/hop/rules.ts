import { actionsFor, choice, flag } from "../../src/core/index.js";
import type { Game } from "../../src/core/index.js";

export const floor = 392;
export const islands = [[0, 252], [342, 550], [664, 960]] as const;
export const goal = 869;
const onIsland = (x: number) => islands.some(([start, end]) => x >= start && x <= end);

export interface Hop {
  x: number; y: number; vy: number; left: boolean; right: boolean; grace: number; buffer: number;
  phase: "ready" | "moving" | "won" | "fell";
  jumped: number; apex: number; landed: number; takeoff: number;
}

const act = actionsFor<Hop>();
const actions = {
  move: act("Set direction (left/right) and down (boolean)",
    { direction: choice("left", "right"), down: flag },
    (s, { direction, down }) => s.phase !== "won" && s.phase !== "fell" && s[direction] !== down,
    (s, { direction, down }) => { s[direction] = down; s.phase = "moving"; }),
  jump: act("Queue one jump for up to 6 ticks", {}, s => !s.buffer && s.phase !== "won" && s.phase !== "fell",
    s => { s.buffer = 6; s.phase = "moving"; }),
};

export const hop: Game<Hop, typeof actions> = {
  id: "hop/1", actions,
  initial: () => ({ x: 92, y: floor, vy: 0, left: false, right: false, grace: 5, buffer: 0,
    phase: "ready", jumped: 0, landed: 0, apex: floor, takeoff: 0 }),
  active: s => s.phase === "moving",
  step(s, dt, tick) {
    if (s.buffer && s.grace) {
      s.vy = -605;
      s.buffer = s.grace = 0;
      s.takeoff = tick;
      s.apex = floor;
      s.jumped++;
    }
    s.x = Math.max(16, Math.min(940, s.x + (Number(s.right) - Number(s.left)) * dt * 300));
    const prev = s.y;
    s.vy += 1440 * dt;
    s.y += s.vy * dt;
    s.apex = Math.min(s.apex, s.y);
    if (prev <= floor && s.y >= floor && onIsland(s.x)) {
      if (prev < floor) s.landed = tick;
      s.y = floor;
      s.vy = 0;
      s.grace = 5;
      if (s.x >= goal) s.phase = "won";
      else if (!s.left && !s.right && !s.buffer) s.phase = "ready";
    } else if (s.y > 600) s.phase = "fell";
    else if (s.grace) s.grace--;
    if (s.buffer) s.buffer--;
  },
  observe: s => ({ state: s.phase, playerPos: { x: s.x, y: s.y }, vy: s.vy,
    score: s.jumped, complete: s.phase === "won", height: floor - s.apex, takeoff: s.takeoff,
    landing: s.landed, left: s.left, right: s.right, queued: s.buffer }),
};
