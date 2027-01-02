//! Desktop shell. The page can only reach the store commands below, and the FF Logs
//! ones in fflogs.rs, the gear links in gear.rs and the update in update.rs. It has no
//! other network access and no general file access.

mod fflogs;
mod gear;
mod update;

use std::{fs, io::Write, path::{Path, PathBuf}, sync::Once};
use tauri::{AppHandle, Manager};

const KINDS: [&str; 5] = ["plans", "fights", "gear", "draft", "pulls"];
const MAX_BYTES: usize = 5_000_000;
const MAX_REPORT_BYTES: usize = 150_000_000;

/// <app data>/<kind>, after checking the kind is one we know.
fn folder(root: &Path, kind: &str) -> Result<PathBuf, String> {
    if !KINDS.contains(&kind) {
        return Err(format!("Unknown kind: {kind}"));
    }
    Ok(root.join(kind))
}

/// IDs become file names, so only plain lowercase ones are allowed.
fn file(root: &Path, kind: &str, id: &str) -> Result<PathBuf, String> {
    let ok = !id.is_empty()
        && id.len() <= 64
        && !id.starts_with('-')
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_');
    if !ok {
        return Err("Invalid ID".into());
    }
    // The prefix keeps clear of names Windows reserves, such as "con".
    Ok(folder(root, kind)?.join(format!("item-{id}.json")))
}

fn list(root: &Path, kind: &str) -> Result<Vec<String>, String> {
    let dir = folder(root, kind)?;
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut out = vec![];
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let is_json = entry.path().extension().is_some_and(|x| x == "json");
        let small = entry.metadata().is_ok_and(|m| m.is_file() && m.len() <= MAX_BYTES as u64);
        if is_json && small {
            // An unreadable file comes back empty, so the page counts it as damaged.
            out.push(fs::read_to_string(entry.path()).unwrap_or_default());
        }
    }
    Ok(out)
}

/// One item, or nothing if it was never saved.
fn read(root: &Path, kind: &str, id: &str) -> Result<Option<String>, String> {
    let path = file(root, kind, id)?;
    match fs::metadata(&path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
        Ok(m) if m.len() > MAX_BYTES as u64 => return Err("Too large to read".into()),
        Ok(_) => {}
    }
    fs::read_to_string(path).map(Some).map_err(|e| e.to_string())
}

/// Writes to a temporary file first, so a crash can't leave half a file.
fn write(path: &Path, body: &str) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    f.write_all(body.as_bytes()).and_then(|_| f.sync_all()).map_err(|e| e.to_string())?;
    drop(f);
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn save(root: &Path, kind: &str, id: &str, body: &str) -> Result<(), String> {
    if body.len() > MAX_BYTES {
        return Err("Too large to save".into());
    }
    let path = file(root, kind, id)?;
    fs::create_dir_all(folder(root, kind)?).map_err(|e| e.to_string())?;
    write(&path, body)
}

fn delete(root: &Path, kind: &str, id: &str) -> Result<(), String> {
    match fs::remove_file(file(root, kind, id)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// data/logs of the PPDP project the app runs from. None for an installed copy, which has no project around it.
fn logs_folder(from: &Path) -> Option<PathBuf> {
    from.ancestors().find_map(|dir| {
        let conf = fs::read_to_string(dir.join("src-tauri").join("tauri.conf.json")).ok()?;
        let logs = dir.join("data").join("logs");
        (conf.contains("\"com.ppdp.rotation-planner\"") && logs.is_dir()).then_some(logs)
    })
}

/// Report names have spaces, capitals and dots, but never anything that could lead to another folder.
fn report_name(name: &str) -> Result<String, String> {
    let first = name.split('.').next().unwrap_or("").trim().to_ascii_lowercase();
    let reserved = ["con", "prn", "aux", "nul"].contains(&first.as_str())
        || (first.len() == 4 && (first.starts_with("com") || first.starts_with("lpt")));
    let ok = !first.is_empty()
        && !reserved
        && name.len() <= 120
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b" ._-".contains(&b));
    if ok { Ok(format!("{name}.json")) } else { Err("Invalid report name".into()) }
}

/// Folders beside ours from when the app had another identifier.
fn older_folders(root: &Path) -> Vec<PathBuf> {
    let (Some(parent), Some(own)) = (root.parent(), root.file_name()) else { return vec![] };
    let Ok(entries) = fs::read_dir(parent) else { return vec![] };
    entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()) && e.file_name() != own)
        .filter(|e| e.file_name().to_str().is_some_and(|n| n.starts_with("com.") && n.ends_with(".rotation-planner")))
        .map(|e| e.path())
        .collect()
}

/// Moves saved items from an older folder. An item we already have is left where it is.
fn move_items(old: &Path, root: &Path) -> std::io::Result<()> {
    for kind in KINDS {
        let (from, to) = (old.join(kind), root.join(kind));
        if !from.is_dir() {
            continue;
        }
        fs::create_dir_all(&to)?;
        for entry in fs::read_dir(&from)? {
            let entry = entry?;
            let target = to.join(entry.file_name());
            if !target.exists() {
                fs::rename(entry.path(), target)?;
            }
        }
        // Only works when empty, so nothing left behind is lost.
        let _ = fs::remove_dir(&from);
    }
    let _ = fs::remove_dir(old);
    Ok(())
}

/// One-time move after the identifier changed. A problem here never stops the app.
fn move_from_older(root: &Path) {
    for old in older_folders(root) {
        // The key goes first: the folder's name is how the old one is found.
        let key = old.file_name().and_then(|n| n.to_str()).map_or(Ok(()), fflogs::move_key_from);
        if let Err(e) = key {
            eprintln!("Couldn't move the FF Logs key: {e}");
            continue;
        }
        if let Err(e) = move_items(&old, root) {
            eprintln!("Couldn't move saved items: {e}");
        }
    }
}

/// How many versions' backups are kept.
const BACKUPS: usize = 2;

/// The first start of another version copies everything saved to backups/before-<version>, before anything can
/// change it. The files themselves stay where they are.
fn back_up(root: &Path, version: &str) -> std::io::Result<()> {
    let seen = root.join("version.txt");
    if fs::read_to_string(&seen).is_ok_and(|v| v.trim() == version) {
        return Ok(());
    }
    let all = root.join("backups");
    let (done, half) = (all.join(format!("before-{version}")), all.join("unfinished"));
    if KINDS.iter().any(|k| root.join(k).is_dir()) && !done.exists() {
        // Built under another name first, so a backup is either whole or not there.
        let _ = fs::remove_dir_all(&half);
        for kind in KINDS.iter().filter(|k| root.join(k).is_dir()) {
            fs::create_dir_all(half.join(kind))?;
            for entry in fs::read_dir(root.join(kind))?.flatten() {
                if entry.path().extension().is_some_and(|x| x == "json") {
                    fs::copy(entry.path(), half.join(kind).join(entry.file_name()))?;
                }
            }
        }
        fs::rename(&half, &done)?;
        let mut kept: Vec<_> = fs::read_dir(&all)?.flatten().filter(|e| e.file_name().to_string_lossy().starts_with("before-") && e.path() != done).collect();
        kept.sort_by_key(|e| std::cmp::Reverse(e.metadata().and_then(|m| m.modified()).ok()));
        for old in kept.iter().skip(BACKUPS - 1) {
            let _ = fs::remove_dir_all(old.path());
        }
    }
    fs::create_dir_all(root)?;
    fs::write(seen, version)
}

/// Every store command goes through here, so the move always happens before anything is read.
fn root(app: &AppHandle) -> Result<PathBuf, String> {
    static MOVED: Once = Once::new();
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    MOVED.call_once(|| {
        move_from_older(&root);
        // A full disk shouldn't keep anyone out of their plans. It tries again at the next start.
        if let Err(e) = back_up(&root, &app.package_info().version.to_string()) {
            eprintln!("Couldn't back up the saved items: {e}");
        }
    });
    Ok(root)
}

#[tauri::command]
fn store_list(app: AppHandle, kind: String) -> Result<Vec<String>, String> {
    list(&root(&app)?, &kind)
}
#[tauri::command]
fn store_read(app: AppHandle, kind: String, id: String) -> Result<Option<String>, String> {
    read(&root(&app)?, &kind, &id)
}
#[tauri::command]
fn store_save(app: AppHandle, kind: String, id: String, body: String) -> Result<(), String> {
    save(&root(&app)?, &kind, &id, &body)
}
#[tauri::command]
fn store_delete(app: AppHandle, kind: String, id: String) -> Result<(), String> {
    delete(&root(&app)?, &kind, &id)
}

/// Saves a timing report in the project. False if there's no project, so the page can download it instead.
#[tauri::command]
fn report_save(name: String, body: String) -> Result<bool, String> {
    let file = report_name(&name)?;
    if body.len() > MAX_REPORT_BYTES {
        return Err("Too large to save. Tick fewer fights".into());
    }
    let places = [std::env::current_exe(), std::env::current_dir()];
    let Some(dir) = places.iter().flatten().find_map(|p| logs_folder(p)) else { return Ok(false) };
    write(&dir.join(file), &body).map(|_| true)
}

/// The window only ever shows PPDP's own page. Anything else, such as a web link dropped on it, is refused.
fn own_page(url: &tauri::Url) -> bool {
    // Exported files have an address like blob:http://tauri.localhost/…
    let inner = url.as_str().strip_prefix("blob:").and_then(|u| tauri::Url::parse(u).ok());
    let url = inner.as_ref().unwrap_or(url);
    match (url.scheme(), url.host_str(), url.port()) {
        ("tauri", Some("localhost"), None) | ("http" | "https", Some("tauri.localhost"), None) => true,
        ("http", Some("localhost"), Some(1420)) => cfg!(debug_assertions),
        _ => false,
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri::plugin::Builder::<_, ()>::new("own-page").on_navigation(|_, url| own_page(url)).build())
        .manage(fflogs::TokenCache::default())
        .setup(|app| {
            root(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            store_list, store_read, store_save, store_delete, report_save,
            fflogs::fflogs_has_key, fflogs::fflogs_save_key, fflogs::fflogs_forget_key, fflogs::fflogs_query,
            gear::gear_fetch,
            update::update_check, update::update_install
        ])
        .run(tauri::generate_context!())
        .expect("error while running PPDP");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_overwrites_lists_and_deletes() {
        let root = std::env::temp_dir().join(format!("rp-test-{}", std::process::id()));
        assert_eq!(list(&root, "plans").unwrap(), Vec::<String>::new());
        save(&root, "plans", "abc-1", "one").unwrap();
        save(&root, "plans", "abc-1", "two").unwrap();
        assert_eq!(list(&root, "plans").unwrap(), vec!["two"]);
        assert_eq!(read(&root, "plans", "abc-1").unwrap().as_deref(), Some("two"));
        assert_eq!(read(&root, "pulls", "abc-1").unwrap(), None);
        assert!(read(&root, "plans", "../x").is_err());
        delete(&root, "plans", "abc-1").unwrap();
        delete(&root, "plans", "abc-1").unwrap();
        assert_eq!(list(&root, "plans").unwrap(), Vec::<String>::new());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn moves_items_from_an_older_identifier() {
        let base = std::env::temp_dir().join(format!("rp-move-{}", std::process::id()));
        let (old, new, other) = (base.join("com.old.rotation-planner"), base.join("com.new.rotation-planner"), base.join("com.old.something-else"));
        save(&old, "plans", "a", "old a").unwrap();
        save(&old, "plans", "b", "old b").unwrap();
        save(&old, "fights", "f", "fight").unwrap();
        save(&new, "plans", "b", "new b").unwrap();
        save(&other, "plans", "x", "x").unwrap();
        assert_eq!(older_folders(&new), vec![old.clone()]);
        move_items(&old, &new).unwrap();
        let read = |r: &Path, k: &str, id: &str| fs::read_to_string(file(r, k, id).unwrap()).ok();
        assert_eq!(read(&new, "plans", "a").as_deref(), Some("old a"));
        assert_eq!(read(&new, "fights", "f").as_deref(), Some("fight"));
        // Ours wins, and the older copy is kept rather than lost.
        assert_eq!(read(&new, "plans", "b").as_deref(), Some("new b"));
        assert_eq!(read(&old, "plans", "b").as_deref(), Some("old b"));
        assert_eq!(read(&other, "plans", "x").as_deref(), Some("x"));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_new_version_backs_up_first() {
        let root = std::env::temp_dir().join(format!("rp-backup-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        // A first install has nothing to back up.
        back_up(&root, "0.1.0").unwrap();
        assert!(!root.join("backups").exists());
        save(&root, "plans", "a", "mine").unwrap();
        save(&root, "pulls", "log-1", "pull").unwrap();
        // The same version does nothing.
        back_up(&root, "0.1.0").unwrap();
        assert!(!root.join("backups").exists());
        back_up(&root, "0.1.1").unwrap();
        save(&root, "plans", "a", "changed later").unwrap();
        back_up(&root, "0.1.1").unwrap();
        let old = |v: &str, k: &str, id: &str| fs::read_to_string(root.join("backups").join(format!("before-{v}")).join(k).join(format!("item-{id}.json"))).ok();
        assert_eq!(old("0.1.1", "plans", "a").as_deref(), Some("mine"));
        assert_eq!(old("0.1.1", "pulls", "log-1").as_deref(), Some("pull"));
        assert_eq!(read(&root, "plans", "a").unwrap().as_deref(), Some("changed later"));
        for v in ["0.1.2", "0.1.3"] {
            std::thread::sleep(std::time::Duration::from_millis(30));
            back_up(&root, v).unwrap();
        }
        assert_eq!(old("0.1.3", "plans", "a").as_deref(), Some("changed later"));
        assert!(old("0.1.2", "plans", "a").is_some() && old("0.1.1", "plans", "a").is_none());
        assert_eq!(fs::read_dir(root.join("backups")).unwrap().count(), BACKUPS);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn stays_on_its_own_page() {
        let ok = |u: &str| own_page(&tauri::Url::parse(u).unwrap());
        for u in ["http://tauri.localhost/", "tauri://localhost/index.html", "blob:http://tauri.localhost/1b9d6bcd", "http://localhost:1420/"] {
            assert!(ok(u), "{u}");
        }
        for u in ["https://example.com/", "http://tauri.localhost.example.com/", "http://tauri.localhost:8080/", "http://localhost:3000/", "file:///C:/x.html", "data:text/html,x", "blob:https://example.com/1", "javascript:alert(1)"] {
            assert!(!ok(u), "{u}");
        }
    }

    #[test]
    fn finds_only_its_own_project() {
        let base = std::env::temp_dir().join(format!("rp-logs-{}", std::process::id()));
        let (ours, other) = (base.join("ours"), base.join("other"));
        for (dir, id) in [(&ours, "com.ppdp.rotation-planner"), (&other, "com.someone.else")] {
            fs::create_dir_all(dir.join("src-tauri/target/debug")).unwrap();
            fs::create_dir_all(dir.join("data/logs")).unwrap();
            fs::write(dir.join("src-tauri/tauri.conf.json"), format!("{{\"identifier\": \"{id}\"}}")).unwrap();
        }
        assert_eq!(logs_folder(&ours.join("src-tauri/target/debug/app.exe")), Some(ours.join("data/logs")));
        assert_eq!(logs_folder(&other.join("src-tauri/target/debug/app.exe")), None);
        assert_eq!(logs_folder(&base), None);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn report_names_stay_in_the_folder() {
        assert_eq!(report_name("6 jobs log-a1-377.report").unwrap(), "6 jobs log-a1-377.report.json");
        for n in ["", "..", "../x", "a/b", "a\\b", "C:x", ".x", "con", "NUL.report", "com1", "a\u{0}b"] {
            assert!(report_name(n).is_err(), "{n}");
        }
    }

    #[test]
    fn cannot_leave_its_folder() {
        let root = Path::new("/data");
        for id in ["", "..", "../x", "a/b", "a\\b", "C:x", "a.b", "A", "-x"] {
            assert!(file(root, "plans", id).is_err(), "{id}");
        }
        assert!(folder(root, "../plans").is_err());
    }
}
