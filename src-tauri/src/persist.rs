//! One lock per document across processes. Check the original under this lock before editing.
use std::{
    fs,
    io::{ErrorKind, Write},
    path::Path,
};
pub fn read(path: &Path) -> Result<Option<String>, String> {
    match fs::read_to_string(path) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!(
            "Cannot read {}. Original preserved. {e}",
            path.display()
        )),
    }
}
pub fn locked<T>(path: &Path, update: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    let dir = path.parent().ok_or("No parent directory")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(path.with_extension("lock"))
        .map_err(|e| e.to_string())?;
    lock.lock()
        .map_err(|_| "Save already in progress. Retry this edit.")?;
    update()
}
fn replace(path: &Path, data: &[u8]) -> std::io::Result<()> {
    let dir = path.parent().ok_or(ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
    tmp.write_all(data)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}
pub fn write(path: &Path, data: &str, backup: bool) -> Result<(), String> {
    if backup {
        if let Some(old) = read(path)? {
            replace(&path.with_extension("bak"), old.as_bytes()).map_err(|e| e.to_string())?;
        }
    }
    replace(path, data.as_bytes()).map_err(|e| e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn interrupted_change_does_not_replace_original() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("notes.toml");
        write(&p, "old", true).unwrap();
        let result = locked(&p, || -> Result<(), String> {
            let mut f = tempfile::NamedTempFile::new_in(d.path()).unwrap();
            f.write_all(b"partial").unwrap();
            Err("interrupted".into())
        });
        assert!(result.is_err());
        assert_eq!(read(&p).unwrap().unwrap(), "old");
        write(&p, "new", true).unwrap();
        assert_eq!(read(&p.with_extension("bak")).unwrap().unwrap(), "old");
    }
}
