import { serve } from "./server.mjs";
import { watch } from "node:fs";
import { execFileSync } from "node:child_process";

function refresh() {
  try { execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "inherit" }); }
  catch { console.error("Build failed, fix the error and save again."); }
}
refresh();
const server = await serve("dist", Number(process.env.PORT ?? 4173));
console.log("LudLite · " + server.url + " · refresh the page after saving");
let timer;
for (const dir of ["src", "examples"]) watch(dir, { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 100);
});
