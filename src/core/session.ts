import { integer, object } from "./commands.js";
import type { Action, Input, Params, ReadonlyState } from "./commands.js";

export const HZ = 60;
export const STEP = 1 / HZ;
const seedValue = integer(0, 0xffffffff);
const maxTicks = HZ * 60 * 30;
const maxEvents = 24000;
const tickValue = integer(0, maxTicks);

export interface Game<S, A extends Record<string, Action<S>>> {
  /** Increment the id when changing game rules or recorded inputs. */
  readonly id: string;
  readonly initial: (seed: number) => S;
  readonly actions: A;
  readonly step: (state: S, dt: number, tick: number) => void;
  readonly observe: (state: ReadonlyState<S>) => object;
  /** Return false to sleep, e.g. at a turn boundary or a result screen. */
  readonly active?: (state: ReadonlyState<S>) => boolean;
}

interface Entry { tick: number; name: string; args: Params }
export interface Recording {
  format: "ludlite/1";
  game: string;
  seed: number;
  tick: number;
  events: Entry[];
}

export class Session<S, A extends Record<string, Action<S>>> {
  #state: S;
  #seed: number;
  #tick = 0;
  #events: Entry[] = [];
  #overflow = false;

  constructor(readonly game: Game<S, A>, seed = 1) {
    this.#seed = seedValue(seed);
    this.#state = game.initial(this.#seed);
  }

  get state(): ReadonlyState<S> { return this.#state; }
  get tick() { return this.#tick; }
  get seed() { return this.#seed; }
  get active() { return this.game.active?.(this.state) ?? true; }
  get canRecord() { return !this.#overflow && this.tick <= maxTicks; }

  observe() {
    return { ...this.game.observe(this.state), frame: this.tick, seed: this.seed, active: this.active };
  }

  reset(seed = this.seed) {
    const next = this.game.initial(seedValue(seed));
    this.#seed = seed;
    this.#state = next;
    this.#tick = 0;
    this.#events = [];
    this.#overflow = false;
  }

  send<K extends keyof A & string>(name: K, args: Input<A[K]["fields"]>) {
    if (!Object.hasOwn(this.game.actions, name)) throw new Error("Unknown game action: " + name);
    const saved = this.game.actions[name]!.apply(this.#state, args);
    if (saved === false) return false;
    if (this.#events.length >= maxEvents) this.#overflow = true;
    if (this.canRecord) this.#events.push({ tick: this.tick, name, args: saved });
    return true;
  }

  advance(ticks = 1) {
    tickValue(ticks);
    const end = this.tick + ticks;
    while (this.#tick < end && this.active) {
      this.game.step(this.#state, STEP, this.#tick + 1);
      this.#tick++;
    }
    return ticks - (end - this.tick);
  }

  record(): Recording {
    if (!this.canRecord) throw new Error("Replay limit exceeded (30 minutes or 24000 actions). Start a new round.");
    return {
      format: "ludlite/1", game: this.game.id, seed: this.seed, tick: this.tick,
      events: this.#events.map(e => ({ ...e, args: { ...e.args } })),
    };
  }

  /** Replay into a fresh session. A damaged tape must never overwrite a live run. */
  restore(raw: unknown) {
    object(raw);
    if (raw.format !== "ludlite/1" || raw.game !== this.game.id ||
        !Array.isArray(raw.events) || raw.events.length > maxEvents) throw new Error("Incompatible replay");
    const end = tickValue(raw.tick);
    const staged = new Session(this.game, seedValue(raw.seed));
    const seek = (target: number) => {
      const count = target - staged.tick;
      if (count < 0 || target > end || staged.advance(count) !== count)
        throw new Error("Replay cannot reach tick " + target);
    };
    for (const event of raw.events as unknown[]) {
      object(event);
      seek(tickValue(event.tick));
      if (typeof event.name !== "string" ||
          !staged.send(event.name, event.args as Input<A[string]["fields"]>))
        throw new Error("Rejected replay action at tick " + staged.tick);
    }
    seek(end);
    this.#state = staged.#state;
    this.#seed = staged.seed;
    this.#tick = staged.tick;
    this.#events = staged.#events;
    this.#overflow = false;
  }
}
