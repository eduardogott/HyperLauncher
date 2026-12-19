// Hide the console window in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backup;
mod details;
mod gamepad;
mod import;
mod log;
mod media;
mod procs;
mod roms;
mod sgdb;
mod status;
mod stores;
mod win;

use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use serde_json::Value;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Monitor, Position, Size, WebviewWindow, WindowEvent, Wry};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

use gamepad::GamepadSettings;
use import::AppInfo;
use procs::{WatchItem, Watcher};

const DEFAULT_HOTKEY: &str = "Ctrl+Alt+Space";

#[derive(Serialize, Clone)]
struct HotkeyStatus {
    hotkey: String,
    ok: bool,
}

struct HotkeyState(Mutex<HotkeyStatus>);
struct TrayItems {
    open: MenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
    quit: MenuItem<Wry>,
}

/// Where the launcher opens: "mouse", "primary", or a monitor's name.
struct MonitorChoice(Mutex<String>);

#[derive(Serialize)]
struct MonitorInfo {
    name: String,
    width: u32,
    height: u32,
    primary: bool,
}

#[derive(Serialize)]
struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

// ---------------------------------------------------------------- window

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn cursor_monitor(app: &AppHandle, monitors: &[Monitor]) -> Option<Monitor> {
    let cursor = app.cursor_position().ok()?;
    monitors
        .iter()
        .find(|m| {
            let (p, s) = (m.position(), m.size());
            cursor.x >= p.x as f64
                && cursor.x < p.x as f64 + s.width as f64
                && cursor.y >= p.y as f64
                && cursor.y < p.y as f64 + s.height as f64
        })
        .cloned()
}

/// Covers the whole monitor picked in Settings (by default the one the mouse is on).
fn fit_to_monitor(app: &AppHandle, w: &WebviewWindow) {
    let Ok(monitors) = w.available_monitors() else { return };
    let choice = app.state::<MonitorChoice>().0.lock().unwrap().clone();
    let picked = match choice.as_str() {
        "mouse" => None,
        "primary" => w.primary_monitor().ok().flatten(),
        name => monitors.iter().find(|m| m.name().is_some_and(|n| n == name)).cloned(),
    };
    if let Some(m) = picked.or_else(|| cursor_monitor(app, &monitors)).or_else(|| monitors.first().cloned()) {
        let _ = w.set_position(Position::Physical(*m.position()));
        let _ = w.set_size(Size::Physical(*m.size()));
    }
}

/// While hidden, WebView2 is asked to give back as much memory as it can.
fn low_memory(w: &WebviewWindow, low: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::Interface;
    let _ = w.with_webview(move |wv| unsafe {
        let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
        if let Ok(c) = wv.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_19>()) {
            let _ = c.SetMemoryUsageTargetLevel(level);
        }
    });
}

fn show_launcher(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    low_memory(&w, false);
    fit_to_monitor(app, &w);
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
    let _ = w.emit("launcher-shown", ());
}

fn hide_window(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.hide();
        let _ = w.emit("launcher-hidden", ());
        low_memory(&w, true);
    }
}

/// Keyboard shortcut and tray: a visible but unfocused launcher is brought forward, not hidden.
fn toggle_launcher(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) {
        hide_window(app);
    } else {
        show_launcher(app);
    }
}

/// Controller combo: Windows may refuse to give the window focus, so only visibility counts.
pub fn toggle_visible(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    if w.is_visible().unwrap_or(false) {
        hide_window(app);
    } else {
        show_launcher(app);
    }
}

// ---------------------------------------------------------------- config & paths

fn config_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("config.json"))
}

fn images_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("images");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn read_config(app: &AppHandle) -> Option<Value> {
    let text = fs::read_to_string(config_path(app)?).ok()?;
    serde_json::from_str(&text).ok()
}

// ---------------------------------------------------------------- hotkey

fn register_hotkey(app: &AppHandle, hotkey: &str) -> Result<(), String> {
    let shortcut: Shortcut = hotkey.parse().map_err(|_| format!("hotkey_invalid|{hotkey}"))?;
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    gs.register(shortcut).map_err(|_| format!("hotkey_taken|{hotkey}"))
}

// ---------------------------------------------------------------- commands

#[tauri::command]
fn load_config(app: AppHandle) -> Option<Value> {
    read_config(&app)
}

#[tauri::command]
fn save_config(app: AppHandle, config: Value) -> Result<(), String> {
    let path = config_path(&app).ok_or("no config folder")?;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

#[tauri::command]
fn launch(target: String, args: Option<String>, work_dir: Option<String>, admin: Option<bool>) -> Result<(), String> {
    log::check(&format!("launch {target}"), win::shell_open(&target, args.as_deref(), work_dir.as_deref(), admin.unwrap_or(false)))
}

// ---------------------------------------------------------------- Send to

/// Files sent to HyperLauncher when it was not running yet, picked up by the page once it loads.
struct SentFiles(Mutex<Vec<String>>);

/// The paths after "--add" (Explorer adds the files it sends after the shortcut's own arguments).
fn sent_files(argv: &[String]) -> Vec<String> {
    match argv.iter().position(|a| a == SEND_TO_ARG) {
        Some(i) => argv[i + 1..].iter().filter(|a| !a.starts_with("--")).cloned().collect(),
        None => vec![],
    }
}

const SEND_TO_ARG: &str = "--add";

/// %APPDATA%\Microsoft\Windows\SendTo\HyperLauncher.lnk
fn send_to_link() -> Option<std::path::PathBuf> {
    win::known_folder("{8983036C-27C0-404B-8F08-102D10DCFD74}").map(|d| std::path::Path::new(&d).join("HyperLauncher.lnk"))
}

#[tauri::command]
fn take_sent_files(state: tauri::State<SentFiles>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

#[tauri::command]
fn get_send_to() -> bool {
    send_to_link().is_some_and(|p| p.exists())
}

/// Adds or removes "HyperLauncher" in Explorer's Send to menu. Rewritten on every start, so it
/// follows the program if it moves.
#[tauri::command]
fn set_send_to(enabled: bool) -> Result<(), String> {
    let link = send_to_link().ok_or("not_found|SendTo")?;
    if !enabled {
        return match std::fs::remove_file(&link) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    // A development build only runs under `tauri dev`: leave the menu entry to the installed copy.
    if cfg!(debug_assertions) {
        return Ok(());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    log::check("send to", win::make_shortcut(&link, &exe.to_string_lossy(), SEND_TO_ARG, "Add to HyperLauncher"))
}

/// Settings → search for devices: everything that could report a battery, and why it does not.
#[tauri::command]
async fn probe_devices() -> Result<status::Probe, String> {
    tauri::async_runtime::spawn_blocking(status::probe).await.map_err(|e| e.to_string())
}

/// Volume, network, batteries and whether Discord is open, for the top bar.
#[tauri::command]
async fn get_status() -> Result<status::Status, String> {
    tauri::async_runtime::spawn_blocking(status::get).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_volume(level: f32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || status::set_volume(level)).await.map_err(|e| e.to_string())?
}

/// Mutes the speakers, or the microphone with `mic`.
#[tauri::command]
async fn set_mute(mic: bool, muted: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || status::set_mute(mic, muted)).await.map_err(|e| e.to_string())?
}

/// Presses a key combination (for Discord's mute and deafen keybinds).
#[tauri::command]
async fn send_keys(keys: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || log::check("send_keys", status::send_keys(&keys)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn now_playing(app: AppHandle) -> Result<Option<media::Media>, String> {
    let dir = images_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || media::now_playing(&dir)).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn media_action(action: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || media::action(&action)).await.map_err(|e| e.to_string())?
}

/// Game files for an emulator: everything in `dir` with one of the extensions.
#[tauri::command]
async fn scan_roms(dir: String, exts: Vec<String>) -> Result<Vec<roms::Rom>, String> {
    tauri::async_runtime::spawn_blocking(move || log::check("scan_roms", roms::scan(&PathBuf::from(dir), &exts)))
        .await
        .map_err(|e| e.to_string())?
}

/// Description, screenshots and trailers of a Steam game.
#[tauri::command]
async fn game_details(app: AppHandle, appid: String, lang: String) -> Result<Value, String> {
    let dir = images_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || details::steam(&appid, &lang, &dir)).await.map_err(|e| e.to_string())?
}

/// Light or dark glass behind the page.
#[tauri::command]
fn set_theme(app: AppHandle, light: bool) {
    if let Some(w) = main_window(&app) {
        let _ = w.set_theme(Some(if light { tauri::Theme::Light } else { tauri::Theme::Dark }));
    }
}

/// Errors from the page, so they end up in the log too.
#[tauri::command]
fn log_page(level: String, message: String) {
    log::write(if level == "error" { "page-error" } else { "page" }, &message);
}

#[tauri::command]
fn open_logs() -> Result<(), String> {
    let dir = log::dir().ok_or("no log folder")?;
    Command::new("explorer").arg(dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn windows_version() -> String {
    let key = winreg::RegKey::predef(winreg::enums::HKEY_LOCAL_MACHINE).open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
    let Ok(k) = key else { return "?".into() };
    let get = |n: &str| k.get_value::<String, _>(n).unwrap_or_default();
    let build: u32 = get("CurrentBuild").parse().unwrap_or(0);
    let ubr: u32 = k.get_value("UBR").unwrap_or(0);
    // Windows 11 still calls itself Windows 10 here.
    let name = get("ProductName").replace("Windows 10", if build >= 22000 { "Windows 11" } else { "Windows 10" });
    format!("{name} {} (build {build}.{ubr})", get("DisplayVersion"))
}

/// Text for "Copy diagnostic information": versions, screens, devices and the end of the log.
#[tauri::command]
async fn diagnostics(app: AppHandle, extra: String) -> Result<String, String> {
    let monitors: Vec<String> =
        list_monitors(app.clone()).iter().map(|m| format!("{} {}x{}{}", m.name, m.width, m.height, if m.primary { " (main)" } else { "" })).collect();
    let st = tauri::async_runtime::spawn_blocking(status::get).await.map_err(|e| e.to_string())?;
    let devices: Vec<String> = st.devices.iter().map(|d| format!("{} ({}) {:?}%", d.name, d.kind, d.percent)).collect();
    Ok(format!(
        "HyperLauncher {}\n{}\nWebView2 {}\nMonitors: {}\nDevices: {}\nNetwork: {}\n{}\n\n--- log ---\n{}",
        app.package_info().version,
        windows_version(),
        tauri::webview_version().unwrap_or_else(|_| "?".into()),
        monitors.join(", "),
        if devices.is_empty() { "none with a battery".into() } else { devices.join(", ") },
        st.net.kind,
        extra.trim(),
        log::tail(80),
    ))
}

#[tauri::command]
fn open_location(target: String) -> Result<(), String> {
    if !PathBuf::from(&target).exists() {
        return Err("not_file".into());
    }
    Command::new("explorer")
        .raw_arg(format!("/select,\"{target}\""))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn inspect_paths(app: AppHandle, paths: Vec<String>) -> Result<Vec<AppInfo>, String> {
    let dir = images_dir(&app)?;
    Ok(paths.iter().map(|p| import::inspect(p, &dir)).collect())
}

/// Installed games (or Start menu apps) from one store: steam, epic, gog, ea, ubisoft,
/// battlenet, itch, xbox or start.
#[tauri::command]
async fn import_store(app: AppHandle, store: String) -> Result<Vec<AppInfo>, String> {
    let dir = images_dir(&app)?;
    let what = format!("import {store}");
    let r = tauri::async_runtime::spawn_blocking(move || stores::import(&store, &dir)).await.map_err(|e| e.to_string())?;
    log::check(&what, r)
}

/// Ids of items whose program or game is no longer on this PC.
#[tauri::command]
async fn check_missing(items: Vec<WatchItem>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        items.iter().filter(|i| stores::is_missing(i)).map(|i| i.id.clone()).collect()
    })
    .await
    .map_err(|e| e.to_string())
}

/// The items to watch for running programs and play time.
#[tauri::command]
async fn set_watch(watcher: tauri::State<'_, Watcher>, items: Vec<WatchItem>) -> Result<(), String> {
    let w = watcher.inner().clone();
    tauri::async_runtime::spawn_blocking(move || w.set(items)).await.map_err(|e| e.to_string())
}

/// Brings an item that is already running to the front. False if it has no window to show.
#[tauri::command]
fn focus_app(watcher: tauri::State<Watcher>, id: String) -> bool {
    watcher.focus(&id)
}

#[tauri::command]
fn system_action(action: String) -> Result<(), String> {
    let run = |exe: &str, args: &[&str]| {
        Command::new(exe).args(args).creation_flags(0x0800_0000).spawn().map(|_| ()).map_err(|e| e.to_string())
    };
    match action.as_str() {
        "lock" => unsafe { windows::Win32::System::Shutdown::LockWorkStation() }.map_err(|e| e.to_string()),
        // .NET turns on the permission Windows wants before it lets a program put the PC to sleep.
        "sleep" => run(
            "powershell",
            &["-NoProfile", "-NonInteractive", "-Command",
              "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"],
        ),
        "shutdown" => run("shutdown", &["/s", "/t", "0"]),
        "restart" => run("shutdown", &["/r", "/t", "0"]),
        "signout" => run("shutdown", &["/l"]),
        _ => Err(format!("unknown action {action}")),
    }
}

#[tauri::command]
fn list_monitors(app: AppHandle) -> Vec<MonitorInfo> {
    let Some(w) = main_window(&app) else { return vec![] };
    let primary = w.primary_monitor().ok().flatten().and_then(|m| m.name().cloned());
    w.available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let name = m.name().cloned().unwrap_or_default();
            MonitorInfo {
                primary: primary.as_ref() == Some(&name),
                width: m.size().width,
                height: m.size().height,
                name,
            }
        })
        .collect()
}

#[tauri::command]
fn set_monitor_choice(state: tauri::State<MonitorChoice>, choice: String) {
    *state.0.lock().unwrap() = choice;
}

#[tauri::command]
async fn export_backup(app: AppHandle, path: String) -> Result<(), String> {
    let config = read_config(&app).ok_or("no settings saved yet")?;
    let dir = images_dir(&app)?;
    let r = tauri::async_runtime::spawn_blocking(move || backup::export(&config, &dir, &PathBuf::from(path)))
        .await
        .map_err(|e| e.to_string())?;
    log::check("export_backup", r)
}

/// Restores a backup: the current settings are kept as config.before-import.json.
#[tauri::command]
async fn import_backup(app: AppHandle, path: String) -> Result<(), String> {
    let dir = images_dir(&app)?;
    let config = tauri::async_runtime::spawn_blocking(move || backup::import(&PathBuf::from(path), &dir))
        .await
        .map_err(|e| e.to_string())
        .and_then(|r| log::check("import_backup", r))?;
    if let Some(current) = config_path(&app).filter(|p| p.exists()) {
        let _ = fs::copy(&current, current.with_file_name("config.before-import.json"));
    }
    save_config(app, config)
}

/// Copies an image the user picked into the launcher's image folder.
#[tauri::command]
fn import_image(app: AppHandle, path: String) -> Result<String, String> {
    let dir = images_dir(&app)?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    import::cache_image(&PathBuf::from(&path), &dir, &format!("custom-{stamp}")).ok_or_else(|| "image_read".into())
}

/// Downloads art from SteamGridDB. `target` lets Steam games be matched by app id.
#[tauri::command]
async fn sgdb_fetch(app: AppHandle, key: String, name: String, target: Option<String>) -> Result<sgdb::Art, String> {
    let dir = images_dir(&app)?;
    let appid = target.as_deref().and_then(import::steam_appid_from_url);
    let what = format!("sgdb {name}");
    let r = tauri::async_runtime::spawn_blocking(move || sgdb::fetch(&key, &name, appid.as_deref(), &dir))
        .await
        .map_err(|e| e.to_string())?;
    log::check(&what, r)
}

#[tauri::command]
fn get_hotkey(state: tauri::State<HotkeyState>) -> HotkeyStatus {
    state.0.lock().unwrap().clone()
}

#[tauri::command]
fn set_hotkey(app: AppHandle, state: tauri::State<HotkeyState>, hotkey: String) -> Result<HotkeyStatus, String> {
    let mut current = state.0.lock().unwrap();
    match register_hotkey(&app, &hotkey) {
        Ok(()) => {
            *current = HotkeyStatus { hotkey, ok: true };
            Ok(current.clone())
        }
        Err(e) => {
            let _ = register_hotkey(&app, &current.hotkey); // put the old one back
            Err(e)
        }
    }
}

fn sync_autostart_check(app: &AppHandle) {
    if let Some(t) = app.try_state::<TrayItems>() {
        let _ = t.autostart.set_checked(app.autolaunch().is_enabled().unwrap_or(false));
    }
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let al = app.autolaunch();
    let r = if enabled { al.enable() } else { al.disable() };
    sync_autostart_check(&app);
    r.map_err(|e| e.to_string())
}

/// Tray menu texts follow the language picked in the page.
#[tauri::command]
fn set_tray_language(app: AppHandle, lang: String) {
    let (open, autostart, quit) = tray_texts(&lang);
    if let Some(t) = app.try_state::<TrayItems>() {
        let _ = t.open.set_text(open);
        let _ = t.autostart.set_text(autostart);
        let _ = t.quit.set_text(quit);
    }
}

#[tauri::command]
fn set_gamepad_open(state: tauri::State<GamepadSettings>, enabled: bool) {
    state.open_combo.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn system_locale() -> Option<String> {
    win::user_locale()
}

/// Height of the launcher's monitor in Windows' scaled pixels, for automatic sizing.
#[tauri::command]
fn monitor_height(app: AppHandle) -> Option<f64> {
    let m = main_window(&app)?.current_monitor().ok()??;
    Some(m.size().height as f64 / m.scale_factor())
}

/// Scales the whole page, like the browser's zoom.
#[tauri::command]
fn set_zoom(app: AppHandle, scale: f64) -> Result<(), String> {
    let w = main_window(&app).ok_or("no window")?;
    w.set_zoom(scale.clamp(0.5, 3.0)).map_err(|e| e.to_string())
}

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| format!("update|{e}"))
        .map_err(|e| log::check::<()>("check_update", Err(e)).unwrap_err())?;
    Ok(update.map(|u| UpdateInfo { version: u.version.clone(), notes: u.body.clone() }))
}

/// Downloads and runs the new installer; the app closes and the installer reopens it.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| format!("update|{e}"))?
        .ok_or("update_none")?;
    log::info(&format!("installing update {}", update.version));
    let r = update.download_and_install(|_, _| {}, || {}).await.map_err(|e| format!("update|{e}"));
    log::check("install_update", r)?;
    app.restart();
}

#[tauri::command]
fn hide_launcher(app: AppHandle) {
    hide_window(&app);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

// ---------------------------------------------------------------- tray

fn tray_texts(lang: &str) -> (&'static str, &'static str, &'static str) {
    if lang.starts_with("pt") {
        ("Abrir o HyperLauncher", "Iniciar com o Windows", "Sair")
    } else {
        ("Open HyperLauncher", "Start with Windows", "Quit")
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let (open_t, autostart_t, quit_t) = tray_texts("en");
    let open = MenuItem::with_id(app, "open", open_t, true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        autostart_t,
        true,
        app.autolaunch().is_enabled().unwrap_or(false),
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", quit_t, true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open, &PredefinedMenuItem::separator(app)?, &autostart, &PredefinedMenuItem::separator(app)?, &quit],
    )?;
    app.manage(TrayItems { open, autostart, quit });

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("HyperLauncher")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_launcher(app),
            "autostart" => {
                let al = app.autolaunch();
                let _ = if al.is_enabled().unwrap_or(false) { al.disable() } else { al.enable() };
                sync_autostart_check(app);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                toggle_launcher(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

// ---------------------------------------------------------------- main

fn main() {
    let gamepad_settings = GamepadSettings { open_combo: Arc::new(AtomicBool::new(true)) };
    let watcher = Watcher::default();

    tauri::Builder::default()
        // Must be first: a second copy (e.g. the pinned taskbar icon) just shows this one.
        // Files sent with Explorer's "Send to" arrive here as the second copy's arguments.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            show_launcher(app);
            let files = sent_files(&argv);
            if !files.is_empty() {
                let _ = app.emit("files-sent", files);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_launcher(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(HotkeyState(Mutex::new(HotkeyStatus { hotkey: DEFAULT_HOTKEY.into(), ok: false })))
        .manage(gamepad_settings.clone())
        .manage(watcher.clone())
        .manage(MonitorChoice(Mutex::new("mouse".into())))
        .manage(SentFiles(Mutex::new(sent_files(&std::env::args().collect::<Vec<_>>()))))
        .setup(move |app| {
            let handle = app.handle().clone();
            if let Ok(dir) = handle.path().app_local_data_dir() {
                log::init(dir.join("logs"));
            }
            log::info(&format!("HyperLauncher {} started", handle.package_info().version));
            let config = read_config(&handle);
            if config.as_ref().and_then(|c| c.get("theme")).and_then(|v| v.as_str()) == Some("light") {
                set_theme(handle.clone(), true);
            }

            let hotkey = config
                .as_ref()
                .and_then(|c| c.get("hotkey").and_then(|h| h.as_str()).map(String::from))
                .unwrap_or_else(|| DEFAULT_HOTKEY.into());
            let ok = log::check("hotkey", register_hotkey(&handle, &hotkey)).is_ok();
            *handle.state::<HotkeyState>().0.lock().unwrap() = HotkeyStatus { hotkey, ok };

            let combo = config.as_ref().and_then(|c| c.get("gamepadOpen")).and_then(|v| v.as_bool()).unwrap_or(true);
            gamepad_settings.open_combo.store(combo, Ordering::Relaxed);
            gamepad::start(handle.clone(), gamepad_settings.clone());
            watcher.start(handle.clone());

            if let Some(m) = config.as_ref().and_then(|c| c.get("monitor")).and_then(|v| v.as_str()) {
                *handle.state::<MonitorChoice>().0.lock().unwrap() = m.to_string();
            }

            build_tray(&handle)?;

            // Started by Windows at sign-in: stay in the tray until called.
            if !std::env::args().any(|a| a == "--hidden") {
                show_launcher(&handle);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Alt+F4 hides instead of quitting; Quit lives in the tray menu.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                hide_window(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_config,
            save_config,
            launch,
            open_location,
            inspect_paths,
            import_store,
            check_missing,
            set_watch,
            focus_app,
            system_action,
            list_monitors,
            set_monitor_choice,
            export_backup,
            import_backup,
            import_image,
            sgdb_fetch,
            get_hotkey,
            set_hotkey,
            get_autostart,
            set_autostart,
            set_tray_language,
            set_gamepad_open,
            set_zoom,
            monitor_height,
            system_locale,
            check_update,
            install_update,
            hide_launcher,
            quit_app,
            get_status,
            take_sent_files,
            get_send_to,
            set_send_to,
            probe_devices,
            set_volume,
            set_mute,
            send_keys,
            now_playing,
            media_action,
            scan_roms,
            game_details,
            set_theme,
            log_page,
            open_logs,
            diagnostics,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the launcher");
}

#[cfg(test)]
mod tests {
    use super::sent_files;

    #[test]
    fn reads_files_sent_from_explorer() {
        let argv = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(sent_files(&argv(&["hl.exe", "--add", "C:\\Games\\a.exe", "C:\\b.lnk"])), ["C:\\Games\\a.exe", "C:\\b.lnk"]);
        assert!(sent_files(&argv(&["hl.exe"])).is_empty());
        assert!(sent_files(&argv(&["hl.exe", "--hidden"])).is_empty());
    }
}
