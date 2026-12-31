import { bindButtons } from "../../src/browser/index.js";
import type { Player } from "../../src/browser/index.js";
import type { Hop, hop } from "./rules.js";

export function hopControls(player: Player<Hop, typeof hop.actions>, left: HTMLElement, right: HTMLElement, jump: HTMLElement) {
  const keys = bindButtons({ ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "jump", ArrowUp: "jump" },
    (key, down) => {
      if (key === "jump") { if (down) player.send("jump", {}); }
      else player.send("move", { direction: key, down });
    }, [[left, "left"], [right, "right"], [jump, "jump"]]);
  player.signal.addEventListener("abort", () => keys.dispose());
  return keys;
}
