//! FF Logs access. The key is kept in the operating system's credential store
//! (Windows Credential Manager, macOS Keychain). Neither the secret nor the
//! access token is ever sent to the page. Based on the mit planner's version.

use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::State;

const SERVICE: &str = "com.ppdp.rotation-planner";
const ID: &str = "fflogs-client-id";
const SECRET: &str = "fflogs-client-secret";
const TOKEN_URL: &str = "https://www.fflogs.com/oauth/token";
const API_URL: &str = "https://www.fflogs.com/api/v2/client";
const MAX_QUERY: usize = 4_000;

#[derive(Default)]
pub struct TokenCache(Mutex<Option<(String, Instant)>>);

impl TokenCache {
    fn get(&self) -> Option<String> {
        let held = self.0.lock().unwrap_or_else(|e| e.into_inner());
        held.as_ref().filter(|(_, until)| Instant::now() < *until).map(|(t, _)| t.clone())
    }
    fn set(&self, token: Option<(String, Instant)>) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = token;
    }
}

fn entry(name: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())
}
fn read(name: &str) -> Result<Option<String>, String> {
    match entry(name)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
fn write(name: &str, value: &str) -> Result<(), String> {
    entry(name)?.set_password(value).map_err(|e| e.to_string())
}

/// Moves a key saved under an older app identifier to the current one, then deletes
/// the old copy. Does nothing if there's no old key. A newer key is never replaced.
pub fn move_key_from(old_service: &str) -> Result<(), String> {
    if old_service == SERVICE {
        return Ok(());
    }
    for name in [ID, SECRET] {
        let old = keyring::Entry::new(old_service, name).map_err(|e| e.to_string())?;
        let value = match old.get_password() {
            Ok(v) => v,
            Err(keyring::Error::NoEntry) => continue,
            Err(e) => return Err(e.to_string()),
        };
        if read(name)?.is_none() {
            write(name, &value)?;
            if read(name)?.as_deref() != Some(value.as_str()) {
                return Err("The FF Logs key couldn't be moved".into());
            }
        }
        old.delete_credential().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Redirects are refused, so the key can't be passed on to another address.
fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

/// What to tell the user when FF Logs says no.
fn refusal(status: u16) -> String {
    match status {
        400 | 401 | 403 => "FF Logs refused the key. Check the client ID and secret".into(),
        429 => "FF Logs' hourly limit is used up. Try again in an hour".into(),
        _ => format!("FF Logs answered with an error ({status})"),
    }
}

async fn new_token(http: &reqwest::Client, id: &str, secret: &str) -> Result<(String, Instant), String> {
    let reply = http
        .post(TOKEN_URL)
        .basic_auth(id, Some(secret))
        .form(&[("grant_type", "client_credentials")])
        .send()
        .await
        .map_err(|e| format!("Couldn't reach FF Logs: {}", e.without_url()))?;
    if !reply.status().is_success() {
        return Err(refusal(reply.status().as_u16()));
    }
    let body: Value = reply.json().await.map_err(|_| "FF Logs sent an unreadable reply")?;
    let token = body["access_token"].as_str().ok_or("FF Logs didn't return an access token")?;
    // Tokens can last months. A day is plenty here.
    let secs = body["expires_in"].as_u64().unwrap_or(3600).clamp(60, 86_400) - 30;
    Ok((token.into(), Instant::now() + Duration::from_secs(secs)))
}

/// Only says whether a key is saved. The key itself stays here.
#[tauri::command]
pub fn fflogs_has_key() -> Result<bool, String> {
    Ok(read(ID)?.is_some() && read(SECRET)?.is_some())
}

/// Tries the key first, so a wrong one is never saved.
#[tauri::command]
pub async fn fflogs_save_key(cache: State<'_, TokenCache>, id: String, secret: String) -> Result<(), String> {
    let (id, secret) = (id.trim(), secret.trim());
    if id.is_empty() || secret.is_empty() || id.len() > 200 || secret.len() > 200 {
        return Err("Enter both the client ID and the client secret".into());
    }
    let token = new_token(&http()?, id, secret).await?;
    write(ID, id)?;
    write(SECRET, secret)?;
    cache.set(Some(token));
    Ok(())
}

#[tauri::command]
pub fn fflogs_forget_key(cache: State<'_, TokenCache>) -> Result<(), String> {
    cache.set(None);
    for name in [ID, SECRET] {
        match entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(())
}

/// Only read queries, and not huge ones.
fn allowed(query: &str) -> bool {
    query.len() <= MAX_QUERY && query.trim_start().starts_with("query(")
}

/// Runs one read query. The address is fixed, so the page can't use this to
/// send data anywhere else.
#[tauri::command]
pub async fn fflogs_query(cache: State<'_, TokenCache>, query: String, variables: Value) -> Result<Value, String> {
    if !allowed(&query) {
        return Err("That request isn't allowed".into());
    }
    let http = http()?;
    let token = match cache.get() {
        Some(t) => t,
        None => {
            let (Some(id), Some(secret)) = (read(ID)?, read(SECRET)?) else {
                return Err("Add your FF Logs key first".into());
            };
            let fresh = new_token(&http, &id, &secret).await?;
            cache.set(Some(fresh.clone()));
            fresh.0
        }
    };
    let reply = http
        .post(API_URL)
        .bearer_auth(token)
        .json(&json!({ "query": query, "variables": variables }))
        .send()
        .await
        .map_err(|e| format!("Couldn't reach FF Logs: {}", e.without_url()))?;
    let status = reply.status();
    if status.as_u16() == 401 {
        cache.set(None);
    }
    if !status.is_success() {
        return Err(refusal(status.as_u16()));
    }
    reply.json().await.map_err(|_| "FF Logs sent an unreadable reply".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_read_queries() {
        assert!(allowed("query($code:String!){reportData{report(code:$code){title}}}"));
        for q in ["mutation{x}", "subscription{x}", "", "{reportData{x}}"] {
            assert!(!allowed(q), "{q}");
        }
        assert!(!allowed(&format!("query({}", "x".repeat(MAX_QUERY))));
    }

    #[test]
    fn tokens_expire() {
        let cache = TokenCache::default();
        assert_eq!(cache.get(), None);
        cache.set(Some(("old".into(), Instant::now())));
        assert_eq!(cache.get(), None);
        cache.set(Some(("new".into(), Instant::now() + Duration::from_secs(60))));
        assert_eq!(cache.get().as_deref(), Some("new"));
        cache.set(None);
        assert_eq!(cache.get(), None);
    }
}
