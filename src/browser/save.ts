import type { Recording } from "../core/index.js";

function scope() {
  const id = (window as Window & { __ludProjectId?: unknown }).__ludProjectId;
  if (typeof id === "string" && id.trim()) return id.trim();
  if (/^p-[0-9a-f]{24}\.localhost$/i.test(location.hostname) &&
      /^\/[0-9a-f-]{36}\/__lud_entry\/?$/i.test(location.pathname)) return "preview";
  return location.pathname.replace(/\/index\.html?$/i, "/");
}

/** One project-scoped recording. Storage failures are explicit, never a fake success. */
export function saveSlot(game: string, name: string, namespace = scope(), storage = window.localStorage) {
  const key = "ludlite:" + JSON.stringify([namespace, game, name]);
  const backup = key + ".bak";
  let recovered = false;
  function write(id: string, value: string) {
    storage.setItem(id, value);
    if (storage.getItem(id) !== value) throw new Error("Save readback mismatch");
  }
  return {
    save(recording: Recording) {
      if (recording.game !== game) throw new Error("Wrong game");
      const data = JSON.stringify(recording);
      const previous = storage.getItem(key);
      if (previous === data) return;
      if (previous && !recovered) write(backup, previous);
      write(key, data);
      recovered = false;
    },
    load(target: { restore(data: unknown): void }) {
      const current = storage.getItem(key);
      const previous = storage.getItem(backup);
      if (current === null && previous === null) return "empty";
      if (current !== null) {
        try {
          target.restore(JSON.parse(current));
          recovered = false;
          return "current";
        } catch (error) { if (!previous) throw error; }
      }
      target.restore(JSON.parse(previous!));
      recovered = true;
      return "backup";
    },
  };
}
