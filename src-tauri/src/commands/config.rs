use crate::{
    config::{self, Config},
    services,
};
#[tauri::command]
pub(crate) fn get_config() -> Result<Config, String> {
    if crate::smoke_mode() {
        return Ok(config::defaults());
    }
    config::edit(|_| Ok(()))
}
#[tauri::command]
pub(crate) fn set_nvd_key(key: String) -> Result<(), String> {
    config::edit(|cfg| {
        services::set("catalog-nvd", key.trim())?;
        cfg.nvd_key_set = !key.trim().is_empty();
        Ok(())
    })
    .map(|_| ())
}
#[tauri::command]
pub(crate) fn save_config(base: Config, config: Config) -> Result<(), String> {
    config::edit(|current| apply_settings(current, base, config)).map(|_| ())
}
fn apply_settings(current: &mut Config, base: Config, config: Config) -> Result<(), String> {
    if base.github_client_id != config.github_client_id {
        if current.github_client_id != base.github_client_id {
            return Err("Client ID changed. Reopen settings.".into());
        }
        current.github_client_id = config.github_client_id;
    }
    if base.active != config.active || base.providers != config.providers {
        if current.providers != base.providers || current.active != base.active {
            return Err("Providers changed. Reopen settings.".into());
        }
        current.active = config.active;
        current.providers = config.providers;
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn settings_preserve_unrelated_changes_and_reject_a_stale_provider() {
        let base = config::defaults();
        let mut edited = base.clone();
        edited.active = "custom".into();
        let mut current = base.clone();
        current.active_theme = "noir".into();
        apply_settings(&mut current, base.clone(), edited.clone()).unwrap();
        assert_eq!(current.active_theme, "noir");
        edited.active = "other".into();
        assert!(apply_settings(&mut current, base, edited).is_err());
        assert_eq!(current.active, "custom");
    }
}
