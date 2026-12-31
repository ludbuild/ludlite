import { attachPreview, Player, surface } from "../../src/browser/index.js";
import { height, width } from "../paint.js";
import { harborControls } from "./controls.js";
import { harbor, price, waves } from "./rules.js";
import { harborArt } from "./view.js";

const canvas = document.querySelector("canvas")!;
const screen = surface(canvas, width, height);
const draw = harborArt(screen.ctx);
const next = document.querySelector<HTMLButtonElement>("#action")!;
const status = document.querySelector("output")!;
const guide = document.querySelector("p")!;
let last = "";
const player = new Player(harbor, {
  draw(state) {
    draw(state, -1, false);
    const message = "金币 " + state.gold + "　生命 " + state.hp + "　波次 " + state.wave + " / " + waves.length;
    if (last === state.phase + message) return;
    last = state.phase + message;
    status.textContent = message;
    const ended = state.phase === "lost" || state.phase === "won";
    next.disabled = state.phase === "wave" || ended;
    next.textContent = state.phase === "wave" ? "防守中" : "开始下一波";
    if (ended) guide.textContent = state.phase === "won" ? "灯塔安全，守卫成功！" : "灯塔失守，再试一局。";
    if (state.wave === 0) guide.textContent = "点击岛屿建塔，花费 " + price(0) + " 金币。再次点击升级。";
  },
}, 42);

function select(slot: number) {
  const level = player.session.state.towers[slot]!.level;
  const ok = player.send(level ? "upgrade" : "build", { slot });
  if (ok) guide.textContent = "岛 " + (slot + 1) + " · 炮塔等级 " + (level + 1);
  else if (!next.disabled || player.session.active) guide.textContent = level === 3 ? "炮塔已满级" : "金币不足";
}
function wave() {
  if (player.send("wave", {})) guide.textContent = "保护右侧灯塔。击沉敌船可获得金币。";
}
const { feel } = harborControls(player, canvas, screen.point, select, wave, () => {});
attachPreview(player, { feel });
next.onclick = wave;
document.querySelector("button#reset")!.addEventListener("click", () => {
  player.reset(); player.pause(false); canvas.focus();
});
window.addEventListener("resize", () => { screen.resize(); player.refresh(); });
