import { attachPreview, Player, saveSlot, surface } from "../src/browser/index.js";
import type { Recording } from "../src/core/index.js";
import { harborControls, islandAt } from "./harbor/controls.js";
import { cost, harbor, price, waves } from "./harbor/rules.js";
import { harborArt } from "./harbor/view.js";
import { hopControls } from "./hop/controls.js";
import { floor, hop } from "./hop/rules.js";
import { hopArt } from "./hop/view.js";
import { width, height } from "./paint.js";

function el<T extends HTMLElement = HTMLElement>(id: string) {
  const element = document.getElementById(id);
  if (!element) throw new Error("Missing #" + id);
  return element as T;
}
const input = (id: string) => el<HTMLInputElement>(id);
const button = (id: string) => el<HTMLButtonElement>(id);
const canvas = el<HTMLCanvasElement>("world");
const surface2d = surface(canvas, width, height);
const icons = {
  reset: "M4 10a8 8 0 1 1 1 7 M4 4v6h6",
  play: "M6 4l14 8-14 8Z",
  pause: "M8 5v14 M16 5v14",
  left: "M20 12H4m7-7-7 7 7 7",
  right: "M4 12h16m-7-7 7 7-7 7",
  panel: "M3 4h18v16H3z M15 4v16",
};
function icon(key: keyof typeof icons) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[key] + '"/></svg>';
}
for (const element of document.querySelectorAll<HTMLElement>("[data-icon]"))
  element.innerHTML = icon(element.dataset.icon as keyof typeof icons);

function label(id: string, value: number | string) {
  const item = el(id);
  if (item.textContent !== String(value)) item.textContent = String(value);
}
function notice(message = "", warning = false) {
  label("notice", message);
  el("notice").classList.toggle("warn", warning);
}
function attempt(fn: () => void) {
  try { fn(); }
  catch (e) { notice(e instanceof Error ? e.message : String(e), true); }
}
function showStats(values: (number | string)[], labels: string[]) {
  for (const [i, value] of values.entries()) {
    label("stat" + (i + 1), value);
    label("what" + (i + 1), labels[i]!);
  }
}

let game: ReturnType<typeof startHarbor> | ReturnType<typeof startHop>;
let tape: Recording | undefined;
let lastPanel = 0;
let lastSeed: number | undefined;
let loading = 0;
function panel(force = false) {
  if (!game) return;
  const now = performance.now();
  if (!force && now - lastPanel < 130 && !game.paused && game.session.active && el("paused").hidden) return;
  lastPanel = now;
  const { session, paused } = game;
  if (lastSeed !== session.seed) {
    lastSeed = session.seed;
    input("seed").value = String(session.seed);
  }
  const stats = game.stats();
  label("tick", session.tick);
  label("cost", stats.workMs ? stats.workMs.toFixed(2) + " ms" : "—");
  label("dropped", stats.dropped);
  label("status", paused ? "已暂停" : session.active ? "运行中" : "待命");
  el("status").dataset.paused = String(paused);
  el("paused").hidden = !paused;
  const key = paused ? "play" : "pause";
  if (el("pause").dataset.icon !== key) {
    el("pause").innerHTML = icon(key) + (paused ? "继续" : "暂停");
    el("pause").dataset.icon = key;
  }
  button("step").disabled = button("skip").disabled = !paused || !session.active;
  button("primary").disabled = paused || session.state.phase !== "plan";
  button("save").disabled = button("export").disabled = !session.canRecord;
  if (!paused || (!session.active && session.tick === 0)) tape = undefined;
  el("scrub").hidden = !paused || !session.canRecord || !(tape?.tick || session.tick);
  if (paused && session.canRecord) {
    input("cursor").max = String(tape?.tick ?? session.tick);
    input("cursor").value = String(session.tick);
    label("position", session.tick + " / " + input("cursor").max);
  }
  if (el<HTMLDetailsElement>("details").open)
    label("state", JSON.stringify(session.observe(), null, 2));
}

function finish(message: string) {
  el("result").hidden = message === "";
  label("outcome", message);
}

function startHarbor() {
  const art = harborArt(surface2d.ctx);
  let hover = -1;
  let last = "";
  let player: Player<Parameters<typeof harbor.step>[0], typeof harbor.actions>;
  player = new Player(harbor, { draw(s) {
    art(s, hover, !sidebar.hidden && input("inspect").checked);
    const status = [s.phase, s.gold, s.hp, s.wave, s.tuning.damage, s.tuning.speed, hover].join("/");
    if (status !== last) {
      last = status;
      showStats([s.gold, s.hp, s.wave + " / " + waves.length], ["金币", "灯塔生命", "波次"]);
      finish(s.phase === "won" ? "航道安全 · 守卫成功" : s.phase === "lost" ? "灯塔失守" : "");
      const tower = s.towers[hover];
      let hint = "点击岛上的 + 建塔，守住灯塔";
      if (s.phase === "wave") hint = "第 " + s.wave + " 波来袭 · 已击沉 " + s.destroyed + " 艘";
      if (tower) hint = "岛 " + (hover + 1) + " · " + (tower.level === 3 ? "已满级" :
        (tower.level ? "升级 " : "建塔 ") + price(tower.level) + " 金币");
      if (s.phase === "plan") label("primary", "开始第 " + (s.wave + 1) + " 波");
      else if (s.phase === "wave") label("primary", "防守中");
      else {
        label("primary", "已结束");
        hint = "共击沉 " + s.destroyed + " 艘敌船";
      }
      label("hint", hint);
      for (const key of ["damage", "speed"] as const) {
        input(key).value = String(s.tuning[key]);
        label(key + "Value", s.tuning[key].toFixed(1) + "×");
      }
    }
    if (player) panel();
  } }, 42);
  const signal = player.signal;
  const select = (index: number) => {
    if (player.paused) return notice("请先继续游戏。", true);
    const tower = player.session.state.towers[index];
    if (!tower) return;
    if (player.send(tower.level ? "upgrade" : "build", { slot: index })) {
      notice("岛 " + (index + 1) + " · 炮塔等级 " + tower.level);
    } else notice(tower.level === 3 ? "炮塔已满级。" : "金币不足，击沉敌船可获得金币。", true);
    panel(true);
  };
  function pointTo(i: number) {
    if (i === hover) return;
    hover = i;
    canvas.style.cursor = hover < 0 ? "default" : "pointer";
    player.refresh();
  }
  canvas.addEventListener("pointermove", e => pointTo(islandAt(surface2d.point(e)) ?? -1), { signal });
  canvas.addEventListener("pointerleave", () => pointTo(-1), { signal });
  const wave = () => {
    if (player.send("wave", {})) notice();
    panel(true);
  };
  button("primary").addEventListener("click", wave, { signal });
  const { apply, reset, feel } = harborControls(player, canvas, surface2d.point, select, wave, () => {
    tape = undefined;
    panel(true);
  });
  for (const key of ["damage", "speed"] as const)
    input(key).addEventListener("input", () => apply({ [key]: input(key).valueAsNumber }), { signal });
  attachPreview(player, { feel, setDebugUiVisible });
  button("defaults").addEventListener("click", reset, { signal });
  return player;
}

function startHop() {
  const art = hopArt(surface2d.ctx);
  let keys: ReturnType<typeof hopControls>;
  let player: Player<Parameters<typeof hop.step>[0], typeof hop.actions>;
  player = new Player(hop, { draw(s, tick) {
    art(s, tick, !sidebar.hidden && input("inspect").checked);
    if (s.phase !== "moving" || tick % 6 === 0 || player?.paused) {
      showStats([Math.round(s.x), Math.round(s.vy), s.jumped], ["横坐标", "纵速", "起跳"]);
      label("apex", Math.round(floor - s.apex) + " px");
      label("flight", s.takeoff && s.landed > s.takeoff ? (s.landed - s.takeoff) + " 帧" : "—");
      finish(s.phase === "won" ? "信件已送达" : s.phase === "fell" ? "落水了，再试一次" : "");
    }
    if (player) panel();
  }, release: () => keys?.clear() }, 42);
  keys = hopControls(player, el("left"), el("right"), el("jump"));
  attachPreview(player, { setDebugUiVisible });
  return player;
}

function switchGame(kind: "harbor" | "hop") {
  if (game?.session.game.id.startsWith(kind + "/")) return;
  loading++;
  const switching = Boolean(game);
  game?.dispose();
  tape = undefined;
  const defense = kind === "harbor";
  button("harbor").setAttribute("aria-pressed", String(defense));
  button("hop").setAttribute("aria-pressed", String(!defense));
  label("title", defense ? "雾港守卫" : "海岸信使");
  label("kicker", defense ? "01  /  HARBOR WATCH" : "02  /  COAST RUN");
  label("hint", defense ? "" : "跨过两道海峡，抵达橙色旗帜");
  label("guide", defense ? "建塔 " + cost + " 金币 · 再点升级 · 数字键 1–6 选岛，空格开波" : "方向键或 A / D 移动，空格跳跃。也可以按住方向按钮再跳。");
  el("tune").hidden = button("primary").hidden = !defense;
  el("motion").hidden = document.querySelector<HTMLElement>(".pads")!.hidden = defense;
  canvas.style.cursor = "default";
  input("seed").value = "42";
  notice();
  game = defense ? startHarbor() : startHop();
  manual = undefined;
  if (switching) canvas.focus({ preventScroll: true });
  panel(true);
}

function restart(seed: number) {
  loading++;
  game.reset(seed);
  game.pause(false);
  input("seed").value = String(seed);
  tape = undefined;
  panel(true);
  notice();
  canvas.focus({ preventScroll: true });
}

button("harbor").onclick = () => switchGame("harbor");
button("hop").onclick = () => switchGame("hop");
function isHop(current: typeof game): current is ReturnType<typeof startHop> {
  return current.session.game.id === hop.id;
}

button("pause").onclick = () => {
  // On manual takeover, recorded key-downs have no matching physical key-up.
  if (game.paused && isHop(game)) {
    for (const direction of ["left", "right"] as const)
      if (game.session.state[direction]) game.session.send("move", { direction, down: false });
  }
  game.pause(!game.paused);
  panel(true);
  canvas.focus({ preventScroll: true });
};
for (const [name, ticks] of [["step", 1], ["skip", 60]] as const) {
  button(name).onclick = () => attempt(() => {
    if (tape && game.session.tick < tape.tick) return seek(Math.min(game.session.tick + ticks, tape.tick));
    tape = undefined;
    game.advance(ticks);
    panel(true);
  });
}
button("reset").onclick = button("again").onclick = () => restart(game.session.seed);
button("start").onclick = () => attempt(() => restart(input("seed").valueAsNumber));
input("inspect").onchange = () => game.refresh();
el("details").addEventListener("toggle", () => panel(true));
const sidebar = document.querySelector("aside")!;
button("mode").onclick = () => setDebugUiVisible(sidebar.hidden);
function setDebugUiVisible(visible: boolean) {
  const wide = !visible;
  document.querySelector("main")!.classList.toggle("wide", wide);
  sidebar.hidden = wide;
  button("mode").lastElementChild!.textContent = wide ? "显示调试台" : "隐藏调试台";
  button("mode").setAttribute("aria-label", wide ? "显示调试台" : "隐藏调试台");
  game.refresh();
}
let manual: ReturnType<typeof saveSlot> | undefined;
const slot = () => manual ??= saveSlot(game.session.game.id, "manual");
button("save").onclick = () => attempt(() => {
  slot().save(game.session.record());
  notice("已保存至此浏览器 · 第 " + game.session.tick + " 帧");
});
button("load").onclick = () => attempt(() => {
  loading++;
  const source = slot().load(game);
  if (source === "empty") return notice("当前游戏没有本地存档。", true);
  restored(source === "backup" ? "已恢复上一份有效备份" : "已读取存档");
});
function restored(message: string) {
  tape = undefined;
  input("seed").value = String(game.session.seed);
  panel(true);
  notice(message + " · 已暂停，可拖动时间轴回看。");
}
input("cursor").oninput = () => attempt(() => seek(input("cursor").valueAsNumber));
function seek(tick: number) {
  tape ??= game.session.record();
  game.restore({ ...tape, tick, events: tape.events.filter(event => event.tick <= tick) });
  panel(true);
  notice(tick < tape.tick ? "逐帧回看保留原操作，点击继续可接手这一局。" : "已回到记录末尾。");
}
button("export").onclick = () => attempt(() => {
  const record = game.session.record();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(record)], { type: "application/json" }));
  link.download = record.game.split("/")[0] + "-" + record.seed + "-" + record.tick + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  notice("已导出回放 · " + record.events.length + " 条操作");
});
button("import").onclick = () => input("file").click();
input("file").onchange = async () => {
  const file = input("file").files?.[0];
  input("file").value = "";
  if (!file) return;
  const request = ++loading;
  if (file.size > 4 * 1024 * 1024) return notice("回放文件超过 4 MiB。", true);
  try {
    const data: unknown = JSON.parse(await file.text());
    if (request === loading) { game.restore(data); restored("已加载回放"); }
  } catch { if (request === loading) notice("回放无效或玩法版本不匹配，原进度保留。", true); }
};
window.addEventListener("resize", () => { surface2d.resize(); game.refresh(); });
switchGame("harbor");
