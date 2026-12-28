use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::{Duration, Instant};
use windows::{
    core::w,
    Win32::{
        Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE},
        System::Threading::CreateMutexW,
        UI::Input::KeyboardAndMouse::*,
    },
};

pub const BUTTONS: &[(&str, VIRTUAL_KEY)] = &[
    ("Mouse4", VK_XBUTTON1),
    ("Mouse5", VK_XBUTTON2),
    ("Print Screen", VK_SNAPSHOT),
    ("F1", VK_F1),
    ("F2", VK_F2),
    ("F3", VK_F3),
    ("F4", VK_F4),
    ("F5", VK_F5),
    ("F6", VK_F6),
    ("F7", VK_F7),
    ("F8", VK_F8),
    ("F9", VK_F9),
    ("F10", VK_F10),
    ("F11", VK_F11),
    ("F12", VK_F12),
    ("Insert", VK_INSERT),
    ("Home", VK_HOME),
    ("End", VK_END),
    ("Pause", VK_PAUSE),
    ("Num 0", VK_NUMPAD0),
    ("Num 1", VK_NUMPAD1),
    ("Num 2", VK_NUMPAD2),
    ("Num 3", VK_NUMPAD3),
    ("Num 4", VK_NUMPAD4),
    ("Num 5", VK_NUMPAD5),
    ("Num 6", VK_NUMPAD6),
    ("Num 7", VK_NUMPAD7),
    ("Num 8", VK_NUMPAD8),
    ("Num 9", VK_NUMPAD9),
];
pub const INTERVALS: &[u64] = &[3, 5, 10, 15, 20, 30, 45, 60, 90, 120];

#[derive(Serialize, Deserialize, Clone)]
pub struct Config {
    pub enabled: bool,
    pub key: String,
    pub seconds: u64,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            enabled: false,
            key: "Mouse4".into(),
            seconds: 15,
        }
    }
}
impl Config {
    pub fn parse(value: &Value) -> Option<Self> {
        let c: Self = serde_json::from_value(value.clone()).ok()?;
        (c.button().is_some() && INTERVALS.contains(&c.seconds)).then_some(c)
    }
    fn button(&self) -> Option<VIRTUAL_KEY> {
        BUTTONS.iter().find(|(k, _)| *k == self.key).map(|p| p.1)
    }
    pub fn conflict(&self, keys: &[String]) -> bool {
        keys.iter().any(|k| k == &self.key)
    }
}

// One sender per interactive Windows session, including concurrent portable copies.
struct SenderLock(HANDLE);
impl SenderLock {
    fn acquire() -> Option<Self> {
        unsafe {
            let lock = Self(CreateMutexW(None, false, w!("Local\\AzimutRustAutoShot")).ok()?);
            if GetLastError() == ERROR_ALREADY_EXISTS {
                None
            } else {
                Some(lock)
            }
        }
    }
}
impl Drop for SenderLock {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

#[derive(Default)]
struct Schedule {
    next: Option<Instant>,
    pending: u8,
}

impl Schedule {
    fn due(&mut self, now: Instant, period: Duration, active: bool, fresh: bool) -> bool {
        if fresh {
            self.pending = 0;
            self.next = None;
        }
        if self.pending >= 3 {
            return false;
        }
        if !active {
            self.next = None;
            return false;
        }
        let deadline = self.next.get_or_insert(now + period);
        if now < *deadline {
            return false;
        }
        *deadline = now + period;
        true
    }
}

fn inputs(key: VIRTUAL_KEY) -> [INPUT; 2] {
    [false, true].map(|up| {
        if key == VK_XBUTTON1 || key == VK_XBUTTON2 {
            INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 {
                    mi: MOUSEINPUT {
                        mouseData: if key == VK_XBUTTON1 { 1 } else { 2 },
                        dwFlags: if up {
                            MOUSEEVENTF_XUP
                        } else {
                            MOUSEEVENTF_XDOWN
                        },
                        ..Default::default()
                    },
                },
            }
        } else {
            let scan = unsafe { MapVirtualKeyW(key.0 as u32, MAPVK_VK_TO_VSC_EX) };
            let mut flags = KEYBD_EVENT_FLAGS::default();
            if scan >> 8 == 0xe0 {
                flags |= KEYEVENTF_EXTENDEDKEY;
            }
            if up {
                flags |= KEYEVENTF_KEYUP;
            }
            INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: key,
                        wScan: (scan & 255) as u16,
                        dwFlags: flags,
                        ..Default::default()
                    },
                },
            }
        }
    })
}

#[derive(Default)]
pub struct AutoShot {
    pub config: Config,
    schedule: Schedule,
    lock: Option<SenderLock>,
    blocked: bool,
    pub state: &'static str,
}

impl AutoShot {
    pub fn begin_raid(&mut self) {
        self.schedule = Schedule::default();
    }

    pub fn new(config: Config) -> Self {
        Self {
            config,
            state: "idle",
            ..Default::default()
        }
    }

    pub fn tick(
        &mut self,
        folder: bool,
        fresh: bool,
        keys: &[String],
        focused: impl Fn() -> bool,
    ) -> bool {
        let prev = self.state;
        self.state = self.step(folder, fresh, keys, focused);
        self.state != prev
    }

    fn step(
        &mut self,
        folder: bool,
        fresh: bool,
        keys: &[String],
        focused: impl Fn() -> bool,
    ) -> &'static str {
        if !self.config.enabled {
            return "off";
        }
        if self.config.conflict(keys) {
            return "conflict";
        }
        if !folder {
            self.lock = None;
            self.schedule = Schedule::default();
            return "folder";
        }
        if self.lock.is_none() {
            self.lock = SenderLock::acquire();
            if self.lock.is_none() {
                return "duplicate";
            }
        }
        if fresh {
            self.blocked = false;
        }
        if self.blocked {
            return "blocked";
        }
        let active = focused();
        let now = Instant::now();
        let period = Duration::from_secs(self.config.seconds);
        let due = self.schedule.due(now, period, active, fresh);
        if self.schedule.pending >= 3 && self.schedule.next.is_none_or(|t| now >= t) {
            return "missing";
        }
        if !active {
            return "idle";
        }
        if due {
            let Some(key) = self.config.button() else {
                return "blocked";
            };
            let pair = inputs(key);
            // Do not turn the capture key into a shortcut, or release a physically held button.
            unsafe {
                if [key, VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN]
                    .iter()
                    .any(|vk| GetAsyncKeyState(vk.0 as i32) < 0)
                    || !focused()
                {
                    return "waiting";
                }
                let size = std::mem::size_of::<INPUT>() as i32;
                let sent = SendInput(&pair, size);
                if sent != 2 {
                    if sent == 1 {
                        SendInput(&pair[1..], size);
                    }
                    self.blocked = true;
                    return "blocked";
                }
            }
            self.schedule.pending += 1;
        }
        "running"
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn config_and_shortcuts() {
        let mut v = json!({"enabled":true,"key":"Mouse4","seconds":15});
        assert_eq!(Config::parse(&v).unwrap().button(), Some(VK_XBUTTON1));
        v["key"] = json!("F9");
        let c = Config::parse(&v).unwrap();
        assert!(c.conflict(&["F9".into()]));
        assert!(!c.conflict(&["Ctrl+F9".into()]));
        v["seconds"] = json!(0);
        assert!(Config::parse(&v).is_none());
        v["seconds"] = json!(5);
        v["key"] = json!("Alt+F4");
        assert!(Config::parse(&v).is_none());
        assert!(!Config::default().enabled);
    }

    #[test]
    fn pause_and_resume_without_bursts() {
        let mut s = Schedule::default();
        let start = Instant::now();
        let d = Duration::from_secs(5);
        assert!(!s.due(start, d, true, false));
        assert!(!s.due(start + d, d, false, false));
        assert!(!s.due(start + d * 2, d, true, false));
        assert!(s.due(start + d * 3, d, true, false));
        assert!(!s.due(start + d * 3, d, true, false));
        assert!(s.due(start + d * 20, d, true, false));
        assert!(!s.due(start + d * 20, d, true, false));
        s.pending = 3;
        assert!(!s.due(start + d * 21, d, true, false));
        assert!(!s.due(start + d * 22, d, true, true));
        assert!(s.due(start + d * 23, d, true, false));
    }

    #[test]
    fn no_input_when_disabled_outside_game_or_no_folder() {
        let mut a = AutoShot::default();
        a.tick(true, false, &[], || panic!("disabled"));
        assert_eq!(a.state, "off");
        a.config.enabled = true;
        a.tick(false, false, &[], || panic!("missing folder"));
        assert_eq!(a.state, "folder");
        a.tick(true, false, &["Mouse4".into()], || panic!("conflict"));
        assert_eq!(a.state, "conflict");
        let mut s = Schedule::default();
        let d = Duration::from_secs(3);
        let start = Instant::now();
        assert!(!s.due(start, d, true, false));
        assert!(!s.due(start + d * 10, d, false, false));
        assert!(!s.due(start + d * 11, d, true, false));
    }

    #[test]
    fn mouse_and_keyboard_pairs_without_sending_input() {
        unsafe {
            for (key, n) in [(VK_XBUTTON1, 1), (VK_XBUTTON2, 2)] {
                let [down, up] = inputs(key);
                assert_eq!(down.r#type, INPUT_MOUSE);
                assert_eq!(down.Anonymous.mi.mouseData, n);
                assert_eq!(up.Anonymous.mi.mouseData, n);
                assert_eq!(down.Anonymous.mi.dwFlags, MOUSEEVENTF_XDOWN);
                assert_eq!(up.Anonymous.mi.dwFlags, MOUSEEVENTF_XUP);
            }
            let [down, up] = inputs(VK_F6);
            assert_eq!(down.r#type, INPUT_KEYBOARD);
            assert_eq!(down.Anonymous.ki.wVk, VK_F6);
            assert!(!down.Anonymous.ki.dwFlags.contains(KEYEVENTF_KEYUP));
            assert!(up.Anonymous.ki.dwFlags.contains(KEYEVENTF_KEYUP));
        }
    }
}
