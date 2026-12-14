import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
const files = await readdir("dist/assets");
const main = files.find((name) => /^index-.*\.js$/.test(name));
assert.ok(main && files.some((name) => /^ReadmeView-.*\.js$/.test(name)), "Expected separate README chunk");
const data = await readFile("dist/assets/" + main);
console.log("Startup JS bytes", data.length, "gzip", gzipSync(data).length);
assert.ok(data.length < 825000 && gzipSync(data).length < 250000, "Review changes to the startup bundle");
