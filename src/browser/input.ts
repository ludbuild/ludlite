/** One press per logical button, even with simultaneous keyboard and touch. */
export function bindButtons<K extends string>(keys: Record<string, K>, onChange: (key: K, down: boolean) => void,
  pads: readonly (readonly [HTMLElement, K])[] = []) {
  const active = new Map<string, K>();
  const events = new AbortController();
  const signal = events.signal;
  const count = (key: K) => {
    for (const held of active.values()) if (held === key) return true;
    return false;
  };
  function press(source: string, key: K) {
    if (active.has(source)) return;
    const wasDown = count(key);
    active.set(source, key);
    if (!wasDown) onChange(key, true);
  }
  function release(source: string) {
    const key = active.get(source);
    if (key === undefined) return;
    active.delete(source);
    if (!count(key)) onChange(key, false);
  }
  function clear() {
    for (const key of active.keys()) release(key);
  }
  window.addEventListener("keydown", e => {
    if (!Object.hasOwn(keys, e.code) || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
        e.isComposing || (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest("input,textarea,select,button,a[href]")))) return;
    e.preventDefault();
    if (!e.repeat) press(e.code, keys[e.code]!);
  }, { signal });
  window.addEventListener("keyup", e => release(e.code), { signal });
  window.addEventListener("blur", clear, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) clear(); }, { signal });
  for (const [pad, key] of pads) {
    pad.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (pad.hasPointerCapture(e.pointerId) || e.isTrusted) pad.setPointerCapture(e.pointerId);
      press("#" + e.pointerId, key);
    }, { signal });
    pad.addEventListener("lostpointercapture", e => release("#" + e.pointerId), { signal });
  }
  for (const type of ["pointerup", "pointercancel"] as const)
    window.addEventListener(type, e => release("#" + e.pointerId), { signal, capture: true });

  return { clear, dispose() { events.abort(); clear(); } };
}

/** Ignore an accidental second tap on the same target without blocking another target. */
export function bindTargets<T>(
  canvas: HTMLCanvasElement, signal: AbortSignal,
  hit: (event: PointerEvent) => T | null, activate: (target: T) => void,
) {
  let previous: T | null = null;
  let at = -Infinity;
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    const target = hit(event);
    if (target === null || (target === previous && event.timeStamp - at < 300)) return;
    previous = target;
    at = event.timeStamp;
    activate(target);
  }, { signal });
}
