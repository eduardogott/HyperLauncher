//! A small log file in %LOCALAPPDATA%\app.hyperlauncher.desktop\logs, for finding out what
//! went wrong. It is kept under 1 MB: the older half moves to hyperlauncher.old.log.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use windows::Win32::System::SystemInformation::GetLocalTime;

static FILE: Mutex<Option<PathBuf>> = Mutex::new(None);
const MAX: u64 = 1024 * 1024;

pub fn init(dir: PathBuf) {
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("hyperlauncher.log");
    if fs::metadata(&path).map(|m| m.len() > MAX).unwrap_or(false) {
        let _ = fs::rename(&path, dir.join("hyperlauncher.old.log"));
    }
    *FILE.lock().unwrap() = Some(path);
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        write("panic", &info.to_string());
        previous(info);
    }));
}

pub fn dir() -> Option<PathBuf> {
    FILE.lock().ok()?.as_ref()?.parent().map(|p| p.to_path_buf())
}

fn stamp() -> String {
    let t = unsafe { GetLocalTime() };
    format!("{:04}-{:02}-{:02} {:02}:{:02}:{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond)
}

/// One line per entry; line breaks inside a message are kept on the same line.
pub fn line(level: &str, msg: &str) -> String {
    format!("{} [{}] {}\n", stamp(), level, msg.replace(['\r', '\n'], " ").trim())
}

pub fn write(level: &str, msg: &str) {
    let Some(path) = FILE.lock().ok().and_then(|f| f.clone()) else { return };
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = f.write_all(line(level, msg).as_bytes());
    }
}

pub fn info(msg: &str) {
    write("info", msg);
}

pub fn error(msg: &str) {
    write("error", msg);
}

/// Logs the error of a command that failed and passes the result on.
pub fn check<T>(what: &str, r: Result<T, String>) -> Result<T, String> {
    if let Err(e) = &r {
        error(&format!("{what}: {e}"));
    }
    r
}

/// The last `n` lines of the log.
pub fn tail(n: usize) -> String {
    let Some(path) = FILE.lock().ok().and_then(|f| f.clone()) else { return String::new() };
    let text = fs::read_to_string(path).unwrap_or_default();
    let lines: Vec<&str> = text.lines().collect();
    lines[lines.len().saturating_sub(n)..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_each_entry_on_one_line() {
        let l = line("error", "first\r\nsecond\n");
        assert!(l.ends_with("[error] first  second\n"));
        assert_eq!(l.matches('\n').count(), 1);
    }
}
