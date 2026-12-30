//! Downloads a gear set from Xivgear or Etro. The page passes the kind of set and its
//! ID, never an address. The addresses are fixed here, so this can't be used to reach
//! anything else. No key, cookie or anything about the user is sent.

use std::time::Duration;

const MAX_REPLY: usize = 2_000_000;

fn is_uuid(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_digit() || (b'a'..=b'f').contains(&b),
        })
}

/// Names such as `drk/current`. Dots aren't allowed, so it can't climb out of its folder.
fn is_sheet_name(id: &str) -> bool {
    let parts: Vec<&str> = id.split('/').collect();
    (2..=4).contains(&parts.len())
        && parts.iter().all(|p| {
            (1..=40).contains(&p.len())
                && p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
        })
}

fn address(kind: &str, id: &str) -> Result<String, String> {
    match kind {
        "xivgear" if is_uuid(id) => Ok(format!("https://api.xivgear.app/shortlink/{id}")),
        "xivgear-bis" if is_sheet_name(id) => Ok(format!("https://staticbis.xivgear.app/{id}.json")),
        "etro" if is_uuid(id) => Ok(format!("https://etro.gg/api/gearsets/{id}/")),
        "etro-relic" if is_uuid(id) => Ok(format!("https://etro.gg/api/relic/{id}/")),
        _ => Err("That isn't a gear set link".into()),
    }
}

/// Returns the reply as text. The page checks what's in it.
#[tauri::command]
pub async fn gear_fetch(kind: String, id: String) -> Result<String, String> {
    let url = address(&kind, &id)?;
    let site = if kind.starts_with("etro") { "Etro" } else { "Xivgear" };
    let http = reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .user_agent(concat!("PPDP/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?;
    let mut reply = http.get(url).send().await.map_err(|e| format!("Couldn't reach {site}: {}", e.without_url()))?;
    match reply.status().as_u16() {
        200 => {}
        404 => return Err(format!("{site} has no set with that link. Was it deleted?")),
        429 => return Err(format!("{site} is getting too many requests. Try again in a minute")),
        s => return Err(format!("{site} answered with an error ({s})")),
    }
    // Stops reading as soon as it's too big, whatever size the site said it was.
    let mut body = Vec::new();
    while let Some(part) = reply.chunk().await.map_err(|e| format!("Lost the connection to {site}: {}", e.without_url()))? {
        if body.len() + part.len() > MAX_REPLY {
            return Err("That set is too large".into());
        }
        body.extend_from_slice(&part);
    }
    String::from_utf8(body).map_err(|_| format!("{site} sent an unreadable reply"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "d1f62921-5a1d-4e87-b6eb-5739ae6ffa55";

    #[test]
    fn only_the_known_sites() {
        assert_eq!(address("xivgear", ID).unwrap(), format!("https://api.xivgear.app/shortlink/{ID}"));
        assert_eq!(address("xivgear-bis", "drk/current").unwrap(), "https://staticbis.xivgear.app/drk/current.json");
        assert_eq!(address("etro", ID).unwrap(), format!("https://etro.gg/api/gearsets/{ID}/"));
        assert_eq!(address("etro-relic", ID).unwrap(), format!("https://etro.gg/api/relic/{ID}/"));
        assert!(address("other", ID).is_err());
    }

    #[test]
    fn refuses_anything_that_isnt_an_id() {
        for id in ["", "../../x", "d1f62921-5a1d-4e87-b6eb-5739ae6ffa5", "D1F62921-5A1D-4E87-B6EB-5739AE6FFA55", "d1f62921-5a1d-4e87-b6eb-5739ae6ffa5/", "https://evil.example"] {
            assert!(address("xivgear", id).is_err(), "{id}");
            assert!(address("etro", id).is_err(), "{id}");
        }
        for id in ["drk", "drk/", "/drk", "drk/..", "drk/../x", "drk/a.b", "drk/a?b", "drk/a%2f", "a/b/c/d/e", "drk\\x/y", "drk/ünï"] {
            assert!(address("xivgear-bis", id).is_err(), "{id}");
        }
    }
}
