import type { Outcome, Report } from "../hooks/useReport";
export type CoverageProps = { state: Outcome; cancel?: () => void; report: Report<unknown> | null };
export function Coverage({ state, report, cancel, unit = "tools" }: CoverageProps & { unit?: string }) {
  const messages = {
    cancelled: "Check cancelled. Run again when ready.",
    unstarted: "Ready to check",
    running: "Checking…",
    stale: "Inventory changed. Check again.",
    failed: "Check failed. Retry when ready.",
    partial: "Check incomplete",
    unavailable: "Nothing eligible to check",
    complete: "Check complete",
  };
  return (
    <div className="coverage" role="status" data-state={state}>
      <b>{messages[state]}</b>
      {!!report?.completed_at && <time>{new Date(report.completed_at * 1000).toLocaleString()}</time>}
      {state === "running" && cancel && (
        <button className="link-chip" onClick={cancel}>
          Cancel check
        </button>
      )}
      {report && state !== "stale" && (
        <>
          <span>
            {report.checked} of {report.total} {unit} checked · {report.skipped} skipped
          </span>
          {report.total > 0 && <progress max={report.total} value={report.checked} aria-label="Checked" />}
          {report.errors.slice(0, 3).map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </>
      )}
    </div>
  );
}
