//! What is playing (Spotify, a browser, any app Windows shows in its media controls), through
//! Windows' own media controls, and play/pause/next/previous for it.

use std::fs;
use std::path::Path;
use std::sync::Mutex;

use serde::Serialize;
use windows::core::Interface;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
};
use windows::Storage::Streams::{DataReader, IInputStream};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

#[derive(Serialize, Clone, Default)]
pub struct Media {
    /// Windows' id for the app, e.g. "Spotify.exe"
    pub app: String,
    pub title: String,
    pub artist: String,
    pub playing: bool,
    pub can_prev: bool,
    pub can_next: bool,
    pub thumb: Option<String>,
}

fn manager() -> Option<Manager> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    Manager::RequestAsync().ok()?.join().ok()
}

fn is_spotify(s: &Session) -> bool {
    s.SourceAppUserModelId().map(|id| id.to_string().to_lowercase().contains("spotify")).unwrap_or(false)
}

fn is_playing(s: &Session) -> bool {
    s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).map(|p| p == PlaybackStatus::Playing).unwrap_or(false)
}

/// Spotify first when it is playing, then whatever is playing, then Spotify, then Windows' pick.
fn pick(m: &Manager) -> Option<Session> {
    let sessions: Vec<Session> = m.GetSessions().ok()?.into_iter().collect();
    sessions
        .iter()
        .find(|s| is_spotify(s) && is_playing(s))
        .or_else(|| sessions.iter().find(|s| is_playing(s)))
        .or_else(|| sessions.iter().find(|s| is_spotify(s)))
        .cloned()
        .or_else(|| m.GetCurrentSession().ok())
}

/// The album picture of the last song, kept so it is read only when the song changes.
static THUMB: Mutex<(String, Option<String>)> = Mutex::new((String::new(), None));

fn save_thumb(s: &Session, key: &str, images: &Path) -> Option<String> {
    let props = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
    let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.join().ok()?;
    let size = stream.Size().ok()? as u32;
    if size == 0 || size > 8 * 1024 * 1024 {
        return None;
    }
    let reader = DataReader::CreateDataReader(&stream.cast::<IInputStream>().ok()?).ok()?;
    reader.LoadAsync(size).ok()?.join().ok()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf).ok()?;
    let ext = if buf.starts_with(&[0x89, b'P', b'N', b'G']) { "png" } else { "jpg" };
    // Old pictures are thrown away.
    if let Ok(dir) = fs::read_dir(images) {
        for e in dir.flatten() {
            if e.file_name().to_string_lossy().starts_with("media-") {
                let _ = fs::remove_file(e.path());
            }
        }
    }
    let hash = key.bytes().fold(7u32, |h, c| h.wrapping_mul(31).wrapping_add(c as u32));
    let path = images.join(format!("media-{hash:08x}.{ext}"));
    fs::write(&path, buf).ok()?;
    Some(path.to_string_lossy().into_owned())
}

pub fn now_playing(images: &Path) -> Option<Media> {
    let m = manager()?;
    let s = pick(&m)?;
    let props = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
    let title = props.Title().map(|t| t.to_string()).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let artist = props.Artist().map(|t| t.to_string()).unwrap_or_default();
    let app = s.SourceAppUserModelId().map(|t| t.to_string()).unwrap_or_default();
    let info = s.GetPlaybackInfo().ok()?;
    let controls = info.Controls().ok()?;
    let key = format!("{app}|{title}|{artist}");
    let thumb = {
        let mut cache = THUMB.lock().unwrap();
        if cache.0 != key {
            *cache = (key.clone(), save_thumb(&s, &key, images));
        }
        cache.1.clone()
    };
    Some(Media {
        playing: info.PlaybackStatus().map(|p| p == PlaybackStatus::Playing).unwrap_or(false),
        can_prev: controls.IsPreviousEnabled().unwrap_or(false),
        can_next: controls.IsNextEnabled().unwrap_or(false),
        app,
        title,
        artist,
        thumb,
    })
}

pub fn action(what: &str) -> Result<(), String> {
    let m = manager().ok_or("no_media")?;
    let s = pick(&m).ok_or("no_media")?;
    let op = match what {
        "toggle" => s.TryTogglePlayPauseAsync(),
        "next" => s.TrySkipNextAsync(),
        "prev" => s.TrySkipPreviousAsync(),
        _ => return Err(format!("unknown media action {what}")),
    };
    op.and_then(|o| o.join()).map(|_| ()).map_err(|e| e.to_string())
}
