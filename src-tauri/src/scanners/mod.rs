pub mod apps;
pub mod brew;
pub mod go;
pub mod langmgr;
pub mod mas;
pub mod orphan;

use crate::item::Item;
use std::collections::HashSet;

/// Augmented PATH for child processes. GUI apps on macOS inherit a minimal PATH
/// (/usr/bin:/bin:/usr/sbin:/sbin) — NOT the user's shell PATH — so bare-name
/// `Command::new("npm"|"go"|"cargo"|…)` lookups fail and scanners silently return [].
/// Keep inherited absolute paths first, then append known locations and nvm versions.
pub fn dev_path() -> String {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut dirs: Vec<String> = vec![
        "/opt/homebrew/bin".into(),
        "/opt/homebrew/sbin".into(),
        "/usr/local/bin".into(),
        "/usr/local/sbin".into(),
        format!("{home}/.cargo/bin"),
        format!("{home}/go/bin"),
        format!("{home}/.local/bin"),
        format!("{home}/.bun/bin"),
    ];
    // nvm: npm/node live under a version-specific bin — add all installed versions.
    if let Ok(rd) = std::fs::read_dir(format!("{home}/.nvm/versions/node")) {
        let mut versions: Vec<_> = rd.flatten().map(|e| e.path()).collect();
        versions.sort_by_key(|p| {
            std::cmp::Reverse(
                p.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .trim_start_matches('v')
                    .split('.')
                    .filter_map(|s| s.parse::<u32>().ok())
                    .collect::<Vec<_>>(),
            )
        });
        dirs.extend(
            versions
                .iter()
                .map(|p| p.join("bin").to_string_lossy().into_owned()),
        );
    }
    let existing = std::env::var("PATH").unwrap_or_else(|_| "/usr/bin:/bin:/usr/sbin:/sbin".into());
    dirs.splice(
        0..0,
        existing
            .split(':')
            .filter(|s| s.starts_with('/'))
            .map(String::from),
    );
    let mut seen = HashSet::new();
    dirs.retain(|d| seen.insert(d.clone()));
    dirs.join(":")
}

fn read_manager(name: &str, args: &[&str]) -> Result<String, String> {
    let bin = resolve(name).ok_or("manager unavailable")?;
    let mut cmd = std::process::Command::new(bin);
    cmd.args(args)
        .env("PATH", dev_path())
        .env("HOMEBREW_NO_AUTO_UPDATE", "1");
    let (status, out) = crate::process::run(cmd, None, 60, None)?;
    if status.success() {
        Ok(out)
    } else {
        Err(format!("{name} exited {status}"))
    }
}

pub fn executable(path: &std::path::Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata()
        .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}
pub fn resolve(name: &str) -> Option<String> {
    dev_path()
        .split(':')
        .map(|dir| format!("{dir}/{name}"))
        .find(|p| executable(std::path::Path::new(p)))
}

/// Keep the first occurrence of each id (manager scanners run before orphans).
pub fn dedup_by_id(items: &mut Vec<Item>) {
    let mut seen = HashSet::new();
    items.retain(|it| seen.insert(it.id.clone()));
}

/// Canonicalized exec paths already claimed by manager scanners.
pub fn claimed_paths(items: &[Item]) -> HashSet<String> {
    items
        .iter()
        .filter_map(|it| it.exec_path.as_ref())
        .filter_map(|p| std::fs::canonicalize(p).ok())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// App Store apps surface twice — as `app` (filesystem .app) and `mas` (mas list).
/// Merge into one record: keep the mas entry (its numeric id powers update checks +
/// Brewfile `mas` lines), adopt the matching .app's exec_path (so Open/Reveal/size
/// work), relabel it `app` for display, and drop the duplicate `app` entry. mas
/// entries with no matching .app are still relabeled `app` (just pathless).
pub fn merge_mas_with_apps(items: &mut Vec<Item>) -> crate::store::Aliases {
    let mut aliases = crate::store::Aliases::new();
    use std::collections::HashMap;
    let app_by_name: HashMap<String, (String, String)> = items
        .iter()
        .filter(|i| i.provider() == "app")
        .filter_map(|i| {
            i.exec_path
                .clone()
                .map(|p| (i.name.to_lowercase(), (i.id.clone(), p)))
        })
        .collect();

    let mut counts = HashMap::new();
    for it in items
        .iter()
        .filter(|i| matches!(i.provider(), "app" | "mas"))
    {
        *counts
            .entry((it.provider().to_owned(), it.name.to_lowercase()))
            .or_insert(0usize) += 1;
    }
    let mut adopted: HashSet<String> = HashSet::new();
    for it in items.iter_mut() {
        if it.provider() == "mas" {
            if ["mas", "app"]
                .iter()
                .all(|src| counts.get(&(src.to_string(), it.name.to_lowercase())) == Some(&1))
            {
                if let Some((app_id, p)) = app_by_name.get(&it.name.to_lowercase()) {
                    if it.exec_path.as_ref().is_some_and(|path| path != p) {
                        continue;
                    }
                    aliases.insert(it.id.clone(), app_id.clone());
                    it.exec_path = Some(p.clone());
                    adopted.insert(p.clone());
                }
            }
            it.source = "app".to_string();
        }
    }
    // drop the filesystem `app` entries a mas record adopted (keep the mas-id one)
    items.retain(|i| {
        !(i.id.starts_with("app:") && i.exec_path.as_ref().is_some_and(|p| adopted.contains(p)))
    });
    aliases
}

// Source failures keep their prior rows. An explicit successful empty result clears them.
pub type Source = (&'static str, Result<Vec<Item>, String>);

fn reconcile(
    old: &[Item],
    sources: Vec<Source>,
) -> (Vec<Item>, Vec<String>, crate::store::Aliases) {
    let mut items = Vec::new();
    let mut stale = Vec::new();
    for (name, result) in sources {
        match result {
            Ok(rows) => items.extend(rows),
            Err(_) => {
                let mut retained = old
                    .iter()
                    .filter(|it| {
                        it.provider() == name || (name == "brew" && it.provider() == "cask")
                    })
                    .peekable();
                if retained.peek().is_some()
                    || resolve(name).is_some()
                    || matches!(name, "app" | "orphan")
                {
                    stale.push(name.to_owned());
                }
                items.extend(retained.cloned());
            }
        }
    }
    let aliases = merge_mas_with_apps(&mut items);
    dedup_by_id(&mut items);
    (items, stale, aliases)
}
pub fn scan_all(old: &[Item]) -> (Vec<Item>, Vec<String>, crate::store::Aliases) {
    let mut sources = vec![
        ("brew", brew::scan()),
        ("go", go::scan()),
        ("app", apps::scan()),
        ("mas", mas::scan()),
    ];
    sources.extend(langmgr::scan());
    let (mut items, mut stale, aliases) = reconcile(old, sources);
    let claimed = claimed_paths(&items);
    let (orphans, errs, _) = reconcile(old, vec![("orphan", orphan::scan(&claimed))]);
    items.extend(orphans);
    stale.extend(errs);
    dedup_by_id(&mut items);
    (items, stale, aliases)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::item::Item;

    fn item(id: &str) -> Item {
        Item {
            id: id.into(),
            name: id.into(),
            source: "x".into(),
            source_detail: None,
            version: None,
            exec_path: None,
            homepage: None,
            raw_desc: None,
            installed_on_request: None,
        }
    }

    #[test]
    fn dedup_keeps_first_occurrence() {
        let mut v = vec![item("brew:a"), item("brew:a"), item("go:b")];
        dedup_by_id(&mut v);
        assert_eq!(v.len(), 2);
        assert_eq!(v[0].id, "brew:a");
    }

    fn full(id: &str, name: &str, source: &str, exec: Option<&str>) -> Item {
        Item {
            id: id.into(),
            name: name.into(),
            source: source.into(),
            source_detail: None,
            version: None,
            exec_path: exec.map(String::from),
            homepage: None,
            raw_desc: None,
            installed_on_request: None,
        }
    }

    #[test]
    fn ambiguous_apps_keep_both_paths() {
        let mut rows = vec![
            full("app:a", "Editor", "app", Some("/Applications/a.app")),
            full("app:b", "Editor", "app", Some("/Applications/b.app")),
            full("mas:1", "Editor", "mas", None),
        ];
        merge_mas_with_apps(&mut rows);
        assert_eq!(rows.len(), 3);
        assert!(rows[2].exec_path.is_none());
    }
    #[test]
    fn merge_mas_dedups_app_store_apps_keeping_mas_id() {
        let mut v = vec![
            full(
                "app:com.apple.dt.Xcode",
                "Xcode",
                "app",
                Some("/Applications/Xcode.app"),
            ),
            full("mas:497799835", "Xcode", "mas", None),
            full("mas:1569813296", "1Password for Safari", "mas", None), // no matching .app
            full(
                "app:org.mozilla.firefox",
                "Firefox",
                "app",
                Some("/Applications/Firefox.app"),
            ),
        ];
        let aliases = merge_mas_with_apps(&mut v);
        assert_eq!(aliases["mas:497799835"], "app:com.apple.dt.Xcode");

        // Xcode: the app dup is dropped; the mas-id record survives, adopts the path, shows as app
        let xcode: Vec<_> = v.iter().filter(|i| i.name == "Xcode").collect();
        assert_eq!(xcode.len(), 1);
        assert_eq!(xcode[0].id, "mas:497799835");
        assert_eq!(xcode[0].source, "app");
        assert_eq!(
            xcode[0].exec_path.as_deref(),
            Some("/Applications/Xcode.app")
        );

        // unmatched mas → relabeled app, pathless
        let onep = v.iter().find(|i| i.name == "1Password for Safari").unwrap();
        assert_eq!(onep.source, "app");
        assert!(onep.exec_path.is_none());

        // plain app untouched
        let ff = v.iter().find(|i| i.name == "Firefox").unwrap();
        assert_eq!(ff.id, "app:org.mozilla.firefox");

        assert_eq!(v.len(), 3);
        assert!(
            !v.iter().any(|i| i.source == "mas"),
            "no mas source should remain"
        );
    }

    #[test]
    fn retains_only_failed_sources() {
        let mut a = item("brew:a");
        a.source = "brew".into();
        let b = item("npm:b");
        let (rows, stale, _) = reconcile(
            &[a.clone(), b],
            vec![("brew", Err("timeout".into())), ("npm", Ok(vec![]))],
        );
        assert_eq!(rows, vec![a]);
        assert_eq!(stale, vec!["brew"]);
    }
    #[test]
    #[ignore = "workstation smoke, requires Homebrew"]
    fn scan_all_returns_multiple_sources_with_unique_ids() {
        let (items, _, _) = scan_all(&[]);
        // On this dev machine brew alone yields >50; assert a healthy inventory + uniqueness.
        assert!(
            items.len() > 50,
            "expected a populated inventory, got {}",
            items.len()
        );
        let mut ids = std::collections::HashSet::new();
        for it in &items {
            assert!(ids.insert(it.id.clone()), "duplicate id: {}", it.id);
        }
        let sources: std::collections::HashSet<_> =
            items.iter().map(|i| i.source.as_str()).collect();
        assert!(sources.contains("brew"), "brew source missing");
    }
}
