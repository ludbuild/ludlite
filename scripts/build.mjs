import { build, transform } from "esbuild";
import { gzipSync } from "node:zlib";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

await mkdir("dist", { recursive: true });
const options = { bundle: true, write: false, format: "esm", target: "es2022", minify: true };
const sizes = {};
async function emit(name, config, budget) {
  const { outputFiles: [out] } = await build({ ...options, ...config });
  const bytes = gzipSync(out.contents, { level: 9 }).length;
  sizes[name] = { min: out.contents.length, gzip: bytes };
  if (bytes > budget) throw Error(name + " gzip " + bytes + " > " + budget + ". Keep optional features separate.");
  await writeFile("dist/" + name + ".js", out.contents);
  return out.text;
}

await emit("engine", { entryPoints: ["src/core/index.ts"] }, 4096);
await emit("ludlite", { stdin: {
  contents: 'export * from "./src/core/index.ts";export * from "./src/browser/index.ts";',
  resolveDir: process.cwd(),
} }, 8192);
await emit("canvas", { entryPoints: ["src/canvas/index.ts"] }, 5120);
await copyFile("src/canvas/index.ts", "dist/lud-canvas.ts");
await build({ entryPoints: ["examples/harbor/rules.ts", "examples/hop/rules.ts"],
  outdir: "dist/rules", bundle: true, format: "esm", platform: "node" });
const html = await readFile("examples/index.html", "utf8");
const css = await transform(await readFile("examples/style.css", "utf8"), { loader: "css", minify: true });
const js = await emit("play", { entryPoints: ["examples/main.ts"], format: "iife" }, 24576);
await writeFile("dist/index.html", html.replace("/*STYLE*/", () => css.code).replace("/*SCRIPT*/", () => js));
await writeFile("dist/sizes.json", JSON.stringify(sizes, null, 2));
console.table(sizes);
