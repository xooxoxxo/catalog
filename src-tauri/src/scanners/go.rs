use crate::item::Item;
use std::path::PathBuf;

/// Pure: map binary names + their dir into Items. No metadata beyond name/path.
pub fn parse_go_bins(names: &[String], bin_dir: &str) -> Vec<Item> {
    names
        .iter()
        .filter(|n| !n.is_empty())
        .map(|n| Item {
            id: format!("go:{n}"),
            name: n.clone(),
            source: "go".into(),
            source_detail: None,
            version: None,
            exec_path: Some(format!("{bin_dir}/{n}")),
            homepage: None,
            raw_desc: None,
            installed_on_request: None,
        })
        .collect()
}

pub fn scan() -> Result<Vec<Item>, String> {
    let output = super::read_manager("go", &["env", "-json", "GOBIN", "GOPATH"])?;
    let env: serde_json::Value = serde_json::from_str(&output).map_err(|e| e.to_string())?;
    let dirs = bin_dirs(&env)?;
    let mut result = Vec::new();
    for dir in dirs {
        let entries = match std::fs::read_dir(&dir) {
            Ok(it) => it,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e.to_string()),
        };
        let mut names = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            if super::executable(&entry.path()) {
                names.push(entry.file_name().to_string_lossy().into_owned());
            }
        }
        result.extend(parse_go_bins(&names, &dir.to_string_lossy()));
    }
    Ok(result)
}
fn bin_dirs(env: &serde_json::Value) -> Result<Vec<PathBuf>, String> {
    let dirs = match env["GOBIN"].as_str().filter(|v| !v.is_empty()) {
        Some(dir) => vec![PathBuf::from(dir)],
        None => std::env::split_paths(
            env["GOPATH"]
                .as_str()
                .filter(|v| !v.is_empty())
                .ok_or("missing GOPATH")?,
        )
        .map(|p| p.join("bin"))
        .collect(),
    };
    if dirs.iter().any(|d| !d.is_absolute()) {
        return Err("Expected absolute Go tool roots".into());
    }
    Ok(dirs)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn respects_alternate_go_roots() {
        let mut env = serde_json::json!({"GOPATH":"/a:/b","GOBIN":"/overridden"});
        assert_eq!(bin_dirs(&env).unwrap(), vec![PathBuf::from("/overridden")]);
        env["GOBIN"] = "".into();
        assert_eq!(
            bin_dirs(&env).unwrap(),
            vec![PathBuf::from("/a/bin"), PathBuf::from("/b/bin")]
        );
        env["GOPATH"] = "".into();
        assert!(bin_dirs(&env).is_err());
    }
    #[test]
    fn maps_names_to_items() {
        let names = vec!["gopls".to_string(), "dlv".to_string()];
        let items = parse_go_bins(&names, "/Users/x/go/bin");
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].id, "go:gopls");
        assert_eq!(items[0].source, "go");
        assert_eq!(items[0].exec_path.as_deref(), Some("/Users/x/go/bin/gopls"));
    }
    #[test]
    fn skips_empty_names() {
        assert_eq!(parse_go_bins(&["".to_string()], "/x").len(), 0);
    }
}
