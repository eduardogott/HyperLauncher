//! Finds game files (ROMs, disc images) in a folder, for the emulators set up in Settings.

use std::fs;
use std::path::Path;

use serde::Serialize;

#[derive(Serialize, Debug, PartialEq)]
pub struct Rom {
    pub path: String,
    pub name: String,
}

const MAX_FILES: usize = 5000;
const MAX_DEPTH: usize = 4;

/// "Super Mario World (USA) [!].sfc" → "Super Mario World"; "Legend of Zelda, The" → "The Legend of Zelda".
pub fn clean_name(file_name: &str) -> String {
    let stem = Path::new(file_name).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let mut out = String::new();
    let mut depth = 0i32;
    for c in stem.chars() {
        match c {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth = (depth - 1).max(0),
            '_' if depth == 0 => out.push(' '),
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    let mut name = out.split_whitespace().collect::<Vec<_>>().join(" ");
    name = name.trim_end_matches([' ', '-', '.']).to_string();
    for article in ["The", "A", "An"] {
        let tail = format!(", {article}");
        if let Some(rest) = name.strip_suffix(&tail) {
            name = format!("{article} {rest}");
        } else if let Some(i) = name.find(&format!("{tail} - ")) {
            // "Legend of Zelda, The - A Link to the Past"
            name = format!("{article} {}{}", &name[..i], &name[i + tail.len()..]);
        }
    }
    if name.is_empty() {
        stem
    } else {
        name
    }
}

fn walk(dir: &Path, exts: &[String], depth: usize, out: &mut Vec<Rom>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        if out.len() >= MAX_FILES {
            return;
        }
        let path = e.path();
        if path.is_dir() {
            if depth < MAX_DEPTH {
                walk(&path, exts, depth + 1, out);
            }
            continue;
        }
        let ext = path.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
        if exts.contains(&ext) {
            let name = clean_name(&e.file_name().to_string_lossy());
            out.push(Rom { path: path.to_string_lossy().into_owned(), name });
        }
    }
}

/// Files in `dir` (and folders inside it) with one of the extensions, sorted by name.
pub fn scan(dir: &Path, exts: &[String]) -> Result<Vec<Rom>, String> {
    if !dir.is_dir() {
        return Err("rom_folder".into());
    }
    let exts: Vec<String> = exts.iter().map(|x| x.trim().trim_start_matches('.').to_lowercase()).filter(|x| !x.is_empty()).collect();
    let mut out = vec![];
    walk(dir, &exts, 0, &mut out);
    // A .bin that belongs to a .cue of the same name is not a game of its own.
    let cues: Vec<String> = out.iter().filter(|r| r.path.to_lowercase().ends_with(".cue")).map(|r| r.path[..r.path.len() - 4].to_lowercase()).collect();
    out.retain(|r| {
        let p = r.path.to_lowercase();
        !(p.ends_with(".bin") && cues.iter().any(|c| p.starts_with(c.as_str())))
    });
    out.sort_by_key(|r| r.name.to_lowercase());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_rom_names() {
        assert_eq!(clean_name("Super Mario World (USA) [!].sfc"), "Super Mario World");
        assert_eq!(clean_name("Legend of Zelda, The - A Link to the Past (U).smc"), "The Legend of Zelda - A Link to the Past");
        assert_eq!(clean_name("Metroid_Prime_(USA).iso"), "Metroid Prime");
        assert_eq!(clean_name("(Beta).nes"), "(Beta)");
    }

    #[test]
    fn finds_roms_and_skips_bins_of_cues() {
        let dir = std::env::temp_dir().join(format!("hl-roms-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("PS1")).unwrap();
        for f in ["Crash (USA).cue", "Crash (USA) (Track 1).bin", "Other.bin", "readme.txt"] {
            fs::write(dir.join("PS1").join(f), b"x").unwrap();
        }
        fs::write(dir.join("Zelda.sfc"), b"x").unwrap();
        let exts = vec!["cue".to_string(), ".BIN".to_string(), "sfc".to_string()];
        let names: Vec<String> = scan(&dir, &exts).unwrap().into_iter().map(|r| r.name).collect();
        assert_eq!(names, vec!["Crash", "Other", "Zelda"]);
        assert!(scan(&dir.join("nope"), &exts).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
