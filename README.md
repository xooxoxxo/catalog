# catalog

**Know every dev tool on your machine — what it is, whether it's safe, and what's worth keeping.**

catalog is a macOS desktop app that scans the developer tooling installed across your package managers, enriches each entry with AI-generated descriptions and tags, and layers on practical audits: security/CVE scanning, available updates, disk usage, dependency checks, GitHub stars, and a "doctor" for broken symlinks and PATH shadowing. It turns *"what is this binary and can I delete it?"* into a searchable, annotated, auditable index.

[![CI](https://github.com/xooxoxxo/catalog/actions/workflows/ci.yml/badge.svg)](https://github.com/xooxoxxo/catalog/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Platform: macOS](https://img.shields.io/badge/platform-macOS-lightgrey.svg)
![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-24C8DB.svg)

---

## Features

### Catalog & search
- **Multi-source scan** — discovers tools installed via Homebrew, Cargo, npm, pipx, uv, Go, Bun, and the Mac App Store (`mas`).
- **Instant search & filter** — fuzzy search (Fuse.js) over a virtualized list that stays fast with hundreds of entries.
- **Group, favorite, tag** — group by source or tag, star the tools you care about, and filter by facets (including "no description yet").
- **Command palette (`⌘K`)** — one launcher to fuzzy-search every tool *and* run any action (updates, security, disk, stars, themes, describe, rescan…) without touching the mouse.

### AI enrichment
- **Describe with your own LLM** — review descriptions and tags per tool, or batch-describe the whole catalog.
- **Bring-your-own provider** — pluggable CLI providers out of the box: `claude`, `codex`, `ollama` (local), or a fully custom command. No API keys baked in.
- **Metadata only** — prompts are built from already-collected metadata (name, version, source). catalog never instructs the model to run your binaries.

### Audits
- **Security / CVE scan** — surfaces known vulnerabilities, including a dedicated Homebrew CVE pass (NVD API key required for the Homebrew pass).
- **Updates** checks supported managers. Review and copy the proposed commands for manual use.
- **Disk usage** shows measured sizes, incomplete coverage and possible cleanup candidates.
- **Doctor** — flags broken symlinks and PATH shadowing (two tools answering to the same name).
- **Dependency check** — verifies the external tools catalog itself relies on are present.

### GitHub
- **Connect via device flow** — OAuth device-code login; the token is stored in the macOS Keychain and never exposed to the web layer.
- **Stars & READMEs** — browse your starred repos, read READMEs inline, and star/unstar without leaving the app.

### Theming
- **Light + dark, your way** — pick a default theme for each mode; the light/dark toggle swaps between your two chosen defaults.
- **Custom themes** — full color-token editor, font and corner-radius controls, and AI palette generation from a "vibe". Up to 20 custom themes.
- **Import / export** — share themes as `.ctlgtheme` files; double-clicking one opens catalog and imports it.

### Built for power users
- Keyboard shortcuts, focus restoration for dialogs, native notifications for long-running scans, `prefers-reduced-motion` support, and WCAG 2.1 AA color contrast targets in both themes.

---

## Keyboard shortcuts

catalog is built to run mouse-free — the search field is focused on launch, so you can start typing the moment it opens.

| Shortcut | Action |
| --- | --- |
| <kbd>⌘</kbd> <kbd>K</kbd> | Open / close the command palette |
| <kbd>↑</kbd> <kbd>↓</kbd> | Move through the list (or palette results) |
| <kbd>Home</kbd> / <kbd>End</kbd> | Jump to the first / last tool |
| <kbd>Enter</kbd> / <kbd>Space</kbd> | Open the highlighted tool, or expand / collapse a group |
| <kbd>F</kbd> | Star / unstar the highlighted tool |
| <kbd>Esc</kbd> | Close the detail panel, the open sheet, or the palette |

From the **command palette** (<kbd>⌘</kbd> <kbd>K</kbd>) you can fuzzy-search across every installed tool *and* jump to any action by name — **Check for updates, Disk usage, Security scan, GitHub stars, Export setup, Health check, Themes, Settings, Describe items, Rescan library,** and **Toggle light / dark**. Arrow to a result and press <kbd>Enter</kbd>.

---

## Requirements

- **macOS** (Apple Silicon or Intel)
- For building from source:
  - [Rust](https://rustup.rs/) (stable)
  - [Node.js](https://nodejs.org/) 24
  - Xcode Command Line Tools (`xcode-select --install`)
- For AI enrichment (optional): at least one supported LLM CLI on your `PATH` — e.g. [`claude`](https://docs.claude.com/en/docs/claude-code), `codex`, or [`ollama`](https://ollama.com/).

The tools catalog *scans* (brew, cargo, npm, …) only need to be present for their entries to appear — none are required to run the app.

---

## Install

To build Catalog from source, run these commands on your Mac.

```bash
git clone https://github.com/xooxoxxo/catalog.git
cd catalog
npm ci
npm run tauri build
```

The bundled app and DMG land in `src-tauri/target/release/bundle/`. Open the `.app` or install the DMG.

---

## Development

```bash
npm install            # install JS dependencies
npm run tauri dev      # run the app with hot reload
```

Other scripts:

```bash
npm test               # frontend logic tests (Vitest)
npm run build          # type-check + build the web frontend only
cd src-tauri && cargo test   # Rust unit tests
```

### Tech stack

| Layer    | Stack                                                |
| -------- | ---------------------------------------------------- |
| Shell    | [Tauri 2](https://tauri.app/) (Rust)                 |
| Frontend | React 19 + TypeScript, Vite                          |
| UI       | Base UI, Phosphor icons, Geist fonts, framer-motion  |
| Lists    | TanStack Virtual                                     |
| Search   | Fuse.js                                              |

Heavy operations (scans, audits, LLM calls) run off the UI thread in Rust and stream progress back to the frontend via events.

---

## Configuration

Open **Settings** in the app to configure:

- **LLM provider** — choose the active provider and edit its command/args. The default is `claude`; `ollama` runs fully offline. Use `custom` to wire up any CLI that takes a prompt.
- **GitHub** — connect via device flow to enable stars and README browsing.
- **NVD API key** is required only for the experimental Homebrew check.

### Theme file format

Themes export to `.ctlgtheme` — a small JSON document:

```json
{
  "id": "my-theme",
  "name": "My Theme",
  "base": "dark",
  "radius": 10,
  "fonts": { "ui": "...", "mono": "..." },
  "colors": {
    "bg": "#141416", "surface": "#19191c", "surface2": "#1e1e22",
    "line": "...", "line2": "...",
    "text": "...", "text-2": "...", "text-3": "...",
    "accent": "...", "accent-fg": "...",
    "update": "...", "orphan": "...", "danger": "..."
  }
}
```

Import from the Themes panel, or double-click a `.ctlgtheme` file in Finder.

---

## Privacy & security

- The inventory and your saved edits stay local. Catalog makes no startup connectivity probe. Local discovery uses your installed tools, which may have their own network behavior.
- Running OSV sends package names, ecosystems and versions. The separate NVD check sends guessed Homebrew product names and versions. Update checks invoke your package managers. Review commands before manually applying changes.
- GitHub browsing requests read access by default. Enabling star changes requests broader public repository write permission. Disconnect and revoke older authorizations on GitHub if you want to narrow an existing grant.
- Descriptions send names, sources and versions to your configured CLI. Theme generation sends your theme description. Choose a provider you trust. Suggestions are reviewed before saving.
- The GitHub token and NVD key use macOS Keychain. An existing plaintext NVD key is migrated after a verified Keychain write. An unreadable annotation or theme file stops edits. Preserve the affected file before restoring a valid local backup from the same directory.

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for environment setup and the checks CI runs, and the [Code of Conduct](CODE_OF_CONDUCT.md). Found a security issue? Follow the [security policy](SECURITY.md) — please don't open a public issue for vulnerabilities.

---

## License

[MIT](LICENSE)
