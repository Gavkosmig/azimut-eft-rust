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
const PEER_TTL: u64 = 6500;

// TG1|quest:step:step,quest:step. 32 quest IDs and 128 steps fit in 1200 bytes.
fn goal_groups<'a>(ids: impl Iterator<Item = (&'a str, &'a str)>) -> Vec<(&'a str, Vec<&'a str>)> {
    let mut groups: Vec<(&str, Vec<&str>)> = vec![];
    let mut count = 0;
    for (quest, step) in ids {
        if quest.len() != 24
            || !quest.bytes().all(|c| c.is_ascii_hexdigit())
            || !(1..=2).contains(&step.len())
            || !step.bytes().all(|c| c.is_ascii_digit())
            || (step.len() == 2 && step.starts_with('0'))
        {
            continue;
        }
        if let Some((_, steps)) = groups.iter_mut().find(|(q, _)| *q == quest) {
            if steps.contains(&step) {
                continue;
            }
            steps.push(step);
        } else if groups.len() < 32 {
            groups.push((quest, vec![step]));
        } else {
            continue;
        }
        count += 1;
        if count == 128 {
            break;
        }
    }
    groups
}

pub struct Squad {
    socket: Option<UdpSocket>,
    members: Vec<SocketAddr>,
    received: HashMap<SocketAddr, (u64, Value)>,
    goals: HashMap<SocketAddr, (u64, Vec<String>)>,
    shared: String,
    last_shared: u64,
}
impl Squad {
    pub fn new() -> Self {
        Self {
            socket: None,
            members: vec![],
            received: HashMap::new(),
            goals: HashMap::new(),
            shared: String::new(),
            last_shared: 0,
        }
    }
    pub fn share_goals(&mut self, value: &Value) {
        let Some(sock) = self.socket.as_ref() else {
            return;
        };
        let ids = value
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|id| id.as_str()?.split_once(':'));
        let groups = goal_groups(ids);
        if groups.is_empty() {
            if !self.shared.is_empty() {
                for a in &self.members {
                    let _ = sock.send_to(b"TG1|", a);
                }
                self.shared.clear();
            }
            return;
        }
        let body = groups
            .into_iter()
            .map(|(quest, steps)| format!("{quest}:{}", steps.join(":")))
            .collect::<Vec<_>>()
            .join(",");
        let msg = format!("TG1|{body}");
        if self.shared != msg {
            self.shared = msg;
            self.last_shared = 0;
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
        self.share_goals(&Value::Null);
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
        self.goals.clear();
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
        let time = now();
        if !self.shared.is_empty() && time.saturating_sub(self.last_shared) >= 2200 {
            for a in &self.members {
                let _ = sock.send_to(self.shared.as_bytes(), a);
            }
            self.last_shared = time;
        }
        let mut buf = [0; 1201];
        for _ in 0..48 {
            let Ok((n, addr)) = sock.recv_from(&mut buf) else {
                break;
            };
            if n > 1200 || !self.members.contains(&addr) {
                continue;
            }
            let Ok(s) = std::str::from_utf8(&buf[..n]) else {
                continue;
            };
            if let Some(body) = s.strip_prefix("TG1|") {
                let ids = body
                    .split(',')
                    .filter_map(|g| g.split_once(':'))
                    .flat_map(|(q, steps)| steps.split(':').map(move |step| (q, step)));
                let goals = goal_groups(ids)
                    .into_iter()
                    .flat_map(|(q, steps)| steps.into_iter().map(move |step| format!("{q}:{step}")))
                    .collect();
                self.goals.insert(addr, (now(), goals));
                continue;
            }
            if n > 160 {
                continue;
            }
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
        let time_now = now();
        self.goals
            .retain(|_, (t, _)| time_now.saturating_sub(*t) < PEER_TTL);
        for (i, a) in self.members.iter().enumerate() {
            let mut item = json!({"id":i+1,"ip":a.ip().to_string(),"online":false});
            if let Some((time, data)) = self.received.get(a) {
                if time_now.saturating_sub(*time) < PEER_TTL {
                    item["online"] = json!(true);
                    item["goals"] =
                        json!(self.goals.get(a).map_or(&[][..], |(_, ids)| ids.as_slice()));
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

    fn local_peer() -> Squad {
        let mut squad = Squad::new();
        let sock = UdpSocket::bind("127.0.0.1:0").unwrap();
        sock.set_nonblocking(true).unwrap();
        squad.socket = Some(sock);
        squad
    }

    #[test]
    fn goal_packet_bounds_quest_and_step_counts() {
        let mut squad = local_peer();
        let ids = (0..5).flat_map(|i| (0..40).map(move |q| format!("{q:024x}:{}", 10 + i)));
        squad.share_goals(&json!(ids.collect::<Vec<_>>()));
        assert!(squad.shared.len() <= 1200);
        assert_eq!(squad.shared.split(',').count(), 32);
        assert_eq!(squad.shared.matches(':').count(), 128);
    }

    #[test]
    fn only_trusted_online_peers_can_share_goals_across_maps() {
        let mut squad = local_peer();
        let addr = squad.socket.as_ref().unwrap().local_addr().unwrap();
        let peer = UdpSocket::bind("127.0.0.1:0").unwrap();
        squad.members.push(peer.local_addr().unwrap());
        peer.send_to(b"TN1|woods|", addr).unwrap();
        peer.send_to(
            b"TG1|657315ddab5a49b71f098853:0:1:0:bad,abc:1,657315df034d76585f032e01:2",
            addr,
        )
        .unwrap();
        let stranger = UdpSocket::bind("127.0.0.1:0").unwrap();
        stranger.send_to(b"TG1|", addr).unwrap();
        let peers = squad.tick("shoreline", None);
        assert_eq!(
            peers[0]["goals"],
            json!([
                "657315ddab5a49b71f098853:0",
                "657315ddab5a49b71f098853:1",
                "657315df034d76585f032e01:2"
            ])
        );
        assert!(peers[0]["fix"].is_null());
        peer.send_to(b"TG1|", addr).unwrap();
        assert_eq!(squad.tick("woods", None)[0]["goals"], json!([]));
    }

    #[test]
    fn goals_require_consent_and_expire_even_while_positions_arrive() {
        let mut a = local_peer();
        let mut b = local_peer();
        let addr = a.socket.as_ref().unwrap().local_addr().unwrap();
        a.members
            .push(b.socket.as_ref().unwrap().local_addr().unwrap());
        b.members.push(addr);
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], json!([]));
        let goals = json!([
            "657315ddab5a49b71f098853:0",
            "657315ddab5a49b71f098853:1",
            "657315df034d76585f032e01:2"
        ]);
        let mut dirty = goals.clone();
        dirty.as_array_mut().unwrap().extend([
            json!("657315ddab5a49b71f098853:0,657315ddab5a49b71f098853:5"),
            json!("657315ddab5a49b71f098853:123"),
            json!(null),
        ]);
        a.share_goals(&dirty);
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], goals);
        b.goals.get_mut(&addr).unwrap().0 = 0;
        a.share_goals(&dirty);
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], json!([]));
        a.last_shared = 0;
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], goals);
        a.share_goals(&json!([]));
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], json!([]));
        a.share_goals(&goals);
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], goals);
        a.configure("127.0.0.1").unwrap();
        a.members[0] = b.socket.as_ref().unwrap().local_addr().unwrap();
        a.tick("woods", None);
        assert_eq!(b.tick("woods", None)[0]["goals"], json!([]));
    }
}
