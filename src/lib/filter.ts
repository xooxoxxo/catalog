import Fuse from "fuse.js";
import type { EnrichedItem } from "../types";

export function filterItems(items: EnrichedItem[], query: string): EnrichedItem[] {
  return createSearch(items)(query);
}
export function createSearch(items: EnrichedItem[]) {
  const fuse = new Fuse(items, {
    keys: ["display_name", "name", "description", "tags", "source"],
    threshold: 0.3,
    ignoreLocation: true,
  });
  return (q: string) => (q.trim() ? fuse.search(q.trim()).map((r) => r.item) : items);
}
