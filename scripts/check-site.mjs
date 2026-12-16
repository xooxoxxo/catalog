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

// Check the compiled HTML, where Astro can drop whitespace around inline links.
const repo = "https://github.com/xooxoxxo/catalog";
const faq = html.match(/<section\b[^>]*\bid="faq"[^>]*>(.*?)<\/section>/s)?.[1];
const footer = html.match(/<footer\b[^>]*>(.*?)<\/footer>/s)?.[1];
assert.ok(faq && footer, "Expected the FAQ and footer");
const links = [...faq.matchAll(/<li\b[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>\s*<\/li>/gs)];
assert.deepEqual(links.map(([, href, label]) => [href, label]), [
  [repo + "/issues", "View issues on GitHub"],
  [repo, "Browse the source code"],
]);
for (const domain of ["xo.vision", "jovian.company"]) {
  assert.ok(footer.includes(`href="https://${domain}"`), `Missing link to ${domain}`);
}
assert.ok(footer.replace(/<[^>]+>/g, "").includes("Built by xo.vision, a division of jovian.company."));

// Readers without motion or JavaScript still need all five examples in the HTML.
assert.ok(!html.includes("Replay examples"), "Checks follow the scroll position");
const checks = [...html.matchAll(/<article\b[^>]*data-check="([^"]+)"[^>]*>(.*?)<\/article>/gs)];
assert.deepEqual(checks.map(([, kind]) => kind), ["security", "updates", "disk", "doctor", "deps"]);
for (const [, kind, card] of checks) {
  assert.match(card, /<svg\b[^>]*aria-hidden="true"/, kind);
  assert.match(card, /<strong\b[^>]*>[^<]+<\/strong>/, kind);
  assert.match(card, /<h3\b[^>]*>[^<]+<\/h3>/, kind);
}
console.log("Install links, metadata, check examples, FAQ and footer verified", target);
