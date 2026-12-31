import { attachPreview, Player, surface } from "../../src/browser/index.js";
import { height, width } from "../paint.js";
import { hopControls } from "./controls.js";
import { hop } from "./rules.js";
import { hopArt } from "./view.js";

const canvas = document.querySelector("canvas")!;
const screen = surface(canvas, width, height);
const draw = hopArt(screen.ctx);
const status = document.querySelector("output")!;
const guide = document.querySelector("p")!;
guide.textContent = "按住方向键移动，空格跳跃。跨过两道海峡，抵达旗帜。";
let buttons: ReturnType<typeof hopControls>;
const player = new Player(hop, {
  draw(state, tick) {
    draw(state, tick, false);
    const result = { ready: "准备出发", moving: "投递中", won: "信件已送达", fell: "落水了，再试一次" };
    const message = result[state.phase] + "　跳跃 " + state.jumped;
    if (status.textContent !== message) status.textContent = message;
  },
  release: () => buttons?.clear(),
});
buttons = hopControls(player, document.getElementById("left")!, document.getElementById("right")!,
  document.getElementById("action")!);
attachPreview(player);
document.querySelector("button#reset")!.addEventListener("click", () => {
  player.reset(); player.pause(false); canvas.focus();
});
window.addEventListener("resize", () => { screen.resize(); player.refresh(); });
