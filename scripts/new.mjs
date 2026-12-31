import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pack } from "./pack-game.mjs";

const [scene, directory] = process.argv.slice(2);
if (!directory || !["hop", "harbor"].includes(scene))
  throw Error("Usage: pnpm new <harbor|hop> <new-directory>");
const dest = resolve(directory);
const load = async path => JSON.parse(await readFile(path, "utf8"));
const write = (file, data) => writeFile(join(dest, file), JSON.stringify(data, null, 2) + "\n");
const title = scene === "hop" ? "海岸信使" : "雾港守卫";
const html = await readFile("scripts/game.html", "utf8");
const pkg = await load("package.json");
const { esbuild, typescript } = pkg.devDependencies;
await mkdir(dest); // Never merge into or replace an existing directory.
for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) await cp(file, join(dest, file));
for (const part of ["core", "browser"]) await cp("dist/" + part, join(dest, "src", part), { recursive: true });
await mkdir(join(dest, "game/play"), { recursive: true });
for (const file of ["rules.ts", "view.ts", "controls.ts", "start.ts"])
  await cp(join("examples", scene, file), join(dest, "game/play", file));
await cp("examples/paint.ts", join(dest, "game/paint.ts"));
await mkdir(join(dest, "scripts"));
for (const file of ["check.mjs", "pack-game.mjs"]) await cp("scripts/" + file, join(dest, "scripts", file));
const check = "tsc -p tsconfig.logic.json && tsc --noEmit && node scripts/check.mjs game";
await write("package.json", {
  name: "ludlite-" + scene, private: true, ludlite: { version: pkg.version }, type: "module", packageManager: pkg.packageManager,
  engines: pkg.engines, scripts: {
    check, build: check + " && node scripts/pack-game.mjs",
  }, devDependencies: { esbuild, typescript }, pnpm: pkg.pnpm,
});
await write("tsconfig.json", { ...await load("tsconfig.json"), include: ["game"] });
await write("tsconfig.logic.json", { ...await load("tsconfig.logic.json"), include: ["game/play/rules.ts"] });
await writeFile(join(dest, ".gitignore"), "/node_modules/\n/dist/\n/.cache/\n");
await writeFile(join(dest, "index.html"), '<meta charset="utf-8"><meta http-equiv="refresh" content="0;url=dist/index.html"><a href="dist/index.html">开始游戏</a>\n');
const notice = await readFile("LICENSE", "utf8");
await writeFile(join(dest, "game/shell.html"), html.replace("<!doctype html>", `<!doctype html>\n<!-- LudLite\n${notice}-->`).replaceAll("{{title}}", title)
  .replace("{{buttons}}", scene === "hop" ? '<button id="left">←</button><button id="right">→</button>' : ""));
await writeFile(join(dest, "LUDBUILD.md"), [
  "# " + title, "",
  "打开 dist/index.html 即可游玩。编辑前用 pnpm install 安装构建工具，修改后运行 pnpm build。也支持 npm install 和 npm run build。",
  "game/play/rules.ts 负责规则和动作，game/play/view.ts 负责绘图。入口为 game/play/start.ts。src 中的 JS 和声明来自 LudLite " + pkg.version + "。",
  "游戏在 LudBuild 试玩宿主内才挂载调试接口。读取 observe 后，按 actions 列表发出动作，检查 before 和 after。",
  "规则或操作含义改变时更新游戏 id。保留固定步长，用同一输入重放验证。", "",
].join("\n"));
await pack(dest);
console.log("Created", join(dest, "dist/index.html"));
