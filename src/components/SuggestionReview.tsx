import { useState } from "react";
import type { EnrichedItem, Suggestion } from "../types";
export type Proposed = { it: EnrichedItem; suggestion: Partial<Suggestion> };
export function SuggestionReview({
  proposals,
  apply,
  discard,
}: {
  proposals: Proposed[];
  apply: (items: Proposed[]) => Promise<void>;
  discard: () => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const fields = ["description", "tags"] as const;
  const changes = proposals.flatMap(({ it, suggestion }) => {
    const keys = fields.filter((k) => chosen.has(it.id + ":" + k));
    return keys.length ? [{ it, suggestion: Object.fromEntries(keys.map((k) => [k, suggestion[k]])) }] : [];
  });
  return (
    <>
      <p>Select the fields to replace. Unselected fields stay unchanged.</p>
      {proposals.map(({ it, suggestion }) => (
        <fieldset className="coverage" key={it.id} disabled={saving}>
          <legend>{it.display_name}</legend>
          {fields
            .filter((k) => k in suggestion)
            .map((k) => {
              const key = it.id + ":" + k;
              return (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={chosen.has(key)}
                    onChange={() =>
                      setChosen((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      })
                    }
                  />{" "}
                  {k} · {String(it[k] ?? "") || "empty"} → {String(suggestion[k])}
                </label>
              );
            })}
        </fieldset>
      ))}
      <button
        className="primary"
        disabled={!changes.length || saving}
        onClick={async () => {
          setSaving(true);
          try {
            await apply(changes);
          } finally {
            setSaving(false);
          }
        }}
      >
        Save selected ({changes.length})
      </button>
      <button className="ghost" disabled={saving} onClick={discard}>
        Discard suggestions
      </button>
    </>
  );
}
