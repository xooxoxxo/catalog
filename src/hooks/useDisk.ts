import { useMemo } from "react";
import { useReport } from "./useReport";
import type { DiskInfo } from "../types";
export function useDisk(revision: number) {
  const result = useReport<DiskInfo>("analyze_disk", revision, "Disk measurement", "disk-progress");
  const disk = useMemo(
    () => Object.fromEntries(result.rows.map((row) => [row.id, row])),
    [result.report, result.state],
  );
  return {
    disk,
    analyzeDisk: result.run,
    analyzingDisk: result.busy,
    diskProgress: result.progress,
    diskCoverage: result,
  };
}
