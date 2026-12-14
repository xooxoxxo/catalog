// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, test, expect, vi } from "vitest";
import { Tooltip } from "@base-ui/react/tooltip";
import { ExportView } from "./components/ExportView";
import { UpdatesView } from "./components/UpdatesView";
import { SecurityView } from "./components/SecurityView";
import { Sheet } from "./components/Sheet";
import { useSecurity } from "./hooks/useSecurity";
import { upgradeCommand } from "./lib/upgrade";
import { buildUpdateScript } from "./lib/updateScript";
import { buildBrewfile, buildReport, buildRestoreScript } from "./lib/exportFormats";
import { outcome } from "./hooks/useReport";
import { BUILTINS, contrast } from "./lib/themes";
import { SuggestionReview } from "./components/SuggestionReview";
import { useGithub } from "./hooks/useGithub";
import { buildSbom } from "./lib/exportFormats";
import { createSearch, filterItems } from "./lib/filter";
import App from "./App";
const inv = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: async () => "/chosen" }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: inv }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("./lib/notify", () => ({ notify: vi.fn() }));
const fixture = (id: string, source: string, name: string) => ({
  id,
  source,
  name,
  display_name: name,
  version: "1.0",
  tags: [],
  favorite: false,
  hidden: false,
  notes: "",
  description: "search helper",
  llm_confirmed: false,
  has_enrichment: false,
  exec_path: null,
  source_detail: null,
  raw_desc: null,
  homepage: null,
  installed_on_request: null,
});
const mas = fixture("mas:12345", "app", "Test Editor"),
  bun = fixture("bun:samplepkg", "bun", "samplepkg");
const update = (outdated: (typeof mas)[] = []) => (
  <UpdatesView
    outdated={outdated}
    updates={{ "mas:12345": { current: "1", latest: "2" } }}
    coverage={{ state: "unstarted", report: null }}
    checking={false}
    onRecheck={() => {}}
  />
);
let el: HTMLElement, root: ReturnType<typeof createRoot>;
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});
Object.assign(window, {
  matchMedia: () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }),
});
beforeEach(() => {
  el = document.createElement("main");
  document.body.appendChild(el);
  root = createRoot(el);
  inv.mockReset();
  inv.mockImplementation(async (op) => {
    if (op === "query") return snapshot([]);
    if (op === "get_config")
      return {
        active: "none",
        providers: {},
        active_theme: "paper",
        nvd_key_set: false,
        github_client_id: "",
      };

    if (op === "check_deps" || op === "list_themes" || op === "take_pending_theme_files") return [];
    return null;
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
});
async function render(child: React.ReactNode) {
  await act(async () => root.render(<Tooltip.Provider>{child}</Tooltip.Provider>));
}

function snapshot(items: (typeof mas)[], revision = 0) {
  return { items, generation: { revision, stale: [], observed: 0 } };
}
test("merged App Store records agree in inventory, report and update controls", async () => {
  expect(buildBrewfile([mas], "date")).toContain("id: 12345");
  expect(buildReport([mas], "date", 1)).toContain("Mac App Store (1)");
  expect(upgradeCommand(mas)).toBe("mas upgrade 12345");
  expect(buildUpdateScript([mas])).toContain("mas upgrade 12345");
  await render(update([mas]));
  expect(el.querySelectorAll(".upd-row")).toHaveLength(1);
  expect(el.textContent).not.toContain("Run in Terminal");
});
test("Bun and unknown providers are accounted for as manual restores", () => {
  const t = buildReport([bun, fixture("other:q", "other", "custom")], "sample", 2);
  expect(t).toContain("Selected 2 of 2");
  expect(t).toContain("samplepkg");
  expect(t).toContain("custom");
  expect(buildRestoreScript([bun], "sample")).not.toContain("samplepkg");
  const sbom = JSON.parse(buildSbom([{ ...bun, name: "@scope/tool" }], new Date().toISOString()));
  expect(sbom.components[0].purl).toBe("pkg:npm/%40scope/tool@1.0");
});
test("updates stay unverified before the check runs", async () => {
  await render(update());
  expect(el.textContent).not.toContain("Up to date");
});
test("incomplete, stale, empty and verified results differ", () => {
  const r = { revision: 1, checked: 1, total: 1, skipped: 0, errors: [], rows: [] };
  expect(outcome(r, 1)).toBe("complete");
  expect(outcome(r, 2)).toBe("stale");
  expect(outcome({ ...r, checked: 0, skipped: 1 }, 1)).toBe("unavailable");
  expect(outcome({ ...r, errors: ["details failed"] }, 1)).toBe("partial");
  expect(outcome({ ...r, checked: 0 }, 1)).toBe("failed");
});
function SecurityHarness() {
  const { osv, brew } = useSecurity(1);
  return (
    <SecurityView
      findings={osv.rows}
      scanning={osv.busy}
      osv={osv}
      brew={brew}
      progress={null}
      onScan={osv.run}
      nvdKeySet={false}
      hbCves={[]}
      hbScanning={false}
      hbProgress={null}
      onScanHomebrew={brew.run}
    />
  );
}
test("a rejected advisory scan never implies a clean bill of health", async () => {
  inv.mockRejectedValue(new Error("provider unavailable"));
  await render(<SecurityHarness />);
  expect(inv).not.toHaveBeenCalled();
  await act(async () => el.querySelector("button")!.click());
  expect(el.textContent).toContain("Check failed");
  expect(el.textContent).not.toContain("No known vulnerabilities");
});
test("only the topmost dialog receives Escape and focus returns", async () => {
  const outer = vi.fn();
  function Stack() {
    const [inner, set] = React.useState(false);
    return (
      <>
        <Sheet title="First" onClose={outer}>
          <button id="open" onClick={() => set(true)}>
            View
          </button>
        </Sheet>
        {inner && (
          <Sheet title="Second" onClose={() => set(false)}>
            Details
          </Sheet>
        )}
      </>
    );
  }
  await render(<Stack />);
  const opener = el.querySelector<HTMLButtonElement>("#open")!;
  opener.focus();
  await act(async () => opener.click());
  expect(el.querySelectorAll('[role="dialog"]')).toHaveLength(2);
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  });
  expect(outer).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(opener);
});
test("a startup error ends loading and permits retry", async () => {
  const base = inv.getMockImplementation()!;
  inv.mockImplementation(async (op) => {
    if (op === "query") throw Error("fixture read failure");
    return base(op);
  });
  await render(<App />);
  expect(el.textContent).toContain("fixture read failure");
  expect(el.querySelector(".skeletons")).toBeNull();
  expect(el.textContent).toContain("Retry");
});
test("favorites alone are valid search results", async () => {
  const base = inv.getMockImplementation()!;
  inv.mockImplementation(async (op) => (op === "query" ? snapshot([{ ...mas, favorite: true }], 1) : base(op)));
  await render(<App />);
  expect(el.textContent).toContain("Test Editor");
  expect(el.textContent).not.toContain("No tools match");
});
test("Strict Mode shares one cold start without probing a network address", async () => {
  await render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
  expect(inv.mock.calls.filter(([name]) => name === "scan")).toHaveLength(1);
  expect(inv.mock.calls.some(([name]) => name === "check_online")).toBe(false);
});
test("a verified empty generation does not trigger a scan loop", async () => {
  const base = inv.getMockImplementation()!;
  inv.mockImplementation(async (op) => (op === "query" ? snapshot([], 2) : base(op)));
  await render(<App />);
  expect(inv.mock.calls.filter(([name]) => name === "scan")).toHaveLength(0);
});
test("the proposal review submits only explicitly accepted fields", async () => {
  const apply = vi.fn(async () => {});
  await render(
    <SuggestionReview
      proposals={[{ it: mas, suggestion: { tags: ["tools"], description: "editor" } }]}
      apply={apply}
      discard={() => {}}
    />,
  );
  expect(apply).not.toHaveBeenCalled();
  await act(async () => el.querySelector("input")!.click());
  await act(async () => el.querySelector("button")!.click());
  expect(apply).toHaveBeenCalledWith([{ it: mas, suggestion: { description: "editor" } }]);
});
test("an account reset ignores a late stars reply", async () => {
  let resolve!: (data: unknown) => void;
  inv.mockImplementation(async (op) =>
    op === "gh_status"
      ? { connected: false }
      : new Promise((r) => {
          resolve = r;
        }),
  );
  function Test() {
    const gh = useGithub();
    return (
      <>
        <button onClick={gh.loadStars}>Stars</button>
        <button onClick={() => gh.loadGhStatus(true)}>Disconnect</button>
        <span>{gh.stars.length}</span>
      </>
    );
  }
  await render(<Test />);
  const buttons = el.querySelectorAll("button");
  await act(async () => buttons[0].click());
  await act(async () => buttons[1].click());
  await act(async () => resolve([{ full_name: "private/old" }]));
  expect(el.querySelector("span")!.textContent).toBe("0");
});
test("Paper and Noir tag text meets normal text contrast", () => {
  for (const t of BUILTINS)
    for (const surface of [t.colors.bg, t.colors.surface, t.colors.surface2])
      expect(contrast(t.colors["text-3"], surface)).toBeGreaterThanOrEqual(4.5);
});
test("reused search returns the same ranked items", () => {
  const rows = [mas, bun];
  const search = createSearch(rows);
  for (const q of ["", "Test", "Bun", "hel", "missing"]) expect(search(q)).toEqual(filterItems(rows, q));
});

test("a stopped check cannot overwrite its retry", async () => {
  const pending: ((result: unknown) => void)[] = [];
  inv.mockImplementation(async (op) =>
    op === "scan_security" ? new Promise((resolve) => pending.push(resolve)) : undefined,
  );
  await render(<SecurityHarness />);
  const click = async (label: string) =>
    act(async () => {
      Array.from(el.querySelectorAll("button"))
        .find((b) => b.textContent?.trim() === label)!
        .click();
    });
  await click("Scan");
  await click("Cancel check");
  expect(el.textContent).toContain("Check cancelled");
  expect(inv).toHaveBeenCalledWith("cancel_job", { jobId: inv.mock.calls[0][1].jobId });
  await click("Re-scan");
  const valid = { revision: 1, checked: 1, total: 1, skipped: 0, errors: [], rows: [] };
  await act(async () => pending[1](valid));
  await act(async () => pending[0]({ ...valid, errors: ["superseded"] }));
  expect(el.textContent).toContain("Check complete");
  expect(el.textContent).not.toContain("superseded");
});
test("stopping an AI run ignores its late suggestion", async () => {
  const base = inv.getMockImplementation()!;
  let done!: (data: unknown) => void;
  inv.mockImplementation(async (op) => {
    if (op === "get_config")
      return {
        ...(await base(op)),
        active: "local",
        providers: { local: { command: "fixture", requires_online: false } },
      };
    if (op === "query") return snapshot([{ ...mas, description: "" }], 1);
    if (op === "llm_describe")
      return new Promise((resolve) => {
        done = resolve;
      });
    return base(op);
  });
  await render(<App />);
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
  });
  await act(async () => {
    Array.from(el.querySelectorAll<HTMLElement>(".pal-row"))
      .find((r) => r.textContent?.includes("Describe items"))!
      .click();
  });
  await act(async () => el.querySelector<HTMLButtonElement>(".dsel-head button")!.click());
  await act(async () => el.querySelector<HTMLButtonElement>(".describe-busy button")!.click());
  await act(async () => done({ description: "superseded", tags: ["new"] }));
  expect(el.textContent).toContain("Cancelled.");
  expect(el.textContent).not.toContain("superseded");
  expect(inv.mock.calls.some(([op]) => op === "save_enrichment")).toBe(false);
});

test("changes to update selection clear the old commands and a rejected copy stays unconfirmed", async () => {
  inv.mockRejectedValue(new Error("clipboard unavailable"));
  await render(update([mas]));
  const button = el.querySelector<HTMLButtonElement>('[aria-label="Copy update commands"]')!;
  await act(async () => button.click());
  expect(inv).toHaveBeenCalledWith("copy_text", { text: "mas upgrade 12345" });
  expect(button.classList.contains("done")).toBe(false);
  await render(update());
  expect(el.textContent).not.toContain("mas upgrade");
  expect(el.querySelector('[aria-label="Copy update commands"]')).toBeNull();
});
test("invalid or mismatched manager identities stay manual", () => {
  for (const item of [
    { ...mas, id: "mas:unknown" },
    { ...bun, source: "npm" },
  ]) {
    expect(upgradeCommand(item)).toBeNull();
    expect(buildUpdateScript([item])).toBe("");
    expect(buildBrewfile([item], "date")).not.toContain(item.name);
    expect(buildReport([item], "date", 1)).toContain("manual");
  }
});
test("cached items remain available offline, even if manager detection fails", async () => {
  const base = inv.getMockImplementation()!;
  inv.mockImplementation(async (op) => {
    if (op === "check_deps") throw Error("unavailable");
    if (op === "query") return snapshot([mas], 10);
    return base(op);
  });
  const offline = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  try {
    await render(<App />);
    expect(el.textContent).toContain("Manager detection failed");
    expect(el.textContent).toContain("1 / 1 items");
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
    });
    expect(el.querySelector(".pal-list")?.textContent).toContain("Test Editor");
    expect(
      inv.mock.calls.some(([op]) =>
        ["scan", "check_online", "gh_status", "scan_security", "check_updates"].includes(op),
      ),
    ).toBe(false);
  } finally {
    offline.mockRestore();
  }
});

test("an export preview cannot write files or outlive a changed selection", async () => {
  inv.mockImplementation(async (op) => (op === "preview_export" ? "/chosen/catalog-snapshot" : null));
  await render(<ExportView items={[mas, bun]} />);
  const click = async (label: string) =>
    act(async () => {
      Array.from(el.querySelectorAll("button"))
        .find((b) => b.textContent?.trim().startsWith(label))!
        .click();
    });
  await click("Generate");
  await click("Choose folder");
  expect(el.textContent).toContain("Five new files in /chosen/catalog-snapshot");
  expect(inv.mock.calls.map((c) => c[0])).toEqual(["preview_export"]);
  await click("None");
  expect(el.textContent).not.toContain("Save snapshot");
});

test("dialog keyboard traversal includes summaries and skips their closed contents", async () => {
  await render(
    <Sheet title="Test" onClose={() => {}}>
      <details>
        <summary>More</summary>
        <button>Hidden</button>
      </details>
      <button>Done</button>
    </Sheet>,
  );
  const tab = async (shiftKey = false) =>
    act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, cancelable: true }));
    });
  await tab();
  expect(document.activeElement?.textContent).toBe("More");
  await tab();
  expect(document.activeElement?.textContent).toBe("Done");
  await tab();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Close");
  await tab(true);
  expect(document.activeElement?.textContent).toBe("Done");
});
