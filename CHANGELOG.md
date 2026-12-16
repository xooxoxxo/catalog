# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Audit coverage, completion time, cancellation and retry controls
- Field-by-field review for AI descriptions and tags
- Dated exports with a manifest, a restore preview and manual steps for unsupported tools
- Multi-source dev-tool scanning across Homebrew, Cargo, npm, pipx, uv, Go, Bun, and mas with automatic version tracking
- Fuzzy search and virtualized list UI for fast navigation through installed tools
- AI enrichment via pluggable provider CLIs (local-first architecture with user-configured external providers)
- Security audits including CVE detection (Homebrew NVD pass integration) and dependency analysis
- Update checker to surface available tool upgrades
- Disk usage audit to identify storage consumption per tool
- Doctor command for system diagnostics: broken symlinks, PATH shadowing, and other installation anomalies
- GitHub device-flow OAuth login with starred repositories and README browsing capabilities
- Light and dark theme support with a custom theme editor
- Import/export of custom themes via .ctlgtheme files
- Command palette for keyboard-driven tool discovery and actions
- Native macOS notifications for audit alerts and important updates
- React 19 frontend with TypeScript and Vite build tooling
- Tauri 2 desktop application framework for secure native integration
- Cross-platform Rust backend with async task execution

### Changed

- The website reveals each check as you scroll. On phones the demos follow your swipe and stay centered below the navigation.
- Updates now present commands for review and copying. Catalog no longer opens Terminal to run them.
- GitHub browsing uses read access by default. Starring requires a separate opt-in.
- Catalog migrates existing NVD keys to macOS Keychain and uses local inventory while offline.
- Installation links point to source instructions until a verified public download is available.
- The toolchain now uses Node 24, TypeScript 7, Vite 8, Astro 7, rusqlite 0.40 and toml 1.1.

### Fixed

- The description demo stays centered below the navigation bar as you scroll.
- The website now separates the FAQ links and keeps spaces around both company links in the footer.
- A failed check no longer appears as an empty successful result. Incomplete scans keep prior entries.
- Interrupted writes and stale edits no longer silently replace saved annotations.
- Merged App Store items keep their update and export actions. Ambiguous matches remain separate.
- Keyboard dismissal closes the active sheet and restores focus.
- CI: root test runner no longer pulls in the site's tests (which need the site's own dependencies); the site now has its own CI job for tests and build
- Landing page no longer flashes hero content in and out on a cold (uncached) first load
