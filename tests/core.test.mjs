import assert from "node:assert/strict";
import test from "node:test";
import { Clock, Session, SpatialGrid, randomStream, segmentHitsCircle } from "../dist/core/index.js";
import { harbor } from "../dist/rules/harbor/rules.js";
import { hop } from "../dist/rules/hop/rules.js";
import { saveSlot } from "../dist/browser/index.js";

test("the same clock runs 60 ticks at 30, 60, 90, 120 and 144 Hz, drops overload and resets on wake", () => {
  for (const hz of [30, 60, 90, 120, 144]) {
    const clock = new Clock();
    let ticks = 0;
    for (let i = 0; i <= hz; i++) ticks += clock.sample(i * 1000 / hz);
    assert.equal(ticks, 60);
    assert.equal(clock.sample(2000), 5);
    assert.equal(clock.dropped, 55);
    clock.reset();
    assert.equal(clock.sample(100000), 0);
  }
});

test("commands reject bad input and double purchases before recording or spending", () => {
  const run = new Session(harbor, 0);
  for (const input of [null, [], {}, { slot: "1" }, { slot: true }, { slot: -1 }, { slot: 1.1 },
    { slot: NaN }, { slot: 6 }, { slot: 2, extra: 0 }, JSON.parse('{"slot":0,"__proto__":0}')])
    assert.throws(() => run.send("build", input));
  assert.throws(() => run.send("constructor", {}));
  assert.throws(() => run.send("tune", { damage: 1.02, speed: 1 }));
  assert.equal(run.advance(120), 0);
  const args = { slot: 2 };
  assert.ok(run.send("build", args));
  assert.equal(run.send("build", args), false);
  args.slot = 4;
  assert.equal(run.state.gold, 90);
  assert.deepEqual(run.record().events, [{ tick: 0, name: "build", args: { slot: 2 } }]);
});

test("three waves, tuning and seed replay exactly, and failed imports preserve the current game", () => {
  const run = new Session(harbor, 42);
  for (const commands of [["build", "build"], ["upgrade", "build"], ["upgrade", "upgrade"]]) {
    const slot = [0, 1, 1][run.state.wave];
    for (const [i, command] of commands.entries()) assert.ok(run.send(command, { slot: slot + i }));
    assert.ok(run.send("wave", {}));
    assert.ok(run.advance(30));
    run.send("tune", { speed: 1, damage: 1.1 });
    run.advance(1500);
  }
  assert.equal(run.state.phase, "won");
  assert.equal(run.state.destroyed, 31);
  const tape = JSON.parse(JSON.stringify(run.record()));
  const other = new Session(harbor, 1);
  other.restore(tape);
  assert.deepEqual(other.state, run.state);
  assert.deepEqual(other.record(), tape);
  for (const bad of [{ ...tape, game: "hop/1" }, { ...tape, tick: -1 }, { ...tape, tick: 1e10 },
    { ...tape, events: [...tape.events, tape.events[0]] }, { ...tape, tick: tape.tick + 1 },
    { ...tape, events: [tape.events[0], tape.events[0]] }]) {
    assert.throws(() => other.restore(bad));
    assert.deepEqual(other.record(), tape);
    assert.deepEqual(other.state, run.state);
  }
  const lost = new Session(harbor);
  lost.send("wave", {});
  lost.advance(2000);
  assert.equal(lost.state.phase, "lost");
});

test("a queued jump survives a zero-tick frame, both crossings and their landing evidence replay", () => {
  const run = new Session(hop);
  run.send("move", { direction: "right", down: true });
  run.advance(23);
  run.send("jump", {});
  assert.equal(run.advance(0), 0);
  run.advance(60);
  assert.equal(run.state.landed, 73);
  assert.ok(run.observe().height > 120);
  run.send("jump", {});
  run.advance(90);
  assert.equal(run.state.phase, "won");
  assert.equal(run.state.jumped, 2);
  const copy = new Session(hop);
  copy.restore(run.record());
  assert.deepEqual(copy.state, run.state);
});

test("grid candidates include all exact hits even after growth, hash collisions and clear", () => {
  const index = new SpatialGrid(32, 1);
  const rand = randomStream(77);
  const bodies = Array.from({ length: 400 }, () => [rand() * 800 - 400, rand() * 600 - 300]);
  bodies.forEach(([x, y], i) => index.insert(i, x, y));
  const scratch = [];
  for (let i = 0; i < 60; i++) {
    const x = rand() * 500 - 250, y = rand() * 400 - 200, r = rand() * 70;
    const within = ([a, b]) => (x - a) ** 2 + (y - b) ** 2 <= r * r;
    const hits = index.query(x, y, r, scratch).filter(id => within(bodies[id])).sort((a, b) => a - b);
    assert.deepEqual(hits, bodies.flatMap((p, id) => within(p) ? [id] : []));
  }
  index.clear();
  assert.deepEqual(index.query(2, 6, 1000000, scratch), []);
  assert.ok(segmentHitsCircle(0, 0, 100, 0, 50, 3, 3));
  assert.equal(segmentHitsCircle(0, 0, 0, 0, 50, 0, 3), false);
});

test("manual saved replay is isolated, readable after a fresh load and recovers without pretending to save", () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const slot = () => saveSlot(harbor.id, "one", "project", storage);
  const run = new Session(harbor, 0);
  slot().save(run.record());
  run.send("build", { slot: 0 });
  slot().save(run.record());
  const fresh = new Session(harbor);
  assert.equal(slot().load(fresh), "current");
  assert.deepEqual(fresh.state, run.state);
  assert.equal(saveSlot(harbor.id, "one", "other", storage).load(fresh), "empty");
  data.set(data.keys().next().value, "{corrupt");
  const recovery = slot();
  assert.equal(recovery.load(fresh), "backup");
  assert.equal(fresh.state.gold, 150);
  storage.setItem = () => {};
  assert.throws(() => recovery.save(fresh.record()), /readback/);
});
