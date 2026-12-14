//! Reserve an identifier before dispatching blocking work. Drop unregisters even on panic.
use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, LazyLock, Mutex,
};
type Flag = Arc<AtomicBool>;
static JOBS: LazyLock<Mutex<HashMap<String, Flag>>> = LazyLock::new(Default::default);
pub struct Job {
    pub id: String,
    pub flag: Flag,
}
impl Job {
    pub fn new(id: String) -> Result<Self, String> {
        let mut jobs = JOBS.lock().map_err(|_| "Job registry unavailable")?;
        if jobs.contains_key(&id) {
            return Err("Job already running".into());
        }
        let flag = Arc::new(AtomicBool::new(false));
        jobs.insert(id.clone(), flag.clone());
        Ok(Self { id, flag })
    }
    pub fn check(&self) -> Result<(), String> {
        if self.flag.load(Ordering::Acquire) {
            Err("Cancelled".into())
        } else {
            Ok(())
        }
    }
    pub fn run<T>(&self, work: impl FnOnce(&AtomicBool) -> Result<T, String>) -> Result<T, String> {
        self.check()?;
        let result = work(&self.flag);
        self.check()?;
        result
    }
}
impl Drop for Job {
    fn drop(&mut self) {
        if let Ok(mut jobs) = JOBS.lock() {
            jobs.remove(&self.id);
        }
    }
}
#[tauri::command]
pub(crate) fn cancel_job(job_id: String) -> Result<(), String> {
    if let Some(flag) = JOBS
        .lock()
        .map_err(|_| "Job registry unavailable")?
        .get(&job_id)
    {
        flag.store(true, Ordering::Release);
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cancelled_work_cannot_publish_or_affect_a_retry() {
        let id = "fixture".to_string();
        let job = Job::new(id.clone()).unwrap();
        assert!(Job::new(id.clone()).is_err());
        assert_eq!(
            job.run(|_| {
                cancel_job(id.clone())?;
                Ok(5)
            })
            .unwrap_err(),
            "Cancelled"
        );
        assert!(job
            .run(|_| -> Result<(), String> { panic!("should not start") })
            .is_err());
        drop(job);
        assert!(Job::new(id).unwrap().check().is_ok());
    }
}
