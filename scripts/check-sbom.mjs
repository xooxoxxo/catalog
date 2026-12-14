import { build } from "vite";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const result = await build({
  configFile: false,
  logLevel: "error",
  build: { ssr: "src/lib/exportFormats.ts", write: false },
});
const code = result.output.find((chunk) => chunk.type === "chunk" && chunk.isEntry).code;
const { buildSbom } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const items = ["npm", "bun", "pipx", "cargo", "app", "go", "brew"].map((source) => ({
  source,
  name: source === "npm" ? "@scope/tool" : "sample-" + source,
  version: "1.2.3",
}));
const json = buildSbom(items, new Date().toISOString());
assert.equal(JSON.parse(json).components.length, items.length);
await writeFile(process.argv[2], json);
