import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const html = await readFile("dist/index.html", "utf8");
const target = process.env.PUBLIC_CATALOG_VERIFIED_DMG || "https://github.com/xooxoxxo/catalog#install";
assert.equal(html.split('href="' + target + '"').length - 1, 4);
const docs = [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map((m) =>
  JSON.parse(m[1]),
);
const product = docs.find((doc) => doc["@type"] === "SoftwareApplication");
assert.equal(product[process.env.PUBLIC_CATALOG_VERIFIED_DMG ? "downloadUrl" : "installUrl"], target);
assert.ok(!html.includes("/releases/latest"));
assert.ok(
  docs
    .find((doc) => doc["@type"] === "FAQPage")
    .mainEntity.some((q) => q.acceptedAnswer.text.includes("requires an NVD API key")),
);
console.log("4 links, release metadata and FAQ verified", target);
