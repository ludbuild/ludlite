import { HZ } from "./session.js";

/** Feed monotonic animation timestamps. Keep the fractional tick, shed whole excess ticks. */
export class Clock {
  #last: number | undefined;
  #units = 0;
  dropped = 0;

  reset() {
    this.#last = undefined;
    this.#units = 0;
  }

  sample(nowMs: number): number {
    if (!Number.isFinite(nowMs)) throw new Error("Invalid animation timestamp");
    const last = this.#last ?? nowMs;
    if (nowMs < last) throw new Error("Animation timestamps must be monotonic");
    this.#last = nowMs;
    this.#units += (nowMs - last) * HZ;
    const due = Math.floor((this.#units + 1e-7) / 1000);
    this.#units -= due * 1000;
    const ticks = Math.min(5, due);
    this.dropped += due - ticks;
    return ticks;
  }
}

/** Deterministic 32-bit stream. Use separate streams for gameplay and presentation. */
export function randomStream(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let x = Math.imul(value ^ (value >>> 15), value | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
