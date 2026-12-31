import { Clock, Session, integer } from "../core/index.js";
import type { Action, Game, Input, ReadonlyState } from "../core/index.js";

const manual = integer(1, 600);

export type View<S> = {
  draw(state: ReadonlyState<S>, tick: number): void;
  release?: () => void;
};

export class Player<S, A extends Record<string, Action<S>>> {
  readonly session: Session<S, A>;
  readonly #clock = new Clock();
  readonly #view: View<S>;
  #request: number | undefined;
  #paused = false;
  #disposed = false;
  #frames = 0;
  #cost = 0;
  #steps = 0;
  #lifetime = new AbortController();

  constructor(game: Game<S, A>, view: View<S>, seed = 1) {
    this.session = new Session(game, seed);
    this.#view = view;
    const signal = this.#lifetime.signal;
    document.addEventListener("visibilitychange", this.#visibility, { signal });
    window.addEventListener("pagehide", this.#stop, { signal });
    window.addEventListener("pageshow", this.#visibility, { signal });
    this.refresh();
  }

  get paused() { return this.#paused; }
  get disposed() { return this.#disposed; }
  get signal() { return this.#lifetime.signal; }

  stats() {
    return { draws: this.#frames, steps: this.#steps, workMs: this.#cost,
      dropped: this.#clock.dropped, scheduled: this.#request !== undefined };
  }

  #stop = () => {
    if (this.#request !== undefined) cancelAnimationFrame(this.#request);
    this.#request = undefined;
    this.#clock.reset();
  };

  #visibility = () => {
    this.#stop();
    if (document.hidden) this.#view.release?.();
    else this.refresh();
  };

  #paint() {
    this.#view.draw(this.session.state, this.session.tick);
    this.#frames++;
  }

  #schedule() {
    if (this.#paused || !this.session.active || document.hidden || this.#disposed) this.#stop();
    else if (this.#request === undefined) this.#request = requestAnimationFrame(this.#frame);
  }

  #frame = (time: number) => {
    this.#request = undefined;
    const steps = this.#clock.sample(time);
    if (steps) {
      const start = performance.now();
      this.#steps = this.session.advance(steps);
      this.#paint();
      this.#cost = performance.now() - start;
    }
    this.#schedule();
  };

  #check() {
    if (this.#disposed) throw new Error("Player has been disposed");
  }

  refresh() {
    this.#check();
    if (!document.hidden) this.#paint();
    this.#schedule();
  }

  send<K extends keyof A & string>(name: K, args: Input<A[K]["fields"]>) {
    this.#check();
    if (this.paused || !this.session.send(name, args)) return false;
    this.refresh();
    return true;
  }

  pause(value: boolean) {
    this.#check();
    if (this.paused !== value) {
      if (value) this.#view.release?.();
      this.#paused = value;
      this.#stop();
      this.refresh();
    }
    return { paused: this.paused };
  }

  advance(ticks = 1) {
    this.#check();
    if (!this.paused) throw new Error("Pause before manual stepping");
    const moved = this.session.advance(manual(ticks));
    if (!moved) throw new Error("Game is idle");
    this.#steps = moved;
    this.refresh();
    return moved;
  }

  reset(seed = this.session.seed) {
    this.#check();
    this.#view.release?.();
    this.session.reset(seed);
    this.#stop();
    this.#clock.dropped = 0;
    this.#steps = this.#cost = this.#frames = 0;
    this.refresh();
  }

  restore(raw: unknown) {
    this.#check();
    this.session.restore(raw);
    this.#paused = true;
    this.#stop();
    this.#view.release?.();
    this.refresh();
  }

  dispose() {
    if (this.#disposed) return;
    this.#view.release?.();
    this.#disposed = true;
    this.#stop();
    this.#lifetime.abort();
  }
}
