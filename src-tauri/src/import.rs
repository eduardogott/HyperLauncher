//! Finding apps: Steam and Epic libraries, and files dropped onto the window.
//! The other stores and the Start menu are in stores.rs.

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
    /// Install folder, used to tell when the game is running and whether it is still installed.
    pub dir: Option<String>,
    pub args: Option<String>,
    pub work_dir: Option<String>,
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

pub fn steam_root() -> Option<PathBuf> {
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

/// (appid, name, install folder name) from an appmanifest_*.acf file, or None for tools and runtimes.
pub fn parse_appmanifest(text: &str) -> Option<(String, String, String)> {
    let appid = vdf_values(text, "appid").next()?;
    let name = vdf_values(text, "name").next()?;
    if appid == "228980" || STEAM_SKIP.iter().any(|s| name.contains(s)) {
        return None;
    }
    let installdir = vdf_values(text, "installdir").next().unwrap_or_default();
    Some((appid, name, installdir))
}

fn all_steam_libraries() -> Vec<PathBuf> {
    let Some(root) = steam_root() else { return vec![] };
    let vdf = fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")).unwrap_or_default();
    steam_libraries(&root, &vdf)
}

/// Where an installed Steam game lives, or None if it is not installed.
pub fn steam_install_dir(appid: &str) -> Option<PathBuf> {
    all_steam_libraries().into_iter().find_map(|lib| {
        let text = fs::read_to_string(lib.join("steamapps").join(format!("appmanifest_{appid}.acf"))).ok()?;
        let (_, _, dir) = parse_appmanifest(&text)?;
        Some(lib.join("steamapps").join("common").join(dir))
    })
}

/// Steam's own folder plus every library in libraryfolders.vdf, without repeats.
pub fn steam_libraries(root: &Path, libraryfolders: &str) -> Vec<PathBuf> {
    let mut libraries = vec![root.to_path_buf()];
    for p in vdf_values(libraryfolders, "path") {
        let p = PathBuf::from(p.replace('/', "\\"));
        let norm = |x: &Path| x.to_string_lossy().replace('/', "\\").trim_end_matches('\\').to_lowercase();
        if !libraries.iter().any(|l| norm(l) == norm(&p)) {
            libraries.push(p);
        }
    }
    libraries
}

pub fn import_steam(images: &Path) -> Vec<AppInfo> {
    let Some(root) = steam_root() else { return vec![] };

    let mut out: Vec<AppInfo> = vec![];
    for lib in all_steam_libraries() {
        let Ok(entries) = fs::read_dir(lib.join("steamapps")) else { continue };
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().into_owned();
            if !(fname.starts_with("appmanifest_") && fname.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = fs::read_to_string(entry.path()) else { continue };
            let Some((appid, name, installdir)) = parse_appmanifest(&text) else { continue };
            if out.iter().any(|a| a.key == format!("steam:{appid}")) {
                continue;
            }
            let mut info = AppInfo {
                key: format!("steam:{appid}"),
                name,
                target: format!("steam://rungameid/{appid}"),
                kind: "game".into(),
                source: Some("Steam".into()),
                dir: (!installdir.is_empty())
                    .then(|| lib.join("steamapps").join("common").join(&installdir).to_string_lossy().into_owned()),
                ..Default::default()
            };
            steam_art(&root, &appid, images, &mut info);
            out.push(info);
        }
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    out
}

// ---------------------------------------------------------------- Epic

fn epic_manifests() -> Vec<String> {
    let program_data = std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".into());
    let dir = PathBuf::from(program_data).join("Epic").join("EpicGamesLauncher").join("Data").join("Manifests");
    let Ok(entries) = fs::read_dir(dir) else { return vec![] };
    entries
        .flatten()
        .filter(|e| e.path().extension().and_then(|e| e.to_str()) == Some("item"))
        .filter_map(|e| fs::read_to_string(e.path()).ok())
        .collect()
}

/// Where an installed Epic game lives, or None if it is not installed.
pub fn epic_install_dir(app_name: &str) -> Option<PathBuf> {
    epic_manifests().iter().find_map(|text| {
        let (info, _) = parse_epic_manifest(text)?;
        if info.key != format!("epic:{app_name}") {
            return None;
        }
        info.dir.map(PathBuf::from)
    })
}

pub fn import_epic(images: &Path) -> Vec<AppInfo> {
    let mut out: Vec<AppInfo> = vec![];
    for text in epic_manifests() {
        let Some((mut info, exe)) = parse_epic_manifest(&text) else { continue };
        if exe.is_file() {
            info.icon = cache_icon(&exe.to_string_lossy(), images);
        }
        out.push(info);
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    out
}

/// An installed game from an Epic .item manifest, plus its executable (for the icon).
pub fn parse_epic_manifest(text: &str) -> Option<(AppInfo, PathBuf)> {
    let m = serde_json::from_str::<serde_json::Value>(text).ok()?;
    let s = |k: &str| m.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    if m.get("bIsIncompleteInstall").and_then(|v| v.as_bool()).unwrap_or(false) {
        return None;
    }
    let is_game = m
        .get("AppCategories")
        .and_then(|v| v.as_array())
        .is_none_or(|cats| cats.iter().any(|c| c.as_str() == Some("games")));
    if !is_game {
        return None;
    }
    let (name, ns, id, app) = (s("DisplayName"), s("CatalogNamespace"), s("CatalogItemId"), s("AppName"));
    if name.is_empty() || app.is_empty() {
        return None;
    }
    let exe = PathBuf::from(s("InstallLocation")).join(s("LaunchExecutable"));
    let info = AppInfo {
        key: format!("epic:{app}"),
        name,
        target: format!("com.epicgames.launcher://apps/{ns}%3A{id}%3A{app}?action=launch&silent=true"),
        kind: "game".into(),
        source: Some("Epic".into()),
        dir: Some(s("InstallLocation")).filter(|d| !d.is_empty()),
        ..Default::default()
    };
    Some((info, exe))
}

/// The Steam app id in a steam://rungameid/… link.
pub fn steam_appid_from_url(url: &str) -> Option<String> {
    let id = url.strip_prefix("steam://rungameid/")?.trim_end_matches('/');
    (!id.is_empty() && id.chars().all(|c| c.is_ascii_digit())).then(|| id.to_string())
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
            if let Some(appid) = steam_appid_from_url(&url) {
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

    // A shortcut is replaced by what it opens, so the item keeps working if the shortcut is
    // deleted and running detection sees the real program. Name and icon stay the shortcut's.
    if ext == "lnk" {
        if let Some(l) = win::lnk_info(path) {
            return from_shortcut(name, l, cache_icon(path, images));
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

/// The item for a shortcut's target. The key includes the arguments: two shortcuts to the same
/// program with different options (a launcher and its games) are different items.
fn from_shortcut(name: String, l: win::Lnk, icon: Option<String>) -> AppInfo {
    let args = Some(l.args).filter(|a| !a.is_empty());
    let key = match &args {
        Some(a) => format!("path:{}|{}", l.target.to_lowercase(), a.to_lowercase()),
        None => format!("path:{}", l.target.to_lowercase()),
    };
    AppInfo {
        key,
        name,
        work_dir: Some(l.dir).filter(|d| !d.is_empty()),
        target: l.target,
        args,
        kind: "app".into(),
        icon,
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts_become_their_target() {
        let l = |args: &str| win::Lnk { target: "C:\\Games\\Hades\\Hades.exe".into(), args: args.into(), dir: "C:\\Games\\Hades".into() };
        let a = from_shortcut("Hades".into(), l(""), None);
        assert_eq!((a.target.as_str(), a.args, a.work_dir.as_deref(), a.key.as_str()), ("C:\\Games\\Hades\\Hades.exe", None, Some("C:\\Games\\Hades"), "path:c:\\games\\hades\\hades.exe"));
        let b = from_shortcut("Hades (Vulkan)".into(), l("-vulkan"), None);
        assert_eq!(b.args.as_deref(), Some("-vulkan"));
        assert_ne!(a.key, b.key);
    }

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("hyperlauncher-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    const MANIFEST: &str = r#""AppState"
{
	"appid"		"1245620"
	"Universe"		"1"
	"name"		"ELDEN RING"
	"StateFlags"		"4"
	"installdir"		"ELDEN RING"
	"UserConfig"
	{
		"name"		"not this one"
	}
}"#;

    #[test]
    fn reads_steam_manifest() {
        assert_eq!(parse_appmanifest(MANIFEST), Some(("1245620".into(), "ELDEN RING".into(), "ELDEN RING".into())));
    }

    #[test]
    fn skips_steam_tools() {
        let redist = MANIFEST.replace("1245620", "228980");
        assert_eq!(parse_appmanifest(&redist), None);
        let proton = MANIFEST.replace("ELDEN RING", "Proton 9.0");
        assert_eq!(parse_appmanifest(&proton), None);
        assert_eq!(parse_appmanifest("\"AppState\" { }"), None);
    }

    #[test]
    fn lists_steam_libraries_once() {
        let vdf = r#""libraryfolders"
{
	"0" { "path"		"C:\\Program Files (x86)\\Steam" }
	"1" { "path"		"D:\\SteamLibrary" }
	"2" { "path"		"d:\\steamlibrary\\" }
}"#;
        // The vdf above has its entries on one line each, like real files have them on their own lines.
        let vdf = vdf.replace("{ \"path\"", "{\n\"path\"").replace("\" }", "\"\n}");
        let libs = steam_libraries(Path::new("c:/program files (x86)/steam"), &vdf);
        let libs: Vec<String> = libs.iter().map(|p| p.to_string_lossy().into_owned()).collect();
        assert_eq!(libs, vec!["c:/program files (x86)/steam".to_string(), "D:\\SteamLibrary".to_string()]);
    }

    #[test]
    fn finds_steam_art_in_new_and_old_cache_layouts() {
        let root = temp_dir("steamart");
        let cache = root.join("appcache").join("librarycache");
        fs::create_dir_all(cache.join("730").join("abc123")).unwrap();
        fs::write(cache.join("730").join("abc123").join("library_600x900.jpg"), b"x").unwrap();
        fs::write(cache.join("440_library_600x900.jpg"), b"x").unwrap();
        assert!(steam_image(&root, "730", "library_600x900.jpg").is_some());
        assert!(steam_image(&root, "440", "library_600x900.jpg").is_some());
        assert!(steam_image(&root, "570", "library_600x900.jpg").is_none());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn reads_epic_manifest() {
        let item = r#"{ "DisplayName": "Alan Wake 2", "AppName": "Dill", "CatalogNamespace": "ns1", "CatalogItemId": "id1",
            "InstallLocation": "C:\\Games\\AlanWake2", "LaunchExecutable": "AlanWake2.exe", "AppCategories": ["public", "games"] }"#;
        let (info, exe) = parse_epic_manifest(item).unwrap();
        assert_eq!(info.key, "epic:Dill");
        assert_eq!(info.target, "com.epicgames.launcher://apps/ns1%3Aid1%3ADill?action=launch&silent=true");
        assert_eq!(exe, PathBuf::from("C:\\Games\\AlanWake2\\AlanWake2.exe"));
        assert_eq!(info.dir.as_deref(), Some("C:\\Games\\AlanWake2"));
    }

    #[test]
    fn skips_epic_non_games_and_unfinished_installs() {
        let engine = r#"{ "DisplayName": "Unreal Engine", "AppName": "UE_5", "AppCategories": ["engines"] }"#;
        assert!(parse_epic_manifest(engine).is_none());
        let partial = r#"{ "DisplayName": "Game", "AppName": "G", "bIsIncompleteInstall": true }"#;
        assert!(parse_epic_manifest(partial).is_none());
        assert!(parse_epic_manifest("not json").is_none());
    }

    #[test]
    fn reads_internet_shortcuts() {
        let url = "[InternetShortcut]\r\nIDList=\r\nURL=steam://rungameid/730\r\nIconFile=C:\\Steam\\730.ico\r\n";
        assert_eq!(ini_value(url, "url").as_deref(), Some("steam://rungameid/730"));
        assert_eq!(ini_value(url, "IconFile").as_deref(), Some("C:\\Steam\\730.ico"));
        assert_eq!(steam_appid_from_url("steam://rungameid/730/"), Some("730".into()));
        assert_eq!(steam_appid_from_url("steam://open/library"), None);
    }

    #[test]
    fn caches_images_and_refreshes_when_changed() {
        let dir = temp_dir("cache");
        let src = dir.join("cover.JPG");
        fs::write(&src, b"one").unwrap();
        let out = cache_image(&src, &dir, "steam-1-cover").unwrap();
        assert!(out.ends_with("steam-1-cover.jpg"));
        fs::write(&src, b"longer").unwrap();
        cache_image(&src, &dir, "steam-1-cover").unwrap();
        assert_eq!(fs::read(&out).unwrap(), b"longer");
        assert!(cache_image(&dir.join("missing.png"), &dir, "x").is_none());
        let _ = fs::remove_dir_all(dir);
    }
}

