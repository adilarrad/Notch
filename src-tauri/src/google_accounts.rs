//! Desktop Google OAuth: identity and separately authorized read-only calendar. Native code owns configuration, PKCE and tokens.
use aes_gcm::{aead::{OsRng, KeyInit}, Aes256Gcm};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{io::Read, sync::atomic::{AtomicBool, Ordering}, time::Duration};
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, net::TcpListener};

const AUTH: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const PROFILE: &str = "https://openidconnect.googleapis.com/v1/userinfo";
static BUSY: AtomicBool = AtomicBool::new(false);
pub(crate) struct Guard;
impl Guard {
    pub(crate) fn enter() -> Result<Self, String> {
        BUSY.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).map(|_| Self).map_err(|_| "google-busy".into())
    }
}
impl Drop for Guard { fn drop(&mut self) { BUSY.store(false, Ordering::Release); } }
#[derive(Deserialize, Serialize)]
struct Config { client_id: String, client_secret: String }
#[derive(Deserialize)]
struct Download { installed: Config }
fn config(raw: &str) -> Result<Config, String> {
    let c = serde_json::from_str::<Download>(raw).map_err(|_| "google-invalid-config")?.installed;
    if !c.client_id.ends_with(".apps.googleusercontent.com") || c.client_id.len() > 256 || !c.client_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.') || c.client_secret.is_empty() || c.client_secret.len() > 256 || !c.client_secret.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return Err("google-invalid-config".into()); }
    Ok(c)
}
fn load_config() -> Result<Config, String> {
    let raw = crate::secrets::google_read("config").ok_or("google-not-configured")?;
    serde_json::from_str(&raw).map_err(|_| "google-invalid-config".into())
}
#[tauri::command]
pub fn google_configured() -> bool { load_config().is_ok() }
#[tauri::command]
pub async fn google_import(window: tauri::WebviewWindow) -> Result<bool, String> {
    let _guard = Guard::enter()?;
    let Some(path) = crate::picker::pick(crate::picker::Pick::File { name: "Google desktop OAuth JSON", exts: &["json"], dir: None }, &window).await else { return Ok(false) };
    let raw = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let mut raw = String::new();
        std::fs::File::open(path).map_err(|_| "google-config-read")?.take(65537).read_to_string(&mut raw).map_err(|_| "google-config-read")?;
        if raw.len() > 65536 { return Err("google-invalid-config".into()); }
        Ok(raw)
    }).await.map_err(|_| "google-config-read")??;
    let c = config(&raw)?;
    // Do not invalidate existing refresh tokens by silently changing the OAuth client.
    if let Ok(previous) = load_config() { if previous.client_id != c.client_id { return Err("google-client-change-not-supported".into()); } }
    crate::secrets::google_write("config", &serde_json::to_string(&c).map_err(|_| "google-invalid-config")?)?;
    Ok(true)
}
fn random() -> String { URL_SAFE_NO_PAD.encode(Aes256Gcm::generate_key(&mut OsRng)) }
fn challenge(verifier: &str) -> String { URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())) }
fn account_id(subject: &str) -> String { Sha256::digest(format!("google:{subject}").as_bytes())[..16].iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join("") }
fn callback(line: &str, expected: &str) -> Result<Option<String>, String> {
    let mut parts = line.split_whitespace();
    if parts.next() != Some("GET") { return Ok(None); }
    let Some(target) = parts.next() else { return Ok(None) };
    if !target.starts_with("/oauth/callback?") { return Ok(None); }
    let url = Url::parse(&format!("http://127.0.0.1{target}")).map_err(|_| "google-invalid-callback")?;
    let pairs: Vec<_> = url.query_pairs().collect();
    let get = |key: &str| -> Option<String> { let mut found = pairs.iter().filter(|(k, _)| k == key); let value = found.next()?.1.to_string(); if found.next().is_some() { None } else { Some(value) } };
    if get("state").as_deref() != Some(expected) { return Ok(None); }
    if pairs.iter().any(|(k, _)| k == "error") { return Err("google-consent-denied".into()); }
    get("code").filter(|v| !v.is_empty() && v.len() <= 4096).map(Some).ok_or_else(|| "google-invalid-callback".into())
}
async fn receive(listener: TcpListener, state: &str) -> Result<String, String> {
    tokio::time::timeout(Duration::from_secs(180), async {
        loop {
            let (mut stream, _) = listener.accept().await.map_err(|_| "google-callback-failed")?;
            let request = tokio::time::timeout(Duration::from_secs(3), async {
                let mut bytes = Vec::new(); let mut chunk = [0u8; 1024];
                while bytes.len() < 8192 {
                    let n = stream.read(&mut chunk).await.ok()?;
                    if n == 0 { return None; }
                    bytes.extend_from_slice(&chunk[..n]);
                    if bytes.windows(4).any(|w| w == b"\r\n\r\n") { return String::from_utf8(bytes).ok(); }
                }
                None
            }).await.ok().flatten();
            let Some(request) = request else { continue };
            let result = callback(request.lines().next().unwrap_or(""), state);
            let valid = !matches!(&result, Ok(None));
            let body = if valid { "Return to Notch to see the sign-in result. You may close this page." } else { "Invalid sign-in callback." };
            let response = format!("HTTP/1.1 {}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}", if valid { "200 OK" } else { "400 Bad Request" }, body.len(), body);
            let _ = tokio::time::timeout(Duration::from_secs(2), stream.write_all(response.as_bytes())).await;
            if let Some(code) = result? { return Ok(code); }
        }
    }).await.map_err(|_| "google-timeout".to_string())?
}
#[derive(Deserialize)]
struct TokenResponse { access_token: String, refresh_token: Option<String>, expires_in: u64, token_type: String, #[serde(default)] scope: String }
#[derive(Deserialize)]
struct Profile { sub: String, email: String, email_verified: bool, #[serde(default)] name: String }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Connected { id: String, subject: String, name: String, email: String, expires_in: u64 }
#[tauri::command]
pub async fn google_connect(expected_id: Option<String>) -> Result<Connected, String> {
    connect(expected_id, 0).await
}
const CALENDAR_SCOPE: &str = "https://www.googleapis.com/auth/calendar.readonly";
fn calendar_scope(scope: &str) -> bool { scope.split_whitespace().any(|s| s == CALENDAR_SCOPE) }
fn calendar_key(id: &str) -> Result<String, String> { refresh_key(id)?; Ok(format!("calendar.{id}")) }
#[tauri::command]
pub async fn google_calendar_authorize(id: String) -> Result<Connected, String> {
    connect(Some(id), 1).await
}
const WRITE_SCOPE: &str = "https://www.googleapis.com/auth/calendar.events";
fn write_scope(scope: &str) -> bool { scope.split_whitespace().any(|s| s == WRITE_SCOPE) }
fn write_key(id: &str) -> Result<String, String> { refresh_key(id)?; Ok(format!("calendar-write.{id}")) }
#[tauri::command]
pub async fn google_calendar_write_authorize(id: String) -> Result<Connected, String> { connect(Some(id), 2).await }
#[tauri::command]
pub fn google_calendar_write_configured(id: String) -> bool { write_key(&id).ok().and_then(|key| crate::secrets::google_read(&key)).is_some() }
async fn connect(expected_id: Option<String>, mode: u8) -> Result<Connected, String> {
    if let Some(id) = &expected_id { refresh_key(id)?; }
    let _guard = Guard::enter()?;
    let c = load_config()?;
    let listener = TcpListener::bind("127.0.0.1:0").await.map_err(|_| "google-callback-failed")?;
    let redirect = format!("http://127.0.0.1:{}/oauth/callback", listener.local_addr().map_err(|_| "google-callback-failed")?.port());
    let state = random(); let verifier = random(); let proof = challenge(&verifier);
    let mut url = Url::parse(AUTH).map_err(|_| "google-auth-failed")?;
    url.query_pairs_mut().extend_pairs([("client_id", c.client_id.as_str()), ("redirect_uri", redirect.as_str()), ("response_type", "code"), ("scope", match mode { 2 => "openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events", 1 => "openid email profile https://www.googleapis.com/auth/calendar.readonly", _ => "openid email profile" }), ("state", state.as_str()), ("code_challenge", proof.as_str()), ("code_challenge_method", "S256"), ("access_type", "offline"), ("prompt", "consent select_account")]);
    let browser_url = url.to_string();
    tauri::async_runtime::spawn_blocking(move || crate::open_url(&browser_url)).await.map_err(|_| "google-browser-failed")?.map_err(|_| "google-browser-failed")?;
    let code = receive(listener, &state).await?;
    let client = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(25)).build().map_err(|_| "google-network")?;
    let mut form = Url::parse(TOKEN).map_err(|_| "google-auth-failed")?;
    form.query_pairs_mut().extend_pairs([("client_id", c.client_id.as_str()), ("client_secret", c.client_secret.as_str()), ("code", code.as_str()), ("code_verifier", verifier.as_str()), ("redirect_uri", redirect.as_str()), ("grant_type", "authorization_code")]);
    let tokens: TokenResponse = client.post(TOKEN).header("Content-Type", "application/x-www-form-urlencoded").body(form.query().unwrap_or("").to_owned()).send().await.map_err(|_| "google-network")?.error_for_status().map_err(|_| "google-token-exchange")?.json().await.map_err(|_| "google-token-exchange")?;
    if !tokens.token_type.eq_ignore_ascii_case("bearer") || tokens.access_token.is_empty() || tokens.expires_in == 0 { return Err("google-token-exchange".into()); }
    let profile: Profile = client.get(PROFILE).bearer_auth(&tokens.access_token).send().await.map_err(|_| "google-network")?.error_for_status().map_err(|_| "google-profile")?.json().await.map_err(|_| "google-profile")?;
    if !profile.email_verified || profile.email.is_empty() || profile.email.len() > 254 || profile.sub.is_empty() || profile.sub.len() > 256 || profile.sub.trim() != profile.sub { return Err("google-profile".into()); }
    let id = account_id(&profile.sub);
    if expected_id.as_ref().is_some_and(|expected| expected != &id) { return Err("google-wrong-account".into()); }
    if mode != 0 && (!calendar_scope(&tokens.scope) || (mode == 2 && !write_scope(&tokens.scope))) { return Err("google-calendar-scope-denied".into()); }
    let key = match mode { 2 => write_key(&id)?, 1 => calendar_key(&id)?, _ => refresh_key(&id)? };
    let refresh = tokens.refresh_token.filter(|s| !s.is_empty()).or_else(|| if mode != 0 { None } else { crate::secrets::google_read(&key) }).ok_or("google-no-refresh-token")?;
    crate::secrets::google_write(&key, &refresh)?;
    // Access token discarded; future provider operations refresh and enforce scopes natively.
    Ok(Connected { id, subject: profile.sub, name: profile.name, email: profile.email, expires_in: tokens.expires_in.min(3600) })
}

fn refresh_key(id: &str) -> Result<String, String> {
    if id.len() != 32 || !id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err("google-invalid-account".into());
    }
    Ok(format!("refresh.{id}"))
}
fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(25)).build().map_err(|_| "google-network".into())
}
#[derive(Deserialize)]
struct OAuthError { error: String }

// Always validate the provider identity before reporting an active session.
// Access tokens never cross the native boundary or enter localStorage.
#[tauri::command]
pub async fn google_refresh(id: String) -> Result<Connected, String> {
    let _guard = Guard::enter()?;
    let key = refresh_key(&id)?;
    let refresh = crate::secrets::google_read(&key).ok_or("google-reauth-required")?;
    let c = load_config()?;
    let client = http_client()?;
    let mut form = Url::parse(TOKEN).map_err(|_| "google-auth-failed")?;
    form.query_pairs_mut().extend_pairs([
        ("client_id", c.client_id.as_str()), ("client_secret", c.client_secret.as_str()),
        ("refresh_token", refresh.as_str()), ("grant_type", "refresh_token"),
    ]);
    let response = client.post(TOKEN).header("Content-Type", "application/x-www-form-urlencoded")
        .body(form.query().unwrap_or("").to_owned()).send().await.map_err(|_| "google-network")?;
    if !response.status().is_success() {
        let invalid = response.json::<OAuthError>().await.ok().is_some_and(|e| e.error == "invalid_grant");
        return Err(if invalid { "google-reauth-required" } else { "google-token-exchange" }.into());
    }
    let tokens: TokenResponse = response.json().await.map_err(|_| "google-token-exchange")?;
    if !tokens.token_type.eq_ignore_ascii_case("bearer") || tokens.access_token.is_empty() || tokens.expires_in == 0 {
        return Err("google-token-exchange".into());
    }
    let profile: Profile = client.get(PROFILE).bearer_auth(&tokens.access_token).send().await
        .map_err(|_| "google-network")?.error_for_status().map_err(|_| "google-profile")?
        .json().await.map_err(|_| "google-profile")?;
    if !profile.email_verified || profile.email.is_empty() || profile.email.len() > 254 || profile.sub.is_empty()
        || profile.sub.len() > 256 || profile.sub.trim() != profile.sub || account_id(&profile.sub) != id {
        return Err("google-wrong-account".into());
    }
    if let Some(rotated) = tokens.refresh_token.filter(|s| !s.is_empty()) {
        crate::secrets::google_write(&key, &rotated)?;
    }
    Ok(Connected { id, subject: profile.sub, name: profile.name, email: profile.email, expires_in: tokens.expires_in.min(3600) })
}

// If remote revocation fails, keep the credential and metadata so the user can retry.
#[tauri::command]
pub async fn google_disconnect(id: String) -> Result<(), String> {
    let _guard = Guard::enter()?;
    let key = refresh_key(&id)?;
    let refresh = crate::secrets::google_read(&key).ok_or("google-no-stored-credential")?;
    let mut form = Url::parse("https://oauth2.googleapis.com/revoke").map_err(|_| "google-auth-failed")?;
    form.query_pairs_mut().append_pair("token", &refresh);
    let response = http_client()?.post("https://oauth2.googleapis.com/revoke")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form.query().unwrap_or("").to_owned()).send().await.map_err(|_| "google-network")?;
    if !response.status().is_success() {
        // Google's invalid_token response means the token is already invalid.
        let invalid = response.status().as_u16() == 400 && response.json::<OAuthError>().await.ok().is_some_and(|e| e.error == "invalid_token");
        if !invalid { return Err("google-revoke-failed".into()); }
    }
    let cal = calendar_key(&id)?;
    if crate::secrets::google_read(&cal).is_some() { crate::secrets::google_delete(&cal)?; }
    let write = write_key(&id)?;
    if crate::secrets::google_read(&write).is_some() { crate::secrets::google_delete(&write)?; }
    crate::secrets::google_delete(&key)
}

#[tauri::command]
pub fn google_calendar_configured(id: String) -> bool {
    calendar_key(&id).ok().and_then(|key| crate::secrets::google_read(&key)).is_some() || google_calendar_write_configured(id)
}
// Called only by native calendar fetch while holding Guard. No access token leaves Rust.
pub(crate) async fn calendar_access(id: &str) -> Result<(reqwest::Client, String), String> {
    calendar_access_for(id, false).await
}
pub(crate) async fn calendar_write_access(id: &str) -> Result<(reqwest::Client, String), String> {
    calendar_access_for(id, true).await
}
async fn calendar_access_for(id: &str, write: bool) -> Result<(reqwest::Client, String), String> {
    let key = if write || crate::secrets::google_read(&calendar_key(id)?).is_none() { write_key(id)? } else { calendar_key(id)? };
    let refresh = crate::secrets::google_read(&key).ok_or("google-calendar-not-authorized")?;
    let c = load_config()?;
    let client = http_client()?;
    let mut form = Url::parse(TOKEN).map_err(|_| "google-auth-failed")?;
    form.query_pairs_mut().extend_pairs([("client_id", c.client_id.as_str()), ("client_secret", c.client_secret.as_str()), ("refresh_token", refresh.as_str()), ("grant_type", "refresh_token")]);
    let response = client.post(TOKEN).header("Content-Type", "application/x-www-form-urlencoded")
        .body(form.query().unwrap_or("").to_owned()).send().await.map_err(|_| "google-network")?;
    if !response.status().is_success() {
        let invalid = response.json::<OAuthError>().await.ok().is_some_and(|e| e.error == "invalid_grant");
        return Err(if invalid { "google-reauth-required" } else { "google-token-exchange" }.into());
    }
    let tokens: TokenResponse = response.json().await.map_err(|_| "google-token-exchange")?;
    if !tokens.token_type.eq_ignore_ascii_case("bearer") || tokens.access_token.is_empty() || tokens.expires_in == 0 || (!tokens.scope.is_empty() && (!calendar_scope(&tokens.scope) || (write && !write_scope(&tokens.scope)))) { return Err("google-calendar-scope-denied".into()); }
    let profile: Profile = client.get(PROFILE).bearer_auth(&tokens.access_token).send().await.map_err(|_| "google-network")?.error_for_status().map_err(|_| "google-profile")?.json().await.map_err(|_| "google-profile")?;
    if !profile.email_verified || account_id(&profile.sub) != id { return Err("google-wrong-account".into()); }
    if let Some(rotated) = tokens.refresh_token.filter(|s| !s.is_empty()) { crate::secrets::google_write(&key, &rotated)?; }
    Ok((client, tokens.access_token))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn calendar_permission_is_explicit() { assert!(calendar_scope(CALENDAR_SCOPE)); assert!(!calendar_scope("openid email profile")); assert!(!calendar_scope("https://www.googleapis.com/auth/calendar.readonly.extra")); assert_ne!(calendar_key(&account_id("a")).unwrap(), refresh_key(&account_id("a")).unwrap()); }
    #[test] fn pkce_vector() { assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"); }
    #[test] fn callback_rejects_wrong_duplicate_state_and_wrong_path() {
        assert_eq!(callback("GET /oauth/callback?state=bad&code=x HTTP/1.1", "good").unwrap(), None);
        assert_eq!(callback("GET /oauth/callback?state=good&state=bad&code=x HTTP/1.1", "good").unwrap(), None);
        assert_eq!(callback("GET /other?state=good&code=x HTTP/1.1", "good").unwrap(), None);
        assert_eq!(callback("GET /oauth/callback?state=good&code=a%2Bb HTTP/1.1", "good").unwrap(), Some("a+b".into()));
        assert!(callback("GET /oauth/callback?state=good&error=access_denied HTTP/1.1", "good").is_err());
    }
    #[test] fn config_requires_installed_and_fixed_client_format() {
        assert!(config(r#"{"web":{"client_id":"x.apps.googleusercontent.com","client_secret":"x"}}"#).is_err());
        assert!(config(r#"{"installed":{"client_id":"x.apps.googleusercontent.com","client_secret":"x","token_uri":"https://example.invalid"}}"#).is_ok());
    }
    #[test] fn refresh_keys_are_account_bound() { assert!(refresh_key("../config").is_err()); assert!(refresh_key("ABC").is_err()); assert_ne!(refresh_key(&account_id("a")).unwrap(), refresh_key(&account_id("b")).unwrap()); }
    #[test] fn stable_ids_are_distinct() { assert_eq!(account_id("abc").len(), 32); assert_ne!(account_id("abc"), account_id("def")); }
}
