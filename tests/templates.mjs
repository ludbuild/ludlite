// Point at an already composed template repository. Build scratch copies without replacing any template source.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { serve } from "../scripts/server.mjs";
import { launch, pageFor } from "./chrome.mjs";

if (!process.argv[2]) throw Error("Usage: pnpm templates /path/to/composed/templates");
const root = resolve(process.argv[2]);
const pkg = path => JSON.parse(readFileSync(path, "utf8"));
const { name: engine, version } = pkg("package.json");
assert.equal(pkg(join(root, "node_modules", engine, "package.json")).version, version, "Install the matching LudLite in the template repository");
const temp = mkdtempSync(join(tmpdir(), "ludlite-templates-"));
const browser = await launch();
const report = [];
const modules = join(root, "node_modules");
symlinkSync(modules, join(temp, "node_modules"), "dir");

async function verify(dir, target, row) {
  cpSync(dir, target, { recursive: true, filter: path => !["node_modules", "dist"].includes(path.split("/").pop()) });
  const run = (bin, ...args) => execFileSync(bin, args, {
    cwd: target, encoding: "utf8", timeout: 90000, stdio: ["ignore", "pipe", "pipe"],
  });
  const packaged = existsSync(join(target, "package.json"));
  if (packaged) {
    const dependency = pkg(join(target, "package.json")).dependencies?.[engine];
    assert.ok(dependency === version || (dependency?.startsWith("file:") && existsSync(join(target, dependency.slice(5)))),
      "Missing LudLite dependency in generated project");
    assert.match(readFileSync(join(target, "src/lud-preview.ts"), "utf8"), /@ludbuild\/ludlite\/browser/);
    if (row.adapter) assert.match(readFileSync(join(target, "src/main.ts"), "utf8"), /@ludbuild\/ludlite\/canvas/);
    run(join(modules, ".bin/tsc"), "--noEmit");
    row.checked = true;
    const rules = run("bun", "tests/run-tests.ts");
    row.checks = Number(rules.match(/(\d+) checks/)?.[1]) || null;
    row.tested = true;
    const bot = run("bun", "tests/bots.ts");
    assert.match(bot, /BOTS: PASS/);
    row.bot = "PASS";
    run(join(modules, ".bin/vite"), "build");
    row.built = true;
  } else {
    assert.deepEqual(pkg(join(target, "ludlite.json")), { name: engine, version });
  }
  const server = await serve(packaged ? join(target, "dist") : target);
  const errors = [];
  const page = await pageFor(browser, true, errors);
  try {
    await page.goto(server.url);
    await page.waitForFunction(() => window.__ludBridge?.actions?.observe);
    await page.waitForFunction(() => document.querySelector("canvas") || document.querySelector("#game:not([hidden])"));
    row.actions = await page.evaluate(async () => {
      const bridge = window.__ludBridge;
      const result = await bridge.invoke("observe");
      if (!result || typeof result !== "object") throw Error("Missing game state");
      for (const [key, args] of [["observe", { extra: true }], ["constructor", {}]]) {
        let rejected = false;
        try { await bridge.invoke(key, args); } catch { rejected = true; }
        if (!rejected) throw Error("Invalid preview request accepted: " + key);
      }
      return Object.keys(bridge.actions);
    });
    if (row.id.endsWith("/fixed-route-web")) {
      const result = await page.evaluate(async () => {
        const b = window.__ludBridge;
        const state = await b.invoke("observe");
        const build = { ...state.cells[0], kind: "rifle" };
        const first = await b.invoke("build", build);
        let rejected = false;
        try { await b.invoke("build", build); } catch { rejected = true; }
        const next = await b.invoke("wave");
        return { spent: state.gold - first.after.gold, rejected, towers: next.after.towers.length,
          unchanged: next.after.gold === first.after.gold, started: next.after.phase !== state.phase };
      });
      assert.ok(result.spent > 0 && result.rejected && result.towers === 1 && result.unchanged && result.started);
      row.interactive = result;
    }
    if (row.id.endsWith("/card-web") || row.id.endsWith("/campaign-web")) {
      row.interactive = await page.evaluate(async card => {
        const b = window.__ludBridge;
        const state = await b.invoke("observe");
        const id = card ? state.hand[0].instance : state.choices[0].id;
        const { before, after } = await b.invoke("select", { id });
        return { selected: card ? after.selected.includes(id) : after.selected === id,
          previous: card ? before.selected.length === 0 : before.selected !== id };
      }, row.id.endsWith("/card-web"));
      assert.deepEqual(row.interactive, { selected: true, previous: true });
    }
    await page.screenshot({ path: "reports/" + row.id.replace("/", "-") + ".png" });
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    server.close();
  }
}

try {
  for (const plugin of readdirSync(join(root, "plugins")).sort()) {
    const folder = join(root, "plugins", plugin);
    const path = join(folder, "templates-src/manifest.json");
    if (!existsSync(path)) continue;
    const spec = JSON.parse(readFileSync(path, "utf8"));
    for (const family of Object.values(spec.families ?? {})) {
      const name = family.variants.web;
      assert.ok(name, "Missing Web target for " + plugin);
      const id = plugin + "/" + name;
      if (process.env.ONLY && !new RegExp(process.env.ONLY).test(id)) continue;
      const row = { id, adapter: Boolean(spec.variants[name].canvasFrom) };
      report.push(row);
      try {
        await verify(join(folder, spec.outputDir, name, "files"), join(temp, plugin + "-" + name), row);
        console.log("PASS", id, row.checks ?? "", row.actions.join(","));
      } catch (error) {
        row.error = [error.message, error.stdout, error.stderr].filter(Boolean).join("\n").slice(0, 1400);
        console.error("FAIL", id, row.error);
        process.exitCode = 1;
      }
    }
  }
  assert.ok(report.length, "No Web templates found");
} finally {
  writeFileSync("reports/templates.json", JSON.stringify(report, null, 2));
  await browser.close();
  rmSync(temp, { recursive: true, force: true });
}
