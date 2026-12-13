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
use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Controls::{IImageList, ILD_TRANSPARENT};
use windows::Win32::UI::Shell::{
    SHGetFileInfoW, SHGetImageList, ShellExecuteW, SHFILEINFOW, SHGFI_SYSICONINDEX,
    SHIL_EXTRALARGE, SHIL_JUMBO,
};
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO, SW_SHOWNORMAL};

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
        Err(match code {
            2 | 3 => format!("Could not find \"{target}\""),
            5 => "Access denied (or the admin prompt was cancelled)".into(),
            31 => "No program is associated with this file or link".into(),
            1223 => "Cancelled".into(),
            _ => format!("Windows could not open it (error {code})"),
        })
    }
}

/// Extracts the icon Windows shows for `path` (exe, lnk, ico, folder…) and saves it as a PNG.
pub fn save_icon_png(path: &str, out: &Path) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let wide = HSTRING::from(path);
        let mut info = SHFILEINFOW::default();
        let ok = SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut info),
            size_of::<SHFILEINFOW>() as u32,
            SHGFI_SYSICONINDEX,
        );
        if ok == 0 {
            return Err("no icon".into());
        }

        // Try the 256px icon first; old programs only have small ones, which the
        // jumbo list draws as a tiny image in a big empty square.
        let mut best: Option<(u32, u32, Vec<u8>)> = None;
        for size in [SHIL_JUMBO, SHIL_EXTRALARGE] {
            let Some(img) = icon_from_list(size as i32, info.iIcon) else { continue };
            let img = crop_to_content(img);
            let bigger = best.as_ref().map_or(true, |b| img.0 > b.0);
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
    let hicon: HICON = images.GetIcon(index, ILD_TRANSPARENT.0 as u32).ok()?;
    let rgba = hicon_to_rgba(hicon);
    let _ = DestroyIcon(hicon);
    rgba
}

unsafe fn bitmap_bits(bmp: HBITMAP, w: i32, h: i32) -> Option<Vec<u8>> {
    let mut bi = BITMAPINFO::default();
    bi.bmiHeader = BITMAPINFOHEADER {
        biSize: size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: w,
        biHeight: -h, // top-down rows
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB.0,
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
        if px.chunks_exact(4).all(|p| p[3] == 0) {
            let m = bitmap_bits(mask, w, h)?;
            for (p, mp) in px.chunks_exact_mut(4).zip(m.chunks_exact(4)) {
                p[3] = if mp[0] == 0 { 255 } else { 0 };
            }
        }
        for p in px.chunks_exact_mut(4) {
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
    let side = (x1 - x0 + 1).max(y1 - y0 + 1);
    let cx = (x0 + x1) / 2;
    let cy = (y0 + y1) / 2;
    let sx = cx.saturating_sub(side / 2).min(w.saturating_sub(side));
    let sy = cy.saturating_sub(side / 2).min(h.saturating_sub(side));
    let side = side.min(w).min(h);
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
