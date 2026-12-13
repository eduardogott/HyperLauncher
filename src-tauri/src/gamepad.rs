//! Xbox-style (XInput) controller support, read in Rust so it works even when
//! the window does not have keyboard focus. Button presses are sent to the page
//! as "gamepad" events; View + Menu held together opens the launcher from anywhere.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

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

/// Names of the buttons that went from released to pressed.
pub fn newly_pressed(prev: u16, now: u16) -> Vec<&'static str> {
    BUTTONS.iter().filter(|(bit, _)| now & bit != 0 && prev & bit == 0).map(|(_, n)| *n).collect()
}

const BUTTONS: [(u16, &str); 12] = [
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
    (START, "start"),
    (BACK, "back"),
];

const DIRECTIONS: [(u16, &str); 4] = [(DPAD_UP, "up"), (DPAD_DOWN, "down"), (DPAD_LEFT, "left"), (DPAD_RIGHT, "right")];

fn read(slot: u32) -> Option<u16> {
    let mut state = XINPUT_STATE::default();
    let r = unsafe { XInputGetState(slot, &mut state) };
    (r == 0).then(|| effective_buttons(state.Gamepad.wButtons.0, state.Gamepad.sThumbLX, state.Gamepad.sThumbLY))
}

pub fn start(app: AppHandle, settings: GamepadSettings) {
    thread::spawn(move || {
        let mut prev = [0u16; 4];
        let mut connected = [false; 4];
        let mut last_scan = Instant::now() - Duration::from_secs(10);
        let mut held_since: [Option<(Instant, Instant)>; 4] = [None; 4]; // (pressed at, last repeat)
        let mut combo_latched = false;

        loop {
            // Asking about empty slots is slow, so look for new controllers only every 2 s.
            let rescan = last_scan.elapsed() > Duration::from_secs(2);
            if rescan {
                last_scan = Instant::now();
            }
            let visible = app
                .get_webview_window("main")
                .and_then(|w| w.is_visible().ok())
                .unwrap_or(false);

            let mut combined = 0u16;
            for slot in 0..4u32 {
                let i = slot as usize;
                if !connected[i] && !rescan {
                    continue;
                }
                let Some(now) = read(slot) else {
                    connected[i] = false;
                    prev[i] = 0;
                    continue;
                };
                connected[i] = true;
                combined |= now;

                if visible {
                    for name in newly_pressed(prev[i], now) {
                        let _ = app.emit("gamepad", name);
                    }
                    // Holding a direction repeats it, like a held arrow key.
                    let dir = DIRECTIONS.iter().find(|(bit, _)| now & bit != 0);
                    match (dir, held_since[i]) {
                        (Some(_), None) => held_since[i] = Some((Instant::now(), Instant::now())),
                        (Some((_, name)), Some((since, last))) => {
                            if since.elapsed() > REPEAT_DELAY && last.elapsed() > REPEAT_EVERY {
                                let _ = app.emit("gamepad", *name);
                                held_since[i] = Some((since, Instant::now()));
                            }
                        }
                        (None, _) => held_since[i] = None,
                    }
                }
                prev[i] = now;
            }

            let combo = combined & (START | BACK) == (START | BACK);
            if combo && !combo_latched && settings.open_combo.load(Ordering::Relaxed) {
                crate::toggle_visible(&app);
            }
            combo_latched = combo;

            let any = connected.iter().any(|c| *c);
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
        assert_eq!(newly_pressed(0, BTN_A | DPAD_UP), vec!["up", "a"]);
        assert!(newly_pressed(BTN_A, BTN_A).is_empty());
        assert_eq!(newly_pressed(BTN_A, BTN_A | RSHOULDER), vec!["rb"]);
    }
}
