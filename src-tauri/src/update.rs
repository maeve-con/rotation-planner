//! Looks for a newer PPDP on the public downloads page and installs it. The address and the
//! public key are fixed in tauri.conf.json, and an update that wasn't signed with the
//! matching private key is refused. The page can't change any of that.

use serde_json::{json, Value};
use tauri::AppHandle;
use tauri_plugin_updater::{Update, UpdaterExt};

async fn newer(app: &AppHandle) -> Result<Option<Update>, String> {
    // A copy running from the project is updated with git.
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())
}

/// The newer version and what changed in it, if there is one.
#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<Value>, String> {
    Ok(newer(&app).await?.map(|u| json!({ "version": u.version, "notes": u.body.unwrap_or_default() })))
}

/// Downloads and installs it. On Windows the installer closes the app and opens the new one.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    let update = newer(&app).await?.ok_or("You already have the newest version")?;
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart()
}
