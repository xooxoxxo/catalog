import type { EnrichedItem } from "../types";
import { idToken } from "./idToken";

type Package = Pick<EnrichedItem, "id" | "source" | "name">;
// An App Store purchase has an app display category and a numeric manager identity.
export function provider(item: Pick<Package, "id" | "source">) {
  return item.id.startsWith("mas:") ? "mas" : item.source;
}
const capabilities: Record<string, { restore: boolean; updates?: string; advisories?: string }> = {
  brew: { restore: true, updates: "brew", advisories: "NVD" },
  cask: { restore: true, updates: "brew", advisories: "NVD" },
  mas: { restore: true, updates: "mas" },
  npm: { restore: true, updates: "npm", advisories: "OSV" },
  cargo: { restore: true, advisories: "OSV" },
  pipx: { restore: true, advisories: "OSV" },
  uv: { restore: true, advisories: "OSV" },
  bun: { restore: false, advisories: "OSV" },
};
export const updateSources = Object.keys(capabilities).filter((s) => capabilities[s].updates);
export const supportsChecks = (managers: Set<string>) =>
  Object.entries(capabilities).some(([s, c]) => c.advisories && managers.has(s));
export const supportsUpdates = (managers: Set<string>) =>
  updateSources.some((s) => managers.has(capabilities[s].updates!));
function validToken(name: string) {
  return /^[a-zA-Z0-9_@+][a-zA-Z0-9@+_.\/-]*$/.test(name) && !name.includes("..");
}
export function restorable(item: Package) {
  const source = provider(item);
  if (!capabilities[source]?.restore || !item.id.startsWith(source + ":")) return false;
  const token = idToken(item.id);
  if (source === "mas") return /^\d+$/.test(token);
  return validToken(token) && (source === "cask" || validToken(item.name));
}
export const updatable = (item: Package) => restorable(item) && !!capabilities[provider(item)]?.updates;
