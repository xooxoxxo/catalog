use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Provider {
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub stdin: bool,
    #[serde(default)]
    pub requires_online: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    pub active: String,
    pub providers: BTreeMap<String, Provider>,
    #[serde(default)]
    pub github_client_id: String,
    #[serde(default)]
    pub active_theme: String,
    #[serde(default, skip_serializing)]
    pub nvd_api_key: String,
    #[serde(default)]
    pub nvd_key_set: bool,
}

pub fn defaults() -> Config {
    let mut p = BTreeMap::new();
    p.insert(
        "claude".into(),
        Provider {
            command: "claude".into(),
            args: vec!["-p".into(), "{prompt}".into()],
            stdin: false,
            requires_online: true,
        },
    );
    p.insert(
        "codex".into(),
        Provider {
            command: "codex".into(),
            args: vec!["exec".into(), "{prompt}".into()],
            stdin: false,
            requires_online: true,
        },
    );
    p.insert(
        "ollama".into(),
        Provider {
            command: "ollama".into(),
            args: vec!["run".into(), "llama3.2".into()],
            stdin: true,
            requires_online: false,
        },
    );
    p.insert(
        "custom".into(),
        Provider {
            command: String::new(),
            args: vec![],
            stdin: false,
            requires_online: false,
        },
    );
    Config {
        active: "claude".into(),
        providers: p,
        github_client_id: String::new(),
        active_theme: String::new(),
        nvd_api_key: String::new(),
        nvd_key_set: false,
    }
}

pub fn config_base() -> PathBuf {
    std::env::var("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            PathBuf::from(std::env::var("HOME").unwrap_or_default()).join(".config")
        })
}

pub fn config_path() -> PathBuf {
    config_base().join("catalog").join("config.toml")
}

/// One-time rebrand migration: if the pre-rename `~/.config/tooldex` dir exists
/// and `~/.config/catalog` doesn't yet, move it so settings + enrichments carry over.
pub fn migrate_legacy_dir() {
    let base = config_base();
    let (old, new) = (base.join("tooldex"), base.join("catalog"));
    if old.exists() && !new.exists() {
        let _ = std::fs::rename(&old, &new);
    }
}

/// Load config, seeding any missing built-in preset and a blank active.
pub fn load_from(path: &Path) -> Result<Config, String> {
    let mut cfg = match crate::persist::read(path)? {
        None => defaults(),
        Some(s) => toml::from_str::<Config>(&s).map_err(|_| {
            "Invalid config.toml. Original preserved. Restore a valid file before saving."
        })?,
    };
    for (k, v) in defaults().providers {
        cfg.providers.entry(k).or_insert(v);
    }
    if cfg.active.trim().is_empty() || !cfg.providers.contains_key(&cfg.active) {
        cfg.active = "claude".into();
    }
    Ok(cfg)
}

pub fn save_to(path: &Path, cfg: &Config) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let toml = toml::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    crate::persist::write(path, &toml, false)
}

// Do not write a legacy plaintext secret back to disk, even in a backup.
pub fn edit(change: impl FnOnce(&mut Config) -> Result<(), String>) -> Result<Config, String> {
    edit_with(
        &config_path(),
        |value| crate::services::set("catalog-nvd", value),
        change,
    )
}
fn edit_with(
    path: &Path,
    migrate: impl FnOnce(&str) -> Result<(), String>,
    change: impl FnOnce(&mut Config) -> Result<(), String>,
) -> Result<Config, String> {
    crate::persist::locked(path, || {
        let mut cfg = load_from(path)?;
        if !cfg.nvd_api_key.is_empty() {
            migrate(&cfg.nvd_api_key)?;
            cfg.nvd_api_key.clear();
            cfg.nvd_key_set = true;
            save_to(path, &cfg)?;
        }
        let before = toml::to_string(&cfg).map_err(|e| e.to_string())?;
        change(&mut cfg)?;
        if toml::to_string(&cfg).map_err(|e| e.to_string())? != before {
            save_to(path, &cfg)?;
        }
        Ok(cfg)
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn denied_migration_preserves_the_original_and_a_retry_migrates_once() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        let text = format!(
            "nvd_api_key = \"fixture\"\n{}",
            toml::to_string(&defaults()).unwrap()
        );
        std::fs::write(&path, &text).unwrap();
        let denied = edit_with(
            &path,
            |_| Err("Keychain unavailable".into()),
            |_| panic!("must not edit"),
        );
        assert!(denied.is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), text);
        edit_with(
            &path,
            |v| {
                assert_eq!(v, "fixture");
                Ok(())
            },
            |_| Ok(()),
        )
        .unwrap();
        assert!(!std::fs::read_to_string(&path).unwrap().contains("fixture"));
        assert!(!path.with_extension("bak").exists());
        let again = edit_with(&path, |_| panic!("must not migrate twice"), |_| Ok(())).unwrap();
        assert!(again.nvd_key_set);
        assert!(again.nvd_api_key.is_empty());
    }
    #[test]
    fn credentials_are_omitted_and_bad_config_fails() {
        let mut cfg = defaults();
        cfg.nvd_api_key = "fixture".into();
        assert!(!serde_json::to_string(&cfg).unwrap().contains("fixture"));
        assert!(!toml::to_string(&cfg).unwrap().contains("fixture"));
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("config.toml");
        std::fs::write(&p, "[broken").unwrap();
        assert!(load_from(&p).is_err());
    }
    #[test]
    fn missing_file_yields_defaults() {
        let p = std::env::temp_dir().join("tooldex-cfg-missing.toml");
        let _ = std::fs::remove_file(&p);
        let c = load_from(&p).unwrap();
        assert_eq!(c.active, "claude");
        assert_eq!(c.providers.len(), 4);
        assert!(c.providers["ollama"].stdin);
        assert!(c.providers["claude"].requires_online);
    }
    #[test]
    fn roundtrip_and_seed_missing_presets() {
        let p = std::env::temp_dir().join("tooldex-cfg-rt.toml");
        let mut c = defaults();
        c.active = "ollama".into();
        c.providers.remove("codex"); // simulate a config without codex
        save_to(&p, &c).unwrap();
        let loaded = load_from(&p).unwrap();
        assert_eq!(loaded.active, "ollama"); // preserved
        assert!(loaded.providers.contains_key("codex")); // re-seeded
        std::fs::remove_file(&p).ok();
    }
    #[test]
    fn invalid_active_falls_back_to_claude() {
        let p = std::env::temp_dir().join("tooldex-cfg-bad-active.toml");
        let mut c = defaults();
        c.active = "nope".into();
        save_to(&p, &c).unwrap();
        assert_eq!(load_from(&p).unwrap().active, "claude");
        std::fs::remove_file(&p).ok();
    }
}
