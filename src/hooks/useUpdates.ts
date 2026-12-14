import { useMemo } from "react";
import { useReport } from "./useReport";
import type { Update } from "../types";
export function useUpdates(revision: number) {
  const result = useReport<Update>("check_updates", revision, "Update check");
  const updates = useMemo(
    () => Object.fromEntries(result.rows.map((row) => [row.id, row])),
    [result.report, result.state],
  );
  return { updates, checkUpdates: result.run, checkingUpdates: result.busy, updateCoverage: result };
}
