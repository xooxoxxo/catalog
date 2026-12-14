//! OS integration commands: URLs, man pages, Finder, clipboard, export.

use crate::{export, sys};

#[tauri::command]
pub(crate) fn open_url(url: String) -> Result<(), String> {
    let dest = reqwest::Url::parse(&url).map_err(|_| "Invalid web address")?;
    if !matches!(dest.scheme(), "https" | "http") || dest.host().is_none() {
        return Err("Only web links can be opened".into());
    }
    sys::open_url(dest.as_str())
}

#[tauri::command]
pub(crate) fn has_man(name: String) -> bool {
    sys::has_man(&name)
}

#[tauri::command]
pub(crate) fn get_man(name: String) -> Result<String, String> {
    sys::get_man(&name)
}

#[tauri::command]
pub(crate) fn reveal_in_finder(path: String) -> Result<(), String> {
    sys::reveal_in_finder(&path)
}

#[tauri::command]
pub(crate) fn copy_text(text: String) -> Result<(), String> {
    sys::copy_text(&text)
}

#[tauri::command]
pub(crate) fn preview_export(parent: String, folder: String) -> Result<String, String> {
    export::destination(std::path::Path::new(&parent), &folder)
        .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
pub(crate) fn save_export(
    parent: String,
    folder: String,
    files: Vec<export::ExportFile>,
) -> Result<String, String> {
    export::save(std::path::Path::new(&parent), &folder, &files)
}

#[tauri::command]
pub(crate) fn open_application(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let db = crate::store::open(&super::db_path(&app)).map_err(|e| e.to_string())?;
    let item = crate::store::get(&db, &id)
        .map_err(|e| e.to_string())?
        .ok_or("Unknown item")?;
    let path = item
        .exec_path
        .filter(|p| item.source == "app" && p.starts_with('/') && p.ends_with(".app"))
        .ok_or("Not a local application")?;
    sys::open_url(&path)
}
