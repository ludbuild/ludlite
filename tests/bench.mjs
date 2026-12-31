import { writeFile } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { serve } from "../scripts/server.mjs";
import { launch, pageFor } from "./chrome.mjs";

const browser = await launch();
const server = await serve("dist");
const errors = [];
const page = await pageFor(browser, true, errors);

async function save(name, capture) {
  capture.browser = browser.version();
  capture.mode = process.env.HEADED ? "window" : "headless";
  await writeFile("reports/" + name + ".json", JSON.stringify(capture));
  const rows = capture.rows.slice(30);
  const summary = field => {
    const a = rows.map(field).sort((a, b) => a - b);
    return [0.5, 0.95, 0.99].map(p => (a[Math.ceil(a.length * p) - 1] / 1000).toFixed(3));
  };
  console.log(name, rows.length, "warm frames, interval ms P50/P95/P99", summary(r => r.interval_usec));
  if (rows[0].control_sections)
    console.log("search ms P50/P95/P99", summary(r => r.control_sections.search), "->", summary(r => r.sections.search));
  assert.ok(rows.every(r => r.focused && r.can_draw && r.equivalent !== false));
  assert.equal(capture.dropped_catchup_usec, 0);
}

async function search(mode) {
  return page.evaluate(async mode => {
    const { SpatialGrid, randomStream } = await import("./engine.js");
    const count = 1800, queries = 350;
    const random = randomStream(431);
    const width = 2048, height = 1152;
    const x = Float64Array.from({ length: count }, () => random() * width);
    const y = Float64Array.from({ length: count }, () => random() * height);
    const qx = Float64Array.from({ length: queries }, () => random() * width);
    const qy = Float64Array.from({ length: queries }, () => random() * height);
    const scratch = [], grid = new SpatialGrid(48, count);
    const a = new Int32Array(queries), b = new Int32Array(queries);
    function scan(out, radius) {
      for (let i = 0; i < queries; i++) {
        let closest = -1, distance = radius * radius;
        for (let j = 0; j < count; j++) {
          const d = (x[j] - qx[i]) ** 2 + (y[j] - qy[i]) ** 2;
          if (d < distance || (d === distance && j < closest)) { distance = d; closest = j; }
        }
        out[i] = closest;
      }
    }
    function indexed(out, radius) {
      grid.clear();
      for (let j = 0; j < count; j++) grid.insert(j, x[j], y[j]);
      for (let i = 0; i < queries; i++) {
        let closest = -1, distance = radius * radius;
        const candidates = grid.query(qx[i], qy[i], radius, scratch);
        for (const j of candidates) {
          const d = (x[j] - qx[i]) ** 2 + (y[j] - qy[i]) ** 2;
          if (d < distance || (d === distance && j < closest)) { distance = d; closest = j; }
        }
        out[i] = closest;
      }
    }
    function time(fn, out, radius) {
      const t = performance.now();
      fn(out, radius);
      return (performance.now() - t) * 1000;
    }
    const requested = mode === "profile" ? 60 : 126;
    const visits = { close: 0, far: 0 }, rows = [];
    const next = () => new Promise(requestAnimationFrame);
    await next();
    let last = performance.now();
    for (let frame = 0; frame < requested; frame++) {
      await next();
      const t = performance.now();
      for (let j = 0; j < count; j++) x[j] = (x[j] + 1 + (j % 5)) % width;
      const phase = frame % 3 ? "close" : "far";
      const radius = phase === "close" ? 32 : 76;
      const oldFirst = visits[phase]++ % 2 === 0;
      const compare = mode === "ab" ? indexed : scan;
      let oldTime, newTime;
      if (oldFirst) { oldTime = time(scan, a, radius); newTime = time(compare, b, radius); }
      else { newTime = time(compare, b, radius); oldTime = time(scan, a, radius); }
      const equivalent = a.every((id, i) => b[i] === id);
      if (!equivalent) throw Error("Wrong target at frame " + frame);
      rows.push({ frame, phase, interval_usec: (t - last) * 1000, fps_cap: 60, physics_ticks: 1,
        focused: document.hasFocus(), can_draw: !document.hidden,
        first_variant: oldFirst ? "old" : "new", equivalent,
        control_sections: { search: oldTime }, sections: { search: newTime } });
      last = t;
    }
    return { requested, complete: true, count, queries, rows, dropped_catchup_usec: 0 };
  }, mode);
}

async function baseline() {
  await page.reload();
  return page.evaluate(async () => {
    const bridge = window.__ludBridge;
    bridge.invoke("build", { slot: 0 });
    bridge.invoke("build", { slot: 1 });
    bridge.invoke("wave");
    const rows = [], requested = 330;
    const long = new PerformanceObserver(list => {
      for (const e of list.getEntries()) longTasks.push(e.duration);
    });
    const longTasks = [];
    long.observe({ type: "longtask" });
    const next = () => new Promise(requestAnimationFrame);
    await next();
    let last = performance.now(), prev = window.__ludTest.diagnostics();
    for (let frame = 0; frame < requested; frame++) {
      await next();
      const now = performance.now();
      const d = window.__ludTest.diagnostics();
      if (!d.active) throw Error("Game ended before capture completed");
      const ticks = d.frame - prev.frame;
      rows.push({ frame, interval_usec: (now - last) * 1000, fps_cap: 60, physics_ticks: ticks,
        focused: document.hasFocus(), can_draw: !document.hidden,
        draw_records: d.timing.draws - prev.timing.draws,
        sections: { stepAndSubmit: ticks > 0 ? d.timing.workMs * 1000 : 0 } });
      last = now; prev = d;
    }
    long.disconnect();
    return { requested, complete: true, rows, longTasks, dpr: devicePixelRatio,
      viewport: [innerWidth, innerHeight], dropped_catchup_usec: prev.timing.dropped * 1e6 / 60 };
  });
}

try {
  await page.goto(server.url);
  await page.bringToFront();
  if (!process.env.BASELINE_ONLY) {
    const session = await page.context().newCDPSession(page);
    await session.send("Profiler.enable");
    await session.send("Profiler.start");
    await search("profile");
    const { profile } = await session.send("Profiler.stop");
    await session.send("Profiler.disable");
    await session.detach();
    const top = profile.nodes.sort((a, b) => b.hitCount - a.hitCount).slice(0, 5)
      .map(n => [n.callFrame.functionName, n.hitCount]);
    console.log("CPU samples", top);
    await writeFile("reports/hotspots.json", JSON.stringify(top));
    await save("control", await search("control"));
    await save("targeting", await search("ab"));
  }
  await save("harbor", await baseline());
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
