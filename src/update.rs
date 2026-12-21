use serde_json::{json, Value};
use std::{
    env, fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{self, Command},
    sync::mpsc::{self, Receiver, Sender},
    time::{Duration, Instant},
};
use windows::Win32::Security::Cryptography::{BCryptHash, BCRYPT_SHA256_ALG_HANDLE};

const VERSION: &str = env!("CARGO_PKG_VERSION");
const API: &str = "https://api.github.com/repos/Gavkosmig/azimut-eft-rust/releases/latest";
const DOWNLOAD: &str = "https://github.com/Gavkosmig/azimut-eft-rust/releases/download";
const INTERVAL: Duration = Duration::from_secs(6 * 3600);
const NETWORK: &str = "Не удалось связаться с GitHub. Проверьте подключение и повторите попытку.";
const INVALID: &str = "Не удалось подтвердить данные выпуска GitHub.";
const DISK: &str = "Не удалось сохранить обновление. Проверьте свободное место и права на папку.";
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Debug)]
struct Package {
    version: String,
    path: PathBuf,
    size: u64,
    hash: String,
}

fn version(s: &str) -> Option<[u32; 3]> {
    let mut nums = [0; 3];
    let mut parts = s.split('.');
    for n in &mut nums {
        let p = parts.next()?;
        *n = p.parse().ok()?;
        if n.to_string() != p {
            return None;
        }
    }
    parts.next().is_none().then_some(nums)
}

fn release(r: &Value, current: &str, portable: bool, cache: &Path) -> Result<Option<Package>> {
    if r["draft"] != false || r["prerelease"] != false {
        return Err(INVALID);
    }
    let tag = r["tag_name"]
        .as_str()
        .and_then(|v| v.strip_prefix('v'))
        .ok_or(INVALID)?;
    if version(tag).ok_or(INVALID)? <= version(current).ok_or(INVALID)? {
        return Ok(None);
    }
    let suffix = if portable {
        "Portable.zip"
    } else {
        "Setup.exe"
    };
    let name = format!("Azimut-Rust-{tag}-{suffix}");
    let file = r["assets"]
        .as_array()
        .and_then(|a| {
            a.iter()
                .find(|f| f["name"] == name && f["state"] == "uploaded")
        })
        .ok_or(INVALID)?;
    let size = file["size"]
        .as_u64()
        .filter(|x| (1..=128 * 1024 * 1024).contains(x))
        .ok_or(INVALID)?;
    let hash = file["digest"]
        .as_str()
        .and_then(|h| h.strip_prefix("sha256:"))
        .filter(|h| h.len() == 64 && h.bytes().all(|c| c.is_ascii_hexdigit()))
        .ok_or(INVALID)?;
    Ok(Some(Package {
        version: tag.into(),
        path: cache.join(name),
        size,
        hash: hash.to_ascii_lowercase(),
    }))
}

fn system(tool: &str) -> Command {
    let mut c = Command::new(
        PathBuf::from(env::var_os("SystemRoot").unwrap())
            .join("System32")
            .join(tool),
    );
    c.creation_flags(0x08000000);
    c
}

fn curl() -> Command {
    let mut c = system("curl.exe");
    c.args([
        "-q",
        "-fsSL",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--max-redirs",
        "4",
        "--connect-timeout",
        "15",
        "--retry",
        "2",
        "--retry-delay",
        "2",
        "--user-agent",
        concat!("AzimutRust/", env!("CARGO_PKG_VERSION")),
    ]);
    c
}

impl Package {
    fn valid(&self, path: &Path) -> bool {
        if !fs::symlink_metadata(path).is_ok_and(|f| f.is_file() && f.len() == self.size) {
            return false;
        }
        let Ok(bytes) = fs::read(path) else {
            return false;
        };
        let mut digest = [0u8; 32];
        // Windows 10 and newer provide a built-in SHA-256 algorithm handle.
        let ok = unsafe { BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, &bytes, &mut digest).is_ok() };
        ok && digest
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
            == self.hash
    }

    fn fetch(&self) -> Result<()> {
        if self.valid(&self.path) {
            return Ok(());
        }
        fs::create_dir_all(self.path.parent().unwrap()).map_err(|_| DISK)?;
        let tmp = self.path.with_extension(format!("{}.part", process::id()));
        let url = format!(
            "{DOWNLOAD}/v{}/{}",
            self.version,
            self.path.file_name().unwrap().to_string_lossy()
        );
        let result = curl()
            .args([
                "--max-time",
                "240",
                "--max-filesize",
                &self.size.to_string(),
                "--output",
            ])
            .arg(&tmp)
            .arg(url)
            .output();
        let err = if !result.is_ok_and(|o| o.status.success()) {
            "Не удалось скачать обновление. Повторите попытку позже."
        } else if !self.valid(&tmp) {
            "Контрольная сумма не совпала. Установка отменена."
        } else if fs::rename(&tmp, &self.path).is_ok() {
            return Ok(());
        } else {
            DISK
        };
        let _ = fs::remove_file(tmp);
        Err(err)
    }
}

fn latest(current: &str, portable: bool, cache: &Path) -> Result<Option<Package>> {
    let out = curl()
        .args(["--max-time", "35", "--max-filesize", "2000000", API])
        .output()
        .map_err(|_| NETWORK)?;
    if !out.status.success() {
        return Err(NETWORK);
    }
    release(
        &serde_json::from_slice(&out.stdout).map_err(|_| INVALID)?,
        current,
        portable,
        cache,
    )
}

enum State {
    Idle,
    Checking,
    Downloading(String),
    Current,
    Ready(Package),
    Failed(&'static str),
}

pub struct Updater {
    root: PathBuf,
    cache: PathBuf,
    portable: bool,
    state: State,
    tx: Sender<State>,
    rx: Receiver<State>,
    next: Instant,
    pub auto: bool,
}

impl Updater {
    pub fn new(root: &Path, data: &Path, auto: bool) -> Self {
        let (tx, rx) = mpsc::channel();
        let cache = data.join("Updates");
        let failed = cache.join("failed.txt").is_file();
        Self {
            root: root.into(),
            cache,
            portable: root.join("portable.flag").is_file(),
            state: if failed {
                State::Failed("Предыдущая установка не завершилась. Закройте другие копии Азимута и повторите проверку.")
            } else {
                State::Idle
            },
            tx,
            rx,
            next: Instant::now() + if failed { INTERVAL } else { Duration::ZERO },
            auto,
        }
    }

    pub fn status(&self) -> Value {
        let (state, msg) = match &self.state {
            State::Idle => ("idle", ""),
            State::Checking => ("checking", ""),
            State::Downloading(v) => ("downloading", v.as_str()),
            State::Current => ("current", ""),
            State::Ready(p) => ("ready", p.version.as_str()),
            State::Failed(reason) => ("error", *reason),
        };
        json!({"event":"update","state":state,"message":msg,"current":VERSION,"auto":self.auto,"portable":self.portable})
    }

    pub fn check(&mut self) {
        if matches!(
            self.state,
            State::Checking | State::Downloading(_) | State::Ready(_)
        ) {
            return;
        }
        self.next = Instant::now() + INTERVAL;
        self.state = State::Checking;
        let (tx, portable, cache) = (self.tx.clone(), self.portable, self.cache.clone());
        std::thread::spawn(move || {
            let state = match latest(VERSION, portable, &cache) {
                Ok(None) => {
                    let _ = fs::remove_file(cache.join("failed.txt"));
                    State::Current
                }
                Ok(Some(p)) => {
                    let _ = tx.send(State::Downloading(p.version.clone()));
                    match p.fetch() {
                        Ok(()) => State::Ready(p),
                        Err(e) => State::Failed(e),
                    }
                }
                Err(e) => State::Failed(e),
            };
            let _ = tx.send(state);
        });
    }

    pub fn poll(&mut self) -> bool {
        if let Ok(state) = self.rx.try_recv() {
            self.state = state;
            return true;
        }
        if self.auto && Instant::now() >= self.next && !matches!(self.state, State::Ready(_)) {
            self.check();
            return true;
        }
        false
    }

    pub fn install(&self, restart: bool) -> Result<()> {
        let State::Ready(p) = &self.state else {
            return Err("Нет готового обновления.");
        };
        let mut cmd = helper(&self.root, p, self.portable, restart);
        cmd.spawn()
            .map_err(|_| "Не удалось запустить обновление через Windows PowerShell.")?;
        Ok(())
    }

    pub fn on_exit(&self) -> Result<()> {
        if self.auto && matches!(self.state, State::Ready(_)) {
            self.install(false)?
        }
        Ok(())
    }
}

fn helper(root: &Path, p: &Package, portable: bool, restart: bool) -> Command {
    // All dynamic data is passed as values. Only the script compiled into this binary runs.
    let mut cmd = system("WindowsPowerShell/v1.0/powershell.exe");
    cmd.args([
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        include_str!("apply-update.ps1"),
    ])
    .current_dir(p.path.parent().unwrap())
    .env("AZ_PARENT", process::id().to_string())
    .env("AZ_ROOT", root)
    .env("AZ_FILE", &p.path)
    .env("AZ_HASH", &p.hash)
    .env("AZ_VERSION", &p.version)
    .env("AZ_PORTABLE", if portable { "1" } else { "0" })
    .env("AZ_RESTART", if restart { "1" } else { "0" });
    cmd
}
#[cfg(test)]
mod tests {
    use super::*;
    fn metadata() -> Value {
        let asset = |suffix: &str| {
            json!({"name":format!("Azimut-Rust-1.10.0-{suffix}"),
            "state":"uploaded","size":3,"digest":"sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"})
        };
        json!({"draft":false,"prerelease":false,"tag_name":"v1.10.0",
            "assets":[asset("Setup.exe"),asset("Portable.zip")]})
    }

    #[test]
    fn stable_upgrade_only() {
        let mut r = metadata();
        let dir = Path::new("obj");
        assert!(release(&r, "1.9.9", false, dir).unwrap().is_some());
        for v in ["1.10.0", "2.0.0"] {
            assert!(release(&r, v, false, dir).unwrap().is_none());
        }
        for k in ["draft", "prerelease"] {
            r[k] = json!(true);
            assert!(release(&r, "1.2.0", true, dir).is_err());
            r[k] = json!(false);
        }
        for v in ["v2.0.0-beta", "2.0.0", "v2.1", "v2.0.0/../x", "v2.0.01"] {
            r["tag_name"] = json!(v);
            assert!(release(&r, "1.2.0", true, dir).is_err());
        }
    }

    #[test]
    fn matches_only_expected_asset() {
        let dir = Path::new("obj");
        let mut r = metadata();
        for (portable, suffix) in [(true, "Portable.zip"), (false, "Setup.exe")] {
            let p = release(&r, "1.2.0", portable, dir).unwrap().unwrap();
            assert!(p.path.ends_with(format!("Azimut-Rust-1.10.0-{suffix}")));
        }
        for key in ["name", "state", "digest", "size"] {
            r["assets"][0][key] = Value::Null;
            assert!(release(&r, "1.2.0", false, dir).is_err());
            r = metadata();
        }
    }

    #[test]
    fn verifies_digest_and_length() {
        let temp = env::temp_dir().join(format!("azimut-check-{}", process::id()));
        fs::create_dir(&temp).unwrap();
        let p = release(&metadata(), "1.2.0", true, &temp).unwrap().unwrap();
        for (data, ok) in [("abc", true), ("abd", false), ("ab", false)] {
            fs::write(&p.path, data).unwrap();
            assert_eq!(p.valid(&p.path), ok);
        }
        fs::remove_file(p.path).unwrap();
        fs::remove_dir(temp).unwrap();
    }

    #[test]
    fn automatic_install_can_be_disabled() {
        let dir = Path::new("obj");
        let mut u = Updater::new(dir, dir, false);
        assert!(!u.poll());
        assert!(u.install(true).is_err());
        u.state = State::Ready(release(&metadata(), "1.2.0", true, dir).unwrap().unwrap());
        assert_eq!(u.status()["message"], "1.10.0");
        assert!(u.on_exit().is_ok());
        assert!(!u.poll());
    }

    #[test]
    fn embedded_helper_rechecks_before_install() {
        let root = env::temp_dir().join(format!("Azimut проверка {}", process::id()));
        fs::create_dir(&root).unwrap();
        let mut p = release(&metadata(), "1.2.0", true, &root).unwrap().unwrap();
        p.version = "999.0.0".into();
        fs::copy(env::current_exe().unwrap(), root.join("AzimutRust.exe")).unwrap();
        fs::write(root.join("portable.flag"), "").unwrap();
        fs::write(&p.path, "abd").unwrap();
        let out = helper(&root, &p, true, false)
            .env("AZ_PARENT", "2147483647")
            .output()
            .unwrap();
        assert!(!out.status.success());
        assert_eq!(
            fs::read_to_string(root.join("failed.txt")).unwrap(),
            "Invalid package digest"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[ignore = "Downloads the public GitHub release to obj for a manual integration check"]
    fn github_download() {
        let dir = env::current_dir().unwrap().join("obj/live-update");
        for portable in [true, false] {
            let p = latest("1.2.0", portable, &dir).unwrap().unwrap();
            p.fetch().unwrap();
            assert!(p.valid(&p.path));
            println!("Verified {}", p.path.display());
        }
    }
}
