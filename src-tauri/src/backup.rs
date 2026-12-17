//! Backups: one .zip with the settings and every picture, to move the launcher to another PC.
//!
//! Picture paths in the settings point into this PC's image folder, so in the backup that
//! folder is written as "{images}" and put back as the other PC's folder when restored.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use serde_json::Value;
use zip::write::SimpleFileOptions;

const TOKEN: &str = "{images}";
const MAX_CONFIG: u64 = 20 * 1024 * 1024;

/// Replaces `from` at the start of any string in `v` (ignoring case) with `to`.
pub fn rewrite_paths(v: &mut Value, from: &str, to: &str) {
    match v {
        Value::String(s) => {
            if s.len() >= from.len() && s.is_char_boundary(from.len()) && s[..from.len()].eq_ignore_ascii_case(from) {
                *s = format!("{to}{}", &s[from.len()..]);
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|x| rewrite_paths(x, from, to)),
        Value::Object(o) => o.values_mut().for_each(|x| rewrite_paths(x, from, to)),
        _ => {}
    }
}

fn dir_str(dir: &Path) -> String {
    dir.to_string_lossy().trim_end_matches('\\').to_string()
}

pub fn export(config: &Value, images: &Path, out: &Path) -> Result<(), String> {
    let mut config = config.clone();
    rewrite_paths(&mut config, &dir_str(images), TOKEN);

    let file = File::create(out).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default();
    zip.start_file("config.json", opts).map_err(|e| e.to_string())?;
    zip.write_all(&serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(images).map_err(|e| e.to_string())?.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        zip.start_file(format!("images/{name}"), opts).map_err(|e| e.to_string())?;
        zip.write_all(&fs::read(&p).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

/// Reads a backup, copies its pictures into `images` and returns its settings with picture
/// paths pointing there. Nothing is written if the file is not a HyperLauncher backup.
pub fn import(file: &Path, images: &Path) -> Result<Value, String> {
    let mut zip = zip::ZipArchive::new(File::open(file).map_err(|e| e.to_string())?).map_err(|_| "backup_invalid".to_string())?;
    let mut config: Value = {
        let entry = zip.by_name("config.json").map_err(|_| "backup_invalid".to_string())?;
        let mut text = String::new();
        entry.take(MAX_CONFIG).read_to_string(&mut text).map_err(|_| "backup_invalid".to_string())?;
        serde_json::from_str(&text).map_err(|_| "backup_invalid".to_string())?
    };
    if !config.get("apps").is_some_and(|a| a.is_array()) {
        return Err("backup_invalid".into());
    }
    fs::create_dir_all(images).map_err(|e| e.to_string())?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        let Ok(full) = entry.name().map(|n| n.into_owned()) else { continue };
        let Some(name) = full.strip_prefix("images/").map(str::to_string) else { continue };
        // Only plain file names: nothing may be written outside the image folder.
        if name.is_empty() || name.contains(['/', '\\', ':']) || name.starts_with('.') || entry.is_dir() {
            continue;
        }
        let mut data = vec![];
        entry.read_to_end(&mut data).map_err(|e| e.to_string())?;
        fs::write(images.join(&name), data).map_err(|e| e.to_string())?;
    }
    rewrite_paths(&mut config, TOKEN, &dir_str(images));
    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("hyperlauncher-backup-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn rewrites_only_path_prefixes() {
        let mut v = json!({ "apps": [{ "cover": "C:\\Users\\A\\images\\x.jpg", "name": "C:\\Users\\A\\images" , "n": 3 }], "other": "D:\\C:\\Users\\A\\images" });
        rewrite_paths(&mut v, "c:\\users\\a\\images", "{images}");
        assert_eq!(v["apps"][0]["cover"], "{images}\\x.jpg");
        assert_eq!(v["apps"][0]["name"], "{images}");
        assert_eq!(v["other"], "D:\\C:\\Users\\A\\images");
    }

    #[test]
    fn backup_round_trip_moves_pictures_to_the_new_folder() {
        let root = temp_dir("roundtrip");
        let (old, new) = (root.join("old").join("images"), root.join("new").join("images"));
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("steam-1-cover.jpg"), b"jpeg").unwrap();
        let config = json!({ "apps": [{ "name": "Game", "cover": format!("{}\\steam-1-cover.jpg", old.display()) }] });
        let file = root.join("backup.zip");
        export(&config, &old, &file).unwrap();

        let restored = import(&file, &new).unwrap();
        assert_eq!(restored["apps"][0]["cover"], format!("{}\\steam-1-cover.jpg", new.display()));
        assert_eq!(fs::read(new.join("steam-1-cover.jpg")).unwrap(), b"jpeg");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn refuses_files_that_are_not_backups() {
        let root = temp_dir("invalid");
        let file = root.join("x.zip");
        fs::write(&file, b"not a zip").unwrap();
        assert_eq!(import(&file, &root.join("images")).unwrap_err(), "backup_invalid");

        let mut zip = zip::ZipWriter::new(File::create(&file).unwrap());
        zip.start_file("config.json", SimpleFileOptions::default()).unwrap();
        zip.write_all(b"{\"hello\":1}").unwrap();
        zip.start_file("images/../../evil.txt", SimpleFileOptions::default()).unwrap();
        zip.finish().unwrap();
        assert_eq!(import(&file, &root.join("images")).unwrap_err(), "backup_invalid");
        let _ = fs::remove_dir_all(root);
    }
}
