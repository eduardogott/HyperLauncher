//! Finding apps: Steam and Epic libraries, and files dropped onto the window.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::win;

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    /// Stable id used to avoid importing the same thing twice, e.g. "steam:1245620".
    pub key: String,
    pub name: String,
    /// What gets opened: a path or a URL such as steam://rungameid/1245620.
    pub target: String,
    pub kind: String, // "game" or "app"
    pub source: Option<String>,
    pub icon: Option<String>,
    pub cover: Option<String>,  // portrait art (600x900)
    pub hero: Option<String>,   // wide background art
    pub header: Option<String>, // wide banner (460x215)
}

fn short_hash(s: &str) -> String {
    let mut h = DefaultHasher::new();
    s.to_lowercase().hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Copies an image into the launcher's own image folder, so it keeps working
/// even if Steam clears its cache, and so the window is allowed to show it.
pub fn cache_image(src: &Path, images: &Path, name: &str) -> Option<String> {
    if !src.is_file() {
        return None;
    }
    let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("img").to_lowercase();
    let dest = images.join(format!("{name}.{ext}"));
    let stale = match (fs::metadata(src), fs::metadata(&dest)) {
        (Ok(s), Ok(d)) => s.len() != d.len(),
        _ => true,
    };
    if stale {
        fs::copy(src, &dest).ok()?;
    }
    Some(dest.to_string_lossy().into_owned())
}

pub fn cache_icon(target: &str, images: &Path) -> Option<String> {
    let dest = images.join(format!("icon-{}.png", short_hash(target)));
    if !dest.exists() {
        win::save_icon_png(target, &dest).ok()?;
    }
    Some(dest.to_string_lossy().into_owned())
}

// ---------------------------------------------------------------- Steam

fn steam_root() -> Option<PathBuf> {
    let from_registry = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey("Software\\Valve\\Steam")
        .and_then(|k| k.get_value::<String, _>("SteamPath"))
        .ok()
        .map(|p| PathBuf::from(p.replace('/', "\\")));
    from_registry
        .into_iter()
        .chain([PathBuf::from("C:\\Program Files (x86)\\Steam")])
        .find(|p| p.join("steamapps").is_dir())
}

/// Reads the value of `"key"  "value"` lines in Valve's VDF/ACF text files.
fn vdf_values<'a>(text: &'a str, key: &'a str) -> impl Iterator<Item = String> + 'a {
    let quoted = format!("\"{key}\"");
    text.lines().filter_map(move |line| {
        let rest = line.trim().strip_prefix(quoted.as_str())?.trim();
        let rest = rest.strip_prefix('"')?.strip_suffix('"')?;
        Some(rest.replace("\\\\", "\\"))
    })
}

fn find_named(dir: &Path, file: &str, depth: u32) -> Option<PathBuf> {
    let direct = dir.join(file);
    if direct.is_file() {
        return Some(direct);
    }
    if depth == 0 {
        return None;
    }
    fs::read_dir(dir).ok()?.flatten().filter(|e| e.path().is_dir()).find_map(|e| find_named(&e.path(), file, depth - 1))
}

fn steam_image(root: &Path, appid: &str, file: &str) -> Option<PathBuf> {
    let cache = root.join("appcache").join("librarycache");
    find_named(&cache.join(appid), file, 2).or_else(|| {
        let legacy = cache.join(format!("{appid}_{file}"));
        legacy.is_file().then_some(legacy)
    })
}

fn steam_art(root: &Path, appid: &str, images: &Path, info: &mut AppInfo) {
    let pick = |file: &str, tag: &str| {
        steam_image(root, appid, file).and_then(|p| cache_image(&p, images, &format!("steam-{appid}-{tag}")))
    };
    info.cover = pick("library_600x900.jpg", "cover");
    info.hero = pick("library_hero.jpg", "hero");
    info.header = pick("header.jpg", "header");
}

const STEAM_SKIP: [&str; 6] = [
    "Steamworks Common Redistributables",
    "Steam Linux Runtime",
    "Proton",
    "Steam VR Performance Test",
    "Redistributable",
    "SDK",
];

pub fn import_steam(images: &Path) -> Vec<AppInfo> {
    let Some(root) = steam_root() else { return vec![] };
    let mut libraries = vec![root.clone()];
    if let Ok(text) = fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")) {
        for p in vdf_values(&text, "path") {
            let p = PathBuf::from(p);
            if !libraries.iter().any(|l| l.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy())) {
                libraries.push(p);
            }
        }
    }

    let mut out: Vec<AppInfo> = vec![];
    for lib in libraries {
        let Ok(entries) = fs::read_dir(lib.join("steamapps")) else { continue };
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().into_owned();
            if !(fname.starts_with("appmanifest_") && fname.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = fs::read_to_string(entry.path()) else { continue };
            let (Some(appid), Some(name)) = (vdf_values(&text, "appid").next(), vdf_values(&text, "name").next()) else {
                continue;
            };
            if appid == "228980" || STEAM_SKIP.iter().any(|s| name.contains(s)) || out.iter().any(|a| a.key == format!("steam:{appid}")) {
                continue;
            }
            let mut info = AppInfo {
                key: format!("steam:{appid}"),
                name,
                target: format!("steam://rungameid/{appid}"),
                kind: "game".into(),
                source: Some("Steam".into()),
                ..Default::default()
            };
            steam_art(&root, &appid, images, &mut info);
            out.push(info);
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

// ---------------------------------------------------------------- Epic

pub fn import_epic(images: &Path) -> Vec<AppInfo> {
    let program_data = std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".into());
    let dir = PathBuf::from(program_data).join("Epic").join("EpicGamesLauncher").join("Data").join("Manifests");
    let Ok(entries) = fs::read_dir(dir) else { return vec![] };

    let mut out: Vec<AppInfo> = vec![];
    for entry in entries.flatten() {
        if entry.path().extension().and_then(|e| e.to_str()) != Some("item") {
            continue;
        }
        let Ok(text) = fs::read_to_string(entry.path()) else { continue };
        let Ok(m) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        let s = |k: &str| m.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
        if m.get("bIsIncompleteInstall").and_then(|v| v.as_bool()).unwrap_or(false) {
            continue;
        }
        let is_game = m
            .get("AppCategories")
            .and_then(|v| v.as_array())
            .map_or(true, |cats| cats.iter().any(|c| c.as_str() == Some("games")));
        if !is_game {
            continue;
        }
        let (name, ns, id, app) = (s("DisplayName"), s("CatalogNamespace"), s("CatalogItemId"), s("AppName"));
        if name.is_empty() || app.is_empty() {
            continue;
        }
        let exe = PathBuf::from(s("InstallLocation")).join(s("LaunchExecutable"));
        out.push(AppInfo {
            key: format!("epic:{app}"),
            name,
            target: format!("com.epicgames.launcher://apps/{ns}%3A{id}%3A{app}?action=launch&silent=true"),
            kind: "game".into(),
            source: Some("Epic".into()),
            icon: exe.is_file().then(|| cache_icon(&exe.to_string_lossy(), images)).flatten(),
            ..Default::default()
        });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

// ---------------------------------------------------------------- dropped files

/// Reads `Key=value` from an internet shortcut (.url) file.
fn ini_value(text: &str, key: &str) -> Option<String> {
    text.lines().find_map(|l| {
        let (k, v) = l.split_once('=')?;
        k.trim().eq_ignore_ascii_case(key).then(|| v.trim().to_string())
    })
}

pub fn inspect(path: &str, images: &Path) -> AppInfo {
    let p = Path::new(path);
    let name = p
        .file_stem()
        .or_else(|| p.file_name())
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string());
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();

    if ext == "url" {
        if let Some(url) = fs::read_to_string(p).ok().and_then(|t| ini_value(&t, "URL").map(|u| (u, t))) {
            let (url, text) = url;
            let mut info = AppInfo { key: format!("url:{}", url.to_lowercase()), name, target: url.clone(), kind: "app".into(), ..Default::default() };
            if let Some(icon_file) = ini_value(&text, "IconFile").filter(|f| Path::new(f).is_file()) {
                info.icon = cache_icon(&icon_file, images);
            }
            if let Some(appid) = url.strip_prefix("steam://rungameid/").map(|s| s.trim_end_matches('/').to_string()) {
                info.key = format!("steam:{appid}");
                info.kind = "game".into();
                info.source = Some("Steam".into());
                if let Some(root) = steam_root() {
                    steam_art(&root, &appid, images, &mut info);
                }
            } else if url.starts_with("com.epicgames.launcher://") {
                info.kind = "game".into();
                info.source = Some("Epic".into());
            }
            return info;
        }
    }

    AppInfo {
        key: format!("path:{}", path.to_lowercase()),
        name,
        target: path.to_string(),
        kind: "app".into(),
        icon: cache_icon(path, images),
        ..Default::default()
    }
}
