//! Core catalog commands: scan the machine, query the cache, persist enrichment.

use super::db_path;
use crate::enrichment::{self, EnrichedItem, Enrichment};
use crate::{scanners, store};

#[tauri::command]
pub(crate) async fn scan(app: tauri::AppHandle) -> Result<usize, String> {
    // Run off the main thread — scan_all shells out (brew/go/mas/plutil…) and would
    // otherwise freeze the UI for seconds on a manual rescan.
    let path = db_path(&app);
    tauri::async_runtime::spawn_blocking(move || {
        static SCANNING: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = SCANNING
            .try_lock()
            .map_err(|_| "A refresh is already running")?;
        let conn = store::open(&path).map_err(|e| e.to_string())?;
        let previous = store::query_all(&conn).map_err(|e| e.to_string())?;
        let (items, stale, mut aliases) = scanners::scan_all(&previous);
        // Keep the mapping while the corresponding provider is stale, never across a confirmed split.
        if stale.iter().any(|name| name == "app" || name == "mas") {
            for (id, original) in store::aliases(&conn).map_err(|e| e.to_string())? {
                if items.iter().any(|it| it.id == id)
                    && !items.iter().any(|it| it.id == original)
                    && !aliases.values().any(|v| v == &original)
                {
                    aliases.entry(id).or_insert(original);
                }
            }
        }
        store::publish(&conn, &items, &stale, &aliases).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(serde::Serialize)]
pub(crate) struct Snapshot {
    items: Vec<EnrichedItem>,
    generation: store::Generation,
    smoke: bool,
}

#[tauri::command]
pub(crate) fn query(app: tauri::AppHandle) -> Result<Snapshot, String> {
    if crate::smoke_mode() {
        return Ok(Snapshot {
            items: vec![],
            generation: store::Generation {
                revision: 1,
                ..Default::default()
            },
            smoke: true,
        });
    }
    let conn = store::open(&db_path(&app)).map_err(|e| e.to_string())?;
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let items = store::query_all(&tx).map_err(|e| e.to_string())?;
    let generation = store::generation(&tx).map_err(|e| e.to_string())?;
    let aliases = store::aliases(&tx).map_err(|e| e.to_string())?;
    let estore = enrichment::load_from(&enrichment::store_path())?;
    Ok(Snapshot {
        smoke: false,
        generation,
        items: items
            .iter()
            .map(|it| enrichment::merge(it, estore.get(estore.annotation_key(&it.id, &aliases))))
            .collect(),
    })
}

#[tauri::command]
pub(crate) fn save_enrichment(
    app: tauri::AppHandle,
    id: String,
    base: Enrichment,
    enrichment: Enrichment,
) -> Result<(), String> {
    let db = store::open(&db_path(&app)).map_err(|e| e.to_string())?;
    let tx = db.unchecked_transaction().map_err(|e| e.to_string())?;
    store::get(&tx, &id)
        .map_err(|e| e.to_string())?
        .ok_or("Inventory changed. Refresh first.")?;
    let aliases = store::aliases(&tx).map_err(|e| e.to_string())?;
    enrichment::patch_with_aliases(&enrichment::store_path(), id, base, enrichment, &aliases)
}
