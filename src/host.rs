use crate::{
    autoshot::{self, AutoShot},
    engine::{self, Catalog, Request},
    feed::{self, Feed, Squad},
    raid,
    update::Updater,
};
use serde_json::{json, Value};
use std::{
    cell::RefCell,
    env, fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    ptr,
    sync::mpsc,
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    core::{w, Interface, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::*,
        Graphics::Gdi::*,
        System::{Com::*, LibraryLoader::GetModuleHandleW, Threading::*},
        UI::{HiDpi::*, Input::KeyboardAndMouse::*, Shell::*, WindowsAndMessaging::*},
    },
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const TRAY: u32 = WM_APP + 10;
const DRAG: u32 = WM_APP + 11;
#[link(name = "dwmapi", kind = "raw-dylib")]
extern "system" {
    fn DwmSetWindowAttribute(hwnd: HWND, attribute: u32, value: *const i32, size: u32) -> i32;
}
thread_local! {
    static VIEWS:RefCell<Vec<(HWND,ICoreWebView2Controller)>>=const{RefCell::new(Vec::new())};
    static EVENTS:RefCell<Vec<(usize,Value)>>=const{RefCell::new(Vec::new())};
}
fn enqueue(idx: usize, msg: Value) {
    EVENTS.with_borrow_mut(|q| q.push((idx, msg)))
}
unsafe fn resize(hwnd: HWND, c: &ICoreWebView2Controller) {
    let mut r = RECT::default();
    if GetClientRect(hwnd, &mut r).is_ok() {
        let _ = c.SetBounds(r);
    }
}
unsafe extern "system" fn wndproc(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_SIZE => VIEWS.with_borrow(|views| {
            if let Some((_, c)) = views.iter().find(|(win, _)| *win == h) {
                resize(h, c)
            }
        }),
        WM_MOVE => VIEWS.with_borrow(|views| {
            if let Some((_, c)) = views.iter().find(|(win, _)| *win == h) {
                let _ = c.NotifyParentWindowPositionChanged();
            }
        }),
        WM_GETMINMAXINFO => {
            if GetWindowLongPtrW(h, GWL_STYLE) as u32 & WS_THICKFRAME.0 != 0 {
                (*(l.0 as *mut MINMAXINFO)).ptMinTrackSize = POINT { x: 880, y: 590 };
            }
        }
        WM_CLOSE => {
            let _ = ShowWindow(h, SW_HIDE);
        }
        WM_HOTKEY => enqueue(0, json!({"cmd":"key","id":w.0,"combo":l.0 as u32})),
        DRAG => {
            let _ = ReleaseCapture();
            SendMessageW(h, WM_NCLBUTTONDOWN, Some(WPARAM(HTCAPTION as usize)), None);
        }
        TRAY => match l.0 as u32 {
            WM_LBUTTONUP => enqueue(0, json!({"cmd":"show"})),
            WM_RBUTTONUP => {
                if let Ok(menu) = CreatePopupMenu() {
                    for (id, s) in [
                        (1, "План рейда"),
                        (2, "Миникарта"),
                        (3, "Сквозные клики"),
                        (4, "Выход"),
                    ] {
                        let _ = AppendMenuW(menu, MF_STRING, id, &HSTRING::from(s));
                    }
                    let mut p = POINT::default();
                    let _ = GetCursorPos(&mut p);
                    let _ = SetForegroundWindow(h);
                    let choice = TrackPopupMenu(
                        menu,
                        TPM_RETURNCMD | TPM_RIGHTBUTTON,
                        p.x,
                        p.y,
                        None,
                        h,
                        None,
                    )
                    .0;
                    let _ = DestroyMenu(menu);
                    if (1..=4).contains(&choice) {
                        enqueue(
                            0,
                            json!({"cmd":(["","show","mini","pass","quit"][choice as usize])}),
                        )
                    }
                }
            }
            _ => (),
        },
        _ => return DefWindowProcW(h, msg, w, l),
    }
    LRESULT(0)
}
unsafe fn environment(profile: PathBuf) -> Result<ICoreWebView2Environment> {
    let (tx, rx) = mpsc::channel();
    CreateCoreWebView2EnvironmentCompletedHandler::wait_for_async_operation(
        Box::new(move |h| {
            CreateCoreWebView2EnvironmentWithOptions(
                PCWSTR::null(),
                &HSTRING::from(profile.as_os_str()),
                None,
                &h,
            )
            .map_err(webview2_com::Error::WindowsError)
        }),
        Box::new(move |res, e| {
            res?;
            let _ = tx.send(e);
            Ok(())
        }),
    )?;
    rx.recv()?
        .ok_or_else(|| "WebView2 Runtime не найден".into())
}
unsafe fn init_view(
    env: ICoreWebView2Environment,
    hwnd: HWND,
    root: &Path,
    index: usize,
) -> Result<ICoreWebView2> {
    let (tx, rx) = mpsc::channel();
    CreateCoreWebView2ControllerCompletedHandler::wait_for_async_operation(
        Box::new(move |handler| {
            env.CreateCoreWebView2Controller(hwnd, &handler)
                .map_err(webview2_com::Error::WindowsError)
        }),
        Box::new(move |res, c| {
            res?;
            let _ = tx.send(c);
            Ok(())
        }),
    )?;
    let c = rx.recv()?.ok_or("Ошибка создания окна")?;
    resize(hwnd, &c);
    c.SetIsVisible(true)?;
    let v = c.CoreWebView2()?;
    let settings = v.Settings()?;
    settings.SetAreDefaultContextMenusEnabled(false)?;
    settings.SetIsZoomControlEnabled(false)?;
    settings.SetIsStatusBarEnabled(false)?;
    settings.SetAreDevToolsEnabled(false)?;
    if let Ok(extra) = settings.cast::<ICoreWebView2Settings3>() {
        extra.SetAreBrowserAcceleratorKeysEnabled(false)?
    }
    let v3: ICoreWebView2_3 = v.cast()?;
    for (host, folder) in [("azimut.local", "ui"), ("maps.local", "assets")] {
        v3.SetVirtualHostNameToFolderMapping(
            &HSTRING::from(host),
            &HSTRING::from(root.join(folder).as_os_str()),
            COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW,
        )?;
    }
    let mut token = 0;
    v.add_NavigationStarting(
        &NavigationStartingEventHandler::create(Box::new(|_, args| {
            if let Some(args) = args {
                let mut p = PWSTR(ptr::null_mut());
                args.Uri(&mut p)?;
                let src = CoTaskMemPWSTR::from(p).to_string();
                if !src.starts_with("https://azimut.local/index.html") {
                    args.SetCancel(true)?;
                }
            }
            Ok(())
        })),
        &mut token,
    )?;
    v.add_WebMessageReceived(
        &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
            if let Some(a) = args {
                let mut source = PWSTR(ptr::null_mut());
                a.Source(&mut source)?;
                if !CoTaskMemPWSTR::from(source)
                    .to_string()
                    .starts_with("https://azimut.local/index.html")
                {
                    return Ok(());
                }
                let mut raw = PWSTR(ptr::null_mut());
                a.WebMessageAsJson(&mut raw)?;
                if let Ok(msg) =
                    serde_json::from_str::<Value>(&CoTaskMemPWSTR::from(raw).to_string())
                {
                    enqueue(index, msg)
                }
            }
            Ok(())
        })),
        &mut token,
    )?;
    VIEWS.with_borrow_mut(|v| v.push((hwnd, c)));
    v.Navigate(&HSTRING::from(format!(
        "https://azimut.local/index.html?mode={index}"
    )))?;
    Ok(v)
}
fn post(v: &ICoreWebView2, data: &Value) {
    unsafe {
        let _ = v.PostWebMessageAsJson(&HSTRING::from(data.to_string()));
    }
}
unsafe fn show(h: HWND) {
    let _ = ShowWindow(
        h,
        if IsIconic(h).as_bool() {
            SW_RESTORE
        } else {
            SW_SHOW
        },
    );
    let _ = SetForegroundWindow(h);
}
unsafe fn select_folder(h: HWND, title: PCWSTR) -> Option<PathBuf> {
    let dialog = BROWSEINFOW {
        hwndOwner: h,
        lpszTitle: title,
        ulFlags: BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE,
        ..Default::default()
    };
    let id = SHBrowseForFolderW(&dialog);
    if id.is_null() {
        return None;
    }
    let mut buffer = [0; 260];
    let ok = SHGetPathFromIDListW(id, &mut buffer);
    CoTaskMemFree(Some(id as _));
    if !ok.as_bool() {
        return None;
    }
    Some(PathBuf::from(String::from_utf16_lossy(
        &buffer[..buffer.iter().position(|&i| i == 0)?],
    )))
}
unsafe fn documents() -> PathBuf {
    SHGetKnownFolderPath(&FOLDERID_Documents, KF_FLAG_DEFAULT, None)
        .map(|p| PathBuf::from(CoTaskMemPWSTR::from(p).to_string()))
        .unwrap_or_default()
}
unsafe fn in_game() -> bool {
    let window = GetForegroundWindow();
    let mut pid = 0;
    GetWindowThreadProcessId(window, Some(&mut pid));
    let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
        return false;
    };
    let mut buf = [0; 1024];
    let mut len = 1024;
    let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
    let _ = CloseHandle(h);
    ok.is_ok()
        && window == GetForegroundWindow()
        && String::from_utf16_lossy(&buf[..len as usize])
            .to_lowercase()
            .ends_with("\\escapefromtarkov.exe")
}
fn read_json(path: &Path) -> Value {
    fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or(json!({}))
}
fn store(path: &Path, val: &Value) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, val.to_string())?;
    fs::rename(tmp, path)
}
fn prices() -> Option<Value> {
    let out = Command::new(PathBuf::from(env::var_os("SystemRoot")?).join("System32/curl.exe"))
        .creation_flags(0x08000000)
        .args([
            "-fsS",
            "--compressed",
            "--max-time",
            "40",
            "--max-filesize",
            "80000000",
            "https://json.tarkov.dev/regular/items",
        ])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let v: Value = serde_json::from_slice(&out.stdout).ok()?;
    let mut result = json!({});
    for (id, p) in v["data"]["items"].as_object()? {
        if p["lastLowPrice"].is_number() && p["lastScan"].is_string() {
            let no = p["types"]
                .as_array()
                .is_some_and(|a| a.iter().any(|t| t == "noFlea"));
            result[id] = json!([
                if no {
                    json!(-1)
                } else {
                    p["lastLowPrice"].clone()
                },
                p["lastScan"],
                p["avg24hPrice"]
            ]);
        }
    }
    if result.as_object()?.is_empty() {
        None
    } else {
        Some(result)
    }
}

fn toast(v: &ICoreWebView2, text: &str) {
    post(v, &json!({"event":"toast","text":text}))
}
const OVERVIEW: usize = 9;
const DEFAULT_KEYS: [&str; 11] = [
    "F8", "F9", "F10", "F11", "", "", "", "", "", "F7", "Ctrl+F6",
];

struct Overview {
    rect: RECT,
    visible: bool,
    combo: u32,
}
impl Overview {
    unsafe fn begin(mini: HWND, combo: u32, qa: bool) -> Option<Self> {
        let mut rect = RECT::default();
        GetWindowRect(mini, &mut rect).ok()?;
        let visible = IsWindowVisible(mini).as_bool();
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let monitor = MonitorFromWindow(mini, MONITOR_DEFAULTTONEAREST);
        GetMonitorInfoW(monitor, &mut info).ok().ok()?;
        let r = info.rcMonitor;
        // QA exercises the actual window transition away from the user's desktop.
        let (x, y, w, h) = if qa {
            (-10500, -10500, 1280, 720)
        } else {
            (r.left, r.top, r.right - r.left, r.bottom - r.top)
        };
        SetWindowPos(
            mini,
            Some(HWND_TOPMOST),
            x,
            y,
            w,
            h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        )
        .ok()?;
        Some(Self {
            rect,
            visible,
            combo,
        })
    }

    fn held(combo: u32, down: impl Fn(i32) -> bool) -> bool {
        down((combo >> 16) as i32)
            && [
                (MOD_ALT, VK_MENU),
                (MOD_CONTROL, VK_CONTROL),
                (MOD_SHIFT, VK_SHIFT),
            ]
            .iter()
            .all(|(m, k)| combo & m.0 == 0 || down(k.0 as i32))
    }

    unsafe fn restore(self, mini: HWND) {
        let r = self.rect;
        let show = if self.visible {
            SWP_SHOWWINDOW
        } else {
            SWP_HIDEWINDOW
        };
        let _ = SetWindowPos(
            mini,
            Some(HWND_TOPMOST),
            r.left,
            r.top,
            r.right - r.left,
            r.bottom - r.top,
            SWP_NOACTIVATE | show,
        );
    }
}
unsafe fn bind(h: HWND, keys: &Value, shot_key: &str) -> Vec<String> {
    let mut list = vec![];
    // Release all old slots before reassigning one to another action.
    for i in 0..DEFAULT_KEYS.len() {
        let _ = UnregisterHotKey(Some(h), i as i32);
    }
    for (i, key) in DEFAULT_KEYS.iter().enumerate() {
        let default = if i == OVERVIEW && shot_key == "F7" {
            "Ctrl+F7"
        } else {
            key
        };
        let name = keys[i].as_str().unwrap_or(default);
        if name.is_empty() {
            list.push(String::new());
            continue;
        }
        let mut mods = MOD_NOREPEAT;
        if name.contains("Ctrl+") {
            mods |= MOD_CONTROL
        }
        if name.contains("Alt+") {
            mods |= MOD_ALT
        }
        if name.contains("Shift+") {
            mods |= MOD_SHIFT
        }
        let s = name.split('+').next_back().unwrap_or("");
        let vk = if let Some(n) = s
            .strip_prefix('F')
            .and_then(|v| v.parse::<u32>().ok())
            .filter(|n| (1..=11).contains(n))
        {
            111 + n
        } else if s.len() == 1 && s.as_bytes()[0].is_ascii_alphanumeric() && (mods.0 & 3) != 0 {
            s.as_bytes()[0] as u32
        } else {
            0
        };
        if vk > 0 && RegisterHotKey(Some(h), i as i32, mods, vk).is_ok() {
            list.push(name.to_string())
        } else if vk > 111
            && mods == MOD_NOREPEAT
            && RegisterHotKey(Some(h), i as i32, mods | MOD_CONTROL, vk).is_ok()
        {
            list.push(format!("Ctrl+{name}"))
        } else {
            list.push("Занята".to_string())
        }
    }
    list
}
unsafe fn start() -> Result<()> {
    let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
    let root = env::current_exe()?.parent().unwrap().to_path_buf();
    if !root.join("ui/index.html").is_file() {
        return Err(
            "Рядом с приложением нужны папки ui и assets. Распакуйте архив целиком.".into(),
        );
    }
    let qa = env::args().any(|a| a == "--smoke");
    let data = if qa {
        root.join("QA")
    } else if root.join("portable.flag").exists() {
        root.join("Data")
    } else {
        PathBuf::from(env::var_os("LOCALAPPDATA").unwrap_or_default()).join("AzimutRust")
    };
    fs::create_dir_all(&data)?;
    let profile = data.join("profile.json");
    let mut saved = read_json(&profile);
    let mut settings = read_json(&data.join("windows.json"));
    let mut shots = AutoShot::new(autoshot::Config::parse(&settings["shots"]).unwrap_or_default());
    let shot_buttons: Vec<_> = autoshot::BUTTONS.iter().map(|p| p.0).collect();
    let mut updater = Updater::new(&root, &data, settings["autoUpdate"] != false);
    let mut board_ready = false;
    let dir = settings["folder"]
        .as_str()
        .map(PathBuf::from)
        .unwrap_or_else(|| documents().join("Escape from Tarkov/Screenshots"));
    let mut feed = Feed::new(if qa { data.join("shots") } else { dir });
    let installed = if qa {
        fs::create_dir_all(data.join("Logs"))?;
        Some(data.join("Logs"))
    } else {
        raid::installed_logs()
    };
    let mut logs = settings["logs"]
        .as_str()
        .map(PathBuf::from)
        .or_else(|| installed.clone());
    let mut watcher = None;
    let mut raid_since = None;
    let mut catalog = Catalog::load();
    let mut squad = Squad::new();
    let mut squad_err = squad
        .configure(settings["peers"].as_str().unwrap_or(""))
        .err();
    let class = w!("AzimutRust120");
    let instance: HINSTANCE = GetModuleHandleW(None)?.into();
    let icon = LoadImageW(
        None,
        &HSTRING::from(root.join("assets/Navigator.ico").as_os_str()),
        IMAGE_ICON,
        32,
        32,
        LR_LOADFROMFILE,
    )
    .map(|p| HICON(p.0))
    .unwrap_or_default();
    let wc = WNDCLASSW {
        lpfnWndProc: Some(wndproc),
        hInstance: instance,
        hIcon: icon,
        hCursor: LoadCursorW(None, IDC_ARROW)?,
        hbrBackground: HBRUSH(GetStockObject(BLACK_BRUSH).0),
        lpszClassName: class,
        ..Default::default()
    };
    RegisterClassW(&wc);
    let (sw, sh) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));
    let (width, height) = ((sw - 50).min(1460), (sh - 90).min(890));
    let main = CreateWindowExW(
        WS_EX_APPWINDOW,
        class,
        w!("Азимут Rust  •  План рейда"),
        WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
        (sw - width) / 2,
        (sh - height) / 2 - 12,
        width,
        height,
        None,
        None,
        Some(instance),
        None,
    )?;
    DwmSetWindowAttribute(main, 20, &1, 4);
    DwmSetWindowAttribute(main, 35, &0x111310, 4);
    let mut size = settings["size"].as_i64().unwrap_or(380).clamp(260, 800) as i32;
    let mini = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_LAYERED | WS_EX_TOOLWINDOW,
        class,
        w!("Азимут Rust  •  Миникарта"),
        WS_POPUP | WS_CLIPCHILDREN,
        sw - size - 28,
        28,
        size,
        size + 44,
        None,
        None,
        Some(instance),
        None,
    )?;
    let mut tray = NOTIFYICONDATAW {
        cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
        hWnd: main,
        uID: 1,
        uFlags: NIF_ICON | NIF_TIP | NIF_MESSAGE,
        uCallbackMessage: TRAY,
        hIcon: icon,
        ..Default::default()
    };
    for (dst, src) in tray
        .szTip
        .iter_mut()
        .zip(concat!("Азимут Rust · ", env!("CARGO_PKG_VERSION")).encode_utf16())
    {
        *dst = src
    }
    let env = environment(data.join("WebView"))?;
    let board = init_view(env.clone(), main, &root, 0)?;
    let overlay = init_view(env, mini, &root, 1)?;
    let mut keys = if qa {
        DEFAULT_KEYS.iter().map(|s| s.to_string()).collect()
    } else {
        bind(main, &settings["keys"], &shots.config.key)
    };
    let mut map = String::new();
    let mut last_peers = vec![];
    let mut pass = false;
    let mut mini_ready = false;
    let mut current = json!({});
    let mut tick = 0u32;
    let mut loading = false;
    let (tx, rx) = mpsc::channel();
    let mut next_fetch = 0;
    let (scan_tx, scan_rx) = mpsc::channel::<Value>();
    let mut scanning = false;
    let mut visible = false;
    let mut overview: Option<Overview> = None;
    let mut board_active = true;
    let mut last_folder = feed.dir.is_dir();
    let mut msg = MSG::default();
    let _ = Shell_NotifyIconW(NIM_ADD, &tray);
    SetTimer(Some(main), 1, 220, None);
    if qa {
        let _ = SetWindowPos(main, None, -10000, -10000, 1296, 838, SWP_NOZORDER);
        let _ = ShowWindow(main, SW_SHOWNOACTIVATE);
    } else {
        show(main)
    }
    while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
        let _ = TranslateMessage(&msg);
        DispatchMessageW(&msg);
        if msg.message == WM_TIMER && msg.hwnd == main && msg.wParam.0 == 2 {
            if overview
                .as_ref()
                .is_some_and(|o| !Overview::held(o.combo, |k| GetAsyncKeyState(k) < 0))
            {
                enqueue(0, json!({"cmd":"endOverview"}));
            }
        }
        if msg.message == WM_TIMER && msg.hwnd == main && msg.wParam.0 == 1 {
            tick = tick.wrapping_add(1);
            if board_ready && !qa && updater.poll() {
                post(&board, &updater.status());
            }
            if let Ok(result) = scan_rx.try_recv() {
                scanning = false;
                post(&board, &result);
            }
            if qa && tick > 245 {
                PostQuitMessage(1)
            }
            if board_ready && tick % 4 == 0 {
                if let Some((id, minutes)) = watcher.as_mut().and_then(raid::Watch::poll) {
                    if catalog.map(id).is_some() {
                        let started_at = feed::now();
                        // Keep a first screenshot made between the game starting and our poll.
                        let since = started_at.saturating_sub(1500);
                        raid_since = Some((id, since));
                        post(
                            &board,
                            &json!({"event":"raidStart","map":id,"minutes":minutes,"startedAt":started_at,"since":since}),
                        );
                    }
                }
            }
            let fresh = feed.poll(tick % 16 == 0);
            let folder = feed.dir.is_dir();
            if board_ready && !qa && shots.tick(folder, fresh, &keys, || in_game()) {
                let state = json!({"event":"shotState","state":shots.state,"shots":shots.config});
                post(&board, &state);
                if mini_ready {
                    post(&overlay, &state);
                }
            }
            if fresh || folder != last_folder {
                enqueue(0, json!({"cmd":"track"}));
                last_folder = folder;
            }
            if tick % 4 == 0 {
                let peers = squad.tick(&map, feed.track.last());
                if peers != last_peers {
                    last_peers = peers;
                    post(&board, &json!({"event":"peers","members":last_peers}));
                }
                if next_fetch > 0 && feed::now() >= next_fetch {
                    enqueue(0, json!({"cmd":"prices"}))
                }
            }
            if let Ok(result) = rx.try_recv() {
                loading = false;
                if let Some(value) = result {
                    let _ = store(&data.join("prices.json"), &value);
                    post(&board, &json!({"event":"prices","values":value}));
                } else {
                    toast(&board, "Нет свежих цен. Оставлены сохранённые данные.");
                    post(&board, &json!({"event":"prices","values":{}}))
                }
            }
        }
        let queue = EVENTS.with_borrow_mut(std::mem::take);
        for (index, m) in queue {
            let h = if index == 0 { main } else { mini };
            let mut cmd = m["cmd"].as_str().unwrap_or("");
            if cmd == "key" {
                match m["id"].as_u64().unwrap_or(99) {
                    0 => cmd = "pass",
                    1 => cmd = "mini",
                    2 => cmd = "toggle",
                    3 => {
                        show(main);
                        post(&board, &json!({"event":"key","id":3}))
                    }
                    8 => cmd = "toggleShots",
                    9 => cmd = "overview",
                    10 => {
                        show(main);
                        post(&board, &json!({"event":"key","id":10}))
                    }
                    _ => post(&board, &json!({"event":"key","id":m["id"]})),
                }
            }
            match cmd {
                "overview" if overview.is_none() && mini_ready && index == 0 => {
                    let combo = m["combo"].as_u64().unwrap_or(0) as u32;
                    if qa || Overview::held(combo, |k| GetAsyncKeyState(k) < 0) {
                        overview = Overview::begin(mini, combo, qa);
                        if overview.is_some() {
                            post(&overlay, &json!({"event":"overview","active":true}));
                            if !qa && SetTimer(Some(main), 2, 25, None) == 0 {
                                enqueue(0, json!({"cmd":"endOverview"}));
                            }
                        }
                    }
                }
                "endOverview" => {
                    if let Some(o) = overview.take() {
                        let _ = KillTimer(Some(main), 2);
                        o.restore(mini);
                        post(&overlay, &json!({"event":"overview","active":false}));
                    }
                }
                "test" if qa => {
                    fs::write(data.join("results.json"), m.to_string())?;
                }
                "raidFixture" if qa => {
                    fs::write(data.join("Logs/test application_000.log"),
                        "|application|TRACE-NetworkGameCreate profileStatus: Location: bigmap, shortId: TEST42\n|application|GameStarted:100\n")?;
                }
                "fixture" if qa => {
                    let shots = data.join("shots");
                    fs::create_dir_all(&shots)?;
                    let name = if map == "shoreline" {
                        "2026-12-17[12-05-01]_-205.06875, 4, -102.275_0, 0.707, 0, 0.707.png"
                    } else {
                        "2026-12-17[12-05-01]_150, 6, 160_0, 0.707, 0, 0.707.png"
                    };
                    fs::write(shots.join(name), b"fixture")?;
                    let _ = SetWindowPos(
                        mini,
                        None,
                        -10500,
                        -10500,
                        380,
                        424,
                        SWP_NOZORDER | SWP_NOACTIVATE,
                    );
                    let _ = ShowWindow(mini, SW_SHOWNOACTIVATE);
                }
                "snap" if qa => {
                    let name = m["name"].as_str().unwrap_or("screen");
                    if name.bytes().all(|c| c.is_ascii_alphanumeric()) {
                        let stream = SHCreateStreamOnFileEx(
                            &HSTRING::from(data.join(format!("{name}.png")).as_os_str()),
                            0x1011,
                            0,
                            true,
                            None,
                        )?;
                        let view = if m["mini"] == true {
                            overlay.clone()
                        } else {
                            board.clone()
                        };
                        view.CapturePreview(
                            COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                            &stream,
                            &CapturePreviewCompletedHandler::create(Box::new(|_| Ok(()))),
                        )?;
                    }
                }
                "ready" if index == 0 => {
                    board_ready = true;
                    post(
                        &board,
                        &json!({"event":"init","catalog":catalog,"profile":saved}),
                    );
                    post(&board, &updater.status());
                    if let Some(e) = squad_err.take() {
                        toast(&board, &e)
                    }
                    enqueue(0, json!({"cmd":"track"}));
                }
                "ready" => {
                    mini_ready = true;
                    post(&overlay, &json!({"event":"mapAwake","active":visible}));
                    post(
                        &overlay,
                        &json!({"event":"shotState","state":shots.state,"shots":shots.config}),
                    );
                    if current["event"] == "sync" {
                        post(&overlay, &current)
                    }
                }
                "doorAction" if index == 1 && m["map"] == map => {
                    if let (Some(i), Some(kind @ ("room" | "opened"))) =
                        (m["i"].as_u64(), m["kind"].as_str())
                    {
                        post(
                            &board,
                            &json!({"event":"doorAction","map":map,"i":i,"kind":kind}),
                        );
                    }
                }
                "playerOffset" if index == 0 && mini_ready => {
                    if let Some(value @ 0..=20) = m["value"].as_u64() {
                        post(&overlay, &json!({"event":"playerOffset","value":value}));
                    }
                }
                "orbit" if index == 1 => {
                    if let (Some(yaw), Some(tilt)) = (m["yaw"].as_f64(), m["tilt"].as_f64()) {
                        post(
                            &board,
                            &json!({"event":"orbit","yaw":yaw % 360.0,"tilt":tilt.clamp(12.,68.),
                                "autoYaw":m["autoYaw"]==true}),
                        );
                    }
                }
                "terrain" if index == 0 && m["map"] == map => {
                    let w = m["w"].as_u64().unwrap_or_default() as usize;
                    let h = m["h"].as_u64().unwrap_or_default() as usize;
                    if let Some(lines) = catalog.terrain(
                        &map,
                        w,
                        h,
                        m["cells"].as_str().unwrap_or_default(),
                        m["zones"].as_str().unwrap_or_default(),
                    ) {
                        post(&board, &json!({"event":"terrain","map":map,"lines":lines}));
                    }
                }
                "plan" if index == 0 => {
                    squad.share_goals(&m["sharedGoals"]);
                    if let Ok(r) = serde_json::from_value::<Request>(m["request"].clone()) {
                        if catalog.map(&r.map).is_some() {
                            if !map.is_empty() && map != r.map {
                                feed = Feed::new(feed.dir.clone());
                                last_peers.clear();
                                enqueue(0, json!({"cmd":"track"}));
                            }
                            map = r.map.clone();
                            post(
                                &board,
                                &json!({"event":"plan","map":map,"character":m["character"],"plan":catalog.plan(&r)}),
                            );
                        }
                    }
                }
                "sync" if index == 0 => {
                    current = m["payload"].clone();
                    if mini_ready {
                        post(&overlay, &current)
                    }
                }
                "save" if index == 0 => {
                    saved = m["profile"].clone();
                    if store(&profile, &saved).is_err() {
                        toast(&board, "Не удалось сохранить профиль")
                    }
                }
                "ocr" | "ocrLatest" if index == 0 => {
                    if scanning {
                        post(
                            &board,
                            &json!({"event":"ocr","error":"Сканер занят","requestId":m["requestId"]}),
                        );
                    } else {
                        let sender = scan_tx.clone();
                        let dir = feed.dir.clone();
                        let request = m.clone();
                        scanning = true;
                        std::thread::spawn(move || {
                            let _ = sender.send(crate::ocr::job(&request, &dir));
                        });
                    }
                }
                "economy" => {
                    post(
                        &board,
                        &json!({"event":"economy","data":engine::economy(),"quotes":read_json(&data.join("prices.json"))}),
                    );
                    if next_fetch == 0 {
                        enqueue(0, json!({"cmd":"prices"}))
                    }
                }
                "prices" if !loading && !qa => {
                    loading = true;
                    next_fetch = feed::now() + 1800000;
                    let sender = tx.clone();
                    std::thread::spawn(move || {
                        let _ = sender.send(prices());
                    });
                }
                "beginRaid" if index == 0 => {
                    if let Some((id, since)) = raid_since.take() {
                        map = id.into();
                        feed.begin_raid(since);
                        shots.begin_raid();
                        last_peers.clear();
                        enqueue(0, json!({"cmd":"track"}));
                    }
                }
                "new" => {
                    feed = Feed::new(feed.dir.clone());
                    last_peers.clear();
                    enqueue(0, json!({"cmd":"track"}));
                }
                "track" => {
                    let layers = feed
                        .track
                        .last()
                        .map(|f| catalog.layers(&map, f))
                        .unwrap_or_default();
                    post(
                        &board,
                        &json!({"event":"track","track":feed.track,"layers":layers,"found":feed.dir.is_dir()}),
                    );
                }
                "folder" => {
                    if let Some(dir) = select_folder(main, w!("Папка снимков Escape from Tarkov"))
                    {
                        feed = Feed::new(dir);
                        settings["folder"] = json!(feed.dir);
                        enqueue(0, json!({"cmd":"track"}));
                    }
                }
                "raidConfig" if index == 0 => match m["action"].as_str() {
                    Some("folder") => {
                        if let Some(dir) =
                            select_folder(main, w!("Папка Logs или папка Escape from Tarkov"))
                        {
                            let dir = if dir.join("Logs").is_dir() {
                                dir.join("Logs")
                            } else {
                                dir
                            };
                            settings["logs"] = json!(dir);
                            logs = Some(dir);
                        }
                    }
                    Some("auto") => {
                        settings["logs"] = Value::Null;
                        logs = installed.clone();
                    }
                    Some("toggle") => {
                        settings["detectRaid"] = json!(settings["detectRaid"] == false)
                    }
                    _ => {}
                },
                "recent" => {
                    let shots = feed::scan(&feed.dir, 0);
                    post(&board, &json!({"event":"history","shots":shots}));
                }
                "import" if !qa => {
                    if let Some(dir) = env::var_os("LOCALAPPDATA") {
                        if let Ok(source) =
                            fs::read_to_string(PathBuf::from(dir).join("TarkovAzimut/settings.txt"))
                        {
                            let ids = |n| {
                                source
                                    .lines()
                                    .nth(n)
                                    .unwrap_or_default()
                                    .split(',')
                                    .filter(|s| !s.is_empty())
                                    .collect::<Vec<_>>()
                            };
                            post(
                                &board,
                                &json!({"event":"import","character":m["character"],"active":ids(6),"done":ids(16),"checked":ids(13)}),
                            );
                        } else {
                            toast(&board, "Профиль установленного Азимута 1.2.0 не найден")
                        }
                    }
                }
                "archive" => {
                    let n = feed.preview();
                    if n > 0 {
                        let text=format!("Переместить снимки EFT с координатами ({n}) из {} в подпапку «Корзина Азимута»?\n\nФайлы можно вернуть. Место на диске не освободится.",feed.dir.display());
                        if MessageBoxW(
                            Some(main),
                            &HSTRING::from(text),
                            w!("Очистка снимков"),
                            MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2,
                        ) == IDYES
                        {
                            match feed.archive() {
                                Ok((k, _)) => toast(
                                    &board,
                                    &format!("Перемещено в корзину Азимута: {k} из {n}"),
                                ),
                                Err(e) => toast(&board, &e.to_string()),
                            }
                            enqueue(0, json!({"cmd":"recent"}));
                        }
                    } else {
                        toast(&board, "Снимков EFT в выбранной папке нет")
                    }
                }
                "squad" => {
                    if let Some(s) = m["value"].as_str() {
                        match squad.configure(s) {
                            Ok(()) => {
                                last_peers.clear();
                                post(&board, &json!({"event":"peers","members":[]}));
                                settings["peers"] = json!(s);
                                toast(&board, "Состав отряда сохранён")
                            }
                            Err(e) => toast(&board, &e),
                        }
                    }
                }
                "keys" => {
                    settings["keys"] = m["value"].clone();
                    keys = bind(main, &settings["keys"], &shots.config.key);
                    shots = AutoShot::new(shots.config.clone());
                }
                "shots" | "toggleShots" if index == 0 => {
                    let config = if cmd == "toggleShots" {
                        Some(autoshot::Config {
                            enabled: !shots.config.enabled,
                            ..shots.config.clone()
                        })
                    } else {
                        autoshot::Config::parse(&m["value"])
                    };
                    if let Some(config) = config {
                        if config.enabled && config.conflict(&keys) {
                            toast(&board, "Эта кнопка занята горячей клавишей Азимута");
                        } else {
                            let mut next = settings.clone();
                            next["shots"] = json!(config);
                            if store(&data.join("windows.json"), &next).is_ok() {
                                settings = next;
                                shots = AutoShot::new(config);
                            } else {
                                toast(&board, "Не удалось сохранить настройки автоскрина");
                            }
                        }
                    }
                    if mini_ready {
                        post(
                            &overlay,
                            &json!({"event":"shotState","state":shots.state,"shots":shots.config}),
                        );
                    }
                }
                "config" => {
                    for k in ["size", "alpha", "auto"] {
                        if !m[k].is_null() {
                            settings[k] = m[k].clone()
                        }
                    }
                }
                "pass" => {
                    pass = !pass;
                    if !pass {
                        settings["auto"] = json!(false)
                    }
                }
                "mini" if overview.is_none() => {
                    let _ = ShowWindow(
                        mini,
                        if IsWindowVisible(mini).as_bool() {
                            SW_HIDE
                        } else {
                            SW_SHOWNOACTIVATE
                        },
                    );
                }
                "drag" => {
                    let _ = PostMessageW(Some(h), DRAG, WPARAM(0), LPARAM(0));
                }
                "show" => show(main),
                "toggle" => {
                    if IsWindowVisible(main).as_bool() && !IsIconic(main).as_bool() {
                        let _ = ShowWindow(main, SW_HIDE);
                    } else {
                        show(main)
                    }
                }
                "autoUpdate" if index == 0 => {
                    if let Some(enabled) = m["enabled"].as_bool() {
                        settings["autoUpdate"] = json!(enabled);
                        if store(&data.join("windows.json"), &settings).is_ok() {
                            updater.auto = enabled;
                            if enabled && !qa {
                                updater.check();
                            }
                        } else {
                            settings["autoUpdate"] = json!(updater.auto);
                            toast(&board, "Не удалось сохранить настройку обновления");
                        }
                        post(&board, &updater.status());
                    }
                }
                "checkUpdate" if index == 0 && !qa => {
                    updater.check();
                    post(&board, &updater.status());
                }
                "installUpdate" if index == 0 && !qa => match updater.install(true) {
                    Ok(()) => {
                        PostQuitMessage(0);
                        break;
                    }
                    Err(err) => toast(&board, err),
                },
                "quit" => {
                    if !qa {
                        if let Err(err) = updater.on_exit() {
                            MessageBoxW(
                                Some(main),
                                &HSTRING::from(err),
                                w!("Азимут Rust"),
                                MB_ICONWARNING,
                            );
                        }
                    }
                    PostQuitMessage(0);
                    break;
                }
                _ => (),
            }
            if index == 0 && matches!(cmd, "ready" | "raidConfig") {
                watcher = if settings["detectRaid"] == false {
                    None
                } else {
                    logs.clone().map(raid::Watch::new)
                };
            }
            if matches!(
                cmd,
                "squad" | "folder" | "config" | "keys" | "pass" | "raidConfig"
            ) {
                let _ = store(&data.join("windows.json"), &settings);
            }
            if matches!(
                cmd,
                "ready"
                    | "squad"
                    | "folder"
                    | "raidConfig"
                    | "config"
                    | "keys"
                    | "pass"
                    | "mini"
                    | "shots"
                    | "toggleShots"
            ) {
                let next = settings["size"].as_i64().unwrap_or(380).clamp(260, 800) as i32;
                if next != size && overview.is_none() {
                    size = next;
                    let _ = SetWindowPos(
                        mini,
                        Some(HWND_TOPMOST),
                        sw - size - 28,
                        28,
                        size,
                        size + 44,
                        SWP_NOACTIVATE,
                    );
                }
                let alpha = settings["alpha"].as_u64().unwrap_or(97).clamp(25, 100);
                let _ = SetLayeredWindowAttributes(
                    mini,
                    COLORREF(0),
                    ((255 * alpha) / 100) as u8,
                    LWA_ALPHA,
                );
                post(
                    &board,
                    &json!({"event":"windows","config":settings,"dir":feed.dir,"keys":keys,"pass":pass,
                        "logs":logs,"logsFound":logs.as_ref().is_some_and(|p|p.is_dir()),
                        "shots":shots.config,"shotState":shots.state,"shotButtons":shot_buttons,
                        "shotIntervals":autoshot::INTERVALS}),
                );
            }
        }
        let awake = IsWindowVisible(main).as_bool() && !IsIconic(main).as_bool();
        if board_ready && awake != board_active {
            board_active = awake;
            post(&board, &json!({"event":"mapAwake","active":awake}));
        }
        let active = IsWindowVisible(mini).as_bool();
        if active != visible {
            visible = active;
            if mini_ready {
                post(&overlay, &json!({"event":"mapAwake","active":active}));
            }
            post(&board, &json!({"event":"mini","visible":visible}));
        }
        if active {
            let click = overview.is_some() || pass || (settings["auto"] == true && in_game());
            let style = GetWindowLongPtrW(mini, GWL_EXSTYLE);
            let mask = WS_EX_TRANSPARENT.0 as isize;
            let next = if click { style | mask } else { style & !mask };
            if style != next {
                SetWindowLongPtrW(mini, GWL_EXSTYLE, next);
                post(&overlay, &json!({"event":"pass","pass":click}));
            }
        }
    }
    let _ = Shell_NotifyIconW(NIM_DELETE, &tray);
    VIEWS.with_borrow_mut(|vs| {
        for (_, c) in vs.drain(..) {
            let _ = c.Close();
        }
    });
    Ok(())
}
pub fn run() {
    unsafe {
        if let Err(e) = start() {
            MessageBoxW(
                None,
                &HSTRING::from(e.to_string()),
                w!("Азимут Rust"),
                MB_ICONERROR,
            );
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hold_overview() {
        let f7 = (VK_F7.0 as u32) << 16;
        let ctrl = f7 | MOD_CONTROL.0;
        assert!(Overview::held(f7, |k| k == VK_F7.0 as i32));
        assert!(Overview::held(ctrl, |_| true));
        assert!(!Overview::held(ctrl, |k| k == VK_F7.0 as i32));
        assert!(!Overview::held(ctrl, |k| k == VK_CONTROL.0 as i32));
        assert!(!Overview::held(f7, |_| false));
    }
}
