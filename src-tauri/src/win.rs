//! Windows-specific helpers: launching through the shell and extracting icons.

use std::ffi::c_void;
use std::fs::File;
use std::io::BufWriter;
use std::mem::size_of;
use std::path::Path;

use windows::core::{HSTRING, PCWSTR};
use windows::Win32::Graphics::Gdi::{
    DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER,
    BI_RGB, DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
};
use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
use windows::core::{Interface, GUID};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READ,
};
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::{
    IShellLinkW, SHGetKnownFolderPath, SHParseDisplayName, ShellLink, KF_FLAG_DEFAULT, SHGFI_PIDL,
};
use windows::Win32::UI::Controls::{IImageList, ILD_TRANSPARENT};
use windows::Win32::UI::Shell::{
    SHGetFileInfoW, SHGetImageList, ShellExecuteW, SHFILEINFOW, SHGFI_SYSICONINDEX,
    SHIL_EXTRALARGE, SHIL_JUMBO,
};
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO, SW_SHOWNORMAL};

/// The user's Windows regional format, like "pt-BR". Used for "Same as Windows": many people
/// keep Windows itself in English but set their country and language here.
pub fn user_locale() -> Option<String> {
    let mut buf = [0u16; 85]; // LOCALE_NAME_MAX_LENGTH
    let n = unsafe { windows::Win32::Globalization::GetUserDefaultLocaleName(&mut buf) };
    (n > 1).then(|| String::from_utf16_lossy(&buf[..n as usize - 1]))
}

/// Opens a file, shortcut, folder or URL the same way double-clicking it would.
/// `admin` uses the "runas" verb, which shows the UAC prompt.
pub fn shell_open(target: &str, args: Option<&str>, dir: Option<&str>, admin: bool) -> Result<(), String> {
    let verb = HSTRING::from(if admin { "runas" } else { "open" });
    let file = HSTRING::from(target);
    let params = args.filter(|s| !s.trim().is_empty()).map(HSTRING::from);

    // Many games expect to start in their own folder, so default to the target's folder.
    let dir = dir
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .or_else(|| {
            let p = Path::new(target);
            if p.is_file() { p.parent().map(|d| d.to_string_lossy().into_owned()) } else { None }
        })
        .map(HSTRING::from);

    let pw = |h: &Option<HSTRING>| h.as_ref().map(|s| PCWSTR(s.as_ptr())).unwrap_or(PCWSTR::null());

    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(verb.as_ptr()),
            PCWSTR(file.as_ptr()),
            pw(&params),
            pw(&dir),
            SW_SHOWNORMAL,
        )
    };
    let code = result.0 as isize;
    if code > 32 {
        Ok(())
    } else {
        // Error codes the page turns into translated messages ("code|detail").
        Err(match code {
            2 | 3 => format!("not_found|{target}"),
            5 => "access_denied".into(),
            31 => "no_assoc".into(),
            1223 => "cancelled".into(),
            _ => format!("shell|{code}"),
        })
    }
}

/// What a .lnk shortcut opens: the program, its arguments and the folder it starts in.
pub struct Lnk {
    pub target: String,
    pub args: String,
    pub dir: String,
}

/// Reads a .lnk shortcut. `None` when it cannot be read or points at nothing on disk (Store
/// apps and Office's "advertised" shortcuts have no plain target).
pub fn lnk_info(path: &str) -> Option<Lnk> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let file: IPersistFile = link.cast().ok()?;
        file.Load(PCWSTR(HSTRING::from(path).as_ptr()), STGM_READ).ok()?;
        let text = |buf: &[u16]| {
            let n = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
            String::from_utf16_lossy(&buf[..n]).trim().to_string()
        };
        let mut t = [0u16; 1024];
        link.GetPath(&mut t, std::ptr::null_mut(), 0).ok()?;
        let target = text(&t);
        if target.is_empty() || !Path::new(&target).exists() {
            return None;
        }
        let mut a = [0u16; 2048];
        let args = if link.GetArguments(&mut a).is_ok() { text(&a) } else { String::new() };
        let mut d = [0u16; 1024];
        let dir = if link.GetWorkingDirectory(&mut d).is_ok() { text(&d) } else { String::new() };
        Some(Lnk { target, args, dir: expand_env(&dir) })
    }
}

/// "%windir%\\system32" → "C:\\WINDOWS\\system32". Unknown names are left as they are.
pub fn expand_env(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('%') {
        out.push_str(&rest[..i]);
        let after = &rest[i + 1..];
        match after.find('%') {
            Some(j) if j > 0 => match std::env::var(&after[..j]) {
                Ok(v) => {
                    out.push_str(&v);
                    rest = &after[j + 1..];
                }
                Err(_) => {
                    out.push('%');
                    rest = after;
                }
            },
            _ => {
                out.push('%');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod env_tests {
    #[test]
    fn expands_environment_names() {
        let windir = std::env::var("windir").unwrap();
        assert_eq!(super::expand_env("%windir%\\system32\\"), format!("{windir}\\system32\\"));
        assert_eq!(super::expand_env("100% sure %NOPE_NOT_SET% x"), "100% sure %NOPE_NOT_SET% x");
        assert_eq!(super::expand_env(""), "");
    }
}

/// The program a .lnk shortcut points to.
pub fn lnk_target(path: &str) -> Option<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let file: IPersistFile = link.cast().ok()?;
        file.Load(PCWSTR(HSTRING::from(path).as_ptr()), STGM_READ).ok()?;
        let mut buf = [0u16; 1024];
        link.GetPath(&mut buf, std::ptr::null_mut(), 0).ok()?;
        let n = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
        (n > 0).then(|| String::from_utf16_lossy(&buf[..n]))
    }
}

/// Writes a .lnk shortcut to `target` with `args`, using the program's own icon.
pub fn make_shortcut(lnk: &Path, target: &str, args: &str, description: &str) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).map_err(|e| e.to_string())?;
        link.SetPath(&HSTRING::from(target)).map_err(|e| e.to_string())?;
        link.SetArguments(&HSTRING::from(args)).map_err(|e| e.to_string())?;
        link.SetDescription(&HSTRING::from(description)).map_err(|e| e.to_string())?;
        link.SetIconLocation(&HSTRING::from(target), 0).map_err(|e| e.to_string())?;
        if let Some(dir) = Path::new(target).parent() {
            link.SetWorkingDirectory(&HSTRING::from(dir.as_os_str())).map_err(|e| e.to_string())?;
        }
        let file: IPersistFile = link.cast().map_err(|e| e.to_string())?;
        file.Save(&HSTRING::from(lnk.as_os_str()), true).map_err(|e| e.to_string())
    }
}

/// The folder behind a known-folder id such as {6D809377-6AF0-444B-8957-A3773F02200E}
/// (Program Files), as used in Start menu app ids.
pub fn known_folder(id: &str) -> Option<String> {
    let hex: String = id.trim_matches(|c| c == '{' || c == '}').chars().filter(|c| *c != '-').collect();
    if hex.len() != 32 {
        return None;
    }
    let guid = GUID::from_u128(u128::from_str_radix(&hex, 16).ok()?);
    unsafe {
        let p = SHGetKnownFolderPath(&guid, KF_FLAG_DEFAULT, None).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const c_void));
        s
    }
}

/// Extracts the icon Windows shows for `path` (exe, lnk, ico, folder…) and saves it as a PNG.
pub fn save_icon_png(path: &str, out: &Path) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let wide = HSTRING::from(path);
        let mut info = SHFILEINFOW::default();
        let ok = if path.starts_with("shell:") {
            // Start menu and Store apps: "shell:AppsFolder\\<app id>" is not a file, so ask
            // the shell for its item and the icon of that.
            let mut pidl: *mut ITEMIDLIST = std::ptr::null_mut();
            if SHParseDisplayName(PCWSTR(wide.as_ptr()), None, &mut pidl, 0, None).is_err() || pidl.is_null() {
                return Err("no icon".into());
            }
            let r = SHGetFileInfoW(
                PCWSTR(pidl as *const u16),
                FILE_FLAGS_AND_ATTRIBUTES(0),
                Some(&mut info),
                size_of::<SHFILEINFOW>() as u32,
                SHGFI_SYSICONINDEX | SHGFI_PIDL,
            );
            CoTaskMemFree(Some(pidl as *const c_void));
            r
        } else {
            SHGetFileInfoW(
                PCWSTR(wide.as_ptr()),
                FILE_FLAGS_AND_ATTRIBUTES(0),
                Some(&mut info),
                size_of::<SHFILEINFOW>() as u32,
                SHGFI_SYSICONINDEX,
            )
        };
        if ok == 0 {
            return Err("no icon".into());
        }

        // Try the 256px icon first; old programs only have small ones, which the
        // jumbo list draws as a tiny image in a big empty square.
        let mut best: Option<(u32, u32, Vec<u8>)> = None;
        for size in [SHIL_JUMBO, SHIL_EXTRALARGE] {
            let Some(img) = icon_from_list(size as i32, info.iIcon) else { continue };
            let img = crop_to_content(img);
            let bigger = best.as_ref().is_none_or(|b| img.0 > b.0);
            if bigger {
                best = Some(img);
            }
            if best.as_ref().is_some_and(|b| b.0 >= 96) {
                break;
            }
        }
        let (w, h, data) = best.ok_or("no icon")?;
        write_png(out, w, h, &data)
    }
}

unsafe fn icon_from_list(list: i32, index: i32) -> Option<(u32, u32, Vec<u8>)> {
    let images: IImageList = SHGetImageList(list).ok()?;
    let hicon: HICON = images.GetIcon(index, ILD_TRANSPARENT.0).ok()?;
    let rgba = hicon_to_rgba(hicon);
    let _ = DestroyIcon(hicon);
    rgba
}

unsafe fn bitmap_bits(bmp: HBITMAP, w: i32, h: i32) -> Option<Vec<u8>> {
    let mut bi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // top-down rows
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut buf = vec![0u8; (w * h * 4) as usize];
    let hdc = GetDC(None);
    let lines = GetDIBits(hdc, bmp, 0, h as u32, Some(buf.as_mut_ptr() as *mut c_void), &mut bi, DIB_RGB_COLORS);
    ReleaseDC(None, hdc);
    if lines == 0 { None } else { Some(buf) }
}

unsafe fn hicon_to_rgba(hicon: HICON) -> Option<(u32, u32, Vec<u8>)> {
    let mut ii = ICONINFO::default();
    GetIconInfo(hicon, &mut ii).ok()?;
    let (color, mask) = (ii.hbmColor, ii.hbmMask);

    let result = (|| {
        if color.is_invalid() {
            return None; // monochrome icon, not worth handling
        }
        let mut bm = BITMAP::default();
        if GetObjectW(HGDIOBJ(color.0), size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut c_void)) == 0 {
            return None;
        }
        let (w, h) = (bm.bmWidth, bm.bmHeight);
        let mut px = bitmap_bits(color, w, h)?;

        // Icons without an alpha channel use the mask for transparency.
        if px.as_chunks::<4>().0.iter().all(|p| p[3] == 0) {
            let m = bitmap_bits(mask, w, h)?;
            for (p, mp) in px.as_chunks_mut::<4>().0.iter_mut().zip(m.as_chunks::<4>().0) {
                p[3] = if mp[0] == 0 { 255 } else { 0 };
            }
        }
        for p in px.as_chunks_mut::<4>().0 {
            p.swap(0, 2); // BGRA -> RGBA
        }
        Some((w as u32, h as u32, px))
    })();

    if !color.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(color.0));
    }
    if !mask.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(mask.0));
    }
    result
}

/// Trims fully transparent borders so small icons are not lost in a big empty square.
fn crop_to_content((w, h, px): (u32, u32, Vec<u8>)) -> (u32, u32, Vec<u8>) {
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0u32, 0u32);
    for y in 0..h {
        for x in 0..w {
            if px[((y * w + x) * 4 + 3) as usize] > 8 {
                x0 = x0.min(x);
                y0 = y0.min(y);
                x1 = x1.max(x);
                y1 = y1.max(y);
            }
        }
    }
    if x0 > x1 || y0 > y1 {
        return (w, h, px);
    }
    // Keep it square so the icon is not stretched later.
    let (cw, ch) = (x1 - x0 + 1, y1 - y0 + 1);
    let side = cw.max(ch).min(w).min(h);
    let sx = x0.saturating_sub((side - cw.min(side)) / 2).min(w - side);
    let sy = y0.saturating_sub((side - ch.min(side)) / 2).min(h - side);
    let mut out = Vec::with_capacity((side * side * 4) as usize);
    for y in sy..sy + side {
        let start = ((y * w + sx) * 4) as usize;
        out.extend_from_slice(&px[start..start + (side * 4) as usize]);
    }
    (side, side, out)
}

fn write_png(path: &Path, w: u32, h: u32, data: &[u8]) -> Result<(), String> {
    let file = File::create(path).map_err(|e| e.to_string())?;
    let mut enc = png::Encoder::new(BufWriter::new(file), w, h);
    enc.set_color(png::ColorType::Rgba);
    enc.set_depth(png::BitDepth::Eight);
    let mut writer = enc.write_header().map_err(|e| e.to_string())?;
    writer.write_image_data(data).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn img(w: u32, h: u32, opaque: &[(u32, u32)]) -> (u32, u32, Vec<u8>) {
        let mut px = vec![0u8; (w * h * 4) as usize];
        for &(x, y) in opaque {
            px[((y * w + x) * 4 + 3) as usize] = 255;
        }
        (w, h, px)
    }

    #[test]
    fn crops_transparent_border_to_a_square() {
        let (w, h, px) = crop_to_content(img(16, 16, &[(4, 4), (7, 5)]));
        assert_eq!((w, h), (4, 4));
        assert_eq!(px.len(), 4 * 4 * 4);
        assert_eq!(px.as_chunks::<4>().0.iter().filter(|p| p[3] == 255).count(), 2, "both opaque pixels kept");
    }

    #[test]
    fn leaves_fully_transparent_images_alone() {
        let (w, h, _) = crop_to_content(img(8, 8, &[]));
        assert_eq!((w, h), (8, 8));
    }

    #[test]
    fn keeps_square_inside_the_image_near_edges() {
        let (w, h, _) = crop_to_content(img(10, 10, &[(0, 0), (9, 2)]));
        assert_eq!((w, h), (10, 10));
    }
}
