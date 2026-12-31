import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { serve } from "../scripts/server.mjs";
import { launch, pageFor } from "./chrome.mjs";

const browser = await launch();
const server = await serve("dist");
const errors = [];
const trace = [];
const page = await pageFor(browser, true, errors);
const invoke = (name, args = {}) => page.evaluate(([name, args]) => window.__ludBridge.invoke(name, args), [name, args]);
const observe = () => invoke("observe");
const diagnostics = () => page.evaluate(() => window.__ludTest.diagnostics());
const shot = name => page.screenshot({ path: "reports/" + name + ".png" });
const frame = async (id) => trace.push({ id, ...await observe() });

async function host(channel, payload) {
  return page.evaluate(([channel, payload]) => new Promise((resolve, reject) => {
    const reqId = crypto.randomUUID(), type = "lud-webgame-" + channel;
    const timer = setTimeout(() => reject(Error("Preview host timeout")), 5000);
    function receive(event) {
      if (event.data?.type === type + "-res" && event.data.reqId === reqId) {
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        resolve(event.data);
      }
    }
    window.addEventListener("message", receive);
    window.postMessage({ type, reqId, ...payload }, location.origin);
  }), [channel, payload]);
}

async function harborChecks() {
  await page.goto(server.url);
  assert.ok(await page.evaluate(() => crossOriginIsolated));
  assert.equal((await diagnostics()).timing.scheduled, false);
  await shot("harbor");
  await frame("idle");
  const rect = await page.locator("canvas").boundingBox();
  await page.mouse.dblclick(rect.x + rect.width * 122 / 960, rect.y + rect.height * 241 / 540);
  assert.equal((await observe()).gold, 90, "double tap spent twice");
  await assert.rejects(invoke("build", { slot: 0 }), /rejected/);
  await assert.rejects(invoke("build", { slot: 1, x: 0 }), /Unexpected/);
  await assert.rejects(invoke("observe", { tick: 1 }), /Unexpected/);
  await assert.rejects(invoke("advance", { ticks: 10 }), /Pause/);
  await assert.rejects(invoke("toString"), /Unknown/);
  const receipt = await invoke("build", { slot: 1 });
  assert.equal(receipt.before.gold, 90);
  assert.equal(receipt.after.gold, 30);
  await page.click("#primary");
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").frame >= 6);
  await page.click("#pause");
  const paused = await observe();
  assert.equal(paused.paused, true);
  assert.equal((await diagnostics()).timing.scheduled, false);
  await assert.rejects(invoke("build", { slot: 2 }), /Resume/);
  await page.click("#step");
  await page.click("#skip");
  assert.equal((await observe()).frame, paused.frame + 61);
  await invoke("advance", { ticks: 222 });
  await page.check("#inspect");
  await shot("battle");
  await frame("battle");
  const at = await observe();
  await page.click("#save");
  const download = page.waitForEvent("download");
  await page.click("#export");
  const file = await (await download).path();
  const tape = await readFile(file);
  await page.locator("#cursor").fill("0");
  assert.equal((await observe()).frame, 0);
  await page.locator("#cursor").fill(String(at.frame));
  assert.deepEqual(await observe(), at);
  await page.reload();
  await page.click("#load");
  assert.deepEqual(await observe(), at);
  await page.setInputFiles("#file", { name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"seed":false}') });
  await page.waitForFunction(() => document.querySelector("#notice").textContent.includes("无效"));
  assert.deepEqual(await observe(), at);
  await page.click("#reset");
  await page.setInputFiles("#file", { name: "record.json", mimeType: "application/json", buffer: tape });
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").paused);
  assert.deepEqual(await observe(), at);
  await frame("restored");
  await page.setInputFiles("#file", "examples/replays/harbor-win.json");
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").complete);
  const won = await observe();
  assert.deepEqual([won.hp, won.score, won.wave], [5, 31, 3]);
  await page.locator("#cursor").fill("600");
  await page.click("#skip");
  assert.equal((await observe()).wave, 2, "step over the wave boundary with upgrade and build");
  await page.click("#reset");
  await page.locator("#damage").fill("2");
  assert.equal((await observe()).tuning.damage, 2);
  await page.click("#defaults");
  assert.equal((await observe()).tuning.damage, 1);
  console.log("PASS idle, duplicate taps, rejected actions, stepping, save, seek, import, tuning");
}

async function playtestChecks() {
  const caps = await host("test", { op: "capabilities" });
  assert.equal(caps.result.version, 1);
  const click = await host("input", { steps: [{ click: { x: 122 / 960, y: 241 / 540 } }] });
  assert.ok(click.ok, click.error);
  assert.equal((await observe()).gold, 90);
  const denied = await host("test", { op: "action", gameAction: "build", gameArgs: { slot: 0 } });
  assert.equal(denied.ok, false);
  assert.equal((await observe()).gold, 90);
  const wave = await host("test", { op: "action", gameAction: "wave" });
  assert.equal(wave.result.after.state, "wave");
  const paused = await host("test", { op: "set_paused", paused: true });
  assert.equal(paused.result.paused, true);
  for (const hide of [true, false]) {
    const mode = await host("test", { op: "hide_debug_ui", enabled: hide });
    assert.equal(mode.result.visible, !hide);
    assert.equal(await page.isVisible("aside"), !hide);
    assert.equal(await page.isVisible("#paused"), !hide);
  }
  const patch = await host("feel", { op: "patch", patch: { defense: { speed: 1.5 } } });
  assert.ok(patch.ok, patch.error);
  assert.equal(patch.profile.defense.speed, 1.5);
  const before = await observe();
  assert.equal((await host("feel", { op: "patch", patch: { defense: { speed: 10 } } })).ok, false);
  assert.deepEqual(await observe(), before);
  const result = await host("test", { op: "action", gameAction: "advance", gameArgs: { ticks: 60 } });
  assert.equal(result.result.after.frame, before.frame + 60);
  const quick = (await observe()).lead.x;
  await page.click("#reset");
  await invoke("wave");
  await invoke("pause", { paused: true });
  await invoke("advance", { ticks: 60 });
  assert.ok(quick > (await observe()).lead.x + 20, "speed must change actual movement");
  await frame("preview");
  console.log("PASS LudBuild host capabilities, pointer, action rejection, pause, patch, motion readback");
}

async function hopChecks() {
  await page.click("#hop");
  assert.ok(await page.evaluate(() => !window.__ludFeel && !window.__ludBridge.actions.build));
  await shot("hop");
  await page.keyboard.down("ArrowRight");
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").playerPos.x > 97);
  await page.keyboard.down("KeyD");
  await page.keyboard.up("ArrowRight");
  assert.equal((await observe()).right, true);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  assert.equal((await observe()).right, false);
  await page.keyboard.up("KeyD");
  await page.click("#reset");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").landing > 0);
  assert.equal((await observe()).score, 1);
  assert.ok((await observe()).height > 120);
  if (process.env.LUD_INPUT) {
    const sent = await host("input", { steps: [{ keys: ["ArrowRight"], hold_ms: 180, wait_ms: 80 }] });
    assert.ok(sent.ok, sent.error);
    assert.ok((await observe()).playerPos.x > 92);
    assert.equal((await observe()).right, false);
  }
  await frame("hop");
  // A jump was pressed part-way through a run. Frame stepping must keep that input.
  await invoke("restart", { seed: 77 });
  assert.equal(await page.inputValue("#seed"), "77");
  await page.setInputFiles("#file", "examples/replays/hop-win.json");
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").complete);
  await page.locator("#cursor").fill("0");
  await page.click("#skip");
  assert.equal((await observe()).score, 1, "seek then step must retain future jump");
  await page.click("#skip");
  await page.click("#skip");
  assert.equal((await observe()).complete, true);
  await page.locator("#cursor").fill("35");
  await page.click("#pause");
  await page.waitForFunction(() => window.__ludBridge.invoke("observe").frame > 35);
  assert.equal((await observe()).right, false, "resume from replay must not leave a key held");
  await invoke("restart", { seed: 99 });
  assert.equal(await page.inputValue("#seed"), "99");
  await frame("branch");
  await page.click("#harbor");
  assert.ok(await page.evaluate(() => window.__ludFeel && !window.__ludBridge.actions.jump));
  console.log("PASS switching games, multi-key release, focus loss, short jump, landing");
}

async function mediaChecks() {
  const p = await pageFor(browser, false, errors);
  await p.goto(server.url);
  await p.click("#world");
  const verified = await p.evaluate(async () => {
    const { Application, Container, Graphics } = await import("./canvas/index.js");
    const { effects, sprites } = await import("./browser/index.js");
    const canvas = document.createElement("canvas");
    canvas.width = 32; canvas.height = 16;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "red"; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "blue"; ctx.fillRect(16, 0, 16, 16);
    const out = document.createElement("canvas").getContext("2d");
    const frame = sprites(canvas, 16, 16).clip(0, 2, 4);
    const sequence = [0, 3, 4, 7, 8].map(age => {
      frame(out, age, 0, 0);
      return out.getImageData(0, 0, 1, 1).data[0];
    });
    const lifetime = new AbortController();
    const context = new AudioContext();
    await context.resume();
    const sounds = effects(context, lifetime.signal, 1);
    const silence = context.createBuffer(1, 48000, 48000);
    const playing = [sounds.play(silence), sounds.play(silence)];
    sounds.stop();
    playing.push(sounds.play(silence));
    lifetime.abort();
    playing.push(sounds.play(silence));
    await context.close();
    const app = new Application();
    await app.init({ width: 200, height: 100, resolution: 3 });
    const group = app.stage.addChild(new Container());
    group.position.set(20, 30);
    group.scale.set(2);
    const box = group.addChild(new Graphics().rect(0, 0, 20, 20).fill(0xff0000));
    box.position.set(5, 6);
    let local;
    group.on("pointerdown", event => { local = event.getLocalPosition(group); });
    app.stage.hit(app.canvas.getContext("2d"), 40, 52)?.();
    let renders = 0;
    app.ticker.add(() => { renders++; app.destroy(); });
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    return { sequence, playing, local, renders, width: app.canvas.width };
  });
  assert.deepEqual(verified, { sequence: [255, 255, 0, 0, 255], playing: [true, false, true, false],
    local: { x: 10, y: 11 }, renders: 1, width: 400 });
  await p.close();
  console.log("PASS sprite timing and pixels, sound limits, nested hit coordinates, destroy during draw");
}

async function generatedGames() {
  const root = await mkdtemp(join(tmpdir(), "ludlite-starters-"));
  try {
    for (const scene of ["harbor", "hop"]) {
      const dir = join(root, "独立游戏 " + scene);
      const create = () => execFileSync(process.execPath, ["scripts/new.mjs", scene, dir], { stdio: "pipe" });
      create();
      assert.throws(create, /EEXIST/);
      const p = await pageFor(browser, true, errors);
      await p.goto(pathToFileURL(join(dir, "index.html")).href);
      await p.waitForURL("**/dist/index.html");
      const state = () => p.evaluate(() => window.__ludBridge.invoke("observe"));
      if (scene === "hop") {
        await p.keyboard.press("Space");
        await p.waitForFunction(() => window.__ludBridge.invoke("observe").landing > 0);
        assert.equal((await state()).score, 1);
        await p.click("#reset");
        assert.equal((await state()).score, 0);
      } else {
        await p.keyboard.press("1");
        assert.equal((await state()).gold, 90);
        await p.click("#action");
        await p.waitForFunction(() => window.__ludBridge.invoke("observe").frame >= 4);
        assert.equal((await state()).state, "wave");
        await p.click("#reset");
        assert.equal((await state()).gold, 150);
      }
      await p.close();
    }
  } finally { await rm(root, { recursive: true, force: true }); }
  console.log("PASS standalone game generation, non-overwrite, play and reset");
}

async function standalone() {
  const p = await pageFor(browser, false, errors);
  await p.goto(pathToFileURL("dist/index.html").href);
  assert.equal(await p.evaluate(() => Boolean(window.__ludBridge || window.__ludTest || window.__ludFeel)), false);
  await p.keyboard.press("1");
  assert.equal(await p.textContent("#stat1"), "90");
  await p.close();
  const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true });
  touch.on("pageerror", error => errors.push(error.message));
  await touch.goto(server.url);
  assert.equal(await touch.locator("canvas").getAttribute("width"), "1920");
  assert.ok(await touch.evaluate(() => document.body.scrollWidth <= innerWidth));
  const r = await touch.locator("canvas").boundingBox();
  await touch.touchscreen.tap(r.x + 261 * r.width / 960, r.y + 341 * r.height / 540);
  assert.equal(await touch.textContent("#stat1"), "90");
  await touch.tap("#hop");
  await touch.tap("#jump");
  await touch.waitForFunction(() => document.querySelector("#stat3").textContent === "1");
  await touch.close();
  console.log("PASS offline HTML, no public debug hooks, narrow screen and 3x touch coordinates");
}

try {
  await harborChecks();
  if (process.env.LUD_INPUT) await playtestChecks();
  else console.log("SKIP external host script (set LUD_INPUT to web_game_input.js)");
  await hopChecks();
  await standalone();
  await mediaChecks();
  await generatedGames();
  assert.deepEqual(errors, []);
  await writeFile("reports/actions.json", JSON.stringify(trace, null, 2));
} catch (error) {
  await shot("failure");
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  server.close();
}
