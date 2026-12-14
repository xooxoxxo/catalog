import { useEffect, useState, useCallback, useRef, useMemo, lazy, Suspense } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { Toaster, toast } from "sonner";
import { SuggestionReview, type Proposed } from "./components/SuggestionReview";
import type { EnrichedItem, Enrichment, Config, Provider, Suggestion } from "./types";
import { DependencyView } from "./components/DependencyView";
import { presentNames, updatesDisabled as updatesDisabledFn, securityDisabled as securityDisabledFn } from "./lib/deps";
import { createSearch } from "./lib/filter";
import { partitionItems } from "./lib/partition";
import { applyFacets, type Facets } from "./lib/facets";
import { describeButtonState } from "./lib/describeButton";
import { applyTheme } from "./lib/themes";
import { VirtualItemList } from "./components/VirtualItemList";
import { FavoritesGroup } from "./components/FavoritesGroup";
import { groupRows, type GroupBy } from "./lib/grouping";
import { DetailSidebar } from "./components/DetailSidebar";
import { Sheet } from "./components/Sheet";
import { SettingsView } from "./components/SettingsView";
import { ThemesView } from "./components/ThemesView";
import { CommandPalette } from "./components/CommandPalette";
import type { PaletteCommand } from "./lib/palette";
import { DoctorView } from "./components/DoctorView";
import { UpdatesView } from "./components/UpdatesView";
import { DiskView } from "./components/DiskView";
import { DescribeView } from "./components/DescribeView";
import { SecurityView } from "./components/SecurityView";
import { ExportView } from "./components/ExportView";
import { Toolbar } from "./components/Toolbar";
import { SkeletonRows } from "./components/SkeletonRows";
import { StarsView } from "./components/StarsView";
const ReadmeView = lazy(() => import("./components/ReadmeView").then((m) => ({ default: m.ReadmeView })));
import { useUpdates } from "./hooks/useUpdates";
import { useDisk } from "./hooks/useDisk";
import { useSecurity } from "./hooks/useSecurity";
import { useDeps } from "./hooks/useDeps";
import { useGithub } from "./hooks/useGithub";
import { useThemes } from "./hooks/useThemes";
import "./styles.css";

function enrichmentOf(it: EnrichedItem): Enrichment {
  return {
    alias: it.display_name === it.name ? "" : it.display_name,
    description: it.description ?? "",
    tags: it.tags,
    favorite: it.favorite,
    hidden: it.hidden,
    notes: it.notes,
    llm_confirmed: it.llm_confirmed,
  };
}

type Inventory = {
  smoke?: boolean;
  items: EnrichedItem[];
  generation: { revision: number; stale: string[]; observed: number };
};
let startup: Promise<Inventory> | undefined;
function loadInventory() {
  if (!startup)
    startup = invoke<Inventory>("query")
      .then(async (data) => {
        if (data.items.length || data.generation.revision) return data;
        await invoke("scan");
        return invoke<Inventory>("query");
      })
      .finally(() => {
        startup = undefined;
      });
  return startup;
}

export default function App() {
  const [smoke, setSmoke] = useState(false);
  const [inventory, setInventory] = useState<Inventory["generation"]>({ revision: 0, stale: [], observed: 0 });
  const [loadError, setLoadError] = useState("");
  const [configError, setConfigError] = useState("");

  const [items, setItems] = useState<EnrichedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [q, setQ] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupBy>("none");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string) =>
    setCollapsedGroups((c) => {
      const n = new Set(c);
      n.has(key) ? n.delete(key) : n.add(key);
      return n;
    });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((i) => i.id === selectedId) ?? null;
  const setSelected = (it: EnrichedItem | null) => setSelectedId(it?.id ?? null);
  const [status, setStatus] = useState("loading…");
  const [facets, setFacets] = useState<Facets>({
    sources: [],
    tags: [],
    needsEnrichmentOnly: false,
    outdatedOnly: false,
  });
  const [config, setConfig] = useState<Config | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const [showSettings, setShowSettings] = useState(false);
  const [showDoctor, setShowDoctor] = useState(false);
  const [showUpdates, setShowUpdates] = useState(false);
  const [showDisk, setShowDisk] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showStars, setShowStars] = useState(false);
  const [showDescribe, setShowDescribe] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const { updates, checkingUpdates, updateCoverage, checkUpdates } = useUpdates(inventory.revision);
  const { disk, analyzingDisk, diskProgress, analyzeDisk, diskCoverage } = useDisk(inventory.revision);
  const {
    security,
    scanningSecurity,
    osv,
    brew,
    securityProgress,
    scanSecurity,
    hbCves,
    hbScanning,
    hbProgress,
    scanHomebrewCves,
  } = useSecurity(inventory.revision);
  const {
    deps,
    depsError,
    reloadDeps,
    showDeps,
    setShowDeps,
    depsChecked,
    depsOnlyMissing,
    setDepsOnlyMissing,
    dismissDeps,
  } = useDeps();
  const {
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
  } = useGithub();
  const {
    themes,
    activeTheme,
    modeDefaults,
    selectTheme,
    isDark,
    toggleTheme,
    saveTheme,
    deleteTheme,
    restoreActive,
    showThemes,
    setShowThemes,
  } = useThemes();

  const latestRead = useRef(0);
  const refresh = useCallback(async (initial = false) => {
    const seq = ++latestRead.current;
    try {
      const data = await (initial ? loadInventory() : invoke<Inventory>("query"));
      if (seq !== latestRead.current) return;
      setItems(data.items);
      setInventory(data.generation);
      setSmoke(!!data.smoke);
      setSelectedId((id) => (data.items.some((it) => it.id === id) ? id : null));
      setStatus(data.items.length + " items");
      setLoadError("");
    } catch (e) {
      if (seq === latestRead.current) {
        setLoadError(String(e));
        setStatus("inventory unavailable");
      }
    } finally {
      if (seq === latestRead.current) setLoading(false);
    }
  }, []);
  const [retryScan, setRetryScan] = useState(false);
  const rescan = useCallback(async () => {
    setRetryScan(false);
    setScanning(true);
    try {
      await invoke("scan");
      await refresh();
    } catch (e) {
      setLoadError(String(e));
      setRetryScan(true);
    } finally {
      setScanning(false);
    }
  }, [refresh]);
  useEffect(() => {
    void refresh(true);
  }, [refresh]);
  const loadConfig = useCallback(
    () =>
      invoke<Config>("get_config")
        .then((cfg) => {
          setConfig(cfg);
          setConfigError("");
        })
        .catch((e) => setConfigError(String(e))),
    [],
  );
  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (smoke && !loading && config && depsChecked && !loadError && document.querySelector(".app .search input")) {
      const frame = requestAnimationFrame(() => {
        void invoke("smoke_ready");
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [smoke, loading, config, depsChecked, loadError]);
  // Focus the search field once deps are checked and no splash is up (avoids a cursor blink behind the modal).
  useEffect(() => {
    if (depsChecked && !showDeps) searchRef.current?.focus();
  }, [depsChecked, showDeps]);

  const save = useCallback(
    async (it: EnrichedItem, enr: Enrichment) => {
      try {
        await invoke("save_enrichment", { id: it.id, base: it.saved ?? enrichmentOf(it), enrichment: enr });
        await refresh();
      } catch (e) {
        toast.error(String(e));
        throw e;
      }
    },
    [refresh],
  );

  const activeProvider = config ? config.providers[config.active] : undefined;
  const describeBtn = describeButtonState(activeProvider, online);

  // Scoped provider save — persists without closing the sheet (mirrors GitHub field).
  const saveProvider = async (active: string, providers: Record<string, Provider>) => {
    if (!config) return;
    const cfg = { ...config, active, providers };
    await invoke("save_config", { base: config, config: cfg });
    setConfig((prev) => (prev ? { ...prev, active, providers } : prev));
  };

  const saveGithubClientId = async (id: string) => {
    if (!config) return;
    const cfg = { ...config, github_client_id: id };
    await invoke("save_config", { base: config, config: cfg });
    setConfig((prev) => (prev ? { ...prev, github_client_id: id } : prev));
  };

  const saveNvdKey = async (key: string) => {
    if (!config) return;
    await invoke("set_nvd_key", { key });
    setConfig((prev) => (prev ? { ...prev, nvd_key_set: !!key } : prev));
  };

  const toggleFavorite = useCallback(
    (it: EnrichedItem) => {
      void save(it, { ...(it.saved ?? enrichmentOf(it)), favorite: !it.favorite }).catch(() => {});
    },
    [save],
  );

  const [proposals, setProposals] = useState<Proposed[]>([]);
  const [request, setRequest] = useState<string[]>([]);
  const [reviewSummary, setReviewSummary] = useState("");
  const [describing, setDescribing] = useState(new Set<string>());
  const [describeProgress, setDescribeProgress] = useState<{ done: number; total: number } | null>(null);
  const describingAll = !!describeProgress;
  const job = useRef<string | null>(null);
  const stopDescribeAll = () => {
    const jobId = job.current;
    job.current = null;
    if (jobId) void invoke("cancel_job", { jobId }).catch((e) => toast.error(String(e)));
    setDescribing(new Set());
    setDescribeProgress(null);
    setReviewSummary("Cancelled. No pending suggestions were saved.");
  };
  const describeItem = (id: string) => {
    setRequest([id]);
    setShowDescribe(true);
  };
  const stopItem = stopDescribeAll;
  const describeMany = async (ids: string[]) => {
    if (job.current || !ids.length) return;
    const selectedIds = new Set(ids);
    const planned = items.filter((it) => selectedIds.has(it.id));
    const pending: Proposed[] = [];
    setRequest([]);
    setReviewSummary("");
    setDescribeProgress({ done: 0, total: planned.length });
    for (let i = 0; i < planned.length; i += 12) {
      const chunk = planned.slice(i, i + 12);
      const jobId = crypto.randomUUID();
      job.current = jobId;
      setDescribing(new Set(chunk.map((it) => it.id)));
      try {
        const results =
          chunk.length === 1
            ? { [chunk[0].id]: await invoke<Suggestion>("llm_describe", { jobId, id: chunk[0].id }) }
            : await invoke<Record<string, Suggestion>>("llm_describe_batch", { jobId, ids: chunk.map((it) => it.id) });
        if (job.current !== jobId) return;
        for (const it of chunk) if (results[it.id]) pending.push({ it, suggestion: results[it.id] });
      } catch (e) {
        if (job.current === jobId) toast.error(String(e));
      }
      if (job.current !== jobId) return;
      setDescribeProgress({ done: i + chunk.length, total: planned.length });
    }
    job.current = null;
    setDescribing(new Set());
    setDescribeProgress(null);
    setReviewSummary(
      pending.length + " ready for review · " + (planned.length - pending.length) + " failed or missing · 0 saved",
    );
    setProposals(pending);
    setShowDescribe(true);
  };
  const applyProposals = async (changes: Proposed[]) => {
    const failed: Proposed[] = [];
    let saved = 0;
    for (const { it, suggestion } of changes) {
      const base = it.saved ?? enrichmentOf(it);
      try {
        if (!items.some((x) => x.id === it.id && x.version === it.version)) throw Error("Inventory changed");
        await invoke("save_enrichment", {
          id: it.id,
          base,
          enrichment: { ...base, ...suggestion, llm_confirmed: true },
        });
        saved++;
      } catch {
        failed.push({ it, suggestion });
      }
    }
    await refresh();
    setProposals(failed);
    setReviewSummary(
      saved +
        " saved · " +
        failed.length +
        " conflicts or errors · " +
        (proposals.length - changes.length) +
        " skipped",
    );
  };

  const outdatedIds = useMemo(() => new Set(Object.keys(updates)), [updates]);
  const securityAlert = Object.values(security).some((f) => f.vulns.length > 0);
  const present = presentNames(deps);
  const updatesGated = updatesDisabledFn(present);
  const securityGated = securityDisabledFn(present, true);
  const faceted = useMemo(() => applyFacets(items, facets, outdatedIds), [items, facets, outdatedIds]);
  const search = useMemo(() => createSearch(faceted), [faceted]);
  const filtered = useMemo(() => search(q), [search, q]);
  const { favorites, others, hiddenCount } = partitionItems(filtered, showHidden);

  const onDetailSave = async (enr: Enrichment, base?: EnrichedItem) => {
    if (selected) await save(base ?? selected, enr);
  };

  // ⌘K / Ctrl+K toggles the command palette — ignored while another sheet is open.
  useEffect(() => {
    const anySheet =
      showSettings ||
      showUpdates ||
      showDisk ||
      showSecurity ||
      showStars ||
      showExport ||
      showDoctor ||
      showDeps ||
      showThemes ||
      showDescribe ||
      !!readmeRepo;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (anySheet && !showPalette) return;
        e.preventDefault();
        setShowPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    showSettings,
    showUpdates,
    showDisk,
    showSecurity,
    showStars,
    showExport,
    showDoctor,
    showDeps,
    showThemes,
    showDescribe,
    readmeRepo,
    showPalette,
  ]);

  const c = (id: string, label: string, run: () => void): PaletteCommand => ({
    id,
    label,
    run: () => {
      setShowPalette(false);
      run();
    },
  });
  const unavailable: Record<string, boolean> = {
    updates: updatesGated,
    security: securityGated,
    describe: !describeBtn.enabled || describingAll,
    rescan: scanning,
  };
  const paletteCommands: PaletteCommand[] = [
    c("updates", "Check for updates", () => setShowUpdates(true)),
    c("disk", "Disk usage", () => setShowDisk(true)),
    c("security", "Security scan", () => setShowSecurity(true)),
    c("stars", "GitHub stars", () => {
      setShowStars(true);
      if (!ghStatusLoaded) loadGhStatus();
      if (!starsLoaded && !starsLoading) loadStars();
    }),
    c("export", "Export setup", () => setShowExport(true)),
    c("doctor", "Health check", () => setShowDoctor(true)),
    c("themes", "Themes", () => setShowThemes(true)),
    c("settings", "Settings", () => {
      setShowSettings(true);
      if (!ghStatusLoaded) loadGhStatus();
    }),
    c("describe", "Describe items", () => setShowDescribe(true)),
    c("rescan", "Rescan library", () => {
      rescan();
    }),
    c("theme", "Toggle light / dark", () => toggleTheme()),
  ].filter((command) => !unavailable[command.id]);

  return (
    <MotionConfig reducedMotion="user">
      <main className="app">
        <div className="top">
          <Toolbar
            q={q}
            onQ={setQ}
            inputRef={searchRef}
            status={`${favorites.length + others.length} / ${status}`}
            items={items}
            facets={facets}
            onFacets={setFacets}
            groupBy={groupBy}
            onGroupBy={setGroupBy}
            showHidden={showHidden}
            onShowHidden={setShowHidden}
            hiddenCount={hiddenCount}
            onDescribeAll={() => setShowDescribe(true)}
            describeEnabled={describeBtn.enabled}
            describeReason={describeBtn.reason}
            describingAll={describingAll}
            updatesCount={outdatedIds.size}
            onUpdates={() => setShowUpdates(true)}
            updatesDisabled={updatesGated}
            onDisk={() => setShowDisk(true)}
            securityAlert={securityAlert}
            onSecurity={() => setShowSecurity(true)}
            securityDisabled={securityGated}
            onStars={() => {
              setShowStars(true);
              if (!ghStatusLoaded) loadGhStatus();
              if (!starsLoaded && !starsLoading) loadStars();
            }}
            onExport={() => setShowExport(true)}
            onDoctor={() => setShowDoctor(true)}
            onSettings={() => {
              setShowSettings(true);
              if (!ghStatusLoaded) loadGhStatus();
            }}
            isDark={isDark}
            onToggleTheme={toggleTheme}
          />
        </div>
        {loadError && (
          <div role="alert" className="coverage">
            {loadError}
            <button disabled={scanning} onClick={() => (retryScan ? void rescan() : void refresh(true))}>
              Retry
            </button>
          </div>
        )}
        {configError && (
          <div role="alert" className="coverage">
            {configError}
            <button onClick={loadConfig}>Reload settings</button>
          </div>
        )}
        {depsError && (
          <div role="alert" className="coverage">
            Manager detection failed. {depsError}
            <button onClick={reloadDeps}>Retry detection</button>
          </div>
        )}
        {inventory.stale.length > 0 && (
          <div role="status" className="coverage">
            Incomplete inventory · {inventory.stale.join(", ")} unavailable. Previous entries may be out of date. Last
            scan {new Date(inventory.observed * 1000).toLocaleString()}.
            <button onClick={rescan} disabled={scanning}>
              Retry scan
            </button>
          </div>
        )}
        <div className="workspace">
          <div className="main-col">
            {loading ? (
              <SkeletonRows n={8} />
            ) : (
              <>
                {!items.length && !loadError && (
                  <div className="empty">
                    No tools detected. <button onClick={rescan}>Scan again</button>
                  </div>
                )}
                <FavoritesGroup
                  favorites={favorites}
                  updates={updates}
                  onSelect={setSelected}
                  onToggleFavorite={toggleFavorite}
                  selected={selected}
                  describing={describing}
                />
                {others.length === 0 && favorites.length === 0 && items.length > 0 ? (
                  <div className="empty">
                    <div className="big">No tools match your filters.</div>
                    <button
                      className="ghost"
                      onClick={() => {
                        setFacets({ sources: [], tags: [], needsEnrichmentOnly: false, outdatedOnly: false });
                        setShowHidden(false);
                        setQ("");
                      }}
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <VirtualItemList
                    rows={groupRows(others, groupBy, collapsedGroups)}
                    onToggleGroup={toggleGroup}
                    updates={updates}
                    onSelect={setSelected}
                    onToggleFavorite={toggleFavorite}
                    selected={selected}
                    describing={describing}
                  />
                )}
              </>
            )}
          </div>
          <AnimatePresence>
            {selected && (
              <DetailSidebar
                key="detail"
                item={selected}
                activeProvider={activeProvider}
                online={online}
                update={updates[selected.id] ?? null}
                disk={disk[selected.id] ?? null}
                security={security[selected.id] ?? null}
                escEnabled={
                  !showDoctor &&
                  !showUpdates &&
                  !showSettings &&
                  !showDisk &&
                  !showSecurity &&
                  !showExport &&
                  !showDeps &&
                  !showStars &&
                  !showDescribe &&
                  !showThemes &&
                  !showPalette &&
                  !readmeRepo
                }
                onClose={() => setSelected(null)}
                onSave={onDetailSave}
                onDescribe={describeItem}
                onStopDescribe={stopItem}
                describing={describing.has(selected.id)}
              />
            )}
          </AnimatePresence>
        </div>
        <AnimatePresence>
          {showDoctor && (
            <Sheet key="doctor" title="Doctor" onClose={() => setShowDoctor(false)}>
              <DoctorView />
            </Sheet>
          )}
          {showUpdates && (
            <Sheet key="updates" title="Updates" width={760} onClose={() => setShowUpdates(false)}>
              <UpdatesView
                outdated={items.filter((it) => updates[it.id])}
                updates={updates}
                coverage={updateCoverage}
                checking={checkingUpdates}
                onRecheck={checkUpdates}
              />
            </Sheet>
          )}
          {showSettings && config && (
            <Sheet key="settings" title="Settings" onClose={() => setShowSettings(false)}>
              <SettingsView
                config={config}
                online={online}
                onClose={() => setShowSettings(false)}
                onSaveProvider={saveProvider}
                onRescan={rescan}
                scanning={scanning}
                itemCount={items.length}
                onOpenDeps={() => {
                  setShowSettings(false);
                  setDepsOnlyMissing(false);
                  setShowDeps(true);
                }}
                githubClientId={config.github_client_id}
                onSaveGithubClientId={saveGithubClientId}
                ghStatus={ghStatus}
                onGhChanged={() => loadGhStatus(true)}
                nvdApiKey={config.nvd_key_set ? "configured" : ""}
                onSaveNvdKey={saveNvdKey}
                onOpenThemes={() => {
                  setShowSettings(false);
                  setShowThemes(true);
                }}
              />
            </Sheet>
          )}
          {showThemes && (
            <Sheet
              key="themes"
              title="Themes"
              width={760}
              onClose={() => {
                setShowThemes(false);
                restoreActive();
              }}
            >
              <ThemesView
                themes={themes}
                activeId={activeTheme}
                defaults={modeDefaults}
                onSelect={(id) => selectTheme(id)}
                onSave={saveTheme}
                onDelete={deleteTheme}
                onApplyPreview={applyTheme}
                onRestore={restoreActive}
                describeEnabled={describeBtn.enabled}
                describeReason={describeBtn.reason}
              />
            </Sheet>
          )}
          {showDisk && (
            <Sheet key="disk" title="Disk" width={760} onClose={() => setShowDisk(false)}>
              <DiskView
                items={items}
                disk={disk}
                analyzing={analyzingDisk}
                progress={diskProgress}
                coverage={diskCoverage}
                onAnalyze={analyzeDisk}
              />
            </Sheet>
          )}
          {showSecurity && (
            <Sheet key="security" title="Security" width={760} onClose={() => setShowSecurity(false)}>
              <SecurityView
                findings={Object.values(security)}
                scanning={scanningSecurity}
                osv={osv}
                brew={brew}
                progress={securityProgress}
                onScan={scanSecurity}
                nvdKeySet={!!config?.nvd_key_set}
                hbCves={hbCves}
                hbScanning={hbScanning}
                hbProgress={hbProgress}
                onScanHomebrew={scanHomebrewCves}
              />
            </Sheet>
          )}
          {showDescribe && (
            <Sheet
              key="describe"
              title={proposals.length ? "Review suggestions" : "Describe items"}
              onClose={() => {
                setShowDescribe(false);
                setRequest([]);
              }}
            >
              {reviewSummary && <p role="status">{reviewSummary}</p>}
              {proposals.length ? (
                <SuggestionReview
                  proposals={proposals}
                  apply={applyProposals}
                  discard={() => {
                    setProposals([]);
                    setReviewSummary("");
                    setShowDescribe(false);
                  }}
                />
              ) : (
                <>
                  {!describingAll && (
                    <p className="doctor-intro">
                      Send names, versions and sources to {activeProvider?.command || "your provider"}. Review each
                      change before saving.
                    </p>
                  )}
                  {request.length && !describingAll ? (
                    <button className="primary" onClick={() => describeMany(request)}>
                      Describe {items.find((i) => i.id === request[0])?.display_name}
                    </button>
                  ) : (
                    <DescribeView
                      items={items}
                      onDescribe={describeMany}
                      onStop={stopDescribeAll}
                      busy={describingAll}
                      progress={describeProgress}
                    />
                  )}
                </>
              )}
            </Sheet>
          )}
          {showStars && (
            <Sheet key="stars" title="GitHub Stars" width={780} onClose={() => setShowStars(false)}>
              {starsError ? (
                <p role="alert">
                  {starsError} <button onClick={loadStars}>Retry</button>
                </p>
              ) : (
                <StarsView
                  items={items}
                  repos={stars}
                  starred={starred}
                  loading={starsLoading}
                  connected={ghStatus ? ghStatus.connected : true}
                  onRefresh={loadStars}
                  onToggle={toggleStar}
                  onReadme={setReadmeRepo}
                />
              )}
            </Sheet>
          )}
          {readmeRepo && (
            <Sheet key="readme" title={readmeRepo.full_name} width={820} onClose={() => setReadmeRepo(null)}>
              <Suspense fallback={<p>Loading README…</p>}>
                <ReadmeView repo={readmeRepo} />
              </Suspense>
            </Sheet>
          )}
          {showExport && (
            <Sheet key="export" title="Export" width={760} onClose={() => setShowExport(false)}>
              <ExportView key={inventory.revision} items={items} />
            </Sheet>
          )}
          {showDeps && (
            <Sheet key="deps" title={depsOnlyMissing ? "Missing tools" : "Package managers"} onClose={dismissDeps}>
              <button className="tbtn" onClick={reloadDeps}>
                Check again
              </button>
              {depsError ? (
                <p role="alert">{depsError}</p>
              ) : (
                <DependencyView deps={deps} onlyMissing={depsOnlyMissing} />
              )}
              <div className="actions" style={{ marginTop: "18px" }}>
                <button className="primary" onClick={dismissDeps}>
                  Got it
                </button>
              </div>
            </Sheet>
          )}
        </AnimatePresence>
      </main>
      <CommandPalette
        open={showPalette}
        onClose={() => setShowPalette(false)}
        commands={paletteCommands}
        items={items}
        onPickItem={(it) => {
          setShowPalette(false);
          setSelected(it);
        }}
      />
      <Toaster
        theme={isDark ? "dark" : "light"}
        position="bottom-right"
        toastOptions={{
          style: { background: "var(--surface2)", color: "var(--text)", border: "1px solid var(--line2)" },
        }}
      />
    </MotionConfig>
  );
}
