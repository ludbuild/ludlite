import { flag, integer } from "../core/index.js";
import type { Action, Input } from "../core/index.js";
import { parse } from "../core/commands.js";
import type { Player } from "./player.js";
import { previewBridge } from "./preview.js";
import type { PreviewCommand } from "./preview.js";

export type Feel = {
  getSchema(): object;
  getProfile(): object;
  applyPatch(patch: unknown): object;
  reset(): object;
};

/** The preview host injects __ludInputHooked before loading the game. Never listen for messages here. */
export function attachPreview<S, A extends Record<string, Action<S>>>(
  player: Player<S, A>,
  options: { feel?: Feel; setDebugUiVisible?: (visible: boolean) => void } = {},
) {
  const { feel, setDebugUiVisible } = options;
  const host = window as Window & {
    __ludInputHooked?: boolean;
    __ludBridge?: object;
    __ludTest?: object;
    __ludFeel?: object;
  };
  if (host.__ludInputHooked !== true) return false;
  if (player.disposed || host.__ludBridge || host.__ludTest || (feel && host.__ludFeel))
    throw new Error("Dispose the previous preview first");
  const { session } = player;
  const commands: Record<string, PreviewCommand> = {
    pause: ["Set paused (boolean)", ["paused"], args => player.pause(parse({ paused: flag }, args).paused)],
    advance: ["Advance 1..600 ticks while paused (ticks)", ["ticks"], args => ({
      ticks: player.advance(parse({ ticks: integer(1, 600) }, args).ticks),
    })],
    restart: ["Restart with seed (integer, 0..4294967295)", ["seed"], args => {
      const { seed } = parse({ seed: integer(0, 0xffffffff) }, args);
      player.reset(seed);
      return { seed };
    }],
  };
  for (const [name, action] of Object.entries(session.game.actions)) {
    if (name in commands) throw new Error("Reserved preview action: " + name);
    commands[name] = [action.help, Object.keys(action.fields), args => {
      if (player.paused) throw new Error("Resume before sending actions");
      return player.send(name, args as Input<A[string]["fields"]>) && { ok: true };
    }];
  }
  const observe = () => ({ ...session.observe(), paused: player.paused });
  const bridge = previewBridge(observe, commands);
  const pause = (value: unknown) => player.pause(flag(value));
  const diagnostics = () => ({ ...structuredClone(observe()), timing: player.stats() });
  const test = {
    diagnostics, getDiagnostics: diagnostics, setPaused: pause, setPausedForScreenshot: pause,
    setDebugUiVisible: setDebugUiVisible && ((value: unknown) => {
      const visible = flag(value);
      setDebugUiVisible(visible);
      return { visible };
    }),
    seed(value: unknown) {
      const seed = integer(0, 0xffffffff)(value);
      player.reset(seed);
      return { seed };
    },
    reset() { player.reset(); return { ok: true }; },
  };
  const tuning = feel && {
    getSchema: () => feel.getSchema(), getProfile: () => feel.getProfile(),
    applyPatch: (patch: unknown) => feel.applyPatch(patch), reset: () => feel.reset(), setPaused: pause,
  };
  host.__ludBridge = bridge;
  host.__ludTest = test;
  if (tuning) host.__ludFeel = tuning;
  player.signal.addEventListener("abort", () => {
    if (host.__ludBridge === bridge) delete host.__ludBridge;
    if (host.__ludTest === test) delete host.__ludTest;
    if (tuning && host.__ludFeel === tuning) delete host.__ludFeel;
  }, { once: true });
  return true;
}
