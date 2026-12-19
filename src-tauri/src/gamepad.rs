//! Controller support, read in Rust so it works even when the window does not have focus.
//!
//! Xbox-style controllers are read through XInput, which also works while the launcher is
//! hidden, so View + Menu can open it from anywhere. PlayStation, Switch Pro and other
//! controllers are read through gilrs (Windows.Gaming.Input), which Windows only feeds while
//! the launcher has focus. Button presses go to the page as "gamepad" events, and
//! "gamepad-kind" says which button names to show ("xbox", "playstation", "generic").

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use gilrs::{Axis, Button, GamepadId, Gilrs};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::UI::Input::XboxController::{XInputGetState, XINPUT_STATE};

const DPAD_UP: u16 = 0x0001;
const DPAD_DOWN: u16 = 0x0002;
const DPAD_LEFT: u16 = 0x0004;
const DPAD_RIGHT: u16 = 0x0008;
const START: u16 = 0x0010;
const BACK: u16 = 0x0020;
const LSHOULDER: u16 = 0x0100;
const RSHOULDER: u16 = 0x0200;
const BTN_A: u16 = 0x1000;
const BTN_B: u16 = 0x2000;
const BTN_X: u16 = 0x4000;
const BTN_Y: u16 = 0x8000;

const STICK_DEADZONE: i16 = 16000;
const REPEAT_DELAY: Duration = Duration::from_millis(420);
const REPEAT_EVERY: Duration = Duration::from_millis(110);
/// A controller seen through both XInput and gilrs reports each press twice; the copy
/// arriving within this time is dropped.
const SAME_PRESS: Duration = Duration::from_millis(60);

const MICROSOFT: u16 = 0x045E;
const SONY: u16 = 0x054C;
const NINTENDO: u16 = 0x057E;

/// Shared switch so the setting "open with the controller" can be changed at runtime.
#[derive(Clone)]
pub struct GamepadSettings {
    pub open_combo: Arc<AtomicBool>,
}

/// Turns the raw button bits plus the left stick into one bit set.
pub fn effective_buttons(buttons: u16, lx: i16, ly: i16) -> u16 {
    let mut b = buttons;
    if lx > STICK_DEADZONE {
        b |= DPAD_RIGHT;
    }
    if lx < -STICK_DEADZONE {
        b |= DPAD_LEFT;
    }
    if ly > STICK_DEADZONE {
        b |= DPAD_UP;
    }
    if ly < -STICK_DEADZONE {
        b |= DPAD_DOWN;
    }
    b
}

const BUTTONS: [(u16, &str); 10] = [
    (DPAD_UP, "up"),
    (DPAD_DOWN, "down"),
    (DPAD_LEFT, "left"),
    (DPAD_RIGHT, "right"),
    (BTN_A, "a"),
    (BTN_B, "b"),
    (BTN_X, "x"),
    (BTN_Y, "y"),
    (LSHOULDER, "lb"),
    (RSHOULDER, "rb"),
];

const DIRECTIONS: [(u16, &str); 4] = [(DPAD_UP, "up"), (DPAD_DOWN, "down"), (DPAD_LEFT, "left"), (DPAD_RIGHT, "right")];

/// Button names to send for a change from `prev` to `now`. Most buttons count when pressed;
/// View and Menu count when let go, and only if they were not used together as the
/// open/close shortcut. `combo` remembers that while either is still held.
pub fn button_events(prev: u16, now: u16, combo: &mut bool) -> Vec<&'static str> {
    let mut out: Vec<&'static str> =
        BUTTONS.iter().filter(|(bit, _)| now & bit != 0 && prev & bit == 0).map(|(_, n)| *n).collect();
    if now & (START | BACK) == (START | BACK) {
        *combo = true;
    }
    for (bit, name) in [(START, "start"), (BACK, "back")] {
        if prev & bit != 0 && now & bit == 0 && !*combo {
            out.push(name);
        }
    }
    if now & (START | BACK) == 0 {
        *combo = false;
    }
    out
}

fn read_xinput(slot: u32) -> Option<u16> {
    let mut state = XINPUT_STATE::default();
    let r = unsafe { XInputGetState(slot, &mut state) };
    (r == 0).then(|| effective_buttons(state.Gamepad.wButtons.0, state.Gamepad.sThumbLX, state.Gamepad.sThumbLY))
}

fn read_gilrs(pad: &gilrs::Gamepad) -> u16 {
    const MAP: [(Button, u16); 12] = [
        (Button::DPadUp, DPAD_UP),
        (Button::DPadDown, DPAD_DOWN),
        (Button::DPadLeft, DPAD_LEFT),
        (Button::DPadRight, DPAD_RIGHT),
        (Button::South, BTN_A),
        (Button::East, BTN_B),
        (Button::West, BTN_X),
        (Button::North, BTN_Y),
        (Button::LeftTrigger, LSHOULDER),
        (Button::RightTrigger, RSHOULDER),
        (Button::Start, START),
        (Button::Select, BACK),
    ];
    let b = MAP.iter().filter(|(btn, _)| pad.is_pressed(*btn)).fold(0, |acc, (_, bit)| acc | bit);
    let axis = |a| (pad.value(a).clamp(-1.0, 1.0) * 32767.0) as i16;
    effective_buttons(b, axis(Axis::LeftStickX), axis(Axis::LeftStickY))
}

fn kind_of(vendor: Option<u16>) -> &'static str {
    match vendor {
        Some(SONY) => "playstation",
        Some(MICROSOFT) => "xbox",
        Some(NINTENDO) => "nintendo",
        _ => "generic",
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Source {
    XInput(u32),
    Gilrs(GamepadId),
}

#[derive(Default)]
struct Pad {
    prev: u16,
    held: Option<(Instant, Instant)>, // (pressed at, last repeat)
    combo: bool,
}

struct Sender {
    app: AppHandle,
    last: HashMap<&'static str, Instant>,
    kind: &'static str,
}

impl Sender {
    fn send(&mut self, name: &'static str, kind: &'static str) {
        let now = Instant::now();
        if self.last.get(name).is_some_and(|t| now.duration_since(*t) < SAME_PRESS) {
            return;
        }
        self.last.insert(name, now);
        if kind != self.kind {
            self.kind = kind;
            let _ = self.app.emit("gamepad-kind", kind);
        }
        let _ = self.app.emit("gamepad", name);
    }
}

fn step(pad: &mut Pad, now: u16, visible: bool, kind: &'static str, out: &mut Sender) {
    let events = button_events(pad.prev, now, &mut pad.combo);
    pad.prev = now;
    if !visible {
        pad.held = None;
        return;
    }
    for name in events {
        out.send(name, kind);
    }
    // Holding a direction repeats it, like a held arrow key.
    let dir = DIRECTIONS.iter().find(|(bit, _)| now & bit != 0);
    match (dir, pad.held) {
        (Some(_), None) => pad.held = Some((Instant::now(), Instant::now())),
        (Some((_, name)), Some((since, last))) => {
            if since.elapsed() > REPEAT_DELAY && last.elapsed() > REPEAT_EVERY {
                out.send(name, kind);
                pad.held = Some((since, Instant::now()));
            }
        }
        (None, _) => pad.held = None,
    }
}

pub fn start(app: AppHandle, settings: GamepadSettings) {
    thread::spawn(move || {
        let mut gilrs = Gilrs::new().ok();
        let mut pads: HashMap<Source, Pad> = HashMap::new();
        let mut xinput_connected = [false; 4];
        let mut last_scan = Instant::now() - Duration::from_secs(10);
        let mut combo_latched = false;
        let mut out = Sender { app: app.clone(), last: HashMap::new(), kind: "" };

        loop {
            // Asking XInput about empty slots is slow, so look for new controllers every 2 s.
            let rescan = last_scan.elapsed() > Duration::from_secs(2);
            if rescan {
                last_scan = Instant::now();
            }
            let visible = app.get_webview_window("main").and_then(|w| w.is_visible().ok()).unwrap_or(false);
            let mut combined = 0u16;

            for slot in 0..4u32 {
                let i = slot as usize;
                if !xinput_connected[i] && !rescan {
                    continue;
                }
                let Some(now) = read_xinput(slot) else {
                    xinput_connected[i] = false;
                    pads.remove(&Source::XInput(slot));
                    continue;
                };
                xinput_connected[i] = true;
                combined |= now;
                step(pads.entry(Source::XInput(slot)).or_default(), now, visible, "xbox", &mut out);
            }

            let mut gilrs_any = false;
            if let Some(g) = gilrs.as_mut() {
                while g.next_event().is_some() {} // keeps gilrs' view of each controller current
                if rescan {
                    let mut power = vec![];
                    let mut seen = vec![];
                    for (_, pad) in g.gamepads() {
                        if kind_of(pad.vendor_id()) == "xbox" {
                            continue;
                        }
                        let (percent, charging, state) = match pad.power_info() {
                            gilrs::PowerInfo::Discharging(p) => (Some(p), false, "ok"),
                            gilrs::PowerInfo::Charging(p) => (Some(p), true, "ok"),
                            gilrs::PowerInfo::Charged => (Some(100), true, "ok"),
                            gilrs::PowerInfo::Wired => (None, false, "wired"),
                            _ => (None, false, "no_level"),
                        };
                        let name = pad.name().to_string();
                        seen.push(crate::status::Found { name: name.clone(), kind: "controller", via: "controller", percent, charging, state });
                        if percent.is_some() {
                            power.push(crate::status::Device { name, kind: "controller", percent, charging });
                        }
                    }
                    if let Ok(mut v) = crate::status::OTHER_PADS.lock() {
                        *v = power;
                    }
                    if let Ok(mut v) = crate::status::PADS_SEEN.lock() {
                        *v = seen;
                    }
                }
                for (id, pad) in g.gamepads() {
                    gilrs_any = true;
                    let kind = kind_of(pad.vendor_id());
                    if kind == "xbox" {
                        continue; // already read through XInput
                    }
                    let now = read_gilrs(&pad);
                    combined |= now;
                    step(pads.entry(Source::Gilrs(id)).or_default(), now, visible, kind, &mut out);
                }
            }

            let combo = combined & (START | BACK) == (START | BACK);
            if combo && !combo_latched && settings.open_combo.load(Ordering::Relaxed) {
                crate::toggle_visible(&app);
            }
            combo_latched = combo;

            let any = xinput_connected.iter().any(|c| *c) || gilrs_any;
            thread::sleep(if !any {
                Duration::from_millis(500)
            } else if visible {
                Duration::from_millis(16)
            } else {
                Duration::from_millis(60)
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stick_acts_like_dpad() {
        assert_eq!(effective_buttons(0, 20000, 0), DPAD_RIGHT);
        assert_eq!(effective_buttons(0, -20000, 20000), DPAD_LEFT | DPAD_UP);
        assert_eq!(effective_buttons(BTN_A, 1000, -1000), BTN_A); // inside the dead zone
    }

    #[test]
    fn reports_only_new_presses() {
        let mut combo = false;
        assert_eq!(button_events(0, BTN_A | DPAD_UP, &mut combo), vec!["up", "a"]);
        assert!(button_events(BTN_A, BTN_A, &mut combo).is_empty());
        assert_eq!(button_events(BTN_A, BTN_A | RSHOULDER, &mut combo), vec!["rb"]);
    }

    #[test]
    fn view_and_menu_count_on_release_unless_used_together() {
        let mut combo = false;
        assert!(button_events(0, START, &mut combo).is_empty());
        assert_eq!(button_events(START, 0, &mut combo), vec!["start"]);

        // View + Menu together: the shortcut, not two button presses.
        assert!(button_events(0, BACK, &mut combo).is_empty());
        assert!(button_events(BACK, BACK | START, &mut combo).is_empty());
        assert!(button_events(BACK | START, BACK, &mut combo).is_empty());
        assert!(button_events(BACK, 0, &mut combo).is_empty());
        assert!(!combo);
        assert_eq!(button_events(0, BACK, &mut combo), Vec::<&str>::new());
        assert_eq!(button_events(BACK, 0, &mut combo), vec!["back"]);
    }

    #[test]
    fn names_controller_makers() {
        assert_eq!(kind_of(Some(0x054C)), "playstation");
        assert_eq!(kind_of(Some(0x045E)), "xbox");
        assert_eq!(kind_of(Some(0x057E)), "nintendo");
        assert_eq!(kind_of(None), "generic");
    }
}
