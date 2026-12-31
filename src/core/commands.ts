/** Action payloads stay flat so that a recorded command owns all its data. */
export type Value = number | string | boolean;
export type Params = Record<string, Value>;
export type ReadonlyState<T> = { readonly [K in keyof T]: ReadonlyState<T[K]> };
export type Field<T extends Value = Value> = (value: unknown) => T;
export type Fields = Record<string, Field>;
export type Input<F extends Fields> = keyof F extends never ? Record<string, never> : { [K in keyof F]: ReturnType<F[K]> };

export function numberIn(min: number, max: number, step?: number): Field<number> {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max ||
      (step !== undefined && (!Number.isFinite(step) || step <= 0))) {
    throw new Error("Invalid bounds or step");
  }
  return value => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
      throw new Error("Expected a number in " + min + ".." + max);
    if (step !== undefined) {
      const units = (value - min) / step;
      if (!Number.isFinite(units) || Math.abs(units - Math.round(units)) > 1e-8)
        throw new Error("Expected increments of " + step);
    }
    return value;
  };
}

export function integer(min: number, max: number): Field<number> {
  const range = numberIn(min, max);
  return value => {
    if (!Number.isSafeInteger(value)) throw new Error("Expected an integer");
    return range(value);
  };
}

export const flag: Field<boolean> = value => {
  if (typeof value !== "boolean") throw new Error("Expected a boolean");
  return value;
};

export function choice<const T extends string>(...values: readonly T[]): Field<T> {
  const allowed = new Set<string>(values);
  return value => {
    if (typeof value !== "string" || !allowed.has(value)) throw new Error("Expected " + values.join(" / "));
    return value as T;
  };
}

export function object(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null))
    throw new Error("Expected a plain object");
}

export function parse<F extends Fields>(fields: F, raw: unknown): Input<F> {
  object(raw);
  const result: Params = {};
  for (const name of Object.keys(raw)) {
    if (!Object.hasOwn(fields, name)) throw new Error("Unexpected argument: " + name);
  }
  for (const [key, check] of Object.entries(fields)) {
    if (!Object.hasOwn(raw, key)) throw new Error("Missing argument: " + key);
    try { result[key] = check(raw[key]); }
    catch (error) { throw new Error(key + ": " + String(error)); }
  }
  return result as Input<F>;
}

export interface Action<S, F extends Fields = Fields> {
  readonly help: string;
  readonly fields: F;
  // Rejections happen before the only write and are never recorded.
  apply(state: S, raw: unknown): Params | false;
}

export function actionsFor<S>() {
  return <F extends Fields>(
    help: string,
    fields: F,
    allowed: (state: ReadonlyState<S>, args: Readonly<Input<F>>) => boolean,
    commit: (state: S, args: Readonly<Input<F>>) => void,
  ): Action<S, F> => ({
    help, fields,
    apply(state, raw) {
      const args = Object.freeze(parse(fields, raw));
      if (!allowed(state, args)) return false;
      commit(state, args);
      return args;
    },
  });
}
