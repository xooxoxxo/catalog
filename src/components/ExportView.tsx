import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CaretRight, CaretDown, DownloadSimple } from "@phosphor-icons/react";
import type { EnrichedItem, ExportFile } from "../types";
import { buildBrewfile, buildRestoreScript, buildReport, buildSbom } from "../lib/exportFormats";
import { CopyButton } from "./CopyButton";

import { restorable, provider } from "../lib/provider";
import { open as pickFolder } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";

export function ExportView({ items }: { items: EnrichedItem[] }) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(items.filter((i) => restorable(i) && !i.hidden).map((i) => i.id)),
  );
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [folder, setFolder] = useState("");
  const [gen, setGen] = useState<null | {
    Brewfile: string;
    "restore.sh": string;
    "catalog-report.md": string;
    "sbom.cdx.json": string;
    "manifest.json": string;
  }>(null);
  const [destination, setDestination] = useState<{ parent: string; path: string; folder: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedDir, setSavedDir] = useState<string | null>(null);

  const m: Record<string, EnrichedItem[]> = {};
  for (const it of items) (m[provider(it)] ??= []).push(it);
  const groups = Object.entries(m).sort(([a], [b]) => a.localeCompare(b));

  const setSel = (next: Set<string>) => {
    setSelected(next);
    setGen(null);
    setDestination(null);
    setSavedDir(null);
  };
  const toggle = (id: string) => {
    const n = new Set(selected);
    n.has(id) ? n.delete(id) : n.add(id);
    setSel(n);
  };
  const toggleGroup = (src: string, on: boolean) => {
    const n = new Set(selected);
    for (const it of items)
      if (provider(it) === src) {
        on ? n.add(it.id) : n.delete(it.id);
      }
    setSel(n);
  };
  const shortcut = (pred: (i: EnrichedItem) => boolean) => setSel(new Set(items.filter(pred).map((i) => i.id)));

  const generate = () => {
    const sel = items.filter((i) => selected.has(i.id));
    const date = new Date().toISOString().slice(0, 10);
    setFolder("catalog-" + new Date().toISOString().replace(/[^0-9]/g, ""));
    setDestination(null);
    setSavedDir(null);
    setGen({
      "manifest.json": JSON.stringify(
        {
          schema: 1,
          date,
          items: sel.map((it) => ({
            name: it.name,
            version: it.version,
            provider: provider(it),
            token: restorable(it) ? it.id : undefined,
            restore: restorable(it) ? "unversioned" : "manual",
          })),
        },
        null,
        2,
      ),
      Brewfile: buildBrewfile(sel, date),
      "restore.sh": buildRestoreScript(sel, date),
      "catalog-report.md": buildReport(sel, date, items.length),
      "sbom.cdx.json": buildSbom(sel, new Date().toISOString()),
    });
  };

  const choose = async () => {
    setDestination(null);
    try {
      const parent = await pickFolder({ directory: true, multiple: false, title: "Choose a location for " + folder });
      if (!parent) return;
      const path = await invoke<string>("preview_export", { parent, folder });
      setDestination({ parent, folder, path });
    } catch (e) {
      toast.error(String(e));
    }
  };
  const save = async () => {
    if (!gen || saving || !destination || destination.folder !== folder) return;
    const { parent } = destination;
    setSaving(true);
    const files: ExportFile[] = [
      { name: "manifest.json", content: gen["manifest.json"], executable: false },
      { name: "Brewfile", content: gen.Brewfile, executable: false },
      { name: "restore.sh", content: gen["restore.sh"], executable: false },
      { name: "catalog-report.md", content: gen["catalog-report.md"], executable: false },
      { name: "sbom.cdx.json", content: gen["sbom.cdx.json"], executable: false },
    ];
    try {
      const dir = await invoke<string>("save_export", { files, parent, folder });
      setDestination(null);
      setSavedDir(dir);
      invoke("reveal_in_finder", { path: dir }).catch(() => {});
    } catch (e) {
      toast.error(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="exp-bar">
        <button className="tg" onClick={() => shortcut(() => true)}>
          All
        </button>
        <button className="tg" onClick={() => setSel(new Set())}>
          None
        </button>
        <button className="tg" onClick={() => shortcut((i) => i.favorite)}>
          Favorites
        </button>
        <button className="tg" onClick={() => shortcut((i) => restorable(i) && !i.hidden)}>
          Installable
        </button>
        <span className="exp-count mono">
          {selected.size} of {items.length}
        </span>
        <button
          className="tbtn accent"
          onClick={generate}
          disabled={selected.size === 0}
          style={{ marginLeft: "auto" }}
        >
          <DownloadSimple size={15} weight="bold" /> Generate
        </button>
      </div>

      {groups.map(([src, list]) => {
        const sel = list.filter((i) => selected.has(i.id)).length;
        const isOpen = !!open[src];
        return (
          <div key={src} className="exp-group">
            <div className="exp-head">
              <button
                className="exp-toggle"
                aria-expanded={isOpen}
                onClick={() => setOpen((o) => ({ ...o, [src]: !o[src] }))}
              >
                {isOpen ? <CaretDown size={13} weight="bold" /> : <CaretRight size={13} weight="bold" />}
                <span className="ttl">{src}</span>
                <span className="cnt mono">
                  {sel}/{list.length}
                </span>
              </button>
              <input
                aria-label={"Select all " + src + " tools"}
                type="checkbox"
                checked={list.length > 0 && sel === list.length}
                ref={(el) => {
                  if (el) el.indeterminate = sel > 0 && sel < list.length;
                }}
                onChange={(e) => toggleGroup(src, e.target.checked)}
              />
            </div>
            {isOpen && (
              <div className="exp-items">
                {list.map((it) => (
                  <label key={it.id} className="exp-item">
                    <input type="checkbox" checked={selected.has(it.id)} onChange={() => toggle(it.id)} />
                    <span className="exp-name">{it.display_name}</span>
                    {it.version && <span className="exp-ver mono">{it.version}</span>}
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {gen && (
        <div className="exp-results">
          {(["manifest.json", "Brewfile", "restore.sh", "catalog-report.md", "sbom.cdx.json"] as const).map((name) => (
            <div key={name} className="exp-artifact">
              <div className="exp-art-head">
                <span className="mono">{name}</span>
                <CopyButton text={gen[name]} title={`Copy ${name}`} />
              </div>
              <pre className="exp-pre">{gen[name]}</pre>
            </div>
          ))}
          <div className="exp-save">
            {!savedDir && (
              <button className="tbtn accent" disabled={saving} onClick={choose}>
                {destination ? "Change folder" : "Choose folder for " + folder}
              </button>
            )}
            {destination?.folder === folder && (
              <div className="coverage">
                <span>Five new files in {destination.path}</span>
                <button className="tbtn accent" disabled={saving} onClick={save}>
                  {saving ? "Saving…" : "Save snapshot"}
                </button>
              </div>
            )}
            {savedDir && <span className="status">Saved to {savedDir}</span>}
          </div>
        </div>
      )}
    </>
  );
}
