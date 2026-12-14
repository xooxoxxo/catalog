//! LLM enrichment commands: describe one/many tools, theme palette.

use super::db_path;
use crate::jobs::Job;
use crate::llm::{self, Suggestion};
use crate::store;
#[tauri::command]
pub(crate) async fn llm_describe(
    app: tauri::AppHandle,
    id: String,
    job_id: String,
) -> Result<Suggestion, String> {
    // async + spawn_blocking: the provider CLI can take many seconds — keep it off the webview thread.
    let job = Job::new(job_id)?;
    let path = db_path(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open(&path).map_err(|e| e.to_string())?;
        let item = store::get(&conn, &id)
            .map_err(|e| e.to_string())?
            .ok_or("item not found in cache")?;
        job.run(|flag| llm::describe(&item, flag))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn llm_describe_batch(
    app: tauri::AppHandle,
    ids: Vec<String>,
    job_id: String,
) -> Result<std::collections::BTreeMap<String, llm::Suggestion>, String> {
    let job = Job::new(job_id)?;
    let path = db_path(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open(&path).map_err(|e| e.to_string())?;
        let mut items = Vec::new();
        for id in &ids {
            if let Some(it) = store::get(&conn, id).map_err(|e| e.to_string())? {
                items.push(it);
            }
        }
        if items.is_empty() {
            return Ok(std::collections::BTreeMap::new());
        }
        job.run(|flag| llm::describe_batch(&items, flag))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn llm_theme(
    vibe: String,
    base: String,
) -> Result<std::collections::BTreeMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || llm::theme_palette(&vibe, &base))
        .await
        .map_err(|e| e.to_string())?
}
