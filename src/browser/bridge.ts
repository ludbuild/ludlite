import { flag, integer } from "../core/index.js";
import type { Action, Input } from "../core/index.js";
import { parse } from "../core/commands.js";
import type { Player } from "./player.js";

const reserved = {
  observe: "Read game state without advancing time",
  pause: "Set paused (boolean)",
  advance: "Advance 1..600 ticks while paused (ticks)",
  restart: "Restart with seed (integer, 0..4294967295)",
};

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
  const actions: Record<string, string> = { ...reserved };
  for (const [name, action] of Object.entries(session.game.actions)) {
    if (name in actions) throw new Error("Reserved preview action: " + name);
    actions[name] = action.help;
  }
  function observe() {
    return structuredClone({ ...session.observe(), paused: player.paused });
  }
  function invoke(name: string, args: unknown = {}) {
    if (!Object.hasOwn(actions, name)) throw new Error("Unknown preview action");
    if (name === "observe") {
      parse({}, args);
      return observe();
    }
    const before = observe();
    let result: object;
    if (name === "pause") {
      result = player.pause(parse({ paused: flag }, args).paused);
    } else if (name === "advance") {
      result = { ticks: player.advance(parse({ ticks: integer(1, 600) }, args).ticks) };
    } else if (name === "restart") {
      const { seed } = parse({ seed: integer(0, 0xffffffff) }, args);
      player.reset(seed);
      result = { seed };
    } else {
      if (!player.send(name, args as Input<A[string]["fields"]>))
        throw new Error(player.paused ? "Resume before sending actions" : "Action rejected by game rules");
      result = { ok: true };
    }
    return { before, after: observe(), result };
  }
  const bridge = { version: 1, actions: Object.freeze(actions), invoke };
  const pause = (value: unknown) => player.pause(flag(value));
  const diagnostics = () => ({ ...observe(), timing: player.stats() });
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
