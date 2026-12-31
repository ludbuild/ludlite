import { bindButtons, bindTargets } from "../../src/browser/index.js";
import type { Feel, Player } from "../../src/browser/index.js";
import { defaults, pads } from "./rules.js";
import type { Harbor, harbor } from "./rules.js";

export function islandAt(point: { x: number; y: number } | null) {
  if (!point) return null;
  const slot = pads.findIndex(([x, y]) => (point.x - x) ** 2 + (point.y - y) ** 2 <= 46 ** 2);
  return slot < 0 ? null : slot;
}

export function harborControls(
  player: Player<Harbor, typeof harbor.actions>,
  canvas: HTMLCanvasElement,
  point: (e: PointerEvent) => { x: number; y: number } | null,
  select: (id: number) => void,
  wave: () => void,
  onTuned: () => void,
) {
  bindTargets(canvas, player.signal, e => islandAt(point(e)), select);
  const keys = bindButtons({ Digit1: "0", Digit2: "1", Digit3: "2", Digit4: "3", Digit5: "4", Digit6: "5", Space: "wave" },
    (key, down) => { if (down) key === "wave" ? wave() : select(Number(key)); });
  player.signal.addEventListener("abort", keys.dispose);
  const profile = () => ({ schema: "ludbuild.feel_profile/1", defense: { ...player.session.state.tuning } });
  const apply = (values: Partial<typeof defaults>) => {
    const next = { ...player.session.state.tuning, ...values };
    if (next.damage !== player.session.state.tuning.damage || next.speed !== player.session.state.tuning.speed) {
      player.session.send("tune", next);
      player.refresh();
      onTuned();
    }
    return profile();
  };
  const reset = () => apply(defaults);
  const feel: Feel = {
    getSchema: () => ({
      title: { zh: "炮塔与航速", en: "Harbor" }, presets: [],
      controls: ["damage", "speed"].map(name => ({
        path: "defense." + name, label: { zh: name === "damage" ? "炮塔伤害" : "敌船航速", en: name },
        min: 0.5, max: 2, step: 0.1, unit: "multiplier",
      })),
    }),
    getProfile: profile, reset,
    applyPatch(raw) {
      if (!raw || typeof raw !== "object" || Object.keys(raw).length !== 1 || !("defense" in raw) ||
          !raw.defense || typeof raw.defense !== "object" || Array.isArray(raw.defense) ||
          !Object.keys(raw.defense).length || Object.keys(raw.defense).some(k => !Object.hasOwn(defaults, k)))
        throw Error("Use defense.damage or defense.speed");
      return apply(raw.defense);
    },
  };
  return { reset, apply, feel };
}
