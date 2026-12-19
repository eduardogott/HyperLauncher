//! What the top bar shows: volume, microphone, network, the PC's battery and the battery of
//! controllers, headsets, mice and keyboards that report one. Also sends key presses, for
//! the Discord buttons.

use std::ffi::c_void;
use std::mem::size_of;
use std::ptr::{null, null_mut};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::core::{GUID, PCWSTR};
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiGetClassDevsW, SetupDiGetDeviceInstanceIdW,
    SetupDiGetDevicePropertyW, DIGCF_ALLCLASSES, DIGCF_PRESENT, SP_DEVINFO_DATA,
};
use windows::Win32::Devices::Properties::{
    DEVPKEY_Device_BusReportedDeviceDesc, DEVPKEY_Device_DeviceDesc, DEVPKEY_Device_FriendlyName, DEVPROPTYPE,
};
use windows::Win32::Foundation::DEVPROPKEY;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eCapture, eConsole, eRender, EDataFlow, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
use windows::Win32::NetworkManagement::Ndis::{IfOperStatusUp, MediaConnectStateConnected};
use windows::Win32::NetworkManagement::WiFi::{
    wlan_interface_state_connected, wlan_intf_opcode_current_connection, WlanCloseHandle, WlanEnumInterfaces,
    WlanFreeMemory, WlanOpenHandle, WlanQueryInterface, WLAN_CONNECTION_ATTRIBUTES, WLAN_INTERFACE_INFO_LIST,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY,
};
use windows::Win32::UI::Input::XboxController::{
    XInputGetBatteryInformation, XInputGetState, BATTERY_DEVTYPE, BATTERY_DEVTYPE_GAMEPAD, BATTERY_DEVTYPE_HEADSET,
    XINPUT_BATTERY_INFORMATION, XINPUT_STATE,
};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Device {
    pub name: String,
    /// controller, headset, mouse, keyboard or other
    pub kind: &'static str,
    pub percent: Option<u8>,
    pub charging: bool,
}

#[derive(Serialize, Clone, Default)]
pub struct Network {
    /// wifi, ethernet or none
    pub kind: &'static str,
    pub name: Option<String>,
    pub signal: Option<u8>,
}

#[derive(Serialize, Clone)]
pub struct Battery {
    pub percent: u8,
    pub charging: bool,
}

#[derive(Serialize, Clone, Default)]
pub struct Status {
    pub volume: Option<f32>,
    pub muted: bool,
    pub mic_muted: Option<bool>,
    pub net: Network,
    pub battery: Option<Battery>,
    pub devices: Vec<Device>,
    pub discord: bool,
}

/// Controllers seen by gilrs (PlayStation and others), kept current by the controller thread.
pub static OTHER_PADS: Mutex<Vec<Device>> = Mutex::new(Vec::new());

// ---------------------------------------------------------------- sound

fn endpoint(flow: EDataFlow) -> Option<IAudioEndpointVolume> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let dev = en.GetDefaultAudioEndpoint(flow, eConsole).ok()?;
        dev.Activate(CLSCTX_ALL, None).ok()
    }
}

pub fn set_volume(level: f32) -> Result<(), String> {
    let v = endpoint(eRender).ok_or("no_audio")?;
    unsafe {
        v.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), null()).map_err(|e| e.to_string())?;
        v.SetMute(false, null()).map_err(|e| e.to_string())
    }
}

pub fn set_mute(mic: bool, muted: bool) -> Result<(), String> {
    let v = endpoint(if mic { eCapture } else { eRender }).ok_or("no_audio")?;
    unsafe { v.SetMute(muted, null()).map_err(|e| e.to_string()) }
}

// ---------------------------------------------------------------- network

fn wifi() -> Option<Network> {
    unsafe {
        let mut version = 0u32;
        let mut h = HANDLE::default();
        if WlanOpenHandle(2, None, &mut version, &mut h) != 0 {
            return None;
        }
        let mut list: *mut WLAN_INTERFACE_INFO_LIST = null_mut();
        let mut found = None;
        if WlanEnumInterfaces(h, None, &mut list) == 0 && !list.is_null() {
            let l = &*list;
            let infos = std::slice::from_raw_parts(l.InterfaceInfo.as_ptr(), l.dwNumberOfItems as usize);
            if let Some(info) = infos.iter().find(|i| i.isState == wlan_interface_state_connected) {
                let mut net = Network { kind: "wifi", name: None, signal: None };
                // Windows 11 asks for location access before it gives the network's name, so
                // this part may fail; the Wi-Fi icon is still right.
                let mut size = 0u32;
                let mut data: *mut c_void = null_mut();
                if WlanQueryInterface(h, &info.InterfaceGuid, wlan_intf_opcode_current_connection, None, &mut size, &mut data, None) == 0
                    && !data.is_null()
                {
                    let a = &*(data as *const WLAN_CONNECTION_ATTRIBUTES);
                    let s = &a.wlanAssociationAttributes;
                    net.signal = Some(s.wlanSignalQuality.min(100) as u8);
                    let len = (s.dot11Ssid.uSSIDLength as usize).min(32);
                    let ssid = String::from_utf8_lossy(&s.dot11Ssid.ucSSID[..len]).into_owned();
                    net.name = (!ssid.is_empty()).then_some(ssid);
                    WlanFreeMemory(data);
                }
                found = Some(net);
            }
            WlanFreeMemory(list as *const c_void);
        }
        WlanCloseHandle(h, None);
        found
    }
}

fn ethernet() -> bool {
    unsafe {
        let mut table: *mut MIB_IF_TABLE2 = null_mut();
        if GetIfTable2(&mut table).is_err() || table.is_null() {
            return false;
        }
        let t = &*table;
        let rows = std::slice::from_raw_parts(t.Table.as_ptr(), t.NumEntries as usize);
        // 6 = Ethernet; only real network cards, not virtual ones.
        let up = rows.iter().any(|r| {
            r.Type == 6
                && r.OperStatus == IfOperStatusUp
                && r.MediaConnectState == MediaConnectStateConnected
                && r.InterfaceAndOperStatusFlags._bitfield & 1 != 0
        });
        FreeMibTable(table as *const c_void);
        up
    }
}

fn network() -> Network {
    wifi().unwrap_or_else(|| Network { kind: if ethernet() { "ethernet" } else { "none" }, ..Default::default() })
}

// ---------------------------------------------------------------- batteries

fn pc_battery() -> Option<Battery> {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut s).ok()? };
    // 128: no battery; 255: unknown.
    if s.BatteryFlag & 128 != 0 || s.BatteryFlag == 255 || s.BatteryLifePercent > 100 {
        return None;
    }
    Some(Battery { percent: s.BatteryLifePercent, charging: s.ACLineStatus == 1 })
}

/// XInput gives four steps instead of a percentage.
fn xinput_level(level: u8) -> u8 {
    match level {
        0 => 5,
        1 => 30,
        2 => 65,
        _ => 100,
    }
}

fn xinput_battery(slot: u32, dev: BATTERY_DEVTYPE) -> Option<u8> {
    let mut info = XINPUT_BATTERY_INFORMATION::default();
    if unsafe { XInputGetBatteryInformation(slot, dev, &mut info) } != 0 {
        return None;
    }
    // 0: not connected, 1: wired (no battery), 0xFF: unknown
    match info.BatteryType.0 {
        0 | 1 | 0xFF => None,
        _ => Some(xinput_level(info.BatteryLevel.0)),
    }
}

fn controllers() -> Vec<Device> {
    let mut out = vec![];
    for slot in 0..4u32 {
        let mut st = XINPUT_STATE::default();
        if unsafe { XInputGetState(slot, &mut st) } != 0 {
            continue;
        }
        let n = slot + 1;
        if let Some(p) = xinput_battery(slot, BATTERY_DEVTYPE_GAMEPAD) {
            out.push(Device { name: format!("Xbox {n}"), kind: "controller", percent: Some(p), charging: false });
        }
        if let Some(p) = xinput_battery(slot, BATTERY_DEVTYPE_HEADSET) {
            out.push(Device { name: format!("Headset {n}"), kind: "headset", percent: Some(p), charging: false });
        }
    }
    out.extend(OTHER_PADS.lock().map(|v| v.clone()).unwrap_or_default());
    out
}

/// Bluetooth class of device: what kind of thing it is.
pub fn kind_from_class(cod: u32) -> Option<&'static str> {
    let major = (cod >> 8) & 0x1F;
    let minor = (cod >> 2) & 0x3F;
    match major {
        0x04 => Some("headset"),
        0x05 if minor & 0x0F == 0x02 || minor & 0x0F == 0x01 => Some("controller"),
        0x05 => match minor >> 4 {
            1 | 3 => Some("keyboard"),
            2 => Some("mouse"),
            _ => None,
        },
        _ => None,
    }
}

pub fn kind_from_name(name: &str) -> &'static str {
    let n = name.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| n.contains(w));
    if has(&["mouse", "mx master", "mx anywhere"]) {
        "mouse"
    } else if has(&["keyboard", "teclado", "keys"]) {
        "keyboard"
    } else if has(&["controller", "gamepad", "dualsense", "dualshock", "wireless controller", "joy-con"]) {
        "controller"
    } else if has(&["headset", "headphone", "buds", "airpods", "fone", "wh-", "wf-", "earbuds", "arctis", "hyperx", "audio", "speaker", "jbl"]) {
        "headset"
    } else {
        "other"
    }
}

const BATTERY_KEY: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x104EA319_6EE2_4701_BD47_8DDBF425BBE5), pid: 2 };
const CLASS_KEY: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x2BD67D8B_8BEB_48D5_87E0_6CDA3428040A), pid: 10 };
const CONNECTED_KEY: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x83DA6326_97A6_4088_9453_A1923F573B29), pid: 15 };

/// One entry of Windows' device list, with what the battery code needs.
struct DevNode {
    id: String,
    name: String,
    battery: Option<u8>,
    connected: Option<bool>,
    class: Option<u32>,
}

fn utf16_prop(buf: &[u8]) -> String {
    let w: Vec<u16> = buf.as_chunks::<2>().0.iter().map(|p| u16::from_le_bytes(*p)).collect();
    String::from_utf16_lossy(&w).trim_end_matches('\0').trim().to_string()
}

/// Every device Windows has present (connected, or paired for Bluetooth).
fn device_nodes() -> Vec<DevNode> {
    let mut out = vec![];
    unsafe {
        let Ok(set) = SetupDiGetClassDevsW(None, PCWSTR::null(), None, DIGCF_PRESENT | DIGCF_ALLCLASSES) else {
            return out;
        };
        let prop = |info: &SP_DEVINFO_DATA, key: &DEVPROPKEY, buf: &mut [u8]| -> Option<usize> {
            let mut ty = DEVPROPTYPE::default();
            let mut need = 0u32;
            SetupDiGetDevicePropertyW(set, info, key, &mut ty, Some(buf), Some(&mut need), 0).ok()?;
            Some((need as usize).min(buf.len()))
        };
        let text = |info: &SP_DEVINFO_DATA, key: &DEVPROPKEY| -> Option<String> {
            let mut b = [0u8; 512];
            prop(info, key, &mut b).map(|n| utf16_prop(&b[..n])).filter(|s| !s.is_empty())
        };
        let mut i = 0;
        loop {
            let mut info = SP_DEVINFO_DATA { cbSize: size_of::<SP_DEVINFO_DATA>() as u32, ..Default::default() };
            if SetupDiEnumDeviceInfo(set, i, &mut info).is_err() {
                break;
            }
            i += 1;
            let mut idb = [0u16; 400];
            let mut need = 0u32;
            let id = if SetupDiGetDeviceInstanceIdW(set, &info, Some(&mut idb), Some(&mut need)).is_ok() {
                String::from_utf16_lossy(&idb[..(need as usize).saturating_sub(1).min(idb.len())])
            } else {
                String::new()
            };
            let mut b = [0u8; 4];
            let battery = prop(&info, &BATTERY_KEY, &mut b).filter(|n| *n >= 1).map(|_| b[0].min(100));
            let mut c = [0u8; 4];
            let connected = prop(&info, &CONNECTED_KEY, &mut c).map(|_| c[0] != 0);
            let mut cb = [0u8; 4];
            let class = prop(&info, &CLASS_KEY, &mut cb).map(|_| u32::from_le_bytes(cb));
            let name = text(&info, &DEVPKEY_Device_FriendlyName)
                .or_else(|| text(&info, &DEVPKEY_Device_BusReportedDeviceDesc))
                .or_else(|| text(&info, &DEVPKEY_Device_DeviceDesc))
                .unwrap_or_default();
            out.push(DevNode { id, name, battery, connected, class });
        }
        let _ = SetupDiDestroyDeviceInfoList(set);
    }
    out
}

fn kind_of_node(d: &DevNode) -> &'static str {
    d.class.and_then(kind_from_class).unwrap_or_else(|| kind_from_name(&d.name))
}

/// Battery levels Windows knows for Bluetooth devices (the same ones Settings shows).
fn bluetooth_batteries() -> Vec<Device> {
    let mut out: Vec<Device> = vec![];
    for d in device_nodes() {
        let Some(percent) = d.battery else { continue };
        if d.connected == Some(false) {
            continue; // paired but not connected: the level would be old
        }
        let kind = kind_of_node(&d);
        let name = clean_device_name(&d.name);
        // One device shows up several times (hands-free, audio, …): keep one.
        if let Some(x) = out.iter_mut().find(|x| x.name == name) {
            x.percent = x.percent.max(Some(percent));
            continue;
        }
        out.push(Device { name, kind, percent: Some(percent), charging: false });
    }
    out
}

/// A USB receiver for a 2.4 GHz mouse, keyboard or headset (only its maker's app reads the battery).
pub fn is_receiver(id: &str, name: &str) -> bool {
    let id = id.to_uppercase();
    let n = name.to_lowercase();
    let usb = id.starts_with("USB\\") || id.starts_with("HID\\");
    let words = ["receiver", "receptor", "unifying", "lightspeed", "hyperspeed", "slipstream", "dongle", "wireless", "2.4"];
    let not = ["bluetooth", "wi-fi", "wifi", "wlan", "network", "ethernet", "802.11", "xbox"];
    usb && words.iter().any(|w| n.contains(w)) && !not.iter().any(|w| n.contains(w))
}

/// What a search for devices found, and why one has no battery level.
#[derive(Serialize, Clone, Debug)]
pub struct Found {
    pub name: String,
    pub kind: &'static str,
    /// xinput, controller, bluetooth or receiver
    pub via: &'static str,
    pub percent: Option<u8>,
    pub charging: bool,
    /// ok, wired, no_level, off or receiver
    pub state: &'static str,
}

#[derive(Serialize)]
pub struct Probe {
    pub pc_battery: Option<Battery>,
    pub found: Vec<Found>,
}

/// Controllers seen by gilrs, with or without a battery level, for the device search.
pub static PADS_SEEN: Mutex<Vec<Found>> = Mutex::new(Vec::new());

fn xinput_found() -> Vec<Found> {
    let mut out = vec![];
    for slot in 0..4u32 {
        let mut st = XINPUT_STATE::default();
        if unsafe { XInputGetState(slot, &mut st) } != 0 {
            continue;
        }
        let n = slot + 1;
        for (dev, name, kind) in [(BATTERY_DEVTYPE_GAMEPAD, format!("Xbox {n}"), "controller"), (BATTERY_DEVTYPE_HEADSET, format!("Headset {n}"), "headset")] {
            let mut info = XINPUT_BATTERY_INFORMATION::default();
            if unsafe { XInputGetBatteryInformation(slot, dev, &mut info) } != 0 {
                continue;
            }
            let (state, percent) = match info.BatteryType.0 {
                0 => continue, // nothing there (no headset plugged into the controller)
                1 => ("wired", None),
                0xFF => ("no_level", None),
                _ => ("ok", Some(xinput_level(info.BatteryLevel.0))),
            };
            out.push(Found { name, kind, via: "xinput", percent, charging: false, state });
        }
    }
    out
}

/// Looks everywhere a battery level can come from and lists every device found.
pub fn probe() -> Probe {
    let mut found = xinput_found();
    found.extend(PADS_SEEN.lock().map(|v| v.clone()).unwrap_or_default());

    let nodes = device_nodes();
    let mut bt: Vec<Found> = vec![];
    for d in &nodes {
        let up = d.id.to_uppercase();
        let is_device = up.starts_with("BTHENUM\\DEV_") || up.starts_with("BTHLE\\DEV_");
        if !is_device && d.battery.is_none() {
            continue;
        }
        if d.name.is_empty() {
            continue;
        }
        let name = clean_device_name(&d.name);
        let off = d.connected == Some(false);
        let percent = if off { None } else { d.battery };
        if let Some(x) = bt.iter_mut().find(|x| x.name == name) {
            x.percent = x.percent.max(percent);
            if x.percent.is_some() {
                x.state = "ok";
            }
            if !off && x.state == "off" {
                x.state = "no_level";
            }
            continue;
        }
        if !is_device && percent.is_none() {
            continue;
        }
        let state = if percent.is_some() { "ok" } else if off { "off" } else { "no_level" };
        bt.push(Found { name, kind: kind_of_node(d), via: "bluetooth", percent, charging: false, state });
    }
    found.extend(bt);

    let mut rx: Vec<Found> = vec![];
    for d in &nodes {
        if is_receiver(&d.id, &d.name) && !rx.iter().any(|x| x.name == d.name) {
            rx.push(Found { name: d.name.clone(), kind: kind_from_name(&d.name), via: "receiver", percent: None, charging: false, state: "receiver" });
        }
    }
    found.extend(rx);

    // The top bar picks up what was just read.
    if let Ok(mut c) = BT_CACHE.lock() {
        *c = None;
    }
    Probe { pc_battery: pc_battery(), found }
}

/// "WH-1000XM4 Hands-Free AG" → "WH-1000XM4".
pub fn clean_device_name(name: &str) -> String {
    let mut n = name.trim().to_string();
    for tail in [" Hands-Free AG", " Hands-Free", " Avrcp Transport", " Stereo", " LE"] {
        if let Some(s) = n.strip_suffix(tail) {
            n = s.trim().to_string();
        }
    }
    n
}

static BT_CACHE: Mutex<Option<(Instant, Vec<Device>)>> = Mutex::new(None);

pub fn get() -> Status {
    let (volume, muted) = endpoint(eRender)
        .and_then(|v| unsafe { Some((v.GetMasterVolumeLevelScalar().ok()?, v.GetMute().ok()?.as_bool())) })
        .map(|(v, m)| (Some(v), m))
        .unwrap_or((None, false));
    let mic_muted = endpoint(eCapture).and_then(|v| unsafe { v.GetMute().ok() }).map(|m| m.as_bool());

    // Going through every device takes a moment, so Bluetooth levels are read once a minute.
    let mut devices = controllers();
    {
        let mut cache = BT_CACHE.lock().unwrap();
        if cache.as_ref().is_none_or(|(t, _)| t.elapsed() > Duration::from_secs(60)) {
            *cache = Some((Instant::now(), bluetooth_batteries()));
        }
        devices.extend(cache.as_ref().map(|(_, d)| d.clone()).unwrap_or_default());
    }

    Status {
        volume,
        muted,
        mic_muted,
        net: network(),
        battery: pc_battery(),
        devices,
        discord: crate::procs::is_running_named(&["discord.exe", "discordptb.exe", "discordcanary.exe"]),
    }
}

// ---------------------------------------------------------------- key presses

/// Virtual-key code for one part of a shortcut like "Ctrl+Shift+M".
pub fn vk_of(part: &str) -> Option<u16> {
    let p = part.trim().to_ascii_uppercase();
    Some(match p.as_str() {
        "CTRL" | "CONTROL" => 0x11,
        "SHIFT" => 0x10,
        "ALT" => 0x12,
        "WIN" | "SUPER" | "META" => 0x5B,
        "SPACE" => 0x20,
        "ENTER" => 0x0D,
        "TAB" => 0x09,
        "PAUSE" => 0x13,
        "HOME" => 0x24,
        "END" => 0x23,
        "INSERT" => 0x2D,
        "DELETE" => 0x2E,
        "PAGEUP" => 0x21,
        "PAGEDOWN" => 0x22,
        s if s.len() == 1 && s.as_bytes()[0].is_ascii_alphanumeric() => s.as_bytes()[0] as u16,
        s if s.starts_with('F') && s.len() <= 3 => {
            let n: u16 = s[1..].parse().ok()?;
            if !(1..=24).contains(&n) {
                return None;
            }
            0x6F + n
        }
        _ => return None,
    })
}

pub fn parse_keys(combo: &str) -> Option<Vec<u16>> {
    let keys: Option<Vec<u16>> = combo.split('+').filter(|s| !s.trim().is_empty()).map(vk_of).collect();
    keys.filter(|k| !k.is_empty())
}

/// Presses a shortcut, the way Discord's own keybinds expect it.
pub fn send_keys(combo: &str) -> Result<(), String> {
    let keys = parse_keys(combo).ok_or_else(|| format!("keys_invalid|{combo}"))?;
    let input = |vk: u16, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let mut seq: Vec<INPUT> = keys.iter().map(|k| input(*k, false)).collect();
    seq.extend(keys.iter().rev().map(|k| input(*k, true)));
    let sent = unsafe { SendInput(&seq, size_of::<INPUT>() as i32) };
    if sent as usize == seq.len() {
        Ok(())
    } else {
        Err("keys_blocked".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_shortcuts() {
        assert_eq!(parse_keys("Ctrl+Shift+M"), Some(vec![0x11, 0x10, b'M' as u16]));
        assert_eq!(parse_keys("alt+f9"), Some(vec![0x12, 0x78]));
        assert_eq!(parse_keys("Ctrl+F25"), None);
        assert_eq!(parse_keys("Ctrl+Nope"), None);
        assert_eq!(parse_keys(""), None);
    }

    #[test]
    fn tells_device_kinds() {
        assert_eq!(kind_from_class(0x240404), Some("headset")); // headset
        assert_eq!(kind_from_class(0x002580), Some("mouse"));
        assert_eq!(kind_from_class(0x002540), Some("keyboard"));
        assert_eq!(kind_from_class(0x002508), Some("controller"));
        assert_eq!(kind_from_name("Logitech MX Master 3"), "mouse");
        assert_eq!(kind_from_name("Galaxy Buds2"), "headset");
        assert_eq!(kind_from_name("Something"), "other");
        assert_eq!(clean_device_name("WH-1000XM4 Hands-Free AG"), "WH-1000XM4");
    }

    #[test]
    fn finds_receivers() {
        assert!(is_receiver("USB\\VID_046D&PID_C52B\\5&1", "Logitech USB Receiver"));
        assert!(is_receiver("HID\\VID_1532&PID_007B", "Razer HyperSpeed Dongle"));
        assert!(!is_receiver("USB\\VID_8087&PID_0026", "Intel(R) Wireless Bluetooth(R)"));
        assert!(!is_receiver("BTHENUM\\DEV_1234", "Wireless Mouse"));
        assert!(!is_receiver("USB\\VID_045E&PID_02FE", "Xbox Wireless Adapter for Windows"));
    }

    #[test]
        fn xinput_steps_become_percentages() {
        assert_eq!(xinput_level(0), 5);
        assert_eq!(xinput_level(3), 100);
    }
}


