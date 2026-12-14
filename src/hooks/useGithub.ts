import { toast } from "sonner";
import { useState, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Repo, GithubStatus } from "../types";

/**
 * GitHub connection + starred-repo browsing. Status and stars are fetched once
 * and cached; status is re-checked on an auth error (token may be revoked).
 */
export function useGithub() {
  const [readmeRepo, setReadmeRepo] = useState<Repo | null>(null);
  // Stars live here so they survive closing the sheet — fetched once on first
  // open, then only on manual Refresh (no reload on every reopen).
  const [stars, setStars] = useState<Repo[]>([]);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  const [starsLoaded, setStarsLoaded] = useState(false);
  const [starsLoading, setStarsLoading] = useState(false);
  const [ghStatus, setGhStatus] = useState<GithubStatus | null>(null);
  const [ghStatusLoaded, setGhStatusLoaded] = useState(false);

  const revision = useRef(0);
  const [starsError, setStarsError] = useState("");
  const loadGhStatus = useCallback(async (reset = false) => {
    if (reset) {
      revision.current++;
      setStars([]);
      setStarred(new Set());
      setStarsLoaded(false);
      setStarsLoading(false);
      setReadmeRepo(null);
      setGhStatus(null);
      setStarsError("");
    }
    const id = revision.current;
    try {
      const status = await invoke<GithubStatus>("gh_status");
      if (id === revision.current) setGhStatus(status);
    } catch (e) {
      if (id !== revision.current) return;
      toast.error(String(e));
      setGhStatus({ connected: false, login: null, avatar_url: null });
    } finally {
      setGhStatusLoaded(true);
    }
  }, []);

  const loadStars = useCallback(async () => {
    const id = revision.current;
    setStarsError("");
    setStarsLoading(true);
    try {
      const r = await invoke<Repo[]>("gh_list_stars");
      if (id !== revision.current) return;
      setStars(r);
      setStarred(new Set(r.map((x) => x.full_name)));
    } catch (e) {
      if (id === revision.current) setStarsError(String(e));
    } finally {
      if (id === revision.current) {
        setStarsLoading(false);
        setStarsLoaded(true);
      }
    }
  }, []);

  const toggleStar = useCallback(
    async (r: Repo) => {
      const id = revision.current;
      const on = starred.has(r.full_name);
      setStarred((prev) => {
        const n = new Set(prev);
        on ? n.delete(r.full_name) : n.add(r.full_name);
        return n;
      });
      try {
        await invoke(on ? "gh_unstar" : "gh_star", { owner: r.owner, repo: r.name });
      } catch (e) {
        if (id !== revision.current) return;
        toast.error(String(e) + " · Check whether starring access is enabled.");
        // revert + re-verify the connection (token may have been revoked)
        setStarred((prev) => {
          const n = new Set(prev);
          on ? n.add(r.full_name) : n.delete(r.full_name);
          return n;
        });
        loadGhStatus();
      }
    },
    [starred, loadGhStatus],
  );

  return {
    ghStatus,
    ghStatusLoaded,
    loadGhStatus,
    stars,
    starred,
    starsLoaded,
    starsLoading,
    starsError,
    loadStars,
    toggleStar,
    readmeRepo,
    setReadmeRepo,
  };
}
