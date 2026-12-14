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

pub fn destination(parent: &Path, folder: &str) -> Result<std::path::PathBuf, String> {
    if !parent.is_absolute()
        || !parent.is_dir()
        || !folder.starts_with("catalog-")
        || !folder
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-')
    {
        return Err("Select a valid export directory".into());
    }
    let path = parent.join(folder);
    match std::fs::symlink_metadata(&path) {
        Ok(_) => Err(
            "This snapshot already exists. Choose another folder or generate a new snapshot."
                .into(),
        ),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(path),
        Err(e) => Err(e.to_string()),
    }
}

pub fn save(parent: &Path, folder: &str, files: &[ExportFile]) -> Result<String, String> {
    let path = destination(parent, folder)?;
    if files.len() != NAMES.len()
        || !NAMES
            .iter()
            .all(|name| files.iter().any(|f| f.name == *name))
    {
        return Err("Incomplete export set".into());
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
    destination(parent, folder)?;
    std::fs::rename(stage.path(), &path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preview_writes_nothing_and_a_later_collision_blocks_publication() {
        let d = tempfile::tempdir().unwrap();
        let path = destination(d.path(), "catalog-next").unwrap();
        assert!(!path.exists());
        std::fs::create_dir(&path).unwrap();
        assert!(destination(d.path(), "catalog-next").is_err());
        assert!(destination(d.path(), "catalog-../outside").is_err());
        std::os::unix::fs::symlink("missing", d.path().join("catalog-broken")).unwrap();
        assert!(destination(d.path(), "catalog-broken").is_err());
    }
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
