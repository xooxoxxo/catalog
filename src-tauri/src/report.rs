use crate::{item::Item, store};
#[derive(serde::Serialize, Debug)]
pub struct Report<T> {
    pub revision: i64,
    pub completed_at: u64,
    pub total: usize,
    pub checked: usize,
    pub skipped: usize,
    pub errors: Vec<String>,
    pub rows: Vec<T>,
}
impl<T> Report<T> {
    pub fn new(total: usize) -> Self {
        Self {
            revision: 0,
            completed_at: 0,
            total,
            checked: 0,
            skipped: 0,
            errors: vec![],
            rows: vec![],
        }
    }
    pub fn at_revision(mut self, g: &store::Generation) -> Self {
        self.revision = g.revision;
        self.completed_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        if !g.stale.is_empty() {
            self.errors.push(format!(
                "Inventory incomplete. Refresh {}.",
                g.stale.join(", ")
            ))
        }
        self
    }
}
pub fn snapshot(path: &str) -> Result<(store::Generation, Vec<Item>), String> {
    let db = store::open(path).map_err(|e| e.to_string())?;
    let tx = db.unchecked_transaction().map_err(|e| e.to_string())?;
    Ok((
        store::generation(&tx).map_err(|e| e.to_string())?,
        store::query_all(&tx).map_err(|e| e.to_string())?,
    ))
}
