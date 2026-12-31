import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function pack(root) {
  const [html, js] = await Promise.all([
    readFile(join(root, "game/shell.html"), "utf8"),
    build({ entryPoints: [join(root, "game/play/start.ts")], target: "es2022", minify: true, bundle: true, write: false }),
  ]);
  if (html.split("/*LUDLITE*/").length !== 2) throw Error("Keep one /*LUDLITE*/ in the game/shell.html script tag");
  const code = js.outputFiles[0].text;
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "dist/index.html"), html.replace("/*LUDLITE*/", () => code));
}

if (process.argv[1] === import.meta.filename) await pack(process.cwd());
