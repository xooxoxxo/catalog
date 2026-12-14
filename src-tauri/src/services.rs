use security_framework::passwords;
use std::time::Duration;
pub fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("catalog")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|_| "Could not initialize transport".to_string())
}
pub fn text(req: reqwest::blocking::RequestBuilder) -> Result<String, String> {
    let resp = req
        .send()
        .map_err(|_| "Service unavailable. Check your connection and retry.")?;
    if !resp.status().is_success() {
        return Err(format!("Service returned HTTP {}", resp.status().as_u16()));
    }
    resp.text().map_err(|_| "Invalid response body".to_string())
}
pub fn get(service: &str) -> Result<Option<String>, String> {
    match passwords::get_generic_password(service, "token") {
        Ok(secret) => String::from_utf8(secret)
            .map(Some)
            .map_err(|_| "Invalid credential".into()),
        Err(e) if e.code() == -25300 => Ok(None),
        Err(_) => Err("Keychain unavailable. Unlock it and retry.".into()),
    }
}
pub fn set(service: &str, value: &str) -> Result<(), String> {
    if value.is_empty() {
        if let Err(e) = passwords::delete_generic_password(service, "token") {
            if e.code() != -25300 {
                return Err("Keychain removal failed".into());
            }
        }
    } else {
        passwords::set_generic_password(service, "token", value.as_bytes())
            .map_err(|_| "Keychain write failed")?;
    }
    if get(service)?.as_deref().unwrap_or_default() != value {
        return Err("Keychain verification failed".into());
    }
    Ok(())
}
