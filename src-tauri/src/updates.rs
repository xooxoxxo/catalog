use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Command;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Update {
    pub id: String,
    pub current: String,
    pub latest: String,
}

// ---- brew outdated --json=v2 ----
#[derive(Deserialize)]
struct BrewOutdated {
    formulae: Vec<BrewOut>,
    casks: Vec<BrewOut>,
}
#[derive(Deserialize)]
struct BrewOut {
    name: String,
    #[serde(default)]
    installed_versions: Vec<String>,
    current_version: String,
}

pub fn parse_brew_outdated(json: &str) -> Vec<Update> {
    let root: BrewOutdated = match serde_json::from_str(json) {
        Ok(r) => r,
        Err(_) => return vec![],
    };
    let mut v = Vec::new();
    for f in root.formulae {
        v.push(Update {
            id: format!("brew:{}", f.name),
            current: f.installed_versions.first().cloned().unwrap_or_default(),
            latest: f.current_version,
        });
    }
    for c in root.casks {
        v.push(Update {
            id: format!("cask:{}", c.name),
            current: c.installed_versions.first().cloned().unwrap_or_default(),
            latest: c.current_version,
        });
    }
    v
}

// ---- npm outdated -g --json ----
#[derive(Deserialize)]
struct NpmOut {
    #[serde(default)]
    current: String,
    latest: String,
}
pub fn parse_npm_outdated(json: &str) -> Vec<Update> {
    let map: HashMap<String, NpmOut> = match serde_json::from_str(json) {
        Ok(m) => m,
        Err(_) => return vec![],
    };
    let mut v: Vec<Update> = map
        .into_iter()
        .map(|(name, o)| Update {
            id: format!("npm:{name}"),
            current: o.current,
            latest: o.latest,
        })
        .collect();
    v.sort_by(|a, b| a.id.cmp(&b.id)); // deterministic
    v
}

// ---- mas outdated: "<id> <name> (<old> -> <new>)" ----
pub fn parse_mas_outdated(stdout: &str) -> Vec<Update> {
    stdout
        .lines()
        .filter_map(|line| {
            let line = line.trim();
            if line.is_empty() {
                return None;
            }
            let (id, rest) = line.split_once(char::is_whitespace)?;
            let inside = rest.rsplit_once('(')?.1.trim_end_matches(')');
            let (cur, lat) = inside.split_once("->")?;
            Some(Update {
                id: format!("mas:{id}"),
                current: cur.trim().to_string(),
                latest: lat.trim().to_string(),
            })
        })
        .collect()
}

pub fn check(source: &str, cancel: &std::sync::atomic::AtomicBool) -> Result<Vec<Update>, String> {
    let args: &[&str] = match source {
        "brew" => &["outdated", "--json=v2"],
        "npm" => &["outdated", "-g", "--json"],
        "mas" => &["outdated"],
        _ => return Err("Unknown manager".into()),
    };
    let mut cmd = Command::new(crate::scanners::resolve(source).ok_or("missing manager")?);
    cmd.args(args).env("PATH", crate::scanners::dev_path());
    let (status, text) = crate::process::run(cmd, None, 90, Some(cancel))?;
    interpret(source, status.code(), &text)
}
fn interpret(manager: &str, status: Option<i32>, s: &str) -> Result<Vec<Update>, String> {
    let rows = match manager {
        "brew" => {
            serde_json::from_str::<BrewOutdated>(s).map_err(|_| "invalid brew response")?;
            parse_brew_outdated(s)
        }
        "npm" => {
            serde_json::from_str::<HashMap<String, NpmOut>>(s)
                .map_err(|_| "invalid npm response")?;
            parse_npm_outdated(s)
        }
        "mas" => {
            let v = parse_mas_outdated(s);
            if v.len() != s.lines().filter(|l| !l.trim().is_empty()).count() {
                return Err("invalid App Store response".into());
            }
            v
        }
        _ => return Err("unknown manager".into()),
    };
    if status == Some(0) || (status == Some(1) && manager != "mas" && !rows.is_empty()) {
        Ok(rows)
    } else {
        Err("manager failed".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exit_status_and_shape_must_agree() {
        assert!(interpret(
            "npm",
            Some(1),
            include_str!("../tests/fixtures/npm-outdated.json")
        )
        .is_ok());
        assert!(interpret("npm", Some(1), "{}").is_err());
        assert!(interpret("npm", Some(0), "{}").unwrap().is_empty());
        assert!(interpret("brew", Some(0), "{}").is_err());
        assert!(interpret("mas", Some(0), "failed").is_err());
    }
    #[test]
    fn brew_parses_formulae_and_casks() {
        let v = parse_brew_outdated(include_str!("../tests/fixtures/brew-outdated.json"));
        assert!(v
            .iter()
            .any(|u| u.id == "brew:eza" && u.current == "0.23.0" && u.latest == "0.23.4"));
        assert!(v
            .iter()
            .any(|u| u.id == "cask:ghostty" && u.latest == "1.3.1"));
    }
    #[test]
    fn npm_parses() {
        let v = parse_npm_outdated(include_str!("../tests/fixtures/npm-outdated.json"));
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].id, "npm:typescript");
        assert_eq!(v[0].latest, "5.4.5");
    }
    #[test]
    fn mas_parses_old_to_new() {
        let v = parse_mas_outdated(include_str!("../tests/fixtures/mas-outdated.txt"));
        assert!(v
            .iter()
            .any(|u| u.id == "mas:497799835" && u.current == "15.3" && u.latest == "15.4"));
        assert_eq!(v.len(), 2);
    }
    #[test]
    fn bad_json_is_empty() {
        assert!(parse_brew_outdated("not json").is_empty());
        assert!(parse_npm_outdated("not json").is_empty());
    }
}
