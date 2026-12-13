//! Cover art from SteamGridDB (https://www.steamgriddb.com), with the user's free API key.

use std::fs::File;
use std::io;
use std::path::Path;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;

const API: &str = "https://www.steamgriddb.com/api/v2";

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Art {
    pub game: Option<String>, // name SteamGridDB matched, so the user can see what was found
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub header: Option<String>,
    pub logo: Option<String>,
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(Duration::from_secs(20)).build()
}

fn get_json(agent: &ureq::Agent, key: &str, path: &str) -> Result<Value, String> {
    let resp = agent
        .get(&format!("{API}{path}"))
        .set("Authorization", &format!("Bearer {key}"))
        .call()
        .map_err(|e| match e {
            ureq::Error::Status(401, _) | ureq::Error::Status(403, _) => "sgdb_key".to_string(),
            ureq::Error::Status(404, _) => "sgdb_not_found".to_string(),
            other => format!("sgdb_net|{other}"),
        })?;
    resp.into_json::<Value>().map_err(|e| format!("sgdb_net|{e}"))
}

/// Percent-encodes a game name for use in the URL path.
pub fn encode_path(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// First image URL in a SteamGridDB list response.
pub fn first_url(v: &Value) -> Option<String> {
    v.get("data")?.as_array()?.iter().find_map(|item| item.get("url")?.as_str().map(String::from))
}

fn download(agent: &ureq::Agent, url: &str, dest_base: &Path) -> Option<String> {
    let ext = url.rsplit('.').next().filter(|e| e.len() <= 4).unwrap_or("img").to_lowercase();
    let dest = dest_base.with_extension(ext);
    if dest.exists() {
        return Some(dest.to_string_lossy().into_owned());
    }
    let resp = agent.get(url).call().ok()?;
    let mut file = File::create(&dest).ok()?;
    io::copy(&mut resp.into_reader(), &mut file).ok()?;
    Some(dest.to_string_lossy().into_owned())
}

/// Finds the game (by Steam app id when known, otherwise by name) and downloads its art.
pub fn fetch(key: &str, name: &str, steam_appid: Option<&str>, images: &Path) -> Result<Art, String> {
    if key.trim().is_empty() {
        return Err("sgdb_key".into());
    }
    let agent = agent();
    let game = match steam_appid {
        Some(id) => get_json(&agent, key, &format!("/games/steam/{id}")).ok().and_then(|v| v.get("data").cloned()),
        None => None,
    };
    let game = match game {
        Some(g) => g,
        None => {
            let found = get_json(&agent, key, &format!("/search/autocomplete/{}", encode_path(name)))?;
            found.get("data").and_then(|d| d.as_array()).and_then(|a| a.first()).cloned().ok_or("sgdb_not_found")?
        }
    };
    let id = game.get("id").and_then(|v| v.as_u64()).ok_or("sgdb_not_found")?;
    let mut art = Art { game: game.get("name").and_then(|v| v.as_str()).map(String::from), ..Default::default() };

    let pick = |path: &str, tag: &str| -> Option<String> {
        let v = get_json(&agent, key, path).ok()?;
        download(&agent, &first_url(&v)?, &images.join(format!("sgdb-{id}-{tag}")))
    };
    art.cover = pick(&format!("/grids/game/{id}?dimensions=600x900&types=static"), "cover");
    art.header = pick(&format!("/grids/game/{id}?dimensions=460x215,920x430&types=static"), "header");
    art.hero = pick(&format!("/heroes/game/{id}?types=static"), "hero");
    art.logo = pick(&format!("/logos/game/{id}?types=static"), "logo");
    Ok(art)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_names_for_urls() {
        assert_eq!(encode_path("Baldur's Gate 3"), "Baldur%27s%20Gate%203");
        assert_eq!(encode_path("Pokémon"), "Pok%C3%A9mon");
        assert_eq!(encode_path("half-life_2.x"), "half-life_2.x");
    }

    #[test]
    fn reads_first_image_url() {
        let v: Value = serde_json::json!({ "success": true, "data": [ { "id": 1, "url": "https://x/a.png" }, { "url": "https://x/b.png" } ] });
        assert_eq!(first_url(&v).as_deref(), Some("https://x/a.png"));
        assert_eq!(first_url(&serde_json::json!({ "data": [] })), None);
    }
}
