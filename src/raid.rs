use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::SystemTime,
};
use windows::{core::w, Win32::System::Registry::*};

pub fn installed_logs() -> Option<PathBuf> {
    let mut buf = [0u16; 1024];
    let mut size = std::mem::size_of_val(&buf) as u32;
    unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            w!("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\EscapeFromTarkov"),
            w!("InstallLocation"),
            RRF_RT_REG_SZ | RRF_SUBKEY_WOW6432KEY,
            None,
            Some(buf.as_mut_ptr().cast()),
            Some(&mut size),
        )
        .ok()
        .ok()?;
    }
    let dir = String::from_utf16_lossy(&buf[..buf.iter().position(|&x| x == 0)?]);
    (!dir.is_empty()).then(|| PathBuf::from(dir).join("Logs"))
}

fn location(name: &str) -> Option<&'static str> {
    Some(match name.to_ascii_lowercase().as_str() {
        "bigmap" => "customs",
        "factory4_day" | "factory4_night" => "factory",
        "rezervbase" => "reserve",
        "sandbox" | "sandbox_high" => "ground-zero",
        "tarkovstreets" => "streets-of-tarkov",
        "interchange" => "interchange",
        "lighthouse" => "lighthouse",
        "woods" => "woods",
        "shoreline" => "shoreline",
        "terminal" => "terminal",
        _ => return None,
    })
}

#[derive(Default)]
struct Session {
    pending: Option<(&'static str, String)>,
    last: String,
}

impl Session {
    fn read(&mut self, text: &str) -> Option<&'static str> {
        let mut started = None;
        for line in text.lines() {
            let Some((_, event)) = line.split_once("|application|") else {
                continue;
            };
            if event.starts_with("MatchingCompleted:") {
                self.pending = None;
            } else if event.starts_with("TRACE-NetworkGameCreate profileStatus:") {
                self.pending = None;
                let Some((_, rest)) = event.split_once("Location: ") else {
                    continue;
                };
                let Some(map) = location(rest.split(',').next()?.trim()) else {
                    continue;
                };
                let Some((_, rest)) = rest.split_once("shortId: ") else {
                    continue;
                };
                let id = rest.split(|c: char| !c.is_ascii_alphanumeric()).next()?;
                if !id.is_empty() && id != self.last {
                    self.pending = Some((map, id.to_string()));
                }
            } else if event.starts_with("GameStarted:") {
                if let Some((map, id)) = self.pending.take() {
                    self.last = id;
                    started = Some(map);
                }
            }
        }
        started
    }
}

pub struct Watch {
    pub root: PathBuf,
    stamp: Option<SystemTime>,
    folder: PathBuf,
    file: PathBuf,
    offset: u64,
    partial: Vec<u8>,
    session: Session,
    baseline: bool,
}

fn latest(dir: &Path, folder: bool) -> Option<PathBuf> {
    dir.read_dir()
        .ok()?
        .flatten()
        .filter(|e| {
            let name = e.file_name();
            let name = name.to_string_lossy();
            if folder {
                name.starts_with("log_") && e.file_type().is_ok_and(|t| t.is_dir())
            } else {
                name.contains(" application_")
                    && name.ends_with(".log")
                    && e.file_type().is_ok_and(|t| t.is_file())
            }
        })
        .map(|e| e.path())
        .max()
}

impl Watch {
    pub fn new(root: PathBuf) -> Self {
        let mut watch = Self {
            root,
            stamp: None,
            folder: PathBuf::new(),
            file: PathBuf::new(),
            offset: 0,
            partial: vec![],
            session: Session::default(),
            baseline: true,
        };
        // Prime the parser during loading, but never replay a previous start on launch.
        watch.poll();
        watch
    }

    pub fn poll(&mut self) -> Option<&'static str> {
        let stamp = fs::metadata(&self.root).ok()?.modified().ok()?;
        if self.stamp != Some(stamp) {
            let newest = latest(&self.root, true).unwrap_or_else(|| self.root.clone());
            if newest > self.folder {
                self.session.pending = None;
                self.folder = newest;
            }
            self.stamp = Some(stamp);
        }
        let Some(path) = latest(&self.folder, false) else {
            self.baseline = false;
            return None;
        };
        // EFT names log folders by timestamp and files by rotation number.
        // Cleanup can expose an older file. Never consume it as a new session.
        if path < self.file {
            return None;
        }
        let mut file = fs::File::open(&path).ok()?;
        let size = file.metadata().ok()?.len();
        if path == self.file && size < self.offset {
            self.session.pending = None;
            self.baseline = true;
        }
        if path != self.file || size < self.offset {
            self.file = path;
            self.offset = 0;
            self.partial.clear();
        }
        const LIMIT: u64 = 4 * 1024 * 1024;
        if size - self.offset > LIMIT {
            self.offset = size - LIMIT;
            self.partial.clear();
            self.session.pending = None;
        }
        let before = self.partial.len();
        if size > self.offset {
            file.seek(SeekFrom::Start(self.offset)).ok()?;
            let n = file
                .take(size - self.offset)
                .read_to_end(&mut self.partial)
                .ok()?;
            self.offset += n as u64;
        }
        let baseline = std::mem::take(&mut self.baseline);
        if self.partial.len() == before {
            return None;
        }
        let mut result = None;
        if let Some(i) = self.partial.iter().rposition(|b| *b == b'\n') {
            result = self
                .session
                .read(&String::from_utf8_lossy(&self.partial[..=i]));
            self.partial.drain(..=i);
        }
        if self.partial.len() > 8192 {
            self.partial.clear();
        }
        if baseline {
            None
        } else {
            result
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    const CREATE: &str = "12:01|Debug|application|TRACE-NetworkGameCreate profileStatus: 'Profileid=test, Status: Busy, RaidMode: Online, Location: bigmap, Sid=test, GameMode: deathmatch, shortId: ABC123'\n";
    const START: &str = "12:02|Info|application|GameStarted:285.03(285.03)\n";

    #[test]
    fn only_a_confirmed_new_supported_raid_changes_the_map() {
        let mut state = Session::default();
        assert_eq!(state.read(START), None);
        assert_eq!(state.read(CREATE), None);
        assert_eq!(state.read("|application|GameCreated:10\n"), None);
        assert_eq!(state.read(START), Some("customs"));
        assert_eq!(state.read(&format!("{CREATE}{START}")), None);
        assert_eq!(
            state.read(&format!("{CREATE}{START}").replace("ABC123", "XYZ654")),
            Some("customs")
        );
        state.read(CREATE);
        state.read(&CREATE.replace("bigmap", "laboratory"));
        assert_eq!(state.read(START), None);
        state.read(CREATE);
        state.read("|application|MatchingCompleted:1\n");
        assert_eq!(state.read(START), None);
        assert_eq!(
            state.read(&format!("{CREATE}{START}").replace("bigmap", "Sandbox_high")),
            Some("ground-zero")
        );
    }

    #[test]
    fn follow_only_new_complete_records_and_rotate() {
        let root = std::env::temp_dir().join(format!(
            "azimut-log-{}-{}",
            std::process::id(),
            crate::feed::now()
        ));
        let folder = root.join("log_2026.01");
        fs::create_dir_all(&folder).unwrap();
        let file = folder.join("game application_000.log");
        fs::write(&file, format!("{CREATE}{START}")).unwrap();
        let mut watch = Watch::new(root.clone());
        assert_eq!(watch.poll(), None);
        let mut out = fs::OpenOptions::new().append(true).open(&file).unwrap();
        write!(out, "{CREATE}{START}{}", CREATE.replace("ABC123", "NEXT01")).unwrap();
        assert_eq!(watch.poll(), None);
        write!(out, "{}", START.trim_end()).unwrap();
        assert_eq!(watch.poll(), None);
        writeln!(out).unwrap();
        assert_eq!(watch.poll(), Some("customs"));
        assert_eq!(watch.poll(), None);
        drop(out);
        fs::write(
            folder.join("game application_001.log"),
            format!("{CREATE}{START}").replace("bigmap", "Woods"),
        )
        .unwrap();
        assert_eq!(watch.poll(), Some("woods"));
        fs::remove_file(folder.join("game application_001.log")).unwrap();
        assert_eq!(watch.poll(), None, "older log must not restart a raid");
        let next = root.join("log_2026.02");
        fs::create_dir(&next).unwrap();
        fs::write(
            next.join("game application_000.log"),
            format!("{CREATE}{START}").replace("ABC123", "LAST01"),
        )
        .unwrap();
        assert_eq!(watch.poll(), Some("customs"));
        fs::remove_dir_all(&next).unwrap();
        assert_eq!(watch.poll(), None);
        fs::remove_dir_all(&root).unwrap();
    }
}
