import { expect, test } from "vitest";
import { installTarget, REPO_URL } from "../config";
import { faqs } from "./faq";
test("draft and unverified targets route to source", () => {
  for (const bad of [undefined, REPO_URL + "/releases/latest", "https://example.com/download.dmg", "bad"]) {
    const target = installTarget(bad);
    expect(target.url).toBe(REPO_URL + "#install");
    expect(target.metadata).toEqual({ installUrl: target.url });
    expect(target.label).toContain("source");
  }
});
test("verified versioned assets supply every install surface", () => {
  const asset = REPO_URL + "/releases/download/v1.2.3/catalog_1.2.3_universal.dmg";
  const target = installTarget(asset);
  expect(target.metadata).toEqual({ downloadUrl: asset });
  expect(target.url).toBe(asset);
  expect(target.label).toContain("Download");
});
test("FAQ documents actual NVD key requirement and outbound checks", () => {
  expect(JSON.stringify(faqs)).toContain("requires an NVD API key");
  expect(JSON.stringify(faqs)).toContain("registries");
});
