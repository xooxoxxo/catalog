use std::{io::Write, path::Path};
#[derive(serde::Deserialize)]
pub struct ExportFile {
    pub name: String,
    pub content: String,
}

const NAMES: [&str; 5] = [
    "Brewfile",
    "restore.sh",
    "catalog-report.md",
    "sbom.cdx.json",
    "manifest.json",
];

pub fn save(parent: &Path, folder: &str, files: &[ExportFile]) -> Result<String, String> {
    if !parent.is_absolute()
        || !parent.is_dir()
        || !folder.starts_with("catalog-")
        || !folder
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-')
    {
        return Err("Select a valid export directory".into());
    }
    if files.len() != NAMES.len()
        || !NAMES
            .iter()
            .all(|name| files.iter().any(|f| f.name == *name))
    {
        return Err("Incomplete export set".into());
    }
    let path = parent.join(folder);
    if path.try_exists().map_err(|e| e.to_string())? {
        return Err("This snapshot already exists. Generate a new snapshot.".into());
    }
    let stage = tempfile::Builder::new()
        .prefix(".catalog-")
        .tempdir_in(parent)
        .map_err(|e| e.to_string())?;
    for f in files {
        let mut handle =
            std::fs::File::create_new(stage.path().join(&f.name)).map_err(|e| e.to_string())?;
        handle
            .write_all(f.content.as_bytes())
            .and_then(|_| handle.sync_all())
            .map_err(|e| e.to_string())?;
    }
    std::fs::rename(stage.path(), &path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_collisions_and_partial_snapshots() {
        let d = tempfile::tempdir().unwrap();
        let files = NAMES.map(|s| ExportFile {
            name: s.into(),
            content: "before".into(),
        });
        assert!(save(d.path(), "catalog-test", &files[..2]).is_err());
        assert_eq!(std::fs::read_dir(d.path()).unwrap().count(), 0);
        save(d.path(), "catalog-test", &files).unwrap();
        assert!(save(d.path(), "catalog-test", &files).is_err());
        assert_eq!(
            std::fs::read_to_string(d.path().join("catalog-test/Brewfile")).unwrap(),
            "before"
        );
    }
}
