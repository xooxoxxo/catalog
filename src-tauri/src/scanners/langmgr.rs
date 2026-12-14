use crate::item::Item;
use serde::Deserialize;

fn mk(source: &str, name: &str, version: Option<String>) -> Item {
    Item {
        id: format!("{source}:{name}"),
        name: name.to_string(),
        source: source.to_string(),
        source_detail: None,
        version,
        exec_path: None,
        homepage: None,
        raw_desc: None,
        installed_on_request: None,
    }
}

// ---- npm: `npm ls -g --json` -> { dependencies: { name: { version } } } ----
#[derive(Deserialize)]
struct NpmRoot {
    #[serde(default)]
    dependencies: std::collections::HashMap<String, NpmDep>,
}
#[derive(Deserialize)]
struct NpmDep {
    version: Option<String>,
}
pub fn parse_npm_global(json: &str) -> Vec<Item> {
    serde_json::from_str::<NpmRoot>(json)
        .map(|r| {
            r.dependencies
                .into_iter()
                .map(|(n, d)| mk("npm", &n, d.version))
                .collect()
        })
        .unwrap_or_default()
}

// ---- cargo: `cargo install --list` -> "name vX.Y.Z:\n    bin" ----
pub fn parse_cargo_install(stdout: &str) -> Vec<Item> {
    stdout
        .lines()
        .filter(|l| !l.starts_with(' ') && l.contains(" v"))
        .filter_map(|l| {
            let l = l.trim_end_matches(':');
            let (name, ver) = l.split_once(" v")?;
            Some(mk("cargo", name.trim(), Some(ver.trim().to_string())))
        })
        .collect()
}

// ---- uv: `uv tool list` -> "name vX.Y.Z" ----
pub fn parse_uv_tool(stdout: &str) -> Vec<Item> {
    stdout
        .lines()
        .filter_map(|l| {
            let l = l.trim();
            if l.is_empty() || l.starts_with('-') {
                return None;
            }
            let (name, ver) = l.split_once(" v")?;
            Some(mk("uv", name.trim(), Some(ver.trim().to_string())))
        })
        .collect()
}

// ---- pipx: `pipx list --json` -> { venvs: { name: { metadata: { main_package: { package, package_version }}}}} ----
#[derive(Deserialize)]
struct PipxRoot {
    venvs: std::collections::HashMap<String, PipxVenv>,
}
#[derive(Deserialize)]
struct PipxVenv {
    metadata: PipxMeta,
}
#[derive(Deserialize)]
struct PipxMeta {
    main_package: PipxPkg,
}
#[derive(Deserialize)]
struct PipxPkg {
    package: String,
    package_version: Option<String>,
}
pub fn parse_pipx_list(json: &str) -> Vec<Item> {
    serde_json::from_str::<PipxRoot>(json)
        .map(|r| {
            r.venvs
                .into_values()
                .map(|v| {
                    mk(
                        "pipx",
                        &v.metadata.main_package.package,
                        v.metadata.main_package.package_version,
                    )
                })
                .collect()
        })
        .unwrap_or_default()
}

// ---- bun: globally-linked packages live as dirs under ~/.bun/install/global/node_modules ----
#[cfg(test)]
pub fn parse_bun_globals(names: &[String]) -> Vec<Item> {
    names
        .iter()
        .filter(|n| !n.is_empty() && !n.starts_with('.'))
        .map(|n| mk("bun", n, None))
        .collect()
}

fn run(cmd: &str, args: &[&str]) -> Result<Vec<Item>, String> {
    let s = super::read_manager(cmd, args)?;
    let rows = match cmd {
        "npm" => {
            let value: serde_json::Value = serde_json::from_str(&s).map_err(|e| e.to_string())?;
            if !value["dependencies"].is_object() && !value["name"].is_string() {
                return Err("unexpected npm output".into());
            }
            serde_json::from_value::<NpmRoot>(value).map_err(|e| e.to_string())?;
            parse_npm_global(&s)
        }
        "pipx" => {
            serde_json::from_str::<PipxRoot>(&s).map_err(|e| e.to_string())?;
            parse_pipx_list(&s)
        }
        "cargo" => parse_cargo_install(&s),
        _ => parse_uv_tool(&s),
    };
    if matches!(cmd, "cargo" | "uv")
        && rows.len()
            != s.lines()
                .filter(|l| !l.trim().is_empty() && !l.starts_with(' ') && !l.starts_with('-'))
                .count()
    {
        return Err(format!("invalid {cmd} list"));
    }
    Ok(rows)
}

fn bun(dir: &std::path::Path) -> Result<Vec<Item>, String> {
    let mut rows = Vec::new();
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e)
            if e.kind() == std::io::ErrorKind::NotFound
                && dir.ends_with("node_modules")
                && super::resolve("bun").is_some() =>
        {
            return Ok(rows)
        }
        Err(e) => return Err(e.to_string()),
    };
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || !entry.path().is_dir() {
            continue;
        }
        if name.starts_with('@') && dir.ends_with("node_modules") {
            rows.extend(bun(&entry.path())?);
            continue;
        }
        let manifest =
            std::fs::read(entry.path().join("package.json")).map_err(|e| e.to_string())?;
        let pkg: serde_json::Value =
            serde_json::from_slice(&manifest).map_err(|e| e.to_string())?;
        rows.push(mk(
            "bun",
            pkg["name"].as_str().ok_or("missing name")?,
            pkg["version"].as_str().map(String::from),
        ));
    }
    Ok(rows)
}

pub fn scan() -> Vec<super::Source> {
    let root = std::env::var("HOME").unwrap_or_default();
    vec![
        ("npm", run("npm", &["ls", "-g", "--json"])),
        ("cargo", run("cargo", &["install", "--list"])),
        ("uv", run("uv", &["tool", "list"])),
        ("pipx", run("pipx", &["list", "--json"])),
        (
            "bun",
            bun(&std::path::Path::new(&root).join(".bun/install/global/node_modules")),
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scoped_bun_is_versioned() {
        let dir = tempfile::tempdir().unwrap();
        let mods = dir.path().join("node_modules");
        let p = mods.join("@scope/tool");
        std::fs::create_dir_all(&p).unwrap();
        std::fs::write(
            p.join("package.json"),
            r#"{"name":"@scope/tool","version":"2.1"}"#,
        )
        .unwrap();
        let v = bun(&mods).unwrap();
        assert_eq!(v[0].id, "bun:@scope/tool");
        assert_eq!(v[0].version.as_deref(), Some("2.1"));
    }
    #[test]
    fn npm_parses() {
        let v = parse_npm_global(include_str!("../../tests/fixtures/npm-global.json"));
        assert!(v
            .iter()
            .any(|i| i.id == "npm:typescript" && i.version.as_deref() == Some("5.4.5")));
    }
    #[test]
    fn cargo_parses() {
        let v = parse_cargo_install(include_str!("../../tests/fixtures/cargo-install.txt"));
        assert!(v
            .iter()
            .any(|i| i.id == "cargo:ripgrep" && i.version.as_deref() == Some("14.1.0")));
        assert_eq!(v.len(), 2); // only the "name vX:" lines, not the indented bin lines
    }
    #[test]
    fn uv_parses() {
        let v = parse_uv_tool(include_str!("../../tests/fixtures/uv-tool.txt"));
        assert!(v.iter().any(|i| i.id == "uv:ruff"));
    }
    #[test]
    fn pipx_parses() {
        let v = parse_pipx_list(include_str!("../../tests/fixtures/pipx-list.json"));
        assert!(v
            .iter()
            .any(|i| i.id == "pipx:poetry" && i.version.as_deref() == Some("1.8.0")));
    }
    #[test]
    fn bun_parses_and_skips_dotdirs() {
        let v = parse_bun_globals(&[".cache".into(), "cowsay".into()]);
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].id, "bun:cowsay");
    }
}
