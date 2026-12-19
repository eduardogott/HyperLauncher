//! Which launcher items are running right now, how long games have been played, and
//! bringing an already open game or app to the front instead of starting it twice.
//!
//! Each item is matched by where its program lives: the exe itself (for a program or a
//! shortcut to one) or the install folder (for store games, whose real exe is unknown).

use std::collections::{HashMap, HashSet};
use std::mem::size_of;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use windows::core::{BOOL, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindow, GetWindowRect, GetWindowTextLengthW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    SetForegroundWindow, ShowWindow, GW_OWNER, SW_RESTORE,
};

use crate::{import, win};

/// What the page sends for each item it wants watched.
#[derive(Deserialize, Clone)]
pub struct WatchItem {
    pub id: String,
    pub target: String,
    pub key: Option<String>,
    pub dir: Option<String>,
    /// For games run by an emulator: the game file.
    #[serde(default)]
    pub rom: Option<String>,
}

#[derive(Serialize, Clone)]
struct Played {
    id: String,
    seconds: u64,
}

/// Lowercased paths to compare running programs against: an exe path, or a folder ending in '\'.
#[derive(Default)]
struct Watched {
    items: Vec<(String, Vec<String>)>,
}

#[derive(Clone, Default)]
pub struct Watcher {
    watched: Arc<Mutex<Watched>>,
    running: Arc<Mutex<HashMap<String, Vec<u32>>>>,
}

fn norm(p: &str) -> String {
    p.replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

/// A folder is only useful if it is specific: "C:\" or "C:\Program Files" would match everything.
fn specific_dir(dir: &str) -> Option<String> {
    let d = norm(dir);
    let parts = d.split('\\').filter(|s| !s.is_empty()).count();
    let broad = ["program files", "program files (x86)", "windows", "users", "programdata"];
    let last = d.rsplit('\\').next().unwrap_or("");
    (parts >= 2 && !(parts == 2 && broad.contains(&last))).then(|| d + "\\")
}

/// Where an item's program lives, as paths for `is_match`.
pub fn watch_paths(item: &WatchItem) -> Vec<String> {
    let mut out = vec![];
    if let Some(d) = item.dir.as_deref().filter(|d| !d.is_empty()).and_then(specific_dir) {
        out.push(d);
    }
    let key = item.key.as_deref().unwrap_or("");
    if out.is_empty() {
        let found = if let Some(id) = key.strip_prefix("steam:") {
            import::steam_install_dir(id)
        } else if let Some(app) = key.strip_prefix("epic:") {
            import::epic_install_dir(app)
        } else {
            None
        };
        if let Some(d) = found.and_then(|d| specific_dir(&d.to_string_lossy())) {
            out.push(d);
        }
    }
    let target = item.target.trim();
    let lower = target.to_lowercase();
    if lower.ends_with(".exe") && Path::new(target).is_file() {
        out.push(norm(target));
    } else if lower.ends_with(".lnk") {
        if let Some(exe) = win::lnk_target(target).filter(|t| t.to_lowercase().ends_with(".exe")) {
            out.push(norm(&exe));
        }
    }
    out
}

/// True if a program at `exe` (lowercased) belongs to an item watched at `paths`.
pub fn is_match(exe: &str, paths: &[String]) -> bool {
    paths.iter().any(|p| if p.ends_with('\\') { exe.starts_with(p.as_str()) } else { exe == p })
}

fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let r = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        r.ok()?;
        Some(String::from_utf16_lossy(&buf[..len as usize]).to_lowercase())
    }
}

fn process_ids() -> Vec<u32> {
    let mut out = vec![];
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        if Process32FirstW(snap, &mut e).is_ok() {
            loop {
                if e.th32ProcessID > 4 {
                    out.push(e.th32ProcessID);
                }
                if Process32NextW(snap, &mut e).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    out
}

/// True if a program with one of these file names (lowercase) is running.
pub fn is_running_named(names: &[&str]) -> bool {
    let mut out = false;
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return false };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        if Process32FirstW(snap, &mut e).is_ok() {
            loop {
                let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
                let name = String::from_utf16_lossy(&e.szExeFile[..len]).to_lowercase();
                if names.contains(&name.as_str()) {
                    out = true;
                    break;
                }
                if Process32NextW(snap, &mut e).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    out
}

impl Watcher {
    pub fn set(&self, items: Vec<WatchItem>) {
        let items = items
            .into_iter()
            .map(|i| {
                let paths = watch_paths(&i);
                (i.id, paths)
            })
            .filter(|(_, p)| !p.is_empty())
            .collect();
        self.watched.lock().unwrap().items = items;
    }

    /// Brings a running item's main window to the front. False if none was found.
    pub fn focus(&self, id: &str) -> bool {
        let pids = self.running.lock().unwrap().get(id).cloned().unwrap_or_default();
        !pids.is_empty() && focus_window_of(&pids)
    }

    pub fn start(&self, app: AppHandle) {
        let me = self.clone();
        thread::spawn(move || {
            let mut paths: HashMap<u32, Option<String>> = HashMap::new(); // pid -> exe, so each is asked once
            let mut last_running: HashSet<String> = HashSet::new();
            let mut pending: HashMap<String, f64> = HashMap::new(); // seconds played, not yet reported
            let mut last_tick = Instant::now();
            let mut last_report = Instant::now();

            loop {
                let pids = process_ids();
                let alive: HashSet<u32> = pids.iter().copied().collect();
                paths.retain(|pid, _| alive.contains(pid));
                for pid in &pids {
                    paths.entry(*pid).or_insert_with(|| process_path(*pid));
                }

                let mut running: HashMap<String, Vec<u32>> = HashMap::new();
                {
                    let watched = me.watched.lock().unwrap();
                    for (pid, exe) in &paths {
                        let Some(exe) = exe else { continue };
                        for (id, p) in &watched.items {
                            if is_match(exe, p) {
                                running.entry(id.clone()).or_default().push(*pid);
                            }
                        }
                    }
                }

                let elapsed = last_tick.elapsed().as_secs_f64();
                last_tick = Instant::now();
                for id in running.keys() {
                    if last_running.contains(id) {
                        *pending.entry(id.clone()).or_default() += elapsed;
                    }
                }

                let now_running: HashSet<String> = running.keys().cloned().collect();
                let stopped: Vec<String> = last_running.difference(&now_running).cloned().collect();
                if now_running != last_running {
                    let mut list: Vec<&String> = now_running.iter().collect();
                    list.sort();
                    let _ = app.emit("running", list);
                }
                *me.running.lock().unwrap() = running;

                // Report play time when something closes, and every minute while it runs.
                let report_all = last_report.elapsed() > Duration::from_secs(60);
                let done: Vec<Played> = pending
                    .iter()
                    .filter(|(id, s)| **s >= 1.0 && (report_all || stopped.contains(id)))
                    .map(|(id, s)| Played { id: id.clone(), seconds: *s as u64 })
                    .collect();
                for p in &done {
                    if let Some(s) = pending.get_mut(&p.id) {
                        *s -= p.seconds as f64;
                    }
                }
                pending.retain(|id, s| *s > 0.0 && now_running.contains(id));
                if !done.is_empty() {
                    let _ = app.emit("playtime", done);
                }
                if report_all {
                    last_report = Instant::now();
                }
                last_running = now_running;
                thread::sleep(Duration::from_secs(3));
            }
        });
    }
}

struct Search {
    pids: Vec<u32>,
    best: Option<(HWND, i64)>,
}

unsafe extern "system" fn each_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let s = &mut *(lparam.0 as *mut Search);
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if !s.pids.contains(&pid) || !IsWindowVisible(hwnd).as_bool() || GetWindowTextLengthW(hwnd) == 0 {
        return true.into();
    }
    if GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid()) {
        return true.into(); // dialogs and tool windows belong to a main window
    }
    let mut r = RECT::default();
    let _ = GetWindowRect(hwnd, &mut r);
    let area = ((r.right - r.left) as i64 * (r.bottom - r.top) as i64).max(1);
    if s.best.is_none_or(|(_, a)| area > a) {
        s.best = Some((hwnd, area));
    }
    true.into()
}

fn focus_window_of(pids: &[u32]) -> bool {
    let mut s = Search { pids: pids.to_vec(), best: None };
    unsafe {
        let _ = EnumWindows(Some(each_window), LPARAM(&mut s as *mut Search as isize));
        let Some((hwnd, _)) = s.best else { return false };
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        SetForegroundWindow(hwnd).as_bool()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_exe_or_anything_inside_a_folder() {
        let paths = vec!["c:\\games\\elden ring\\".to_string(), "c:\\tools\\code.exe".to_string()];
        assert!(is_match("c:\\games\\elden ring\\game\\eldenring.exe", &paths));
        assert!(is_match("c:\\tools\\code.exe", &paths));
        assert!(!is_match("c:\\tools\\code-helper.exe", &paths));
        assert!(!is_match("c:\\games\\elden ring 2\\x.exe", &paths), "folder names must match whole");
    }

    #[test]
    fn ignores_folders_that_would_match_everything() {
        assert_eq!(specific_dir("C:\\"), None);
        assert_eq!(specific_dir("C:\\Program Files"), None);
        assert_eq!(specific_dir("D:/Games/Hades"), Some("d:\\games\\hades\\".into()));
        assert_eq!(specific_dir("C:\\Program Files\\Epic Games\\Fortnite\\"), Some("c:\\program files\\epic games\\fortnite\\".into()));
    }

    #[test]
    fn watches_install_folder_and_exe() {
        let item = WatchItem { id: "a".into(), target: "steam://rungameid/1".into(), key: Some("steam:1".into()), dir: Some("D:\\SteamLibrary\\steamapps\\common\\Hades".into()), rom: None };
        assert_eq!(watch_paths(&item), vec!["d:\\steamlibrary\\steamapps\\common\\hades\\".to_string()]);
        let exe = std::env::current_exe().unwrap();
        let item = WatchItem { id: "b".into(), target: exe.to_string_lossy().into_owned(), key: None, dir: None, rom: None };
        assert_eq!(watch_paths(&item), vec![exe.to_string_lossy().to_lowercase()]);
    }
}
