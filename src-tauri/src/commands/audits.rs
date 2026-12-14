//! Audit commands: updates, disk usage, doctor, dependency checks.

use super::{db_path, Progress};
use crate::{deps, disk, doctor, updates};
use tauri::Emitter;

#[tauri::command]
pub(crate) async fn check_updates(
    app: tauri::AppHandle,
    job_id: String,
) -> Result<crate::report::Report<updates::Update>, String> {
    use tauri::async_runtime::spawn_blocking;
    let path = db_path(&app);
    let work = crate::jobs::Job::new(job_id)?;
    let (generation, items) = crate::report::snapshot(&path)?;
    let mut jobs = Vec::new();
    let mut skipped = 0;
    for manager in ["brew", "npm", "mas"] {
        if items
            .iter()
            .any(|it| it.provider() == manager || (manager == "brew" && it.provider() == "cask"))
        {
            if generation.stale.iter().any(|s| s == manager) {
                skipped += 1;
                continue;
            }
            let flag = work.flag.clone();
            jobs.push((
                manager,
                spawn_blocking(move || updates::check(manager, &flag)),
            ));
        }
    }
    let mut report = crate::report::Report::new(jobs.len() + skipped);
    report.skipped = skipped;
    for (manager, job) in jobs {
        match job
            .await
            .map_err(|_| String::from("interrupted"))
            .and_then(|v| v)
        {
            Ok(mut rows) => {
                report.checked += 1;
                let before = rows.len();
                rows.retain(|row| {
                    items.iter().any(|it| {
                        it.id == row.id
                            && (it.provider() == manager
                                || (manager == "brew" && it.provider() == "cask"))
                    })
                });
                if before != rows.len() {
                    report.errors.push(format!(
                        "{manager} returned unknown items. Refresh inventory."
                    ));
                }
                report.rows.extend(rows)
            }
            Err(e) => report.errors.push(format!("{manager} • {e}")),
        }
    }
    work.check()?;
    Ok(report.at_revision(&generation))
}

#[tauri::command]
pub(crate) async fn analyze_disk(
    app: tauri::AppHandle,
    job_id: String,
) -> Result<crate::report::Report<disk::DiskInfo>, String> {
    let path = db_path(&app);
    let work = crate::jobs::Job::new(job_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (generation, items) = crate::report::snapshot(&path)?;
        let mut report = crate::report::Report::new(items.len());
        report.rows = work.run(|flag| {
            Ok(disk::analyze(&items, flag, |done, total| {
                let _ = app.emit(
                    "disk-progress",
                    Progress {
                        job_id: &work.id,
                        done,
                        total,
                    },
                );
            }))
        })?;
        report.checked = report
            .rows
            .iter()
            .filter(|row| row.size_bytes.is_some())
            .count();
        report.skipped = items.len() - report.checked;
        Ok(report.at_revision(&generation))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn run_doctor() -> doctor::DoctorReport {
    doctor::run_doctor()
}

#[tauri::command]
pub(crate) fn check_deps() -> Vec<deps::Dep> {
    deps::check_deps()
}
