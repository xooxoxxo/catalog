//! Security audit commands: OSV scan and the Homebrew/NVD CVE pass.

use super::db_path;
use super::Progress;
use crate::jobs::Job;
use crate::{
    nvd,
    report::{self, Report},
    security, services,
};
use tauri::Emitter;

#[tauri::command]
pub(crate) async fn scan_security(
    app: tauri::AppHandle,
    job_id: String,
) -> Result<Report<security::SecurityFinding>, String> {
    let job = Job::new(job_id)?;
    let path = db_path(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let (generation, items) = report::snapshot(&path)?;
        let app2 = app.clone();
        let findings = job.run(|flag| {
            security::scan(&items, flag, |done, total| {
                let _ = app2.emit(
                    "security-progress",
                    Progress {
                        job_id: &job.id,
                        done,
                        total,
                    },
                );
            })
        });
        Ok(findings?.at_revision(&generation))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn scan_homebrew_cves(
    app: tauri::AppHandle,
    job_id: String,
) -> Result<Report<security::SecurityFinding>, String> {
    let key = services::get("catalog-nvd")?.unwrap_or_default();
    if key.trim().is_empty() {
        return Err("Add an NVD API key in Settings first.".into());
    }
    let job = Job::new(job_id)?;
    let path = db_path(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let (generation, items) = report::snapshot(&path)?;
        let app2 = app.clone();
        let findings = job.run(|flag| {
            nvd::scan(&items, &key, flag, |done, total| {
                let _ = app2.emit(
                    "nvd-progress",
                    Progress {
                        job_id: &job.id,
                        done,
                        total,
                    },
                );
            })
        });
        Ok(findings?.at_revision(&generation))
    })
    .await
    .map_err(|e| e.to_string())?
}
