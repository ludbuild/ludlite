import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { posix, sep } from "node:path";
const { dirname, join } = posix;

const fixes = {
  Date: "Use tick * STEP for simulation time.",
  performance: "Use the tick number. Only measure time in the browser adapter.",
  setTimeout: "Store a deadline tick in state.",
  setInterval: "Run periodic changes in game.step().",
  requestAnimationFrame: "Mount a Player. Only one adapter may own the game clock.",
  getImageData: "Keep pixel reads outside gameplay. Cache a layer or hit-test geometry.",
  putImageData: "Use a cached image, atlas or layer instead of a per-frame upload.",
  readPixels: "Use state to debug gameplay. Read pixels only in external probes.",
};
let errors = 0;
const starter = process.argv[2] === "game";
for (const dir of starter ? ["game"] : ["src", "examples"]) {
  for (const path of readdirSync(dir, { recursive: true })) {
    if (!path.endsWith(".ts")) continue;
    const file = join(dir, path.split(sep).join("/"));
    const text = readFileSync(file, "utf8");
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const logic = file.startsWith("src/core/") || file.endsWith("/rules.ts");
    const fail = (node, reason) => {
      const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
      console.error(file + ":" + line, reason);
      errors++;
    };
    if (ast.getLineStarts().length > 701) fail(ast, "Split this file by responsibility (700 lines).");
    function visit(node) {
      const spec = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier;
      if (spec && ts.isStringLiteral(spec)) {
        const target = join(dirname(file), spec.text);
        if (logic && !target.startsWith("src/core/"))
          fail(node, "Rules may only import core. Move rendering and I/O into a view.");
        if (dir === "src" && (!spec.text.startsWith(".") || !target.startsWith("src/")))
          fail(node, "Runtime dependencies must live inside src/. Move tools to scripts/.");
        if (dir !== "src" && target.startsWith("src/") && !target.endsWith("/index.js"))
          fail(node, "Use the public core, browser or canvas entry point.");
      }
      if (logic && ts.isIdentifier(node) && ["Date", "performance", "setTimeout", "setInterval"].includes(node.text))
        fail(node, fixes[node.text]);
      if (logic && ts.isIdentifier(node) && ["Math", "globalThis", "crypto"].includes(node.text)) {
        const parent = node.parent;
        if (node.text !== "Math" || !ts.isPropertyAccessExpression(parent) || parent.name.text === "random")
          fail(node, "Use randomStream(seed) and deterministic game state instead of global sources.");
      }
      if (logic && (ts.isAwaitExpression(node) || node.kind === ts.SyntaxKind.AsyncKeyword || node.kind === ts.SyntaxKind.ImportKeyword))
        fail(node, "Rules must finish in one tick. Load assets before starting the game.");
      if (ts.isCallExpression(node)) {
        const fn = node.expression;
        const name = ts.isPropertyAccessExpression(fn) ? fn.name.text : fn.getText(ast);
        if (["getImageData", "putImageData", "readPixels"].includes(name) ||
            (dir !== "src" && ["setInterval", "requestAnimationFrame"].includes(name)))
          fail(node, fixes[name]);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
}
if (errors) process.exitCode = 1;
else console.log("Boundaries, simulation clocks and frame readbacks OK.");
