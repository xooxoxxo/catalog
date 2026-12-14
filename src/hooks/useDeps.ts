import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Dep } from "../types";

/** Optional managers limit coverage. Missing tools must never block browsing. */
export function useDeps() {
  const [depsError, setDepsError] = useState("");
  const request = useRef(0);
  const [deps, setDeps] = useState<Dep[]>([]);
  const [showDeps, setShowDeps] = useState(false);
  const [depsChecked, setDepsChecked] = useState(false);
  const [depsOnlyMissing, setDepsOnlyMissing] = useState(false);

  const reloadDeps = useCallback(async () => {
    const id = ++request.current;
    try {
      const result = await invoke<Dep[]>("check_deps");
      if (request.current === id) {
        setDeps(result);
        setDepsError("");
      }
    } catch (e) {
      if (request.current === id) setDepsError(String(e));
    } finally {
      if (request.current === id) setDepsChecked(true);
    }
  }, []);
  useEffect(() => {
    void reloadDeps();
  }, [reloadDeps]);
  const dismissDeps = () => setShowDeps(false);
  return {
    deps,
    depsError,
    reloadDeps,
    showDeps,
    setShowDeps,
    depsChecked,
    depsOnlyMissing,
    setDepsOnlyMissing,
    dismissDeps,
  };
}
