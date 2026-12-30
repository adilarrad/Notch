//! Account metadata only. The OS-local app directory is deliberately independent of portable::data_dir().
//! OAuth credentials stay in secrets.rs. A missing file is migratable; a corrupt file is never reset silently.
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, io::{ErrorKind, Read}, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 256 * 1024;
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Account {
    id: String, provider: String, subject: String, name: String, email: String,
    color: String, category: String, notifications: bool,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Defaults {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    google: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    notion: Option<String>,
}
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Directory {
    version: u8, accounts: Vec<Account>, defaults: Defaults,
}
impl Directory {
    fn empty() -> Self { Self { version: 1, accounts: Vec::new(), defaults: Defaults::default() } }
    fn validate(&self) -> Result<(), String> {
        let mut ids = HashSet::new(); let mut identities = HashSet::new();
        if self.version != 1 || self.accounts.len() > 50 { return Err("account-directory-invalid".into()); }
        for a in &self.accounts {
            if a.id.len() != 32 || !a.id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
                || !matches!(a.provider.as_str(), "google" | "notion")
                || a.subject.is_empty() || a.subject.trim() != a.subject || a.subject.encode_utf16().count() > 256
                || a.name.encode_utf16().count() > 120 || a.email.encode_utf16().count() > 254
                || a.color.len() != 7 || !a.color.starts_with('#') || !a.color.as_bytes()[1..].iter().all(|b| b.is_ascii_hexdigit())
                || !matches!(a.category.as_str(), "personal" | "professional" | "other")
                || !ids.insert(&a.id) || !identities.insert((&a.provider, &a.subject)) {
                return Err("account-directory-invalid".into());
            }
        }
        for (provider, id) in [("google", &self.defaults.google), ("notion", &self.defaults.notion)] {
            if let Some(id) = id {
                if !self.accounts.iter().any(|a| a.provider == provider && &a.id == id) { return Err("account-directory-invalid".into()); }
            } else if self.accounts.iter().any(|a| a.provider == provider) { return Err("account-directory-invalid".into()); }
        }
        Ok(())
    }
}
fn path(app: &AppHandle) -> Result<PathBuf, String> {
    // Tauri resolves this using Notch's application identifier, not the portable WebView profile.
    Ok(app.path().app_local_data_dir().map_err(|_| "account-directory-path")?.join("shared-accounts-v1.json"))
}
fn read(path: &Path) -> Result<Option<Directory>, String> {
    let file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("account-directory-read".into()),
    };
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes).map_err(|_| "account-directory-read")?;
    if bytes.len() as u64 > MAX_BYTES { return Err("account-directory-invalid".into()); }
    let directory: Directory = serde_json::from_slice(&bytes).map_err(|_| "account-directory-invalid")?;
    directory.validate()?;
    Ok(Some(directory))
}
fn write(path: &Path, directory: &Directory) -> Result<(), String> {
    directory.validate()?;
    let bytes = serde_json::to_vec(directory).map_err(|_| "account-directory-invalid")?;
    if bytes.len() as u64 > MAX_BYTES { return Err("account-directory-invalid".into()); }
    std::fs::create_dir_all(path.parent().ok_or("account-directory-path")?).map_err(|_| "account-directory-write")?;
    crate::write_atomic(path, &bytes).map_err(|_| "account-directory-write".into())
}
fn load_at(path: &Path, legacy: Option<Directory>) -> Result<Directory, String> {
    if let Some(saved) = read(path)? { return Ok(saved); }
    if let Some(legacy) = legacy {
        legacy.validate()?;
        // Do not create an empty file at launch: an older, populated profile can still migrate first.
        if !legacy.accounts.is_empty() { write(path, &legacy)?; return Ok(legacy); }
    }
    Ok(Directory::empty())
}
fn save_at(path: &Path, expected: Directory, next: Directory) -> Result<bool, String> {
    expected.validate()?; next.validate()?;
    let current = read(path)?.unwrap_or_else(Directory::empty);
    if current != expected { return Ok(false); }
    // Even an intentionally emptied directory must remain authoritative (no legacy resurrection).
    if current != next || !path.exists() { write(path, &next)?; }
    Ok(true)
}
#[tauri::command]
pub fn account_directory_load(app: AppHandle, legacy: Option<Directory>) -> Result<Directory, String> {
    let _lock = LOCK.lock().map_err(|_| "account-directory-lock")?;
    load_at(&path(&app)?, legacy)
}
#[tauri::command]
pub fn account_directory_save(app: AppHandle, expected: Directory, next: Directory) -> Result<bool, String> {
    let _lock = LOCK.lock().map_err(|_| "account-directory-lock")?;
    save_at(&path(&app)?, expected, next)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    struct TestDir(PathBuf);
    impl TestDir {
        fn new() -> Self { Self(std::env::temp_dir().join(format!("notch-account-test-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)))) }
        fn file(&self) -> PathBuf { self.0.join("accounts.json") }
    }
    impl Drop for TestDir { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
    fn example() -> Directory {
        let id = "0123456789abcdef0123456789abcdef".to_owned();
        Directory { version: 1, accounts: vec![Account { id: id.clone(), provider: "google".into(), subject: "subject".into(), name: "Name".into(), email: "name@example.com".into(), color: "#419cff".into(), category: "personal".into(), notifications: true }], defaults: Defaults { google: Some(id), notion: None } }
    }
    #[test] fn migration_and_empty_directory_do_not_resurrect_accounts() {
        let temp = TestDir::new(); let path = temp.file(); let empty = Directory::empty(); let example = example();
        assert_eq!(load_at(&path, Some(empty.clone())).unwrap(), empty);
        assert!(!path.exists());
        assert_eq!(load_at(&path, Some(example.clone())).unwrap(), example);
        assert_eq!(load_at(&path, None).unwrap(), example);
        assert!(save_at(&path, example.clone(), empty.clone()).unwrap());
        assert_eq!(load_at(&path, Some(example)).unwrap(), empty);
    }
    #[test] fn stale_writer_and_corrupt_file_fail_closed() {
        let temp = TestDir::new(); let path = temp.file(); let example = example(); let empty = Directory::empty();
        assert!(save_at(&path, empty.clone(), example.clone()).unwrap());
        assert!(!save_at(&path, empty.clone(), empty.clone()).unwrap());
        std::fs::write(&path, b"corrupt").unwrap();
        assert!(load_at(&path, Some(example)).is_err());
        assert!(save_at(&path, empty.clone(), empty).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"corrupt");
    }
    #[test] fn rejects_unknown_fields_and_bad_defaults() {
        let mut json = serde_json::to_value(example()).unwrap();
        json["accounts"][0]["refreshToken"] = serde_json::json!("not allowed");
        assert!(serde_json::from_value::<Directory>(json).is_err());
        let mut bad = example(); bad.defaults.google = None; assert!(bad.validate().is_err());
    }
}
