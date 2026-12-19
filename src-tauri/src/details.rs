//! Game details (description, genres, screenshots, trailers) from the Steam store, which
//! needs no key. Kept on disk for a week.

use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime};

use serde_json::{json, Value};

const KEEP: Duration = Duration::from_secs(7 * 24 * 3600);

/// The parts of Steam's answer the details page uses.
pub fn pick(d: &Value) -> Value {
    let list = |key: &str| -> Vec<Value> { d[key].as_array().cloned().unwrap_or_default() };
    let names = |key: &str| -> Vec<String> {
        list(key).iter().filter_map(|g| g["description"].as_str().or(g.as_str()).map(String::from)).collect()
    };
    let movies: Vec<Value> = list("movies")
        .iter()
        .take(4)
        .map(|m| {
            json!({
                "name": m["name"],
                "thumb": m["thumbnail"],
                "hls": m["hls_h264"],
                "mp4": m["mp4"]["max"].as_str().or(m["mp4"]["480"].as_str()),
                "webm": m["webm"]["max"].as_str().or(m["webm"]["480"].as_str()),
                "highlight": m["highlight"],
            })
        })
        .collect();
    let shots: Vec<Value> = list("screenshots")
        .iter()
        .take(12)
        .map(|s| json!({ "thumb": s["path_thumbnail"], "full": s["path_full"] }))
        .collect();
    json!({
        "name": d["name"],
        "description": d["short_description"],
        "genres": names("genres"),
        "developers": names("developers"),
        "publishers": names("publishers"),
        "released": d["release_date"]["date"],
        "metacritic": d["metacritic"]["score"],
        "website": d["website"],
        "background": d["background_raw"].as_str().or(d["background"].as_str()),
        "screenshots": shots,
        "movies": movies,
    })
}

pub fn steam(appid: &str, lang: &str, cache: &Path) -> Result<Value, String> {
    if !appid.chars().all(|c| c.is_ascii_digit()) || appid.is_empty() {
        return Err("not_steam".into());
    }
    let l = if lang.starts_with("pt") { "brazilian" } else { "english" };
    let file = cache.join(format!("details-steam-{appid}-{l}.json"));
    let fresh = fs::metadata(&file)
        .and_then(|m| m.modified())
        .map(|t| SystemTime::now().duration_since(t).unwrap_or_default() < KEEP)
        .unwrap_or(false);
    if fresh {
        if let Some(v) = fs::read_to_string(&file).ok().and_then(|t| serde_json::from_str(&t).ok()) {
            return Ok(v);
        }
    }
    let url = format!("https://store.steampowered.com/api/appdetails?appids={appid}&l={l}");
    let body: Value = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(15))
        .build()
        .get(&url)
        .call()
        .map_err(|e| format!("details|{e}"))?
        .into_json()
        .map_err(|e| format!("details|{e}"))?;
    let entry = &body[appid];
    if entry["success"] != json!(true) {
        return Err("details_none".into());
    }
    let out = pick(&entry["data"]);
    let _ = fs::write(&file, serde_json::to_vec(&out).unwrap_or_default());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_what_the_page_needs() {
        let d = json!({
            "name": "Game", "short_description": "Fun.",
            "genres": [{ "id": "1", "description": "Action" }],
            "developers": ["Studio"],
            "release_date": { "date": "1 Jan, 2020" },
            "metacritic": { "score": 90 },
            "screenshots": [{ "path_thumbnail": "t.jpg", "path_full": "f.jpg" }],
            "movies": [{ "name": "Trailer", "thumbnail": "m.jpg", "hls_h264": "x.m3u8", "highlight": true }],
            "background_raw": "bg.jpg",
        });
        let p = pick(&d);
        assert_eq!(p["genres"], json!(["Action"]));
        assert_eq!(p["developers"], json!(["Studio"]));
        assert_eq!(p["metacritic"], json!(90));
        assert_eq!(p["screenshots"][0]["full"], json!("f.jpg"));
        assert_eq!(p["movies"][0]["hls"], json!("x.m3u8"));
        assert_eq!(p["movies"][0]["mp4"], Value::Null);
        assert_eq!(p["background"], json!("bg.jpg"));
    }

    #[test]
    fn refuses_odd_ids() {
        assert!(steam("12/../x", "en", Path::new(".")).is_err());
    }
}
