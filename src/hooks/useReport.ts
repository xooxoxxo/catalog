import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { notify } from "../lib/notify";
export interface Report<T> {
  revision: number;
  completed_at?: number;
  total: number;
  checked: number;
  skipped: number;
  errors: string[];
  rows: T[];
}
export type Outcome =
  "unstarted" | "running" | "partial" | "failed" | "unavailable" | "complete" | "stale" | "cancelled";
export function outcome<T>(r: Report<T> | null, revision: number): Outcome {
  if (!r) return "unstarted";
  if (r.revision !== revision) return "stale";
  if (r.errors.length || r.checked + r.skipped !== r.total) return r.checked ? "partial" : "failed";
  return r.checked > 0 ? "complete" : "unavailable";
}
export function useReport<T>(op: string, revision: number, label: string, event?: string) {
  const [report, setReport] = useState<Report<T> | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const running = useRef<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const stop = () => {
    const jobId = running.current;
    running.current = null;
    if (jobId) void invoke("cancel_job", { jobId }).catch(() => {});
  };
  const cancel = () => {
    if (!running.current) return;
    stop();
    setCancelled(true);
    setBusy(false);
    setProgress(null);
  };
  useEffect(() => {
    setCancelled(false);
    setBusy(false);
    setProgress(null);
    const off = event
      ? listen<{ job_id: string; done: number; total: number }>(event, (e) => {
          if (running.current === e.payload.job_id) setProgress(e.payload);
        })
      : null;
    return () => {
      stop();
      void off?.then((f) => f());
    };
  }, [revision, event]);
  const run = async () => {
    if (running.current) return;
    const id = crypto.randomUUID();
    running.current = id;
    setCancelled(false);
    setBusy(true);
    setReport(null);
    setProgress(null);
    try {
      const result = await invoke<Report<T>>(op, { jobId: id });
      if (id !== running.current) return;
      const state = outcome(result, revision);
      setReport(result);
      if (op === "analyze_disk") notify(label, result.checked + " measured · " + result.skipped + " unknown");
      else if (state === "complete")
        notify(label + " complete", result.checked + " checked · " + result.rows.length + " with results");
      else notify(label + " incomplete", "Open Catalog for details.");
    } catch (e) {
      if (id === running.current)
        setReport({ revision, total: 0, checked: 0, skipped: 0, errors: [String(e)], rows: [] });
    } finally {
      if (id === running.current) {
        running.current = null;
        setBusy(false);
      }
    }
  };
  const state: Outcome = busy ? "running" : cancelled ? "cancelled" : outcome(report, revision);
  const rows =
    report && (state === "complete" || state === "partial" || (op === "analyze_disk" && state === "unavailable"))
      ? report.rows
      : [];
  return { report, state, run, rows, busy, progress, cancel };
}
