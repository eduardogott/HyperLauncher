//! Importing from GOG, EA, Ubisoft Connect, Battle.net, itch.io, the Xbox app and the
//! Start menu, and telling whether an item is still installed.

use std::collections::HashSet;
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Deserialize;
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY};
use winreg::RegKey;

use crate::import::{self, cache_icon, AppInfo};
use crate::procs::WatchItem;
use crate::win;

const NO_WINDOW: u32 = 0x0800_0000;

fn game(key: String, name: String, target: String, source: &str) -> AppInfo {
    AppInfo { key, name, target, kind: "game".into(), source: Some(source.into()), ..Default::default() }
}

fn sorted(mut v: Vec<AppInfo>) -> Vec<AppInfo> {
    v.sort_by_key(|a| a.name.to_lowercase());
    v
}

/// "C:\x\game.exe",0  ->  C:\x\game.exe
pub fn icon_path(display_icon: &str) -> String {
    let s = display_icon.trim();
    let s = match s.rsplit_once(',') {
        Some((p, idx)) if idx.trim().trim_start_matches('-').chars().all(|c| c.is_ascii_digit()) => p,
        _ => s,
    };
    s.trim().trim_matches('"').to_string()
}

// ---------------------------------------------------------------- registry

fn open(root: winreg::HKEY, path: &str, view: u32) -> Option<RegKey> {
    RegKey::predef(root).open_subkey_with_flags(path, KEY_READ | view).ok()
}

fn val(k: &RegKey, name: &str) -> String {
    k.get_value::<String, _>(name).unwrap_or_default()
}

/// An entry of "Installed apps" (the Uninstall keys).
#[derive(Default, Clone)]
pub struct Installed {
    pub id: String,
    pub name: String,
    pub publisher: String,
    pub location: String,
    pub icon: String,
    pub uninstall: String,
}

fn installed_apps() -> Vec<Installed> {
    const PATH: &str = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
    let mut out = vec![];
    let mut seen = HashSet::new();
    for (root, view) in
        [(HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY), (HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY), (HKEY_CURRENT_USER, 0)]
    {
        let Some(k) = open(root, PATH, view) else { continue };
        for id in k.enum_keys().flatten() {
            let Ok(e) = k.open_subkey_with_flags(&id, KEY_READ) else { continue };
            let name = val(&e, "DisplayName");
            if name.is_empty() || !seen.insert(id.clone()) {
                continue;
            }
            out.push(Installed {
                id,
                name,
                publisher: val(&e, "Publisher"),
                location: val(&e, "InstallLocation"),
                icon: icon_path(&val(&e, "DisplayIcon")),
                uninstall: val(&e, "UninstallString"),
            });
        }
    }
    out
}

fn existing_exe(p: &str) -> Option<String> {
    (p.to_lowercase().ends_with(".exe") && Path::new(p).is_file()).then(|| p.to_string())
}

// ---------------------------------------------------------------- GOG

pub fn import_gog(images: &Path) -> Vec<AppInfo> {
    let Some(k) = open(HKEY_LOCAL_MACHINE, "SOFTWARE\\GOG.com\\Games", KEY_WOW64_32KEY) else { return vec![] };
    let mut out = vec![];
    for id in k.enum_keys().flatten() {
        let Ok(g) = k.open_subkey_with_flags(&id, KEY_READ) else { continue };
        let (name, exe) = (val(&g, "gameName"), val(&g, "exe"));
        if name.is_empty() || !val(&g, "dependsOn").is_empty() || existing_exe(&exe).is_none() {
            continue; // DLCs depend on a game; skip broken installs
        }
        let gid = Some(val(&g, "gameID")).filter(|x| !x.is_empty()).unwrap_or(id);
        let mut info = game(format!("gog:{gid}"), name, exe.clone(), "GOG");
        info.dir = Some(val(&g, "path")).filter(|p| !p.is_empty());
        info.args = Some(val(&g, "launchParam")).filter(|p| !p.is_empty());
        info.work_dir = Some(val(&g, "workingDir")).filter(|p| !p.is_empty());
        info.icon = cache_icon(&exe, images);
        out.push(info);
    }
    sorted(out)
}

// ---------------------------------------------------------------- Ubisoft Connect

pub fn import_ubisoft(images: &Path) -> Vec<AppInfo> {
    let Some(k) = open(HKEY_LOCAL_MACHINE, "SOFTWARE\\Ubisoft\\Launcher\\Installs", KEY_WOW64_32KEY) else {
        return vec![];
    };
    let installed = installed_apps();
    let mut out = vec![];
    for id in k.enum_keys().flatten() {
        let Ok(g) = k.open_subkey_with_flags(&id, KEY_READ) else { continue };
        let dir = val(&g, "InstallDir");
        if dir.is_empty() || !Path::new(&dir).is_dir() {
            continue;
        }
        let entry = installed.iter().find(|e| e.id == format!("Uplay Install {id}"));
        let name = entry.map(|e| e.name.clone()).unwrap_or_else(|| {
            Path::new(dir.trim_end_matches(['/', '\\'])).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or(id.clone())
        });
        let mut info = game(format!("ubisoft:{id}"), name, format!("uplay://launch/{id}/0"), "Ubisoft");
        info.dir = Some(dir);
        info.icon = entry.and_then(|e| existing_exe(&e.icon)).and_then(|exe| cache_icon(&exe, images));
        out.push(info);
    }
    sorted(out)
}

// ---------------------------------------------------------------- EA app

pub fn ea_game(e: &Installed) -> bool {
    let p = e.publisher.to_lowercase();
    (p.contains("electronic arts") || p == "ea")
        && !e.name.to_lowercase().starts_with("ea app")
        && !e.location.is_empty()
        && Path::new(&e.location).join("__Installer").is_dir()
}

pub fn import_ea(images: &Path) -> Vec<AppInfo> {
    let out = installed_apps()
        .into_iter()
        .filter(ea_game)
        .filter_map(|e| {
            let exe = existing_exe(&e.icon)?;
            let mut info = game(format!("ea:{}", e.id), e.name, exe.clone(), "EA");
            info.dir = Some(e.location);
            info.icon = cache_icon(&exe, images);
            Some(info)
        })
        .collect();
    sorted(out)
}

// ---------------------------------------------------------------- Battle.net

/// Battle.net's launch code for a game, from the `--uid=` in its uninstall command.
pub fn battlenet_code(uninstall: &str) -> Option<&'static str> {
    let uid = uninstall.split("--uid=").nth(1)?.split(|c: char| c.is_whitespace() || c == '"').next()?;
    Some(match uid.to_lowercase().as_str() {
        "prometheus" => "Pro",
        "fenris" => "Fen",
        "osi" => "OSI",
        "diablo3" | "d3" => "D3",
        "s2" => "S2",
        "s1" => "S1",
        "hs_beta" => "WTCG",
        "heroes" => "Hero",
        "w3" => "W3",
        "wow" => "WoW",
        _ => return None,
    })
}

pub fn import_battlenet(images: &Path) -> Vec<AppInfo> {
    let out = installed_apps()
        .into_iter()
        .filter(|e| e.publisher.starts_with("Blizzard") && !e.name.starts_with("Battle.net") && !e.location.is_empty())
        .filter_map(|e| {
            let exe = existing_exe(&e.icon);
            let target = match battlenet_code(&e.uninstall) {
                Some(code) => format!("battlenet://{code}"),
                None => exe.clone()?,
            };
            let mut info = game(format!("battlenet:{}", e.id), e.name, target, "Battle.net");
            info.dir = Some(e.location);
            info.icon = exe.and_then(|x| cache_icon(&x, images));
            Some(info)
        })
        .collect();
    sorted(out)
}

// ---------------------------------------------------------------- itch.io

#[derive(Deserialize)]
struct Receipt {
    game: ItchGame,
}
#[derive(Deserialize)]
struct ItchGame {
    id: u64,
    title: String,
}

fn find_game_exe(dir: &Path, depth: u32) -> Option<PathBuf> {
    let skip = ["unins", "crash", "setup", "redist", "vc_", "dxsetup", "launcherhelper"];
    let entries: Vec<PathBuf> = fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).collect();
    let exe = entries.iter().find(|p| {
        let n = p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        n.ends_with(".exe") && !skip.iter().any(|s| n.contains(s))
    });
    if exe.is_some() || depth == 0 {
        return exe.cloned();
    }
    entries.iter().filter(|p| p.is_dir() && !p.ends_with(".itch")).find_map(|d| find_game_exe(d, depth - 1))
}

pub fn read_itch_receipt(gz: &[u8]) -> Option<(u64, String)> {
    let mut text = String::new();
    flate2::read::GzDecoder::new(gz).read_to_string(&mut text).ok()?;
    let r: Receipt = serde_json::from_str(&text).ok()?;
    Some((r.game.id, r.game.title))
}

pub fn import_itch(images: &Path) -> Vec<AppInfo> {
    let Ok(appdata) = std::env::var("APPDATA") else { return vec![] };
    let Ok(entries) = fs::read_dir(PathBuf::from(appdata).join("itch").join("apps")) else { return vec![] };
    let mut out = vec![];
    for dir in entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()) {
        let Ok(gz) = fs::read(dir.join(".itch").join("receipt.json.gz")) else { continue };
        let Some((id, title)) = read_itch_receipt(&gz) else { continue };
        let Some(exe) = find_game_exe(&dir, 2) else { continue };
        let exe = exe.to_string_lossy().into_owned();
        let mut info = game(format!("itch:{id}"), title, exe.clone(), "itch.io");
        info.dir = Some(dir.to_string_lossy().into_owned());
        info.icon = cache_icon(&exe, images);
        out.push(info);
    }
    sorted(out)
}

// ---------------------------------------------------------------- Xbox app and Start menu

#[derive(Deserialize, Default)]
struct StartData {
    #[serde(default)]
    games: Vec<XboxPackage>,
    #[serde(default)]
    apps: Vec<StartApp>,
}
#[derive(Deserialize)]
struct XboxPackage {
    pfn: String,
    dir: String,
}
#[derive(Deserialize, Clone)]
pub struct StartApp {
    pub name: String,
    pub id: String,
}

/// Asks PowerShell for the Start menu list and for installed Xbox (PC Game Pass) games,
/// which are the Store packages that carry a MicrosoftGame.config.
fn start_data() -> StartData {
    const SCRIPT: &str = r#"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$games = @(Get-AppxPackage | Where-Object { $_.InstallLocation -and (Test-Path -LiteralPath (Join-Path $_.InstallLocation 'MicrosoftGame.config')) } |
  ForEach-Object { @{ pfn = $_.PackageFamilyName; dir = $_.InstallLocation } })
$apps = @(Get-StartApps | ForEach-Object { @{ name = $_.Name; id = $_.AppID } })
@{ games = $games; apps = $apps } | ConvertTo-Json -Depth 4 -Compress
"#;
    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SCRIPT])
        .creation_flags(NO_WINDOW)
        .output();
    out.ok()
        .and_then(|o| serde_json::from_slice::<StartData>(o.stdout.trim_ascii()).ok())
        .unwrap_or_default()
}

/// A Start menu app id as something to open: a real file path when the id is one
/// ("{known folder id}\path\app.exe" or "C:\path\app.exe"), else the AppsFolder link.
pub fn start_target(id: &str) -> String {
    let path = if id.starts_with('{') {
        id.split_once('}').and_then(|(guid, rest)| win::known_folder(guid).map(|base| format!("{base}{rest}")))
    } else if id.len() > 2 && &id[1..3] == ":\\" {
        Some(id.to_string())
    } else {
        None
    };
    path.filter(|p| Path::new(p).exists()).unwrap_or_else(|| format!("shell:AppsFolder\\{id}"))
}

/// Start menu entries that are not apps: help files, websites, uninstallers.
pub fn start_junk(app: &StartApp) -> bool {
    let n = app.name.to_lowercase();
    let id = app.id.to_lowercase();
    ["uninstall", "desinstalar", "readme", "read me", "leia-me", "help", "ajuda", "documentation", "release notes", "website", "manual"]
        .iter()
        .any(|w| n.contains(w))
        || id.starts_with("http")
        || [".txt", ".pdf", ".html", ".htm", ".chm", ".url"].iter().any(|e| id.ends_with(e))
}

fn xbox_games(data: &StartData, images: &Path) -> Vec<AppInfo> {
    let mut out = vec![];
    for pkg in &data.games {
        let prefix = format!("{}!", pkg.pfn);
        let Some(app) = data.apps.iter().find(|a| a.id.starts_with(&prefix)) else { continue };
        let target = format!("shell:AppsFolder\\{}", app.id);
        let mut info = game(format!("xbox:{}", pkg.pfn), app.name.clone(), target.clone(), "Xbox");
        info.dir = Some(pkg.dir.clone());
        info.icon = cache_icon(&target, images);
        out.push(info);
    }
    sorted(out)
}

pub fn import_xbox(images: &Path) -> Vec<AppInfo> {
    xbox_games(&start_data(), images)
}

pub fn import_start(images: &Path) -> Vec<AppInfo> {
    let data = start_data();
    let games: HashSet<String> = data.games.iter().map(|g| format!("{}!", g.pfn)).collect();
    let mut seen = HashSet::new();
    let out = data
        .apps
        .iter()
        .filter(|a| !start_junk(a) && !games.iter().any(|g| a.id.starts_with(g.as_str())))
        .filter(|a| seen.insert(a.id.to_lowercase()))
        .map(|a| {
            let target = start_target(&a.id);
            let key = if target.starts_with("shell:") { format!("start:{}", a.id.to_lowercase()) } else { format!("path:{}", target.to_lowercase()) };
            AppInfo {
                key,
                name: a.name.clone(),
                icon: cache_icon(&target, images),
                target,
                kind: "app".into(),
                ..Default::default()
            }
        })
        .collect();
    sorted(out)
}

pub fn import(store: &str, images: &Path) -> Result<Vec<AppInfo>, String> {
    Ok(match store {
        "steam" => import::import_steam(images),
        "epic" => import::import_epic(images),
        "gog" => import_gog(images),
        "ea" => import_ea(images),
        "ubisoft" => import_ubisoft(images),
        "battlenet" => import_battlenet(images),
        "itch" => import_itch(images),
        "xbox" => import_xbox(images),
        "start" => import_start(images),
        _ => return Err(format!("unknown store {store}")),
    })
}

// ---------------------------------------------------------------- missing items

/// True when an item clearly points at something that is no longer on this PC.
/// Things that cannot be checked (websites, Store apps) are never reported.
pub fn is_missing(item: &WatchItem) -> bool {
    let key = item.key.as_deref().unwrap_or("");
    let t = item.target.trim();
    if let Some(id) = key.strip_prefix("steam:") {
        if t.starts_with("steam://") {
            return import::steam_root().is_none() || import::steam_install_dir(id).is_none();
        }
    }
    if let Some(app) = key.strip_prefix("epic:") {
        if t.starts_with("com.epicgames.launcher://") {
            return import::epic_install_dir(app).is_none_or(|d| !d.is_dir());
        }
    }
    if let Some(rom) = item.rom.as_deref().filter(|r| !r.is_empty() && !r.starts_with("\\\\")) {
        if !Path::new(rom).exists() {
            return true;
        }
    }
    if let Some(dir) = item.dir.as_deref().filter(|d| !d.is_empty()) {
        if !Path::new(dir).is_dir() {
            return true;
        }
    }
    let is_path = t.len() > 2 && (&t[1..3] == ":\\" || &t[1..3] == ":/" || t.starts_with("\\\\"));
    // Network paths may just be offline, so only local ones count.
    is_path && !t.starts_with("\\\\") && !Path::new(t).exists()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn reads_display_icon_paths() {
        assert_eq!(icon_path("\"C:\\Games\\X\\x.exe\",0"), "C:\\Games\\X\\x.exe");
        assert_eq!(icon_path("C:\\Games\\X\\x.exe,-101"), "C:\\Games\\X\\x.exe");
        assert_eq!(icon_path("C:\\Games\\X, Y\\x.exe"), "C:\\Games\\X, Y\\x.exe");
    }

    #[test]
    fn knows_battlenet_launch_codes() {
        let u = "\"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe\" --lang=enUS --uid=prometheus --displayname=\"Overwatch\"";
        assert_eq!(battlenet_code(u), Some("Pro"));
        assert_eq!(battlenet_code("x --uid=something_new"), None);
        assert_eq!(battlenet_code("no uid here"), None);
    }

    #[test]
    fn reads_itch_receipts() {
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        gz.write_all(br#"{"game":{"id":42,"title":"A Short Hike","coverUrl":"x"},"files":[]}"#).unwrap();
        assert_eq!(read_itch_receipt(&gz.finish().unwrap()), Some((42, "A Short Hike".into())));
        assert_eq!(read_itch_receipt(b"not gzip"), None);
    }

    #[test]
    fn turns_start_menu_ids_into_targets() {
        assert_eq!(start_target("Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"), "shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App");
        let sys = std::env::var("WINDIR").unwrap() + "\\notepad.exe";
        assert_eq!(start_target(&sys), sys);
        // {F38BF404-1D43-42F2-9305-67DE0B28FC23} is the Windows folder.
        let via_known = start_target("{F38BF404-1D43-42F2-9305-67DE0B28FC23}\\notepad.exe");
        assert!(via_known.to_lowercase().ends_with("\\windows\\notepad.exe"), "{via_known}");
    }

    #[test]
    fn skips_start_menu_junk() {
        let app = |name: &str, id: &str| StartApp { name: name.into(), id: id.into() };
        assert!(start_junk(&app("Uninstall Foo", "C:\\Foo\\unins000.exe")));
        assert!(start_junk(&app("Foo Website", "https://foo.example")));
        assert!(start_junk(&app("Read me", "C:\\Foo\\readme.txt")));
        assert!(!start_junk(&app("Foo", "C:\\Foo\\foo.exe")));
    }

    #[test]
    fn reports_missing_files_only_when_sure() {
        let item = |target: &str, dir: Option<&str>| WatchItem { id: "x".into(), target: target.into(), key: None, dir: dir.map(String::from), rom: None };
        assert!(is_missing(&item("C:\\definitely\\not\\here.exe", None)));
        assert!(!is_missing(&item(&std::env::current_exe().unwrap().to_string_lossy(), None)));
        assert!(!is_missing(&item("https://example.com", None)));
        assert!(!is_missing(&item("shell:AppsFolder\\Some.App!App", None)));
        assert!(!is_missing(&item("\\\\nas\\share\\tool.exe", None)));
        assert!(is_missing(&item("uplay://launch/1/0", Some("C:\\definitely\\not\\here"))));
    }
}

