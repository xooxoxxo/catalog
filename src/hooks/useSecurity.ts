import { useReport } from "./useReport";
import type { SecurityFinding } from "../types";
export function useSecurity(revision: number) {
  const osv = useReport<SecurityFinding>("scan_security", revision, "OSV check", "security-progress");
  const brew = useReport<SecurityFinding>("scan_homebrew_cves", revision, "Homebrew check", "nvd-progress");
  return {
    security: Object.fromEntries(osv.rows.map((r) => [r.item_id, r])),
    scanningSecurity: osv.busy,
    securityProgress: osv.progress,
    scanSecurity: osv.run,
    hbCves: brew.rows,
    hbScanning: brew.busy,
    hbProgress: brew.progress,
    scanHomebrewCves: brew.run,
    osv,
    brew,
  };
}
