// Compare equivalent queries against fresh and reused indexes on the same host.
import { build } from "vite";
import assert from "node:assert/strict";
const result = await build({
  configFile: false,
  logLevel: "error",
  ssr: { noExternal: true },
  build: { ssr: "src/lib/filter.ts", write: false },
});
const code = result.output.find((c) => c.type === "chunk" && c.isEntry).code;
const { filterItems, createSearch } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
const queries = ["pack", "helper", "package-31", "library", "zzz"];
const median = (ms) => ms.sort((a, b) => a - b)[Math.floor(ms.length / 2)].toFixed(2);
for (const n of [500, 2500, 10000]) {
  const rows = Array.from({ length: n }, (_, i) => ({
    id: "npm:p" + i,
    name: "package-" + i,
    display_name: "package-" + i,
    source: "npm",
    tags: ["test", "js"],
    description: "example library " + i,
  }));
  const lookup = createSearch(rows);
  const fresh = [],
    reused = [];
  for (let i = 0; i < 20; i++) {
    const q = queries[i % queries.length];
    const start = performance.now(),
      a = filterItems(rows, q),
      mid = performance.now(),
      b = lookup(q),
      end = performance.now();
    assert.deepEqual(
      a.map((r) => r.id),
      b.map((r) => r.id),
    );
    if (i >= 5) {
      fresh.push(mid - start);
      reused.push(end - mid);
    }
  }
  console.log(n, "rows · median ms · rebuilt", median(fresh), "reused", median(reused));
}
