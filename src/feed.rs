use crate::engine::{parse, Fix};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    net::{Ipv4Addr, SocketAddr, UdpSocket},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn info(dir: &Path, name: &str) -> Option<(u64, u64)> {
    let meta = fs::symlink_metadata(dir.join(name)).ok()?;
    if !meta.file_type().is_file() {
        return None;
    }
    Some((
        meta.modified()
            .ok()?
            .duration_since(UNIX_EPOCH)
            .ok()?
            .as_millis() as u64,
        meta.len(),
    ))
}
pub fn scan(dir: &Path, since: u64) -> Vec<Fix> {
    let mut list = vec![];
    if let Ok(files) = dir.read_dir() {
        for file in files.flatten() {
            let name = file.file_name().to_string_lossy().to_string();
            if !name.to_ascii_lowercase().ends_with(".png") {
                continue;
            }
            if let Some((t, _)) = info(dir, &name) {
                if t >= since {
                    if let Some(f) = parse(&name, t) {
                        list.push(f)
                    }
                }
            }
        }
    }
    list.sort_by_key(|f| f.t);
    list
}
pub struct Feed {
    pub dir: PathBuf,
    pub track: Vec<Fix>,
    since: u64,
    seen: HashMap<String, u64>,
    last_change: Option<SystemTime>,
    pub batch: Vec<(String, (u64, u64))>,
}
impl Feed {
    pub fn begin_raid(&mut self, since: u64) {
        *self = Self::new(self.dir.clone());
        self.since = since;
    }

    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            track: vec![],
            since: now(),
            seen: HashMap::new(),
            last_change: None,
            batch: vec![],
        }
    }
    pub fn poll(&mut self, force: bool) -> bool {
        let change = fs::metadata(&self.dir).and_then(|m| m.modified()).ok();
        if self.last_change == change && !force {
            return false;
        }
        self.last_change = change;
        let mut fresh = false;
        for f in scan(&self.dir, self.since) {
            if self.seen.get(&f.file) == Some(&f.t) {
                continue;
            }
            self.seen.insert(f.file.clone(), f.t);
            self.track.retain(|p| p.file != f.file);
            self.track.push(f);
            fresh = true;
        }
        if fresh {
            self.track.sort_by_key(|p| p.t);
            self.since = self.track.last().unwrap().t
        }
        fresh
    }
    pub fn preview(&mut self) -> usize {
        self.batch = scan(&self.dir, 0)
            .into_iter()
            .filter_map(|f| Some((f.file.clone(), info(&self.dir, &f.file)?)))
            .collect();
        self.batch.len()
    }
    pub fn archive(&mut self) -> std::io::Result<(usize, PathBuf)> {
        use std::os::windows::fs::MetadataExt;
        let root = self.dir.join("Корзина Азимута");
        fs::create_dir_all(&root)?;
        for p in [&root, &self.dir] {
            if fs::symlink_metadata(p)?.file_attributes() & 0x400 != 0 {
                return Err(std::io::ErrorKind::PermissionDenied.into());
            }
        }
        let dest = root.join(format!("Rust-{}", now()));
        fs::create_dir(&dest)?;
        let mut n = 0;
        for (name, fingerprint) in self.batch.drain(..) {
            if info(&self.dir, &name) == Some(fingerprint)
                && fs::rename(self.dir.join(&name), dest.join(&name)).is_ok()
            {
                n += 1
            }
        }
        Ok((n, dest))
    }
}
const PORT: u16 = 42951;
pub struct Squad {
    socket: Option<UdpSocket>,
    members: Vec<SocketAddr>,
    received: HashMap<SocketAddr, (u64, Value)>,
}
impl Squad {
    pub fn new() -> Self {
        Self {
            socket: None,
            members: vec![],
            received: HashMap::new(),
        }
    }
    pub fn configure(&mut self, s: &str) -> Result<(), String> {
        let mut v = vec![];
        for host in s.split([',', ';', ' ', '\n']).filter(|h| !h.is_empty()) {
            let ip = host
                .parse::<Ipv4Addr>()
                .map_err(|_| format!("Проверьте адрес {host}"))?;
            if ip.is_multicast() || ip.is_broadcast() || ip.is_unspecified() {
                return Err("Укажите IPv4 напарника".into());
            }
            let addr = SocketAddr::from((ip, PORT));
            if !v.contains(&addr) {
                v.push(addr)
            }
        }
        if v.len() > 16 {
            return Err("Можно добавить до 16 адресов".into());
        }
        if v.is_empty() {
            self.socket = None
        } else if self.socket.is_none() {
            let s = UdpSocket::bind(("0.0.0.0", PORT))
                .map_err(|_| "Порт 42951 занят. Закройте другой клиент отряда.")?;
            s.set_nonblocking(true).map_err(|e| e.to_string())?;
            self.socket = Some(s)
        }
        self.members = v;
        self.received.clear();
        Ok(())
    }
    pub fn tick(&mut self, map: &str, fix: Option<&Fix>) -> Vec<Value> {
        let mut result = vec![];
        let Some(sock) = self.socket.as_ref() else {
            return result;
        };
        let msg = if let Some(f) = fix {
            format!(
                "TN1|{}|{}|{}|{}|{}",
                map,
                f.p[0],
                f.p[1],
                f.h.map(|x| x.to_string()).unwrap_or_default(),
                f.t * 10000 + 621355968000000000
            )
        } else {
            format!("TN1|{map}|")
        };
        for a in &self.members {
            let _ = sock.send_to(msg.as_bytes(), a);
        }
        let mut buf = [0; 200];
        for _ in 0..48 {
            let Ok((n, addr)) = sock.recv_from(&mut buf) else {
                break;
            };
            if n > 160 || !self.members.contains(&addr) {
                continue;
            }
            let Ok(s) = std::str::from_utf8(&buf[..n]) else {
                continue;
            };
            let f: Vec<_> = s.split('|').collect();
            if f.first() != Some(&"TN1") {
                continue;
            }
            if f.len() == 3 {
                self.received.insert(addr, (now(), json!({"map":f[1]})));
                continue;
            }
            if f.len() != 6 {
                continue;
            }
            if let (Ok(x), Ok(z), Ok(t)) = (
                f[2].parse::<f64>(),
                f[3].parse::<f64>(),
                f[5].parse::<u64>(),
            ) {
                if x.abs() < 1e6 && z.abs() < 1e6 && t > 621355968000000000 {
                    self.received.insert(addr,(now(),json!({"p":[x,z],"map":f[1],"h":f[4].parse::<f64>().ok(),"t":(t-621355968000000000)/10000})));
                }
            }
        }
        for (i, a) in self.members.iter().enumerate() {
            let mut item = json!({"id":i+1,"ip":a.ip().to_string(),"online":false});
            if let Some((time, data)) = self.received.get(a) {
                if now().saturating_sub(*time) < 6500 {
                    item["online"] = json!(true);
                    item["map"] = data["map"].clone();
                    if data["map"] == map {
                        item["fix"] = data.clone()
                    }
                }
            }
            result.push(item)
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn safe_cleanup() {
        let dir =
            std::env::temp_dir().join(format!("azimut-check-{}-{}", std::process::id(), now()));
        fs::create_dir(&dir).unwrap();
        let mut watch = Feed::new(dir.clone());
        watch.since = 0;
        let fixture = dir.join("2026-12-17[12-05-01]_0, 1, 2.png");
        let later = dir.join("2026-12-17[12-05-01]_0, 2, 4.png");
        fs::write(&fixture, b"test").unwrap();
        fs::write(dir.join("other.png"), b"ordinary").unwrap();
        assert!(watch.poll(true));
        assert!(!watch.poll(true));
        assert_eq!(watch.preview(), 1);
        fs::write(&fixture, b"changed").unwrap();
        fs::write(&later, b"new").unwrap();
        assert_eq!(watch.archive().unwrap().0, 0);
        std::thread::sleep(std::time::Duration::from_millis(5));
        assert_eq!(watch.preview(), 2);
        let (count, archive) = watch.archive().unwrap();
        assert_eq!(count, 2);
        assert!(dir.join("other.png").exists());
        assert!(archive.join(fixture.file_name().unwrap()).exists());
        fs::remove_dir_all(dir).unwrap()
    }
    #[test]
    fn invalid_peer() {
        assert!(Squad::new().configure("hostname").is_err());
        assert!(Squad::new().configure("255.255.255.255").is_err())
    }
}
