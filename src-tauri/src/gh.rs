use crate::services;
use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub interval: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub enum PollResult {
    Pending,
    SlowDown,
    Connected(String),
    Denied,
    Expired,
    Error(String),
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct GithubUser {
    pub login: String,
    pub avatar_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GithubStatus {
    pub connected: bool,
    pub login: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Repo {
    pub avatar_url: Option<String>,
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub stars: u64,
    pub html_url: String,
}

fn default_interval() -> u64 {
    5
}

#[derive(serde::Deserialize)]
struct DeviceCodeResp {
    device_code: String,
    user_code: String,
    verification_uri: String,
    #[serde(default = "default_interval")]
    interval: u64,
}
pub fn parse_device_code(json: &str) -> Option<DeviceCode> {
    let r: DeviceCodeResp = serde_json::from_str(json).ok()?;
    Some(DeviceCode {
        device_code: r.device_code,
        user_code: r.user_code,
        verification_uri: r.verification_uri,
        interval: r.interval,
    })
}

#[derive(serde::Deserialize)]
struct PollResp {
    #[serde(default)]
    access_token: Option<String>,
    #[serde(default)]
    error: Option<String>,
}
pub fn parse_poll(json: &str) -> PollResult {
    let r: PollResp = match serde_json::from_str(json) {
        Ok(r) => r,
        Err(_) => return PollResult::Error("bad response".into()),
    };
    if let Some(t) = r.access_token {
        if !t.is_empty() {
            return PollResult::Connected(t);
        }
    }
    match r.error.as_deref() {
        Some("authorization_pending") => PollResult::Pending,
        Some("slow_down") => PollResult::SlowDown,
        Some("expired_token") => PollResult::Expired,
        Some("access_denied") => PollResult::Denied,
        Some(e) => PollResult::Error(e.to_string()),
        None => PollResult::Error("no token or error".into()),
    }
}

#[derive(serde::Deserialize)]
struct UserResp {
    #[serde(default)]
    login: String,
    #[serde(default)]
    avatar_url: String,
}
pub fn parse_user(json: &str) -> Option<GithubUser> {
    let r: UserResp = serde_json::from_str(json).ok()?;
    if r.login.is_empty() {
        return None;
    }
    Some(GithubUser {
        login: r.login,
        avatar_url: r.avatar_url,
    })
}

const KC_SERVICE: &str = "catalog-github";

/// Public OAuth-app Client ID for "catalog". Device flow has no client secret,
/// so shipping this is safe (same as the `gh` CLI). Used unless the user sets
/// their own app id in settings.
pub const DEFAULT_CLIENT_ID: &str = "Ov23ctCaswVwgq1X426N";

/// Fall back to the built-in app id when the user hasn't supplied their own.
pub fn resolve_client_id(c: &str) -> &str {
    if c.trim().is_empty() {
        DEFAULT_CLIENT_ID
    } else {
        c
    }
}

fn kc_get() -> Result<Option<String>, String> {
    services::get(KC_SERVICE)
}
pub fn disconnect() -> Result<(), String> {
    services::set(KC_SERVICE, "")
}

fn get_auth(url: &str, token: &str) -> Result<String, String> {
    services::text(
        services::client()?
            .get(url)
            .bearer_auth(token)
            .header("Accept", "application/json"),
    )
}
pub fn device_start(client_id: &str, write_stars: bool) -> Result<DeviceCode, String> {
    let scope = if write_stars {
        "read:user public_repo"
    } else {
        "read:user"
    };
    let resp = services::text(
        services::client()?
            .post("https://github.com/login/device/code")
            .header("Accept", "application/json")
            .form(&[
                ("client_id", resolve_client_id(client_id)),
                ("scope", scope),
            ]),
    )?;
    parse_device_code(&resp).ok_or_else(|| "Invalid GitHub device response".into())
}

pub fn device_poll(client_id: &str, device_code: &str) -> Result<&'static str, String> {
    let client_id = resolve_client_id(client_id);
    let resp = services::text(
        services::client()?
            .post("https://github.com/login/oauth/access_token")
            .header("Accept", "application/json")
            .form(&[
                ("client_id", client_id),
                ("device_code", device_code),
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ]),
    )?;
    Ok(match parse_poll(&resp) {
        PollResult::Connected(t) => {
            services::set(KC_SERVICE, &t)?;
            "connected"
        }
        PollResult::Pending => "pending",
        PollResult::SlowDown => "slow_down",
        PollResult::Denied => "denied",
        PollResult::Expired => "expired",
        PollResult::Error(_) => "error",
    })
}

pub fn status() -> Result<GithubStatus, String> {
    let disconnected = GithubStatus {
        connected: false,
        login: None,
        avatar_url: None,
    };
    let Some(token) = kc_get()? else {
        return Ok(disconnected);
    };
    let u = parse_user(&get_auth("https://api.github.com/user", &token)?)
        .ok_or("Invalid GitHub profile")?;
    Ok(GithubStatus {
        connected: true,
        login: Some(u.login),
        avatar_url: Some(u.avatar_url),
    })
}

#[derive(serde::Deserialize)]
struct StarOwner {
    login: String,
    avatar_url: Option<String>,
}
#[derive(serde::Deserialize)]
struct StarRepo {
    full_name: String,
    name: String,
    owner: StarOwner,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    stargazers_count: u64,
    html_url: String,
}
pub fn parse_stars(json: &str) -> Result<Vec<Repo>, String> {
    let raw: Vec<StarRepo> = serde_json::from_str(json).map_err(|_| "Invalid GitHub response")?;
    Ok(raw
        .into_iter()
        .map(|r| Repo {
            full_name: r.full_name,
            name: r.name,
            owner: r.owner.login,
            avatar_url: r
                .owner
                .avatar_url
                .filter(|url| url.starts_with("https://avatars.githubusercontent.com/")),
            description: r.description,
            language: r.language,
            stars: r.stargazers_count,
            html_url: r.html_url,
        })
        .collect())
}
fn write_auth(method: &str, url: &str, token: &str) -> Result<(), String> {
    let method = match method {
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err("Unsupported action".into()),
    };
    services::text(
        services::client()?
            .request(method, url)
            .bearer_auth(token)
            .header("Content-Length", "0"),
    )
    .map(|_| ())
}
pub fn list_stars() -> Result<Vec<Repo>, String> {
    let token = kc_get()?.ok_or("not connected")?;
    let mut all = Vec::new();
    for page in 1..=20 {
        let url = format!("https://api.github.com/user/starred?per_page=100&page={page}");
        let body = get_auth(&url, &token)?;
        let repos = parse_stars(&body)?;
        let last = repos.len() < 100;
        all.extend(repos);
        if last {
            return Ok(all);
        }
    }
    let more = parse_stars(&get_auth(
        "https://api.github.com/user/starred?per_page=100&page=21",
        &token,
    )?)?;
    if !more.is_empty() {
        return Err("More than 2,000 stars. View the complete list on GitHub.".into());
    }
    Ok(all)
}

pub fn readme(owner: &str, repo: &str) -> Result<String, String> {
    let token = kc_get()?.ok_or("not connected")?;
    services::text(
        services::client()?
            .get(format!(
                "https://api.github.com/repos/{owner}/{repo}/readme"
            ))
            .bearer_auth(token)
            .header("Accept", "application/vnd.github.raw"),
    )
}

pub fn star(owner: &str, repo: &str) -> Result<(), String> {
    let token = kc_get()?.ok_or("not connected")?;
    write_auth(
        "PUT",
        &format!("https://api.github.com/user/starred/{owner}/{repo}"),
        &token,
    )
}
pub fn unstar(owner: &str, repo: &str) -> Result<(), String> {
    let token = kc_get()?.ok_or("not connected")?;
    write_auth(
        "DELETE",
        &format!("https://api.github.com/user/starred/{owner}/{repo}"),
        &token,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_code_parses() {
        let dc = parse_device_code(r#"{"device_code":"DC","user_code":"WXYZ-1234","verification_uri":"https://github.com/login/device","expires_in":900,"interval":5}"#).unwrap();
        assert_eq!(dc.device_code, "DC");
        assert_eq!(dc.user_code, "WXYZ-1234");
        assert_eq!(dc.verification_uri, "https://github.com/login/device");
        assert_eq!(dc.interval, 5);
    }
    #[test]
    fn device_code_missing_field_is_none() {
        assert!(parse_device_code(r#"{"user_code":"X"}"#).is_none());
    }
    #[test]
    fn resolve_client_id_falls_back_to_default() {
        assert_eq!(resolve_client_id(""), DEFAULT_CLIENT_ID);
        assert_eq!(resolve_client_id("   "), DEFAULT_CLIENT_ID);
        assert_eq!(resolve_client_id("Iv1.custom"), "Iv1.custom");
    }
    #[test]
    fn poll_states() {
        assert_eq!(
            parse_poll(r#"{"access_token":"gho_abc","token_type":"bearer","scope":"read:user"}"#),
            PollResult::Connected("gho_abc".into())
        );
        assert_eq!(
            parse_poll(r#"{"error":"authorization_pending"}"#),
            PollResult::Pending
        );
        assert_eq!(
            parse_poll(r#"{"error":"slow_down","interval":10}"#),
            PollResult::SlowDown
        );
        assert_eq!(
            parse_poll(r#"{"error":"expired_token"}"#),
            PollResult::Expired
        );
        assert_eq!(
            parse_poll(r#"{"error":"access_denied"}"#),
            PollResult::Denied
        );
        assert!(matches!(
            parse_poll(r#"{"error":"unsupported_grant_type"}"#),
            PollResult::Error(_)
        ));
        assert!(matches!(parse_poll("garbage"), PollResult::Error(_)));
    }
    #[test]
    fn user_parses_and_requires_login() {
        let u = parse_user(r#"{"login":"oytun","avatar_url":"https://x/a.png","id":1}"#).unwrap();
        assert_eq!(u.login, "oytun");
        assert_eq!(u.avatar_url, "https://x/a.png");
        assert!(parse_user(r#"{"id":1}"#).is_none());
    }
    #[test]
    fn stars_parse() {
        let json = r#"[
          {"full_name":"BurntSushi/ripgrep","name":"ripgrep","owner":{"login":"BurntSushi","avatar_url":"https://avatars.githubusercontent.com/u/123"},"description":"recursively search","language":"Rust","stargazers_count":45000,"html_url":"https://github.com/BurntSushi/ripgrep"},
          {"full_name":"x/y","name":"y","owner":{"login":"x"},"stargazers_count":3,"html_url":"https://github.com/x/y"}
        ]"#;
        let v = parse_stars(json).unwrap();
        assert_eq!(v.len(), 2);
        assert_eq!(v[0].owner, "BurntSushi");
        assert_eq!(v[0].name, "ripgrep");
        assert_eq!(
            v[0].avatar_url.as_deref(),
            Some("https://avatars.githubusercontent.com/u/123")
        );
        assert_eq!(v[1].avatar_url, None);
        assert_eq!(v[0].language.as_deref(), Some("Rust"));
        assert_eq!(v[0].stars, 45000);
        assert_eq!(v[1].description, None);
        assert_eq!(v[1].language, None);
        assert!(parse_stars("garbage").is_err());
    }
}
