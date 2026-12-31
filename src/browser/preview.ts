import { object } from "../core/commands.js";

type Args = Record<string, unknown>;
export type PreviewCommand = readonly [
  help: string,
  keys: readonly string[],
  run: (args: Args) => unknown,
];

export function previewBridge(
  read: () => object,
  commands: Record<string, PreviewCommand>,
  paused?: () => boolean,
) {
  const actions: Record<string, string> = { observe: "Read game state without advancing time" };
  for (const [name, [help]] of Object.entries(commands)) {
    if (name in actions) throw new Error("Reserved preview action: " + name);
    actions[name] = help;
  }
  const observe = () => structuredClone(read());
  return {
    version: 1,
    actions: Object.freeze(actions),
    invoke(name: string, args: unknown = {}) {
      if (!Object.hasOwn(actions, name)) throw new Error("Unknown preview action");
      object(args);
      const command = name === "observe" ? undefined : commands[name];
      for (const key of Object.keys(args)) {
        if (!command?.[1].includes(key) || args[key] == null) throw new Error("Unexpected or null argument: " + key);
      }
      if (!command) return observe();
      if (paused?.()) throw new Error("Resume the game before this action");
      const before = observe();
      const result = command[2](args);
      if (result === false || result === null) throw new Error("Action rejected by game rules");
      return { before, after: observe(), result };
    },
  };
}

/** For games with their own clock, including turn-based DOM games. Never starts a second loop. */
export function mountGame(read: () => object, commands: Record<string, PreviewCommand>, paused?: () => boolean) {
  if (typeof window === "undefined") return;
  const host = window as Window & { __ludInputHooked?: boolean; __ludBridge?: object };
  if (host.__ludInputHooked !== true) return;
  const bridge = previewBridge(read, commands, paused);
  host.__ludBridge = bridge;
  return () => {
    if (host.__ludBridge === bridge) delete host.__ludBridge;
  };
}
