import { Coverage, type CoverageProps } from "./Coverage";
import { provider, updateSources as SOURCES } from "../lib/provider";

import { CheckCircle, ArrowRight } from "@phosphor-icons/react";
import type { EnrichedItem } from "../types";
import { upgradeCommand } from "../lib/upgrade";
import { buildUpdateScript } from "../lib/updateScript";
import { CopyButton } from "./CopyButton";

export function UpdatesView({
  outdated,
  updates,
  coverage,
  checking,
  onRecheck,
}: {
  outdated: EnrichedItem[];
  updates: Record<string, { current: string; latest: string }>;
  coverage: CoverageProps;
  checking: boolean;
  onRecheck: () => void;
}) {
  const script = buildUpdateScript(outdated);
  const bySource = (s: string) => outdated.filter((i) => provider(i) === s);

  return (
    <>
      <p className="doctor-intro">
        Ask Homebrew, npm and the App Store about installed versions. These checks may contact their registries.
      </p>
      <button className="tbtn accent" onClick={onRecheck} disabled={checking}>
        {checking ? "Checking…" : coverage.state === "unstarted" ? "Check for updates" : "Check again"}
      </button>
      <Coverage {...coverage} unit="managers" />
      {script && (
        <details className="coverage">
          <summary>Review update commands</summary>
          <p>These commands are for manual review. Catalog will only copy them.</p>
          <pre>{script}</pre>
          <CopyButton text={script} title="Copy update commands" />
        </details>
      )}
      {coverage.state === "complete" && !checking && outdated.length === 0 && (
        <div className="doctor-clear">
          <CheckCircle weight="fill" size={34} className="ok" />
          <span className="big">Up to date</span>
          <span>No updates found by the checked managers.</span>
        </div>
      )}

      {SOURCES.map((s) => {
        const group = bySource(s);
        if (group.length === 0) return null;
        return (
          <div key={s} className="upd-group">
            <div className="upd-head">
              {s}
              <span className="cnt mono">{group.length}</span>
            </div>
            {group.map((it) => {
              const u = updates[it.id];
              const cmd = upgradeCommand(it);
              return (
                <div key={it.id} className="upd-row">
                  {cmd && <CopyButton text={cmd} title="Copy upgrade command" />}
                  <span className="upd-name">{it.display_name}</span>
                  <span className="upd-ver mono">
                    {u?.current} <ArrowRight size={11} weight="bold" /> {u?.latest}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
